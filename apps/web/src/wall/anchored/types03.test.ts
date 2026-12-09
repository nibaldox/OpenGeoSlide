// MB3-E-SEAM paso 1: los tipos de la 0.3 (`types03.ts`) y `anchored_wall` en `WallKind`. Tres amarres:
//   1. el documento tipado a mano coincide, bloque por bloque, con las propiedades de `schema/ogw-0.3.schema.json`;
//   2. el informe tipado coincide con los informes reales de `ogs wall` (fixtures de `fixtures/`, generados con el CLI);
//   3. la unión de avisos de la 0.3 coincide con los `WarningCode` de `crates/ogs-wall/src/report.rs`.
// Cada lista de claves se comprueba contra el tipo en tiempo de compilación (`tsc`: ni una clave de más ni una de menos) y contra la fuente real en
// tiempo de ejecución. El motor sigue siendo la autoridad: estos tipos describen la forma, no validan cifras.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { reportKind } from '../types';
import {
  ANCHORED_WARNING_CODES,
  isAnchoredReport,
  type AnchoredAnchors,
  type AnchoredBasal,
  type AnchoredBond,
  type AnchoredDocument,
  type AnchoredGround,
  type AnchoredReport,
  type AnchoredRow,
  type AnchoredStratum,
  type AnchoredStructure,
  type AnchoredSurcharge,
  type AnchoredUnbonded,
  type AnchoredWall,
  type AnchoredWater,
  type BasalReport,
  type BulbReport,
  type BulbSegment,
  type RowReport,
} from './types03';

const root = fileURLToPath(new URL('../../../../../', import.meta.url));
const dataDir = `${root}crates/ogs-wall/tests/data/`;
const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const fixture = (name: string): unknown => read(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)));
const schema = read(`${root}schema/ogw-0.3.schema.json`) as { $defs: Record<string, { properties?: Record<string, unknown> }> };

/** Las claves del tipo `T`, exhaustivas: `tsc` falla si falta una o sobra una. */
type Keys<T> = readonly (keyof T)[];
function keysOf<T>() {
  return <const K extends Keys<T>>(keys: K & (Exclude<keyof T, K[number]> extends never ? unknown : never)): readonly string[] => keys as readonly string[];
}

const DOC = {
  wall: keysOf<AnchoredWall>()(['type', 'construction', 'height', 'profile_spacing', 'embedment', 'shear_capacity']),
  stratum: keysOf<AnchoredStratum>()(['name', 'top_depth', 'unit_weight', 'unit_weight_sat', 'friction_angle', 'cohesion', 'bond_ultimate_transfer', 'bond_allowed', 'undrained_strength']),
  water: keysOf<Exclude<AnchoredWater, 'none'>>()(['table_depth', 'excavation_depth', 'unit_weight']),
  surcharge: keysOf<AnchoredSurcharge>()(['pressure', 'coefficient']),
  ground: keysOf<AnchoredGround>()(['strata', 'water', 'surcharge']),
  row: keysOf<AnchoredRow>()(['depth', 'inclination', 'spacing', 'bond', 'unbonded']),
  bond: keysOf<AnchoredBond>()(['ultimate_transfer', 'by_stratum', 'factor_of_safety', 'min_length', 'max_length', 'length_step', 'justification', 'start']),
  unbonded: keysOf<AnchoredUnbonded>()(['min_length', 'margin']),
  anchors: keysOf<AnchoredAnchors>()(['rows', 'inclination', 'spacing', 'tendon', 'bond', 'unbonded', 'min_cover', 'plane_phi']),
  structure: keysOf<AnchoredStructure>()(['steel_yield', 'allowable_ratio', 'catalog']),
  basal: keysOf<AnchoredBasal>()(['method', 'width', 'length', 'nc', 'firm_depth', 'condition']),
  document: keysOf<AnchoredDocument>()(['format', 'version', 'units', 'meta', 'wall', 'ground', 'anchors', 'structure', 'basal']),
};

