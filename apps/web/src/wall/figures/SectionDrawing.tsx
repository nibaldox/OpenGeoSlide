// Sección del muro berlinés a escala declarada: muro y empotramiento, terreno, fondo, plano crítico con su paralela,
// tramos libres y bulbos de cada fila, con θ, α, las longitudes y la barra de escala. Solo pinta: la geometría y la
// escala están en geometry.ts (puras, con prueba).
//
// Props: `input` (SectionInput de geometry.ts: h, embedment, rows [{depth, inclination, unbonded, bond}], criticalAngle,
// margin, shaftDiameter, en m y grados). `maxWidthPx` y `maxHeightPx` son el área disponible: la escala es la mayor
// normalizada que cabe en ella, y el dibujo se hace a ese tamaño en píxeles CSS (96 px por pulgada), de modo que la
// escala declarada es la del papel a 100 %.

import { plainSub } from '../plainSub';
import { useId } from 'react';
import './figures.css';
import { BERLIN_SCALES, SECTION_PAD, anchorLabelWidth, sectionSize, type BerlinLayout } from './berlinLayout';
import { formatDecimal, scaleAt, scaleFor, section, type SectionInput, type XZ } from './geometry';
import { legibleMinWidth } from './draw';
import { spreadRows } from './sheetPile';

export interface SectionDrawingProps {
  input: SectionInput;
  /** Ancho disponible para la figura (px CSS). Por omisión, 720. */
  maxWidthPx?: number;
  /** Alto disponible para la figura (px CSS). Por omisión, 560. */
  maxHeightPx?: number;
  /**
   * Berlinés lado a lado (MB-P2E2): la escala, la leyenda en columnas y los márgenes los fija `berlinLayout`, y la
   * profundidad z = 0 queda a `SECTION_PAD.top` px, como en el diagrama de presiones. Sin él, la mayor escala de la lista
   * que cabe en `maxWidthPx` × `maxHeightPx` (apilado).
   */
  layout?: Pick<BerlinLayout, 'denominator' | 'legendColumns'>;
}

const PAD = 44; // margen alrededor del dibujo para rótulos (px)
const LABEL_W = 190; // columna de rótulos a la derecha de los bulbos (px)
const ARC_RADIUS = 26; // radio de los arcos de θ y α (px)

/** Símbolo con subíndice: lo que va después del primer «_» en subíndice (L_f → L con f en sub). */
function Sub({ base, sub }: { base: string; sub: string }) {
  return (
    <>
      {base}
      <tspan baselineShift="sub" fontSize="80%">
        {sub}
      </tspan>
    </>
  );
}

/** Coordenadas del dibujo: `x` y `z` en metros a píxeles, con la caja de la figura en la esquina superior izquierda. */
interface Frame {
  px: (x: number) => number;
  pz: (z: number) => number;
  k: number;
}

function arcPath(cx: number, cy: number, r: number, from: number, to: number): string {
  // Ángulos en radianes medidos desde la horizontal hacia abajo (eje y de pantalla). Arco de radio r.
  const x1 = cx + r * Math.cos(from);
  const y1 = cy + r * Math.sin(from);
  const x2 = cx + r * Math.cos(to);
  const y2 = cy + r * Math.sin(to);
  const large = Math.abs(to - from) > Math.PI ? 1 : 0;
  const sweep = to > from ? 1 : 0;
  return `M${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 ${large} ${sweep} ${x2.toFixed(2)},${y2.toFixed(2)}`;
}

