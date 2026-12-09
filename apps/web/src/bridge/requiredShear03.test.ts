// `requiredShear` en dos fases (MB3-D2, E6 D-4 y E7) con las curvas sintéticas del fixture del prototipo: los 10 casos de `required_shear` (9 de MB3-D2 y el de MB3-E8 D-3) dan las
// mismas llamadas al motor (cortante y métodos, en orden) y el mismo resultado que `mb3_bridge_proto.required_shear`. Más el progreso por
// evaluación, la cancelación, la validación de los argumentos y el adaptador del cliente del motor. Sin motor: el motor real está en
// `requiredShear03.engine.test.ts`.

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  BridgeCancelledError,
  clientEvaluator,
  DEFAULT_FS_TARGET,
  requiredShear,
  type AnalyzeClient,
  type Evaluate,
  type MethodOutcome,
  type RequiredShearOptions,
  type RequiredShearProgress,
} from './requiredShear03';
import { BridgeError } from './wallToSlope03';

interface Curve {
  a: number;
  b: number;
  cap?: number;
  converges?: boolean;
}
interface SyntheticCase {
  id: string;
  curves: Record<string, Curve>;
  fs_target: number;
  options: { f_max?: number; tol?: number; start?: number; methods?: string[] };
  calls: [number, string[]][];
  expected: Record<string, unknown> & { trace: Record<string, unknown>[] };
}
interface Fixture {
  cases: { input: unknown; report: unknown }[];
  required_shear: SyntheticCase[];
}
const fixture = JSON.parse(readFileSync(new URL('../../../../verification/wall/prototypes/data/mb3_bridge_fixture.json', import.meta.url), 'utf8')) as Fixture;
const first = fixture.cases[0]!;

/** El motor falso del generador (`FakeEngine`): FS por método = mín(a + F / b, cap); sin convergencia no hay FS. Guarda `[F, métodos]`. */
function fakeEngine(curves: Record<string, Curve>): { evaluate: Evaluate; calls: [number, string[]][] } {
  const calls: [number, string[]][] = [];
  const evaluate: Evaluate = (slope) => {
    const s = slope as unknown as { reinforcements: { force: number }[]; analysis: { methods: string[] } };
    const force = s.reinforcements[0]!.force;
    const names = [...s.analysis.methods];
    calls.push([force, names]);
    return Promise.resolve(
      names.map((method): MethodOutcome => {
        const c = curves[method]!;
        let fos: number | null = null;
        if (c.converges !== false) {
          const value = c.a + force / c.b;
          fos = c.cap === undefined ? value : Math.min(value, c.cap);
        }
        return { method, fos, status: fos !== null ? 'converged' : 'not_converged' };
      }),
    );
  };
  return { evaluate, calls };
}

const run = (c: SyntheticCase, extra: Partial<RequiredShearOptions> = {}) => {
  const engine = fakeEngine(c.curves);
  const result = requiredShear(first.input, first.report, c.fs_target, engine.evaluate, { ...c.options, ...extra });
  return { engine, result };
};

