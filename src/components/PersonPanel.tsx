"use client";

import { useState } from "react";
import {
  addRelative,
  removeParentLink,
  removePartnership,
  removePerson,
  setParentLinkNotes,
  setParentType,
  setPartnershipNotes,
  updatePerson,
} from "@/actions/people";
import type { ParentType } from "@/db/schema";
import type { ActionResult } from "@/lib/result";
import { inLawLabel, inLawsOf, type ChartPerson } from "@/lib/tree";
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
const SPOUSE_LABEL = { F: "Wife", M: "Husband", U: "Spouse" } as const;
const MAX_ROWS = 20; // matches the server's limit for one save
const NO_OTHER_PARENT = "__none";
const emptyFields = (): Fields => ({ name: "", gender: "U", deceased: false });

export default function PersonPanel({ person, byId, isAdmin, onSelect }: Props) {
  const [mode, setMode] = useState<Mode>("view");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = (id: string) => byId.get(id)?.data.name ?? "Unknown";
  const spouseLabel = (id: string) => SPOUSE_LABEL[byId.get(id)?.data.gender ?? "U"];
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
        <RelativeLists person={person} byId={byId} name={name} spouseLabel={spouseLabel} onSelect={onSelect} />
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
      {d.notes && mode !== "edit" && <p className="note person-note">{d.notes}</p>}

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
              <button onClick={() => setMode("partner")}>Add spouse</button>
              {person.rels.children.length > 1 && <button onClick={() => setMode("order")}>Order children</button>}
              <button className="danger" onClick={() => setMode("remove")}>
                Remove
              </button>
            </div>
          )}
          <RelativeLists
            person={person}
            byId={byId}
            name={name}
            spouseLabel={spouseLabel}
            onSelect={onSelect}
            admin={
              isAdmin
                ? {
                    busy,
                    setType: (parentId, type) => act(() => setParentType({ parentId, childId: person.id, type })),
                    unlinkParent: (parentId) => act(() => removeParentLink({ parentId, childId: person.id })),
                    unlinkChild: (childId) => act(() => removeParentLink({ parentId: person.id, childId })),
                    unlinkPartner: (otherId) => act(() => removePartnership({ a: person.id, b: otherId })),
                    saveParentNote: (parentId, notes) =>
                      act(() => setParentLinkNotes({ parentId, childId: person.id, notes })),
                    saveChildNote: (childId, notes) =>
                      act(() => setParentLinkNotes({ parentId: person.id, childId, notes })),
                    saveSpouseNote: (spouseId, notes) =>
                      act(() => setPartnershipNotes({ a: person.id, b: spouseId, notes })),
                  }
                : undefined
            }
          />
        </>
      )}

      {mode === "edit" && (
        <PersonFieldsForm
          initial={{ name: d.name, gender: d.gender, deceased: d.deceased, notes: d.notes }}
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
              <li key={`s${id}`}>
                {SPOUSE_LABEL[d.gender]} of {name(id)}
              </li>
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
  saveParentNote: (parentId: string, notes: string) => Promise<boolean>;
  saveChildNote: (childId: string, notes: string) => Promise<boolean>;
  saveSpouseNote: (spouseId: string, notes: string) => Promise<boolean>;
  setType: (parentId: string, type: ParentType) => void;
  unlinkParent: (parentId: string) => void;
  unlinkChild: (childId: string) => void;
  unlinkPartner: (otherId: string) => void;
};

function RelativeLists({
  person,
  byId,
  name,
  spouseLabel,
  onSelect,
  admin,
}: {
  person: ChartPerson;
  byId: Map<string, ChartPerson>;
  name: (id: string) => string;
  spouseLabel: (id: string) => string;
  onSelect: (id: string) => void;
  admin?: AdminLinkActions;
}) {
  // Derived from what's shown in the tree (removed people are left out).
  const inLaws = inLawsOf(person.id, byId);
  const inLawKind = new Map(inLaws.map((x) => [x.id, x.kind]));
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
            <NoteLine
              note={person.data.parentNotes[id]}
              what={`${name(id)} as parent`}
              onSave={(n) => admin.saveParentNote(id, n)}
            />
          </>
        ) : (
          <>
            {type !== "birth" && <span className="muted"> ({TYPE_LABEL[type].toLowerCase()})</span>}
            <NoteLine note={person.data.parentNotes[id]} what="" />
          </>
        );
      })}
      {section(person.rels.spouses.length > 1 ? "Spouses" : "Spouse", person.rels.spouses, (id) => (
        <>
          <span className="muted"> ({spouseLabel(id).toLowerCase()})</span>
          {admin && unlink(() => admin.unlinkPartner(id), `Unlink ${spouseLabel(id).toLowerCase()} ${name(id)}`)}
          <NoteLine
            note={person.data.spouseNotes[id]}
            what={`the relationship with ${name(id)}`}
            onSave={admin ? (n) => admin.saveSpouseNote(id, n) : undefined}
          />
        </>
      ))}
      {section("Children", person.rels.children, (id) => (
        <>
          {admin && unlink(() => admin.unlinkChild(id), `Unlink child ${name(id)}`)}
          <NoteLine
            note={person.data.childNotes[id]}
            what={`${name(id)} as child`}
            onSave={admin ? (n) => admin.saveChildNote(id, n) : undefined}
          />
        </>
      ))}
      {section(
        "In-laws",
        inLaws.map((x) => x.id),
        (id) => (
          <span className="muted">
            {" "}
            ({inLawLabel(inLawKind.get(id)!, byId.get(id)?.data.gender ?? "U")})
          </span>
        ),
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

type AddInput = {
  existingId?: string;
  newPeople?: Fields[];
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
  // Several new people can be added in one go; each row gets a stable key.
  const [rows, setRows] = useState<{ key: number; fields: Fields }[]>([{ key: 0, fields: emptyFields() }]);
  const [nextKey, setNextKey] = useState(1);
  const [existingId, setExistingId] = useState("");
  const [parentType, setParentTypeValue] = useState<ParentType>("birth");
  // One spouse: the child is mapped to them automatically. Several: the admin must pick one.
  const spouses = person.rels.spouses;
  const [otherParentId, setOtherParentId] = useState(spouses.length === 1 ? spouses[0] : "");
  const needsOtherParent = relation === "child" && spouses.length > 1 && otherParentId === "";
  const [pending, setPending] = useState(false);

  const already = new Set([person.id, ...person.rels.parents, ...person.rels.children, ...person.rels.spouses]);
  const candidates = [...byId.values()]
    .filter((p) => !p.data.placeholder && !already.has(p.id))
    .sort((a, b) => a.data.name.localeCompare(b.data.name));
  const noun = { parent: ["parent", "parents"], child: ["child", "children"], partner: ["spouse", "spouses"] }[relation];
  const maxRows = relation === "parent" ? Math.max(0, 2 - person.rels.parents.length) || 1 : MAX_ROWS;
  const title = `Add ${source === "new" && rows.length > 1 ? noun[1] : noun[0]}`;
  const named = rows.map((r) => ({ ...r.fields, name: r.fields.name.trim() })).filter((f) => f.name);
  const canSubmit = (source === "new" ? named.length > 0 : Boolean(existingId)) && !needsOtherParent;
  const submitLabel =
    source === "new" && named.length > 1 ? `Add ${named.length} ${noun[1]}` : `Add ${noun[0]}`;

  const updateRow = (key: number, fields: Fields) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, fields } : r)));
  const addRow = () => {
    setRows((rs) => [...rs, { key: nextKey, fields: emptyFields() }]);
    setNextKey((k) => k + 1);
  };
  const removeRow = (key: number) => setRows((rs) => rs.filter((r) => r.key !== key));

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        await onSubmit({
          ...(source === "new" ? { newPeople: named } : { existingId }),
          parentType,
          ...(relation === "child" && otherParentId && otherParentId !== NO_OTHER_PARENT
            ? { otherParentId, otherParentType: parentType }
            : {}),
        });
        setPending(false);
      }}
    >
      <h3>
        {title} for {person.data.name}
      </h3>
      <div className="row">
        <label className="inline">
          <input type="radio" checked={source === "new"} onChange={() => setSource("new")} /> New{" "}
          {maxRows > 1 ? "people" : "person"}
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
        <>
          {rows.map((row, i) => (
            <fieldset key={row.key}>
              <legend>
                {rows.length > 1 ? `${noun[0][0].toUpperCase()}${noun[0].slice(1)} ${i + 1}` : "Details"}
              </legend>
              <PersonFieldsForm
                embedded
                submitLabel=""
                initial={row.fields}
                onSubmit={async () => true}
                onChange={(f) => updateRow(row.key, f)}
              />
              {rows.length > 1 && (
                <button type="button" className="link" onClick={() => removeRow(row.key)}>
                  Remove this {noun[0]}
                </button>
              )}
            </fieldset>
          ))}
          {rows.length < maxRows && (
            <button type="button" onClick={addRow}>
              + Add another {noun[0]}
            </button>
          )}
          {rows.length > 1 && (
            <p className="muted">
              Everyone here is added with the same relationship{relation === "child" ? " and other parent" : ""}. Blank
              rows are skipped.{relation === "child" ? " Children are placed in the order listed." : ""}
            </p>
          )}
        </>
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

      {relation === "child" && spouses.length > 0 && (
        <>
          <label htmlFor="other">
            {spouses.length > 1 ? `Which spouse is the other parent?` : "Other parent"}
          </label>
          <select
            id="other"
            value={otherParentId}
            onChange={(e) => setOtherParentId(e.target.value)}
            aria-invalid={needsOtherParent}
            required={spouses.length > 1}
          >
            {spouses.length > 1 && (
              <option value="" disabled>
                Choose a spouse…
              </option>
            )}
            {spouses.map((id) => {
              const sp = byId.get(id);
              return (
                <option key={id} value={id}>
                  {sp?.data.name ?? "Unknown"} ({SPOUSE_LABEL[sp?.data.gender ?? "U"].toLowerCase()})
                </option>
              );
            })}
            <option value={NO_OTHER_PARENT}>No other parent in the tree</option>
          </select>
          {spouses.length === 1 && otherParentId === spouses[0] && (
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {source === "new" && named.length > 1 ? "They" : "The child"} will be added to both{" "}
              {person.data.name} and {byId.get(spouses[0])?.data.name ?? "their spouse"}.
            </p>
          )}
          {needsOtherParent && (
            <p className="error" style={{ margin: "4px 0 0" }}>
              {person.data.name} has {spouses.length} spouses. Choose which one is the other parent.
            </p>
          )}
        </>
      )}

      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" className="primary" disabled={pending || !canSubmit}>
          {pending ? "Saving…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

/**
 * A relationship note under a relative's name. Everyone sees the note; admins
 * (when `onSave` is given) can add, edit or clear it in place.
 */
function NoteLine({
  note,
  what,
  onSave,
}: {
  note?: string;
  what: string;
  onSave?: (notes: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note ?? "");
  const [saving, setSaving] = useState(false);

  if (editing && onSave) {
    return (
      <div className="note-editor">
        <textarea
          rows={2}
          maxLength={2000}
          value={draft}
          autoFocus
          aria-label={`Note about ${what}`}
          placeholder="e.g. Married 1975 in Chennai"
          onChange={(e) => setDraft(e.target.value)}
        />
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              const ok = await onSave(draft);
              setSaving(false);
              if (ok) setEditing(false);
            }}
          >
            {saving ? "Saving…" : "Save note"}
          </button>
          <button type="button" disabled={saving} onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {note && <span className="note rel-note">{note}</span>}
      {onSave && (
        <button
          type="button"
          className="link note-link"
          onClick={() => {
            setDraft(note ?? "");
            setEditing(true);
          }}
        >
          {note ? "Edit note" : "+ Note"}
        </button>
      )}
    </>
  );
}
