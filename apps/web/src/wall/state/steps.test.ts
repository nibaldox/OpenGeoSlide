import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../examples';
import { setAt, type Doc } from '../form';
import { validateDocument } from '../form02';
import { wallKind, type WallKind } from '../types';
import { stepOfPath, wallSteps } from './steps';

const parse = (file: string): Doc => {
  const example = WALL_EXAMPLES.find((e) => e.file === file);
  if (!example) throw new Error(`no hay ejemplo ${file}`);
  return JSON.parse(example.text) as Doc;
};

/**
 * Rutas que edita cada formulario, según `WallForm.tsx` (berlinés), `WallForm02.tsx` (voladizo, empuje sísmico y
 * tablestaca) y `form.ts`/`form02.ts` (getAt/setAt). Cada ruta lleva el id del paso al que debe pertenecer.
 */
const ROUTES: Record<WallKind, Record<string, string>> = {
  soldier_pile_lagging: {
    'ground.retained.unit_weight': 'terreno',
    'ground.retained.friction_angle': 'terreno',
    'ground.retained.cohesion': 'terreno',
    'ground.below_subgrade.unit_weight': 'terreno',
    'ground.below_subgrade.friction_angle': 'terreno',
    'ground.below_subgrade.cohesion': 'terreno',
    'ground.surcharge': 'terreno',
    'ground.water': 'terreno',
    'meta.id': 'muro',
    'meta.title': 'muro',
    'wall.height': 'muro',
    'wall.shaft_diameter': 'muro',
    'wall.length': 'muro',
    'anchors.rows[0].depth': 'anclajes',
    'anchors.rows[1].depth': 'anclajes',
    'anchors.inclination': 'anclajes',
    'anchors.spacing': 'anclajes',
    'anchors.tendon.type': 'anclajes',
    'anchors.tendon.strand_smts': 'anclajes',
    'anchors.bond.ultimate_transfer': 'anclajes',
    'anchors.bond.ultimate_transfer.spt_n': 'anclajes',
    'anchors.bond.factor_of_safety': 'anclajes',
    'anchors.bond.min_length': 'anclajes',
    'anchors.bond.max_length': 'anclajes',
    'anchors.bond.length_step': 'anclajes',
    'anchors.bond.justification': 'anclajes',
    'anchors.unbonded.min_length': 'anclajes',
    'anchors.unbonded.margin': 'anclajes',
    'anchors.min_cover': 'anclajes',
    'pile.steel_yield': 'pilas',
    'pile.allowable_ratio': 'pilas',
    'pile.radial_clearance': 'pilas',
    'pile.catalog': 'pilas',
    'pile.catalog[0].section_modulus': 'pilas',
    'pile.embedment.method': 'pilas',
    'pile.embedment.active_pressure': 'pilas',
    'pile.embedment.factor_of_safety': 'pilas',
    'pile.embedment.length_step': 'pilas',
    optimization: 'optimizacion',
    'optimization.spacing.from': 'optimizacion',
    'optimization.spacing.to': 'optimizacion',
    'optimization.spacing.step': 'optimizacion',
    'optimization.inclination.from': 'optimizacion',
    'optimization.inclination.to': 'optimizacion',
    'optimization.inclination.step': 'optimizacion',
    'optimization.objective.embedment': 'optimizacion',
    'optimization.objective.count': 'optimizacion',
  },
  cantilever_retaining: {
    'meta.id': 'geometria',
    'meta.title': 'geometria',
    'wall.unit_weight': 'geometria',
    'wall.stem.height': 'geometria',
    'wall.stem.thickness': 'geometria',
    'wall.base.thickness': 'geometria',
    'wall.base.toe': 'geometria',
    'wall.base.heel': 'geometria',
    'wall.key': 'geometria',
    'wall.key.depth': 'geometria',
    'wall.key.width': 'geometria',
    'wall.key.offset': 'geometria',
    'ground.backfill.unit_weight': 'relleno',
    'ground.backfill.friction_angle': 'relleno',
    'ground.backfill.cohesion': 'relleno',
    'ground.foundation.unit_weight': 'relleno',
    'ground.foundation.friction_angle': 'relleno',
    'ground.foundation.cohesion': 'relleno',
    'ground.front_cover': 'relleno',
    'ground.surcharge': 'agua',
    'ground.water': 'agua',
    'interface.wall_friction_ratio': 'interfaz',
    'interface.wall_friction': 'interfaz',
    'interface.base_friction_ratio': 'interfaz',
    'interface.base_friction': 'interfaz',
    'interface.base_adhesion': 'interfaz',
    'stability.passive.depth': 'interfaz',
    'stability.passive.reduction': 'interfaz',
    seismic: 'sismo',
    'seismic.kh': 'sismo',
    'seismic.kh.from': 'sismo',
    'seismic.kh.to': 'sismo',
    'seismic.kh.step': 'sismo',
    'seismic.kv': 'sismo',
    'seismic.methods': 'sismo',
    'stability.theories': 'teorias',
    'stability.passive.coulomb_cohesion': 'teorias',
  },
  earth_thrust: {
    'meta.id': 'muro',
    'meta.title': 'muro',
    'wall.height': 'muro',
    'ground.backfill.unit_weight': 'terreno',
    'ground.backfill.friction_angle': 'terreno',
    'ground.backfill.cohesion': 'terreno',
    'interface.wall_friction': 'interfaz',
    'seismic.kh': 'sismo',
    'seismic.kh.from': 'sismo',
    'seismic.kv': 'sismo',
    'seismic.methods': 'sismo',
  },
  cantilever_sheet_pile: {
    'meta.id': 'muro',
    'meta.title': 'muro',
    'wall.retained_height': 'muro',
    'ground.soil.unit_weight': 'suelo',
    'ground.soil.unit_weight_sat': 'suelo',
    'ground.soil.friction_angle': 'suelo',
    'ground.soil.cohesion': 'suelo',
    'ground.water': 'agua',
    'ground.water.depth': 'agua',
    'ground.water.unit_weight': 'agua',
    'design.passive_factor_of_safety': 'diseno',
    'design.embedment_increase': 'diseno',
    'design.theory': 'diseno',
  },
  anchored_wall: {}, // sus pasos y rutas viven en el chunk diferido (`wall/anchored/`): el núcleo no tiene ninguno
};

