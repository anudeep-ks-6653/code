"use server";

import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import type { Tx } from "@/db";
import { parentChild, partnership, person } from "@/db/schema";
import { assertAdmin } from "@/lib/auth";
import { loadFamily, withTreeLock } from "@/lib/family-data";
import { run, UserError, type ActionResult } from "@/lib/result";
import { checkNewParentLink, orderPair, type LinkRow } from "@/lib/tree";

const STALE = "Someone else changed this person. Reload the page before saving.";

const id = z.uuid({ message: "Unknown person." });
const personFields = z.object({
  name: z.string().trim().min(1, "Name is required.").max(200, "Name is too long."),
  gender: z.enum(["M", "F", "U"]),
  deceased: z.boolean(),
});
export type PersonFields = z.infer<typeof personFields>;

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
  if (a === b) throw new UserError("A person can't be their own partner.");
  const [personAId, personBId] = orderPair(a, b);
  const inserted = await tx
    .insert(partnership)
    .values({ personAId, personBId })
    .onConflictDoNothing()
    .returning();
  if (inserted.length === 0) throw new UserError("They are already partners.");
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

const addRelativeSchema = z
  .object({
    anchorId: id,
    relation: z.enum(["parent", "child", "partner"]),
    existingId: id.optional(),
    newPerson: personFields.optional(),
    parentType: z.enum(["birth", "adoptive", "step"]).default("birth"),
    /** When adding a child: the anchor's partner who is the other parent, if any. */
    otherParentId: id.optional(),
    otherParentType: z.enum(["birth", "adoptive", "step"]).default("birth"),
  })
  .refine((v) => Boolean(v.existingId) !== Boolean(v.newPerson), {
    message: "Choose someone already in the tree or enter new details.",
  });
export type AddRelativeInput = z.input<typeof addRelativeSchema>;

export async function addRelative(input: AddRelativeInput): Promise<ActionResult<string>> {
  return run(async () => {
    await assertAdmin();
    const v = addRelativeSchema.parse(input);
    const relativeId = await withTreeLock(async (tx) => {
      await requireActivePerson(tx, v.anchorId);
      const { links } = await loadFamily(tx);

      let relId: string;
      if (v.existingId) {
        await requireActivePerson(tx, v.existingId);
        relId = v.existingId;
      } else {
        const order =
          v.relation === "child"
            ? await nextSiblingOrder(tx, [v.anchorId, ...(v.otherParentId ? [v.otherParentId] : [])])
            : 0;
        const [row] = await tx
          .insert(person)
          .values({ ...v.newPerson!, siblingOrder: order })
          .returning({ id: person.id });
        relId = row.id;
      }

      if (v.relation === "parent") {
        await insertParentLink(tx, links, { parentId: relId, childId: v.anchorId, type: v.parentType });
      } else if (v.relation === "child") {
        await insertParentLink(tx, links, { parentId: v.anchorId, childId: relId, type: v.parentType });
        if (v.otherParentId) {
          await requireActivePerson(tx, v.otherParentId);
          await insertParentLink(tx, links, { parentId: v.otherParentId, childId: relId, type: v.otherParentType });
        }
        if (v.existingId) {
          // An existing person moved under a new parent goes to the end of that list.
          const order = await nextSiblingOrder(tx, [v.anchorId]);
          await tx.update(person).set({ siblingOrder: order }).where(eq(person.id, relId));
        }
      } else {
        await insertPartnership(tx, v.anchorId, relId);
      }
      return relId;
    });
    refresh();
    return relativeId;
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
