"use server";

import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { account } from "@/db/schema";
import { assertAdmin } from "@/lib/auth";
import { run, UserError, type ActionResult } from "@/lib/result";

const BCRYPT_COST = 12;
const id = z.uuid();
const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,40}$/, "Usernames use 3–40 letters, numbers, dots, dashes or underscores.");
const password = z.string().min(10, "Passwords need at least 10 characters.").max(200);
const role = z.enum(["admin", "viewer"]);

/**
 * Locks all admin rows and fails if the change would leave no active admin.
 * `willRemainAdmin` says whether the target account is still an active admin afterwards.
 */
async function ensureAnotherAdmin(tx: Tx, targetId: string, willRemainAdmin: boolean) {
  if (willRemainAdmin) return;
  const admins = await tx.execute<{ id: string }>(
    sql`select id from account where role = 'admin' and active for update`,
  );
  const remaining = admins.rows.filter((r) => r.id !== targetId);
  if (remaining.length === 0) throw new UserError("The app must keep at least one active admin.");
}

export async function createAccount(input: {
  username: string;
  password: string;
  role: "admin" | "viewer";
}): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ username, password, role }).parse(input);
    const inserted = await db
      .insert(account)
      .values({ username: v.username, passwordHash: await bcrypt.hash(v.password, BCRYPT_COST), role: v.role })
      .onConflictDoNothing()
      .returning({ id: account.id });
    if (inserted.length === 0) throw new UserError("That username is taken.");
    refresh();
  });
}

export async function setRole(input: { id: string; role: "admin" | "viewer" }): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ id, role }).parse(input);
    await db.transaction(async (tx) => {
      const [target] = await tx.select().from(account).where(eq(account.id, v.id)).for("update");
      if (!target) throw new UserError("Account not found.");
      await ensureAnotherAdmin(tx, v.id, v.role === "admin" && target.active);
      // Roles are read from the database on every request, so the change applies immediately.
      await tx
        .update(account)
        .set({ role: v.role })
        .where(eq(account.id, v.id));
    });
    refresh();
  });
}

export async function setActive(input: { id: string; active: boolean }): Promise<ActionResult> {
  return run(async () => {
    await assertAdmin();
    const v = z.object({ id, active: z.boolean() }).parse(input);
    await db.transaction(async (tx) => {
      const [target] = await tx.select().from(account).where(eq(account.id, v.id)).for("update");
      if (!target) throw new UserError("Account not found.");
      await ensureAnotherAdmin(tx, v.id, target.role === "admin" && v.active);
      await tx
        .update(account)
        .set({
          active: v.active,
          // Disabling signs the account out everywhere.
          sessionVersion: v.active ? target.sessionVersion : target.sessionVersion + 1,
        })
        .where(eq(account.id, v.id));
    });
    refresh();
  });
}

export async function resetPassword(input: { id: string; password: string }): Promise<ActionResult> {
  return run(async () => {
    const me = await assertAdmin();
    const v = z.object({ id, password }).parse(input);
    if (v.id === me.id) throw new UserError("Use the Account page to change your own password.");
    const updated = await db
      .update(account)
      .set({
        passwordHash: await bcrypt.hash(v.password, BCRYPT_COST),
        sessionVersion: sql`${account.sessionVersion} + 1`,
      })
      .where(eq(account.id, v.id))
      .returning({ id: account.id });
    if (updated.length === 0) throw new UserError("Account not found.");
    refresh();
  });
}
