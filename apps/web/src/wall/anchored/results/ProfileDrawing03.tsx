// Perfil del Lienzo de la 0.3 (MB3-E9 E-5): el muro de 0 a H, los estratos como bandas (con su color y, desde el noveno, un rayado), la napa (z_w y z_e), el plano crítico y cada fila de
// anclajes con su tramo libre y el bulbo coloreado por el estrato en que cae (`bulb.segments`). Solo pinta: las posiciones salen de `profile03.ts` y `layout03.ts`, con prueba.
// Se dibuja en px reales (sin escalar un `viewBox`), como el berlinés alineado: la letra queda en 11-12 px a cualquier ancho (MB-E29.2/E30.3). Las filas se rotulan en una columna
// a la derecha del perfil (completas, o solo su número en teléfono), separadas para que no se pisen.

import { useId } from 'react';
import { scaleAt } from '../../figures/geometry';
import type { AnchoredReport } from '../types03';
import './figures03.css';
import { LABEL_LINE_PX, PAD, clearLabelYs, lengthText, projector, spreadLabels, ticksFor, type Layout03 } from './layout03';
import { hatchOf, stratumPaint } from './palette03';
import type { ProfileGeometry, RowFigure } from './profile03';
import { dec } from './results03';

/** Ancho del muro y de la tira de números de estrato, a su izquierda (px). */
const WALL_PX = 6;
const STRIP_PX = 16;
const STRIP_GAP_PX = 2;

