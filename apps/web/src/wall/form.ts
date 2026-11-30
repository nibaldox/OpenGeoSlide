// El documento como estado de un formulario (MB-WB). Puro: sin DOM.
//
// - Lectura y escritura sin pérdida: el estado es el objeto JSON tal como vino. Editar un campo cambia solo ese
//   camino; los campos ausentes siguen ausentes (`optimization`, `unbonded`, `active_pressure`…) y los valores por
//   omisión del contrato se muestran (`effective`) sin escribirse en el documento.
// - Validación local: solo los rangos simples y las reglas de §5 que el formulario puede adelantar, con los mismos
//   mensajes y rutas. El motor sigue siendo la autoridad (`ogs_wall_wasm`).

import type { WallCatalogEntry, WallDensityName, WallSoilName } from './types';

export type Doc = Record<string, unknown>;
/** Ruta del campo en la notación del contrato: `anchors.rows[0].depth`. */
export type Path = string;

export interface Issue {
  path: Path;
  message: string;
}

export type ParseResult = { ok: true; doc: Doc } | { ok: false; message: string };

const isObj = (x: unknown): x is Doc => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

// ── Tabla 6 de FHWA-IF-99-015 (§5.3.6, contrato §2.2) ────────────────────────────────────────────────────────

export const TABLE6_CITATION = 'FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6';

export interface Table6Row {
  soil: WallSoilName;
  density: WallDensityName;
  /** Rango de N del SPT corregido por sobrecarga. */
  spt: readonly [number, number];
  /** Transferencia última, kN/m. */
  transfer: number;
}

export const TABLE6: readonly Table6Row[] = [
  { soil: 'sand_and_gravel', density: 'loose', spt: [4, 10], transfer: 145 },
  { soil: 'sand_and_gravel', density: 'medium_dense', spt: [11, 30], transfer: 220 },
  { soil: 'sand_and_gravel', density: 'dense', spt: [31, 50], transfer: 290 },
  { soil: 'sand', density: 'loose', spt: [4, 10], transfer: 100 },
  { soil: 'sand', density: 'medium_dense', spt: [11, 30], transfer: 145 },
  { soil: 'sand', density: 'dense', spt: [31, 50], transfer: 190 },
  { soil: 'sand_and_silt', density: 'loose', spt: [4, 10], transfer: 70 },
  { soil: 'sand_and_silt', density: 'medium_dense', spt: [11, 30], transfer: 100 },
  { soil: 'sand_and_silt', density: 'dense', spt: [31, 50], transfer: 130 },
  { soil: 'silt_clay_low_plasticity', density: 'stiff', spt: [10, 20], transfer: 30 },
  { soil: 'silt_clay_low_plasticity', density: 'hard', spt: [21, 40], transfer: 60 },
];

export const SOIL_LABELS: Record<WallSoilName, string> = {
  sand_and_gravel: 'Arena y grava',
  sand: 'Arena',
  sand_and_silt: 'Arena y limo',
  silt_clay_low_plasticity: 'Limo o arcilla de baja plasticidad',
};

export const DENSITY_LABELS: Record<WallDensityName, string> = {
  loose: 'Suelta',
  medium_dense: 'Media',
  dense: 'Densa',
  stiff: 'Firme',
  hard: 'Dura',
};

export function table6Row(soil: unknown, density: unknown): Table6Row | undefined {
  return TABLE6.find((row) => row.soil === soil && row.density === density);
}

/** Densidades válidas para un suelo, en el orden de la tabla. */
export function densitiesOf(soil: unknown): WallDensityName[] {
  return TABLE6.filter((row) => row.soil === soil).map((row) => row.density);
}

// ── Valores por omisión del contrato (§3) y catálogo integrado (D8) ─────────────────────────────────────────

export const DEFAULTS = {
  surcharge: 0,
  unboundedMinStrand: 4.5,
  unboundedMinBar: 3.0,
  margin: 'auto',
  activePressure: true,
  catalog: 'builtin_w_shapes',
  objectiveEmbedment: 'minimum',
  objectiveCount: 'ceil',
} as const;

const CM3_PER_IN3 = 2.54 * 2.54 * 2.54;
const MM_PER_IN = 25.4;

function wShape(id: string, sxIn3: number, depthIn: number, flangeIn: number): WallCatalogEntry {
  return {
    id,
    section_modulus: sxIn3 * CM3_PER_IN3,
    depth: depthIn * MM_PER_IN,
    flange_width: flangeIn * MM_PER_IN,
  };
}

