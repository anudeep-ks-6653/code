import { asc } from "drizzle-orm";
import { db } from "@/db";
import { account } from "@/db/schema";
import { requireAdminPage } from "@/lib/auth";
import UsersManager from "./UsersManager";

export default async function UsersPage() {
  const me = await requireAdminPage();
  const accounts = await db
    .select({ id: account.id, username: account.username, role: account.role, active: account.active })
    .from(account)
    .orderBy(asc(account.username));
  return (
    <div className="page">
      <h1>Users</h1>
      <UsersManager accounts={accounts} meId={me.id} />
    </div>
  );
}
