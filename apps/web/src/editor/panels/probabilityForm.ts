// Formulario del panel «Probabilidad» (v0.9, F9.1 a F9.8, M2-WA): lógica pura, sin React, que se prueba en Node.
//
// El documento guarda `analysis.probabilistic` (`ProbabilisticSpec`); cada variable, correlación y sección de confiabilidad o sensibilidad se edita como
// un borrador de texto (`VariableForm`, …) que se confirma al salir del campo. El formulario solo comprueba que los números lo sean: las reglas del
// motor (E-02 a E-22) las da `validateProbabilistic` con los textos del motor, y el panel las pone junto a cada campo.
//
// La media de una variable es el valor del modelo (F9.2): no se escribe. Se muestra, junto con la desviación y el CV, como lectura.

import type { MaterialModel, ProbCorrelation, ProbDist, ProbMaterialParam, ProbMode, ProbTarget, ProbVariable, ProbabilisticSpec, ReliabilityMethod, ReliabilitySpec, SensitivitySpec } from '../../engine/types';
import { MATERIAL_MODEL_LABEL } from '../../engine/materialModels';
import { UNIT_FACTORS, isImperialUnits } from '../state/units';
import {
  DEFAULT_SAMPLES,
  PROB_MATERIAL_PARAMS,
  PROB_PARAMS_BY_MODEL,
  probModelValue,
  probParamOf,
  probQuantityOf,
  type ProbParam,
  type ProbQuantity,
} from '../state/probabilistic';
import { effectiveMoments } from '../state/probMoments';
import type { EditorCommand, ModelDoc } from '../types';
import { formatNumber, parseNumber, unitLabels, type FieldErrors, type FormOutcome } from './forms';

// ───────────────────────── Opciones y textos ─────────────────────────

export type TargetKind = 'material' | 'water' | 'seismic';

export const PROB_TARGET_KINDS: readonly { value: TargetKind; label: string }[] = [
  { value: 'material', label: 'Parámetro de un material' },
  { value: 'water', label: 'Línea piezométrica (desplazamiento vertical)' },
  { value: 'seismic', label: 'Sismo (kh)' },
];

export const PROB_DIST_OPTIONS: readonly { value: ProbDist; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'lognormal', label: 'Lognormal' },
  { value: 'uniform', label: 'Uniforme' },
  { value: 'triangular', label: 'Triangular' },
];

export const PROB_METHOD_OPTIONS: readonly { value: ReliabilityMethod; label: string }[] = [
  { value: 'monte_carlo', label: 'Monte Carlo' },
  { value: 'latin_hypercube', label: 'Hipercubo latino (LHS)' },
  { value: 'taylor', label: 'Taylor (FOSM)' },
];

export const PROB_MODE_OPTIONS: readonly { value: ProbMode; label: string }[] = [
  { value: 'fixed_surface', label: 'Superficie fija (la del análisis determinista)' },
  { value: 'search_per_sample', label: 'Búsqueda en cada muestra' },
];

const PARAM_LABEL: Readonly<Record<ProbParam, string>> = {
  unit_weight: 'Peso unitario γ',
  cohesion: 'Cohesión c',
  friction_angle: 'Ángulo de fricción φ',
  ru: 'Coeficiente de presión de poros ru',
  undrained_strength: 'Resistencia no drenada Su',
  strength_gradient: 'Gradiente de Su',
  ucs: 'Resistencia a compresión simple σci',
  gsi: 'GSI',
  mi: 'Constante mi',
  disturbance: 'Factor de perturbación D',
  piezometric_shift: 'Desplazamiento de la línea piezométrica',
  kh: 'Coeficiente sísmico horizontal kh',
};

export function probParamLabel(param: ProbParam): string {
  return PARAM_LABEL[param];
}

/** Unidad del campo apuntado en el sistema del modelo (la de `sd`, `min` y `max`); `undefined` si no tiene (ru, GSI, mi, D, kh). */
export function probParamUnit(param: ProbParam | null, units: string | undefined): string | undefined {
  if (param === null) return undefined;
  if (param === 'friction_angle') return '°';
  const u = unitLabels(units);
  const q = probQuantityOf(param === 'piezometric_shift' ? { water: 'piezometric_shift' } : param === 'kh' ? { seismic: 'kh' } : { material: '_', param });
  return q === 'unitWeight' ? u.unitWeight : q === 'stress' ? u.stress : q === 'stressGradient' ? u.stressGradient : q === 'length' ? u.length : undefined;
}

