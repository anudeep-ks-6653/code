import { requireAdminPage } from "@/lib/auth";
import ImportForm from "./ImportForm";

export default async function ImportPage() {
  await requireAdminPage();
  return (
    <div className="page stack">
      <h1>Import and export</h1>
      <section className="card">
        <h2>Export a backup</h2>
        <p className="muted">Downloads everyone (including removed people) and all relationships as JSON. Accounts are not included.</p>
        <a className="button" href="/api/export">Download backup</a>
      </section>
      <section className="card">
        <h2>Import from Family Echo</h2>
        <ol>
          <li>In Family Echo, download the family in GEDCOM format.</li>
          <li>Choose the file below and check the preview.</li>
          <li>Confirm. Everything is saved together, or nothing is.</li>
        </ol>
        <p className="muted">
          Only names, gender, whether someone has died, partners and children are kept. Dates, places, contact details,
          photos and notes are discarded. Import only works into an empty tree.
        </p>
        <ImportForm />
      </section>
    </div>
  );
}
