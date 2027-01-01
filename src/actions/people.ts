"use server";

import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { parentChild, partnership, person } from "@/db/schema";
import { assertAdmin } from "@/lib/auth";
import { loadFamily, withTreeLock } from "@/lib/family-data";
import { run, UserError, type ActionResult } from "@/lib/result";
import { checkNewParentLink, orderPair, type LinkRow } from "@/lib/tree";

const STALE = "Someone else changed this person. Reload the page before saving.";

const id = z.uuid({ message: "Unknown person." });
const MAX_NOTES = 2000;
/** Optional free-text notes: trimmed, blank saved as no note. */
const notesField = z
  .string()
  .max(MAX_NOTES, `Notes can be at most ${MAX_NOTES} characters.`)
  .optional()
  .transform((v) => (v?.trim() ? v.trim() : null));

const personFields = z.object({
  name: z.string().trim().min(1, "Name is required.").max(200, "Name is too long."),
  gender: z.enum(["M", "F", "U"]),
  deceased: z.boolean(),
  notes: notesField,
});
export type PersonFields = z.input<typeof personFields>;

async function requireActivePerson(tx: Tx, personId: string) {
  const [row] = await tx.select().from(person).where(and(eq(person.id, personId), isNull(person.deletedAt)));
  if (!row) throw new UserError("That person no longer exists. Reload the page.");
  return row;
}

/** A new child goes to the end of their parents' children. */
async function nextSiblingOrder(tx: Tx, parentIds: string[]) {
  if (parentIds.length === 0) return 0;
  const [row] = await tx
    .select({ max: sql<number | null>`max(${person.siblingOrder})` })
    .from(parentChild)
    .innerJoin(person, eq(person.id, parentChild.childId))
    .where(inArray(parentChild.parentId, parentIds));
  return (row?.max ?? -1) + 1;
}

async function insertParentLink(tx: Tx, links: LinkRow[], link: LinkRow) {
  const error = checkNewParentLink(link.parentId, link.childId, link.type, links);
  if (error) throw new UserError(error);
  await tx.insert(parentChild).values(link);
  links.push(link);
}

async function insertPartnership(tx: Tx, a: string, b: string) {
  if (a === b) throw new UserError("A person can't be their own spouse.");
  const [personAId, personBId] = orderPair(a, b);
  const inserted = await tx
    .insert(partnership)
    .values({ personAId, personBId })
    .onConflictDoNothing()
    .returning();
  if (inserted.length === 0) throw new UserError("They are already spouses.");
}

// ---------------------------------------------------------------------------

export async function addFirstMember(input: PersonFields): Promise<ActionResult<string>> {
  return run(async () => {
    await assertAdmin();
    const fields = personFields.parse(input);
    const newId = await withTreeLock(async (tx) => {
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(person)
        .where(isNull(person.deletedAt));
      if (count > 0) throw new UserError("The tree already has members. Reload the page.");
      const [row] = await tx.insert(person).values(fields).returning({ id: person.id });
      return row.id;
    });
    refresh();
    return newId;
  });
}

const MAX_NEW_AT_ONCE = 20;

const addRelativeSchema = z
  .object({
    anchorId: id,
    relation: z.enum(["parent", "child", "partner"]),
    existingId: id.optional(),
    /** One or more new people, all added with the same relationship. */
    newPeople: z.array(personFields).min(1).max(MAX_NEW_AT_ONCE, `Add at most ${MAX_NEW_AT_ONCE} people at once.`).optional(),
    parentType: z.enum(["birth", "adoptive", "step"]).default("birth"),
    /** When adding children: the anchor's spouse who is the other parent, if any. */
    otherParentId: id.optional(),
    otherParentType: z.enum(["birth", "adoptive", "step"]).default("birth"),
  })
  .refine((v) => Boolean(v.existingId) !== Boolean(v.newPeople), {
    message: "Choose someone already in the tree or enter new details.",
  })
  .refine((v) => v.relation !== "parent" || (v.newPeople?.length ?? 1) <= 2, {
    message: "A person can have at most two parents added at once.",
  });
export type AddRelativeInput = z.input<typeof addRelativeSchema>;

/**
 * Adds one existing person, or one or more new people, as parents, children or
 * spouses of the anchor. Everything is saved together or not at all.
 */
