import assert from "node:assert/strict";
import { test } from "node:test";
import { buildChartData, checkNewParentLink, computeGenerations, findPlaceholders, type PersonRow } from "../src/lib/tree";

const p = (id: string, extra: Partial<PersonRow> = {}): PersonRow => ({
  id, name: id, gender: "U", deceased: false, siblingOrder: 0, deletedAt: null, version: 1, ...extra,
});
const L = (parentId: string, childId: string, type: "birth" | "adoptive" | "step" = "birth") => ({ parentId, childId, type });
const S = (a: string, b: string) => ({ personAId: a < b ? a : b, personBId: a < b ? b : a });

test("children sit below parents and partners share a level", () => {
  const g = computeGenerations(["gp", "gm", "dad", "mum", "kid"], [L("gp", "dad"), L("gm", "dad"), L("dad", "kid"), L("mum", "kid")], [S("gp", "gm"), S("dad", "mum")]);
  assert.equal(g.get("gp"), 1);
  assert.equal(g.get("dad"), 2);
  assert.equal(g.get("mum"), 2);
  assert.equal(g.get("kid"), 3);
});

test("in-laws' parents are pulled down to sit above their child", () => {
  // Top: a → b. b marries c. c's parents are d (no ancestors).
  const g = computeGenerations(["a", "b", "c", "d", "e"], [L("a", "b"), L("d", "c"), L("b", "e"), L("c", "e")], [S("b", "c")]);
  assert.equal(g.get("a"), 1);
  assert.equal(g.get("d"), 1);
  assert.equal(g.get("c"), 2);
  assert.equal(g.get("e"), 3);
});

test("rejects a third birth parent, duplicates and cycles", () => {
  const links = [L("a", "c"), L("b", "c")];
  assert.match(checkNewParentLink("x", "c", "birth", links)!, /two birth parents/);
  assert.equal(checkNewParentLink("x", "c", "step", links), null);
  assert.match(checkNewParentLink("a", "c", "step", links)!, /already exists/);
  assert.match(checkNewParentLink("c", "a", "birth", links)!, /own ancestor/);
  assert.match(checkNewParentLink("a", "a", "birth", links)!, /own parent/);
});

test("removing a middle generation leaves an Unknown placeholder", () => {
  const people = [p("gp"), p("mid", { deletedAt: new Date() }), p("kid")];
  const links = [L("gp", "mid"), L("mid", "kid")];
  assert.deepEqual([...findPlaceholders(people, links, [])], ["mid"]);
  const data = buildChartData(people, links, []);
  const mid = data.find((d) => d.id === "mid")!;
  assert.equal(mid.data.placeholder, true);
  assert.equal(mid.data.name, "Unknown");
});

test("removing a leaf hides them completely", () => {
  const people = [p("a"), p("b", { deletedAt: new Date() })];
  const data = buildChartData(people, [L("a", "b")], []);
  assert.deepEqual(data.map((d) => d.id), ["a"]);
  assert.deepEqual(data[0].rels.children, []);
});

test("children are listed in sibling order; half-siblings keep their parents", () => {
  const people = [p("dad"), p("m1"), p("m2"), p("x", { siblingOrder: 2 }), p("y", { siblingOrder: 1 })];
  const data = buildChartData(people, [L("dad", "x"), L("m1", "x"), L("dad", "y"), L("m2", "y")], [S("dad", "m1"), S("dad", "m2")]);
  const dad = data.find((d) => d.id === "dad")!;
  assert.deepEqual(dad.rels.children, ["y", "x"]);
  assert.deepEqual(data.find((d) => d.id === "y")!.rels.parents.sort(), ["dad", "m2"]);
});

test("in-laws: spouse's parents and siblings, children's spouses, siblings' spouses", async () => {
  const { inLawsOf, inLawLabel } = await import("../src/lib/tree");
  const people = [
    p("me"), p("wife", { gender: "F" }), p("fil", { gender: "M" }), p("mil", { gender: "F" }),
    p("wifeBro", { gender: "M" }), p("son", { gender: "M" }), p("dil", { gender: "F" }),
    p("mySis", { gender: "F" }), p("sisHusband", { gender: "M" }), p("myDad", { gender: "M" }),
  ];
  const links = [
    L("fil", "wife"), L("mil", "wife"), L("fil", "wifeBro"), L("mil", "wifeBro"),
    L("me", "son"), L("wife", "son"), L("myDad", "me"), L("myDad", "mySis"),
  ];
  const partners = [S("me", "wife"), S("fil", "mil"), S("son", "dil"), S("mySis", "sisHusband")];
  const data = buildChartData(people, links, partners);
  const byId = new Map(data.map((d) => [d.id, d]));
  const got = inLawsOf("me", byId).map((x) => `${x.id}:${inLawLabel(x.kind, byId.get(x.id)!.data.gender)}`);
  assert.deepEqual(got, [
    "fil:father-in-law", "mil:mother-in-law",
    "sisHusband:brother-in-law", "wifeBro:brother-in-law",
    "dil:daughter-in-law",
  ]);
});
