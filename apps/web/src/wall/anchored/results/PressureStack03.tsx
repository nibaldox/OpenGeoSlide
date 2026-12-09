// Presiones apiladas del Lienzo de la 0.3 (MB3-E9 E-5): las tres componentes del informe (tierra, sobrecarga y agua) una sobre otra desde el muro hacia el terreno, cada una con su
// patrón además de su color, y el total con sus escalones (el contacto de dos estratos, por ejemplo). Misma escala de profundidad que el perfil y z = 0 a la misma altura
// (`layout03`). Solo pinta: las capas salen de `pressure03.ts`, con prueba (la suma de las componentes es el total a 1e-9 y cada área es la resultante del informe).

import { useId } from 'react';
import type { AnchoredReport } from '../types03';
import './figures03.css';
import { PAD, projector, ticksFor, type Layout03 } from './layout03';
import { COMPONENT_PAINT, type ComponentId, type ComponentPattern } from './palette03';
import { stackedPressure } from './pressure03';
import { dec } from './results03';

const AXIS_X = 40;
const WALL_X = 56;
/** A la derecha del máximo: el rótulo «p máx = 68,1 kPa». */
const LABEL_ROOM_PX = 118;
const LAYER_TEXT: Readonly<Record<ComponentId, string>> = { earth: 'Tierra (envolvente aparente)', surcharge: 'Sobrecarga', water: 'Agua' };

function PatternShape({ pattern, solid }: { pattern: ComponentPattern; solid: string }) {
  const style = { stroke: solid };
  if (pattern === 'diagonal') return <line x1="0" y1="0" x2="0" y2="6" style={{ ...style, strokeWidth: 1.5 }} />;
  if (pattern === 'dots') return <circle cx="3" cy="3" r="1.2" style={{ fill: solid, stroke: 'none' }} />;
  return <path d="M0 3 Q1.5 0.5 3 3 T6 3" style={{ ...style, strokeWidth: 1.2, fill: 'none' }} />;
}

