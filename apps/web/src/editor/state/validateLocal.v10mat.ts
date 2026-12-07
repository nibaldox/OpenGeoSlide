// Validación local de la v0.10 por material y por carga (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5 y E20b §1, E20c §2-3; pista WEB-mat):
// los mismos textos y el mismo orden que `pore::validate` y la parte de `drawdown::validate` que mira materiales y cargas (`crates/ogs-core/src/pore.rs`
// y `drawdown.rs`). El motor se detiene en el primer error; aquí se listan todos, con el del motor primero.
//
// Lo que NO está aquí (es de otras pistas): las líneas con nombre y las grillas del panel de agua, y las reglas de `analysis.rapid_drawdown` mismo
// (la línea de antes, el método, el sismo, los refuerzos, la grieta, lo probabilístico): el panel de análisis.

import { PIEZOMETRIC_DRY } from '../../engine/materialModels';
import type { Load, Material } from '../../engine/types';
import type { Issue, ModelDoc } from '../types';

const present = (v: unknown): boolean => v !== undefined && v !== null;

function err(text: string, path: string): Issue {
  return { source: 'local', severity: 'error', code: 'editor.out_of_range', text, path };
}

/** Hu fuera de [0, 1], con «auto» entre comillas rectas como lo escribe el motor. */
const HU_RANGE = (id: string, v: number): string => `el hu del material '${id}' debe estar en [0, 1] o ser "auto", no ${v}`;

/**
 * F10.2 a F10.5 de cada material, en el orden de `pore::validate`: una sola fuente, ids que existen, Hu y B̄. Después, lo de `drawdown::validate`
 * que se dice por material y por carga (E20b §1, E20c §2-3). Un `null` cuenta como ausente, como en el motor.
 */
export function validateV10Materials(doc: ModelDoc, issues: Issue[]): void {
  const materials: readonly Material[] = Array.isArray(doc.materials) ? doc.materials : [];
  const lineIds = new Set((Array.isArray(doc.water?.piezometrics) ? doc.water.piezometrics : []).map((l) => l.id));
  const gridIds = new Set((Array.isArray(doc.water?.pore_grids) ? doc.water.pore_grids : []).map((g) => g.id));
  const defaultLine = present(doc.water?.piezometric_line);
  materials.forEach((m, i) => {
    const base = `/materials/${i}`;
    const id = m.id;
    const ru = present(m.ru);
    const piezometric = present(m.piezometric);
    const grid = present(m.pore_grid);
    if (piezometric && ru) issues.push(err(`el material '${id}' tiene piezometric y ru: un material usa una sola fuente de presión`, `${base}/piezometric`));
    if (grid && ru) issues.push(err(`el material '${id}' tiene pore_grid y ru: un material usa una sola fuente de presión`, `${base}/pore_grid`));
    if (grid && piezometric) issues.push(err(`el material '${id}' tiene pore_grid y piezometric: un material usa una sola fuente de presión`, `${base}/pore_grid`));
    if (piezometric && m.piezometric !== PIEZOMETRIC_DRY && !lineIds.has(m.piezometric as string)) {
      issues.push(err(`el material '${id}' usa la piezométrica '${m.piezometric}', que no existe en water.piezometrics`, `${base}/piezometric`));
    }
    if (grid && !gridIds.has(m.pore_grid as string)) {
      issues.push(err(`el material '${id}' usa la grilla '${m.pore_grid}', que no existe en water.pore_grids`, `${base}/pore_grid`));
    }
    if (present(m.hu)) {
      const hu = m.hu;
      if (typeof hu === 'number' && !(Number.isFinite(hu) && hu >= 0 && hu <= 1)) issues.push(err(HU_RANGE(id, hu), `${base}/hu`));
      else if (typeof hu === 'string' && hu !== 'auto') issues.push(err(`el hu del material '${id}' debe estar en [0, 1] o ser "auto", no "${hu}"`, `${base}/hu`));
      if (m.model === 'undrained') issues.push(err(`el material '${id}' es undrained y no admite hu (sus parámetros de agua no se usan)`, `${base}/hu`));
      const why = ru ? 'ru' : grid ? 'pore_grid' : m.piezometric === PIEZOMETRIC_DRY ? 'piezometric "dry"' : null;
      if (why !== null) issues.push(err(`el material '${id}' tiene hu y ${why}: hu solo se usa con una línea piezométrica`, `${base}/hu`));
      else if (!piezometric && !defaultLine) {
        issues.push(err(`el material '${id}' tiene hu pero no tiene línea piezométrica (ni propia ni water.piezometric_line)`, `${base}/hu`));
      }
    }
    if (present(m.bbar)) {
      const b = m.bbar as number;
      if (!(Number.isFinite(b) && b >= 0 && b <= 1)) issues.push(err(`el bbar del material '${id}' debe estar en [0, 1], no ${b}`, `${base}/bbar`));
      if (m.model === 'undrained') issues.push(err(`el material '${id}' es undrained y no admite bbar (sus parámetros de agua no se usan)`, `${base}/bbar`));
    }
  });
  validateDrawdownMaterials(doc, materials, issues);
}