/** Qué definición del esquema describe cada bloque. */
const DEF: Record<keyof typeof DOC, string> = {
  wall: 'muroAnclado',
  stratum: 'estratoAnclado',
  water: 'aguaAnclado',
  surcharge: 'sobrecargaAnclada',
  ground: 'terrenoAnclado',
  row: 'filaAnclaje',
  bond: 'bulboAnclado',
  unbonded: 'anclajesAnclado', // `unbonded` vive dentro de `anchors`: se compara aparte
  anchors: 'anclajesAnclado',
  structure: 'estructura',
  basal: 'basalAnclado',
  document: 'documentoAnclado',
};

function schemaKeys(def: string, sub?: string): string[] {
  const node = schema.$defs[def]!;
  const props = (sub === undefined ? node.properties : (node.properties?.[sub] as { properties?: Record<string, unknown> }).properties) ?? {};
  return Object.keys(props).sort();
}

describe('types03: el documento tipado coincide con el esquema 0.3', () => {
  it.each(Object.keys(DOC).filter((k) => k !== 'unbonded') as (keyof typeof DOC)[])('%s: mismas propiedades que su definición', (name) => {
    expect([...DOC[name]].sort()).toEqual(schemaKeys(DEF[name]));
  });
  it('unbonded: las propiedades de anchors.unbonded', () => {
    expect([...DOC.unbonded].sort()).toEqual(schemaKeys('anclajesAnclado', 'unbonded'));
  });
});

const DOC_FILES = ['mb3a_base', 'mb3a_das_ejemplo_9_5', 'mb3a_fhwa_ejemplo_1', 'mb3a_nysdot_gdp11', 'mb3b_s1', 'mb3bf_bs140'];

describe('types03: los documentos reales caben en los tipos', () => {
  const docs: [string, Record<string, any>][] = [
    ...DOC_FILES.map((f) => [f, read(`${dataDir}${f}.ogw.json`) as Record<string, any>] as [string, Record<string, any>]),
    ['tres_filas_napa_basal', fixture('tres_filas_napa_basal.ogw.json') as Record<string, any>],
  ];
  it.each(docs)('%s: cada clave está declarada, por bloque', (_name, doc) => {
    const within = (obj: object | undefined, keys: readonly string[]) => expect(Object.keys(obj ?? {}).filter((k) => !keys.includes(k))).toEqual([]);
    within(doc, DOC.document);
    within(doc.wall, DOC.wall);
    within(doc.ground, DOC.ground);
    for (const s of doc.ground.strata) within(s, DOC.stratum);
    if (typeof doc.ground.water === 'object') within(doc.ground.water, DOC.water);
    within(doc.ground.surcharge, DOC.surcharge);
    within(doc.anchors, DOC.anchors);
    for (const r of doc.anchors.rows) {
      within(r, DOC.row);
      within(r.bond, DOC.bond);
      within(r.unbonded, DOC.unbonded);
    }
    within(doc.anchors.bond, DOC.bond);
    within(doc.anchors.unbonded, DOC.unbonded);
    within(doc.structure, DOC.structure);
    within(doc.basal, DOC.basal);
  });
});

// ── Informe ────────────────────────────────────────────────────────────────────────────────────────────────────

