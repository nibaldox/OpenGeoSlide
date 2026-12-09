// Maqueta del Lienzo de la 0.3 (MB3-E9 E-5; como `figures/berlinLayout.ts`): el perfil a la izquierda y las presiones apiladas a la derecha, con la misma
// escala de profundidad y z = 0 a la misma altura, así una profundidad se lee igual en las dos. Bajo `ROW_MIN_STAGE` px de hueco van una debajo de la otra.
// La escala es la mayor de `SCALES_03` (las de `figures/geometry.ts` con algunas intermedias) en que cabe el perfil con su columna de rótulos. Ninguna
// figura se recorta ni se encoge bajo su tamaño: si ni la menor cabe, `fits` es falso y el hueco se desplaza (región enfocable). Puro, sin DOM.

import { pxPerMeterAt } from '../../figures/geometry';

/** Denominadores de escala, de mayor a menor detalle: la serie de `geometry.ts` (50, 100, 200, 250, 500) más 125, 150, 300, 400, 750 y 1000, porque un anclaje de 13 m en 330 px pide 1:250 y en 560 px, 1:150. */
export const SCALES_03: readonly number[] = [50, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];
/** Márgenes del perfil (px): a la izquierda las cotas de profundidad, arriba el título de ejes, abajo la barra de escala, a la derecha el borde. */
export const PAD = { left: 40, right: 12, top: 36, bottom: 34 } as const;
export const GAP = 8;
/** Alto extra (px) de la figura de presiones bajo el del perfil: el eje de p, sus cifras y su título caben en ella (el perfil gasta ese sitio en la escala). */
export const PRESSURE_FOOT = 16;
/** Ancho de la figura de presiones (px). */
export const PRESSURE_W = 300;
/** Ancho mínimo (px) de la excavación del perfil, a la izquierda del muro: la tira de estratos (16 px) y la marca de la napa. */
export const FRONT_MIN_PX = 56;
/** Hueco (px) desde el que van lado a lado. */
export const ROW_MIN_STAGE = 760;
/** Ancho que reserva el rótulo de una fila a la derecha del perfil: completo («fila 1 · z = 2,00 m · θ = 15,0°» y «Lf = 6,66 m · Lb = 6,00 m») o solo su número. */
export const LABEL_COLUMN_FULL = 200;
export const LABEL_COLUMN_SHORT = 24;
/** Con menos ancho que este para el perfil, los rótulos van cortos. */
export const FULL_LABELS_MIN = 640;
/** Alto (px) de una línea de rótulo en el perfil: los números de los estratos y las dos líneas de cada fila. `getBBox` mide ~15 px con letra de 11-12 px. */
export const LABEL_LINE_PX = 16;

export interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface Layout03Input {
  /** Hueco de las figuras (px). */
  stageWidth: number;
  stageHeight: number;
  /** Caja del perfil, en m (`ProfileGeometry.box`). */
  box: Box;
  /** Cuántos estratos y filas hay que rotular: el perfil no baja del alto que piden sus rótulos (si el hueco no alcanza, se desplaza). */
  bands?: number;
  rows?: number;
}

export interface Layout03 {
  direction: 'row' | 'column';
  denominator: number;
  pxPerMeter: number;
  /** `false` si ni la escala menor cabe: el svg conserva su tamaño y el hueco se desplaza. */
  fits: boolean;
  scrolls: boolean;
  labelMode: 'full' | 'short';
  labelColumn: number;
  /** px a la izquierda del muro (`x = 0`): la excavación del perfil, con sitio para la tira de estratos y las marcas de la napa. */
  frontPx: number;
  profile: { width: number; height: number };
  /** z = 0 a `top` px, la misma altura que en el perfil, y el alto del perfil más `PRESSURE_FOOT`. */
  pressure: { width: number; height: number; top: number };
}

