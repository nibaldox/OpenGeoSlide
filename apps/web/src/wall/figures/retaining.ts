// Geometría pura de la figura del muro en voladizo (WC, Parte 2): muro a escala, relleno, terreno del frente, plano del
// talón (H), punto O, pesos con sus brazos (MV-1), fuerzas del caso y rótulos colocados sin solaparse. Sin DOM ni React:
// `retainingFigure` devuelve en px todo lo que pinta el componente (rectángulos, segmentos, rótulos con su guía).
//
// Convenciones (P2.3): origen `O` en la arista inferior de la puntera; `x` hacia el terreno retenido (la puntera a la
// izquierda, `x < 0` es el frente); `y` hacia arriba, en metros. La base ocupa `y` de 0 a `e`, el vástago de `e` a
// `H = h_v + e`, la llave de `−d_k` a 0. `B = puntera + t + talón`. Escala declarada a 96 px por pulgada.

import { CANTILEVER_SCALE_DENOMINATORS, displayText, formatDecimal, scaleFor, type ScaleChoice } from './draw';

export type WeightPart = 'stem' | 'base' | 'key' | 'soil_over_heel';

/** Número del peso en el dibujo y en la leyenda (W1 vástago, W2 losa, W3 llave, W4 suelo sobre el talón). */
export const WEIGHT_NUMBER: Record<WeightPart, string> = { stem: '1', base: '2', key: '3', soil_over_heel: '4' };

export interface RetainingKey {
  /** Profundidad bajo la losa `d_k` (m). */
  depth: number;
  /** Ancho `w_k` (m). */
  width: number;
  /** Distancia `offset` desde la arista de la puntera, `O` (m). */
  offset: number;
}

/** Fuerzas de un caso (kN/m): las del bloque `cases` del informe, sin renombrar. */
export interface RetainingForces {
  activeH: number;
  activeV: number;
  surchargeH: number;
  surchargeV: number;
  passiveH: number;
  passiveV: number;
  /** `N`, la reacción normal de la base (kN/m). */
  normal: number;
}

/** Peso de una parte del muro (kN/m). Las partes que no existen no se pasan (p. ej. `key` sin llave). */
export interface RetainingWeight {
  part: WeightPart;
  weight: number;
}

export interface RetainingFigureInput {
  /** Altura del vástago `h_v` (m). */
  stemHeight: number;
  /** Espesor del vástago `t` (m). */
  stemThickness: number;
  /** Espesor de la losa `e` (m). */
  baseThickness: number;
  /** Puntera `toe` (m). */
  toe: number;
  /** Talón `heel` (m). */
  heel: number;
  /** Llave, o `null` si no hay. */
  key: RetainingKey | null;
  /** Recubrimiento `front_cover` (m): altura de la superficie del terreno del frente sobre `O`. */
  frontCover: number;
  /** Profundidad del pasivo `D_p` (m), la que informa el informe (`geometry.passive_depth`). */
  passiveDepth: number;
  /** Sobrecarga uniforme `q` (kPa); 0 si no hay. */
  surcharge: number;
  /** Pesos del informe (kN/m) de las partes del muro. */
  weights: RetainingWeight[];
  /** Fuerzas del caso que se dibuja (kN/m). */
  forces: RetainingForces;
}

export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface Seg {
  from: { x: number; y: number };
  to: { x: number; y: number };
}

export interface WeightArm {
  part: WeightPart;
  /** Peso (kN/m). */
  weight: number;
  /** Brazo `x` desde `O` (m). */
  arm: number;
  /** Centro de la parte (m): donde se dibuja su flecha. */
  cx: number;
  cy: number;
  /** `weight · arm` (kN·m/m). */
  moment: number;
}

/** Anchura del muro `B = puntera + t + talón` (m). */
export function baseWidth(input: Pick<RetainingFigureInput, 'toe' | 'stemThickness' | 'heel'>): number {
  return input.toe + input.stemThickness + input.heel;
}

/** Altura `H = h_v + e` del plano del talón (m). */
export function totalHeight(input: Pick<RetainingFigureInput, 'stemHeight' | 'baseThickness'>): number {
  return input.stemHeight + input.baseThickness;
}

const ORDER: WeightPart[] = ['stem', 'base', 'key', 'soil_over_heel'];

/**
 * Brazos y momentos de los pesos (MV-1), con su centro para dibujarlos. Brazos desde `O`:
 * vástago `toe + t/2`; losa `B/2`; llave `offset + w/2`; suelo sobre el talón `toe + t + heel/2`.
 */
export function weightArms(input: RetainingFigureInput): WeightArm[] {
  const B = baseWidth(input);
  const H = totalHeight(input);
  const e = input.baseThickness;
  const t = input.stemThickness;
  const byPart = new Map(input.weights.map((w) => [w.part, w.weight]));
  const out: WeightArm[] = [];
  for (const part of ORDER) {
    const weight = byPart.get(part);
    if (weight === undefined) continue;
    let arm: number;
    let cy: number;
    if (part === 'stem') {
      arm = input.toe + t / 2;
      cy = (e + H) / 2;
    } else if (part === 'base') {
      arm = B / 2;
      cy = e / 2;
    } else if (part === 'key') {
      if (!input.key) throw new RangeError('weightArms: hay peso de llave sin llave');
      arm = input.key.offset + input.key.width / 2;
      cy = -input.key.depth / 2;
    } else {
      arm = input.toe + t + input.heel / 2;
      cy = (e + H) / 2;
    }
    out.push({ part, weight, arm, cx: arm, cy, moment: weight * arm });
  }
  return out;
}

/** Suma de los momentos de los pesos respecto de `O` (kN·m/m): debe ser `resisting_moment_of_weights`. */
export function momentOfWeights(input: RetainingFigureInput): number {
  return weightArms(input).reduce((sum, row) => sum + row.moment, 0);
}

// --- Marco y rótulos (px) ---------------------------------------------------------------------------------------------

