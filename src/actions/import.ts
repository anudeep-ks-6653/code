"use server";

import { sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { parentChild, partnership, person } from "@/db/schema";
import { assertAdmin } from "@/lib/auth";
import { withTreeLock } from "@/lib/family-data";
import { parseGedcom } from "@/lib/gedcom";
import { run, UserError, type ActionResult } from "@/lib/result";
import { orderPair } from "@/lib/tree";

const MAX_BYTES = 4 * 1024 * 1024;

export type ImportSummary = {
  people: number;
  relationships: number;
  partnerships: number;
  possibleDuplicates: string[][];
  errors: string[];
  warnings: string[];
};

async function readFile(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a GEDCOM file to upload.");
  if (file.size > MAX_BYTES) throw new UserError("That file is too big (4 MB maximum).");
  return file.text();
}

export async function previewImport(formData: FormData): Promise<ActionResult<ImportSummary>> {
  return run(async () => {
    await assertAdmin();
    const parsed = parseGedcom(await readFile(formData));
    return {
      people: parsed.people.length,
      relationships: parsed.links.length,
      partnerships: parsed.partners.length,
      possibleDuplicates: parsed.possibleDuplicates,
      errors: parsed.errors,
      warnings: parsed.warnings,
    };
  });
}

function chunks<T>(items: T[], size = 1000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Saves everything in one transaction: all of it, or none of it. Only into an empty tree. */
export async function confirmImport(formData: FormData): Promise<ActionResult<{ people: number }>> {
  return run(async () => {
    await assertAdmin();
    const parsed = parseGedcom(await readFile(formData));
    if (parsed.errors.length) throw new UserError("Fix the errors in the file before importing.");

    await withTreeLock(async (tx) => {
      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(person);
      if (count > 0) {
        throw new UserError("Import only works into an empty tree. Delete everyone permanently first.");
      }
      const idByRef = new Map<string, string>();
      for (const batch of chunks(parsed.people)) {
        const rows = await tx
          .insert(person)
          .values(batch.map(({ name, gender, deceased, siblingOrder }) => ({ name, gender, deceased, siblingOrder })))
          .returning({ id: person.id });
        batch.forEach((p, i) => idByRef.set(p.ref, rows[i].id));
      }
      for (const batch of chunks(parsed.links)) {
        await tx.insert(parentChild).values(
          batch.map((l) => ({ parentId: idByRef.get(l.parentRef)!, childId: idByRef.get(l.childRef)!, type: l.type })),
        );
      }
      for (const batch of chunks(parsed.partners)) {
        await tx.insert(partnership).values(
          batch.map((p) => {
            const [personAId, personBId] = orderPair(idByRef.get(p.aRef)!, idByRef.get(p.bRef)!);
            return { personAId, personBId };
          }),
        );
      }
    });
    refresh();
    return { people: parsed.people.length };
  });
}
