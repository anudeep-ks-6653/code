"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  DECEASED_COLOUR,
  buildDisplayData,
  generationColour,
  type ChartPerson,
  type DisplayNode,
} from "@/lib/tree";

const COUPLE_W = 280;
const SINGLE_W = 190;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2;
const START_VIEW = { x: 32, y: 196, k: 1 }; // below the title and toolbar

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

const cardWidth = (node: DisplayNode) => (node.data.members.length > 1 ? COUPLE_W : SINGLE_W);

/** One branch as it will be drawn: a card, spouses beside it (if remarried) and open children. */
type Branch = {
  node: DisplayNode;
  depth: number;
  spouses: DisplayNode[];
  kids: Branch[] | null; // null = closed (or no children)
};

function buildBranch(
  nodeId: string,
  depth: number,
  byNode: Map<string, DisplayNode>,
  isOpen: (n: DisplayNode) => boolean,
  seen: Set<string>,
): Branch | null {
  const node = byNode.get(nodeId);
  if (!node || seen.has(nodeId)) return null; // cousins marrying: draw each card once
  seen.add(nodeId);
  const spouses = node.rels.spouses.map((s) => byNode.get(s)).filter((s): s is DisplayNode => Boolean(s));
  spouses.forEach((s) => seen.add(s.id));
  let kids: Branch[] | null = null;
  if (node.rels.children.length > 0 && isOpen(node)) {
    // For someone with several spouses, keep each spouse's children together.
    const spouseIndex = (child: DisplayNode) => {
      const i = spouses.findIndex((s) => child.rels.parents.includes(s.id));
      return i === -1 ? spouses.length : i;
    };
    kids = node.rels.children
      .map((c) => byNode.get(c))
      .filter((c): c is DisplayNode => Boolean(c))
      .sort(
        (a, b) =>
          spouseIndex(a) - spouseIndex(b) ||
          a.data.siblingOrder - b.data.siblingOrder ||
          a.data.name.localeCompare(b.data.name),
      )
      .map((c) => buildBranch(c.id, depth + 1, byNode, isOpen, seen))
      .filter((b): b is Branch => Boolean(b));
  }
  return { node, depth, spouses, kids };
}

type CardProps = {
  node: DisplayNode;
  selectedId: string | null;
  expanded: Set<string>;
  isRoot?: boolean;
  showToggle?: boolean;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
};

function Card({ node, selectedId, expanded, isRoot, showToggle = true, onSelect, onToggle }: CardProps) {
  const colour = generationColour(node.data.generation);
  const n = node.rels.children.length;
  const open = node.data.members.some((m) => expanded.has(m.id));
  return (
    <div
      className={`fc-card${node.data.members.length > 1 ? " fc-couple-card" : ""}${isRoot ? " fc-root" : ""}`}
      style={{ background: colour, borderColor: colour, width: cardWidth(node) }}
    >
      <div className="fc-members">
        {node.data.members.map((m) => (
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
          </button>
        ))}
      </div>
      {showToggle && n > 0 && (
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

type BranchViewProps = Omit<CardProps, "node" | "isRoot" | "showToggle"> & { branch: Branch; isRoot?: boolean };

/**
 * Children alternate direction: the founders' children are listed down the page,
 * their children across to the right, the next generation down again, and so on.
 */
function BranchView({ branch, isRoot, ...rest }: BranchViewProps) {
  const across = branch.depth % 2 === 1;
  const unit = (
    <div className="tree-unit">
      <Card node={branch.node} isRoot={isRoot} {...rest} />
      {branch.spouses.map((s) => (
        <div className="tree-spouse" key={s.id}>
          <span className="tree-spouse-line" aria-hidden="true" />
          <Card node={s} showToggle={false} {...rest} />
        </div>
      ))}
    </div>
  );
  if (!branch.kids || branch.kids.length === 0) return <div className="tree-branch">{unit}</div>;
  const parentW = cardWidth(branch.node);
  return (
    <div className={`tree-branch ${across ? "tree-branch-across" : "tree-branch-down"}`}>
      {unit}
      <div className={across ? "tree-kids-across" : "tree-kids-down"} style={{ "--pcw": `${parentW}px` } as CSSProperties}>
        {branch.kids.map((kid) => (
          <div className="tree-kid" key={kid.node.id} style={{ "--cw": `${cardWidth(kid.node)}px` } as CSSProperties}>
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

  // --- Pan and zoom -------------------------------------------------------
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(START_VIEW);
  const [animate, setAnimate] = useState(false);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setAnimate(false);
    setView((v) => {
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * factor));
      const r = k / v.k;
      return { k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r };
    });
  }, []);

  const zoomCentre = (factor: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (rect) zoomAt(factor, rect.width / 2, rect.height / 2);
  };

  const fit = useCallback(() => {
    const vp = viewportRef.current;
    const cv = canvasRef.current;
    if (!vp || !cv) return;
    const w = cv.scrollWidth;
    const h = cv.scrollHeight;
    const availW = vp.clientWidth - 64;
    const availH = vp.clientHeight - START_VIEW.y - 32;
    const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(availW / w, availH / h, 1)));
    setAnimate(true);
    setView({ k, x: 32, y: START_VIEW.y });
  }, []);

  // Start from the top again when switching founding family.
  const [prevRoot, setPrevRoot] = useState(rootId);
  if (prevRoot !== rootId) {
    setPrevRoot(rootId);
    setAnimate(true);
    setView(START_VIEW);
  }

  // Wheel zooms around the pointer (needs a non-passive listener to stop page scroll).
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Drag to pan; two fingers to pinch-zoom. A drag never counts as a click on a card.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: boolean; pinch?: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = { moved: false };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !drag.current) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);
    if (pointers.current.size === 2 && drag.current.pinch) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = viewportRef.current!.getBoundingClientRect();
      zoomAt(dist / drag.current.pinch, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
      drag.current.pinch = dist;
      drag.current.moved = true;
      return;
    }
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    if (!drag.current.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.current.moved) viewportRef.current?.setPointerCapture(e.pointerId);
    drag.current.moved = true;
    setAnimate(false);
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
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

  // Centre on a person found by search, once their branch has opened.
  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      const vp = viewportRef.current;
      const cv = canvasRef.current;
      const el = cv?.querySelector<HTMLElement>(`[data-person="${CSS.escape(focus.id)}"]`);
      if (!vp || !cv || !el) return;
      const { k } = viewRef.current;
      const cvRect = cv.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      // Position of the card inside the (unscaled) canvas.
      const cx = (elRect.left + elRect.width / 2 - cvRect.left) / k;
      const cy = (elRect.top + elRect.height / 2 - cvRect.top) / k;
      setAnimate(true);
      setView({ k, x: vp.clientWidth / 2 - cx * k, y: vp.clientHeight / 2 - cy * k });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, tree]);

  return (
    <div
      ref={viewportRef}
      className="tree-viewport"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}
    >
      <div
        ref={canvasRef}
        className={`tree-canvas${animate ? " animate" : ""}`}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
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
      <div className="tree-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Zoom out" onClick={() => zoomCentre(1 / 1.2)}>
          −
        </button>
        <span aria-live="polite">{Math.round(view.k * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => zoomCentre(1.2)}>
          +
        </button>
        <button type="button" onClick={fit}>
          Fit
        </button>
      </div>
    </div>
  );
}