describe('requiredShear: los 10 casos del fixture con curvas sintéticas (E6 D-4, E7, E8 D-3)', () => {
  it('el fixture trae los 10 casos y los tres estados', () => {
    expect(fixture.required_shear.map((c) => c.id)).toEqual([
      'spencer_gobierna',
      'bishop_gobierna',
      'ya_cumple',
      'bishop_cumple_sin_muro_y_spencer_no',
      'un_metodo_no_converge',
      'meseta_en_la_fase_1',
      'meseta_en_la_fase_2',
      'solo_bishop',
      'objetivo_y_tolerancia',
      'bishop_no_converge_en_la_fase_1',
    ]);
    expect(new Set(fixture.required_shear.map((c) => c.expected.status))).toEqual(new Set(['ok', 'already_met', 'unreachable']));
  });

  it.each(fixture.required_shear.map((c) => [c.id, c] as const))('%s: las mismas llamadas, el mismo resultado y la misma traza que el prototipo', async (_id, c) => {
    const { engine, result: pending } = run(c);
    const result = await pending;
    expect(engine.calls).toEqual(c.calls);
    const { trace, ...expected } = c.expected;
    expect(Object.fromEntries(Object.keys(expected).map((k) => [k, (result as unknown as Record<string, unknown>)[k]]))).toEqual(expected);
    expect(
      result.trace.map((t) => ({ shear: t.shear, fs: t.fs, phase: t.phase, methods: t.methods, not_converged: t.not_converged })),
    ).toEqual(trace);
    expect(result.evaluations).toBe(result.trace.length);
    // E8 D-3: la corrida de solo Bishop sin ningún método convergido no se cuenta ni se traza (no da FS): la repite la de todos los métodos
    const unsolved = c.calls.filter(([, methods]) => methods.length === 1 && methods.every((m) => c.curves[m]!.converges === false)).length;
    expect(result.evaluations).toBe(c.calls.length - unsolved);
    expect(result.seconds).toBeGreaterThanOrEqual(0);
    expect(result.seconds_by_phase.phase1 + result.seconds_by_phase.phase2).toBeLessThanOrEqual(result.seconds + 1e-6);
  });

  it('el costo de las dos fases: con Bishop gobernando, la fase 2 es una sola corrida de los tres métodos', async () => {
    const c = fixture.required_shear.find((x) => x.id === 'bishop_gobierna')!;
    const { result } = run(c);
    const r = await result;
    expect(r.evaluations_by_phase.phase2).toBe(1);
    expect(r.trace.filter((t) => t.phase === 1).every((t) => Object.keys(t.methods).join() === 'bishop')).toBe(true);
    expect(Object.keys(r.trace.at(-1)!.methods)).toEqual(['bishop', 'spencer', 'morgenstern_price']);
  });

  it('un método que no converge se informa siempre y no se descarta en silencio', async () => {
    const c = fixture.required_shear.find((x) => x.id === 'un_metodo_no_converge')!;
    const r = await run(c).result;
    expect(r.not_converged).toEqual([{ method: 'spencer', status: 'not_converged' }]);
    expect(Object.keys(r.trace.at(-1)!.methods)).toEqual(['bishop', 'morgenstern_price']);
  });

  it('sin un método que converja es un BridgeError del motor (E8 D-3: tras repetir ese F con los tres métodos)', async () => {
    const calls: string[][] = [];
    const dead: Evaluate = (slope) => {
      const methods = (slope as unknown as { analysis: { methods: string[] } }).analysis.methods;
      calls.push([...methods]);
      return Promise.resolve(methods.map((method) => ({ method, fos: null, status: 'no_valid_surface' })));
    };
    await expect(requiredShear(first.input, first.report, 1.3, dead)).rejects.toThrowError(
      new BridgeError('ogs analyze: ningún método convergió: bishop no_valid_surface, spencer no_valid_surface, morgenstern_price no_valid_surface'),
    );
    expect(calls).toEqual([['bishop'], ['bishop', 'spencer', 'morgenstern_price']]);
  });

  it('con methods solo Bishop y sin convergencia nada cambia: BridgeError con Bishop y una sola llamada', async () => {
    const calls: string[][] = [];
    const dead: Evaluate = (slope) => {
      const methods = (slope as unknown as { analysis: { methods: string[] } }).analysis.methods;
      calls.push([...methods]);
      return Promise.resolve(methods.map((method) => ({ method, fos: null, status: 'no_valid_surface' })));
    };
    await expect(requiredShear(first.input, first.report, 1.3, dead, { methods: ['bishop'] })).rejects.toThrowError(
      new BridgeError('ogs analyze: ningún método convergió: bishop no_valid_surface'),
    );
    expect(calls).toEqual([['bishop']]);
  });
});

