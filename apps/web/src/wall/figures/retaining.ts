// Geometría pura de la figura del muro en voladizo (WC, Parte 2): muro a escala, relleno, terreno del frente, plano del
// talón, punto O, pesos con sus brazos (MV-1) y posiciones de las fuerzas de un caso. Sin DOM ni React: el `.tsx` solo
// pinta lo que sale de aquí.
//
// Convenciones (las del contrato P2.3): origen `O` en la arista inferior de la puntera; `x` hacia el terreno retenido
// (la puntera a la izquierda, `x < 0` es el frente); `y` hacia arriba, en metros. La base ocupa `y` de 0 a `e` (espesor
// de la losa), el vástago de `e` a `H = h_v + e`, la llave de `−d_k` a 0 (bajo la losa). `B = puntera + t + talón`.
// La escala se declara sobre el papel a 96 px por pulgada (como en WA).

import { scaleFor, type ScaleChoice } from './draw';

export type WeightPart = 'stem' | 'base' | 'key' | 'soil_over_heel';

export interface RetainingKey {
  /** Profundidad bajo la losa `d_k` (m). */
  depth: number;
  /** Ancho `w_k` (m). */
  width: number;
  /** Distancia `offset` desde la arista de la puntera, `O` (m). */
  offset: number;
}

/** Fuerzas de un caso (kN/m): `P_Ah`, `P_Av` y el resto del bloque `cases` del informe, sin renombrar. */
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
  /** Recubrimiento `front_cover` (m): altura de la superficie del terreno del frente sobre `O` (arista de la base). */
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
 * El orden de salida es el del informe (`stem`, `base`, `key`, `soil_over_heel`).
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
    let cx: number;
    let cy: number;
    if (part === 'stem') {
      arm = input.toe + t / 2;
      cx = arm;
      cy = (e + H) / 2;
    } else if (part === 'base') {
      arm = B / 2;
      cx = arm;
      cy = e / 2;
    } else if (part === 'key') {
      if (!input.key) throw new RangeError('weightArms: hay peso de llave sin llave');
      arm = input.key.offset + input.key.width / 2;
      cx = arm;
      cy = -input.key.depth / 2;
    } else {
      arm = input.toe + t + input.heel / 2;
      cx = arm;
      cy = (e + H) / 2;
    }
    out.push({ part, weight, arm, cx, cy, moment: weight * arm });
  }
  return out;
}

/** Suma de los momentos de los pesos respecto de `O` (kN·m/m): debe ser `resisting_moment_of_weights`. */
export function momentOfWeights(input: RetainingFigureInput): number {
  return weightArms(input).reduce((sum, row) => sum + row.moment, 0);
}

// Márgenes en px alrededor del dibujo: cotas a la izquierda, rótulos de fuerzas a la derecha y arriba, cota de B abajo.
const LEFT_PX = 56;
const RIGHT_PX = 230;
const TOP_PX = 34;
const BOTTOM_PX = 62;
/** Terreno del frente y relleno dibujados hasta esta distancia de la figura (m, mínimo). */
const MIN_EXTENT_M = 0.8;
/** Altura extra sobre el plano del terreno, para las flechas de la sobrecarga (m). */
const TOP_EXTRA_M = 0.3;
/** Profundidad extra bajo la base, para la cota de B (m). */
const BOTTOM_EXTRA_M = 0.9;

