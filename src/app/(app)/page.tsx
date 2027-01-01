import TreeView from "@/components/TreeView";
import { requireUser } from "@/lib/auth";
import { loadFamily } from "@/lib/family-data";
import { buildChartData } from "@/lib/tree";

export default async function TreePage() {
  const user = await requireUser();
  const { people, links, partners } = await loadFamily();
  const data = buildChartData(people, links, partners);
  return <TreeView data={data} isAdmin={user.role === "admin"} />;
}
