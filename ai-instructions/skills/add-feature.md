# Skill: add a feature end to end

1. **Understand** what exists: `ai-instructions/project.md`, then the relevant files.
2. **Data** - does it need a new column? Follow skills/db-change.md.
3. **Logic** - put rules in `src/lib/tree.ts` (pure functions) and add a test from
   [../templates/tree.test.ts](../templates/tree.test.ts).
4. **Server** - add a Server Action from [../templates/server-action.ts](../templates/server-action.ts):
   `assertAdmin()`, zod validation, `withTreeLock()` for structural changes, `refresh()`.
5. **UI** - components in `src/components/`; admin-only controls inside `PersonPanel`
   (viewers don't get the panel); tree visuals in `TreeCanvas` + `globals.css`.
6. **Check** in a browser with sample data (skills/local-test.md), including a viewer
   account if roles matter.
7. **Update** `ai-instructions/` and `README.md` if you added a tool, rule or behaviour.
8. **Report** what changed, what was tested and what wasn't; deploy only when asked.
