# Skill: run and test locally

Use a throwaway database so the real family data is never touched.

1. Start a Postgres. Either a local one, or PGlite (no install) from a scratch folder:
   ```bash
   mkdir -p /tmp/pg && cd /tmp/pg && npm init -y >/dev/null
   npm i @electric-sql/pglite @electric-sql/pglite-socket
   ./node_modules/.bin/pglite-server -p 54329 -m 10
   ```
2. In the project, point at it and load sample data:
   ```bash
   export DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres
   npx drizzle-kit push --force
   npm run db:seed          # 15 made-up people: remarriage, adoption, step-child,
                            # half-siblings, 4 generations, a cousin marriage
   ```
3. Run the app with a throwaway admin (generate a password; don't reuse a real one):
   ```bash
   ADMIN_USERNAME=localtest ADMIN_PASSWORD="$(openssl rand -hex 12)" \
   SESSION_SECRET="$(openssl rand -base64 32)" npx next dev -p 3124
   ```
4. Open http://localhost:3124, sign in, press **Expand all** and **Fit**, and check the
   change. To test the viewer experience, create a viewer on the Users page and sign in
   as them.
5. Run the checks: `npm run typecheck && npm run lint && npm test && npx next build`.
6. Stop the servers when done. The PGlite database is in memory and disappears.