describe('requiredShear: el fallback de la fase 1 cuando Bishop no converge (E8 D-3, H-P3)', () => {
  const c = fixture.required_shear.find((x) => x.id === 'bishop_no_converge_en_la_fase_1')!;

  it('cada F de la fase 1 repite la corrida con los tres métodos, se cuenta y se traza en la fase 1 y la fase 2 la toma de la caché', async () => {
    const { engine, result } = run(c);
    const r = await result;
    expect(r.status).toBe('ok');
    expect(r.evaluations).toBe(r.trace.length);
    expect(r.evaluations_by_phase).toEqual({ phase1: r.evaluations, phase2: 0 });
    expect(engine.calls).toHaveLength(2 * r.evaluations);
    expect(engine.calls.filter((_, i) => i % 2 === 0).every(([, m]) => m.join() === 'bishop')).toBe(true);
    expect(engine.calls.filter((_, i) => i % 2 === 1).every(([, m]) => m.join() === 'bishop,spencer,morgenstern_price')).toBe(true);
    expect(engine.calls.filter((_, i) => i % 2 === 0).map(([f]) => f)).toEqual(engine.calls.filter((_, i) => i % 2 === 1).map(([f]) => f));
    expect(r.trace.every((t) => t.phase === 1 && Object.keys(t.methods).join() === 'spencer,morgenstern_price')).toBe(true);
    expect(r.not_converged).toEqual([{ method: 'bishop', status: 'not_converged' }]);
    expect(new Set(engine.calls.map(([f, m]) => `${f}|${m}`)).size).toBe(engine.calls.length);
  });

  it('solo en los F donde Bishop no converge: con Bishop convergiendo desde F = 60, antes rigen los tres y después Bishop solo', async () => {
    const curves: Record<string, { a: number; b: number }> = { ...c.curves, bishop: { a: 0.5, b: 100 } };
    const calls: [number, string[]][] = [];
    const evaluate: Evaluate = (slope) => {
      const s = slope as unknown as { reinforcements: { force: number }[]; analysis: { methods: string[] } };
      const force = s.reinforcements[0]!.force;
      calls.push([force, [...s.analysis.methods]]);
      return Promise.resolve(
        s.analysis.methods.map((method): MethodOutcome => {
          const k = curves[method]!;
          const fos = method === 'bishop' && force < 60 ? null : k.a + force / k.b;
          return { method, fos, status: fos === null ? 'not_converged' : 'converged' };
        }),
      );
    };
    const r = await requiredShear(first.input, first.report, 1.3, evaluate);
    expect(r.status).toBe('ok');
    const fallback = r.trace.filter((t) => t.phase === 1 && !('bishop' in t.methods));
    expect(fallback.length).toBeGreaterThan(0);
    expect(fallback.every((t) => t.shear < 60)).toBe(true);
    expect(r.trace.filter((t) => t.phase === 1 && t.shear >= 60).every((t) => Object.keys(t.methods).join() === 'bishop')).toBe(true);
    expect(new Set(calls.map(([f, m]) => `${f}|${m}`)).size).toBe(calls.length);
  });

  it('sin cota en la fase 1 con el fallback es unreachable y informa los métodos que no convergieron', async () => {
    const curves = { ...c.curves, spencer: { a: 0.6, b: 130, cap: 1.25 } };
    const engine = fakeEngine(curves);
    const r = await requiredShear(first.input, first.report, 1.3, engine.evaluate, { f_max: 1000 });
    expect(r.status).toBe('unreachable');
    expect(r.shear).toBeNull();
    expect(r.fs).toBeCloseTo(1.25, 12);
    expect(r.trace.every((t) => t.phase === 1)).toBe(true);
    expect(r.trace.at(-1)!.shear).toBe(1000);
    expect(r.not_converged).toEqual([{ method: 'bishop', status: 'not_converged' }]);
  });
});

