// MB3-E-T1 paso 2 · paridad de `validateLocal03` con el motor WASM (MB3-E9 E-4): cada mutante rompe un solo campo de un documento que el motor acepta, y el
// PRIMER elemento de la lista local debe tener la ruta y el mensaje del motor. Un documento que el motor acepta da una lista local vacía.
// Igual que `form02.engine.test.ts`: con el WASM de muros generado (`src/wasm/`); sin él, las pruebas se omiten.
//
// Cobertura: cada punto de error de `model.rs` que la validación local espeja tiene al menos un mutante (`POINTS`), y cada punto que NO espeja porque es un
// dato que falta (`ABSENT_POINTS`: lo cuentan `missingFields` y el estado del paso) tiene su caso, con el motor rechazando y la lista local sin ninguna
// incidencia en esa ruta. Además se recorren las hojas numéricas de los documentos publicados (cada una con valores límite) y las ~340 entradas de los fixtures
// del motor (`mb3_proto_fixture*.json`).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { setAt, type Doc, type Issue } from '../../form';
import { loadRealWallModule, wallWasmBuilt } from '../../realWasm';
import type { WallModule } from '../../wasm';
import base from '../fixtures/tres_filas_napa_basal.ogw.json';
import { ABSENT, BY_STRATUM, DIAPHRAGM, ROW_BOND, TABLE6, TERZAGHI, TWO_PROFILES, clone, edited, type Edit } from './validate03.cases';
import { validateLocal03 } from './validate03';

const DATA = fileURLToPath(new URL('../../../../../../crates/ogs-wall/tests/data/', import.meta.url));
const readJson = (file: string): unknown => JSON.parse(readFileSync(`${DATA}${file}`, 'utf8'));

let mod: WallModule | null = null;
beforeAll(async () => {
  mod = await loadRealWallModule();
});

/** Ruta y mensaje de un `InvalidDocument: ruta: mensaje` del motor, o `null` si lo acepta. */
function engineIssue(doc: unknown): { path: string; message: string } | null {
  try {
    (mod as WallModule).wall_design_json(JSON.stringify(doc));
    return null;
  } catch (error) {
    const match = /^InvalidDocument: ([^:]*): ([\s\S]*)$/.exec(String(error));
    return match ? { path: match[1] ?? '', message: match[2] ?? '' } : { path: '', message: String(error) };
  }
}

interface Mutant {
  point: string;
  name: string;
  edits: Edit[];
  path: string;
  message: string;
}
const m = (point: string, name: string, edits: Edit[], path: string, message: string): Mutant => ({ point, name, edits, path, message });

const NEG = 'debe ser mayor o igual que 0';
const POS = 'debe ser mayor que 0';
const FRICTION = 'debe estar entre 0 y 50 grados, sin incluirlos';
const ANGLE = 'debe estar entre 0 y 45 grados';
const BLANK = 'no puede estar vacío';
const ORDER = 'deben ir en orden creciente';
const MAXMIN = 'debe ser mayor o igual que min_length';
const BY_STRATUM_MSG = 'no corresponde con by_stratum: true';
const ONLY_SECANT = 'solo se usa con secant_pile';
const WHOLE = 'debe ser un número entero, con parte decimal nula y dentro del rango de 64 bits';
const COMBO = 'combinación no válida de la tabla 6 de FHWA: soil "sand" con density "stiff"';
const SHARED = 'se esperaba "opengeoslide-wall"';

