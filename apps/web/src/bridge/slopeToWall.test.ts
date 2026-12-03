import { describe, expect, it } from 'vitest';
import acads1a from '../examples/acads1a.json';
import type { Material, Point } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import { WALL_KINDS, type WallKind } from '../wall/types';
import { analyzeTerrain, bridgeSeed, slopeTitleOf, slopeToWall, STATUS_LABELS, type BridgeResult } from './slopeToWall';

const acads = (acads1a as unknown as { model: ModelDoc }).model;

const sand: Material = { id: 'sand', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32 };
const clay: Material = { id: 'clay', name: 'Limo', model: 'mohr_coulomb', unit_weight: 19, cohesion: 0, friction_angle: 28 };

/** Corte de 6 m con la meseta alta a la izquierda (0 ≤ x ≤ 20, y = 6) y la baja a la derecha (20 ≤ x ≤ 40, y = 0), cara vertical. */
const CUT: Point[] = [[0, -10], [0, 6], [20, 6], [20, 0], [40, 0], [40, -10]];

function model(over: Partial<ModelDoc> & { polygon?: Point[] } = {}): ModelDoc {
  const { polygon, ...rest } = over;
  return {
    format: 'opengeoslide',
    version: '0.2',
    meta: { id: 'corte', title: 'Corte de 6 m' },
    units: 'SI',
    materials: [sand],
    regions: [{ material: 'sand', polygon: polygon ?? CUT }],
    analysis: { methods: ['bishop'] },
    ...rest,
  } as ModelDoc;
}

const patchOf = (r: BridgeResult): Record<string, unknown> => Object.fromEntries(r.patches.map((p) => [p.path, p.value]));
const row = (r: BridgeResult, id: string) => r.rows.find((x) => x.id === id);

describe('analyzeTerrain', () => {
  it('dos mesetas con una cara vertical: H, lado retenido y bordes', () => {
    const t = analyzeTerrain(model().regions);
    expect(t).toMatchObject({ ok: true, highSide: 'left', dir: -1, yHigh: 6, yLow: 0, height: 6, xCrest: 20, xToe: 20, xFar: 0 });
  });

  it('el talud de ACADS 1(a): meseta baja a la izquierda, alta a la derecha, H = 10', () => {
    const t = analyzeTerrain(acads.regions);
    expect(t).toMatchObject({ ok: true, highSide: 'right', dir: 1, yHigh: 35, yLow: 25, height: 10, xCrest: 50, xToe: 30, xFar: 70 });
  });

  it('admite 0,01 m de desnivel en una meseta y no más', () => {
    const near: Point[] = [[0, -10], [0, 6], [10, 6.008], [20, 6], [20, 0], [40, 0], [40, -10]];
    expect(analyzeTerrain([{ material: 'sand', polygon: near }]).ok).toBe(true);
    const off: Point[] = [[0, -10], [0, 6.2], [20, 6], [20, 0], [40, 0], [40, -10]];
    expect(analyzeTerrain([{ material: 'sand', polygon: off }]).ok).toBe(false);
  });

  it('con pendiente arriba de la cara no hay meseta alta', () => {
    const rising: Point[] = [[0, -10], [0, 12], [20, 6], [20, 0], [40, 0], [40, -10]];
    const t = analyzeTerrain([{ material: 'sand', polygon: rising }]);
    expect(t).toEqual({ ok: false, reason: 'el muro exige terreno horizontal a cada lado' });
  });

  it('una berma entre dos caras no es una cara única', () => {
    const berm: Point[] = [[0, -10], [0, 9], [10, 9], [14, 6], [20, 6], [24, 3], [40, 3], [40, -10]];
    expect(analyzeTerrain([{ material: 'sand', polygon: berm }]).ok).toBe(false);
  });

  it('sin regiones no hay terreno', () => {
    expect(analyzeTerrain([]).ok).toBe(false);
  });
});

