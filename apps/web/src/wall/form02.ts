// Formulario de los tres tipos de la versión 0.2 (MB-WD, contrato P2.5): muro en voladizo, empuje sísmico y tablestaca en
// voladizo. Puro: sin DOM. Como form.ts, el estado es el objeto JSON tal como vino (los campos ausentes siguen ausentes,
// los valores por omisión se muestran sin escribirse) y la validación local repite los mensajes y rutas del motor
// (crates/ogs-wall/src/model.rs); el motor sigue siendo la autoridad (`ogs_wall_wasm`).

import { gridCheck, getAt, setAt, validateLocal, type Doc, type Issue } from './form';
import type { WallCoulombCohesion, WallKind, WallPassiveDepthRule, WallSeismicMethod, WallTheory } from './types';

export const KIND_TITLES: Record<WallKind, string> = {
  soldier_pile_lagging: 'Muro berlinés anclado',
  cantilever_retaining: 'Muro en voladizo',
  earth_thrust: 'Empuje sísmico',
  cantilever_sheet_pile: 'Tablestaca en voladizo',
  anchored_wall: 'Muro continuo anclado',
};

/** Valores por omisión del contrato P2.5 (no se escriben en el documento; el formulario los muestra). */
export const DEFAULTS02 = {
  surcharge: 0,
  baseAdhesion: 0,
  passiveDepth: 'to_key_bottom' as WallPassiveDepthRule,
  reduction: 1,
  coulombCohesion: 'corresponding_states' as WallCoulombCohesion,
  kv: 0,
  passiveFactorOfSafety: 1,
  embedmentIncrease: 0,
  waterUnitWeight: 9.81,
  methods: ['mononobe_okabe', 'seed_whitman'] as WallSeismicMethod[],
};

/** Barrido sísmico inicial (como el de la Parte 1: se cambia en el formulario). */
const INITIAL_KH = { from: 0, to: 0.5, step: 0.05 };

// Mensajes del motor (crates/ogs-wall/src/model.rs), tal cual.
const MSG = {
  blank: 'no puede estar vacío',
  positive: 'debe ser mayor que 0',
  nonNegative: 'debe ser mayor o igual que 0',
  friction: 'debe estar entre 0 y 50 grados, sin incluirlos',
  ratio: 'debe estar entre 0 y 1',
  noCohesion: 'solo se admite 0 en el relleno (arena sin cohesión)',
  water: 'solo se admite "none"',
  keyUnderSlab: 'la llave debe quedar bajo la losa (offset + width ≤ B)',
  theories: 'indique una o dos teorías distintas',
  methods: 'indique uno o dos métodos distintos',
  kv: 'debe estar entre −1 y 1, sin incluirlos',
  reduction: 'debe ser mayor que 0 y como máximo 1',
  passiveFactor: 'debe ser mayor o igual que 1',
  waterDepth: 'debe estar entre 0 y retained_height',
} as const;

const isObj = (x: unknown): x is Doc => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** Número con coma decimal, como `es()` del motor (`36`, `9,81`). */
const es = (v: number): string => String(v).replace('.', ',');

// ── Esqueletos ──────────────────────────────────────────────────────────────────────────────────────────────

/** Identificador con el que nace todo documento nuevo (MB-E23.3): no hereda el del documento anterior. */
export const NEW_DOC_ID = 'muro-nuevo';

/**
 * Documento nuevo de un tipo: la estructura del contrato con los campos fijos (`format`, `version`, `units`, `water`,
 * `design.theory`), `meta` con `NEW_DOC_ID` y el título del tipo, y el resto vacío. Los campos vacíos salen como
 * «obligatorio».
 */