const MUTANTS: Mutant[] = [
  // La raíz (`read`).
  m('root.format', 'format', [['format', 'opengeoslide-slope']], 'format', SHARED),
  m('root.version', 'versión desconocida', [['version', '0.4']], 'version', 'versión no admitida: "0.4"; este motor lee la 0.1, la 0.2 y la 0.3'),
  m('root.version', 'versión numérica', [['version', 3]], 'version', 'versión no admitida: "3"; este motor lee la 0.1, la 0.2 y la 0.3'),
  m('root.version_needs_03', 'anchored_wall con la 0.2', [['version', '0.2']], 'version', 'el tipo "anchored_wall" pide "version": "0.3"'),
  m('root.version_needs_03', 'anchored_wall con la 0.1', [['version', '0.1']], 'version', 'el tipo "anchored_wall" pide "version": "0.3"'),
  m('root.units', 'unidades', [['units', 'US']], 'units', 'solo se admite "SI"'),
  m('wall.embedment_object', 'empotramiento que no es un objeto', [['wall.embedment', 5]], 'wall.embedment', 'debe ser un objeto'),
  // `validate_a`: documento, altura y agua.
  m('meta.id', 'id en blanco', [['meta.id', '  ']], 'meta.id', BLANK),
  m('meta.title', 'título vacío', [['meta.title', '']], 'meta.title', BLANK),
  m('wall.height', 'altura cero', [['wall.height', 0]], 'wall.height', POS),
  m('wall.height', 'altura negativa', [['wall.height', -3]], 'wall.height', POS),
  m('water.table_depth', 'z_w negativo', [['ground.water.table_depth', -1]], 'ground.water.table_depth', NEG),
  m('water.unit_weight', 'γ_w cero', [['ground.water.unit_weight', 0]], 'ground.water.unit_weight', POS),
  m('water.excavation_depth_negative', 'z_e negativo', [['ground.water.excavation_depth', -1]], 'ground.water.excavation_depth', NEG),
  m('water.excavation_depth_range', 'z_e bajo la altura', [['ground.water.excavation_depth', 12]], 'ground.water.excavation_depth', 'debe estar entre table_depth y height'),
  m('water.excavation_depth_range', 'z_e sobre la napa', [['ground.water.excavation_depth', 3]], 'ground.water.excavation_depth', 'debe estar entre table_depth y height'),
  // Los estratos.
  m('strata.empty', 'sin estratos', [['ground.strata', []]], 'ground.strata', 'debe tener al menos un estrato'),
  m('strata.first_top', 'el primero no empieza en 0', [['ground.strata[0].top_depth', 1]], 'ground.strata[0].top_depth', 'el primer estrato empieza en 0'),
  m('strata.order', 'techos que no crecen', [['ground.strata[1].top_depth', 0]], 'ground.strata[1].top_depth', ORDER),
  m('strata.name', 'nombre en blanco', [['ground.strata[0].name', ' ']], 'ground.strata[0].name', BLANK),
  m('strata.unit_weight', 'γ cero', [['ground.strata[0].unit_weight', 0]], 'ground.strata[0].unit_weight', POS),
  m('strata.friction', 'φ′ de 50', [['ground.strata[0].friction_angle', 50]], 'ground.strata[0].friction_angle', FRICTION),
  m('strata.friction', 'φ′ cero', [['ground.strata[1].friction_angle', 0]], 'ground.strata[1].friction_angle', FRICTION),
  m('strata.cohesion', 'c′ distinta de 0', [['ground.strata[1].cohesion', 5]], 'ground.strata[1].cohesion', 'la 0.3 solo admite cohesion = 0'),
  m('strata.bond_transfer', 'q_u del estrato negativo', [['ground.strata[1].bond_ultimate_transfer', -1]], 'ground.strata[1].bond_ultimate_transfer', NEG),
  m('strata.sat_not_above_water', 'γ_sat bajo γ_w', [['ground.strata[0].unit_weight_sat', 9]], 'ground.strata[0].unit_weight_sat', 'debe ser mayor que el peso unitario del agua'),
  m('strata.sat_not_above_water', 'γ_sat bajo un γ_w propio', [['ground.water.unit_weight', 21], ['ground.strata[0].unit_weight_sat', 22], ['ground.strata[1].unit_weight_sat', 20.5]], 'ground.strata[1].unit_weight_sat', 'debe ser mayor que el peso unitario del agua'),
  m('strata.sat_positive', 'γ_sat sin napa', [['ground.water', 'none'], ['ground.strata[0].unit_weight_sat', 0]], 'ground.strata[0].unit_weight_sat', POS),
  m('strata.undrained', 'c_u cero', [['ground.strata[1].undrained_strength', 0]], 'ground.strata[1].undrained_strength', POS),
  // La sobrecarga.
  m('surcharge.pressure', 'q negativa', [['ground.surcharge.pressure', -1]], 'ground.surcharge.pressure', NEG),
  m('surcharge.coefficient', 'K negativo', [['ground.surcharge.coefficient', -0.5]], 'ground.surcharge.coefficient', NEG),
  // Las filas.
  m('rows.empty', 'sin filas', [['anchors.rows', []]], 'anchors.rows', 'debe tener al menos una fila'),
  m('rows.depth_positive', 'z₁ cero', [['anchors.rows[0].depth', 0]], 'anchors.rows[0].depth', POS),
  m('rows.depth_below_height', 'la última en H', [['anchors.rows[2].depth', 10]], 'anchors.rows[2].depth', 'debe ser menor que wall.height'),
  m('rows.depth_below_height', 'la última bajo H', [['anchors.rows[2].depth', 12]], 'anchors.rows[2].depth', 'debe ser menor que wall.height'),
  m('rows.order', 'z₂ = z₁', [['anchors.rows[1].depth', 2]], 'anchors.rows[1].depth', ORDER),
  m('rows.order', 'z₃ < z₂', [['anchors.rows[2].depth', 4]], 'anchors.rows[2].depth', ORDER),
  m('anchors.inclination', 'θ común de 50°', [['anchors.inclination', 50]], 'anchors.inclination', ANGLE),
  m('anchors.spacing', 's común cero', [['anchors.spacing', 0]], 'anchors.spacing', POS),
  m('rows.inclination', 'θ de la fila negativo', [['anchors.rows[1].inclination', -1]], 'anchors.rows[1].inclination', ANGLE),
  m('rows.spacing', 's de la fila cero', [['anchors.rows[1].spacing', 0]], 'anchors.rows[1].spacing', POS),
  // El elemento de anclaje y el bulbo común.
  m('tendon.smts', 'SMTS cero', [['anchors.tendon.strand_smts', 0]], 'anchors.tendon.strand_smts', POS),
  m('tendon.bar_smts', 'barra con SMTS', [['anchors.tendon.type', 'bar']], 'anchors.tendon.strand_smts', 'no corresponde con type "bar"'),
  m('bond.transfer', 'q_u cero', [['anchors.bond.ultimate_transfer', 0]], 'anchors.bond.ultimate_transfer', POS),
  m('bond.table6', 'tabla 6 con suelo y densidad que no van', [['anchors.bond.ultimate_transfer', { ...TABLE6, density: 'stiff' }]], 'anchors.bond.ultimate_transfer', COMBO),
  m('bond.spt_whole', 'N del SPT con decimales', [['anchors.bond.ultimate_transfer', { ...TABLE6, spt_n: 8.5 }]], 'anchors.bond.ultimate_transfer.spt_n', WHOLE),
  m('bond.spt_negative', 'N del SPT negativo', [['anchors.bond.ultimate_transfer', { ...TABLE6, spt_n: -1 }]], 'anchors.bond.ultimate_transfer.spt_n', NEG),
  m('bond.factor', 'FS_b cero', [['anchors.bond.factor_of_safety', 0]], 'anchors.bond.factor_of_safety', POS),
  m('bond.min_length', 'L_b,mín cero', [['anchors.bond.min_length', 0]], 'anchors.bond.min_length', POS),
  m('bond.length_step', 'Δ_b cero', [['anchors.bond.length_step', 0]], 'anchors.bond.length_step', POS),
  m('bond.max_min', 'L_b,máx menor que el mínimo', [['anchors.bond.max_length', 3]], 'anchors.bond.max_length', MAXMIN),
  m('bond.by_stratum_transfer', 'by_stratum con q_u', [['anchors.bond.by_stratum', true]], 'anchors.bond.ultimate_transfer', BY_STRATUM_MSG),
  m('unbonded.min_length', 'tramo libre mínimo cero', [['anchors.unbonded.min_length', 0]], 'anchors.unbonded.min_length', POS),
  m('unbonded.margin', 'margen cero', [['anchors.unbonded.margin', 0]], 'anchors.unbonded.margin', POS),
  // El bulbo propio de una fila.
  m('row_bond.transfer', 'q_u propio cero', [...ROW_BOND, ['anchors.rows[1].bond.ultimate_transfer', 0]], 'anchors.rows[1].bond.ultimate_transfer', POS),
  m('row_bond.table6', 'tabla 6 propia que no va', [...ROW_BOND, ['anchors.rows[1].bond.ultimate_transfer', { ...TABLE6, density: 'stiff' }]], 'anchors.rows[1].bond.ultimate_transfer', COMBO),
  m('row_bond.spt_whole', 'N del SPT propio con decimales', [...ROW_BOND, ['anchors.rows[1].bond.ultimate_transfer', { ...TABLE6, spt_n: 8.5 }]], 'anchors.rows[1].bond.ultimate_transfer.spt_n', WHOLE),
  m('row_bond.spt_negative', 'N del SPT propio negativo', [...ROW_BOND, ['anchors.rows[1].bond.ultimate_transfer', { ...TABLE6, spt_n: -2 }]], 'anchors.rows[1].bond.ultimate_transfer.spt_n', NEG),
  m('row_bond.factor', 'FS_b propio cero', [...ROW_BOND, ['anchors.rows[1].bond.factor_of_safety', 0]], 'anchors.rows[1].bond.factor_of_safety', POS),
  m('row_bond.min_length', 'L_b,mín propio cero', [...ROW_BOND, ['anchors.rows[1].bond.min_length', 0]], 'anchors.rows[1].bond.min_length', POS),
  m('row_bond.length_step', 'Δ_b propio cero', [...ROW_BOND, ['anchors.rows[1].bond.length_step', 0]], 'anchors.rows[1].bond.length_step', POS),
  m('row_bond.max_min', 'L_b,máx propio menor que el común', [...ROW_BOND, ['anchors.rows[1].bond.max_length', 3]], 'anchors.rows[1].bond.max_length', MAXMIN),
  m('row_bond.max_min', 'L_b,mín propio mayor que el máximo común', [...ROW_BOND, ['anchors.rows[1].bond.min_length', 13]], 'anchors.rows[1].bond.max_length', MAXMIN),
  m('row_bond.by_stratum_own_transfer', 'by_stratum propio con q_u propio', [['anchors.rows[1].bond', { by_stratum: true, ultimate_transfer: 80 }]], 'anchors.rows[1].bond.ultimate_transfer', BY_STRATUM_MSG),
  m('row_bond.by_stratum_common_transfer', 'by_stratum propio con el q_u común', [['anchors.rows[1].bond', { by_stratum: true }]], 'anchors.rows[1].bond.by_stratum', BY_STRATUM_MSG),
  m('row_bond.by_stratum_own_transfer', 'by_stratum común con q_u propio', [...BY_STRATUM, ['anchors.rows[1].bond', { ultimate_transfer: 80 }]], 'anchors.rows[1].bond.ultimate_transfer', BY_STRATUM_MSG),
  m('row_unbonded.min_length', 'tramo libre propio cero', [['anchors.rows[1].unbonded', { min_length: 0 }]], 'anchors.rows[1].unbonded.min_length', POS),
  m('row_unbonded.margin', 'margen propio cero', [['anchors.rows[1].unbonded', { margin: 0 }]], 'anchors.rows[1].unbonded.margin', POS),
  m('anchors.min_cover', 'c_mín negativo', [['anchors.min_cover', -1]], 'anchors.min_cover', NEG),
  m('anchors.plane_phi', 'φ′ del plano de 55°', [['anchors.plane_phi', 55]], 'anchors.plane_phi', FRICTION),
  // El muro.
  m('wall.profile_spacing_positive', 'a cero', [['wall.profile_spacing', 0]], 'wall.profile_spacing', POS),
  m('wall.profile_spacing_only_secant', 'a con muro pantalla', [['wall.construction', 'diaphragm'], ['structure.catalog', undefined]], 'wall.profile_spacing', ONLY_SECANT),
  m('wall.profile_spacing_only_secant', 'a con tablestaca', [['wall.construction', 'sheet_pile'], ['structure.catalog', undefined]], 'wall.profile_spacing', ONLY_SECANT),
  m('wall.embedment_none_depth', 'none con depth', [['wall.embedment', { method: 'none', depth: 3 }]], 'wall.embedment.depth', 'solo se usa con method "given"'),
  m('wall.embedment_depth', 'D negativo', [['wall.embedment.depth', -1]], 'wall.embedment.depth', NEG),
  m('wall.embedment_method', 'método de empotramiento', [['wall.embedment.method', 'free_earth']], 'wall.embedment.method', 'la 0.3 admite "none" y "given" (el empotramiento no se verifica)'),
  m('wall.shear_capacity', 'capacidad de corte cero', [['wall.shear_capacity', 0]], 'wall.shear_capacity', POS),
  // La sección.
  m('structure.steel_yield', 'f_y cero', [['structure.steel_yield', 0]], 'structure.steel_yield', POS),
  m('structure.allowable_ratio', 'r = 0', [['structure.allowable_ratio', 0]], 'structure.allowable_ratio', 'debe ser mayor que 0 y como máximo 1'),
  m('structure.allowable_ratio', 'r = 1,5', [['structure.allowable_ratio', 1.5]], 'structure.allowable_ratio', 'debe ser mayor que 0 y como máximo 1'),
  m('structure.catalog_only_secant', 'catálogo con muro pantalla', [['wall.construction', 'diaphragm'], ['wall.profile_spacing', undefined]], 'structure.catalog', ONLY_SECANT),
  m('structure.catalog_empty', 'catálogo vacío', [['structure.catalog', []]], 'structure.catalog', 'el catálogo debe tener al menos un perfil'),
  m('structure.catalog_modulus', 'S_x cero', [['structure.catalog', [{ ...TWO_PROFILES[0], section_modulus: 0 }]]], 'structure.catalog[0].section_modulus', POS),
  m('structure.catalog_depth', 'd cero', [['structure.catalog', [TWO_PROFILES[0], { ...TWO_PROFILES[1], depth: 0 }]]], 'structure.catalog[1].depth', POS),
  m('structure.catalog_flange', 'b_f cero', [['structure.catalog', [{ ...TWO_PROFILES[0], flange_width: 0 }]]], 'structure.catalog[0].flange_width', POS),
  m('structure.catalog_duplicate', 'id repetido', [['structure.catalog', [TWO_PROFILES[0], { ...TWO_PROFILES[1], id: 'A' }]]], 'structure.catalog', 'id repetido: "A"'),
  // El fondo (`basal`).
  m('basal.object', 'basal que no es un objeto', [['basal', 5]], 'basal', 'debe ser un objeto'),
  m('basal.unknown', 'campo desconocido', [['basal.profundidad', 3]], 'basal.profundidad', 'campo desconocido'),
  m('basal.finite', 'B como texto', [['basal.width', '12']], 'basal.width', 'debe ser un número finito'),
  m('basal.finite', 'L como booleano', [['basal.length', true]], 'basal.length', 'debe ser un número finito'),
  m('basal.method', 'método desconocido', [['basal.method', 'meyerhof']], 'basal.method', 'debe ser "das_chang" o "terzaghi" o "bjerrum_eide"'),
  m('basal.width', 'B cero', [['basal.width', 0]], 'basal.width', POS),
  m('basal.length_only_das', 'L con terzaghi', [...TERZAGHI, ['basal.length', 30]], 'basal.length', 'solo se usa con "das_chang"'),
  m('basal.length_positive', 'L cero', [['basal.length', 0]], 'basal.length', POS),
  m('basal.length_ge_width', 'L menor que B', [['basal.length', 10]], 'basal.length', 'debe ser ≥ basal.width'),
  m('basal.nc_only_others', 'Nc con das_chang', [['basal.nc', 5.14]], 'basal.nc', 'solo se usa con "terzaghi" y "bjerrum_eide"'),
  m('basal.nc_range', 'Nc cero', [...TERZAGHI, ['basal.nc', 0]], 'basal.nc', 'debe ser mayor que 0 y como máximo 12'),
  m('basal.nc_range', 'Nc de 12,5', [...TERZAGHI, ['basal.method', 'bjerrum_eide'], ['basal.nc', 12.5]], 'basal.nc', 'debe ser mayor que 0 y como máximo 12'),
  m('basal.firm_negative', 'z_firme negativo', [['basal.firm_depth', -1]], 'basal.firm_depth', NEG),
  m('basal.firm_below_height', 'z_firme en H', [['basal.firm_depth', 10]], 'basal.firm_depth', 'debe ser mayor que wall.height'),
  m('basal.condition', 'condición desconocida', [['basal.condition', 'forever']], 'basal.condition', 'debe ser "permanent" o "temporary"'),
  // El barrido de la 0.1.
  m('optimization', 'con barrido', [['optimization', {}]], 'optimization', 'la 0.3 no tiene barrido'),
];

