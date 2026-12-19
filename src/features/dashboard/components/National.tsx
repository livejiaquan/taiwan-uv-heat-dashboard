import { useLayoutEffect, useRef, useState } from "react";
import mapData from "../../../data/taiwan-map.json";
import { HEAT_LEVELS, UV_LEVELS, heatColor, heatInk, heatLevel, uvColor, uvInk, uvLevel } from "../../../lib/levels";
import type { CountyOutlook } from "../../../lib/types";

export type Metric = "uv" | "heat";

interface MapShape {
  name: string;
  d: string;
}

const MAP = mapData as { viewBox: number[]; main: MapShape[]; matsu: MapShape[]; kinmen: MapShape[] };
const SHAPES = [...MAP.main, ...MAP.matsu, ...MAP.kinmen];
const INSETS: Array<[string, number, number, number, number]> = [
  ["連江縣", 16, 22, 132, 88],
  ["金門縣", 16, 118, 132, 110],
];
// The island shapes are drawn in fixed coordinates; move them into their (smaller) frames.
const INSET_SHAPE_TRANSFORM: Record<string, string> = {
  連江縣: "translate(29 11) scale(0.65)",
  金門縣: "translate(0 -72)",
};
// Tiny counties get an invisible, wider outline as a finger-sized tap target.
const SMALL_COUNTIES = new Set(["嘉義市", "基隆市", "新竹市", "臺北市", "連江縣"]);
// Larger first, so the smaller county's tap target is drawn above its bigger neighbour's (基隆 over 臺北).
const HIT_ORDER = ["臺北市", "基隆市", "新竹市", "嘉義市", "連江縣"];
const HIT_WIDTH: Record<string, number> = { 臺北市: 4, 基隆市: 4, 新竹市: 7, 嘉義市: 7, 連江縣: 20 };
const COLLAPSED_ROWS = 8;

interface NationalProps {
  counties: CountyOutlook[];
  dayIndex: 0 | 1;
  dayWord: string;
  selected: string;
  metric: Metric;
  onMetric: (metric: Metric) => void;
  onSelect: (county: string) => void;
}

const fmt = (value?: number, unit = "") => (value === undefined ? "--" : `${Math.round(value)}${unit}`);

