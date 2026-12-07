// Desembalse rápido en los resultados (E20b §7, E20g, E20i–E20m): textos, etapas y filas de resumen por método. Puro y sin DOM: lo consume la
// tarjeta de resultados (`ui/RapidDrawdownResults.tsx`) y lo podrá consumir el informe (PDF y CSV, pista WEB-informe).

import { RD_METHOD_LABELS } from '../editor/state/rapidDrawdown';
import type { MethodKind, MethodReport, RapidDrawdownMethod, RapidDrawdownReport, RapidDrawdownStage, SolveStatus } from '../engine/types';

/** Los mismos términos que la tabla de resultados y el informe PDF. */
const STATUS_LABELS: Record<SolveStatus, string> = { converged: 'Convergió', not_converged: 'No convergió', invalid: 'No válida' };

export const statusLabel = (s: SolveStatus): string => STATUS_LABELS[s] ?? String(s);

/** Un método con desembalse en el informe del motor. */
export interface RapidDrawdownRecord {
  method: MethodKind;
  report: RapidDrawdownReport;
}

/** Los métodos del informe que traen `rapid_drawdown`, en el orden del informe (el motor lo omite sin `analysis.rapid_drawdown`). */
export function rapidDrawdownRecords(results: readonly MethodReport[]): RapidDrawdownRecord[] {
  return results.flatMap((r) => (r.rapid_drawdown ? [{ method: r.method, report: r.rapid_drawdown }] : []));
}

export const rapidDrawdownMethodLabel = (m: RapidDrawdownMethod): string => RD_METHOD_LABELS[m] ?? String(m);

const CONSOLIDATION = 'consolidación con la línea de antes (resistencia drenada)';

/** Qué calcula cada etapa de cada método (E20b §2 a §6). Una etapa que el método no tiene se rotula solo con su número. */
export function stageLabel(method: RapidDrawdownMethod, stage: number): string {
  if (method === 'bbar') return stage === 1 ? 'Única resolución' : `Etapa ${stage}`;
  if (stage === 1) return `Etapa 1 · ${CONSOLIDATION}`;
  if (stage === 2) {
    return method === 'usace_2_stage'
      ? 'Etapa 2 · tras el descenso: la menor entre la envolvente drenada y la R (envolvente de 1970)'
      : 'Etapa 2 · tras el descenso: resistencia no drenada τff en los materiales con envolvente R';
  }
  if (stage === 3 && method === 'duncan_3_stage') return 'Etapa 3 · drenaje: las dovelas cuya resistencia drenada es menor que τff vuelven a drenadas';
  return `Etapa ${stage}`;
}

/** Una línea bajo el título de cada método: qué resolvió. */
export function stagesNote(method: RapidDrawdownMethod): string {
  if (method === 'bbar') return 'Una sola resolución con la línea de después: u = u de antes − B̄·γw·Δh en los materiales con B̄, recortada a u ≥ 0.';
  return method === 'usace_2_stage' ? 'Dos etapas (envolvente compuesta de 1970).' : 'Tres etapas (Duncan, Wright y Wong; USACE EM 1110-2-1902, apéndice G).';
}

/** E20m §6: la explicación breve del campo `soil_weight_before_line`. */
export const SOIL_WEIGHT_TRUE_TEXT =
  'El análisis pesó el suelo de las etapas posteriores a la primera (y el de la resolución con B̄) con la línea de antes, porque algún material que cruza la superficie tiene γsat distinto de γ (E20g). Las presiones de poros y el empuje del agua siguen la línea de cada etapa.';
export const SOIL_WEIGHT_FALSE_TEXT =
  'La regla de peso quedó inerte: ningún material que cruza la superficie tiene γsat distinto de γ, así que el suelo pesa lo mismo con una línea que con la otra.';
export const SOIL_WEIGHT_DECISION_NOTE =
  'Es la decisión que el análisis toma una vez por superficie, antes de resolver las etapas posteriores: si la etapa 1 no converge, el campo informa igualmente esa decisión.';

/** Texto de «Peso del suelo con la línea de antes», o `null` cuando el informe es de un motor anterior (el campo falta). */
export function soilWeightText(rd: RapidDrawdownReport): { value: string; explanation: string } | null {
  if (typeof rd.soil_weight_before_line !== 'boolean') return null;
  return rd.soil_weight_before_line ? { value: 'Sí', explanation: SOIL_WEIGHT_TRUE_TEXT } : { value: 'No', explanation: SOIL_WEIGHT_FALSE_TEXT };
}

/** El texto cuando la etapa que gobierna no convergió (`fos_final` y `governing_stage` nulos, E20c §5, E20j §1). */
export const NO_FINAL_FOS_TEXT = 'La etapa que gobierna no convergió: no hay FS final. El estado de cada etapa está en la tabla.';

export const isGoverning = (rd: RapidDrawdownReport, s: RapidDrawdownStage): boolean => rd.governing_stage !== null && rd.governing_stage === s.stage;

/** Los cuatro conteos de dovelas de un método con desembalse (los de la tarjeta de resultados y los del informe), con su rótulo. */
export const rapidDrawdownCountRows = (rd: RapidDrawdownReport): [string, number][] => [
  ['Dovelas devueltas a drenadas por la etapa 3', rd.drained_slices],
  ['Dovelas con Kc acotado a [1, Kf]', rd.kc_clamped],
  ['Dovelas con el recurso τff = mín(τ₁, τ_Kf)', rd.kc_fallback],
  ['Dovelas con u recortada a 0 (B̄)', rd.u_clipped],
];