/** Puntos de error que la validación local espeja (cada uno con al menos un mutante de `MUTANTS`). */
const POINTS = [...new Set(MUTANTS.map((x) => x.point))].sort();

const ABSENT_POINTS = [...new Set(ABSENT.map((x) => x.point))].sort();

const first = (issues: readonly Issue[]): { path: string; message: string } | null => (issues[0] ? { path: issues[0].path, message: issues[0].message } : null);

describe.skipIf(!wallWasmBuilt)('validateLocal03 frente al motor WASM: la primera incidencia local es el error del motor', () => {
  it('las bases son documentos que el motor acepta, y la lista local es vacía', () => {
    for (const edits of [[], DIAPHRAGM, TERZAGHI, BY_STRATUM]) {
      const doc = edited(...edits);
      expect(engineIssue(doc), JSON.stringify(edits)).toBeNull();
      expect(validateLocal03(doc), JSON.stringify(edits)).toEqual([]);
    }
  });

  it.each(MUTANTS.map((x) => [`${x.point} · ${x.name}`, x] as const))('%s', (_name, x) => {
    const doc = edited(...x.edits);
    expect(engineIssue(doc), 'el motor rechaza el documento con la ruta y el mensaje esperados').toEqual({ path: x.path, message: x.message });
    expect(first(validateLocal03(doc)), 'la primera incidencia local es la del motor').toEqual({ path: x.path, message: x.message });
  });

  it('hay 80 mutantes o más, de un solo error cada uno', () => {
    expect(MUTANTS.length).toBeGreaterThanOrEqual(80);
  });

  it('cubre todos los puntos de error de la validación local (informa la cobertura)', () => {
    console.info(`paridad validateLocal03: ${MUTANTS.length} mutantes, ${POINTS.length} puntos de error cubiertos + ${ABSENT.length} casos de dato que falta en ${ABSENT_POINTS.length} puntos`);
    expect(POINTS).toHaveLength(new Set(POINTS).size);
    expect(POINTS.length).toBeGreaterThanOrEqual(53);
  });

  it.each(ABSENT.map((x) => [`${x.point} · ${x.name}`, x] as const))('dato que falta · %s: el motor lo rechaza y la validación local no da incidencia', (_name, x) => {
    const doc = edited(...x.edits);
    const engine = engineIssue(doc);
    expect(engine?.path).toBe(x.path);
    expect(engine?.message).toMatch(x.message);
    expect(validateLocal03(doc).filter((i) => i.path === x.path)).toEqual([]);
  });

  it('un documento que el motor acepta da una lista vacía: los de la costura y los de las pruebas del motor', () => {
    const files = ['mb3a_base', 'mb3a_das_ejemplo_9_5', 'mb3a_fhwa_ejemplo_1', 'mb3a_nysdot_gdp11', 'mb3b_s1', 'mb3bf_bs140'].map((f) => `${f}.ogw.json`);
    for (const file of files) {
      const doc = readJson(file) as Doc;
      expect(engineIssue(doc), file).toBeNull();
      expect(validateLocal03(doc), file).toEqual([]);
    }
  });

  // Las entradas de los fixtures del motor: las válidas dan una lista vacía y, de las que el motor rechaza por una regla, la primera local es la del motor.
  const FIXTURES = ['mb3_proto_fixture.json', 'mb3_proto_fixture_basal.json', 'mb3_proto_fixture_rows.json', 'mb3_proto_fixture_wall.json'];
  it.each(FIXTURES)('%s: cada entrada que el motor acepta da una lista local vacía', (file) => {
    const cases = (readJson(file) as { cases: { id: string; input: Doc }[] }).cases;
    expect(cases.length).toBeGreaterThan(40);
    for (const c of cases) {
      expect(engineIssue(c.input), `${file} ${c.id}`).toBeNull();
      expect(validateLocal03(c.input), `${file} ${c.id}`).toEqual([]);
    }
  });

  it('las 27 entradas de error de basal del fixture: regla → primera local igual; dato que falta → sin incidencia en su ruta', () => {
    const errors = (readJson('mb3_proto_fixture_basal.json') as { errors: { id: string; input: Doc; path: string; message: string }[] }).errors;
    let rules = 0;
    for (const e of errors) {
      const engine = engineIssue(e.input);
      expect(engine, e.id).toEqual({ path: e.path, message: e.message });
      if (/^(es obligatorio|falta:)/.test(e.message)) {
        expect(validateLocal03(e.input).filter((i) => i.path === e.path), e.id).toEqual([]);
      } else {
        rules += 1;
        expect(first(validateLocal03(e.input)), e.id).toEqual({ path: e.path, message: e.message });
      }
    }
    expect(rules).toBeGreaterThanOrEqual(15);
  });
});

