"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { confirmImport, previewImport, type ImportSummary } from "@/actions/import";

export default function ImportForm() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function formData() {
    const fd = new FormData();
    const file = fileRef.current?.files?.[0];
    if (file) fd.set("file", file);
    return fd;
  }

  async function onPreview() {
    setBusy(true);
    setError(null);
    setDone(null);
    setPreview(null);
    const res = await previewImport(formData());
    setBusy(false);
    if (res.ok) setPreview(res.data!);
    else setError(res.error);
  }

  async function onConfirm() {
    setBusy(true);
    setError(null);
    const res = await confirmImport(formData());
    setBusy(false);
    if (res.ok) {
      setDone(`Imported ${res.data!.people} people.`);
      setPreview(null);
      if (fileRef.current) fileRef.current.value = "";
    } else setError(res.error);
  }

  return (
    <div>
      <label htmlFor="gedcom">GEDCOM file (.ged)</label>
      <input id="gedcom" ref={fileRef} type="file" accept=".ged,.gedcom,text/plain" onChange={() => setPreview(null)} />
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={onPreview} disabled={busy}>
          {busy && !preview ? "Reading…" : "Preview"}
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {done && (
        <p className="success">
          {done} <Link href="/">View the tree</Link>
        </p>
      )}
      {preview && (
        <div style={{ marginTop: 16 }}>
          <h3>Preview</h3>
          <ul>
            <li>{preview.people} people</li>
            <li>{preview.relationships} parent–child relationships</li>
            <li>{preview.partnerships} partnerships</li>
          </ul>
          {preview.possibleDuplicates.length > 0 && (
            <>
              <h3>Possible duplicates</h3>
              <p className="muted">These names appear more than once. They will be imported as separate people.</p>
              <ul>
                {preview.possibleDuplicates.map((names) => (
                  <li key={names[0]}>
                    {names[0]} ×{names.length}
                  </li>
                ))}
              </ul>
            </>
          )}
          {preview.warnings.map((w) => (
            <p key={w} className="muted">{w}</p>
          ))}
          {preview.errors.length > 0 ? (
            <>
              <h3>Errors</h3>
              <ul className="error">
                {preview.errors.slice(0, 50).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
              <p>Fix these in Family Echo and download the file again.</p>
            </>
          ) : (
            <button className="primary" onClick={onConfirm} disabled={busy}>
              {busy ? "Importing…" : `Import ${preview.people} people`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