export function layout03({ stageWidth, stageHeight, box, bands = 0, rows = 0 }: Layout03Input): Layout03 {
  const direction = stageWidth >= ROW_MIN_STAGE ? 'row' : 'column';
  const availW = direction === 'row' ? stageWidth - GAP - PRESSURE_W : stageWidth;
  const labelMode = availW >= FULL_LABELS_MIN ? 'full' : 'short';
  const labelColumn = labelMode === 'full' ? LABEL_COLUMN_FULL : LABEL_COLUMN_SHORT;
  const boxH = box.z1 - box.z0;
  // Apiladas, el alto no manda: la página se desplaza (como el berlinés en teléfono).
  const availH = direction === 'row' ? stageHeight : Infinity;
  const measure = (k: number) => {
    const frontPx = Math.max(-box.x0 * k, FRONT_MIN_PX);
    return { frontPx, width: PAD.left + frontPx + box.x1 * k + labelColumn + PAD.right, height: PAD.top + boxH * k + PAD.bottom };
  };
  // Alto mínimo de la caja (px) para que los números de los estratos y los rótulos de las filas quepan separados.
  const minBoxPx = Math.max(bands * LABEL_LINE_PX, rows * (labelMode === 'full' ? 2 * LABEL_LINE_PX + 2 : LABEL_LINE_PX)) + 16;
  const tall = SCALES_03.filter((d) => boxH * pxPerMeterAt(d) >= minBoxPx);
  const candidates = tall.length > 0 ? tall : [SCALES_03[0]!];
  const fitting = candidates.find((d) => {
    const m = measure(pxPerMeterAt(d));
    return m.width <= availW && m.height <= availH;
  });
  // Si ninguna cabe, la menor que aún deja sitio a los rótulos (o 1:1000 sin rótulos que pedir): el hueco se desplaza.
  const denominator = fitting ?? candidates[candidates.length - 1]!;
  const pxPerMeter = pxPerMeterAt(denominator);
  const size = measure(pxPerMeter);
  return {
    direction,
    denominator,
    pxPerMeter,
    fits: fitting !== undefined,
    scrolls: fitting === undefined,
    labelMode,
    labelColumn,
    frontPx: size.frontPx,
    profile: { width: size.width, height: size.height },
    pressure: { width: Math.min(PRESSURE_W, stageWidth), height: size.height + PRESSURE_FOOT, top: PAD.top },
  };
}

/** De metros del perfil a px del svg: `x = 0` es la cara del muro, a `PAD.left + frontPx`; `z = 0`, a `PAD.top`. */
export function projector(layout: Pick<Layout03, 'frontPx' | 'pxPerMeter'>): { x: (x: number) => number; z: (z: number) => number } {
  return { x: (x) => PAD.left + layout.frontPx + x * layout.pxPerMeter, z: (z) => PAD.top + z * layout.pxPerMeter };
}

/** Ancho de un carácter de la letra mono de 11 px de las figuras (px), para medir un rótulo sin DOM. */
export const CHAR_PX = 6.7;

export interface LabelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** ¿El segmento `(ax, ay)-(bx, by)` toca el rectángulo? (Liang-Barsky). */
function segmentHits(r: LabelBox, [ax, ay, bx, by]: readonly number[]): boolean {
  let t0 = 0;
  let t1 = 1;
  const [dx, dy] = [bx! - ax!, by! - ay!];
  for (const [p, q] of [[-dx, ax! - r.x0], [dx, r.x1 - ax!], [-dy, ay! - r.y0], [dy, r.y1 - ay!]] as const) {
    if (p === 0) {
      if (q < 0) return false;
    } else if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
  }
  return t0 <= t1;
}

/**
 * Baseline (px) de cada rótulo `texts[i]` (alineado a la derecha en `rightX`) en el primer sitio, de arriba abajo entre `min` y `max`, donde su caja no toca ningún segmento
 * (anclajes, líneas guía, plano), ninguna caja (flechas) ni los rótulos ya colocados (MB3-E14 C1-8). Si no hay sitio, `null` (MB3-E16 E16-5): ese rótulo no se pinta junto
 * al dibujo y quien llama lo pone en otro lugar (la lista bajo la figura).
 */
