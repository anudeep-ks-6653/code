/**
 * Pure tree logic shared by the server (and tests): turns database rows into the
 * format the tree view uses, works out generations and "Unknown" placeholders.
 */
import type { Gender, ParentType } from "@/db/schema";

export type PersonRow = {
  id: string;
  name: string;
  gender: Gender;
  deceased: boolean;
  siblingOrder: number;
  notes?: string | null;
  deletedAt: Date | null;
  version: number;
};
export type LinkRow = { parentId: string; childId: string; type: ParentType; notes?: string | null };
export type PartnerRow = { personAId: string; personBId: string; notes?: string | null };

export type ChartPerson = {
  id: string;
  data: {
    gender: Gender;
    name: string;
    deceased: boolean;
    generation: number;
    siblingOrder: number;
    version: number;
    /** True for a removed person kept as "Unknown" so the tree doesn't split. */
    placeholder: boolean;
    /** Relationship type to each parent, keyed by parent id. */
    parentTypes: Record<string, ParentType>;
    notes: string;
    /** Note on the link to each parent, keyed by parent id. */
    parentNotes: Record<string, string>;
    /** Note on the link to each child, keyed by child id. */
    childNotes: Record<string, string>;
    /** Note on the relationship with each spouse, keyed by spouse id. */
    spouseNotes: Record<string, string>;
  };
  rels: { parents: string[]; spouses: string[]; children: string[] };
};

export const GENERATION_COLOURS = ["#CFE2FF", "#D4EDDA", "#FFE5B4", "#E5D4F5", "#F8D7E3"] as const;
export const DECEASED_COLOUR = "#BDBDBD";

export function generationColour(generation: number) {
  return GENERATION_COLOURS[(Math.max(1, generation) - 1) % GENERATION_COLOURS.length];
}

/** Partners are stored once, smallest id first. */
export function orderPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

// ---------------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------------

/**
 * A removed person stays in the chart as "Unknown" when they connect people who
 * would otherwise fall into separate trees (e.g. a removed middle generation).
 * Connected groups of removed people are kept or dropped together.
 */
export function findPlaceholders(people: PersonRow[], links: LinkRow[], partners: PartnerRow[]): Set<string> {
  const removed = new Set(people.filter((p) => p.deletedAt).map((p) => p.id));
  if (removed.size === 0) return new Set();

  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  };
  links.forEach((l) => add(l.parentId, l.childId));
  partners.forEach((p) => add(p.personAId, p.personBId));

  // Label components of the active-only graph.
  const activeComponent = new Map<string, number>();
  let label = 0;
  for (const p of people) {
    if (removed.has(p.id) || activeComponent.has(p.id)) continue;
    const stack = [p.id];
    activeComponent.set(p.id, label);
    while (stack.length) {
      const cur = stack.pop()!;
      for (const n of adj.get(cur) ?? []) {
        if (removed.has(n) || activeComponent.has(n)) continue;
        activeComponent.set(n, label);
        stack.push(n);
      }
    }
    label++;
  }

  // For each cluster of removed people, see how many active components it touches.
  const keep = new Set<string>();
  const seen = new Set<string>();
  for (const id of removed) {
    if (seen.has(id)) continue;
    const cluster: string[] = [];
    const touched = new Set<number>();
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const cur = stack.pop()!;
      cluster.push(cur);
      for (const n of adj.get(cur) ?? []) {
        if (removed.has(n)) {
          if (!seen.has(n)) {
            seen.add(n);
            stack.push(n);
          }
        } else if (activeComponent.has(n)) {
          touched.add(activeComponent.get(n)!);
        }
      }
    }
    if (touched.size >= 2) cluster.forEach((c) => keep.add(c));
  }
  return keep;
}

// ---------------------------------------------------------------------------
// Generations
// ---------------------------------------------------------------------------

/**
 * Children sit one level below their parents and partners share a level.
 * Partners are merged into groups, levels are the longest path from the oldest
 * ancestors, then childless-of-parents groups (e.g. in-laws' parents) are pulled
 * down to sit just above their children. Returns generation numbers from 1.
 */