/** Ayuda corta de cada campo (la enlaza `aria-describedby`). Los textos largos van en la ayuda del panel y en el glosario. */
export const PROB_HELP = {
  include:
    'Calcula la probabilidad de falla (PoF) y el índice de confiabilidad β, o cuánto pesa cada variable en el FS. Cada variable parte del valor del modelo.',
  id: 'Nombre corto y único; lo usan las correlaciones y los resultados.',
  target: 'El dato del modelo que se vuelve aleatorio.',
  material: 'Un material del modelo.',
  param: 'Solo los que admite el modelo del material.',
  piezometric: 'La línea de agua que se desplaza (su desplazamiento vertical). Sin elegir otra, la línea por defecto.',
  mean: 'Para cambiar el valor del modelo, edite el dato en su paso.',
  dist: 'Normal y lognormal piden la desviación; uniforme y triangular, el rango.',
  sd: 'Mayor que 0, en la unidad del dato. En la lognormal es la de la variable, no la de su logaritmo.',
  rangeRequired: 'Obligatorio; el valor del modelo debe quedar dentro.',
  truncMin: 'Opcional: ninguna muestra queda por debajo.',
  truncMax: 'Opcional: ninguna muestra queda por encima.',
  source: 'De dónde sale la dispersión (ensayos, informe, bibliografía).',
  correlation: 'De −1 a 1, sin llegar a ±1, entre los puntajes normales.',
  method: 'Taylor (FOSM) evalúa 2n + 1 veces y da β, sin PoF por conteo.',
  samples: 'Entero de 10 a 100000; por omisión 1000.',
  seed: 'Entero de 0 a 9007199254740991; la misma semilla repite el resultado.',
  mode: 'La otra opción repite la búsqueda completa en cada muestra: es mucho más lenta.',
  storeSamples: 'Guarda los valores y el FS de cada muestra, para exportarlos.',
  sensitivity: 'Mueve una variable a la vez, con las demás en su valor del modelo, y mide cuánto cambia el FS.',
  points: 'Entero impar de 3 a 101; por omisión 11.',
  span: 'Hasta 5 desviaciones a cada lado; por omisión 2.',
} as const;

/** Rangos de referencia del CV (sd / media) citados en X50 §2; son orientación, no sustituyen los datos del sitio. */
export const COV_REFERENCE: readonly { quantity: string; range: string; source: string }[] = [
  { quantity: 'Peso unitario γ', range: '3 a 7 %', source: 'Duncan (2000), tabla 3' },
  { quantity: 'Su no drenada', range: '13 a 40 %', source: 'Duncan (2000), tabla 3' },
  { quantity: 'φ′ de arena', range: '2 a 13 %', source: 'Duncan (2000), tabla 3' },
  { quantity: 'σci (UCS) de roca', range: '13 a 83 % en minas reales; 25 % en el ejemplo de Hoek', source: 'Dunn (2019); Hoek (2007)' },
  { quantity: 'GSI', range: '10 % (25 ± 2,5) en el ejemplo de Hoek', source: 'Hoek (2007)' },
  { quantity: 'mi', range: '12,5 % (8 ± 1) en el ejemplo de Hoek', source: 'Hoek (2007)' },
];

// ───────────────────────── Variables ─────────────────────────

export interface VariableForm {
  id: string;
  kind: TargetKind;
  material: string;
  param: string;
  dist: ProbDist;
  sd: string;
  min: string;
  max: string;
  source: string;
  /** Con `kind === 'water'`: el id de la línea de `water.piezometrics` que se desplaza (F10.9). Ausente: la línea por defecto, como en la v0.9. */
  piezometric?: string;
}

export function targetKindOf(target: unknown): TargetKind {
  const t = (typeof target === 'object' && target !== null ? target : {}) as Record<string, unknown>;
  return t.water != null ? 'water' : t.seismic != null ? 'seismic' : 'material';
}

export function variableToForm(v: ProbVariable): VariableForm {
  const t = (typeof v.target === 'object' && v.target !== null ? v.target : {}) as Record<string, unknown>;
  const form: VariableForm = {
    id: typeof v.id === 'string' ? v.id : '',
    kind: targetKindOf(v.target),
    material: typeof t.material === 'string' ? t.material : '',
    param: typeof t.param === 'string' ? t.param : '',
    dist: v.dist,
    sd: formatNumber(v.sd),
    min: formatNumber(v.min),
    max: formatNumber(v.max),
    source: v.source ?? '',
  };
  // Solo una línea elegida deja rastro: el formulario de una variable sobre la línea por defecto es el de la v0.9.
  if (t.water != null && typeof t.piezometric === 'string') form.piezometric = t.piezometric;
  return form;
}

