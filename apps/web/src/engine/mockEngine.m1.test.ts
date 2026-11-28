// El motor simulado no calcula nada de M1 (F8.1, F8.11): rechaza cada campo v0.8 con un mensaje que lo dice, como rechaza hoy los de las
// versiones 0.3 a 0.7. Nunca inventa un FS para un modelo con Barton-Bandis, curva, moduladora, juntas, residual o estado de resistencia.
import { describe, expect, it } from 'vitest';
import { EngineError } from './engine';
import { analyzeMock } from './mockEngine';
import { isAnalysisReport } from './validate';

type Json = Record<string, unknown>;

const MC: Json = { id: 'a', name: 'Arena', model: 'mohr_coulomb', unit_weight: 19, cohesion: 8, friction_angle: 30 };

function model(materials: Json[] = [MC], analysis: Json = {}, version = '0.8'): string {
  return JSON.stringify({
    format: 'opengeoslide',
    version,
    meta: {},
    units: 'SI',
    materials,
    regions: [{ material: String(materials[0]!.id), polygon: [[0, 0], [30, 0], [30, 10], [10, 10], [0, 10]] }],
    slope: { direction: 'auto' },
    analysis: { methods: ['bishop'], surface: { type: 'circle', xc: 12, yc: 18, r: 14 }, ...analysis },
  });
}

const rejection = (json: string): string => {
  try {
    analyzeMock(json);
  } catch (e) {
    expect(e).toBeInstanceOf(EngineError);
    return (e as Error).message;
  }
  throw new Error('el motor simulado debería haber rechazado el modelo');
};

const JOINT = { dip: 35, dip_direction: 'right', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 25 } };

describe('mockEngine: rechazo de los campos v0.8 (F8.1)', () => {
  const CASES: { field: string; what: string; json: string }[] = [
    {
      field: 'materials[0].model = "barton_bandis"',
      what: 'el material 1 con el modelo «Barton-Bandis»',
      json: model([{ id: 'a', name: 'Estrato', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 }]),
    },
    {
      field: 'materials[0].model = "shear_normal"',
      what: 'el material 1 con el modelo «Curva τ–σ′n»',
      json: model([{ id: 'a', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, strength_curve: [[0, 0], [10, 8]] }]),
    },
    { field: 'materials[0].phi_r', what: 'el ángulo de fricción residual φr del material 1', json: model([{ ...MC, phi_r: 20 }]) },
    { field: 'materials[0].jrc', what: 'el coeficiente de rugosidad JRC del material 1', json: model([{ ...MC, jrc: 5 }]) },
    { field: 'materials[0].jcs', what: 'la resistencia de las paredes JCS del material 1', json: model([{ ...MC, jcs: 5000 }]) },
    { field: 'materials[0].strength_curve', what: 'la curva τ–σ′n del material 1', json: model([{ ...MC, strength_curve: [[0, 0], [1, 1]] }]) },
    { field: 'materials[0].anisotropy', what: 'la función de anisotropía del material 1', json: model([{ ...MC, anisotropy: [[-90, 1], [90, 1]] }]) },
    { field: 'materials[0].joints', what: 'las juntas del material 1', json: model([{ ...MC, joints: [JOINT] }]) },
    { field: 'materials[0].residual', what: 'la resistencia residual del material 1', json: model([{ ...MC, residual: { cohesion: 1, friction_angle: 10 } }]) },
    { field: 'analysis.strength_state', what: 'el estado de resistencia (pico o residual)', json: model([MC], { strength_state: 'residual' }) },
  ];

  for (const { field, what, json } of CASES) {
    it(`rechaza ${field} con un mensaje que lo nombra`, () => {
      expect(rejection(json)).toBe(`InvalidModel: el motor simulado no admite ${what} (${field}), un campo de la versión 0.8; use el motor WASM`);
    });
  }

  it('el campo se rechaza también con la versión declarada 0.7 (el simulado no confía en la versión)', () => {
    expect(rejection(model([{ ...MC, anisotropy: [[-90, 1], [90, 1]] }], {}, '0.7'))).toContain('(materials[0].anisotropy), un campo de la versión 0.8');
  });

  it('con varios campos nombra el primero en el orden de F8.1 (modelo, campos por material, estado)', () => {
    const json = model([MC, { id: 'b', name: 'B', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000, residual: { cohesion: 1, friction_angle: 5 } }], { strength_state: 'peak' });
    expect(rejection(json)).toContain('(materials[1].model = "barton_bandis")');
  });

  it('un null cuenta como ausente: no se rechaza', () => {
    const json = model([{ ...MC, phi_r: null, joints: null, residual: null, anisotropy: null }], { strength_state: null });
    expect(isAnalysisReport(analyzeMock(json))).toBe(true);
  });

  it('un modelo sin campos v0.8 se calcula igual, también con la versión declarada 0.8', () => {
    const a = analyzeMock(model([MC], {}, '0.2'));
    const b = analyzeMock(model([MC], {}, '0.8'));
    expect(isAnalysisReport(a)).toBe(true);
    expect(JSON.stringify(b.results.map((r) => r.fos))).toBe(JSON.stringify(a.results.map((r) => r.fos)));
  });
});
