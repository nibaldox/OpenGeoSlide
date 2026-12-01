// Geometría pura de la figura de la tablestaca en voladizo (WC, Parte 2, ítem 3(a)): sección del pilote con el terreno
// retenido y la excavación, el diagrama de presiones netas con sus seis puntos acotados (kPa), el nivel del agua, las
// cotas L₃, L₄ y L₅, la ficha D y la profundidad del momento máximo con su valor. Sin DOM ni React.
//
// Convenciones (P2.4): profundidad `z` en m desde el coronamiento (positiva hacia abajo); presión neta `p` en kPa,
// positiva hacia la excavación. Los seis puntos del oráculo: (0, 0), (L₁, σ′₁), (L₁+L₂, σ′₂), (H+L₃, 0),
// (H+D−L₅, p₅), (H+D, σ′₄). Con ellos, L₃ = z₄ − z₃, L₄ = z₆ − z₄ y L₅ = z₆ − z₅ (diferencias de profundidad).

import { scaleFor, type ScaleChoice } from './draw';

export type SixPoints = [[number, number], [number, number], [number, number], [number, number], [number, number], [number, number]];

export interface SheetPileFigureInput {
  /** Altura retenida `H` (m), la del coronamiento a la excavación. */
  retainedHeight: number;
  /** Profundidad del agua `L₁` (m) con agua; `null` sin agua. */
  waterDepth: number | null;
  /** Los seis puntos del diagrama `[z, p]` (m, kPa), en el orden del informe. */
  diagram: SixPoints;
  /** Ficha adoptada `D` (m), la que se informa como `embedment_adopted`. */
  embedmentAdopted: number;
  /** `L₃`, `L₄` y `L₅` del informe (m). */
  l3: number;
  l4: number;
  l5: number;
  /** `M_máx` (kN·m/m) y su profundidad desde el coronamiento (m). */
  maxMoment: number;
  maxMomentDepth: number;
}

export interface SheetPilePoint {
  /** Índice 1 a 6 del punto. */
  index: number;
  z: number;
  p: number;
  /** Este punto repite el anterior (sin agua, los puntos 2 y 3 coinciden): no se rotula otra vez. */
  duplicate: boolean;
}

export interface SheetPileDimension {
  /** Cota vertical: de `from` a `to` (m, desde el coronamiento). */
  from: number;
  to: number;
  value: number;
}

/** Márgenes del dibujo en px: arriba (coronamiento) y abajo (fondo y barra de escala). */
export const SHEET_TOP = 34;
export const SHEET_BOTTOM = 34;
/** Distancia del borde inferior a la barra de 1 m. */
export const SHEET_BAR_GAP = 12;

export interface SheetPileFrame {
  /** Escala vertical: la mayor 1:N que cabe en maxHeightPx. */
  scale: ScaleChoice;
  /** Píxeles por metro a esa escala. */
  k: number;
  /** Alto del SVG (px, entero): nunca pasa de maxHeightPx. */
  height: number;
  /** Altura en px del fondo de la caja (zMax). */
  bottomY: number;
  /** Altura en px de la barra de 1 m. */
  barY: number;
}

/** Marco vertical del dibujo: la escala y el alto, con las mismas constantes que pinta el componente. */
export function sheetPileFrame(zMax: number, maxHeightPx: number): SheetPileFrame {
  if (!(zMax > 0)) throw new RangeError('sheetPileFrame: la profundidad máxima debe ser mayor que 0');
  const scale = scaleFor(1e-3, zMax, 1e9, Math.max(1, maxHeightPx - SHEET_TOP - SHEET_BOTTOM));
  const k = scale.pxPerMeter;
  const bottomY = SHEET_TOP + zMax * k;
  const height = Math.ceil(bottomY + SHEET_BOTTOM);
  return { scale, k, height, bottomY, barY: height - SHEET_BAR_GAP };
}

export interface SheetPileGeometry {
  /** Puntos del diagrama, numerados. */
  points: SheetPilePoint[];
  /** Cotas: `L₃` (z₃ a z₄), `L₄` (z₄ a z₆), `L₅` (z₅ a z₆) y la ficha `D` (H a z₆). */
  l3: SheetPileDimension;
  l4: SheetPileDimension;
  l5: SheetPileDimension;
  embedment: SheetPileDimension;
  /** Excavación `H`, nivel del agua `L₁` (o `null`), punta de la tablestaca `z₆`. */
  excavation: number;
  waterLevel: number | null;
  toe: number;
  /** Momento máximo: profundidad y valor. */
  maxMoment: { z: number; value: number };
  /** Presiones extremas (kPa) para el eje de presiones. */
  pressure: { min: number; max: number };
  /** Caja vertical en metros: `z` de 0 a `zMax` (la mayor de la punta y el momento). */
  zMax: number;
  /** Escala vertical declarada (1:N sobre el papel, a 96 px/pulgada). */
  scale: ScaleChoice;
  /** Marco del dibujo: alto, píxeles por metro y barra de 1 m. */
  frame: SheetPileFrame;
}

/** Cotas y puntos de la figura, sin px. `maxHeightPx` es el alto disponible: la escala vertical es la mayor que cabe. */
export function sheetPileGeometry(input: SheetPileFigureInput, maxHeightPx: number): SheetPileGeometry {
  const [, , p3, p4, p5, p6] = input.diagram;
  const z3 = p3[0];
  const z4 = p4[0];
  const z5 = p5[0];
  const z6 = p6[0];
  const H = input.retainedHeight;

  const points: SheetPilePoint[] = input.diagram.map(([z, p], i, all) => {
    const prev = i > 0 ? all[i - 1] : null;
    const duplicate = prev !== null && prev[0] === z && prev[1] === p;
    return { index: i + 1, z, p, duplicate };
  });

  const zMax = Math.max(z6, input.maxMomentDepth);
  const pressures = input.diagram.map((d) => d[1]);
  const frame = sheetPileFrame(zMax, maxHeightPx);

  return {
    points,
    l3: { from: z3, to: z4, value: z4 - z3 },
    l4: { from: z4, to: z6, value: z6 - z4 },
    l5: { from: z5, to: z6, value: z6 - z5 },
    embedment: { from: H, to: z6, value: z6 - H },
    excavation: H,
    waterLevel: input.waterDepth,
    toe: z6,
    maxMoment: { z: input.maxMomentDepth, value: input.maxMoment },
    pressure: { min: Math.min(0, ...pressures), max: Math.max(0, ...pressures) },
    zMax,
    scale: frame.scale,
    frame,
  };
}

/**
 * Alturas (px) de una columna de rótulos que no se pisan (MB-E29.2): cada uno pide la suya y a dos consecutivos, en orden de
 * altura, los separan al menos `gap` px; el que queda demasiado cerca del de arriba baja. Conserva el orden de entrada.
 */
export function spreadRows(wanted: readonly number[], gap: number): number[] {
  const out: number[] = [];
  let floor = -Infinity;
  wanted
    .map((y, i) => [y, i] as const)
    .sort((a, b) => a[0] - b[0])
    .forEach(([y, i]) => {
      out[i] = floor = Math.max(y, floor + gap);
    });
  return out;
}

/** Profundidad del momento máximo a partir de su fórmula (TV-8): `H + L₃ + z′` desde el coronamiento. */
export function maxMomentDepthOf(retainedHeight: number, l3: number, zPrime: number): number {
  return retainedHeight + l3 + zPrime;
}
