// Geometría y textos de las juntas para el lienzo, la leyenda, el informe y la ayuda (v0.8, F8.5, F8.10, F8.11 W-B). Lógica pura, sin React ni DOM.
//
// Dos convenciones de ángulo, cada una con su marco (F8.0):
// - El buzamiento de una junta está en el MARCO DEL MODELO: `dip` en [0, 90] y `dip_direction` `right` (baja hacia +x) o `left` (baja hacia −x).
//   La recta de la junta tiene el ángulo β = −dip si `right` y β = +dip si `left` (antihorario desde +x, con y hacia arriba). No depende del
//   sentido del deslizamiento: en el espejo del modelo, `dip_direction` se invierte.
// - La moduladora `anisotropy` está en el MARCO DEL DESLIZAMIENTO (α positiva donde la base baja en el sentido del deslizamiento) y no se
//   refleja con el espejo.
//
// El achurado es un `<pattern>` de líneas con la pendiente del buzamiento; cada familia lleva su propio trazo (continuo, discontinuo, punteado o
// de raya y punto) para que dos familias, o la junta y la roca, se distingan sin depender del color (X42 §7.7).

import type { DipDirection, JointModel, JointSpec, Material, Point, SliceStrength, StrengthReport } from '../engine/types';

/** Un máximo de 4 familias por material (F8.5). */
export const JOINT_FAMILY_MAX = 4;

/** Rótulo de la ley de resistencia de una junta. */
export const JOINT_LAW_LABEL: Readonly<Record<JointModel, string>> = {
  mohr_coulomb: 'Mohr-Coulomb',
  barton_bandis: 'Barton-Bandis',
  shear_normal: 'Curva τ–σ′n',
};

/** Hacia dónde baja la junta, con palabras. */
export const DIP_DIRECTION_LABEL: Readonly<Record<DipDirection, string>> = { right: 'la derecha', left: 'la izquierda' };

/** Número con coma decimal y hasta 6 cifras significativas, para los textos. */
function num(n: number): string {
  return String(Number(n.toPrecision(6))).replace('.', ',');
}

/** Ángulo β de la recta de la junta en el marco del modelo (grados, antihorario desde +x): −dip si baja hacia +x y +dip si baja hacia −x. */
export function jointLineAngle(dip: number, direction: DipDirection): number {
  return direction === 'right' ? -dip : dip;
}

/** Vector unitario en el marco del modelo (y hacia arriba) que baja por la junta: hacia +x si `right`, hacia −x si `left`. */
export function downDipVector(dip: number, direction: DipDirection): [number, number] {
  const r = (dip * Math.PI) / 180;
  const sx = direction === 'right' ? 1 : -1;
  return [sx * Math.cos(r), -Math.sin(r)];
}

/** Trazo de cada familia: continuo, discontinuo, punteado, raya y punto. `period` es el largo del motivo que se repite a lo largo de la línea. */
export interface JointStroke {
  dash: string | null;
  /** Largo del motivo en px (el ancho del `<pattern>`). */
  period: number;
  /** Nombre del trazo, para la leyenda y la ayuda. */
  name: 'continuo' | 'discontinuo' | 'punteado' | 'raya y punto';
}

const STROKES: readonly JointStroke[] = [
  { dash: null, period: 8, name: 'continuo' },
  { dash: '6 4', period: 10, name: 'discontinuo' },
  { dash: '1.5 3.5', period: 5, name: 'punteado' },
  { dash: '7 3 1.5 3', period: 14.5, name: 'raya y punto' },
];

export function jointStroke(family: number): JointStroke {
  return STROKES[((family % STROKES.length) + STROKES.length) % STROKES.length] as JointStroke;
}

/** El trazo de la familia como arreglo de `setLineDash` (vacío si es continuo). */
export function jointDashArray(family: number): number[] {
  const d = jointStroke(family).dash;
  return d ? d.split(' ').map(Number) : [];
}

/** Separación (px) entre las líneas paralelas del achurado. */
export const JOINT_HATCH_SPACING_PX = 10;
/** Grosor (px) de las líneas del achurado. */
export const JOINT_HATCH_WIDTH_PX = 1.25;

/** Una familia de juntas ya resuelta para dibujar y rotular. */
export interface SceneJoint {
  /** Índice de la familia en `joints` del material (0 a 3). */
  family: number;
  dip: number;
  direction: DipDirection;
  a: number;
  b: number;
  model: JointModel;
  /** Ángulo β de la recta en el marco del modelo (grados). */
  angle: number;
  /** Nombre del material (o su id), sin el rótulo del modelo que agrega la leyenda de materiales. */
  materialName: string;
  /** `Familia 1: …`, con el buzamiento, el sentido, la ventana A/B y la ley. */
  label: string;
}

/**
 * Descripción de una familia en una línea, para leerla en voz alta, la leyenda y el informe. La ventana dice cuándo gobierna la junta:
 * con un ángulo δ entre la junta y la base de hasta A gobierna la junta; desde B, la roca; en medio, una mezcla lineal.
 */
