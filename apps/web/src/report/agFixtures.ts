// Entradas de informe del bloque AG para las pruebas `*.ag.test.ts` (no se importa desde código de producción): un modelo v0.10 con líneas con nombre,
// grillas, Hu, B̄, relleno y `udl` con exceso; otro con desembalse rápido; y los resultados simulados que traen `pore_excess` y `rapid_drawdown`
// (el motor aún no produce `pore_excess`: W1b-b en curso). Ninguna de las dos entradas es un modelo físicamente válido: solo ejercitan el informe.

import type { ModelDoc } from '../editor/types';
import type { Material, MethodReport, RapidDrawdownReport } from '../engine/types';
import { loadCaseDoc, sampleInput } from './fixtures';
import type { ReportInput } from './types';

const mc = (id: string, extra: Partial<Material> = {}): Material =>
  ({ id, name: id, model: 'mohr_coulomb', unit_weight: 19, unit_weight_sat: null, cohesion: 5, friction_angle: 30, ...extra }) as Material;

/** V047a en v0.10, con agua con nombre, grillas, Hu, B̄, relleno y una `udl` que genera exceso. */
export function agWaterDoc(): ModelDoc {
  const doc = loadCaseDoc('V047a');
  doc.version = '0.10';
  doc.materials = [
    mc('soil', { piezometric: 'nivel_alto', hu: 'auto', bbar: 0.85 }),
    mc('relleno', { bbar_fill: true, hu: 0.6 }),
    mc('seco', { piezometric: 'dry' }),
    mc('malla', { pore_grid: 'g_tps', bbar: 0.5 }),
    mc('arcilla', { ru: 0.3 }),
    mc('plano'),
  ];
  doc.water = {
    unit_weight: 9.81,
    piezometric_line: [[30, 25], [60, 33], [90, 35]],
    piezometrics: [
      { id: 'nivel_alto', line: [[30, 30], [60, 34], [90, 36]] },
      { id: 'nivel_bajo', line: [[30, 22], [90, 28]] },
    ],
    pore_grids: [
      { id: 'g_tin', quantity: 'total_head', interpolation: 'tin', points: [[30, 20, 30], [90, 20, 28], [60, 40, 35], [45, 30, 32], [75, 30, 31]] },
      { id: 'g_tps', quantity: 'pore_pressure', interpolation: 'tps', outside: 'extrapolate', points: [[30, 20, 10], [90, 20, 12], [60, 40, 0], [45, 30, 5], [75, 30, 6], [60, 25, 8]] },
    ],
  };
  doc.loads = [
    { type: 'udl', id: 'q1', x1: 40, x2: 50, q: 20, excess_pore_pressure: true },
    { type: 'udl', id: 'q2', x1: 60, x2: 70, q: 10 },
    { type: 'line', id: 'p1', x: 55, p: 50, angle: 10 },
  ];
  return doc;
}

/** El mismo modelo sin `udl` que genere exceso. */
export function agPlainLoadsDoc(): ModelDoc {
  const doc = agWaterDoc();
  doc.loads = [{ type: 'udl', id: 'q2', x1: 60, x2: 70, q: 10 }];
  return doc;
}

/** Un modelo de desembalse (E20b §1): línea de después, línea de antes y envolvente R en el material. */
export function agRapidDoc(method: 'duncan_3_stage' | 'usace_2_stage' | 'bbar' = 'duncan_3_stage'): ModelDoc {
  const doc = loadCaseDoc('V047a');
  doc.version = '0.10';
  doc.materials = [method === 'bbar' ? mc('dam', { bbar: 1 }) : mc('dam', { drawdown: { c_r: 1200, phi_r: 16 } })];
  doc.water = { unit_weight: 9.81, piezometric_line: [[30, 22], [90, 24]] };
  doc.analysis = { ...doc.analysis, rapid_drawdown: { method, piezometric_line_before: [[30, 33], [60, 34], [90, 35]] } };
  return doc;
}

/** Las dovelas de cada método convergido con `pore_excess` (Δu = 1,5·(i + 1) kPa) y `pore_pressure` que lo incluye. */
export function withPoreExcess(results: MethodReport[]): MethodReport[] {
  return results.map((r) => ({
    ...r,
    slices: r.slices.map((s, i) => (i % 3 === 2 ? { ...s, pore_pressure: 10 } : { ...s, pore_pressure: 10 + 1.5 * (i + 1), pore_excess: 1.5 * (i + 1) })),
  }));
}

/** Entrada con el modelo v0.10 de agua y las dovelas simuladas con `pore_excess` (una de cada tres, como el motor: lo omite cuando vale 0). */
export function agWaterInput(): ReportInput {
  const base = sampleInput();
  return { ...base, model: agWaterDoc(), results: withPoreExcess(base.results) };
}

export const RD_DUNCAN: RapidDrawdownReport = {
  method: 'duncan_3_stage',
  stages: [
    { stage: 1, fos: 1.9812, status: 'converged', iterations: 5 },
    { stage: 2, fos: 0.9123, status: 'converged', iterations: 7 },
    { stage: 3, fos: 1.0431, status: 'converged', iterations: 6 },
  ],
  fos_final: 1.0431,
  governing_stage: 3,
  drained_slices: 4,
  kc_clamped: 2,
  kc_fallback: 1,
  u_clipped: 0,
  soil_weight_before_line: true,
};

/** Entrada con desembalse: Bishop con tres etapas (con `soil_weight_before_line`) y Spencer con la etapa 2 sin convergir (sin FS final y sin el campo de peso). */
export function agRapidInput(): ReportInput {
  const base = sampleInput();
  const [bishop, spencer] = base.results as [MethodReport, MethodReport];
  const failed: RapidDrawdownReport = {
    method: 'duncan_3_stage',
    stages: [
      { stage: 1, fos: 2.01, status: 'converged', iterations: 4 },
      { stage: 2, fos: null, status: 'not_converged', iterations: 500 },
    ],
    fos_final: null,
    governing_stage: null,
    drained_slices: 0,
    kc_clamped: 0,
    kc_fallback: 0,
    u_clipped: 0,
  };
  return { ...base, model: agRapidDoc(), results: [{ ...bishop, rapid_drawdown: RD_DUNCAN }, { ...spencer, status: 'not_converged', fos: null, rapid_drawdown: failed }] };
}
