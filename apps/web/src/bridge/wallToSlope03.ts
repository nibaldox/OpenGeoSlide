// Puente muro continuo anclado 0.3 → talud 0.10 (MB3-D2, E6 D-3 y E7). Lógica pura, sin React ni WASM ni nada del editor: del documento
// `.ogw.json` 0.3 y de su informe de `ogs wall` arma el `.ogs.json` 0.10 de la estabilidad global con el motor de taludes.
//
// Es el port a TypeScript de `slope_from_wall` de `verification/wall/prototypes/mb3_bridge_proto.py`, que es la especificación
// ejecutable: las mismas reglas, los mismos mensajes de error, el mismo orden de claves y la misma aritmética. La paridad se prueba
// contra el fixture que genera el prototipo (`data/mb3_bridge_fixture.json`, `wallToSlope03.parity.test.ts`). Los nombres de las
// opciones y de los campos son los del prototipo (snake_case), para pasarle al puente los `params` del fixture tal cual.
//
// Ejes (los del puente 0.9, `wallToSlope.ts`): la cara expuesta del muro en x = 0, el terreno retenido a la izquierda (x < 0) y la
// excavación a la derecha; la cota 0 es el sello y la superficie retenida está en y = H. Una profundidad `z` desde el terreno retenido
// es la cota y = H − z.
//
// **No está conectado a la interfaz.** El editor y la página de la 0.3 son de MB3-E: hasta entonces ningún módulo de la aplicación
// importa este archivo (ni `requiredShear03.ts` ni `anchoredWall.ts`), así que no entra en ningún chunk y el JS inicial de la página
// de muros no crece (una prueba lo vigila). `wallToSlope.ts` (el puente 0.9) rechaza `anchored_wall` con un mensaje claro y no lo
// importa: precedente, el de `earth_thrust`.

import type { Model } from '../engine/types';
import { table6Row } from '../wall/form';

// ── errores ────────────────────────────────────────────────────────────────────────────────────────────────

/** El puente no puede armar el talud: datos que faltan o diseño no factible (`BridgeError` del prototipo). */
export class BridgeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BridgeError';
  }
}

/** El documento 0.3 es inválido: el texto empieza por la ruta del campo (`ModelError` del prototipo, de `mb3_proto.py`). */
export class ModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelError';
  }
}

// ── constantes (las del prototipo) ─────────────────────────────────────────────────────────────────────────

/** Dovelas y malla de la búsqueda (las del puente 0.9: `SLICES` y `SEARCH_GRID` de `wallToSlope.ts`). */
export const SLICES = 50;
export const SEARCH_GRID = 30;
export const METHODS: readonly string[] = ['bishop', 'spencer', 'morgenstern_price'];
/** Separación de la entrada detrás de la cara del muro y de la salida delante de ella, m. */
export const ENTRY_MARGIN = 0.5;
export const EXIT_MARGIN = 0.1;
/** Id de la piezométrica de la napa de atrás, si está a otro nivel que el lado excavado. */
export const BACK_WATER = 'napa-detras';
/** El modelo baja bajo el pie del muro lo mayor entre H y este valor, m. */
export const BOTTOM_MIN = 5.0;
export const GAMMA_W = 9.81;
const EMBEDMENT_METHODS: readonly string[] = ['none', 'given'];
const SIDES = ['detras', 'delante'] as const;
type Side = (typeof SIDES)[number];

export const NOTE =
  'Talud creado desde un muro continuo anclado (.ogw.json 0.3) para revisar su estabilidad global con el motor de taludes, sin cambiar el muro. ' +
  'El muro es una sheet_pile pasiva con una fuerza de corte dada (el talud no la calcula) y los anclajes son refuerzos activos con la carga de ' +
  'diseño del informe. No reemplaza el diseño estructural del muro ni la capacidad de soporte.';

// ── utilidades que reproducen a Python ─────────────────────────────────────────────────────────────────────

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
/** `isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)`. */
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const has = (o: Rec, key: string): boolean => Object.prototype.hasOwnProperty.call(o, key);
/** `o.get(key, default)`: la clave presente con `null` vale `null`, no el valor por omisión. */
const getOr = (o: Rec, key: string, fallback: unknown): unknown => (has(o, key) ? o[key] : fallback);
const getNone = (o: Rec, key: string): unknown => (has(o, key) ? o[key] : null);
const isNone = (v: unknown): boolean => v === null || v === undefined;

/** La verdad de Python: `None`, `False`, 0, `""`, `[]` y `{}` son falsos. */
function truthy(v: unknown): boolean {
  if (v === null || v === undefined || v === false || v === 0 || v === '') return false;
  if (typeof v === 'number' && Number.isNaN(v)) return false;
  if (Array.isArray(v)) return v.length > 0;
  if (isRec(v)) return Object.keys(v).length > 0;
  return true;
}