export async function addRelative(input: AddRelativeInput): Promise<ActionResult<string[]>> {
  return run(async () => {
    await assertAdmin();
    const v = addRelativeSchema.parse(input);
    const relativeIds = await withTreeLock(async (tx) => {
      await requireActivePerson(tx, v.anchorId);
      if (v.otherParentId) await requireActivePerson(tx, v.otherParentId);
      const { links } = await loadFamily(tx);
      const otherParent = v.relation === "child" && v.otherParentId ? v.otherParentId : undefined;
      if (otherParent) {
        // The other parent must be one of the anchor's spouses.
        const [personAId, personBId] = orderPair(v.anchorId, otherParent);
        const [pair] = await tx
          .select()
          .from(partnership)
          .where(and(eq(partnership.personAId, personAId), eq(partnership.personBId, personBId)));
        if (!pair) throw new UserError("The other parent must be this person's spouse. Reload the page.");
      }

      let relIds: string[];
      if (v.existingId) {
        await requireActivePerson(tx, v.existingId);
        relIds = [v.existingId];
      } else {
        // New children go to the end of the list, in the order they were entered.
        const firstOrder =
          v.relation === "child" ? await nextSiblingOrder(tx, [v.anchorId, ...(otherParent ? [otherParent] : [])]) : 0;
        const rows = await tx
          .insert(person)
          .values(v.newPeople!.map((p, i) => ({ ...p, siblingOrder: v.relation === "child" ? firstOrder + i : 0 })))
          .returning({ id: person.id });
        relIds = rows.map((r) => r.id);
      }

      for (const relId of relIds) {
        if (v.relation === "parent") {
          await insertParentLink(tx, links, { parentId: relId, childId: v.anchorId, type: v.parentType });
        } else if (v.relation === "child") {
          await insertParentLink(tx, links, { parentId: v.anchorId, childId: relId, type: v.parentType });
          if (otherParent) {
            await insertParentLink(tx, links, { parentId: otherParent, childId: relId, type: v.otherParentType });
          }
        } else {
          await insertPartnership(tx, v.anchorId, relId);
        }
      }

      if (v.existingId && v.relation === "child") {
        // An existing person moved under a new parent goes to the end of that list.
        const order = await nextSiblingOrder(tx, [v.anchorId]);
        await tx.update(person).set({ siblingOrder: order }).where(eq(person.id, v.existingId));
      }
      return relIds;
    });
    refresh();
    return relativeIds;
  });
}

const updateSchema = personFields.extend({ id, version: z.number().int() });

export async function updatePerson(input: z.input<typeof updateSchema>): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = updateSchema.parse(input);
    const updated = await withTreeLock((tx) =>
      tx
        .update(person)
        .set({
          name: v.name,
          gender: v.gender,
          deceased: v.deceased,
          notes: v.notes,
          version: sql`${person.version} + 1`,
          updatedAt: new Date(),
        })
        .where(and(eq(person.id, v.id), eq(person.version, v.version), isNull(person.deletedAt)))
        .returning({ id: person.id }),
    );
    if (updated.length === 0) throw new UserError(STALE);
    refresh();
  });
}

export async function removePerson(input: { id: string; version: number }): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ id, version: z.number().int() }).parse(input);
    const updated = await withTreeLock((tx) =>
      tx
        .update(person)
        .set({ deletedAt: new Date(), version: sql`${person.version} + 1`, updatedAt: new Date() })
        .where(and(eq(person.id, v.id), eq(person.version, v.version), isNull(person.deletedAt)))
        .returning({ id: person.id }),
    );
    if (updated.length === 0) throw new UserError(STALE);
    refresh();
  });
}

export async function restorePerson(personId: string): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const pid = id.parse(personId);
    await withTreeLock(async (tx) => {
      // Restoring could bring back a third birth parent added while this person was removed.
      const { links } = await loadFamily(tx);
      const activeIds = new Set(
        (await tx.select({ id: person.id }).from(person).where(isNull(person.deletedAt))).map((r) => r.id),
      );
      activeIds.add(pid);
      const childIds = links.filter((l) => l.parentId === pid && l.type === "birth").map((l) => l.childId);
      for (const childId of childIds) {
        const birthParents = links.filter(
          (l) => l.childId === childId && l.type === "birth" && activeIds.has(l.parentId),
        );
        if (birthParents.length > 2) {
          throw new UserError("Restoring would give someone a third birth parent. Remove one of their links first.");
        }
      }
      const updated = await tx
        .update(person)
        .set({ deletedAt: null, version: sql`${person.version} + 1`, updatedAt: new Date() })
        .where(and(eq(person.id, pid), isNotNull(person.deletedAt)))
        .returning({ id: person.id });
      if (updated.length === 0) throw new UserError("That person isn't in the Removed list any more.");
    });
    refresh();
  });
}

