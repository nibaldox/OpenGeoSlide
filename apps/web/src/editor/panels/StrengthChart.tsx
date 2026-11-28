import { useId } from 'react';
import type { Point } from '../../engine/types';
import { anisotropyError, strengthCurveError } from '../state/validateLocal';
import { formatNumber, parseNumber, type PairRow, type UnitLabels } from './forms';
import {
  anisotropyChartData,
  bartonBandisChartData,
  bartonBandisTau,
  curveChartData,
  curveTau,
  niceTicks,
  numericPoints,
  type ChartData,
} from './strengthCurves';
import './m1.css';

// Gráficos SVG del panel de materiales de la v0.8 (F8.11): la curva τ–σ′n, la moduladora f(α) y la envolvente de Barton-Bandis.
// Cada gráfico es una imagen con nombre y descripción (`role="img"`), no depende del color (línea continua, línea de trazos y un marcador en
// cada punto de la tabla) y lleva debajo una tabla de respaldo con los mismos valores, para quien no ve el gráfico.

const WIDTH = 420;
const HEIGHT = 230;
const MARGIN = { left: 56, right: 14, top: 12, bottom: 38 };

/** Número de un eje o de la tabla de respaldo: 4 cifras significativas, con coma decimal. */
export function formatChartNumber(value: number): string {
  return formatNumber(Number(value.toPrecision(4)));
}

const parseCell = (text: string): number | null => {
  const p = parseNumber(text);
  return p.kind === 'ok' ? p.value : null;
};

export interface BackingTable {
  caption: string;
  columns: readonly string[];
  rows: readonly (readonly string[])[];
}

interface LineChartProps {
  /** Nombre accesible del gráfico («Material roca: gráfico de la curva τ–σ′n»). */
  title: string;
  /** Descripción en una frase: qué muestra y entre qué valores. Es la descripción accesible y el pie visible. */
  summary: string;
  xLabel: string;
  yLabel: string;
  data: ChartData;
  table: BackingTable;
  testId?: string;
}

