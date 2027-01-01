-- Adds optional notes to people, parent-child links and partnerships.
-- Safe to run more than once; existing data is untouched.
ALTER TABLE "person" ADD COLUMN IF NOT EXISTS "notes" text;
ALTER TABLE "parent_child" ADD COLUMN IF NOT EXISTS "notes" text;
ALTER TABLE "partnership" ADD COLUMN IF NOT EXISTS "notes" text;
