import { describe, expect, it } from 'vitest';
import { isAnalysisReport, normalizeAnalysisReport } from './validate';

// R-U-01 (revisión RM2, lente U): el motor serializa `strength.slices` con `skip_serializing_if = "Vec::is_empty"`.
// Un método que no converge con Hoek-Brown o SHANSEP (p. ej. Spencer con `no_lambda_root`) trae `"strength": {"passes": 1}`
// sin `slices`, y la web descartaba el informe entero («no cumple AnalysisReport»), también los métodos que convergieron.

const SLICE = {
  x_left: 0,
  x_right: 1,
  y_base_left: 0,
  y_base_right: 0.1,
  y_top_mid: 2,
  width: 1,
  alpha: 0.1,
  base_length: 1.005,
  weight: 36,
  cohesion: 20,
  tan_phi: 0,
  pore_pressure: 0,
  material: 0,
  weight_extra: 0,
  h_force: 0,
  h_moment_base: 0,
  driving_extra: 0,
  y_centroid: 0,
};

const HB_ENTRY = { law: 'hoek_brown', index: 0, normal_stress: 14.2, tan_phi: 0.9, cohesion: 30 };

function report(): Record<string, unknown> {
  return {
    engine: 'ogs-core 0.7.0',
    results: [
      {
        method: 'bishop',
        fos: 1.3,
        status: 'converged',
        iterations: 6,
        lambda: null,
        surface: { xc: 1, yc: 2, r: 3 },
        slices: [SLICE],
        search: null,
        warnings: ['hoek_brown_low_confinement'],
        strength: { passes: 14, slices: [HB_ENTRY] },
      },
      {
        method: 'spencer',
        fos: null,
        status: 'not_converged',
        iterations: 50,
        lambda: null,
        surface: { xc: 1, yc: 2, r: 3 },
        slices: [SLICE],
        search: null,
        warnings: ['no_lambda_root', 'hoek_brown_low_confinement'],
        strength: { passes: 1 },
      },
    ],
  };
}

describe('informe con `strength` sin `slices` (R-U-01)', () => {
  it('normalizeAnalysisReport completa `strength.slices` con [] y el informe se acepta', () => {
    const r = normalizeAnalysisReport(report());
    expect(isAnalysisReport(r)).toBe(true);
    const results = (r as { results: Array<{ strength?: { passes?: number; slices: unknown[] } }> }).results;
    expect(results[1]!.strength).toEqual({ passes: 1, slices: [] });
    expect(results[0]!.strength!.slices).toHaveLength(1);
  });

  it('sin normalizar, `strength` sin `slices` se rechaza (el tipo exige el arreglo)', () => {
    expect(isAnalysisReport(report())).toBe(false);
  });

  it('no inventa `strength` donde no lo hay y deja intacto lo que no es un informe', () => {
    const r = report();
    delete (r.results as Array<Record<string, unknown>>)[0]!.strength;
    const n = normalizeAnalysisReport(r) as { results: Array<Record<string, unknown>> };
    expect('strength' in n.results[0]!).toBe(false);
    expect(normalizeAnalysisReport(null)).toBe(null);
    expect(normalizeAnalysisReport({ results: 3 })).toEqual({ results: 3 });
  });

  it('un `slices` que no es arreglo sigue rechazándose', () => {
    const r = report();
    (r.results as Array<Record<string, unknown>>)[1]!.strength = { passes: 1, slices: 'x' };
    expect(isAnalysisReport(normalizeAnalysisReport(r))).toBe(false);
  });
});
