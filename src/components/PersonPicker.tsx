"use client";

import { useId, useMemo, useState } from "react";
import type { ChartPerson } from "@/lib/tree";

const MAX_RESULTS = 8;

type Props = {
  /** People who can be chosen. */
  candidates: ChartPerson[];
  /** Everyone in the tree, used to show each match's parents. */
  byId: Map<string, ChartPerson>;
  value: string;
  onChange: (id: string) => void;
  label?: string;
};

/** Ranks a name against the search: starts-with beats a later word, beats anywhere. */
function matchRank(name: string, query: string): number {
  const n = name.toLowerCase();
  if (n.startsWith(query)) return 0;
  if (n.split(/\s+/).some((w) => w.startsWith(query))) return 1;
  if (n.includes(query)) return 2;
  return -1;
}

/** Search-as-you-type for choosing someone already in the tree. */
export default function PersonPicker({ candidates, byId, value, onChange, label = "Person" }: Props) {
  const uid = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const chosen = value ? byId.get(value) : undefined;

  const parentsOf = (p: ChartPerson) =>
    p.rels.parents
      .map((id) => byId.get(id))
      .filter((x): x is ChartPerson => Boolean(x) && !x!.data.placeholder)
      .map((x) => x.data.name);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return candidates
      .map((p) => ({ p, rank: matchRank(p.data.name, q) }))
      .filter((r) => r.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.p.data.name.localeCompare(b.p.data.name))
      .slice(0, MAX_RESULTS)
      .map((r) => r.p);
  }, [candidates, query]);

  const choose = (id: string) => {
    onChange(id);
    setQuery("");
    setActive(0);
  };

  if (chosen) {
    const parents = parentsOf(chosen);
    return (
      <>
        <span className="picker-label">{label}</span>
        <div className="picker-chosen">
          <div>
            <strong>{chosen.data.name}</strong>
            <span className="muted">
              {" "}
              · Gen {chosen.data.generation}
              {parents.length > 0 && ` · child of ${parents.join(" & ")}`}
            </span>
          </div>
          <button type="button" className="link" onClick={() => onChange("")}>
            Change
          </button>
        </div>
      </>
    );
  }

  const listId = `${uid}-results`;
  return (
    <>
      <label htmlFor={`${uid}-search`}>{label}</label>
      <input
        id={`${uid}-search`}
        type="text"
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={listId}
        aria-activedescendant={results[active] ? `${uid}-opt-${results[active].id}` : undefined}
        autoComplete="off"
        placeholder="Type a name to search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && results[active]) {
            e.preventDefault(); // don't submit the form
            choose(results[active].id);
          }
        }}
      />
      {query.trim() && (
        <ul className="picker-results" id={listId} role="listbox">
          {results.length === 0 && <li className="picker-empty muted">No one in the tree matches “{query.trim()}”.</li>}
          {results.map((p, i) => {
            const parents = parentsOf(p);
            return (
              <li
                key={p.id}
                id={`${uid}-opt-${p.id}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? "active" : undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()} // keep focus in the input
                onClick={() => choose(p.id)}
              >
                <span className="picker-name">{p.data.name}</span>
                <span className="picker-meta">
                  Gen {p.data.generation}
                  {parents.length > 0 && ` · child of ${parents.join(" & ")}`}
                  {p.data.deceased && " · †"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
