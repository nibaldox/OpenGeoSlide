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

/** Cuántas rutas caben en el `title` del chip con incidencias antes de «y N más» (MB3-E15 E15-3). */
const ISSUES_TITLE_MAX = 3;

/**
 * Estado del chip: el del cálculo (calculando, error) o, con un resultado, su texto y si vale para el documento. Sin
 * resultado, «Faltan N datos» con tono de aviso si el documento no tiene todos los obligatorios (`missingLabels`, los
 * rótulos en orden), y «Listo para calcular» si los tiene. Con un resultado de otra versión, «Resultados desactualizados»
 * manda aunque falten datos. Las incidencias locales (`issuePaths`, solo la 0.3: MB3-E15 E15-3) van entre lo desactualizado y los datos
 * que faltan: «N incidencias», con las primeras rutas en el título. Con `moduleLoading` (la 0.3 sin su módulo, MB3-E16 E16-2) el chip dice que
 * carga: calculando > cargando > lo demás; con `moduleFailed` (el `import()` del módulo falló, MB3-E17 E17-5): calculando > fallo de carga > cargando.
 */
export function wallRunStatus(
  run: WallRun,
  current: boolean,
  missingLabels: readonly string[] = [],
  issuePaths: readonly string[] = [],
  moduleLoading = false,
  moduleFailed = false,
): WallRunStatus {
  if (run.kind === 'running') return { text: 'Calculando…', tone: 'accent', title: 'Calculando el documento' };
  // MB3-E17 E17-5: si el módulo no llegó (`import()` rechazó) el chip no puede seguir diciendo que carga: calculando > fallo de carga > cargando > lo demás.
  if (moduleFailed) return { text: 'No se pudo cargar el muro anclado', tone: 'nok', title: 'Recargue la página para volver a intentarlo' };
  // MB3-E16 E16-2: con la 0.3 y su módulo diferido sin cargar no hay con qué contar datos ni incidencias: ni «Listo para calcular» ni «Faltan N datos».
  if (moduleLoading) return { text: 'Cargando el muro anclado…', tone: 'accent', title: 'Se está cargando el editor del muro continuo anclado' };
  if (run.kind === 'error') {
    // MB3-E15 E15-2: un error de una versión anterior es un resultado desactualizado, como uno que calculó.
    if (!current) return { text: 'Resultados desactualizados', tone: 'warn', title: 'El error es de una versión anterior: pulse «Calcular»' };
    return { text: 'Error de cálculo', tone: 'nok', title: 'El motor no pudo calcular el documento' };
  }
  if (run.kind === 'ok') {
    // MB-E22.5: el mismo vocabulario que el talud («Resultados desactualizados» con un resultado de otra versión).
    if (!current) return { text: 'Resultados desactualizados', tone: 'warn', title: 'El resultado es de una versión anterior' };
    const { text, title } = calculatedText(run.report);
    return { text, tone: 'neutral', title };
  }
  if (issuePaths.length > 0) {
    const more = issuePaths.length - ISSUES_TITLE_MAX;
    const shown = issuePaths.slice(0, ISSUES_TITLE_MAX).join(', ');
    return {
      text: issuePaths.length === 1 ? '1 incidencia' : `${issuePaths.length} incidencias`,
      tone: 'nok',
      title: `${issuePaths.length === 1 ? 'Incidencia' : 'Incidencias'}: ${shown}${more > 0 ? ` y ${more} más` : ''}`,
    };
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


/** ¿Corre «Calcular» (botón y Ctrl+Intro)? No mientras calcula, con borradores inválidos ni mientras carga el módulo de la 0.3 (MB3-E16 E16-2). */
export function canCalculate(run: WallRun, draftCount: number, moduleLoading: boolean): boolean {
  return run.kind !== 'running' && draftCount === 0 && !moduleLoading;
}