export function computeGenerations(ids: string[], links: LinkRow[], partners: PartnerRow[]): Map<string, number> {
  const idSet = new Set(ids);
  const parentOf = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parentOf.get(r)! !== r) r = parentOf.get(r)!;
    let c = x;
    while (parentOf.get(c)! !== r) {
      const n = parentOf.get(c)!;
      parentOf.set(c, r);
      c = n;
    }
    return r;
  };
  ids.forEach((id) => parentOf.set(id, id));
  for (const p of partners) {
    if (!idSet.has(p.personAId) || !idSet.has(p.personBId)) continue;
    const a = find(p.personAId);
    const b = find(p.personBId);
    if (a !== b) parentOf.set(a, b);
  }

  const groups = new Set(ids.map(find));
  const children = new Map<string, Set<string>>();
  const parents = new Map<string, Set<string>>();
  groups.forEach((g) => {
    children.set(g, new Set());
    parents.set(g, new Set());
  });
  for (const l of links) {
    if (!idSet.has(l.parentId) || !idSet.has(l.childId)) continue;
    const pg = find(l.parentId);
    const cg = find(l.childId);
    if (pg === cg) continue;
    children.get(pg)!.add(cg);
    parents.get(cg)!.add(pg);
  }

  // Kahn's algorithm for a topological order; longest path for levels.
  const inDeg = new Map<string, number>();
  groups.forEach((g) => inDeg.set(g, parents.get(g)!.size));
  const queue = [...groups].filter((g) => inDeg.get(g) === 0);
  const level = new Map<string, number>();
  queue.forEach((g) => level.set(g, 0));
  const order: string[] = [];
  while (queue.length) {
    const g = queue.shift()!;
    order.push(g);
    for (const c of children.get(g)!) {
      level.set(c, Math.max(level.get(c) ?? 0, level.get(g)! + 1));
      inDeg.set(c, inDeg.get(c)! - 1);
      if (inDeg.get(c) === 0) queue.push(c);
    }
  }
  // Groups caught in a cycle (only possible with odd partner links) keep a best guess.
  for (const g of groups) {
    if (!level.has(g)) level.set(g, 0);
    if (!order.includes(g)) order.push(g);
  }

  // Pull groups down towards their children. Only increases levels, never below a parent + 1.
  for (let i = order.length - 1; i >= 0; i--) {
    const g = order[i];
    const kids = [...children.get(g)!];
    if (kids.length === 0) continue;
    const minChild = Math.min(...kids.map((k) => level.get(k)!));
    if (minChild - 1 > level.get(g)!) level.set(g, minChild - 1);
  }

  // Normalise each connected family so its oldest generation is 1.
  const compOf = new Map<string, number>();
  let comp = 0;
  for (const g of groups) {
    if (compOf.has(g)) continue;
    const stack = [g];
    compOf.set(g, comp);
    while (stack.length) {
      const cur = stack.pop()!;
      for (const n of [...children.get(cur)!, ...parents.get(cur)!]) {
        if (compOf.has(n)) continue;
        compOf.set(n, comp);
        stack.push(n);
      }
    }
    comp++;
  }
  const minLevel = new Map<number, number>();
  for (const g of groups) {
    const c = compOf.get(g)!;
    minLevel.set(c, Math.min(minLevel.get(c) ?? Infinity, level.get(g)!));
  }

  const result = new Map<string, number>();
  for (const id of ids) {
    const g = find(id);
    result.set(id, level.get(g)! - minLevel.get(compOf.get(g)!)! + 1);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Chart data
// ---------------------------------------------------------------------------

export function compareSiblings(a: { siblingOrder: number; name: string }, b: { siblingOrder: number; name: string }) {
  return a.siblingOrder - b.siblingOrder || a.name.localeCompare(b.name);
}

export function buildChartData(people: PersonRow[], links: LinkRow[], partners: PartnerRow[]): ChartPerson[] {
  const placeholders = findPlaceholders(people, links, partners);
  const shown = people.filter((p) => !p.deletedAt || placeholders.has(p.id));
  const shownIds = new Set(shown.map((p) => p.id));
  const visibleLinks = links.filter((l) => shownIds.has(l.parentId) && shownIds.has(l.childId));
  const visiblePartners = partners.filter((p) => shownIds.has(p.personAId) && shownIds.has(p.personBId));
  const generations = computeGenerations([...shownIds], visibleLinks, visiblePartners);

  const byId = new Map<string, ChartPerson>();
  for (const p of shown) {
    const isPlaceholder = placeholders.has(p.id);
    byId.set(p.id, {
      id: p.id,
      data: {
        gender: isPlaceholder ? "U" : p.gender,
        // Removed people's names are never sent to the browser.
        name: isPlaceholder ? "Unknown" : p.name,
        deceased: isPlaceholder ? false : p.deceased,
        generation: generations.get(p.id) ?? 1,
        siblingOrder: p.siblingOrder,
        version: p.version,
        placeholder: isPlaceholder,
        parentTypes: {},
        // Removed people's notes are never sent to the browser either.
        notes: isPlaceholder ? "" : (p.notes ?? ""),
        parentNotes: {},
        childNotes: {},
        spouseNotes: {},
      },
      rels: { parents: [], spouses: [], children: [] },
    });
  }
  for (const l of visibleLinks) {
    byId.get(l.childId)!.rels.parents.push(l.parentId);
    byId.get(l.childId)!.data.parentTypes[l.parentId] = l.type;
    if (l.notes) {
      byId.get(l.childId)!.data.parentNotes[l.parentId] = l.notes;
      byId.get(l.parentId)!.data.childNotes[l.childId] = l.notes;
    }
    byId.get(l.parentId)!.rels.children.push(l.childId);
  }
  for (const p of visiblePartners) {
    byId.get(p.personAId)!.rels.spouses.push(p.personBId);
    byId.get(p.personBId)!.rels.spouses.push(p.personAId);
    if (p.notes) {
      byId.get(p.personAId)!.data.spouseNotes[p.personBId] = p.notes;
      byId.get(p.personBId)!.data.spouseNotes[p.personAId] = p.notes;
    }
  }
  for (const person of byId.values()) {
    person.rels.children.sort((a, b) => compareSiblings(byId.get(a)!.data, byId.get(b)!.data));
  }

  // Oldest generation first, placeholders last.
  return [...byId.values()].sort(
    (a, b) =>
      Number(a.data.placeholder) - Number(b.data.placeholder) ||
      a.data.generation - b.data.generation ||
      compareSiblings(a.data, b.data),
  );
}

// ---------------------------------------------------------------------------
// Link validation (used by the server and by the GEDCOM import)
// ---------------------------------------------------------------------------

/** True if `ancestorId` is `personId` or one of their ancestors. */
export function isAncestor(ancestorId: string, personId: string, parentsOf: (id: string) => string[]): boolean {
  const seen = new Set<string>();
  const stack = [personId];
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === ancestorId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    stack.push(...parentsOf(cur));
  }
  return false;
}