export function targetOfForm(form: Pick<VariableForm, 'kind' | 'material' | 'param' | 'piezometric'>): ProbTarget {
  if (form.kind === 'water') return form.piezometric !== undefined && form.piezometric !== null ? { water: 'piezometric_shift', piezometric: form.piezometric } : { water: 'piezometric_shift' };
  if (form.kind === 'seismic') return { seismic: 'kh' };
  return { material: form.material, param: form.param as ProbMaterialParam };
}

/** El formulario con la línea `id` elegida; `''` o `undefined` es la línea por defecto (el formulario de la v0.9, sin la clave). */
export function withWaterLine(form: VariableForm, id: string | undefined): VariableForm {
  const { piezometric: _previous, ...rest } = form;
  return id === undefined || id === '' ? rest : { ...rest, piezometric: id };
}

const NOT_A_NUMBER = (label: string): string => `${label}: escriba un número (admite coma o punto decimal)`;

/**
 * La variable del formulario. Solo falla si un campo numérico no es un número; un campo vacío se omite (el motor pide el que falta: E-11). En
 * uniforme y triangular no se escribe `sd` (el motor no lo admite), y el texto vacío de la fuente se omite.
 */
export function variableFromForm(form: VariableForm): FormOutcome<ProbVariable> {
  const errors: FieldErrors = {};
  const read = (key: 'sd' | 'min' | 'max', label: string): number | undefined => {
    const p = parseNumber(form[key]);
    if (p.kind === 'invalid') {
      errors[key] = NOT_A_NUMBER(label);
      return undefined;
    }
    return p.kind === 'ok' ? p.value : undefined;
  };
  const sd = read('sd', 'Desviación estándar');
  const min = read('min', form.dist === 'normal' || form.dist === 'lognormal' ? 'Truncar desde' : 'Mínimo');
  const max = read('max', form.dist === 'normal' || form.dist === 'lognormal' ? 'Truncar hasta' : 'Máximo');
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const out: ProbVariable = { id: form.id, target: targetOfForm(form), dist: form.dist };
  if ((form.dist === 'normal' || form.dist === 'lognormal') && sd !== undefined) out.sd = sd;
  if (min !== undefined) out.min = min;
  if (max !== undefined) out.max = max;
  const source = form.source.trim();
  if (source !== '') out.source = source;
  return { ok: true, value: out };
}

/** `sd` de la distribución con los parámetros dados: la de la propia distribución en uniforme y triangular. */
export function distributionSd(dist: ProbDist, mean: number, sd: number | null, min: number | null, max: number | null): number | null {
  if (dist === 'normal' || dist === 'lognormal') return sd;
  if (min === null || max === null) return null;
  if (dist === 'uniform') return (max - min) / Math.sqrt(12);
  // E19e.1: centrada en la moda; restar cuadrados de los valores pierde todas las cifras en una ventana angosta (R-F-01)
  const a = min - mean;
  const b = max - mean;
  return Math.sqrt((a * a + b * b - a * b) / 18);
}

/** Lectura de una variable (E19d.6): el valor del modelo y la media, la desviación y el CV de la distribución que se muestrea. */
export interface VariableStats {
  /** El valor del modelo: la media solo en normal y lognormal sin truncar, la moda en triangular, un punto del rango en uniforme (F9.2, E19c.1). */
  value: number | null;
  /** Media y desviación de la distribución que se muestrea: con truncamiento, las efectivas (las que el motor informa); `null` si falta un campo. */
  mean: number | null;
  sd: number | null;
  /** `sd / |media|` con la media de la distribución (no con el valor del modelo); `null` con media 0. */
  cv: number | null;
}

/**
 * Lectura de una variable: el valor del modelo y, aparte, la media, la desviación y el CV de la distribución que se muestrea (R-U-07). Los
 * momentos son los efectivos del motor (`effectiveMoments`, con el truncamiento de `min`, `max` y del dominio del parámetro).
 */
export function variableStats(doc: ModelDoc, v: ProbVariable): VariableStats {
  const value = probModelValue(doc, v.target);
  const param = probParamOf(v.target);
  const num = (x: number | null | undefined): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const m = value === null || param === null ? null : effectiveMoments(v.dist, param, value, num(v.sd), num(v.min), num(v.max));
  const mean = m?.mean ?? null;
  const sd = m?.sd ?? null;
  const cv = mean !== null && sd !== null && mean !== 0 ? sd / Math.abs(mean) : null;
  return { value, mean, sd, cv };
}

