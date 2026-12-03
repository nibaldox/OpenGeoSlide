import { describe, expect, it } from 'vitest';
import { validateLocal } from '../editor/state/validateLocal';
import { minimalVersion } from '../io/ogsJson';
import type { Point, Region, TensionReinforcement } from '../engine/types';
import { WALL_EXAMPLES } from '../wall/examples';
import {
  decompose,
  DIRECTION_TEXT,
  EARTH_THRUST_BLOCKED,
  RIGID_COHESION,
  RIGID_FRICTION,
  RIGID_NAME,
  wallTitleOf,
  wallToSlope,
  type WallToSlopeResult,
} from './wallToSlope';

const example = (file: string): Record<string, unknown> => JSON.parse(WALL_EXAMPLES.find((e) => e.file === file)!.text) as Record<string, unknown>;

/** Los datos de `ogs wall` que usa la regla, de los informes reales de los ejemplos (rutas verificadas con `ogs wall`). */
const FHWA_REPORT = {
  design: {
    embedment_adopted: 2.0,
    unbonded_length: [5.737210278641188, 4.5],
    bond_length: [9.0, 9.0],
    design_load: [436.09012570524084, 445.52724151906364],
    inclination: 15.0,
    spacing: 2.5,
  },
};
/** El informe de S2 (`ogs wall`): el barrido de k_h de 0 a 0,70 y k_h,lím = 0,6408; 0,65 y 0,70 salen «no_solution». */
const S2_REPORT = {
  seismic: {
    kh_limit: 0.6407830910003054,
    rows: Array.from({ length: 15 }, (_, i) => ({ kh: Math.round(i * 5) / 100, status: i <= 12 ? 'ok' : 'no_solution' })),
  },
};
const DAS_REPORT = { sheet_pile: { embedment_adopted: 5.402678764696016 } };

const fhwa = (): Record<string, unknown> => example('fhwa_ejemplo_1');
const craig = (): Record<string, unknown> => example('craig_ejemplo_6_4');
const s2 = (): Record<string, unknown> => example('sintetico_s2_muro');
const das = (): Record<string, unknown> => example('das_tablestaca');

const area = (poly: Point[]): number => {
  let a = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  });
  return Math.abs(a) / 2;
};
const box = (poly: Point[]): [number, number, number, number] => [Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[1]))];
const seedOf = (r: WallToSlopeResult) => {
  expect(r.blockers, r.rows.filter((x) => x.status === 'block').map((x) => `${x.id}: ${x.note}`).join(' | ')).toBe(0);
  return r.seed!;
};
const row = (r: WallToSlopeResult, id: string) => r.rows.find((x) => x.id === id);
const regionsOf = (r: WallToSlopeResult, material: string): Region[] => seedOf(r).model.regions.filter((x) => x.material === material);

