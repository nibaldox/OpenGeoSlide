// Figuras vectoriales del informe PDF del muro (MB-E25.3). Se dibujan en primitivas de jsPDF con la geometría pura que ya usa la
// aplicación (`retaining.ts`, `sheetPile.ts`, `geometry.ts`, `berlinLayout.ts`, `seismic.ts`): cada función toma lo que da la
// geometría en px a 96 por pulgada y lo lleva a milímetros con `PX_MM`, así que la escala 1:N que declara la figura es la del
// papel. La escala va escrita en el pie y es una de la serie normalizada de cada figura. Paleta de papel, DejaVu y los rótulos
// con halo; los que coloca `layoutLabels` no se pisan (las pruebas lo miden con la fuente real).
//
// El gráfico sísmico y el diagrama de la tablestaca no son dibujos a escala horizontal: lo dicen en su pie.

import { CONTENT_W, MARGIN, type Writer } from '../../report/writer';
import { BERLIN_SCALES, SECTION_PAD } from '../figures/berlinLayout';
import { formatDecimal, linearMap, pressureDiagram, scaleFor, section, type Pt, type PressureDiagramInput, type SectionInput } from '../figures/geometry';
import { retainingFigure, type PlacedLabel, type RetainingFigure, type RetainingFigureInput } from '../figures/retaining';
import { chartMap, limitLabelText, placeChartLabels, seismicChart, type SeismicChartInput } from '../figures/seismic';
import { SHEET_TOP, sheetPileGeometry, type SheetPileFigureInput } from '../figures/sheetPile';
import { FIG, FigureCanvas, PX_MM, type Stroke } from './canvas';
import type { WallFigureSpec } from './types';

/** Lo que devuelve un dibujo: su escala declarada (o `null` si no es a escala), y su caja en mm de página. */
export interface FigureDrawn {
  /** Denominador N de la escala 1:N; `null` en el gráfico sísmico. */
  denominator: number | null;
  /** Caja de la figura en la página (mm). */
  box: { x: number; y: number; width: number; height: number };
  /** Cajas (mm de página) de los rótulos del dibujo, medidas con la fuente real; para comprobar que no se pisan. */
  labels: { id: string; x1: number; x2: number; y1: number; y2: number }[];
  /** Texto del pie, con la escala. */
  caption: string;
}

/** Escalas normalizadas de cada figura: las de la geometría que las elige. */
export const RETAINING_SCALES = [50, 75, 100, 200, 250, 500] as const;
export const BERLIN_FIGURE_SCALES = BERLIN_SCALES;
export const SHEET_SCALES = [50, 100, 200, 250, 500] as const;

/** Alto máximo (mm) de una figura sobre el papel. */
const MAX_FIGURE_MM = 105;
/** Tamaño de los rótulos de las figuras: un poco menos que el de la geometría (11 px) para que la fuente proporcional quepa donde el cálculo supuso una monoespaciada. */
const LABEL_SCALE = 0.92;
/** Pie de una figura que debe caber junto a ella (barra de escala y primera línea del texto), mm. */
const FOOT_MM = 16;

const fd = formatDecimal;
const strokeOf = (color: FigureColor, width: number, dash?: readonly number[]): Stroke => ({ color, width, dash });
type FigureColor = Stroke['color'];

/** Marco fino alrededor del dibujo y arranque: `x0` centra el dibujo en la columna de texto. */
function place(w: Writer, widthMm: number, heightMm: number): { x0: number; y0: number } {
  w.ensure(heightMm + FOOT_MM + 2);
  const x0 = MARGIN + Math.max(-4, (CONTENT_W - widthMm) / 2);
  return { x0, y0: w.y + 1 };
}

function frame(c: FigureCanvas, widthPx: number, heightPx: number): void {
  c.rect(0, 0, widthPx, heightPx, null, strokeOf(FIG.frame, 0.75));
}