/** `round(x, d)` de Python: el valor binario exacto, con los empates (solo los múltiplos impares de 1/2^(d+1)) al par. */
function roundHalfEven(x: number, d: number): number {
  const scaled = x * 2 ** (d + 1);
  if (Number.isInteger(scaled) && Math.abs(scaled) % 2 === 1) {
    const t = x * 10 ** d; // exacto: x es diádico y pequeño
    const f = Math.floor(t);
    return (f % 2 === 0 ? f : f + 1) / 10 ** d;
  }
  return Number(x.toFixed(d));
}

/** `round(float(v), 6) + 0.0`: quita el ruido de coma flotante de las diferencias de cotas (y el −0). */
export function clean(v: number): number {
  return roundHalfEven(v, 6) + 0;
}

/** `str(float)` de Python para las cifras de los mensajes: un entero lleva `.0`. */
function pyFloat(x: number): string {
  if (Number.isInteger(x) && Math.abs(x) < 1e16) return `${x}.0`;
  return String(x);
}

/** `f"{x:.{d}f}"`: como `toFixed`, con los empates exactos al par. */
function pyFixed(x: number, d: number): string {
  const scaled = x * 2 ** (d + 1);
  if (Number.isInteger(scaled) && Math.abs(scaled) % 2 === 1) return roundHalfEven(x, d).toFixed(d);
  return x.toFixed(d);
}

/** `str(x)` de Python para un valor de JSON dentro de un f-string: `None`, `True`/`False` y el resto como texto. */
function pyStr(x: unknown): string {
  return x === null || x === undefined ? 'None' : typeof x === 'boolean' ? (x ? 'True' : 'False') : String(x);
}

/** `f"{x:g}"` de Python (seis cifras significativas). */
function pyG(x: number): string {
  if (x === 0) return '0';
  const exponent = Math.floor(Math.log10(Math.abs(Number(x.toPrecision(6)))));
  if (exponent < -4 || exponent >= 6) {
    const [mantissa, power] = x.toExponential(5).split('e') as [string, string];
    const trimmed = mantissa.includes('.') ? mantissa.replace(/0+$/, '').replace(/\.$/, '') : mantissa;
    const n = Number(power);
    return `${trimmed}e${n < 0 ? '-' : '+'}${String(Math.abs(n)).padStart(2, '0')}`;
  }
  return String(Number(x.toPrecision(6)));
}

