// `bridgeAnchoredWall`: la integración mínima del puente muro anclado 0.3 → talud 0.10 (MB3-D2, paso 3), verificable sin interfaz. Devuelve el talud,
// las notas y, si se pide, el cortante requerido; sin capacidad de corte dada, el talud lleva el cortante requerido, rotulado como tal (E6 D-3).
// Sin motor: el cortante requerido se prueba con las curvas sintéticas del fixture del prototipo.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bridgeAnchoredWall } from './anchoredWall';
import { BridgeCancelledError, requiredShear, type Evaluate, type MethodOutcome } from './requiredShear03';
import { BridgeError, slopeFromWallWithNotes } from './wallToSlope03';

interface Curve {
  a: number;
  b: number;
  cap?: number;
  converges?: boolean;
}
interface Fixture {
  cases: { id: string; input: Record<string, any>; params: Record<string, unknown>; report: Record<string, any> }[];
  required_shear: { id: string; curves: Record<string, Curve>; fs_target: number; options: Record<string, unknown> }[];
}
const fixture = JSON.parse(readFileSync(new URL('../../../../verification/wall/prototypes/data/mb3_bridge_fixture.json', import.meta.url), 'utf8')) as Fixture;
const first = fixture.cases[0]!;
const curves = (id: string): Record<string, Curve> => fixture.required_shear.find((c) => c.id === id)!.curves;

function fake(cv: Record<string, Curve>): { evaluate: Evaluate; calls: [number, string[]][] } {
  const calls: [number, string[]][] = [];
  const evaluate: Evaluate = (slope) => {
    const s = slope as unknown as { reinforcements: { force: number }[]; analysis: { methods: string[] } };
    const force = s.reinforcements[0]!.force;
    calls.push([force, [...s.analysis.methods]]);
    return Promise.resolve(
      s.analysis.methods.map((method): MethodOutcome => {
        const c = cv[method]!;
        const fos = c.converges === false ? null : Math.min(c.a + force / c.b, c.cap ?? Infinity);
        return { method, fos, status: fos !== null ? 'converged' : 'not_converged' };
      }),
    );
  };
  return { evaluate, calls };
}
/** El documento del primer caso sin capacidad de corte (ni del documento ni del parámetro): lo que el editor de la 0.3 tendrá al principio. */
function withoutShear(): { doc: Record<string, any>; report: Record<string, any> } {
  const doc = structuredClone(first.input);
  delete doc.wall.shear_capacity;
  return { doc, report: structuredClone(first.report) };
}
const forceOf = (slope: any): number => slope.reinforcements[0].force;
/** Los parámetros del caso sin la capacidad ni el empotramiento (los fija cada prueba). */
const baseParams = (): Record<string, unknown> => {
  const { shear_capacity: _s, ...rest } = first.params as Record<string, unknown>;
  return rest;
};

