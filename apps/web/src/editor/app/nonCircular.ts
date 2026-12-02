// «Buscar también superficies no circulares» del bloque «Revisión del muro» (MB-E31.5). Lógica pura, sin React: los comandos que activan, en el
// mismo modelo, el refinamiento no circular de la búsqueda que ya tiene el talud (semillas desde la circular, `non_circular`, que exige la
// versión 0.6; el almacén sube la versión al aplicar `search/set`) y quitan Bishop, que no se admite con superficies no circulares. Son los
// mismos comandos que da el panel «Búsqueda» al marcar «Superficie no circular»: la prueba con el WASM corre sobre su resultado.

import { searchMinima } from '../../bridge/wallReview';
import type { AnalysisReport, MethodKind } from '../../engine/types';
import { METHOD_ORDER } from '../panels/forms';
import type { EditorCommand, ModelDoc } from '../types';
import type { EngineRun } from './reportInput';

/** Semillas y vértices por omisión del motor (F6.4). */
export const NON_CIRCULAR_SEEDS = 3;
export const NON_CIRCULAR_MAX_VERTICES = 33;

/** ¿Se ofrece el botón? El talud tiene búsqueda circular y aún no pide la no circular. */
export function canSearchNonCircular(doc: ModelDoc): boolean {
  const search = doc.analysis.search;
  return Boolean(search) && !search?.non_circular;
}

/** Los comandos del botón, o `[]` si no hay búsqueda o ya es no circular. Con Bishop se quita de los métodos; si no queda ninguno, Spencer. */
export function nonCircularCommands(doc: ModelDoc): EditorCommand[] {
  const search = doc.analysis.search;
  if (!search || search.non_circular) return [];
  const commands: EditorCommand[] = [{ type: 'search/set', search: { ...search, non_circular: { seeds: NON_CIRCULAR_SEEDS, max_vertices: NON_CIRCULAR_MAX_VERTICES } } }];
  const methods: readonly MethodKind[] = doc.analysis.methods ?? ['bishop'];
  if (methods.includes('bishop')) {
    const rest = methods.filter((m) => m !== 'bishop');
    commands.push({ type: 'analysis/patch', patch: { methods: METHOD_ORDER.filter((m) => (rest.length > 0 ? rest : (['spencer'] as MethodKind[])).includes(m)) } });
  }
  return commands;
}

/**
 * El resultado circular que se conserva al pulsar «Buscar también superficies no circulares» (MB-E32.2): el cálculo vigente de antes del botón
 * (todos sus métodos, con sus superficies y avisos; Bishop incluido, que el botón quita del modelo) y el hash del cálculo no circular que le
 * sigue, que es al único al que corresponde.
 */
export interface CircularBaseline {
  report: AnalysisReport;
  sha256: string;
}

/**
 * El resultado previo que se conserva, o `null` si no había uno circular o el cálculo nuevo no cambió el modelo. Un resultado previo que cruzaba
 * el muro (`beforeBlocked`) no se conserva: su FS no es válido para la estabilidad global y no puede ser el mínimo circular que se compara.
 */
export function circularBaselineOf(before: EngineRun | null, after: EngineRun | null, beforeBlocked = false): CircularBaseline | null {
  if (before === null || after === null || before.sha256 === after.sha256 || beforeBlocked) return null;
  if (searchMinima(before.report).nonCircularActive) return null; // el previo ya era no circular: no hay un circular que conservar
  return { report: before.report, sha256: after.sha256 };
}

/** El informe circular que vale para el cálculo mostrado: el conservado, solo si ese cálculo es el que le siguió. */
export function circularReportFor(baseline: CircularBaseline | null, run: Pick<EngineRun, 'sha256'> | null): AnalysisReport | null {
  return baseline !== null && run !== null && baseline.sha256 === run.sha256 ? baseline.report : null;
}
