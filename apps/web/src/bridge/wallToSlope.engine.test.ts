// Cifras del puente muro → talud con el motor real (MB-E31): el k_h elegido, la representación de las pilas del berlinés y el agua de
// la tablestaca. Como `globalStability.engine.test.ts`: el motor corre en Node con el WASM real (sin los módulos generados, se omiten).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../wall/examples';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { analyzeWithWasm, slopeWasmBuilt } from './slopeWasm.testutil';
import { wallToSlope, type WallToSlopeOptions } from './wallToSlope';

const SLOW = 120_000;
const within = (value: number, expected: number, tol: number): void => {
  expect(Math.abs(value - expected) / expected, `${value} frente a ${expected}`).toBeLessThanOrEqual(tol);
};

const run = async (file: string, options: WallToSlopeOptions = {}) => {
  const wall = (await loadRealWallModule())!;
  const example = WALL_EXAMPLES.find((x) => x.file === file)!;
  const result = wallToSlope(JSON.parse(example.text), JSON.parse(wall.wall_design_json(example.text)), options);
  expect(result.blockers, result.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ')).toBe(0);
  const report = await analyzeWithWasm(result.seed!.model);
  const fos = (method: string): number => {
    const m = report.results.find((x) => x.method === method)!;
    expect(m.status, method).toBe('converged');
    return m.fos!;
  };
  return { result, report, fos };
};

describe.skipIf(!slopeWasmBuilt || !wallWasmBuilt)('berlinés: las pilas bajo el fondo no se cuentan (MB-E31.7)', () => {
  it('FHWA, ej. 1: sin la franja bajo el fondo el motor da 1,5975 / 1,6019 / 1,6128 con el dominio de MB-E32.7 (1,563 / 1,575 / 1,583 con el anterior; con la franja continua, 2,027 / 2,047 / 2,054), −36 % frente al 2,5 publicado', async () => {
    const { fos } = await run('fhwa_ejemplo_1');
    within(fos('bishop'), 1.5975, 0.005);
    within(fos('spencer'), 1.6019, 0.005);
    within(fos('morgenstern_price'), 1.6128, 0.005);
    expect(fos('bishop')).toBeLessThan(2.0272 * 0.8);
    expect((fos('bishop') - 2.5) / 2.5).toBeLessThan(-0.35);
  }, SLOW);

  it('el sintético S1 (berlinés con sobrecarga) baja de 1,967 a 1,541 con el mismo criterio (1,535 con el dominio de MB-E31)', async () => {
    const { fos } = await run('sintetico_s1');
    within(fos('bishop'), 1.5411, 0.005);
  }, SLOW);
});

describe.skipIf(!slopeWasmBuilt || !wallWasmBuilt)('voladizo con sismo (S2): el k_h elegido (MB-E31.1)', () => {
  it('por omisión el mayor con solución (0,60): FS por debajo de 1 y no el 0,774 del k_h = 0,70 del barrido; con 0,15 da 1,702 y el estático, 2,205', async () => {
    const top = await run('sintetico_s2_muro');
    expect(top.result.seed!.model.analysis.seismic).toEqual({ kh: 0.6, kv: -0.05 });
    within(top.fos('bishop'), 0.8725, 0.005);
    const mid = await run('sintetico_s2_muro', { kh: 0.15 });
    within(mid.fos('bishop'), 1.7023, 0.005);
    const still = await run('sintetico_s2_muro', { kh: 0 });
    within(still.fos('bishop'), 2.2047, 0.005);
  }, SLOW);
});

describe.skipIf(!slopeWasmBuilt || !wallWasmBuilt)('tablestaca con agua (Das): la hipótesis del muro (MB-E31.8)', () => {
  it('con el mismo nivel a ambos lados Bishop da 2,995 con el dominio de MB-E32.7 (3,186 con el anterior; la línea que bajaba hasta el fondo daba 2,162)', async () => {
    const { fos, result } = await run('das_tablestaca');
    expect(result.seed!.model.water!.piezometric_line!.map((p) => p[1])).toEqual([3, 3]);
    within(fos('bishop'), 2.9952, 0.005);
  }, SLOW);
});

describe.skipIf(!slopeWasmBuilt || !wallWasmBuilt)('berlinés con la tabla 6 de FHWA (MB-E32.8)', () => {
  it('m8_table6: el muro es factible, el puente toma q_u = 145 kN/m del informe real y el talud se calcula', async () => {
    const wall = (await loadRealWallModule())!;
    const text = readFileSync(new URL('./fixtures/rmc_m8_table6.ogw.json', import.meta.url), 'utf8');
    const report = JSON.parse(wall.wall_design_json(text));
    expect(report.design.feasible).toBe(true);
    const result = wallToSlope(JSON.parse(text), report);
    expect(result.blockers, result.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ')).toBe(0);
    expect((result.seed!.model.reinforcements as { pullout: { strength: number } }[]).map((a) => a.pullout.strength)).toEqual([72.5, 72.5]);
    const analysis = await analyzeWithWasm(result.seed!.model);
    expect(analysis.results.every((m) => m.status === 'converged' && m.fos! > 0.5)).toBe(true);
  }, SLOW);
});

describe.skipIf(!slopeWasmBuilt || !wallWasmBuilt)('sismo solo vertical (MB-E32.5, R-1-05)', () => {
  const verticalOnly = async (kv: number, options: WallToSlopeOptions = {}) => {
    const wall = (await loadRealWallModule())!;
    const doc = JSON.parse(WALL_EXAMPLES.find((x) => x.file === 'sintetico_s2_muro')!.text);
    doc.seismic.kh = [0];
    doc.seismic.kv = kv;
    const result = wallToSlope(doc, JSON.parse(wall.wall_design_json(JSON.stringify(doc))), options);
    expect(result.blockers).toBe(0);
    const report = await analyzeWithWasm(result.seed!.model);
    return { result, bishop: report.results.find((m) => m.method === 'bishop')!.fos! };
  };

  it('kh = [0] con k_v = 0,08: el talud lleva k_h = 0 y k_v = −0,08 y da Bishop 2,2447; el estático, 2,2047 (antes se creaba estático)', async () => {
    const v = await verticalOnly(0.08);
    expect(v.result.seed!.model.analysis.seismic).toEqual({ kh: 0, kv: -0.08 });
    within(v.bishop, 2.2447, 0.005);
    within((await verticalOnly(0.08, { kh: 0 })).bishop, 2.2047, 0.005);
  }, SLOW);

  it('k_v = −0,08 del muro: el talud lleva k_v = +0,08 y da Bishop 2,1721 (menor que el estático)', async () => {
    const v = await verticalOnly(-0.08);
    expect(v.result.seed!.model.analysis.seismic).toEqual({ kh: 0, kv: 0.08 });
    within(v.bishop, 2.1721, 0.005);
  }, SLOW);
});