export function skeletonOf(kind: WallKind): Doc {
  const meta = { id: NEW_DOC_ID, title: KIND_TITLES[kind] };
  const base = { format: 'opengeoslide-wall', units: 'SI', meta };
  switch (kind) {
    case 'soldier_pile_lagging':
      return {
        ...base,
        version: '0.1',
        wall: { type: kind },
        ground: { retained: {}, below_subgrade: {}, water: 'none' },
        anchors: { rows: [{}, {}], tendon: { type: 'strand' }, bond: {} },
        pile: { embedment: { method: 'broms' } },
      };
    case 'cantilever_retaining':
      return {
        ...base,
        version: '0.2',
        wall: { type: kind, stem: {}, base: {} },
        ground: { backfill: {}, foundation: {}, water: 'none' },
        interface: {},
        stability: { theories: [] },
      };
    case 'earth_thrust':
      return {
        ...base,
        version: '0.2',
        wall: { type: kind },
        ground: { backfill: {}, water: 'none' },
        interface: {},
        seismic: { kh: { ...INITIAL_KH }, methods: [...DEFAULTS02.methods] },
      };
    case 'cantilever_sheet_pile':
      return {
        ...base,
        version: '0.2',
        wall: { type: kind },
        ground: { soil: {}, water: 'none' },
        design: { theory: 'rankine' },
      };
    case 'anchored_wall':
      // Esqueleto mínimo del núcleo (solo el tipo y la versión): el completo, con lo que el formulario pide, lo da `AnchoredModule.skeleton()` del chunk diferido.
      return { ...base, version: '0.3', wall: { type: kind } };
  }
}

// ── Validación local ────────────────────────────────────────────────────────────────────────────────────────

function positiveAt(out: Issue[], doc: Doc, path: string) {
  const x = getAt(doc, path);
  if (isNum(x) && x <= 0) out.push({ path, message: MSG.positive });
}

function nonNegativeAt(out: Issue[], doc: Doc, path: string) {
  const x = getAt(doc, path);
  if (isNum(x) && x < 0) out.push({ path, message: MSG.nonNegative });
}

function frictionAt(out: Issue[], doc: Doc, path: string) {
  const x = getAt(doc, path);
  if (isNum(x) && (x <= 0 || x >= 50)) out.push({ path, message: MSG.friction });
}

/** Un suelo (`ground.backfill`, `ground.foundation`, `ground.soil` sin γ_sat): γ > 0, 0 < φ′ < 50 y la cohesión. */
function soilAt(out: Issue[], doc: Doc, path: string, cohesionMustBeZero: boolean) {
  positiveAt(out, doc, `${path}.unit_weight`);
  frictionAt(out, doc, `${path}.friction_angle`);
  const c = getAt(doc, `${path}.cohesion`);
  if (isNum(c)) {
    if (cohesionMustBeZero && c !== 0) out.push({ path: `${path}.cohesion`, message: MSG.noCohesion });
    if (!cohesionMustBeZero && c < 0) out.push({ path: `${path}.cohesion`, message: MSG.nonNegative });
  }
}

function metaAt(out: Issue[], doc: Doc) {
  for (const field of ['meta.id', 'meta.title'] as const) {
    const x = getAt(doc, field);
    if (typeof x === 'string' && x.trim() === '') out.push({ path: field, message: MSG.blank });
  }
}

/** Un par de roce (D15): exactamente uno de la razón y el ángulo; la razón en [0, 1], el ángulo en [0, φ′]. */
function frictionPairAt(out: Issue[], doc: Doc, pair: 'wall' | 'base', phi: unknown) {
  const ratioKey = `${pair}_friction_ratio`;
  const angleKey = `${pair}_friction`;
  const ratio = getAt(doc, `interface.${ratioKey}`);
  const angle = getAt(doc, `interface.${angleKey}`);
  const hasRatio = ratio !== undefined;
  const hasAngle = angle !== undefined;
  // Sin ninguno de los dos solo falta el dato (lo dice «Faltan N datos»): el error es tener los dos a la vez (MB-E26.4).
  if (!hasRatio && !hasAngle) return;
  if (hasRatio && hasAngle) {
    out.push({ path: 'interface', message: `indique exactamente uno de ${ratioKey} y ${angleKey}` });
    return;
  }
  if (hasRatio && isNum(ratio) && (ratio < 0 || ratio > 1)) out.push({ path: `interface.${ratioKey}`, message: MSG.ratio });
  if (hasAngle && isNum(angle) && isNum(phi) && (angle < 0 || angle > phi)) {
    out.push({ path: `interface.${angleKey}`, message: `debe estar entre 0 y ${es(phi)} grados` });
  }
}

