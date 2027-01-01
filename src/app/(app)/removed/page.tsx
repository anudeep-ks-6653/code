import { requireAdminPage } from "@/lib/auth";
import { listRemoved } from "@/lib/family-data";
import RemovedList from "./RemovedList";

export default async function RemovedPage() {
  await requireAdminPage();
  const removed = await listRemoved();
  return (
    <div className="page">
      <h1>Removed members</h1>
      <p className="muted">
        Removed people are hidden from the tree (or shown as “Unknown” if they connect two parts of it). Restore brings
        them back with all their links. Delete permanently erases the person and their links for good.
      </p>
      <RemovedList items={removed.map((r) => ({ id: r.id, name: r.name, deletedAt: r.deletedAt?.toISOString() ?? "" }))} />
    </div>
  );
}