/** Los cinco W de AISC Shapes Database v16.0 del motor (en cm³ y mm). Punto de partida del catálogo propio. */
export const BUILTIN_CATALOG: readonly WallCatalogEntry[] = [
  wShape('W16x26', 38.4, 15.7, 5.5),
  wShape('W14x30', 42.0, 13.8, 6.73),
  wShape('W16x31', 47.2, 15.9, 5.53),
  wShape('W18x35', 57.6, 17.7, 6.0),
  wShape('W18x40', 68.4, 17.9, 6.02),
];

/** Valores que muestra el formulario cuando el campo no está en el documento. */
export interface Effective {
  surcharge: number;
  surchargeIsDefault: boolean;
  unboundedMin: number | undefined;
  unboundedMinIsDefault: boolean;
  margin: 'auto' | number;
  marginIsDefault: boolean;
  activePressure: boolean;
  activePressureIsDefault: boolean;
  catalogBuiltin: boolean;
  objectiveEmbedment: 'minimum' | 'adopted';
  objectiveCount: 'ceil' | 'linear';
}

/** Valores efectivos con las omisiones del contrato. No escribe nada en el documento. */
export function effective(doc: Doc): Effective {
  const ground = getAt(doc, 'ground.surcharge');
  const unbonded = getAt(doc, 'anchors.unbonded.min_length');
  const margin = getAt(doc, 'anchors.unbonded.margin');
  const active = getAt(doc, 'pile.embedment.active_pressure');
  const catalog = getAt(doc, 'pile.catalog');
  const embedment = getAt(doc, 'optimization.objective.embedment');
  const count = getAt(doc, 'optimization.objective.count');
  return {
    surcharge: isNum(ground) ? ground : DEFAULTS.surcharge,
    surchargeIsDefault: ground === undefined,
    unboundedMin: isNum(unbonded) ? unbonded : undefined,
    unboundedMinIsDefault: unbonded === undefined,
    margin: margin === undefined ? DEFAULTS.margin : margin === 'auto' ? 'auto' : isNum(margin) ? margin : 'auto',
    marginIsDefault: margin === undefined,
    activePressure: typeof active === 'boolean' ? active : DEFAULTS.activePressure,
    activePressureIsDefault: active === undefined,
    catalogBuiltin: catalog === undefined || catalog === 'builtin_w_shapes',
    objectiveEmbedment: embedment === 'adopted' ? 'adopted' : DEFAULTS.objectiveEmbedment,
    objectiveCount: count === 'linear' ? 'linear' : DEFAULTS.objectiveCount,
  };
}

/** Omisión del tramo libre mínimo según el elemento de anclaje (§3: 4,5 torón, 3,0 barra). */
export function unboundedDefault(doc: Doc): number {
  return getAt(doc, 'anchors.tendon.type') === 'bar' ? DEFAULTS.unboundedMinBar : DEFAULTS.unboundedMinStrand;
}

// ── Caminos ─────────────────────────────────────────────────────────────────────────────────────────────────

type Seg = string | number;

/** `anchors.rows[0].depth` → ['anchors', 'rows', 0, 'depth']. */
export function parsePath(path: Path): Seg[] {
  const out: Seg[] = [];
  for (const match of path.matchAll(/\[(\d+)\]|([^.[\]]+)/g)) {
    out.push(match[1] !== undefined ? Number(match[1]) : (match[2] as string));
  }
  return out;
}

export function getAt(doc: unknown, path: Path): unknown {
  let node: unknown = doc;
  for (const seg of parsePath(path)) {
    if (typeof seg === 'number') {
      if (!Array.isArray(node)) return undefined;
      node = node[seg];
    } else {
      if (!isObj(node)) return undefined;
      node = node[seg];
    }
    if (node === undefined) return undefined;
  }
  return node;
}

function setSegs(node: unknown, segs: Seg[], value: unknown): unknown {
  if (segs.length === 0) return value;
  const [head, ...rest] = segs;
  const container: Doc | unknown[] = typeof head === 'number' ? (Array.isArray(node) ? [...node] : []) : isObj(node) ? { ...node } : {};
  if (rest.length === 0) {
    if (value === undefined) {
      if (Array.isArray(container) && typeof head === 'number') container.splice(head, 1);
      else delete (container as Doc)[head as string];
    } else if (Array.isArray(container) && typeof head === 'number') {
      container[head] = value;
    } else {
      (container as Doc)[head as string] = value;
    }
  } else {
    const child = setSegs(
      Array.isArray(container) ? container[head as number] : (container as Doc)[head as string],
      rest,
      value,
    );
    if (Array.isArray(container)) container[head as number] = child;
    else (container as Doc)[head as string] = child;
  }
  return container;
}