describe('berlinés anclado (FHWA, ejemplo 1)', () => {
  const r = wallToSlope(fhwa(), FHWA_REPORT);
  const seed = seedOf(r);
  const model = seed.model;

  it('el talud nace con el id y el título del contrato, en SI y con la dirección hacia la excavación', () => {
    expect(model.meta.id).toBe('estabilidad-global');
    expect(model.meta.title).toBe('Estabilidad global de «FHWA-IF-99-015, apéndice A, ejemplo de diseño 1»');
    expect(model.meta.notes).toContain('«FHWA-IF-99-015, apéndice A, ejemplo de diseño 1»');
    expect(model.meta.notes).toContain('región rígida');
    expect(model.units).toBe('SI');
    expect(model.slope).toEqual({ direction: 'left_to_right' });
    expect(seed.wallTitle).toBe('FHWA-IF-99-015, apéndice A, ejemplo de diseño 1');
  });

  it('suelos: «Suelo retenido» sobre la cota 0 y «Suelo bajo el fondo» debajo, con los valores del documento', () => {
    const [ret, bel] = model.materials;
    expect(ret).toMatchObject({ id: 'suelo-retenido', name: 'Suelo retenido', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 33 });
    expect(bel).toMatchObject({ id: 'suelo-bajo-fondo', name: 'Suelo bajo el fondo', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 39 });
    expect(regionsOf(r, 'suelo-retenido').map((x) => box(x.polygon))).toEqual([[-30.6, 0, -0.6, 10]]);
    // El suelo de bajo el fondo es continuo bajo la cota 0 (la franja del berlinés llega solo hasta el fondo); nada de suelo sobre la cota 0 delante.
    expect(regionsOf(r, 'suelo-bajo-fondo').map((x) => box(x.polygon))).toEqual([
      [-30.6, -12, 20, 0], // sin la franja bajo el fondo (MB-E31.7): el suelo es continuo bajo el fondo
    ]);
  });

  it('muro (MB-E31.7): una franja del diámetro de la pila solo desde la coronación hasta el fondo, c′ = 5000 y φ′ = 45°; el pie es la punta de la pila', () => {
    const rigid = model.materials.find((m) => m.name === RIGID_NAME)!;
    expect(rigid).toMatchObject({ cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION, unit_weight: 18 });
    expect(RIGID_COHESION).toBe(5000);
    expect(RIGID_FRICTION).toBe(45);
    expect(regionsOf(r, rigid.id).map((x) => box(x.polygon))).toEqual([[-0.6, 0, 0, 10]]);
    expect(seed.origin.rigid.map(box)).toEqual([[-0.6, 0, 0, 10]]);
    expect(seed.origin.foot).toEqual([0, -2]);
    expect(model.materials.some((m) => m.id === 'muro-rigido-bajo-fondo')).toBe(false);
  });

  it('las pilas bajo el fondo no se cuentan: la fila lo dice y el origen declara la representación (el catálogo no da A_w)', () => {
    expect(row(r, 'piles')).toMatchObject({ status: 'skip', datum: 'Pilas del berlinés bajo el fondo', wall: 'Pilas de acero Ø 0,60 m cada 2,50 m · empotramiento D = 2,00 m' });
    expect(row(r, 'piles')!.note).toContain('Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS');
    expect(seed.origin.representation).toContain('franja rígida solo desde la coronación hasta el fondo');
    expect(seed.origin.representation).toContain('Las pilas bajo el fondo no se modelan (no se cuenta su resistencia)');
    expect(seed.origin.representation).toContain(DIRECTION_TEXT);
    expect(model.reinforcements!.every((x) => x.type === 'anchor')).toBe(true);
  });

  it('con γ distintos sobre y bajo el fondo la franja sigue siendo un solo tramo, con el γ del suelo retenido', () => {
    const doc = fhwa();
    (doc.ground as Record<string, Record<string, number>>).below_subgrade!.unit_weight = 20;
    const two = wallToSlope(doc, FHWA_REPORT);
    const m = seedOf(two).model;
    expect(m.materials.filter((x) => x.name.startsWith(RIGID_NAME)).map((x) => [x.id, x.unit_weight])).toEqual([['muro-rigido', 18]]);
    expect(regionsOf(two, 'muro-rigido').map((x) => box(x.polygon))).toEqual([[-0.6, 0, 0, 10]]);
  });

  it('anclajes: uno por fila, activos, con la cabeza en la cara y los largos y la carga del informe', () => {
    const anchors = model.reinforcements as TensionReinforcement[];
    expect(anchors.map((a) => a.id)).toEqual(['A1', 'A2']);
    const [a1, a2] = anchors;
    expect([a1!.x1, a1!.y1]).toEqual([0, 7.5]);
    expect([a2!.x1, a2!.y1]).toEqual([0, 3.75]);
    const th = (15 * Math.PI) / 180;
    expect(a1!.x2).toBeCloseTo(-(5.737210278641188 + 9) * Math.cos(th), 5);
    expect(a1!.y2).toBeCloseTo(7.5 - (5.737210278641188 + 9) * Math.sin(th), 5);
    expect(a2!.x2).toBeCloseTo(-(4.5 + 9) * Math.cos(th), 5);
    expect(a1).toMatchObject({ type: 'anchor', application: 'active', direction: 'axial', spacing: 2.5 });
    expect(a1!.tensile_capacity).toBeCloseTo(436.09012570524084, 5);
    expect(a1!.end1_capacity).toBeCloseTo(436.09012570524084, 5);
    expect(a2!.tensile_capacity).toBeCloseTo(445.52724151906364, 5);
    // El arrancamiento es «bond»: transferencia última / FS (100 / 2) sobre el bulbo del informe.
    expect(a1!.pullout).toEqual({ model: 'bond', strength: 50, bonded_length: 9 });
    expect(seed.origin.anchors.map((a) => a.id)).toEqual(['A1', 'A2']);
    expect(seed.origin.anchors[0]!.head).toEqual([0, 7.5]);
    expect(model.version).toBe('0.9'); // MB-E35.4: el rol del material rígido exige la 0.9 (antes, la 0.4 de los refuerzos)
  });

  it('sobrecarga: una udl desde el extremo izquierdo hasta la cara trasera de la franja', () => {
    expect(model.loads).toEqual([{ type: 'udl', id: 'sobrecarga', x1: -30.6, x2: -0.6, q: 11 }]);
  });

  it('extensión: 3H = 30 m y el anclaje más largo + 5 m (19,2 m) por detrás; 2H a la derecha; el pie − H hacia abajo (el berlinés conserva el dominio sin el empotramiento: MB-E32.7 solo cambia la tablestaca)', () => {
    const xs = model.regions.flatMap((x) => x.polygon.map((p) => p[0]));
    const ys = model.regions.flatMap((x) => x.polygon.map((p) => p[1]));
    expect(Math.min(...xs)).toBeCloseTo(-30.6, 9); // talón + 3H: la franja de 0,6 m + 30 m
    expect(Math.max(...xs)).toBe(20);
    expect(Math.min(...ys)).toBe(-12); // pie −2 − máx(H, 5) = −12
    expect(Math.max(...ys)).toBe(10);
  });

  it('búsqueda: circular con entrada detrás de la cara trasera + 0,5 m y salida desde la cara + 0,1 m; tres métodos y 50 dovelas', () => {
    const a = model.analysis;
    expect(a.methods).toEqual(['bishop', 'spencer', 'morgenstern_price']);
    expect(a.slices).toBe(50);
    expect(a.search).toMatchObject({ type: 'circular_entry_exit', entry: [-30.6, -1.1], exit: [0.1, 20], n_entry: 30, n_exit: 30, n_radius: 30 });
    expect(a.surface == null).toBe(true);
    expect(a.seismic == null).toBe(true);
    expect(model.water).toBeNull();
  });

  it('las regiones no se solapan, cubren el modelo sin huecos y el documento no tiene errores locales', () => {
    const total = model.regions.reduce((s, x) => s + area(x.polygon), 0);
    // Franja izquierda (30 m × 22) + franja (0,6 × 22) + derecha (20 × 12), de y = −12 hasta el terreno.
    expect(total).toBeCloseTo(30 * 22 + 0.6 * 22 + 20 * 12, 6);
    expect(validateLocal(model).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('la versión del documento es la mínima que sus campos exigen', () => {
    expect(model.version).toBe(minimalVersion(model));
  });

  it('la tabla: sin bloqueos, con las filas del contrato y lo que no se traslada', () => {
    expect(r.blockers).toBe(0);
    const by = (s: string) => r.rows.filter((x) => x.status === s).map((x) => x.id);
    expect(by('block')).toEqual([]);
    expect(row(r, 'anchor-A1')).toMatchObject({ status: 'convert' });
    expect(row(r, 'body')!.slope).toContain('Franja rígida «Muro (región rígida)» de 0,60 m, de y = 0,00 a y = 10,00 m');
    // MB-E31.7 (P3-RI): la fila «Pilas y entablado» dice lo que se cuenta bajo el fondo, sin «las pilas se representan aparte».
    expect(row(r, 'body')!.datum).toBe('Pilas y entablado');
    expect(row(r, 'body')!.note).toContain('llega solo hasta el fondo. Las pilas bajo el fondo no se modelan (no se cuenta su resistencia)');
    expect(row(r, 'body')!.note).not.toContain('se representan aparte');
    expect(row(r, 'surcharge')).toMatchObject({ status: 'convert' });
    expect(row(r, 'water')).toMatchObject({ status: 'copy', wall: 'Sin agua' });
    const skipped = r.rows.filter((x) => x.status === 'skip').map((x) => x.datum);
    expect(skipped).toEqual(['Pilas del berlinés bajo el fondo', 'Momentos y perfil de la pila', 'Pretensado de los anclajes', 'Deflexión del muro', 'Interfaz muro–suelo']);
    for (const x of r.rows.filter((y) => y.status === 'skip' || y.status === 'convert')) expect(x.note, x.id).toBeTruthy();
  });
});

describe('muro en voladizo (Craig, ejemplo 6.4)', () => {
  const r = wallToSlope(craig(), {});
  const seed = seedOf(r);
  const model = seed.model;

  it('vástago y losa son polígonos rígidos con el γ del hormigón del documento (23,5)', () => {
    const rigid = model.materials.find((m) => m.name === RIGID_NAME)!;
    expect(rigid.unit_weight).toBe(23.5);
    expect(regionsOf(r, rigid.id).map((x) => box(x.polygon))).toEqual([
      [-2.05, 0, 0.95, 0.4], // losa: talón 1,75 + vástago 0,3 detrás de la cara, puntera 0,95 delante
      [-0.3, 0.4, 0, 5.4], // vástago de 5 m sobre la losa
    ]);
    expect(seed.origin.rigid.map(box)).toEqual([[-2.05, 0, 0.95, 0.4], [-0.3, 0.4, 0, 5.4]]);
    expect(seed.origin.foot).toEqual([0.95, 0]); // la esquina delantera de la base
  });

  it('suelos: el relleno retenido sobre la cota 0 y bajo la losa; la losa sobre el fondo con recubrimiento 0', () => {
    expect(regionsOf(r, 'suelo-retenido').map((x) => box(x.polygon))).toEqual([
      [-18.25, 0, -2.05, 5.4],
      [-2.05, 0.4, -0.3, 5.4], // el relleno sobre el talón
    ]);
    expect(regionsOf(r, 'suelo-bajo-fondo').map((x) => box(x.polygon))).toEqual([[-18.25, -5.4, 10.8, 0]]);
    expect(model.materials[0]).toMatchObject({ unit_weight: 17, friction_angle: 36, cohesion: 0 });
  });

  it('sobrecarga hasta el talón (la cara trasera del muro en el voladizo) y búsqueda sin sismo ni agua', () => {
    expect(model.loads).toEqual([{ type: 'udl', id: 'sobrecarga', x1: -18.25, x2: -2.05, q: 10 }]);
    expect(model.analysis.seismic == null).toBe(true);
    expect(model.water).toBeNull();
    expect(model.reinforcements).toBeUndefined();
    expect(model.version).toBe('0.9'); // MB-E35.4: el rol del material rígido exige la 0.9 (antes, la 0.3)
    expect(model.analysis.search).toMatchObject({ entry: [-18.25, -2.05], exit: [1.05, 10.8] });
    expect(row(r, 'seismic')).toMatchObject({ wall: 'Sin sismo en el muro', slope: 'Talud estático' });
  });

  it('extensión: talón + 3H atrás (18,25 m), 2H a la derecha (10,8 m) y el pie − H hacia abajo', () => {
    const xs = model.regions.flatMap((x) => x.polygon.map((p) => p[0]));
    const ys = model.regions.flatMap((x) => x.polygon.map((p) => p[1]));
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([-18.25, 10.8, -5.4, 5.4]);
  });

  it('sin γ del hormigón en el documento se toman 24 kN/m³ y la fila lo dice', () => {
    const doc = craig();
    delete (doc.wall as Record<string, unknown>).unit_weight;
    const d = wallToSlope(doc, {});
    expect(seedOf(d).model.materials.find((m) => m.name === RIGID_NAME)!.unit_weight).toBe(24);
    expect(row(d, 'body')!.note).toContain('24 kN/m³');
  });

  it('las regiones no se solapan, cubren el modelo y el documento no tiene errores locales', () => {
    const total = model.regions.reduce((s, x) => s + area(x.polygon), 0);
    // Todo bajo la cota 0 (29,05 × 5,4) + relleno (16,2 × 5,4) + relleno sobre el talón (1,75 × 5) + losa (3 × 0,4) + vástago (0,3 × 5).
    expect(total).toBeCloseTo(29.05 * 5.4 + 16.2 * 5.4 + 1.75 * 5 + 3 * 0.4 + 0.3 * 5, 6);
    expect(validateLocal(model).filter((i) => i.severity === 'error')).toEqual([]);
    expect(model.version).toBe(minimalVersion(model));
  });

  it('lo que no se traslada: vuelco, deslizamiento de la base, capacidad de soporte e interfaz muro–suelo', () => {
    expect(r.rows.filter((x) => x.status === 'skip').map((x) => x.datum)).toEqual(['Vuelco', 'Deslizamiento de la base', 'Capacidad de soporte', 'Interfaz muro–suelo (δ)']);
  });
});

describe('voladizo con llave, recubrimiento, cimentación con cohesión y sismo (S2)', () => {
  const r = wallToSlope(s2(), {});
  const seed = seedOf(r);
  const model = seed.model;

  it('la losa baja a −recubrimiento, la llave cuelga de la base a «offset» del borde de la puntera y el vástago sube hasta la coronación', () => {
    const rigid = model.materials.find((m) => m.name === RIGID_NAME)!;
    expect(rigid.unit_weight).toBe(24);
    const boxes = regionsOf(r, rigid.id).map((x) => box(x.polygon));
    expect(boxes).toContainEqual([-2, -0.5, 0.8, 0]); // losa: 1,6 + 0,4 de talón, 0,8 de puntera
    expect(boxes).toContainEqual([-0.4, 0, 0, 3.6]); // vástago
    expect(boxes).toContainEqual([-0.4, -0.9, 0, -0.5]); // llave: borde delantero a 0,8 de la puntera, ancho 0,4, 0,4 de profundidad
    expect(boxes).toHaveLength(3);
    expect(seed.origin.foot).toEqual([0, -0.9]); // la esquina delantera de la llave
  });

  it('la cimentación lleva su cohesión (8 kPa) y el relleno, el suyo (0)', () => {
    expect(model.materials[0]).toMatchObject({ unit_weight: 19, friction_angle: 34, cohesion: 0 });
    expect(model.materials[1]).toMatchObject({ unit_weight: 19.5, friction_angle: 30, cohesion: 8 });
  });

  it('sismo (MB-E31.1): por omisión k_h es el mayor con solución (0,60, no el 0,70 del barrido) y k_v se invierte (↑ del muro → ↓ del talud)', () => {
    const r2 = wallToSlope(s2(), S2_REPORT);
    expect(seedOf(r2).model.analysis.seismic).toEqual({ kh: 0.6, kv: -0.05 });
    expect(seedOf(r2).origin.seismic).toEqual({ kh: 0.6, kv: -0.05 });
    expect(r2.kh).toMatchObject({ selected: 0.6, isDefault: true, excluded: [0.65, 0.7] });
    expect(r2.kh!.options).toEqual([0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6]);
    expect(row(r2, 'kh')).toMatchObject({ status: 'convert', slope: 'k_h = 0,600' });
    expect(row(r2, 'kh')!.note).toContain('el mayor con solución, que es el conservador');
    expect(row(r2, 'kh')!.note).not.toContain('«k_h'); // un «_» entre comillas no se pinta como subíndice
    expect(row(r2, 'kh')!.note).toContain('no se ofrecen k_h = 0,650, 0,700: sin solución en el muro (k_h,lím = 0,641)');
    expect(row(r2, 'kv')).toMatchObject({ status: 'convert', wall: '0,050', slope: '−0,050' });
    expect(row(r2, 'kv')!.note).toContain('k_v del talud = −k_v del muro');
  });

  it('sismo: el valor elegido gobierna el talud y el origen; un valor sin solución no se acepta y el estático no lleva sismo', () => {
    const pick = wallToSlope(s2(), S2_REPORT, { kh: 0.15 });
    expect(seedOf(pick).model.analysis.seismic).toEqual({ kh: 0.15, kv: -0.05 });
    expect(seedOf(pick).origin.seismic).toEqual({ kh: 0.15, kv: -0.05 });
    expect(pick.kh).toMatchObject({ selected: 0.15, isDefault: false });
    expect(row(pick, 'kh')!.note).toContain('el valor que eligió');
    for (const bad of [0.7, 0.65, 0.33]) expect(seedOf(wallToSlope(s2(), S2_REPORT, { kh: bad })).model.analysis.seismic).toEqual({ kh: 0.6, kv: -0.05 });
    const still = wallToSlope(s2(), S2_REPORT, { kh: 0 });
    expect(seedOf(still).model.analysis.seismic == null).toBe(true);
    expect(seedOf(still).origin.seismic).toBeNull();
    expect(row(still, 'kh')).toMatchObject({ slope: 'Estático (k_h = 0)' });
    expect(row(still, 'kh')!.note).toContain('el caso estático que eligió en el selector de k_h');
    expect(row(still, 'kh')!.note).not.toContain('ningún valor del muro tiene solución');
    expect(row(still, 'kv')).toBeUndefined();
  });

  it('sismo: con k_h,lím y sin filas se usa la lista del documento (MB-E32.5), sin k_v no hay fila de k_v y k_h = 0 deja el talud estático', () => {
    const doc = s2();
    const seismic = doc.seismic as Record<string, unknown>;
    seismic.kv = 0;
    seismic.kh = [0.1, 0.25, 0.15];
    const limitOnly = { seismic: { kh_limit: 0.64 } };
    const d = wallToSlope(doc, limitOnly);
    expect(seedOf(d).model.analysis.seismic).toEqual({ kh: 0.25, kv: 0 });
    expect(row(d, 'kv')).toBeUndefined();
    seismic.kh = [0];
    const zero = wallToSlope(doc, limitOnly);
    expect(seedOf(zero).model.analysis.seismic == null).toBe(true);
    expect(zero.kh).toBeNull();
    expect(row(zero, 'seismic')).toMatchObject({ wall: 'Sin sismo en el muro' });
  });

  it('sismo: sin ningún valor con solución la revisión es estática y la fila nombra los excluidos', () => {
    const doc = s2();
    (doc.seismic as Record<string, unknown>).kh = [0.7, 0.8];
    const r = wallToSlope(doc, { seismic: { kh_limit: 0.64, rows: [{ kh: 0.7, status: 'no_solution' }, { kh: 0.8, status: 'no_solution' }] } });
    expect(seedOf(r).model.analysis.seismic == null).toBe(true);
    expect(r.kh).toMatchObject({ options: [], excluded: [0.7, 0.8], selected: 0 });
    expect(row(r, 'kh')!.note).toContain('ningún valor del muro tiene solución');
  });

  it('el origen de los muros sin sismo no trae «seismic»', () => {
    expect('seismic' in seedOf(wallToSlope(fhwa(), FHWA_REPORT)).origin).toBe(false);
  });

  it('las regiones no se solapan y el documento no tiene errores locales', () => {
    expect(validateLocal(model).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('un recubrimiento mayor que la losa deja el talón por debajo de la cota 0 sin romper las regiones', () => {
    const doc = s2();
    (doc.ground as Record<string, unknown>).front_cover = 1.2;
    const d = wallToSlope(doc, {});
    const m = seedOf(d).model;
    expect(validateLocal(m).filter((i) => i.severity === 'error')).toEqual([]);
    expect(seedOf(d).origin.rigid.map(box)).toContainEqual([-2, -1.2, 0.8, -0.7]);
  });
});

describe('tablestaca en voladizo (Das)', () => {
  const r = wallToSlope(das(), DAS_REPORT);
  const seed = seedOf(r);
  const model = seed.model;

  it('una franja de 0,3 m hasta el pie con el empotramiento adoptado del informe y γ del suelo (con γ_sat bajo el agua)', () => {
    const rigid = model.materials.find((m) => m.name === RIGID_NAME)!;
    expect(rigid).toMatchObject({ unit_weight: 15.9, unit_weight_sat: 19.33, cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION });
    expect(regionsOf(r, rigid.id).map((x) => box(x.polygon))).toEqual([[-0.3, -5.402679, 0, 5]]);
    expect(seed.origin.foot).toEqual([0, -5.402679]);
  });

  it('agua (MB-E31.8): el mismo nivel a ambos lados, la hipótesis del muro; delante queda agua embalsada sobre el fondo', () => {
    expect(model.water).toEqual({ unit_weight: 9.81, piezometric_line: [[-31.208037, 3], [20.805358, 3]] });
    expect(model.materials[0]).toMatchObject({ unit_weight: 15.9, unit_weight_sat: 19.33 });
    expect(model.materials[1]).toMatchObject({ unit_weight: 15.9, unit_weight_sat: 19.33 });
    expect(row(r, 'water')).toMatchObject({ status: 'convert', wall: 'Agua · profundidad = 2,00 m' });
    expect(row(r, 'water')!.slope).toContain('a ambos lados del muro');
    expect(row(r, 'water')!.note).toContain('el mismo nivel a ambos lados');
    expect(row(r, 'water')!.note).toContain('agua embalsada');
    expect(row(r, 'water')!.note).not.toContain('no quede agua libre');
  });

  it('agua bajo el fondo del terreno delante: la fila no promete agua embalsada', () => {
    const doc = das();
    (doc.ground as Record<string, Record<string, number>>).water!.depth = 5;
    const dry = wallToSlope(doc, DAS_REPORT);
    expect(seedOf(dry).model.water!.piezometric_line).toEqual([[-31.208037, 0], [20.805358, 0]]);
    expect(row(dry, 'water')!.note).not.toContain('embalsada');
  });

  it('sin sobrecarga ni sismo: ni udl ni seismic; la búsqueda entra detrás de la franja + 0,5 m', () => {
    expect(model.loads).toEqual([]);
    expect(model.analysis.seismic == null).toBe(true);
    expect(model.analysis.search).toMatchObject({ entry: [-31.208037, -0.8], exit: [0.1, 20.805358] });
  });

  it('sin agua, el documento no trae piezométrica ni γ_sat', () => {
    const doc = das();
    (doc.ground as Record<string, unknown>).water = 'none';
    const d = wallToSlope(doc, DAS_REPORT);
    expect(seedOf(d).model.water).toBeNull();
    expect(seedOf(d).model.materials.every((m) => m.unit_weight_sat == null)).toBe(true);
  });

  it('el documento no tiene errores locales', () => {
    expect(validateLocal(model).filter((i) => i.severity === 'error')).toEqual([]);
    expect(r.rows.filter((x) => x.status === 'skip').map((x) => x.datum)).toEqual(['Momento máximo y perfil de la tablestaca', 'Deflexión del muro', 'Interfaz muro–suelo']);
  });
});

describe('bloqueos', () => {
  it('unidades que no son SI', () => {
    const doc = fhwa();
    doc.units = 'imperial';
    const r = wallToSlope(doc, FHWA_REPORT);
    expect(r.seed).toBeNull();
    expect(row(r, 'units')).toMatchObject({ status: 'block', wall: 'imperial' });
  });

  it('un informe sin la ruta del empotramiento: nombra la ruta', () => {
    const r = wallToSlope(fhwa(), { design: { ...FHWA_REPORT.design, embedment_adopted: undefined } });
    expect(r.seed).toBeNull();
    expect(row(r, 'embedment')).toMatchObject({ status: 'block' });
    expect(row(r, 'embedment')!.note).toContain('design.embedment_adopted');
    const d = wallToSlope(das(), {});
    expect(row(d, 'embedment')!.note).toContain('sheet_pile.embedment_adopted');
  });

  it('un informe sin los largos o las cargas de los anclajes: nombra cada ruta que falta', () => {
    const r = wallToSlope(fhwa(), { design: { embedment_adopted: 2 } });
    expect(r.seed).toBeNull();
    const notes = r.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ');
    expect(notes).toContain('design.unbonded_length');
    expect(notes).toContain('design.bond_length');
    expect(notes).toContain('design.design_load');
  });

  it('un largo por fila que no cuadra con las filas del documento', () => {
    const r = wallToSlope(fhwa(), { design: { ...FHWA_REPORT.design, bond_length: [9] } });
    expect(r.seed).toBeNull();
    expect(row(r, 'anchor-rows')).toMatchObject({ status: 'block' });
  });

  it('k_h de 1 o más no se ofrece (el talud admite k_h menor que 1) y no bloquea: queda el resto de la lista', () => {
    const doc = s2();
    (doc.seismic as Record<string, unknown>).kh = [0.5, 1.2];
    const r = wallToSlope(doc, { seismic: { rows: [{ kh: 0.5, status: 'ok' }, { kh: 1.2, status: 'ok' }] } });
    expect(r.kh).toMatchObject({ options: [0.5], excluded: [1.2], selected: 0.5 });
    expect(r.seed).not.toBeNull();
    expect(r.rows.some((x) => x.id === 'kh' && x.status === 'block')).toBe(false);
  });

  it('anclajes (MB-E31.8): un bulbo que pasa el máximo del documento bloquea, con «Ir al campo» al máximo', () => {
    const doc = fhwa();
    expect((doc.anchors as { bond: { max_length: number } }).bond.max_length).toBe(12);
    const ok = wallToSlope(doc, FHWA_REPORT);
    expect(ok.rows.some((x) => x.id.endsWith('-limit'))).toBe(false);
    const over = wallToSlope(doc, { design: { ...FHWA_REPORT.design, bond_length: [9, 16.5] } });
    expect(over.seed).toBeNull();
    expect(row(over, 'anchor-A2-limit')).toMatchObject({ status: 'block', wall: 'Bulbo 16,50 m · máximo 12,00 m', goTo: 'anchors.bond.max_length' });
    expect(row(over, 'anchor-A1-limit')).toBeUndefined();
    // H = 10 000: el bulbo se dispara y bloquea igual (RMA-B-07).
    const huge = wallToSlope(doc, { design: { ...FHWA_REPORT.design, bond_length: [9, 1e6], design_load: [436, 6.4e8] } });
    expect(huge.seed).toBeNull();
  });

  it('el empuje sísmico no define un muro: no hay revisión', () => {
    const doc = { format: 'opengeoslide-wall', version: '0.2', units: 'SI', wall: { type: 'earth_thrust', height: 5 } };
    const r = wallToSlope(doc, {});
    expect(r.seed).toBeNull();
    expect(row(r, 'kind')!.note).toBe(EARTH_THRUST_BLOCKED);
    expect(EARTH_THRUST_BLOCKED).toBe('El empuje sísmico no define un muro: no hay estabilidad global que revisar');
  });

  it('un documento sin tipo de muro', () => {
    const r = wallToSlope({}, {});
    expect(r.seed).toBeNull();
    expect(r.blockers).toBe(1);
  });

  it('con un bloqueo la tabla sigue mostrando lo demás', () => {
    const doc = fhwa();
    doc.units = 'imperial';
    const r = wallToSlope(doc, FHWA_REPORT);
    expect(r.rows.some((x) => x.id === 'body')).toBe(true);
    expect(r.rows[0]!.status).toBe('block');
  });
});

describe('textos y utilidades', () => {
  it('el título del muro: su título, su id o «sin título»', () => {
    expect(wallTitleOf({ meta: { title: ' X ', id: 'a' } })).toBe('X');
    expect(wallTitleOf({ meta: { id: 'a' } })).toBe('a');
    expect(wallTitleOf({})).toBe('sin título');
  });

  it('el texto visible de la tabla no deja «_» fuera de los símbolos (k_h, k_v, γ_sat) ni de las comillas', () => {
    const all = [wallToSlope(fhwa(), FHWA_REPORT), wallToSlope(craig(), {}), wallToSlope(s2(), {}), wallToSlope(das(), DAS_REPORT)];
    const symbol = /^[A-Za-zα-ωΑ-Ω]_[a-z]+$/;
    for (const r of all) {
      for (const x of r.rows) {
        for (const text of [x.datum, x.wall, x.slope, x.note ?? '']) {
          for (const part of text.split(/«[^»]*»/)) {
            for (const word of part.split(/[\s(),;:·=]+/)) if (word.includes('_')) expect(word.replace(/^[−-]/, ''), `${x.id}: ${text}`).toMatch(symbol);
          }
        }
      }
    }
  });
});

describe('decompose', () => {
  it('funde las celdas vecinas del mismo material y deja la franja como un solo polígono', () => {
    const regions = decompose([{ id: 'strip', x0: -0.6, x1: 0, y0: -2, y1: 10, material: 'rigid' }], -30, 20, -12, 10);
    expect(regions.map((x) => [x.material, box(x.polygon)])).toEqual([
      ['below', [-30, -12, -0.6, 0]],
      ['retained', [-30, 0, -0.6, 10]],
      ['below', [-0.6, -12, 0, -2]],
      ['rigid', [-0.6, -2, 0, 10]],
      ['below', [0, -12, 20, 0]],
    ]);
  });
});
