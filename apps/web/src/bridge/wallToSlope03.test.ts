// Reglas del puente muro 0.3 → talud 0.10 que la paridad con el fixture no recorre sola (MB3-D2, E6 D-1 y D-3, E7): los campos del puente
// (`wall.embedment`, `wall.shear_capacity`, `undrained_strength`), `wallDocument` y las cifras que reproducen a Python. Sin motor.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BridgeError,
  clean,
  ModelError,
  normalize,
  slopeFromWall,
  slopeFromWallWithNotes,
  wallDocument,
  type SlopeFromWallOptions,
} from './wallToSlope03';

interface Fixture {
  cases: { id: string; input: Record<string, unknown>; params: SlopeFromWallOptions; report: Record<string, unknown> }[];
}
const fixture = JSON.parse(readFileSync(new URL('../../../../verification/wall/prototypes/data/mb3_bridge_fixture.json', import.meta.url), 'utf8')) as Fixture;

/** Un documento del fixture sin los campos del puente (`wall.embedment`, `wall.shear_capacity`), con su informe. */
function base(): { doc: Record<string, any>; report: Record<string, any> } {
  const c = fixture.cases.find((x) => x.id === 'borde-02')!;
  const doc = structuredClone(c.input) as Record<string, any>;
  delete doc.wall.embedment;
  delete doc.wall.shear_capacity;
  for (const stratum of doc.ground.strata) delete stratum.undrained_strength;
  return { doc, report: structuredClone(c.report) };
}
const wall = (slope: any): any => slope.reinforcements.find((r: any) => r.type === 'sheet_pile');
const withWall = (doc: Record<string, any>, fields: Record<string, unknown>): Record<string, any> => ({ ...doc, wall: { ...doc.wall, ...fields } });
const given = (depth: unknown): unknown => ({ method: 'given', depth });
const COARSE = { search: { n_entry: 8, n_exit: 8, n_radius: 8 } };

describe('wallDocument: el documento que se le pasa al motor (E7)', () => {
  it('lo devuelve tal cual, como copia superficial que no toca el original: conserva embedment given, shear_capacity y undrained_strength', async () => {
    const mod = await import('./wallToSlope03');
    expect('ENGINE_ADMITS_GIVEN' in mod).toBe(false); // el motor admite los campos del puente (D1): no hay interruptor
    const { doc } = base();
    const input = withWall(doc, { embedment: given(4), shear_capacity: 750 });
    input.ground.strata[0].undrained_strength = 40;
    const frozen = JSON.stringify(input);
    const out = wallDocument(input) as Record<string, any>;
    expect(out).toEqual(input);
    expect(out).not.toBe(input); // la raíz es nueva; lo demás se comparte
    expect(out.wall.embedment).toEqual(given(4));
    expect(out.wall.shear_capacity).toBe(750);
    expect(out.ground.strata[0].undrained_strength).toBe(40);
    expect(Object.keys(out.wall)).toEqual(Object.keys(input.wall)); // el orden de las claves no cambia
    out.meta = { id: 'otro' };
    expect(JSON.stringify(input)).toBe(frozen);
  });

  it('{method: "none"}, un número suelto y otro método pasan igual (el motor los juzga con su mensaje); lo que no es un objeto también', () => {
    const { doc } = base();
    expect((wallDocument(withWall(doc, { embedment: { method: 'none' } })) as any).wall.embedment).toEqual({ method: 'none' });
    expect((wallDocument(withWall(doc, { embedment: 4 })) as any).wall.embedment).toBe(4);
    expect((wallDocument(withWall(doc, { embedment: { method: 'free_earth' } })) as any).wall.embedment).toEqual({ method: 'free_earth' });
    expect(wallDocument(null)).toBeNull();
    expect(wallDocument('x')).toBe('x');
  });
});