/** Márgenes del SVG en px: columnas de rótulos a izquierda y derecha, arriba y filas bajo el muro. */
/** Márgenes del marco (px). `bottom`: hueco bajo la cota B, que ya cae 0,5 m bajo la base; el rótulo «B» cabe con 6 px. */
export const FRAME = { left: 150, right: 150, top: 34, bottom: 32 } as const;

/** Márgenes del marco de la figura (px). */
export interface FigureFrame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Marco estrecho (MB-P1U2): en un hueco de menos de `NARROW_PX` no se reservan columnas anchas de rótulos. */
export const NARROW_FRAME: FigureFrame = { left: 56, right: 56, top: 34, bottom: 32 };

/** Ancho del hueco (px) por debajo del cual la figura usa el marco estrecho y rótulos cortos. */
export const NARROW_PX = 480;

/** Marco de la figura para un hueco de `maxWidthPx` de ancho. */
export function frameFor(maxWidthPx: number): FigureFrame {
  return maxWidthPx < NARROW_PX ? NARROW_FRAME : FRAME;
}
/** Tamaño de los rótulos (px) y altura de línea para apilarlos. */
export const LABEL_FONT = 11;
export const LABEL_LINE = 16;
/** Ancho de un carácter, en em (fuente monoespaciada del tema): ancho estimado = 0,6 · tamaño · caracteres. */
const CHAR_EM = 0.6;

const MIN_EXTENT_M = 0.6;
const MARGIN_PER_H = 0.2;
const TOP_EXTRA_M = 0.3;
const BOTTOM_EXTRA_M = 0.7;
const LOAD_LEN = 56; // px: flechas horizontales de carga
const FORCE_LEN = 60; // px: flecha inclinada del empuje activo
const WEIGHT_LEN = 34; // px: flechas de los pesos
const PASSIVE_TAIL = 36; // px: flecha vertical del pasivo
const NORMAL_TAIL = 24; // px: flecha de la reacción N
const HDIM_GAP = 8; // px: cota de H a la derecha del muro
const LABEL_GAP = 2; // px: separación mínima entre cajas de rótulos (la fila mide 16 px y la caja del texto, 14 px)
/**
 * px: separación mínima de la caja del texto (`getBBox()` en Chrome, sin halo) al eje del trazo más cercano del dibujo.
 * Son 4 px libres (lo pide MB-F0A) más el medio trazo (≤ 1 px). El halo del texto (1,5 px) queda dentro de esos 4 px.
 */
const OBSTACLE_CLEAR = 5;
/** px: la punta de una flecha (marcador) ocupa esto más allá de su eje: su margen a un rótulo es OBSTACLE_CLEAR + ARROW_HEAD_PX. */
const ARROW_HEAD_PX = 4;
/** px: lo que se prolonga la cola de una flecha horizontal, y la holgura de una cota a esa línea (MB-E29.2; 8 px más el medio trazo). */
const TAIL_REACH = 60;
const TAIL_CLEAR = 9;
/** Hueco entre la cola de una flecha horizontal y la cota H (px): la cola no pasa de la cota. */
const ARM_GAP = 10;

/**
 * Largo de una flecha inclinada (px): el de diseño, o el que cabe antes de la cota H si la cota está más cerca. Con poco
 * sitio (escala 1:500) la cola es un tramo corto, pero nunca pasa de la cota (MB-F0A).
 */
function armLength(full: number, angle: number, room: number): number {
  const c = Math.max(Math.cos(angle), 0.2);
  return Math.min(full, Math.max(0, room / c));
}
/**
 * Métrica de la fuente monoespaciada del tema, medida en Chrome (`getBBox()` de 11 px: 11 px sobre la línea de base y 3 px
 * debajo). Un subíndice (`P_Ah`, `D_p`) baja la caja hasta 9 px bajo la línea de base (`DESCENT_SUB_EM`).
 */
const ASCENT_EM = 1.0;
const DESCENT_EM = 0.27;
// Con subíndice, `getBBox()` de «D_p» a 11 px baja 9 px bajo la línea de base (0,82 em; medido en Chrome con negative-3-1,
// MB-P1U2). Con 0,5 em la caja quedaba 3,5 px corta y una guía pasaba a 2,5 px del rótulo (regla de 4 px, MB-F0A).
const DESCENT_SUB_EM = 0.82;
const GUIDE_MIN = 6; // px: sin guía si el rótulo ya está junto a su punto

/** Ancho estimado de un rótulo (px) con su texto visible: 0,6 · tamaño de fuente · caracteres. */
export function labelWidth(text: string, fontSize = LABEL_FONT): number {
  return CHAR_EM * fontSize * displayText(text).length;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Dos cajas se solapan si se cruzan (con `gap` px de margen). Tocarse por el borde no es solape. */
export function boxesOverlap(a: Box, b: Box, gap = 0): boolean {
  return a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
}

export type LabelSide = 'fixed' | 'left' | 'right' | 'above' | 'below';
export type TextAnchor = 'start' | 'middle' | 'end';

export interface LabelRequest {
  /** Identificador único del rótulo. */
  id: string;
  /** Texto (con «_» para subíndices, ver splitSubscript). */
  text: string;
  /** `fixed`: va exactamente en `anchor` (línea de base). El resto se coloca junto a `anchor`, en su columna o fila. */
  side: LabelSide;
  anchor: { x: number; y: number };
  /** Solo para `fixed`: alineación del texto. Por omisión, `start`. */
  textAnchor?: TextAnchor;
  fontSize?: number;
  /** Forma corta del rótulo (solo el símbolo, «P_Ah»): si el completo no cabe, se prueba esta antes que la leyenda (MB-F0A). */
  short?: string;
  /** Texto completo con su valor, si `text` es la forma corta de un hueco estrecho: lo que dice la leyenda (MB-P1U2). */
  full?: string;
  /** Rótulo de una fuerza: si no cabe ni en forma corta, se dice en «Fuerzas del caso» y no en la leyenda (MB-F0A). */
  force?: boolean;
  /** Rótulo de una cota: además queda fuera de la línea de la cola de una flecha horizontal ajena (`PxLine.dim`, MB-E29.2). */
  dim?: boolean;
}

export interface LabelFrame {
  /** Tamaño del dibujo (px): ningún rótulo sale de él. */
  width: number;
  height: number;
  /** Borde derecho de la columna de rótulos a la izquierda, y borde izquierdo de la de la derecha (px). */
  left: number;
  right: number;
  /** Altura de línea para apilar rótulos (px). */
  lineHeight: number;
  /** Líneas del dibujo (px) que un rótulo móvil no cruza (MB-F0A, pendiente visual de MB-E16): flechas, cotas, bordes. */
  obstacles?: PxLine[];
}

/** Segmento en px, para `LabelFrame.obstacles`. `clear`: separación mínima de un rótulo a su eje (por omisión, OBSTACLE_CLEAR). */
export interface PxLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  clear?: number;
  /** Solo la respetan los rótulos de una cota (`LabelRequest.dim`): la prolongación de la cola de una flecha horizontal. */
  dim?: boolean;
}