/** Barra de escala de `meters` m a 1:`denominator` (mm de papel = 1000·m/N) con su rótulo, a la izquierda bajo el marco. */
function scaleBar(w: Writer, x: number, y: number, meters: number, denominator: number): number {
  const doc = w.doc;
  const len = (meters * 1000) / denominator;
  doc.setDrawColor(...FIG.ink);
  doc.setLineWidth(0.45);
  doc.line(x, y, x + len, y);
  doc.line(x, y - 1, x, y + 1);
  doc.line(x + len, y - 1, x + len, y + 1);
  w.font('normal', 8);
  doc.setTextColor(...FIG.ink);
  w.text(`${fd(meters, meters < 1 ? 1 : 0)} m`, x + len + 2, y + 1);
  return len;
}

/** Texto de la escala: «Escala 1:100 (a 100 % sobre el papel; 1 m = 10 mm)». */
export function scaleText(denominator: number): string {
  const mm = 1000 / denominator;
  return `Escala 1:${denominator} (a 100 % sobre el papel; 1 m = ${fd(mm, Number.isInteger(mm) ? 0 : 1)} mm)`;
}

function caption(w: Writer, text: string): void {
  w.paragraph(text, 8.5);
}

function legend(w: Writer, items: readonly string[]): void {
  if (items.length > 0) w.bullets('Leyenda y datos de la figura', [...items]);
}

// ── Muro en voladizo ────────────────────────────────────────────────────────────────────────────────────────

const RET_STROKE: Record<string, Stroke> = {
  'fig-ground': strokeOf(FIG.ink, 2),
  'fig-heel-plane': strokeOf(FIG.muted, 1.25, [6, 3]),
  'fig-dim-tick': strokeOf(FIG.muted, 1),
  'fig-dim': strokeOf(FIG.muted, 1),
  'fig-force-weight': strokeOf(FIG.ink, 1.75),
  'fig-force-active': strokeOf(FIG.accent, 2),
  'fig-force-passive': strokeOf(FIG.ok, 2),
  'fig-force-surcharge': strokeOf(FIG.info, 1.5),
  'fig-force-normal': strokeOf(FIG.ink, 2),
};

/** Los rótulos de la figura medidos con la fuente real, en mm de página: la caja de cada uno, con su ancla. */
function labelBoxes(c: FigureCanvas, labels: readonly PlacedLabel[]): FigureDrawn['labels'] {
  return labels.map((l) => {
    const size = l.fontSize * LABEL_SCALE;
    const width = c.textWidthPx(l.text, size) * c.fx;
    const x = c.X(l.x);
    const x1 = l.textAnchor === 'start' ? x : l.textAnchor === 'end' ? x - width : x - width / 2;
    const y = c.Y(l.y);
    return { id: l.id, x1, x2: x1 + width, y1: y - size * 0.75 * (25.4 / 72) * 0.78, y2: y + size * 0.75 * (25.4 / 72) * 0.25 };
  });
}

function drawRetainingBody(c: FigureCanvas, fig: RetainingFigure): void {
  for (const r of fig.rects) {
    if (r.cls === 'fig-soil') {
      c.rect(r.x, r.y, r.width, r.height, FIG.soil, null);
      c.hatch(r.x, r.y, r.width, r.height);
    } else c.rect(r.x, r.y, r.width, r.height, FIG.concrete, strokeOf(FIG.ink, 1.5));
  }
  for (const s of fig.segments) {
    const stroke = RET_STROKE[s.cls] ?? strokeOf(FIG.ink, 1);
    if (s.marker === 'dim') c.dimension(s.x1, s.y1, s.x2, s.y2, stroke.color, stroke.width);
    else if (s.marker) c.arrow(s.x1, s.y1, s.x2, s.y2, stroke.color, stroke.width);
    else c.line(s.x1, s.y1, s.x2, s.y2, stroke);
  }
  for (const l of fig.labels) if (l.guide) c.line(l.guide.x1, l.guide.y1, l.guide.x2, l.guide.y2, strokeOf(FIG.muted, 0.75));
  c.circle(fig.origin.x, fig.origin.y, 3, FIG.ink);
  for (const p of fig.points) c.circle(p.x, p.y, 2.5, FIG.ink);
  for (const l of fig.labels) c.text(l.text, l.x, l.y, { anchor: l.textAnchor, sizePx: l.fontSize * LABEL_SCALE, halo: true });
}