/** El texto de la lectura: «Valor del modelo (moda): 0,05 · Distribución que se muestrea: media 0,06667, desviación 0,03118, CV 46,77 %». */
export function variableStatsText(stats: VariableStats, dist: ProbDist, unit: string): string {
  if (stats.value === null) return 'No se puede leer el valor del modelo de este campo.';
  const u = unit ? ` ${unit}` : '';
  const head = `Valor del modelo${dist === 'triangular' ? ' (moda)' : ''}: ${displayNumber(stats.value)}${u}`;
  if (stats.mean === null || stats.sd === null) return head;
  return `${head} · Distribución que se muestrea: media ${displayNumber(stats.mean)}${u}, desviación ${displayNumber(stats.sd)}${u}${stats.cv !== null ? `, CV ${displayNumber(stats.cv * 100)} %` : ''}`;
}

// ───────────────────────── Valores por omisión ─────────────────────────

/** Desviación sugerida cuando el valor del modelo es 0 (no hay CV que aplicar), en SI; se convierte a la unidad del modelo. */
const ZERO_SD_SI: Readonly<Record<ProbParam, number>> = {
  unit_weight: 1,
  cohesion: 1,
  friction_angle: 2,
  ru: 0.05,
  undrained_strength: 1,
  strength_gradient: 0.1,
  ucs: 1000,
  gsi: 5,
  mi: 1,
  disturbance: 0.1,
  piezometric_shift: 0.5,
  kh: 0.02,
};

const FROM_SI = (quantity: ProbQuantity, v: number): number =>
  quantity === 'unitWeight' ? v * UNIT_FACTORS.unitWeight : quantity === 'stress' ? v * UNIT_FACTORS.stress : quantity === 'stressGradient' ? v * UNIT_FACTORS.stressGradient : quantity === 'length' ? v * UNIT_FACTORS.length : v;

/** Redondea a 3 cifras significativas (una desviación sugerida no pretende precisión). */
const round3 = (x: number): number => Number(x.toPrecision(3));

/** Una desviación para empezar: el 10 % del valor del modelo (CV 10 %), o un valor típico si el valor es 0. El usuario la reemplaza con sus datos. */
export function suggestSd(doc: ModelDoc, target: ProbTarget): number {
  const param = probParamOf(target);
  const mean = probModelValue(doc, target);
  if (mean !== null && Number.isFinite(mean) && mean !== 0) return round3(Math.abs(mean) * 0.1);
  if (param === null) return 1;
  const si = ZERO_SD_SI[param];
  return round3(isImperialUnits(doc.units) ? FROM_SI(probQuantityOf(target), si) : si);
}

/** Cambia la distribución de un formulario conservando lo que se pueda: de rango (uniforme, triangular) a σ y de σ a rango, con valores que contienen la media. */
export function changeDistribution(form: VariableForm, dist: ProbDist, doc: ModelDoc): VariableForm {
  const wasRange = form.dist === 'uniform' || form.dist === 'triangular';
  const isRange = dist === 'uniform' || dist === 'triangular';
  if (wasRange === isRange) return { ...form, dist };
  const target = targetOfForm(form);
  const mean = probModelValue(doc, target);
  if (isRange) {
    const sd = parseNumber(form.sd);
    const half = 2 * (sd.kind === 'ok' && sd.value > 0 ? sd.value : suggestSd(doc, target));
    const m = mean ?? 0;
    return { ...form, dist, sd: '', min: formatNumber(round3(m - half)), max: formatNumber(round3(m + half)) };
  }
  const lo = parseNumber(form.min);
  const hi = parseNumber(form.max);
  const sd = lo.kind === 'ok' && hi.kind === 'ok' && hi.value > lo.value ? round3((hi.value - lo.value) / Math.sqrt(12)) : suggestSd(doc, target);
  return { ...form, dist, sd: formatNumber(sd), min: '', max: '' };
}

// ───────────────────────── Campos disponibles ─────────────────────────

const keyOf = (t: ProbTarget): string => {
  const x = t as Record<string, unknown>;
  // La línea por defecto es `water`; cada línea con nombre, `water:<id>` (el motor las cuenta como campos distintos, E-10).
  if (x.water != null) return typeof x.piezometric === 'string' ? `water:${x.piezometric}` : 'water';
  return x.seismic != null ? 'seismic' : `material:${String(x.material)}:${String(x.param)}`;
};

