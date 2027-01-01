import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGedcom } from "../src/lib/gedcom";

const sample = `0 HEAD
1 SOUR FamilyEcho
1 GEDC
2 VERS 5.5.1
0 @I1@ INDI
1 NAME John /Doe/
1 SEX M
1 BIRT
2 DATE 1 JAN 1950
0 @I2@ INDI
1 NAME Jane /Roe/
1 SEX F
1 DEAT Y
0 @I3@ INDI
1 NAME Sam /Doe/
1 FAMC @F1@
2 PEDI adopted
0 @I4@ INDI
1 NAME Ann /Doe/
1 SEX F
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I4@
1 CHIL @I3@
0 TRLR`;

test("maps names, sex, death, partners and children in file order", () => {
  const r = parseGedcom(sample);
  assert.deepEqual(r.errors, []);
  assert.equal(r.people.length, 4);
  const byRef = new Map(r.people.map((p) => [p.ref, p]));
  assert.equal(byRef.get("@I1@")!.name, "John Doe");
  assert.equal(byRef.get("@I2@")!.deceased, true);
  assert.equal(byRef.get("@I3@")!.gender, "U");
  assert.equal(byRef.get("@I4@")!.siblingOrder, 0);
  assert.equal(byRef.get("@I3@")!.siblingOrder, 1);
  assert.equal(r.partners.length, 1);
  assert.equal(r.links.length, 4);
  assert.ok(r.links.filter((l) => l.childRef === "@I3@").every((l) => l.type === "adoptive"));
});

test("reports a third birth parent as an error", () => {
  const bad = `0 HEAD
0 @A@ INDI
1 NAME A
0 @B@ INDI
1 NAME B
0 @C@ INDI
1 NAME C
0 @K@ INDI
1 NAME K
0 @F1@ FAM
1 HUSB @A@
1 WIFE @B@
1 CHIL @K@
0 @F2@ FAM
1 HUSB @C@
1 CHIL @K@
0 TRLR`;
  const r = parseGedcom(bad);
  assert.ok(r.errors.some((e) => /two birth parents/.test(e)));
});

test("flags possible duplicates", () => {
  const dup = `0 HEAD
0 @A@ INDI
1 NAME Pat /Smith/
0 @B@ INDI
1 NAME pat  smith
0 TRLR`;
  assert.equal(parseGedcom(dup).possibleDuplicates.length, 1);
});