export function drawRetaining(w: Writer, input: RetainingFigureInput, caseName: string, number: number, legendItems: readonly string[]): FigureDrawn {
  const fig = retainingFigure(input, CONTENT_W / PX_MM, MAX_FIGURE_MM / PX_MM);
  const wMm = fig.widthPx * PX_MM;
  const hMm = fig.heightPx * PX_MM;
  const { x0, y0 } = place(w, wMm, hMm);
  const c = new FigureCanvas(w, x0, y0);
  frame(c, fig.widthPx, fig.heightPx);
  drawRetainingBody(c, fig);
  const den = fig.scale.denominator;
  w.y = y0 + hMm + 4;
  scaleBar(w, x0, w.y, fig.scale.bar.meters, den);
  w.y += 3;
  const text = `Figura ${number}. Muro en voladizo, caso ${caseName}. ${scaleText(den)}. Las flechas de fuerzas no están a escala; los valores van en kN/m. La reacción N se dibuja centrada en la base: el informe no sitúa su resultante.`;
  caption(w, text);
  legend(w, legendItems);
  return { denominator: den, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: labelBoxes(c, fig.labels), caption: text };
}

// ── Muro berlinés: sección y diagrama de presiones, a la misma escala de profundidad ─────────────────────────

const SECTION_PAD_PX = 44;
const SECTION_LABEL_W = 190;
const ARC_RADIUS = 26;

function arc(cx: number, cy: number, r: number, from: number, to: number): [number, number][] {
  const n = 12;
  return Array.from({ length: n + 1 }, (_v, i) => {
    const a = from + ((to - from) * i) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
  });
}

