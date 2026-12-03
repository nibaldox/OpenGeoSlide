import { describe, expect, it } from 'vitest';
import type { AnalysisReport, Circle, MethodKind, MethodReport, Point } from '../engine/types';
import {
  APART_TEXT,
  BLOCKED_NO_ORIGIN_TEXT,
  BLOCKED_TEXT,
  buildWallReview,
  CHANGED_TEXT,
  CIRCULAR_NOTE,
  embeddedText,
  ENGINE_FLAGGED_TEXT,
  FS_REQUIRED_TEXT,
  fhwaLine,
  footMeasure,
  GEO5_NON_CIRCULAR_MEASURED,
  GEO5_NON_CIRCULAR_MP_MEASURED,
  type IdentifiedOrigin,
  INVALID_FS_TEXT,
  isRigidMaterial,
  lowestRigid,
  MODIFIED_MODEL_TEXT,
  NO_ORIGIN_TEXT,
  NON_CIRCULAR_FIXED_TEXT,
  NON_CIRCULAR_FLAG_CODES,
  NOT_A_DESIGN_TEXT,
  originSignature,
  parseWallState,
  percentText,
  PILES_TEXT,
  plainSymbols,
  PUBLISHED_EXAMPLES,
  publishedExampleOf,
  reviewSection,
  reviewText,
  reviewWall,
  RIGID_MATERIAL_ID,
  searchMinima,
  signedDepth,
  STALE_TEXT,
  startWallState,
  underFootText,
  unionBottomAt,
  VALIDATION_TEXT,
  wallChanged,
  wallInputsKey,
  type ReviewContext,
  type SignedDoc,
} from './wallReview';
import { WALL_EXAMPLES } from '../wall/examples';
import { RIGID_IDS } from './rows';
import { RIGID_NAME, type WallOrigin } from './wallToSlope';

const strip = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Los materiales del talud que crea el puente: el suelo (0) y la región rígida (1). */
const MATERIALS = [
  { id: 'suelo-retenido', name: 'Suelo retenido' },
  { id: 'muro-rigido', name: RIGID_NAME },
];
const RIGID = 1;
const comma2 = (n: number): string => n.toFixed(2).replace('.', ',');
const ctx = (over: Partial<ReviewContext> = {}): ReviewContext => ({ materials: MATERIALS, current: true, changed: false, ...over });

/** Una franja rígida de 0,6 m con el pie en (0; −2), como el berlinés de FHWA (X7a: el pie es la esquina delantera). */
const BERLIN: WallOrigin = { regions: '[]', rigid: [strip(-0.6, -2, 0, 10)], foot: [0, -2], anchors: [] };

/** Un círculo con la rama inferior dada: dovelas de x = −10 a 10 (el tramo que el motor informa), todas en el suelo salvo `material`. */
function circleResult(method: MethodKind, c: Circle, over: Partial<MethodReport> = {}, span: [number, number] = [-10, 10], material = 0): MethodReport {
  return {
    method,
    fos: 2,
    status: 'converged',
    iterations: 5,
    lambda: null,
    surface: c,
    slices: [{ x_left: span[0], x_right: span[1], material } as MethodReport['slices'][number]],
    search: null,
    warnings: [],
    ...over,
  };
}
const polyResult = (method: MethodKind, points: Point[], over: Partial<MethodReport> = {}, material = 0): MethodReport => ({
  ...circleResult(method, { xc: 0, yc: 0, r: 1 }, over, [points[0]![0], points[points.length - 1]![0]], material),
  surface: { points },
});
const report = (...results: MethodReport[]): AnalysisReport => ({ engine: 'ogs-core test', results });

/** Círculo de centro (3; 11,5) cuya rama inferior pasa por y = `yBack` en la esquina trasera de la base de la franja (−0,6). */
function arcThroughBack(yBack: number): Circle {
  const xc = 3;
  const yc = 11.5;
  return { xc, yc, r: Math.hypot(-0.6 - xc, yBack - yc) };
}

// Un documento sin `role`: el criterio heredado (el predicado en dos modos se prueba en `rigidMaterial.roles.test.ts`, MB-E35.3).
const isRigid = (m: { id: string; name?: string }): boolean => isRigidMaterial(m, 'SI', [m]);

describe('el material del muro se reconoce con el criterio único de rigidMaterial.ts (MB-E33.1, que cambia MB-E32.1)', () => {
  // El criterio completo (propiedades del puente, o id y nombre) se prueba en rigidMaterial.test.ts y con el motor en rigidMaterial.engine.test.ts.
  it('RIGID_MATERIAL_ID es el id que crea el puente; el material del puente es el muro, y solo el id reservado, sin su nombre ni sus propiedades, no', () => {
    expect(RIGID_MATERIAL_ID).toBe('muro-rigido');
    expect(RIGID_IDS).toContain(RIGID_MATERIAL_ID);
    expect(isRigid({ id: 'muro-rigido', name: RIGID_NAME })).toBe(true);
    expect(isRigid({ id: 'muro-rigido' })).toBe(false);
    expect(isRigid({ id: 'muro-rigido', name: 'otro nombre' })).toBe(false);
  });

  it('un id que solo empieza igual, o el nombre del muro con otro id, no es el material del muro', () => {
    expect(isRigid({ id: 'muro-rigido-2' })).toBe(false);
    expect(isRigid({ id: 'muro-rigido-bajo-fondo', name: `${RIGID_NAME}, bajo el fondo` })).toBe(false);
    expect(isRigid({ id: 'otro', name: RIGID_NAME })).toBe(false);
  });
});

describe('unionBottomAt y signedDepth: la unión de los polígonos rígidos, con signo (MB-E31.4)', () => {
  // El voladizo del puente: losa, vástago y llave. Las juntas internas no son borde.
  const slab = strip(-2.4, -0.8, 1, -0.3);
  const stem = strip(-0.4, -0.3, 0, 3.3);
  const key = strip(0.3, -1.4, 0.7, -0.8);
  const L = [slab, stem, key];

  it('la cota más baja del tramo continuo que contiene el pie, sin tomar una junta por borde', () => {
    expect(unionBottomAt(L, 0.5, -1.4)).toBeCloseTo(-1.4, 12); // llave + losa fundidas: el fondo es el de la llave
    expect(unionBottomAt(L, 0.7, -1.4)).toBeCloseTo(-1.4, 12); // sobre el borde trasero de la llave
    expect(unionBottomAt(L, -0.2, 3.3)).toBeCloseTo(-0.8, 12); // vástago + losa: el fondo es el de la losa
    expect(unionBottomAt(L, 5, -1.4)).toBeNull();
  });

  it('A-02: una superficie que corta la losa a media altura sale con distancia NEGATIVA, no recortada a 0', () => {
    // La polilínea de la revisión: [[-4, 3,3], [-0,4, -0,296], [1,0, -0,296], [1,3, 0]].
    const y = (x: number): number => (x < -0.4 ? 3.3 + ((x + 4) * (-0.296 - 3.3)) / 3.6 : x < 1 ? -0.296 : -0.296 + ((x - 1) * 0.296) / 0.3);
    const d = signedDepth({ x0: -4, x1: 1.3, y }, L, [0.7, -1.4]);
    expect(d).not.toBeNull();
    expect(d!).toBeCloseTo(-1.4 - -0.296, 9); // −1,104: la superficie pasa 1,1 m por encima del fondo de la llave
    expect(d!).toBeLessThan(0);
  });

  it('bajo el fondo es positiva; sin llegar a la vertical del pie es nula', () => {
    expect(signedDepth({ x0: -5, x1: 5, y: () => -3 }, [strip(-0.6, -2, 0, 10)], [0, -2])).toBeCloseTo(1, 12);
    expect(signedDepth({ x0: -5, x1: -1, y: () => -3 }, [strip(-0.6, -2, 0, 10)], [0, -2])).toBeNull();
  });
});

