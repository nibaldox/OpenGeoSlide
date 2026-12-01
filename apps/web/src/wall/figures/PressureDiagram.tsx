// Diagrama aparente de presiones del muro berlinés (MB-3 a MB-6), con cotas, sobrecarga y cargas de los anclajes.
// Solo pinta: la geometría está en geometry.ts (pura, con prueba). Colores por clases CSS (figures.css), tokens del tema.
//
// Props: `input` (PressureDiagramInput de geometry.ts): h, z1, z2, za, zb, pe, ps, th, reaction, en m y kPa / kN/m.
// Las cifras salen del informe (`pressure.breaks`, `pressure.pe`, `pressure.ps`, `loads.th`, `loads.reaction`); quien
// monta la figura hace esa correspondencia, la figura no importa tipos del informe.

import { Sub } from '../labels';
import { plainSub } from '../plainSub';
import { useId } from 'react';
import './figures.css';
import { DIAGRAM_COMPACT_W } from './berlinLayout';
import { legibleMinWidth } from './draw';
import { formatDecimal, linearMap, pressureDiagram, type Pt, type PressureDiagramInput } from './geometry';

/** Maquetación alineada con la sección (MB-P2E2): ancho del dibujo, píxeles por metro de profundidad y altura de z = 0 (px). */
export interface PressureAlignment {
  widthPx: number;
  pxPerMeter: number;
  topPx: number;
}

export interface PressureDiagramProps {
  input: PressureDiagramInput;
  /**
   * Berlinés lado a lado: el diagrama se dibuja en px reales (sin escalar el `viewBox`) con la misma escala de profundidad que la
   * sección y z = 0 a `topPx` del borde superior, así una profundidad se lee igual en las dos figuras. Con menos de
   * `DIAGRAM_COMPACT_W` px, los rótulos de cargas y de tramos van en dos líneas. Sin él, el dibujo de siempre (470 × 300).
   */
  align?: PressureAlignment;
}

// Maquetación en píxeles de la figura (viewBox fijo; el SVG escala con el ancho de su contenedor).
const WIDTH = 470;
const HEIGHT = 300;
const TOP = 40;
const BOTTOM = 270;
const AXIS_X = 44; // eje de profundidades
const WALL_X = 170; // muro (p = 0): deja sitio a los rótulos de cargas a su izquierda (MB-P1U2)
const PRESSURE_PX = 130; // longitud en px del máximo de p
const LOAD_LENGTH = 58; // longitud de las flechas de carga
/** Alineado y estrecho: eje y muro más cerca (rótulos de carga de dos líneas, a la izquierda del muro). */
const COMPACT_WALL_X = 124;
const COMPACT_LOAD_LENGTH = 52;
/** Bajo el eje de p: su rótulo («p (kPa), hacia el terreno») y su aire. */
const FOOT_PX = 34;
/** A la derecha del máximo de p: la cota de 2H/3 y su rótulo (una línea, o dos en el diseño compacto). */
const RAMP_GAP = 22;
const RAMP_LABEL_ONE_LINE = 100;
const RAMP_LABEL_TWO_LINES = 58;

/** Un símbolo con subíndice: lo que va después del primer «_» se escribe como subíndice (T_H1 → T con H1 en sub). */
function Sym({ text }: { text: string }) {
  const at = text.indexOf('_');
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <tspan baselineShift="sub" fontSize="80%">
        {text.slice(at + 1)}
      </tspan>
    </>
  );
}

function polygonPoints(points: readonly Pt[], toX: (p: number) => number, toY: (z: number) => number): string {
  return points.map((pt) => `${toX(pt.p).toFixed(2)},${toY(pt.z).toFixed(2)}`).join(' ');
}

