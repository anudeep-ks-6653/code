"use client";

import { useId, useState } from "react";
import type { Gender } from "@/db/schema";

export type Fields = { name: string; gender: Gender; deceased: boolean; notes?: string };

type Props = {
  initial?: Fields;
  submitLabel: string;
  onSubmit: (fields: Fields) => Promise<boolean>;
  onCancel?: () => void;
  /** Render without a <form> so it can sit inside another form. */
  embedded?: boolean;
  onChange?: (fields: Fields) => void;
};

export default function PersonFieldsForm({ initial, submitLabel, onSubmit, onCancel, embedded, onChange }: Props) {
  const uid = useId();
  const [fields, setFields] = useState<Fields>(initial ?? { name: "", gender: "U", deceased: false });
  const [pending, setPending] = useState(false);

  const update = (patch: Partial<Fields>) => {
    const next = { ...fields, ...patch };
    setFields(next);
    onChange?.(next);
  };

  const body = (
    <>
      <label htmlFor={`${uid}-name`}>Name</label>
      <input
        id={`${uid}-name`}
        type="text"
        value={fields.name}
        maxLength={200}
        required
        onChange={(e) => update({ name: e.target.value })}
      />
      <label htmlFor={`${uid}-gender`}>Gender</label>
      <select id={`${uid}-gender`} value={fields.gender} onChange={(e) => update({ gender: e.target.value as Gender })}>
        <option value="F">Female</option>
        <option value="M">Male</option>
        <option value="U">Not stated</option>
      </select>
      <label className="inline">
        <input type="checkbox" checked={fields.deceased} onChange={(e) => update({ deceased: e.target.checked })} />
        Deceased
      </label>
      <label htmlFor={`${uid}-notes`}>
        Notes <span className="muted">(optional)</span>
      </label>
      <textarea
        id={`${uid}-notes`}
        rows={3}
        maxLength={2000}
        value={fields.notes ?? ""}
        placeholder="Anything worth remembering — nickname, occupation, where they lived…"
        onChange={(e) => update({ notes: e.target.value })}
      />
    </>
  );

  if (embedded) return body;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const ok = await onSubmit({ ...fields, name: fields.name.trim() });
        setPending(false);
        if (ok && !initial) setFields({ name: "", gender: "U", deceased: false });
      }}
    >
      {body}
      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" className="primary" disabled={pending || !fields.name.trim()}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