describe('slopeToWall · ACADS 1(a) (MB-E24.6)', () => {
  it('en el voladizo, c′ = 3 del relleno bloquea y «Ir al campo» lleva a c′ del material', () => {
    const r = slopeToWall(acads, 'cantilever_retaining');
    expect(r.blockers).toBe(1);
    const c = r.rows.filter((x) => x.status === 'block');
    expect(c[0]).toMatchObject({ id: 'retained-c', goTo: '/materials/0/cohesion' });
    expect(c[0]!.note).toContain('c′ = 0');
    expect(r.height).toBe(10);
    expect(r.patches).toEqual([]);
    expect(bridgeSeed(acads, r)).toBeNull();
  });

  it('en el berlinés bloquea en el estrato 1 y en el 2 (el mismo material, dos filas)', () => {
    const r = slopeToWall(acads, 'soldier_pile_lagging');
    expect(r.rows.filter((x) => x.status === 'block').map((x) => x.id)).toEqual(['retained-c', 'below-c']);
  });

  it('la búsqueda de superficie se lista como «No se traslada»', () => {
    const r = slopeToWall(acads, 'cantilever_retaining');
    expect(row(r, 'search')).toMatchObject({ status: 'skip' });
  });

  it('con c′ = 0 se desbloquea y copia γ, φ′ y H', () => {
    const free: ModelDoc = { ...acads, materials: acads.materials.map((m) => ({ ...m, cohesion: 0 })) };
    const r = slopeToWall(free, 'cantilever_sheet_pile');
    expect(r.blockers).toBe(0);
    expect(patchOf(r)).toEqual({
      'wall.retained_height': 10,
      'ground.soil.unit_weight': 20,
      'ground.soil.friction_angle': 19.6,
      'ground.soil.cohesion': 0,
    });
    expect(r.copied).toBe(4);
  });

  it('el título del talud sale de su título', () => {
    expect(slopeTitleOf(acads)).toBe('ACADS 1(a)');
    expect(slopeTitleOf({ meta: { id: 'x', title: '  ' } })).toBe('x');
    expect(slopeTitleOf({ meta: {} })).toBe('sin título');
  });
});

