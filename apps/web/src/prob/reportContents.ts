// «Contenido» de la vista Informe con el bloque probabilístico (M2-WB): agrega «Análisis probabilístico» a la lista de secciones solo si el
// cálculo trae `probabilistic`; sin él la lista es la de `reportContents` de siempre. Va aparte de `shellModel.ts` (que edita otro escritor).

import type { ReportContentItem } from '../editor/app/shellModel';
import type { AnalysisReport } from '../engine/types';

export const PROB_REPORT_LABEL = 'Análisis probabilístico';

/** Inserta la sección después de «Factor de seguridad por método» (el lugar que ocupa en el PDF). */
export function withProbSection(items: readonly ReportContentItem[], report: AnalysisReport | null | undefined): ReportContentItem[] {
  if (!report?.probabilistic) return [...items];
  const at = items.findIndex((i) => i.label === 'Factor de seguridad por método');
  const next = [...items];
  next.splice(at < 0 ? next.length : at + 1, 0, { label: PROB_REPORT_LABEL, included: true });
  return next;
}
