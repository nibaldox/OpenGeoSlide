// Casos compartidos de la paridad de `validateLocal03` (`validate03.engine.test.ts`) y de `missingFields03` (`missing03.test.ts`): el documento base
// (`fixtures/tres_filas_napa_basal.ogw.json`, que el motor acepta), sus variantes válidas y los DATOS QUE FALTAN (el motor rechaza el documento y la validación
// local no da incidencia: los cuenta `missingFields03`). Solo lo importan pruebas.

import { setAt, type Doc } from '../../form';
import base from '../fixtures/tres_filas_napa_basal.ogw.json';

export type Edit = [path: string, value: unknown];
export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** El documento base con las ediciones aplicadas en orden (`undefined` quita el campo). */
export function edited(...edits: Edit[]): Doc {
  return edits.reduce<Doc>((doc, [path, value]) => setAt(doc, path, value), clone(base) as Doc);
}

// Variantes válidas del documento base, para los mutantes que necesitan otra forma.
export const DIAPHRAGM: Edit[] = [['wall.construction', 'diaphragm'], ['wall.profile_spacing', undefined], ['structure.catalog', undefined]];
export const TERZAGHI: Edit[] = [['basal.method', 'terzaghi'], ['basal.length', undefined], ['basal.nc', 7]];
export const TABLE6 = { table: 'fhwa_table_6', soil: 'sand', density: 'loose' };
export const ROW_BOND: Edit[] = [['anchors.rows[1].bond', {}]];
export const BY_STRATUM: Edit[] = [['anchors.bond.by_stratum', true], ['anchors.bond.ultimate_transfer', undefined], ['ground.strata[0].bond_ultimate_transfer', 90]];
export const TWO_PROFILES = [
  { id: 'A', section_modulus: 100, depth: 400, flange_width: 150 },
  { id: 'B', section_modulus: 120, depth: 450, flange_width: 160 },
];


export interface Absent {
  point: string;
  name: string;
  edits: Edit[];
  path: string;
  message: RegExp;
}
const a = (point: string, name: string, edits: Edit[], path: string, message: RegExp): Absent => ({ point, name, edits, path, message });

/** Datos que faltan: el motor rechaza el documento, y la validación local no da incidencia en esa ruta (lo cuentan `missingFields` y el paso). */
export const ABSENT: Absent[] = [
  a('absent.sat', 'γ_sat donde cruza la napa', [['ground.strata[1].unit_weight_sat', undefined]], 'ground.strata[1].unit_weight_sat', /^falta: la napa cruza este estrato dentro de la altura excavada$/),
  a('absent.coefficient', 'K de la sobrecarga con q > 0', [['ground.surcharge.coefficient', undefined]], 'ground.surcharge.coefficient', /^es obligatorio con pressure > 0/),
  a('absent.row_inclination', 'θ de una fila sin la común', [['anchors.inclination', undefined]], 'anchors.rows[0].inclination', /^falta: ni la fila ni anchors lo indican$/),
  a('absent.row_spacing', 's de una fila sin la común', [['anchors.spacing', undefined]], 'anchors.rows[0].spacing', /^falta: ni la fila ni anchors lo indican$/),
  a('absent.smts', 'SMTS con torón', [['anchors.tendon.strand_smts', undefined]], 'anchors.tendon.strand_smts', /^es obligatorio con type "strand"$/),
  a('absent.bond_transfer', 'q_u común sin by_stratum', [['anchors.bond.ultimate_transfer', undefined]], 'anchors.bond.ultimate_transfer', /^es obligatorio salvo con by_stratum: true$/),
  a('absent.row_bond_transfer', 'q_u de la fila con by_stratum común apagado en la fila', [...BY_STRATUM, ['anchors.rows[1].bond', { by_stratum: false }]], 'anchors.rows[1].bond.ultimate_transfer', /^es obligatorio salvo con by_stratum: true$/),
  a('absent.profile_spacing', 'a con pilotes secantes', [['wall.profile_spacing', undefined]], 'wall.profile_spacing', /^es obligatorio con secant_pile$/),
  a('absent.embedment_depth', 'D con given', [['wall.embedment.depth', undefined]], 'wall.embedment.depth', /^es obligatorio con method "given"$/),
  a('absent.basal_required', 'B del fondo', [['basal.width', undefined]], 'basal.width', /^es obligatorio$/),
  a('absent.basal_required', 'método del fondo', [['basal.method', undefined]], 'basal.method', /^es obligatorio$/),
  a('absent.basal_required', 'condición del fondo', [['basal.condition', undefined]], 'basal.condition', /^es obligatorio$/),
  a('absent.basal_nc', 'Nc con terzaghi', [...TERZAGHI, ['basal.nc', undefined]], 'basal.nc', /^es obligatorio con "terzaghi"/),
  a('absent.basal_nc', 'Nc con bjerrum_eide', [...TERZAGHI, ['basal.method', 'bjerrum_eide'], ['basal.nc', undefined]], 'basal.nc', /^es obligatorio con "bjerrum_eide"/),
  a('absent.cu', 'c_u en el estrato que cruza el mecanismo', [['ground.strata[1].undrained_strength', undefined]], 'ground.strata[1].undrained_strength', /^falta: el mecanismo de fondo cruza este estrato/),
];