describe('slopeToWall · corte de 6 m en arena', () => {
  it('H = 6 y todo se copia en el berlinés', () => {
    const r = slopeToWall(model(), 'soldier_pile_lagging');
    expect(r.blockers).toBe(0);
    expect(r.height).toBe(6);
    expect(patchOf(r)).toEqual({
      'wall.height': 6,
      'ground.retained.unit_weight': 18,
      'ground.retained.friction_angle': 32,
      'ground.retained.cohesion': 0,
      'ground.below_subgrade.unit_weight': 18,
      'ground.below_subgrade.friction_angle': 32,
      'ground.below_subgrade.cohesion': 0,
    });
    expect(r.copied).toBe(7);
    expect(r.rows.every((x) => x.status === 'copy')).toBe(true);
  });

  it('en el voladizo H se convierte (vástago + base) y el suelo bajo el fondo es la cimentación', () => {
    const r = slopeToWall(model(), 'cantilever_retaining');
    expect(r.blockers).toBe(0);
    // MB-E31.9: el esquema del voladizo no tiene un campo de altura total: la fila dice «No se traslada» y no promete copiarla.
    expect(row(r, 'height')).toMatchObject({ status: 'skip', slope: '6,00 m', wall: '' });
    expect(row(r, 'height')!.note).toContain('No se traslada: el voladizo no tiene un campo de altura total; escriba la altura del vástago y el espesor de la base (H = 6,00 m');
    expect(patchOf(r)['wall.stem.height']).toBeUndefined();
    expect(r.notCarried).toEqual(['la altura total (H = 6,00 m: escriba la altura del vástago y el espesor de la base)']);
    expect(Object.keys(patchOf(r))).toEqual([
      'ground.backfill.unit_weight',
      'ground.backfill.friction_angle',
      'ground.backfill.cohesion',
      'ground.foundation.unit_weight',
      'ground.foundation.friction_angle',
      'ground.foundation.cohesion',
    ]);
  });

  it('en el voladizo la cimentación con c′ > 0 se copia (el esquema la admite) y el relleno con c′ > 0 bloquea', () => {
    const cohesive: Material = { ...clay, cohesion: 12 };
    // El suelo del fondo (en x = 19,5; y = −0,5) es el limo: dos regiones.
    const doc = model({
      materials: [sand, cohesive],
      regions: [
        { material: 'sand', polygon: [[0, 0], [0, 6], [20, 6], [20, 0]] },
        { material: 'clay', polygon: [[0, -10], [0, 0], [20, 0], [40, 0], [40, -10]] },
      ],
    });
    const r = slopeToWall(doc, 'cantilever_retaining');
    expect(r.blockers).toBe(0);
    expect(patchOf(r)['ground.foundation.cohesion']).toBe(12);
    const berl = slopeToWall(doc, 'soldier_pile_lagging');
    expect(berl.rows.filter((x) => x.status === 'block').map((x) => x.id)).toEqual(['below-c']);
  });

  it('la meseta alta a la derecha da el mismo resultado (el lado retenido se invierte)', () => {
    const mirrored: Point[] = [[0, -10], [0, 0], [20, 0], [20, 6], [40, 6], [40, -10]];
    const r = slopeToWall(model({ polygon: mirrored }), 'soldier_pile_lagging');
    expect(r.blockers).toBe(0);
    expect(r.height).toBe(6);
  });

  it('terreno con pendiente arriba: bloquea y lleva a Geometría', () => {
    const rising: Point[] = [[0, -10], [0, 12], [20, 6], [20, 0], [40, 0], [40, -10]];
    const r = slopeToWall(model({ polygon: rising }), 'soldier_pile_lagging');
    expect(r.blockers).toBe(1);
    expect(r.height).toBeNull();
    expect(row(r, 'height')).toMatchObject({ status: 'block', note: 'el muro exige terreno horizontal a cada lado', goTo: '/regions/0/polygon/0' });
  });

  it('dos estratos retenidos: bloquea', () => {
    const doc = model({
      materials: [sand, clay],
      regions: [
        { material: 'sand', polygon: [[0, 3], [0, 6], [20, 6], [20, 3]] },
        { material: 'clay', polygon: [[0, -10], [0, 3], [20, 3], [20, 0], [40, 0], [40, -10]] },
      ],
    });
    const r = slopeToWall(doc, 'soldier_pile_lagging');
    expect(r.blockers).toBe(1);
    expect(row(r, 'retained-strata')).toMatchObject({ status: 'block', note: 'el muro admite un solo estrato retenido', goTo: '/regions/0/material' });
  });

  it('un material Hoek-Brown bloquea con «el muro usa Mohr-Coulomb» y lleva a Materiales', () => {
    const hb: Material = { id: 'sand', name: 'Roca', model: 'hoek_brown', unit_weight: 25, ucs: 5000, gsi: 50, mi: 10, disturbance: 0 };
    const r = slopeToWall(model({ materials: [hb] }), 'cantilever_retaining');
    expect(r.rows.filter((x) => x.status === 'block').map((x) => [x.id, x.note, x.goTo])).toEqual([
      ['retained-model', 'el muro usa Mohr-Coulomb', '/materials/0/name'],
      ['below-model', 'el muro usa Mohr-Coulomb', '/materials/0/name'],
    ]);
  });

  it('unidades imperiales bloquean', () => {
    const r = slopeToWall(model({ units: 'imperial' }), 'earth_thrust');
    expect(row(r, 'units')).toMatchObject({ status: 'block', goTo: '/units' });
  });

  it('los demás materiales del talud no se trasladan', () => {
    const three = model({
      materials: [sand, clay, { ...clay, id: 'rock', name: 'Roca' }],
      regions: [
        { material: 'sand', polygon: [[0, -3], [0, 6], [20, 6], [20, 0], [40, 0], [40, -3]] },
        { material: 'clay', polygon: [[0, -6], [0, -3], [40, -3], [40, -6]] },
        { material: 'rock', polygon: [[0, -10], [0, -6], [40, -6], [40, -10]] },
      ],
    });
    const r = slopeToWall(three, 'earth_thrust');
    // MB-E33.3: la fila nombra los materiales.
    expect(row(r, 'strata')).toMatchObject({ status: 'skip', slope: '2 materiales: «Limo» y «Roca»' });
  });
});

