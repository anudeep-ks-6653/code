import "server-only";
import { desc, isNotNull, sql } from "drizzle-orm";
import { db, type Db, type Tx } from "@/db";
import { parentChild, partnership, person } from "@/db/schema";
import type { LinkRow, PartnerRow, PersonRow } from "./tree";

export async function loadFamily(conn: Db | Tx = db): Promise<{
  people: PersonRow[];
  links: LinkRow[];
  partners: PartnerRow[];
}> {
  const [people, links, partners] = await Promise.all([
    conn
      .select({
        id: person.id,
        name: person.name,
        gender: person.gender,
        deceased: person.deceased,
        siblingOrder: person.siblingOrder,
        notes: person.notes,
        deletedAt: person.deletedAt,
        version: person.version,
      })
      .from(person),
    conn.select().from(parentChild),
    conn.select().from(partnership),
  ]);
  return { people, links, partners };
}

/**
 * Runs a change to the tree's structure in a transaction that holds a single
 * advisory lock, so two admins can't together create e.g. a third birth parent.
 */
export async function withTreeLock<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727274)`);
    return fn(tx);
  });
}

/** Removed people, newest first. Callers must check the user is an admin. */
export async function listRemoved() {
  return db
    .select({ id: person.id, name: person.name, deletedAt: person.deletedAt })
    .from(person)
    .where(isNotNull(person.deletedAt))
    .orderBy(desc(person.deletedAt));
}