export interface RetainingGeometry {
  /** `B` y `H` (m), como en el informe. */
  b: number;
  h: number;
  /** Profundidad del pasivo (m) y si hay pasivo (`D_p > 0`). */
  passiveDepth: number;
  hasPassive: boolean;
  /** Caja de la figura en metros: `x` de `x0` a `x1`, `y` de `y0` a `y1`. */
  box: Rect;
  scale: ScaleChoice;
  /** Mapeo de metros a px (SVG): `x` y `y` (y crece hacia abajo en pantalla). */
  px: (x: number) => number;
  py: (y: number) => number;
  /** Svg completo (px). */
  widthPx: number;
  heightPx: number;
  /** Zonas de suelo (relleno y terreno del frente), en orden de pintado. */
  soils: Rect[];
  /** Losa, vástago y llave (concreto). */
  slab: Rect;
  stem: Rect;
  key: Rect | null;
  /** Terreno del frente (su superficie) y del relleno. */
  frontGround: Seg[];
  backfillTop: Seg;
  /** Plano vertical por el extremo del talón (`x = B`, de 0 a `H`). */
  plane: Seg;
  /** Pesos con su centro y brazo. */
  weights: WeightArm[];
  /** Punto de aplicación de `P_A` (plano del talón, a `H/3`) y de `P_q` (a `H/2`). */
  activeAt: { x: number; y: number };
  surchargeAt: { x: number; y: number };
  /** Pasivo: su profundidad (`top` = superficie del frente, `bottom` = fondo de la zona), `y` de la resultante y `x`. */
  passive: { top: number; bottom: number; y: number; x: number } | null;
  /** Reacción `N`: punto de la base (su posición no la informa el informe; se dibuja en el centro). */
  normalAt: { x: number; y: number };
  /** Sobrecarga: `q` (kPa) y las x de sus flechas, sobre el terreno del relleno. */
  surchargeArrows: number[];
  /** Ángulo de la fuerza activa desde la horizontal (rad): `atan(P_Av/P_Ah)`, `δ_a` en Coulomb. */
  activeAngle: number;
  surchargeAngle: number;
}

/**
 * Geometría de la figura del muro en voladizo a escala declarada, en metros, con su caja y las posiciones de las
 * fuerzas. `maxWidthPx` y `maxHeightPx` son el área disponible: la escala es la mayor normalizada que cabe.
 */
export function retainingGeometry(input: RetainingFigureInput, maxWidthPx: number, maxHeightPx: number): RetainingGeometry {
  const B = baseWidth(input);
  const H = totalHeight(input);
  const e = input.baseThickness;
  const t = input.stemThickness;
  const fc = input.frontCover;
  const dk = input.key ? input.key.depth : 0;
  const front = Math.max(MIN_EXTENT_M, 0.3 * H);
  const ret = Math.max(MIN_EXTENT_M, 0.3 * H);
  const box: Rect = { x0: -front, x1: B + ret, y0: -(Math.max(dk, 0) + BOTTOM_EXTRA_M), y1: H + TOP_EXTRA_M };
  const scale = scaleFor(
    box.x1 - box.x0,
    box.y1 - box.y0,
    Math.max(1, maxWidthPx - LEFT_PX - RIGHT_PX),
    Math.max(1, maxHeightPx - TOP_PX - BOTTOM_PX),
  );
  const k = scale.pxPerMeter;
  const px = (x: number): number => LEFT_PX + (x - box.x0) * k;
  const py = (y: number): number => TOP_PX + (box.y1 - y) * k;

  const soils: Rect[] = [{ x0: box.x0, x1: box.x1, y0: box.y0, y1: 0 }];
  if (fc > 0) soils.push({ x0: box.x0, x1: 0, y0: 0, y1: fc });
  if (fc > e) soils.push({ x0: 0, x1: input.toe, y0: e, y1: fc });
  if (input.heel > 0) soils.push({ x0: input.toe + t, x1: B, y0: e, y1: H });
  soils.push({ x0: B, x1: box.x1, y0: 0, y1: H });

  const key = input.key ? { x0: input.key.offset, x1: input.key.offset + input.key.width, y0: -input.key.depth, y1: 0 } : null;
  const frontGround: Seg[] = [{ from: { x: box.x0, y: fc }, to: { x: 0, y: fc } }];
  if (fc > e) frontGround.push({ from: { x: 0, y: fc }, to: { x: input.toe, y: fc } });

  const hasPassive = input.passiveDepth > 0;
  // La cara de la llave (o la de la puntera si no hay llave) es donde actúa el pasivo.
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
    widthPx: Math.ceil(scale.widthPx + LEFT_PX + RIGHT_PX),
    heightPx: Math.ceil(scale.heightPx + TOP_PX + BOTTOM_PX),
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
