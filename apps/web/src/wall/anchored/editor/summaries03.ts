// Resumen y estado de cada paso del editor 0.3 (MB3-E9 E-3), con las mismas reglas que `wallStepStates` de las otras versiones:
//   error (alguna incidencia del paso) › borrador (una ruta con texto sin aplicar) › vacío u opcional › hecho.
// Un resumen es de una línea, de 40 caracteres como mucho, con coma decimal («3 estratos · φ′ 30–34°», «2 filas · θ 15°»), sin «_» (no admite HTML).
// Puro. Solo importa tipos del núcleo.

import type { StepState, StepStatus } from '../../../editor/app/shellModel';
import type { Doc, Issue } from '../../form';
import { activeStep03, missingByStep03 } from './missing03';
import { STEPS03, stepOfPath03 } from './steps03';
import { valueAt03 } from './validate03';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Máximo de caracteres de un resumen. */
export const SUMMARY_MAX_03 = 40;
const MINUS = '−';

/** Número con coma decimal y a lo más `max` decimales (el signo menos tipográfico). */
export const dec = (x: number, max = 2): string => x.toLocaleString('es', { maximumFractionDigits: max, useGrouping: false }).replace('-', MINUS);
/** La primera forma que cabe; si ninguna, la última recortada. */
const fit = (...forms: string[]): string => forms.find((f) => f.length <= SUMMARY_MAX_03) ?? `${(forms[forms.length - 1] ?? '—').slice(0, SUMMARY_MAX_03 - 1)}…`;
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
/** Un intervalo «a–b» de los valores, o uno solo si son iguales; `null` sin valores. */
function range(values: number[], unit: string, max = 1): string | null {
  if (values.length === 0) return null;
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  return lo === hi ? `${dec(lo, max)}${unit}` : `${dec(lo, max)}–${dec(hi, max)}${unit}`;
}

export const missingText03 = (n: number): string => (n === 1 ? 'Falta 1 dato' : `Faltan ${n} datos`);

const CONSTRUCTION: Record<string, string> = { secant_pile: 'Pilotes secantes', diaphragm: 'Muro pantalla', sheet_pile: 'Tablestaca' };
const BASAL_METHOD: Record<string, string> = { das_chang: 'Das y Chang', terzaghi: 'Terzaghi', bjerrum_eide: 'Bjerrum y Eide' };
const CONDITION: Record<string, string> = { permanent: 'permanente', temporary: 'temporal' };

/** Lo que dice cada paso cuando está completo. */
const SUMMARY: Record<string, (doc: Doc) => string> = {
  muro: (doc) => {
    const h = valueAt03(doc, 'wall.height');
    const kind = CONSTRUCTION[String(valueAt03(doc, 'wall.construction'))];
    const height = isNum(h) ? `H ${dec(h)} m` : undefined;
    return fit([kind, height].filter(Boolean).join(' · ') || 'Muro', height ?? kind ?? 'Muro');
  },
  suelo: (doc) => {
    const strata = valueAt03(doc, 'ground.strata');
    const list = Array.isArray(strata) ? strata : [];
    const phi = range(list.map((s) => (isObj(s) ? s.friction_angle : undefined)).filter(isNum), '°', 0);
    const count = plural(list.length, 'estrato', 'estratos');
    return fit(phi ? `${count} · φ′ ${phi}` : count, count);
  },
  agua: (doc) => {
    const water = valueAt03(doc, 'ground.water');
    const q = valueAt03(doc, 'ground.surcharge.pressure');
    const table = isObj(water) && isNum(water.table_depth) ? `Napa a ${dec(water.table_depth)} m` : 'Sin napa';
    const load = isNum(q) && q > 0 ? `q ${dec(q)} kPa` : 'sin sobrecarga';
    return fit(`${table} · ${load}`, table);
  },
  anclajes: (doc) => {
    const rows = valueAt03(doc, 'anchors.rows');
    const list = Array.isArray(rows) ? rows : [];
    const common = valueAt03(doc, 'anchors.inclination');
    const theta = range(list.map((r) => (isObj(r) && isNum(r.inclination) ? r.inclination : isNum(common) ? common : undefined)).filter(isNum), '°');
    const count = plural(list.length, 'fila', 'filas');
    return fit(theta ? `${count} · θ ${theta}` : count, count);
  },
  seccion: (doc) => {
    const fy = valueAt03(doc, 'structure.steel_yield');
    const r = valueAt03(doc, 'structure.allowable_ratio');
    return fit(`fy ${isNum(fy) ? dec(fy) : '—'} MPa · r ${isNum(r) ? dec(r) : '—'}`, `fy ${isNum(fy) ? dec(fy) : '—'} MPa`);
  },
  fondo: (doc) => {
    const method = BASAL_METHOD[String(valueAt03(doc, 'basal.method'))] ?? 'Fondo';
    const condition = CONDITION[String(valueAt03(doc, 'basal.condition'))];
    return fit(condition ? `${method} · ${condition}` : method, method);
  },
};

/** Lo que dice un paso sin datos. */
const IDLE: Record<string, string> = { seccion: 'Sin sección', fondo: 'Sin revisión de fondo' };

/**
 * Resumen y estado de los seis pasos. `issues` es la salida de `validate`, `draftKeys` las rutas JSON con un borrador sin aplicar; cada una cuenta en el paso
 * de su ruta (las que no tienen paso no cuentan en ninguno).
 */
export function stepStates03(doc: Doc, issues: readonly Issue[], draftKeys: readonly string[]): Record<string, StepState> {
  const errors = new Map<string, number>();
  for (const issue of issues) {
    const id = stepOfPath03(issue.path);
    if (id !== null) errors.set(id, (errors.get(id) ?? 0) + 1);
  }
  const drafted = new Set(draftKeys.map(stepOfPath03));
  const missing = missingByStep03(doc);
  const out: Record<string, StepState> = {};
  for (const step of STEPS03) {
    const active = activeStep03(doc, step.id);
    const lacking = !step.optional || active ? (missing[step.id]?.length ?? 0) : 0;
    const summary = lacking > 0 ? missingText03(lacking) : !active ? (IDLE[step.id] ?? 'Sin datos') : (SUMMARY[step.id] as (d: Doc) => string)(doc);
    const errorCount = errors.get(step.id) ?? 0;
    const base: StepStatus = !active ? (step.optional ? 'optional' : 'empty') : lacking > 0 ? 'empty' : 'done';
    out[step.id] = { summary, status: errorCount > 0 ? 'error' : drafted.has(step.id) ? 'draft' : base, errorCount };
  }
  return out;
}