// MB3-E13 U-01 y U-02 (lente U): un `null` explícito no es un dato ausente para el motor, y el orden de la raíz es el del motor. La lente los midió sobre 8 documentos
// (31 mutantes con `null` y 8 de orden); aquí, sobre los 8 documentos que el motor acepta (los seis de la costura, el base de la web y el de la 0.1 publicados).
describe.skipIf(!wallWasmBuilt)('validateLocal03: un null explícito y el orden de la raíz (paridad con el motor)', () => {
  const DOCS = ['mb3a_base', 'mb3a_das_ejemplo_9_5', 'mb3a_fhwa_ejemplo_1', 'mb3a_nysdot_gdp11', 'mb3b_s1', 'mb3bf_bs140', 'mb3e_caltrans_ejemplo_10_2', 'mb3e_uss_p116'].map((f) => [f, readJson(`${f}.ogw.json`) as Doc] as const);
  const mutate = (doc: Doc, ...edits: Edit[]): Doc => edits.reduce<Doc>((d, [path, value]) => setAt(d, path, value), clone(doc));

  it('hay ocho documentos base y el motor los acepta', () => {
    expect(DOCS).toHaveLength(8);
    for (const [name, doc] of DOCS) expect(engineIssue(doc), name).toBeNull();
  });

  const NULLS: [string, Edit[], string, string][] = [
    ['format := null', [['format', null]], 'format', 'se esperaba "opengeoslide-wall"'],
    ['units := null', [['units', null]], 'units', 'solo se admite "SI"'],
    ['version := null', [['version', null]], 'version', 'versión no admitida: "null"; este motor lee la 0.1, la 0.2 y la 0.3'],
    ['version := null y units := null', [['version', null], ['units', null]], 'version', 'versión no admitida: "null"; este motor lee la 0.1, la 0.2 y la 0.3'],
    ['wall.embedment := null', [['wall.embedment', null]], 'wall.embedment', 'debe ser un objeto'],
    ['basal := null', [['basal', null]], 'basal', 'debe ser un objeto'],
  ];
  it.each(NULLS)('%s: el motor da su mensaje y la validación local lo da primero, con la misma ruta', (_name, edits, path, message) => {
    for (const [name, doc] of DOCS) {
      const mutant = mutate(doc, ...edits);
      expect(engineIssue(mutant), name).toEqual({ path, message });
      expect(first(validateLocal03(mutant)), name).toEqual({ path, message });
    }
  });

  const ORDER_CASES: [string, Edit[], string, string][] = [
    ['la 0.1 con unidades que no son SI: gana `units`', [['version', '0.1'], ['units', 'US']], 'units', 'solo se admite "SI"'],
    ['la 0.2 con unidades que no son SI: gana `units`', [['version', '0.2'], ['units', 'US']], 'units', 'solo se admite "SI"'],
    ['una versión desconocida con unidades que no son SI: gana la versión', [['version', '0.4'], ['units', 'US']], 'version', 'versión no admitida: "0.4"; este motor lee la 0.1, la 0.2 y la 0.3'],
    ['un formato equivocado con la 0.1: gana el formato', [['format', 'x'], ['version', '0.1']], 'format', 'se esperaba "opengeoslide-wall"'],
  ];
  it.each(ORDER_CASES)('orden de la raíz · %s', (_name, edits, path, message) => {
    for (const [name, doc] of DOCS) {
      const mutant = mutate(doc, ...edits);
      expect(engineIssue(mutant), name).toEqual({ path, message });
      expect(first(validateLocal03(mutant)), name).toEqual({ path, message });
    }
  });

  it('con la 0.1 y unidades correctas, la regla «anchored_wall pide la 0.3» sigue saliendo; y sin los dos errores, la lista local lista ambos en el orden del motor', () => {
    const [, doc] = DOCS[0]!;
    expect(validateLocal03(mutate(doc, ['version', '0.1'])).map((i) => i.path)).toEqual(['version']);
    expect(validateLocal03(mutate(doc, ['version', '0.1'], ['units', 'US'])).map((i) => i.path)).toEqual(['units', 'version']);
  });
});

