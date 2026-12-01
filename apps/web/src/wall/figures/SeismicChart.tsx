// Gráfico ΔP_AE frente a k_h (WC, Parte 2, ítem 2(c)): Mononobe-Okabe como magnitud, su componente horizontal y Seed y
// Whitman, la recta vertical del límite k_h,lím y las filas sin solución (una sola etiqueta para el grupo). Solo pinta:
// escala, series y textos están en seismic.ts (puros, con prueba). Colores por clases CSS (figures.css).
//
// Props: `input` (SeismicChartInput de seismic.ts: khLimit y rows con kh, status, deltaPae, deltaPaeHorizontal y
// deltaPaeSeedWhitman, en kN/m). `maxWidthPx` es el ancho máximo del gráfico (px CSS); el alto es fijo.

import { plainSub } from '../plainSub';
import './figures.css';
import { formatDecimal, legibleMinWidth } from './draw';
import { SymHtml, SymSvg } from './symbols';
import { chartMap, limitLabelText, placeChartLabels, seismicChart, type SeismicChartInput, type SeismicSeriesId } from './seismic';

export interface SeismicChartProps {
  input: SeismicChartInput;
  /** Ancho máximo del gráfico (px CSS). Por omisión, 640. */
  maxWidthPx?: number;
}

const DESIGN_W = 640;
const VIEW_H = 360;
const LEFT = 78;
const RIGHT = 28;
const TOP = 28;
const BOTTOM = 56; // el título del eje x va a 12 px del borde: con subíndice (k_h) su caja baja 9 px bajo la línea de base
/** Tamaño de letra de los números del gráfico (px, el de `.fig-num`): mide el rótulo sin solución. */
const LABEL_FONT_PX = 11;

/** Decimales que muestra un tick de paso `step` (1 → 0, 0,1 → 1, 0,05 → 2). */
function decimalsFor(step: number): number {
  if (step >= 1) return 0;
  return Math.min(4, Math.ceil(-Math.log10(step) - 1e-9));
}

const SERIES_LABEL: Record<Exclude<SeismicSeriesId, 'seed_whitman'>, string> = {
  mononobe_okabe: 'Mononobe-Okabe, magnitud',
  mononobe_okabe_horizontal: 'Mononobe-Okabe, componente horizontal',
};