describe('reviewWall: cruzar y pasar bajo el pie (MB-E31.4)', () => {
  it('pasa bajo el pie: sin bloqueo, con la distancia con signo del fondo del muro a la superficie', () => {
    const c = arcThroughBack(-2.2); // bajo la base en toda la franja
    const r = reviewWall(BERLIN, report(circleResult('bishop', c)), ctx())!;
    expect(r.status).toBe('under');
    expect(r.crossing).toEqual([]);
    const expected = -2 - (c.yc - Math.sqrt(c.r ** 2 - (0 - c.xc) ** 2));
    expect(r.depth).toBeCloseTo(expected, 9);
    expect(r.depth!).toBeGreaterThan(0.1);
    expect(underFootText(r.depth!)).toMatch(/^La superficie crítica pasa bajo el pie del muro \(a \d,\d\d m\)\.$/);
  });

  it('A-04: una dovela con la base en el material rígido bloquea, aunque la superficie solo entre unos milímetros', () => {
    // 8 mm dentro de la franja: con c′ = 5000 kPa el FS sube de 2,162 a 4,123 (Das). Sin tolerancia geométrica: lo dice el material.
    const c = arcThroughBack(-1.992);
    const r = reviewWall(BERLIN, report(circleResult('bishop', c, {}, [-10, 10], RIGID)), ctx())!;
    expect(r.status).toBe('blocked');
    expect(r.crossing).toEqual(['bishop']);
  });

  it('sin dovelas en el rígido, rozar la esquina no bloquea (no hay tolerancia ni margen)', () => {
    const r = reviewWall(BERLIN, report(circleResult('bishop', arcThroughBack(-1.995))), ctx())!;
    expect(r.status).toBe('under');
    expect(r.crossing).toEqual([]);
  });

  it('cruza el muro de lado a lado: bloquea (distancia negativa) aunque ninguna dovela venga marcada', () => {
    const r = reviewWall(BERLIN, report(circleResult('bishop', { xc: 3, yc: 11.5, r: 12.5 })), ctx())!;
    expect(r.status).toBe('blocked');
    expect(r.depth!).toBeLessThan(0);
  });

  it('bloquea si cualquier método cruza, aunque el de menor FS pase bajo el pie', () => {
    const under = circleResult('bishop', arcThroughBack(-2.2), { fos: 1.9 });
    const cross = circleResult('spencer', arcThroughBack(-2.2), { fos: 2.1 }, [-10, 10], RIGID);
    const r = reviewWall(BERLIN, report(under, cross), ctx())!;
    expect(r.status).toBe('blocked');
    expect(r.crossing).toEqual(['spencer']);
    expect(r.methods).toEqual(['bishop', 'spencer']);
  });

  it('la distancia al pie es la de la superficie del método con el menor FS', () => {
    const deep = circleResult('bishop', arcThroughBack(-2.6), { fos: 2.2 });
    const shallow = circleResult('spencer', arcThroughBack(-2.1), { fos: 1.8 });
    const r = reviewWall(BERLIN, report(deep, shallow), ctx())!;
    const c = shallow.surface as Circle;
    expect(r.depth).toBeCloseTo(-2 - (c.yc - Math.sqrt(c.r ** 2 - c.xc ** 2)), 9);
  });

  it('una polilínea se revisa igual: pasa bajo el pie, o cruza por el material o por la distancia', () => {
    const poly = (y: number, material = 0): MethodReport => polyResult('spencer', [[-10, 8], [-1, y], [1, y], [10, 6]], {}, material);
    expect(reviewWall(BERLIN, report(poly(-2.5)), ctx())!.status).toBe('under');
    expect(reviewWall(BERLIN, report(poly(-2.5, RIGID)), ctx())!.status).toBe('blocked');
    expect(reviewWall(BERLIN, report(poly(-1.5)), ctx())!.status).toBe('blocked');
  });

  it('una superficie que no llega a la vertical del pie no es «bajo el pie»', () => {
    const r = reviewWall(BERLIN, report(circleResult('bishop', { xc: -8, yc: 5, r: 4 }, {}, [-12, -4])), ctx())!;
    expect(r.status).toBe('apart');
    expect(r.depth).toBeNull();
  });

  it('los métodos que no convergieron no cuentan, y sin ninguno no hay revisión', () => {
    const bad = circleResult('bishop', { xc: 3, yc: 11.5, r: 12.5 }, { status: 'not_converged', fos: null }, [-10, 10], RIGID);
    const good = circleResult('spencer', arcThroughBack(-2.2));
    expect(reviewWall(BERLIN, report(bad, good), ctx())!.status).toBe('under');
    expect(reviewWall(BERLIN, report(bad), ctx())).toBeNull();
    expect(reviewWall(BERLIN, null, ctx())).toBeNull();
  });

  it('avisa si el motor dijo reinforcement_outside_mass', () => {
    const r = reviewWall(BERLIN, report(circleResult('bishop', arcThroughBack(-2.2), { warnings: ['reinforcement_outside_mass'] })), ctx())!;
    expect(r.outsideMass).toBe(true);
    expect(reviewWall(BERLIN, report(circleResult('bishop', arcThroughBack(-2.2))), ctx())!.outsideMass).toBe(false);
  });

  it('en un voladizo (losa y vástago) el pie es la puntera y una superficie por la losa bloquea', () => {
    const slab = strip(-2.05, 0, 0.95, 0.4);
    const stem = strip(-0.3, 0.4, 0, 5.4);
    const origin: WallOrigin = { regions: '[]', rigid: [slab, stem], foot: [0.95, 0], anchors: [] };
    const under = reviewWall(origin, report(circleResult('bishop', { xc: 1.3, yc: 5.76, r: 6.667 }, {}, [-5, 6])), ctx())!;
    expect(under.status).toBe('under');
    expect(under.depth).toBeCloseTo(0 - (5.76 - Math.sqrt(6.667 ** 2 - (0.95 - 1.3) ** 2)), 9);
    const cross = reviewWall(origin, report(circleResult('bishop', { xc: 1.3, yc: 5.76, r: 5.5 }, {}, [-4, 6], RIGID)), ctx())!;
    expect(cross.status).toBe('blocked');
  });

  it('un material que no es el del muro (otro id, aunque se parezca) no bloquea', () => {
    const materials = [...MATERIALS, { id: 'muro-rigido-2', name: `${RIGID_NAME} 2` }];
    const r = reviewWall(BERLIN, report(circleResult('bishop', arcThroughBack(-2.2), {}, [-10, 10], 2)), ctx({ materials }))!;
    expect(r.status).toBe('under');
  });
});