/**
 * Copia del documento con `path` = `value`. Sin cambiar el original. `value === undefined` quita el campo (y, si el
 * camino no existe, devuelve el mismo documento). Crea los objetos intermedios que falten.
 */
export function setAt(doc: Doc, path: Path, value: unknown): Doc {
  if (value === undefined && getAt(doc, path) === undefined) return doc;
  return setSegs(doc, parsePath(path), value) as Doc;
}

// ── Lectura del texto ───────────────────────────────────────────────────────────────────────────────────────

/** Lee un texto JSON y exige un objeto. El mensaje sale en español, como el de la validación. */
export function parseDocumentText(text: string): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `el texto no es un JSON válido: ${detail}` };
  }
  if (!isObj(value)) return { ok: false, message: 'el documento debe ser un objeto JSON' };
  return { ok: true, doc: value };
}

// ── Validación local (§5, rangos simples) ───────────────────────────────────────────────────────────────────

const GRID_TOLERANCE = 1e-9;

/**
 * Como `grid` de `ogs_wall::num` (§2.5), sin los valores: el número de decimales del eje (≤ 6), que `to − from` sea
 * múltiplo de `step`, y la cantidad de valores. Devuelve el mensaje de §5 o `null`, y la cantidad si es válido.
 */
export function gridCheck(from: number, to: number, step: number): { message: string | null; count: number } {
  if (from > to) return { message: 'from debe ser menor o igual que to', count: 0 };
  if (step <= 0) return { message: 'step debe ser mayor que 0', count: 0 };
  let found: { F: number; T: number; P: number } | null = null;
  for (let d = 0; d <= 6 && !found; d += 1) {
    const scale = 10 ** d;
    const scaled = [from, to, step].map((x) => x * scale);
    const ints = scaled.map((x) => Math.round(x));
    const near = scaled.every((x, i) => Math.abs(x - (ints[i] as number)) <= GRID_TOLERANCE * Math.max(1, Math.abs(x)));
    if (near) found = { F: ints[0] as number, T: ints[1] as number, P: ints[2] as number };
  }
  if (!found) return { message: 'la grilla admite como máximo 6 decimales', count: 0 };
  const { F, T, P } = found;
  if ((T - F) % P !== 0) return { message: 'to − from debe ser múltiplo de step', count: 0 };
  return { message: null, count: (T - F) / P + 1 };
}

/**
 * Mensajes de §5 para un eje de `optimization` (ruta `optimization.<eje>`, y `.from`/`.to` para los rangos de la
 * MB-E5). Devuelve la cantidad de valores del eje, o `null` si el eje tiene un error.
 */
function gridIssues(out: Issue[], axis: 'spacing' | 'inclination', grid: Doc): number | null {
  const base = `optimization.${axis}`;
  const { from, to, step } = grid;
  let valid = true;
  if (axis === 'spacing' && isNum(from) && from <= 0) {
    out.push({ path: `${base}.from`, message: 'debe ser mayor que 0' });
    valid = false;
  }
  if (axis === 'inclination') {
    for (const [key, x] of [['from', from], ['to', to]] as const) {
      if (isNum(x) && (x < 0 || x > 45)) {
        out.push({ path: `${base}.${key}`, message: 'debe estar entre 0 y 45 grados' });
        valid = false;
      }
    }
  }
  if (!isNum(from) || !isNum(to) || !isNum(step)) return null;
  const check = gridCheck(from, to, step);
  if (check.message) {
    out.push({ path: base, message: check.message });
    return null;
  }
  return valid ? check.count : null;
}

/**
 * Reglas locales del contrato §5 que el formulario puede adelantar. Un campo ausente o de otro tipo no se valida
 * aquí (lo dice el motor con el mensaje de esquema). Orden: el del contrato, aproximado.
 */
