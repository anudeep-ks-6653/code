"use client";

import { useEffect, useRef } from "react";
import type { Chart, Data, TreeDatum } from "family-chart";
import { DECEASED_COLOUR, generationColour, type ChartPerson } from "@/lib/tree";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

function toggleChip(d: TreeDatum, expanded: Set<string>) {
  const p = d.data as unknown as ChartPerson;
  const n = p.rels.children.length;
  if (n === 0 || (d as { is_ancestry?: boolean }).is_ancestry) return "";
  const open = expanded.has(p.id);
  const label = open ? "− Hide" : `＋ ${n} ${n === 1 ? "child" : "children"}`;
  const aria = open ? "Hide children" : `Show ${n} ${n === 1 ? "child" : "children"}`;
  return `<button type="button" class="fc-toggle${open ? " open" : ""}" data-toggle="1" aria-label="${aria}" aria-expanded="${open}">${label}</button>`;
}

function cardHtml(d: TreeDatum, selectedId: string | null, expanded: Set<string>) {
  const p = d.data as unknown as ChartPerson;
  const selected = p.id === selectedId ? " fc-selected" : "";
  const chip = toggleChip(d, expanded);
  if (p.data.placeholder) {
    return `<div class="card-inner fc-card fc-placeholder${selected}"><div class="fc-avatar">?</div><div class="fc-text"><div class="fc-name">Unknown</div><div class="fc-meta"><span>Gen ${p.data.generation}</span>${chip}</div></div></div>`;
  }
  const genColour = generationColour(p.data.generation);
  // Deceased: grey fill, generation-coloured border and a dagger, so colour isn't the only clue.
  const fill = p.data.deceased ? DECEASED_COLOUR : genColour;
  const border = genColour;
  const dagger = p.data.deceased ? ' <span aria-label="deceased">†</span>' : "";
  return `<div class="card-inner fc-card${selected}" style="background:${fill};border-color:${border}">
    <div class="fc-avatar" aria-hidden="true">${escapeHtml(initials(p.data.name))}</div>
    <div class="fc-text">
      <div class="fc-name">${escapeHtml(p.data.name)}${dagger}</div>
      <div class="fc-meta"><span>Gen ${p.data.generation}</span>${chip}</div>
    </div>
  </div>`;
}

type HierarchyNode = { data: { id: string }; children?: HierarchyNode[]; each: (fn: (n: HierarchyNode) => void) => void };

const TRANSITION_MS = 600;
const ARROW_ID = "fc-generation-arrow";
// Lines start at the child's card centre; the tip sits this far above it, just over the card's top edge.
const ARROW_GAP = 42;
const ARROW_LEN = 10;

/** Adds the arrowhead used on parent → child lines (once per chart). */
function addArrowMarker(svg: SVGElement) {
  if (svg.querySelector(`#${ARROW_ID}`)) return;
  const ns = "http://www.w3.org/2000/svg";
  const defs = document.createElementNS(ns, "defs");
  const marker = document.createElementNS(ns, "marker");
  marker.setAttribute("id", ARROW_ID);
  marker.setAttribute("viewBox", `0 0 ${ARROW_LEN} ${ARROW_LEN}`);
  marker.setAttribute("markerUnits", "userSpaceOnUse");
  marker.setAttribute("markerWidth", String(ARROW_LEN));
  marker.setAttribute("markerHeight", String(ARROW_LEN));
  marker.setAttribute("refX", String(ARROW_LEN + ARROW_GAP));
  marker.setAttribute("refY", String(ARROW_LEN / 2));
  // The path runs child → parents, so reverse it at the start to point down at the child.
  marker.setAttribute("orient", "auto-start-reverse");
  const head = document.createElementNS(ns, "path");
  head.setAttribute("d", `M0,0 L${ARROW_LEN},${ARROW_LEN / 2} L0,${ARROW_LEN} z`);
  head.setAttribute("class", "fc-arrow-head");
  marker.appendChild(head);
  defs.appendChild(marker);
  svg.insertBefore(defs, svg.firstChild);
}

/** Puts arrowheads on parent → child lines only; spouse lines stay plain. */
function markGenerationLinks(svg: SVGElement) {
  svg.querySelectorAll<SVGPathElement>("path.link").forEach((el) => {
    const link = (el as unknown as { __data__?: { spouse?: boolean } }).__data__;
    if (link && !link.spouse) {
      el.setAttribute("marker-start", `url(#${ARROW_ID})`);
      el.classList.add("fc-generation-link");
    } else {
      el.removeAttribute("marker-start");
      el.classList.remove("fc-generation-link");
    }
  });
}