const EXPECTED_STEPS: Record<WallKind, string[]> = {
  soldier_pile_lagging: ['Terreno', 'Muro y documento', 'Anclajes', 'Pilas', 'Optimización'],
  cantilever_retaining: ['Geometría', 'Relleno y cimentación', 'Agua y sobrecarga', 'Interfaz y pasivo', 'Sismo', 'Teorías'],
  earth_thrust: ['Muro y documento', 'Terreno', 'Interfaz', 'Sismo'],
  cantilever_sheet_pile: ['Muro y documento', 'Suelo', 'Agua', 'Diseño'],
  anchored_wall: [],
};

// anchored_wall: sus pasos son del chunk diferido (`wall/anchored/`); el núcleo no tiene ninguno (MB3-E-SEAM paso 2).
const KINDS = (Object.keys(EXPECTED_STEPS) as WallKind[]).filter((k) => k !== 'anchored_wall');

describe('pasos por tipo', () => {
  it('cada tipo tiene entre 4 y 6 pasos, con los rótulos previstos y ids únicos', () => {
    for (const kind of KINDS) {
      const steps = wallSteps(kind);
      expect(steps.map((s) => s.label)).toEqual(EXPECTED_STEPS[kind]);
      expect(steps.length).toBeGreaterThanOrEqual(4);
      expect(steps.length).toBeLessThanOrEqual(6);
      expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
    }
  });

  it('los pasos opcionales son el barrido de Optimización, la sobrecarga y el sismo del voladizo, y el agua de la tablestaca', () => {
    const optional = (kind: WallKind) => wallSteps(kind).filter((s) => s.optional).map((s) => s.label);
    expect(optional('soldier_pile_lagging')).toEqual(['Optimización']);
    expect(optional('cantilever_retaining')).toEqual(['Agua y sobrecarga', 'Sismo']);
    expect(optional('earth_thrust')).toEqual([]);
    expect(optional('cantilever_sheet_pile')).toEqual(['Agua']);
  });

  it('ninguna ruta de ningún paso queda sin paso propio (los prefijos de cada paso son únicos)', () => {
    for (const kind of KINDS) {
      const prefixes = wallSteps(kind).flatMap((s) => s.paths);
      expect(new Set(prefixes).size).toBe(prefixes.length);
    }
  });
});

