// Chip de estado de la cabecera (`span.gs-chip`, MB-E19 punto 6 y 7). Puro: el texto y el tono salen del estado del cálculo y
// del informe; el componente solo lo pinta. Nunca «ok» junto a un FS: el tono es neutro o de aviso.

import { fsText } from '../format';
import { CASE_LABEL } from '../results02';
import { reportKind, type WallAnyReport, type WallReport, type WallRetainingReport } from '../types';
import { lowestFs } from './runModel';
import type { WallRun, WallRunStatus } from './types';

/** Texto del chip con un cálculo vigente: «Calculado · FS mín. 1,380», «Calculado · factible» o «Calculado». */
function calculatedText(report: WallAnyReport): { text: string; title: string } {
  const kind = reportKind(report);
  if (kind === 'cantilever_retaining') {
    // MB-E31.10: el menor de las tres columnas «(mín.)» del informe, con la columna que lo da.
    const governing = lowestFs((report as WallRetainingReport).stability.cases);
    if (governing === null) return { text: 'Calculado', title: 'Calculado' };
    const where = { sliding: 'deslizamiento', sliding_without_passive: 'deslizamiento sin pasivo', overturning: 'volcamiento' }[governing.kind];
    return {
      text: `Calculado · FS mín. ${fsText(governing.value)} · ${where}`,
      title: `FS mínimo ${fsText(governing.value)} al ${where} (caso ${CASE_LABEL[governing.caseId]}), el menor de las columnas «(mín.)» del informe`,
    };
  }
  if (kind === 'soldier_pile_lagging') {
    const feasible = (report as WallReport).design.feasible;
    const text = feasible ? 'Calculado · factible' : 'Calculado · no factible';
    return { text, title: feasible ? 'Calculado: la alternativa del documento es factible' : 'Calculado: la alternativa del documento no es factible' };
  }
  return { text: 'Calculado', title: 'Calculado' };
}

/**
 * Texto del `title` del chip con los rótulos que faltan: los seis primeros y «y N más» (MB-E23.2).
 */
export function missingTitle(labels: readonly string[]): string {
  const shown = labels.slice(0, MISSING_TITLE_MAX).join(', ');
  const more = labels.length - MISSING_TITLE_MAX;
  return more > 0 ? `Datos que faltan: ${shown} y ${more} más` : `Datos que faltan: ${shown}`;
}

/** Cuántos rótulos caben en el `title` del chip antes de «y N más». */
const MISSING_TITLE_MAX = 6;

/**
 * Estado del chip: el del cálculo (calculando, error) o, con un resultado, su texto y si vale para el documento. Sin
 * resultado, «Faltan N datos» con tono de aviso si el documento no tiene todos los obligatorios (`missingLabels`, los
 * rótulos en orden), y «Listo para calcular» si los tiene. Con un resultado de otra versión, «Resultados desactualizados»
 * manda aunque falten datos.
 */
export function wallRunStatus(run: WallRun, current: boolean, missingLabels: readonly string[] = []): WallRunStatus {
  if (run.kind === 'running') return { text: 'Calculando…', tone: 'accent', title: 'Calculando el documento' };
  if (run.kind === 'error') return { text: 'Error de cálculo', tone: 'danger', title: 'El motor no pudo calcular el documento' };
  if (run.kind === 'ok') {
    // MB-E22.5: el mismo vocabulario que el talud («Resultados desactualizados» con un resultado de otra versión).
    if (!current) return { text: 'Resultados desactualizados', tone: 'warn', title: 'El resultado es de una versión anterior' };
    const { text, title } = calculatedText(run.report);
    return { text, tone: 'neutral', title };
  }
  const missing = missingLabels.length;
  if (missing > 0) {
    return {
      text: missing === 1 ? 'Falta 1 dato' : `Faltan ${missing} datos`,
      tone: 'warn',
      title: missingTitle(missingLabels),
    };
  }
  return { text: 'Listo para calcular', tone: 'neutral', title: 'Listo para calcular' };
}