describe('requiredShear: progreso, cancelación y argumentos', () => {
  const c = fixture.required_shear.find((x) => x.id === 'spencer_gobierna')!;

  it('avisa una vez por evaluación, con el cortante, el FS y la fase, en orden', async () => {
    const seen: RequiredShearProgress[] = [];
    const { result } = run(c, { onProgress: (p) => seen.push(p) });
    const r = await result;
    expect(seen).toHaveLength(r.evaluations);
    expect(seen.map((p) => p.evaluation)).toEqual(seen.map((_, i) => i + 1));
    expect(seen.map((p) => [p.shear, p.fs, p.phase])).toEqual(r.trace.map((t) => [t.shear, t.fs, t.phase]));
    expect(seen.every((p) => p.seconds >= 0)).toBe(true);
  });

  it('ninguna llamada al motor se repite (la caché por cortante y métodos) y cada una avisa una vez', async () => {
    const solo = fixture.required_shear.find((x) => x.id === 'solo_bishop')!;
    const seen: number[] = [];
    const { engine, result } = run(solo, { onProgress: (p) => seen.push(p.evaluation) });
    const r = await result;
    expect(engine.calls).toHaveLength(r.evaluations);
    expect(new Set(engine.calls.map(([f, m]) => `${f}|${m}`)).size).toBe(engine.calls.length);
    expect(seen).toHaveLength(r.evaluations);
  });

  it('la cancelación corta antes de la siguiente evaluación y no devuelve un resultado a medias', async () => {
    const controller = new AbortController();
    const engine = fakeEngine(c.curves);
    const promise = requiredShear(first.input, first.report, c.fs_target, engine.evaluate, {
      signal: controller.signal,
      onProgress: (p) => {
        if (p.evaluation === 3) controller.abort();
      },
    });
    await expect(promise).rejects.toBeInstanceOf(BridgeCancelledError);
    expect(engine.calls).toHaveLength(3);
  });

  it('una señal ya cancelada no corre nada', async () => {
    const controller = new AbortController();
    controller.abort();
    const engine = fakeEngine(c.curves);
    await expect(requiredShear(first.input, first.report, 1.3, engine.evaluate, { signal: controller.signal })).rejects.toThrowError('Cálculo cancelado.');
    expect(engine.calls).toEqual([]);
  });

  it.each([
    [{ fsTarget: 0 }, 'fs_target'],
    [{ fsTarget: -1 }, 'fs_target'],
    [{ fsTarget: Number.NaN }, 'fs_target'],
    [{ tol: 0 }, 'tol'],
    [{ tol: -1 }, 'tol'],
    [{ f_max: 0 }, 'f_max'],
    [{ start: 0 }, 'start'],
  ])('%j es BridgeError: %s debe ser un número finito > 0', async (bad, name) => {
    const engine = fakeEngine(c.curves);
    const { fsTarget, ...options } = bad as { fsTarget?: number } & RequiredShearOptions;
    await expect(requiredShear(first.input, first.report, fsTarget ?? 1.3, engine.evaluate, options)).rejects.toThrowError(
      new BridgeError(`${name}: debe ser un número finito > 0`),
    );
    expect(engine.calls).toEqual([]);
  });

  it('shear_capacity es la incógnita y methods no admite vacíos ni repetidos', async () => {
    const engine = fakeEngine(c.curves);
    await expect(requiredShear(first.input, first.report, 1.3, engine.evaluate, { shear_capacity: 5 } as RequiredShearOptions)).rejects.toThrowError(
      new BridgeError('shear_capacity: es la incógnita de required_shear'),
    );
    for (const methods of [[], ['bishop', 'bishop']]) {
      await expect(requiredShear(first.input, first.report, 1.3, engine.evaluate, { methods })).rejects.toThrowError(
        new BridgeError('methods: debe tener al menos un método y sin repetir'),
      );
    }
    expect(engine.calls).toEqual([]);
  });

  it('la objetivo por omisión es 1,3 (E6 D-4)', () => {
    expect(DEFAULT_FS_TARGET).toBe(1.3);
  });

  it('el empotramiento del documento y las opciones del puente llegan al talud de cada corrida; F es explícito', async () => {
    const slopes: { force: number; y2: number; methods: string[] }[] = [];
    const evaluate: Evaluate = (slope) => {
      const s = slope as unknown as { reinforcements: { force: number; y2: number }[]; analysis: { methods: string[] } };
      slopes.push({ force: s.reinforcements[0]!.force, y2: s.reinforcements[0]!.y2, methods: s.analysis.methods });
      return Promise.resolve(s.analysis.methods.map((method) => ({ method, fos: 0.5 + s.reinforcements[0]!.force / 100, status: 'converged' })));
    };
    const doc = structuredClone(first.input) as { wall: Record<string, unknown> };
    doc.wall.shear_capacity = 17; // no pesa: F es la incógnita
    doc.wall.embedment = { method: 'given', depth: 6 };
    await requiredShear(doc, first.report, 1.3, evaluate, { methods: ['bishop'], search: { n_entry: 8 } });
    expect(slopes.every((s) => s.y2 === -6 && s.methods.join() === 'bishop')).toBe(true);
    expect(slopes[0]!.force).toBe(0);
  });
});

