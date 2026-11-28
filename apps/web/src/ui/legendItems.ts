// Elementos de la leyenda de la sección (Casos y editor). Lógica pura: qué se muestra según lo que hay dibujado.

import { jointLegendLabel, type SceneJoint } from '../render/joints';
import type { Scene } from '../render/scene';

export type LegendSwatch = 'line-red' | 'line-polyline-dashed' | 'line-unconverged' | 'slice' | 'line-blue' | 'line-blue-dotted' | 'pond' | 'line-crack' | 'band-entry' | 'band-exit' | 'line-load' | 'line-seismic' | 'line-reinforcement' | 'arrow-reinforcement' | 'mark-inactive' | 'hatch-joint' | 'line-governed';

export interface LegendExtraItem {
  key: string;
  label: string;
  swatch: LegendSwatch;
  /** Solo en `hatch-joint` (v0.8): el ángulo β de la recta de la junta en el marco del modelo y su familia, para dibujar la muestra con el mismo trazo del lienzo. */
  joint?: Pick<SceneJoint, 'angle' | 'family'>;
}

export interface LegendOptions {
  /** Muestra «Superficie crítica» (por defecto sí). `false` en el editor mientras no hay resultado dibujado. */
  surface?: boolean;
  /** La superficie dibujada no es un resultado válido (no convergió o no es admisible): se rotula «Superficie evaluada (…)» con trazo discontinuo. */
  unconverged?: boolean;
  /** La superficie dibujada no es admisible (`invalid`): «Superficie evaluada (no válida)». Solo se lee junto con `unconverged` (R10B-07). */
  invalid?: boolean;
  /** La superficie dibujada es un círculo **fijo** (el resultado no viene de una búsqueda): «Superficie fija (círculo)», no «crítica» (R10B-07, como `surfaceLegendLabel` del PDF). */
  fixedCircle?: boolean;
  /** Muestra «Dovelas» (por defecto sí). */
  slices?: boolean;
  /** Bandas de entrada y salida de la búsqueda de superficie. */
  bands?: boolean;
  loads?: boolean;
  seismic?: boolean;
  /** La piezométrica no cubre todo el ancho y el motor la prolonga en horizontal: se rotula el tramo punteado (R9-05d). El editor lo calcula con `piezoExtension`. */
  piezoExtrapolated?: boolean;
  /**
   * El modelo tiene una polilínea fija (F3.3): el editor la dibuja discontinua aunque no haya resultado. Sin resultado se rotula
   * aparte; con resultado, «Superficie fija (polilínea)» sustituye a «Superficie crítica». La vista Casos no necesita la opción:
   * lo deduce de `scene.surface.polyline`.
   */
  fixedPolyline?: boolean;
  /** Refuerzos y sus fuerzas (v0.4). Por omisión se deducen de la escena: `scene.reinforcements` y `scene.reinforcementForces`. */
  reinforcements?: boolean;
}

/** Elementos distintos de los materiales, en orden fijo: superficie, dovelas, piezométrica, bandas, cargas, sismo. */
export const FIXED_POLYLINE_LABEL = 'Superficie fija (polilínea)';
export const FIXED_CIRCLE_LABEL = 'Superficie fija (círculo)';
export const UNCONVERGED_LABEL = 'Superficie evaluada (sin convergencia)';
export const INVALID_LABEL = 'Superficie evaluada (no válida)';

/** Texto de la entrada de las bases gobernadas por una junta (F8.10): el trazo no depende del color. */
export const GOVERNED_BASE_LABEL = 'Base gobernada por una junta (superficie discontinua con una marca hacia afuera)';

type LegendScene = Pick<Scene, 'piezo' | 'reinforcements' | 'reinforcementForces'> &
  Partial<Pick<Scene, 'pond' | 'crack'>> & {
    surface?: (Pick<NonNullable<Scene['surface']>, 'polyline'> & { governed?: readonly unknown[] }) | null;
    /** Materiales de la escena; los que tienen `joints` agregan una entrada por familia (v0.8). */
    materials?: readonly { name: string; id?: string; joints?: readonly SceneJoint[] }[];
  };

