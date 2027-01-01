# Fam_Tree

A small, password-protected family tree. Family members sign in to view the tree; admins add, edit, remove, restore and reorder members, manage accounts, import from Family Echo (GEDCOM) and export a JSON backup.

- **Live:** https://karanam-family-tree.vercel.app
- **Deploys from:** `anodeask/ask_family_tree` (private) → Vercel project `code`. Backup remote: `anudeep-ks-6653/code`.

**Stack:** Next.js 16 (App Router, Server Actions, TypeScript) · our own tree layout (`TreeCanvas`) · Postgres (Neon on Vercel) · Drizzle ORM · dnd-kit · zod · jose + bcryptjs sessions.

## AI instructions

Working on this project with an AI assistant (Claude Code, Copilot, Cursor…) or joining as a developer? Start with **[`ai-instructions/`](ai-instructions/README.md)**:

| Section | What's in it |
| --- | --- |
| [Project](ai-instructions/project.md) | What the app does, folder map, data model, key behaviours |
| [Tools](ai-instructions/tools.md) | npm scripts, environment variables, CLIs, libraries, external services |
| [Hooks](ai-instructions/hooks.md) | Checks to run automatically (ready-to-copy git and Claude Code hooks) |
| [Skills](ai-instructions/skills/) | Step-by-step: [local testing](ai-instructions/skills/local-test.md), [database changes](ai-instructions/skills/db-change.md), [deploying](ai-instructions/skills/deploy.md), [adding a feature](ai-instructions/skills/add-feature.md) |
| [Templates](ai-instructions/templates/) | Server Action, SQL migration, unit test, commit message |
| [Rules](ai-instructions/rules.md) | Security, privacy, data integrity, deploying, code style, tree conventions |

Also read `AGENTS.md`: this Next.js version has breaking changes and ships its own docs in `node_modules/next/dist/docs/`.

## Run locally

```bash
npm install
cp .env.example .env        # set DATABASE_URL, ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET
npm run db:push             # create the tables
npm run db:seed             # optional: made-up sample family (only into an empty database)
npm run dev
```

Sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`. That first admin is created on the first sign-in when there are no accounts yet. Change the password on the Account page straight away. For a throwaway database that never touches real data, see [skills/local-test.md](ai-instructions/skills/local-test.md).

```bash
npm test            # tree logic + GEDCOM parser
npm run typecheck
npm run lint
npx next build
```

## Deploy

Pushing to `main` on `anodeask/ask_family_tree` deploys automatically. On the Vercel Hobby plan the latest commit must be authored by `anodeask`, or the deploy is blocked — see [skills/deploy.md](ai-instructions/skills/deploy.md). Schema changes go to Neon first — see [skills/db-change.md](ai-instructions/skills/db-change.md).

First-time setup on Vercel:

1. Import the private GitHub repository as a Vercel project.
2. Under **Storage**, add **Neon** and connect it. This sets `DATABASE_URL`.
3. Add `ADMIN_USERNAME`, `ADMIN_PASSWORD` (temporary) and `SESSION_SECRET` (`openssl rand -base64 32`). Optional: `NEXT_PUBLIC_FAMILY_NAME` (defaults to "Karanam Family").
4. Create the tables: `DATABASE_URL="<Neon unpooled URL>" npm run db:push`, then apply any files in `drizzle/` with `npm run db:sql -- drizzle/<file>.sql`, and redeploy.
5. Open the live link, sign in, change your password and test adding and removing a member.

## Features

- **Tree view:** opens from the founding couple; "＋ N children" opens a branch; Expand/Collapse all; search (opens the path and scrolls to the person); "Start from" another founding family; scrollbars, zoom and Fit.
- **Layout:** children alternate direction — founders' children down, the next generation across, then down again — with arrows from parents to children.
- **Cards:** generation colours (deceased grey with †); true couples as one Father & Mother card, with the family's own child on the left under their parents; people with several spouses get colour-coded spouses and children ("with …"); cousin marriages also shown as a faded "Also shown" copy; step-children tagged "Step".
- **Details panel (admins):** edit, add parents/children/spouses (several at once, with a search to pick someone already in the tree), relationship types, notes on people and relationships, in-laws, drag-to-reorder siblings, remove/restore.
- **Viewers:** see the tree only, full width, no panel or admin pages.
- **Admin pages:** Removed list (restore / delete permanently), Users (roles, disable, reset password), Import / export.

## How it works

| Area | Where |
| --- | --- |
| Tables: `person`, `parent_child`, `partnership`, `account` | `src/db/schema.ts` |
| Rows → people, generations, “Unknown” placeholders, link rules, couples as one card, in-laws | `src/lib/tree.ts` |
| Tree layout, scrolling, zoom | `src/components/TreeCanvas.tsx`, `src/components/TreeView.tsx` |
| Sessions and role checks (every page, action and API call) | `src/lib/session.ts`, `src/lib/auth.ts` |
| Tree edits (add, edit, remove, restore, delete, reorder, notes) | `src/actions/people.ts` |
| Accounts (create, role, disable, reset password, keep one admin) | `src/actions/accounts.ts` |
| GEDCOM import / JSON export | `src/lib/gedcom.ts`, `src/actions/import.ts`, `src/app/api/export/route.ts` |
| Database migrations | `drizzle/*.sql`, applied with `npm run db:sql` |

Rules enforced on the server:

- No duplicate links, no third birth parent, nobody can become their own ancestor.
- Structural changes run in one transaction behind an advisory lock, so two admins can't break those rules together.
- Each person has a `version`; a save based on stale data is rejected with “reload before saving”.
- The app always keeps at least one active admin.
- Disabling an account, or resetting its password, signs it out everywhere.
- Removed people stay in the database (soft delete). If one connects two parts of the tree, they are shown as “Unknown” and their name and notes are not sent to the browser.
- GEDCOM import is all or nothing, and only runs into an empty tree.

## Privacy

The tree holds personal details of living people. Keep real data out of GitHub (`.env*` files are git-ignored), keep the repositories private, and store only what you need.