describe('la punta de las pilas bajo la franja rígida: «corta el tramo empotrado» (MB-E31.7)', () => {
  // El origen que P3-R2 da al berlinés de FHWA: la franja rígida va de la coronación (y = 10) al fondo (y = 0) y el pie es la punta de la
  // pila, (0; −2), por debajo de ella. Con la representación que escribe el puente.
  const REPRESENTATION =
    'Representación: franja rígida solo desde la coronación hasta el fondo; la superficie puede pasar entre las pilas. Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo. En el talud, el terreno retenido queda a la izquierda (x < 0).';
  const PILES: WallOrigin = { regions: '[]', rigid: [[[-0.6, 0], [0, 0], [0, 10], [-0.6, 10]]], foot: [0, -2], anchors: [], representation: REPRESENTATION };
  // La superficie crítica de FHWA ej. 1 con esa representación (Bishop 1,5633, Spencer 1,5752, M-P 1,5834, medida con el WASM): un círculo
  // que a x = 0 pasa por y = −0,2385.
  const FHWA_CRITICAL: Circle = { xc: 3.653174983388915, yc: 10.001859421824053, r: 10.872517814802197 };
  const fhwa = (): AnalysisReport =>
    report(
      circleResult('bishop', FHWA_CRITICAL, { fos: 1.5633 }, [-12, 3.5]),
      circleResult('spencer', FHWA_CRITICAL, { fos: 1.5752 }, [-12, 3.5]),
      circleResult('morgenstern_price', FHWA_CRITICAL, { fos: 1.5834 }, [-12, 3.5]),
    );
  /** Una superficie casi plana cuya ordenada a x = 0 es `y`. */
  const flat = (y: number): Circle => ({ xc: 0, yc: y + 50, r: 50 });

  it('el pie bajo todos los polígonos: la geometría que lo detecta', () => {
    expect(lowestRigid(PILES.rigid)).toBe(0);
    expect(lowestRigid([])).toBeNull();
    const curve = { x0: -12, x1: 3.5, y: (x: number) => FHWA_CRITICAL.yc - Math.sqrt(FHWA_CRITICAL.r ** 2 - (x - FHWA_CRITICAL.xc) ** 2) };
    expect(curve.y(0)).toBeCloseTo(-0.2385, 3); // «y ≈ −0,25 en x = 0»
    const m = footMeasure(curve, PILES.rigid, PILES.foot);
    expect(m.embedded).not.toBeNull();
    expect(m.embedded!.depth).toBeCloseTo(0.2385, 3);
    expect(m.embedded!.tip).toBeCloseTo(2, 12);
    // Con el pie sobre los polígonos (la puntera de un voladizo) no hay tramo empotrado.
    expect(footMeasure({ x0: -5, x1: 5, y: () => -3 }, [strip(-0.6, -2, 0, 10)], [0, -2]).embedded).toBeNull();
  });

  it('FHWA: la crítica corta el tramo empotrado a 0,24 m bajo el fondo (la punta, a 2,00 m): no bloquea y no «pasa bajo el pie»', () => {
    const r = reviewWall(PILES, fhwa(), ctx())!;
    expect(r.status).toBe('embedded');
    expect(r.crossing).toEqual([]);
    expect(r.embedded!.depth).toBeCloseTo(0.2385, 3);
    expect(r.embedded!.tip).toBeCloseTo(2, 12);
    const t = reviewText(r, { ...PILES, example: 'fhwa_ejemplo_1' }, fhwa(), 'Estabilidad global de «x», FHWA-IF-99-015');
    expect(t.blocked).toBe(false);
    expect(t.status).toBe(
      'La superficie crítica corta el tramo empotrado de las pilas (a 0,24 m bajo el fondo; la punta está a 2,00 m). Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.',
    );
    expect(t.status).not.toContain('pasa bajo el pie');
    expect(t.status).not.toMatch(/conservador/);
    // La representación del origen se muestra sin repetir el texto de las pilas, que ya está en el estado (MB-E33.6), y la línea de FHWA sigue calculada.
    expect(t.details).toContain(REPRESENTATION.replace(` ${PILES_TEXT}`, ''));
    expect(t.details.join(' ')).not.toContain('no se modelan');
    expect(t.validation[1]).toBe('FHWA-IF-99-015, ej. 1: el motor da 1,563 frente a 2,5 publicado (−37,5 %), sin validar: la fuente no da método ni superficie.');
  });

  it('MB-E32.12 (R-3-06): el texto de las pilas no dice que el FS es conservador ni que el empotramiento lo revisa el diseño; dice que no valida el FS', () => {
    const text = embeddedText({ depth: 0.2385, tip: 2 });
    expect(text).toBe(
      'La superficie crítica corta el tramo empotrado de las pilas (a 0,24 m bajo el fondo; la punta está a 2,00 m). Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.',
    );
    expect(text).not.toMatch(/conservador/i);
    expect(text).not.toContain('el FS es conservador');
    expect(text).not.toContain('El empotramiento lo revisa el diseño del muro');
    // El estado «embedded» sale igual en el Informe y el PDF, con el mismo texto.
    const origin: WallOrigin = { regions: '[]', rigid: [[[-0.6, 0], [0, 0], [0, 10], [-0.6, 10]]], foot: [0, -2], anchors: [] };
    const rep = report(circleResult('bishop', { xc: 0, yc: 49.75, r: 50 }, {}, [-10, 10]));
    const review = reviewWall(origin, rep, ctx())!;
    expect(review.status).toBe('embedded');
    expect(reviewSection(review, reviewText(review, origin, rep, '')).paragraphs[0]).toBe(plainSymbols(text.replace('0,24', comma2(review.embedded!.depth)).replace('2,00', comma2(review.embedded!.tip))));
  });

  it('el texto sale de la geometría del origen: d y D se calculan, no se escriben', () => {
    // Otra franja (el fondo en y = 1) y otra punta (a 3,5 m): d y D cambian con el origen.
    const origin: WallOrigin = { ...PILES, rigid: [[[-0.6, 1], [0, 1], [0, 10], [-0.6, 10]]], foot: [0, -2.5] };
    const r = reviewWall(origin, report(circleResult('bishop', flat(0.25), {}, [-10, 10])), ctx())!;
    expect(r.status).toBe('embedded');
    expect(r.embedded).toEqual({ depth: 0.75, tip: 3.5 });
    expect(embeddedText(r.embedded!)).toContain('(a 0,75 m bajo el fondo; la punta está a 3,50 m)');
  });

  it('sin `representation` el bloque no muestra esa línea, pero el caso se detecta igual', () => {
    const bare: WallOrigin = { regions: PILES.regions, rigid: PILES.rigid, foot: PILES.foot, anchors: PILES.anchors };
    const t = reviewText(reviewWall(bare, fhwa(), ctx())!, bare, fhwa(), '');
    expect(t.status).toContain('corta el tramo empotrado de las pilas');
    expect(t.details).toEqual([]);
  });

  it('por debajo de la punta es «pasa bajo el pie», con la distancia a la punta (el pie es la punta de la pila)', () => {
    const rep = report(circleResult('bishop', flat(-2.5), {}, [-10, 10]));
    const r = reviewWall(PILES, rep, ctx())!;
    expect(r.status).toBe('under');
    expect(r.depth!).toBeCloseTo(0.5, 12);
    expect(r.embedded).toBeNull();
    expect(reviewText(r, PILES, rep, '').status).toBe('La superficie crítica pasa bajo el pie del muro (a 0,50 m).');
  });

  it('cruzar la franja bloquea también con el pie bajo ella: por la distancia y por el material de la base', () => {
    const above = report(circleResult('bishop', flat(0.4), {}, [-10, 10])); // a 0,4 m sobre el fondo de la franja, sin dovelas marcadas
    const a = reviewWall(PILES, above, ctx())!;
    expect(a.status).toBe('blocked');
    expect(a.depth!).toBeCloseTo(-0.4, 12);
    expect(a.embedded).toBeNull();
    // Pasa bajo el fondo pero una dovela viene en el material rígido: bloquea aunque la geometría diga «empotrado».
    const inRigid = report(circleResult('bishop', FHWA_CRITICAL, {}, [-12, 3.5], RIGID));
    expect(reviewWall(PILES, inRigid, ctx())!.status).toBe('blocked');
  });

  it('si la vertical del pie no toca la franja (x = 0 fuera de ella), el fondo es el de la franja', () => {
    const origin: WallOrigin = { ...PILES, rigid: [[[-0.6, 0], [-0.1, 0], [-0.1, 10], [-0.6, 10]]] };
    const r = reviewWall(origin, fhwa(), ctx())!;
    expect(r.status).toBe('embedded');
    expect(r.embedded!.depth).toBeCloseTo(0.2385, 3);
  });

  it('una superficie que no llega a la vertical del pie sigue sin «pasar bajo el pie» ni empotrarse', () => {
    const r = reviewWall(PILES, report(circleResult('bishop', { xc: -8, yc: 5, r: 4 }, {}, [-12, -4])), ctx())!;
    expect(r.status).toBe('apart');
    expect(r.embedded).toBeNull();
  });

  it('el empotrado cuenta solo para la crítica (el método de menor FS): los otros no cambian el estado', () => {
    const rep = report(circleResult('bishop', flat(-2.5), { fos: 1.9 }, [-10, 10]), circleResult('spencer', flat(-0.5), { fos: 1.6 }, [-10, 10]));
    expect(reviewWall(PILES, rep, ctx())!.status).toBe('embedded');
  });
});

describe('reviewWall: vigencia y descarte (MB-E31.3)', () => {
  const ok = report(circleResult('bishop', arcThroughBack(-2.2)));
  it('con el resultado desactualizado el bloque no mide nada: ni distancia ni bloqueo', () => {
    const r = reviewWall(BERLIN, report(circleResult('bishop', arcThroughBack(-1.5), {}, [-10, 10], RIGID)), ctx({ current: false }))!;
    expect(r.status).toBe('stale');
    expect(r.depth).toBeNull();
    expect(r.crossing).toEqual([]);
  });

  it('con el origen descartado manda «El talud cambió», también si además está desactualizado', () => {
    expect(reviewWall(BERLIN, ok, ctx({ changed: true }))!.status).toBe('changed');
    expect(reviewWall(BERLIN, ok, ctx({ changed: true, current: false }))!.status).toBe('changed');
  });
});