/** La parte de `drawdown::validate` que habla de materiales y cargas (E20b §1, E20c §2-3), en su orden. */
function validateDrawdownMaterials(doc: ModelDoc, materials: readonly Material[], issues: Issue[]): void {
  const spec = doc.analysis?.rapid_drawdown;
  if (!present(spec)) {
    const i = materials.findIndex((m) => present(m.drawdown));
    if (i >= 0) issues.push(err(`materials[${i}].drawdown exige analysis.rapid_drawdown`, `/materials/${i}/drawdown`));
    return;
  }
  materials.forEach((m, i) => {
    const env = m.drawdown;
    if (!present(env)) return;
    const base = `/materials/${i}`;
    if (m.model !== 'mohr_coulomb') {
      issues.push(err(`materials[${i}].drawdown: solo un material mohr_coulomb admite drawdown, y el material '${m.id}' es "${m.model}"`, `${base}/drawdown`));
      return;
    }
    if (!(Number.isFinite(env!.c_r) && env!.c_r >= 0)) issues.push(err(`el c_r del material '${m.id}' debe ser >= 0, no ${env!.c_r}`, `${base}/drawdown/c_r`));
    if (!(Number.isFinite(env!.phi_r) && env!.phi_r >= 0 && env!.phi_r < 90)) {
      issues.push(err(`el phi_r del material '${m.id}' debe estar en [0, 90), no ${env!.phi_r}`, `${base}/drawdown/phi_r`));
    }
    if (present(m.joints)) {
      issues.push(err(`materials[${i}].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)`, `${base}/joints`));
    }
    if (present(m.anisotropy)) {
      issues.push(err(`materials[${i}].anisotropy no se admite en un material con drawdown (la resistencia no drenada de una etapa no lleva el modificador; E20c §2)`, `${base}/anisotropy`));
    }
    if (m.piezometric === PIEZOMETRIC_DRY) {
      issues.push(err(`materials[${i}] con piezometric "${PIEZOMETRIC_DRY}" no admite drawdown (un material seco no tiene presión de agua retenida ni resistencia no drenada; E20c §3)`, `${base}/piezometric`));
    }
  });
  const method = spec!.method;
  if (method === 'bbar') {
    const i = materials.findIndex((m) => present(m.drawdown));
    if (i >= 0) issues.push(err(`materials[${i}].drawdown no va con analysis.rapid_drawdown.method "bbar" (el método B̄ usa materials[].bbar)`, `/materials/${i}/drawdown`));
  } else if (method === 'duncan_3_stage' || method === 'usace_2_stage') {
    const i = materials.findIndex((m) => present(m.bbar));
    if (i >= 0) issues.push(err(`materials[${i}].bbar no va con analysis.rapid_drawdown.method "${method}" (la envolvente R va en materials[].drawdown)`, `/materials/${i}/bbar`));
  }
  const oneSource = 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto';
  materials.forEach((m, i) => {
    const base = `/materials/${i}`;
    if (present(m.piezometric) && m.piezometric !== PIEZOMETRIC_DRY) {
      issues.push(err(`${oneSource}: materials[${i}].piezometric "${m.piezometric}" no se admite (solo "${PIEZOMETRIC_DRY}")`, `${base}/piezometric`));
    }
    if (m.piezometric === PIEZOMETRIC_DRY) {
      if (present(m.unit_weight_sat)) {
        issues.push(err(`${oneSource}: materials[${i}] con piezometric "${PIEZOMETRIC_DRY}" y unit_weight_sat aún no se admite (la regla de peso de F10.2.5 para un material seco es AG-W1a); quite unit_weight_sat`, `${base}/unit_weight_sat`));
      }
      if (present(m.bbar)) {
        issues.push(err(`${oneSource}: materials[${i}] con piezometric "${PIEZOMETRIC_DRY}" no admite bbar (un material seco no tiene presión de agua retenida; E20c §3)`, `${base}/bbar`));
      }
    }
    for (const field of ['pore_grid', 'ru', 'hu'] as const) {
      if (present(m[field])) issues.push(err(`${oneSource}: materials[${i}].${field} no se admite`, `${base}/${field}`));
    }
  });
  const water = doc.water;
  if (Array.isArray(water?.piezometrics) && water.piezometrics.length > 0) {
    issues.push(err(`${oneSource}: water.piezometrics no se admite (debe estar vacío o ausente)`, '/water/piezometrics'));
  }
  if (Array.isArray(water?.pore_grids) && water.pore_grids.length > 0) {
    issues.push(err(`${oneSource}: water.pore_grids no se admite (debe estar vacío o ausente)`, '/water/pore_grids'));
  }
  const fill = materials.findIndex((m) => present(m.bbar_fill));
  if (fill >= 0) issues.push(err(`materials[${fill}].bbar_fill es incompatible con analysis.rapid_drawdown`, `/materials/${fill}/bbar_fill`));
  (Array.isArray(doc.loads) ? doc.loads : []).forEach((l: Load, i) => {
    if (l.type === 'udl' && present(l.excess_pore_pressure)) {
      issues.push(err(`loads[${i}].excess_pore_pressure es incompatible con analysis.rapid_drawdown`, `/loads/${i}/excess_pore_pressure`));
    }
  });
}

/**
 * `excess_pore_pressure` de las cargas (F10.5): solo en `udl`, y un booleano. El motor lo rechaza al leer el JSON de una carga lineal (un campo que
 * no existe en ella); el texto es el de la intención, con la ruta del campo.
 */
export function validateV10Loads(doc: ModelDoc, issues: Issue[]): void {
  (Array.isArray(doc.loads) ? doc.loads : []).forEach((l, i) => {
    const value = (l as unknown as Record<string, unknown>).excess_pore_pressure;
    if (!present(value)) return;
    const path = `/loads/${i}/excess_pore_pressure`;
    if (l.type !== 'udl') issues.push(err(`loads[${i}].excess_pore_pressure solo se admite en una carga distribuida (udl)`, path));
    else if (typeof value !== 'boolean') issues.push(err(`loads[${i}].excess_pore_pressure debe ser true o false`, path));
  });
}
