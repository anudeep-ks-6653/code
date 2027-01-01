import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// node-postgres works with Neon's pooled connection string and with a local Postgres,
// and supports the interactive transactions the import and link checks need.
const globalForDb = globalThis as unknown as { pool?: Pool };

function createPool() {
  // The pool connects lazily, so a missing URL only fails on the first query (not at build time).
  const url = process.env.DATABASE_URL ?? "";
  const needsSsl = /sslmode=require|neon\.tech/.test(url);
  return new Pool({ connectionString: url, max: 5, ssl: needsSsl ? { rejectUnauthorized: true } : undefined });
}

const pool = globalForDb.pool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
