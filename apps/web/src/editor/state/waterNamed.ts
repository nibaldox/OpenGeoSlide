// Agua con nombre (AG, WEB-agua, F10.2 y F10.4): piezométricas con id y grillas de presiones. Puro: sin React ni DOM.
//
// Reúne las reglas que comparten el reductor, `validateLocal` y el panel de agua:
//  - el id de una piezométrica (no vacío, distinto de `"dry"` y único) y el de una grilla (no vacío y único);
//  - las referencias de los materiales (`piezometric`, `pore_grid`) y de las variables probabilísticas (`target.piezometric`);
//  - el CSV `x,y,v` de una grilla, con las reglas y los textos de F10.4 (los mismos del motor, `pore_grid::check_points`).

import type { Material, Model, Point, PoreGrid, PoreGridInterpolation, PoreGridOutside, PoreGridPoint, PoreGridQuantity } from '../../engine/types';
import { isFiniteNumber } from './docUtils';

/** El id reservado de F10.2: «sin presión de agua». */
export const DRY_ID = 'dry';
/** Tope de puntos de una grilla `tps` (F10.4). */
export const MAX_TPS_POINTS = 2000;

export const PORE_GRID_QUANTITIES: readonly PoreGridQuantity[] = ['total_head', 'pressure_head', 'pore_pressure'];
export const PORE_GRID_INTERPOLATIONS: readonly PoreGridInterpolation[] = ['tin', 'tps'];
export const PORE_GRID_OUTSIDES: readonly PoreGridOutside[] = ['error', 'extrapolate'];

/** Qué es `v` y en qué unidad, para los rótulos del panel. */
export const QUANTITY_LABEL: Record<PoreGridQuantity, string> = {
  total_head: 'Altura total H (longitud)',
  pressure_head: 'Altura de presión hp (longitud)',
  pore_pressure: 'Presión de poros p (tensión)',
};

/** Texto de F10.4 para `extrapolate` con `tin` (el mismo del motor, sin el nombre de la grilla). */
export const TIN_NO_EXTRAPOLATE_TEXT = 'TIN no extrapola: usa tps o agrega puntos en el borde';

// ---------------------------------------------------------------------------------------------------------------
// Ids
// ---------------------------------------------------------------------------------------------------------------

/** Por qué no sirve `id` como id de una piezométrica con nombre (`others`: los ids de las demás), o `null` si sirve. */
export function piezometricIdError(id: unknown, others: readonly string[]): string | null {
  if (typeof id !== 'string' || id.trim() === '') return 'El id de la piezométrica no puede estar vacío.';
  if (id === DRY_ID) return `El id «${DRY_ID}» está reservado: en un material significa «sin presión de agua».`;
  if (others.includes(id)) return `Ya existe una piezométrica con el id «${id}»: cada id debe ser único.`;
  return null;
}

/** Por qué no sirve `id` como id de una grilla (`others`: los ids de las demás), o `null` si sirve. */
export function poreGridIdError(id: unknown, others: readonly string[]): string | null {
  if (typeof id !== 'string' || id.trim() === '') return 'El id de la grilla no puede estar vacío.';
  if (others.includes(id)) return `Ya existe una grilla con el id «${id}»: cada id debe ser único.`;
  return null;
}