/** ¿Corta el segmento a la caja, con `pad` px de margen? (Liang-Barsky: exacto, sin muestreo). */
export function segmentHitsBox(line: PxLine, b: Box, pad = 0): boolean {
  const x0 = b.x0 - pad;
  const x1 = b.x1 + pad;
  const y0 = b.y0 - pad;
  const y1 = b.y1 + pad;
  const dx = line.x2 - line.x1;
  const dy = line.y2 - line.y1;
  const p = [-dx, dx, -dy, dy];
  const q = [line.x1 - x0, x1 - line.x1, line.y1 - y0, y1 - line.y1];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return true;
}

export interface Guide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PlacedLabel {
  id: string;
  text: string;
  fontSize: number;
  /** Línea de base donde va el texto (px). */
  x: number;
  y: number;
  textAnchor: TextAnchor;
  box: Box;
  /** Línea desde el punto al rótulo, si el rótulo se ha separado de él; si no, `null`. */
  guide: Guide | null;
}

/** Caja del texto (sin halo), con la métrica de la fuente medida en Chrome. */
function boxAt(text: string, fs: number, x: number, y: number, ta: TextAnchor): Box {
  const w = labelWidth(text, fs);
  const x0 = ta === 'start' ? x : ta === 'end' ? x - w : x - w / 2;
  const descent = text.includes('_') ? DESCENT_SUB_EM : DESCENT_EM;
  return { x0, y0: y - ASCENT_EM * fs, x1: x0 + w, y1: y + descent * fs };
}

function insideFrame(b: Box, frame: LabelFrame): boolean {
  return b.x0 >= 0 && b.y0 >= 0 && b.x1 <= frame.width && b.y1 <= frame.height;
}

/** 0, +1, −1, +2, −2… hasta n: el orden de búsqueda que aleja poco al rótulo de su punto. */
function steps(n: number): number[] {
  const out = [0];
  for (let i = 1; i <= n; i += 1) out.push(i, -i);
  return out;
}

interface Candidate {
  x: number;
  y: number;
  ta: TextAnchor;
}

function candidates(r: LabelRequest, frame: LabelFrame): Candidate[] {
  const lh = frame.lineHeight;
  const { x, y } = r.anchor;
  const out: Candidate[] = [];
  const rowsNear = (dir: number): void => {
    // filas hacia arriba o abajo del punto. El texto arranca a la derecha de la flecha (no la cruza).
    for (let row = 0; row <= 12; row += 1) {
      for (const d of steps(10)) out.push({ x: x + LABEL_GAP + 1 + d * lh, y: y + dir * row * lh, ta: 'start' });
    }
  };
  // La columna no empieza dentro del punto: si la cola de la flecha llega a la columna, el rótulo se corre hasta pasarla.
  if (r.side === 'left') {
    const colX = Math.min(frame.left, x - LABEL_GAP - 4);
    for (const j of steps(12)) out.push({ x: colX, y: y + j * lh, ta: 'end' });
    rowsNear(1);
    rowsNear(-1);
  } else if (r.side === 'right') {
    const colX = Math.max(frame.right, x + LABEL_GAP + 4);
    for (const j of steps(12)) out.push({ x: colX, y: y + j * lh, ta: 'start' });
    rowsNear(1);
    rowsNear(-1);
  } else {
    rowsNear(r.side === 'above' ? -1 : 1);
    // Si la fila junto al punto no cabe (p. ej. la cota B bajo la base), el rótulo puede ir en la columna derecha.
    const colX = Math.max(frame.right, x + LABEL_GAP + 4);
    for (const j of steps(12)) out.push({ x: colX, y: y + j * lh, ta: 'start' });
  }
  return out;
}

/**
 * Guía del rótulo separado de su punto: llega al borde del texto que mira al punto, así que nunca cruza el propio rótulo
 * (MB-F0A: antes siempre llegaba al borde izquierdo y cruzaba el texto cuando el punto estaba a su derecha).
 */
function guideFor(r: LabelRequest, box: Box): Guide | null {
  if (r.side === 'fixed') return null;
  const midY = (box.y0 + box.y1) / 2;
  const x2 = r.anchor.x > box.x1 ? box.x1 + LABEL_GAP : box.x0 - LABEL_GAP;
  const y2 = midY;
  if (Math.hypot(x2 - r.anchor.x, y2 - r.anchor.y) <= GUIDE_MIN) return null;
  return { x1: r.anchor.x, y1: r.anchor.y, x2, y2 };
}

/** ¿La guía pasa por la caja del rótulo nuevo (sin halo, la guía termina fuera) o cerca de uno ya colocado? */
function guideCrossesText(guide: Guide, box: Box, placed: PlacedLabel[]): boolean {
  if (segmentHitsBox(guideLine(guide), box, 0)) return true;
  return placed.some((p) => segmentHitsBox(guideLine(guide), p.box, OBSTACLE_CLEAR));
}

function guideLine(g: Guide): PxLine {
  return { x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2 };
}

/**
 * ¿Se cortan dos segmentos en un punto interior de ambos? Dos guías que solo comparten un extremo no cuentan. Sirve para
 * que las guías de los rótulos no se crucen en abanico (MB-P1U2: el orden de los rótulos sigue la altura de su ancla).
 */