export function National({ counties, dayIndex, dayWord, selected, metric, onMetric, onSelect }: NationalProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [phone] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches);

  // Crop the viewBox to the drawn shapes so the island fills its box.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    try {
      const box = svg.getBBox();
      if (box.width && box.height) svg.setAttribute("viewBox", `${box.x - 0.5} ${box.y - 8} ${box.width + 8.5} ${box.height + 16}`);
    } catch {
      // getBBox is unavailable (e.g. not rendered); keep the default viewBox.
    }
  }, []);

  const value = (c: CountyOutlook) => (metric === "uv" ? c.days[dayIndex].uvMax : c.days[dayIndex].apparentMax);
  const fill = (c: CountyOutlook) => (metric === "uv" ? uvColor(uvLevel(value(c))) : heatColor(heatLevel(value(c))));
  const describe = (c: CountyOutlook) =>
    metric === "uv" ? `${dayWord}已知最高 UV ${fmt(value(c))}` : `${dayWord}已知最高體感 ${fmt(value(c), "°")}`;
  const byName = new Map(counties.map((c) => [c.county, c]));
  const caption = byName.get(hovered ?? selected) ?? byName.get(selected)!;

  const sorted = [...counties].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === undefined || vb === undefined) return va === undefined ? (vb === undefined ? 0 : 1) : -1;
    return vb - va || (b.days[dayIndex].uvMax ?? 0) + (b.days[dayIndex].apparentMax ?? 0) - (a.days[dayIndex].uvMax ?? 0) - (a.days[dayIndex].apparentMax ?? 0);
  });
  const collapsed = phone && !showAll;
  const rows = collapsed ? sorted.slice(0, COLLAPSED_ROWS) : sorted;
  const levels = metric === "uv" ? UV_LEVELS : HEAT_LEVELS;
  const anyMissing = counties.some((c) => value(c) === undefined);
  const ordered = [...SHAPES.filter((s) => s.name !== selected), ...SHAPES.filter((s) => s.name === selected)];
  const renderBody = (shape: MapShape) => {
    const county = byName.get(shape.name);
    if (!county) return null;
    return (
      <g key={shape.name} transform={INSET_SHAPE_TRANSFORM[shape.name]}>
        <path
          d={shape.d}
          className={`county${shape.name === selected ? " is-selected" : ""}`}
          data-county={shape.name}
          fill={fill(county)}
          onClick={() => onSelect(shape.name)}
          onMouseEnter={() => setHovered(shape.name)}
          onMouseLeave={() => setHovered(null)}
        >
          <title>{`${shape.name} ${describe(county)}`}</title>
        </path>
      </g>
    );
  };

  return (
    <section aria-labelledby="national-title">
      <div className="section-head">
        <div>
          <h2 id="national-title">全台比較</h2>
          <p>{`各縣市${dayWord}資料中的最高值，缺值時段無法比較。點地圖或清單切換上方縣市。`}</p>
        </div>
        <div className="metric-toggle" role="group" aria-label="比較指標">
          <button className="tab" type="button" aria-pressed={metric === "uv"} onClick={() => onMetric("uv")}>
            紫外線
          </button>
          <button className="tab" type="button" aria-pressed={metric === "heat"} onClick={() => onMetric("heat")}>
            體感溫度
          </button>
        </div>
      </div>
      <div className="national">
        <div className="map-box">
          <svg ref={svgRef} viewBox={MAP.viewBox.join(" ")} role="img" aria-label={`台灣各縣市${dayWord}最高值地圖`}>
            {INSETS.map(([name, fx, fy, fw, fh]) => (
              <g key={name}>
                <rect className={`inset-frame${name === selected ? " is-selected" : ""}`} x={fx} y={fy} width={fw} height={fh} rx={10} aria-hidden="true" onClick={() => onSelect(name)} />
                <text className="inset-label" x={fx + 10} y={fy + 18}>
                  {name}
                </text>
              </g>
            ))}
            {ordered.filter((shape) => !SMALL_COUNTIES.has(shape.name)).map(renderBody)}
            {/* Invisible tap targets sit above the big counties but below the small ones, so a small county's own shape always wins. */}
            {HIT_ORDER.flatMap((name) => SHAPES.filter((shape) => shape.name === name)).map((shape) => (
              <g key={`hit-${shape.name}`} transform={INSET_SHAPE_TRANSFORM[shape.name]}>
                <path
                  d={shape.d}
                  className="county-hit"
                  data-county={shape.name}
                  style={{ strokeWidth: HIT_WIDTH[shape.name] ?? 30 }}
                  aria-hidden="true"
                  onClick={() => onSelect(shape.name)}
                  onMouseEnter={() => setHovered(shape.name)}
                  onMouseLeave={() => setHovered(null)}
                />
              </g>
            ))}
            {ordered.filter((shape) => SMALL_COUNTIES.has(shape.name)).map(renderBody)}
          </svg>
          <div className="map-caption">
            <span>{`${caption.county} · ${describe(caption)}`}</span>
            <span className="legend">
              {levels.map((level, index) => (
                <span key={level.name}>
                  <i style={{ background: metric === "uv" ? uvColor(index) : heatColor(index) }} />
                  {level.short}
                </span>
              ))}
              {anyMissing ? (
                <span>
                  <i style={{ background: "var(--missing)" }} />
                  資料不足
                </span>
              ) : null}
            </span>
          </div>
        </div>
        <div className="table-scroll">
          <table className="county-table">
            <thead>
              <tr>
                <th>縣市</th>
                <th className="r">最高 UV</th>
                <th className="r">最高體感</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const day = c.days[dayIndex];
                const ul = uvLevel(day.uvMax);
                const tl = heatLevel(day.apparentMax);
                return (
                  <tr key={c.county} className={c.county === selected ? "is-selected" : undefined}>
                    <td>
                      <button className="row-btn" type="button" aria-pressed={c.county === selected} onClick={() => onSelect(c.county)}>
                        <strong>{c.county}</strong>
                        <small>{c.regionLabel}</small>
                      </button>
                    </td>
                    <td className="r">
                      <span className="cell-chip" style={{ background: uvColor(ul), color: uvInk(ul) }}>
                        {fmt(day.uvMax)}
                      </span>
                    </td>
                    <td className="r" style={{ paddingRight: 8 }}>
                      <span className="cell-chip" style={{ background: heatColor(tl), color: heatInk(tl) }}>
                        {fmt(day.apparentMax, "°")}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {collapsed ? (
            <button className="btn-ghost show-all" type="button" onClick={() => setShowAll(true)}>
              看全部 {counties.length} 個縣市
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
