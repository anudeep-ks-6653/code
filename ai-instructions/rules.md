# Rules

## Security and privacy

1. **Check the user on the server for every page, action and API route.** Pages call
   `requireUser()` / `requireAdminPage()`; actions call `assertAdmin()` / `assertUser()`
   first. Never rely on hiding a button.
2. **Viewers never get admin data or tools.** The side panel, admin pages and all write
   actions are admin-only.
3. **Never send removed people's names or notes to the browser.** Placeholders show as
   "Unknown" (`buildChartData`).
4. **Escape user text.** React does this; if you ever build HTML strings, escape names.
5. **No secrets in git, chat or logs.** Use `.env` locally and Vercel env vars; keep
   `.env.example` as placeholders only. If a connection string is exposed, rotate it.
6. **Keep repositories private** - the data is about living people.
7. **Store only what the family needs.** Don't add fields (addresses, phone numbers,
   dates of birth) without being asked.

## Data integrity

8. All writes go through Server Actions in `src/actions/`, validated with zod, wrapped
   in `run()` so users see `UserError` messages and nothing else leaks.
9. Structural changes (links, partnerships, add/remove/restore/delete, reorder, import)
   run inside `withTreeLock()`.
10. Enforce link rules on the server with `checkNewParentLink` (no duplicates, max two
    birth parents, no cycles). Partnerships are stored with `person_a_id < person_b_id`
    (`orderPair`).
11. Edits check `person.version`; keep "reload before saving" behaviour.
12. Removing is a soft delete; only "Delete permanently" erases, and only removed people.
13. Keep at least one active admin (`ensureAnotherAdmin`).

## Database changes

14. Every schema change ships with a re-runnable SQL file in `drizzle/`
    (`ADD COLUMN IF NOT EXISTS`, nullable or with defaults), applied to Neon **before**
    the code that uses it is deployed. See skills/db-change.md.
15. Never run destructive SQL on Neon without the owner's explicit go-ahead.

## Deploying

16. The latest commit pushed to `anodeask/ask_family_tree` must be authored by
    `anodeask` (`19220204+anodeask@users.noreply.github.com`), or the Vercel Hobby plan
    blocks the deploy. Use `git -c user.name=... -c user.email=... commit`.
17. Push to both remotes: `family` (deploys) and `origin` (backup).
18. Only commit, push or deploy when the owner asks.

## Code style

19. TypeScript strict; no `any` unless unavoidable (and then commented).
20. Keep tree logic pure in `src/lib/tree.ts` and add a unit test for new rules.
21. Comments explain *why*, not *what*; plain English in UI text (no jargon).
22. Follow this Next.js version's docs in `node_modules/next/dist/docs/` (e.g. `proxy`
    not `middleware`, async `cookies()`, `refresh()` from `next/cache`). Server-action
    files may export only async functions.
23. Styles live in `src/app/globals.css` using the theme tokens in `:root`
    (paper, surface, accent sage, gold). Don't name a class `.card` (reserved word in
    older charting code; use `.box`).

## Tree view conventions

24. Founders' children go down, the next generation across, alternating by depth.
25. True couples are one card; under a parent, that parent's own child is on the left.
26. People with several spouses: separate spouse cards with accent colours; children
    carry their other parent's colour.
26a. Children always appear in the order set with "Order children"
    (`orderUnderParent`), never regrouped by spouse.
27. Cousin marriages: draw the couple fully once, then a faded "Also shown" duplicate.
28. Cards are a fixed 128px tall; connecting lines rely on that (`--mid: 64px`).
29. Check visual changes in a real browser (local copy with sample data) before
    reporting them done.