export function SeismicChart({ input, maxWidthPx = 640 }: SeismicChartProps) {
  // MB-E30.3: se dibuja en los px de su contenedor (de 300 a 640): con escala 1 la letra no se encoge con el `viewBox`.
  const VIEW_W = Math.max(300, Math.min(DESIGN_W, Math.floor(maxWidthPx)));
  const g = seismicChart(input);
  const x = chartMap(g.x, LEFT, VIEW_W - RIGHT);
  const y = chartMap(g.y, VIEW_H - BOTTOM, TOP);
  const zeroY = y(0);
  const axisY = VIEW_H - BOTTOM;
  const xDec = decimalsFor(g.x.step);
  const yDec = decimalsFor(g.y.step);
  // Rótulos: el del límite (franja de arriba) y el de las filas sin solución (franja de abajo), cada uno con su lado (seismic.ts).
  const labels = placeChartLabels(g, x, { plotRightPx: VIEW_W - RIGHT, limitBaselineY: TOP + 12, noSolutionBaselineY: axisY - 12, fontPx: LABEL_FONT_PX });
  const noSolution = g.noSolutionLabel;

  const mo = g.series[0].points;
  const peak = mo.reduce((best, p) => (p.y > best.y ? p : best), mo[0] ?? { x: 0, y: 0 });
  const ariaLabel =
    `Gráfico de ΔP_AE frente a k_h, en kN/m. Mononobe-Okabe: máximo ${formatDecimal(peak.y, 1)} kN/m con k_h ${formatDecimal(peak.x, 2)}. ` +
    `Límite k_h,lím ${formatDecimal(g.limit, 3)}. ${g.noSolutionLabel ? g.noSolutionLabel.text + '.' : 'Todas las filas tienen solución.'}`;

  const linePath = (points: { x: number; y: number }[]) =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.x).toFixed(2)},${y(p.y).toFixed(2)}`).join(' ');

  return (
    <figure className="fig fig-seismic" style={{ maxWidth: maxWidthPx }}>
      <svg className="fig-svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} width="100%" role="img" aria-label={plainSub(ariaLabel)} style={{ maxWidth: VIEW_W, minWidth: legibleMinWidth(VIEW_W) }}>
        {/* Rejilla y ticks de ΔP (kN/m). */}
        {g.y.ticks.map((t, i) => (
          <g key={`y${i}`}>
            <line className="fig-grid" x1={LEFT} x2={VIEW_W - RIGHT} y1={y(t)} y2={y(t)} />
            <text className="fig-text fig-num" x={LEFT - 8} y={y(t) + 4} textAnchor="end">
              {formatDecimal(t, yDec)}
            </text>
          </g>
        ))}
        {/* Ticks de k_h. */}
        {g.x.ticks.map((t, i) => (
          <g key={`x${i}`}>
            <line className="fig-axis" x1={x(t)} x2={x(t)} y1={axisY} y2={axisY + 4} />
            <text className="fig-text fig-num" x={x(t)} y={axisY + 20} textAnchor="middle">
              {formatDecimal(t, xDec)}
            </text>
          </g>
        ))}

        {/* Ejes y cero de ΔP como referencia. */}
        <line className="fig-axis" x1={LEFT} x2={LEFT} y1={TOP} y2={axisY} />
        <line className="fig-axis" x1={LEFT} x2={VIEW_W - RIGHT} y1={axisY} y2={axisY} />
        <line className="fig-zero" x1={LEFT} x2={VIEW_W - RIGHT} y1={zeroY} y2={zeroY} />

        {/* Series. */}
        <path className="fig-series fig-series-mo" d={linePath(g.series[0].points)} />
        <path className="fig-series fig-series-horiz" d={linePath(g.series[1].points)} />
        <path className="fig-series fig-series-sw" d={linePath(g.series[2].points)} />
        {g.series.map((s) =>
          s.points.map((p, i) => (
            <circle key={`${s.id}-${i}`} className={`fig-point fig-point-${s.id.replace(/_/g, '-')}`} cx={x(p.x)} cy={y(p.y)} r={3} />
          )),
        )}

        {/* Recta vertical del límite k_h,lím, rotulada. */}
        <line className="fig-limit" x1={x(g.limit)} x2={x(g.limit)} y1={TOP} y2={axisY} />
        <text className="fig-text fig-num fig-halo" x={labels.limit.x} y={TOP + 12} textAnchor={labels.limit.anchor}>
          <SymSvg text={limitLabelText(g.limit)} />
        </text>

        {/* Filas sin solución: una marca por fila en el eje de k_h y un solo rótulo para el grupo. */}
        <g className="fig-nosol">
          {g.noSolution.map((k, i) => (
            <path key={`ns${i}`} d={`M${x(k) - 5},${axisY - 5} L${x(k) + 5},${axisY + 5} M${x(k) + 5},${axisY - 5} L${x(k) - 5},${axisY + 5}`} />
          ))}
        </g>
        {noSolution && labels.noSolution && (
          <text className="fig-text fig-num fig-halo" x={labels.noSolution.x} y={axisY - 12} textAnchor={labels.noSolution.anchor}>
            <SymSvg text={noSolution.text} />
          </text>
        )}

        {/* Rótulos de los ejes con unidades. */}
        <text className="fig-text" x={(LEFT + VIEW_W - RIGHT) / 2} y={VIEW_H - 12} textAnchor="middle">
          <SymSvg text="k_h (—)" />
        </text>
        <text className="fig-text" x={16} y={(TOP + axisY) / 2} textAnchor="middle" transform={`rotate(-90 16 ${(TOP + axisY) / 2})`}>
          <SymSvg text="ΔP_AE (kN/m)" />
        </text>
      </svg>
      <figcaption className="fig-caption">
        <SymHtml text="ΔP_AE" /> = <SymHtml text="P_AE" /> − <SymHtml text="P_A" /> (magnitud) y su componente horizontal, frente a{' '}
        <SymHtml text="k_h" />. Seed y Whitman, <SymHtml text="ΔP_AE" /> = ¾·<SymHtml text="k_h" />·½γH², aparte.
      </figcaption>
      <ul className="fig-legend" aria-label="Leyenda del gráfico">
        <li>
          <span className="fig-key fig-key-mo" aria-hidden="true" /> {SERIES_LABEL.mononobe_okabe}
        </li>
        <li>
          <span className="fig-key fig-key-horiz" aria-hidden="true" /> {SERIES_LABEL.mononobe_okabe_horizontal}
        </li>
        <li>
          <span className="fig-key fig-key-sw" aria-hidden="true" /> Seed y Whitman (¾·<SymHtml text="k_h" />·½γH²)
        </li>
        <li>
          <span className="fig-key fig-key-limit" aria-hidden="true" /> Límite <SymHtml text="k_h,lím" /> = tan φ′·(1 − <SymHtml text="k_v" />)
        </li>
        {g.noSolution.length > 0 ? (
          <li>
            <span className="fig-key fig-key-nosol" aria-hidden="true" /> Fila sin solución (Mononobe-Okabe): no tiene puntos
          </li>
        ) : null}
      </ul>
    </figure>
  );
}
