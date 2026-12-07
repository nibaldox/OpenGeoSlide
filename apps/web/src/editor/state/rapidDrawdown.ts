// Desembalse rápido (v0.10, briefs/10_CONTRATOS_AG.md E20b §1, E20c §2-§3, E20i §1): la validación local, con las reglas y los textos de
// `drawdown::validate` del motor, en su mismo orden (el motor se detiene en el primer error; aquí se listan todos y el primero es el suyo).
// Más los valores por omisión de la entrada de «Análisis»: el método preseleccionado (§G-1.b) y la línea de antes inicial.

import type { Point, RapidDrawdown, RapidDrawdownMethod } from '../../engine/types';
import type { Issue, ModelDoc } from '../types';

/** `duncan_3_stage` es el que recomienda el USACE (EM 1110-2-1902, §G-1.b): la web lo preselecciona (E20b §1). */
export const RD_DEFAULT_METHOD: RapidDrawdownMethod = 'duncan_3_stage';

export const RD_METHOD_ORDER: readonly RapidDrawdownMethod[] = ['duncan_3_stage', 'usace_2_stage', 'bbar'];

/** Etiqueta de cada método del desembalse: la del selector, la de la tarjeta de resultados y la del informe. */
export const RD_METHOD_LABELS: Record<RapidDrawdownMethod, string> = {
  duncan_3_stage: 'Duncan, Wright y Wong (3 etapas)',
  usace_2_stage: 'USACE (2 etapas, envolvente de 1970)',
  bbar: 'B̄ (exceso de presión de poros)',
};

/** Una línea de lo que hace cada método y de qué campo del material lee: va junto al selector. */
export const RD_METHOD_HINTS: Record<RapidDrawdownMethod, string> = {
  duncan_3_stage:
    'Recomendado por el USACE (EM 1110-2-1902, G-1.b). Tres etapas: consolidación con la línea de antes, resistencia no drenada tras el descenso y revisión del drenaje de las dovelas. Lee la envolvente R («drawdown») de cada material; el que no la tiene drena libremente.',
  usace_2_stage:
    'Envolvente compuesta de 1970: dos etapas, la consolidación con la línea de antes y la resistencia no drenada tras el descenso (la menor entre la drenada y la envolvente R). Lee la envolvente R («drawdown») de cada material.',
  bbar: 'Una sola resolución con la línea de después: la presión de poros de los materiales con B̄ es la de antes menos B̄ por el peso de la columna de agua retirada sobre el terreno. Lee el B̄ («bbar») de cada material; el que no lo tiene drena.',
};

/** Los métodos de análisis que admite el desembalse (E20b §1); los demás son `InvalidModel`. */
export const RD_ALLOWED_METHODS: readonly string[] = ['bishop', 'spencer', 'morgenstern_price'];

/** Texto con el que «Análisis» deshabilita un método incompatible con el desembalse (el del motor). */
export function rdMethodDisabledText(method: string): string {
  return `analysis.methods: "${method}" no se admite con analysis.rapid_drawdown (solo bishop, spencer y morgenstern_price)`;
}

type Json = Record<string, unknown>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Ordenada de una línea en `x`, constante fuera de los extremos (`geometry::line_y` del motor). `null` si la línea no sirve. */
export function lineY(line: readonly Point[], x: number): number | null {
  const first = line[0];
  const last = line[line.length - 1];
  if (first === undefined || last === undefined) return null;
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < line.length; i += 1) {
    const a = line[i - 1] as Point;
    const b = line[i] as Point;
    if (x <= b[0]) return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  }
  return last[1];
}

/** Reglas de una línea piezométrica (las de la línea por defecto): al menos 2 puntos, finitos y con x estrictamente creciente. */
function lineError(name: string, line: unknown): string | null {
  if (!Array.isArray(line) || line.length < 2) return `${name} necesita al menos 2 puntos`;
  if (line.some((p) => !(Array.isArray(p) && isNum(p[0]) && isNum(p[1])))) return `coordenadas no finitas en ${name}`;
  for (let i = 1; i < line.length; i += 1) {
    if ((line[i] as Point)[0] <= (line[i - 1] as Point)[0]) return `${name} debe tener x estrictamente creciente`;
  }
  return null;
}

