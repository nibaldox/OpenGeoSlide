// Tablestaca en voladizo (WC, Parte 2, ítem 3(a)): sección del pilote con el terreno retenido y la excavación, el
// diagrama de presiones netas con sus seis puntos acotados (kPa), el nivel del agua, las cotas L₃, L₄ y L₅, la ficha D
// y la profundidad del momento máximo con su valor. Escala vertical declarada; el ancho es fijo (el diagrama no está a
// escala). Solo pinta: la geometría está en sheetPile.ts (pura, con prueba). Colores por clases CSS (figures.css).
//
// Props: `input` (SheetPileFigureInput de sheetPile.ts: retainedHeight, waterDepth (null sin agua), diagram (seis
// puntos [z, p]), embedmentAdopted, l3, l4, l5, maxMoment y maxMomentDepth). `maxHeightPx` es el alto disponible: la
// escala vertical es la mayor normalizada que cabe.

import { useId } from 'react';
import './figures.css';
import { formatDecimal, linearMap } from './draw';
import { sheetPileGeometry, type SheetPileFigureInput } from './sheetPile';

export interface SheetPileDiagramProps {
  input: SheetPileFigureInput;
  /** Alto disponible para la figura (px CSS). Por omisión, 560. */
  maxHeightPx?: number;
}

const VIEW_W = 710;
const TOP = 34;
const BOTTOM = 34;
const AXIS_X = 200; // eje de profundidades (rótulos a su izquierda)
const SEC_X0 = 208; // borde izquierdo de la sección
const SEC_X1 = 300; // borde derecho de la sección
const PILE_X = 254; // centro del pilote
const PILE_HALF = 3;
const DIAG_X0 = 316; // zona del diagrama: de aquí a DIAG_X1 (presiones)
const DIAG_X1 = 436;
const PT_LABEL_X = 446; // columna de los rótulos de los seis puntos (kPa), con guías desde cada punto
const DIM_X = [566, 580, 594]; // columnas de cotas: L₃/L₄, ficha D y L₅
const DIM_LABEL_X = 632; // rótulos de las cotas, a la derecha de sus columnas

/** Símbolo con subíndice: lo que va después del primer «_» en subíndice (p_1 → p con 1 en sub). */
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

