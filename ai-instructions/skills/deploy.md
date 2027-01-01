# Skill: commit, push and deploy

Only when the owner asks.

1. Checks pass: `npm run typecheck && npm run lint && npm test && npx next build`.
2. Any schema change is already applied to Neon (skills/db-change.md).
3. Commit **as anodeask** so Vercel's Hobby plan doesn't block it:
   ```bash
   git add -A
   git -c user.name=anodeask -c user.email=19220204+anodeask@users.noreply.github.com \
     commit -F - <<'MSG'
   <subject line>

   <what changed and why>

   Co-Authored-By: <assistant attribution, if any>
   MSG
   ```
4. Push to both remotes:
   ```bash
   git push family main     # anodeask/ask_family_tree - triggers the Vercel deploy
   git push origin main     # anudeep-ks-6653/code - backup
   ```
5. Watch https://vercel.com/ask-project1/code/deployments until the new row is **Ready**
   (about 15-40 seconds). If it says **Blocked**, the latest commit author isn't
   anodeask: add an empty commit authored as anodeask and push again.
6. Open https://karanam-family-tree.vercel.app and check the change without editing
   real data.
