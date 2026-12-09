// Los campos obligatorios que faltan del documento 0.3 (MB3-E9 E-2 y E-3): alimentan «Faltan N datos», el aviso del Lienzo y el estado de cada paso.
// Por paso y en el orden del formulario. Son los mismos datos que el motor pide con «es obligatorio…» o «falta: …» (`missing03.engine.test.ts` lo prueba contra el
// WASM): los condicionales según el documento (`profile_spacing` con `secant_pile`, `unit_weight_sat` donde cruza la napa, `coefficient` con `pressure > 0`,
// θ y s comunes si una fila no trae la suya, `nc`, `c_u` de los estratos que cruza el mecanismo de fondo…). Puro; no importa nada del núcleo salvo tipos.

import type { Doc } from '../../form';
import type { MissingField } from '../../state/steps';
import { labelOf03, sectionOf03 } from './labels03';
import { STEPS03 } from './steps03';
import { valueAt03 } from './validate03';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** Un campo tiene valor: no es `undefined`/`null` ni un texto vacío. */
const has = (x: unknown): boolean => x !== undefined && x !== null && !(typeof x === 'string' && x.trim() === '');

/** El mecanismo de fondo bajo el sello (`mechanism` del motor): la profundidad, en m, que cruza bajo H. */
function mechanismDepth(method: unknown, width: number, firm: unknown, h: number): number {
  const t = isNum(firm) ? firm - h : undefined;
  const reach = method === 'terzaghi' ? 0.7 * width : width / Math.SQRT2;
  return t === undefined ? reach : Math.min(reach, t);
}

/** Las rutas que faltan de cada paso, en el orden del formulario. */
export function missingByStep03(doc: Doc): Record<string, string[]> {
  const out: Record<string, string[]> = { muro: [], suelo: [], agua: [], anclajes: [], seccion: [], fondo: [] };
  const at = (path: string): unknown => valueAt03(doc, path);
  const need = (step: string, ...paths: string[]): void => {
    for (const path of paths) if (!has(at(path)) && !blankCatalogId(path)) (out[step] as string[]).push(path);
  };
  /** U-03: el motor no exige texto en `structure.catalog[i].id` (no lleva `non_blank`, a diferencia de `meta.id`): un id en blanco es un valor, no un dato que falta. */
  const blankCatalogId = (path: string): boolean => /^structure\.catalog\[\d+\]\.id$/.test(path) && typeof at(path) === 'string';
  const h = at('wall.height');

  // Muro.
  need('muro', 'meta.id', 'meta.title', 'wall.construction', 'wall.height');
  if (at('wall.construction') === 'secant_pile') need('muro', 'wall.profile_spacing');
  if (isObj(at('wall.embedment'))) need('muro', 'wall.embedment.method');
  if (at('wall.embedment.method') === 'given') need('muro', 'wall.embedment.depth');

  // Suelo.
  const strata = Array.isArray(at('ground.strata')) ? (at('ground.strata') as unknown[]) : [];
  if (at('ground.strata') === undefined) need('suelo', 'ground.strata');
  const water = at('ground.water');
  const level = isObj(water) ? water : undefined;
  const basal = at('basal');
  const mechanism =
    isObj(basal) && isNum(basal.width) && basal.width > 0 && isNum(h) && (basal.method === 'das_chang' || basal.method === 'terzaghi' || basal.method === 'bjerrum_eide')
      ? h + mechanismDepth(basal.method, basal.width, basal.firm_depth, h)
      : undefined;
  strata.forEach((raw, i) => {
    const s = isObj(raw) ? raw : {};
    const path = `ground.strata[${i}]`;
    need('suelo', `${path}.top_depth`, `${path}.unit_weight`);
    // La napa cruza el estrato dentro de [0, H]: z_w < H y el estrato tiene una parte bajo z_w.
    const next = isObj(strata[i + 1]) ? (strata[i + 1] as Obj).top_depth : undefined;
    const bottom = isNum(next) ? next : Infinity;
    if (level && isNum(level.table_depth) && isNum(h) && isNum(s.top_depth) && level.table_depth < h && Math.min(bottom, h) > Math.max(s.top_depth, level.table_depth)) need('suelo', `${path}.unit_weight_sat`);
    need('suelo', `${path}.friction_angle`);
    // El mecanismo de fondo cruza el estrato bajo H (con más de 1e-12 m) y no trae `c_u`.
    if (mechanism !== undefined && isNum(s.top_depth) && Math.min(bottom, mechanism) - Math.max(s.top_depth, h as number) > 1e-12) need('suelo', `${path}.undrained_strength`);
  });

  // Agua y sobrecarga.
  need('agua', 'ground.water');
  if (level) need('agua', 'ground.water.table_depth');
  const surcharge = at('ground.surcharge');
  if (isObj(surcharge)) {
    need('agua', 'ground.surcharge.pressure');
    if (isNum(surcharge.pressure) && surcharge.pressure > 0) need('agua', 'ground.surcharge.coefficient');
  }

  // Anclajes: lo común primero, después cada fila.
  const rows = Array.isArray(at('anchors.rows')) ? (at('anchors.rows') as unknown[]).map((r) => (isObj(r) ? r : {})) : [];
  const rowsMissing = at('anchors.rows') === undefined;
  if (rows.some((r) => !has(r.inclination))) need('anclajes', 'anchors.inclination');
  if (rows.some((r) => !has(r.spacing))) need('anclajes', 'anchors.spacing');
  need('anclajes', 'anchors.tendon.type');
  if (at('anchors.tendon.type') === 'strand') need('anclajes', 'anchors.tendon.strand_smts');
  const byStratum = at('anchors.bond.by_stratum') === true;
  if (!byStratum) need('anclajes', 'anchors.bond.ultimate_transfer');
  need('anclajes', 'anchors.bond.factor_of_safety', 'anchors.bond.min_length', 'anchors.bond.max_length', 'anchors.bond.length_step', 'anchors.min_cover');
  const tableParts = (base: string): void => {
    if (isObj(at(base))) need('anclajes', `${base}.soil`, `${base}.density`);
  };
  tableParts('anchors.bond.ultimate_transfer');
  const commonOk = byStratum || has(at('anchors.bond.ultimate_transfer'));
  if (rowsMissing) need('anclajes', 'anchors.rows');
  rows.forEach((row, i) => {
    need('anclajes', `anchors.rows[${i}].depth`);
    if (isObj(row.bond)) tableParts(`anchors.rows[${i}].bond.ultimate_transfer`);
    if (isObj(row.bond) && commonOk) {
      const mergedByStratum = (row.bond.by_stratum ?? at('anchors.bond.by_stratum')) === true;
      if (!mergedByStratum && !has(row.bond.ultimate_transfer) && !has(at('anchors.bond.ultimate_transfer'))) (out.anclajes as string[]).push(`anchors.rows[${i}].bond.ultimate_transfer`);
    }
  });

  // Sección y fondo: solo cuentan si están en el documento.
  if (isObj(at('structure'))) {
    need('seccion', 'structure.steel_yield', 'structure.allowable_ratio');
    const catalog = at('structure.catalog');
    if (Array.isArray(catalog)) catalog.forEach((_, i) => need('seccion', `structure.catalog[${i}].id`, `structure.catalog[${i}].section_modulus`, `structure.catalog[${i}].depth`, `structure.catalog[${i}].flange_width`));
  }
  if (isObj(basal)) {
    need('fondo', 'basal.method', 'basal.width', 'basal.condition');
    if (basal.method === 'terzaghi' || basal.method === 'bjerrum_eide') need('fondo', 'basal.nc');
  }
  return out;
}

