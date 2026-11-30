// Geometría pura de las figuras del muro berlinés (WA). Sin DOM ni React: los `.tsx` solo pintan lo que sale de aquí.
//
// Convenciones de las figuras (las de docs/muro-anclado.md, sin cambios):
// - profundidad `z` en metros, positiva hacia abajo desde el coronamiento;
// - presiones `p` en kPa;
// - sección: `x` en metros, positiva hacia el terreno retenido (detrás del muro); el muro ocupa `x` de `−b` a `0`, su
//   cara trasera está en `x = 0` (de ahí salen los anclajes y `L_f`, medidos desde la cara, como en MB-11 y MB-13);
//   el terreno retenido está a la derecha (`x > 0`) y la excavación a la izquierda (`x < −b`), con el fondo en `z = H`;
// - el plano crítico (MB-10) sale del punto `(0, H)` y sube hacia el terreno con pendiente `−tan α` en coordenadas de
//   profundidad (`z` crece hacia abajo): es lo mismo que subir `tan α` por metro horizontal.
//
// Las escalas se declaran sobre el papel a 96 px por pulgada (1 pulgada = 0,0254 m): a escala 1:N, un metro real mide
// `96 / (0,0254·N)` px en pantalla a 100 %, así que la figura a escala se pinta con ese tamaño exacto.

export const DPI = 96;
export const INCH_M = 0.0254;
/** Denominadores de escala normalizados, de mayor a menor detalle. */
export const SCALE_DENOMINATORS: readonly number[] = [50, 100, 200, 250, 500];
/** Longitudes redondas, en metros, para la barra de escala. */
export const BAR_LENGTHS_M: readonly number[] = [0.5, 1, 2, 5, 10, 20, 50, 100];
/** Fracción máxima del ancho de la figura que puede ocupar la barra. */
export const BAR_MAX_SHARE = 0.3;
/** Terreno excavado a la izquierda del muro: el fondo se dibuja hasta `FLOOR_EXTENT·H` del muro. */
export const FLOOR_EXTENT = 0.5;

const DEG = Math.PI / 180;

export interface Pt {
  /** Presión en kPa (horizontal, positiva hacia el terreno). */
  p: number;
  /** Profundidad en m (vertical, positiva hacia abajo). */
  z: number;
}

export interface XZ {
  /** Distancia horizontal al muro en m (positiva hacia el terreno retenido). */
  x: number;
  /** Profundidad en m (positiva hacia abajo). */
  z: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Diagrama aparente de presiones (MB-4, MB-5, MB-6)
// ---------------------------------------------------------------------------------------------------------------------

export interface PressureDiagramInput {
  /** Altura de la excavación `H` (m). */
  h: number;
  /** Profundidad del anclaje superior `z₁` (m). */
  z1: number;
  /** Profundidad del anclaje inferior `z₂` (m). */
  z2: number;
  /** Quiebre superior `z_a = 2H₁/3` (m). */
  za: number;
  /** Quiebre inferior `z_b = H − 2H₃/3` (m). */
  zb: number;
  /** Presión máxima del suelo `p_e` (kPa), MB-3. */
  pe: number;
  /** Presión de la sobrecarga `p_s` (kPa), MB-5. */
  ps: number;
  /** Cargas tributarias `[T_H1, T_H2]` (kN/m), MB-6. */
  th: [number, number];
  /** Reacción bajo el fondo `R` (kN/m), MB-6. */
  reaction: number;
}

export interface PressureLoad {
  symbol: 'T_H1' | 'T_H2' | 'R';
  /** Profundidad de la carga (m): `z₁`, `z₂` y el fondo `H`. */
  z: number;
  /** Magnitud (kN/m). */
  value: number;
}

export interface PressureDiagramGeometry {
  /** Trapecio del suelo, sin sobrecarga: `(0,0)`, `(p_e, z_a)`, `(p_e, z_b)`, `(0, H)`. */
  soil: Pt[];
  /** Franja de la sobrecarga, constante en toda la altura: `(0,0)`, `(p_s,0)`, `(p_s,H)`, `(0,H)`. */
  surcharge: Pt[];
  /** Diagrama total del contrato (MB-4 + MB-5), con los cuatro puntos del informe. */
  total: Pt[];
  /** Cota `2H₁/3`: de `z = 0` a `z = z_a`. */
  topRamp: { value: number; z0: number; z1: number };
  /** Cota `2H₃/3`: de `z = z_b` a `z = H`. */
  bottomRamp: { value: number; z0: number; z1: number };
  /** Etiqueta de `p_e` (en la meseta) y de `p_s` (en el coronamiento). */
  pressureMarks: { symbol: 'p_e' | 'p_s'; value: number; p: number; z: number }[];
  /** Flechas de las cargas: sobre el muro, a la profundidad de cada carga. */
  loads: PressureLoad[];
  /** Área del diagrama total, `∫₀ᴴ p dz` (kN/m). Debe coincidir con `T_H1 + T_H2 + R` (O5). */
  area: number;
  /** Límites del diagrama (kPa, m) para dibujarlo: `p` de 0 a `p_máx`, `z` de 0 a `H`. */
  box: { p0: number; p1: number; z0: number; z1: number };
}

/** Área de una poligonal `(p, z)` integrada en `z`: la regla del trapecio es exacta para tramos lineales. */
export function polylineArea(points: readonly Pt[]): number {
  let area = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    area += ((a.p + b.p) / 2) * (b.z - a.z);
  }
  return area;
}