export function segmentsCross(a: PxLine, b: PxLine): boolean {
  const side = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }): number => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const a1 = { x: a.x1, y: a.y1 };
  const a2 = { x: a.x2, y: a.y2 };
  const b1 = { x: b.x1, y: b.y1 };
  const b2 = { x: b.x2, y: b.y2 };
  return side(a1, a2, b1) * side(a1, a2, b2) < 0 && side(b1, b2, a1) * side(b1, b2, a2) < 0;
}

/** Resultado de `layoutLabels`: los rótulos colocados, y los que no caben en el dibujo (van a la leyenda bajo la figura). */
export interface LabelLayout {
  placed: PlacedLabel[];
  legend: LabelRequest[];
}

/**
 * Coloca los rótulos sin que se solapen: primero los fijos (no se mueven); luego, uno a uno y en orden de altura, cada
 * rótulo móvil toma el primer sitio libre junto a su punto (en su columna a izquierda/derecha, o en filas encima/debajo).
 * Un rótulo que no cabe en ningún sitio dentro del marco no se dibuja: pasa a `legend` (MB-E16 punto 10), y nunca se
 * solapa en silencio. Un identificador repetido sí es un error de programa.
 */
export function layoutLabels(requests: LabelRequest[], frame: LabelFrame): LabelLayout {
  const seen = new Set<string>();
  for (const r of requests) {
    if (seen.has(r.id)) throw new RangeError(`layoutLabels: id repetido «${r.id}»`);
    seen.add(r.id);
  }
  const legend: LabelRequest[] = [];
  const out: PlacedLabel[] = [];
  const place = (r: LabelRequest, x: number, y: number, ta: TextAnchor, text = r.text): PlacedLabel => {
    const fs = r.fontSize ?? LABEL_FONT;
    const box = boxAt(text, fs, x, y, ta);
    return { id: r.id, text, fontSize: fs, x, y, textAnchor: ta, box, guide: r.side === 'fixed' ? null : guideFor(r, box) };
  };
  const obstacles = frame.obstacles ?? [];
  /** Primer sitio libre para `text` junto al punto de `r`, o `null`. */
  const tryPlace = (r: LabelRequest, text: string): PlacedLabel | null => {
    const fs = r.fontSize ?? LABEL_FONT;
    for (const c of candidates(r, frame)) {
      const box = boxAt(text, fs, c.x, c.y, c.ta);
      const crosses = obstacles.some((line) => (r.dim || !line.dim) && segmentHitsBox(line, box, line.clear ?? OBSTACLE_CLEAR));
      if (!insideFrame(box, frame) || crosses || !out.every((p) => !boxesOverlap(box, p.box, LABEL_GAP))) continue;
      // Ni el texto nuevo queda sobre una guía ya dibujada, ni su guía pasa por un texto.
      if (out.some((p) => p.guide !== null && segmentHitsBox(guideLine(p.guide), box, OBSTACLE_CLEAR))) continue;
      const guide = guideFor(r, box);
      if (guide !== null && guideCrossesText(guide, box, out)) continue;
      if (guide !== null && out.some((p) => p.guide !== null && segmentsCross(guideLine(guide), guideLine(p.guide)))) continue;
      return place(r, c.x, c.y, c.ta, text);
    }
    return null;
  };
  for (const r of requests) {
    if (r.side !== 'fixed') continue;
    out.push(place(r, r.anchor.x, r.anchor.y, r.textAnchor ?? 'start'));
  }
  const movable = requests
    .filter((r) => r.side !== 'fixed')
    .sort((a, b) => a.anchor.y - b.anchor.y || a.anchor.x - b.anchor.x);
  for (const r of movable) {
    // Completo; si no cabe, el símbolo (si lo hay); si tampoco, la leyenda.
    const placed = tryPlace(r, r.text) ?? (r.short ? tryPlace(r, r.short) : null);
    if (placed) out.push(placed);
    else legend.push(r);
  }
  return { placed: out, legend };
}

// --- Geometría en metros y px ------------------------------------------------------------------------------------------

export interface RetainingGeometry {
  /** `B` y `H` (m), como en el informe. */
  b: number;
  h: number;
  /** Profundidad del pasivo (m) y si hay pasivo (`D_p > 0`). */
  passiveDepth: number;
  hasPassive: boolean;
  /** Caja de la figura en metros. */
  box: Rect;
  /** Escala declarada: la mayor 1:N que cabe en el área útil (maxWidthPx − columnas, maxHeightPx − márgenes). */
  scale: ScaleChoice;
  /** Mapeo de metros a px del SVG: `x` y `y` (y crece hacia abajo en pantalla). */
  px: (x: number) => number;
  py: (y: number) => number;
  /** Tamaño del SVG (px). */
  widthPx: number;
  heightPx: number;
  /** Zonas de suelo, en orden de pintado. */
  soils: Rect[];
  /** Losa, vástago y llave (hormigón). */
  slab: Rect;
  stem: Rect;
  key: Rect | null;
  /** Terreno del frente y superficie del relleno. */
  frontGround: Seg[];
  backfillTop: Seg;
  /** Plano vertical por el extremo del talón (`x = B`, de 0 a `H`). */
  plane: Seg;
  /** Pesos con su centro y brazo. */
  weights: WeightArm[];
  /** Punto de aplicación de `P_A` (plano del talón, a `H/3`) y de `P_q` (a `H/2`). */
  activeAt: { x: number; y: number };
  surchargeAt: { x: number; y: number };
  /** Pasivo: profundidad, y la `y` de su resultante (a D_p/3 del fondo de la zona) y su `x`. */
  passive: { top: number; bottom: number; y: number; x: number } | null;
  /** Reacción `N`: su posición no la informa el informe; se dibuja en el centro de la base. */
  normalAt: { x: number; y: number };
  /** x de las flechas de la sobrecarga (sobre el relleno). */
  surchargeArrows: number[];
  /** Ángulo de la fuerza activa desde la horizontal (rad): `atan(P_Av/P_Ah)`, `δ_a` en Coulomb. */
  activeAngle: number;
  surchargeAngle: number;
}

