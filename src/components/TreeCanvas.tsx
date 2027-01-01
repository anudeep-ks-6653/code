"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  DECEASED_COLOUR,
  buildDisplayData,
  generationColour,
  orderForParent,
  orderUnderParent,
  type ChartPerson,
  type DisplayNode,
} from "@/lib/tree";

const COUPLE_W = 280;
const SINGLE_W = 190;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2;
// Space around the tree inside the scroll area.
const PAD_X = 32;
const PAD_TOP = 28;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** Accent colours that tell apart the spouses of someone who married more than once. */
const SPOUSE_COLOURS = ["#2f7f8a", "#b04a6e", "#8a6d1f", "#5b5fb0", "#4f8a3a"];

type Group = { colour: string; label: string };

const cardWidth = (node: DisplayNode) => (node.data.members.length > 1 ? COUPLE_W : SINGLE_W);

/** One branch as it will be drawn: a card, spouses beside it (if remarried) and open children. */
type Branch = {
  node: DisplayNode;
  depth: number;
  spouses: DisplayNode[];
  kids: Branch[] | null; // null = closed (or no children)
  /** Person ids of the parent card this branch hangs from (empty for the founders). */
  parentIds: string[];
  /**
   * A second copy of a card already drawn elsewhere, e.g. cousins who married: the
   * couple also appears under the spouse's parents, faded, without their children.
   */
  duplicate?: boolean;
  /** For a child of someone with several spouses: which spouse is the other parent. */
  group?: Group;
  /** For someone with several spouses: each spouse's colour and tag, in order. */
  spouseGroups?: Group[];
};

function buildBranch(
  nodeId: string,
  depth: number,
  byNode: Map<string, DisplayNode>,
  isOpen: (n: DisplayNode) => boolean,
  seen: Set<string>,
  parentIds: string[] = [],
): Branch | null {
  const node = byNode.get(nodeId);
  if (!node) return null;
  if (seen.has(nodeId)) {
    // Already drawn under another parent (cousins who married): show a faded copy here.
    return depth > 0 ? { node, depth, spouses: [], kids: null, parentIds, duplicate: true } : null;
  }
  seen.add(nodeId);
  const spouses = node.rels.spouses.map((s) => byNode.get(s)).filter((s): s is DisplayNode => Boolean(s));
  spouses.forEach((s) => seen.add(s.id));
  let kids: Branch[] | null = null;
  if (node.rels.children.length > 0 && isOpen(node)) {
    // Which spouse is a child's other parent (for the colour tags, not the order).
    const spouseIndex = (child: DisplayNode) => {
      const i = spouses.findIndex((s) => child.rels.parents.includes(s.id));
      return i === -1 ? spouses.length : i;
    };
    const memberIds = node.data.members.map((m) => m.id);
    // Children appear in the order set with "Order children", then by name.
    kids = node.rels.children
      .map((c) => byNode.get(c))
      .filter((c): c is DisplayNode => Boolean(c))
      .sort(
        (a, b) =>
          orderUnderParent(a, memberIds) - orderUnderParent(b, memberIds) ||
          a.data.name.localeCompare(b.data.name),
      )
      .map((c) => buildBranch(c.id, depth + 1, byNode, isOpen, seen, memberIds))
      .filter((b): b is Branch => Boolean(b));
    if (spouses.length > 1) {
      // Colour each child by the spouse who is their other parent.
      for (const kid of kids) {
        const i = spouseIndex(kid.node);
        if (i < spouses.length) {
          kid.group = { colour: SPOUSE_COLOURS[i % SPOUSE_COLOURS.length], label: `with ${spouses[i].data.name}` };
        }
      }
    }
  }
  const spouseGroups =
    spouses.length > 1
      ? spouses.map((_, i) => ({ colour: SPOUSE_COLOURS[i % SPOUSE_COLOURS.length], label: `Spouse ${i + 1}` }))
      : undefined;
  return { node, depth, spouses, kids, parentIds, spouseGroups };
}

