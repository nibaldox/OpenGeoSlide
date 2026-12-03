// Figuras SVG de los resultados probabilísticos (M2-WB, F9.8): histograma, CDF, sensibilidad y tornado.
// Cada figura es una imagen con nombre y descripción (`role="img"`), no depende solo del color (la línea FS = 1 lleva rótulo y las barras
// bajo 1 una trama) y trae debajo la tabla de sus valores, plegada. Colores: solo `var(--…)` (`prob.css`); sin dependencias nuevas.

import { useId, type ReactNode } from 'react';
import { cdfModel, histogramModel, niceTicks, placeLabel, scale, sensitivityModel, textWidthEstimate, tornadoModel } from './charts';
import { cdfOneLabel, cdfOneReading, count, fixed, percent, sig } from './format';
import type { ReliabilityMethodOut, SensitivityVar } from '../engine/types';
import './prob.css';

const W = 520;
const H = 250;
const M = { left: 52, right: 14, top: 14, bottom: 42 };
const PLOT_W = W - M.left - M.right;
const PLOT_H = H - M.top - M.bottom;

interface FigureProps {
  testId: string;
  title: string;
  summary: string;
  /** Tabla equivalente (plegada). */
  table: { caption: string; columns: readonly string[]; rows: readonly (readonly string[])[]; /** La primera columna nombra la fila (variable). */ rowHeaders?: boolean };
  children: ReactNode;
  height?: number;
  tableOpen?: boolean;
}

function Figure({ testId, title, summary, table, children, height = H }: FigureProps) {
  const base = useId();
  const titleId = `${base}-t`;
  const descId = `${base}-d`;
  return (
    <figure className="pr-figure" data-testid={testId}>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-labelledby={`${titleId} ${descId}`} preserveAspectRatio="xMidYMid meet" className="pr-svg">
        <title id={titleId}>{title}</title>
        <desc id={descId}>{summary}</desc>
        {children}
      </svg>
      <figcaption className="small muted">{summary}</figcaption>
      <details className="pr-details">
        <summary>Ver los valores del gráfico en una tabla</summary>
        <div className="results pr-table-wrap" tabIndex={0} role="region" aria-label={table.caption}>
          <table data-testid={`${testId}-table`}>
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
                  {row.map((cell, j) =>
                    j === 0 && table.rowHeaders ? (
                      <th key={j} scope="row">
                        {cell}
                      </th>
                    ) : (
                      <td key={j} className="num">
                        {cell}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function XAxis({ ticks, sx, y, label }: { ticks: number[]; sx: (v: number) => number; y: number; label: string }) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line className="pr-axis" x1={sx(t)} x2={sx(t)} y1={y} y2={y + 4} />
          <text className="pr-text" x={sx(t)} y={y + 16} textAnchor="middle">
            {sig(t, 3)}
          </text>
        </g>
      ))}
      <text className="pr-text pr-label" x={M.left + PLOT_W / 2} y={H - 6} textAnchor="middle">
        {label}
      </text>
    </g>
  );
}

function YAxis({ ticks, sy, label, format = (v: number) => sig(v, 3), x = M.left }: { ticks: number[]; sy: (v: number) => number; label: string; format?: (v: number) => string; x?: number }) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line className="pr-grid" x1={x} x2={W - M.right} y1={sy(t)} y2={sy(t)} />
          <text className="pr-text" x={x - 6} y={sy(t) + 4} textAnchor="end">
            {format(t)}
          </text>
        </g>
      ))}
      <text className="pr-text pr-label" x={12} y={M.top + PLOT_H / 2} textAnchor="middle" transform={`rotate(-90 12 ${M.top + PLOT_H / 2})`}>
        {label}
      </text>
    </g>
  );
}

const PLOT_LEFT = M.left;
const PLOT_RIGHT = M.left + PLOT_W;

/**
 * Línea vertical FS = 1 con su rótulo (arriba del área de trazado). El rótulo va a la derecha de la recta si cabe y, si no (PoF alta: la
 * recta queda en el extremo derecho), a la izquierda con `text-anchor: end` (E19d.3). `side` lo fija quien dibuja otros rótulos junto a la
 * recta, para que todos queden del mismo lado.
 */
