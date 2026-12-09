// Rótulos de los campos del documento 0.3 (una sola fuente para el formulario y para la lista de faltantes `missingFields03`) y los títulos de las subsecciones
// repetidas del formulario («Estrato 2: arena», «Fila 1»). Puro. Las rutas con índice se buscan con `[]` (`ground.strata[].unit_weight`).

import type { Doc } from '../../form';
import { valueAt03 } from './validate03';

const LABELS: Readonly<Record<string, string>> = {
  'meta.id': 'Identificador',
  'meta.title': 'Título',
  'wall.construction': 'Construcción del muro',
  'wall.height': 'Altura de la excavación H',
  'wall.profile_spacing': 'Separación entre pilotes armados a',
  'wall.embedment.method': 'Empotramiento bajo el sello',
  'wall.embedment.depth': 'Largo del muro bajo el sello D',
  'wall.shear_capacity': 'Capacidad de corte del muro',
  'ground.strata': 'Estratos',
  'ground.water': 'Napa',
  'anchors.rows': 'Filas de anclajes',
  'ground.strata[].name': 'Nombre',
  'ground.strata[].top_depth': 'Profundidad del techo',
  'ground.strata[].unit_weight': 'Peso unitario γ',
  'ground.strata[].unit_weight_sat': 'Peso unitario saturado γ_sat',
  'ground.strata[].friction_angle': 'Ángulo de fricción φ′',
  'ground.strata[].cohesion': 'Cohesión c′',
  'ground.strata[].bond_ultimate_transfer': 'Transferencia última q_u del estrato',
  'ground.strata[].bond_allowed': 'El bulbo puede tomar adherencia aquí',
  'ground.strata[].undrained_strength': 'Resistencia no drenada c_u',
  'ground.water.table_depth': 'Profundidad de la napa z_w',
  'ground.water.excavation_depth': 'Nivel del agua en la excavación z_e',
  'ground.water.unit_weight': 'Peso unitario del agua γ_w',
  'ground.surcharge.pressure': 'Sobrecarga uniforme q',
  'ground.surcharge.coefficient': 'Coeficiente K de la sobrecarga',
  'anchors.inclination': 'Inclinación θ común',
  'anchors.spacing': 'Separación s común',
  'anchors.tendon.type': 'Elemento de anclaje',
  'anchors.tendon.strand_smts': 'Carga de rotura especificada del torón SMTS',
  'anchors.bond.ultimate_transfer': 'Transferencia última q_u',
  'anchors.bond.ultimate_transfer.soil': 'Tipo de suelo (tabla 6)',
  'anchors.bond.ultimate_transfer.density': 'Densidad o consistencia (tabla 6)',
  'anchors.rows[].bond.ultimate_transfer.soil': 'Tipo de suelo (tabla 6)',
  'anchors.rows[].bond.ultimate_transfer.density': 'Densidad o consistencia (tabla 6)',
  'structure.catalog[].id': 'Identificador del perfil',
  'structure.catalog[].section_modulus': 'Módulo de sección S_x',
  'structure.catalog[].depth': 'Altura del perfil d',
  'structure.catalog[].flange_width': 'Ancho del ala b_f',
  'anchors.bond.by_stratum': 'Adherencia por estrato',
  'anchors.bond.factor_of_safety': 'Factor de seguridad del bulbo FS_b',
  'anchors.bond.min_length': 'Longitud mínima del bulbo',
  'anchors.bond.max_length': 'Longitud máxima del bulbo',
  'anchors.bond.length_step': 'Paso de redondeo del bulbo Δ_b',
  'anchors.bond.start': 'Dónde empieza el bulbo',
  'anchors.bond.justification': 'Justificación de q_u',
  'anchors.unbonded.min_length': 'Longitud libre mínima',
  'anchors.unbonded.margin': 'Margen normal al plano crítico',
  'anchors.min_cover': 'Recubrimiento mínimo del bulbo superior c_mín',
  'anchors.plane_phi': 'φ′ del plano crítico',
  'anchors.rows[].depth': 'Profundidad z',
  'anchors.rows[].inclination': 'Inclinación θ',
  'anchors.rows[].spacing': 'Separación s',
  'anchors.rows[].bond.ultimate_transfer': 'Transferencia última q_u',
  'anchors.rows[].bond.by_stratum': 'Adherencia por estrato',
  'anchors.rows[].bond.factor_of_safety': 'Factor de seguridad del bulbo FS_b',
  'anchors.rows[].bond.min_length': 'Longitud mínima del bulbo',
  'anchors.rows[].bond.max_length': 'Longitud máxima del bulbo',
  'anchors.rows[].bond.length_step': 'Paso de redondeo del bulbo Δ_b',
  'anchors.rows[].bond.start': 'Dónde empieza el bulbo',
  'anchors.rows[].unbonded.min_length': 'Longitud libre mínima',
  'anchors.rows[].unbonded.margin': 'Margen normal al plano crítico',
  'structure.steel_yield': 'Límite elástico del acero f_y',
  'structure.allowable_ratio': 'Fracción admisible en flexión r',
  'structure.catalog': 'Catálogo de perfiles',
  'basal.method': 'Método',
  'basal.width': 'Ancho de la excavación B',
  'basal.length': 'Largo de la excavación L',
  'basal.nc': 'Factor de capacidad Nc',
  'basal.firm_depth': 'Profundidad del estrato firme',
  'basal.condition': 'Condición',
};

/** Rótulo del campo de una ruta (la ruta misma si no tiene). */
export function labelOf03(path: string): string {
  return LABELS[path.replace(/\[\d+\]/g, '[]')] ?? path;
}

/** Rutas con rótulo (para las pruebas). */
export const LABELLED_PATHS_03: readonly string[] = Object.keys(LABELS);

/** Título del estrato `i` del formulario: «Estrato 2» o «Estrato 2: arena». */
export function stratumTitle03(doc: Doc, i: number): string {
  const name = valueAt03(doc, `ground.strata[${i}].name`);
  return typeof name === 'string' && name.trim() !== '' ? `Estrato ${i + 1}: ${name.trim()}` : `Estrato ${i + 1}`;
}

/** Título de la fila `i` del formulario: «Fila 2». */
export const rowTitle03 = (i: number): string => `Fila ${i + 1}`;

/** Título de la subsección repetida que contiene la ruta (un estrato o una fila), o `undefined` (el campo no está en una). */
export function sectionOf03(doc: Doc, path: string): string | undefined {
  const stratum = /^ground\.strata\[(\d+)\]/.exec(path);
  if (stratum) return stratumTitle03(doc, Number(stratum[1]));
  const profile = /^structure\.catalog\[(\d+)\]/.exec(path);
  if (profile) return `Perfil ${Number(profile[1]) + 1}`;
  const row = /^anchors\.rows\[(\d+)\]/.exec(path);
  if (row) return rowTitle03(Number(row[1]));
  return undefined;
}
