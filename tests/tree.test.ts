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

test("tree opens from the founders; search opens the branches above a person", async () => {
  const { familyRoots, branchesToOpen, rootFor } = await import("../src/lib/tree");
  const people = [p("gp"), p("gm"), p("dad"), p("mum"), p("mumDad"), p("kid"), p("other")];
  const links = [L("gp", "dad"), L("gm", "dad"), L("mumDad", "mum"), L("dad", "kid"), L("mum", "kid")];
  const data = buildChartData(people, links, [S("gp", "gm"), S("dad", "mum")]);
  const byId = new Map(data.map((d) => [d.id, d]));
  const roots = familyRoots(byId);
  assert.equal(roots[0].label.split(" & ").sort().join("&"), "gm&gp"); // biggest family first, as one couple
  assert.equal(roots.length, 2); // gp&gm, and mum's father (mum married in, so she isn't a founder)
  assert.deepEqual([...branchesToOpen("kid", byId)].sort(), ["dad", "gm", "gp", "mum", "mumDad"]);
  assert.ok(["gp", "gm"].includes(rootFor("kid", byId, roots)));
  assert.equal(rootFor("other", byId, roots), "other");
});

test("notes: on both sides of a relationship, never sent for removed people", () => {
  const people = [p("a", { notes: "Teacher" }), p("b"), p("kid"), p("gone", { notes: "secret", deletedAt: new Date() }), p("gk")];
  const links = [
    { ...L("a", "kid"), notes: "Adopted 1990" },
    L("kid", "gone"), L("gone", "gk"), // "gone" connects kid and gk, so shows as Unknown
  ];
  const partners = [{ ...S("a", "b"), notes: "Married 1975" }];
  const byId = new Map(buildChartData(people, links, partners).map((d) => [d.id, d]));
  assert.equal(byId.get("a")!.data.notes, "Teacher");
  assert.equal(byId.get("a")!.data.spouseNotes.b, "Married 1975");
  assert.equal(byId.get("b")!.data.spouseNotes.a, "Married 1975");
  assert.equal(byId.get("kid")!.data.parentNotes.a, "Adopted 1990");
  assert.equal(byId.get("a")!.data.childNotes.kid, "Adopted 1990");
  assert.equal(byId.get("gone")!.data.placeholder, true);
  assert.equal(byId.get("gone")!.data.notes, "");
});

test("display: true couples merge into one Father & Mother card; remarried people stay separate", async () => {
  const { buildDisplayData } = await import("../src/lib/tree");
  const people = [
    p("gp", { gender: "M" }), p("gm", { gender: "F" }),
    p("son", { gender: "M" }), p("w1", { gender: "F" }), p("w2", { gender: "F" }),
    p("k1"), p("k2"), p("daughter", { gender: "F" }), p("dh", { gender: "M" }),
  ];
  const links = [L("gp", "son"), L("gm", "son"), L("gp", "daughter"), L("gm", "daughter"),
    L("son", "k1"), L("w1", "k1"), L("son", "k2"), L("w2", "k2")];
  const partners = [S("gm", "gp"), S("son", "w1"), S("son", "w2"), S("daughter", "dh")];
  const { nodes, nodeOf } = buildDisplayData(buildChartData(people, links, partners));
  const byNode = new Map(nodes.map((n) => [n.id, n]));

  const founders = byNode.get(nodeOf.get("gm")!)!;
  assert.equal(nodeOf.get("gp"), nodeOf.get("gm"));
  assert.deepEqual(founders.data.members.map((m) => [m.id, m.role]), [["gp", "Father"], ["gm", "Mother"]]);
  // Childless couple: Husband & Wife, wife listed second even though she's the blood relative.
  const dCouple = byNode.get(nodeOf.get("daughter")!)!;
  assert.deepEqual(dCouple.data.members.map((m) => [m.id, m.role]), [["dh", "Husband"], ["daughter", "Wife"]]);
  // Remarried son stays on his own card, joined to each wife by a spouse line.
  assert.equal(nodeOf.get("son"), "son");
  assert.deepEqual(byNode.get("son")!.rels.spouses.sort(), ["w1", "w2"]);
  // Founders' children point at the merged/separate nodes.
  assert.deepEqual(founders.rels.children.sort(), [nodeOf.get("daughter"), "son"].sort());
  assert.deepEqual(byNode.get(nodeOf.get("daughter")!)!.rels.parents, [nodeOf.get("gm")]);
});

test("couple under a parent: that parent's child on the left, spouse on the right", async () => {
  const { buildDisplayData, orderForParent } = await import("../src/lib/tree");
  const people = [p("mum", { gender: "F" }), p("dad", { gender: "M" }), p("girl", { gender: "F" }), p("husband", { gender: "M" })];
  const data = buildChartData(people, [L("mum", "girl"), L("dad", "girl")], [S("mum", "dad"), S("girl", "husband")]);
  const { nodes, nodeOf } = buildDisplayData(data);
  const couple = nodes.find((n) => n.id === nodeOf.get("girl"))!;
  assert.deepEqual(couple.data.members.map((m) => m.id), ["husband", "girl"]); // default: husband first
  assert.deepEqual(orderForParent(couple.data.members, ["mum", "dad"]).map((m) => m.id), ["girl", "husband"]);
  const founders = nodes.find((n) => n.id === nodeOf.get("mum"))!;
  assert.deepEqual(orderForParent(founders.data.members, []).map((m) => m.id), ["dad", "mum"]);
});

test("step-children carry their step-parents' names for the tag", async () => {
  const { buildDisplayData } = await import("../src/lib/tree");
  const people = [p("dad", { gender: "M" }), p("stepmum", { name: "Grace", gender: "F" } as never), p("kid")];
  const data = buildChartData(people, [L("dad", "kid"), L("stepmum", "kid", "step")], [S("dad", "stepmum")]);
  const { nodes, nodeOf } = buildDisplayData(data);
  const kid = nodes.find((n) => n.id === nodeOf.get("kid"))!.data.members[0];
  assert.deepEqual(kid.stepParents, ["Grace"]);
  const dad = nodes.find((n) => n.id === nodeOf.get("dad"))!.data.members.find((m) => m.id === "dad")!;
  assert.deepEqual(dad.stepParents, []);
});

test("children keep the order set with 'Order children', even across spouses", async () => {
  const { buildDisplayData, orderUnderParent } = await import("../src/lib/tree");
  const people = [
    p("dad", { gender: "M" }), p("w1", { gender: "F" }), p("w2", { gender: "F" }),
    p("older", { siblingOrder: 0 }), p("middle", { siblingOrder: 1 }), p("youngest", { siblingOrder: 2 }),
  ];
  const links = [L("dad", "older"), L("w2", "older"), L("dad", "middle"), L("w1", "middle"), L("dad", "youngest"), L("w2", "youngest")];
  const { nodes, nodeOf } = buildDisplayData(buildChartData(people, links, [S("dad", "w1"), S("dad", "w2")]));
  const byNode = new Map(nodes.map((n) => [n.id, n]));
  const kids = byNode.get("dad")!.rels.children.map((c) => byNode.get(c)!);
  const sorted = kids.sort((a, b) => orderUnderParent(a, ["dad"]) - orderUnderParent(b, ["dad"]));
  // Spouse 2's children don't jump ahead of Spouse 1's: the saved order wins.
  assert.deepEqual(sorted.map((n) => n.id), ["older", "middle", "youngest"].map((id) => nodeOf.get(id)));
});
