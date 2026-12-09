// Los casos de muro con el WASM real de ogs-wall (como results02.test.ts): cada ruta existe en el informe y todos los checks
// cumplen. Sin el WASM generado (build-wasm.sh), se omiten.
import { beforeAll, describe, expect, it } from 'vitest';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { loadWallCases } from './catalog';
import { evaluateCase, readPath } from './evaluate';

const entries = loadWallCases();
const reports = new Map<string, unknown>();

beforeAll(async () => {
  const mod = await loadRealWallModule();
  if (!mod) return;
  for (const e of entries) reports.set(e.wallCase.id, JSON.parse(mod.wall_design_json(e.documentText as string)));
});

describe.skipIf(!wallWasmBuilt)('casos de muro con el WASM de muros', () => {
  it.each(entries.map((e) => [e.wallCase.id, e] as const))('%s: cada ruta existe en el informe y es un número', (id, e) => {
    const report = reports.get(id);
    for (const c of e.wallCase.checks) {
      const v = readPath(report, c.path);
      expect(typeof v, `${id} ${c.id} ${c.path}`).toBe('number');
      expect(Number.isFinite(v), `${id} ${c.id}`).toBe(true);
    }
  });

  it.each(entries.map((e) => [e.wallCase.id, e] as const))('%s: todos los checks cumplen', (id, e) => {
    const rows = evaluateCase(e.wallCase, reports.get(id));
    const malos = rows.filter((r) => !r.ok).map((r) => `${r.check.id}: ${r.calculated} frente a ${r.check.published} (${r.diffRel})`);
    expect(malos).toEqual([]);
    expect(rows).toHaveLength(e.wallCase.checks.length);
  });

  it('las filas esperadas por caso: 13, 6, 14, 7 y, de la 0.3, 12, 2, 2, 1, 1 y 6', () => {
    expect(entries.map((e) => evaluateCase(e.wallCase, reports.get(e.wallCase.id)).filter((r) => r.ok).length)).toEqual([13, 6, 14, 7, 12, 2, 2, 1, 1, 6]);
  });

  it('valores de ogs wall comprobados a mano (diferencias de X7b)', () => {
    const val = (id: string, code: string): number => {
      const e = entries.find((x) => x.wallCase.id === id);
      const c = e?.wallCase.checks.find((x) => x.id === code);
      return readPath(reports.get(id), c?.path ?? '') as number;
    };
    expect(val('muro-a-fhwa-ejemplo-1', 'A3')).toBeCloseTo(168.492286, 5);
    expect(val('muro-a-fhwa-ejemplo-1', 'A11')).toBeCloseTo(997.2093, 3);
    expect(val('muro-b-kramer-11-1', 'B4')).toBeCloseTo(72.33577, 4);
    expect(val('muro-c-das-tablestaca', 'C17')).toBeCloseTo(209.5773, 3);
    expect(val('muro-d-craig-6-4', 'D7')).toBeCloseTo(2.5844, 4);
    expect(val('muro-d-craig-6-4', 'D8')).toBeCloseTo(1.37967, 4);
  });

  it('cifras de la 0.3 comprobadas a mano (mb3e_*, mismo WASM)', () => {
    const val = (id: string, code: string): number => {
      const e = entries.find((x) => x.wallCase.id === id);
      const c = e?.wallCase.checks.find((x) => x.id === code);
      return readPath(reports.get(id), c?.path ?? '') as number;
    };
    expect(val('muro-e-fhwa-ej1-03', 'E3')).toBeCloseTo(168.492286, 5);
    expect(val('muro-f-das-9-5', 'F1')).toBeCloseTo(16.266667, 5);
    expect(val('muro-f-das-9-5', 'F2')).toBeCloseTo(35.969667, 5);
    expect(val('muro-g-nysdot', 'G2')).toBeCloseTo(39.11401, 4);
    expect(val('muro-h-das-10-3', 'H1')).toBeCloseTo(2.8607, 4);
    expect(val('muro-i-uss-p116', 'I1')).toBeCloseTo(2.045, 3);
    expect(val('muro-j-caltrans-10-2', 'J1')).toBeCloseTo(1.5376, 4);
    // MB3-E13 H-B2: q·b = 3,15 kip/ft y S = 15,0 kip/ft (los términos del fondo de Terzaghi)
    expect(val('muro-j-caltrans-10-2', 'J5')).toBeCloseTo(45.971, 2);
    expect(val('muro-j-caltrans-10-2', 'J6')).toBeCloseTo(218.909, 2);
  });

  it('Caltrans: Q = 26,0 kip/ft cumple con ±0,06 y no con ±0,05 de media cifra sola, la del libro sin margen (E8 D-4)', () => {
    const e = entries.find((x) => x.wallCase.id === 'muro-j-caltrans-10-2')!;
    const q = e.wallCase.checks.find((c) => c.id === 'J3')!;
    const kipFt = 14.5939029;
    expect(q.published).toBeCloseTo(26.0 * kipFt, 2);
    expect(q.tolerance * q.published).toBeCloseTo(0.06 * kipFt, 4);
    const v = readPath(reports.get(e.wallCase.id), q.path) as number;
    expect(Math.abs(v - q.published)).toBeLessThanOrEqual(0.06 * kipFt);
    expect(Math.abs(v - q.published)).toBeGreaterThan(0.04 * kipFt);
  });

  it('un valor publicado alterado deja de cumplir (la prueba no es vacía)', () => {
    const e = entries[3]!;
    const alterado = { ...e.wallCase, checks: e.wallCase.checks.map((c) => ({ ...c, published: c.published * 1.5 })) };
    expect(evaluateCase(alterado, reports.get(e.wallCase.id)).every((r) => !r.ok)).toBe(true);
  });

  it('las magnitudes no publicadas no tienen un check con su id', () => {
    for (const e of entries) {
      const ids = new Set(e.wallCase.checks.map((c) => c.id));
      for (const x of e.wallCase.excluded) expect(ids.has(x.id)).toBe(false);
    }
  });
});
