"use server";

import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { account } from "@/db/schema";
import { assertUser } from "@/lib/auth";
import { run, UserError, type ActionResult } from "@/lib/result";
import { createSession, deleteSession } from "@/lib/session";

const BCRYPT_COST = 12;
// Compared against when the username doesn't exist, so response time doesn't reveal valid usernames.
let dummyHash: string | undefined;
async function getDummyHash() {
  dummyHash ??= await bcrypt.hash("not-a-real-password", BCRYPT_COST);
  return dummyHash;
}

/** Creates the first admin from ADMIN_USERNAME / ADMIN_PASSWORD when there are no accounts yet. */
async function bootstrapFirstAdmin() {
  const username = process.env.ADMIN_USERNAME?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727275)`);
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(account);
    if (count > 0) return;
    await tx.insert(account).values({
      username,
      passwordHash: await bcrypt.hash(password, BCRYPT_COST),
      role: "admin",
    });
  });
}

export type LoginState = { error?: string } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!username || !password) return { error: "Enter your username and password." };

  await bootstrapFirstAdmin();
  const [row] = await db.select().from(account).where(eq(account.username, username)).limit(1);
  const valid = await bcrypt.compare(password, row?.passwordHash ?? (await getDummyHash()));
  if (!row || !valid || !row.active) return { error: "Wrong username or password." };

  await createSession(row.id, row.sessionVersion);
  redirect("/");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}

const passwordSchema = z.string().min(10, "Passwords need at least 10 characters.").max(200);

export async function changeOwnPassword(input: {
  current: string;
  next: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await assertUser();
    const next = passwordSchema.parse(input.next);
    const [row] = await db.select().from(account).where(eq(account.id, user.id));
    if (!row || !(await bcrypt.compare(input.current, row.passwordHash))) {
      throw new UserError("Your current password is wrong.");
    }
    const [updated] = await db
      .update(account)
      .set({ passwordHash: await bcrypt.hash(next, BCRYPT_COST), sessionVersion: sql`${account.sessionVersion} + 1` })
      .where(eq(account.id, user.id))
      .returning({ sessionVersion: account.sessionVersion });
    // Other devices are signed out; this one gets a fresh session.
    await createSession(user.id, updated.sessionVersion);
  });
}