const REPORT = {
  report: keysOf<AnchoredReport>()(['engine', 'document_version', 'wall_type', 'assumptions', 'pressure', 'loads', 'rows', 'wall', 'basal', 'warnings']),
  pressure: keysOf<AnchoredReport['pressure']>()([
    'k_a_by_stratum', 'k_surcharge_by_stratum', 'rankine_resultant_by_stratum', 'rankine_resultant', 'apparent_resultant', 'pe', 'ps', 'breaks',
    'rankine_diagram', 'components', 'total_diagram', 'resultants', 'water_below_subgrade',
  ]),
  components: keysOf<AnchoredReport['pressure']['components']>()(['earth', 'surcharge', 'water']),
  resultants: keysOf<AnchoredReport['pressure']['resultants']>()(['earth', 'surcharge', 'water', 'total']),
  loads: keysOf<AnchoredReport['loads']>()(['supports', 'total_resultant', 'tributary', 'hinge']),
  tributary: keysOf<AnchoredReport['loads']['tributary']>()(['limits', 'anchors', 'seal']),
  hinge: keysOf<AnchoredReport['loads']['hinge']>()(['anchors', 'seal']),
  row: keysOf<RowReport>()([
    'depth', 'inclination', 'spacing', 'design_load', 'vertical_load', 'design_load_hinge', 'crossing_length', 'unbonded_geometric', 'unbonded_length',
    'unbonded_governs', 'margin', 'bond_required', 'bond_length', 'anchor_length', 'cover', 'bulb_center_depth', 'x_tip', 'strands', 'bulb', 'feasible', 'reasons',
  ]),
  bulb: keysOf<BulbReport>()(['z_start', 'z_end', 'segments', 'weak_length', 'plane_phi']),
  segment: keysOf<BulbSegment>()(['stratum', 'index', 'z0', 'z1', 'length', 'q_u', 'bond_allowed']),
  wall: keysOf<AnchoredReport['wall']>()(['beam', 'moments', 'm_design', 'm_design_profile', 'shear_max', 'section']),
  beam: keysOf<AnchoredReport['wall']['beam']>()(['reactions', 'uplift', 'm_max', 'z_m_max', 'm_support', 'sum_reactions', 'shear_max']),
  moments: keysOf<AnchoredReport['wall']['moments']>()(['m1_cantilever', 'pl2_10_envelope', 'm_max_hinge', 'z_m_max_hinge', 'm_max_beam']),
  basal: keysOf<BasalReport>()(['method', 'condition', 'fs', 'fs_min', 'ok', 'ns', 'ns_with_surcharge', 'sigma_v', 'surcharge', 'c_base', 'shear_resultant', 'mechanism_depth', 'firm', 'terms']),
  firm: keysOf<BasalReport['firm']>()(['t', 'governs']),
  terms: keysOf<BasalReport['terms']>()([
    'b_prime', 'b_double_prime', 'shape_factor', 'bearing', 'shear', 'numerator', 'block_width', 'weight', 'surcharge_load', 'shear_resistance', 'driving',
    'resisting', 'denominator', 'nc',
  ]),
};