function drawSection(w: Writer, input: SectionInput, number: number): { drawn: FigureDrawn; denominator: number; pxPerMeter: number } {
  const g = section(input);
  const boxW = g.box.x1 - g.box.x0;
  const boxH = g.box.z1 - g.box.z0;
  const maxW = CONTENT_W / PX_MM;
  const maxH = MAX_FIGURE_MM / PX_MM;
  const choice = scaleFor(boxW, boxH, Math.max(1, maxW - 2 * SECTION_PAD_PX - SECTION_LABEL_W), Math.max(1, maxH - 2 * SECTION_PAD_PX), BERLIN_SCALES);
  const k = choice.pxPerMeter;
  const widthPx = Math.ceil(choice.widthPx + 2 * SECTION_PAD_PX + SECTION_LABEL_W);
  const heightPx = Math.ceil(choice.heightPx + 2 * SECTION_PAD_PX);
  const wMm = widthPx * PX_MM;
  const hMm = heightPx * PX_MM;
  const { x0, y0 } = place(w, wMm, hMm);
  const c = new FigureCanvas(w, x0, y0);
  frame(c, widthPx, heightPx);
  const px = (x: number): number => SECTION_PAD_PX + (x - g.box.x0) * k;
  const pz = (z: number): number => SECTION_PAD_PX + (z - g.box.z0) * k;
  const P = (pt: { x: number; z: number }): [number, number] => [px(pt.x), pz(pt.z)];

  const groundEnd = P(g.ground.to);
  const floorStart = P(g.floor.from);
  const floorEnd = P(g.floor.to);
  const wallTL = P({ x: g.wall.x0, z: g.wall.z0 });
  const wallBR = P({ x: g.wall.x1, z: g.wall.z1 });
  const bottom = pz(g.box.z1);
  for (const r of [
    { x: px(0), y: pz(0), w: groundEnd[0] - px(0), h: bottom - pz(0) },
    { x: floorStart[0], y: floorStart[1], w: floorEnd[0] - floorStart[0], h: bottom - floorStart[1] },
  ]) {
    c.rect(r.x, r.y, r.w, r.h, FIG.soil, null);
    c.hatch(r.x, r.y, r.w, r.h);
  }
  c.rect(wallTL[0], wallTL[1], wallBR[0] - wallTL[0], wallBR[1] - wallTL[1], FIG.concrete, strokeOf(FIG.ink, 1.5));
  c.text(`D = ${fd(g.embedment, 2)} m`, wallTL[0] - 6, wallBR[1] - 4, { anchor: 'end', halo: true, sizePx: 10.5 });

  const ground0 = P({ x: 0, z: 0 });
  c.line(ground0[0], ground0[1], groundEnd[0], groundEnd[1], strokeOf(FIG.ink, 2));
  c.line(floorStart[0], floorStart[1], floorEnd[0], floorEnd[1], strokeOf(FIG.ink, 2));
  const tx = px(g.box.x0) + 4;
  c.text('fondo de la', tx, floorStart[1] - 36, { sizePx: 11 });
  c.text('excavación', tx, floorStart[1] - 22, { sizePx: 11 });
  c.text(`H = ${fd(g.h, 2)} m`, tx, floorStart[1] - 8, { sizePx: 10.5 });

  const [ox, oy] = P({ x: 0, z: g.h });
  const planeEnd = P(g.criticalPlane.to);
  const alpha = (input.criticalAngle * Math.PI) / 180;
  c.line(ox, oy, ox + ARC_RADIUS * 2.2, oy, strokeOf(FIG.muted, 1, [2, 3]));
  c.line(ox, oy, planeEnd[0], planeEnd[1], strokeOf(FIG.err, 1.75, [8, 4]));
  c.polyline(arc(ox, oy, ARC_RADIUS, 0, -alpha), strokeOf(FIG.ink, 1));
  c.text(`α = ${fd(input.criticalAngle, 1)}°`, ox + ARC_RADIUS + 4, oy + 14, { halo: true, sizePx: 10.5 });
  const parStart = P(g.parallel.from);
  const parEnd = P(g.parallel.to);
  c.line(parStart[0], parStart[1], parEnd[0], parEnd[1], strokeOf(FIG.warn, 1.25, [12, 3, 2, 3]));
  c.text(`paralela, χ = ${fd(input.margin, 2)} m`, parStart[0] + 8, parStart[1] - 4, { sizePx: 10.5 });

  g.anchors.forEach((a, i) => {
    const origin = P(a.origin);
    const free = P(a.freeEnd);
    const tip = P(a.tip);
    const cross = P(a.crossing);
    const theta = (a.inclination * Math.PI) / 180;
    c.line(origin[0], origin[1], free[0], free[1], strokeOf(FIG.accent, 2));
    c.line(free[0], free[1], tip[0], tip[1], strokeOf([140, 165, 235], 6));
    c.circle(cross[0], cross[1], 3, FIG.err);
    c.text(`fila ${i + 1} · z = ${fd(a.depth, 2)} m`, tip[0] + 10, tip[1] - 6, { sizePx: 10.5 });
    c.text(`L_f = ${fd(a.unbonded, 2)} m · L_b = ${fd(a.bond, 2)} m`, tip[0] + 10, tip[1] + 8, { sizePx: 10.5 });
    c.text(`L_cr = ${fd(a.crossingLength, 2)} m (cruce)`, tip[0] + 10, tip[1] + 22, { sizePx: 10.5 });
    c.polyline(arc(origin[0], origin[1], ARC_RADIUS, 0, theta), strokeOf(FIG.ink, 1));
    c.text(`θ = ${fd(a.inclination, 1)}°`, origin[0] + ARC_RADIUS + 4, origin[1] - 6, { halo: true, sizePx: 10.5 });
  });

  w.y = y0 + hMm + 4;
  scaleBar(w, x0 + SECTION_PAD_PX * PX_MM, w.y, choice.bar.meters, choice.denominator);
  w.y += 3;
  const text = `Figura ${number}. Sección del muro berlinés con el plano crítico, la paralela y los anclajes. ${scaleText(choice.denominator)}.`;
  caption(w, text);
  return { drawn: { denominator: choice.denominator, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: [], caption: text }, denominator: choice.denominator, pxPerMeter: k };
}

