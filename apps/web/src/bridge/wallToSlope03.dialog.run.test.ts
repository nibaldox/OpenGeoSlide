// Sesión del puente 0.3 del diálogo (MB3-E9 E-6): el `EngineClient` PROPIO del diálogo, un cálculo a la vez con su `AbortController`, «Cancelar» que deja la
// sesión usable, y `dispose()` al cerrar (con un cálculo en curso lo cancela). Se prueba con workers falsos: el motor real va en `wallToSlope03.dialog.engine.test.ts`.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { wallDocument } from './wallToSlope03';
import { bridgeInput, factsOf, initialForm, type DialogForm } from './wallToSlope03.dialog';
import { type Outcome } from './wallToSlope03.dialog.run';
import { answer, expectEditorUntouched, setup, tick } from './wallToSlope03.dialog.testutil';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const FHWA = read('../../../../crates/ogs-wall/tests/data/mb3a_fhwa_ejemplo_1.ogw.json');
const REPORT = JSON.parse(read('../wall/anchored/fixtures/fhwa_ejemplo_1.report.json')) as unknown;

const facts = factsOf(FHWA)!;
const form = (over: Partial<DialogForm> = {}): DialogForm => ({ ...initialForm(facts), ...over });
const input = (over: Partial<DialogForm> = {}) => bridgeInput(JSON.parse(FHWA) as Record<string, unknown>, form(over), facts);

describe('BridgeSession · cliente propio', () => {
  it('crea su EngineClient al abrirse (un worker) y lo libera con dispose(): el worker se termina', () => {
    const s = setup();
    expect(s.workers).toHaveLength(1);
    expect(s.workers[0]!.port.terminated).toBe(false);
    s.session.dispose();
    expect(s.workers[0]!.port.terminated).toBe(true);
    expect(s.workers).toHaveLength(1);
    s.editorClient.dispose();
  });

  it('calcula el cortante requerido en SU worker, con el progreso por evaluación; el worker del editor no recibe nada', async () => {
    const s = setup();
    const progress: { evaluation: number; phase: number; shear: number; fs: number }[] = [];
    const outcome = await s.session.run(input(), REPORT, (p) => progress.push(p));
    expect(outcome.kind).toBe('done');
    const out = (outcome as Extract<Outcome, { kind: 'done' }>).result;
    expect(out.required_shear!.status).toBe('ok');
    expect(out.required_shear!.shear!).toBeGreaterThan(119);
    expect(out.required_shear!.shear!).toBeLessThan(121.5);
    expect(out.shear).toEqual({ value: out.required_shear!.shear, source: 'required' });
    expect(progress.length).toBe(out.required_shear!.evaluations);
    expect(progress.map((p) => p.evaluation)).toEqual(progress.map((_, i) => i + 1));
    expect(new Set(progress.map((p) => p.phase))).toEqual(new Set([1, 2]));
    expect(s.workers[0]!.sent.every((r) => r.type === 'analyze')).toBe(true);
    expect(s.workers[0]!.sent.length).toBe(progress.length);
    await expectEditorUntouched(s, expect);
    s.session.dispose();
    s.editorClient.dispose();
  });

  it('«dado»: sin cálculo requerido, el motor no se usa y el talud lleva el cortante dado', async () => {
    const s = setup();
    const doc = JSON.parse(FHWA) as { wall: Record<string, unknown> };
    doc.wall.shear_capacity = 90;
    const f = factsOf(JSON.stringify(doc))!;
    const outcome = await s.session.run(bridgeInput(doc, initialForm(f), f), REPORT, () => {});
    expect(outcome.kind).toBe('done');
    expect((outcome as Extract<Outcome, { kind: 'done' }>).result.shear).toEqual({ value: 90, source: 'given' });
    expect(s.workers[0]!.sent).toEqual([]);
    s.session.dispose();
    s.editorClient.dispose();
  });

  it('«Cancelar» a mitad: resultado «cancelled», termina SU worker (y crea otro), deja el del editor con su análisis, y la sesión sigue sirviendo', async () => {
    // el motor retiene la respuesta de la tercera petición (de todas las que llegan, a cualquiera de sus workers)
    let calls = 0;
    const s = setup((request) => (++calls === 3 ? undefined : answer(request)));
    const progress: number[] = [];
    const running = s.session.run(input(), REPORT, (p) => progress.push(p.evaluation));
    for (let i = 0; i < 50 && s.workers[0]!.held.length === 0; i += 1) await tick();
    expect(progress).toEqual([1, 2]);
    expect(s.session.running).toBe(true);
    s.session.cancel();
    expect(await running).toEqual({ kind: 'cancelled' });
    expect(s.session.running).toBe(false);
    expect(s.workers[0]!.port.terminated).toBe(true);
    expect(s.workers).toHaveLength(2); // `EngineClient.cancel()` recreó el worker propio
    expect(s.workers[1]!.port.terminated).toBe(false);
    await expectEditorUntouched(s, expect);
    // otro cálculo después de cancelar
    const again = await s.session.run(input(), REPORT, () => {});
    expect(again.kind).toBe('done');
    s.session.dispose();
    s.editorClient.dispose();
  });

  it('cerrar con un cálculo en curso lo cancela y libera el worker, sin crear otro', async () => {
    const s = setup(() => undefined); // el worker no contesta nunca
    const running = s.session.run(input(), REPORT, () => {});
    for (let i = 0; i < 50 && s.workers[0]!.held.length === 0; i += 1) await tick();
    s.session.dispose();
    expect(await running).toEqual({ kind: 'cancelled' });
    expect(s.workers).toHaveLength(1);
    expect(s.workers[0]!.port.terminated).toBe(true);
    await expectEditorUntouched(s, expect);
    s.editorClient.dispose();
  });

  it('un cálculo nuevo con otro en curso cancela el anterior', async () => {
    let calls = 0;
    const s = setup((request) => (++calls === 2 ? undefined : answer(request)));
    const first = s.session.run(input(), REPORT, () => {});
    for (let i = 0; i < 50 && s.workers[0]!.held.length === 0; i += 1) await tick();
    const second = s.session.run(input(), REPORT, () => {});
    expect(await first).toEqual({ kind: 'cancelled' });
    expect((await second).kind).toBe('done');
    s.session.dispose();
    s.editorClient.dispose();
  });

  it('después de dispose(), run() no calcula: «cancelled»', async () => {
    const s = setup();
    s.session.dispose();
    expect(await s.session.run(input(), REPORT, () => {})).toEqual({ kind: 'cancelled' });
    expect(s.workers).toHaveLength(1);
    s.editorClient.dispose();
  });

  it('un documento inválido da «error» con el ModelError del puente', async () => {
    const s = setup();
    const doc = JSON.parse(FHWA) as { ground: { strata: { top_depth: number }[] } };
    doc.ground.strata[0]!.top_depth = 2;
    const outcome = await s.session.run(bridgeInput(doc as never, form(), facts), REPORT, () => {});
    expect(outcome.kind).toBe('error');
    expect((outcome as Extract<Outcome, { kind: 'error' }>).error).toMatchObject({ name: 'ModelError' });
    s.session.dispose();
    s.editorClient.dispose();
  });

  it('un fallo del motor da «error» con un BridgeError «ogs analyze: …»', async () => {
    const s = setup((request) => ({ id: request.id, ok: false, error: 'modelo inválido' }));
    const outcome = await s.session.run(input(), REPORT, () => {});
    expect(outcome.kind).toBe('error');
    const error = (outcome as Extract<Outcome, { kind: 'error' }>).error as Error;
    expect(error.name).toBe('BridgeError');
    expect(error.message).toContain('ogs analyze: modelo inválido');
    s.session.dispose();
    s.editorClient.dispose();
  });
});