/**
 * Geometría del muro a escala declarada, en metros y px. `maxWidthPx` y `maxHeightPx` son el tamaño máximo del SVG:
 * la escala es la mayor normalizada (1:50, 1:100…) que deja el dibujo y sus columnas de rótulos dentro de ellos.
 */
export function retainingGeometry(input: RetainingFigureInput, maxWidthPx: number, maxHeightPx: number): RetainingGeometry {
  const frame = frameFor(maxWidthPx);
  const B = baseWidth(input);
  const H = totalHeight(input);
  const e = input.baseThickness;
  const t = input.stemThickness;
  const fc = input.frontCover;
  const dk = input.key ? input.key.depth : 0;
  const hasPassive = input.passiveDepth > 0;
  // El marco llega hasta el fondo de la zona pasiva (fc − D_p) además de la llave (MB-E16, cota de D_p en el marco).
  const passiveBottom = hasPassive ? fc - input.passiveDepth : 0;
  const margin = Math.max(MIN_EXTENT_M, MARGIN_PER_H * H);
  const box: Rect = {
    x0: -margin,
    x1: B + margin,
    y0: Math.min(-dk, passiveBottom) - BOTTOM_EXTRA_M,
    y1: Math.max(H, fc) + TOP_EXTRA_M,
  };
  const scale = scaleFor(
    box.x1 - box.x0,
    box.y1 - box.y0,
    Math.max(1, maxWidthPx - frame.left - frame.right),
    Math.max(1, maxHeightPx - frame.top - frame.bottom),
    CANTILEVER_SCALE_DENOMINATORS,
  );
  const k = scale.pxPerMeter;
  const px = (x: number): number => frame.left + (x - box.x0) * k;
  const py = (y: number): number => frame.top + (box.y1 - y) * k;

  const soils: Rect[] = [{ x0: box.x0, x1: box.x1, y0: box.y0, y1: 0 }];
  if (fc > 0) soils.push({ x0: box.x0, x1: 0, y0: 0, y1: fc });
  if (fc > e) soils.push({ x0: 0, x1: input.toe, y0: e, y1: fc });
  if (input.heel > 0) soils.push({ x0: input.toe + t, x1: B, y0: e, y1: H });
  soils.push({ x0: B, x1: box.x1, y0: 0, y1: H });

  const key = input.key ? { x0: input.key.offset, x1: input.key.offset + input.key.width, y0: -input.key.depth, y1: 0 } : null;
  const frontGround: Seg[] = [{ from: { x: box.x0, y: fc }, to: { x: 0, y: fc } }];
  if (fc > e) frontGround.push({ from: { x: 0, y: fc }, to: { x: input.toe, y: fc } });

  const passiveX = input.key ? input.key.offset : 0;
  const passive = hasPassive
    ? {
        top: fc,
        bottom: fc - input.passiveDepth,
        // Resultante triangular a D_p/3 del fondo de la zona pasiva (indicativo: el informe no la sitúa).
        y: fc - input.passiveDepth + input.passiveDepth / 3,
        x: passiveX,
      }
    : null;

  const activeAngle = Math.atan2(input.forces.activeV, input.forces.activeH);
  const surchargeAngle = Math.atan2(input.forces.surchargeV, input.forces.surchargeH);
  const surchargeArrows = input.surcharge > 0 ? [0, 1, 2, 3, 4].map((i) => input.toe + t + ((box.x1 - (input.toe + t)) * (i + 0.5)) / 5) : [];

  return {
    b: B,
    h: H,
    passiveDepth: input.passiveDepth,
    hasPassive,
    box,
    scale,
    px,
    py,
    widthPx: Math.ceil(scale.widthPx + frame.left + frame.right),
    heightPx: Math.ceil(scale.heightPx + frame.top + frame.bottom),
    soils,
    slab: { x0: 0, x1: B, y0: 0, y1: e },
    stem: { x0: input.toe, x1: input.toe + t, y0: e, y1: H },
    key,
    frontGround,
    backfillTop: { from: { x: input.toe + t, y: H }, to: { x: box.x1, y: H } },
    plane: { from: { x: B, y: 0 }, to: { x: B, y: H } },
    weights: weightArms(input),
    activeAt: { x: B, y: H / 3 },
    surchargeAt: { x: B, y: H / 2 },
    passive,
    normalAt: { x: B / 2, y: 0 },
    surchargeArrows,
    activeAngle,
    surchargeAngle,
  };
}

// --- Figura completa en px ---------------------------------------------------------------------------------------------

/** Rótulo de la reacción N cuando no hay contacto en la base (N ≤ 0). */
export const NO_CONTACT_LABEL = 'sin contacto';

export type MarkerKind = 'dim' | 'weight' | 'active' | 'passive' | 'surcharge' | 'normal';

export interface PxSegment {
  cls: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  marker: MarkerKind | null;
}

export interface PxRect {
  cls: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hatch: boolean;
}

export interface RetainingFigure {
  widthPx: number;
  heightPx: number;
  scale: ScaleChoice;
  rects: PxRect[];
  segments: PxSegment[];
  /** Punto O (px). */
  origin: { x: number; y: number };
  /** Rótulos colocados sin solaparse, con su guía si se han separado de su punto. */
  labels: PlacedLabel[];
  /** Textos de los rótulos que no caben en el dibujo (salvo fuerzas): se listan bajo la figura, en la leyenda. */
  legend: string[];
  /** Puntos de aplicación de pesos sin flecha (pieza demasiado delgada). */
  points: { x: number; y: number }[];
  /** Símbolos de fuerzas sin rótulo en el dibujo (ni completo ni corto): se dicen una vez, en «Fuerzas del caso». */
  forcesOutside: string[];
  geometry: RetainingGeometry;
}

