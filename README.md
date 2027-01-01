# Fam_Tree

A small password-protected family tree. Family members sign in to view the tree; admins add, edit, remove, restore and reorder members, manage accounts, import from Family Echo (GEDCOM) and export a JSON backup.

**Stack:** Next.js 16 (App Router, TypeScript) · family-chart (D3) · Postgres (Neon on Vercel) · Drizzle ORM · dnd-kit · jose + bcryptjs sessions.

## Run locally

```bash
npm install
cp .env.example .env        # set DATABASE_URL, ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET
npm run db:push             # create the tables
npm run db:seed             # optional: made-up sample family (only into an empty database)
npm run dev
```

Sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`. That first admin is created on the first sign-in when there are no accounts yet. Change the password on the Account page straight away.

```bash
npm test          # tree logic + GEDCOM parser
npm run typecheck
npm run lint
```

## Deploy to Vercel

1. Push this repository to GitHub (keep it **private**), then in Vercel choose **Add New → Project** and import it.
2. Under **Storage**, add **Neon** and connect it to the project. This sets `DATABASE_URL`.
3. Add the environment variables `ADMIN_USERNAME`, `ADMIN_PASSWORD` (temporary) and `SESSION_SECRET` (`openssl rand -base64 32`).
4. Create the tables: run `DATABASE_URL="<Neon connection string>" npm run db:push` from your machine, then redeploy.
5. Open the live link, sign in, change your password and test adding and removing a member.

## How it works

| Area | Where |
| --- | --- |
| Tables: `person`, `parent_child`, `partnership`, `account` | `src/db/schema.ts` |
| Rows → family-chart data, generations, “Unknown” placeholders, link rules | `src/lib/tree.ts` |
| Sessions and role checks (run on every page, action and API call) | `src/lib/session.ts`, `src/lib/auth.ts` |
| Tree edits (add, edit, remove, restore, delete, reorder) | `src/actions/people.ts` |
| Accounts (create, role, disable, reset password, keep one admin) | `src/actions/accounts.ts` |
| GEDCOM import / JSON export | `src/lib/gedcom.ts`, `src/actions/import.ts`, `src/app/api/export/route.ts` |
| Tree UI, colours, legend, side panel, drag-to-reorder | `src/components/*` |

Rules enforced on the server:

- No duplicate links, no third birth parent, nobody can become their own ancestor.
- Structural changes run in one transaction behind an advisory lock, so two admins can't break those rules together.
- Each person has a `version`; a save based on stale data is rejected with “reload before saving”.
- The app always keeps at least one active admin.
- Disabling an account, or resetting its password, signs it out everywhere.
- Removed people stay in the database (soft delete). If one connects two parts of the tree, they are shown as “Unknown” and their name is not sent to the browser.
- GEDCOM import is all or nothing, and only runs into an empty tree.

## Privacy

The tree holds personal details of living people. Keep real data out of GitHub (`.env*` files are git-ignored), keep the repository private, and store only what you need.
