import { ZodError } from "zod";
import { AuthError } from "./auth";

export type ActionResult<T = void> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

/** Errors shown to the user as-is. Anything else is logged and replaced with a generic message. */
export class UserError extends Error {}

export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (e) {
    if (e instanceof UserError || e instanceof AuthError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: e.issues.map((i) => i.message).join(" ") };
    console.error(e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