/** Claves de los campos ya usados por las variables de `spec`, salvo la variable `except`. */
export function usedTargets(spec: ProbabilisticSpec | null, except = -1): Set<string> {
  const used = new Set<string>();
  (spec?.variables ?? []).forEach((v, i) => {
    if (i !== except && v?.target) used.add(keyOf(v.target));
  });
  return used;
}

export interface TargetOption {
  value: string;
  label: string;
  disabled: boolean;
  reason?: string;
}

/** Los parámetros del material `materialId` que admite una variable (filtrados por su `model`), con los ya usados deshabilitados. */
export function paramOptions(doc: ModelDoc, spec: ProbabilisticSpec | null, materialId: string, index: number): TargetOption[] {
  const mat = doc.materials.find((m) => m.id === materialId);
  if (!mat) return [];
  const model = (mat.model ?? 'mohr_coulomb') as MaterialModel;
  const used = usedTargets(spec, index);
  return PROB_MATERIAL_PARAMS.filter((p) => (PROB_PARAMS_BY_MODEL[model] ?? []).includes(p)).map((p) => {
    const taken = used.has(keyOf({ material: materialId, param: p }));
    return { value: p, label: probParamLabel(p), disabled: taken, ...(taken ? { reason: 'Ya hay una variable en este campo' } : {}) };
  });
}

/** Rótulo de un material en los selectores: «Arcilla (arcilla) · Mohr-Coulomb». */
export function materialOptionLabel(m: { id: string; name?: string; model?: MaterialModel | null }): string {
  const name = (m.name ?? '').trim();
  return `${name !== '' && name !== m.id ? `${name} (${m.id})` : m.id} · ${MATERIAL_MODEL_LABEL[m.model ?? 'mohr_coulomb']}`;
}

/** Las líneas piezométricas del modelo: la de por defecto (`water.piezometric_line`) y cada una de `water.piezometrics` (v0.10, F10.9). */
function waterLines(doc: ModelDoc): { hasDefault: boolean; named: { id: string }[] } {
  const named = (Array.isArray(doc.water?.piezometrics) ? doc.water.piezometrics : []).filter((l): l is { id: string; line: [number, number][] } => typeof l?.id === 'string');
  return { hasDefault: Array.isArray(doc.water?.piezometric_line), named };
}

/**
 * El selector de línea de una variable sobre el desplazamiento de la piezométrica (F10.9): «Línea por defecto» (el valor `''`, sin `target.piezometric`, como
 * en la v0.9) y cada línea de `water.piezometrics`. Se deshabilita la que no existe (la por defecto sin `water.piezometric_line`) y la que ya usa otra variable.
 */
export function waterLineOptions(doc: ModelDoc, spec: ProbabilisticSpec | null, index: number): TargetOption[] {
  const used = usedTargets(spec, index);
  const { hasDefault, named } = waterLines(doc);
  const taken = 'Ya hay una variable en este campo';
  const first: TargetOption = {
    value: '',
    label: 'Línea por defecto (water.piezometric_line)',
    disabled: !hasDefault || used.has('water'),
    ...(!hasDefault ? { reason: 'No hay línea por defecto (paso Agua)' } : used.has('water') ? { reason: taken } : {}),
  };
  return [first, ...named.map((l): TargetOption => ({ value: l.id, label: `Línea «${l.id}»`, disabled: used.has(`water:${l.id}`), ...(used.has(`water:${l.id}`) ? { reason: taken } : {}) }))];
}

/** Los tres tipos de campo, con la línea piezométrica deshabilitada si no existe ninguna o ya están todas usadas, y el sismo si ya está usado. */
export function kindOptions(doc: ModelDoc, spec: ProbabilisticSpec | null, index: number): { value: TargetKind; label: string; disabled: boolean; reason?: string }[] {
  const used = usedTargets(spec, index);
  const lines = waterLines(doc);
  const hasLine = lines.hasDefault || lines.named.length > 0;
  const lineFree = (lines.hasDefault && !used.has('water')) || lines.named.some((l) => !used.has(`water:${l.id}`));
  const hasFree = doc.materials.some((m) => paramOptions(doc, spec, m.id, index).some((o) => !o.disabled));
  return PROB_TARGET_KINDS.map((k) => {
    let reason: string | undefined;
    if (k.value === 'water') reason = !hasLine ? 'Requiere una línea piezométrica (paso Agua)' : !lineFree ? 'Ya hay una variable en este campo' : undefined;
    else if (k.value === 'seismic') reason = used.has('seismic') ? 'Ya hay una variable en este campo' : undefined;
    else if (!hasFree) reason = 'Todos los parámetros de los materiales ya tienen variable';
    return { ...k, disabled: reason !== undefined, ...(reason !== undefined ? { reason } : {}) };
  });
}