/** Extremos en x del modelo: la caja de los vértices de las regiones (como `PreparedModel::new`). `null` si no se puede decir. */
function modelXRange(doc: ModelDoc): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of doc.regions ?? []) {
    for (const p of r.polygon ?? []) {
      if (!(Array.isArray(p) && isNum(p[0]))) return null;
      lo = Math.min(lo, p[0]);
      hi = Math.max(hi, p[0]);
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/** «En todo x» (E20b §1): en la unión de los vértices de ambas líneas dentro del modelo y en sus dos extremos. Devuelve el primer x que falla. */
function beforeBelowAfter(before: readonly Point[], after: readonly Point[], ends: [number, number] | null): { x: number; yBefore: number; yAfter: number } | null {
  const inside = (x: number): boolean => ends === null || (x >= ends[0] && x <= ends[1]);
  const xs = [...before, ...after].map((p) => p[0]).filter(inside);
  if (ends !== null) xs.push(ends[0], ends[1]);
  for (const x of [...new Set(xs)].sort((a, b) => a - b)) {
    const yBefore = lineY(before, x);
    const yAfter = lineY(after, x);
    if (yBefore !== null && yAfter !== null && yBefore < yAfter) return { x, yBefore, yAfter };
  }
  return null;
}

const MODEL_NAME: Record<string, string> = { mohr_coulomb: 'mohr_coulomb' };

/**
 * Las reglas de `drawdown::validate`, con sus textos, en su orden:
 * 1. sin `analysis.rapid_drawdown`, ningún material lleva `drawdown`;
 * 2. con él: `method` y la línea de antes (con las reglas de la línea por defecto), la línea de después (`water.piezometric_line`) obligatoria y la de
 *    antes por encima o al nivel de la de después en todo x del modelo;
 * 3. `drawdown` solo en `mohr_coulomb`, con `c_r ≥ 0` y `0 ≤ phi_r < 90`, sin `joints`, `anisotropy` ni `piezometric: "dry"` en el mismo material;
 * 4. el método decide el campo: `drawdown` no va con `bbar`; `bbar` no va con `duncan_3_stage` ni `usace_2_stage`;
 * 5. una sola fuente de u: ni `piezometric` (salvo `"dry"`), `pore_grid`, `ru` ni `hu`, ni `water.piezometrics` o `water.pore_grids` con entradas;
 * 6. los incompatibles: sismo con kh o kv ≠ 0, refuerzos, grieta, probabilístico, `bbar_fill`, `excess_pore_pressure` y los métodos distintos de
 *    Bishop, Spencer y Morgenstern-Price.
 */
export function validateRapidDrawdown(doc: ModelDoc, issues: Issue[]): void {
  const add = (text: string, path: string): void => {
    issues.push({ source: 'local', severity: 'error', code: 'editor.rapid_drawdown', text, path });
  };
  const materials = (doc.materials ?? []) as unknown as Json[];
  const spec = doc.analysis.rapid_drawdown as (Partial<RapidDrawdown> & Json) | null | undefined;
  const firstWith = (field: string): number => materials.findIndex((m) => m[field] !== undefined && m[field] !== null);

  if (spec === undefined || spec === null) {
    const i = firstWith('drawdown');
    if (i >= 0) add(`materials[${i}].drawdown exige analysis.rapid_drawdown`, `/materials/${i}/drawdown`);
    return;
  }

  const base = '/analysis/rapid_drawdown';
  const method = spec.method;
  if (method === undefined || method === null) add('analysis.rapid_drawdown.method es obligatorio', `${base}/method`);
  else if (!RD_METHOD_ORDER.includes(method)) add(`analysis.rapid_drawdown.method debe ser "duncan_3_stage", "usace_2_stage" o "bbar", no "${String(method)}"`, `${base}/method`);

  const before = spec.piezometric_line_before;
  const lineName = 'analysis.rapid_drawdown.piezometric_line_before';
  let beforeOk = false;
  if (before === undefined || before === null) add(`${lineName} es obligatorio`, `${base}/piezometric_line_before`);
  else {
    const e = lineError(lineName, before);
    if (e !== null) add(e, `${base}/piezometric_line_before`);
    else beforeOk = true;
  }

  const after = doc.water?.piezometric_line;
  if (after === undefined || after === null) {
    add('con analysis.rapid_drawdown, water.piezometric_line es obligatoria (es la línea de después del desembalse)', '/water/piezometric_line');
  } else if (beforeOk && lineError('water.piezometric_line', after) === null) {
    const bad = beforeBelowAfter(before as Point[], after, modelXRange(doc));
    if (bad !== null) {
      add(
        `${lineName} queda por debajo de water.piezometric_line en x = ${bad.x} (${bad.yBefore} < ${bad.yAfter}): la línea de antes debe quedar por encima o al nivel de la de después en todo x`,
        `${base}/piezometric_line_before`,
      );
    }
  }

  materials.forEach((m, i) => {
    const env = m.drawdown as { c_r?: unknown; phi_r?: unknown } | null | undefined;
    if (env === undefined || env === null) return;
    const at = `/materials/${i}`;
    if (m.model !== 'mohr_coulomb') {
      add(`materials[${i}].drawdown: solo un material mohr_coulomb admite drawdown, y el material '${String(m.id)}' es "${String(MODEL_NAME[String(m.model)] ?? m.model)}"`, `${at}/drawdown`);
      return;
    }
    if (!(isNum(env.c_r) && env.c_r >= 0)) add(`el c_r del material '${String(m.id)}' debe ser >= 0, no ${String(env.c_r)}`, `${at}/drawdown/c_r`);
    else if (!(isNum(env.phi_r) && env.phi_r >= 0 && env.phi_r < 90)) add(`el phi_r del material '${String(m.id)}' debe estar en [0, 90), no ${String(env.phi_r)}`, `${at}/drawdown/phi_r`);
    else if (m.joints !== undefined && m.joints !== null) {
      add(`materials[${i}].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)`, `${at}/joints`);
    } else if (m.anisotropy !== undefined && m.anisotropy !== null) {
      add(`materials[${i}].anisotropy no se admite en un material con drawdown (la resistencia no drenada de una etapa no lleva el modificador; E20c §2)`, `${at}/anisotropy`);
    } else if (m.piezometric === 'dry') {
      add(`materials[${i}] con piezometric "dry" no admite drawdown (un material seco no tiene presión de agua retenida ni resistencia no drenada; E20c §3)`, `${at}/piezometric`);
    }
  });

  if (method === 'bbar') {
    const i = firstWith('drawdown');
    if (i >= 0) add(`materials[${i}].drawdown no va con analysis.rapid_drawdown.method "bbar" (el método B̄ usa materials[].bbar)`, `${matPath(i)}/drawdown`);
  } else if (method === 'duncan_3_stage' || method === 'usace_2_stage') {
    const i = firstWith('bbar');
    if (i >= 0) add(`materials[${i}].bbar no va con analysis.rapid_drawdown.method "${method}" (la envolvente R va en materials[].drawdown)`, `${matPath(i)}/bbar`);
  }

  const oneSource = 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto';
  materials.forEach((m, i) => {
    const id = m.piezometric;
    if (typeof id === 'string' && id !== 'dry') add(`${oneSource}: materials[${i}].piezometric "${id}" no se admite (solo "dry")`, `${matPath(i)}/piezometric`);
    if (id === 'dry') {
      if (m.unit_weight_sat !== undefined && m.unit_weight_sat !== null) {
        add(
          `${oneSource}: materials[${i}] con piezometric "dry" y unit_weight_sat aún no se admite (la regla de peso de F10.2.5 para un material seco es AG-W1a); quite unit_weight_sat`,
          `${matPath(i)}/unit_weight_sat`,
        );
      }
      if (m.bbar !== undefined && m.bbar !== null) {
        add(`${oneSource}: materials[${i}] con piezometric "dry" no admite bbar (un material seco no tiene presión de agua retenida; E20c §3)`, `${matPath(i)}/bbar`);
      }
    }
    for (const field of ['pore_grid', 'ru', 'hu']) {
      if (m[field] !== undefined && m[field] !== null) add(`${oneSource}: materials[${i}].${field} no se admite`, `${matPath(i)}/${field}`);
    }
  });
  const water = (doc.water ?? {}) as Json;
  for (const field of ['piezometrics', 'pore_grids']) {
    const entries = water[field];
    if (Array.isArray(entries) && entries.length > 0) add(`${oneSource}: water.${field} no se admite (debe estar vacío o ausente)`, `/water/${field}`);
  }

  const seismic = doc.analysis.seismic;
  if (seismic !== undefined && seismic !== null && ((seismic.kh ?? 0) !== 0 || (seismic.kv ?? 0) !== 0)) {
    add('analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown', '/analysis/seismic');
  }
  if ((doc.reinforcements ?? []).length > 0) add('reinforcements es incompatible con analysis.rapid_drawdown', '/reinforcements');
  if (doc.analysis.tension_crack !== undefined && doc.analysis.tension_crack !== null) add('analysis.tension_crack es incompatible con analysis.rapid_drawdown', '/analysis/tension_crack');
  if (doc.analysis.probabilistic !== undefined && doc.analysis.probabilistic !== null) add('analysis.probabilistic es incompatible con analysis.rapid_drawdown', '/analysis/probabilistic');
  const fill = firstWith('bbar_fill');
  if (fill >= 0) add(`materials[${fill}].bbar_fill es incompatible con analysis.rapid_drawdown`, `${matPath(fill)}/bbar_fill`);
  (doc.loads ?? []).forEach((load, i) => {
    const marked = (load as unknown as Json).excess_pore_pressure;
    if (marked !== undefined && marked !== null) add(`loads[${i}].excess_pore_pressure es incompatible con analysis.rapid_drawdown`, `/loads/${i}/excess_pore_pressure`);
  });
  for (const m of doc.analysis.methods ?? []) {
    if (!RD_ALLOWED_METHODS.includes(m)) add(rdMethodDisabledText(m), '/analysis/methods');
  }
}

function matPath(i: number): string {
  return `/materials/${i}`;
}

// ───────────────────────── Comandos y valores iniciales de la entrada de «Análisis» ─────────────────────────

const round2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * Línea de antes inicial al encender el desembalse: la de después (`water.piezometric_line`) con los mismos vértices y subida un 25 % de la altura
 * del modelo, así cumple «por encima o al nivel en todo x» (E20b §1). Sin línea de después, una horizontal a tres cuartos de la altura (la de después
 * es obligatoria y el panel lo dice; sin ella no hay con qué comparar).
 */
export function defaultLineBefore(doc: ModelDoc): Point[] {
  const ys: number[] = [];
  const xs: number[] = [];
  for (const r of doc.regions ?? []) {
    for (const [x, y] of r.polygon ?? []) {
      if (isNum(x) && isNum(y)) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  const yMin = ys.length > 0 ? Math.min(...ys) : 0;
  const height = ys.length > 0 ? Math.max(...ys) - yMin : 0;
  const lift = round2(Math.max(height * 0.25, 0.01));
  const after = doc.water?.piezometric_line;
  if (Array.isArray(after) && after.length >= 2) return after.map(([x, y]): Point => [x, round2(y + lift)]);
  const y = round2(yMin + 0.75 * height);
  return xs.length > 0 ? [[Math.min(...xs), y], [Math.max(...xs), y]] : [[0, y], [1, y]];
}

type PatchCommand = { type: 'analysis/patch'; patch: { rapid_drawdown: RapidDrawdown | undefined } };

/** Enciende el desembalse: `duncan_3_stage` (§G-1.b) y la línea de antes inicial. No hace nada si ya está encendido. */
export function rapidDrawdownOnCommand(doc: ModelDoc): PatchCommand | null {
  if (doc.analysis.rapid_drawdown != null) return null;
  return { type: 'analysis/patch', patch: { rapid_drawdown: { method: RD_DEFAULT_METHOD, piezometric_line_before: defaultLineBefore(doc) } } };
}

/** Apaga el desembalse: quita `analysis.rapid_drawdown` (el archivo vuelve a su versión mínima al guardar). */
export function rapidDrawdownOffCommand(doc: ModelDoc): PatchCommand | null {
  return doc.analysis.rapid_drawdown == null ? null : { type: 'analysis/patch', patch: { rapid_drawdown: undefined } };
}

/** Cambia el método conservando la línea de antes. `null` si no cambia nada. */
export function rapidDrawdownMethodCommand(doc: ModelDoc, method: RapidDrawdownMethod): PatchCommand | null {
  const spec = doc.analysis.rapid_drawdown;
  if (spec == null || spec.method === method) return null;
  return { type: 'analysis/patch', patch: { rapid_drawdown: { method, piezometric_line_before: spec.piezometric_line_before } } };
}

/** Reemplaza la línea de antes conservando el método. `null` si no cambia nada. */
export function rapidDrawdownLineCommand(doc: ModelDoc, line: readonly Point[]): PatchCommand | null {
  const spec = doc.analysis.rapid_drawdown;
  if (spec == null) return null;
  const same = spec.piezometric_line_before.length === line.length && spec.piezometric_line_before.every((p, i) => p[0] === line[i]?.[0] && p[1] === line[i]?.[1]);
  return same ? null : { type: 'analysis/patch', patch: { rapid_drawdown: { method: spec.method, piezometric_line_before: line.map(([x, y]): Point => [x, y]) } } };
}

/** Punto nuevo al final de la línea de antes: a la derecha del último, a su misma altura (como `appendPiezoPoint`). */
export function appendLineBeforePoint(line: readonly Point[], doc: ModelDoc): Point[] {
  const last = line[line.length - 1] as Point;
  const xs = (doc.regions ?? []).flatMap((r) => (r.polygon ?? []).map((p) => p[0])).filter(isNum);
  const width = xs.length > 0 ? Math.max(...xs) - Math.min(...xs) : 1;
  return [...line, [round2(last[0] + round2(Math.max(width / 10, 0.01))), last[1]]];
}

/** Quita el punto `index` de la línea de antes; `null` si quedarían menos de 2. */
export function removeLineBeforePoint(line: readonly Point[], index: number): Point[] | null {
  return line.length <= 2 || index < 0 || index >= line.length ? null : line.filter((_, i) => i !== index);
}