/** Los cuatro lados de un rectángulo, como segmentos (obstáculos para los rótulos). */
function rectEdges(x: number, y: number, width: number, height: number): PxLine[] {
  return [
    { x1: x, y1: y, x2: x + width, y2: y },
    { x1: x, y1: y + height, x2: x + width, y2: y + height },
    { x1: x, y1: y, x2: x, y2: y + height },
    { x1: x + width, y1: y, x2: x + width, y2: y + height },
  ];
}

/**
 * Todo lo que pinta la figura del muro, en px: terreno, hormigón, cotas, flechas de fuerzas y rótulos colocados por
 * `layoutLabels`. El componente solo dibuja estas listas. `covered` son cajas (px) que ningún rótulo puede cubrir (el HUD).
 */
export function retainingFigure(input: RetainingFigureInput, maxWidthPx = 720, maxHeightPx = 640, covered: readonly Box[] = []): RetainingFigure {
  const g = retainingGeometry(input, maxWidthPx, maxHeightPx);
  const narrow = maxWidthPx < NARROW_PX;
  const FORCE_IDS = new Set(['Ah', 'Av', 'qh', 'Ph', 'Pv', 'N']);
  const { px, py, box } = g;
  const f = input.forces;
  const fmt = (v: number, d: number) => formatDecimal(v, d);
  const rects: PxRect[] = [];
  const segments: PxSegment[] = [];
  /** Puntos de aplicación sin flecha (pieza demasiado delgada para una flecha legible, MB-F0A). */
  const points: { x: number; y: number }[] = [];
  const requests: LabelRequest[] = [];
  const seg = (cls: string, x1: number, y1: number, x2: number, y2: number, marker: MarkerKind | null = null) => {
    segments.push({ cls, x1, y1, x2, y2, marker });
  };
  const rectPx = (r: Rect) => ({
    x: Math.min(px(r.x0), px(r.x1)),
    y: Math.min(py(r.y0), py(r.y1)),
    width: Math.abs(px(r.x1) - px(r.x0)),
    height: Math.abs(py(r.y0) - py(r.y1)),
  });

  for (const s of g.soils) rects.push({ cls: 'fig-soil', hatch: true, ...rectPx(s) });
  for (const c of [g.slab, g.stem, ...(g.key ? [g.key] : [])]) rects.push({ cls: 'fig-concrete', hatch: false, ...rectPx(c) });
  for (const s of g.frontGround) seg('fig-ground', px(s.from.x), py(s.from.y), px(s.to.x), py(s.to.y));
  seg('fig-ground', px(g.backfillTop.from.x), py(g.backfillTop.from.y), px(g.backfillTop.to.x), py(g.backfillTop.to.y));
  seg('fig-heel-plane', px(g.plane.from.x), py(g.plane.from.y), px(g.plane.to.x), py(g.plane.to.y));

  // H: cota a la derecha del muro.
  const hx = px(box.x1) + HDIM_GAP;
  seg('fig-dim-tick', px(g.b), py(0), hx + 4, py(0));
  seg('fig-dim-tick', px(g.b), py(g.h), hx + 4, py(g.h));
  seg('fig-dim', hx, py(0), hx, py(g.h), 'dim');
  // El rótulo va bajo el extremo de la cota, fuera de las filas de las flechas de fuerzas (MB-E29.2).
  requests.push({ id: 'H', text: `H = ${fmt(g.h, 2)} m`, side: 'fixed', anchor: { x: hx + 6, y: py(0) + 16 } });

  // B: cota bajo la base.
  const dimY = py(box.y0 + 0.2);
  seg('fig-dim', px(0), dimY, px(g.b), dimY, 'dim');
  requests.push({
    id: 'B',
    text: `B = ${fmt(g.b, 2)} m`,
    side: 'fixed',
    anchor: { x: (px(0) + px(g.b)) / 2, y: dimY + 15 },
    textAnchor: 'middle',
  });

  // O.
  const O = { x: px(0), y: py(0) };

  // Terreno del frente y recubrimiento.
  requests.push({ id: 'front', text: 'terreno del frente', side: 'above', anchor: { x: px(box.x0 / 2), y: py(input.frontCover) - 6 } });
  // Cotas a la izquierda: ninguna pasa por la cola de P_Ph (MB-F0A). La cota D_p va a la izquierda de la de recubrimiento.
  const tailX = g.passive ? px(g.passive.x) - LOAD_LEN : px(0);
  const coverX = Math.min(px(0) - 12, tailX - 12);
  const dpX = Math.min(px(0) - 34, tailX - 12, coverX - 22);
  if (input.frontCover > 0) {
    const x = coverX;
    seg('fig-dim', x, py(0), x, py(input.frontCover));
    requests.push({
      id: 'cover',
      text: `recubrimiento ${fmt(input.frontCover, 2)} m`,
      side: 'left',
      dim: true,
      anchor: { x, y: (py(0) + py(input.frontCover)) / 2 },
    });
  }

  // Pasivo: profundidad, P_Ph y, si lo hay, P_Pv.
  if (g.passive) {
    const x = dpX;
    seg('fig-dim', x, py(g.passive.top), x, py(g.passive.bottom));
    requests.push({
      id: 'Dp',
      text: `D_p = ${fmt(g.passiveDepth, 2)} m`,
      side: 'left',
      dim: true,
      anchor: { x, y: (py(g.passive.top) + py(g.passive.bottom)) / 2 },
    });
    const pxp = px(g.passive.x);
    const pyp = py(g.passive.y);
    seg('fig-force-passive', pxp - LOAD_LEN, pyp, pxp, pyp, 'passive');
    requests.push({ id: 'Ph', text: `P_Ph = ${fmt(f.passiveH, 1)} kN/m`, side: 'left', anchor: { x: pxp - LOAD_LEN, y: pyp } });
    if (f.passiveV !== 0) {
      // La cola de P_Pv no llega a la cota B ni a su rótulo (MB-F0A): se acorta si el espacio es corto.
      const pvTail = Math.max(8, Math.min(PASSIVE_TAIL, dimY - 14 - pyp));
      seg('fig-force-passive', pxp, pyp + pvTail, pxp, pyp, 'passive');
      requests.push({
        id: 'Pv',
        text: `P_Pv = ${fmt(f.passiveV, 1)} kN/m`,
        side: 'below',
        anchor: { x: pxp, y: pyp + pvTail },
      });
    }
  }

  // Empuje activo en el plano del talón (a H/3), inclinado δ_a; P_Av es su componente vertical (solo rótulo).
  const aTip = { x: px(g.activeAt.x), y: py(g.activeAt.y) };
  const aLen = armLength(FORCE_LEN, g.activeAngle, hx - aTip.x - ARM_GAP);
  const aTail = { x: aTip.x + aLen * Math.cos(g.activeAngle), y: aTip.y - aLen * Math.sin(g.activeAngle) };
  seg('fig-force-active', aTail.x, aTail.y, aTip.x, aTip.y, 'active');
  requests.push({ id: 'Ah', text: `P_Ah = ${fmt(f.activeH, 1)} kN/m`, side: 'right', anchor: aTail });
  if (f.activeV !== 0) {
    requests.push({ id: 'Av', text: `P_Av = ${fmt(f.activeV, 1)} kN/m`, side: 'right', anchor: aTail });
  }

  // Sobrecarga: flechas sobre el relleno, su rótulo q y P_qh a H/2.
  if (input.surcharge > 0) {
    const yTop = py(g.h);
    for (const x of g.surchargeArrows) seg('fig-force-surcharge', px(x), yTop - 20, px(x), yTop, 'surcharge');
    requests.push({
      id: 'q',
      text: `q = ${fmt(input.surcharge, 1)} kPa`,
      side: 'above',
      anchor: { x: px(g.surchargeArrows[0]), y: yTop - 26 },
    });
    const sTip = { x: px(g.surchargeAt.x), y: py(g.surchargeAt.y) };
    const sLen = armLength(LOAD_LEN, g.surchargeAngle, hx - sTip.x - ARM_GAP);
    const sTail = {
      x: sTip.x + sLen * Math.cos(g.surchargeAngle),
      y: sTip.y - sLen * Math.sin(g.surchargeAngle),
    };
    seg('fig-force-surcharge', sTail.x, sTail.y, sTip.x, sTip.y, 'surcharge');
    requests.push({ id: 'qh', text: `P_qh = ${fmt(f.surchargeH, 1)} kN/m`, side: 'right', anchor: sTail });
  }

  // Pesos: flechas centradas en su pieza, sin pasar su borde (MB-F0A). Una pieza de menos de 12 px de flecha legible
  // lleva solo su punto de aplicación, y su rótulo con guía. Los rótulos se eligen al final, cuando están todas las líneas.
  const pieceLow = (part: WeightPart): number => (part === 'base' ? 0 : part === 'key' ? -(input.key?.depth ?? 0) : input.baseThickness);
  const pieceHigh = (part: WeightPart): number => (part === 'base' ? input.baseThickness : part === 'key' ? 0 : g.h);
  const weightLabels: { id: string; text: string; X: number; Y: number; thin: boolean }[] = [];
  for (const w of g.weights) {
    const X = px(w.cx);
    const Y = py(w.cy);
    const room = Math.min(Y - py(pieceHigh(w.part)), py(pieceLow(w.part)) - Y) - 2;
    const half = Math.min(WEIGHT_LEN / 2, room);
    const thin = half < 6;
    if (thin) points.push({ x: X, y: Y });
    else seg('fig-force-weight', X, Y - half, X, Y + half, 'weight');
    weightLabels.push({ id: `W${WEIGHT_NUMBER[w.part]}`, text: `W${WEIGHT_NUMBER[w.part]}`, X, Y, thin });
  }

  // Reacción N en el centro de la base. Con N ≤ 0 no hay contacto en la base: no hay flecha, y el rótulo lo dice (MB-F0A).
  // La cola de N no pasa de la cota B (que está a 0,5 m bajo la base): si no, la cruza y su rótulo queda entre ambas.
  // La cola de N tampoco llega al rótulo de B (fijo bajo la cota, en su mismo eje): la punta queda por encima de la caja
  // del rótulo con la holgura de obstáculo y la cabeza de la flecha (MB-P1U2).
  const bLabelTop = dimY + 15 - LABEL_FONT;
  const normalRoom = bLabelTop - OBSTACLE_CLEAR - ARROW_HEAD_PX - py(g.normalAt.y);
  const normalTail = Math.max(2, Math.min(NORMAL_TAIL, 0.5 * g.scale.pxPerMeter - 6, normalRoom));
  const nx = px(g.normalAt.x);
  const ny = py(g.normalAt.y);
  if (f.normal > 0) {
    seg('fig-force-normal', nx, ny + normalTail, nx, ny, 'normal');
    requests.push({ id: 'N', text: `N = ${fmt(f.normal, 1)} kN/m`, side: 'below', anchor: { x: nx, y: ny + normalTail } });
  } else {
    requests.push({ id: 'N', text: NO_CONTACT_LABEL, side: 'below', anchor: { x: nx, y: ny + normalTail } });
  }

  // Relleno.
  requests.push({ id: 'relleno', text: 'relleno', side: 'above', anchor: { x: px((g.b + box.x1) / 2), y: py(g.h) - 6 } });

  // Rótulos de peso y de O: al lado de su flecha o punto que no choque con ninguna línea (MB-F0A). Los fijos no se mueven
  // por el layout: solo se elige su lado. La cota H, B y D_p no cambian.
  const clearAt = (text: string, x: number, y: number, ta: TextAnchor): boolean => {
    const box = boxAt(text, LABEL_FONT, x, y, ta);
    return (
      !segments.some((sg) => segmentHitsBox({ x1: sg.x1, y1: sg.y1, x2: sg.x2, y2: sg.y2 }, box, sg.marker ? OBSTACLE_CLEAR + ARROW_HEAD_PX : OBSTACLE_CLEAR)) &&
      !covered.some((c) => boxesOverlap(box, c, OBSTACLE_CLEAR))
    );
  };
  /** Primera posición (baseline, en orden de preferencia) que no toca ninguna línea, o `null`. */
  const pickSpot = (text: string, spots: { x: number; y: number; ta: TextAnchor }[]): { x: number; y: number; ta: TextAnchor } | null =>
    spots.find((o) => clearAt(text, o.x, o.y, o.ta)) ?? null;
  for (const wl of weightLabels) {
    // Pieza delgada, o sin posición fija libre: el rótulo es móvil y el layout le busca un hueco con guía (MB-F0A).
    if (wl.thin) {
      requests.push({ id: wl.id, text: wl.text, side: 'above', anchor: { x: wl.X, y: wl.Y } });
      continue;
    }
    const pick = pickSpot(wl.text, [
      { x: wl.X + 10, y: wl.Y + 4, ta: 'start' },
      { x: wl.X - 10, y: wl.Y + 4, ta: 'end' },
      { x: wl.X + 10, y: wl.Y - 8, ta: 'start' },
      { x: wl.X - 10, y: wl.Y - 8, ta: 'end' },
      { x: wl.X + 10, y: wl.Y + 16, ta: 'start' },
      { x: wl.X - 10, y: wl.Y + 16, ta: 'end' },
    ]);
    if (pick) requests.push({ id: wl.id, text: wl.text, side: 'fixed', anchor: { x: pick.x, y: pick.y }, textAnchor: pick.ta });
    else requests.push({ id: wl.id, text: wl.text, side: 'above', anchor: { x: wl.X, y: wl.Y } });
  }
  const oPick = pickSpot('O', [
    { x: O.x - 6, y: O.y + 14, ta: 'end' },
    { x: O.x + 6, y: O.y + 14, ta: 'start' },
    { x: O.x - 6, y: O.y - 4, ta: 'end' },
    { x: O.x + 6, y: O.y - 4, ta: 'start' },
    { x: O.x - 6, y: O.y + 26, ta: 'end' },
    { x: O.x + 6, y: O.y + 26, ta: 'start' },
  ]);
  if (oPick) requests.push({ id: 'O', text: 'O', side: 'fixed', anchor: { x: oPick.x, y: oPick.y }, textAnchor: oPick.ta });
  else requests.push({ id: 'O', text: 'O', side: 'above', anchor: { x: O.x, y: O.y } });

  // Hueco estrecho (MB-P1U2): rótulos cortos desde el inicio. El símbolo o la abreviatura va en el dibujo, y el texto
  // completo con su valor va a la leyenda si tampoco cabe así. Las fuerzas se nombran por su símbolo, como su forma corta.
  const shortText = (r: LabelRequest): LabelRequest => {
    if (!narrow) return r;
    const text =
      r.id === 'H' || r.id === 'B' || r.id === 'N' || r.id === 'q'
        ? r.id
        : r.id === 'Dp'
          ? 'D_p'
          : r.id === 'cover'
            ? 'recub.'
            : r.id === 'front'
              ? 'frente'
              : FORCE_IDS.has(r.id)
                ? r.text.split(' = ')[0]
                : null;
    return text === null || text === r.text ? r : { ...r, text, short: text, full: r.text };
  };
  // Símbolo corto para las fuerzas y la carga q; las fuerzas que no caben ni así van a «Fuerzas del caso» (MB-F0A).
  const tagged: LabelRequest[] = requests.map(shortText).map((r) =>
    FORCE_IDS.has(r.id)
      ? { ...r, force: true, short: r.short ?? (r.text.includes(' = ') ? r.text.split(' = ')[0] : r.id) }
      : r.id === 'q'
        ? { ...r, short: 'q' }
        : r,
  );
  // El lienzo crece hacia la derecha solo si el rótulo de fuerza más largo no cabe en la columna (la escala no cambia).
  const rightLabelMax = Math.max(0, ...tagged.filter((r) => r.side === 'right').map((r) => labelWidth(r.text)));
  // La columna derecha empieza a 10 px de la cota H: un rótulo a menos de 9 px de su eje (punta incluida) no cabe (MB-F0A).
  const rightCol = hx + 10;
  const widthPx = Math.max(g.widthPx, Math.ceil(rightCol + rightLabelMax + 6));

  const frame: LabelFrame = {
    width: widthPx,
    height: g.heightPx,
    left: frameFor(maxWidthPx).left - LABEL_GAP - 1,
    right: rightCol,
    lineHeight: LABEL_LINE,
  };

  // La cola de una flecha horizontal, prolongada: el rótulo de una cota ajena en esa línea se lee como el de la flecha (MB-E29.2).
  const rays: PxLine[] = segments
    .filter((sg) => sg.marker && sg.cls.startsWith('fig-force-') && Math.abs(sg.x1 - sg.x2) > Math.abs(sg.y1 - sg.y2))
    .map((sg) => {
      const k = TAIL_REACH / Math.hypot(sg.x1 - sg.x2, sg.y1 - sg.y2);
      return { x1: sg.x1, y1: sg.y1, x2: sg.x1 + (sg.x1 - sg.x2) * k, y2: sg.y1 + (sg.y1 - sg.y2) * k, clear: TAIL_CLEAR, dim: true };
    });
  const obstacles: PxLine[] = [
    ...rays,
    ...segments.map((sg) => ({ x1: sg.x1, y1: sg.y1, x2: sg.x2, y2: sg.y2, ...(sg.marker ? { clear: OBSTACLE_CLEAR + ARROW_HEAD_PX } : {}) })),
    ...rects.flatMap((r) => rectEdges(r.x, r.y, r.width, r.height)),
    ...covered.flatMap((c) => rectEdges(c.x0, c.y0, c.x1 - c.x0, c.y1 - c.y0)),
  ];
  const layout = layoutLabels(tagged, { ...frame, obstacles });
  return {
    widthPx,
    heightPx: g.heightPx,
    scale: g.scale,
    rects,
    segments,
    origin: O,
    labels: layout.placed,
    legend: layout.legend.filter((r) => !r.force).map((r) => r.full ?? r.text),
    forcesOutside: layout.legend.filter((r) => r.force).map((r) => r.short ?? r.text),
    points,
    geometry: g,
  };
}