// Cada hoja numérica de los documentos publicados, con valores límite: el motor decide y la lista local lo sigue.
const LIMITS = [-1, 0, 0.5, 1, 45, 50, 100, 1000];
const SCHEMA_OR_ABSENT = /no coincide con el esquema|^es obligatorio|^falta:/;
function leaves(node: unknown, path: string, out: string[]): string[] {
  if (typeof node === 'number') out.push(path);
  else if (Array.isArray(node)) node.forEach((x, i) => leaves(x, `${path}[${i}]`, out));
  else if (node !== null && typeof node === 'object') for (const [k, v] of Object.entries(node)) leaves(v, path === '' ? k : `${path}.${k}`, out);
  return out;
}

describe.skipIf(!wallWasmBuilt)('validateLocal03: valores límite en cada hoja numérica de los documentos publicados', () => {
  const DOCS = ['mb3a_base.ogw.json', 'mb3a_fhwa_ejemplo_1.ogw.json', 'mb3a_das_ejemplo_9_5.ogw.json', 'mb3b_s1.ogw.json', 'mb3bf_bs140.ogw.json'];
  it('la primera incidencia local es el error del motor cuando éste aplica una regla; sin error del motor, la lista es vacía', () => {
    const stats = { runs: 0, rules: 0, accepted: 0, schema: 0 };
    const docs: Doc[] = [clone(base) as Doc, ...DOCS.map((f) => readJson(f) as Doc)];
    for (const doc of docs) {
      for (const path of leaves(doc, '', [])) {
        for (const value of LIMITS) {
          const mutant = setAt(doc, path, value);
          const engine = engineIssue(mutant);
          const local = validateLocal03(mutant);
          stats.runs += 1;
          if (engine === null) {
            stats.accepted += 1;
            expect(local, `${path}=${value}`).toEqual([]);
          } else if (SCHEMA_OR_ABSENT.test(engine.message)) {
            stats.schema += 1;
            expect(local.filter((i) => i.path === engine.path), `${path}=${value}`).toEqual([]);
          } else {
            stats.rules += 1;
            expect(first(local), `${path}=${value}`).toEqual(engine);
          }
        }
      }
    }
    console.info(`paridad por hojas: ${stats.runs} mutantes numéricos (${stats.rules} con una regla del motor, ${stats.accepted} aceptados, ${stats.schema} de esquema o de dato que falta)`);
    expect(stats.rules).toBeGreaterThan(150);
  });
});
