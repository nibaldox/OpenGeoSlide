// Validación local de `analysis.probabilistic` (v0.9, F9.1, F9.2, F9.4, F9.6) con los textos E-01 a E-22 del motor (PROPUESTA §6, E19a).
//
// Es la portación de `ref_prob.validate_probabilistic` y de `crates/ogs-core/src/prob/validate.rs`, con el mismo orden y los mismos textos
// (`sondas/s10_errores.out.txt` es el oráculo de los textos y `probabilistic.test.ts` corre sus 38 casos), más el parámetro `strength_gradient`
// de E19a.2. El motor devuelve el primer error que encuentra; esta función devuelve **todos**, en ese orden, así que el primero es el del motor y
// el panel puede marcar cada campo. Un error de una variable no calcula las etapas que dependen de ella (la masa de su truncación).
//
// Lo que serde ya rechaza en el motor (campo desconocido, `dist` o `method` fuera de la lista, un tipo equivocado, un arreglo donde va un mapa) se
// rechaza al abrir el archivo (`ogsJson.ts`, forma estricta); aquí se supone un documento con esa forma. E-21 (resultado no finito) es del motor.

import type { Material, MaterialModel, ProbDist, ProbMaterialParam, ProbVariable, ReliabilitySpec } from '../../engine/types';
import type { ModelDoc } from '../types';
import { versionAtLeast } from '../../engine/materialModels';
import { cholesky, nextDown, nextUp, stdMass, triCdf } from './probMath';

// ---------------------------------------------------------------------------------------------------------------
// Parámetros, dominios y unidades (F9.2.1, E19a.2)
// ---------------------------------------------------------------------------------------------------------------

/** Los diez parámetros de material que admiten variable, en el orden del texto de E-07 (`ProbParam::MATERIAL` del motor). */
export const PROB_MATERIAL_PARAMS: readonly ProbMaterialParam[] = [
  'unit_weight',
  'cohesion',
  'friction_angle',
  'ru',
  'undrained_strength',
  'strength_gradient',
  'ucs',
  'gsi',
  'mi',
  'disturbance',
];

/** Parámetros que admite cada `model` (PROPUESTA §1.1, E19a.2): `unit_weight` en todos; `ru` solo en `mohr_coulomb`. */
export const PROB_PARAMS_BY_MODEL: Readonly<Record<MaterialModel, readonly ProbMaterialParam[]>> = {
  mohr_coulomb: ['unit_weight', 'cohesion', 'friction_angle', 'ru'],
  undrained: ['unit_weight', 'undrained_strength', 'strength_gradient'],
  hoek_brown: ['unit_weight', 'ucs', 'gsi', 'mi', 'disturbance'],
  shansep: ['unit_weight'],
  barton_bandis: ['unit_weight'],
  shear_normal: ['unit_weight'],
};

/** Parámetros de una variable: los de material más el desplazamiento de la piezométrica y el `kh` del sismo. */
export type ProbParam = ProbMaterialParam | 'piezometric_shift' | 'kh';

interface Domain {
  lo: number;
  hi: number;
  loOpen: boolean;
  hiOpen: boolean;
  text: string;
}

const INF = Infinity;
/** F9.2.1 con E19a.2: cada dominio es el que el motor ya acepta o uno más estricto (`ProbParam::domain`). */
export const PROB_DOMAINS: Readonly<Record<ProbParam, Domain>> = {
  unit_weight: { lo: 0, hi: INF, loOpen: true, hiOpen: false, text: '(0, ∞)' },
  cohesion: { lo: 0, hi: INF, loOpen: false, hiOpen: false, text: '[0, ∞)' },
  undrained_strength: { lo: 0, hi: INF, loOpen: false, hiOpen: false, text: '[0, ∞)' },
  friction_angle: { lo: 0, hi: 89, loOpen: false, hiOpen: false, text: '[0, 89]' },
  ru: { lo: 0, hi: 1, loOpen: false, hiOpen: true, text: '[0, 1)' },
  strength_gradient: { lo: -INF, hi: INF, loOpen: false, hiOpen: false, text: '(-∞, ∞)' },
  ucs: { lo: 0, hi: INF, loOpen: true, hiOpen: false, text: '(0, ∞)' },
  gsi: { lo: 0, hi: 100, loOpen: false, hiOpen: false, text: '[0, 100]' },
  mi: { lo: 0, hi: INF, loOpen: true, hiOpen: false, text: '(0, ∞)' },
  disturbance: { lo: 0, hi: 1, loOpen: false, hiOpen: false, text: '[0, 1]' },
  kh: { lo: 0, hi: 1, loOpen: false, hiOpen: true, text: '[0, 1)' },
  piezometric_shift: { lo: -INF, hi: INF, loOpen: false, hiOpen: false, text: '(-∞, ∞)' },
};