export function PressureStack03({ report, layout }: { report: AnchoredReport; layout: Layout03 }) {
  const uid = useId().replace(/:/g, '');
  const stack = stackedPressure(report.pressure);
  const to = projector({ frontPx: 0, pxPerMeter: layout.pxPerMeter });
  const width = layout.pressure.width;
  const height = layout.pressure.height;
  const pxPerKpa = Math.max(24, width - WALL_X - LABEL_ROOM_PX) / (stack.pMax > 0 ? stack.pMax : 1);
  const toX = (p: number): number => WALL_X + p * pxPerKpa;
  const toY = to.z;
  const bottom = toY(stack.zMax);
  const ticks = ticksFor(stack.zMax, layout.pxPerMeter);
  const points = (pts: readonly { p: number; z: number }[]): string => pts.map((pt) => `${toX(pt.p).toFixed(2)},${toY(pt.z).toFixed(2)}`).join(' ');
  const peak = stack.total.find((pt) => pt.p === stack.pMax) ?? stack.total[0];
  const shown = stack.layers.filter((l) => !l.empty);
  const label = `Presiones apiladas, en kPa: ${shown.map((l) => `${LAYER_TEXT[l.id].toLowerCase()} ${dec(report.pressure.resultants[l.id], 1)} kN/m`).join('; ')}; total ${dec(report.pressure.resultants.total, 1)} kN/m. Presión máxima ${dec(stack.pMax, 1)} kPa.`;

  return (
    <figure className="fig wa03-fig wa03-pressure">
      <svg className="fig-svg" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label} style={{ minWidth: width }}>
        <defs>
          {shown.map((l) => {
            const paint = COMPONENT_PAINT[l.id];
            return (
              <pattern key={l.id} id={`${uid}-${l.id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform={l.id === 'earth' ? 'rotate(45)' : undefined}>
                <rect width="6" height="6" style={{ fill: paint.tint, stroke: 'none' }} />
                <PatternShape pattern={paint.pattern} solid={paint.solid} />
              </pattern>
            );
          })}
        </defs>

        {/* Eje de profundidades, igual que el del perfil */}
        <line className="fig-axis" x1={AXIS_X} x2={AXIS_X} y1={PAD.top} y2={bottom} />
        {ticks.map((z) => (
          <g key={z}>
            <line className="fig-axis" x1={AXIS_X - 4} x2={AXIS_X} y1={toY(z)} y2={toY(z)} />
            <text className="fig-text fig-num" x={AXIS_X - 7} y={toY(z) + 4} textAnchor="end">
              {dec(z, 0)}
            </text>
          </g>
        ))}
        <text className="fig-text" x={AXIS_X} y={PAD.top - 14} textAnchor="middle">
          z (m)
        </text>

        <line className="fig-wall" x1={WALL_X} x2={WALL_X} y1={PAD.top} y2={bottom} />

        {/* Las capas, apiladas: tierra, sobrecarga y agua */}
        {shown.map((l) => (
          <polygon
            key={l.id}
            className={`wa03-layer wa03-layer-${l.id}`}
            data-layer={l.id}
            points={points(l.points)}
            fill={`url(#${uid}-${l.id})`}
            style={{ stroke: COMPONENT_PAINT[l.id].solid }}
          />
        ))}

        {/* Escalones del total: dónde cambia la presión de golpe */}
        {stack.steps.map((s) => (
          <line key={s.z} className="wa03-step-tick" data-testid="wa03-step" x1={WALL_X} x2={toX(Math.max(s.before, s.after))} y1={toY(s.z)} y2={toY(s.z)} />
        ))}
        <polyline className="fig-total" points={points(stack.total)} />

        {peak ? (
          <text className="fig-text fig-num" x={toX(peak.p) + 8} y={toY(peak.z) + 4}>
            {`p máx = ${dec(stack.pMax, 1)} kPa`}
          </text>
        ) : null}

        {/* Eje de presiones */}
        <line className="fig-axis" x1={WALL_X} x2={toX(stack.pMax)} y1={bottom + 12} y2={bottom + 12} />
        <text className="fig-text fig-num" x={WALL_X} y={bottom + 28} textAnchor="middle">
          0
        </text>
        <text className="fig-text fig-num" x={toX(stack.pMax)} y={bottom + 28} textAnchor="middle">
          {dec(stack.pMax, 1)}
        </text>
        <text className="fig-text" x={(WALL_X + toX(stack.pMax)) / 2} y={bottom + 48} textAnchor="middle">
          p (kPa), hacia el terreno
        </text>
      </svg>
    </figure>
  );
}

/** Leyenda accesible de las presiones: cada componente con su muestra (color y patrón) y su resultante. */
export function PressureLegend03({ report }: { report: AnchoredReport }) {
  const uid = useId().replace(/:/g, '');
  const shown = (['earth', 'surcharge', 'water'] as const).filter((id) => report.pressure.components[id].length > 0);
  return (
    <ul className="wa03-legend" aria-label="Leyenda de las presiones" data-testid="wa03-pressure-legend">
      {shown.map((id) => {
        const paint = COMPONENT_PAINT[id];
        return (
          <li key={id} data-layer={id}>
            <svg className="wa03-swatch" width="22" height="12" aria-hidden="true" focusable="false">
              <defs>
                <pattern id={`${uid}-${id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform={id === 'earth' ? 'rotate(45)' : undefined}>
                  <rect width="6" height="6" style={{ fill: paint.tint, stroke: 'none' }} />
                  <PatternShape pattern={paint.pattern} solid={paint.solid} />
                </pattern>
              </defs>
              <rect width="22" height="12" fill={`url(#${uid}-${id})`} style={{ stroke: paint.solid, strokeWidth: 1 }} />
            </svg>
            <span>{`${LAYER_TEXT[id]}: ${dec(report.pressure.resultants[id], 1)} kN/m`}</span>
          </li>
        );
      })}
      <li>
        <svg className="wa03-swatch" width="22" height="12" aria-hidden="true" focusable="false">
          <line className="fig-total" x1="1" x2="21" y1="6" y2="6" />
        </svg>
        <span>{`Total: ${dec(report.pressure.resultants.total, 1)} kN/m`}</span>
      </li>
    </ul>
  );
}