describe('cada ruta editable pertenece a exactamente un paso', () => {
  for (const kind of KINDS) {
    it(`tipo ${kind}`, () => {
      const steps = wallSteps(kind);
      for (const [route, expected] of Object.entries(ROUTES[kind])) {
        // Los prefijos que cubren la ruta; el más largo decide, y no puede haber dos pasos con ese mismo largo.
        const covering = steps.flatMap((step) =>
          step.paths.filter((p) => route === p || route.startsWith(`${p}.`) || route.startsWith(`${p}[`)).map((p) => ({ step: step.id, length: p.split(/[.[]/).length })),
        );
        const longest = Math.max(...covering.map((c) => c.length));
        const owners = new Set(covering.filter((c) => c.length === longest).map((c) => c.step));
        expect(owners.size, `ruta ${route}`).toBe(1);
        expect(stepOfPath(kind, route), `ruta ${route}`).toBe(expected);
      }
    });
  }

  it('la ruta de un campo sin paso (format, version, wall.type) devuelve null', () => {
    expect(stepOfPath('soldier_pile_lagging', 'format')).toBeNull();
    expect(stepOfPath('cantilever_retaining', 'version')).toBeNull();
    expect(stepOfPath('earth_thrust', 'wall.type')).toBeNull();
    expect(stepOfPath('earth_thrust', '')).toBeNull();
  });

  it('un segmento no cubre a otro que solo empieza igual (ground.soil no es ground.soils)', () => {
    expect(stepOfPath('cantilever_sheet_pile', 'ground.soils.unit_weight')).toBeNull();
    expect(stepOfPath('cantilever_sheet_pile', 'ground.soil.unit_weight')).toBe('suelo');
  });
});

/**
 * Documentos inválidos derivados de los ejemplos. Cada caso cambia un campo y espera que `validateDocument` diga algo
 * sobre esa ruta, y que la incidencia caiga en el paso que edita ese campo.
 */
const INVALID: Array<{ file: string; change: (doc: Doc) => Doc; path: string; step: string }> = [
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'anchors.rows[0].depth', 0), path: 'anchors.rows[0].depth', step: 'anclajes' },
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'anchors.bond.max_length', 1), path: 'anchors.bond.max_length', step: 'anclajes' },
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'ground.retained.cohesion', 3), path: 'ground.retained.cohesion', step: 'terreno' },
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'meta.title', '  '), path: 'meta.title', step: 'muro' },
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'wall.length', -1), path: 'wall.length', step: 'muro' },
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'pile.allowable_ratio', 1.5), path: 'pile.allowable_ratio', step: 'pilas' },
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'pile.catalog', []), path: 'pile.catalog', step: 'pilas' },
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'optimization.spacing.from', 0), path: 'optimization.spacing.from', step: 'optimizacion' },
  { file: 'fhwa_ejemplo_1', change: (d) => setAt(d, 'optimization.inclination.to', 60), path: 'optimization.inclination.to', step: 'optimizacion' },
  { file: 'craig_ejemplo_6_4', change: (d) => setAt(d, 'wall.stem.height', 0), path: 'wall.stem.height', step: 'geometria' },
  // Puntera 0,95 + vástago 0,3 + talón 1,75 = B 3,0: con offset 2,8 y ancho 0,4, la llave sale de la losa.
  { file: 'craig_ejemplo_6_4', change: (d) => setAt(d, 'wall.key', { depth: 0.4, width: 0.4, offset: 2.8 }), path: 'wall.key', step: 'geometria' },
  { file: 'craig_ejemplo_6_4', change: (d) => setAt(d, 'ground.backfill.cohesion', 3), path: 'ground.backfill.cohesion', step: 'relleno' },
  { file: 'craig_ejemplo_6_4', change: (d) => setAt(d, 'ground.surcharge', -1), path: 'ground.surcharge', step: 'agua' },
  { file: 'craig_ejemplo_6_4', change: (d) => setAt(d, 'interface.wall_friction_ratio', 1.5), path: 'interface.wall_friction_ratio', step: 'interfaz' },
  { file: 'craig_ejemplo_6_4', change: (d) => setAt(d, 'stability.theories', ['rankine', 'rankine']), path: 'stability.theories', step: 'teorias' },
  { file: 'sintetico_s2_muro', change: (d) => setAt(d, 'stability.passive.reduction', 0), path: 'stability.passive.reduction', step: 'interfaz' },
  { file: 'sintetico_s2_muro', change: (d) => setAt(d, 'seismic.kv', 1.5), path: 'seismic.kv', step: 'sismo' },
  { file: 'kramer_ejemplo_11_1', change: (d) => setAt(d, 'interface.wall_friction', 40), path: 'interface.wall_friction', step: 'interfaz' },
  { file: 'kramer_ejemplo_11_1', change: (d) => setAt(d, 'seismic.kh', [-0.1]), path: 'seismic.kh[0]', step: 'sismo' },
  { file: 'kramer_ejemplo_11_1', change: (d) => setAt(d, 'seismic.methods', ['mononobe_okabe', 'mononobe_okabe']), path: 'seismic.methods', step: 'sismo' },
  { file: 'kramer_ejemplo_11_1', change: (d) => setAt(d, 'wall.height', 0), path: 'wall.height', step: 'muro' },
  { file: 'das_tablestaca', change: (d) => setAt(d, 'ground.soil.friction_angle', 60), path: 'ground.soil.friction_angle', step: 'suelo' },
  { file: 'das_tablestaca', change: (d) => setAt(d, 'ground.water.depth', 9), path: 'ground.water.depth', step: 'agua' },
  { file: 'das_tablestaca', change: (d) => setAt(d, 'design.passive_factor_of_safety', 0.5), path: 'design.passive_factor_of_safety', step: 'diseno' },
  { file: 'sintetico_s3_tablestaca', change: (d) => setAt(d, 'ground.soil.unit_weight_sat', 9), path: 'ground.soil.unit_weight_sat', step: 'suelo' },
  { file: 'sintetico_s3_tablestaca', change: (d) => setAt(d, 'ground.water.unit_weight', 0), path: 'ground.water.unit_weight', step: 'agua' },
  { file: 'sintetico_s3_tablestaca', change: (d) => setAt(d, 'wall.retained_height', 0), path: 'wall.retained_height', step: 'muro' },
];

describe('las incidencias de validateDocument caen en el paso que edita su campo', () => {
  it.each(INVALID.map((c) => [c.file, c.path, c.step, c] as const))('%s · %s → %s', (_file, _path, _step, c) => {
    const doc = c.change(parse(c.file));
    const kind = wallKind(doc);
    expect(kind).not.toBeNull();
    const issues = validateDocument(doc);
    const hit = issues.find((i) => i.path === c.path);
    expect(hit, `se esperaba una incidencia en ${c.path}; hay ${JSON.stringify(issues)}`).toBeDefined();
    expect(stepOfPath(kind as WallKind, c.path)).toBe(c.step);
  });

  it('cada ejemplo sin cambios no tiene incidencias (los casos de arriba son los únicos inválidos)', () => {
    for (const example of WALL_EXAMPLES) {
      expect(validateDocument(parse(example.file)), example.file).toEqual([]);
    }
  });
});
