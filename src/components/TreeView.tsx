"use client";

import { useCallback, useMemo, useState } from "react";
import { addFirstMember } from "@/actions/people";
import { branchesToOpen, familyOf, familyRoots, rootFor, type ChartPerson } from "@/lib/tree";
import TreeCanvas from "./TreeCanvas";
import Legend from "./Legend";
import PersonFieldsForm from "./PersonFieldsForm";
import PersonPanel from "./PersonPanel";

export default function TreeView({ data, isAdmin }: { data: ChartPerson[]; isAdmin: boolean }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The tree opens from the top: only the founders show until a branch is opened.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [rootChoice, setRootChoice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  const byId = useMemo(() => new Map(data.map((p) => [p.id, p])), [data]);
  const roots = useMemo(() => familyRoots(byId), [byId]);
  const rootId = rootChoice && byId.has(rootChoice) ? rootChoice : roots[0]?.id ?? data[0]?.id ?? "";
  const family = useMemo(() => (rootId ? familyOf(rootId, byId) : new Set<string>()), [rootId, byId]);
  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const stats = useMemo(() => {
    const real = data.filter((p) => !p.data.placeholder);
    return { people: real.length, generations: Math.max(0, ...real.map((p) => p.data.generation)) };
  }, [data]);
  const searchOptions = useMemo(
    () =>
      data
        .filter((p) => !p.data.placeholder)
        .map((p) => ({ id: p.id, label: `${p.data.name} (gen ${p.data.generation})` }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [data],
  );

  // When someone is added, open the branches above them so they're visible straight away.
  const [prevData, setPrevData] = useState(data);
  if (prevData !== data) {
    setPrevData(data);
    const before = new Set(prevData.map((p) => p.id));
    const added = data.filter((p) => !before.has(p.id));
    if (added.length > 0) {
      setExpanded((cur) => {
        const next = new Set(cur);
        added.forEach((p) => branchesToOpen(p.id, byId).forEach((id) => next.add(id)));
        return next;
      });
    }
  }

  /** Select someone, opening their family and the branches above them if they're hidden. */
  const select = useCallback(
    (id: string, options?: { focus?: boolean }) => {
      setSelectedId(id);
      let moved = false;
      if (!family.has(id)) {
        setRootChoice(rootFor(id, byId, roots));
        moved = true;
      }
      const needed = branchesToOpen(id, byId);
      setExpanded((cur) => {
        if ([...needed].every((n) => cur.has(n))) return cur;
        const next = new Set(cur);
        needed.forEach((n) => next.add(n));
        return next;
      });
      if (options?.focus || moved) setFocus({ id });
    },
    [family, byId, roots],
  );
  // From the panel (a relative who may be out of view), glide to them too.
  const selectAndFocus = useCallback((id: string) => select(id, { focus: true }), [select]);

  /** Open or close one couple's children (both spouses share the same branch). */
  const toggle = useCallback(
    (id: string) => {
      const couple = [id, ...(byId.get(id)?.rels.spouses ?? [])];
      setExpanded((cur) => {
        const next = new Set(cur);
        if (cur.has(id)) couple.forEach((c) => next.delete(c));
        else couple.forEach((c) => next.add(c));
        return next;
      });
    },
    [byId],
  );

  if (data.length === 0) return <EmptyTree isAdmin={isAdmin} />;

  return (
    <div className={`tree-layout${isAdmin ? "" : " no-panel"}`}>
      <div className="tree-area">
        {/* Title and controls sit in their own strip, so they never cover the tree. */}
        <div className="tree-head">
        <div className="tree-title">
          <span className="eyebrow">From the family chart</span>
          <h1>The family tree</h1>
          <p>
            {stats.people} {stats.people === 1 ? "person" : "people"} · {stats.generations}{" "}
            {stats.generations === 1 ? "generation" : "generations"}
          </p>
        </div>
        <div className="tree-toolbar" role="toolbar" aria-label="Tree controls">
          <button type="button" onClick={() => setExpanded(new Set(data.map((p) => p.id)))}>
            Expand all
          </button>
          <button type="button" onClick={() => setExpanded(new Set())}>
            Collapse all
          </button>
          {roots.length > 1 && (
            <label className="inline toolbar-select">
              <span className="muted">Start from</span>
              <select
                value={roots.some((r) => r.id === rootId) ? rootId : ""}
                onChange={(e) => {
                  setRootChoice(e.target.value);
                  setExpanded(new Set());
                }}
              >
                {!roots.some((r) => r.id === rootId) && <option value="">{byId.get(rootId)?.data.name}</option>}
                {roots.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <input
            type="text"
            className="tree-search"
            list="tree-people"
            placeholder="Search the family"
            aria-label="Search the family"
            value={search}
            onChange={(e) => {
              const value = e.target.value;
              const match = searchOptions.find((o) => o.label === value);
              if (match) {
                select(match.id, { focus: true });
                setSearch("");
              } else setSearch(value);
            }}
          />
          <datalist id="tree-people">
            {searchOptions.map((o) => (
              <option key={o.id} value={o.label} />
            ))}
          </datalist>
        </div>
        </div>
        <div className="tree-stage">
          <Legend />
          <TreeCanvas
            data={data}
            rootId={rootId}
            expanded={expanded}
            selectedId={selected?.id ?? null}
            onSelect={select}
            onToggle={toggle}
            focus={focus}
          />
        </div>
      </div>
      {/* Only admins get the details panel; viewers see the tree across the full width. */}
      {isAdmin && (
        <aside className="side-panel" aria-label="Person details">
          {selected ? (
            <PersonPanel key={selected.id} person={selected} byId={byId} isAdmin={isAdmin} onSelect={selectAndFocus} />
          ) : (
            <p className="muted">
              Tap a name to see their details. Use <strong>＋ children</strong> on a card to open that branch.
              Children alternate direction: down below the founders, across for the next generation, and so on. Drag
              to move around; scroll or pinch to zoom.
            </p>
          )}
        </aside>
      )}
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
