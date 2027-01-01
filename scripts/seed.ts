/**
 * Loads made-up sample data into an EMPTY database. Covers remarriage, adoption,
 * half-siblings and a deceased grandparent. Run with: npm run db:seed
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { parentChild, partnership, person } from "../src/db/schema";

type P = { key: string; name: string; gender: "M" | "F" | "U"; deceased?: boolean; order?: number };

const people: P[] = [
  { key: "arthur", name: "Arthur Example", gender: "M", deceased: true },
  { key: "beatrice", name: "Beatrice Example", gender: "F" },
  { key: "colin", name: "Colin Example", gender: "M", order: 0 },
  { key: "dana", name: "Dana Sample", gender: "F", order: 1 },
  { key: "erin", name: "Erin Example", gender: "F" }, // Colin's first partner
  { key: "felix", name: "Felix Example", gender: "M", order: 0 },
  { key: "grace", name: "Grace Other", gender: "F" }, // Colin's second partner
  { key: "hana", name: "Hana Example", gender: "F", order: 1 }, // half-sister of Felix
  { key: "ivan", name: "Ivan Sample", gender: "M" }, // Dana's partner
  { key: "jo", name: "Jo Sample", gender: "U", order: 0 }, // adopted
  { key: "lila", name: "Lila New", gender: "F" }, // Felix's wife
  { key: "kiran", name: "Kiran Example", gender: "M", order: 0 },
  { key: "maya", name: "Maya Example", gender: "F", order: 1 },
];
const links: [string, string, "birth" | "adoptive" | "step"][] = [
  ["arthur", "colin", "birth"],
  ["beatrice", "colin", "birth"],
  ["arthur", "dana", "birth"],
  ["beatrice", "dana", "birth"],
  ["colin", "felix", "birth"],
  ["erin", "felix", "birth"],
  ["colin", "hana", "birth"],
  ["grace", "hana", "birth"],
  ["grace", "felix", "step"],
  ["dana", "jo", "adoptive"],
  ["ivan", "jo", "adoptive"],
  ["felix", "kiran", "birth"],
  ["lila", "kiran", "birth"],
  ["felix", "maya", "birth"],
  ["lila", "maya", "birth"],
];
const partners: [string, string][] = [
  ["arthur", "beatrice"],
  ["colin", "erin"],
  ["colin", "grace"],
  ["dana", "ivan"],
  ["felix", "lila"],
  ["hana", "jo"], // first cousins: shows a duplicate card under the second family
];

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  await db.transaction(async (tx) => {
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(person);
    if (count > 0) throw new Error("The person table isn't empty; refusing to seed.");
    const ids = new Map<string, string>();
    for (const p of people) {
      const [row] = await tx
        .insert(person)
        .values({ name: p.name, gender: p.gender, deceased: p.deceased ?? false, siblingOrder: p.order ?? 0 })
        .returning({ id: person.id });
      ids.set(p.key, row.id);
    }
    await tx.insert(parentChild).values(links.map(([p, c, type]) => ({ parentId: ids.get(p)!, childId: ids.get(c)!, type })));
    await tx.insert(partnership).values(
      partners.map(([a, b]) => {
        const [x, y] = [ids.get(a)!, ids.get(b)!].sort();
        return { personAId: x, personBId: y };
      }),
    );
  });
  await pool.end();
  console.log(`Seeded ${people.length} people.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