describe('slopeToWall · agua', () => {
  const horizontal: Point[] = [[0, 3], [40, 3]];

  it('en el voladizo y en el berlinés el agua bloquea con el mensaje del tipo', () => {
    const doc = model({ water: { piezometric_line: horizontal } });
    expect(row(slopeToWall(doc, 'cantilever_retaining'), 'water')).toMatchObject({
      status: 'block',
      note: 'el muro en voladizo no admite agua; si el agua es real, use la tablestaca, que sí la admite, y revise aparte lo que esta no traslada',
      goTo: '/water/piezometric_line',
    });
    expect(row(slopeToWall(doc, 'soldier_pile_lagging'), 'water')!.note).toContain('el muro berlinés anclado no admite agua');
    for (const kind of ['cantilever_retaining', 'soldier_pile_lagging', 'earth_thrust'] as const) expect(row(slopeToWall(doc, kind), 'water')!.note).not.toMatch(/quite el agua|quitar el agua/);
    expect(row(slopeToWall(doc, 'earth_thrust'), 'water')!.note).toContain('el empuje sísmico no admite agua');
  });

  it('en la tablestaca se convierte a la profundidad desde la coronación en la cara', () => {
    const doc = model({ water: { piezometric_line: horizontal, unit_weight: 10 }, materials: [{ ...sand, unit_weight_sat: 20 }] });
    const r = slopeToWall(doc, 'cantilever_sheet_pile');
    expect(r.blockers).toBe(0);
    expect(row(r, 'water')).toMatchObject({ status: 'convert' });
    expect(patchOf(r)).toMatchObject({ 'ground.water': { depth: 3, unit_weight: 10 }, 'ground.soil.unit_weight_sat': 20, 'wall.retained_height': 6 });
  });

  it('sin γ_sat en el material, la tablestaca con agua lo deja por completar', () => {
    const r = slopeToWall(model({ water: { piezometric_line: horizontal } }), 'cantilever_sheet_pile');
    expect(row(r, 'gsat-missing')).toMatchObject({ status: 'skip' });
    expect(patchOf(r)['ground.soil.unit_weight_sat']).toBeUndefined();
  });

  it('con la línea inclinada del lado retenido bloquea', () => {
    const doc = model({ water: { piezometric_line: [[0, 5], [20, 3], [40, 1]] } });
    expect(row(slopeToWall(doc, 'cantilever_sheet_pile'), 'water')).toMatchObject({ status: 'block', note: 'el muro exige un nivel freático horizontal del lado retenido' });
  });

  it('una línea que baja solo del lado de la excavación sí vale: el lado retenido es horizontal', () => {
    const doc = model({ water: { piezometric_line: [[0, 3], [20, 3], [40, 0]] } });
    const r = slopeToWall(doc, 'cantilever_sheet_pile');
    expect(r.blockers).toBe(0);
    expect(patchOf(r)['ground.water']).toEqual({ depth: 3 });
  });

  it('un nivel por debajo del pie del muro queda fuera de 0 a H y bloquea', () => {
    const doc = model({ water: { piezometric_line: [[0, -4], [40, -4]] } });
    expect(row(slopeToWall(doc, 'cantilever_sheet_pile'), 'water')!.status).toBe('block');
  });
});