/** La sección `seismic` (P2.5): k_h como grilla o como lista, k_v en (−1, 1) y uno o dos métodos distintos. */
function seismicAt(out: Issue[], doc: Doc) {
  const seismic = getAt(doc, 'seismic');
  if (!isObj(seismic)) return;
  const kh = seismic.kh;
  if (Array.isArray(kh)) {
    if (kh.length === 0) out.push({ path: 'seismic.kh', message: MSG.blank });
    kh.forEach((v, i) => {
      if (isNum(v) && v < 0) out.push({ path: `seismic.kh[${i}]`, message: MSG.nonNegative });
    });
  } else if (isObj(kh)) {
    if (isNum(kh.from) && kh.from < 0) out.push({ path: 'seismic.kh.from', message: MSG.nonNegative });
    if (isNum(kh.from) && isNum(kh.to) && isNum(kh.step)) {
      const check = gridCheck(kh.from, kh.to, kh.step);
      if (check.message) out.push({ path: 'seismic.kh', message: check.message });
    }
  }
  if (isNum(seismic.kv) && !(seismic.kv > -1 && seismic.kv < 1)) out.push({ path: 'seismic.kv', message: MSG.kv });
  const methods = seismic.methods;
  if (Array.isArray(methods) && (methods.length === 0 || new Set(methods).size !== methods.length)) {
    out.push({ path: 'seismic.methods', message: MSG.methods });
  }
}

/** Reglas de cualquier documento de la versión 0.2: formato, versión (0.2) y unidades. */
function commonAt(out: Issue[], doc: Doc, kind: WallKind) {
  const format = getAt(doc, 'format');
  if (format !== undefined && format !== 'opengeoslide-wall') out.push({ path: 'format', message: 'se esperaba "opengeoslide-wall"' });
  const version = getAt(doc, 'version');
  if (version === '0.1') out.push({ path: 'version', message: `el tipo "${kind}" pide "version": "0.2"` });
  else if (version !== undefined && version !== '0.2') {
    out.push({ path: 'version', message: `versión no admitida: "${String(version)}"; este motor lee la 0.1 y la 0.2` });
  }
  const units = getAt(doc, 'units');
  if (units !== undefined && units !== 'SI') out.push({ path: 'units', message: 'solo se admite "SI"' });
  metaAt(out, doc);
}