type CardProps = {
  node: DisplayNode;
  selectedId: string | null;
  expanded: Set<string>;
  isRoot?: boolean;
  showToggle?: boolean;
  /** Person ids of the parent card above, so their own child is shown on the left. */
  parentIds?: string[];
  duplicate?: boolean;
  /** Spouse colour: on a spouse's card, and on the cards of that spouse's children. */
  group?: Group;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
};

function Card({
  node,
  selectedId,
  expanded,
  isRoot,
  showToggle = true,
  parentIds = [],
  duplicate,
  group,
  onSelect,
  onToggle,
}: CardProps) {
  const colour = generationColour(node.data.generation);
  const n = node.rels.children.length;
  const open = node.data.members.some((m) => expanded.has(m.id));
  // Under a parent: their own child on the left, the spouse on the right.
  const members = orderForParent(node.data.members, parentIds);
  return (
    <div
      className={`fc-card${node.data.members.length > 1 ? " fc-couple-card" : ""}${isRoot ? " fc-root" : ""}${
        duplicate ? " fc-duplicate" : ""
      }${group ? " fc-grouped" : ""}`}
      style={{ background: colour, borderColor: colour, width: cardWidth(node), ...(group ? { "--grp": group.colour } : {}) } as CSSProperties}
    >
      {group && <span className="fc-group-tag">{group.label}</span>}
      {duplicate && (
        <span className="fc-dup-tag" title="This card is also shown in another branch, with their children">
          Also shown
        </span>
      )}
      <div className="fc-members">
        {members.map((m) => (
          <button
            type="button"
            key={m.id}
            data-person={m.id}
            className={`fc-member${m.deceased ? " fc-deceased" : ""}${m.placeholder ? " fc-placeholder" : ""}${
              m.id === selectedId ? " fc-selected" : ""
            }`}
            style={m.deceased ? { background: DECEASED_COLOUR } : undefined}
            onClick={() => onSelect(m.id)}
            aria-pressed={m.id === selectedId}
          >
            <span className="fc-avatar" aria-hidden="true">
              {m.placeholder ? "?" : initials(m.name)}
            </span>
            <span className="fc-name">
              {m.placeholder ? "Unknown" : m.name}
              {/* Deceased: grey with a dagger, so colour isn't the only clue. */}
              {m.deceased && <span aria-label="deceased"> †</span>}
            </span>
            <span className="fc-meta">{m.role ? `${m.role} · Gen ${node.data.generation}` : `Gen ${node.data.generation}`}</span>
            {m.stepParents.length > 0 && (
              <span
                className="fc-step-tag"
                title={`Step-child of ${m.stepParents.join(" & ")}`}
                aria-label={`Step-child of ${m.stepParents.join(" & ")}`}
              >
                Step
              </span>
            )}
          </button>
        ))}
      </div>
      {showToggle && !duplicate && n > 0 && (
        <button
          type="button"
          className={`fc-toggle${open ? " open" : ""}`}
          aria-expanded={open}
          onClick={() => onToggle(node.data.members[0].id)}
        >
          {open ? "− Hide children" : `＋ ${n} ${n === 1 ? "child" : "children"}`}
        </button>
      )}
    </div>
  );
}

type BranchViewProps = Omit<CardProps, "node" | "isRoot" | "showToggle" | "parentIds" | "duplicate" | "group"> & {
  branch: Branch;
  isRoot?: boolean;
};

/**
 * Children alternate direction: the founders' children are listed down the page,
 * their children across to the right, the next generation down again, and so on.
 */
