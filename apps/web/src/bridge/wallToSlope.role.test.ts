// MB-E35.4: el puente muro → talud escribe `role: "rigid_wall"` en el material rígido que crea (el hormigón del voladizo, la franja del berlinés y la de la tablestaca), y el documento
// toma la versión mínima, la 0.9. La revisión y `slopeToWall` reconocen el muro con el mismo predicado. El FS no cambia (el rol no cambia la física: se contrasta con el motor real).
import { describe, expect, it } from 'vitest';
import { validateLocal } from '../editor/state/validateLocal';
import { analyzeWithWasm, slopeWasmBuilt } from './slopeWasm.testutil';
import { canonicalDoc, minimalVersion, openOgsJson, saveOgsJson } from '../io/ogsJson';
import type { Material, Model } from '../engine/types';
import { WALL_EXAMPLES } from '../wall/examples';
import { RIGID_MATERIAL_ID, isRigidMaterial } from './rigidMaterial';
import { slopeToWall } from './slopeToWall';
import { wallToSlope, type WallToSlopeResult } from './wallToSlope';

const example = (file: string): Record<string, unknown> => JSON.parse(WALL_EXAMPLES.find((e) => e.file === file)!.text) as Record<string, unknown>;
const FHWA_REPORT = {
  design: { embedment_adopted: 2.0, unbonded_length: [5.737210278641188, 4.5], bond_length: [9.0, 9.0], design_load: [436.09012570524084, 445.52724151906364], inclination: 15.0, spacing: 2.5 },
};
const S2_REPORT = { seismic: { kh_limit: 0.6407830910003054, rows: Array.from({ length: 15 }, (_, i) => ({ kh: Math.round(i * 5) / 100, status: i <= 12 ? 'ok' : 'no_solution' })) } };
const DAS_REPORT = { sheet_pile: { embedment_adopted: 5.402678764696016 } };