function retainingAt(out: Issue[], doc: Doc) {
  positiveAt(out, doc, 'wall.unit_weight');
  positiveAt(out, doc, 'wall.stem.height');
  positiveAt(out, doc, 'wall.stem.thickness');
  positiveAt(out, doc, 'wall.base.thickness');
  nonNegativeAt(out, doc, 'wall.base.toe');
  nonNegativeAt(out, doc, 'wall.base.heel');
  const key = getAt(doc, 'wall.key');
  if (isObj(key)) {
    positiveAt(out, doc, 'wall.key.depth');
    positiveAt(out, doc, 'wall.key.width');
    nonNegativeAt(out, doc, 'wall.key.offset');
    const toe = getAt(doc, 'wall.base.toe');
    const stem = getAt(doc, 'wall.stem.thickness');
    const heel = getAt(doc, 'wall.base.heel');
    const offset = key.offset;
    const width = key.width;
    if ([toe, stem, heel, offset, width].every(isNum) && (offset as number) + (width as number) > (toe as number) + (stem as number) + (heel as number)) {
      out.push({ path: 'wall.key', message: MSG.keyUnderSlab });
    }
  }
  soilAt(out, doc, 'ground.backfill', true);
  soilAt(out, doc, 'ground.foundation', false);
  nonNegativeAt(out, doc, 'ground.front_cover');
  nonNegativeAt(out, doc, 'ground.surcharge');
  const water = getAt(doc, 'ground.water');
  if (water !== undefined && water !== 'none') out.push({ path: 'ground.water', message: MSG.water });
  frictionPairAt(out, doc, 'wall', getAt(doc, 'ground.backfill.friction_angle'));
  frictionPairAt(out, doc, 'base', getAt(doc, 'ground.foundation.friction_angle'));
  nonNegativeAt(out, doc, 'interface.base_adhesion');

  const theories = getAt(doc, 'stability.theories');
  // Una lista vacía es un dato que falta, no un error (MB-E26.4).
  if (Array.isArray(theories) && (theories.length > 2 || new Set(theories).size !== theories.length)) {
    out.push({ path: 'stability.theories', message: MSG.theories });
  }
  nonNegativeAt(out, doc, 'stability.passive.depth');
  const reduction = getAt(doc, 'stability.passive.reduction');
  if (isNum(reduction) && !(reduction > 0 && reduction <= 1)) out.push({ path: 'stability.passive.reduction', message: MSG.reduction });
  seismicAt(out, doc);
}

function earthThrustAt(out: Issue[], doc: Doc) {
  positiveAt(out, doc, 'wall.height');
  soilAt(out, doc, 'ground.backfill', true);
  const water = getAt(doc, 'ground.water');
  if (water !== undefined && water !== 'none') out.push({ path: 'ground.water', message: MSG.water });
  const phi = getAt(doc, 'ground.backfill.friction_angle');
  const angle = getAt(doc, 'interface.wall_friction');
  if (isNum(angle) && isNum(phi) && (angle < 0 || angle > phi)) {
    out.push({ path: 'interface.wall_friction', message: `debe estar entre 0 y ${es(phi)} grados` });
  }
  seismicAt(out, doc);
}

function sheetPileAt(out: Issue[], doc: Doc) {
  positiveAt(out, doc, 'wall.retained_height');
  positiveAt(out, doc, 'ground.soil.unit_weight');
  const height = getAt(doc, 'wall.retained_height');
  const water = getAt(doc, 'ground.water');
  if (isObj(water)) {
    const gammaW = isNum(water.unit_weight) ? water.unit_weight : DEFAULTS02.waterUnitWeight;
    if (gammaW <= 0) out.push({ path: 'ground.water.unit_weight', message: MSG.positive });
    // Sin γ_sat solo falta el dato (MB-E26.4); si está, debe superar a γ_w.
    const sat = getAt(doc, 'ground.soil.unit_weight_sat');
    if (isNum(sat) && sat <= gammaW) {
      out.push({ path: 'ground.soil.unit_weight_sat', message: `debe ser mayor que γ_w = ${es(gammaW)} kN/m³` });
    }
    const depth = water.depth;
    if (isNum(depth) && isNum(height) && !(depth >= 0 && depth <= height)) out.push({ path: 'ground.water.depth', message: MSG.waterDepth });
  } else if (water !== undefined && water !== 'none') {
    out.push({ path: 'ground.water', message: 'debe ser "none" o un objeto con depth y unit_weight' });
  }
  frictionAt(out, doc, 'ground.soil.friction_angle');
  const c = getAt(doc, 'ground.soil.cohesion');
  if (isNum(c) && c !== 0) out.push({ path: 'ground.soil.cohesion', message: MSG.noCohesion });
  const fs = getAt(doc, 'design.passive_factor_of_safety');
  if (isNum(fs) && (Number.isNaN(fs) || fs < 1)) out.push({ path: 'design.passive_factor_of_safety', message: MSG.passiveFactor });
  nonNegativeAt(out, doc, 'design.embedment_increase');
}

/** Tipos de la versión 0.2 (la Parte 1 se valida con form.ts). */
export type Kind02 = Exclude<WallKind, 'soldier_pile_lagging'>;

