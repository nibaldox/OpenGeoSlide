// Pasos del documento de muro por tipo (MB-E18, punto 3; rótulos de la maqueta A como punto de partida). Puro.
//
// Cada paso lleva los prefijos de ruta JSON que edita (`paths`) y lo que pide para estar completo (`required`, con
// `missingExtra` para lo condicional). Un prefijo cubre la ruta y todo lo que cuelga de ella; el reparto es por
// segmentos (`ground.soil` no cubre `ground.soils`) y, si dos pasos cubren una ruta, gana el prefijo más largo.
// `stepOfPath` dice a qué paso pertenece una ruta (las incidencias de `validateDocument` y los borradores).

import { getAt, parsePath, type Doc } from '../form';
import type { WallKind } from '../types';
import {
  summaryBerlinesAnclajes,
  summaryBerlinesMuro,
  summaryBerlinesOptimizacion,
  summaryBerlinesPilas,
  summaryBerlinesTerreno,
  summaryEmpujeInterfaz,
  summaryEmpujeMuro,
  summaryEmpujeTerreno,
  summaryTablestacaAgua,
  summaryTablestacaDiseno,
  summaryTablestacaMuro,
  summaryTablestacaSuelo,
  summaryVoladizoAgua,
  summaryVoladizoGeometria,
  summaryVoladizoInterfaz,
  summaryVoladizoRelleno,
  summaryVoladizoTeorias,
  summarySismo,
} from './summaries';

/** Un paso visible en la lista lateral. */
export interface WallStep {
  readonly id: string;
  readonly label: string;
  /** Prefijos de ruta JSON que edita el paso (`ground.soil`, `anchors`, `meta`…). */
  readonly paths: readonly string[];
  /** Paso opcional: sin datos, queda `optional` (no `empty`). */
  readonly optional: boolean;
}

/** Un paso con sus reglas de estado (uso interno de `stepStates`). */
export interface WallStepRule extends WallStep {
  /** ¿Tiene datos? Por omisión, si algún prefijo tiene valor. */
  readonly active: (doc: Doc) => boolean;
  /** Campos obligatorios que faltan (0 = completo). Solo se evalúa con el paso activo. */
  readonly missing: (doc: Doc) => number;
  /** Resumen de una línea, con el paso completo. */
  readonly summary: (doc: Doc) => string;
  /** Texto cuando el paso no tiene datos («Sin sismo», «Sin datos»…). */
  readonly idle: string;
}

interface RuleInput {
  id: string;
  label: string;
  optional?: boolean;
  paths: readonly string[];
  required?: readonly string[];
  /** Grupos en los que basta uno (p. ej. la razón o el ángulo de roce). */
  groups?: readonly (readonly string[])[];
  missingExtra?: (doc: Doc) => number;
  active?: (doc: Doc) => boolean;
  summary: (doc: Doc) => string;
  idle?: string;
}