export function jointSummary(joint: JointSpec, family: number): string {
  const window = joint.a === joint.b ? `la junta gobierna con δ ≤ ${num(joint.a)}° y la roca con δ > ${num(joint.a)}° (escalón)` : `la junta gobierna con δ ≤ ${num(joint.a)}°, la roca desde δ ≥ ${num(joint.b)}° y entre ambos hay una mezcla lineal`;
  return `Familia ${family + 1}: buzamiento ${num(joint.dip)}° hacia ${DIP_DIRECTION_LABEL[joint.dip_direction]}; ${window}; ley ${JOINT_LAW_LABEL[joint.strength.model]}`;
}

/** Las familias de un material, ya resueltas; vacío sin `joints`. */
export function sceneJoints(material: Pick<Material, 'joints'> & Partial<Pick<Material, 'id' | 'name'>>): SceneJoint[] {
  const list = material.joints ?? [];
  return list.map((j, family) => ({
    family,
    dip: j.dip,
    direction: j.dip_direction,
    a: j.a,
    b: j.b,
    model: j.strength.model,
    angle: jointLineAngle(j.dip, j.dip_direction),
    materialName: material.name || material.id || '',
    label: jointSummary(j, family),
  }));
}

/** Texto de una entrada de la leyenda: `Juntas de <material>, familia 1: 35° hacia la derecha (A 10°, B 20°)`. */
export function jointLegendLabel(materialName: string, j: SceneJoint): string {
  const window = j.a === j.b ? `escalón en ${num(j.a)}°` : `A ${num(j.a)}°, B ${num(j.b)}°`;
  return `Juntas de ${materialName}, familia ${j.family + 1}: ${num(j.dip)}° hacia ${DIP_DIRECTION_LABEL[j.direction]} (${window})`;
}

/** Párrafo para la descripción accesible del lienzo: una línea por material con juntas. Cadena vacía si ninguno tiene. */
export function jointsDescription(materials: readonly Pick<Material, 'id' | 'name' | 'joints'>[]): string {
  const parts: string[] = [];
  for (const m of materials) {
    const list = sceneJoints(m);
    if (list.length === 0) continue;
    parts.push(`El material ${m.name || m.id} tiene ${list.length} ${list.length === 1 ? 'familia de juntas' : 'familias de juntas'}, dibujadas como achurado: ${list.map((j) => j.label).join('. ')}.`);
  }
  return parts.join(' ');
}

// ---------------------------------------------------------------------------------------------------------------
// Achurado del Canvas 2D y flecha del rumbo
// ---------------------------------------------------------------------------------------------------------------

/**
 * Líneas del achurado de una región en pantalla: segmentos paralelos de la dirección de la junta, separados `spacing` px, que cubren la caja
 * de la región. El que dibuja los recorta con la región (`clip`). `angle` es β en el marco del modelo; en pantalla la y crece hacia abajo.
 */
export function hatchSegments(box: { minX: number; minY: number; maxX: number; maxY: number }, angle: number, spacing: number = JOINT_HATCH_SPACING_PX): [number, number, number, number][] {
  const r = (angle * Math.PI) / 180;
  const ux = Math.cos(r);
  const uy = -Math.sin(r); // dirección de la junta en pantalla
  const nx = -uy;
  const ny = ux; // normal en pantalla
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const half = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2 + spacing;
  const out: [number, number, number, number][] = [];
  const steps = Math.ceil(half / spacing);
  for (let k = -steps; k <= steps; k += 1) {
    const ox = cx + nx * k * spacing;
    const oy = cy + ny * k * spacing;
    out.push([ox - ux * half, oy - uy * half, ox + ux * half, oy + uy * half]);
  }
  return out;
}

/**
 * Un punto dentro del polígono, lejos de sus bordes: el medio del tramo más largo de la recta horizontal que pasa por el centroide. Sirve para
 * colocar la flecha del rumbo; con un polígono degenerado devuelve el promedio de los vértices.
 */
export function interiorPoint(polygon: readonly Point[]): Point {
  const n = polygon.length;
  if (n === 0) return [0, 0];
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i += 1) {
    const [x0, y0] = polygon[i] as Point;
    const [x1, y1] = polygon[(i + 1) % n] as Point;
    const cross = x0 * y1 - x1 * y0;
    area2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  const mean: Point = [polygon.reduce((s, p) => s + p[0], 0) / n, polygon.reduce((s, p) => s + p[1], 0) / n];
  if (Math.abs(area2) < 1e-12) return mean;
  const y = cy / (3 * area2);
  const xs: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const [x0, y0] = polygon[i] as Point;
    const [x1, y1] = polygon[(i + 1) % n] as Point;
    if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
  }
  xs.sort((a, b) => a - b);
  let best: Point | null = null;
  let bestLen = 0;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const len = (xs[i + 1] as number) - (xs[i] as number);
    if (len > bestLen) {
      bestLen = len;
      best = [((xs[i] as number) + (xs[i + 1] as number)) / 2, y];
    }
  }
  return best ?? mean;
}

/** Flecha del rumbo en pantalla: cola, punta y los dos extremos de la cabeza. Baja por la junta, en el sentido de `dip_direction`. */
export interface JointArrow {
  tail: [number, number];
  tip: [number, number];
  head: [[number, number], [number, number]];
}