describe('slopeToWall · sobrecarga', () => {
  it('una carga uniforme sobre toda la meseta alta se copia como sobrecarga', () => {
    const doc = model({ loads: [{ type: 'udl', x1: 0, x2: 20, q: 15 }] });
    const r = slopeToWall(doc, 'soldier_pile_lagging');
    expect(row(r, 'surcharge')).toMatchObject({ status: 'copy', slope: '15,0 kPa' });
    expect(patchOf(r)['ground.surcharge']).toBe(15);
    expect(patchOf(slopeToWall(doc, 'cantilever_retaining'))['ground.surcharge']).toBe(15);
  });

  it('una carga que sobrepasa la meseta (más allá de la cara) también cubre', () => {
    const doc = model({ loads: [{ type: 'udl', x1: -5, x2: 25, q: 10 }] });
    expect(patchOf(slopeToWall(doc, 'soldier_pile_lagging'))['ground.surcharge']).toBe(10);
  });

  it('una carga uniforme parcial no se traslada, con su motivo', () => {
    const doc = model({ loads: [{ type: 'udl', x1: 5, x2: 20, q: 15 }] });
    const r = slopeToWall(doc, 'soldier_pile_lagging');
    expect(r.blockers).toBe(0);
    expect(row(r, 'udl-partial')).toMatchObject({ status: 'skip', note: 'el muro admite solo sobrecarga uniforme en todo el terreno retenido' });
    expect(patchOf(r)['ground.surcharge']).toBeUndefined();
  });

  it('una carga lineal no se traslada', () => {
    const doc = model({ loads: [{ type: 'line', x: 10, p: 50, angle: 0 }] });
    const r = slopeToWall(doc, 'cantilever_retaining');
    expect(row(r, 'line-load')).toMatchObject({ status: 'skip' });
  });

  it('en los tipos sin sobrecarga (tablestaca, empuje sísmico) no se traslada', () => {
    const doc = model({ loads: [{ type: 'udl', x1: 0, x2: 20, q: 15 }] });
    expect(row(slopeToWall(doc, 'cantilever_sheet_pile'), 'surcharge')).toMatchObject({ status: 'skip' });
    expect(row(slopeToWall(doc, 'earth_thrust'), 'surcharge')).toMatchObject({ status: 'skip' });
  });
});

describe('slopeToWall · sismo y k_v', () => {
  const seismic = (kh: number, kv: number) => model({ analysis: { methods: ['bishop'], seismic: { kh, kv } } });

  it('k_v = 0,05 del talud (hacia abajo) es −0,05 en el muro (hacia arriba), con la regla en la fila', () => {
    for (const kind of ['cantilever_retaining', 'earth_thrust'] as const) {
      const r = slopeToWall(seismic(0.15, 0.05), kind);
      expect(patchOf(r)['seismic.kh']).toEqual([0.15]);
      expect(patchOf(r)['seismic.kv']).toBe(-0.05);
      expect(r.kvConverted).toBe(true);
      expect(row(r, 'kv')).toMatchObject({ status: 'convert' });
      expect(row(r, 'kv')!.note).toContain('talud: ↓ positivo hacia abajo → muro: ↑ positivo hacia arriba');
    }
  });

  it('k_v negativo del talud pasa a positivo', () => {
    expect(patchOf(slopeToWall(seismic(0.1, -0.02), 'earth_thrust'))['seismic.kv']).toBe(0.02);
  });

  it('con k_v = 0 no hay conversión y no sale −0', () => {
    const r = slopeToWall(seismic(0.2, 0), 'earth_thrust');
    expect(r.kvConverted).toBe(false);
    expect(Object.is(patchOf(r)['seismic.kv'], 0)).toBe(true);
  });

  it('el voladizo suma los métodos por omisión al sismo, sin contarlos como datos copiados', () => {
    const r = slopeToWall(seismic(0.15, 0.05), 'cantilever_retaining');
    expect(patchOf(r)['seismic.methods']).toEqual(['mononobe_okabe', 'seed_whitman']);
    // γ, φ′, c′ ×2 (6) + k_h = 7; H y k_v (convertido) no cuentan
    expect(r.copied).toBe(7);
  });

  it('en los tipos sin sismo no se traslada', () => {
    for (const kind of ['soldier_pile_lagging', 'cantilever_sheet_pile'] as const) {
      const r = slopeToWall(seismic(0.15, 0.05), kind);
      expect(row(r, 'seismic')).toMatchObject({ status: 'skip' });
      expect(r.kvConverted).toBe(false);
      expect(Object.keys(patchOf(r)).some((p) => p.startsWith('seismic'))).toBe(false);
    }
  });
});