function BranchView({ branch, isRoot, ...rest }: BranchViewProps) {
  const across = branch.depth % 2 === 1;
  const unit = (
    <div className="tree-unit">
      <Card
        node={branch.node}
        isRoot={isRoot}
        parentIds={branch.parentIds}
        duplicate={branch.duplicate}
        group={branch.group}
        {...rest}
      />
      {branch.spouses.map((s, i) => {
        const g = branch.spouseGroups?.[i];
        return (
          <div className="tree-spouse" key={s.id} style={g ? ({ "--grp": g.colour } as CSSProperties) : undefined}>
            <span className={`tree-spouse-line${g ? " grouped" : ""}`} aria-hidden="true" />
            <Card node={s} showToggle={false} group={g} {...rest} />
          </div>
        );
      })}
    </div>
  );
  if (!branch.kids || branch.kids.length === 0) return <div className="tree-branch">{unit}</div>;
  const parentW = cardWidth(branch.node);
  return (
    <div className={`tree-branch ${across ? "tree-branch-across" : "tree-branch-down"}`}>
      {unit}
      <div className={across ? "tree-kids-across" : "tree-kids-down"} style={{ "--pcw": `${parentW}px` } as CSSProperties}>
        {branch.kids.map((kid) => (
          <div
            className={`tree-kid${kid.duplicate ? " dup" : ""}${kid.group ? " grouped" : ""}`}
            key={kid.node.id}
            style={{ "--cw": `${cardWidth(kid.node)}px`, ...(kid.group ? { "--grp": kid.group.colour } : {}) } as CSSProperties}
          >
            <i className="tree-arrow" aria-hidden="true" />
            <BranchView branch={kid} {...rest} />
          </div>
        ))}
      </div>
    </div>
  );
}

type Props = {
  data: ChartPerson[];
  /** The founder the tree opens from (a person id). */
  rootId: string;
  /** People whose children are shown. Everyone else's branch stays closed. */
  expanded: Set<string>;
  selectedId: string | null;
  onSelect: (personId: string) => void;
  onToggle: (personId: string) => void;
  /** Glide the view to this person (after any branches open). A new object re-triggers it. */
  focus?: { id: string } | null;
};