function OneLine({ sx, label = 'FS = 1', side }: { sx: (v: number) => number; label?: string; side?: 'start' | 'end' }) {
  const x = sx(1);
  const place = side ? { x: side === 'start' ? x + 4 : x - 4, anchor: side } : placeLabel(x, textWidthEstimate(label, 11.5), PLOT_LEFT, PLOT_RIGHT, 4);
  return (
    <g data-testid="pr-fs-one">
      <line className="pr-one" x1={x} x2={x} y1={M.top} y2={M.top + PLOT_H} />
      <text className="pr-text pr-halo pr-one-label" x={place.x} y={M.top + 11} textAnchor={place.anchor} data-anchor={place.anchor}>
        {label}
      </text>
    </g>
  );
}

export function HistogramFigure({ method, label }: { method: ReliabilityMethodOut; label: string }) {
  // E19d.9 (R-U-10): cada histograma trae su propia trama; con varios métodos un `id` fijo se repetiría en el documento.
  const hatchId = `${useId().replace(/:/g, '')}-hatch`;
  const h = method.histogram;
  if (!h) return null;
  const model = histogramModel(h);
  const [d0, d1] = model.domain;
  const sx = scale(d0, d1, M.left, M.left + PLOT_W);
  const yMax = niceTicks(0, model.maxCount, 4);
  const top = yMax[yMax.length - 1] as number;
  const sy = scale(0, top, M.top + PLOT_H, M.top);
  const xTicks = niceTicks(d0, d1, 6).filter((t) => t >= d0 - 1e-9 && t <= d1 + 1e-9);
  const summary =
    `Histograma del FS de ${label} en ${model.bars.length} clases entre ${fixed(h.min)} y ${fixed(h.max)}, con ${count(model.total)} muestras válidas; ` +
    `la línea punteada marca FS = 1${method.pof ? ` y ${count(method.pof.count)} muestras quedan con FS < 1` : ''}.`;
  const minW = model.degenerate ? 0.02 : 0;
  return (
    <Figure
      testId="prob-histogram"
      title={`${label}: histograma del factor de seguridad`}
      summary={summary}
      table={{
        caption: `${label}: clases del histograma del FS`,
        columns: ['Clase', 'FS desde', 'FS hasta', 'Muestras'],
        rows: model.bars.map((b) => [String(b.index + 1), fixed(b.x0, 4), fixed(b.x1, 4), count(b.count)]),
      }}
    >
      <defs>
        <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" className="pr-hatch-line" />
        </pattern>
      </defs>
      <YAxis ticks={yMax} sy={sy} label="Muestras por clase" format={(v) => count(v)} />
      {model.bars.map((b) => {
        const x = sx(b.x0);
        const w = Math.max(1, sx(Math.max(b.x1, b.x0 + minW)) - x - 0.5);
        const y = sy(b.count);
        return (
          <g key={b.index} data-count={b.count} data-below={b.below ? 'true' : 'false'}>
            <rect className={b.below ? 'pr-bar pr-bar-below' : 'pr-bar'} x={x} y={y} width={w} height={Math.max(0, M.top + PLOT_H - y)} />
            {b.below ? <rect className="pr-bar-hatch" x={x} y={y} width={w} height={Math.max(0, M.top + PLOT_H - y)} fill={`url(#${hatchId})`} /> : null}
          </g>
        );
      })}
      <path className="pr-axis" d={`M${M.left},${M.top} V${M.top + PLOT_H} H${W - M.right}`} fill="none" />
      <OneLine sx={sx} />
      <XAxis ticks={xTicks} sx={sx} y={M.top + PLOT_H} label="Factor de seguridad (FS)" />
    </Figure>
  );
}