const CARD_W = 220;
const CARD_H = 76;
const COUPLE_PAD = 8;
let coupleFadeTimer: ReturnType<typeof setTimeout> | undefined;

type TreeNode = {
  x: number;
  y: number;
  data: { id: string };
  spouses?: TreeNode[];
  coparent?: TreeNode;
};

/**
 * Draws one rounded box behind each couple (or a person and all their spouses shown
 * side by side), so a couple reads as a single unit. Children's lines already start
 * from the middle of the couple, so they come out of the box.
 */
function drawCouples(svg: SVGElement, nodes: TreeNode[], transitionMs: number) {
  const view = svg.querySelector("g.view");
  const linksView = svg.querySelector("g.links_view");
  if (!view || !linksView) return;
  let layer = view.querySelector<SVGGElement>("g.fc-couples");
  if (!layer) {
    layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
    layer.setAttribute("class", "fc-couples");
    view.insertBefore(layer, linksView);
  }

  // Group spouses on the same row, from the chart's current layout (not the lines on
  // screen, which include ones still fading out from the previous layout).
  const parent = new Map<string, string>();
  const pos = new Map<string, [number, number]>();
  const find = (x: string): string => (parent.get(x) === x ? x : find(parent.get(x)!));
  const join = (a: TreeNode, b: TreeNode) => {
    if (Math.abs(a.y - b.y) > 1) return;
    for (const n of [a, b]) {
      if (!parent.has(n.data.id)) parent.set(n.data.id, n.data.id);
      pos.set(n.data.id, [Math.round(n.x), Math.round(n.y)]);
    }
    const [ra, rb] = [find(a.data.id), find(b.data.id)];
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const node of nodes) {
    node.spouses?.forEach((sp) => join(node, sp));
    if (node.coparent) join(node, node.coparent);
  }
  const groups = new Map<string, string[]>();
  for (const id of parent.keys()) groups.set(find(id), [...(groups.get(find(id)) ?? []), id]);

  let moved = false;
  const keep = new Set<string>();
  for (const ids of groups.values()) {
    const key = [...ids].sort().join("|");
    keep.add(key);
    const xs = ids.map((id) => pos.get(id)![0]);
    const y = pos.get(ids[0])![1];
    const geom = {
      x: String(Math.min(...xs) - CARD_W / 2 - COUPLE_PAD),
      y: String(y - CARD_H / 2 - COUPLE_PAD),
      width: String(Math.max(...xs) - Math.min(...xs) + CARD_W + 2 * COUPLE_PAD),
      height: String(CARD_H + 2 * COUPLE_PAD),
    };
    let rect = [...layer.children].find((c) => c.getAttribute("data-key") === key) as SVGRectElement | undefined;
    if (!rect) {
      rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("data-key", key);
      rect.setAttribute("class", "fc-couple");
      rect.setAttribute("rx", "14");
      layer.appendChild(rect);
      moved = true;
    }
    for (const [k, v] of Object.entries(geom)) {
      if (rect.getAttribute(k) !== v) {
        rect.setAttribute(k, v);
        moved = true;
      }
    }
  }
  [...layer.children].forEach((c) => {
    if (!keep.has(c.getAttribute("data-key") ?? "")) c.remove();
  });

  // Boxes jump to their final place, so hide them while the cards are still moving.
  if (moved && transitionMs > 0) {
    layer.style.opacity = "0";
    clearTimeout(coupleFadeTimer);
    const l = layer;
    coupleFadeTimer = setTimeout(() => (l.style.opacity = "1"), transitionMs);
  }
}

type Props = {
  data: ChartPerson[];
  /** The founder the tree opens from. */
  rootId: string;
  /** People whose children are shown. Everyone else's branch stays closed. */
  expanded: Set<string>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  /** Glide the view to this person (after any branches open). A new object re-triggers it. */
  focus?: { id: string } | null;
};