/** El primer campo libre en el orden natural: los parámetros de cada material (c, φ, γ, …), después la piezométrica y el sismo. `null` si no queda ninguno. */
export function nextFreeTarget(doc: ModelDoc, spec: ProbabilisticSpec | null): ProbTarget | null {
  const used = usedTargets(spec);
  const order: ProbMaterialParam[] = ['cohesion', 'friction_angle', 'undrained_strength', 'strength_gradient', 'ucs', 'gsi', 'mi', 'disturbance', 'unit_weight', 'ru'];
  for (const m of doc.materials) {
    const model = (m.model ?? 'mohr_coulomb') as MaterialModel;
    for (const p of order) {
      if ((PROB_PARAMS_BY_MODEL[model] ?? []).includes(p) && !used.has(keyOf({ material: m.id, param: p }))) return { material: m.id, param: p };
    }
  }
  const lines = waterLines(doc);
  if (lines.hasDefault && !used.has('water')) return { water: 'piezometric_shift' };
  // Sin línea por defecto (v0.10), la primera línea con nombre libre; con ella, la línea por defecto manda (como en la v0.9) y las demás se eligen en el selector.
  if (!lines.hasDefault) {
    const free = lines.named.find((l) => !used.has(`water:${l.id}`));
    if (free) return { water: 'piezometric_shift', piezometric: free.id };
  }
  if (!used.has('seismic')) return { seismic: 'kh' };
  return null;
}

const SHORT: Readonly<Record<ProbParam, string>> = {
  unit_weight: 'gamma',
  cohesion: 'c',
  friction_angle: 'phi',
  ru: 'ru',
  undrained_strength: 'su',
  strength_gradient: 'su_grad',
  ucs: 'ucs',
  gsi: 'gsi',
  mi: 'mi',
  disturbance: 'D',
  piezometric_shift: 'napa',
  kh: 'kh',
};

/** Un id para la variable: `c_arcilla`, `napa`, `kh`; con un sufijo `_2`, `_3`… si ya existe. */
export function suggestVariableId(target: ProbTarget, existing: readonly string[]): string {
  const param = probParamOf(target);
  const t = target as { material?: string; piezometric?: string | null };
  const base = param === null ? 'variable' : t.material != null ? `${SHORT[param]}_${t.material}` : param === 'piezometric_shift' && typeof t.piezometric === 'string' ? `${SHORT[param]}_${t.piezometric}` : SHORT[param];
  let id = base;
  for (let n = 2; existing.includes(id); n += 1) id = `${base}_${n}`;
  return id;
}

/** La variable que agrega «Agregar variable»: el primer campo libre, normal con CV 10 %. `null` si no queda campo. */
export function newVariable(doc: ModelDoc, spec: ProbabilisticSpec | null): ProbVariable | null {
  const target = nextFreeTarget(doc, spec);
  if (target === null) return null;
  return { id: suggestVariableId(target, (spec?.variables ?? []).map((v) => v.id)), target, dist: 'normal', sd: suggestSd(doc, target) };
}

// ───────────────────────── Operaciones sobre el bloque ─────────────────────────

/** El comando que escribe (o quita, con `null`) `analysis.probabilistic`. Un solo paso deshacible. */
export function probabilisticCommand(spec: ProbabilisticSpec | null): EditorCommand {
  return { type: 'analysis/patch', patch: { probabilistic: spec === null ? undefined : spec } };
}

/** El bloque inicial al activar la casilla: una variable sobre el primer campo libre, Monte Carlo con 1000 muestras y semilla 0. */
export function initialProbabilistic(doc: ModelDoc): ProbabilisticSpec {
  const first = newVariable(doc, null);
  return { variables: first ? [first] : [], reliability: { method: 'monte_carlo', samples: DEFAULT_SAMPLES, seed: 0 } };
}

export function addVariable(spec: ProbabilisticSpec, v: ProbVariable): ProbabilisticSpec {
  return { ...spec, variables: [...spec.variables, v] };
}

/** Reemplaza la variable `index`; si cambia su id, lo renombra también en las correlaciones. */
export function replaceVariable(spec: ProbabilisticSpec, index: number, v: ProbVariable): ProbabilisticSpec {
  const old = spec.variables[index];
  const variables = spec.variables.map((x, i) => (i === index ? v : x));
  const next: ProbabilisticSpec = { ...spec, variables };
  if (old && old.id !== v.id && spec.correlations?.some((c) => c.a === old.id || c.b === old.id)) {
    next.correlations = spec.correlations.map((c) => ({ ...c, a: c.a === old.id ? v.id : c.a, b: c.b === old.id ? v.id : c.b }));
  }
  return next;
}

