-- drizzle/NNNN_short_name.sql
-- What: <one line>. Why: <one line>.
-- Safe to run more than once; existing data is untouched.
ALTER TABLE "person" ADD COLUMN IF NOT EXISTS "example_column" text;
-- CREATE INDEX IF NOT EXISTS "person_example_idx" ON "person" ("example_column");