/** Geometría del diagrama aparente de presiones con sus cargas, en metros y kPa. */
export function pressureDiagram(input: PressureDiagramInput): PressureDiagramGeometry {
  const { h, z1, z2, za, zb, pe, ps, th, reaction } = input;
  const soil: Pt[] = [
    { p: 0, z: 0 },
    { p: pe, z: za },
    { p: pe, z: zb },
    { p: 0, z: h },
  ];
  const surcharge: Pt[] = [
    { p: 0, z: 0 },
    { p: ps, z: 0 },
    { p: ps, z: h },
    { p: 0, z: h },
  ];
  const total: Pt[] = [
    { p: ps, z: 0 },
    { p: pe + ps, z: za },
    { p: pe + ps, z: zb },
    { p: ps, z: h },
  ];
  return {
    soil,
    surcharge,
    total,
    topRamp: { value: za, z0: 0, z1: za },
    bottomRamp: { value: h - zb, z0: zb, z1: h },
    pressureMarks: [
      { symbol: 'p_e', value: pe, p: pe + ps, z: (za + zb) / 2 },
      { symbol: 'p_s', value: ps, p: ps, z: 0 },
    ],
    loads: [
      { symbol: 'T_H1', z: z1, value: th[0] },
      { symbol: 'T_H2', z: z2, value: th[1] },
      { symbol: 'R', z: h, value: reaction },
    ],
    area: polylineArea(total),
    box: { p0: 0, p1: pe + ps, z0: 0, z1: h },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Sección: muro, fondo, plano crítico, paralela, anclajes (MB-10 a MB-13)
// ---------------------------------------------------------------------------------------------------------------------

export interface SectionRow {
  /** Profundidad del anclaje `z` (m). */
  depth: number;
  /** Inclinación del anclaje bajo la horizontal `θ` (grados). */
  inclination: number;
  /** Tramo libre `L_f` (m), medido desde la cara del muro. */
  unbonded: number;
  /** Bulbo `L_b` (m). */
  bond: number;
}

export interface SectionInput {
  /** Altura de la excavación `H` (m). */
  h: number;
  /** Empotramiento de las pilas `D` (m), el adoptado para dibujar el muro. */
  embedment: number;
  /** Una fila por anclaje, en el orden del documento. */
  rows: SectionRow[];
  /** Ángulo del plano crítico `α` (grados), MB-10. */
  criticalAngle: number;
  /** Margen normal al plano `χ` (m), MB-12. */
  margin: number;
  /** Diámetro de la perforación `b` (m). */
  shaftDiameter: number;
}

export interface AnchorFigure {
  /** Profundidad `z` de la fila (m). */
  depth: number;
  /** Inclinación `θ` (grados). */
  inclination: number;
  /** Punto de partida del anclaje: la cara del muro a la profundidad de la fila. */
  origin: XZ;
  /** Final del tramo libre: `L = L_f`. */
  freeEnd: XZ;
  /** Punta del bulbo: `L = L_f + L_b`. */
  tip: XZ;
  /** Cruce del anclaje con el plano crítico. */
  crossing: XZ;
  /** Longitud del anclaje hasta el cruce (MB-11), `L_cr`. */
  crossingLength: number;
  /** Tramo libre `L_f` y bulbo `L_b`, con su longitud. */
  unbonded: number;
  bond: number;
  /** Puntos del anclaje a `L` (m): `x = L·cos θ`, `z = z + L·sin θ`. */
  at(length: number): XZ;
}

export interface SectionGeometry {
  /** Altura `H` y empotramiento `D` (m), tal como entraron. */
  h: number;
  embedment: number;
  /** Muro: de `z = 0` a `z = H + D`, entre `x = −b` y `x = 0`. */
  wall: { x0: number; x1: number; z0: number; z1: number };
  /** Fondo de la excavación: `z = H`, de la izquierda del muro al borde izquierdo de la caja. */
  floor: { from: XZ; to: XZ };
  /** Terreno natural: `z = 0`, desde el muro hasta el borde derecho de la caja. */
  ground: { from: XZ; to: XZ };
  /** Plano crítico desde `(0, H)` hasta el terreno (`z = 0`). */
  criticalPlane: { from: XZ; to: XZ; angle: number };
  /** Paralela al plano crítico a `margin` (normal), desde el terreno hasta el fondo. */
  parallel: { from: XZ; to: XZ; distance: number };
  anchors: AnchorFigure[];
  /** Caja que contiene todo: `x` de `x0` a `x1`, `z` de `z0` a `z1` (m). */
  box: { x0: number; x1: number; z0: number; z1: number };
}

function anchorFigure(row: SectionRow, h: number, criticalAngle: number): AnchorFigure {
  const alpha = criticalAngle * DEG;
  const theta = row.inclination * DEG;
  const z = row.depth;
  const at = (length: number): XZ => ({ x: length * Math.cos(theta), z: z + length * Math.sin(theta) });
  // MB-11: largo desde la cara hasta el plano, a lo largo del anclaje.
  const crossingLength = ((h - z) * Math.cos(alpha)) / Math.sin(alpha + theta);
  return {
    depth: z,
    inclination: row.inclination,
    origin: { x: 0, z },
    freeEnd: at(row.unbonded),
    tip: at(row.unbonded + row.bond),
    crossing: at(crossingLength),
    crossingLength,
    unbonded: row.unbonded,
    bond: row.bond,
    at,
  };
}

/** Geometría de la sección del muro con su plano crítico, la paralela, los anclajes y la caja que los contiene. */
export function section(input: SectionInput): SectionGeometry {
  const { h, embedment, rows, criticalAngle, margin, shaftDiameter: b } = input;
  const alpha = criticalAngle * DEG;
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);
  const anchors = rows.map((row) => anchorFigure(row, h, criticalAngle));

  // Plano crítico: (t·cos α, H − t·sin α). Llega al terreno en t = H / sin α.
  const planeTop: XZ = { x: (h * cosA) / sinA, z: 0 };
  // Paralela a `margin` del plano, al lado del terreno: x·sin α + (z − H)·cos α = χ.
  const parallelAt = (z: number): number => (margin + (h - z) * cosA) / sinA;
  const parallelTop: XZ = { x: parallelAt(0), z: 0 };
  const parallelBottom: XZ = { x: parallelAt(h), z: h };

  const wallBottom = h + embedment;
  const floorLeft = -b - FLOOR_EXTENT * h;
  const x1 = Math.max(0, planeTop.x, parallelTop.x, ...anchors.map((a) => a.tip.x));
  const z1 = Math.max(wallBottom, ...anchors.map((a) => a.tip.z));

  return {
    h,
    embedment,
    wall: { x0: -b, x1: 0, z0: 0, z1: wallBottom },
    floor: { from: { x: floorLeft, z: h }, to: { x: -b, z: h } },
    ground: { from: { x: 0, z: 0 }, to: { x: x1, z: 0 } },
    criticalPlane: { from: { x: 0, z: h }, to: planeTop, angle: criticalAngle },
    parallel: { from: parallelTop, to: parallelBottom, distance: margin },
    anchors,
    box: { x0: floorLeft, x1, z0: 0, z1 },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Escala y barra
// ---------------------------------------------------------------------------------------------------------------------

export interface ScaleChoice {
  /** Denominador N de la escala 1:N. */
  denominator: number;
  /** `false` si ni 1:500 cabe: la figura se dibuja a 1:500 y se corta. */
  fits: boolean;
  /** Píxeles (a 100 %) por metro real a esta escala. */
  pxPerMeter: number;
  /** Tamaño de la caja a esta escala (px). */
  widthPx: number;
  heightPx: number;
  /** Barra de escala: longitud redonda en metros y su longitud en px. */
  bar: { meters: number; px: number };
}

/** Píxeles por metro real a escala 1:N, con 96 px por pulgada. */
export function pxPerMeterAt(denominator: number): number {
  return DPI / (INCH_M * denominator);
}

function barFor(pxPerMeter: number, widthPx: number): { meters: number; px: number } {
  const limit = widthPx * BAR_MAX_SHARE;
  let best = BAR_LENGTHS_M[0];
  for (const meters of BAR_LENGTHS_M) {
    if (meters * pxPerMeter <= limit) best = meters;
  }
  return { meters: best, px: best * pxPerMeter };
}

/**
 * Escala normalizada más cercana que haga caber la caja (la mayor escala que cabe). La caja y el área disponible se dan
 * en metros y píxeles. Si ni 1:500 cabe, devuelve 1:500 con `fits: false`.
 */
export function scaleFor(
  boxWidthM: number,
  boxHeightM: number,
  pxWidth: number,
  pxHeight: number,
  denominators: readonly number[] = SCALE_DENOMINATORS,
): ScaleChoice {
  for (const name of [boxWidthM, boxHeightM, pxWidth, pxHeight]) {
    if (!Number.isFinite(name) || name <= 0) throw new RangeError('scaleFor: las medidas deben ser finitas y mayores que 0');
  }
  let chosen = denominators[denominators.length - 1];
  let fits = false;
  for (const denominator of denominators) {
    const k = pxPerMeterAt(denominator);
    if (boxWidthM * k <= pxWidth && boxHeightM * k <= pxHeight) {
      chosen = denominator;
      fits = true;
      break;
    }
  }
  return { ...scaleAt(chosen, boxWidthM, boxHeightM), fits };
}

/** La escala 1:`denominator` aplicada a una caja de `boxWidthM` × `boxHeightM` m (MB-P2E2: el berlinés fija la escala de las dos figuras). */
export function scaleAt(denominator: number, boxWidthM: number, boxHeightM: number): ScaleChoice {
  const pxPerMeter = pxPerMeterAt(denominator);
  const widthPx = boxWidthM * pxPerMeter;
  return {
    denominator,
    fits: true,
    pxPerMeter,
    widthPx,
    heightPx: boxHeightM * pxPerMeter,
    bar: barFor(pxPerMeter, widthPx),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Utilidades de presentación (sin DOM)
// ---------------------------------------------------------------------------------------------------------------------

/** Número con coma decimal y `decimals` cifras. No finito → «—». */
export function formatDecimal(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(decimals).replace('.', ',');
}

/** Transformación lineal de un dominio a un rango (`a → c`, `b → d`). */
export function linearMap(domain: [number, number], range: [number, number]): (value: number) => number {
  const [a, b] = domain;
  const [c, d] = range;
  const span = b - a;
  if (span === 0) return () => (c + d) / 2;
  return (value) => c + ((value - a) * (d - c)) / span;
}