/** Magnitud física del campo apuntado: decide cómo se convierte `sd`, `min` y `max` entre SI e imperial (`units.ts`). */
export type ProbQuantity = 'unitWeight' | 'stress' | 'stressGradient' | 'length' | 'none';

const QUANTITY: Readonly<Record<ProbParam, ProbQuantity>> = {
  unit_weight: 'unitWeight',
  cohesion: 'stress',
  undrained_strength: 'stress',
  ucs: 'stress',
  strength_gradient: 'stressGradient',
  piezometric_shift: 'length',
  friction_angle: 'none',
  ru: 'none',
  gsi: 'none',
  mi: 'none',
  disturbance: 'none',
  kh: 'none',
};

/** El parámetro al que apunta un `target` (o `null` si el target no tiene una forma reconocible). */
export function probParamOf(target: unknown): ProbParam | null {
  if (typeof target !== 'object' || target === null) return null;
  const t = target as Record<string, unknown>;
  if (t.material != null) return typeof t.param === 'string' && (PROB_MATERIAL_PARAMS as readonly string[]).includes(t.param) ? (t.param as ProbMaterialParam) : null;
  if (t.water != null) return t.water === 'piezometric_shift' ? 'piezometric_shift' : null;
  if (t.seismic != null) return t.seismic === 'kh' ? 'kh' : null;
  return null;
}

/** La magnitud del campo apuntado por `target`; `none` (sin conversión) si no se reconoce. */
export function probQuantityOf(target: unknown): ProbQuantity {
  const p = probParamOf(target);
  return p === null ? 'none' : QUANTITY[p];
}

// ---------------------------------------------------------------------------------------------------------------
// Número como lo escribe Rust y valor del modelo (la media, F9.2)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Número como `format!("{x}")` de Rust lo escribe en los mensajes del motor: la forma más corta que vuelve exacta, siempre decimal, sin exponente
 * (`1e-12` es `0.000000000001`) y con `inf`, `-inf` y `NaN`.
 */