/** Punta de flecha (px) en el extremo de un anclaje que sigue más allá de la caja: apunta hacia abajo y a la derecha, con su inclinación. */
function arrowAt(x: number, y: number, inclination: number): string {
  const a = (inclination * Math.PI) / 180;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  const [nx, ny] = [-dy, dx];
  return `${x + dx * 7},${y + dy * 7} ${x + nx * 4},${y + ny * 4} ${x - nx * 4},${y - ny * 4}`;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** Nombre accesible del perfil: qué hay (filas, estratos, napa) y los números de cada fila. */
export function profileLabel(report: AnchoredReport, g: ProfileGeometry): string {
  const rows = report.rows.map((r, i) => `fila ${i + 1}: z ${dec(r.depth, 2)} m, θ ${dec(r.inclination, 1)}°, tramo libre ${lengthText(r.unbonded_length)} m, bulbo ${lengthText(r.bond_length)} m${r.feasible ? '' : ', no factible'}`);
  const strata = g.bands.length > 0 ? `, ${plural(g.bands.length, 'estrato', 'estratos')}` : '';
  const water = g.water ? `, napa a ${dec(g.water.table, 2)} m` : '';
  return `Perfil del muro de ${dec(g.height, 2)} m con ${plural(report.rows.length, 'fila', 'filas')} de anclajes${strata}${water}. ${rows.join('; ')}.`;
}

function RowLabel({ row, report, x, y, full }: { row: RowFigure; report: AnchoredReport; x: number; y: number; full: boolean }) {
  const r = report.rows[row.index]!;
  const mark = row.feasible ? '' : '× ';
  return (
    <text className="fig-text fig-num wa03-row-label" x={x} y={y} data-testid="wa03-row-label" data-feasible={String(row.feasible)}>
      {full ? (
        <>
          <tspan x={x} y={y}>{`${mark}F${row.index + 1} · z ${dec(r.depth, 2)} m · θ ${dec(r.inclination, 1)}°`}</tspan>
          <tspan x={x} y={y + LABEL_LINE_PX}>{`Lf ${lengthText(r.unbonded_length)} m · Lb ${lengthText(r.bond_length)} m`}</tspan>
        </>
      ) : (
        `${row.index + 1}${row.feasible ? '' : '×'}`
      )}
    </text>
  );
}

export function ProfileDrawing03({ geometry: g, report, layout }: { geometry: ProfileGeometry; report: AnchoredReport; layout: Layout03 }) {
  const uid = useId().replace(/:/g, '');
  const to = projector(layout);
  const k = layout.pxPerMeter;
  const { width, height } = layout.profile;
  const wallX = to.x(0);
  const rightX = to.x(g.box.x1);
  const bottomY = to.z(g.box.z1);
  const full = layout.labelMode === 'full';
  const hatches = [...new Set(g.bands.map((b) => hatchOf(b.index)).filter((h) => h > 0))];
  const frontBands = g.bands.filter((b) => b.z1 > g.height && b.z0 < g.box.z1);
  // Un estrato que empieza bajo la caja (la caja se acota con bulbos enormes) no se dibuja: su número y su leyenda siguen.
  const drawnBands = g.bands.filter((b) => b.z0 < g.box.z1);

  // Rótulos de las filas, en la columna de la derecha, de modo que no se pisen.
  const labelGap = full ? 2 * LABEL_LINE_PX + 2 : LABEL_LINE_PX;
  const rowYs = spreadLabels(
    g.rows.map((r) => to.z(r.end.z) - (full ? 7 : -4)),
    labelGap,
    PAD.top + 8,
    bottomY - (full ? LABEL_LINE_PX + 4 : 4),
  );
  // «continúa»: una línea por anclaje que sale de la caja, junto al borde derecho y sin pisarse.
  const continues = g.rows.flatMap((r, i) => (r.continues ? [i] : []));
  const continuesText = (i: number): string => `F${g.rows[i]!.index + 1} continúa: ${lengthText(g.rows[i]!.continues!.length)} m`;
  // C1-8: cada rótulo va en el primer sitio libre de arriba abajo, que no toque ningún anclaje, línea guía, flecha ni otro rótulo. E16-5: si no hay, no se pinta en el dibujo: va a la lista bajo la figura.
  const continuesYs = clearLabelYs(
    continues.map(continuesText),
    rightX - 6,
    wallX + 2,
    PAD.top + 10,
    bottomY - 6,
    [
      ...g.rows.map((r) => [to.x(r.origin.x), to.z(r.origin.z), to.x(r.end.x), to.z(r.end.z)]),
      ...g.rows.map((r, i) => [to.x(r.end.x) + 5, to.z(r.end.z), rightX + 6, rowYs[i]! - 4]),
      ...(g.plane ? [[wallX, to.z(g.plane.from.z), to.x(g.plane.to.x), to.z(g.plane.to.z)]] : []),
    ],
    continues.map((i) => {
      const [x, y] = [to.x(g.rows[i]!.end.x), to.z(g.rows[i]!.end.z)];
      return { x0: x - 5, y0: y - 5, x1: x + 8, y1: y + 5 };
    }),
  );
  // Las filas que «continúan» y no tienen sitio libre en el dibujo (hueco angosto con muchas filas inclinadas): van a una lista accesible bajo la figura.
  const unplaced = continues.filter((_, n) => continuesYs[n] === null);
  // Números de los estratos, en la tira a la izquierda del muro.
  const bandYs = spreadLabels(
    g.bands.map((b) => to.z((b.z0 + Math.min(b.z1, g.box.z1)) / 2) + 4),
    LABEL_LINE_PX,
    PAD.top + 8,
    bottomY - 4,
  );
  const ticks = ticksFor(g.box.z1, k);
  const bar = scaleAt(layout.denominator, width / k, height / k).bar;
  // Marca de la napa: un triángulo con la letra «w» (z_w) o «e» (z_e) a la izquierda del muro; si se pisan, la segunda se corre.
  const markX = wallX - WALL_PX - STRIP_PX - STRIP_GAP_PX - 14;
  const waterMarks = g.water
    ? [
        { id: 'table', letter: 'w', y: to.z(g.water.table), x: markX },
        { id: 'excavation', letter: 'e', y: to.z(g.water.excavation), x: Math.abs(to.z(g.water.excavation) - to.z(g.water.table)) < 11 ? markX - 16 : markX },
      ]
    : [];

  return (
    <figure className="fig wa03-fig wa03-profile">
      <svg
        className="fig-svg"
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label={profileLabel(report, g)}
        style={{ minWidth: width }}
      >
        <defs>
          {hatches.map((h) => (
            <pattern key={h} id={`${uid}-hatch${h}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform={`rotate(${h === 1 ? 45 : -45})`}>
              <line className="wa03-hatch-line" x1="0" y1="0" x2="0" y2="7" />
            </pattern>
          ))}
        </defs>

        {/* Eje de profundidades y sus cotas */}
        <line className="fig-axis" x1={PAD.left - 6} x2={PAD.left - 6} y1={PAD.top} y2={bottomY} />
        {ticks.map((z) => (
          <g key={z}>
            <line className="fig-axis" x1={PAD.left - 10} x2={PAD.left - 6} y1={to.z(z)} y2={to.z(z)} />
            <text className="fig-text fig-num" x={PAD.left - 13} y={to.z(z) + 4} textAnchor="end">
              {dec(z, 0)}
            </text>
          </g>
        ))}
        <text className="fig-text" x={PAD.left - 6} y={PAD.top - 14} textAnchor="end">
          z (m)
        </text>

        {/* Estratos: bandas a ambos lados del muro (a la izquierda solo bajo el fondo de la excavación) */}
        {drawnBands.map((b) => {
          const paint = stratumPaint(b.index);
          const hatch = hatchOf(b.index);
          const z1 = Math.min(b.z1, g.box.z1);
          return (
            <g key={b.index}>
              <rect className="wa03-band" data-testid="wa03-band" data-stratum={b.index} x={wallX} y={to.z(b.z0)} width={rightX - wallX} height={(z1 - b.z0) * k} style={{ fill: paint.tint }} />
              {hatch > 0 ? <rect data-testid="wa03-band-hatch" data-hatch={hatch} data-stratum={b.index} x={wallX} y={to.z(b.z0)} width={rightX - wallX} height={(z1 - b.z0) * k} fill={`url(#${uid}-hatch${hatch})`} /> : null}
            </g>
          );
        })}
        {frontBands.map((b) => {
          const paint = stratumPaint(b.index);
          const hatch = hatchOf(b.index);
          const z0 = Math.max(b.z0, g.height);
          const z1 = Math.min(b.z1, g.box.z1);
          return (
            <g key={b.index}>
              <rect className="wa03-band-front" data-testid="wa03-band-front" data-stratum={b.index} x={PAD.left} y={to.z(z0)} width={wallX - PAD.left} height={(z1 - z0) * k} style={{ fill: paint.tint }} />
              {hatch > 0 ? <rect data-testid="wa03-band-hatch" data-hatch={hatch} data-stratum={b.index} x={PAD.left} y={to.z(z0)} width={wallX - PAD.left} height={(z1 - z0) * k} fill={`url(#${uid}-hatch${hatch})`} /> : null}
            </g>
          );
        })}

        {/* Terreno, fondo de la excavación y plano crítico */}
        <line className="fig-ground" x1={wallX} x2={rightX} y1={to.z(0)} y2={to.z(0)} />
        <line className="fig-floor" x1={PAD.left} x2={wallX} y1={to.z(g.height)} y2={to.z(g.height)} />
        {g.plane ? (
          <>
            <line className="fig-plane" x1={wallX} y1={to.z(g.plane.from.z)} x2={to.x(g.plane.to.x)} y2={to.z(g.plane.to.z)} />
            <text className="fig-text fig-num" x={to.x(g.plane.to.x)} y={PAD.top - 8} textAnchor="middle">
              {`α = ${dec(g.plane.angle, 1)}°`}
            </text>
          </>
        ) : null}

        {/* Napa: z_w detrás del muro y z_e en la excavación */}
        {g.water && g.water.table <= g.box.z1 ? <line className="wa03-water" data-testid="wa03-water-table" x1={markX - 6} x2={rightX} y1={to.z(g.water.table)} y2={to.z(g.water.table)} /> : null}
        {g.water && g.water.excavation <= g.box.z1 ? <line className="wa03-water" data-testid="wa03-water-excavation" x1={markX - 6} x2={wallX} y1={to.z(g.water.excavation)} y2={to.z(g.water.excavation)} /> : null}
        {waterMarks.map((m) => (
          <g key={m.id}>
            <polygon className="wa03-water-mark" points={`${m.x - 5},${m.y - 8} ${m.x + 5},${m.y - 8} ${m.x},${m.y}`} />
            <text className="fig-text fig-num wa03-water-text fig-halo" x={m.x - 8} y={m.y - 1} textAnchor="end">
              {m.letter}
            </text>
          </g>
        ))}

        {/* Filas: tramo libre y bulbo por estrato */}
        {g.rows.map((row, i) => {
          const labelX = rightX + 10;
          const labelY = rowYs[i]!;
          return (
            <g key={row.index} data-row={row.index}>
              <line className="wa03-free" data-testid="wa03-free" data-feasible={String(row.feasible)} x1={to.x(row.origin.x)} y1={to.z(row.origin.z)} x2={to.x(row.freeEnd.x)} y2={to.z(row.freeEnd.z)} />
              {row.segments.map((s, j) => (
                <g key={j}>
                  <line className="wa03-bulb-halo" x1={to.x(s.from.x)} y1={to.z(s.from.z)} x2={to.x(s.to.x)} y2={to.z(s.to.z)} />
                  <line
                    className="wa03-bulb"
                    data-testid="wa03-bulb"
                    data-stratum={s.index}
                    data-allowed={String(s.allowed)}
                    x1={to.x(s.from.x)}
                    y1={to.z(s.from.z)}
                    x2={to.x(s.to.x)}
                    y2={to.z(s.to.z)}
                    style={{ stroke: stratumPaint(s.index).solid }}
                  />
                </g>
              ))}
              {row.crossing.x <= g.box.x1 && row.crossing.z <= g.box.z1 ? <circle className="wa03-cross" data-testid="wa03-cross" cx={to.x(row.crossing.x)} cy={to.z(row.crossing.z)} r="3" /> : null}
              {row.continues ? <polygon className="wa03-continues-mark" data-testid="wa03-continues-mark" points={arrowAt(to.x(row.end.x), to.z(row.end.z), row.inclination)} /> : null}
              <line className="wa03-lead" x1={to.x(row.end.x) + 5} y1={to.z(row.end.z)} x2={labelX - 4} y2={labelY - 4} />
              <RowLabel row={row} report={report} x={labelX} y={labelY} full={full} />
            </g>
          );
        })}

        {/* Los anclajes que salen de la caja (bulbos enormes): «continúa» con su longitud, a la derecha del perfil y separados */}
        {g.rows.map((row, i) => {
          const y = row.continues ? continuesYs[continues.indexOf(i)] : null;
          return y === null || y === undefined ? null : (
            <text key={`c${row.index}`} className="fig-text fig-num fig-halo wa03-continues" data-testid="wa03-continues" x={rightX - 6} y={y} textAnchor="end">
              {continuesText(i)}
            </text>
          );
        })}

        {/* Muro y tira con el número de cada estrato */}
        <rect className="wa03-wall" data-testid="wa03-wall" x={wallX - WALL_PX} y={to.z(0)} width={WALL_PX} height={g.height * k} />
        {drawnBands.map((b) => {
          const z1 = Math.min(b.z1, g.box.z1);
          const x = wallX - WALL_PX - STRIP_GAP_PX - STRIP_PX;
          return <rect key={b.index} className="wa03-strip-edge" x={x} y={to.z(b.z0)} width={STRIP_PX} height={(z1 - b.z0) * k} style={{ fill: stratumPaint(b.index).tint }} />;
        })}
        {g.bands.map((b, i) => (
          <text key={b.index} className="fig-text fig-num fig-halo" data-testid="wa03-stratum-number" x={wallX - WALL_PX - STRIP_GAP_PX - STRIP_PX / 2} y={bandYs[i]!} textAnchor="middle">
            {b.index + 1}
          </text>
        ))}

        {/* Escala */}
        <line className="wa03-scale-bar" x1={PAD.left} x2={PAD.left + bar.px} y1={height - 30} y2={height - 30} />
        <text className="fig-text fig-num" x={PAD.left + bar.px + 6} y={height - 26}>
          {`${bar.meters} m`}
        </text>
        <text className="fig-text fig-num" x={PAD.left} y={height - 6}>
          {`Escala 1:${layout.denominator}`}
        </text>
      </svg>
      {unplaced.length > 0 ? (
        <ul className="wa03-continues-list" aria-label="Anclajes que continúan fuera del dibujo" data-testid="wa03-continues-list">
          {unplaced.map((i) => (
            <li key={g.rows[i]!.index}>{`F${g.rows[i]!.index + 1} continúa: L = ${lengthText(g.rows[i]!.continues!.length)} m`}</li>
          ))}
        </ul>
      ) : null}
    </figure>
  );
}

/** Leyenda accesible del perfil: cada estrato con su muestra (color y rayado) y los trazos del dibujo. */
export function ProfileLegend03({ geometry: g }: { geometry: ProfileGeometry }) {
  const uid = useId().replace(/:/g, '');
  return (
    <ul className="wa03-legend" aria-label="Leyenda del perfil" data-testid="wa03-legend">
      {g.bands.map((b) => {
        const paint = stratumPaint(b.index);
        const hatch = hatchOf(b.index);
        return (
          <li key={b.index} data-stratum={b.index}>
            <svg className="wa03-swatch" width="22" height="12" aria-hidden="true" focusable="false">
              {hatch > 0 ? (
                <defs>
                  <pattern id={`${uid}-s${b.index}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform={`rotate(${hatch === 1 ? 45 : -45})`}>
                    <line className="wa03-hatch-line" x1="0" y1="0" x2="0" y2="6" />
                  </pattern>
                </defs>
              ) : null}
              <rect width="22" height="12" style={{ fill: paint.tint, stroke: paint.solid, strokeWidth: 3 }} data-testid="wa03-swatch" data-stratum={b.index} />
              {hatch > 0 ? <rect width="22" height="12" fill={`url(#${uid}-s${b.index})`} /> : null}
            </svg>
            <span>{`${b.index + 1} · ${b.name}`}</span>
          </li>
        );
      })}
      <li>
        <svg className="wa03-swatch" width="22" height="12" aria-hidden="true" focusable="false">
          <line className="wa03-free" x1="1" x2="21" y1="6" y2="6" />
        </svg>
        <span>Tramo libre</span>
      </li>
      <li>
        <svg className="wa03-swatch" width="22" height="12" aria-hidden="true" focusable="false">
          <line className="wa03-bulb-halo" x1="1" x2="21" y1="6" y2="6" />
          <line className="wa03-bulb" x1="1" x2="21" y1="6" y2="6" style={{ stroke: 'var(--canvas-selected)' }} />
        </svg>
        <span>Bulbo (color del estrato)</span>
      </li>
      <li>
        <svg className="wa03-swatch" width="22" height="12" aria-hidden="true" focusable="false">
          <line className="fig-plane" x1="1" x2="21" y1="6" y2="6" />
        </svg>
        <span>Plano crítico</span>
      </li>
      {g.rows.some((r) => !r.feasible) ? (
        <li data-testid="wa03-legend-bad">
          <svg className="wa03-swatch" width="22" height="12" aria-hidden="true" focusable="false">
            <line className="wa03-free-bad" x1="1" x2="21" y1="6" y2="6" />
          </svg>
          <span>Fila no factible (×)</span>
        </li>
      ) : null}
      {g.water ? (
        <li>
          <svg className="wa03-swatch" width="22" height="12" aria-hidden="true" focusable="false">
            <line className="wa03-water" x1="1" x2="21" y1="6" y2="6" />
          </svg>
          <span>{`Napa: w = ${dec(g.water.table, 2)} m, e = ${dec(g.water.excavation, 2)} m`}</span>
        </li>
      ) : null}
    </ul>
  );
}
