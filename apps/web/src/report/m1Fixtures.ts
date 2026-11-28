// Modelo v0.8 e informe armado a mano de las cinco capacidades de M1 (F8.2 a F8.6, F8.10), para los tests de la fase A de W-B (lienzo, leyenda,
// informe y CSV) sin el motor nuevo. Solo para los tests `*.m1.test.ts` de la web (nunca en `engine/`). Las salidas de `strength.slices` son las
// de F8.10: una entrada por dovela, con `joint` si una junta gobierna la base (t < 1), `factor` con moduladora y `normal_stress` en las leyes del lazo.

import type { ModelDoc } from '../editor/types';
import type { AnalysisReport, MethodReport, Slice } from '../engine/types';
import type { ReportInput } from './types';
import { f3bSlices } from './f3bFixtures';
import { loadCaseDoc } from './fixtures';

/** Una familia de cada ley: Barton-Bandis a la derecha (ventana 10° a 20°), curva a la izquierda y Mohr-Coulomb con escalón y residual. */
export const M1_ROCK_JOINTS = [
  { dip: 35, dip_direction: 'right' as const, a: 10, b: 20, strength: { model: 'barton_bandis' as const, phi_r: 26, jrc: 6, jcs: 40000 } },
  { dip: 55, dip_direction: 'left' as const, a: 5, b: 15, strength: { model: 'shear_normal' as const, strength_curve: [[0, 0], [50, 30], [500, 260]] as [number, number][] } },
  {
    dip: 70,
    dip_direction: 'left' as const,
    a: 5,
    b: 5,
    strength: { model: 'mohr_coulomb' as const, cohesion: 0, friction_angle: 30, residual: { cohesion: 0, friction_angle: 24 } },
  },
];

/** Modelo con las cinco capacidades de M1: juntas, Barton-Bandis, curva, moduladora y residual, con `strength_state` residual. */
export function m1Model(): ModelDoc {
  const model = loadCaseDoc('V047a');
  model.version = '0.8';
  model.materials = [
    { id: 'estrato', name: 'Estratificación', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 },
    { id: 'arcilla', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, ru: 0.3, strength_curve: [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]] },
    { id: 'resid', name: 'Con residual', model: 'mohr_coulomb', unit_weight: 22, cohesion: 20, friction_angle: 30, residual: { cohesion: 5, friction_angle: 22 } },
    {
      id: 'lutita',
      name: 'Lutita',
      model: 'undrained',
      unit_weight: 20,
      undrained_strength: 40,
      anisotropy: [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]],
    },
    { id: 'roca', name: 'Roca con juntas', model: 'mohr_coulomb', unit_weight: 25, cohesion: 80, friction_angle: 40, joints: M1_ROCK_JOINTS },
    {
      id: 'macizo',
      name: 'Macizo',
      model: 'hoek_brown',
      unit_weight: 26,
      ucs: 60000,
      gsi: 55,
      mi: 12,
      disturbance: 0.7,
      joints: [{ dip: 30, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 28 } }],
    },
  ];
  model.regions = [
    { material: 'estrato', polygon: [[20, 10], [70, 10], [70, 15], [20, 15]] },
    { material: 'arcilla', polygon: [[20, 15], [70, 15], [70, 20], [20, 20]] },
    { material: 'resid', polygon: [[20, 20], [45, 20], [45, 25], [20, 25]] },
    { material: 'lutita', polygon: [[45, 20], [70, 20], [70, 25], [45, 25]] },
    { material: 'roca', polygon: [[20, 25], [70, 25], [70, 30], [40, 30], [30, 25]] },
    { material: 'macizo', polygon: [[40, 30], [70, 30], [70, 35], [50, 35]] },
  ];
  model.analysis = { ...model.analysis, methods: ['bishop', 'spencer'], strength_state: 'residual' };
  return model;
}

/** Las seis dovelas de `f3bSlices`, con la superficie crítica de la polilínea de F3B. */
export function m1Slices(): Slice[] {
  return f3bSlices([0, 1, 2, 3, 4, 5]);
}

/** `strength` de F8.10 armado a mano: una entrada por dovela, una de cada ley nueva. */
export function m1StrengthSlices(): NonNullable<MethodReport['strength']>['slices'] {
  return [
    { index: 0, law: 'barton_bandis', normal_stress: 31.2 },
    { index: 1, law: 'shear_normal', normal_stress: 88.4 },
    // La base de la dovela 2 la gobierna la familia 0 (Barton-Bandis) con t = 0,25 y pasó por el lazo: trae σ′n.
    { index: 2, law: 'joint', joint: 0, rock_fraction: 0.25, normal_stress: 55.1 },
    // La de la dovela 3, la familia 2 (Mohr-Coulomb) con t = 0: sin lazo, sin σ′n.
    { index: 3, law: 'joint', joint: 2, rock_fraction: 0 },
    { index: 4, law: 'anisotropy', factor: 0.6 },
    { index: 5, law: 'hoek_brown', normal_stress: 12.4 },
  ];
}

/** Informe armado a mano de dos métodos con las entradas nuevas de F8.10. */
export function m1Report(): AnalysisReport {
  const slices = m1Slices();
  const base = {
    status: 'converged' as const,
    lambda: null,
    surface: { xc: 29.51, yc: 53.74, r: 28.74 },
    slices,
    search: { evaluated: 8543, valid: 5120 },
    warnings: ['nonlinear_tension', 'shear_normal_extrapolated'],
    strength: { passes: 9, slices: m1StrengthSlices() },
  };
  const results: MethodReport[] = [
    { ...base, method: 'bishop', fos: 1.412, iterations: 8 },
    { ...base, method: 'spencer', fos: 1.418, iterations: 12, lambda: 0.2145, strength: { passes: 10, slices: m1StrengthSlices() } },
  ];
  return { engine: 'ogs-core 0.8.0', results };
}

export function m1Fixture(): { model: ModelDoc; report: AnalysisReport; input: ReportInput } {
  const model = m1Model();
  const report = m1Report();
  const input: ReportInput = {
    generatedAt: '2026-11-28T10:00:00Z',
    engineName: report.engine,
    model,
    modelSha256: '2'.repeat(64),
    results: report.results,
    warnings: [],
    checks: [],
    disclaimer: '',
  };
  return { model, report, input };
}