export function CdfFigure({ method, label }: { method: ReliabilityMethodOut; label: string }) {
  const model = cdfModel(method);
  if (!model) return null;
  const [d0, d1] = model.domain;
  const sx = scale(d0, d1, M.left, M.left + PLOT_W);
  const sy = scale(0, 1, M.top + PLOT_H, M.top);
  const xTicks = niceTicks(d0, d1, 6).filter((t) => t >= d0 - 1e-9 && t <= d1 + 1e-9);
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const pts = model.points;
  const path = pts.map(([x, p], i) => `${i === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(p).toFixed(1)}`).join(' ');
  const stride = Math.max(1, Math.ceil(pts.length / 31));
  // El primer punto de la CDF de las clases (el mínimo, con probabilidad 0) es el origen de la curva, no una lectura: no se tabula como «0 %».
  const tableRows = pts.filter((p, i) => p[1] > 0 && (i % stride === 0 || i === pts.length - 1)).map(([x, p]) => [fixed(x, 4), percent(p, 3)]);
  const reading = cdfOneReading(model.atOne, model.zero);
  const summary =
    `Función de distribución acumulada del FS de ${label}: la probabilidad de FS menor o igual que cada valor` +
    `${model.source === 'samples' ? ' (empírica con todas las muestras válidas)' : ' (empírica en los bordes de las 30 clases del histograma)'}. ` +
    `${reading}.`;
  const markY = sy(model.atOne);
  // E19d.3: el rótulo de P(FS < 1) y el de FS = 1 van del mismo lado de la recta, el que deja espacio.
  const pLabel = cdfOneLabel(model.atOne, model.zero);
  const side = placeLabel(sx(1), Math.max(textWidthEstimate(pLabel, 11), textWidthEstimate('FS = 1', 11.5)), PLOT_LEFT, PLOT_RIGHT, 6).anchor;
  const pPlace = { x: side === 'start' ? sx(1) + 6 : sx(1) - 6, anchor: side };
  return (
    <Figure
      testId="prob-cdf"
      title={`${label}: distribución acumulada del factor de seguridad`}
      summary={summary}
      table={{ caption: `${label}: valores de la CDF empírica del FS`, columns: ['FS (x)', 'P(FS ≤ x)'], rows: tableRows }}
    >
      <YAxis ticks={yTicks} sy={sy} label="Probabilidad acumulada" format={(v) => `${sig(v * 100, 3)} %`} />
      <path className="pr-axis" d={`M${M.left},${M.top} V${M.top + PLOT_H} H${W - M.right}`} fill="none" />
      <path className="pr-cdf" d={path} fill="none" />
      <OneLine sx={sx} side={side} />
      <line className="pr-guide" x1={M.left} x2={sx(1)} y1={markY} y2={markY} />
      <circle className="pr-mark" cx={sx(1)} cy={markY} r={4} data-testid="prob-cdf-at-one" data-p={String(model.atOne)} />
      {/* El rótulo va arriba, bajo «FS = 1», donde la curva no llega cuando la PoF es chica; con halo si la cruza. */}
      <text className="pr-text pr-halo" x={pPlace.x} y={M.top + 26} textAnchor={pPlace.anchor} data-anchor={pPlace.anchor} data-testid="prob-cdf-label">
        {pLabel}
      </text>
      <XAxis ticks={xTicks} sx={sx} y={M.top + PLOT_H} label="Factor de seguridad (FS)" />
    </Figure>
  );
}

const PANEL_W = 236;
const PANEL_H = 150;
const P_M = { left: 40, right: 8, top: 18, bottom: 26 };

