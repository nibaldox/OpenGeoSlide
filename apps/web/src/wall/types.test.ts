import { readFileSync } from 'node:fs';
import { describe, expect, it, beforeAll } from 'vitest';
import { isWallReport, type WallReport } from './types';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import fhwaText from './examples/fhwa_ejemplo_1.ogw.json?raw';
import sinteticoText from './examples/sintetico_s1.ogw.json?raw';

let fhwa: WallReport;
let s1: WallReport;

beforeAll(async () => {
  const mod = await loadRealWallModule();
  if (!mod) return;
  fhwa = JSON.parse(mod.wall_design_json(fhwaText)) as WallReport;
  s1 = JSON.parse(mod.wall_design_json(sinteticoText)) as WallReport;
});

describe.skipIf(!wallWasmBuilt)('isWallReport con el informe real del motor WASM', () => {
  it('acepta el informe del ejemplo FHWA, con barrido', () => {
    expect(isWallReport(fhwa)).toBe(true);
    expect(fhwa.optimization).not.toBeNull();
  });

  it('acepta el informe del caso S1, con barrido, y su optimum y sensitivity', () => {
    expect(isWallReport(s1)).toBe(true);
    expect(s1.optimization?.optimum?.spacing).toBe(3.4);
    expect(s1.optimization?.sensitivity.optimum_changes).toBe(false);
  });

  it('acepta un informe sin optimization (documento sin barrido)', () => {
    expect(isWallReport({ ...fhwa, optimization: null })).toBe(true);
  });

  it('rechaza el informe si falta un campo del diseño o si una razón no existe', () => {
    const missing = JSON.parse(JSON.stringify(s1)) as WallReport;
    delete (missing.design as unknown as Record<string, unknown>).margin;
    expect(isWallReport(missing)).toBe(false);

    const badReason = JSON.parse(JSON.stringify(s1)) as WallReport;
    (badReason.design as unknown as { reasons: string[] }).reasons = ['spacing_below3b'];
    expect(isWallReport(badReason)).toBe(false);
  });
});

describe('isWallReport sin motor', () => {
  it('rechaza lo que no es un objeto', () => {
    expect(isWallReport(null)).toBe(false);
    expect(isWallReport([])).toBe(false);
    expect(isWallReport('informe')).toBe(false);
    expect(isWallReport({})).toBe(false);
  });

  it('rechaza un documento de entrada, que no es un informe', () => {
    expect(isWallReport(JSON.parse(readFileSync(new URL('./examples/fhwa_ejemplo_1.ogw.json', import.meta.url), 'utf8')))).toBe(false);
  });
});