/** Quita la variable `index` y las correlaciones que la nombran (quedarían apuntando a una variable que no existe: E-15). */
export function removeVariable(spec: ProbabilisticSpec, index: number): ProbabilisticSpec {
  const gone = spec.variables[index]?.id;
  const next: ProbabilisticSpec = { ...spec, variables: spec.variables.filter((_, i) => i !== index) };
  if (spec.correlations) {
    const kept = spec.correlations.filter((c) => c.a !== gone && c.b !== gone);
    if (kept.length > 0) next.correlations = kept;
    else delete next.correlations;
  }
  return next;
}

// ───────────────────────── Correlaciones ─────────────────────────

export interface CorrelationForm {
  a: string;
  b: string;
  rho: string;
}

export function correlationToForm(c: ProbCorrelation): CorrelationForm {
  return { a: c.a, b: c.b, rho: formatNumber(c.rho) };
}

export function correlationFromForm(f: CorrelationForm): FormOutcome<ProbCorrelation> {
  const p = parseNumber(f.rho);
  if (p.kind !== 'ok') return { ok: false, errors: { rho: p.kind === 'empty' ? 'Coeficiente de correlación: escriba un número de −1 a 1' : NOT_A_NUMBER('Coeficiente de correlación') } };
  return { ok: true, value: { a: f.a, b: f.b, rho: p.value } };
}

/** El primer par de variables sin correlación todavía, o `null`. */
export function nextFreePair(spec: ProbabilisticSpec): [string, string] | null {
  const ids = spec.variables.map((v) => v.id);
  const has = (a: string, b: string): boolean => (spec.correlations ?? []).some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) if (!has(ids[i]!, ids[j]!)) return [ids[i]!, ids[j]!];
  }
  return null;
}

/** Valor con que nace una correlación: −0,5, el signo habitual entre c y φ. Se edita al instante. */
export const DEFAULT_RHO = -0.5;

export function addCorrelation(spec: ProbabilisticSpec): ProbabilisticSpec {
  const pair = nextFreePair(spec);
  if (pair === null) return spec;
  return { ...spec, correlations: [...(spec.correlations ?? []), { a: pair[0], b: pair[1], rho: DEFAULT_RHO }] };
}

export function replaceCorrelation(spec: ProbabilisticSpec, index: number, c: ProbCorrelation): ProbabilisticSpec {
  return { ...spec, correlations: (spec.correlations ?? []).map((x, i) => (i === index ? c : x)) };
}

export function removeCorrelation(spec: ProbabilisticSpec, index: number): ProbabilisticSpec {
  const kept = (spec.correlations ?? []).filter((_, i) => i !== index);
  const next: ProbabilisticSpec = { ...spec };
  if (kept.length > 0) next.correlations = kept;
  else delete next.correlations;
  return next;
}

// ───────────────────────── Confiabilidad y sensibilidad ─────────────────────────

export interface ReliabilityForm {
  method: ReliabilityMethod;
  samples: string;
  seed: string;
  mode: ProbMode;
  store_samples: boolean;
}

export function reliabilityToForm(r: ReliabilitySpec): ReliabilityForm {
  return {
    method: r.method,
    samples: formatNumber(r.samples ?? null),
    seed: formatNumber(r.seed ?? null),
    mode: r.mode ?? 'fixed_surface',
    store_samples: r.store_samples === true,
  };
}

const INTEGER_ERROR = (label: string): string => `${label}: escriba un número entero, sin decimales`;

/**
 * La confiabilidad del formulario. Con Taylor no se escriben `samples`, `seed`, `mode` ni `store_samples` (el motor los rechaza: E-18, E-17).
 * Con los demás métodos, `mode` y `store_samples` solo se escriben si se apartan de su valor por omisión; `samples` y `seed`, si tienen texto.
 */
export function reliabilityFromForm(f: ReliabilityForm): FormOutcome<ReliabilitySpec> {
  const errors: FieldErrors = {};
  const out: ReliabilitySpec = { method: f.method };
  if (f.method !== 'taylor') {
    for (const [key, label] of [['samples', 'Muestras'], ['seed', 'Semilla']] as const) {
      const p = parseNumber(f[key]);
      if (p.kind === 'invalid') errors[key] = NOT_A_NUMBER(label);
      else if (p.kind === 'ok' && !Number.isInteger(p.value)) errors[key] = INTEGER_ERROR(label);
      else if (p.kind === 'ok') out[key] = p.value;
    }
    if (f.mode === 'search_per_sample') out.mode = f.mode;
    if (f.store_samples) out.store_samples = true;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: out };
}

