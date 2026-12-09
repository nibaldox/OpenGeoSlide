// Paridad del puente muro 0.3 → talud 0.10 (MB3-D2, E6 D-3 y E7) con el prototipo: `wallToSlope03.ts` contra el fixture que genera
// `verification/wall/prototypes/gen_mb3_bridge_fixture.py` (documentos 0.3, parámetros, informe de `ogs wall` y el talud que arma
// `mb3_bridge_proto.slope_from_wall`). Cada caso da el mismo talud (los números a ≤ 1e-9 relativo; las claves, su orden, los textos, los
// booleanos y los nulos, exactos) y cada error da la misma clase y el mismo texto. Sin motor: el fixture no lleva FS.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BridgeError, ModelError, slopeFromWall, type SlopeFromWallOptions } from './wallToSlope03';

interface Case {
  id: string;
  tags: Record<string, unknown>;
  input: unknown;
  params: SlopeFromWallOptions;
  report: unknown;
  slope: unknown;
}
interface ErrorCase {
  id: string;
  input: unknown;
  params: SlopeFromWallOptions;
  report: unknown;
  error: 'BridgeError' | 'ModelError';
  message: string;
}
interface Fixture {
  seed: number;
  tolerance: { relative: number };
  cases: Case[];
  errors: ErrorCase[];
  required_shear: unknown[];
}

const fixture = JSON.parse(readFileSync(new URL('../../../../verification/wall/prototypes/data/mb3_bridge_fixture.json', import.meta.url), 'utf8')) as Fixture;
const TOL = fixture.tolerance.relative;

/** El peor error relativo entre dos números: 0 si son iguales, y 1 si uno es 0 y el otro no. */
const relative = (a: number, b: number): number => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)));

interface Walk {
  worst: number;
  worstAt: string;
  numbers: number;
  diffs: string[];
}

/** Compara el valor del puente (`actual`) con el del prototipo (`expected`): números a la tolerancia, el resto exacto y las claves en el mismo orden. */
function compare(expected: unknown, actual: unknown, path: string, out: Walk): void {
  if (typeof expected === 'number' && typeof actual === 'number') {
    out.numbers += 1;
    const diff = relative(expected, actual);
    if (diff > out.worst) {
      out.worst = diff;
      out.worstAt = `${path}: ${expected} frente a ${actual}`;
    }
    if (diff > TOL) out.diffs.push(`${path}: ${expected} frente a ${actual}`);
    return;
  }
  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(expected) || !Array.isArray(actual) || expected.length !== actual.length) {
      out.diffs.push(`${path}: lista ${JSON.stringify(expected)?.slice(0, 80)} frente a ${JSON.stringify(actual)?.slice(0, 80)}`);
      return;
    }
    expected.forEach((v, i) => compare(v, actual[i], `${path}[${i}]`, out));
    return;
  }
  if (typeof expected === 'object' && expected !== null) {
    if (typeof actual !== 'object' || actual === null) {
      out.diffs.push(`${path}: objeto frente a ${JSON.stringify(actual)}`);
      return;
    }
    const ek = Object.keys(expected);
    const ak = Object.keys(actual);
    if (ek.join('|') !== ak.join('|')) {
      out.diffs.push(`${path}: claves [${ek.join(', ')}] frente a [${ak.join(', ')}]`);
      return;
    }
    for (const k of ek) compare((expected as Record<string, unknown>)[k], (actual as Record<string, unknown>)[k], `${path}.${k}`, out);
    return;
  }
  if (expected !== actual) out.diffs.push(`${path}: ${JSON.stringify(expected)} frente a ${JSON.stringify(actual)}`);
}