/** Returns an error message or null. Checks every rule the plan lists for a new parent → child link. */
export function checkNewParentLink(
  parentId: string,
  childId: string,
  type: ParentType,
  links: LinkRow[],
): string | null {
  if (parentId === childId) return "A person can't be their own parent.";
  if (links.some((l) => l.parentId === parentId && l.childId === childId)) return "That parent link already exists.";
  if (type === "birth" && links.filter((l) => l.childId === childId && l.type === "birth").length >= 2) {
    return "This person already has two birth parents.";
  }
  const parentsOf = (id: string) => links.filter((l) => l.childId === id).map((l) => l.parentId);
  if (isAncestor(childId, parentId, parentsOf)) return "That would make someone their own ancestor.";
  return null;
}

// ---------------------------------------------------------------------------
// In-laws (for the person panel)
// ---------------------------------------------------------------------------

export type InLawKind = "parent" | "child" | "sibling";
export type InLaw = { id: string; kind: InLawKind };

const IN_LAW_WORDS: Record<InLawKind, Record<Gender, string>> = {
  parent: { M: "father-in-law", F: "mother-in-law", U: "parent-in-law" },
  child: { M: "son-in-law", F: "daughter-in-law", U: "child-in-law" },
  sibling: { M: "brother-in-law", F: "sister-in-law", U: "sibling-in-law" },
};

export function inLawLabel(kind: InLawKind, gender: Gender) {
  return IN_LAW_WORDS[kind][gender];
}

/** People sharing at least one parent with `personId` (half-siblings included). */
export function siblingsOf(personId: string, byId: Map<string, ChartPerson>): string[] {
  const person = byId.get(personId);
  if (!person) return [];
  const out = new Set<string>();
  for (const parentId of person.rels.parents) {
    for (const childId of byId.get(parentId)?.rels.children ?? []) {
      if (childId !== personId) out.add(childId);
    }
  }
  return [...out];
}

/**
 * Parents-in-law (spouse's parents), children-in-law (children's spouses) and
 * siblings-in-law (spouse's siblings and siblings' spouses). Each person appears
 * once, under the closest kind, and "Unknown" placeholders are left out.
 */