export function SectionDrawing({ input, maxWidthPx = 720, maxHeightPx = 560, layout }: SectionDrawingProps) {
  const id = useId().replace(/:/g, '');
  const g = section(input);
  const boxW = g.box.x1 - g.box.x0;
  const boxH = g.box.z1 - g.box.z0;
  const choice = layout
    ? scaleAt(layout.denominator, boxW, boxH)
    : scaleFor(boxW, boxH, Math.max(1, maxWidthPx - 2 * PAD - LABEL_W), Math.max(1, maxHeightPx - 2 * PAD), BERLIN_SCALES);
  const k = choice.pxPerMeter;
  const padLeft = layout ? SECTION_PAD.left : PAD;
  const padTop = layout ? SECTION_PAD.top : PAD;
  const frame: Frame = {
    k,
    px: (x) => padLeft + (x - g.box.x0) * k,
    pz: (z) => padTop + (z - g.box.z0) * k,
  };
  const size = layout
    ? sectionSize(choice, anchorLabelWidth(g))
    : { width: Math.ceil(choice.widthPx + 2 * PAD + LABEL_W), height: Math.ceil(choice.heightPx + 2 * PAD) };
  const { width, height } = size;
  const P = (pt: XZ): [number, number] => [frame.px(pt.x), frame.pz(pt.z)];
  const alphaRad = (input.criticalAngle * Math.PI) / 180;
  const scaleLabel = `Escala 1:${choice.denominator}`;
  const bottomY = frame.pz(g.box.z1);
  const barX = padLeft;
  const barY = bottomY + 16;
  const barLen = choice.bar.px;

  const anchorDescriptions = g.anchors
    .map(
      (a, i) =>
        `fila ${i + 1} a ${formatDecimal(a.depth, 2)} m, θ ${formatDecimal(a.inclination, 1)}°, L_f ${formatDecimal(a.unbonded, 2)} m, L_b ${formatDecimal(a.bond, 2)} m`,
    )
    .join('; ');
  const label =
    `Sección a ${scaleLabel.toLowerCase()} del muro: H ${formatDecimal(g.h, 2)} m, empotramiento D ${formatDecimal(g.embedment, 2)} m; ` +
    `plano crítico α ${formatDecimal(input.criticalAngle, 1)}° con paralela a χ ${formatDecimal(input.margin, 2)} m; ${anchorDescriptions}.`;

  // Los bloques de tres líneas de las filas no se pisan (MB-E29.2): a poca escala el segundo baja bajo el primero.
  const rowY = spreadRows(g.anchors.map((a) => P(a.tip)[1] - 6), 48);
  const [ox, oy] = P({ x: 0, z: g.h }); // pie del plano crítico (cara del muro, fondo de la excavación)
  const ground0 = P({ x: 0, z: 0 });
  const groundEnd = P(g.ground.to);
  const floorStart = P(g.floor.from);
  const floorEnd = P(g.floor.to);
  const wallTL = P({ x: g.wall.x0, z: g.wall.z0 });
  const wallBR = P({ x: g.wall.x1, z: g.wall.z1 });
  const planeEnd = P(g.criticalPlane.to);
  const parStart = P(g.parallel.from);
  const parEnd = P(g.parallel.to);

  return (
    <figure className="fig fig-section">
      <svg className="fig-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={plainSub(label)} style={{ minWidth: legibleMinWidth(width) }}>
        <defs>
          <pattern id={`${id}-soil`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)">
            <line className="fig-hatch" x1="0" y1="0" x2="0" y2="10" />
          </pattern>
          <marker id={`${id}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path className="fig-arrowhead" d="M0 0L10 5L0 10z" />
          </marker>
        </defs>

        {/* Terreno: retenido a la derecha del muro; bajo el fondo, a la izquierda; el muro encima. */}
        {[
          { x: frame.px(0), y: frame.pz(0), w: groundEnd[0] - frame.px(0), h: frame.pz(g.box.z1) - frame.pz(0) },
          { x: floorStart[0], y: floorStart[1], w: floorEnd[0] - floorStart[0], h: frame.pz(g.box.z1) - floorStart[1] },
        ].map((r, i) => (
          <g key={i}>
            <rect className="fig-soil" x={r.x} y={r.y} width={r.w} height={r.h} />
            <rect className="fig-soil-hatch" x={r.x} y={r.y} width={r.w} height={r.h} fill={`url(#${id}-soil)`} />
          </g>
        ))}

        {/* Muro (pilas y perforación) de 0 a H + D */}
        <rect className="fig-wall" x={wallTL[0]} y={wallTL[1]} width={wallBR[0] - wallTL[0]} height={wallBR[1] - wallTL[1]} />
        <text className="fig-text fig-num fig-halo" x={wallTL[0] - 6} y={wallBR[1] - 4} textAnchor="end">
          D = {formatDecimal(g.embedment, 2)} m
        </text>

        {/* Terreno y fondo */}
        <line className="fig-ground" x1={ground0[0]} y1={ground0[1]} x2={groundEnd[0]} y2={groundEnd[1]} />
        <line className="fig-floor" x1={floorStart[0]} y1={floorStart[1]} x2={floorEnd[0]} y2={floorEnd[1]} />
        <text className="fig-text" x={frame.px(g.box.x0) + 4} y={floorStart[1] - 36}>
          <tspan x={frame.px(g.box.x0) + 4} dy="0">fondo de la</tspan>
          <tspan x={frame.px(g.box.x0) + 4} dy="14">excavación</tspan>
          <tspan className="fig-num" x={frame.px(g.box.x0) + 4} dy="14">H = {formatDecimal(g.h, 2)} m</tspan>
        </text>

        {/* Horizontal de referencia de α y plano crítico */}
        <line className="fig-guide" x1={ox} y1={oy} x2={ox + ARC_RADIUS * 2.2} y2={oy} />
        <line className="fig-plane" x1={ox} y1={oy} x2={planeEnd[0]} y2={planeEnd[1]} />
        <path className="fig-angle" d={arcPath(ox, oy, ARC_RADIUS, 0, -alphaRad)} />
        <text className="fig-text fig-halo" x={ox + ARC_RADIUS + 4} y={oy + 14}>
          α = {formatDecimal(input.criticalAngle, 1)}°
        </text>

        {/* Paralela a χ del plano */}
        <line className="fig-parallel" x1={parStart[0]} y1={parStart[1]} x2={parEnd[0]} y2={parEnd[1]} />
        <text className="fig-text" x={parStart[0] + 8} y={parStart[1] - 4}>
          paralela, χ = {formatDecimal(input.margin, 2)} m
        </text>

        {/* Anclajes: tramo libre (continuo), bulbo (grueso y tenue), cruce con el plano y θ */}
        {g.anchors.map((a, i) => {
          const origin = P(a.origin);
          const free = P(a.freeEnd);
          const tip = P(a.tip);
          const cross = P(a.crossing);
                    const theta = (a.inclination * Math.PI) / 180;
          return (
            <g key={i} className={`fig-anchor fig-anchor-${i + 1}`}>
              <line className="fig-free" x1={origin[0]} y1={origin[1]} x2={free[0]} y2={free[1]} />
              <line className="fig-bond" x1={free[0]} y1={free[1]} x2={tip[0]} y2={tip[1]} />
              <circle className="fig-cross" cx={cross[0]} cy={cross[1]} r={3} />
              <text className="fig-text fig-num" x={tip[0] + 10} y={rowY[i]}>
                <tspan x={tip[0] + 10} dy="0">fila {i + 1} · z = {formatDecimal(a.depth, 2)} m</tspan>
                <tspan x={tip[0] + 10} dy="14">
                  <Sub base="L" sub="f" /> = {formatDecimal(a.unbonded, 2)} m · <Sub base="L" sub="b" /> = {formatDecimal(a.bond, 2)} m
                </tspan>
                <tspan x={tip[0] + 10} dy="14">
                  <Sub base="L" sub="cr" /> = {formatDecimal(a.crossingLength, 2)} m (cruce)
                </tspan>
              </text>
              <path className="fig-angle" d={arcPath(origin[0], origin[1], ARC_RADIUS, 0, theta)} />
              <text className="fig-text fig-num fig-halo" x={origin[0] + ARC_RADIUS + 10} y={origin[1] - 6}>
                θ = {formatDecimal(a.inclination, 1)}°
              </text>
            </g>
          );
        })}

        {/* Barra de escala y rótulo de escala */}
        <line className="fig-bar" x1={barX} y1={barY} x2={barX + barLen} y2={barY} />
        <line className="fig-bar" x1={barX} y1={barY - 4} x2={barX} y2={barY + 4} />
        <line className="fig-bar" x1={barX + barLen} y1={barY - 4} x2={barX + barLen} y2={barY + 4} />
        <text className="fig-text fig-num" x={barX} y={barY + 16}>
          {formatDecimal(choice.bar.meters, choice.bar.meters < 1 ? 1 : 0)} m
        </text>
        <text className="fig-text fig-scale" x={barX + barLen + 16} y={barY + 4}>
          {scaleLabel}
        </text>
      </svg>
      <figcaption className="fig-caption">
        <span className="fig-scale-tag">{scaleLabel}</span>, escala declarada a 100 % sobre el papel (96 px por pulgada).
      </figcaption>
      <ul className="fig-legend" data-columns={layout?.legendColumns ?? 1} aria-label="Leyenda de la sección">
        <li>
          <span className="fig-key fig-key-wall" aria-hidden="true" /> Muro (pilas), de 0 a H + D
        </li>
        <li>
          <span className="fig-key fig-key-plane" aria-hidden="true" /> Plano crítico, α = {formatDecimal(input.criticalAngle, 1)}°
        </li>
        <li>
          <span className="fig-key fig-key-parallel" aria-hidden="true" /> Paralela al plano a χ = {formatDecimal(input.margin, 2)} m
        </li>
        <li>
          <span className="fig-key fig-key-free" aria-hidden="true" /> Tramo libre L<sub>f</sub> (desde la cara del muro)
        </li>
        <li>
          <span className="fig-key fig-key-bond" aria-hidden="true" /> Bulbo L<sub>b</sub> (anclaje activo)
        </li>
        <li>
          <span className="fig-key fig-key-cross" aria-hidden="true" /> Cruce del anclaje con el plano crítico
        </li>
      </ul>
    </figure>
  );
}