/**
 * Validación local de un documento de un tipo de la versión 0.2. Mensajes y rutas como los del motor; los campos ausentes
 * no dan error aquí (lo marca el formulario como «obligatorio», y el motor lo dice al calcular).
 */
export function validateLocal02(doc: Doc, kind: Kind02): Issue[] {
  const out: Issue[] = [];
  commonAt(out, doc, kind);
  switch (kind) {
    case 'cantilever_retaining':
      retainingAt(out, doc);
      break;
    case 'earth_thrust':
      earthThrustAt(out, doc);
      break;
    case 'cantilever_sheet_pile':
      sheetPileAt(out, doc);
      break;
  }
  return out;
}

/** Validación del documento de cualquier tipo: la Parte 1 con form.ts, y los tres tipos nuevos con validateLocal02. No es para `anchored_wall`: lo valida `AnchoredModule.validate` (chunk diferido). */
export function validateDocument(doc: Doc): Issue[] {
  const kind = getAt(doc, 'wall.type');
  if (kind === 'cantilever_retaining' || kind === 'earth_thrust' || kind === 'cantilever_sheet_pile') {
    return validateLocal02(doc, kind);
  }
  return validateLocal(doc);
}

// ── Campos con modo: roce, profundidad del pasivo, Coulomb, sísmico, agua ──────────────────────────────────

export type FrictionMode = 'ratio' | 'angle';

/** Modo de un par de roce: `angle` si el documento tiene el ángulo y no la razón; si no, `ratio` (por omisión). */
export function frictionModeOf(doc: Doc, pair: 'wall' | 'base'): FrictionMode {
  const iface = isObj(doc.interface) ? doc.interface : {};
  const angleKey = `${pair}_friction`;
  const ratioKey = `${pair}_friction_ratio`;
  return angleKey in iface && !(ratioKey in iface) ? 'angle' : 'ratio';
}

const round4 = (x: number): number => Number(x.toFixed(4));

/**
 * Cambia el modo de un par de roce. El valor se convierte con φ′ del estrato (δ = r·φ′), redondeado a 4 cifras; sin φ′
 * o sin valor, queda vacío. Nunca quedan las dos claves del par.
 */
export function setFrictionMode(doc: Doc, pair: 'wall' | 'base', mode: FrictionMode): Doc {
  const ratioKey = `${pair}_friction_ratio`;
  const angleKey = `${pair}_friction`;
  const phi = getAt(doc, pair === 'wall' ? 'ground.backfill.friction_angle' : 'ground.foundation.friction_angle');
  const iface = isObj(doc.interface) ? doc.interface : {};
  const ratio = iface[ratioKey];
  const angle = iface[angleKey];
  let next = doc;
  if (mode === 'angle') {
    const value = isNum(angle) ? angle : isNum(ratio) && isNum(phi) ? round4(ratio * phi) : undefined;
    next = setAt(next, `interface.${ratioKey}`, undefined);
    next = setAt(next, `interface.${angleKey}`, value);
  } else {
    const value = isNum(ratio) ? ratio : isNum(angle) && isNum(phi) && phi > 0 ? round4(angle / phi) : undefined;
    next = setAt(next, `interface.${angleKey}`, undefined);
    next = setAt(next, `interface.${ratioKey}`, value);
  }
  return next;
}

export type PassiveMode = WallPassiveDepthRule | 'meters';

/**
 * Profundidad del pasivo (MV-3): la regla de omisión (`to_key_bottom`), una de las dos reglas o un número en m. La
 * profundidad efectiva es la que usa el motor: `front_cover + key.depth` (0 sin llave), `front_cover`, o el número.
 */
export function passiveDepthOf(doc: Doc): { mode: PassiveMode; value: number | undefined; isDefault: boolean } {
  const depth = getAt(doc, 'stability.passive.depth');
  if (isNum(depth)) return { mode: 'meters', value: depth, isDefault: false };
  const rule = (depth === undefined ? DEFAULTS02.passiveDepth : depth) as WallPassiveDepthRule;
  return { mode: rule, value: effectivePassiveDepth(doc, rule), isDefault: depth === undefined };
}