export function SensitivityFigure({ variables, label, unitOf }: { variables: readonly SensitivityVar[]; label: string; unitOf?: (id: string) => string }) {
  const model = sensitivityModel(variables);
  if (model.panels.length === 0) return null;
  const cols = model.panels.length === 1 ? 1 : 2;
  const rows = Math.ceil(model.panels.length / cols);
  const panelW = cols === 1 ? W - 20 : PANEL_W;
  const height = rows * (PANEL_H + 14) + 6;
  const [y0, y1] = model.yDomain;
  const yTicks = niceTicks(y0, y1, 3).filter((t) => t >= y0 - 1e-9 && t <= y1 + 1e-9);
  const summary =
    `Sensibilidad de ${label}: el FS contra el valor de cada variable aleatoria, con las demás en su valor del modelo, en ${model.panels.length} ` +
    `${model.panels.length === 1 ? 'panel' : 'paneles'} con la misma escala vertical; la línea punteada marca FS = 1.`;
  const tableRows = model.panels.flatMap((p) => p.values.map((v, i) => [p.variable, sig(v, 5), fixed(p.fos[i] ?? null, 4)]));
  return (
    <Figure
      testId="prob-sensitivity"
      title={`${label}: sensibilidad del factor de seguridad`}
      summary={summary}
      height={height}
      table={{ caption: `${label}: FS en cada punto del barrido de cada variable`, columns: ['Variable', 'Valor', 'FS'], rows: tableRows, rowHeaders: true }}
    >
      {model.panels.map((p, k) => {
        const ox = (k % cols) * (panelW + 8) + 4;
        const oy = Math.floor(k / cols) * (PANEL_H + 14) + 4;
        const vals = p.values;
        const v0 = Math.min(...vals);
        const v1 = Math.max(...vals);
        const sx = scale(v0, v1, P_M.left, panelW - P_M.right);
        const sy = scale(y0, y1, PANEL_H - P_M.bottom, P_M.top);
        const xTicks = niceTicks(v0, v1, 3).filter((t) => t >= v0 - 1e-9 && t <= v1 + 1e-9);
        // Segmentos continuos: un FS nulo (el método no convergió) corta la línea, no se interpola.
        const segs: string[] = [];
        let cur = '';
        vals.forEach((v, i) => {
          const f = p.fos[i];
          if (typeof f === 'number') cur += `${cur ? 'L' : 'M'}${sx(v).toFixed(1)},${sy(f).toFixed(1)} `;
          else if (cur) {
            segs.push(cur);
            cur = '';
          }
        });
        if (cur) segs.push(cur);
        const unit = unitOf?.(p.variable);
        return (
          <g key={p.variable} transform={`translate(${ox} ${oy})`} data-panel={p.variable}>
            <text className="pr-text pr-panel-title" x={P_M.left} y={11}>
              {p.variable}
            </text>
            {yTicks.map((t) => (
              <g key={t}>
                <line className="pr-grid" x1={P_M.left} x2={panelW - P_M.right} y1={sy(t)} y2={sy(t)} />
                <text className="pr-text" x={P_M.left - 5} y={sy(t) + 4} textAnchor="end">
                  {sig(t, 3)}
                </text>
              </g>
            ))}
            {y0 < 1 && y1 > 1 ? <line className="pr-one pr-one-h" x1={P_M.left} x2={panelW - P_M.right} y1={sy(1)} y2={sy(1)} /> : null}
            <path className="pr-axis" d={`M${P_M.left},${P_M.top} V${PANEL_H - P_M.bottom} H${panelW - P_M.right}`} fill="none" />
            {segs.map((d, i) => (
              <path key={i} className="pr-line" d={d} fill="none" />
            ))}
            {vals.map((v, i) => (typeof p.fos[i] === 'number' ? <circle key={i} className="pr-dot" cx={sx(v)} cy={sy(p.fos[i] as number)} r={2.2} /> : null))}
            {xTicks.map((t) => (
              <g key={t}>
                <line className="pr-axis" x1={sx(t)} x2={sx(t)} y1={PANEL_H - P_M.bottom} y2={PANEL_H - P_M.bottom + 3} />
                <text className="pr-text" x={sx(t)} y={PANEL_H - P_M.bottom + 14} textAnchor="middle">
                  {sig(t, 3)}
                </text>
              </g>
            ))}
            {unit ? (
              <text className="pr-text pr-muted" x={panelW - P_M.right} y={11} textAnchor="end">
                {unit}
              </text>
            ) : null}
          </g>
        );
      })}
    </Figure>
  );
}

const T_M = { left: 96, right: 28, top: 36, bottom: 40 };
const ROW_H = 26;
const BASE_LABEL = 'valor del modelo';