describe('slopeToWall · lo que no se traslada', () => {
  it('una fila por clase presente: refuerzos por tipo, grieta, superficie y búsqueda', () => {
    const doc = model({
      reinforcements: [
        { id: 'a1', type: 'anchor' },
        { id: 'a2', type: 'anchor' },
        { id: 'p1', type: 'pile' },
      ] as unknown as ModelDoc['reinforcements'],
      analysis: {
        methods: ['bishop'],
        tension_crack: { depth: 1, water_fill: 0 },
        surface: { type: 'circle', xc: 10, yc: 10, r: 8 },
        search: { type: 'circular' } as unknown as NonNullable<ModelDoc['analysis']['search']>,
      },
    });
    const r = slopeToWall(doc, 'soldier_pile_lagging');
    const skipped = r.rows.filter((x) => x.status === 'skip').map((x) => [x.id, x.slope]);
    expect(skipped).toEqual([
      ['reinforcement-anchor', '2'],
      ['reinforcement-pile', '1'],
      ['crack', 'definida'],
      ['surface', 'círculo'],
      ['search', 'definida'],
    ]);
    expect(r.blockers).toBe(0);
  });
});

describe('bridgeSeed', () => {
  it('sin bloqueos lleva el tipo, los datos, el título del talud y los conteos', () => {
    const doc = model({ analysis: { methods: ['bishop'], seismic: { kh: 0.1, kv: 0.05 } } });
    const r = slopeToWall(doc, 'earth_thrust');
    const seed = bridgeSeed(doc, r)!;
    expect(seed.kind).toBe('earth_thrust');
    expect(seed.slopeTitle).toBe('Corte de 6 m');
    expect(seed.kvConverted).toBe(true);
    expect(seed.copied).toBe(r.copied);
    expect(seed.patches).toContainEqual({ path: 'seismic.kv', value: -0.05 });
  });

  it('los cuatro tipos dan un mapeo para el mismo talud, con rótulos de estado conocidos', () => {
    for (const kind of WALL_KINDS as readonly WallKind[]) {
      const r = slopeToWall(model(), kind);
      expect(r.kind).toBe(kind);
      for (const x of r.rows) expect(STATUS_LABELS[x.status]).toBeTruthy();
    }
  });
});

describe('slopeToWall · talud creado desde un muro (MB-E31.9)', () => {
  const rigid: Material = { id: 'muro-rigido', name: 'Muro (región rígida)', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 };
  const fromWall = model({
    materials: [sand, rigid],
    regions: [
      { material: 'sand', polygon: [[-20, -10], [-20, 6], [-0.5, 6], [-0.5, -10]] },
      { material: 'muro-rigido', polygon: [[-0.5, -2], [-0.5, 6], [0, 6], [0, -2]] },
      { material: 'sand', polygon: [[0, -10], [0, 0], [20, 0], [20, -10]] },
    ],
  });

  it('una región con el material «Muro (región rígida)» bloquea, para los cuatro tipos, y lleva a la región', () => {
    for (const kind of WALL_KINDS) {
      const r = slopeToWall(fromWall, kind);
      expect(r.blockers, kind).toBe(1);
      expect(r.rows).toHaveLength(1);
      expect(row(r, 'from-wall'), kind).toMatchObject({ status: 'block', note: 'Este talud se creó desde un muro: abra el muro original en lugar de crear otro.', goTo: '/regions/0/polygon/0' });
      expect(r.patches).toEqual([]);
      expect(bridgeSeed(fromWall, r)).toBeNull();
    }
  });

  it('se reconoce por las propiedades aunque el id y el nombre sean otros, y por el id y el nombre aunque las propiedades se hayan editado (MB-E33.1, el caso de la ida y vuelta)', () => {
    const withMaterial = (m: Material) => model({ ...fromWall, materials: [sand, m], regions: fromWall.regions.map((x) => ({ ...x, material: x.material === 'muro-rigido' ? m.id : x.material })) });
    expect(slopeToWall(withMaterial({ ...rigid, id: 'otro', name: 'Otro nombre' }), 'soldier_pile_lagging').blockers).toBe(1);
    expect(slopeToWall(withMaterial({ ...rigid, cohesion: 0, friction_angle: 45 }), 'soldier_pile_lagging').blockers).toBe(1);
    // Cambiar a la vez las propiedades y la identidad es modelar otro material: la garantía declarada (MB-E33.1).
    expect(row(slopeToWall(withMaterial({ ...rigid, id: 'otro', cohesion: 0, friction_angle: 45 }), 'soldier_pile_lagging'), 'from-wall')).toBeUndefined();
  });

  it('el origen de muro bloquea igual aunque el material se haya renombrado', () => {
    expect(slopeToWall(model(), 'cantilever_retaining', { fromWall: true }).rows.map((x) => x.id)).toEqual(['from-wall']);
    expect(slopeToWall(model(), 'cantilever_retaining').blockers).toBe(0);
  });
});