describe('clientEvaluator: el motor de taludes en el worker (engine/client.ts)', () => {
  const slope = { analysis: { methods: ['bishop'] } } as never;

  it('manda el talud como JSON al cliente y devuelve el método, el FS y el estado de cada resultado', async () => {
    const analyze = vi.fn(() => Promise.resolve({ report: { results: [{ method: 'bishop', fos: 1.5, status: 'converged', extra: 1 }] } }));
    const evaluate = clientEvaluator({ analyze, cancel: vi.fn() } as unknown as AnalyzeClient);
    await expect(evaluate(slope)).resolves.toEqual([{ method: 'bishop', fos: 1.5, status: 'converged' }]);
    expect(analyze).toHaveBeenCalledWith(JSON.stringify(slope));
  });

  it('cancelar la señal cancela al cliente (termina el worker) y da BridgeCancelledError', async () => {
    const controller = new AbortController();
    let reject: (e: Error) => void = () => undefined;
    const analyze = vi.fn(() => new Promise<never>((_, r) => (reject = r)));
    const cancel = vi.fn(() => reject(Object.assign(new Error('Cálculo cancelado.'), { name: 'EngineCancelledError' })));
    const pending = clientEvaluator({ analyze, cancel } as unknown as AnalyzeClient, controller.signal)(slope);
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(BridgeCancelledError);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('una señal ya cancelada no llama al cliente; una cancelación ajena (EngineCancelledError) también es cancelación', async () => {
    const analyze = vi.fn();
    const controller = new AbortController();
    controller.abort();
    await expect(clientEvaluator({ analyze, cancel: vi.fn() } as unknown as AnalyzeClient, controller.signal)(slope)).rejects.toBeInstanceOf(BridgeCancelledError);
    expect(analyze).not.toHaveBeenCalled();
    const other = vi.fn(() => Promise.reject(Object.assign(new Error('x'), { name: 'EngineCancelledError' })));
    await expect(clientEvaluator({ analyze: other, cancel: vi.fn() } as unknown as AnalyzeClient)(slope)).rejects.toBeInstanceOf(BridgeCancelledError);
  });

  it('un error del motor (de modelo o fatal) es un BridgeError con el texto del motor', async () => {
    const analyze = vi.fn(() => Promise.reject(Object.assign(new Error('InvalidModel: x'), { name: 'EngineError' })));
    await expect(clientEvaluator({ analyze, cancel: vi.fn() } as unknown as AnalyzeClient)(slope)).rejects.toThrowError(new BridgeError('ogs analyze: InvalidModel: x'));
  });

  it('el cancelar al cliente deja de importar tras el fin: quita el escuchador de la señal', async () => {
    const controller = new AbortController();
    const analyze = vi.fn(() => Promise.resolve({ report: { results: [] } }));
    const cancel = vi.fn();
    await clientEvaluator({ analyze, cancel } as unknown as AnalyzeClient, controller.signal)(slope);
    controller.abort();
    expect(cancel).not.toHaveBeenCalled();
  });
});