/** Cambia el método: con Taylor se quitan los campos de muestreo; al volver a un método de muestreo nacen con sus valores por omisión explícitos. */
export function changeMethod(prev: ReliabilitySpec | null, method: ReliabilityMethod): ReliabilitySpec {
  if (method === 'taylor') return { method };
  const out: ReliabilitySpec = { method, samples: prev?.samples ?? DEFAULT_SAMPLES, seed: prev?.seed ?? 0 };
  if (prev?.mode != null) out.mode = prev.mode;
  if (prev?.store_samples != null) out.store_samples = prev.store_samples;
  return out;
}

/** Evaluaciones de la superficie por método que pide la confiabilidad: N muestras, o 2n + 1 con Taylor. */
export function evaluationCount(spec: ProbabilisticSpec): number | null {
  const r = spec.reliability;
  if (!r) return null;
  if (r.method === 'taylor') return 2 * spec.variables.length + 1;
  return r.samples ?? DEFAULT_SAMPLES;
}

export interface SensitivityForm {
  points: string;
  span_sd: string;
}

export const DEFAULT_POINTS = 11;
export const DEFAULT_SPAN_SD = 2;

export function sensitivityToForm(s: SensitivitySpec): SensitivityForm {
  return { points: formatNumber(s.points ?? null), span_sd: formatNumber(s.span_sd ?? null) };
}

/** La sensibilidad del formulario: `points` entero y `span_sd` numérico, ambos opcionales (vacío = valor por omisión). */
export function sensitivityFromForm(f: SensitivityForm): FormOutcome<SensitivitySpec> {
  const errors: FieldErrors = {};
  const out: SensitivitySpec = {};
  const pts = parseNumber(f.points);
  if (pts.kind === 'invalid') errors.points = NOT_A_NUMBER('Puntos por variable');
  else if (pts.kind === 'ok' && !Number.isInteger(pts.value)) errors.points = INTEGER_ERROR('Puntos por variable');
  else if (pts.kind === 'ok') out.points = pts.value;
  const span = parseNumber(f.span_sd);
  if (span.kind === 'invalid') errors.span_sd = NOT_A_NUMBER('Amplitud (desviaciones)');
  else if (span.kind === 'ok') out.span_sd = span.value;
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: out };
}

/** Texto del costo de la confiabilidad: cuántas evaluaciones de la superficie por método (y de la búsqueda completa en `search_per_sample`). */
export function costText(spec: ProbabilisticSpec, methodCount: number): string | null {
  const n = evaluationCount(spec);
  if (n === null) return null;
  const r = spec.reliability!;
  const methods = `${methodCount} ${methodCount === 1 ? 'método' : 'métodos'}`;
  if (r.method === 'taylor') return `Taylor: ${n} evaluaciones de la superficie por método (2 por variable y una en los valores del modelo), con ${methods}.`;
  if (r.mode === 'search_per_sample') return `${n} búsquedas completas por método, con ${methods}: es mucho más lento que con la superficie fija.`;
  return `${n} evaluaciones de la superficie por método, con ${methods}.`;
}

/**
 * Tras cambiar el campo apuntado, la desviación o el rango se vuelven a proponer para el campo nuevo (los de antes eran de otro dato y otra unidad):
 * CV 10 % del valor del modelo en normal y lognormal, y la media ± 2 desviaciones en uniforme y triangular. Sin truncamiento.
 */
export function retarget(form: VariableForm, doc: ModelDoc): VariableForm {
  const target = targetOfForm(form);
  const sd = suggestSd(doc, target);
  if (form.dist === 'uniform' || form.dist === 'triangular') {
    const m = probModelValue(doc, target) ?? 0;
    return { ...form, sd: '', min: formatNumber(round3(m - 2 * sd)), max: formatNumber(round3(m + 2 * sd)) };
  }
  return { ...form, sd: formatNumber(sd), min: '', max: '' };
}

/** Número para una lectura (no para editar): 4 cifras significativas y coma decimal. */
export function displayNumber(x: number | null | undefined): string {
  return typeof x === 'number' && Number.isFinite(x) ? formatNumber(Number(x.toPrecision(4))) : '—';
}
