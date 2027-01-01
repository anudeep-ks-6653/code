"use client";

import { useState } from "react";
import { changeOwnPassword } from "@/actions/auth";

export default function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmNext, setConfirmNext] = useState("");
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        if (next !== confirmNext) {
          setMessage({ kind: "error", text: "The new passwords don't match." });
          return;
        }
        setBusy(true);
        const res = await changeOwnPassword({ current, next });
        setBusy(false);
        if (res.ok) {
          setMessage({ kind: "success", text: "Password changed. Other devices have been signed out." });
          setCurrent("");
          setNext("");
          setConfirmNext("");
        } else setMessage({ kind: "error", text: res.error });
      }}
    >
      <h2>Change password</h2>
      <label htmlFor="current">Current password</label>
      <input id="current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      <label htmlFor="next">New password</label>
      <input id="next" type="password" autoComplete="new-password" minLength={10} value={next} onChange={(e) => setNext(e.target.value)} required />
      <label htmlFor="confirm">Repeat new password</label>
      <input id="confirm" type="password" autoComplete="new-password" value={confirmNext} onChange={(e) => setConfirmNext(e.target.value)} required />
      {message && <p className={message.kind} role="status">{message.text}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" className="primary" disabled={busy}>Change password</button>
      </div>
    </form>
  );
}