export default function FamilyChart({ data, rootId, expanded, selectedId, onSelect, onToggle, focus }: Props) {
  const contRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const selectedRef = useRef(selectedId);
  const onSelectRef = useRef(onSelect);
  const onToggleRef = useRef(onToggle);
  const dataRef = useRef(data);
  const rootRef = useRef(rootId);
  const expandedRef = useRef(expanded);
  const f3Ref = useRef<typeof import("family-chart") | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
    onToggleRef.current = onToggle;
  }, [onSelect, onToggle]);

  // Create the chart once (family-chart touches the DOM, so load it in the browser only).
  useEffect(() => {
    let cancelled = false;
    const cont = contRef.current;
    (async () => {
      const f3 = await import("family-chart");
      if (cancelled || !cont) return;
      f3Ref.current = f3;
      const chart = f3
        .createChart(cont, dataRef.current as unknown as Data)
        .setTransitionTime(TRANSITION_MS)
        .setCardXSpacing(260)
        .setCardYSpacing(140)
        .setSingleParentEmptyCard(false)
        // Siblings appear left to right in the order admins set.
        .setSortChildrenFunction((a, b) => {
          const x = (a as unknown as ChartPerson).data;
          const y = (b as unknown as ChartPerson).data;
          return x.siblingOrder - y.siblingOrder || x.name.localeCompare(y.name);
        })
        // The tree opens downwards from the founder: no ancestors above, and only
        // the branches that have been opened.
        .setModifyTreeHierarchy(((root: HierarchyNode, isAncestry: boolean) => {
          if (isAncestry) {
            root.children = undefined;
            return;
          }
          root.each((node) => {
            if (!expandedRef.current.has(node.data.id)) node.children = undefined;
          });
        }) as never)
        // New lines are created on every redraw, so mark them each time.
        .setAfterUpdate((props?: { initial?: boolean; transition_time?: number }) => {
          markGenerationLinks(chart.svg);
          const ms = props?.transition_time ?? TRANSITION_MS;
          const nodes = (chart.store.getTree()?.data ?? []) as unknown as TreeNode[];
          drawCouples(chart.svg, nodes, props?.initial ? ms + 500 : ms);
        });
      addArrowMarker(chart.svg);
      chart
        .setCardHtml()
        .setCardDim({ w: CARD_W, h: CARD_H })
        .setCardInnerHtmlCreator((d: TreeDatum) => cardHtml(d, selectedRef.current, expandedRef.current))
        .setOnCardClick((e: MouseEvent, d: TreeDatum) => {
          const id = (d.data as unknown as ChartPerson).id;
          // The chip opens or closes the branch; anywhere else on the card shows details.
          if ((e.target as Element | null)?.closest?.("[data-toggle]")) onToggleRef.current(id);
          else onSelectRef.current(id);
        });
      chart.updateMainId(rootRef.current);
      chart.updateTree({ initial: true });
      chartRef.current = chart;
    })();
    return () => {
      cancelled = true;
      chartRef.current = null;
      if (cont) cont.innerHTML = "";
    };
  }, []);

  // Redraw when the server sends new data.
  useEffect(() => {
    dataRef.current = data;
    const chart = chartRef.current;
    if (!chart) return;
    chart.updateData(data as unknown as Data);
    chart.updateMainId(rootRef.current);
    chart.updateTree({ tree_position: "inherit" });
  }, [data]);

  // Opening from a different founding family: re-fit the view.
  useEffect(() => {
    if (rootRef.current === rootId) return;
    rootRef.current = rootId;
    const chart = chartRef.current;
    if (!chart) return;
    chart.updateMainId(rootId);
    chart.updateTree({ tree_position: "fit" });
  }, [rootId]);

  // Opening or closing a branch.
  useEffect(() => {
    if (expandedRef.current === expanded) return;
    expandedRef.current = expanded;
    chartRef.current?.updateTree({ tree_position: "inherit" });
  }, [expanded]);

  // Centre on a person found by search, once the tree has finished moving.
  useEffect(() => {
    if (!focus) return;
    const timer = setTimeout(() => {
      const chart = chartRef.current;
      const f3 = f3Ref.current;
      const datum = chart?.store.getTreeDatum(focus.id);
      if (!chart || !f3 || !datum) return;
      const svg = chart.svg;
      const k = f3.handlers.getCurrentZoom(svg).k || 1;
      // cardToMiddle doesn't scale y by the zoom level, so pass y pre-scaled.
      f3.handlers.cardToMiddle({
        datum: { ...datum, y: datum.y * k },
        svg,
        svg_dim: svg.getBoundingClientRect(),
        scale: k,
        transition_time: 500,
      });
    }, TRANSITION_MS + 80);
    return () => clearTimeout(timer);
  }, [focus]);

  // Re-render cards so the selected outline follows the selection.
  useEffect(() => {
    selectedRef.current = selectedId;
    chartRef.current?.updateTree({ tree_position: "inherit", transition_time: 0 });
  }, [selectedId]);

  return <div ref={contRef} className="f3 family-chart" />;
}
