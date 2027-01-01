import { DECEASED_COLOUR, GENERATION_COLOURS } from "@/lib/tree";

export default function Legend() {
  return (
    <details className="legend" open>
      <summary>Colours</summary>
      <ul>
        {GENERATION_COLOURS.map((c, i) => (
          <li key={c}>
            <span className="swatch" style={{ background: c }} />
            Generation {i + 1}
            {i === 0 ? " (oldest)" : ""}
          </li>
        ))}
        <li>
          <span className="swatch" style={{ background: DECEASED_COLOUR, borderColor: GENERATION_COLOURS[0], borderWidth: 2 }} />
          Deceased † (border shows generation)
        </li>
      </ul>
      <p style={{ margin: "6px 0 0" }}>
        <span aria-hidden="true">↓</span> Arrows point from parents to children
      </p>
      <p className="muted" style={{ margin: "4px 0 0" }}>
        Colours repeat from generation 6.
      </p>
    </details>
  );
}