/** Un campo tiene valor: no es `undefined`/`null`, un texto no vacío ni una lista vacía. */
export function present(doc: Doc, path: string): boolean {
  const value = getAt(doc, path);
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

const isObj = (x: unknown): x is Doc => typeof x === 'object' && x !== null && !Array.isArray(x);

function needs(doc: Doc, paths: readonly string[]): number {
  return paths.filter((p) => !present(doc, p)).length;
}

function needsGroups(doc: Doc, groups: readonly (readonly string[])[]): number {
  return groups.filter((group) => !group.some((p) => present(doc, p))).length;
}

/** Los k_h que faltan: una lista con al menos un valor, o una grilla con desde, hasta y paso. */
function khMissing(doc: Doc): number {
  const kh = getAt(doc, 'seismic.kh');
  if (Array.isArray(kh)) return kh.length > 0 ? 0 : 1;
  return needs(doc, ['seismic.kh.from', 'seismic.kh.to', 'seismic.kh.step']);
}

function rule(input: RuleInput): WallStepRule {
  return {
    id: input.id,
    label: input.label,
    paths: input.paths,
    optional: input.optional ?? false,
    active: input.active ?? ((doc) => input.paths.some((p) => present(doc, p))),
    missing: (doc) =>
      needs(doc, input.required ?? []) + needsGroups(doc, input.groups ?? []) + (input.missingExtra?.(doc) ?? 0),
    summary: input.summary,
    idle: input.idle ?? 'Sin datos',
  };
}

const KH_PATHS = ['seismic'] as const;

// ── Muro berlinés anclado (Parte 1, versión 0.1): cinco secciones de hoy ────────────────────────────────────

const BERLINES: readonly WallStepRule[] = [
  rule({
    id: 'terreno',
    label: 'Terreno',
    paths: ['ground.retained', 'ground.below_subgrade', 'ground.surcharge', 'ground.water'],
    required: [
      'ground.retained.unit_weight',
      'ground.retained.friction_angle',
      'ground.retained.cohesion',
      'ground.below_subgrade.unit_weight',
      'ground.below_subgrade.friction_angle',
      'ground.below_subgrade.cohesion',
    ],
    summary: summaryBerlinesTerreno,
  }),
  rule({
    id: 'muro',
    label: 'Muro y documento',
    paths: ['meta', 'wall.height', 'wall.shaft_diameter', 'wall.length'],
    required: ['meta.id', 'meta.title', 'wall.height', 'wall.shaft_diameter', 'wall.length'],
    summary: summaryBerlinesMuro,
  }),
  rule({
    id: 'anclajes',
    label: 'Anclajes',
    paths: ['anchors'],
    required: [
      'anchors.rows[0].depth',
      'anchors.rows[1].depth',
      'anchors.inclination',
      'anchors.spacing',
      'anchors.bond.ultimate_transfer',
      'anchors.bond.factor_of_safety',
      'anchors.bond.min_length',
      'anchors.bond.max_length',
      'anchors.bond.length_step',
      'anchors.min_cover',
    ],
    // El torón pide su carga de rotura (SMTS); la barra, no.
    missingExtra: (doc) => (getAt(doc, 'anchors.tendon.type') === 'bar' ? 0 : needs(doc, ['anchors.tendon.strand_smts'])),
    summary: summaryBerlinesAnclajes,
    idle: 'Sin anclajes',
  }),
  rule({
    id: 'pilas',
    label: 'Pilas',
    paths: ['pile'],
    required: [
      'pile.steel_yield',
      'pile.allowable_ratio',
      'pile.radial_clearance',
      'pile.embedment.factor_of_safety',
      'pile.embedment.length_step',
    ],
    summary: summaryBerlinesPilas,
  }),
  rule({
    id: 'optimizacion',
    label: 'Optimización',
    optional: true,
    paths: ['optimization'],
    required: [
      'optimization.spacing.from',
      'optimization.spacing.to',
      'optimization.spacing.step',
      'optimization.inclination.from',
      'optimization.inclination.to',
      'optimization.inclination.step',
    ],
    summary: summaryBerlinesOptimizacion,
    idle: 'Sin barrido',
  }),
];

// ── Muro en voladizo (Parte 2, versión 0.2): seis pasos de la maqueta ───────────────────────────────────────

const VOLADIZO: readonly WallStepRule[] = [
  rule({
    id: 'geometria',
    label: 'Geometría',
    paths: ['meta', 'wall.unit_weight', 'wall.stem', 'wall.base', 'wall.key'],
    required: [
      'meta.id',
      'meta.title',
      'wall.unit_weight',
      'wall.stem.height',
      'wall.stem.thickness',
      'wall.base.thickness',
      'wall.base.toe',
      'wall.base.heel',
    ],
    // Con llave, la profundidad, el ancho y la distancia a la puntera son obligatorios.
    missingExtra: (doc) => (isObj(getAt(doc, 'wall.key')) ? needs(doc, ['wall.key.depth', 'wall.key.width', 'wall.key.offset']) : 0),
    summary: summaryVoladizoGeometria,
  }),
  rule({
    id: 'relleno',
    label: 'Relleno y cimentación',
    paths: ['ground.backfill', 'ground.foundation', 'ground.front_cover'],
    required: [
      'ground.backfill.unit_weight',
      'ground.backfill.friction_angle',
      'ground.backfill.cohesion',
      'ground.foundation.unit_weight',
      'ground.foundation.friction_angle',
      'ground.foundation.cohesion',
      'ground.front_cover',
    ],
    summary: summaryVoladizoRelleno,
  }),
  rule({
    id: 'agua',
    label: 'Agua y sobrecarga',
    optional: true,
    paths: ['ground.surcharge', 'ground.water'],
    // El nivel freático de este tipo es siempre «none»: el paso tiene datos cuando hay sobrecarga.
    active: (doc) => present(doc, 'ground.surcharge'),
    summary: summaryVoladizoAgua,
    idle: 'Sin sobrecarga',
  }),
  rule({
    id: 'interfaz',
    label: 'Interfaz y pasivo',
    paths: ['interface', 'stability.passive.depth', 'stability.passive.reduction'],
    groups: [
      ['interface.wall_friction_ratio', 'interface.wall_friction'],
      ['interface.base_friction_ratio', 'interface.base_friction'],
    ],
    summary: summaryVoladizoInterfaz,
  }),
  rule({
    id: 'sismo',
    label: 'Sismo',
    optional: true,
    paths: [...KH_PATHS],
    missingExtra: khMissing,
    summary: summarySismo,
    idle: 'Sin sismo',
  }),
  rule({
    id: 'teorias',
    label: 'Teorías',
    paths: ['stability.theories', 'stability.passive.coulomb_cohesion'],
    required: ['stability.theories'],
    summary: summaryVoladizoTeorias,
    idle: 'Sin teorías',
  }),
];

// ── Tablestaca en voladizo (Parte 2): cuatro secciones ──────────────────────────────────────────────────────

const TABLESTACA: readonly WallStepRule[] = [
  rule({
    id: 'muro',
    label: 'Muro y documento',
    paths: ['meta', 'wall.retained_height'],
    required: ['meta.id', 'meta.title', 'wall.retained_height'],
    summary: summaryTablestacaMuro,
  }),
  rule({
    id: 'suelo',
    label: 'Suelo',
    paths: ['ground.soil'],
    required: ['ground.soil.unit_weight', 'ground.soil.friction_angle', 'ground.soil.cohesion'],
    // Con nivel freático, γ_sat es obligatorio (el motor lo exige también).
    missingExtra: (doc) => (isObj(getAt(doc, 'ground.water')) ? needs(doc, ['ground.soil.unit_weight_sat']) : 0),
    summary: summaryTablestacaSuelo,
  }),
  rule({
    id: 'agua',
    label: 'Agua',
    optional: true,
    paths: ['ground.water'],
    // «Sin agua» es el valor por omisión: solo tiene datos con nivel freático.
    active: (doc) => isObj(getAt(doc, 'ground.water')),
    required: ['ground.water.depth'],
    summary: summaryTablestacaAgua,
    idle: 'Sin agua',
  }),
  rule({
    id: 'diseno',
    label: 'Diseño',
    paths: ['design'],
    summary: summaryTablestacaDiseno,
  }),
];

// ── Empuje sísmico (Parte 2): cuatro secciones; el sismo es obligatorio en este tipo ────────────────────────

const EMPUJE: readonly WallStepRule[] = [
  rule({
    id: 'muro',
    label: 'Muro y documento',
    paths: ['meta', 'wall.height'],
    required: ['meta.id', 'meta.title', 'wall.height'],
    summary: summaryEmpujeMuro,
  }),
  rule({
    id: 'terreno',
    label: 'Terreno',
    paths: ['ground.backfill'],
    required: ['ground.backfill.unit_weight', 'ground.backfill.friction_angle', 'ground.backfill.cohesion'],
    summary: summaryEmpujeTerreno,
  }),
  rule({
    id: 'interfaz',
    label: 'Interfaz',
    paths: ['interface.wall_friction'],
    required: ['interface.wall_friction'],
    summary: summaryEmpujeInterfaz,
  }),
  rule({
    id: 'sismo',
    label: 'Sismo',
    paths: [...KH_PATHS],
    missingExtra: khMissing,
    summary: summarySismo,
    idle: 'Sin sismo',
  }),
];

const RULES: Record<WallKind, readonly WallStepRule[]> = {
  soldier_pile_lagging: BERLINES,
  cantilever_retaining: VOLADIZO,
  cantilever_sheet_pile: TABLESTACA,
  earth_thrust: EMPUJE,
};

/** Los pasos de un tipo de muro, en orden (4 a 6 por tipo). */
export function wallSteps(kind: WallKind): readonly WallStep[] {
  return RULES[kind].map(({ id, label, paths, optional }) => ({ id, label, paths, optional }));
}

/** Reglas de estado de los pasos de un tipo (las usa `wallStepStates`). */
export function wallStepRules(kind: WallKind): readonly WallStepRule[] {
  return RULES[kind];
}

/**
 * Paso al que pertenece una ruta JSON (`anchors.rows[0].depth`), o `null` si ninguno la edita. Gana el prefijo más
 * largo; si una ruta no tiene paso (`format`, `version`, `wall.type`…), no se muestra bajo ningún campo.
 */
export function stepOfPath(kind: WallKind, path: string): string | null {
  const segs = parsePath(path);
  if (segs.length === 0) return null;
  let best: { id: string; length: number } | null = null;
  for (const step of RULES[kind]) {
    for (const prefix of step.paths) {
      const p = parsePath(prefix);
      const covers = p.length <= segs.length && p.every((seg, i) => seg === segs[i]);
      if (covers && (best === null || p.length > best.length)) best = { id: step.id, length: p.length };
    }
  }
  return best?.id ?? null;
}