describe('wall.embedment = { method: "given", depth } (E7)', () => {
  it('el largo sale del documento, el parámetro manda (también 0) y {method: "none"} o ausente valen 0', () => {
    const { doc, report } = base();
    const y2 = (d: unknown, o: SlopeFromWallOptions = {}): number => wall(slopeFromWall(d, report, { shear_capacity: 500, ...COARSE, ...o })).y2;
    expect(y2(doc)).toBe(0);
    expect(y2(withWall(doc, { embedment: given(4) }))).toBe(-4);
    expect(y2(withWall(doc, { embedment: given(4) }), { embedment: 2 })).toBe(-2);
    expect(y2(withWall(doc, { embedment: given(4) }), { embedment: 0 })).toBe(0);
    expect(y2(withWall(doc, { embedment: { method: 'none' } }))).toBe(0);
    expect(y2(withWall(doc, { embedment: given(0) }))).toBe(0);
  });

  it('el empotramiento mueve el modelo: detrás 3(H + D), delante 2(H + D) y hacia abajo D + máx(H, 5)', () => {
    const { doc, report } = base();
    const a = slopeFromWall(withWall(doc, { embedment: given(4) }), report, { shear_capacity: 500 }) as any;
    const search = a.analysis.search;
    expect(search.entry[0]).toBe(-Math.max(3 * (8 + 4), 10));
    expect(search.exit[1]).toBe(Math.max(2 * (8 + 4), 10));
    const bottom = Math.min(...a.regions.flatMap((r: any) => r.polygon.map((p: number[]) => p[1])));
    expect(bottom).toBe(-(4 + Math.max(8, 5)));
  });

  it.each([
    [given(-1), 'wall.embedment.depth: debe ser un número finito ≥ 0 (m bajo el sello)'],
    [given(Number.POSITIVE_INFINITY), 'wall.embedment.depth: debe ser un número finito ≥ 0 (m bajo el sello)'],
    [given(true), 'wall.embedment.depth: debe ser un número finito ≥ 0 (m bajo el sello)'],
    [given('mucho'), 'wall.embedment.depth: debe ser un número finito ≥ 0 (m bajo el sello)'],
    [{ method: 'given' }, 'wall.embedment.depth: debe ser un número finito ≥ 0 (m bajo el sello)'],
    [4, 'wall.embedment: debe ser un objeto ({"method": "none"} o {"method": "given", "depth": m})'],
    [true, 'wall.embedment: debe ser un objeto ({"method": "none"} o {"method": "given", "depth": m})'],
    ['mucho', 'wall.embedment: debe ser un objeto ({"method": "none"} o {"method": "given", "depth": m})'],
    [[3], 'wall.embedment: debe ser un objeto ({"method": "none"} o {"method": "given", "depth": m})'],
    [{ method: 'free_earth' }, 'wall.embedment.method: la 0.3 admite "none" y "given" (el empotramiento no se verifica)'],
  ])('%j es BridgeError: %s', (embedment, message) => {
    const { doc, report } = base();
    expect(() => slopeFromWall(withWall(doc, { embedment, shear_capacity: 500 }), report)).toThrowError(new BridgeError(message));
  });

  it('el parámetro embedment se valida también (≥ 0, finito y un número)', () => {
    const { doc, report } = base();
    for (const bad of [-0.5, Number.NaN, Number.POSITIVE_INFINITY, true as unknown as number, 'x' as unknown as number]) {
      expect(() => slopeFromWall(withWall(doc, { shear_capacity: 500 }), report, { embedment: bad })).toThrowError('embedment: debe ser un número finito ≥ 0');
    }
  });
});

describe('wall.shear_capacity y undrained_strength (E6 D-1 y D-3, E7)', () => {
  it('sale del documento y el parámetro manda (incluido 0, el F = 0 de la bisección); sin ninguna, el puente no inventa una', () => {
    const { doc, report } = base();
    const force = (d: unknown, o: SlopeFromWallOptions = {}): number => wall(slopeFromWall(d, report, { ...COARSE, ...o })).force;
    expect(force(withWall(doc, { shear_capacity: 750 }))).toBe(750);
    expect(force(withWall(doc, { shear_capacity: 750 }), { shear_capacity: 320 })).toBe(320);
    expect(force(withWall(doc, { shear_capacity: 750 }), { shear_capacity: 0 })).toBe(0);
    expect(() => slopeFromWall(doc, report)).toThrowError(new BridgeError('wall.shear_capacity: falta; calcule el cortante requerido'));
  });

  it.each([0, -5, Number.NaN, 'mucho', false])('wall.shear_capacity = %j del documento es BridgeError', (shear) => {
    const { doc, report } = base();
    expect(() => slopeFromWall(withWall(doc, { shear_capacity: shear }), report)).toThrowError(
      new BridgeError('wall.shear_capacity: debe ser un número finito > 0 (kN por metro de muro)'),
    );
  });

  it('strength "undrained" pasa los estratos con c_u al modelo undrained y deja los demás con φ′; sin ningún c_u es BridgeError', () => {
    const { doc, report } = base();
    doc.ground.strata[1].undrained_strength = 70;
    const slope = slopeFromWall(withWall(doc, { shear_capacity: 500 }), report, { strength: 'undrained', ...COARSE }) as any;
    const byId = Object.fromEntries(slope.materials.map((m: any) => [m.id, m]));
    expect(Object.keys(byId['estrato-2'])).toEqual(['id', 'name', 'model', 'unit_weight', 'undrained_strength']);
    expect(byId['estrato-2'].model).toBe('undrained');
    expect(byId['estrato-1'].model).toBe('mohr_coulomb');
    const drained = slopeFromWall(withWall(doc, { shear_capacity: 500 }), report, COARSE) as any;
    expect(drained.materials.every((m: any) => m.model === 'mohr_coulomb')).toBe(true);
    const none = base();
    expect(() => slopeFromWall(withWall(none.doc, { shear_capacity: 500 }), none.report, { strength: 'undrained' })).toThrowError(/pide al menos un estrato con undrained_strength/);
    expect(() => slopeFromWall(withWall(doc, { shear_capacity: 500 }), report, { strength: 'otra' })).toThrowError('strength: debe ser "drained" o "undrained"');
  });
});

