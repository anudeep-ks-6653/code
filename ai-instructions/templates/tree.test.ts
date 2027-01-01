// Template: unit test for pure tree logic. Copy into tests/tree.test.ts (or a new
// tests/*.test.ts file) and run `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildChartData, type PersonRow } from "../src/lib/tree";

const p = (id: string, extra: Partial<PersonRow> = {}): PersonRow => ({
  id, name: id, gender: "U", deceased: false, siblingOrder: 0, deletedAt: null, version: 1, ...extra,
});
const L = (parentId: string, childId: string, type: "birth" | "adoptive" | "step" = "birth") => ({ parentId, childId, type });

test("describe the rule in plain words", () => {
  const data = buildChartData([p("mum"), p("kid")], [L("mum", "kid")], []);
  const kid = data.find((d) => d.id === "kid")!;
  assert.deepEqual(kid.rels.parents, ["mum"]);
});
