# AI instructions

Guidance for AI coding assistants (Claude Code, Copilot, Cursor and similar) and new
developers working on **Fam_Tree**, the private family tree app at
https://karanam-family-tree.vercel.app.

Read these before changing code. They describe what exists today; update them in the
same change whenever you add a script, a rule or a new way of working.

| File | What it covers |
| --- | --- |
| [project.md](project.md) | What the app does, architecture, data model, key behaviours |
| [tools.md](tools.md) | Commands, scripts, libraries and external services |
| [hooks.md](hooks.md) | Checks to run automatically (git and Claude Code hooks, ready to copy) |
| [skills/](skills/) | Step-by-step procedures for recurring jobs |
| [templates/](templates/) | Starting points for common files |
| [rules.md](rules.md) | Rules every change must follow |

## Skills

| Skill | Use it to |
| --- | --- |
| [skills/local-test.md](skills/local-test.md) | Run the app locally against a throwaway database and check it in a browser |
| [skills/db-change.md](skills/db-change.md) | Add or change a column or table safely, including the live Neon database |
| [skills/deploy.md](skills/deploy.md) | Commit, push and deploy to Vercel (and avoid the Hobby-plan block) |
| [skills/add-feature.md](skills/add-feature.md) | Add a feature end to end: data, server action, UI, tests |

## Templates

| Template | For |
| --- | --- |
| [templates/server-action.ts](templates/server-action.ts) | A new admin-only Server Action |
| [templates/migration.sql](templates/migration.sql) | A safe, re-runnable schema change |
| [templates/tree.test.ts](templates/tree.test.ts) | A unit test for pure tree logic |
| [templates/commit-message.txt](templates/commit-message.txt) | Commit messages for this repo |

## Quick start

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL, ADMIN_*, SESSION_SECRET
npm run db:push && npm run db:seed
npm run dev
npm test && npm run typecheck && npm run lint
```

Also read `AGENTS.md` at the repository root: this project uses a Next.js version with
breaking changes, and its own docs live in `node_modules/next/dist/docs/`.