export function PressureDiagram({ input, align }: PressureDiagramProps) {
  const id = useId().replace(/:/g, '');
  const g = pressureDiagram(input);
  const compact = align !== undefined && align.widthPx < DIAGRAM_COMPACT_W;
  const top = align ? align.topPx : TOP;
  const bottom = align ? align.topPx + input.h * align.pxPerMeter : BOTTOM;
  const wallX = compact ? COMPACT_WALL_X : WALL_X;
  const loadLength = compact ? COMPACT_LOAD_LENGTH : LOAD_LENGTH;
  const pressurePx = align
    ? Math.max(40, Math.min(PRESSURE_PX, align.widthPx - wallX - RAMP_GAP - 6 - (compact ? RAMP_LABEL_TWO_LINES : RAMP_LABEL_ONE_LINE) - 4))
    : PRESSURE_PX;
  const width = align ? align.widthPx : WIDTH;
  const height = align ? bottom + FOOT_PX : HEIGHT;
  const toY = linearMap([0, input.h], [top, bottom]);
  const pMax = g.box.p1 > 0 ? g.box.p1 : 1;
  const toX = linearMap([0, pMax], [wallX, wallX + pressurePx]);
  const arrowId = `${id}-arrow`;
  const ticks = [0, input.za, input.zb, input.h];
  const figureLabel = plainSub(
    `Diagrama aparente de presiones, en kPa. Presión máxima del suelo p_e ${formatDecimal(input.pe, 1)} kPa; ` +
    `sobrecarga p_s ${formatDecimal(input.ps, 1)} kPa. Cargas: T_H1 ${formatDecimal(input.th[0], 1)} kN/m a ` +
    `${formatDecimal(input.z1, 2)} m; T_H2 ${formatDecimal(input.th[1], 1)} kN/m a ${formatDecimal(input.z2, 2)} m; ` +
    `R ${formatDecimal(input.reaction, 1)} kN/m en el fondo, a ${formatDecimal(input.h, 2)} m.`,
  );

  return (
    <figure className="fig fig-pressure">
      <svg
        className="fig-svg"
        viewBox={`0 0 ${width} ${height}`}
        width={align ? width : '100%'}
        height={align ? height : undefined}
        role="img"
        aria-label={figureLabel}
        style={align ? { minWidth: legibleMinWidth(width) } : { maxWidth: WIDTH, minWidth: legibleMinWidth(width) }}
      >
        <defs>
          <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path className="fig-arrowhead" d="M0 0L10 5L0 10z" />
          </marker>
        </defs>

        {/* Eje de profundidades y sus cotas */}
        <line className="fig-axis" x1={AXIS_X} x2={AXIS_X} y1={top} y2={bottom} />
        {ticks.map((z, i) => (
          <g key={i}>
            <line className="fig-axis" x1={AXIS_X - 4} x2={AXIS_X} y1={toY(z)} y2={toY(z)} />
            <text className="fig-text fig-num" x={AXIS_X - 7} y={toY(z) + 4} textAnchor="end">
              {formatDecimal(z, 2)}
            </text>
          </g>
        ))}
        <text className="fig-text" x={AXIS_X} y={top - 14} textAnchor="middle">
          z (m)
        </text>

        {/* Muro: línea vertical a p = 0 */}
        <line className="fig-wall" x1={wallX} x2={wallX} y1={top} y2={bottom} />

        {/* Sobrecarga (franja) y trapecio del suelo */}
        <polygon className="fig-surcharge" points={polygonPoints(g.surcharge, toX, toY)} />
        <polygon className="fig-soil-pressure" points={polygonPoints(g.soil, toX, toY)} />
        <polyline className="fig-total" points={polygonPoints(g.total, toX, toY)} />

        {/* Quiebres de la presión en z_a y z_b */}
        {[input.za, input.zb].map((z, i) => (
          <line key={i} className="fig-break" x1={wallX} x2={toX(g.total[i + 1].p)} y1={toY(z)} y2={toY(z)} />
        ))}

        {/* Cotas 2H₁/3 y 2H₃/3, a la derecha del diagrama (cada una en su tramo de profundidad) */}
        {[g.topRamp, g.bottomRamp].map((ramp, i) => {
          const x = wallX + pressurePx + RAMP_GAP;
          return (
            <g key={i}>
              <line className="fig-dim" x1={x} x2={x} y1={toY(ramp.z0)} y2={toY(ramp.z1)} markerStart={`url(#${arrowId})`} markerEnd={`url(#${arrowId})`} />
              <text className="fig-text" x={x + 6} y={(toY(ramp.z0) + toY(ramp.z1)) / 2 + (compact ? -4 : 4)}>
                <tspan x={x + 6}>
                  2H
                  <tspan baselineShift="sub" fontSize="80%">
                    {i === 0 ? '1' : '3'}
                  </tspan>
                  /3{compact ? '' : ` = ${formatDecimal(ramp.value, 2)} m`}
                </tspan>
                {compact ? (
                  <tspan x={x + 6} dy="16">
                    = {formatDecimal(ramp.value, 2)} m
                  </tspan>
                ) : null}
              </text>
            </g>
          );
        })}

        {/* Marcas de p_e y p_s */}
        {/* En dos líneas, a la derecha de su vértice: el diagrama alineado puede ser tan estrecho que una no cabe en el marco (MB-E29.2). */}
        {g.pressureMarks.map((mark) => {
          const x = toX(mark.p) + 8;
          return (
            <text key={mark.symbol} className="fig-text fig-num" x={x} y={toY(mark.z) - 10}>
              <tspan x={x} dy="-14">
                <Sym text={mark.symbol} /> ={' '}
              </tspan>
              <tspan x={x} dy="14">
                {formatDecimal(mark.value, 1)} kPa
              </tspan>
            </text>
          );
        })}

        {/* Cargas de los anclajes y la reacción: flechas sobre el muro, en z₁, z₂ y el fondo */}
        {g.loads.map((load) => (
          <g key={load.symbol}>
            <line
              className="fig-load"
              x1={wallX - loadLength}
              x2={wallX - 2}
              y1={toY(load.z)}
              y2={toY(load.z)}
              markerEnd={`url(#${arrowId})`}
            />
            {compact ? (
              <text className="fig-text fig-num" x={wallX - 6} y={toY(load.z) - 24} textAnchor="end">
                <tspan x={wallX - 6}>
                  <Sym text={load.symbol} />
                </tspan>
                <tspan x={wallX - 6} dy="16">
                  {formatDecimal(load.value, 1)} kN/m
                </tspan>
              </text>
            ) : (
              <text className="fig-text fig-num" x={wallX - 6} y={toY(load.z) - 6} textAnchor="end">
                <Sym text={load.symbol} /> {formatDecimal(load.value, 1)} kN/m
              </text>
            )}
          </g>
        ))}

        {/* Rótulos de los ejes */}
        <text className="fig-text" x={wallX + pressurePx / 2} y={bottom + 22} textAnchor="middle">
          p (kPa), hacia el terreno
        </text>
      </svg>
      <figcaption className="fig-caption">
        <span title="MB-3 a MB-6">Diagrama aparente de presiones</span>. Los anclajes y el fondo equilibran el diagrama: <Sub text="T_H1 + T_H2 + R" /> =
        área del diagrama ({formatDecimal(g.area, 1)} kN/m).
      </figcaption>
    </figure>
  );
}