/** Cada tipo de muro con su documento de ejemplo: el berlinés, el voladizo (dos), la tablestaca (dos). */
const CASES: [string, string, object][] = [
  ['berlinés (FHWA)', 'fhwa_ejemplo_1', FHWA_REPORT],
  ['voladizo (Craig)', 'craig_ejemplo_6_4', {}],
  ['voladizo con sismo (S2)', 'sintetico_s2_muro', S2_REPORT],
  ['tablestaca (Das)', 'das_tablestaca', DAS_REPORT],
  ['tablestaca con agua (S3)', 'sintetico_s3_tablestaca', DAS_REPORT],
];
const seedOf = (file: string, report: object) => {
  const r: WallToSlopeResult = wallToSlope(example(file), report);
  expect(r.blockers, r.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ')).toBe(0);
  return r.seed!;
};

describe('MB-E35.4 · el material rígido que crea el puente lleva el rol', () => {
  for (const [label, file, report] of CASES) {
    describe(label, () => {
      const seed = seedOf(file, report);
      const wall = seed.model.materials.filter((m) => m.role !== undefined && m.role !== null);

      it('exactamente un material con `role: "rigid_wall"`, el rígido del puente (id reservado), y ningún suelo lo lleva', () => {
        expect(wall.map((m) => [m.id, m.role])).toEqual([[RIGID_MATERIAL_ID, 'rigid_wall']]);
        expect(seed.model.materials.filter((m) => m.id !== RIGID_MATERIAL_ID).every((m) => m.role === undefined)).toBe(true);
      });

      it('el documento queda en la versión 0.9 (la mínima que exige el rol), sin errores locales, y se guarda con `role` después de `name`', () => {
        expect(seed.model.version).toBe('0.9');
        expect(seed.model.version).toBe(minimalVersion(seed.model));
        expect(validateLocal(seed.model).filter((i) => i.severity === 'error')).toEqual([]);
        const saved = JSON.parse(saveOgsJson(seed.model)) as { version: string; materials: Record<string, unknown>[] };
        expect(saved.version).toBe('0.9');
        const rigid = saved.materials.find((m) => m.id === RIGID_MATERIAL_ID)!;
        expect(Object.keys(rigid).slice(0, 3)).toEqual(['id', 'name', 'role']);
        expect(rigid.role).toBe('rigid_wall');
        expect(saved.materials.filter((m) => m.role !== undefined)).toHaveLength(1);
      });

      it('el archivo guardado se abre sin pérdida (ida y vuelta)', () => {
        const text = saveOgsJson(seed.model);
        const opened = openOgsJson(text);
        expect(opened.issues.filter((i) => i.severity === 'error')).toEqual([]);
        expect(saveOgsJson(opened.doc!)).toBe(text);
        expect(canonicalDoc(opened.doc!).materials.find((m) => m.id === RIGID_MATERIAL_ID)?.role).toBe('rigid_wall');
      });

      it('la revisión y slopeToWall reconocen el muro con el predicado (modo del rol): el rígido es el muro, y el puente se niega a diseñar otro muro desde él', () => {
        const rigid = seed.model.materials.find((m) => m.id === RIGID_MATERIAL_ID)!;
        expect(isRigidMaterial(rigid, seed.model.units, seed.model.materials)).toBe(true);
        for (const m of seed.model.materials.filter((x) => x.id !== RIGID_MATERIAL_ID)) expect(isRigidMaterial(m, seed.model.units, seed.model.materials), m.id).toBe(false);
        expect(slopeToWall(seed.model, 'soldier_pile_lagging').rows.some((r) => r.id === 'from-wall' && r.status === 'block')).toBe(true);
      });
    });
  }

  it('un suelo propio de 5000/45 en un documento del puente no es muro (la revisión no lo bloquea) y el muro del puente sí', () => {
    const seed = seedOf('fhwa_ejemplo_1', FHWA_REPORT);
    const own: Material = { id: 'roca-propia', name: 'Roca propia', model: 'mohr_coulomb', unit_weight: 25, cohesion: 5000, friction_angle: 45 };
    const materials = [...seed.model.materials, own];
    expect(isRigidMaterial(own, 'SI', materials)).toBe(false);
    expect(isRigidMaterial(materials.find((m) => m.id === RIGID_MATERIAL_ID)!, 'SI', materials)).toBe(true);
  });
});

describe.skipIf(!slopeWasmBuilt)('MB-E35.4 · el FS del puente no cambia con el rol (el motor real)', () => {
  for (const [label, file, report] of CASES.slice(0, 4)) {
    it(`${label}: el mismo FS y las mismas dovelas con y sin rol`, async () => {
      const seed = seedOf(file, report);
      const withRole = JSON.parse(saveOgsJson(seed.model)) as Model;
      const { role: _role, ...bare } = withRole.materials.find((m) => m.id === RIGID_MATERIAL_ID)!;
      const without = { ...withRole, version: '0.4', materials: withRole.materials.map((m) => (m.id === RIGID_MATERIAL_ID ? (bare as Material) : m)) } as Model;
      // Con una búsqueda corta para que el contraste sea rápido; el motor es el mismo en los dos.
      const quick = (m: Model): Model => ({ ...m, analysis: { ...m.analysis, methods: ['bishop'], search: m.analysis.search ? { ...m.analysis.search, n_entry: 6, n_exit: 6, n_radius: 6 } : m.analysis.search } }) as Model;
      const [a, b] = await Promise.all([analyzeWithWasm(quick(withRole)), analyzeWithWasm(quick(without))]);
      expect(a.results[0]!.fos).toBe(b.results[0]!.fos);
      expect(a.results[0]!.slices).toEqual(b.results[0]!.slices);
      expect(a.results[0]!.warnings.filter((w) => w !== 'rigid_wall_crossed')).toEqual(b.results[0]!.warnings);
    }, 120_000);
  }
});
