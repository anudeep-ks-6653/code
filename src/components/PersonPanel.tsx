"use client";

import { useState } from "react";
import {
  addRelative,
  removeParentLink,
  removePartnership,
  removePerson,
  setParentType,
  updatePerson,
} from "@/actions/people";
import type { ParentType } from "@/db/schema";
import type { ActionResult } from "@/lib/result";
import type { ChartPerson } from "@/lib/tree";
import PersonFieldsForm, { type Fields } from "./PersonFieldsForm";
import SiblingOrder from "./SiblingOrder";

type Mode = "view" | "edit" | "parent" | "child" | "partner" | "remove" | "order";
type Props = {
  person: ChartPerson;
  byId: Map<string, ChartPerson>;
  isAdmin: boolean;
  onSelect: (id: string) => void;
};

const GENDER_LABEL = { M: "Male", F: "Female", U: "Not stated" } as const;
const TYPE_LABEL: Record<ParentType, string> = { birth: "Birth", adoptive: "Adoptive", step: "Step" };

export default function PersonPanel({ person, byId, isAdmin, onSelect }: Props) {
  const [mode, setMode] = useState<Mode>("view");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = (id: string) => byId.get(id)?.data.name ?? "Unknown";
  const d = person.data;

  async function act(fn: () => Promise<ActionResult<unknown>>, after?: () => void) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) setError(res.error);
    else after?.();
    return res.ok;
  }

  const back = () => {
    setMode("view");
    setError(null);
  };

  if (d.placeholder) {
    return (
      <div>
        <h2>Unknown</h2>
        <p className="muted">
          This person was removed. They are shown as “Unknown” so the tree stays connected.
          {isAdmin && " Restore them from the Removed page."}
        </p>
        <RelativeLists person={person} name={name} onSelect={onSelect} />
      </div>
    );
  }

  return (
    <div>
      <h2>
        {d.name}
        {d.deceased && <span aria-label="deceased"> †</span>}
      </h2>
      <p className="muted" style={{ marginTop: -6 }}>
        Generation {d.generation} · {GENDER_LABEL[d.gender]}
        {d.deceased ? " · Deceased" : ""}
      </p>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {mode === "view" && (
        <>
          {isAdmin && (
            <div className="row" style={{ margin: "8px 0 12px" }}>
              <button onClick={() => setMode("edit")}>Edit</button>
              <button onClick={() => setMode("parent")}>Add parent</button>
              <button onClick={() => setMode("child")}>Add child</button>
              <button onClick={() => setMode("partner")}>Add partner</button>
              {person.rels.children.length > 1 && <button onClick={() => setMode("order")}>Order children</button>}
              <button className="danger" onClick={() => setMode("remove")}>
                Remove
              </button>
            </div>
          )}
          <RelativeLists
            person={person}
            name={name}
            onSelect={onSelect}
            admin={
              isAdmin
                ? {
                    busy,
                    setType: (parentId, type) => act(() => setParentType({ parentId, childId: person.id, type })),
                    unlinkParent: (parentId) => act(() => removeParentLink({ parentId, childId: person.id })),
                    unlinkChild: (childId) => act(() => removeParentLink({ parentId: person.id, childId })),
                    unlinkPartner: (otherId) => act(() => removePartnership({ a: person.id, b: otherId })),
                  }
                : undefined
            }
          />
        </>
      )}

      {mode === "edit" && (
        <PersonFieldsForm
          initial={{ name: d.name, gender: d.gender, deceased: d.deceased }}
          submitLabel="Save"
          onCancel={back}
          onSubmit={(f) => act(() => updatePerson({ ...f, id: person.id, version: d.version }), back)}
        />
      )}

      {(mode === "parent" || mode === "child" || mode === "partner") && (
        <AddRelativeForm
          relation={mode}
          person={person}
          byId={byId}
          onCancel={back}
          onSubmit={(input) =>
            act(
              () => addRelative({ anchorId: person.id, relation: mode, ...input }),
              back,
            )
          }
        />
      )}

      {mode === "remove" && (
        <div>
          <h3>Remove {d.name}?</h3>
          <p>These relationships are affected:</p>
          <ul>
            {person.rels.parents.map((id) => (
              <li key={`p${id}`}>Child of {name(id)}</li>
            ))}
            {person.rels.spouses.map((id) => (
              <li key={`s${id}`}>Partner of {name(id)}</li>
            ))}
            {person.rels.children.map((id) => (
              <li key={`c${id}`}>Parent of {name(id)}</li>
            ))}
            {person.rels.parents.length + person.rels.spouses.length + person.rels.children.length === 0 && (
              <li>None</li>
            )}
          </ul>
          <p className="muted">
            Their links are kept. If removing them would split the tree, they appear as “Unknown”. You can restore
            them from the Removed page.
          </p>
          <div className="row">
            <button
              className="danger"
              disabled={busy}
              onClick={() => act(() => removePerson({ id: person.id, version: d.version }))}
            >
              Remove
            </button>
            <button onClick={back} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {mode === "order" && <SiblingOrder parent={person} byId={byId} onDone={back} />}

      {mode === "view" && !isAdmin && person.rels.children.length > 1 && (
        <p className="muted">Children are shown in the order an admin has set.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

type AdminLinkActions = {
  busy: boolean;
  setType: (parentId: string, type: ParentType) => void;
  unlinkParent: (parentId: string) => void;
  unlinkChild: (childId: string) => void;
  unlinkPartner: (otherId: string) => void;
};

function RelativeLists({
  person,
  name,
  onSelect,
  admin,
}: {
  person: ChartPerson;
  name: (id: string) => string;
  onSelect: (id: string) => void;
  admin?: AdminLinkActions;
}) {
  const section = (title: string, ids: string[], render: (id: string) => React.ReactNode) =>
    ids.length > 0 && (
      <>
        <h3>{title}</h3>
        <ul style={{ paddingLeft: 18, margin: 0 }}>
          {ids.map((id) => (
            <li key={id} style={{ marginBottom: 4 }}>
              <button className="link" onClick={() => onSelect(id)}>
                {name(id)}
              </button>
              {render(id)}
            </li>
          ))}
        </ul>
      </>
    );

  const unlink = (fn: () => void, label: string) =>
    admin && (
      <button
        className="link"
        disabled={admin.busy}
        title={label}
        onClick={() => {
          if (confirm(`${label}? Both people stay in the tree.`)) fn();
        }}
      >
        ✕
      </button>
    );

  return (
    <>
      {section("Parents", person.rels.parents, (id) => {
        const type = person.data.parentTypes[id] ?? "birth";
        return admin ? (
          <>
            {" "}
            <select
              aria-label={`Relationship to ${name(id)}`}
              value={type}
              disabled={admin.busy}
              onChange={(e) => admin.setType(id, e.target.value as ParentType)}
              style={{ width: "auto", minHeight: 32, padding: "2px 6px" }}
            >
              {Object.entries(TYPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            {unlink(() => admin.unlinkParent(id), `Unlink ${name(id)} as parent`)}
          </>
        ) : (
          type !== "birth" && <span className="muted"> ({TYPE_LABEL[type].toLowerCase()})</span>
        );
      })}
      {section("Partners", person.rels.spouses, (id) =>
        admin ? unlink(() => admin.unlinkPartner(id), `Unlink partner ${name(id)}`) : null,
      )}
      {section("Children", person.rels.children, (id) =>
        admin ? unlink(() => admin.unlinkChild(id), `Unlink child ${name(id)}`) : null,
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

type AddInput = {
  existingId?: string;
  newPerson?: Fields;
  parentType?: ParentType;
  otherParentId?: string;
  otherParentType?: ParentType;
};

function AddRelativeForm({
  relation,
  person,
  byId,
  onSubmit,
  onCancel,
}: {
  relation: "parent" | "child" | "partner";
  person: ChartPerson;
  byId: Map<string, ChartPerson>;
  onSubmit: (input: AddInput) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [source, setSource] = useState<"new" | "existing">("new");
  const [fields, setFields] = useState<Fields>({ name: "", gender: "U", deceased: false });
  const [existingId, setExistingId] = useState("");
  const [parentType, setParentTypeValue] = useState<ParentType>("birth");
  const [otherParentId, setOtherParentId] = useState(person.rels.spouses[0] ?? "");
  const [pending, setPending] = useState(false);

  const already = new Set([person.id, ...person.rels.parents, ...person.rels.children, ...person.rels.spouses]);
  const candidates = [...byId.values()]
    .filter((p) => !p.data.placeholder && !already.has(p.id))
    .sort((a, b) => a.data.name.localeCompare(b.data.name));
  const title = { parent: "Add parent", child: "Add child", partner: "Add partner" }[relation];
  const canSubmit = source === "new" ? fields.name.trim().length > 0 : Boolean(existingId);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        await onSubmit({
          ...(source === "new" ? { newPerson: { ...fields, name: fields.name.trim() } } : { existingId }),
          parentType,
          ...(relation === "child" && otherParentId ? { otherParentId, otherParentType: parentType } : {}),
        });
        setPending(false);
      }}
    >
      <h3>
        {title} for {person.data.name}
      </h3>
      <div className="row">
        <label className="inline">
          <input type="radio" checked={source === "new"} onChange={() => setSource("new")} /> New person
        </label>
        <label className="inline">
          <input
            type="radio"
            checked={source === "existing"}
            onChange={() => setSource("existing")}
            disabled={candidates.length === 0}
          />{" "}
          Someone in the tree
        </label>
      </div>

      {source === "new" ? (
        <PersonFieldsForm embedded submitLabel="" onSubmit={async () => true} onChange={setFields} />
      ) : (
        <>
          <label htmlFor="existing">Person</label>
          <select id="existing" value={existingId} onChange={(e) => setExistingId(e.target.value)} required>
            <option value="">Choose…</option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {p.data.name} (gen {p.data.generation})
              </option>
            ))}
          </select>
        </>
      )}

      {relation !== "partner" && (
        <>
          <label htmlFor="ptype">Relationship</label>
          <select id="ptype" value={parentType} onChange={(e) => setParentTypeValue(e.target.value as ParentType)}>
            {Object.entries(TYPE_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </>
      )}

      {relation === "child" && person.rels.spouses.length > 0 && (
        <>
          <label htmlFor="other">Other parent</label>
          <select id="other" value={otherParentId} onChange={(e) => setOtherParentId(e.target.value)}>
            {person.rels.spouses.map((id) => (
              <option key={id} value={id}>
                {byId.get(id)?.data.name ?? "Unknown"}
              </option>
            ))}
            <option value="">None / not in the tree</option>
          </select>
        </>
      )}

      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" className="primary" disabled={pending || !canSubmit}>
          {pending ? "Saving…" : "Add"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>
    </form>
  );
}
