/** Runs one SQL file against DATABASE_URL: `npm run db:sql -- drizzle/0001_add_notes.sql` */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { Client } from "pg";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Pass the SQL file to run.");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(readFileSync(file, "utf8"));
    console.log(`Applied ${file}`);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