describe('el muro rígido bloquea con o sin origen (MB-E32.1, R-2-01, R-2-05, R-2-06)', () => {
  const methods = (material: number): MethodReport[] => [
    circleResult('bishop', arcThroughBack(-1.99), { fos: 7.876 }, [-10, 10], material),
    circleResult('spencer', arcThroughBack(-1.99), { fos: 7.938 }, [-10, 10], material),
    circleResult('morgenstern_price', arcThroughBack(-1.99), { fos: 7.831 }, [-10, 10], material),
  ];
  const crossing = report(...methods(RIGID));
  const clean = report(...methods(0));

  it('sin origen (archivo reabierto, borrador sin origen): una base en el material del muro bloquea los tres métodos', () => {
    const r = reviewWall(null, crossing, ctx())!;
    expect(r.status).toBe('blocked');
    expect(r.originState).toBe('none');
    expect(r.crossing).toEqual(['bishop', 'spencer', 'morgenstern_price']);
    expect(r.methods).toEqual(['bishop', 'spencer', 'morgenstern_price']);
    expect(r.depth).toBeNull();
    expect(r.embedded).toBeNull();
  });

  it('con el origen descartado (k_h cambió) el cruce sigue bloqueando, y la vigencia se agrega', () => {
    const r = reviewWall(BERLIN, crossing, ctx({ changed: true }))!;
    expect(r.status).toBe('blocked');
    expect(r.originState).toBe('changed');
    expect(r.crossing).toEqual(['bishop', 'spencer', 'morgenstern_price']);
  });

  it('sin cruce: sin origen no hay revisión (es un talud como cualquiera); con el origen descartado sigue «El talud cambió»', () => {
    expect(reviewWall(null, clean, ctx())).toBeNull();
    expect(reviewWall(BERLIN, clean, ctx({ changed: true }))!.status).toBe('changed');
    expect(reviewWall(BERLIN, clean, ctx({ changed: true }))!.originState).toBe('changed');
  });

  it('con el resultado desactualizado no se afirma nada del modelo que se ve: sin origen no hay bloque; con el origen descartado, «El talud cambió»', () => {
    expect(reviewWall(null, crossing, ctx({ current: false }))).toBeNull();
    expect(reviewWall(BERLIN, crossing, ctx({ changed: true, current: false }))!.status).toBe('changed');
  });

  it('un talud sin material del muro nunca bloquea sin origen', () => {
    expect(reviewWall(null, crossing, ctx({ materials: [MATERIALS[0]!, { id: 'otro', name: RIGID_NAME }] }))).toBeNull();
  });

  it('el origen vigente sigue como en MB-E31.2: BLOCKED_TEXT y la distancia con signo', () => {
    const r = reviewWall(BERLIN, crossing, ctx())!;
    expect(r.originState).toBe('current');
    expect(reviewText(r, BERLIN, crossing, 'x').status).toBe(BLOCKED_TEXT);
  });

  describe('los textos', () => {
    const text = (origin: WallOrigin | null, changed = false) => reviewText(reviewWall(origin, crossing, ctx({ changed }))!, origin, crossing, 'Estabilidad global de «FHWA-IF-99-015»');
    const SEISMIC_ORIGIN: WallOrigin = { ...BERLIN, seismic: { kh: 0.15, kv: -0.05 }, representation: 'La franja rígida llega hasta el fondo.' };

    it('sin origen: «La superficie cruza la región rígida del muro: el FS no es válido para la estabilidad global.», los métodos que cruzan y la ausencia del origen', () => {
      const t = text(null);
      expect(BLOCKED_NO_ORIGIN_TEXT).toBe('La superficie cruza la región rígida del muro: el FS no es válido para la estabilidad global.');
      expect(t.blocked).toBe(true);
      expect(t.status).toBe(BLOCKED_NO_ORIGIN_TEXT);
      expect(t.details).toEqual(['Cruzan el muro: Bishop simplificado, Spencer, Morgenstern-Price.', NO_ORIGIN_TEXT]);
      expect(t.validation.join(' ')).not.toContain('2,5 publicado');
    });

    it('con el origen descartado: el bloqueo y, agregado, «El talud cambió…»; ni el k_h ni la representación del origen viejo', () => {
      const t = text(SEISMIC_ORIGIN, true);
      expect(t.status).toBe(BLOCKED_NO_ORIGIN_TEXT);
      expect(t.details).toEqual(['Cruzan el muro: Bishop simplificado, Spencer, Morgenstern-Price.', CHANGED_TEXT]);
      expect(t.details.join(' ')).not.toContain('k_h');
      expect(t.details.join(' ')).not.toContain('La franja rígida llega hasta el fondo.');
    });

    it('con el origen vigente el texto es el de siempre (k_h, representación, BLOCKED_TEXT)', () => {
      const t = text(SEISMIC_ORIGIN);
      expect(t.status).toBe(BLOCKED_TEXT);
      expect(t.details[0]).toContain('Sismo pseudoestático');
      expect(t.details).not.toContain(CHANGED_TEXT);
      expect(t.details).not.toContain(NO_ORIGIN_TEXT);
    });

    it('la sección del Informe y del PDF dice «Bloquea» y «FS no válido» junto a cada método, también sin origen o con el origen descartado', () => {
      for (const [origin, changed] of [[null, false], [BERLIN, true]] as const) {
        const review = reviewWall(origin, crossing, ctx({ changed }))!;
        const section = reviewSection(review, reviewText(review, origin, crossing, 'x'));
        expect(section.state).toBe('Bloquea');
        expect(section.blocked).toBe(true);
        expect(section.paragraphs[0]).toBe(BLOCKED_NO_ORIGIN_TEXT);
        expect(section.methods).toEqual([
          { name: 'Bishop simplificado', fs: INVALID_FS_TEXT },
          { name: 'Spencer', fs: INVALID_FS_TEXT },
          { name: 'Morgenstern-Price', fs: INVALID_FS_TEXT },
        ]);
      }
    });
  });

  describe('buildWallReview: lo que el editor muestra en los tres caminos', () => {
    const kh = (value: number): SignedDoc & { meta: { title: string } } => ({
      regions: [{ material: 'suelo-retenido', polygon: strip(-30, 0, -0.6, 10) }, { material: 'muro-rigido', polygon: strip(-0.6, -2, 0, 10) }],
      materials: [
        { id: 'suelo-retenido', name: 'Suelo retenido', cohesion: 0, friction_angle: 33, unit_weight: 18 },
        { id: 'muro-rigido', name: RIGID_NAME, cohesion: 5000, friction_angle: 45, unit_weight: 24 },
      ],
      analysis: { seismic: { kh: value, kv: 0 } },
      meta: { title: 'Estabilidad global de «FHWA-IF-99-015»' },
    });
    const run = (doc: ReturnType<typeof kh>, r: AnalysisReport) => ({ report: r, doc });

    it('cambiar k_h después del cruce (R-2-01): el bloque sigue bloqueando y chip, HUD, anuncio, tabla, Informe y PDF reciben «bloqueado»', () => {
      const state = startWallState(BERLIN, kh(0));
      const changedDoc = kh(0.01);
      const view = buildWallReview(state, changedDoc, run(changedDoc, crossing), true)!;
      expect(view.review.status).toBe('blocked');
      expect(view.review.originState).toBe('changed');
      expect(view.review.crossing).toEqual(['bishop', 'spencer', 'morgenstern_price']); // la tabla de Resultados marca cada uno
      expect(view.text.blocked).toBe(true);
      expect(view.text.details).toContain(CHANGED_TEXT);
      // Mientras no se recalcula, el resultado no es del modelo que se ve: no afirma nada.
      expect(buildWallReview(state, changedDoc, run(kh(0), crossing), false)!.review.status).toBe('changed');
    });

    it('guardar y reabrir el `.ogs.json` (R-2-05): sin origen, el mismo cruce bloquea', () => {
      const view = buildWallReview(null, kh(0.01), run(kh(0.01), crossing), true)!;
      expect(view.review.status).toBe('blocked');
      expect(view.review.originState).toBe('none');
      expect(view.text.status).toBe(BLOCKED_NO_ORIGIN_TEXT);
    });

    it('un borrador recuperado sin origen (o con uno mal formado) bloquea igual; con el origen que guardó, también', () => {
      for (const raw of [undefined, null, { origin: { regions: '[]' }, signature: 'x', changed: false }]) {
        const view = buildWallReview(parseWallState(raw), kh(0.01), run(kh(0.01), crossing), true)!;
        expect(view.review.status).toBe('blocked');
        expect(view.review.originState).toBe('none');
      }
      const saved = parseWallState(JSON.parse(JSON.stringify({ ...startWallState(BERLIN, kh(0)), changed: true })))!;
      const view = buildWallReview(saved, kh(0), run(kh(0), crossing), true)!;
      expect(view.review.status).toBe('blocked');
      expect(view.review.originState).toBe('changed');
    });

    it('sin cruce, un talud sin origen no lleva bloque; el de un origen vigente, el de siempre', () => {
      expect(buildWallReview(null, kh(0), run(kh(0), clean), true)).toBeNull();
      expect(buildWallReview(startWallState(BERLIN, kh(0)), kh(0), run(kh(0), clean), true)!.review.status).not.toBe('blocked');
      expect(buildWallReview(null, kh(0), null, true)).toBeNull();
    });
  });
});