// MB3-E18-1: un documento con la tabla 6 de FHWA como `ultimate_transfer` (común y de una fila) llega a calcular el cortante requerido en el diálogo: antes el puente lo
// rechazaba con «debe ser un número finito». El informe es el del motor de muros real (WASM); sin él se omite.
describe.skipIf(!wallWasmBuilt)('BridgeSession · documento con la tabla 6 (MB3-E18-1)', () => {
  it('la tabla 6 común y la de una fila: «done», con el cortante requerido calculado en el worker propio', async () => {
    const doc = JSON.parse(FHWA) as { anchors: { bond: Record<string, unknown>; rows: Record<string, unknown>[] } };
    doc.anchors.bond.ultimate_transfer = { table: 'fhwa_table_6', soil: 'sand', density: 'medium_dense' };
    doc.anchors.rows[0]!.bond = { ultimate_transfer: { table: 'fhwa_table_6', soil: 'sand_and_gravel', density: 'dense', spt_n: 35 } };
    const text = JSON.stringify(doc);
    const f = factsOf(text)!;
    const wall = (await loadRealWallModule())!;
    const report = JSON.parse(wall.wall_design_json(JSON.stringify(wallDocument(doc)))) as unknown;
    const s = setup();
    const outcome = await s.session.run(bridgeInput(doc as never, initialForm(f), f), report, () => {});
    expect(outcome.kind, JSON.stringify(outcome)).toBe('done');
    const out = (outcome as Extract<Outcome, { kind: 'done' }>).result;
    expect(out.required_shear!.status).toBe('ok');
    expect(out.shear!.source).toBe('required');
    s.session.dispose();
    s.editorClient.dispose();
  });
});