export function TornadoFigure({ variables, label, baseFos }: { variables: readonly SensitivityVar[]; label: string; baseFos: number }) {
  const model = tornadoModel(variables, baseFos);
  if (model.rows.length === 0) return null;
  const plotW = W - T_M.left - T_M.right;
  const plotH = model.rows.length * ROW_H;
  const height = T_M.top + plotH + T_M.bottom;
  const [d0, d1] = model.domain;
  const sx = scale(d0, d1, T_M.left, T_M.left + plotW);
  const xTicks = niceTicks(d0, d1, 5).filter((t) => t >= d0 - 1e-9 && t <= d1 + 1e-9);
  const ordered = model.rows.filter((r) => r.swing !== null).map((r) => r.variable);
  const oneLabel = placeLabel(sx(1), textWidthEstimate('FS = 1', 11.5), T_M.left, W - 4, 4);
  const baseHalf = textWidthEstimate(BASE_LABEL, 11) / 2;
  const baseLabelX = Math.min(W - 4 - baseHalf, Math.max(T_M.left + baseHalf, sx(model.base)));
  const summary =
    `Tornado de ${label}: variables ordenadas por oscilación del FS (|FS en el extremo alto − FS en el extremo bajo|)` +
    `${ordered.length ? `; la mayor es ${ordered[0]}` : ''}. La línea continua es el FS en los valores del modelo (${fixed(model.base)}) y la punteada FS = 1.`;
  return (
    <Figure
      testId="prob-tornado"
      title={`${label}: tornado de sensibilidad del factor de seguridad`}
      summary={summary}
      height={height}
      table={{
        caption: `${label}: tornado, FS en los extremos del barrido de cada variable`,
        columns: ['Variable', 'FS extremo bajo', 'FS extremo alto', 'Oscilación'],
        rows: model.rows.map((r) => [r.variable, fixed(r.low, 4), fixed(r.high, 4), fixed(r.swing, 4)]),
        rowHeaders: true,
      }}
    >
      {xTicks.map((t) => (
        <g key={t}>
          <line className="pr-grid" x1={sx(t)} x2={sx(t)} y1={T_M.top} y2={T_M.top + plotH} />
          <text className="pr-text" x={sx(t)} y={T_M.top + plotH + 16} textAnchor="middle">
            {sig(t, 3)}
          </text>
        </g>
      ))}
      <text className="pr-text pr-label" x={T_M.left + plotW / 2} y={height - 6} textAnchor="middle">
        Factor de seguridad (FS)
      </text>
      {model.rows.map((r, i) => {
        const cy = T_M.top + i * ROW_H + ROW_H / 2;
        const hasBar = r.low !== null && r.high !== null;
        const a = hasBar ? Math.min(r.low as number, r.high as number) : 0;
        const b = hasBar ? Math.max(r.low as number, r.high as number) : 0;
        return (
          <g key={r.variable} data-variable={r.variable} data-swing={r.swing ?? ''}>
            <text className="pr-text" x={T_M.left - 8} y={cy + 4} textAnchor="end">
              {r.variable}
            </text>
            {hasBar ? (
              <>
                <rect className="pr-tornado-bar" x={sx(a)} y={cy - 8} width={Math.max(1, sx(b) - sx(a))} height={16} />
                <text className="pr-text pr-halo" x={sx(a) - 4} y={cy + 4} textAnchor="end">
                  {fixed(r.low === a ? r.low : r.high, 3)}
                </text>
                <text className="pr-text pr-halo" x={sx(b) + 4} y={cy + 4}>
                  {fixed(r.low === b ? r.low : r.high, 3)}
                </text>
              </>
            ) : (
              <text className="pr-text pr-muted" x={T_M.left + 4} y={cy + 4}>
                sin FS en un extremo del barrido
              </text>
            )}
          </g>
        );
      })}
      <line className="pr-base" x1={sx(model.base)} x2={sx(model.base)} y1={T_M.top - 4} y2={T_M.top + plotH} />
      {d0 < 1 && d1 > 1 ? <line className="pr-one" x1={sx(1)} x2={sx(1)} y1={T_M.top - 4} y2={T_M.top + plotH} /> : null}
      {d0 < 1 && d1 > 1 ? (
        <text className="pr-text pr-halo pr-one-label" x={oneLabel.x} y={T_M.top - 8} textAnchor={oneLabel.anchor} data-anchor={oneLabel.anchor}>
          FS = 1
        </text>
      ) : null}
      {/* El centro del barrido es el valor del modelo de cada variable (no la media de la distribución); su rótulo va una fila más arriba. */}
      <text className="pr-text pr-muted" x={baseLabelX} y={T_M.top - 22} textAnchor="middle">
        {BASE_LABEL}
      </text>
    </Figure>
  );
}
