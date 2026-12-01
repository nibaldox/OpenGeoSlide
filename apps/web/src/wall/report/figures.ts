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
import { retainingFigure, type PlacedLabel, type PxSegment, type RetainingFigure, type RetainingFigureInput } from '../figures/retaining';
import { chartMap, limitLabelText, placeChartLabels, seismicChart, type SeismicChartInput } from '../figures/seismic';
import { SHEET_TOP, sheetPileGeometry, type SheetPileFigureInput } from '../figures/sheetPile';
import { FIG, FigureCanvas, PX_MM, type Anchor, type LabelBox, type Mark, type Stroke } from './canvas';
import { boxesOverlap, DIMENSION_LABEL_LINE_CLEAR_MM, markProblem, stackRows, type FrameBox } from './clearance';
import type { WallFigureSpec } from './types';

/** Lo que devuelve un dibujo: su escala declarada (o `null` si no es a escala), y su caja en mm de página. */
export interface FigureDrawn {
  /** Denominador N de la escala 1:N; `null` en el gráfico sísmico. */
  denominator: number | null;
  /** Caja de la figura en la página (mm). */
  box: { x: number; y: number; width: number; height: number };
  /** Cajas (mm de página) de los rótulos del dibujo, medidas con la fuente real; para comprobar que no se pisan. */
  labels: LabelBox[];
  /** Flechas, cotas, contornos y guías del dibujo (mm de página): lo que ningún rótulo ajeno debe tocar (MB-E26.6). */
  marks: Mark[];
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

/** Un sitio posible para un rótulo: la línea de base `(x, y)` en px del lienzo y su ancla. */
interface Spot {
  x: number;
  y: number;
  anchor: Anchor;
}

/** El marco del lienzo en mm de página, `widthPx` × `heightPx` px. */
function frameOf(c: FigureCanvas, widthPx: number, heightPx: number): FrameBox {
  return { x: c.x0, y: c.y0, width: widthPx * c.fx, height: heightPx * c.fy };
}

/**
 * ¿Está bien el rótulo en ese sitio (MB-E26.6)? Dentro del marco, sin pisar un rótulo ya dibujado y a la distancia que pide la
 * regla de las flechas, cotas, contornos y guías ya dibujadas que no son suyas.
 */
function spotIsClear(c: FigureCanvas, id: string, text: string, size: number, spot: Spot, frame: FrameBox, others: readonly LabelBox[], lineClear?: number): boolean {
  const box = c.textBox(id, text, spot.x, spot.y, { anchor: spot.anchor, sizePx: size });
  if (box.x1 < frame.x || box.x2 > frame.x + frame.width || box.y1 < frame.y || box.y2 > frame.y + frame.height) return false;
  if (others.some((o) => o.id !== id && boxesOverlap(box, o, 0.3))) return false;
  return !c.marks.some((m) => markProblem(box, m, lineClear) !== null);
}

/** El primero de los sitios que está bien; si ninguno lo está, el primero (el que se habría usado sin la regla). */
function firstClearSpot(c: FigureCanvas, id: string, text: string, size: number, spots: readonly Spot[], frame: FrameBox, others: readonly LabelBox[] = c.labels, lineClear?: number): Spot {
  return spots.find((spot) => spotIsClear(c, id, text, size, spot, frame, others, lineClear)) ?? (spots[0] as Spot);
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

/** Distancia (px) del punto medio de un segmento a la caja del rótulo: el dueño de un trazo sin dueño evidente es el rótulo más cercano. */
function nearestLabel(seg: PxSegment, labels: readonly PlacedLabel[], ids: readonly string[]): string | undefined {
  const mx = (seg.x1 + seg.x2) / 2;
  const my = (seg.y1 + seg.y2) / 2;
  let best: { id: string; d: number } | null = null;
  for (const l of labels) {
    if (!ids.includes(l.id) && !(ids.length === 0 && /^W\d$/.test(l.id))) continue;
    const dx = Math.max(l.box.x0 - mx, 0, mx - l.box.x1);
    const dy = Math.max(l.box.y0 - my, 0, my - l.box.y1);
    const d = Math.hypot(dx, dy);
    if (best === null || d < best.d) best = { id: l.id, d };
  }
  return best?.id;
}

/** El rótulo al que pertenece un trazo de la figura del voladizo: su flecha o su cota. */
function segmentOwner(seg: PxSegment, labels: readonly PlacedLabel[]): string[] | undefined {
  const vertical = Math.abs(seg.x1 - seg.x2) < 1e-6;
  switch (seg.marker) {
    case 'dim':
      return [vertical ? 'H' : 'B'];
    case 'passive':
      return [vertical ? 'Pv' : 'Ph'];
    case 'active':
      return ['Ah', 'Av'];
    case 'surcharge':
      return [vertical ? 'q' : 'qh'];
    case 'normal':
      return ['N'];
    case 'weight': {
      const id = nearestLabel(seg, labels, []);
      return id === undefined ? undefined : [id];
    }
    default: {
      // Las cotas sin punta (recubrimiento y D_p): el rótulo de cota más cercano.
      if (seg.cls !== 'fig-dim') return undefined;
      const id = nearestLabel(seg, labels, ['cover', 'Dp']);
      return id === undefined ? undefined : [id];
    }
  }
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
    const owner = segmentOwner(s, fig.labels);
    if (s.marker === 'dim') c.dimension(s.x1, s.y1, s.x2, s.y2, stroke.color, stroke.width, owner);
    else if (s.marker) c.arrow(s.x1, s.y1, s.x2, s.y2, stroke.color, stroke.width, owner);
    else {
      if (s.cls === 'fig-dim') c.mark('dimension', [[s.x1, s.y1], [s.x2, s.y2]], owner);
      c.line(s.x1, s.y1, s.x2, s.y2, stroke);
    }
  }
  for (const l of fig.labels) {
    if (!l.guide) continue;
    c.mark('guide', [[l.guide.x1, l.guide.y1], [l.guide.x2, l.guide.y2]], l.id);
    c.line(l.guide.x1, l.guide.y1, l.guide.x2, l.guide.y2, strokeOf(FIG.muted, 0.75));
  }
  c.circle(fig.origin.x, fig.origin.y, 3, FIG.ink);
  for (const p of fig.points) c.circle(p.x, p.y, 2.5, FIG.ink);
  const placed = placeHLabel(c, fig);
  for (const l of placed) c.text(l.text, l.x, l.y, { anchor: l.textAnchor, sizePx: l.fontSize * LABEL_SCALE, halo: true, id: l.id });
}

/**
 * La cota H va por fuera de las flechas de fuerza, y su rótulo, a su lado. La geometría de la aplicación lo deja a media altura de
 * la cota, que es donde cae la cola de P_qh (la sobrecarga actúa a H/2): el rótulo queda en la línea de la flecha y se lee como el
 * suyo (MB-E26.6). Aquí se busca, a lo largo de la cota, el sitio más cercano a su centro que cumple la regla de separación.
 */
function placeHLabel(c: FigureCanvas, fig: RetainingFigure): PlacedLabel[] {
  const h = fig.labels.find((l) => l.id === 'H');
  const dim = fig.segments.find((sg) => sg.marker === 'dim' && Math.abs(sg.x1 - sg.x2) < 1e-6);
  if (!h || !dim) return fig.labels;
  const top = Math.min(dim.y1, dim.y2);
  const bottom = Math.max(dim.y1, dim.y2);
  const frame = frameOf(c, fig.widthPx, fig.heightPx);
  const others = fig.labels.filter((l) => l.id !== 'H').map((l) => c.textBox(l.id, l.text, l.x, l.y, { anchor: l.textAnchor, sizePx: l.fontSize * LABEL_SCALE }));
  const size = h.fontSize * LABEL_SCALE;
  const spots: Spot[] = [];
  for (let d = 0; d <= bottom - top; d += 2) for (const y of d === 0 ? [h.y] : [h.y - d, h.y + d]) if (y > top + 6 && y < bottom + 4) spots.push({ x: h.x, y, anchor: h.textAnchor });
  const spot = firstClearSpot(c, 'H', h.text, size, spots, frame, [...others, ...c.labels], DIMENSION_LABEL_LINE_CLEAR_MM);
  return fig.labels.map((l) => (l.id === 'H' ? { ...l, x: spot.x, y: spot.y } : l));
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
  return { denominator: den, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: c.labels, marks: c.marks, caption: text };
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
  return { drawn: { denominator: choice.denominator, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: c.labels, marks: c.marks, caption: text }, denominator: choice.denominator, pxPerMeter: k };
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
  c.polygon(poly(g.surcharge), FIG.infoFill, strokeOf(FIG.info, 1), '');
  c.polygon(poly(g.soil), FIG.accentFill, null, '');
  c.polyline(poly(g.total), strokeOf(FIG.accent, 1.75), '');
  [input.za, input.zb].forEach((z, i) => c.line(wallX, toY(z), toX((g.total[i + 1] as Pt).p), toY(z), strokeOf(FIG.muted, 1, [3, 3])));
  [g.topRamp, g.bottomRamp].forEach((ramp, i) => {
    const x = wallX + pressurePx + 22;
    const text = `2H_${i === 0 ? '1' : '3'}/3 = ${fd(ramp.value, 2)} m`;
    c.dimension(x, toY(ramp.z0), x, toY(ramp.z1), FIG.muted, 1, text);
    c.text(text, x + 6, (toY(ramp.z0) + toY(ramp.z1)) / 2 + 4, { sizePx: 10.5 });
  });
  for (const load of g.loads) {
    const text = `${load.symbol} ${fd(load.value, 1)} kN/m`;
    c.arrow(wallX - 58, toY(load.z), wallX - 2, toY(load.z), FIG.warn, 2, text);
    c.text(text, wallX - 6, toY(load.z) - 6, { anchor: 'end', sizePx: 10.5, halo: true });
  }
  // Los valores de la presión van junto al contorno, no sobre él: p_e a su derecha (o, si no cabe, dentro) y p_s sobre el coronamiento,
  // en el primer sitio que cumple la regla de separación (MB-E26.6).
  const figureFrame = frameOf(c, width, height);
  for (const mark of g.pressureMarks) {
    const text = `${mark.symbol} = ${fd(mark.value, 1)} kPa`;
    const spots: Spot[] = [];
    if (mark.symbol === 'p_e') {
      for (let d = 0; d <= 40; d += 4) for (const dy of d === 0 ? [0] : [-d, d]) spots.push({ x: toX(mark.p) + 8, y: toY(mark.z) + 4 + dy, anchor: 'start' });
      for (let d = 0; d <= 40; d += 4) for (const dy of d === 0 ? [0] : [-d, d]) spots.push({ x: toX(mark.p) - 8, y: toY(mark.z) + 4 + dy, anchor: 'end' });
    } else {
      for (let up = 6; up <= 24; up += 2) spots.push({ x: toX(mark.p) + 4, y: toY(mark.z) - up, anchor: 'start' });
    }
    const spot = firstClearSpot(c, text, text, 10.5, spots, figureFrame);
    c.text(text, spot.x, spot.y, { anchor: spot.anchor, sizePx: 10.5 });
  }
  c.text('p (kPa), hacia el terreno', wallX + pressurePx / 2, bottom + 22, { anchor: 'middle', sizePx: 11 });
  w.y = y0 + hMm + 3;
  const text = `Figura ${number}. Diagrama aparente de presiones, a la misma escala de profundidad que la sección (1:${denominator}); el eje p va en kPa y no está a escala. T_H1 + T_H2 + R = ${fd(g.area, 1)} kN/m, el área del diagrama.`;
  caption(w, text);
  return { denominator, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: c.labels, marks: c.marks, caption: text };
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
/** Altura de una línea de rótulos en la tablestaca (px): la caja de un rótulo con subíndices mide 13,2 px, y quedan 1,8 px entre dos. */
const COLUMN_LINE_PX = 15;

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
  c.polygon([...pts, { x: X0, y: Y(g.toe) }, { x: X0, y: Y(0) }].map((p) => [p.x, p.y] as [number, number]), FIG.accentFill, null, '');
  c.polyline(pts.map((p) => [p.x, p.y] as [number, number]), strokeOf(FIG.accent, 1.75), '');
  for (const p of pts) c.circle(p.x, p.y, 2.5, FIG.accent);
  // Columna de rótulos a la derecha del diagrama: las presiones p_i y el momento máximo. Cada uno quiere la altura de su punto; si dos
  // quedan a menos de una línea, el de abajo baja (MB-E26.6) y su guía se inclina. M_máx va aquí y no sobre el diagrama, cuyo contorno
  // cruzaba; si no cabe en una línea antes de las cotas, lleva la unidad en una segunda.
  const COLUMN_W = DIM_X[0] - 10 - PT_LABEL_X;
  const momentText = `M_máx = ${fd(g.maxMoment.value, 1)} kN·m/m`;
  const momentFits = c.textWidthPx(momentText, 10.5) <= COLUMN_W;
  const column: { id: string; text: string; y: number; from: { x: number; y: number } | null }[] = [];
  g.points.forEach((pt, i) => {
    if (pt.duplicate) return;
    const p = pts[i] as { x: number; y: number };
    const text = `p_${pt.index} = ${fd(pt.p, 1)} kPa`;
    column.push({ id: text, text, y: p.y + 4, from: { x: p.x + 3, y: p.y } });
  });
  if (momentFits) column.push({ id: momentText, text: momentText, y: Y(zM) + 4, from: null });
  else {
    column.push({ id: `${momentText}#1`, text: `M_máx = ${fd(g.maxMoment.value, 1)}`, y: Y(zM) + 4, from: null });
    column.push({ id: `${momentText}#2`, text: 'kN·m/m', y: Y(zM) + 4 + COLUMN_LINE_PX, from: null });
  }
  const columnYs = stackRows(column.map((item) => item.y), COLUMN_LINE_PX, SHEET_TOP, heightPx - 8);
  column.forEach((item, i) => {
    const y = columnYs[i] as number;
    if (item.from !== null) {
      c.mark('guide', [[item.from.x, item.from.y], [PT_LABEL_X - 4, y - 4]], item.id);
      c.line(item.from.x, item.from.y, PT_LABEL_X - 4, y - 4, strokeOf(FIG.muted, 1));
    }
    c.text(item.text, PT_LABEL_X, y, { halo: true, sizePx: 10.5, id: item.id });
  });

  c.line(SEC_X0, Y(zM), DIAG_X1 + 6, Y(zM), strokeOf(FIG.err, 1.25, [4, 3]));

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

  const dim = (xc: number, from: number, to: number, owner: string): void => {
    c.dimension(xc, Y(from), xc, Y(to), FIG.muted, 1, owner);
    c.line(xc - 4, Y(from), xc + 4, Y(from), strokeOf(FIG.muted, 1));
    c.line(xc - 4, Y(to), xc + 4, Y(to), strokeOf(FIG.muted, 1));
  };
  const rows = [
    { x: DIM_X[0], z: (g.l3.from + g.l3.to) / 2, text: `L_3 = ${fd(g.l3.value, 2)} m` },
    { x: DIM_X[0], z: g.l4.from + 0.75 * g.l4.value, text: `L_4 = ${fd(g.l4.value, 2)} m` },
    { x: DIM_X[1], z: g.embedment.from + 0.4 * g.embedment.value, text: `D = ${fd(g.embedment.value, 2)} m` },
    { x: DIM_X[2], z: g.l5.from + g.l5.value / 2, text: `L_5 = ${fd(g.l5.value, 2)} m` },
  ];
  dim(DIM_X[0], g.l3.from, g.l3.to, rows[0]?.text ?? '');
  dim(DIM_X[0], g.l4.from, g.l4.to, rows[1]?.text ?? '');
  dim(DIM_X[1], g.embedment.from, g.embedment.to, rows[2]?.text ?? '');
  dim(DIM_X[2], g.l5.from, g.l5.to, rows[3]?.text ?? '');
  // Los rótulos de las cotas, en su columna: si dos quedan a menos de una línea, el de abajo baja y su guía se inclina.
  const rowYs = stackRows(rows.map((r) => Y(r.z) + 4), COLUMN_LINE_PX, SHEET_TOP, heightPx - 8);
  rows.forEach((r, i) => {
    const y = rowYs[i] as number;
    c.mark('guide', [[r.x + 4, Y(r.z)], [DIM_LABEL_X - 4, y - 4]], r.text);
    c.line(r.x + 4, Y(r.z), DIM_LABEL_X - 4, y - 4, strokeOf(FIG.muted, 1));
    c.text(r.text, DIM_LABEL_X, y, { halo: true, sizePx: 10.5 });
  });

  w.y = y0 + hMm + 4;
  const den = g.scale.denominator;
  scaleBar(w, x0, w.y, 1, den);
  w.y += 3;
  const text = `Figura ${number}. Tablestaca en voladizo. Escala vertical 1:${den} (a 100 % sobre el papel; 1 m = ${fd(1000 / den, Number.isInteger(1000 / den) ? 0 : 1)} mm). El diagrama de presiones netas no está a escala horizontal: es positivo hacia la excavación (a la derecha). Momento máximo ${fd(g.maxMoment.value, 1)} kN·m/m a ${fd(zM, 2)} m del coronamiento.`;
  caption(w, text);
  legend(w, legendItems);
  return { denominator: den, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: c.labels, marks: c.marks, caption: text };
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
    c.polyline(s.points.map((p) => [x(p.x), y(p.y)] as [number, number]), stroke, '');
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
  return { denominator: null, box: { x: x0, y: y0, width: wMm, height: hMm }, labels: c.labels, marks: c.marks, caption: text };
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
