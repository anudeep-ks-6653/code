"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Chart, Data, TreeDatum } from "family-chart";
import {
  DECEASED_COLOUR,
  buildDisplayData,
  generationColour,
  type ChartPerson,
  type DisplayMember,
  type DisplayNode,
} from "@/lib/tree";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

function memberHtml(m: DisplayMember, generation: number, selectedId: string | null) {
  const classes = ["fc-member"];
  if (m.deceased) classes.push("fc-deceased");
  if (m.placeholder) classes.push("fc-placeholder");
  if (m.id === selectedId) classes.push("fc-selected");
  const name = m.placeholder ? "Unknown" : escapeHtml(m.name);
  // Deceased: grey with a dagger, so colour isn't the only clue.
  const dagger = m.deceased ? ' <span aria-label="deceased">†</span>' : "";
  const meta = m.role ? `${m.role} · Gen ${generation}` : `Gen ${generation}`;
  const style = m.deceased ? ` style="background:${DECEASED_COLOUR}"` : "";
  return `<div class="${classes.join(" ")}" data-person="${escapeHtml(m.id)}"${style} title="${name}">
    <div class="fc-avatar" aria-hidden="true">${m.placeholder ? "?" : escapeHtml(initials(m.name))}</div>
    <div class="fc-name">${name}${dagger}</div>
    <div class="fc-meta">${meta}</div>
  </div>`;
}

function toggleChip(node: DisplayNode, expanded: Set<string>) {
  const n = node.rels.children.length;
  if (n === 0) return "";
  const open = node.data.members.some((m) => expanded.has(m.id));
  const label = open ? "− Hide children" : `＋ ${n} ${n === 1 ? "child" : "children"}`;
  return `<button type="button" class="fc-toggle${open ? " open" : ""}" data-toggle="1" aria-expanded="${open}">${label}</button>`;
}

function cardHtml(d: TreeDatum, selectedId: string | null, expanded: Set<string>) {
  const node = d.data as unknown as DisplayNode;
  const colour = generationColour(node.data.generation);
  const couple = node.data.members.length > 1 ? " fc-couple-card" : "";
  return `<div class="card-inner fc-card${couple}" style="background:${colour};border-color:${colour}">
    <div class="fc-members">${node.data.members.map((m) => memberHtml(m, node.data.generation, selectedId)).join("")}</div>
    ${toggleChip(node, expanded)}
  </div>`;
}

type HierarchyNode = {
  data: DisplayNode;
  children?: HierarchyNode[];
  each: (fn: (n: HierarchyNode) => void) => void;
};

const TRANSITION_MS = 600;
const CARD_W = 280;
const CARD_H = 112;
const ARROW_ID = "fc-generation-arrow";
// Lines start at the child's card centre; the tip sits this far above it, just over the card's top edge.
const ARROW_GAP = CARD_H / 2 + 4;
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

export default function FamilyChart({ data, rootId, expanded, selectedId, onSelect, onToggle, focus }: Props) {
  // Couples married only to each other are drawn as one card.
  const display = useMemo(() => buildDisplayData(data), [data]);
  const contRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const f3Ref = useRef<typeof import("family-chart") | null>(null);
  const selectedRef = useRef(selectedId);
  const onSelectRef = useRef(onSelect);
  const onToggleRef = useRef(onToggle);
  const displayRef = useRef(display);
  const rootRef = useRef(rootId);
  const expandedRef = useRef(expanded);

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
        .createChart(cont, displayRef.current.nodes as unknown as Data)
        .setTransitionTime(TRANSITION_MS)
        .setCardXSpacing(CARD_W + 36)
        .setCardYSpacing(CARD_H + 64)
        .setSingleParentEmptyCard(false)
        // Siblings appear left to right in the order admins set.
        .setSortChildrenFunction((a, b) => {
          const x = (a as unknown as DisplayNode).data;
          const y = (b as unknown as DisplayNode).data;
          return x.siblingOrder - y.siblingOrder || x.name.localeCompare(y.name);
        })
        // The tree opens downwards from the founders: no ancestors above, and only
        // the branches that have been opened.
        .setModifyTreeHierarchy(((root: HierarchyNode, isAncestry: boolean) => {
          if (isAncestry) {
            root.children = undefined;
            return;
          }
          root.each((node) => {
            if (!node.data.data.members.some((m) => expandedRef.current.has(m.id))) node.children = undefined;
          });
        }) as never)
        // New lines are created on every redraw, so mark them each time.
        .setAfterUpdate(() => markGenerationLinks(chart.svg));
      addArrowMarker(chart.svg);
      chart
        .setCardHtml()
        .setCardDim({ w: CARD_W, h: CARD_H })
        .setCardInnerHtmlCreator((d: TreeDatum) => cardHtml(d, selectedRef.current, expandedRef.current))
        .setOnCardClick((e: MouseEvent, d: TreeDatum) => {
          const node = d.data as unknown as DisplayNode;
          const target = e.target as Element | null;
          // The chip opens or closes the branch; a name shows that person's details.
          if (target?.closest?.("[data-toggle]")) {
            onToggleRef.current(node.data.members[0].id);
            return;
          }
          const member = target?.closest?.("[data-person]")?.getAttribute("data-person");
          onSelectRef.current(member ?? node.data.members[0].id);
        });
      chart.updateMainId(displayRef.current.nodeOf.get(rootRef.current) ?? rootRef.current);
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
    if (displayRef.current === display) return;
    displayRef.current = display;
    const chart = chartRef.current;
    if (!chart) return;
    chart.updateData(display.nodes as unknown as Data);
    chart.updateMainId(display.nodeOf.get(rootRef.current) ?? rootRef.current);
    chart.updateTree({ tree_position: "inherit" });
  }, [display]);

  // Opening from a different founding family: re-fit the view.
  useEffect(() => {
    if (rootRef.current === rootId) return;
    rootRef.current = rootId;
    const chart = chartRef.current;
    if (!chart) return;
    chart.updateMainId(displayRef.current.nodeOf.get(rootId) ?? rootId);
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
      const nodeId = displayRef.current.nodeOf.get(focus.id) ?? focus.id;
      const datum = chart?.store.getTreeDatum(nodeId);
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
