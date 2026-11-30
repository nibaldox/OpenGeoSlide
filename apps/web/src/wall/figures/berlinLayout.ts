// Maquetación del berlinés lado a lado (MB-P2E2, punto 2): una escala y un alto comunes al diagrama de presiones y a la
// sección. Puro, sin DOM: `CanvasView` mide el hueco de la figura y esto decide la escala de la sección, el ancho del diagrama
// y las columnas de la leyenda. Los dos dibujos usan los mismos píxeles por metro de profundidad y ponen z = 0 a la misma
// altura (la franja superior de los dos es `SECTION_PAD.top`), así una profundidad se lee igual en las dos figuras.
//
// Elige la mayor escala de `BERLIN_SCALES` en que caben, a la vez: el ancho (diagrama con su mínimo + hueco + sección) y el
// alto (sección con su pie, con la leyenda en una columna o, si hace falta, en dos). Si ni 1:250 cabe en el ancho, no hay
// lado a lado (`null`) y el berlinés va apilado, como antes.

import { formatDecimal, scaleAt, type ScaleChoice, type SectionGeometry } from './geometry';

/**
 * Escalas del berlinés lado a lado, de mayor a menor detalle: de 5 en 5 hasta 1:100, de 10 en 10 hasta 1:200 y de 25 en 25
 * hasta 1:250. La lista general (`SCALE_DENOMINATORS`) tiene saltos de hasta el doble y la sección quedaba a un tercio del
 * alto del lienzo; con estos pasos llena el alto y se pasa de él por poco. 1:500 no entra: a esa escala los rótulos se pisan.
 */
export const BERLIN_SCALES: readonly number[] = [
  ...Array.from({ length: 11 }, (_, i) => 50 + 5 * i),
  ...Array.from({ length: 10 }, (_, i) => 110 + 10 * i),
  225,
  250,
];
/** Márgenes de la sección a escala (px): a la izquierda el rótulo de escala, arriba la cota de z = 0, abajo la barra de escala, a la derecha el borde. */
export const SECTION_PAD = { left: 24, right: 8, top: 44, bottom: 44 } as const;
/** Ancho mínimo y máximo del diagrama de presiones (px). Con menos de `DIAGRAM_COMPACT_W` se dibuja con rótulos de dos líneas. */
export const DIAGRAM_MIN_W = 290;
export const DIAGRAM_MAX_W = 470;
export const DIAGRAM_COMPACT_W = 400;
/** Pie bajo la sección (caption y leyenda de seis filas en una columna, o de tres en dos), px. */
export const SECTION_PIE_1COL_PX = 160;
export const SECTION_PIE_2COL_PX = 100;
/** Holgura (px) que se deja bajo el pie al decidir si cabe en el alto: la medida del pie es aproximada y no debe aparecer una barra de desplazamiento. */
export const FIT_SLACK_PX = 4;
/** Ancho aproximado de un carácter de los rótulos de anclaje (px) y holgura tras el último. */
const LABEL_CHAR_PX = 6.8;
const LABEL_MARGIN_PX = 16;

/** Ancho (px) que necesita a la derecha de los bulbos el rótulo más largo de los anclajes («L_f = 5,74 m · L_b = 9,00 m»). */
export function anchorLabelWidth(g: SectionGeometry): number {
  let chars = 'fila 9 · z = 0,00 m'.length;
  for (const a of g.anchors) {
    const lengths = `Lf = ${formatDecimal(a.unbonded, 2)} m · Lb = ${formatDecimal(a.bond, 2)} m`.length;
    const cross = `Lcr = ${formatDecimal(a.crossingLength, 2)} m (cruce)`.length;
    const row = `fila ${g.anchors.length} · z = ${formatDecimal(a.depth, 2)} m`.length;
    chars = Math.max(chars, lengths, cross, row);
  }
  return Math.ceil(chars * LABEL_CHAR_PX + LABEL_MARGIN_PX);
}

/** Tamaño (px) del `svg` de la sección a escala `choice`, con los márgenes de `SECTION_PAD` y la columna de rótulos. */
export function sectionSize(choice: ScaleChoice, labelWidthPx: number): { width: number; height: number } {
  return {
    width: Math.ceil(choice.widthPx + SECTION_PAD.left + SECTION_PAD.right + labelWidthPx),
    height: Math.ceil(choice.heightPx + SECTION_PAD.top + SECTION_PAD.bottom),
  };
}

export interface BerlinLayoutInput {
  /** Hueco de las figuras (px) y separación entre las dos. */
  stageWidth: number;
  stageHeight: number;
  gap: number;
  /** Caja de la sección (m) y ancho de su columna de rótulos (px, `anchorLabelWidth`). */
  boxWidthM: number;
  boxHeightM: number;
  labelWidthPx: number;
}

export interface BerlinLayout {
  /** Escala común (1:N) y sus píxeles por metro: la profundidad de las dos figuras. */
  denominator: number;
  pxPerMeter: number;
  /** Ancho de cada hueco (px). El diagrama ocupa el resto del ancho hasta `DIAGRAM_MAX_W`. */
  diagramWidth: number;
  sectionWidth: number;
  sectionHeight: number;
  /** Columnas de la leyenda de la sección. */
  legendColumns: 1 | 2;
  /** `false` si ni 1:250 cabe en el alto: el hueco se desplaza (región enfocable). */
  fitsHeight: boolean;
}

/** Ver el encabezado del archivo. `null`: ni 1:250 cabe en el ancho (diagrama en su mínimo), así que van apiladas. */
export function berlinLayout(input: BerlinLayoutInput): BerlinLayout | null {
  const { stageWidth, stageHeight, gap, boxWidthM, boxHeightM, labelWidthPx } = input;
  let fallback: BerlinLayout | null = null;
  for (const denominator of BERLIN_SCALES) {
    const choice = scaleAt(denominator, boxWidthM, boxHeightM);
    const size = sectionSize(choice, labelWidthPx);
    const diagramWidth = Math.min(DIAGRAM_MAX_W, Math.floor(stageWidth - gap - size.width));
    if (diagramWidth < DIAGRAM_MIN_W) continue;
    const base = { denominator, pxPerMeter: choice.pxPerMeter, diagramWidth, sectionWidth: size.width, sectionHeight: size.height };
    if (size.height + SECTION_PIE_1COL_PX + FIT_SLACK_PX <= stageHeight) return { ...base, legendColumns: 1, fitsHeight: true };
    if (size.height + SECTION_PIE_2COL_PX + FIT_SLACK_PX <= stageHeight) return { ...base, legendColumns: 2, fitsHeight: true };
    fallback = { ...base, legendColumns: 1, fitsHeight: false };
  }
  // Cabe en el ancho pero no en el alto: la menor de las escalas que caben en el ancho (1:250 o la más pequeña posible).
  return fallback;
}
