// Template: an admin-only Server Action. Copy into src/actions/<area>.ts.
// Server-action files may export only async functions.
"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { person } from "@/db/schema";
import { assertAdmin } from "@/lib/auth";
import { withTreeLock } from "@/lib/family-data";
import { run, UserError, type ActionResult } from "@/lib/result";

const input = z.object({
  id: z.uuid({ message: "Unknown person." }),
  // ...fields, with user-friendly messages
});

export async function doSomething(raw: z.input<typeof input>): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin(); // always first: the server decides who may do this
    const v = input.parse(raw);
    await withTreeLock(async (tx) => {
      // Structural changes happen under the tree-wide lock.
      const updated = await tx
        .update(person)
        .set({ updatedAt: new Date() })
        .where(and(eq(person.id, v.id)))
        .returning({ id: person.id });
      if (updated.length === 0) throw new UserError("That person no longer exists. Reload the page.");
    });
    refresh(); // re-render the current page with fresh data
  });
}