export function rustNumber(x: number): string {
  if (Number.isNaN(x)) return 'NaN';
  if (x === Infinity) return 'inf';
  if (x === -Infinity) return '-inf';
  if (Object.is(x, -0)) return '-0';
  const s = String(x);
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (m === null) return s;
  const [, sign, int, frac = '', exp] = m;
  const digits = `${int}${frac}`;
  const point = int!.length + Number(exp);
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return `${sign}${digits}${'0'.repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

function materialIndex(doc: ModelDoc, id: string): number {
  return (Array.isArray(doc.materials) ? doc.materials : []).findIndex((m) => m.id === id);
}

function modelOf(m: Material): string {
  return m.model ?? 'mohr_coulomb';
}

/**
 * El valor del modelo del campo apuntado: la media de la variable (F9.2). `null` si el campo no existe y el formato no da omisión. `ru` sin declarar es 0,
 * `kh` sin sismo es 0 y el desplazamiento de la piezométrica es 0 por definición. Con `strength_state = "residual"`, `cohesion` y `friction_angle` de un
 * `mohr_coulomb` con `residual` son el par residual, el que usa el análisis (E19a.2).
 */
export function probModelValue(doc: ModelDoc, target: unknown): number | null {
  const param = probParamOf(target);
  if (param === null) return null;
  if (param === 'piezometric_shift') return 0;
  if (param === 'kh') return doc.analysis?.seismic?.kh ?? 0;
  const t = target as { material: string };
  const mi = materialIndex(doc, t.material);
  if (mi < 0) return null;
  const m = doc.materials[mi]!;
  if ((param === 'cohesion' || param === 'friction_angle') && modelOf(m) === 'mohr_coulomb' && doc.analysis?.strength_state === 'residual' && m.residual != null) {
    return param === 'cohesion' ? m.residual.cohesion : m.residual.friction_angle;
  }
  const v = (m as unknown as Record<string, unknown>)[param];
  if (v === undefined || v === null) return param === 'ru' ? 0 : null;
  return typeof v === 'number' ? v : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Variable preparada: límites efectivos y masa de la truncación (E-14)
// ---------------------------------------------------------------------------------------------------------------

/** De este `q = sd/media` en adelante, `ln(1 + q²)` se calcula como `2·ln q + ln1p(1/q²)` (E19c.6). */
const LOGNORMAL_Q_BIG = 1e8;

/**
 * `(μ, s)` del logaritmo de una lognormal de media y desviación dadas, sin desbordar con un CV extremo (E19c.6, R-N-05): `s² = ln(1 + q²)` con
 * `q = sd/media` y `μ = ln(media) − s²/2`. `null` si algún parámetro no es finito (solo puede ser `q` desbordado): la validación lo convierte en E-12b.
 * Es `ref_prob._lognormal_params` y `sample::lognormal_params` del motor.
 */
export function lognormalParams(mean: number, sd: number): { mu: number; s: number } | null {
  const q = sd / mean;
  if (!Number.isFinite(q)) return null;
  const s2 = q > LOGNORMAL_Q_BIG ? 2 * Math.log(q) + Math.log1p(1 / (q * q)) : Math.log1p(q * q);
  const s = Math.sqrt(s2);
  const mu = Math.log(mean) - 0.5 * s2;
  return Number.isFinite(s2) && Number.isFinite(s) && Number.isFinite(mu) ? { mu, s } : null;
}

/** Una variable preparada (`ref_prob.Variable.prepare`): los límites efectivos, sus extremos estandarizados y la masa que queda. */
export interface PreparedVariable {
  a: number;
  b: number;
  /** Extremos en el espacio normal estándar (normal y lognormal; ±∞ en las demás). */
  za: number;
  zb: number;
  /** `F(b) − F(a)` y la masa recortada `1 − mass`, calculada en la cola que conserva la precisión (normal y lognormal). */
  mass: number;
  lost: number;
  /** Parámetros del logaritmo (solo lognormal). */
  muLn: number;
  sigLn: number;
}

/** Límites efectivos `[a, b]` (la intersección de `[min, max]` con el dominio, con un extremo abierto en el siguiente flotante) y la masa que queda. */
export function truncationMass(dist: ProbDist, param: ProbParam, value: number, sd: number | null, min: number | null, max: number | null): PreparedVariable {
  const d = PROB_DOMAINS[param];
  const domA = d.loOpen && d.lo > -INF ? nextUp(d.lo) : d.lo;
  const domB = d.hiOpen && d.hi < INF ? nextDown(d.hi) : d.hi;
  const a = min === null ? domA : Math.max(min, domA);
  const b = max === null ? domB : Math.min(max, domB);
  let mass: number;
  let lost = 0;
  let za = -INF;
  let zb = INF;
  let muLn = 0;
  let sigLn = 0;
  if (dist === 'normal') {
    const s = sd as number;
    za = a > -INF ? (a - value) / s : -INF;
    zb = b < INF ? (b - value) / s : INF;
    [mass, lost] = stdMass(za, zb);
  } else if (dist === 'lognormal') {
    // E-12b rechaza antes el par que no tiene parámetros finitos: este respaldo no se usa en una variable validada.
    ({ mu: muLn, s: sigLn } = lognormalParams(value, sd as number) ?? { mu: NaN, s: NaN });
    za = a > 0 ? (Math.log(a) - muLn) / sigLn : -INF;
    zb = b < INF ? (Math.log(b) - muLn) / sigLn : INF;
    [mass, lost] = stdMass(za, zb);
  } else if (dist === 'uniform') {
    const lo = min as number;
    const hi = max as number;
    mass = (Math.min(b, hi) - Math.max(a, lo)) / (hi - lo);
    lost = 1 - mass;
  } else {
    const lo = min as number;
    const hi = max as number;
    mass = triCdf(b, lo, value, hi) - triCdf(a, lo, value, hi);
    lost = 1 - mass;
  }
  return { a, b, za, zb, mass, lost, muLn, sigLn };
}

// ---------------------------------------------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------------------------------------------

/** Un error de la validación: el identificador de PROPUESTA §6 (`E-11b`), el texto del motor (sin el prefijo `InvalidModel: `) y el puntero JSON. */
export interface ProbIssue {
  id: string;
  text: string;
  path: string;
  /** El `id` de la variable a la que se refiere, si es de una. */
  variable?: string;
}

const BASE = '/analysis/probabilistic';

/**
 * Los espacios de `char::is_whitespace` de Rust (la propiedad Unicode White_Space): U+0009 a U+000D, U+0020, U+0085, U+00A0, U+1680, U+2000 a U+200A,
 * U+2028, U+2029, U+202F, U+205F y U+3000. No es `String.prototype.trim` (quita U+FEFF y no U+0085): el motor, la referencia y la web usan esta lista (E19d.8).
 */
const RUST_SPACE = '\\t-\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const EDGE_SPACE = new RegExp(`^[${RUST_SPACE}]|[${RUST_SPACE}]$`);

/** ¿`id` empieza o termina con un espacio? (E-04, E19d.8). */
export function hasEdgeSpace(id: string): boolean {
  return EDGE_SPACE.test(id);
}
const MIN_SAMPLES = 10;
const MAX_SAMPLES = 100_000;
const MAX_SEED = 9_007_199_254_740_991;
const MIN_POINTS = 3;
const MAX_POINTS = 101;
const MAX_SPAN_SD = 5;
const MASS_MIN = 1e-12;
/** `samples` por omisión (F9.4). */
export const DEFAULT_SAMPLES = 1000;

/** Lista de E-07: los diez parámetros, en el orden del motor. */
const ALLOWED = PROB_MATERIAL_PARAMS.join(', ');

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (v: unknown): boolean => v !== undefined && v !== null;
const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const rust = (v: unknown): string => (typeof v === 'number' ? rustNumber(v) : String(v));

/** F10.9: la causa de un campo del agua de la 0.10 que no es una variable aleatoria, por el nombre que el objetivo le da como `param` de un material (`not_random_water_data` del motor). */
const NOT_RANDOM_WATER_DATA: Readonly<Record<string, string>> = {
  hu: 'Hu es un dato de la fuente de presión del material y no una variable aleatoria',
  bbar: 'B̄ es un dato del material y no una variable aleatoria',
  bbar_fill: 'bbar_fill es una opción del material y no una variable aleatoria',
  pore_grid: 'las grillas de presión de poros son datos y no variables aleatorias',
  piezometric: 'la fuente de presión de un material es una elección y no una variable aleatoria (para desplazar una línea usa target.water)',
};

/** F10.9: los `target.water` que el motor explica («no es una variable aleatoria: hu, B̄ y las grillas son datos»). */
const NOT_RANDOM_TARGET_WATER: readonly string[] = ['hu', 'bbar', 'pore_grid', 'pore_grids'];

/**
 * Valida `analysis.probabilistic` en el orden de PROPUESTA §6 y devuelve todos los errores; el primero es el que da el motor. Sin el bloque, no hay
 * errores. Con una versión distinta de «0.9» el único error es E-01 (el motor se detiene ahí: nada de lo demás se evalúa).
 */
export function validateProbabilistic(doc: ModelDoc): ProbIssue[] {
  const spec = doc.analysis?.probabilistic;
  if (!has(spec) || !isObj(spec)) return [];
  const out: ProbIssue[] = [];
  const push = (id: string, text: string, path: string, variable?: string): void => {
    out.push(variable === undefined ? { id, text, path } : { id, text, path, variable });
  };
  if (!versionAtLeast(doc.version, '0.9')) {
    push('E-01', 'analysis.probabilistic requiere version "0.9"', BASE);
    return out;
  }
  const variables: ProbVariable[] = Array.isArray(spec.variables) ? (spec.variables as ProbVariable[]) : [];
  if (variables.length === 0) push('E-02', 'analysis.probabilistic.variables está vacío', `${BASE}/variables`);
  if (!has(spec.reliability) && !has(spec.sensitivity)) push('E-03', 'analysis.probabilistic requiere reliability, sensitivity o ambos', BASE);

  // Por variable, en orden: E-04 a E-13. Cada variable se detiene en su primer error (lo que sigue depende de lo anterior).
  interface Ready {
    index: number;
    id: string;
    param: ProbParam;
    dist: ProbDist;
    value: number;
    sd: number | null;
    min: number | null;
    max: number | null;
  }
  const ready: Ready[] = [];
  const failed = new Set<number>();
  const seen: { key: string; id: string }[] = [];
  const ids: string[] = [];
  variables.forEach((v, i) => {
    const vb = `${BASE}/variables/${i}`;
    const id = typeof v?.id === 'string' ? v.id : '';
    const fail = (eid: string, text: string, path: string): void => {
      failed.add(i);
      push(eid, text, path, id);
    };
    if (id === '' || hasEdgeSpace(id)) {
      fail('E-04', `el id de la variable ${i} está vacío o tiene espacios al inicio o al final`, `${vb}/id`);
      ids.push(id);
      return;
    }
    const duplicated = ids.includes(id);
    ids.push(id);
    if (duplicated) return fail('E-04b', `id de variable duplicado: '${id}'`, `${vb}/id`);
    const t: Record<string, unknown> = isObj(v.target) ? v.target : {};
    const forms = (['material', 'water', 'seismic'] as const).filter((k) => has(t[k]));
    if (forms.length !== 1 || (forms[0] === 'material') !== has(t.param)) {
      return fail('E-05', `la variable '${id}' debe tener exactamente un target: {material, param}, {water} o {seismic}`, `${vb}/target`);
    }
    // F10.9: `target.piezometric` (el id de la línea con nombre que se desplaza) solo va con `target.water`.
    if (has(t.piezometric) && forms[0] !== 'water') {
      return fail('E-09p', `la variable '${id}': target.piezometric solo se admite con target.water`, `${vb}/target/piezometric`);
    }
    let param: ProbParam;
    let key: string;
    if (forms[0] === 'material') {
      const mid = String(t.material);
      const mi = materialIndex(doc, mid);
      if (mi < 0) return fail('E-06', `la variable '${id}' usa el material '${mid}', que no existe`, `${vb}/target/material`);
      const mat = doc.materials[mi]!;
      const p = String(t.param);
      if (!(PROB_MATERIAL_PARAMS as readonly string[]).includes(p)) {
        // F10.9: los datos del agua de la 0.10 no son variables aleatorias y el texto dice cuál es la causa (`not_random_water_data` del motor).
        const cause = NOT_RANDOM_WATER_DATA[p];
        if (cause !== undefined) return fail('E-07', `el parámetro '${p}' de la variable '${id}' no admite variables aleatorias en la versión 0.10: ${cause} (admite: ${ALLOWED})`, `${vb}/target/param`);
        // K1-02: la versión es la del documento (la 0.9 sigue diciendo 0.9).
        return fail('E-07', `el parámetro '${p}' de la variable '${id}' no admite variables aleatorias en la versión ${doc.version} (admite: ${ALLOWED})`, `${vb}/target/param`);
      }
      const model = modelOf(mat) as MaterialModel;
      if (!(PROB_PARAMS_BY_MODEL[model] ?? []).includes(p as ProbMaterialParam)) {
        return fail('E-08', `la variable '${id}': el material '${mat.id}' con model "${model}" no admite el parámetro '${p}'`, `${vb}/target/param`);
      }
      param = p as ProbMaterialParam;
      key = `material\u0000${mid}\u0000${p}`;
    } else if (forms[0] === 'water') {
      if (t.water !== 'piezometric_shift') {
        // F10.9: hu, B̄ y las grillas son datos, no variables aleatorias.
        // O-4.2: `bbar_fill` es una opción del material: lleva la causa que tiene como `param`.
        const why =
          typeof t.water === 'string' && NOT_RANDOM_TARGET_WATER.includes(t.water)
            ? ` ('${t.water}' no es una variable aleatoria: hu, B̄ y las grillas son datos)`
            : t.water === 'bbar_fill'
              ? ` (${NOT_RANDOM_WATER_DATA.bbar_fill})`
              : '';
        return fail('E-09', `la variable '${id}': el target water solo admite \"piezometric_shift\"${why}`, `${vb}/target`);
      }
      if (has(t.piezometric)) {
        // F10.9: la línea con nombre; la de por defecto no hace falta. El motor la busca por id en `water.piezometrics`.
        const pid = String(t.piezometric);
        // `dry` no es una línea (es «sin presión»): no hay nada que desplazar. El motor lo dice antes que «no existe».
        if (pid === 'dry') return fail('E-09d', `la variable '${id}': piezometric \"dry\" no es una línea (es «sin presión»): no hay nada que desplazar`, `${vb}/target/piezometric`);
        const lines = Array.isArray(doc.water?.piezometrics) ? doc.water.piezometrics : [];
        if (!lines.some((l) => l?.id === pid)) return fail('E-09c', `la variable '${id}': la piezométrica '${pid}' no existe en water.piezometrics`, `${vb}/target/piezometric`);
        param = 'piezometric_shift';
        key = `water\u0000${pid}`;
      } else {
        const line = doc.water?.piezometric_line;
        if (!has(line)) return fail('E-09b', `la variable '${id}': water.piezometric_shift requiere water.piezometric_line`, `${vb}/target`);
        param = 'piezometric_shift';
        key = 'water';
      }
    } else {
      if (t.seismic !== 'kh') return fail('E-09', `la variable '${id}': el target seismic solo admite "kh"`, `${vb}/target`);
      param = 'kh';
      key = 'seismic';
    }
    const first = seen.find((s) => s.key === key);
    if (first) return fail('E-10', `las variables '${first.id}' y '${id}' apuntan al mismo campo`, `${vb}/target`);
    seen.push({ key, id });

    const dist = v.dist as ProbDist;
    const sd = num(v.sd);
    const mn = num(v.min);
    const mx = num(v.max);
    if (dist === 'normal' || dist === 'lognormal') {
      if (!has(v.sd)) return fail('E-11', `la variable '${id}' con dist "${dist}" requiere el campo 'sd'`, `${vb}/sd`);
      if (!(sd !== null && Number.isFinite(sd) && sd > 0)) return fail('E-11b', `la variable '${id}': sd debe ser finita y > 0, no ${rust(v.sd)}`, `${vb}/sd`);
    } else if (dist === 'uniform' || dist === 'triangular') {
      if (has(v.sd)) return fail('E-11', `la variable '${id}' con dist "${dist}" no admite el campo 'sd'`, `${vb}/sd`);
      for (const f of ['min', 'max'] as const) {
        if (!has(v[f])) return fail('E-11', `la variable '${id}' con dist "${dist}" requiere el campo '${f}'`, `${vb}/${f}`);
      }
    } else {
      return fail('E-11', `la variable '${id}' tiene una dist desconocida: "${String(v.dist)}"`, `${vb}/dist`);
    }
    if ([mn, mx].some((x) => x !== null && !Number.isFinite(x))) return fail('E-11c', `la variable '${id}': min y max deben ser finitos`, `${vb}/min`);
    if (mn !== null && mx !== null && !(mn < mx)) {
      return fail('E-11c', `la variable '${id}': min debe ser menor que max (${rustNumber(mn)} y ${rustNumber(mx)})`, `${vb}/min`);
    }
    const value = probModelValue(doc, t);
    if (value === null) return fail('E-13n', `la variable '${id}': el campo apuntado no tiene valor en el modelo`, `${vb}/target`);
    if (dist === 'lognormal' && !(value > 0)) {
      return fail('E-12', `la variable '${id}' es lognormal: el valor del modelo (${rustNumber(value)}) debe ser > 0`, `${vb}/dist`);
    }
    if (dist === 'lognormal' && lognormalParams(value, sd as number) === null) {
      return fail('E-12b', `la variable '${id}' es lognormal: la desviación (${rustNumber(sd as number)}) es demasiado grande para la media (${rustNumber(value)})`, `${vb}/sd`);
    }
    const d = PROB_DOMAINS[param];
    if (value < d.lo || (d.loOpen && value === d.lo) || value > d.hi || (d.hiOpen && value === d.hi)) {
      return fail('E-13', `la variable '${id}': el valor del modelo (${rustNumber(value)}) está fuera del dominio de ${param}: ${d.text}`, `${vb}/target`);
    }
    if ((mn !== null && value < mn) || (mx !== null && value > mx)) {
      return fail(
        'E-13',
        `la variable '${id}': el valor del modelo (${rustNumber(value)}) está fuera de [min, max] = [${mn !== null ? rustNumber(mn) : '-∞'}, ${mx !== null ? rustNumber(mx) : '∞'}]`,
        `${vb}/${mn !== null && value < mn ? 'min' : 'max'}`,
      );
    }
    ready.push({ index: i, id, param, dist, value, sd, min: mn, max: mx });
  });

  // E-14: la masa de la truncación de cada variable (después de recorrer todas, como el motor).
  for (const r of ready) {
    const { mass } = truncationMass(r.dist, r.param, r.value, r.sd, r.min, r.max);
    if (!(mass >= MASS_MIN)) {
      failed.add(r.index);
      push('E-14', `la truncación de la variable '${r.id}' deja una probabilidad nula (F(max) − F(min) < 1e-12)`, `${BASE}/variables/${r.index}/min`, r.id);
    }
  }

  // E-15 y E-16: correlaciones.
  const pairs = Array.isArray(spec.correlations) ? (spec.correlations as { a: string; b: string; rho: number }[]) : [];
  const pairsOk = validateCorrelations(pairs, ids, variables, failed, push);

  const rel = isObj(spec.reliability) ? (spec.reliability as unknown as ReliabilitySpec) : null;
  if (rel !== null) validateReliability(doc, rel, push);

  const sens = isObj(spec.sensitivity) ? spec.sensitivity : null;
  if (sens !== null) {
    const points = num(sens.points);
    if (has(sens.points) && !(points !== null && Number.isInteger(points) && points >= MIN_POINTS && points <= MAX_POINTS && points % 2 === 1)) {
      push('E-20', `analysis.probabilistic.sensitivity.points debe ser impar y estar en [${MIN_POINTS}, ${MAX_POINTS}], no ${rust(sens.points)}`, `${BASE}/sensitivity/points`);
    }
    const span = num(sens.span_sd);
    if (has(sens.span_sd) && !(span !== null && Number.isFinite(span) && span > 0 && span <= MAX_SPAN_SD)) {
      push('E-20', `analysis.probabilistic.sensitivity.span_sd debe ser finito y estar en (0, ${MAX_SPAN_SD}], no ${rust(sens.span_sd)}`, `${BASE}/sensitivity/span_sd`);
    }
  }

  // E-22: hipercubo latino con correlaciones (la última comprobación, como en la referencia).
  if (rel !== null && rel.method === 'latin_hypercube' && pairs.length > 0 && pairsOk) {
    const correlated = new Set<string>();
    for (const p of pairs) {
      correlated.add(p.a);
      correlated.add(p.b);
    }
    const n = num(rel.samples) ?? DEFAULT_SAMPLES;
    if (n <= correlated.size + 1) {
      push('E-22', `latin_hypercube con correlaciones necesita más muestras que variables correlacionadas (${correlated.size} variables, samples = ${n})`, `${BASE}/reliability/samples`);
    }
  }
  return out;
}

