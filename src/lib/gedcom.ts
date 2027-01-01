/**
 * Minimal GEDCOM 5.5 reader for Family Echo exports. Keeps only what the app stores:
 * names, sex, whether a death is recorded, partnerships and children (in file order).
 * Birth dates, places, addresses, contact details, photos and notes are dropped.
 */
import type { Gender, ParentType } from "@/db/schema";
import { checkNewParentLink, type LinkRow } from "./tree";

type Node = { level: number; xref?: string; tag: string; value: string; children: Node[] };

export type ImportPerson = { ref: string; name: string; gender: Gender; deceased: boolean; siblingOrder: number };
export type ImportPreview = {
  people: ImportPerson[];
  links: { parentRef: string; childRef: string; type: ParentType }[];
  partners: { aRef: string; bRef: string }[];
  possibleDuplicates: string[][];
  errors: string[];
  warnings: string[];
};

const LINE = /^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?:\s(.*))?$/;

function parseTree(text: string): { roots: Node[]; errors: string[] } {
  const roots: Node[] = [];
  const stack: Node[] = [];
  const errors: string[] = [];
  const lines = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  lines.forEach((raw, i) => {
    if (!raw.trim()) return;
    const m = LINE.exec(raw);
    if (!m) {
      if (errors.length < 20) errors.push(`Line ${i + 1} isn't valid GEDCOM.`);
      return;
    }
    const node: Node = { level: Number(m[1]), xref: m[2], tag: m[3].toUpperCase(), value: (m[4] ?? "").trim(), children: [] };
    while (stack.length && stack[stack.length - 1].level >= node.level) stack.pop();
    if (node.level === 0) roots.push(node);
    else if (stack.length) stack[stack.length - 1].children.push(node);
    stack.push(node);
  });
  return { roots, errors };
}

const child = (n: Node, tag: string) => n.children.find((c) => c.tag === tag);
const childrenOf = (n: Node, tag: string) => n.children.filter((c) => c.tag === tag);

function personName(indi: Node): string {
  const nameNode = child(indi, "NAME");
  let name = nameNode?.value.replace(/\//g, " ").replace(/\s+/g, " ").trim() ?? "";
  if (!name && nameNode) {
    name = [child(nameNode, "GIVN")?.value, child(nameNode, "SURN")?.value].filter(Boolean).join(" ").trim();
  }
  return name || "Unnamed";
}

function mapPedigree(value: string | undefined): ParentType | undefined {
  const v = value?.trim().toLowerCase();
  if (!v) return undefined;
  if (v.startsWith("adopt") || v === "foster") return "adoptive";
  if (v.startsWith("step")) return "step";
  if (v === "birth" || v === "natural" || v === "biological") return "birth";
  return undefined;
}

export function parseGedcom(text: string): ImportPreview {
  const { roots, errors } = parseTree(text);
  const warnings: string[] = [];
  if (!roots.some((r) => r.tag === "HEAD")) errors.push("This doesn't look like a GEDCOM file (no header).");

  const people: ImportPerson[] = [];
  const indiById = new Map<string, Node>();
  for (const r of roots.filter((r) => r.tag === "INDI")) {
    if (!r.xref) continue;
    indiById.set(r.xref, r);
    const sex = child(r, "SEX")?.value.toUpperCase();
    people.push({
      ref: r.xref,
      name: personName(r),
      gender: sex === "M" ? "M" : sex === "F" ? "F" : "U",
      deceased: Boolean(child(r, "DEAT")),
      siblingOrder: 0,
    });
  }
  const personByRef = new Map(people.map((p) => [p.ref, p]));

  const links: LinkRow[] = [];
  const partners: ImportPreview["partners"] = [];
  const partnerKeys = new Set<string>();
  const ordered = new Set<string>();

  for (const fam of roots.filter((r) => r.tag === "FAM")) {
    const parentRefs = ["HUSB", "WIFE"]
      .map((tag) => ({ tag, ref: child(fam, tag)?.value }))
      .filter((p): p is { tag: string; ref: string } => Boolean(p.ref));
    for (const p of parentRefs) {
      if (!personByRef.has(p.ref)) errors.push(`Family ${fam.xref ?? "?"} refers to a missing person ${p.ref}.`);
    }
    const validParents = parentRefs.filter((p) => personByRef.has(p.ref));
    if (validParents.length === 2) {
      const [a, b] = [validParents[0].ref, validParents[1].ref].sort();
      const key = `${a}|${b}`;
      if (a !== b && !partnerKeys.has(key)) {
        partnerKeys.add(key);
        partners.push({ aRef: a, bRef: b });
      }
    }

    childrenOf(fam, "CHIL").forEach((chil, index) => {
      const childRef = chil.value;
      const childPerson = personByRef.get(childRef);
      if (!childPerson) {
        errors.push(`Family ${fam.xref ?? "?"} lists a missing child ${childRef}.`);
        return;
      }
      if (!ordered.has(childRef)) {
        childPerson.siblingOrder = index;
        ordered.add(childRef);
      }
      // Pedigree from the child's FAMC record, or _FREL/_MREL on the CHIL line.
      const famc = childrenOf(indiById.get(childRef)!, "FAMC").find((f) => f.value === fam.xref);
      const pedi = mapPedigree(famc && child(famc, "PEDI")?.value);
      for (const p of validParents) {
        const specific = mapPedigree(child(chil, p.tag === "HUSB" ? "_FREL" : "_MREL")?.value);
        const type = specific ?? pedi ?? "birth";
        const error = checkNewParentLink(p.ref, childRef, type, links);
        if (error?.startsWith("That parent link already exists")) continue;
        if (error) {
          errors.push(`${childPerson.name}: ${error}`);
          continue;
        }
        links.push({ parentId: p.ref, childId: childRef, type });
      }
    });
  }

  // Same name (ignoring case and spacing) is flagged, not merged.
  const byName = new Map<string, string[]>();
  for (const p of people) {
    const key = p.name.toLowerCase().replace(/\s+/g, " ").trim();
    if (key === "unnamed") continue;
    byName.set(key, [...(byName.get(key) ?? []), p.name]);
  }
  const possibleDuplicates = [...byName.values()].filter((names) => names.length > 1);
  if (people.some((p) => p.name === "Unnamed")) warnings.push("Some people have no name and will be saved as “Unnamed”.");
  if (people.length === 0) errors.push("The file has no people in it.");

  return {
    people,
    links: links.map((l) => ({ parentRef: l.parentId, childRef: l.childId, type: l.type })),
    partners,
    possibleDuplicates,
    errors: [...new Set(errors)],
    warnings,
  };
}