describe('firma del origen: qué lo descarta (MB-E31.3)', () => {
  const doc = (): SignedDoc => ({
    regions: [{ material: 'suelo-retenido', polygon: strip(-30, 0, -0.6, 10) }, { material: 'muro-rigido', polygon: strip(-0.6, -2, 0, 10) }],
    materials: [
      { id: 'suelo-retenido', name: 'Suelo retenido', cohesion: 0, friction_angle: 33, unit_weight: 18 },
      { id: 'muro-rigido', name: RIGID_NAME, cohesion: 5000, friction_angle: 45, unit_weight: 24 },
    ],
    reinforcements: [{ id: 'A1', type: 'anchor', end1: [0, 7.5], end2: [-14, 3.6], tensile_capacity: 436.09, spacing: 2.5 }],
    analysis: { seismic: { kh: 0.15, kv: -0.05 } },
  });
  const state = () => startWallState(BERLIN, doc());

  it('un talud igual no cambia; los parámetros de los otros materiales no descartan', () => {
    expect(wallChanged(state(), doc())).toBe(false);
    const d = doc();
    d.materials = [{ ...d.materials[0]!, cohesion: 5, friction_angle: 30, unit_weight: 19 }, d.materials[1]!];
    expect(wallChanged(state(), d)).toBe(false);
  });

  it('las regiones: cambiar un vértice o reasignar una región descarta', () => {
    const a = doc();
    a.regions = [a.regions[0]!, { material: 'muro-rigido', polygon: strip(-0.6, -2, 0, 11) }];
    expect(wallChanged(state(), a)).toBe(true);
    const b = doc();
    b.regions = [b.regions[0]!, { material: 'suelo-retenido', polygon: b.regions[1]!.polygon }];
    expect(wallChanged(state(), b)).toBe(true);
  });

  it('B-02: c′, φ′ o γ del material «Muro (región rígida)» descartan', () => {
    for (const patch of [{ cohesion: 0 }, { friction_angle: 0 }, { unit_weight: 22 }]) {
      const d = doc();
      d.materials = [d.materials[0]!, { ...d.materials[1]!, ...patch }];
      expect(wallChanged(state(), d), JSON.stringify(patch)).toBe(true);
    }
  });

  it('MB-E32.10 (R-3-13a): γ_sat y r_u del material «Muro (región rígida)» también descartan; r_u ausente es lo mismo que 0', () => {
    const withSat = (): SignedDoc => {
      const d = doc();
      d.materials = [d.materials[0]!, { ...d.materials[1]!, unit_weight_sat: 25, ru: 0 }];
      return d;
    };
    const base = startWallState(BERLIN, withSat());
    expect(wallChanged(base, withSat())).toBe(false);
    for (const patch of [{ unit_weight_sat: 22 }, { ru: 0.3 }, { model: 'undrained' }]) {
      const d = withSat();
      d.materials = [d.materials[0]!, { ...d.materials[1]!, ...patch }];
      expect(wallChanged(base, d), JSON.stringify(patch)).toBe(true);
    }
    // El mismo talud sin `ru` (la copia canónica del borrador lo puede omitir) no cambia.
    const noRu = withSat();
    noRu.materials = [noRu.materials[0]!, { id: 'muro-rigido', name: RIGID_NAME, cohesion: 5000, friction_angle: 45, unit_weight: 24, unit_weight_sat: 25 }];
    expect(wallChanged(base, noRu)).toBe(false);
  });

  it('los anclajes: quitarlos, o cambiar su punta, su cabeza o su capacidad, descartan', () => {
    const removed = doc();
    removed.reinforcements = [];
    expect(wallChanged(state(), removed)).toBe(true);
    for (const patch of [{ end2: [-13, 3.6] }, { end1: [0, 7] }, { tensile_capacity: 300 }]) {
      const d = doc();
      d.reinforcements = [{ ...(d.reinforcements![0] as object), ...patch }];
      expect(wallChanged(state(), d), JSON.stringify(patch)).toBe(true);
    }
  });

  it('k_h y k_v descartan, también si se quita el sismo', () => {
    for (const seismic of [{ kh: 0.2, kv: -0.05 }, { kh: 0.15, kv: 0 }, undefined]) {
      const d = doc();
      d.analysis = seismic ? { seismic } : {};
      expect(wallChanged(state(), d), JSON.stringify(seismic)).toBe(true);
    }
  });

  it('es independiente del orden de las claves y de los campos nulos (la copia canónica del borrador)', () => {
    const d = doc();
    const shuffled: SignedDoc = JSON.parse(
      JSON.stringify({ analysis: d.analysis, reinforcements: [{ spacing: 2.5, tensile_capacity: 436.09, end2: [-14, 3.6], end1: [0, 7.5], type: 'anchor', id: 'A1', name: null }], materials: d.materials, regions: d.regions }),
    );
    expect(originSignature(shuffled)).toBe(originSignature(d));
  });

  it('una vez descartado no revive: deshacer hasta el talud original no repone la revisión', () => {
    const s = { ...state(), changed: true };
    expect(wallChanged(s, doc())).toBe(true);
  });

  it('el estado que guarda el borrador se lee de vuelta; uno mal formado se ignora', () => {
    const s = startWallState({ ...BERLIN, seismic: { kh: 0.15, kv: -0.05 }, representation: 'pilas' }, doc());
    const back = parseWallState(JSON.parse(JSON.stringify(s)));
    expect(back).toEqual(s);
    expect(parseWallState(null)).toBeNull();
    expect(parseWallState({ origin: { regions: '[]' }, signature: 'x', changed: false })).toBeNull();
    expect(parseWallState({ ...JSON.parse(JSON.stringify(s)), changed: 'no' })).toBeNull();
    expect(parseWallState({ ...JSON.parse(JSON.stringify(s)), origin: { ...BERLIN, foot: [0] } })).toBeNull();
  });
});

describe('searchMinima: circular y no circular (MB-E31.5)', () => {
  it('solo círculos: el mínimo es el circular y la no circular no está activa', () => {
    const m = searchMinima(report(circleResult('bishop', arcThroughBack(-2.2), { fos: 2.03 }), circleResult('spencer', arcThroughBack(-2.2), { fos: 2.05 })));
    expect(m.nonCircularActive).toBe(false);
    expect(m.circular).toEqual({ fos: 2.03, method: 'bishop', surface: 'circular' });
    expect(m.nonCircular).toBeNull();
    expect(m.best?.fos).toBe(2.03);
  });

  it('con el refinamiento no circular: el círculo semilla y la polilínea, y el mínimo de las dos con su método', () => {
    const withNc = (method: MethodKind, seed: number, poly: number | undefined): MethodReport =>
      polyResult(method, [[-10, 8], [-1, -2.5], [1, -2.5], [10, 6]], {
        fos: poly ?? seed,
        search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 10, seed_fos: seed, ...(poly === undefined ? {} : { polyline_fos: poly }) } },
      });
    const m = searchMinima(report(withNc('spencer', 2.05, 1.63), withNc('morgenstern_price', 2.06, 1.7)));
    expect(m.nonCircularActive).toBe(true);
    expect(m.circular).toEqual({ fos: 2.05, method: 'spencer', surface: 'circular' });
    expect(m.nonCircular).toEqual({ fos: 1.63, method: 'spencer', surface: 'non_circular' });
    expect(m.best).toEqual({ fos: 1.63, method: 'spencer', surface: 'non_circular' });
    // Sin polilínea admisible (el motor omite `polyline_fos`): el mínimo es el círculo.
    const none = searchMinima(report(withNc('spencer', 2.05, undefined)));
    expect(none.nonCircular).toBeNull();
    expect(none.best).toEqual({ fos: 2.05, method: 'spencer', surface: 'circular' });
  });
});

