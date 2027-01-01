"use client";

import { useMemo, useState } from "react";
import { addFirstMember } from "@/actions/people";
import type { ChartPerson } from "@/lib/tree";
import FamilyChart from "./FamilyChart";
import Legend from "./Legend";
import PersonFieldsForm from "./PersonFieldsForm";
import PersonPanel from "./PersonPanel";

export default function TreeView({ data, isAdmin }: { data: ChartPerson[]; isAdmin: boolean }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(data.map((p) => [p.id, p])), [data]);
  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const stats = useMemo(() => {
    const real = data.filter((p) => !p.data.placeholder);
    return { people: real.length, generations: Math.max(0, ...real.map((p) => p.data.generation)) };
  }, [data]);

  if (data.length === 0) return <EmptyTree isAdmin={isAdmin} />;

  return (
    <div className="tree-layout">
      <div className="tree-area">
        <div className="tree-title">
          <span className="eyebrow">From the family chart</span>
          <h1>The family tree</h1>
          <p>
            {stats.people} {stats.people === 1 ? "person" : "people"} · {stats.generations}{" "}
            {stats.generations === 1 ? "generation" : "generations"}
          </p>
        </div>
        <Legend />
        <FamilyChart data={data} selectedId={selected?.id ?? null} onSelect={setSelectedId} />
      </div>
      <aside className="side-panel" aria-label="Person details">
        {selected ? (
          <PersonPanel key={selected.id} person={selected} byId={byId} isAdmin={isAdmin} onSelect={setSelectedId} />
        ) : (
          <p className="muted">Tap a person to see their details. Drag to pan, pinch or scroll to zoom.</p>
        )}
      </aside>
    </div>
  );
}

function EmptyTree({ isAdmin }: { isAdmin: boolean }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="empty-tree">
      <div className="box" style={{ maxWidth: 380, width: "100%" }}>
        <h1>The tree is empty</h1>
        {!isAdmin && <p className="muted">An admin hasn&apos;t added anyone yet.</p>}
        {isAdmin && !adding && (
          <button className="primary" onClick={() => setAdding(true)}>
            Add first member
          </button>
        )}
        {isAdmin && adding && (
          <PersonFieldsForm
            submitLabel="Add"
            onCancel={() => setAdding(false)}
            onSubmit={async (fields) => {
              const res = await addFirstMember(fields);
              if (!res.ok) setError(res.error);
              return res.ok;
            }}
          />
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
