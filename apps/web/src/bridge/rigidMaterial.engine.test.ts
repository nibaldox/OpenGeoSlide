// MB-E33.1 con el motor real. Los documentos son los de la lente W de la revisión RMD: el talud del berlinés de FHWA con H = 9,8 m y k_h = 0,01
// (`fixtures/fhwa_h98_kh_cambiado.ogs.json`: 4 de 49 bases en el material del muro) con la identidad del material rígido alterada
// (`id-alterado.ogs.json`: R-W-01, bloquea por las propiedades; `nombre-alterado`; propiedades editadas con id y nombre), y un suelo propio con
// el id reservado (`suelo.py`: R-W-06, no bloquea).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import acads1a from '../examples/acads1a.json';
import type { Material, Model } from '../engine/types';
import { analyzeWithWasm, slopeWasmBuilt } from './slopeWasm.testutil';
import { RIGID_NAME } from './rows';
import { BLOCKED_NO_ORIGIN_TEXT, buildWallReview, reviewSection } from './wallReview';

const base = JSON.parse(readFileSync(new URL('./fixtures/fhwa_h98_kh_cambiado.ogs.json', import.meta.url), 'utf8')) as Model;
const acads = (acads1a as unknown as { model: Model }).model;

/** El talud del puente con el material rígido (índice 2) editado y, si se pide, con otro id (las regiones lo siguen). */
function edited(edit: Partial<Material>): Model {
  const rigid = base.materials[2]!;
  const next = { ...rigid, ...edit } as Material;
  return {
    ...base,
    materials: base.materials.map((m) => (m.id === rigid.id ? next : m)),
    regions: base.regions.map((r) => (r.material === rigid.id ? { ...r, material: next.id } : r)),
  };
}
const review = async (model: Model) => {
  const report = await analyzeWithWasm(model);
  const index = model.materials.findIndex((m) => m.id === (edited({}).materials[2]!.id));
  return { report, index, result: buildWallReview(null, model, { report, doc: model }, true) };
};

describe.skipIf(!slopeWasmBuilt)('MB-E33.1 · el muro rígido sin origen, con el motor real', () => {
  it('control: el talud del puente, tal cual, bloquea (tres métodos, 4 bases en el muro)', async () => {
    const { report, result } = await review(base);
    const rigid = base.materials.findIndex((m) => m.id === 'muro-rigido');
    for (const r of report.results) expect(r.slices.filter((s) => s.material === rigid).length, r.method).toBeGreaterThan(0);
    expect(result!.review.status).toBe('blocked');
    expect(result!.review.crossing).toEqual(['bishop', 'spencer', 'morgenstern_price']);
  }, 120_000);

  it('R-W-01 · id-alterado: otro id y la misma física bloquean igual (por las propiedades), y el Informe dice «FS no válido»', async () => {
    const model = edited({ id: 'estructura' });
    const { report, result } = await review(model);
    const idx = model.materials.findIndex((m) => m.id === 'estructura');
    for (const r of report.results) expect(r.slices.filter((s) => s.material === idx).length, r.method).toBeGreaterThan(0);
    expect(result!.review.status).toBe('blocked');
    expect(result!.review.crossing).toEqual(['bishop', 'spencer', 'morgenstern_price']);
    expect(result!.text.status).toBe(BLOCKED_NO_ORIGIN_TEXT);
    expect(reviewSection(result!.review, result!.text).methods.map((m) => m.fs)).toEqual(['FS no válido', 'FS no válido', 'FS no válido']);
  }, 120_000);

  it('nombre alterado (con el id): bloquea por las propiedades y por el id', async () => {
    const { result } = await review(edited({ name: 'Hormigón armado' }));
    expect(result!.review.status).toBe('blocked');
  }, 120_000);

  it('id y nombre del puente con las propiedades editadas (c′ = 0): bloquea por el id y el nombre', async () => {
    const model = edited({ cohesion: 0, friction_angle: 45 });
    const { report, index, result } = await review(model);
    expect(report.results.every((r) => r.slices.some((s) => s.material === index))).toBe(true);
    expect(model.materials[2]).toMatchObject({ id: 'muro-rigido', name: RIGID_NAME, cohesion: 0 });
    expect(result!.review.status).toBe('blocked');
  }, 120_000);

  it('otro id con las propiedades editadas: es modelar otro material, la garantía declarada (no bloquea)', async () => {
    const { report, result } = await review(edited({ id: 'estructura', cohesion: 0, friction_angle: 45 }));
    expect(report.results.every((r) => r.status === 'converged')).toBe(true);
    expect(result).toBeNull();
  }, 120_000);

  it('R-W-06 · suelo propio con el id reservado: ningún bloqueo, y el cálculo es el de un talud cualquiera', async () => {
    const soil: Material = { ...acads.materials[0]!, id: 'muro-rigido', name: 'Arena natural' };
    const model: Model = { ...acads, materials: [soil], regions: acads.regions.map((r) => ({ ...r, material: 'muro-rigido' })) };
    const report = await analyzeWithWasm(model);
    expect(report.results.every((r) => r.slices.every((s) => s.material === 0))).toBe(true);
    expect(buildWallReview(null, model, { report, doc: model }, true)).toBeNull();
  }, 120_000);
});