describe('la aritmética de Python, en los casos donde JavaScript difiere', () => {
  it('clean redondea a 6 decimales con los empates exactos al par, como round() de Python, y nunca devuelve −0', () => {
    expect(clean(0.0078125)).toBe(0.007812); // Python: round(0.0078125, 6) = 0.007812; toFixed daría 0.007813
    expect(clean(0.0234375)).toBe(0.023438);
    expect(clean(-0.0078125)).toBe(-0.007812);
    expect(clean(5.5 / 128)).toBe(0.042969); // no es un empate
    expect(clean(1.2345675)).toBe(1.234568);
    expect(Object.is(clean(-1e-9), 0)).toBe(true);
    expect(Object.is(clean(-0), 0)).toBe(true);
    expect(clean(8 - 7.9999999999)).toBe(0);
  });

  it('las notas dan los metros con :.2f de Python (0,125 → «0.12», 0,375 → «0.38»)', () => {
    const { doc, report } = base();
    report.rows[0].bulb = { weak_length: 0.125 };
    report.rows[1].bulb = { weak_length: 0.375 };
    const { notes, slope } = slopeFromWallWithNotes(withWall(doc, { shear_capacity: 500 }), report, COARSE);
    expect(notes).toEqual([
      'bond_in_weak_stratum: el bulbo del anclaje A1 pasa 0.12 m por estratos sin adherencia permitida',
      'bond_in_weak_stratum: el bulbo del anclaje A2 pasa 0.38 m por estratos sin adherencia permitida',
    ]);
    expect(slope.meta.notes).toContain(notes.join(' '));
  });

  it('el mensaje del alcance de los anclajes usa :g (5 → «5») y :.2f', () => {
    const { doc, report } = base();
    expect(() => slopeFromWall(withWall(doc, { shear_capacity: 500 }), report, { extent: { back: 5 } })).toThrowError(/^extent\.back: 5 m no cubre el alcance de los anclajes \(\d+\.\d\d m\)$/);
  });
});

describe('el documento 0.3 inválido da ModelError con la ruta del campo (normalize de mb3_proto.py)', () => {
  it.each([
    ['la raíz', () => null, ': la raíz debe ser un objeto'],
    ['version', (d: any) => ({ ...d, version: '0.2' }), 'version: el prototipo solo lee la 0.3'],
    ['wall.height', (d: any) => withWall(d, { height: -1 }), 'wall.height: debe ser > 0.0'],
    ['top_depth', (d: any) => ({ ...d, ground: { ...d.ground, strata: [{ ...d.ground.strata[0], top_depth: 1 }] } }), 'ground.strata[0].top_depth: el primer estrato empieza en 0'],
    ['phi', (d: any) => ({ ...d, ground: { ...d.ground, strata: [{ ...d.ground.strata[0], friction_angle: 90 }] } }), 'ground.strata[0].friction_angle: debe ser ≤ 89.0'],
    ['filas', (d: any) => ({ ...d, anchors: { ...d.anchors, rows: [] } }), 'anchors.rows: debe tener al menos una fila'],
    ['profundidad de la fila', (d: any) => ({ ...d, anchors: { ...d.anchors, rows: [{ depth: 9 }] } }), 'anchors.rows[0].depth: debe ser menor que wall.height'],
    ['agua', (d: any) => ({ ...d, ground: { ...d.ground, water: { table_depth: 2, excavation_depth: 1 } } }), 'ground.water.excavation_depth: debe estar entre table_depth y height (el agua del lado excavado no sube sobre la de atrás)'],
    ['c′', (d: any) => ({ ...d, ground: { ...d.ground, strata: [{ ...d.ground.strata[0], cohesion: 5 }] } }), 'ground.strata[0].cohesion: el prototipo (como la 0.3 propuesta) solo admite c′ = 0'],
  ])('%s', (_label, edit, message) => {
    const { doc, report } = base();
    expect(() => normalize(edit(doc))).toThrowError(new ModelError(message));
    expect(() => slopeFromWall(edit(doc), report, { shear_capacity: 500 })).toThrowError(new ModelError(message));
  });
});
