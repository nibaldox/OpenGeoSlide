// Resumen y estado de cada paso del documento de muro (MB-E18, punto 3). Puro.
//
// Mismas reglas que el talud (`stepStates` de `editor/app/shellModel.ts`, UA-E3 §4), en este orden:
//   error (alguna incidencia del paso) › borrador (un campo con texto sin aplicar) › vacío u opcional › hecho.
// Con los datos de cada tipo: un paso sin datos es `optional` si el paso lo es, o `empty` si no; un paso con datos
// y campos obligatorios sin rellenar es `empty`; uno completo es `done`. A diferencia del talud, el documento de muro
// no tiene incidencias de aviso (`validateDocument` solo da errores), así que no hay estado `warn`.

import { plainSub } from '../plainSub';
import type { StepState, StepStatus } from '../../editor/app/shellModel';
import type { Doc, Issue } from '../form';
import type { WallKind } from '../types';
import { withoutMissingIssues } from './invalid';
import { oneLine } from './summaries';
import { missingText } from './summaries';
import { stepOfPath, wallStepRules } from './steps';

/**
 * Resumen y estado de los pasos de un tipo de muro.
 *
 * - `issues`: la salida de `validateDocument(doc)`. Cada incidencia de un valor inválido cuenta como error del paso que contiene
 *   su ruta; las que solo dicen que falta un dato (`isMissingIssue`) no: eso es el estado de faltante (MB-E26.4).
 * - `draftKeys`: **rutas JSON** (p. ej. `pile.catalog[0].depth`, no etiquetas como en el talud) de los campos con un
 *   borrador sin aplicar, como un número a medio escribir. La ola 2 pasará la ruta de cada campo con borrador. Cada
 *   ruta cuenta como borrador de su paso.
 *
 * Una incidencia o un borrador cuya ruta no tiene paso no se muestra bajo ningún paso.
 */
export function wallStepStates(
  kind: WallKind,
  doc: Doc,
  issues: readonly Issue[],
  draftKeys: readonly string[] = [],
): Record<string, StepState> {
  const errors = new Map<string, number>();
  for (const issue of withoutMissingIssues(doc, issues)) {
    const id = stepOfPath(kind, issue.path);
    if (id !== null) errors.set(id, (errors.get(id) ?? 0) + 1);
  }
  const drafted = new Set<string>();
  for (const key of draftKeys) {
    const id = stepOfPath(kind, key);
    if (id !== null) drafted.add(id);
  }

  const out: Record<string, StepState> = {};
  for (const step of wallStepRules(kind)) {
    const active = step.active(doc);
    // Los obligatorios cuentan sus campos aunque su bloque falte (MB-E23): «Faltan N datos» en lugar de «Sin datos».
    const missing = step.counted(doc) ? step.missing(doc) : 0;
    const summary = missing > 0 ? missingText(missing) : !active ? step.idle : step.summary(doc);
    const errorCount = errors.get(step.id) ?? 0;
    const base: StepStatus = !active ? (step.optional ? 'optional' : 'empty') : missing > 0 ? 'empty' : 'done';
    const status: StepStatus = errorCount > 0 ? 'error' : drafted.has(step.id) ? 'draft' : base;
    out[step.id] = { summary: plainSub(oneLine(summary)), status, errorCount };
  }
  return out;
}
