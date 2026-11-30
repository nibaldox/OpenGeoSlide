// Chip de estado de la cabecera (`span.gs-chip`, MB-E19 punto 6 y 7). Puro: el texto y el tono salen del estado del cálculo y
// del informe; el componente solo lo pinta. Nunca «ok» junto a un FS: el tono es neutro o de aviso.

import { fsText } from '../format';
import { CASE_LABEL } from '../results02';
import { reportKind, type WallAnyReport, type WallReport, type WallRetainingReport } from '../types';
import { governingFs, retainingExtremes } from './runModel';
import type { WallRun, WallRunStatus } from './types';

/** Texto del chip con un cálculo vigente: «Calculado · FS mín. 1,380», «Calculado · factible» o «Calculado». */
function calculatedText(report: WallAnyReport): { text: string; title: string } {
  const kind = reportKind(report);
  if (kind === 'cantilever_retaining') {
    const governing = governingFs(retainingExtremes((report as WallRetainingReport).stability.cases));
    if (governing === null) return { text: 'Calculado', title: 'Calculado' };
    const where = governing.kind === 'sliding' ? 'deslizamiento' : 'volcamiento';
    return {
      text: `Calculado · FS mín. ${fsText(governing.value)}`,
      title: `FS mínimo ${fsText(governing.value)} al ${where} (caso ${CASE_LABEL[governing.caseId]}), entre los casos del informe`,
    };
  }
  if (kind === 'soldier_pile_lagging') {
    const feasible = (report as WallReport).design.feasible;
    const text = feasible ? 'Calculado · factible' : 'Calculado · no factible';
    return { text, title: feasible ? 'Calculado: la alternativa del documento es factible' : 'Calculado: la alternativa del documento no es factible' };
  }
  return { text: 'Calculado', title: 'Calculado' };
}

/** Estado del chip: el del cálculo (sin calcular, calculando, error) o, con un resultado, su texto y si vale para el documento. */
export function wallRunStatus(run: WallRun, current: boolean): WallRunStatus {
  if (run.kind === 'running') return { text: 'Calculando…', tone: 'accent', title: 'Calculando el documento' };
  if (run.kind === 'error') return { text: 'Error de cálculo', tone: 'danger', title: 'El motor no pudo calcular el documento' };
  if (run.kind === 'ok') {
    // MB-E22.5: el mismo vocabulario que el talud («Resultados desactualizados» con un resultado de otra versión).
    if (!current) return { text: 'Resultados desactualizados', tone: 'warn', title: 'El resultado es de una versión anterior' };
    const { text, title } = calculatedText(run.report);
    return { text, tone: 'neutral', title };
  }
  return { text: 'Listo para calcular', tone: 'neutral', title: 'Listo para calcular' };
}
