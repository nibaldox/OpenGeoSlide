// Validación local de la v0.10 por material y por carga (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5; pista WEB-mat):
// los mismos textos y el mismo orden que `pore::validate` (`crates/ogs-core/src/pore.rs`). El motor se detiene en el primer error; aquí se listan todos,
// con el del motor primero.
//
// Una referencia rota a una línea o a una grilla es una sola incidencia, la del motor (PUL-1, W-07): la pista «créela en el panel de agua» va en su `detail`.
//
// Lo que NO está aquí: las líneas con nombre y las grillas del panel de agua, y todo `drawdown::validate` (WEB-integ: una sola fuente), que vive en
// `rapidDrawdown.ts` (`validateRapidDrawdown`): la envolvente R, la fuente única de u, `bbar_fill` y la carga con exceso incluidas.

import { PIEZOMETRIC_DRY } from '../../engine/materialModels';
import type { Material } from '../../engine/types';
import type { Issue, ModelDoc } from '../types';

const present = (v: unknown): boolean => v !== undefined && v !== null;

function err(text: string, path: string, detail?: string): Issue {
  return { source: 'local', severity: 'error', code: 'editor.out_of_range', text, path, ...(detail === undefined ? {} : { detail }) };
}

/** Hu fuera de [0, 1], con «auto» entre comillas rectas como lo escribe el motor. */
const HU_RANGE = (id: string, v: number): string => `el hu del material '${id}' debe estar en [0, 1] o ser "auto", no ${v}`;

/**
 * F10.2 a F10.5 de cada material, en el orden de `pore::validate`: una sola fuente, ids que existen, Hu y B̄. Un `null` cuenta como ausente, como en el motor.
 * Las reglas de `drawdown::validate` sobre materiales y cargas las emite `validateRapidDrawdown`, que corre después, como en el motor.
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
      issues.push(err(`el material '${id}' usa la piezométrica '${m.piezometric}', que no existe en water.piezometrics`, `${base}/piezometric`, 'Elija otra fuente o créela en el panel de agua.'));
    }
    if (grid && !gridIds.has(m.pore_grid as string)) {
      issues.push(err(`el material '${id}' usa la grilla '${m.pore_grid}', que no existe en water.pore_grids`, `${base}/pore_grid`, 'Elija otra fuente o impórtela en el panel de agua.'));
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
