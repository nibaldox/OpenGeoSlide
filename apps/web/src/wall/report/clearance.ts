// Separación de los rótulos de las figuras del PDF (MB-E26.6). Puro: cajas de rótulos y segmentos en mm de página, sin jsPDF.
//
// Regla para las cuatro figuras:
//   - ningún rótulo se superpone a otro;
//   - ningún rótulo queda a menos de 1,5 mm de una punta de flecha, de una cota o del contorno de un diagrama que no sea el
//     suyo;
//   - todo rótulo queda dentro del marco de la figura.
// Las pruebas (`figures.test.ts`) la miden con la métrica real de DejaVu, y el dibujo la usa para colocar los rótulos que se
// habrían pegado a un trazo ajeno.

import type { LabelBox, Mark } from './canvas';

/** Holgura mínima (mm) de un rótulo a la punta de una flecha, a una cota o al contorno de un diagrama que no son suyos. */
export const LABEL_CLEAR_MM = 1.5;
/**
 * Cuánto (mm) se prolonga una flecha horizontal más allá de su cola para la prueba de lectura: un rótulo ajeno en esa línea,
 * junto a la cola, se lee como el rótulo de la flecha (la cota H frente a la cola de P_qh).
 */
export const ARROW_REACH_MM = 8;
/** Holgura (mm) de un rótulo de cota a la prolongación de la cola de una flecha ajena: no se trata de tocarla sino de no parecer suyo. */
export const DIMENSION_LABEL_LINE_CLEAR_MM = 5;
/** Holgura mínima (mm) de un rótulo al cuerpo de una flecha ajena o a una guía ajena: no se tocan. */
export const LABEL_SHAFT_MM = 0.5;

export interface FrameBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Pt = readonly [number, number];

/** Distancia (mm) de un punto a una caja; 0 si está dentro. */
export function boxPointDistance(box: LabelBox, p: Pt): number {
  const dx = Math.max(box.x1 - p[0], 0, p[0] - box.x2);
  const dy = Math.max(box.y1 - p[1], 0, p[1] - box.y2);
  return Math.hypot(dx, dy);
}

/** Distancia mínima (mm) de un segmento a una caja; 0 si lo cruza o lo toca. */
export function boxSegmentDistance(box: LabelBox, a: Pt, b: Pt): number {
  const inside = (p: Pt): boolean => p[0] >= box.x1 && p[0] <= box.x2 && p[1] >= box.y1 && p[1] <= box.y2;
  if (inside(a) || inside(b)) return 0;
  const corners: Pt[] = [
    [box.x1, box.y1],
    [box.x2, box.y1],
    [box.x2, box.y2],
    [box.x1, box.y2],
  ];
  let best = Infinity;
  for (let i = 0; i < 4; i += 1) {
    const c = corners[i] as Pt;
    const d = corners[(i + 1) % 4] as Pt;
    if (segmentsCross(a, b, c, d)) return 0;
    best = Math.min(best, pointSegmentDistance(c, a, b), pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d));
  }
  return best;
}

function pointSegmentDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

/** ¿Se pisan dos cajas? Tocarse por el borde no cuenta; con `gap` > 0 también cuenta quedar más cerca que eso. */
export function boxesOverlap(a: LabelBox, b: LabelBox, gap = 0): boolean {
  return a.x1 < b.x2 + gap && b.x1 < a.x2 + gap && a.y1 < b.y2 + gap && b.y1 < a.y2 + gap;
}

const ownedBy = (mark: Mark, label: LabelBox): boolean => mark.owners?.includes(label.id) === true;