/** Diagrama aparente alineado con la sección: la misma escala de profundidad y z = 0 a la misma altura (MB-P2E2). */
function drawPressure(w: Writer, input: PressureDiagramInput, pxPerMeter: number, denominator: number, number: number): FigureDrawn {
  const g = pressureDiagram(input);
  const width = 470;
  const top = SECTION_PAD.top;
  const bottom = top + input.h * pxPerMeter;
  const height = Math.ceil(bottom + 34);
  const wMm = width * PX_MM;
  const hMm = height * PX_MM;
  const { x0, y0 } = place(w, wMm, hMm);
  const c = new FigureCanvas(w, x0, y0);
  frame(c, width, height);
  const axisX = 44;
  const wallX = 170;
  const pressurePx = 130;
  const toY = linearMap([0, input.h], [top, bottom]);
  const pMax = g.box.p1 > 0 ? g.box.p1 : 1;
  const toX = linearMap([0, pMax], [wallX, wallX + pressurePx]);
  c.line(axisX, top, axisX, bottom, strokeOf(FIG.muted, 1));
  for (const z of [0, input.za, input.zb, input.h]) {
    c.line(axisX - 4, toY(z), axisX, toY(z), strokeOf(FIG.muted, 1));
    c.text(fd(z, 2), axisX - 7, toY(z) + 4, { anchor: 'end', sizePx: 10.5 });
  }
  c.text('z (m)', axisX, top - 14, { anchor: 'middle', sizePx: 11 });
  c.line(wallX, top, wallX, bottom, strokeOf(FIG.ink, 1.5));
  const poly = (pts: readonly Pt[]): [number, number][] => pts.map((pt) => [toX(pt.p), toY(pt.z)] as [number, number]);
  c.polygon(poly(g.surcharge), FIG.infoFill, strokeOf(FIG.info, 1));
  c.polygon(poly(g.soil), FIG.accentFill, null);
  c.polyline(poly(g.total), strokeOf(FIG.accent, 1.75));
  [input.za, input.zb].forEach((z, i) => c.line(wallX, toY(z), toX((g.total[i + 1] as Pt).p), toY(z), strokeOf(FIG.muted, 1, [3, 3])));
  [g.topRamp, g.bottomRamp].forEach((ramp, i) => {
    const x = wallX + pressurePx + 22;
    c.dimension(x, toY(ramp.z0), x, toY(ramp.z1));
    c.text(`2H_${i === 0 ? '1' : '3'}/3 = ${fd(ramp.value, 2)} m`, x + 6, (toY(ramp.z0) + toY(ramp.z1)) / 2 + 4, { sizePx: 10.5 });
  });
  for (const mark of g.pressureMarks) {
    c.text(`${mark.symbol} = ${fd(mark.value, 1)} kPa`, toX(mark.p) + (mark.symbol === 'p_e' ? 0 : 4), toY(mark.z) - 6, { anchor: mark.symbol === 'p_e' ? 'middle' : 'start', sizePx: 10.5 });
  }
  for (const load of g.loads) {
    c.arrow(wallX - 58, toY(load.z), wallX - 2, toY(load.z), FIG.warn, 2);
    c.text(`${load.symbol} ${fd(load.value, 1)} kN/m`, wallX - 6, toY(load.z) - 6, { anchor: 'end', sizePx: 10.5, halo: true });
  }
  c.text('p (kPa), hacia el terreno', wallX + pressurePx / 2, bottom + 22, { anchor: 'middle', sizePx: 11 });
  w.y = y0 + hMm + 3;
  const text = `Figura ${number}. Diagrama aparente de presiones, a la misma escala de profundidad que la sección (1:${denominator}); el eje p va en kPa y no está a escala. T_H1 + T_H2 + R = ${fd(g.area, 1)} kN/m, el área del diagrama.`;
  caption(w, text);
  return { denominator, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: [], caption: text };
}

export function drawBerlin(w: Writer, spec: Extract<WallFigureSpec, { type: 'berlin' }>, number: number): FigureDrawn[] {
  const section = drawSection(w, spec.section, number);
  const pressure = drawPressure(w, spec.pressure, section.pxPerMeter, section.denominator, number + 1);
  legend(w, spec.legend);
  return [section.drawn, pressure];
}

// ── Tablestaca ──────────────────────────────────────────────────────────────────────────────────────────────

const SHEET_W = 710;
const AXIS_X = 200;
const SEC_X0 = 208;
const SEC_X1 = 300;
const PILE_X = 254;
const PILE_HALF = 3;
const DIAG_X0 = 316;
const DIAG_X1 = 436;
const PT_LABEL_X = 446;
const DIM_X = [566, 580, 594] as const;
const DIM_LABEL_X = 632;

