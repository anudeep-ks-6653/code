"use client";

import { useState } from "react";
import { deletePermanently, restorePerson } from "@/actions/people";

type Item = { id: string; name: string; deletedAt: string };

export default function RemovedList({ items }: { items: Item[] }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(id: string, fn: (id: string) => Promise<{ ok: boolean; error?: string }>) {
    setBusyId(id);
    setError(null);
    const res = await fn(id);
    setBusyId(null);
    if (!res.ok) setError(res.error ?? "Something went wrong.");
  }

  if (items.length === 0) return <p>Nobody has been removed.</p>;

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <table className="list">
        <thead>
          <tr>
            <th>Name</th>
            <th>Removed</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>{item.name}</td>
              <td className="muted">{item.deletedAt ? new Date(item.deletedAt).toLocaleString() : ""}</td>
              <td>
                <div className="row">
                  <button disabled={busyId !== null} onClick={() => act(item.id, restorePerson)}>
                    Restore
                  </button>
                  <button
                    className="danger"
                    disabled={busyId !== null}
                    onClick={() => {
                      if (confirm(`Delete ${item.name} permanently? This erases them and all their links and can't be undone.`)) {
                        act(item.id, deletePermanently);
                      }
                    }}
                  >
                    Delete permanently
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
