# Hooks

Nothing here is switched on automatically. These are ready-to-copy setups that run the
project's checks at the right moment. Pick what suits you.

## What should run when

| Moment | Run | Why |
| --- | --- | --- |
| Before a commit | `npm run typecheck && npm run lint && npm test` | Catch type, lint and logic errors early |
| Before a push | `npx next build` | The same build Vercel runs; a broken build blocks the deploy |
| After editing `src/db/schema.ts` | Write a migration in `drizzle/` | The live database must get the change before the code that needs it |
| Before a deploy | Check the latest commit's author is `anodeask` | Vercel Hobby blocks other authors on private repos |

## Git hooks (plain shell)

`.git/hooks/pre-commit` (make it executable with `chmod +x`):

```sh
#!/bin/sh
npm run typecheck && npm run lint && npm test
```

`.git/hooks/pre-push`:

```sh
#!/bin/sh
npx next build >/dev/null || { echo "Build failed - not pushing"; exit 1; }
author=$(git log -1 --format=%an)
[ "$author" = "anodeask" ] || echo "Warning: latest commit author is '$author'; Vercel may block the deploy."
```

## Claude Code hooks

To have Claude Code run checks for you, add to `.claude/settings.json` (project) - for
example, type-check after every file edit and run the full checks when Claude stops:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": "npx tsc --noEmit --pretty false | head -20" }]
      }
    ],
    "Stop": [
      {
        "hooks": [{ "type": "command", "command": "npm run lint --silent && npm test --silent" }]
      }
    ]
  }
}
```

Keep hooks fast; the full `next build` belongs in pre-push, not after every edit.