describe('la identidad del muro de origen se mide campo a campo en sus entradas (MB-E32.4)', () => {
  const fhwa = WALL_EXAMPLES.find((e) => e.file === 'fhwa_ejemplo_1')!;
  const edited = (change: (d: Record<string, any>) => void): string => {
    const d = JSON.parse(fhwa.text);
    change(d);
    return JSON.stringify(d);
  };

  it('el ejemplo canónico del catálogo: la clave de PUBLISHED_EXAMPLES es la de sus entradas (si el ejemplo cambia, esta prueba falla y se actualiza la clave)', () => {
    for (const [file, published] of Object.entries(PUBLISHED_EXAMPLES)) {
      const example = WALL_EXAMPLES.find((e) => e.file === file)!;
      expect(example, file).toBeDefined();
      expect(wallInputsKey(example.text), file).toBe(published.key);
      expect(publishedExampleOf(example.text), file).toBe(file);
    }
  });

  it('el título, el identificador, el orden de las claves, el formato de los números y los nulos no son entradas', () => {
    expect(publishedExampleOf(edited((d) => { d.meta.title = 'Otro título'; d.meta.id = 'otro'; }))).toBe('fhwa_ejemplo_1');
    const reordered = Object.fromEntries(Object.entries(JSON.parse(fhwa.text) as Record<string, unknown>).sort(([a], [b]) => (a < b ? 1 : -1))); // claves de primer nivel al revés
    expect(publishedExampleOf(JSON.stringify(reordered))).toBe('fhwa_ejemplo_1');
    expect(publishedExampleOf(fhwa.text.replace('"height": 10.0', '"height": 10'))).toBe('fhwa_ejemplo_1');
    expect(publishedExampleOf(edited((d) => { d.ground.water_note = null; }))).toBe('fhwa_ejemplo_1');
  });

  it('cualquier entrada distinta es otro muro: la altura (H = 9,8 m y H = 6 m), los anclajes, el suelo, la sobrecarga', () => {
    expect(publishedExampleOf(edited((d) => { d.wall.height = 9.8; }))).toBeNull();
    expect(publishedExampleOf(edited((d) => { d.wall.height = 6; }))).toBeNull();
    expect(publishedExampleOf(edited((d) => { d.anchors.rows = [{ depth: 1.5 }, { depth: 3.8 }]; }))).toBeNull();
    expect(publishedExampleOf(edited((d) => { d.ground.retained.friction_angle = 34; }))).toBeNull();
    expect(publishedExampleOf(edited((d) => { d.ground.surcharge = 12; }))).toBeNull();
    expect(publishedExampleOf(edited((d) => { d.pile.steel_yield = 250; }))).toBeNull();
  });

  it('sin texto, o con un texto que no es JSON, no hay identidad', () => {
    expect(publishedExampleOf(undefined)).toBeNull();
    expect(publishedExampleOf('no es json')).toBeNull();
    expect(wallInputsKey('{')).toBeNull();
  });

  it('el origen guardado en el borrador conserva la identidad; una identidad mal formada lo invalida', () => {
    const doc = (): SignedDoc => ({ regions: [], materials: [] });
    const s0 = startWallState({ ...BERLIN, example: 'fhwa_ejemplo_1' }, doc());
    expect(parseWallState(JSON.parse(JSON.stringify(s0)))).toEqual(s0);
    expect(parseWallState(JSON.parse(JSON.stringify(startWallState({ ...BERLIN, example: null }, doc()))))).not.toBeNull();
    expect(parseWallState({ ...JSON.parse(JSON.stringify(s0)), origin: { ...BERLIN, example: 3 } })).toBeNull();
  });
});

describe('searchMinima con el resultado circular vigente conservado (MB-E32.2, R-1-03, R-2-02, R-3-09)', () => {
  const POLY: Point[] = [[-10, 8], [-1, -2.5], [1, -2.5], [10, 6]];
  const withNc = (method: MethodKind, seed: number, poly: number | undefined): MethodReport =>
    polyResult(method, POLY, {
      fos: poly ?? seed,
      search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 10, seed_fos: seed, ...(poly === undefined ? {} : { polyline_fos: poly }) } },
    });
  // El círculo vigente antes del botón: los tres métodos, Bishop el menor (como en FHWA, 1,563, y en Craig, 1,526).
  const baseline = report(
    circleResult('bishop', arcThroughBack(-2.2), { fos: 1.563 }),
    circleResult('spencer', arcThroughBack(-2.2), { fos: 1.575 }),
    circleResult('morgenstern_price', arcThroughBack(-2.2), { fos: 1.583 }),
  );
  // Tras el botón: solo Spencer y M-P (Bishop no se admite con superficies no circulares); sus círculos semilla son 1,575 y 1,583.
  const after = report(withNc('spencer', 1.575, 1.12), withNc('morgenstern_price', 1.583, 1.2));

  it('sin el resultado previo, el circular es el de las semillas de Spencer y M-P (se pierde Bishop): lo que corrige MB-E32.2', () => {
    const m = searchMinima(after);
    expect(m.circular).toEqual({ fos: 1.575, method: 'spencer', surface: 'circular' });
  });

  it('con el resultado circular vigente, el mínimo circular incluye Bishop y nombra su método', () => {
    const m = searchMinima(after, baseline);
    expect(m.nonCircularActive).toBe(true);
    expect(m.circular).toEqual({ fos: 1.563, method: 'bishop', surface: 'circular' });
    expect(m.nonCircular).toEqual({ fos: 1.12, method: 'spencer', surface: 'non_circular' });
    expect(m.best).toEqual({ fos: 1.12, method: 'spencer', surface: 'non_circular' });
  });

  it('si el refinamiento no mejora a Bishop, el mínimo de las dos búsquedas es el circular de Bishop, no el de Spencer', () => {
    const noGain = report(withNc('spencer', 1.575, 1.6), withNc('morgenstern_price', 1.583, 1.7));
    expect(searchMinima(noGain).best).toEqual({ fos: 1.575, method: 'spencer', surface: 'circular' }); // sin el previo: sobrestima
    expect(searchMinima(noGain, baseline).best).toEqual({ fos: 1.563, method: 'bishop', surface: 'circular' });
  });

  it('solo cuentan los métodos que convergieron del resultado previo', () => {
    const partial = report(circleResult('bishop', arcThroughBack(-2.2), { fos: null, status: 'not_converged' }), circleResult('spencer', arcThroughBack(-2.2), { fos: 1.58 }));
    expect(searchMinima(after, partial).circular).toEqual({ fos: 1.575, method: 'spencer', surface: 'circular' });
  });

  it('el texto del bloque nombra el método de cada mínimo y conserva a Bishop', () => {
    const o: WallOrigin = BERLIN;
    const review = reviewWall(o, after, ctx())!;
    const t = reviewText(review, o, after, 'x', baseline);
    expect(t.search).toContain('FS mínimo de las dos búsquedas: 1,120 (Spencer, superficie no circular). Circular 1,563 (Bishop simplificado); no circular 1,120 (Spencer).');
  });

  it('MB-E33.5 (R-W-05): sin el resultado circular de antes (tras editar y recalcular), el texto nombra lo que se comparó y no dice «el mínimo de las dos búsquedas»', () => {
    const o: WallOrigin = BERLIN;
    const review = reviewWall(o, after, ctx())!;
    const t = reviewText(review, o, after, 'x'); // sin el previo: Bishop no se calculó en esta corrida
    expect(t.search).toBe('FS mínimo de esta corrida: 1,120 (Spencer, superficie no circular). Circular 1,575 (Spencer; Bishop no se calculó en esta corrida); no circular 1,120 (Spencer).');
    expect(t.search).not.toContain('de las dos búsquedas');
    // Con el previo conservado, el circular es el completo (Bishop incluido) y el texto lo dice como siempre.
    expect(reviewText(review, o, after, 'x', baseline).search).toContain('FS mínimo de las dos búsquedas: 1,120');
    expect(reviewText(review, o, after, 'x', baseline).search).not.toContain('no se calculó');
    expect(searchMinima(after).circularFrom).toBe('seeds');
    expect(searchMinima(after, baseline).circularFrom).toBe('previous');
    expect(searchMinima(report(circleResult('bishop', arcThroughBack(-2.2), { fos: 1.5 }))).circularFrom).toBeNull(); // sin búsqueda no circular el circular es el de la corrida: no hay nada que rotular
  });

  it('MB-E33.5: el PDF y el Informe dicen lo mismo; con el mínimo en el circular, el rótulo también nombra el método y avisa de Bishop', () => {
    const o: WallOrigin = BERLIN;
    const noGain = report(withNc('spencer', 1.575, 1.6), withNc('morgenstern_price', 1.583, 1.7));
    const review = reviewWall(o, noGain, ctx())!;
    const text = reviewText(review, o, noGain, 'x');
    expect(text.search).toBe('FS mínimo de esta corrida: 1,575 (Spencer, superficie circular). Circular 1,575 (Spencer; Bishop no se calculó en esta corrida); no circular 1,600 (Spencer).');
    const paragraphs = reviewSection(review, text).paragraphs;
    expect(paragraphs.some((p) => p.includes('Bishop no se calculó en esta corrida'))).toBe(true);
    expect(paragraphs.join(' ')).not.toContain('de las dos búsquedas');
  });
});

