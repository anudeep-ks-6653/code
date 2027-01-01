# Project

## What it is

A small, password-protected family tree for one family. Family members sign in to view
the tree; admins add, edit, remove, restore and reorder members, manage accounts, import
a Family Echo GEDCOM file and export a JSON backup. Personal, non-commercial use.

- Live: https://karanam-family-tree.vercel.app (Vercel project `code`, team `ask-project1`)
- Deploys from: `anodeask/ask_family_tree` (private GitHub repo). Backup remote:
  `anudeep-ks-6653/code`.
- Database: Neon Postgres (`neon-amber-fence`), connected through the Vercel Marketplace.

## Stack

| Part | Choice |
| --- | --- |
| App | Next.js 16 (App Router, Server Actions), React 19, TypeScript |
| Tree view | Our own layout in `src/components/TreeCanvas.tsx` (no charting library) |
| Database | Postgres via Drizzle ORM and `pg` (works with Neon and a local Postgres) |
| Auth | Own accounts: bcryptjs password hashes, jose-signed session cookie |
| Drag to reorder | dnd-kit |
| Validation | zod |
| Fonts | Playfair Display (headings, names) and Inter via `next/font/google` |

## Folder map

```
src/
  app/
    layout.tsx               root layout, fonts, metadata
    globals.css              all styles (heritage theme, tree layout)
    login/                   sign-in page
    (app)/                   signed-in area; layout.tsx checks the session
      page.tsx               the tree
      removed/ users/ import/ account/   admin pages (+ own account)
    api/export/route.ts      JSON backup (admins only)
  actions/                   Server Actions: people, accounts, auth, import
  components/                TreeView, TreeCanvas, PersonPanel, PersonPicker, ...
  db/                        schema.ts (tables) and index.ts (pool)
  lib/
    tree.ts                  pure tree logic (see below) - unit tested
    gedcom.ts                GEDCOM parser - unit tested
    auth.ts session.ts       session checks and cookie handling
    family-data.ts           loading rows, the tree-wide advisory lock
    result.ts                ActionResult and UserError for actions
    site.ts                  FAMILY_NAME (NEXT_PUBLIC_FAMILY_NAME)
scripts/    seed.ts (sample data), run-sql.ts (apply a SQL file)
drizzle/    hand-written SQL migrations (e.g. 0001_add_notes.sql)
tests/      node:test unit tests for lib/
ai-instructions/  this folder
```

## Data model (`src/db/schema.ts`)

| Table | Fields |
| --- | --- |
| `person` | id, name, gender (M/F/U), deceased, sibling_order, notes, deleted_at (soft delete), version (optimistic locking), timestamps |
| `parent_child` | parent_id, child_id, type (birth/adoptive/step), notes; PK (parent, child) |
| `partnership` | person_a_id < person_b_id (one row per couple), notes |
| `account` | id, username, password_hash, role (admin/viewer), active, session_version |

## Key behaviours

- **Sign-in:** the first admin is created on the first sign-in from `ADMIN_USERNAME` /
  `ADMIN_PASSWORD` while the account table is empty. Every page, action and API call
  re-checks the session against the database (role, active, session_version).
- **Roles:** admins edit everything and see the side panel; viewers see only the tree
  (no side panel, no admin pages).
- **Link rules (server-enforced):** no duplicate links, at most two birth parents, nobody
  their own ancestor; structural changes run under one advisory lock.
- **Edits:** `person.version` rejects stale saves ("reload before saving").
- **Remove:** soft delete; a removed person who connects parts of the tree is shown as
  "Unknown" and their name and notes are never sent to the browser.
- **Generations:** worked out from relationships (`computeGenerations`), colour-coded;
  deceased shown grey with a dagger.
- **Tree view (`TreeCanvas`):**
  - opens from the founding couple; "+ N children" chips open branches; Expand/Collapse
    all; search opens the path and scrolls to the person; "Start from" switches founding
    family;
  - children alternate direction: founders' children down, next generation across,
    then down again;
  - true couples (married only to each other) are one card: husband/Father left,
    wife/Mother right, but under a parent that parent's own child is on the left;
  - people with several spouses show spouse cards beside them; each spouse has an accent
    colour shared by their children ("with <name>" tag);
  - cousins who married appear once fully and once as a faded "Also shown" duplicate;
  - step-children carry a "Step" tag; arrows point from parents to children;
  - native scrollbars; Ctrl/Cmd + wheel, pinch and the zoom control zoom.
- **Notes:** on people, spouse relationships and parent-child links.
- **Import/export:** GEDCOM import only into an empty tree, all or nothing; JSON export.

## Pure logic worth knowing (`src/lib/tree.ts`)

`buildChartData` (rows -> people for the UI), `findPlaceholders`, `computeGenerations`,
`checkNewParentLink`, `inLawsOf`, `familyRoots` / `familyOf` / `rootFor` /
`branchesToOpen` (opening the tree), `buildDisplayData` (couples -> one card),
`orderForParent`. Keep these pure and unit-tested.