export function drawSheetPile(w: Writer, input: SheetPileFigureInput, number: number, legendItems: readonly string[]): FigureDrawn {
  const g = sheetPileGeometry(input, MAX_FIGURE_MM / PX_MM);
  const k = g.frame.k;
  const heightPx = g.frame.height;
  // El ancho de la página se reparte en x (el dibujo no es a escala horizontal); la vertical sí: 1 px = PX_MM.
  const fx = CONTENT_W / SHEET_W;
  const wMm = CONTENT_W;
  const hMm = heightPx * PX_MM;
  const { y0 } = place(w, wMm, hMm);
  const x0 = MARGIN;
  const c = new FigureCanvas(w, x0, y0, fx, PX_MM);
  frame(c, SHEET_W, heightPx);
  const Y = (z: number): number => SHEET_TOP + z * k;
  const X = linearMap([g.pressure.min, g.pressure.max], [DIAG_X0, DIAG_X1]);
  const X0 = X(0);
  const H = g.excavation;
  const zM = g.maxMoment.z;
  const L1 = g.waterLevel;

  const soilL = { x: SEC_X0, y: Y(0), w: PILE_X - PILE_HALF - SEC_X0, h: Y(g.toe) - Y(0) };
  const soilR = { x: PILE_X + PILE_HALF, y: Y(H), w: SEC_X1 - PILE_X - PILE_HALF, h: Y(g.toe) - Y(H) };
  for (const r of [soilL, soilR]) {
    c.rect(r.x, r.y, r.w, r.h, FIG.soil, null);
    c.hatch(r.x, r.y, r.w, r.h);
  }
  c.line(SEC_X0, Y(0), PILE_X - PILE_HALF, Y(0), strokeOf(FIG.ink, 2));
  c.line(PILE_X + PILE_HALF, Y(H), SEC_X1, Y(H), strokeOf(FIG.ink, 2));
  if (L1 !== null) c.line(SEC_X0, Y(L1), SEC_X1, Y(L1), strokeOf(FIG.info, 1.5, [10, 4]));
  c.rect(PILE_X - PILE_HALF, Y(0), PILE_HALF * 2, Y(g.toe) - Y(0), FIG.concrete, strokeOf(FIG.ink, 1.5));

  const pts = g.points.map((pt) => ({ x: X(pt.p), y: Y(pt.z) }));
  c.line(X0, Y(0), X0, Y(g.toe), strokeOf(FIG.muted, 1));
  c.polygon([...pts, { x: X0, y: Y(g.toe) }, { x: X0, y: Y(0) }].map((p) => [p.x, p.y] as [number, number]), FIG.accentFill, null);
  c.polyline(pts.map((p) => [p.x, p.y] as [number, number]), strokeOf(FIG.accent, 1.75));
  for (const p of pts) c.circle(p.x, p.y, 2.5, FIG.accent);
  g.points.forEach((pt, i) => {
    if (pt.duplicate) return;
    const p = pts[i] as { x: number; y: number };
    c.line(p.x + 3, p.y, PT_LABEL_X - 4, p.y, strokeOf(FIG.muted, 1));
    c.text(`p_${pt.index} = ${fd(pt.p, 1)} kPa`, PT_LABEL_X, p.y + 4, { halo: true, sizePx: 10.5 });
  });

  c.line(SEC_X0, Y(zM), DIAG_X1 + 6, Y(zM), strokeOf(FIG.err, 1.25, [4, 3]));
  c.text(`M_máx = ${fd(g.maxMoment.value, 1)} kN·m/m`, PILE_X + PILE_HALF + 8, Y(zM) - 6, { halo: true, sizePx: 10.5 });

  c.line(AXIS_X, Y(0), AXIS_X, Y(g.toe), strokeOf(FIG.muted, 1));
  const ticks: { z: number; text: string }[] = [
    { z: 0, text: 'coronamiento 0,00 m' },
    ...(L1 !== null ? [{ z: L1, text: `nivel del agua, L_1 = ${fd(L1, 2)} m` }] : []),
    { z: H, text: `excavación, H = ${fd(H, 2)} m` },
    { z: g.l3.to, text: `punto nulo, H + L_3 = ${fd(g.l3.to, 2)} m` },
    { z: zM, text: `momento máximo a z = ${fd(zM, 2)} m` },
    { z: g.toe, text: `punta, H + D = ${fd(g.toe, 2)} m` },
  ];
  for (const t of ticks) {
    c.line(AXIS_X - 4, Y(t.z), AXIS_X, Y(t.z), strokeOf(FIG.muted, 1));
    c.text(t.text, AXIS_X - 8, Y(t.z) + 4, { anchor: 'end', sizePx: 10 });
  }
  c.text('z (m)', AXIS_X, SHEET_TOP - 14, { anchor: 'middle', sizePx: 11 });

  const dim = (xc: number, from: number, to: number): void => {
    c.dimension(xc, Y(from), xc, Y(to));
    c.line(xc - 4, Y(from), xc + 4, Y(from), strokeOf(FIG.muted, 1));
    c.line(xc - 4, Y(to), xc + 4, Y(to), strokeOf(FIG.muted, 1));
  };
  dim(DIM_X[0], g.l3.from, g.l3.to);
  dim(DIM_X[0], g.l4.from, g.l4.to);
  dim(DIM_X[1], g.embedment.from, g.embedment.to);
  dim(DIM_X[2], g.l5.from, g.l5.to);
  const rows = [
    { x: DIM_X[0], z: (g.l3.from + g.l3.to) / 2, text: `L_3 = ${fd(g.l3.value, 2)} m` },
    { x: DIM_X[0], z: g.l4.from + 0.75 * g.l4.value, text: `L_4 = ${fd(g.l4.value, 2)} m` },
    { x: DIM_X[1], z: g.embedment.from + 0.4 * g.embedment.value, text: `D = ${fd(g.embedment.value, 2)} m` },
    { x: DIM_X[2], z: g.l5.from + g.l5.value / 2, text: `L_5 = ${fd(g.l5.value, 2)} m` },
  ];
  for (const r of rows) {
    c.line(r.x + 4, Y(r.z), DIM_LABEL_X - 4, Y(r.z), strokeOf(FIG.muted, 1));
    c.text(r.text, DIM_LABEL_X, Y(r.z) + 4, { halo: true, sizePx: 10.5 });
  }

  w.y = y0 + hMm + 4;
  const den = g.scale.denominator;
  scaleBar(w, x0, w.y, 1, den);
  w.y += 3;
  const text = `Figura ${number}. Tablestaca en voladizo. Escala vertical 1:${den} (a 100 % sobre el papel; 1 m = ${fd(1000 / den, Number.isInteger(1000 / den) ? 0 : 1)} mm). El diagrama de presiones netas no está a escala horizontal: es positivo hacia la excavación (a la derecha). Momento máximo ${fd(g.maxMoment.value, 1)} kN·m/m a ${fd(zM, 2)} m del coronamiento.`;
  caption(w, text);
  legend(w, legendItems);
  return { denominator: den, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: [], caption: text };
}