export function inLawsOf(personId: string, byId: Map<string, ChartPerson>): InLaw[] {
  const person = byId.get(personId);
  if (!person) return [];
  const exclude = new Set([
    personId,
    ...person.rels.parents,
    ...person.rels.spouses,
    ...person.rels.children,
  ]);
  const result = new Map<string, InLawKind>();
  const add = (id: string, kind: InLawKind) => {
    const p = byId.get(id);
    if (!p || p.data.placeholder || exclude.has(id) || result.has(id)) return;
    result.set(id, kind);
  };

  for (const spouseId of person.rels.spouses) {
    byId.get(spouseId)?.rels.parents.forEach((id) => add(id, "parent"));
  }
  for (const childId of person.rels.children) {
    byId.get(childId)?.rels.spouses.forEach((id) => add(id, "child"));
  }
  for (const spouseId of person.rels.spouses) {
    siblingsOf(spouseId, byId).forEach((id) => add(id, "sibling"));
  }
  for (const siblingId of siblingsOf(personId, byId)) {
    byId.get(siblingId)?.rels.spouses.forEach((id) => add(id, "sibling"));
  }

  const order: Record<InLawKind, number> = { parent: 0, sibling: 1, child: 2 };
  return [...result.entries()]
    .map(([id, kind]) => ({ id, kind }))
    .sort((a, b) => order[a.kind] - order[b.kind] || byId.get(a.id)!.data.name.localeCompare(byId.get(b.id)!.data.name));
}

// ---------------------------------------------------------------------------
// Opening the tree from the top (founders, branches, search)
// ---------------------------------------------------------------------------

/** Everyone below `rootId` (children, grandchildren…) plus their spouses, and the root's spouses. */
export function familyOf(rootId: string, byId: Map<string, ChartPerson>): Set<string> {
  const out = new Set<string>();
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    const p = byId.get(id);
    if (!p) continue;
    p.rels.spouses.forEach((s) => out.add(s));
    stack.push(...p.rels.children);
  }
  return out;
}

export type FamilyRoot = { id: string; label: string; size: number };

/**
 * Founding couples: people with no parents in the tree who have children and didn't
 * marry into another family here. One entry
 * per couple, largest family first (that one is where the tree opens by default).
 */
export function familyRoots(byId: Map<string, ChartPerson>): FamilyRoot[] {
  const seen = new Set<string>();
  const roots: FamilyRoot[] = [];
  for (const p of byId.values()) {
    if (p.data.placeholder || p.rels.parents.length > 0 || p.rels.children.length === 0 || seen.has(p.id)) continue;
    // Someone who married into a family (their spouse has parents here) isn't a separate founder.
    if (p.rels.spouses.some((s) => (byId.get(s)?.rels.parents.length ?? 0) > 0)) continue;
    const founders = [p.id, ...p.rels.spouses.filter((s) => byId.get(s)?.rels.parents.length === 0)];
    founders.forEach((f) => seen.add(f));
    const names = founders.map((f) => byId.get(f)?.data.name ?? "Unknown");
    roots.push({ id: p.id, label: names.join(" & "), size: familyOf(p.id, byId).size });
  }
  return roots.sort((a, b) => b.size - a.size || a.label.localeCompare(b.label));
}

/** The founder whose family includes `personId` (largest family wins), or the person themselves. */
export function rootFor(personId: string, byId: Map<string, ChartPerson>, roots: FamilyRoot[]): string {
  return roots.find((r) => familyOf(r.id, byId).has(personId))?.id ?? personId;
}

/**
 * The people whose branches must be open for `personId` to be visible: every
 * ancestor (and their spouses, who share the same children) plus, for someone who
 * married in, their spouse's ancestors.
 */
