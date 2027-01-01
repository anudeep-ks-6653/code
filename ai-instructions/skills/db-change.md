# Skill: change the database

1. Edit `src/db/schema.ts` (new columns nullable or with a default).
2. Write `drizzle/NNNN_short_name.sql` from [../templates/migration.sql](../templates/migration.sql):
   idempotent (`IF NOT EXISTS`), no data loss.
3. Update loaders (`src/lib/family-data.ts`), `PersonRow`/`LinkRow` types and
   `buildChartData` if the UI needs the field; never send removed people's data.
4. Test locally: `npx drizzle-kit push --force` on the throwaway DB, then also run
   `npm run db:sql -- drizzle/NNNN_short_name.sql` to prove the SQL works.
5. Apply to Neon **before deploying** (the owner runs it or provides the URL):
   ```bash
   DATABASE_URL="<Neon unpooled URL>" npm run db:sql -- drizzle/NNNN_short_name.sql
   ```
   Then confirm the column exists and row counts are unchanged.
6. Only then commit, push and deploy (skills/deploy.md). If the code deploys first,
   every query selecting the new column fails.