/** `repr(key)` de Python de una clave de `material_overrides`: un texto entre comillas simples, o el número. */
const pyKey = (key: string | number): string => (typeof key === 'number' ? String(key) : `'${key.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);

// ── el documento 0.3 (`normalize` de mb3_proto.py: solo lo que lee el puente, con sus mismas validaciones) ───

function need(cond: boolean, path: string, msg: string): void {
  if (!cond) throw new ModelError(`${path}: ${msg}`);
}

/** `_number` de `mb3_proto.py`: un número finito con cota inferior (estricta o no) y superior opcionales. */
function number(value: unknown, path: string, lo: number | null = null, hi: number | null = null, loStrict = false): number {
  need(isNumber(value), path, 'debe ser un número finito');
  const v = value as number;
  if (lo !== null) need(loStrict ? v > lo : v >= lo, path, `debe ser ${loStrict ? '>' : '≥'} ${pyFloat(lo)}`);
  if (hi !== null) need(v <= hi, path, `debe ser ≤ ${pyFloat(hi)}`);
  return v;
}

/** Un campo que `mb3_proto.py` lee con `.get`: debe ser un objeto (en Python un valor que no lo es rompe con `AttributeError`). */
function obj(value: unknown, path: string): Rec {
  need(isRec(value), path, 'debe ser un objeto');
  return value as Rec;
}

interface Stratum {
  name: unknown;
  top: number;
  bottom: number;
  gamma: number;
  gamma_sat: number;
  phi: number;
  q_bond: number | null;
  bond_allowed: boolean;
}

interface AnchorRow {
  depth: number;
  theta: number;
  spacing: number;
  q_u: number | null;
  by_stratum: boolean;
  fs: number;
  lb_min: number;
  lb_max: number | null;
  lb_step: number | null;
  lf_min: number;
  margin: unknown;
  start: unknown;
}

/** El modelo del documento 0.3 con los valores por omisión resueltos. */
export interface WallModel03 {
  h: number;
  a_prof: number | null;
  construction: unknown;
  embedment: unknown;
  strata: Stratum[];
  gw: number;
  zw: number | null;
  ze: number | null;
  q: number;
  coef: unknown;
  coef_defaulted: boolean;
  rows: AnchorRow[];
  min_cover: number;
  smts: number | null;
  plane_phi: unknown;
}

/** Valida el documento 0.3 y devuelve el modelo (`normalize` de `mb3_proto.py`). Lanza `ModelError` con el mismo texto. */
export function normalize(doc: unknown): WallModel03 {
  need(isRec(doc), '', 'la raíz debe ser un objeto');
  const d = doc as Rec;
  need(d.format === 'opengeoslide-wall', 'format', 'debe ser opengeoslide-wall');
  need(d.version === '0.3', 'version', 'el prototipo solo lee la 0.3');
  const wall = obj(getOr(d, 'wall', {}), 'wall');
  need(wall.type === 'anchored_wall', 'wall.type', 'debe ser anchored_wall');
  const h = number(getNone(wall, 'height'), 'wall.height', 0.0, null, true);
  const profile = getNone(wall, 'profile_spacing');
  const aProf = isNone(profile) ? null : number(profile, 'wall.profile_spacing', 0.0, null, true);

  const ground = obj(getOr(d, 'ground', {}), 'ground');
  const strataIn = getNone(ground, 'strata');
  need(Array.isArray(strataIn) && strataIn.length > 0, 'ground.strata', 'debe tener al menos un estrato');
  const strata: Stratum[] = [];
  (strataIn as unknown[]).forEach((raw, i) => {
    const p = `ground.strata[${i}]`;
    const s = obj(raw, p);
    const top = number(getNone(s, 'top_depth'), `${p}.top_depth`, 0.0);
    const gamma = number(getNone(s, 'unit_weight'), `${p}.unit_weight`, 0.0, null, true);
    const gsat = number(getOr(s, 'unit_weight_sat', gamma), `${p}.unit_weight_sat`, 0.0, null, true);
    const phi = number(getNone(s, 'friction_angle'), `${p}.friction_angle`, 0.0, 89.0);
    need(number(getOr(s, 'cohesion', 0.0), `${p}.cohesion`, 0.0) === 0.0, `${p}.cohesion`, 'el prototipo (como la 0.3 propuesta) solo admite c′ = 0');
    const qb = getNone(s, 'bond_ultimate_transfer');
    strata.push({
      name: getOr(s, 'name', `estrato ${i + 1}`),
      top,
      bottom: Infinity,
      gamma,
      gamma_sat: gsat,
      phi,
      q_bond: isNone(qb) ? null : number(qb, `${p}.bond_ultimate_transfer`, 0.0),
      bond_allowed: truthy(getOr(s, 'bond_allowed', true)),
    });
  });
  need(strata[0]!.top === 0.0, 'ground.strata[0].top_depth', 'el primer estrato empieza en 0');
  for (let i = 0; i + 1 < strata.length; i += 1) {
    need(strata[i + 1]!.top > strata[i]!.top, `ground.strata[${i + 1}].top_depth`, 'deben ir en orden creciente');
    strata[i]!.bottom = strata[i + 1]!.top;
  }
  strata[strata.length - 1]!.bottom = Infinity;

  let water: unknown = getNone(ground, 'water');
  if (water === 'none') water = null; // como en la 0.1 y la 0.2
  let gw = GAMMA_W;
  let zw: number | null = null;
  let ze: number | null = null;
  if (truthy(water)) {
    const w = obj(water, 'ground.water');
    gw = number(getOr(w, 'unit_weight', GAMMA_W), 'ground.water.unit_weight', 0.0, null, true);
    zw = number(getNone(w, 'table_depth'), 'ground.water.table_depth', 0.0);
    if (zw < h) {
      // una napa bajo el sello no actúa sobre la altura excavada
      ze = number(getOr(w, 'excavation_depth', h), 'ground.water.excavation_depth', 0.0);
      need(zw <= ze && ze <= h + 1e-12, 'ground.water.excavation_depth', 'debe estar entre table_depth y height (el agua del lado excavado no sube sobre la de atrás)');
      ze = Math.min(ze, h);
    } else {
      zw = null;
    }
  }
  const sur = obj(getOr(ground, 'surcharge', {}), 'ground.surcharge');
  const q = number(getOr(sur, 'pressure', 0.0), 'ground.surcharge.pressure', 0.0);
  let coef: unknown = getNone(sur, 'coefficient');
  let defaulted = false;
  if (isNone(coef)) {
    need(q === 0.0, 'ground.surcharge.coefficient', 'es obligatorio (decisión 1): "ka", "k0" o un número');
    coef = 'ka';
    defaulted = q !== 0.0;
  }
  need(coef === 'ka' || coef === 'k0' || (typeof coef === 'number' && coef >= 0), 'ground.surcharge.coefficient', 'debe ser "ka", "k0" o un número ≥ 0');

  const anc = obj(getOr(d, 'anchors', {}), 'anchors');
  const rowsIn = getNone(anc, 'rows');
  need(Array.isArray(rowsIn) && rowsIn.length > 0, 'anchors.rows', 'debe tener al menos una fila');
  const commonBond = obj(getOr(anc, 'bond', {}), 'anchors.bond');
  const commonUnb = obj(getOr(anc, 'unbonded', {}), 'anchors.unbonded');
  const rows: AnchorRow[] = [];
  (rowsIn as unknown[]).forEach((raw, i) => {
    const p = `anchors.rows[${i}]`;
    const r = obj(raw, p);
    const bond: Rec = { ...commonBond, ...obj(getOr(r, 'bond', {}), `${p}.bond`) };
    const unb: Rec = { ...commonUnb, ...obj(getOr(r, 'unbonded', {}), `${p}.unbonded`) };
    const depth = number(getNone(r, 'depth'), `${p}.depth`, 0.0, null, true);
    need(depth < h, `${p}.depth`, 'debe ser menor que wall.height');
    need(rows.length === 0 || depth > rows[rows.length - 1]!.depth, `${p}.depth`, 'deben ir en orden creciente');
    const byStratum = truthy(getOr(bond, 'by_stratum', false));
    const qu = getNone(bond, 'ultimate_transfer');
    need(byStratum || !isNone(qu), `${p}.bond`, 'falta ultimate_transfer (o by_stratum)');
    // MB3-E18-1: la tabla 6 de FHWA como `ultimate_transfer` (`_table6`): la ruta de la fila si la fila trae el suyo, y si no la común.
    let qTable: number | undefined;
    if (isRec(qu) && !byStratum) {
      const tp = has(obj(getOr(r, 'bond', {}), `${p}.bond`), 'ultimate_transfer') ? `${p}.bond.ultimate_transfer` : 'anchors.bond.ultimate_transfer';
      need(qu.table === 'fhwa_table_6', `${tp}.table`, 'debe ser fhwa_table_6');
      const t6 = table6Row(qu.soil, qu.density);
      need(t6 !== undefined, tp, `combinación no válida de la tabla 6 de FHWA: soil "${pyStr(qu.soil)}" con density "${pyStr(qu.density)}"`);
      if (!isNone(getNone(qu, 'spt_n'))) need(number(qu.spt_n, `${tp}.spt_n`, 0.0) === Math.trunc(qu.spt_n as number), `${tp}.spt_n`, 'debe ser un número entero');
      qTable = t6!.transfer;
    }
    const margin = getOr(unb, 'margin', 'auto');
    need(margin === 'auto' || typeof margin === 'number' || typeof margin === 'boolean', `${p}.unbonded.margin`, '"auto" o un número');
    const start = getOr(bond, 'start', 'plane');
    need(start === 'plane' || start === 'auto', `${p}.bond.start`, 'debe ser plane o auto');
    // el orden de evaluación de los campos es el del prototipo: define cuál error sale primero
    const theta = number(getOr(r, 'inclination', getNone(anc, 'inclination')), `${p}.inclination`, 0.0, 89.0);
    const spacing = number(getOr(r, 'spacing', getNone(anc, 'spacing')), `${p}.spacing`, 0.0, null, true);
    const qU = byStratum ? null : number(qTable ?? qu, `${p}.bond.ultimate_transfer`, 0.0, null, true);
    const fs = number(getNone(bond, 'factor_of_safety'), `${p}.bond.factor_of_safety`, 0.0, null, true);
    const lbMin = number(getOr(bond, 'min_length', 4.5), `${p}.bond.min_length`, 0.0);
    const lbMax = isNone(getNone(bond, 'max_length')) ? null : number(bond.max_length, `${p}.bond.max_length`, 0.0);
    const lbStep = isNone(getNone(bond, 'length_step')) ? null : number(bond.length_step, `${p}.bond.length_step`, 0.0, null, true);
    const lfMin = number(getOr(unb, 'min_length', 4.5), `${p}.unbonded.min_length`, 0.0);
    rows.push({ depth, theta, spacing, q_u: qU, by_stratum: byStratum, fs, lb_min: lbMin, lb_max: lbMax, lb_step: lbStep, lf_min: lfMin, margin, start });
  });
  const smts = getNone(obj(getOr(anc, 'tendon', {}), 'anchors.tendon'), 'strand_smts');
  const minCover = number(getOr(anc, 'min_cover', 4.5), 'anchors.min_cover', 0.0);
  const embedment = getOr(wall, 'embedment', {});
  return {
    h,
    a_prof: aProf,
    construction: getNone(wall, 'construction'),
    embedment: isRec(embedment) ? getOr(embedment, 'method', 'none') : 'none',
    strata,
    gw,
    zw,
    ze,
    q,
    coef,
    coef_defaulted: defaulted,
    rows,
    min_cover: minCover,
    smts: isNone(smts) ? null : number(smts, 'anchors.tendon.strand_smts', 0.0, null, true),
    plane_phi: getOr(anc, 'plane_phi', 'min'),
  };
}

// ── los campos del puente (E6 D-1 y E7) ────────────────────────────────────────────────────────────────────

/**
 * El documento 0.3 que se le pasa al motor (`ogs wall` o el WASM de muros): el punto único de «lo que entiende el motor» (E6 D-1, E7).
 * Desde MB3-D1 el motor admite `wall.embedment = {method: "given", depth}`, `wall.shear_capacity` y `ground.strata[].undrained_strength`, y con
 * `basal` exige `undrained_strength` en los estratos que cruza el mecanismo de fondo: por eso no se quita ni se cambia nada. Devuelve el
 * documento tal cual, como copia superficial (la raíz es nueva; lo demás se comparte) que no modifica `doc`. Lo que no es un objeto se
 * devuelve igual y el motor lo juzga con su mensaje. Es lo que se pasa para obtener el informe que consume `slopeFromWall`.
 */
export function wallDocument(doc: unknown): unknown {
  if (!isRec(doc)) return doc;
  return { ...doc };
}

/** Los c_u por estrato (en el orden del documento) que usa `strength`: `null` si es `"drained"` o el estrato no trae c_u. */
function undrainedOf(doc: Rec, strength: unknown): (number | null)[] {
  if (strength !== 'drained' && strength !== 'undrained') throw new BridgeError('strength: debe ser "drained" o "undrained"');
  const strata = (doc.ground as Rec).strata as unknown[];
  const out: (number | null)[] = [];
  strata.forEach((raw, i) => {
    const s = raw as Rec;
    const cu = s.undrained_strength;
    if (has(s, 'undrained_strength') && !(isNumber(cu) && cu > 0.0)) {
      throw new BridgeError(`ground.strata[${i}].undrained_strength: debe ser un número finito > 0 (kPa)`);
    }
    out.push(strength === 'undrained' ? (cu as number | undefined) ?? null : null);
  });
  if (strength === 'undrained' && out.every((c) => c === null)) {
    throw new BridgeError('strength: "undrained" pide al menos un estrato con undrained_strength (c_u); ninguno lo trae y el talud saldría drenado');
  }
  return out;
}

/** El largo del muro bajo el sello que dice `wall.embedment` (E7): `null` si ausente o `{method: "none"}`. */
function embedmentOf(wall: Rec): number | null {
  const emb = wall.embedment;
  if (isNone(emb)) return null;
  if (!isRec(emb)) throw new BridgeError('wall.embedment: debe ser un objeto ({"method": "none"} o {"method": "given", "depth": m})');
  const method = getOr(emb, 'method', 'none');
  if (!EMBEDMENT_METHODS.includes(method as string)) {
    throw new BridgeError('wall.embedment.method: la 0.3 admite "none" y "given" (el empotramiento no se verifica)');
  }
  if (method === 'none') return null;
  const depth = emb.depth;
  if (!(isNumber(depth) && depth >= 0.0)) throw new BridgeError('wall.embedment.depth: debe ser un número finito ≥ 0 (m bajo el sello)');
  return depth;
}

/** `[embedment, shear_capacity]` del documento (`null` si no están), ya validados (E6 D-1 y E7). */
function wallFields(doc: Rec): [number | null, number | null] {
  const wall = getOr(doc, 'wall', {}) as Rec;
  const embedment = embedmentOf(wall);
  const shear = getNone(wall, 'shear_capacity');
  if (has(wall, 'shear_capacity') && !(isNumber(shear) && shear > 0.0)) {
    throw new BridgeError('wall.shear_capacity: debe ser un número finito > 0 (kN por metro de muro)');
  }
  return [embedment, (shear as number | null) ?? null];
}

// ── pasos del talud ────────────────────────────────────────────────────────────────────────────────────────

const rect = (x0: number, x1: number, y0: number, y1: number): number[][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

interface WaterBlock {
  split: boolean;
  back: string;
  block: Rec;
}

/**
 * El agua del talud, o `null` si el documento no tiene agua (E6 D-3). El nivel del lado excavado `z_e` (por omisión el sello) es la línea por
 * defecto: la única que crea agua embalsada (A3). Si la napa de atrás `z_w` está a otro nivel, va en `water.piezometrics[]` como `napa-detras`
 * y la usan los materiales de atrás. Con `z_w ≥ H` o `z_w = z_e` es una sola línea.
 */
function waterOf(doc: Rec, m: WallModel03, xL: number, xR: number): WaterBlock | null {
  const raw = getNone(getOr(doc, 'ground', {}) as Rec, 'water');
  if (isNone(raw) || raw === 'none') return null;
  const water = obj(raw, 'ground.water');
  const h = m.h;
  const zw = number(getNone(water, 'table_depth'), 'ground.water.table_depth', 0.0);
  const ze = m.zw !== null ? (m.ze as number) : zw;
  const yBack = clean(h - zw);
  const yFront = clean(h - ze);
  const split = Math.abs(yBack - yFront) > 1e-9;
  const line = (y: number): number[][] => [[xL, y], [xR, y]];
  const block: Rec = { unit_weight: m.gw, piezometric_line: line(yFront) };
  if (split) block.piezometrics = [{ id: BACK_WATER, line: line(yBack) }];
  return { split, back: BACK_WATER, block };
}

/** Las filas de anclajes del informe: `rows` en el de `ogs wall` y `design.rows` en el de `mb3_proto.analyze`. */
function reportRows(report: unknown, m: WallModel03): Rec[] {
  let rows: unknown = isRec(report) ? getNone(report, 'rows') : null;
  if (isNone(rows) && isRec(report) && isRec(report.design)) rows = getNone(report.design, 'rows');
  if (!Array.isArray(rows)) throw new BridgeError('report: el informe no trae las filas de anclajes ("rows" o "design.rows")');
  if (rows.length !== m.rows.length) {
    throw new BridgeError(`report: trae ${rows.length} filas y el documento ${m.rows.length}: no es el informe de este muro`);
  }
  rows.forEach((r: unknown, i: number) => {
    if (!isRec(r)) throw new BridgeError(`report.rows[${i}]: debe ser un objeto`);
    const depth = r.depth as number;
    if (Math.abs(depth - m.rows[i]!.depth) > 1e-9) {
      throw new BridgeError(`report: la fila ${i + 1} está a ${pyFloat(depth)} m y el documento la pone a ${pyFloat(m.rows[i]!.depth)} m`);
    }
  });
  return rows as Rec[];
}

/** Un campo numérico de una fila del informe: sin él no hay anclaje que armar (en el prototipo es un `KeyError`). */
function rowNumber(row: Rec, i: number, field: string): number {
  const v = row[field];
  if (!isNumber(v)) throw new BridgeError(`report.rows[${i}].${field}: falta o no es un número finito`);
  return v;
}

/**
 * Los anclajes activos del talud, `[reinforcements, alcance, notas]`. Cabeza en la cara del muro (x = 0, y = H − z), hacia el terreno retenido
 * (x < 0) y hacia abajo en θ. Largo = tramo libre + bulbo del informe. `tensile_capacity` y `end1_capacity` son la carga de diseño; el
 * arrancamiento es `bond` con la transferencia **admisible** (q_u / FS, el criterio del puente 0.9) sobre el bulbo. Con `by_stratum` es
 * `DL / L_b,req`: la media que la carga exige. Con `bond_basis = "ultimate"` se multiplica por el FS de la fila.
 */
function anchorsOf(m: WallModel03, rows: Rec[], h: number, bondBasis: unknown, allowInfeasible: boolean): [Rec[], number, string[]] {
  if (bondBasis !== 'allowable' && bondBasis !== 'ultimate') throw new BridgeError('bond_basis: debe ser "allowable" o "ultimate"');
  const out: Rec[] = [];
  const notes: string[] = [];
  let reach = 0.0;
  rows.forEach((r, i) => {
    const d = m.rows[i]!;
    const feasible = has(r, 'feasible') ? truthy(r.feasible) : true;
    if (!feasible && !allowInfeasible) {
      const reasons = Array.isArray(r.reasons) && r.reasons.length > 0 ? (r.reasons as unknown[]).map(String) : ['sin causa'];
      throw new BridgeError(
        `anchors.rows[${i}]: el muro no es factible (${reasons.join(', ')}): corríjalo en el muro o pase allow_infeasible=True`,
      );
    }
    const th = rowNumber(r, i, 'inclination') * (Math.PI / 180.0);
    const length = rowNumber(r, i, 'anchor_length');
    const headY = clean(h - rowNumber(r, i, 'depth'));
    const dl = rowNumber(r, i, 'design_load');
    const bondRequired = rowNumber(r, i, 'bond_required');
    let strength = bondRequired > 0.0 ? dl / bondRequired : 0.0;
    if (bondBasis === 'ultimate') strength *= d.fs;
    const tip = [clean(-length * Math.cos(th)), clean(headY - length * Math.sin(th))] as const;
    reach = Math.max(reach, -tip[0]);
    out.push({
      type: 'anchor',
      id: `A${i + 1}`,
      application: 'active',
      x1: 0.0,
      y1: headY,
      x2: tip[0],
      y2: tip[1],
      tensile_capacity: dl,
      end1_capacity: dl,
      spacing: rowNumber(r, i, 'spacing'),
      direction: 'axial',
      pullout: { model: 'bond', strength, bonded_length: Math.min(rowNumber(r, i, 'bond_length'), length) },
    });
    const bulb = truthy(r.bulb) ? (r.bulb as Rec) : {};
    const weak = getOr(bulb, 'weak_length', 0.0) as number;
    if (weak > 0.0) notes.push(`bond_in_weak_stratum: el bulbo del anclaje A${i + 1} pasa ${pyFixed(weak, 2)} m por estratos sin adherencia permitida`);
  });
  return [out, reach, notes];
}

/** El muro: una `sheet_pile` vertical (fuerza de corte constante por metro de muro) de la coronación al pie, pasiva. */
function wallOf(h: number, embedment: number, shear: number): Rec {
  return { type: 'sheet_pile', id: 'muro', application: 'passive', x1: 0.0, y1: clean(h), x2: 0.0, y2: clean(-embedment), force: shear, direction: 'angle', angle: 0.0 };
}

/** Los campos de un material de un estrato que el usuario cambia (`material_overrides`): `Map` o un objeto con las claves como texto. */
export type MaterialOverrides = ReadonlyMap<string | number, unknown> | Readonly<Record<string, unknown>>;

/** Normaliza `material_overrides` a `{(índice de estrato, lado): {campo: valor}}`, con error si algo no existe. */
function overridesOf(m: WallModel03, materialOverrides: MaterialOverrides | null | undefined): Map<string, Rec> {
  const out = new Map<string, Rec>();
  const names = m.strata.map((s) => s.name);
  const entries: [string | number, unknown][] =
    materialOverrides instanceof Map ? [...materialOverrides.entries()] : Object.entries((materialOverrides ?? {}) as Rec);
  const slot = (idx: number, side: string): Rec => {
    const k = `${idx}|${side}`;
    if (!out.has(k)) out.set(k, {});
    return out.get(k)!;
  };
  for (const [key, value] of entries) {
    let idx = -1;
    if (typeof key === 'number' && Number.isInteger(key) && key >= 0 && key < names.length) idx = key;
    else if (typeof key === 'string' && names.filter((n) => n === key).length === 1) idx = names.indexOf(key);
    else if (typeof key === 'string' && /^\d+$/.test(key) && Number(key) < names.length && !names.includes(key)) idx = Number(key); // un objeto JSON solo trae claves de texto
    if (idx < 0) throw new BridgeError(`material_overrides: ${pyKey(key)} no es un estrato (índice 0–${names.length - 1} o nombre único)`);
    if (!isRec(value)) throw new BridgeError(`material_overrides[${pyKey(key)}]: debe ser un objeto de campos`);
    for (const [field, v] of Object.entries(value)) {
      if ((SIDES as readonly string[]).includes(field)) {
        if (!isRec(v)) throw new BridgeError(`material_overrides[${pyKey(key)}].${field}: debe ser un objeto de campos`);
        Object.assign(slot(idx, field), v);
      } else {
        for (const side of SIDES) {
          const target = slot(idx, side);
          if (!has(target, field)) target[field] = v;
        }
      }
    }
  }
  return out;
}

/** Extensión del modelo: `[atrás, delante, bajo el sello]` en m. Por omisión la del puente 0.9 (`xL`, `xR` y `yB` de `wallToSlope.ts`). */
function extentOf(extent: Rec | null | undefined, h: number, embedment: number, reach: number): [number, number, number] {
  const given: Rec = { ...(extent ?? {}) };
  const unknown = Object.keys(given).filter((k) => !['back', 'front', 'below'].includes(k)).sort();
  if (unknown.length > 0) throw new BridgeError(`extent: campo desconocido ${pyKey(unknown[0]!)} (back, front, below)`);
  for (const [key, v] of Object.entries(given)) {
    if (!(isNumber(v) && v > 0.0)) throw new BridgeError(`extent.${key}: debe ser un número finito > 0`);
  }
  const back = has(given, 'back') ? (given.back as number) : clean(Math.max(3.0 * (h + embedment), reach + 5.0, 10.0));
  if (back <= reach) throw new BridgeError(`extent.back: ${pyG(back)} m no cubre el alcance de los anclajes (${pyFixed(reach, 2)} m)`);
  return [
    back,
    has(given, 'front') ? (given.front as number) : Math.max(2.0 * (h + embedment), 10.0),
    has(given, 'below') ? (given.below as number) : embedment + Math.max(h, BOTTOM_MIN),
  ];
}

// ── el talud ───────────────────────────────────────────────────────────────────────────────────────────────

/** Las opciones de `slope_from_wall`, con los nombres del prototipo (los `params` del fixture). */
export interface SlopeFromWallOptions {
  /** Empotramiento bajo el sello, m: manda sobre `wall.embedment` del documento (`{method: "given", depth}`); sin ninguno, 0. */
  embedment?: number | null;
  /** Fuerza de corte del muro (kN por metro de muro): manda sobre `wall.shear_capacity`. Sin ninguna, `BridgeError`: el puente no inventa una. */
  shear_capacity?: number | null;
  methods?: readonly string[];
  slices?: number;
  /** Reemplaza campos de la búsqueda circular (`n_entry`, `n_exit`, `n_radius`, `max_radius_factor`, `refine`). */
  search?: Readonly<Record<string, unknown>> | null;
  /** `"allowable"` (q_u / FS, como el puente 0.9, por omisión) o `"ultimate"` (q_u). */
  bond_basis?: string;
  /** Una fila no factible del informe es un `BridgeError`, salvo con `allow_infeasible: true`. */
  allow_infeasible?: boolean;
  /** `back`, `front` y `below` (m detrás del muro, delante de él y bajo el sello). */
  extent?: Readonly<Record<string, unknown>> | null;
  /** Campos del material de un estrato (clave: índice 0-based o nombre) en ambos lados o solo en uno (`"detras"`, `"delante"`); `null` quita el campo. */
  material_overrides?: MaterialOverrides | null;
  /** `"drained"` (por omisión: φ′ y c′ = 0) o `"undrained"` (los estratos con `undrained_strength` pasan al modelo `undrained` del 0.10). */
  strength?: string;
}

/** El talud y las notas del puente (las que el prototipo agrega a `meta.notes`). */
export interface SlopeBridge {
  slope: Model;
  notes: string[];
}

/**
 * Talud `.ogs.json` 0.10 de la estabilidad global de un muro `anchored_wall` 0.3, con las notas aparte (`slope_from_wall` del prototipo). `doc` es el
 * documento 0.3 y `report` el informe de `ogs wall` (sobre `wallDocument(doc)`). Lanza `ModelError` (documento inválido) o `BridgeError`.
 */
export function slopeFromWallWithNotes(doc: unknown, report: unknown, options: SlopeFromWallOptions = {}): SlopeBridge {
  const m = normalize(doc);
  const d = doc as Rec;
  const h = m.h;
  const cu = undrainedOf(d, options.strength ?? 'drained');
  const [docEmbedment, docShear] = wallFields(d);
  let embedment: unknown = options.embedment ?? null;
  if (embedment === null) embedment = docEmbedment === null ? 0.0 : docEmbedment;
  if (!(isNumber(embedment) && embedment >= 0.0)) throw new BridgeError('embedment: debe ser un número finito ≥ 0');
  let shear: unknown = options.shear_capacity ?? null;
  if (shear === null) shear = docShear;
  if (shear === null) throw new BridgeError('wall.shear_capacity: falta; calcule el cortante requerido');
  if (!(isNumber(shear) && shear >= 0.0)) throw new BridgeError('shear_capacity: debe ser un número finito ≥ 0 (kN por metro de muro)');
  const [anchors, reach, notes] = anchorsOf(m, reportRows(report, m), h, options.bond_basis ?? 'allowable', options.allow_infeasible ?? false);
  const over = overridesOf(m, options.material_overrides);
  const [back, front, below] = extentOf(options.extent, h, embedment, reach);
  const xL = -back;
  const xR = front;
  const depthBottom = h + below; // profundidad del fondo del modelo

  const water = waterOf(d, m, xL, xR);
  const split = water !== null && water.split;
  const materials: Rec[] = [];
  const regions: Rec[] = [];
  const made = new Set<string>();

  /** Un material por estrato; con agua a distinto nivel, uno por estrato y lado (`material.piezometric`). */
  const material = (i: number, s: Stratum, side: Side): string => {
    const mid = `estrato-${i + 1}${split ? `-${side}` : ''}`;
    if (!made.has(mid)) {
      made.add(mid);
      const mat: Rec = { id: mid, name: `${String(s.name)}${split ? ` (${side})` : ''}`, model: 'mohr_coulomb', unit_weight: s.gamma, cohesion: 0.0, friction_angle: s.phi };
      if (cu[i] !== null) {
        // `strength = "undrained"` y el estrato trae c_u
        mat.model = 'undrained';
        mat.undrained_strength = cu[i];
        delete mat.cohesion;
        delete mat.friction_angle;
      }
      if (water !== null) {
        mat.unit_weight_sat = s.gamma_sat;
        if (split && side === 'detras') mat.piezometric = water.back; // los demás usan la línea por defecto
      }
      for (const [field, v] of Object.entries(over.get(`${i}|${side}`) ?? {})) {
        if (v === null) delete mat[field];
        else mat[field] = v;
      }
      materials.push(mat);
    }
    return mid;
  };

  m.strata.forEach((s, i) => {
    const top = s.top;
    const bottom = Math.min(s.bottom, depthBottom);
    if (top >= depthBottom) return;
    regions.push({ material: material(i, s, 'detras'), polygon: rect(xL, 0.0, clean(h - bottom), clean(h - top)) });
    const frontTop = Math.max(top, h);
    if (bottom - frontTop > 1e-9) regions.push({ material: material(i, s, 'delante'), polygon: rect(0.0, xR, clean(h - bottom), clean(h - frontTop)) });
  });

  const grid: Rec = { n_entry: SEARCH_GRID, n_exit: SEARCH_GRID, n_radius: SEARCH_GRID, max_radius_factor: 5, min_width: null, refine: true };
  Object.assign(grid, options.search ?? {});
  const loads: Rec[] = [];
  if (m.q > 0.0) loads.push({ type: 'udl', id: 'sobrecarga', x1: xL, x2: 0.0, q: m.q });
  const meta = getOr(d, 'meta', {}) as Rec;
  const title = truthy(meta.title) ? meta.title : truthy(meta.id) ? meta.id : 'sin título';
  const slope: Rec = {
    format: 'opengeoslide',
    version: '0.10',
    meta: { id: 'estabilidad-global', title: `Estabilidad global de «${String(title)}»`, notes: [NOTE, ...notes].join(' ') },
    units: getOr(d, 'units', 'SI'),
    materials,
    regions,
    ...(water ? { water: water.block } : {}),
    loads,
    reinforcements: [wallOf(h, embedment, Number(shear)), ...anchors],
    slope: { direction: 'left_to_right' },
    analysis: {
      methods: [...(options.methods ?? METHODS)],
      slices: options.slices ?? SLICES,
      tolerance: 1e-5,
      max_iterations: 500,
      min_m_alpha: 0.2,
      search: { type: 'circular_entry_exit', entry: [xL, clean(-ENTRY_MARGIN)], exit: [clean(EXIT_MARGIN), xR], ...grid },
    },
  };
  return { slope: slope as unknown as Model, notes };
}

/** Talud `.ogs.json` 0.10 de un muro `anchored_wall` 0.3 (`slope_from_wall` del prototipo): las notas del puente van en `meta.notes`. */
export function slopeFromWall(doc: unknown, report: unknown, options: SlopeFromWallOptions = {}): Model {
  return slopeFromWallWithNotes(doc, report, options).slope;
}
