// El motor simulado no calcula nada de M2 (F9.8, regla de propagación): rechaza `analysis.probabilistic` con un mensaje que lo dice y manda al
// motor WASM, en vez de devolver solo el FS determinista como si fuera la respuesta a lo pedido. Un modelo sin el bloque sigue calculándose.
import { describe, expect, it } from 'vitest';
import { EngineError } from './engine';
import { analyzeMock } from './mockEngine';
import { isAnalysisReport } from './validate';

type Json = Record<string, unknown>;

const MC: Json = { id: 'a', name: 'Arena', model: 'mohr_coulomb', unit_weight: 19, cohesion: 8, friction_angle: 30 };
const MESSAGE = 'InvalidModel: el motor simulado no calcula análisis probabilísticos: use el motor WASM';

function model(analysis: Json = {}, version = '0.9'): string {
  return JSON.stringify({
    format: 'opengeoslide',
    version,
    meta: {},
    units: 'SI',
    materials: [MC],
    regions: [{ material: 'a', polygon: [[0, 0], [30, 0], [30, 10], [10, 10], [0, 10]] }],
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

const VARS = [{ id: 'c', target: { material: 'a', param: 'cohesion' }, dist: 'normal', sd: 2 }];

describe('mockEngine: rechazo de analysis.probabilistic (v0.9, F9.8)', () => {
  it('rechaza el bloque con confiabilidad', () => {
    expect(rejection(model({ probabilistic: { variables: VARS, reliability: { method: 'monte_carlo', samples: 100 } } }))).toBe(MESSAGE);
  });

  it('rechaza el bloque con solo sensibilidad, con Taylor y con el bloque vacío', () => {
    expect(rejection(model({ probabilistic: { variables: VARS, sensitivity: {} } }))).toBe(MESSAGE);
    expect(rejection(model({ probabilistic: { variables: VARS, reliability: { method: 'taylor' } } }))).toBe(MESSAGE);
    expect(rejection(model({ probabilistic: {} }))).toBe(MESSAGE);
  });

  it('lo rechaza aunque el documento declare una versión anterior (nunca ignora el bloque)', () => {
    expect(rejection(model({ probabilistic: { variables: VARS, reliability: { method: 'taylor' } } }, '0.8'))).toBe(MESSAGE);
  });

  it('se revisa antes que los campos de versiones anteriores: el mensaje no cambia con ellos', () => {
    const json = model({ methods: ['bishop'], tension_crack: { depth: 1, water_fill: 0 }, probabilistic: { variables: VARS, reliability: { method: 'taylor' } } });
    expect(rejection(json)).toBe(MESSAGE);
  });

  it('sin el bloque (ausente o null), incluso con la versión 0.9 declarada, calcula como siempre y no trae `probabilistic` en el informe', () => {
    for (const analysis of [{}, { probabilistic: null }]) {
      const report = analyzeMock(model(analysis));
      expect(isAnalysisReport(report)).toBe(true);
      expect(report.probabilistic).toBeUndefined();
      expect(JSON.stringify(report)).not.toContain('probabilistic');
    }
  });
});