describe('textos de la revisión (MB-E31.2, .5, .6 y .11)', () => {
  const under = report(circleResult('bishop', arcThroughBack(-2.2), { fos: 2.0272 }));
  const text = (r: AnalysisReport, o: IdentifiedOrigin = BERLIN, title = 'Estabilidad global de «Craig»', c: Partial<ReviewContext> = {}) => reviewText(reviewWall(o, r, ctx(c))!, o, r, title);

  it('con un resultado desactualizado, solo «Resultados desactualizados: pulse «Calcular»»', () => {
    const t = text(under, BERLIN, 'x', { current: false });
    expect(t).toMatchObject({ status: STALE_TEXT, details: [], notes: [], validation: [], search: null });
    expect(STALE_TEXT).toBe('Resultados desactualizados: pulse «Calcular»');
  });

  it('con el origen descartado, solo «El talud cambió»', () => {
    expect(text(under, BERLIN, 'x', { changed: true })).toMatchObject({ status: CHANGED_TEXT, notes: [], validation: [] });
  });

  it('bloquea: el texto del contrato y los métodos que cruzan; sin la cifra de FHWA', () => {
    const r = report(circleResult('bishop', arcThroughBack(-1.99), { fos: 7.8 }, [-10, 10], RIGID));
    const t = text(r, BERLIN, 'Estabilidad global de «FHWA-IF-99-015, ap. A»');
    expect(t.blocked).toBe(true);
    expect(t.status).toBe(BLOCKED_TEXT);
    expect(t.details).toContain('Cruzan el muro: Bishop simplificado.');
    expect(t.validation.join(' ')).not.toContain('2,5 publicado');
  });

  it('sin bloqueo: dónde pasa, el k_h usado, la representación y el aviso de los anclajes', () => {
    const o: WallOrigin = { ...BERLIN, seismic: { kh: 0.15, kv: -0.05 }, representation: 'La franja rígida va hasta el fondo; bajo él, cada pila es un refuerzo.' };
    const t = text(report(circleResult('bishop', arcThroughBack(-2.2), { warnings: ['reinforcement_outside_mass'] })), o);
    expect(t.status).toMatch(/^La superficie crítica pasa bajo el pie del muro \(a \d,\d\d m\)\.$/);
    expect(t.details).toEqual([
      'Sismo pseudoestático: k_h = 0,150 y k_v = −0,050 (k_v positivo hacia abajo, como en el talud).',
      'La franja rígida va hasta el fondo; bajo él, cada pila es un refuerzo.',
      'Los anclajes no intervienen en la superficie crítica.',
    ]);
    expect(plainSymbols(t.details[0]!)).toContain('kh = 0,150 y kv = −0,050');
    expect(text(under, { ...BERLIN, seismic: null }).details).toEqual(['Caso estático: k_h = 0.']);
    expect(text(under).details).toEqual([]); // sin `seismic` ni `representation` (P3-R2 aún no los escribe), el bloque no inventa líneas
  });

  it('no llega a la vertical del pie: el texto de siempre', () => {
    const t = text(report(circleResult('bishop', { xc: -8, yc: 5, r: 4 }, {}, [-12, -4])));
    expect(t.status).toBe(APART_TEXT);
  });

  it('las notas: el descargo, el FS mínimo exigible y que la búsqueda es circular', () => {
    const t = text(under);
    expect(t.notes).toEqual([NOT_A_DESIGN_TEXT, FS_REQUIRED_TEXT, CIRCULAR_NOTE]);
    expect(FS_REQUIRED_TEXT).toBe('El FS mínimo exigible lo fija la norma o el criterio del proyecto; esta revisión no lo compara. No revisa la capacidad de soporte, las etapas constructivas ni la condición no drenada.');
    expect(CIRCULAR_NOTE).toBe('La búsqueda es circular. Con superficies no circulares el FS puede ser menor (GEO5, manual de ingeniería, cap. 8: 1,58 poligonal frente a 1,82 circular).');
  });

  it('la línea de validación es la honesta y es igual para todos los tipos', () => {
    expect(VALIDATION_TEXT).toBe(
      'El motor de taludes está verificado en los casos de verificación de taludes. La representación del muro como región rígida no tiene un caso publicado que la valide para este tipo de muro. GEO5, cap. 8 (muro de gravedad) reproduce el FS publicado a ±2 % sobre su superficie, que no cruza el muro.',
    );
    expect(text(under, BERLIN, 'Estabilidad global de «Craig»').validation).toEqual([VALIDATION_TEXT]);
    expect(VALIDATION_TEXT).not.toMatch(/validada contra GEO5/);
  });

  it('FHWA: agrega el FS del motor frente a 2,5 y la diferencia, calculados, solo si el muro de origen es el ejemplo canónico (MB-E32.4)', () => {
    const FHWA: IdentifiedOrigin = { ...BERLIN, example: 'fhwa_ejemplo_1' };
    const t = text(under, FHWA, 'Estabilidad global de «FHWA-IF-99-015, apéndice A, ejemplo de diseño 1»');
    expect(t.validation[1]).toBe('FHWA-IF-99-015, ej. 1: el motor da 2,027 frente a 2,5 publicado (−18,9 %), sin validar: la fuente no da método ni superficie.');
    expect(percentText(2.6, 2.5)).toBe('+4,0 %');
  });

  it('MB-E32.4 (R-1-04, R-2-03, R-3-10): con el título de FHWA pero otro muro (H = 9,8 m o H = 6 m), o un origen sin identidad, la línea dice «Modelo modificado»', () => {
    const title = 'Estabilidad global de «FHWA-IF-99-015, apéndice A, ejemplo de diseño 1»';
    expect(MODIFIED_MODEL_TEXT).toBe('Modelo modificado: no se compara con el ejemplo publicado.');
    for (const origin of [{ ...BERLIN, example: null }, { ...BERLIN, example: 'sintetico_s1' }, BERLIN] as IdentifiedOrigin[]) {
      const t = text(under, origin, title);
      expect(t.validation[1], JSON.stringify(origin)).toBe(MODIFIED_MODEL_TEXT);
      expect(t.validation.join(' ')).not.toContain('2,5 publicado');
    }
    // Un muro que no es el de FHWA (ni lo nombra) no lleva ninguna de las dos líneas.
    expect(text(under, { ...BERLIN, example: null }, 'Estabilidad global de «Craig»').validation).toEqual([VALIDATION_TEXT]);
  });

  it('la identidad manda sobre el título: el ejemplo canónico compara aunque el título se haya cambiado', () => {
    const t = text(under, { ...BERLIN, example: 'fhwa_ejemplo_1' }, 'Estabilidad global de «mi muro»');
    expect(t.validation[1]).toContain('el motor da 2,027 frente a 2,5 publicado');
  });

  it('fhwaLine: por identidad, no por el título', () => {
    expect(fhwaLine('fhwa_ejemplo_1', 'x', 1.563)).toBe('FHWA-IF-99-015, ej. 1: el motor da 1,563 frente a 2,5 publicado (−37,5 %), sin validar: la fuente no da método ni superficie.');
    expect(fhwaLine(null, 'FHWA-IF-99-015, ap. A', 1.563)).toBe(MODIFIED_MODEL_TEXT);
    expect(fhwaLine(undefined, 'FHWA-IF-99-015, ap. A', 1.563)).toBe(MODIFIED_MODEL_TEXT);
    expect(fhwaLine(null, 'Craig', 1.5)).toBeNull();
  });

  it('con la búsqueda no circular activa: el mínimo de las dos con método y tipo de superficie, la cifra medida de GEO5 y sin la nota de búsqueda circular', () => {
    const nc = polyResult('spencer', [[-10, 8], [-1, -2.5], [1, -2.5], [10, 6]], {
      fos: 1.6285,
      search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 9, seed_fos: 2.0467, polyline_fos: 1.6285 } },
    });
    const t = text(report(nc), { ...BERLIN, example: 'fhwa_ejemplo_1' }, 'Estabilidad global de «FHWA-IF-99-015»');
    expect(t.search).toBe('FS mínimo de esta corrida: 1,629 (Spencer, superficie no circular). Circular 2,047 (Spencer; Bishop no se calculó en esta corrida); no circular 1,629 (Spencer).');
    expect(t.notes).toEqual([NOT_A_DESIGN_TEXT, FS_REQUIRED_TEXT]);
    expect(t.validation[1]).toContain('el motor da 1,629 frente a 2,5 publicado (−34,9 %)');
    // MB-E32.4: cita los dos métodos, Spencer 1,457 y M-P 1,342, frente a 1,58.
    expect(GEO5_NON_CIRCULAR_MEASURED).toBe(1.457);
    expect(GEO5_NON_CIRCULAR_MP_MEASURED).toBe(1.342);
    expect(t.validation[2]).toBe('Superficies no circulares: GEO5, cap. 8 publica 1,58 (poligonal, Spencer); el motor da 1,457 con Spencer (−7,8 %) y 1,342 con Morgenstern-Price (−15,1 %) sobre su modelo: no validado.');
  });

  describe('la frase de los avisos del motor se clasifica por la búsqueda ejecutada (MB-E32.3, R-1-02, R-2-07, R-3-04; manda sobre MB-E31.5)', () => {
    const POLY: Point[] = [[-10, 8], [-1, -2.5], [1, -2.5], [10, 6]];
    const nc = (method: MethodKind, poly: number | undefined, warnings: string[], seed = 2): MethodReport =>
      polyResult(method, POLY, { fos: poly ?? seed, warnings, search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 9, seed_fos: seed, ...(poly === undefined ? {} : { polyline_fos: poly }) } } });
    /** El resultado de un método de la búsqueda cuya superficie final es un círculo (la polilínea no mejoró al semilla). */
    const circleOfNc = (method: MethodKind, seed: number, warnings: string[]): MethodReport =>
      circleResult(method, arcThroughBack(-2.2), { fos: seed, warnings, search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 9, seed_fos: seed } } });
    const CODES = ['negative_lambda', 'multiple_admissible_roots', 'negative_effective_normal', 'negative_effective_normal_major', 'interslice_shear_exceeds_strength', 'non_circular_global_tension_rejected'];

    it('los textos: la frase de siempre y la línea fija', () => {
      expect(ENGINE_FLAGGED_TEXT).toBe('El motor marcó esta búsqueda con avisos (ver Diagnósticos): tome el FS como indicio de un mecanismo a revisar, no como el FS de diseño.');
      expect(NON_CIRCULAR_FIXED_TEXT).toBe('Búsqueda no circular: el FS es sensible a la discretización; repita con otro número de dovelas antes de usarlo.');
      expect(NON_CIRCULAR_FLAG_CODES).toEqual(CODES);
    });

    it('cada uno de los seis códigos, sea nota o aviso, agrega la frase (con el motor, solo `negative_effective_normal_major` y la combinación λ negativo con él eran «aviso»)', () => {
      for (const code of CODES) {
        const t = text(report(nc('spencer', 1.11, [code])));
        expect(t.search, code).toContain(ENGINE_FLAGGED_TEXT);
      }
    });

    it('`non_circular_large_change` por sí solo no es uno de los códigos: sin frase', () => {
      expect(text(report(nc('spencer', 1.11, ['non_circular_large_change']))).search).not.toContain(ENGINE_FLAGGED_TEXT);
      expect(text(report(nc('spencer', 1.11, []))).search).not.toContain(ENGINE_FLAGGED_TEXT);
    });

    it('un método con el código y el mínimo de otro método de la misma búsqueda: la frase va', () => {
      const t = text(report(nc('spencer', 1.11, ['negative_lambda']), nc('morgenstern_price', 1.05, ['non_circular_large_change'])));
      expect(t.search).toContain('(Morgenstern-Price, superficie no circular)');
      expect(t.search).toContain(ENGINE_FLAGGED_TEXT);
    });

    it('R-2-07: se clasifica por la búsqueda, no por la forma final: un método cuyo resultado es un círculo pero trae el código de la búsqueda no circular también cuenta', () => {
      // Spencer terminó en un círculo (sin polilínea admisible) con `negative_lambda`; M-P dio la polilínea mínima sin códigos.
      const r = report(circleOfNc('spencer', 1.5, ['negative_lambda']), nc('morgenstern_price', 1.05, []));
      const t = text(r);
      expect(t.search).toContain('(Morgenstern-Price, superficie no circular)');
      expect(t.search).toContain(ENGINE_FLAGGED_TEXT);
    });

    it('el mínimo es el círculo semilla: la frase mira los métodos de la búsqueda no circular, aunque la polilínea no ganara', () => {
      const withSeed = (method: MethodKind, seed: number, poly: number, warnings: string[]): MethodReport =>
        polyResult(method, POLY, { fos: poly, warnings, search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 9, seed_fos: seed, polyline_fos: poly } } });
      const t = text(report(withSeed('spencer', 1.5, 1.6, ['negative_lambda']), withSeed('morgenstern_price', 1.55, 1.7, [])));
      expect(t.search).toContain('(Spencer, superficie circular)');
      expect(t.search).toContain(ENGINE_FLAGGED_TEXT);
      expect(t.searchNote).toBeNull(); // el mínimo no es no circular: no lleva la línea fija
    });

    it('todo mínimo no circular lleva siempre la línea fija, con o sin avisos', () => {
      for (const warnings of [[], ['non_circular_large_change'], ['negative_lambda']]) {
        const t = text(report(nc('spencer', 1.11, warnings)));
        expect(t.searchNote, warnings.join()).toBe(NON_CIRCULAR_FIXED_TEXT);
      }
    });

    it('sin búsqueda no circular no hay línea de búsqueda, frase ni línea fija', () => {
      const t = text(report(circleResult('bishop', arcThroughBack(-2.2), { fos: 2, warnings: ['negative_effective_normal_major'] })));
      expect(t.search).toBeNull();
      expect(t.searchNote).toBeNull();
    });

    it('con el resultado bloqueado no se da el mínimo: ni frase ni línea fija', () => {
      const blocked = polyResult('spencer', POLY, { fos: 1.1, warnings: ['negative_lambda'], search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 9, seed_fos: 2, polyline_fos: 1.1 } } }, RIGID);
      const t = text(report(blocked));
      expect(t.blocked).toBe(true);
      expect(t.search).toBeNull();
      expect(t.searchNote).toBeNull();
    });

    it('el Informe y el PDF llevan los dos: la línea del mínimo con la frase, y la línea fija', () => {
      const r = report(nc('spencer', 1.11, ['negative_lambda']));
      const review = reviewWall(BERLIN, r, ctx())!;
      const paragraphs = reviewSection(review, reviewText(review, BERLIN, r, 'x')).paragraphs;
      const i = paragraphs.findIndex((p) => p.startsWith('FS mínimo de esta corrida'));
      expect(paragraphs[i]!.endsWith(ENGINE_FLAGGED_TEXT)).toBe(true);
      expect(paragraphs[i + 1]).toBe(NON_CIRCULAR_FIXED_TEXT);
    });
  });

});
