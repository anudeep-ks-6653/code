"use client";

import { useEffect, useRef } from "react";
import type { Chart, Data, TreeDatum } from "family-chart";
import { DECEASED_COLOUR, generationColour, type ChartPerson } from "@/lib/tree";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function cardHtml(d: TreeDatum, selectedId: string | null) {
  const p = d.data as unknown as ChartPerson;
  const selected = p.id === selectedId ? " fc-selected" : "";
  if (p.data.placeholder) {
    return `<div class="card-inner fc-card fc-placeholder${selected}"><div class="fc-name">Unknown</div><div class="fc-meta">Gen ${p.data.generation}</div></div>`;
  }
  const genColour = generationColour(p.data.generation);
  // Deceased: grey fill, generation-coloured border and a dagger, so colour isn't the only clue.
  const fill = p.data.deceased ? DECEASED_COLOUR : genColour;
  const border = genColour;
  const dagger = p.data.deceased ? ' <span aria-label="deceased">†</span>' : "";
  return `<div class="card-inner fc-card${selected}" style="background:${fill};border-color:${border}">
    <div class="fc-name">${escapeHtml(p.data.name)}${dagger}</div>
    <div class="fc-meta">Gen ${p.data.generation}</div>
  </div>`;
}

type Props = {
  data: ChartPerson[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export default function FamilyChart({ data, selectedId, onSelect }: Props) {
  const contRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const selectedRef = useRef(selectedId);
  const onSelectRef = useRef(onSelect);
  const dataRef = useRef(data);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Create the chart once (family-chart touches the DOM, so load it in the browser only).
  useEffect(() => {
    let cancelled = false;
    const cont = contRef.current;
    (async () => {
      const f3 = await import("family-chart");
      if (cancelled || !cont) return;
      const chart = f3
        .createChart(cont, dataRef.current as unknown as Data)
        .setTransitionTime(600)
        .setCardXSpacing(230)
        .setCardYSpacing(120)
        .setSingleParentEmptyCard(false)
        .setShowSiblingsOfMain(true)
        // Siblings appear left to right in the order admins set.
        .setSortChildrenFunction((a, b) => {
          const x = (a as unknown as ChartPerson).data;
          const y = (b as unknown as ChartPerson).data;
          return x.siblingOrder - y.siblingOrder || x.name.localeCompare(y.name);
        });
      chart
        .setCardHtml()
        .setCardDim({ w: 190, h: 64 })
        .setCardInnerHtmlCreator((d: TreeDatum) => cardHtml(d, selectedRef.current))
        .setOnCardClick((_e: MouseEvent, d: TreeDatum) => {
          const id = (d.data as unknown as ChartPerson).id;
          chart.updateMainId(id);
          chart.updateTree({});
          onSelectRef.current(id);
        });
      chart.updateTree({ initial: true });
      chartRef.current = chart;
    })();
    return () => {
      cancelled = true;
      chartRef.current = null;
      if (cont) cont.innerHTML = "";
    };
  }, []);

  // Redraw when the server sends new data, keeping the current main person if they still exist.
  useEffect(() => {
    dataRef.current = data;
    const chart = chartRef.current;
    if (!chart) return;
    const mainId = chart.getMainDatum()?.id;
    chart.updateData(data as unknown as Data);
    const keep = mainId && data.some((p) => p.id === mainId) ? mainId : data[0]?.id;
    if (keep) chart.updateMainId(keep);
    chart.updateTree({ tree_position: "inherit" });
  }, [data]);

  // Re-render cards so the selected outline follows the selection.
  useEffect(() => {
    selectedRef.current = selectedId;
    chartRef.current?.updateTree({ tree_position: "inherit", transition_time: 0 });
  }, [selectedId]);

  return <div ref={contRef} className="f3 family-chart" />;
}