describe('slopeToWall · suelo bajo el fondo (MB-E31.9)', () => {
  const strata = (sandBottom: number) =>
    model({
      materials: [sand, clay],
      regions: [
        { material: 'sand', polygon: [[0, sandBottom], [0, 6], [20, 6], [20, 0], [40, 0], [40, sandBottom]] },
        { material: 'clay', polygon: [[0, -10], [0, sandBottom], [40, sandBottom], [40, -10]] },
      ],
    });

  it('un segundo estrato dentro de H bajo el fondo bloquea en el berlinés y en el voladizo, aunque no esté a 0,5 m', () => {
    for (const sandBottom of [-1, -3, -5.5]) {
      for (const kind of ['soldier_pile_lagging', 'cantilever_retaining'] as const) {
        const r = slopeToWall(strata(sandBottom), kind);
        expect(row(r, 'below-strata'), `${kind} ${sandBottom}`).toMatchObject({ status: 'block', note: 'el muro admite un solo estrato bajo el fondo', goTo: '/regions/1/material' });
      }
    }
  });

  it('con un solo estrato hasta H bajo el fondo no bloquea, y un estrato más abajo (a más de H) tampoco', () => {
    expect(row(slopeToWall(strata(-6.5), 'soldier_pile_lagging'), 'below-strata')).toBeUndefined();
    expect(slopeToWall(model(), 'cantilever_retaining').blockers).toBe(0);
  });
});

describe('slopeToWall · lo que no se traslada (MB-E31.9)', () => {
  const crack: ModelDoc = model({
    analysis: { methods: ['bishop'], seismic: { kh: 0.15, kv: 0.05 } },
    loads: [{ type: 'udl', id: 'q', x1: 0, x2: 8, q: 15 }],
  });

  it('el voladizo con sismo y carga parcial: copia el sismo y nombra la carga parcial y la altura', () => {
    const r = slopeToWall(crack, 'cantilever_retaining');
    expect(r.notCarried).toEqual(['carga parcial', 'la altura total (H = 6,00 m: escriba la altura del vástago y el espesor de la base)']);
    expect(bridgeSeed(crack, r)!.notCarried).toEqual(r.notCarried);
  });

  it('el berlinés no tiene sismo: lo nombra, con la carga parcial', () => {
    expect(slopeToWall(crack, 'soldier_pile_lagging').notCarried).toEqual(['carga parcial', 'sismo']);
  });

  it('la tablestaca: sismo y cargas; sin nada que perder, la lista queda vacía; con bloqueos, vacía', () => {
    expect(slopeToWall(crack, 'cantilever_sheet_pile').notCarried).toEqual(['cargas', 'sismo']);
    expect(slopeToWall(model(), 'soldier_pile_lagging').notCarried).toEqual([]);
    expect(slopeToWall(model({ units: 'imperial' }), 'earth_thrust').notCarried).toEqual([]);
  });
});