describe('bridgeAnchoredWall: el talud, las notas y, si se pide, el cortante requerido', () => {
  it('con una capacidad dada arma el talud de slopeFromWall, sin llamar al motor ni calcular nada más', async () => {
    const doc = structuredClone(first.input);
    doc.wall.shear_capacity = 640;
    const options = baseParams();
    const out = await bridgeAnchoredWall(doc, first.report, options);
    const direct = slopeFromWallWithNotes(doc, first.report, options);
    expect(out.slope).toEqual(direct.slope);
    expect(out.notes).toEqual(direct.notes);
    expect(out.shear).toEqual({ value: 640, source: 'given' });
    expect(out.required_shear).toBeNull();
    expect(forceOf(out.slope)).toBe(640);
  });

  it('el parámetro shear_capacity manda sobre el del documento y también es «dada»', async () => {
    const doc = structuredClone(first.input);
    doc.wall.shear_capacity = 640;
    const out = await bridgeAnchoredWall(doc, first.report, { shear_capacity: 123 });
    expect(out.shear).toEqual({ value: 123, source: 'given' });
    expect(forceOf(out.slope)).toBe(123);
  });

  it('sin capacidad ni cálculo pedido el puente no inventa una: BridgeError', async () => {
    const { doc, report } = withoutShear();
    await expect(bridgeAnchoredWall(doc, report)).rejects.toThrowError(new BridgeError('wall.shear_capacity: falta; calcule el cortante requerido'));
  });

  it('sin capacidad y con el cálculo pedido, el talud lleva el cortante requerido, rotulado como requerido', async () => {
    const { doc, report } = withoutShear();
    const engine = fake(curves('spencer_gobierna'));
    const out = await bridgeAnchoredWall(doc, report, { required_shear: { evaluate: engine.evaluate } });
    const alone = await requiredShear(doc, report, 1.3, fake(curves('spencer_gobierna')).evaluate);
    expect(out.required_shear!.status).toBe('ok');
    expect(out.required_shear!.shear).toBe(alone.shear);
    expect(out.required_shear!.trace.map((t) => [t.shear, t.fs, t.phase])).toEqual(alone.trace.map((t) => [t.shear, t.fs, t.phase]));
    expect(out.shear).toEqual({ value: alone.shear, source: 'required' });
    expect(forceOf(out.slope)).toBe(alone.shear);
    expect(engine.calls).toHaveLength(alone.evaluations); // el talud final no vuelve a evaluarse
    const label = out.notes.find((n) => n.includes('requerido'))!;
    expect(label).toContain(String(Number(alone.shear!.toFixed(2))).replace('.', ','));
    expect(label).toContain('1,3');
    expect(label).toContain('no es una capacidad');
    expect((out.slope!.meta as { notes: string }).notes.endsWith(label)).toBe(true);
  });

  it('el objetivo, la tolerancia y la cota del cálculo son los del diálogo (fs_target, tol, start)', async () => {
    const { doc, report } = withoutShear();
    const out = await bridgeAnchoredWall(doc, report, { required_shear: { evaluate: fake(curves('objetivo_y_tolerancia')).evaluate, fs_target: 1.45, tol: 0.25, start: 50 } });
    const alone = await requiredShear(doc, report, 1.45, fake(curves('objetivo_y_tolerancia')).evaluate, { tol: 0.25, start: 50 });
    expect(out.required_shear!.shear).toBe(alone.shear);
    expect(out.notes.join(' ')).toContain('1,45');
  });

  it('si el talud ya cumple sin el muro, el cortante es 0 y se dice', async () => {
    const { doc, report } = withoutShear();
    const out = await bridgeAnchoredWall(doc, report, { required_shear: { evaluate: fake(curves('ya_cumple')).evaluate } });
    expect(out.required_shear!.status).toBe('already_met');
    expect(out.shear).toEqual({ value: 0, source: 'required' });
    expect(forceOf(out.slope)).toBe(0);
    expect(out.notes.join(' ')).toContain('ya cumple');
  });

  it('si ningún cortante basta (unreachable) no hay talud con un valor inventado: slope es null y el resultado trae la traza', async () => {
    const { doc, report } = withoutShear();
    const out = await bridgeAnchoredWall(doc, report, { required_shear: { evaluate: fake(curves('meseta_en_la_fase_1')).evaluate, f_max: 1000 } });
    expect(out.required_shear!.status).toBe('unreachable');
    expect(out.slope).toBeNull();
    expect(out.shear).toBeNull();
    expect(out.required_shear!.trace.length).toBeGreaterThan(2);
    expect(out.notes.join(' ')).toContain('Ningún cortante');
  });

  it('con una capacidad dada y el cálculo pedido, el talud lleva la dada y el requerido se informa aparte', async () => {
    const doc = structuredClone(first.input);
    doc.wall.shear_capacity = 40;
    const out = await bridgeAnchoredWall(doc, first.report, { required_shear: { evaluate: fake(curves('spencer_gobierna')).evaluate } });
    expect(out.shear).toEqual({ value: 40, source: 'given' });
    expect(forceOf(out.slope)).toBe(40);
    expect(out.required_shear!.status).toBe('ok');
    expect(out.required_shear!.shear).not.toBe(40);
    expect((out.slope!.meta as { notes: string }).notes).not.toContain('requerido');
  });

  it('el empotramiento y la búsqueda llegan al talud final y a cada corrida', async () => {
    const { doc, report } = withoutShear();
    const slopes: number[] = [];
    const engine = fake(curves('bishop_gobierna'));
    const evaluate: Evaluate = (slope) => {
      slopes.push((slope as any).reinforcements[0].y2);
      return engine.evaluate(slope);
    };
    const out = await bridgeAnchoredWall(doc, report, { embedment: 5, search: { n_entry: 8 }, required_shear: { evaluate } });
    expect((out.slope as any).reinforcements[0].y2).toBe(-5);
    expect(slopes.every((y2) => y2 === -5)).toBe(true);
    expect((out.slope as any).analysis.search.n_entry).toBe(8);
  });

  it('la cancelación del cálculo rechaza con BridgeCancelledError y no devuelve un talud', async () => {
    const { doc, report } = withoutShear();
    const controller = new AbortController();
    const promise = bridgeAnchoredWall(doc, report, {
      required_shear: { evaluate: fake(curves('spencer_gobierna')).evaluate, signal: controller.signal, onProgress: (p) => p.evaluation === 2 && controller.abort() },
    });
    await expect(promise).rejects.toBeInstanceOf(BridgeCancelledError);
  });

  it('los datos inválidos del documento siguen siendo error antes de llamar al motor', async () => {
    const { doc, report } = withoutShear();
    const engine = fake(curves('spencer_gobierna'));
    doc.ground.strata[0].cohesion = 5;
    await expect(bridgeAnchoredWall(doc, report, { required_shear: { evaluate: engine.evaluate } })).rejects.toMatchObject({ name: 'ModelError' });
    expect(engine.calls).toEqual([]);
  });

  it('un objetivo de FS inválido es BridgeError', async () => {
    const { doc, report } = withoutShear();
    await expect(bridgeAnchoredWall(doc, report, { required_shear: { evaluate: fake(curves('spencer_gobierna')).evaluate, fs_target: 0 } })).rejects.toThrowError(
      new BridgeError('fs_target: debe ser un número finito > 0'),
    );
  });
});