export function validateLocal(doc: Doc): Issue[] {
  const out: Issue[] = [];
  const at = (path: Path) => getAt(doc, path);
  const positive = (path: Path) => {
    const x = at(path);
    if (isNum(x) && x <= 0) out.push({ path, message: 'debe ser mayor que 0' });
  };
  const nonNegative = (path: Path) => {
    const x = at(path);
    if (isNum(x) && x < 0) out.push({ path, message: 'debe ser mayor o igual que 0' });
  };
  const friction = (path: Path) => {
    const x = at(path);
    if (isNum(x) && (x <= 0 || x >= 50)) out.push({ path, message: 'debe estar entre 0 y 50 grados, sin incluirlos' });
  };
  const angle = (path: Path) => {
    const x = at(path);
    if (isNum(x) && (x < 0 || x > 45)) out.push({ path, message: 'debe estar entre 0 y 45 grados' });
  };

  const format = at('format');
  if (format !== undefined && format !== 'opengeoslide-wall') out.push({ path: 'format', message: 'se esperaba "opengeoslide-wall"' });
  const version = at('version');
  if (version !== undefined && version !== '0.1' && version !== '0.2') {
    out.push({ path: 'version', message: `versión no admitida: "${String(version)}"; este motor lee la 0.1 y la 0.2` });
  }
  const units = at('units');
  if (units !== undefined && units !== 'SI') out.push({ path: 'units', message: 'solo se admite "SI"' });
  const wallType = at('wall.type');
  if (wallType !== undefined && wallType !== 'soldier_pile_lagging') out.push({ path: 'wall.type', message: `tipo de muro no admitido: "${String(wallType)}"` });

  for (const field of ['meta.id', 'meta.title'] as const) {
    const x = at(field);
    if (typeof x === 'string' && x.trim() === '') out.push({ path: field, message: 'no puede estar vacío' });
  }

  for (const field of ['wall.height', 'wall.shaft_diameter', 'wall.length']) positive(field);
  for (const soil of ['ground.retained', 'ground.below_subgrade']) {
    positive(`${soil}.unit_weight`);
    friction(`${soil}.friction_angle`);
    const c = at(`${soil}.cohesion`);
    if (isNum(c) && c !== 0) out.push({ path: `${soil}.cohesion`, message: 'solo se admite 0 en la versión 0.1 (arena sin cohesión)' });
  }
  nonNegative('ground.surcharge');
  const water = at('ground.water');
  if (water !== undefined && water !== 'none') out.push({ path: 'ground.water', message: 'solo se admite "none" en la versión 0.1' });

  const rows = at('anchors.rows');
  const H = at('wall.height');
  if (Array.isArray(rows) && rows.length !== 2) {
    out.push({ path: 'anchors.rows', message: `se requieren exactamente 2 filas de anclajes (hay ${rows.length})` });
  } else if (Array.isArray(rows) && rows.length === 2) {
    const z1 = isObj(rows[0]) ? rows[0].depth : undefined;
    const z2 = isObj(rows[1]) ? rows[1].depth : undefined;
    if (isNum(z1) && isNum(z2)) {
      if (z1 <= 0 || z1 >= z2) {
        out.push({ path: 'anchors.rows[0].depth', message: 'las profundidades deben cumplir 0 < z₁ < z₂ < H' });
      } else if (isNum(H) && z2 >= H) {
        out.push({ path: 'anchors.rows[1].depth', message: 'las profundidades deben cumplir 0 < z₁ < z₂ < H' });
      }
    }
  }
  angle('anchors.inclination');
  positive('anchors.spacing');

  const tendonType = at('anchors.tendon.type');
  const smts = at('anchors.tendon.strand_smts');
  if (tendonType === 'strand') {
    if (smts === undefined) out.push({ path: 'anchors.tendon.strand_smts', message: 'es obligatorio con type "strand"' });
    else positive('anchors.tendon.strand_smts');
  } else if (tendonType === 'bar' && smts !== undefined) {
    out.push({ path: 'anchors.tendon.strand_smts', message: 'no corresponde con type "bar"' });
  }

  const transfer = at('anchors.bond.ultimate_transfer');
  if (isNum(transfer)) {
    if (transfer <= 0) out.push({ path: 'anchors.bond.ultimate_transfer', message: 'debe ser mayor que 0' });
  } else if (isObj(transfer) && transfer.table === 'fhwa_table_6') {
    if (!table6Row(transfer.soil, transfer.density)) {
      out.push({
        path: 'anchors.bond.ultimate_transfer',
        message: `combinación no válida de la tabla 6 de FHWA: soil "${String(transfer.soil)}" con density "${String(transfer.density)}"`,
      });
    }
    const sptN = transfer.spt_n;
    if (isNum(sptN) && sptN < 0) out.push({ path: 'anchors.bond.ultimate_transfer.spt_n', message: 'debe ser mayor o igual que 0' });
  }
  positive('anchors.bond.factor_of_safety');
  positive('anchors.bond.min_length');
  const minLen = at('anchors.bond.min_length');
  const maxLen = at('anchors.bond.max_length');
  if (isNum(minLen) && isNum(maxLen) && maxLen < minLen) {
    out.push({ path: 'anchors.bond.max_length', message: 'debe ser mayor o igual que min_length' });
  } else {
    positive('anchors.bond.max_length');
  }
  positive('anchors.bond.length_step');

  positive('anchors.unbonded.min_length');
  const margin = at('anchors.unbonded.margin');
  if (isNum(margin) && margin <= 0) out.push({ path: 'anchors.unbonded.margin', message: 'debe ser mayor que 0' });
  nonNegative('anchors.min_cover');

  positive('pile.steel_yield');
  const ratio = at('pile.allowable_ratio');
  if (isNum(ratio) && (ratio <= 0 || ratio > 1)) out.push({ path: 'pile.allowable_ratio', message: 'debe ser mayor que 0 y como máximo 1' });

  const catalog = at('pile.catalog');
  if (Array.isArray(catalog)) {
    if (catalog.length === 0) out.push({ path: 'pile.catalog', message: 'el catálogo debe tener al menos un perfil' });
    const seen = new Set<string>();
    catalog.forEach((entry, i) => {
      if (!isObj(entry)) return;
      if (typeof entry.id === 'string') {
        if (seen.has(entry.id)) out.push({ path: 'pile.catalog', message: `id repetido: "${entry.id}"` });
        seen.add(entry.id);
      }
      for (const key of ['section_modulus', 'depth', 'flange_width'] as const) {
        const x = entry[key];
        if (isNum(x) && x <= 0) out.push({ path: `pile.catalog[${i}].${key}`, message: 'debe ser mayor que 0' });
      }
    });
  }

  const clearance = at('pile.radial_clearance');
  const shaft = at('wall.shaft_diameter');
  if (isNum(clearance) && clearance < 0) out.push({ path: 'pile.radial_clearance', message: 'debe ser mayor o igual que 0' });
  if (isNum(clearance) && isNum(shaft) && shaft - 2 * clearance <= 0) {
    out.push({ path: 'pile.radial_clearance', message: 'la holgura deja sin espacio útil la perforación (b − 2·holgura ≤ 0)' });
  }

  const fs = at('pile.embedment.factor_of_safety');
  if (isNum(fs) && fs <= 0) out.push({ path: 'pile.embedment.factor_of_safety', message: 'debe ser mayor que 0' });
  const phi2 = at('ground.below_subgrade.friction_angle');
  if (isNum(fs) && fs > 0 && isNum(phi2) && phi2 > 0 && phi2 < 50) {
    const rad = (phi2 * Math.PI) / 180;
    const kA = Math.tan(Math.PI / 4 - rad / 2) ** 2;
    const kP = Math.tan(Math.PI / 4 + rad / 2) ** 2;
    if (3 * kP / fs - kA <= 0) {
      out.push({
        path: 'pile.embedment.factor_of_safety',
        message: 'con este factor de seguridad el pasivo reducido no supera al activo (3·K_P/FS ≤ K_A): no hay empotramiento finito',
      });
    }
  }
  positive('pile.embedment.length_step');

  if (isObj(at('optimization'))) {
    const spacing = at('optimization.spacing');
    const inclination = at('optimization.inclination');
    const nS = isObj(spacing) ? gridIssues(out, 'spacing', spacing) : null;
    const nI = isObj(inclination) ? gridIssues(out, 'inclination', inclination) : null;
    if (nS !== null && nI !== null && nS * nI > 10000) {
      out.push({ path: 'optimization', message: 'la grilla tiene más de 10000 alternativas' });
    }
  }
  return out;
}

/** Los errores de `issues` cuya ruta es `path` (para mostrar bajo cada campo). */
export function issuesAt(issues: readonly Issue[], path: Path): Issue[] {
  return issues.filter((issue) => issue.path === path);
}