// ── Gráfico sísmico ─────────────────────────────────────────────────────────────────────────────────────────

const SEI_W = 640;
const SEI_H = 360;
const LEFT = 78;
const RIGHT = 28;
const TOP = 28;
const BOTTOM_PAD = 56;

function decimalsFor(step: number): number {
  return step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9));
}

export function drawSeismic(w: Writer, input: SeismicChartInput, number: number, legendItems: readonly string[]): FigureDrawn {
  const g = seismicChart(input);
  const wMm = SEI_W * PX_MM;
  const hMm = SEI_H * PX_MM;
  const { x0, y0 } = place(w, wMm, hMm);
  const c = new FigureCanvas(w, x0, y0);
  frame(c, SEI_W, SEI_H);
  const x = chartMap(g.x, LEFT, SEI_W - RIGHT);
  const y = chartMap(g.y, SEI_H - BOTTOM_PAD, TOP);
  const axisY = SEI_H - BOTTOM_PAD;
  const xDec = decimalsFor(g.x.step);
  const yDec = decimalsFor(g.y.step);
  const labels = placeChartLabels(g, x, { plotRightPx: SEI_W - RIGHT, limitBaselineY: TOP + 12, noSolutionBaselineY: axisY - 12, fontPx: 11 });

  for (const t of g.y.ticks) {
    c.line(LEFT, y(t), SEI_W - RIGHT, y(t), strokeOf(FIG.grid, 1));
    c.text(fd(t, yDec), LEFT - 8, y(t) + 4, { anchor: 'end', sizePx: 10.5 });
  }
  for (const t of g.x.ticks) {
    c.line(x(t), axisY, x(t), axisY + 4, strokeOf(FIG.muted, 1));
    c.text(fd(t, xDec), x(t), axisY + 18, { anchor: 'middle', sizePx: 10.5 });
  }
  c.line(LEFT, TOP, LEFT, axisY, strokeOf(FIG.muted, 1));
  c.line(LEFT, axisY, SEI_W - RIGHT, axisY, strokeOf(FIG.muted, 1));
  c.line(LEFT, y(0), SEI_W - RIGHT, y(0), strokeOf(FIG.muted, 1));

  const series = [
    { s: g.series[0], stroke: strokeOf(FIG.accent, 2), color: FIG.accent },
    { s: g.series[1], stroke: strokeOf(FIG.accent, 2, [6, 3]), color: FIG.accent },
    { s: g.series[2], stroke: strokeOf(FIG.ok, 2), color: FIG.ok },
  ];
  for (const { s, stroke, color } of series) {
    if (!s) continue;
    c.polyline(s.points.map((p) => [x(p.x), y(p.y)] as [number, number]), stroke);
    for (const p of s.points) c.circle(x(p.x), y(p.y), 3, color);
  }
  c.line(x(g.limit), TOP, x(g.limit), axisY, strokeOf(FIG.err, 1.5, [8, 4]));
  c.text(limitLabelText(g.limit), labels.limit.x, TOP + 12, { anchor: labels.limit.anchor, halo: true, sizePx: 10.5 });
  for (const kh of g.noSolution) {
    c.line(x(kh) - 5, axisY - 5, x(kh) + 5, axisY + 5, strokeOf(FIG.err, 2));
    c.line(x(kh) + 5, axisY - 5, x(kh) - 5, axisY + 5, strokeOf(FIG.err, 2));
  }
  if (g.noSolutionLabel && labels.noSolution) c.text(g.noSolutionLabel.text, labels.noSolution.x, axisY - 12, { anchor: labels.noSolution.anchor, halo: true, sizePx: 10.5 });
  c.text('k_h (—)', (LEFT + SEI_W - RIGHT) / 2, SEI_H - 12, { anchor: 'middle', sizePx: 11 });
  c.text('ΔP_AE (kN/m)', LEFT, TOP - 12, { anchor: 'middle', sizePx: 11 });

  w.y = y0 + hMm + 3;
  const text = `Figura ${number}. ΔP_AE = P_AE − P_A (magnitud) y su componente horizontal, frente a k_h; Seed y Whitman, ΔP_AE = ¾·k_h·½γH², aparte. Es un gráfico y no un dibujo a escala: no lleva escala de longitud.`;
  caption(w, text);
  legend(w, legendItems);
  return { denominator: null, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: [], caption: text };
}

/** Dibuja la figura `spec`. Devuelve lo que dibujó (una por dibujo: el berlinés da dos). */
export function drawFigure(w: Writer, spec: WallFigureSpec, number: number): FigureDrawn[] {
  switch (spec.type) {
    case 'retaining':
      return [drawRetaining(w, spec.input, spec.caseName, number, spec.legend)];
    case 'berlin':
      return drawBerlin(w, spec, number);
    case 'sheetPile':
      return [drawSheetPile(w, spec.input, number, spec.legend)];
    case 'seismic':
      return [drawSeismic(w, spec.input, number, spec.legend)];
  }
}

/** Cuántas figuras numeradas dibuja `spec` (el berlinés, dos). */
export function figureCount(spec: WallFigureSpec): number {
  return spec.type === 'berlin' ? 2 : 1;
}