export function legendItems(scene: LegendScene, options: LegendOptions = {}): LegendExtraItem[] {
  const { surface = true, unconverged = false, invalid = false, fixedCircle = false, slices = true, bands = false, loads = false, seismic = false, piezoExtrapolated = false, fixedPolyline = false } = options;
  const items: LegendExtraItem[] = [];
  // Con una polilínea la superficie no es «crítica»: la da el usuario (fija) y el cálculo solo la ajusta al terreno.
  const polyline = fixedPolyline || Boolean(scene.surface?.polyline);
  if (surface) {
    items.push(
      unconverged
        ? { key: 'surface', label: invalid ? INVALID_LABEL : UNCONVERGED_LABEL, swatch: 'line-unconverged' }
        : { key: 'surface', label: polyline ? FIXED_POLYLINE_LABEL : fixedCircle ? FIXED_CIRCLE_LABEL : 'Superficie crítica', swatch: 'line-red' },
    );
  } else if (fixedPolyline) {
    items.push({ key: 'surface-fixed', label: FIXED_POLYLINE_LABEL, swatch: 'line-polyline-dashed' });
  }
  if (slices) items.push({ key: 'slices', label: 'Dovelas', swatch: 'slice' });
  // v0.8 (F8.10): las bases que gobierna una junta (t < 1) en la superficie dibujada, con un trazo propio.
  if (surface && (scene.surface?.governed?.length ?? 0) > 0) items.push({ key: 'governed', label: GOVERNED_BASE_LABEL, swatch: 'line-governed' });
  // v0.8 (F8.5): una entrada con texto por cada familia de juntas de cada material; el achurado solo no basta (X42 §7.7).
  (scene.materials ?? []).forEach((m, mi) => {
    for (const j of m.joints ?? []) items.push({ key: `joints-${m.id ?? mi}-${j.family}`, label: jointLegendLabel(j.materialName || m.name, j), swatch: 'hatch-joint', joint: { angle: j.angle, family: j.family } });
  });
  // F5.4: la grieta de la superficie dibujada (solo hay con resultado): línea discontinua vertical y, con agua, la flecha de Pw.
  if (scene.crack) items.push({ key: 'crack', label: scene.crack.force > 0 ? 'Grieta de tracción (línea discontinua; flecha: Pw del agua en la grieta)' : 'Grieta de tracción (seca)', swatch: 'line-crack' });
  if (scene.piezo) items.push({ key: 'piezo', label: 'Piezométrica', swatch: 'line-blue' });
  if (scene.piezo && piezoExtrapolated) items.push({ key: 'piezo-extrapolated', label: 'Piezométrica (extrapolada)', swatch: 'line-blue-dotted' });
  // F5.3: el agua embalsada (piezométrica sobre el terreno) tiene su propio relleno.
  if (scene.pond && scene.pond.length > 0) items.push({ key: 'pond', label: 'Agua embalsada (piezométrica sobre el terreno)', swatch: 'pond' });
  if (bands) {
    items.push({ key: 'band-entry', label: 'Banda de entrada', swatch: 'band-entry' });
    items.push({ key: 'band-exit', label: 'Banda de salida', swatch: 'band-exit' });
  }
  if (loads) items.push({ key: 'loads', label: 'Cargas', swatch: 'line-load' });
  if (seismic) items.push({ key: 'seismic', label: 'Sismo', swatch: 'line-seismic' });
  // Refuerzos (v0.4): el símbolo de cada tipo y, con resultado, la flecha de fuerza y el cruce que no se aplicó (gris).
  const withReinforcements = options.reinforcements ?? (scene.reinforcements?.length ?? 0) > 0;
  if (withReinforcements) {
    const forces = scene.reinforcementForces ?? [];
    items.push({ key: 'reinforcements', label: 'Refuerzos (un símbolo por tipo)', swatch: 'line-reinforcement' });
    if (forces.some((f) => f.status === 'applied')) items.push({ key: 'reinforcement-forces', label: 'Fuerza del refuerzo sobre la masa (flecha; la pasiva se moviliza dividida por F)', swatch: 'arrow-reinforcement' });
    if (forces.some((f) => f.status !== 'applied')) items.push({ key: 'reinforcement-inactive', label: 'Cruce sin fuerza aplicada (gris)', swatch: 'mark-inactive' });
  }
  return items;
}
