"use client";

import { useState } from "react";
import { createAccount, resetPassword, setActive, setRole } from "@/actions/accounts";
import type { ActionResult } from "@/lib/result";

type Acc = { id: string; username: string; role: "admin" | "viewer"; active: boolean };

export default function UsersManager({ accounts, meId }: { accounts: Acc[]; meId: string }) {
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ username: "", password: "", role: "viewer" as Acc["role"] });

  async function act(fn: () => Promise<ActionResult>, success: string) {
    setBusy(true);
    setMessage(null);
    const res = await fn();
    setBusy(false);
    setMessage(res.ok ? { kind: "success", text: success } : { kind: "error", text: res.error });
    return res.ok;
  }

  return (
    <>
      {message && <p className={message.kind} role="status">{message.text}</p>}
      <table className="list">
        <thead>
          <tr>
            <th>Username</th>
            <th>Role</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => (
            <tr key={a.id}>
              <td>
                {a.username}
                {a.id === meId && <span className="muted"> (you)</span>}
              </td>
              <td>
                <select
                  aria-label={`Role for ${a.username}`}
                  value={a.role}
                  disabled={busy}
                  onChange={(e) => act(() => setRole({ id: a.id, role: e.target.value as Acc["role"] }), "Role updated.")}
                  style={{ width: "auto" }}
                >
                  <option value="admin">Admin</option>
                  <option value="viewer">Viewer</option>
                </select>
              </td>
              <td>{a.active ? "Active" : <span className="muted">Disabled</span>}</td>
              <td>
                <div className="row">
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(() => setActive({ id: a.id, active: !a.active }), a.active ? "Account disabled." : "Account enabled.")
                    }
                  >
                    {a.active ? "Disable" : "Enable"}
                  </button>
                  {a.id !== meId && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const pw = prompt(`New temporary password for ${a.username} (at least 10 characters):`);
                        if (pw) act(() => resetPassword({ id: a.id, password: pw }), "Password reset. They have been signed out.");
                      }}
                    >
                      Reset password
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <form
        className="card"
        style={{ marginTop: 24 }}
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await act(() => createAccount(form), `Account ${form.username} created.`);
          if (ok) setForm({ username: "", password: "", role: "viewer" });
        }}
      >
        <h2>Add an account</h2>
        <label htmlFor="new-username">Username</label>
        <input
          id="new-username"
          type="text"
          autoCapitalize="none"
          autoComplete="off"
          value={form.username}
          onChange={(e) => setForm({ ...form, username: e.target.value })}
          required
        />
        <label htmlFor="new-password">Temporary password</label>
        <input
          id="new-password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
        />
        <label htmlFor="new-role">Role</label>
        <select id="new-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Acc["role"] })}>
          <option value="viewer">Viewer — can only view the tree</option>
          <option value="admin">Admin — can edit the tree and manage accounts</option>
        </select>
        <div className="row" style={{ marginTop: 12 }}>
          <button type="submit" className="primary" disabled={busy}>
            Create account
          </button>
        </div>
      </form>
    </>
  );
}
