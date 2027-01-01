# Tools

## npm scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server (hot reload) |
| `npm run build` / `npm start` | Production build / serve it |
| `npm test` | Unit tests (`node --test` via tsx) in `tests/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (Next.js config, includes React hooks rules) |
| `npm run db:push` | Create/update tables from `src/db/schema.ts` (drizzle-kit) |
| `npm run db:seed` | Load made-up sample data into an **empty** database |
| `npm run db:sql -- <file>` | Run one SQL file against `DATABASE_URL` (used for migrations on Neon) |
| `npm run db:generate` / `db:migrate` | drizzle-kit migration files (not used so far; see skills/db-change.md) |

Run checks together before committing:

```bash
npm run typecheck && npm run lint && npm test && npx next build
```

## Environment variables

| Name | Where | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Vercel (from Neon), `.env` locally | Use the unpooled URL for schema changes |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Vercel | Only used to create the first admin |
| `SESSION_SECRET` | Vercel | 32+ random characters (`openssl rand -base64 32`) |
| `NEXT_PUBLIC_FAMILY_NAME` | Vercel (optional) | Header/title name; default "Karanam Family" |

Never commit real values. `.env*` is git-ignored except `.env.example`.

## Command-line tools

| Tool | Used for |
| --- | --- |
| `git` | Remotes: `family` (deploys) and `origin` (backup) |
| `gh` | GitHub CLI, signed in as `anodeask` for pushing to `family` |
| `npx drizzle-kit` | Schema push/generate |
| `openssl rand` | Generating secrets |
| PGlite socket server (optional) | Throwaway local Postgres for testing, see skills/local-test.md |

## Libraries (runtime)

next, react, drizzle-orm, pg, zod, bcryptjs, jose, server-only, @dnd-kit/*.
Dev: typescript, tsx, eslint(-config-next), drizzle-kit, dotenv.

## External services

| Service | Use |
| --- | --- |
| Vercel (Hobby) | Hosting; auto-deploys on push to `anodeask/ask_family_tree` `main` |
| Neon | Postgres database, connected via Vercel Storage |
| GitHub | Source (private repos) |
| Google Fonts via `next/font` | Downloaded at build time and self-hosted |