export async function deletePermanently(personId: string): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const pid = id.parse(personId);
    // Only removed people can be erased; links go with them (ON DELETE CASCADE).
    const deleted = await withTreeLock((tx) =>
      tx
        .delete(person)
        .where(and(eq(person.id, pid), isNotNull(person.deletedAt)))
        .returning({ id: person.id }),
    );
    if (deleted.length === 0) throw new UserError("Remove the person before deleting them permanently.");
    refresh();
  });
}

export async function removeParentLink(input: { parentId: string; childId: string }): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ parentId: id, childId: id }).parse(input);
    await withTreeLock((tx) =>
      tx.delete(parentChild).where(and(eq(parentChild.parentId, v.parentId), eq(parentChild.childId, v.childId))),
    );
    refresh();
  });
}

export async function removePartnership(input: { a: string; b: string }): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ a: id, b: id }).parse(input);
    const [personAId, personBId] = orderPair(v.a, v.b);
    await withTreeLock((tx) =>
      tx
        .delete(partnership)
        .where(and(eq(partnership.personAId, personAId), eq(partnership.personBId, personBId))),
    );
    refresh();
  });
}

export async function setParentType(input: {
  parentId: string;
  childId: string;
  type: "birth" | "adoptive" | "step";
}): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ parentId: id, childId: id, type: z.enum(["birth", "adoptive", "step"]) }).parse(input);
    await withTreeLock(async (tx) => {
      if (v.type === "birth") {
        const others = await tx
          .select({ parentId: parentChild.parentId })
          .from(parentChild)
          .where(and(eq(parentChild.childId, v.childId), eq(parentChild.type, "birth")));
        if (others.filter((o) => o.parentId !== v.parentId).length >= 2) {
          throw new UserError("This person already has two birth parents.");
        }
      }
      await tx
        .update(parentChild)
        .set({ type: v.type })
        .where(and(eq(parentChild.parentId, v.parentId), eq(parentChild.childId, v.childId)));
    });
    refresh();
  });
}

/**
 * Saves a new left-to-right order for one parent's children. The children's existing
 * order values are reused so half-siblings in other families keep their places.
 */
export async function reorderChildren(input: { parentId: string; childIds: string[] }): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ parentId: id, childIds: z.array(id).min(1).max(500) }).parse(input);
    await withTreeLock(async (tx) => {
      const rows = await tx
        .select({ id: person.id, siblingOrder: person.siblingOrder })
        .from(parentChild)
        .innerJoin(person, eq(person.id, parentChild.childId))
        .where(and(eq(parentChild.parentId, v.parentId), isNull(person.deletedAt)));
      const current = new Set(rows.map((r) => r.id));
      if (current.size !== v.childIds.length || !v.childIds.every((c) => current.has(c))) {
        throw new UserError("The list of children has changed. Reload the page and try again.");
      }
      let slots = rows.map((r) => r.siblingOrder).sort((a, b) => a - b);
      if (new Set(slots).size !== slots.length) slots = slots.map((_, i) => i);
      for (let i = 0; i < v.childIds.length; i++) {
        await tx
          .update(person)
          .set({ siblingOrder: slots[i], version: sql`${person.version} + 1` })
          .where(eq(person.id, v.childIds[i]));
      }
    });
    refresh();
  });
}

/** Saves (or clears) the note on a spouse relationship. */
export async function setPartnershipNotes(input: { a: string; b: string; notes: string }): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ a: id, b: id, notes: notesField }).parse(input);
    const [personAId, personBId] = orderPair(v.a, v.b);
    const updated = await db
      .update(partnership)
      .set({ notes: v.notes })
      .where(and(eq(partnership.personAId, personAId), eq(partnership.personBId, personBId)))
      .returning({ a: partnership.personAId });
    if (updated.length === 0) throw new UserError("They're no longer spouses in the tree. Reload the page.");
    refresh();
  });
}

/** Saves (or clears) the note on a parent–child relationship. */
export async function setParentLinkNotes(input: {
  parentId: string;
  childId: string;
  notes: string;
}): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ parentId: id, childId: id, notes: notesField }).parse(input);
    const updated = await db
      .update(parentChild)
      .set({ notes: v.notes })
      .where(and(eq(parentChild.parentId, v.parentId), eq(parentChild.childId, v.childId)))
      .returning({ p: parentChild.parentId });
    if (updated.length === 0) throw new UserError("That parent link no longer exists. Reload the page.");
    refresh();
  });
}