/** ¿El paso tiene datos? Los obligatorios cuentan siempre sus faltantes; los opcionales (Sección, Fondo), solo si están en el documento. */
export function activeStep03(doc: Doc, step: string): boolean {
  const at = (path: string): unknown => valueAt03(doc, path);
  switch (step) {
    case 'muro':
      return isObj(at('wall')) || isObj(at('meta'));
    case 'suelo':
      return Array.isArray(at('ground.strata')) && (at('ground.strata') as unknown[]).length > 0;
    case 'agua':
      return at('ground.water') !== undefined || at('ground.surcharge') !== undefined;
    case 'anclajes':
      return isObj(at('anchors'));
    case 'seccion':
      return isObj(at('structure'));
    default:
      return isObj(at('basal'));
  }
}

/** Los campos que faltan, por paso y en el orden del formulario; los que no están en una subsección titulada van primero dentro de cada paso. */
export function missingFields03(doc: Doc): MissingField[] {
  const byStep = missingByStep03(doc);
  const out: MissingField[] = [];
  for (const step of STEPS03) {
    if (step.optional && !activeStep03(doc, step.id)) continue;
    const ofStep = (byStep[step.id] ?? []).map((path): MissingField => {
      const section = sectionOf03(doc, path);
      return { step: step.id, stepLabel: step.label, path, label: labelOf03(path), ...(section !== undefined ? { section } : {}) };
    });
    // `sort` es estable: los campos sueltos del paso, antes que los de un estrato o una fila.
    ofStep.sort((a, b) => Number(a.section !== undefined) - Number(b.section !== undefined));
    out.push(...ofStep);
  }
  return out;
}