/** E-15 y E-16. Devuelve `false` si hubo algún error de correlación. */
function validateCorrelations(
  pairs: readonly { a: string; b: string; rho: number }[],
  ids: readonly string[],
  variables: readonly ProbVariable[],
  failed: ReadonlySet<number>,
  push: (id: string, text: string, path: string, variable?: string) => void,
): boolean {
  let ok = true;
  const seenPairs: [string, string][] = [];
  const cb = (i: number): string => `${BASE}/correlations/${i}`;
  pairs.forEach((p, i) => {
    const bad = (id: string, text: string, path: string): void => {
      ok = false;
      push(id, text, path);
    };
    for (const side of ['a', 'b'] as const) {
      if (!ids.includes(p[side])) {
        bad('E-15', `la correlación ${i} nombra la variable '${p[side]}', que no existe`, `${cb(i)}/${side}`);
        return;
      }
    }
    if (p.a === p.b) return bad('E-15', `la correlación ${i} une la variable '${p.a}' consigo misma`, `${cb(i)}/b`);
    if (!(typeof p.rho === 'number' && Number.isFinite(p.rho) && p.rho > -1 && p.rho < 1)) {
      return bad('E-15', `la correlación ${i} debe tener rho finito en (-1, 1), no ${rust(p.rho)}`, `${cb(i)}/rho`);
    }
    if (seenPairs.some(([a, b]) => (a === p.a && b === p.b) || (a === p.b && b === p.a))) {
      return bad('E-15', `el par ('${p.a}', '${p.b}') está repetido en analysis.probabilistic.correlations`, `${cb(i)}/b`);
    }
    seenPairs.push([p.a, p.b]);
  });
  // E-16 solo tiene sentido con todas las variables válidas: la matriz se arma con sus posiciones.
  if (ok && pairs.length > 0 && failed.size === 0) {
    const n = variables.length;
    const r: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j): number => (i === j ? 1 : 0)));
    for (const p of pairs) {
      const i = ids.indexOf(p.a);
      const j = ids.indexOf(p.b);
      r[i]![j] = p.rho;
      r[j]![i] = p.rho;
    }
    if (cholesky(r) === null) {
      ok = false;
      const list = pairs.map((p) => `${p.a}~${p.b} = ${rustNumber(p.rho)}`).join(', ');
      push('E-16', `la matriz de correlación no es definida positiva (pares: ${list})`, `${BASE}/correlations`);
    }
  }
  return ok;
}