function effectivePassiveDepth(doc: Doc, rule: WallPassiveDepthRule): number | undefined {
  const cover = getAt(doc, 'ground.front_cover');
  if (!isNum(cover)) return undefined;
  if (rule === 'to_base_bottom') return cover;
  const key = getAt(doc, 'wall.key');
  if (!isObj(key)) return cover;
  return isNum(key.depth) ? cover + key.depth : undefined;
}

/** Cambia el modo de la profundidad del pasivo. A «un número» le da el valor efectivo actual, para no cambiar el cálculo. */
export function setPassiveMode(doc: Doc, mode: PassiveMode): Doc {
  if (mode === 'meters') {
    const current = passiveDepthOf(doc).value;
    return setAt(doc, 'stability.passive.depth', current);
  }
  return setAt(doc, 'stability.passive.depth', mode);
}

/** La variante de cohesión de Coulomb (D10): la del documento, o `corresponding_states` por omisión. */
export function coulombCohesionOf(doc: Doc): WallCoulombCohesion {
  const value = getAt(doc, 'stability.passive.coulomb_cohesion');
  return value === 'wedge_without_adhesion' ? 'wedge_without_adhesion' : DEFAULTS02.coulombCohesion;
}

export function theoryOn(doc: Doc, theory: WallTheory): boolean {
  const list = getAt(doc, 'stability.theories');
  return Array.isArray(list) && list.includes(theory);
}

/** Activa o quita una teoría. El orden del documento es el de `rankine` y luego `coulomb`. */
export function setTheory(doc: Doc, theory: WallTheory, on: boolean): Doc {
  const list = getAt(doc, 'stability.theories');
  const current = Array.isArray(list) ? (list as WallTheory[]) : [];
  const has = current.includes(theory);
  if (on === has) return doc;
  const next = on ? [...current, theory] : current.filter((t) => t !== theory);
  const ordered = (['rankine', 'coulomb'] as WallTheory[]).filter((t) => next.includes(t));
  return setAt(doc, 'stability.theories', ordered);
}

export function methodOn(doc: Doc, method: WallSeismicMethod): boolean {
  const list = getAt(doc, 'seismic.methods');
  return Array.isArray(list) && list.includes(method);
}

/** Activa o quita un método del barrido, en el orden de `DEFAULTS02.methods`. */
export function setMethod(doc: Doc, method: WallSeismicMethod, on: boolean): Doc {
  const list = getAt(doc, 'seismic.methods');
  const current = Array.isArray(list) ? (list as WallSeismicMethod[]) : [];
  if (on === current.includes(method)) return doc;
  const next = on ? [...current, method] : current.filter((m) => m !== method);
  const ordered = DEFAULTS02.methods.filter((m) => next.includes(m));
  return setAt(doc, 'seismic.methods', ordered);
}

export function hasSeismic(doc: Doc): boolean {
  return isObj(getAt(doc, 'seismic'));
}

/** Activa o quita el bloque sísmico (en el muro en voladizo; el empuje sísmico lo lleva siempre). */
export function setSeismicOn(doc: Doc, on: boolean): Doc {
  if (on === hasSeismic(doc)) return doc;
  if (!on) return setAt(doc, 'seismic', undefined);
  return setAt(doc, 'seismic', { kh: { ...INITIAL_KH }, methods: [...DEFAULTS02.methods] });
}

export type KhMode = 'grid' | 'list';

export function khModeOf(doc: Doc): KhMode {
  return Array.isArray(getAt(doc, 'seismic.kh')) ? 'list' : 'grid';
}