export function SheetPileDiagram({ input, maxHeightPx = 560 }: SheetPileDiagramProps) {
  const id = useId().replace(/:/g, '');
  const g = sheetPileGeometry(input, maxHeightPx);
  const k = g.scale.pxPerMeter;
  const height = Math.ceil(TOP + g.zMax * k + BOTTOM);
  const Y = linearMap([0, g.zMax], [TOP, TOP + g.zMax * k]);
  const pMin = g.pressure.min;
  const pMax = g.pressure.max;
  const pxPerKpa = (DIAG_X1 - DIAG_X0) / (pMax - pMin);
  const X = (p: number) => DIAG_X0 + (p - pMin) * pxPerKpa;
  const X0 = X(0);

  const pts = g.points.map((pt) => ({ x: X(pt.p), y: Y(pt.z) }));
  const polyline = pts.map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`).join(' ');
  const areaPoints = [...pts, { x: X0, y: Y(g.toe) }, { x: X0, y: Y(0) }].map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`).join(' ');

  const H = g.excavation;
  const zM = g.maxMoment.z;
  const L1 = g.waterLevel;
  const label =
    `Tablestaca en voladizo a escala 1:${g.scale.denominator} (escala vertical): H ${formatDecimal(H, 2)} m, ficha D ${formatDecimal(g.embedment.value, 2)} m, ` +
    `longitud total ${formatDecimal(g.toe, 2)} m. L₃ ${formatDecimal(g.l3.value, 2)} m, L₄ ${formatDecimal(g.l4.value, 2)} m, L₅ ${formatDecimal(g.l5.value, 2)} m. ` +
    `Presiones netas en kPa: ${g.points.map((pt) => `${pt.index}: ${formatDecimal(pt.z, 2)} m, ${formatDecimal(pt.p, 1)}`).join('; ')}. ` +
    `Momento máximo ${formatDecimal(g.maxMoment.value, 1)} kN·m/m a ${formatDecimal(zM, 2)} m del coronamiento` +
    (L1 !== null ? `. Nivel del agua a ${formatDecimal(L1, 2)} m` : '. Sin agua') +
    '.';

  // Rótulos del eje de profundidades (en orden de z, sin repetir la misma cota).
  const depthTicks: { z: number; text: string }[] = [
    { z: 0, text: 'coronamiento 0,00 m' },
    ...(L1 !== null ? [{ z: L1, text: `nivel del agua, L₁ = ${formatDecimal(L1, 2)} m` }] : []),
    { z: H, text: `excavación, H = ${formatDecimal(H, 2)} m` },
    { z: g.l3.to, text: `punto nulo, H + L₃ = ${formatDecimal(g.l3.to, 2)} m` },
    { z: zM, text: `momento máximo a z = ${formatDecimal(zM, 2)} m` },
    { z: g.toe, text: `punta, H + D = ${formatDecimal(g.toe, 2)} m` },
  ];

  // Cotas a la derecha: L₃ y L₄ (contiguas, columna 1), ficha D (columna 2), L₅ (columna 3).
  const dim = (xc: number, from: number, to: number, key: string) => (
    <g key={key}>
      <line className="fig-dim" x1={xc} x2={xc} y1={Y(from)} y2={Y(to)} markerStart={`url(#${id}-dim)`} markerEnd={`url(#${id}-dim)`} />
      <line className="fig-dim-tick" x1={xc - 4} x2={xc + 4} y1={Y(from)} y2={Y(from)} />
      <line className="fig-dim-tick" x1={xc - 4} x2={xc + 4} y1={Y(to)} y2={Y(to)} />
    </g>
  );

  return (
    <figure className="fig fig-sheetpile">
      <svg className="fig-svg" viewBox={`0 0 ${VIEW_W} ${height}`} width="100%" role="img" aria-label={label} style={{ maxWidth: VIEW_W }}>
        <defs>
          <marker id={`${id}-dim`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path className="fig-arrowhead fig-arrowhead-weight" d="M0 0L10 5L0 10z" />
          </marker>
          <pattern id={`${id}-soil`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)">
            <line className="fig-hatch" x1="0" y1="0" x2="0" y2="10" />
          </pattern>
        </defs>

        {/* Terreno: retenido a la izquierda del pilote (hasta la punta) y la zona excavada a la derecha (de H a la punta). */}
        <rect className="fig-soil" x={SEC_X0} y={Y(0)} width={PILE_X - PILE_HALF - SEC_X0} height={Y(g.toe) - Y(0)} />
        <rect className="fig-soil-hatch" x={SEC_X0} y={Y(0)} width={PILE_X - PILE_HALF - SEC_X0} height={Y(g.toe) - Y(0)} fill={`url(#${id}-soil)`} />
        <rect className="fig-soil" x={PILE_X + PILE_HALF} y={Y(H)} width={SEC_X1 - PILE_X - PILE_HALF} height={Y(g.toe) - Y(H)} />
        <rect className="fig-soil-hatch" x={PILE_X + PILE_HALF} y={Y(H)} width={SEC_X1 - PILE_X - PILE_HALF} height={Y(g.toe) - Y(H)} fill={`url(#${id}-soil)`} />
        <line className="fig-ground" x1={SEC_X0} x2={PILE_X - PILE_HALF} y1={Y(0)} y2={Y(0)} />
        <line className="fig-floor" x1={PILE_X + PILE_HALF} x2={SEC_X1} y1={Y(H)} y2={Y(H)} />

        {/* Nivel del agua (mismo nivel a ambos lados) */}
        {L1 !== null && <line className="fig-water" x1={SEC_X0} x2={SEC_X1} y1={Y(L1)} y2={Y(L1)} />}

        {/* Pilote de 0 a la punta. */}
        <rect className="fig-wall" x={PILE_X - PILE_HALF} y={Y(0)} width={PILE_HALF * 2} height={Y(g.toe) - Y(0)} />

        {/* Eje de presiones (p = 0) y diagrama de presiones netas, positivo hacia la excavación (a la derecha). */}
        <line className="fig-axis" x1={X0} x2={X0} y1={Y(0)} y2={Y(g.toe)} />
        <polygon className="fig-soil-pressure" points={areaPoints} />
        <polyline className="fig-total" points={polyline} />
        {pts.map((pt, i) => (
          <circle key={i} className="fig-point-net" cx={pt.x} cy={pt.y} r={2.5} />
        ))}
        {g.points.map((pt, i) =>
          pt.duplicate ? null : (
            <g key={`p${i}`}>
              <line className="fig-dim-tick" x1={pts[i].x + 3} x2={PT_LABEL_X - 4} y1={pts[i].y} y2={pts[i].y} />
              <text className="fig-text fig-num fig-halo" x={PT_LABEL_X} y={pts[i].y + 4}>
                <Sym text={`p_${pt.index}`} /> = {formatDecimal(pt.p, 1)} kPa
              </text>
            </g>
          ),
        )}

        {/* Línea del momento máximo a través del pilote y del diagrama. */}
        <line className="fig-moment" x1={SEC_X0} x2={DIAG_X1 + 6} y1={Y(zM)} y2={Y(zM)} />
        <text className="fig-text fig-num fig-halo" x={PILE_X + PILE_HALF + 8} y={Y(zM) - 6}>
          M<tspan baselineShift="sub" fontSize="80%">máx</tspan> = {formatDecimal(g.maxMoment.value, 1)} kN·m/m
        </text>

        {/* Eje de profundidades con su cota de cada punto característico. */}
        <line className="fig-axis" x1={AXIS_X} x2={AXIS_X} y1={Y(0)} y2={Y(g.toe)} />
        {depthTicks.map((t, i) => (
          <g key={i}>
            <line className="fig-axis" x1={AXIS_X - 4} x2={AXIS_X} y1={Y(t.z)} y2={Y(t.z)} />
            <text className="fig-text fig-num" x={AXIS_X - 8} y={Y(t.z) + 4} textAnchor="end">
              {t.text}
            </text>
          </g>
        ))}
        <text className="fig-text" x={AXIS_X} y={TOP - 14} textAnchor="middle">
          z (m)
        </text>

        {/* Cotas: L₃ (de H a z₄) y L₄ (de z₄ a la punta), ficha D (de H a la punta) y L₅ (de z₅ a la punta), con sus
            rótulos a la derecha, cada uno a una altura distinta para que no se pisen. */}
        {dim(DIM_X[0], g.l3.from, g.l3.to, 'l3')}
        {dim(DIM_X[0], g.l4.from, g.l4.to, 'l4')}
        {dim(DIM_X[1], g.embedment.from, g.embedment.to, 'd')}
        {dim(DIM_X[2], g.l5.from, g.l5.to, 'l5')}
        {[
          { x: DIM_X[0], z: (g.l3.from + g.l3.to) / 2, text: <>L<tspan baselineShift="sub" fontSize="80%">3</tspan> = {formatDecimal(g.l3.value, 2)} m</> },
          { x: DIM_X[0], z: g.l4.from + 0.75 * g.l4.value, text: <>L<tspan baselineShift="sub" fontSize="80%">4</tspan> = {formatDecimal(g.l4.value, 2)} m</> },
          { x: DIM_X[1], z: g.embedment.from + 0.4 * g.embedment.value, text: <>D = {formatDecimal(g.embedment.value, 2)} m</> },
          { x: DIM_X[2], z: g.l5.from + g.l5.value / 2, text: <>L<tspan baselineShift="sub" fontSize="80%">5</tspan> = {formatDecimal(g.l5.value, 2)} m</> },
        ].map((row, i) => (
          <g key={`cota${i}`}>
            <line className="fig-dim-tick" x1={row.x + 4} x2={DIM_LABEL_X - 4} y1={Y(row.z)} y2={Y(row.z)} />
            <text className="fig-text fig-num fig-halo" x={DIM_LABEL_X} y={Y(row.z) + 4}>
              {row.text}
            </text>
          </g>
        ))}

        {/* Barra de escala vertical: 1 m real. */}
        <line className="fig-bar" x1={SEC_X0} x2={SEC_X0} y1={height - BOTTOM + 6} y2={height - BOTTOM + 6 + k} />
        <text className="fig-text fig-num" x={SEC_X0 + 8} y={height - BOTTOM + 6 + k / 2 + 4}>
          1 m (escala 1:{g.scale.denominator})
        </text>
      </svg>
      <figcaption className="fig-caption">
        Escala vertical <span className="fig-scale-tag">1:{g.scale.denominator}</span> sobre el papel a 96 px por pulgada. El
        diagrama de presiones netas no está a escala horizontal: positivo hacia la excavación (a la derecha). Momento máximo{' '}
        {formatDecimal(g.maxMoment.value, 1)} kN·m/m a {formatDecimal(zM, 2)} m del coronamiento.
      </figcaption>
      <ul className="fig-legend" aria-label="Leyenda de la tablestaca">
        <li>
          <span className="fig-key fig-key-wall" aria-hidden="true" /> Tablestaca, de 0 a la punta (H + D = {formatDecimal(g.toe, 2)} m)
        </li>
        <li>
          <span className="fig-key fig-key-pressure" aria-hidden="true" /> Presión neta, kPa (positiva hacia la excavación)
        </li>
        {L1 !== null && (
          <li>
            <span className="fig-key fig-key-water" aria-hidden="true" /> Nivel del agua a ambos lados, L₁ = {formatDecimal(L1, 2)} m
          </li>
        )}
        <li>
          <span className="fig-key fig-key-moment" aria-hidden="true" /> Profundidad del momento máximo, z = {formatDecimal(zM, 2)} m
        </li>
      </ul>
    </figure>
  );
}