export function clearLabelYs(texts: readonly string[], rightX: number, leftX: number, min: number, max: number, segments: readonly (readonly number[])[], boxes: readonly LabelBox[]): (number | null)[] {
  const placed: LabelBox[] = [...boxes];
  return texts.map((text) => {
    const x0 = rightX - [...text].length * CHAR_PX;
    for (let y = min; x0 >= leftX && y <= max; y += 2) {
      const box = { x0: x0 - 2, y0: y - 11, x1: rightX + 2, y1: y + 4 };
      if (segments.some((seg) => segmentHits(box, seg)) || placed.some((o) => box.x0 < o.x1 && o.x0 < box.x1 && box.y0 < o.y1 && o.y0 < box.y1)) continue;
      placed.push(box);
      return y;
    }
    return null;
  });
}

/**
 * Posiciones verticales (px) de rótulos que no se pisan: lo más cerca posible de donde se pidieron (mínimos cuadrados) con al menos `gap` entre uno y otro, en el
 * orden de `ys` por altura, dentro de `[min, max]`. Si no caben, se separan `gap` desde `min`.
 */
export function spreadLabels(ys: readonly number[], gap: number, min: number, max: number): number[] {
  const n = ys.length;
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]! || a - b);
  // Regresión isótona (agrupar vecinos que se invierten) sobre y − i·gap: el promedio de cada grupo se conserva.
  const blocks: { sum: number; count: number }[] = [];
  order.forEach((idx, rank) => {
    blocks.push({ sum: ys[idx]! - rank * gap, count: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]!;
      const a = blocks[blocks.length - 2]!;
      if (a.sum / a.count <= b.sum / b.count) break;
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, count: a.count + b.count });
    }
  });
  const sorted: number[] = [];
  for (const b of blocks) for (let k = 0; k < b.count; k += 1) sorted.push(b.sum / b.count + sorted.length * gap);
  if (n > 0) {
    const room = max - min;
    if ((n - 1) * gap > room) sorted.forEach((_, i) => (sorted[i] = min + i * gap));
    else {
      const shift = sorted[0]! < min ? min - sorted[0]! : sorted[n - 1]! > max ? max - sorted[n - 1]! : 0;
      sorted.forEach((_, i) => (sorted[i] = sorted[i]! + shift));
    }
  }
  const out = new Array<number>(n);
  order.forEach((idx, rank) => (out[idx] = sorted[rank]!));
  return out;
}

/** Tope de cotas de profundidad por figura (U-09): con una caja acotada nunca se alcanza, pero ningún perfil puede pedir un arreglo de millones. */
export const MAX_TICKS = 60;

/**
 * Cotas de profundidad (m) de 0 a `zMax`: el paso más chico de 1, 2, 5, 10, 20, 50, 100, 200… m que deje al menos 22 px entre una y otra y no pase de `MAX_TICKS` cotas.
 * Una caja sin tamaño finito (o una escala nula) da solo la cota 0.
 */
export function ticksFor(zMax: number, pxPerMeter: number): number[] {
  if (!Number.isFinite(zMax) || !(pxPerMeter > 0)) return [0];
  let step = 1;
  for (let decade = 1; ; decade *= 10) {
    const found = [1, 2, 5].map((m) => m * decade).find((s) => s * pxPerMeter >= 22 && zMax / s <= MAX_TICKS - 1);
    if (found !== undefined) {
      step = found;
      break;
    }
    if (decade > 1e15) break;
  }
  const out: number[] = [];
  for (let i = 0; i <= MAX_TICKS - 1 && i * step <= zMax + 1e-9; i += 1) out.push(i * step);
  return out;
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/**
 * Una longitud (m) para un rótulo: con coma decimal y dos cifras bajo 1 000 m; entera y con espacios entre miles hasta 10⁶ m; en notación científica (5,87·10¹¹) desde ahí,
 * para que un bulbo de q_u diminuto quepa en la columna de rótulos (U-09). Sin valor finito, «—».
 */
export function lengthText(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) return meters.toFixed(2).replace('.', ',');
  if (meters < 1e6) return Math.round(meters).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const exp = Math.floor(Math.log10(meters));
  let mantissa = meters / 10 ** exp;
  let e = exp;
  if (Number(mantissa.toFixed(2)) >= 10) {
    mantissa /= 10;
    e += 1;
  }
  return `${mantissa.toFixed(2).replace('.', ',')}·10${[...String(e)].map((d) => SUPERSCRIPT[Number(d)]).join('')}`;
}