/** Qué le pasa a un rótulo con una marca ajena, o `null` si está bien separado. */
export function markProblem(label: LabelBox, mark: Mark, lineClear: number = LABEL_CLEAR_MM): string | null {
  if (ownedBy(mark, label)) return null;
  const pts = mark.pts;
  const first = pts[0] as Pt;
  const last = pts[pts.length - 1] as Pt;
  if (mark.kind === 'arrow') {
    // Los dos extremos: junto a la cola, un rótulo se lee como el de esa flecha.
    for (const [name, p] of [['la punta', last], ['la cola', first]] as const) {
      const d = boxPointDistance(label, p);
      if (d < LABEL_CLEAR_MM) return `queda a ${d.toFixed(2)} mm de ${name} de una flecha ajena`;
    }
    const d = boxSegmentDistance(label, first, last);
    if (d < LABEL_SHAFT_MM) return `toca el cuerpo de una flecha ajena (${d.toFixed(2)} mm)`;
    // La prolongación de la cola de una flecha horizontal (o poco inclinada): se lee de la cola a lo que sigue, y el rótulo ajeno
    // en su línea parece suyo. Las flechas verticales (N, pesos, q) no se leen así: su rótulo va a un lado, con guía.
    const len = Math.hypot(first[0] - last[0], first[1] - last[1]);
    if (len > 1e-9 && Math.abs(first[0] - last[0]) >= Math.abs(first[1] - last[1])) {
      const far: Pt = [first[0] + ((first[0] - last[0]) / len) * ARROW_REACH_MM, first[1] + ((first[1] - last[1]) / len) * ARROW_REACH_MM];
      const reach = boxSegmentDistance(label, first, far);
      if (reach < lineClear) return `queda en la línea de una flecha ajena, a ${reach.toFixed(2)} mm de la prolongación de su cola`;
    }
    return null;
  }
  const clear = mark.kind === 'guide' ? LABEL_SHAFT_MM : LABEL_CLEAR_MM;
  for (let i = 1; i < pts.length; i += 1) {
    const d = boxSegmentDistance(label, pts[i - 1] as Pt, pts[i] as Pt);
    if (d < clear) return `queda a ${d.toFixed(2)} mm de ${mark.kind === 'dimension' ? 'una cota' : mark.kind === 'contour' ? 'el contorno de un diagrama' : 'una guía'} ajena`;
  }
  return null;
}

/** Todo lo que incumple la regla en una figura: rótulos pisados, pegados a un trazo ajeno o fuera del marco. Vacío si está bien. */
export function labelProblems(labels: readonly LabelBox[], marks: readonly Mark[], frame: FrameBox): string[] {
  const out: string[] = [];
  labels.forEach((a, i) => {
    if (a.x1 < frame.x || a.x2 > frame.x + frame.width || a.y1 < frame.y || a.y2 > frame.y + frame.height) out.push(`«${a.id}» sale del marco de la figura`);
    for (const b of labels.slice(i + 1)) if (boxesOverlap(a, b)) out.push(`«${a.id}» y «${b.id}» se pisan`);
    for (const mark of marks) {
      const problem = markProblem(a, mark);
      if (problem !== null) out.push(`«${a.id}» ${problem}`);
    }
  });
  return out;
}

/**
 * Alturas de una columna de rótulos que no se pisan: cada uno pide la suya (`wanted`, px) y a dos consecutivos los separan al
 * menos `gap` px. Se recorren de arriba abajo y el que queda demasiado cerca del anterior baja; si el último se sale por abajo
 * (`max`), todos suben lo que haga falta sin pasar de `min`. Conserva el orden de entrada.
 */
export function stackRows(wanted: readonly number[], gap: number, min: number, max: number): number[] {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const placed: number[] = [];
  for (const [k, item] of order.entries()) placed.push(k === 0 ? Math.max(item.y, min) : Math.max(item.y, (placed[k - 1] as number) + gap));
  const overflow = (placed[placed.length - 1] ?? 0) - max;
  if (overflow > 0) {
    // Todo el bloque sube lo que se salió, y se vuelve a separar desde arriba para no pasar del mínimo.
    const up = placed.map((y) => y - overflow);
    for (let k = 0; k < up.length; k += 1) up[k] = k === 0 ? Math.max(up[0] as number, min) : Math.max(up[k] as number, (up[k - 1] as number) + gap);
    placed.splice(0, placed.length, ...up);
  }
  const out: number[] = new Array(wanted.length).fill(0);
  order.forEach((item, k) => {
    out[item.i] = placed[k] as number;
  });
  return out;
}
