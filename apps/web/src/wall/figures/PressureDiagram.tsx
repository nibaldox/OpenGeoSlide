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
import { formatDecimal, linearMap, pressureDiagram, type Pt, type PressureDiagramInput } from './geometry';

export interface PressureDiagramProps {
  input: PressureDiagramInput;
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

export function PressureDiagram({ input }: PressureDiagramProps) {
  const id = useId().replace(/:/g, '');
  const g = pressureDiagram(input);
  const toY = linearMap([0, input.h], [TOP, BOTTOM]);
  const pMax = g.box.p1 > 0 ? g.box.p1 : 1;
  const toX = linearMap([0, pMax], [WALL_X, WALL_X + PRESSURE_PX]);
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
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width="100%"
        role="img"
        aria-label={figureLabel}
        style={{ maxWidth: WIDTH }}
      >
        <defs>
          <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path className="fig-arrowhead" d="M0 0L10 5L0 10z" />
          </marker>
        </defs>

        {/* Eje de profundidades y sus cotas */}
        <line className="fig-axis" x1={AXIS_X} x2={AXIS_X} y1={TOP} y2={BOTTOM} />
        {ticks.map((z, i) => (
          <g key={i}>
            <line className="fig-axis" x1={AXIS_X - 4} x2={AXIS_X} y1={toY(z)} y2={toY(z)} />
            <text className="fig-text fig-num" x={AXIS_X - 7} y={toY(z) + 4} textAnchor="end">
              {formatDecimal(z, 2)}
            </text>
          </g>
        ))}
        <text className="fig-text" x={AXIS_X} y={TOP - 14} textAnchor="middle">
          z (m)
        </text>

        {/* Muro: línea vertical a p = 0 */}
        <line className="fig-wall" x1={WALL_X} x2={WALL_X} y1={TOP} y2={BOTTOM} />

        {/* Sobrecarga (franja) y trapecio del suelo */}
        <polygon className="fig-surcharge" points={polygonPoints(g.surcharge, toX, toY)} />
        <polygon className="fig-soil-pressure" points={polygonPoints(g.soil, toX, toY)} />
        <polyline className="fig-total" points={polygonPoints(g.total, toX, toY)} />

        {/* Quiebres de la presión en z_a y z_b */}
        {[input.za, input.zb].map((z, i) => (
          <line key={i} className="fig-break" x1={WALL_X} x2={toX(g.total[i + 1].p)} y1={toY(z)} y2={toY(z)} />
        ))}

        {/* Cotas 2H₁/3 y 2H₃/3, a la derecha del diagrama (cada una en su tramo de profundidad) */}
        {[g.topRamp, g.bottomRamp].map((ramp, i) => {
          const x = WALL_X + PRESSURE_PX + 22;
          return (
            <g key={i}>
              <line className="fig-dim" x1={x} x2={x} y1={toY(ramp.z0)} y2={toY(ramp.z1)} markerStart={`url(#${arrowId})`} markerEnd={`url(#${arrowId})`} />
              <text className="fig-text" x={x + 6} y={(toY(ramp.z0) + toY(ramp.z1)) / 2 + 4}>
                2H
                <tspan baselineShift="sub" fontSize="80%">
                  {i === 0 ? '1' : '3'}
                </tspan>
                /3 = {formatDecimal(ramp.value, 2)} m
              </text>
            </g>
          );
        })}

        {/* Marcas de p_e y p_s */}
        {g.pressureMarks.map((mark) => (
          <text
            key={mark.symbol}
            className="fig-text fig-num"
            x={toX(mark.p) + (mark.symbol === 'p_e' ? 0 : 4)}
            y={toY(mark.z) - 6}
            textAnchor={mark.symbol === 'p_e' ? 'middle' : 'start'}
          >
            <Sym text={mark.symbol} /> = {formatDecimal(mark.value, 1)} kPa
          </text>
        ))}

        {/* Cargas de los anclajes y la reacción: flechas sobre el muro, en z₁, z₂ y el fondo */}
        {g.loads.map((load) => (
          <g key={load.symbol}>
            <line
              className="fig-load"
              x1={WALL_X - LOAD_LENGTH}
              x2={WALL_X - 2}
              y1={toY(load.z)}
              y2={toY(load.z)}
              markerEnd={`url(#${arrowId})`}
            />
            <text className="fig-text fig-num" x={WALL_X - 6} y={toY(load.z) - 6} textAnchor="end">
              <Sym text={load.symbol} /> {formatDecimal(load.value, 1)} kN/m
            </text>
          </g>
        ))}

        {/* Rótulos de los ejes */}
        <text className="fig-text" x={WALL_X + PRESSURE_PX / 2} y={BOTTOM + 22} textAnchor="middle">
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
