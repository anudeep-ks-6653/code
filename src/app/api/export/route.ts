import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { loadFamily } from "@/lib/family-data";

/** JSON backup of people and relationships (accounts are never exported). Admins only. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const { people, links, partners } = await loadFamily();
  const body = JSON.stringify(
    { format: "family-tree-backup", version: 1, exportedAt: new Date().toISOString(), people, parentChild: links, partnerships: partners },
    null,
    2,
  );
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="family-tree-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