/** Gráfico de líneas con ejes, marcas y la tabla de respaldo plegada debajo. */
export function LineChart({ title, summary, xLabel, yLabel, data, table, testId }: LineChartProps) {
  const base = useId();
  const titleId = `${base}-t`;
  const descId = `${base}-d`;
  const all = [...data.solid, ...data.dashed].flat();
  const yValues = all.map((p) => p[1]).filter(Number.isFinite);
  const yTicks = niceTicks(0, Math.max(0, ...yValues), 4);
  const xTicks = niceTicks(data.xDomain[0], data.xDomain[1], 5).filter((t) => t >= data.xDomain[0] - 1e-9 && t <= data.xDomain[1] + 1e-9);
  const [x0, x1] = data.xDomain;
  const y0 = yTicks[0] as number;
  const y1 = yTicks[yTicks.length - 1] as number;
  const plotW = WIDTH - MARGIN.left - MARGIN.right;
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const sx = (x: number): number => MARGIN.left + ((x - x0) / (x1 - x0 || 1)) * plotW;
  const sy = (y: number): number => MARGIN.top + plotH - ((y - y0) / (y1 - y0 || 1)) * plotH;
  const path = (points: readonly Point[]): string => points.map((p) => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');

  return (
    <figure className="ep-chart" data-testid={testId}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-labelledby={`${titleId} ${descId}`} preserveAspectRatio="xMidYMid meet">
        <title id={titleId}>{title}</title>
        <desc id={descId}>{summary}</desc>
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line className="ep-chart-grid" x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={sy(t)} y2={sy(t)} />
            <text className="ep-chart-text" x={MARGIN.left - 6} y={sy(t) + 3} textAnchor="end">
              {formatChartNumber(t)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <g key={`x${t}`}>
            <line className="ep-chart-axis" x1={sx(t)} x2={sx(t)} y1={MARGIN.top + plotH} y2={MARGIN.top + plotH + 4} />
            <text className="ep-chart-text" x={sx(t)} y={MARGIN.top + plotH + 15} textAnchor="middle">
              {formatChartNumber(t)}
            </text>
          </g>
        ))}
        <path className="ep-chart-axis" d={`M${MARGIN.left},${MARGIN.top} V${MARGIN.top + plotH} H${WIDTH - MARGIN.right}`} />
        <text className="ep-chart-text ep-chart-label" x={MARGIN.left + plotW / 2} y={HEIGHT - 6} textAnchor="middle">
          {xLabel}
        </text>
        <text className="ep-chart-text ep-chart-label" x={12} y={MARGIN.top + plotH / 2} textAnchor="middle" transform={`rotate(-90 12 ${MARGIN.top + plotH / 2})`}>
          {yLabel}
        </text>
        {data.dashed.map((line, i) => (
          <polyline key={`d${i}`} className="ep-chart-ext" points={path(line)} />
        ))}
        {data.solid.map((line, i) => (
          <polyline key={`s${i}`} className="ep-chart-line" points={path(line)} />
        ))}
        {data.markers.map((p, i) => (
          <circle key={`m${i}`} className="ep-chart-dot" cx={sx(p[0])} cy={sy(p[1])} r={3} />
        ))}
      </svg>
      <figcaption>{summary}</figcaption>
      <details>
        <summary>Ver los valores del gráfico en una tabla</summary>
        <table className="ep-table">
          <caption className="visually-hidden">{table.caption}</caption>
          <thead>
            <tr>
              {table.columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className="num">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Aviso en lugar del gráfico cuando todavía no hay nada fiable que dibujar. */
function ChartPlaceholder({ what }: { what: string }) {
  return <p className="muted small ep-chart-empty">El gráfico de {what} se dibuja cuando sus valores son válidos.</p>;
}

/** Gráfico de una curva τ–σ′n (F8.3) a partir de las filas del formulario; con la tabla incompleta o inválida, un aviso. */
export function CurveChart({ rows, units, scope }: { rows: readonly PairRow[]; units: UnitLabels; scope: string }) {
  const points = numericPoints(rows, parseCell);
  if (points === null || strengthCurveError(points) !== null) return <ChartPlaceholder what="la curva τ–σ′n" />;
  const data = curveChartData(points);
  const first = points[0] as Point;
  const last = points[points.length - 1] as Point;
  const xMax = data.xDomain[1];
  const summary =
    `Curva τ–σ′n de ${points.length} puntos, de σ′n = ${formatChartNumber(first[0])} ${units.stress} (τ = ${formatChartNumber(first[1])}) a ` +
    `σ′n = ${formatChartNumber(last[0])} ${units.stress} (τ = ${formatChartNumber(last[1])}). Línea continua: los tramos de la tabla. ` +
    `Línea de trazos: la prolongación del primer y del último tramo que usa el cálculo fuera de la tabla (τ nunca baja de 0).`;
  const table: BackingTable = {
    caption: `${scope}: valores del gráfico de la curva τ–σ′n`,
    columns: [`σ′n (${units.stress})`, `τ (${units.stress})`, 'Origen'],
    rows: [
      ...(first[0] > 0 ? [[formatChartNumber(0), formatChartNumber(curveTau(points, 0)), 'prolongación del primer tramo']] : []),
      ...points.map((p, i) => [formatChartNumber(p[0]), formatChartNumber(p[1]), `fila ${i + 1}`]),
      [formatChartNumber(xMax), formatChartNumber(curveTau(points, xMax)), 'prolongación del último tramo'],
    ],
  };
  return <LineChart title={`${scope}: gráfico de la curva τ–σ′n`} summary={summary} xLabel={`σ′n (${units.stress})`} yLabel={`τ (${units.stress})`} data={data} table={table} testId="curve-chart" />;
}

/** Gráfico de la moduladora f(α) (F8.4) a partir de las filas del formulario. */
export function AnisotropyChart({ rows, scope }: { rows: readonly PairRow[]; scope: string }) {
  const points = numericPoints(rows, parseCell);
  if (points === null || anisotropyError(points) !== null) return <ChartPlaceholder what="la anisotropía" />;
  const data = anisotropyChartData(points);
  const first = points[0] as Point;
  const last = points[points.length - 1] as Point;
  const fs = points.map((p) => p[1]);
  const summary =
    `Factor f según la inclinación α de la base, de −90° a 90°: ${points.length} puntos, con f entre ${formatChartNumber(Math.min(...fs))} y ${formatChartNumber(Math.max(...fs))}. ` +
    `α es positiva donde la base baja en el sentido del deslizamiento (el escarpe) y negativa al pie. Línea de trazos: f constante fuera de los extremos de la tabla.`;
  const table: BackingTable = {
    caption: `${scope}: valores del gráfico de la anisotropía`,
    columns: ['α (°)', 'f', 'Origen'],
    rows: [
      ...(first[0] > -90 ? [[formatChartNumber(-90), formatChartNumber(first[1]), 'constante desde la primera fila']] : []),
      ...points.map((p, i) => [formatChartNumber(p[0]), formatChartNumber(p[1]), `fila ${i + 1}`]),
      ...(last[0] < 90 ? [[formatChartNumber(90), formatChartNumber(last[1]), 'constante desde la última fila']] : []),
    ],
  };
  return <LineChart title={`${scope}: gráfico del factor de anisotropía f(α)`} summary={summary} xLabel="α (°)" yLabel="f" data={data} table={table} testId="anisotropy-chart" />;
}

/** Gráfico de la envolvente de Barton-Bandis (F8.2) con los tres valores del formulario; si alguno falta o está fuera de rango, un aviso. */
export function BartonBandisChart({ phiR, jrc, jcs, units, scope }: { phiR: string; jrc: string; jcs: string; units: UnitLabels; scope: string }) {
  const p = parseCell(phiR);
  const r = parseCell(jrc);
  const s = parseCell(jcs);
  if (p === null || r === null || s === null || !(p > 0 && p < 70) || !(r >= 0 && r <= 20) || !(s > 0)) return <ChartPlaceholder what="Barton-Bandis" />;
  const data = bartonBandisChartData(p, r, s);
  const xMax = data.xDomain[1];
  const summary =
    `Envolvente de Barton-Bandis con φr = ${formatChartNumber(p)}°, JRC = ${formatChartNumber(r)} y JCS = ${formatChartNumber(s)} ${units.stress}, ` +
    `de σ′n = 0 a ${formatChartNumber(xMax)} ${units.stress} (JCS/20). Línea continua: resistencia de pico, τ = σ′n·tan(φr + JRC·log10(JCS/σ′n)), con el ángulo total limitado a 70°. ` +
    `Línea de trazos: estado «Residual» (JRC = 0), τ = σ′n·tan φr.`;
  const steps = [0, 0.1, 0.25, 0.5, 0.75, 1].map((k) => k * xMax);
  const table: BackingTable = {
    caption: `${scope}: valores del gráfico de Barton-Bandis`,
    columns: [`σ′n (${units.stress})`, `τ de pico (${units.stress})`, `τ residual (${units.stress})`],
    rows: steps.map((sigma) => [formatChartNumber(sigma), formatChartNumber(bartonBandisTau(p, r, s, sigma)), formatChartNumber(bartonBandisTau(p, 0, s, sigma))]),
  };
  return <LineChart title={`${scope}: gráfico de la envolvente de Barton-Bandis`} summary={summary} xLabel={`σ′n (${units.stress})`} yLabel={`τ (${units.stress})`} data={data} table={table} testId="barton-bandis-chart" />;
}