/** Los valores de una grilla `{ from, to, step }` (§2.5), o `null` si no es una grilla válida. */
export function khGridValues(from: number, to: number, step: number): number[] | null {
  const check = gridCheck(from, to, step);
  if (check.message) return null;
  const decimals = 6;
  return Array.from({ length: check.count }, (_, k) => Number((from + k * step).toFixed(decimals)));
}

/** La lista de k_h en el texto del formulario: valores con coma decimal separados por «;» (`0,1; 0,2`). */
export function khListText(values: unknown): string {
  return Array.isArray(values) ? values.map((v) => (isNum(v) ? es(v) : String(v))).join('; ') : '';
}

/** Lee la lista de k_h; `null` si algún valor no es un número ≥ 0 o si no hay ninguno. */
export function parseKhList(text: string): number[] | null {
  const parts = text.split(';').map((p) => p.trim());
  if (parts.length === 0 || parts.every((p) => p === '')) return null;
  const values: number[] = [];
  for (const part of parts) {
    const normalized = part.replace(',', '.');
    if (normalized === '' || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(normalized)) return null;
    const value = Number(normalized);
    if (!Number.isFinite(value) || value < 0) return null;
    values.push(value);
  }
  return values;
}

/** Cambia entre grilla y lista de k_h. Grilla → lista: los valores de la grilla (si es válida). Lista → grilla: primero, último y paso. */
export function setKhMode(doc: Doc, mode: KhMode): Doc {
  const kh = getAt(doc, 'seismic.kh');
  if (mode === 'list') {
    if (Array.isArray(kh)) return doc;
    const grid = isObj(kh) ? kh : INITIAL_KH;
    const values = isNum(grid.from) && isNum(grid.to) && isNum(grid.step) ? khGridValues(grid.from, grid.to, grid.step) : null;
    return setAt(doc, 'seismic.kh', values ?? []);
  }
  if (!Array.isArray(kh)) return doc;
  const values = kh.filter(isNum);
  if (values.length === 0) return setAt(doc, 'seismic.kh', {});
  if (values.length === 1) return setAt(doc, 'seismic.kh', { from: values[0], to: values[0] });
  const step = Number((values[1] - values[0]).toFixed(6));
  return setAt(doc, 'seismic.kh', { from: values[0], to: values[values.length - 1], step: step > 0 ? step : undefined });
}

export type WaterMode = 'none' | 'level';

export function waterModeOf(doc: Doc): WaterMode {
  return isObj(getAt(doc, 'ground.water')) ? 'level' : 'none';
}

/** Sin agua (`"none"`) o con nivel (`{ depth, unit_weight }`, con el nivel por escribir). */
export function setWaterMode(doc: Doc, mode: WaterMode): Doc {
  if (mode === 'none') return setAt(doc, 'ground.water', 'none');
  return isObj(getAt(doc, 'ground.water')) ? doc : setAt(doc, 'ground.water', {});
}

/** Efectivos del tipo de tablestaca y de la versión 0.2 (sin escribirse). */
export function effectiveSheet(doc: Doc): { fs: number; fsIsDefault: boolean; increase: number; increaseIsDefault: boolean; waterUnitWeight: number; waterUnitIsDefault: boolean } {
  const fs = getAt(doc, 'design.passive_factor_of_safety');
  const increase = getAt(doc, 'design.embedment_increase');
  const gammaW = getAt(doc, 'ground.water.unit_weight');
  return {
    fs: isNum(fs) ? fs : DEFAULTS02.passiveFactorOfSafety,
    fsIsDefault: fs === undefined,
    increase: isNum(increase) ? increase : DEFAULTS02.embedmentIncrease,
    increaseIsDefault: increase === undefined,
    waterUnitWeight: isNum(gammaW) ? gammaW : DEFAULTS02.waterUnitWeight,
    waterUnitIsDefault: gammaW === undefined,
  };
}

/** El valor efectivo de k_v (0 si el documento no lo trae). */
export function kvOf(doc: Doc): number {
  const kv = getAt(doc, 'seismic.kv');
  return isNum(kv) ? kv : DEFAULTS02.kv;
}