export function branchesToOpen(personId: string, byId: Map<string, ChartPerson>): Set<string> {
  const out = new Set<string>();
  const visited = new Set<string>();
  const start = [personId, ...(byId.get(personId)?.rels.spouses ?? [])];
  const stack = start.flatMap((id) => byId.get(id)?.rels.parents ?? []);
  while (stack.length) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    out.add(id);
    const p = byId.get(id);
    if (!p) continue;
    p.rels.spouses.forEach((s) => out.add(s));
    stack.push(...p.rels.parents);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Chart display: true couples become one card
// ---------------------------------------------------------------------------

export type CoupleRole = "Father" | "Mother" | "Parent" | "Husband" | "Wife" | "Spouse";

export type DisplayMember = {
  id: string;
  name: string;
  gender: Gender;
  deceased: boolean;
  placeholder: boolean;
  role: CoupleRole | null;
  /** Person ids of this member's parents (used to put a family's own child first). */
  parents: string[];
  /** Names of anyone this member is linked to as a step-child. */
  stepParents: string[];
  /** Position among their siblings, as set with "Order children". */
  siblingOrder: number;
};

/** One card in the chart: a single person, or a couple shown together. */
export type DisplayNode = {
  id: string;
  data: {
    gender: Gender;
    name: string;
    generation: number;
    siblingOrder: number;
    members: DisplayMember[];
  };
  rels: { parents: string[]; spouses: string[]; children: string[] };
};

function roleFor(gender: Gender, hasChildren: boolean): CoupleRole {
  if (hasChildren) return gender === "M" ? "Father" : gender === "F" ? "Mother" : "Parent";
  return gender === "M" ? "Husband" : gender === "F" ? "Wife" : "Spouse";
}

/**
 * Merges each true couple (two people married only to each other) into one node,
 * husband first ("Father") and wife second ("Mother"). Anyone with more than one
 * spouse stays a separate card. Returns the nodes and where each person ended up.
 */
export function buildDisplayData(data: ChartPerson[]): { nodes: DisplayNode[]; nodeOf: Map<string, string> } {
  const byId = new Map(data.map((p) => [p.id, p]));
  const nodeOf = new Map<string, string>();
  const groups: ChartPerson[][] = [];

  for (const p of data) {
    if (nodeOf.has(p.id)) continue;
    const spouse = p.rels.spouses.length === 1 ? byId.get(p.rels.spouses[0]) : undefined;
    if (spouse && spouse.rels.spouses.length === 1 && !nodeOf.has(spouse.id)) {
      // Husband first, then wife; otherwise keep the person who has parents here first.
      const pair = [p, spouse].sort((a, b) => {
        const rank = (x: ChartPerson) => (x.data.gender === "M" ? 0 : x.data.gender === "F" ? 2 : 1);
        return rank(a) - rank(b) || b.rels.parents.length - a.rels.parents.length;
      });
      const id = `couple:${pair[0].id}|${pair[1].id}`;
      pair.forEach((m) => nodeOf.set(m.id, id));
      groups.push(pair);
    } else {
      nodeOf.set(p.id, p.id);
      groups.push([p]);
    }
  }

  const uniq = (ids: string[], self: string) => [...new Set(ids.map((i) => nodeOf.get(i)!).filter((i) => i && i !== self))];
  const nodes = groups.map((members): DisplayNode => {
    const id = nodeOf.get(members[0].id)!;
    const children = uniq(members.flatMap((m) => m.rels.children), id);
    const isCouple = members.length === 2;
    // The member who belongs to this branch by birth decides where the card sits among siblings.
    const blood = members.find((m) => m.rels.parents.length > 0) ?? members[0];
    return {
      id,
      data: {
        gender: isCouple ? "U" : members[0].data.gender,
        name: members.map((m) => m.data.name).join(" & "),
        generation: Math.min(...members.map((m) => m.data.generation)),
        siblingOrder: blood.data.siblingOrder,
        members: members.map((m) => ({
          id: m.id,
          name: m.data.name,
          gender: m.data.gender,
          deceased: m.data.deceased,
          placeholder: m.data.placeholder,
          role: isCouple ? roleFor(m.data.gender, children.length > 0) : null,
          parents: m.rels.parents,
          stepParents: m.rels.parents
            .filter((pid) => m.data.parentTypes[pid] === "step")
            .map((pid) => byId.get(pid)?.data.name ?? "Unknown"),
          siblingOrder: m.data.siblingOrder,
        })),
      },
      rels: {
        parents: uniq(members.flatMap((m) => m.rels.parents), id),
        spouses: isCouple ? [] : uniq(members[0].rels.spouses, id),
        children,
      },
    };
  });
  return { nodes, nodeOf };
}

/**
 * Orders a card's members for display under a parent: that parent's own child on the
 * left, their spouse on the right. Without a parent (founders) the order is unchanged.
 */
export function orderForParent(members: DisplayMember[], parentIds: string[]): DisplayMember[] {
  if (members.length < 2 || parentIds.length === 0) return members;
  const isChild = (m: DisplayMember) => m.parents.some((p) => parentIds.includes(p));
  return [...members].sort((a, b) => Number(isChild(b)) - Number(isChild(a)));
}

/**
 * A card's position among a parent's children: the order set with "Order children"
 * for whichever member is that parent's child (for cousins who married, each side
 * keeps its own position), then by name.
 */
export function orderUnderParent(node: DisplayNode, parentIds: string[]): number {
  const child = node.data.members.find((m) => m.parents.some((p) => parentIds.includes(p)));
  return child ? child.siblingOrder : node.data.siblingOrder;
}