describe('types03: el informe tipado coincide con los informes reales de `ogs wall`', () => {
  const fhwa = fixture('fhwa_ejemplo_1.report.json') as Record<string, any>;
  const full = fixture('tres_filas_napa_basal.report.json') as Record<string, any>;
  const within = (obj: object, keys: readonly string[], label: string) => expect(Object.keys(obj).filter((k) => !keys.includes(k)), label).toEqual([]);
  const has = (obj: object, keys: readonly string[], label: string) => expect(keys.filter((k) => !(k in obj)), label).toEqual([]);

  it('FHWA 0.3 (un estrato, sin agua, sin sección ni fondo): las claves obligatorias están y no hay otras', () => {
    within(fhwa, REPORT.report, 'report');
    has(fhwa, REPORT.report.filter((k) => k !== 'basal'), 'report');
    expect('basal' in fhwa).toBe(false); // sin `basal` en el documento, el informe no trae el bloque
    expect(fhwa.wall.section).toBeNull();
    expect(fhwa.wall.m_design_profile).toBeNull();
  });

  it('3 filas con napa, sección y fondo: todas las claves de cada bloque', () => {
    within(full, REPORT.report, 'report');
    has(full, REPORT.report, 'report');
    for (const [block, keys] of [['pressure', REPORT.pressure], ['loads', REPORT.loads], ['wall', REPORT.wall], ['basal', REPORT.basal]] as const) {
      within(full[block], keys, block);
      has(full[block], keys, block);
    }
    for (const [block, keys] of [['components', REPORT.components], ['resultants', REPORT.resultants]] as const) {
      within(full.pressure[block], keys, block);
      has(full.pressure[block], keys, block);
    }
    for (const [block, keys] of [['tributary', REPORT.tributary], ['hinge', REPORT.hinge]] as const) {
      within(full.loads[block], keys, block);
      has(full.loads[block], keys, block);
    }
    for (const row of full.rows) {
      within(row, REPORT.row, 'row');
      has(row, REPORT.row, 'row');
      within(row.bulb, REPORT.bulb, 'bulb');
      has(row.bulb, REPORT.bulb, 'bulb');
      for (const seg of row.bulb.segments) {
        within(seg, REPORT.segment, 'segment');
        has(seg, REPORT.segment, 'segment');
      }
    }
    for (const [block, keys] of [['beam', REPORT.beam], ['moments', REPORT.moments]] as const) {
      within(full.wall[block], keys, block);
      has(full.wall[block], keys, block);
    }
    within(full.basal.firm, REPORT.firm, 'firm');
    has(full.basal.firm, REPORT.firm, 'firm');
    within(full.basal.terms, REPORT.terms, 'terms'); // cada método llena solo sus términos
  });

  it('`isAnchoredReport` reconoce los dos informes y rechaza los de otro tipo y lo que no es un informe', () => {
    expect(isAnchoredReport(fhwa)).toBe(true);
    expect(isAnchoredReport(full)).toBe(true);
    expect(isAnchoredReport({ ...fhwa, wall_type: 'soldier_pile_lagging' })).toBe(false);
    expect(isAnchoredReport({ ...fhwa, rows: 3 })).toBe(false);
    expect(isAnchoredReport(null)).toBe(false);
    expect(isAnchoredReport('x')).toBe(false);
  });

  it('`reportKind` (el despacho de las cuatro vistas de la 0.1 y la 0.2) no reconoce un informe 0.3: lo despacha el módulo diferido', () => {
    expect(reportKind(fhwa)).toBeNull();
  });
});

// ── Avisos ─────────────────────────────────────────────────────────────────────────────────────────────────────

const CODES_BEFORE_03 = new Set([
  'structural_checks_not_covered', 'optimum_near_tie', 'inclination_below_10', 'bond_density_mismatch', 'embedment_governed_by_step',
  'coulomb_passive_with_wall_friction', 'mononobe_okabe_no_solution', 'seismic_near_limit', 'surcharge_not_in_seismic', 'base_contact_lost',
  'kramer_resultant_convention', 'seismic_resultant_outside_wall',
]);

describe('types03: los avisos de la 0.3', () => {
  const rust = readFileSync(`${root}crates/ogs-wall/src/report.rs`, 'utf8');
  const block = rust.slice(rust.indexOf('pub enum WarningCode {'));
  const engineCodes = [...block.slice(0, block.indexOf('\n}\n')).matchAll(/#\[serde\(rename = "([a-z0-9_]+)"\)\]\n\s+[A-Z]\w+,/g)].map((m) => m[1]!);

  it('el motor emite codes de aviso (la expresión de lectura funciona)', () => {
    expect(engineCodes.length).toBeGreaterThan(20);
  });

  it('los codes de la 0.3 de la unión son exactamente los del motor que no existían antes (con el de la inclinación, E9 E-8, desde MB3-OP1)', () => {
    const fromEngine = engineCodes.filter((c) => !CODES_BEFORE_03.has(c)).sort();
    const declared = [...ANCHORED_WARNING_CODES].sort();
    expect(declared).toEqual(fromEngine);
    expect(engineCodes).toContain('anchor_inclination_below_practice');
  });

  it('los avisos de los informes reales están en la unión', () => {
    for (const name of ['fhwa_ejemplo_1.report.json', 'tres_filas_napa_basal.report.json']) {
      const report = fixture(name) as { warnings: { code: string }[] };
      for (const w of report.warnings) expect([...CODES_BEFORE_03, ...ANCHORED_WARNING_CODES], w.code).toContain(w.code);
    }
  });
});