/** Separación horizontal (px) entre las flechas de las familias de una región: no se cruzan ni se tapan. */
export const JOINT_ARROW_GAP_PX = 44;

/** Origen de la flecha de la familia `k` de `n`: sobre el punto interior de la región, repartidas en horizontal y centradas. */
export function jointArrowOrigin(center: [number, number], k: number, n: number): [number, number] {
  return [center[0] + (k - (n - 1) / 2) * JOINT_ARROW_GAP_PX, center[1]];
}

/** Dónde va el número de la familia: sobre la flecha, para saber a cuál familia de la leyenda corresponde. */
export function jointArrowLabelPos(origin: [number, number]): [number, number] {
  return [origin[0], origin[1] - 16];
}

/**
 * Flecha corta de `length` px que sale de `origin` (pantalla) y apunta hacia donde baja la junta. `dip` 0 da una flecha horizontal en el sentido
 * de `dip_direction`; `dip` 90, una flecha vertical hacia abajo.
 */
export function jointArrow(origin: [number, number], dip: number, direction: DipDirection, length = 26, headLength = 7): JointArrow {
  const [dx, dyModel] = downDipVector(dip, direction);
  const ux = dx;
  const uy = -dyModel; // la y de pantalla crece hacia abajo
  const tail: [number, number] = [origin[0] - (ux * length) / 2, origin[1] - (uy * length) / 2];
  const tip: [number, number] = [origin[0] + (ux * length) / 2, origin[1] + (uy * length) / 2];
  const wing = headLength * 0.5;
  const bx = tip[0] - ux * headLength;
  const by = tip[1] - uy * headLength;
  return { tail, tip, head: [[bx - uy * wing, by + ux * wing], [bx + uy * wing, by - ux * wing]] };
}

// ---------------------------------------------------------------------------------------------------------------
// Bases gobernadas por una junta (F8.10)
// ---------------------------------------------------------------------------------------------------------------

/**
 * ¿La entrada de `strength.slices` es de una ley que entra al lazo de σ′n además de Hoek-Brown (Barton-Bandis, curva τ–σ′n o junta, F8.8)? Con
 * alguna, el lazo ya no es «de Hoek-Brown» y el informe y el CSV lo rotulan como el lazo de resistencia no lineal. Un `switch`, como pide
 * `materialModels.test.ts`: la lista de modelos vive solo en `materialModels.ts`.
 */
export function isNewLoopLaw(law: SliceStrength['law']): boolean {
  switch (law) {
    case 'barton_bandis':
    case 'shear_normal':
    case 'joint':
      return true;
    default:
      return false;
  }
}

/** ¿La entrada es de una capacidad de v0.8 (F8.10)? Las leyes nuevas, la moduladora, o el `factor` de la moduladora en SHANSEP. */
export function isM1StrengthEntry(s: SliceStrength): boolean {
  switch (s.law) {
    case 'anisotropy':
      return true;
    case 'shansep':
      return s.factor !== undefined;
    default:
      return isNewLoopLaw(s.law);
  }
}

/** Una dovela cuya base gobierna una junta (`law: "joint"`, t < 1). */
export interface GovernedBase {
  /** Índice en `MethodReport.slices`. */
  index: number;
  /** Índice de la familia en `joints` del material de la dovela. */
  family: number;
  /** Peso t de la roca, en [0, 1). */
  rockFraction: number;
}

/** Las dovelas cuya base gobierna una junta, en orden de índice. Una entrada con t ≥ 1 no cuenta: la base es la de la roca. */
export function governedBases(strength: Pick<StrengthReport, 'slices'> | null | undefined): GovernedBase[] {
  const out: GovernedBase[] = [];
  for (const s of strength?.slices ?? []) {
    if (s.law === 'joint' && s.rock_fraction < 1) out.push({ index: s.index, family: s.joint, rockFraction: s.rock_fraction });
  }
  return out.sort((a, b) => a.index - b.index);
}

/**
 * Marcas de una base gobernada en pantalla: el segmento de la base y una marca perpendicular en su punto medio, hacia afuera de la masa
 * (hacia abajo del trazo). Con el trazo discontinuo sobre la superficie, la base gobernada se ve sin depender del color.
 */
export function governedBaseShape(
  slice: { x_left: number; x_right: number; y_base_left: number; y_base_right: number },
  project: (x: number, y: number) => [number, number],
  tick = 7,
): { from: [number, number]; to: [number, number]; tickFrom: [number, number]; tickTo: [number, number] } {
  const from = project(slice.x_left, slice.y_base_left);
  const to = project(slice.x_right, slice.y_base_right);
  const mx = (from[0] + to[0]) / 2;
  const my = (from[1] + to[1]) / 2;
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  // Normal en pantalla que apunta hacia abajo (fuera de la masa, que está sobre la base).
  let nx = -(to[1] - from[1]) / len;
  let ny = (to[0] - from[0]) / len;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { from, to, tickFrom: [mx, my], tickTo: [mx + nx * tick, my + ny * tick] };
}
