import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { account, type Role } from "@/db/schema";
import { readSession } from "./session";

export type CurrentUser = { id: string; username: string; role: Role };

/**
 * Checks the session cookie AND the database on every request, so disabling an
 * account, changing its role or resetting its password takes effect immediately.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await readSession();
  if (!session) return null;
  const [row] = await db
    .select({
      id: account.id,
      username: account.username,
      role: account.role,
      active: account.active,
      sessionVersion: account.sessionVersion,
    })
    .from(account)
    .where(eq(account.id, session.sub))
    .limit(1);
  if (!row || !row.active || row.sessionVersion !== session.sv) return null;
  return { id: row.id, username: row.username, role: row.role };
});

/** For pages: redirects to the login screen when signed out. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** For admin pages: viewers are sent back to the tree. */
export async function requireAdminPage(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}

export class AuthError extends Error {}

/** For Server Actions and route handlers: throws instead of redirecting. */
export async function assertAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Please sign in again.");
  if (user.role !== "admin") throw new AuthError("Only admins can do that.");
  return user;
}

export async function assertUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Please sign in again.");
  return user;
}