/** E-18, E-18b, E-19 y E-17, en ese orden. */
function validateReliability(doc: ModelDoc, rel: ReliabilitySpec, push: (id: string, text: string, path: string, variable?: string) => void): void {
  const rb = `${BASE}/reliability`;
  const taylor = rel.method === 'taylor';
  if (taylor) {
    for (const f of ['samples', 'seed', 'store_samples'] as const) {
      if (has(rel[f])) push('E-18', `analysis.probabilistic.reliability.${f} no se admite con method "taylor"`, `${rb}/${f}`);
    }
  }
  const n = num(rel.samples);
  if (has(rel.samples) && !(n !== null && Number.isInteger(n) && n >= MIN_SAMPLES && n <= MAX_SAMPLES)) {
    push('E-18b', `analysis.probabilistic.reliability.samples debe estar en [${MIN_SAMPLES}, ${MAX_SAMPLES}], no ${rust(rel.samples)}`, `${rb}/samples`);
  }
  const seed = num(rel.seed);
  if (has(rel.seed) && !(seed !== null && Number.isInteger(seed) && seed >= 0 && seed <= MAX_SEED)) {
    push('E-19', `analysis.probabilistic.reliability.seed debe estar en [0, ${MAX_SEED}], no ${rust(rel.seed)}`, `${rb}/seed`);
  }
  if (rel.mode === 'search_per_sample') {
    if (taylor) push('E-17', 'analysis.probabilistic.reliability.mode "search_per_sample" no se admite con method "taylor"', `${rb}/mode`);
    else if (!has(doc.analysis?.search)) push('E-17', 'analysis.probabilistic.reliability.mode "search_per_sample" requiere analysis.search', `${rb}/mode`);
  }
}