/** Un id libre `base`, `base2`, `base3`…, que no esté en `taken` ni sea `"dry"`. */
export function freshId(base: string, taken: readonly string[]): string {
  const ok = (id: string): boolean => id !== DRY_ID && !taken.includes(id);
  if (ok(base)) return base;
  for (let n = 2; ; n += 1) if (ok(`${base}${n}`)) return `${base}${n}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Referencias de los materiales y de las variables probabilísticas
// ---------------------------------------------------------------------------------------------------------------

/** Quién usa la piezométrica `id`: materiales (por su nombre o id) y variables probabilísticas (por su id). */
export interface PiezometricUse {
  materials: string[];
  variables: string[];
}

function variableTargets(doc: Model): { id: string; index: number; piezometric: string | null | undefined }[] {
  const vars = doc.analysis.probabilistic?.variables ?? [];
  const out: { id: string; index: number; piezometric: string | null | undefined }[] = [];
  vars.forEach((v, index) => {
    const t = v.target as { water?: string; piezometric?: string | null };
    if (t.water === 'piezometric_shift') out.push({ id: v.id, index, piezometric: t.piezometric });
  });
  return out;
}

export function piezometricUse(doc: Model, id: string): PiezometricUse {
  return {
    materials: doc.materials.filter((m) => m.piezometric === id).map((m) => m.name || m.id),
    variables: variableTargets(doc).filter((t) => t.piezometric === id).map((t) => t.id),
  };
}

/**
 * `analysis` con el objetivo `piezometric_shift` de las variables probabilísticas que apuntaban a `from` apuntando a `to`
 * (la misma referencia si ninguna lo usa).
 */
export function renameVariableTargets<A extends Model['analysis']>(analysis: A, from: string, to: string): A {
  const vars = analysis.probabilistic?.variables;
  if (!vars || !vars.some((v) => (v.target as { piezometric?: string | null }).piezometric === from)) return analysis;
  const variables = vars.map((v) => ((v.target as { piezometric?: string | null }).piezometric === from ? { ...v, target: { ...v.target, piezometric: to } } : v));
  return { ...analysis, probabilistic: { ...analysis.probabilistic!, variables } } as A;
}

export function poreGridUse(doc: Model, id: string): string[] {
  return doc.materials.filter((m) => m.pore_grid === id).map((m) => m.name || m.id);
}

/** El texto de por qué no se puede borrar `id` (en uso), o `null` si se puede. */
export function piezometricRemoveBlock(doc: Model, id: string): string | null {
  const use = piezometricUse(doc, id);
  const parts: string[] = [];
  if (use.materials.length > 0) parts.push(`${use.materials.length === 1 ? 'el material' : 'los materiales'} ${use.materials.map((n) => `«${n}»`).join(', ')}`);
  if (use.variables.length > 0) parts.push(`${use.variables.length === 1 ? 'la variable' : 'las variables'} ${use.variables.map((n) => `«${n}»`).join(', ')} de la probabilidad`);
  return parts.length === 0 ? null : `La piezométrica «${id}» la usa ${parts.join(' y ')}: cambie esa fuente antes de borrarla.`;
}

export function poreGridRemoveBlock(doc: Model, id: string): string | null {
  const use = poreGridUse(doc, id);
  if (use.length === 0) return null;
  return `La grilla «${id}» la usa ${use.length === 1 ? 'el material' : 'los materiales'} ${use.map((n) => `«${n}»`).join(', ')}: cambie su fuente de presión antes de borrarla.`;
}

/** Materiales con la referencia `field` cambiada de `from` a `to` (la misma lista si ninguno la usa). */
export function renameMaterialRefs(materials: Material[], field: 'piezometric' | 'pore_grid', from: string, to: string): Material[] {
  if (!materials.some((m) => m[field] === from)) return materials;
  return materials.map((m) => (m[field] === from ? { ...m, [field]: to } : m));
}

// ---------------------------------------------------------------------------------------------------------------
// Puntos de una grilla (F10.4)
// ---------------------------------------------------------------------------------------------------------------

export interface PointsCheck {
  /** Textos de los errores, vacío si los puntos sirven. Nombran la grilla con su id, como el motor. */
  errors: string[];
}

/**
 * Las reglas de los puntos de F10.4, en el orden y con los textos del motor (`pore_grid::check_points`): `extrapolate` solo con `tps`, a lo más
 * 2000 puntos con `tps`, tres o más, finitos, sin dos con el mismo (x, y) y no todos sobre una recta. El motor es el juez final (su predicado de
 * orientación es exacto; aquí es el producto vectorial en coma flotante).
 */
export function checkPoreGridPoints(
  id: string,
  points: readonly (readonly number[])[],
  interpolation: PoreGridInterpolation,
  outside: PoreGridOutside | undefined,
): PointsCheck {
  const errors: string[] = [];
  if (outside === 'extrapolate' && interpolation === 'tin') errors.push(`la grilla '${id}': ${TIN_NO_EXTRAPOLATE_TEXT}`);
  const n = points.length;
  if (interpolation === 'tps' && n > MAX_TPS_POINTS) errors.push(`la grilla '${id}' tiene ${n} puntos y tps admite hasta ${MAX_TPS_POINTS}: usa tin o reduce los puntos`);
  if (n < 3) {
    errors.push(`la grilla '${id}' necesita al menos 3 puntos no colineales, no ${n}`);
    return { errors };
  }
  if (points.some((p) => !(Array.isArray(p) && p.length === 3 && isFiniteNumber(p[0]) && isFiniteNumber(p[1]) && isFiniteNumber(p[2])))) {
    errors.push(`la grilla '${id}' tiene valores no finitos`);
    return { errors };
  }
  const seen = new Set<string>();
  for (const p of points) {
    // −0 y +0 son la misma coordenada.
    const key = `${p[0] + 0}|${p[1] + 0}`;
    if (seen.has(key)) {
      errors.push(`la grilla '${id}' tiene dos puntos con el mismo (x, y): (${p[0] + 0}, ${p[1] + 0})`);
      return { errors };
    }
    seen.add(key);
  }
  if (allCollinear(points)) errors.push(`la grilla '${id}' tiene todos sus puntos sobre una recta: necesita al menos 3 no colineales`);
  return { errors };
}

function allCollinear(points: readonly (readonly number[])[]): boolean {
  const a = points[0]!;
  const b = points.find((p) => p[0] !== a[0] || p[1] !== a[1]);
  if (!b) return true;
  const dx = b[0]! - a[0]!;
  const dy = b[1]! - a[1]!;
  return points.every((p) => (p[0]! - a[0]!) * dy - (p[1]! - a[1]!) * dx === 0);
}

// ---------------------------------------------------------------------------------------------------------------
// CSV `x,y,v`
// ---------------------------------------------------------------------------------------------------------------

export type CsvParse = { ok: true; points: PoreGridPoint[]; header: boolean } | { ok: false; errors: string[] };

/** Un número decimal finito (punto decimal; sin separador de miles), o `null`. */
function parseNumber(text: string): number | null {
  const t = text.trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/**
 * Lee un CSV `x,y,v` en el navegador. Reglas:
 *  - separador coma; espacios alrededor de cada celda; punto decimal; BOM, líneas en blanco y líneas que empiezan con `#` se ignoran;
 *  - una primera fila con las tres celdas no numéricas es el encabezado (se omite); cualquier otra fila no numérica es un error;
 *  - exactamente 3 celdas por fila y valores finitos. Los errores dicen la línea (1 = la primera del archivo).
 * Las reglas de los puntos (≥ 3 no colineales, sin duplicados) las comprueba `checkPoreGridPoints`.
 */
export function parsePoreGridCsv(text: string): CsvParse {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const errors: string[] = [];
  const points: PoreGridPoint[] = [];
  let header = false;
  let firstData = true;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const cells = line.split(',');
    const nums = cells.map(parseNumber);
    if (firstData) {
      firstData = false;
      if (cells.length === 3 && nums.every((v) => v === null) && !cells.some((c) => c.trim() === '')) {
        header = true;
        return;
      }
    }
    if (cells.length !== 3) {
      errors.push(`Línea ${i + 1}: se esperan 3 columnas x,y,v separadas por coma, y hay ${cells.length}.`);
      return;
    }
    const bad = (['x', 'y', 'v'] as const).filter((_, k) => nums[k] === null);
    if (bad.length > 0) {
      errors.push(`Línea ${i + 1}: ${bad.length === 1 ? 'la columna' : 'las columnas'} ${bad.join(', ')} no ${bad.length === 1 ? 'es un número finito' : 'son números finitos'} («${line}»).`);
      return;
    }
    points.push([nums[0]!, nums[1]!, nums[2]!]);
  });
  if (errors.length > 0) return { ok: false, errors };
  if (points.length === 0) return { ok: false, errors: ['El archivo no tiene filas x,y,v.'] };
  return { ok: true, points, header };
}

// ---------------------------------------------------------------------------------------------------------------
// Piezométricas: líneas
// ---------------------------------------------------------------------------------------------------------------

/** Una línea de piezométrica con las reglas de la línea por defecto: ≥ 2 puntos finitos con x estrictamente creciente. */
export function isValidLine(line: readonly Point[]): boolean {
  if (!Array.isArray(line) || line.length < 2) return false;
  for (let i = 0; i < line.length; i += 1) {
    const p = line[i];
    if (!(Array.isArray(p) && isFiniteNumber(p[0]) && isFiniteNumber(p[1]))) return false;
    if (i > 0 && !(p[0] > line[i - 1]![0])) return false;
  }
  return true;
}

export function gridFromParts(id: string, quantity: PoreGridQuantity, points: PoreGridPoint[], interpolation: PoreGridInterpolation, outside: PoreGridOutside): PoreGrid {
  // `outside` solo se escribe si no es el valor por omisión (`error`): el modelo guardado es el mismo que escribiría quien lo hace a mano.
  const grid: PoreGrid = { id, quantity, points: points.map((p): PoreGridPoint => [p[0], p[1], p[2]]), interpolation };
  if (outside !== 'error') grid.outside = outside;
  return grid;
}