export default function TreeCanvas({ data, rootId, expanded, selectedId, onSelect, onToggle, focus }: Props) {
  // Couples married only to each other are drawn as one card.
  const { nodes, nodeOf } = useMemo(() => buildDisplayData(data), [data]);
  const byNode = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const tree = useMemo(() => {
    const rootNode = nodeOf.get(rootId) ?? rootId;
    const isOpen = (n: DisplayNode) => n.data.members.some((m) => expanded.has(m.id));
    return buildBranch(rootNode, 0, byNode, isOpen, new Set());
  }, [rootId, nodeOf, byNode, expanded]);

  // --- Scrolling and zoom ---------------------------------------------------
  // The viewport is a normal scroll box (vertical and horizontal scrollbars). The tree
  // is scaled with CSS, inside a spacer sized to the scaled tree so the scrollbars fit.
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  const kRef = useRef(k);
  const [size, setSize] = useState({ w: 0, h: 0 });
  /** After a zoom, keep this content point under this viewport point. */
  const anchor = useRef<{ px: number; py: number; vx: number; vy: number } | null>(null);

  // Track the tree's natural (unscaled) size as branches open and close.
  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const measure = () => setSize({ w: cv.offsetWidth, h: cv.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(cv);
    return () => ro.disconnect();
  }, []);

  const zoomTo = useCallback((nextK: number, vx?: number, vy?: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextK));
    const cx = vx ?? vp.clientWidth / 2;
    const cy = vy ?? vp.clientHeight / 2;
    const cur = kRef.current;
    anchor.current = {
      px: (vp.scrollLeft + cx - PAD_X) / cur,
      py: (vp.scrollTop + cy - PAD_TOP) / cur,
      vx: cx,
      vy: cy,
    };
    kRef.current = clamped;
    setK(clamped);
  }, []);

  // Apply the scroll position for a zoom once the spacer has its new size.
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const a = anchor.current;
    if (!vp || !a) return;
    anchor.current = null;
    vp.scrollLeft = a.px * k + PAD_X - a.vx;
    vp.scrollTop = a.py * k + PAD_TOP - a.vy;
  }, [k]);

  const fit = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp || !size.w) return;
    const availW = vp.clientWidth - PAD_X * 2;
    const availH = vp.clientHeight - PAD_TOP - 32;
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(availW / size.w, availH / size.h, 1)));
    kRef.current = next;
    setK(next);
    vp.scrollTo({ left: 0, top: 0 });
  }, [size]);

  // Start from the top again when switching founding family.
  const firstRoot = useRef(rootId);
  useEffect(() => {
    if (firstRoot.current === rootId) return;
    firstRoot.current = rootId;
    viewportRef.current?.scrollTo({ left: 0, top: 0, behavior: "smooth" });
  }, [rootId]);

  // Wheel and trackpad scroll as normal; Ctrl/⌘ + wheel (and trackpad pinch) zooms.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      zoomTo(kRef.current * Math.exp(-e.deltaY * 0.01), e.clientX - rect.left, e.clientY - rect.top);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [zoomTo]);

  // Drag to move around (mouse); touch uses native scrolling, two fingers pinch-zoom.
  // A drag never counts as a click on a card.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: boolean; pinch?: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest(".tree-zoom")) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = { moved: false };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    const vp = viewportRef.current;
    if (!prev || !drag.current || !vp) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);
    if (pointers.current.size === 2 && drag.current.pinch) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = vp.getBoundingClientRect();
      zoomTo(kRef.current * (dist / drag.current.pinch), (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
      drag.current.pinch = dist;
      drag.current.moved = true;
      return;
    }
    if (e.pointerType !== "mouse") return; // fingers scroll natively
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    if (!drag.current.moved && Math.hypot(dx, dy) < 3) return;
    drag.current.moved = true;
    vp.scrollLeft -= dx;
    vp.scrollTop -= dy;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setTimeout(() => (drag.current = null), 0);
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (drag.current?.moved) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  // Scroll to a person found by search, once their branch has opened.
  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      const vp = viewportRef.current;
      const cv = canvasRef.current;
      const el = cv?.querySelector<HTMLElement>(`[data-person="${CSS.escape(focus.id)}"]`);
      if (!vp || !cv || !el) return;
      const cvRect = cv.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const cx = (elRect.left + elRect.width / 2 - cvRect.left) / kRef.current;
      const cy = (elRect.top + elRect.height / 2 - cvRect.top) / kRef.current;
      vp.scrollTo({
        left: cx * kRef.current + PAD_X - vp.clientWidth / 2,
        top: cy * kRef.current + PAD_TOP - vp.clientHeight / 2,
        behavior: "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, tree]);

  return (
    <>
      <div
        ref={viewportRef}
        className="tree-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={onClickCapture}
      >
        {/* Spacer sized to the scaled tree, so the scrollbars cover all of it. */}
        <div className="tree-spacer" style={{ width: size.w * k + PAD_X * 2, height: size.h * k + PAD_TOP + 80 }}>
          <div
            ref={canvasRef}
            className="tree-canvas"
            style={{ transform: `translate(${PAD_X}px, ${PAD_TOP}px) scale(${k})` }}
          >
            {tree && (
              <BranchView
                branch={tree}
                isRoot
                selectedId={selectedId}
                expanded={expanded}
                onSelect={onSelect}
                onToggle={onToggle}
              />
            )}
          </div>
        </div>
      </div>
      <div className="tree-zoom">
        <button type="button" aria-label="Zoom out" onClick={() => zoomTo(kRef.current / 1.2)}>
          −
        </button>
        <span aria-live="polite">{Math.round(k * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => zoomTo(kRef.current * 1.2)}>
          +
        </button>
        <button type="button" onClick={fit}>
          Fit
        </button>
      </div>
    </>
  );
}