describe('wallToSlope03: paridad con el fixture del prototipo (MB3-D0b2)', () => {
  it('el fixture es el esperado: semilla 20261208, 41 documentos, 14 errores y 10 casos de required_shear', () => {
    expect(fixture.seed).toBe(20261208);
    expect(fixture.cases).toHaveLength(41);
    expect(fixture.errors).toHaveLength(14);
    expect(fixture.required_shear).toHaveLength(10);
  });

  it('cada documento da el mismo talud: números a ≤ 1e-9 relativo y el resto exacto, con las claves en el mismo orden', () => {
    const total: Walk = { worst: 0, worstAt: '', numbers: 0, diffs: [] };
    for (const c of fixture.cases) {
      const walk: Walk = { worst: 0, worstAt: '', numbers: 0, diffs: [] };
      compare(c.slope, slopeFromWall(c.input, c.report, c.params), c.id, walk);
      total.diffs.push(...walk.diffs);
      total.numbers += walk.numbers;
      if (walk.worst > total.worst) {
        total.worst = walk.worst;
        total.worstAt = walk.worstAt;
      }
    }
    // eslint-disable-next-line no-console
    console.info(`paridad: ${fixture.cases.length} casos, ${total.numbers} números, peor diferencia relativa ${total.worst.toExponential(2)} ${total.worstAt}`);
    expect(total.diffs.slice(0, 10)).toEqual([]);
    expect(total.worst).toBeLessThanOrEqual(TOL);
    expect(total.numbers).toBeGreaterThan(3000);
  });

  it('el comparador no es vacuo: ve un número cambiado en 1e-6, una clave fuera de orden y un texto distinto', () => {
    const c = fixture.cases[0]!;
    const good = slopeFromWall(c.input, c.report, c.params) as unknown as Record<string, any>;
    const run = (edit: (s: Record<string, any>) => void): string[] => {
      const copy = structuredClone(good);
      edit(copy);
      const walk: Walk = { worst: 0, worstAt: '', numbers: 0, diffs: [] };
      compare(c.slope, copy, 'x', walk);
      return walk.diffs;
    };
    expect(run(() => undefined)).toEqual([]);
    expect(run((s) => (s.reinforcements[0].force *= 1 + 1e-6))).toHaveLength(1);
    expect(run((s) => (s.reinforcements[0].force *= 1 + 1e-12))).toEqual([]);
    expect(run((s) => ((s.meta = { title: s.meta.title, id: s.meta.id, notes: s.meta.notes }), undefined))).toHaveLength(1);
    expect(run((s) => (s.meta.title += 'x'))).toHaveLength(1);
    expect(run((s) => s.regions.pop())).toHaveLength(1);
  });

  it('cada caso da el talud sin tocar el documento ni el informe (los dos se congelan)', () => {
    const freeze = (v: unknown): void => {
      if (typeof v === 'object' && v !== null) {
        Object.freeze(v);
        Object.values(v).forEach(freeze);
      }
    };
    for (const c of fixture.cases) {
      freeze(c.input);
      freeze(c.report);
      freeze(c.params);
      expect(() => slopeFromWall(c.input, c.report, c.params), c.id).not.toThrow();
    }
  });

  it('cada error da la misma clase y el mismo texto que el prototipo', () => {
    const seen = new Set<string>();
    for (const e of fixture.errors) {
      let caught: unknown = null;
      try {
        slopeFromWall(e.input, e.report, e.params);
      } catch (error) {
        caught = error;
      }
      expect(caught, `${e.id}: el puente debía rechazar la entrada`).not.toBeNull();
      const error = caught as Error;
      expect({ id: e.id, error: error.name, message: error.message }).toEqual({ id: e.id, error: e.error, message: e.message });
      expect(error instanceof (e.error === 'BridgeError' ? BridgeError : ModelError), e.id).toBe(true);
      seen.add(e.error);
    }
    expect([...seen].sort()).toEqual(['BridgeError', 'ModelError']);
  });

  it('el fixture cubre lo que se pidió: agua de seis formas, 1 a 4 estratos, empotramiento de cuatro formas y las dos resistencias', () => {
    const tag = (key: string): Set<string> => new Set(fixture.cases.map((c) => String(c.tags[key])));
    for (const w of ['none', 'dewatered', 'partial', 'equal', 'at_seal', 'below']) expect(tag('water').has(w), w).toBe(true);
    for (const n of ['1', '2', '3', '4']) expect(tag('strata').has(n), n).toBe(true);
    for (const n of ['absent', 'document', 'param', 'param_over_document']) expect(tag('embedment').has(n), n).toBe(true);
    expect([...tag('strength')].sort()).toEqual(['drained', 'undrained']);
  });
});
