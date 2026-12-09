// Lógica pura del armazón de la herramienta de muros (MB-E19, P1-U1): por qué no se puede exportar, rótulos del documento y
// de la barra de estado, paso y vista activos, avisos sin paso y pista de exportación. Sin React ni DOM: se prueba en Node.

import { documentTitle } from '../../editor/app/docTitle';
import type { Issue } from '../form';
import { draftMessage, type DraftIssue } from '../drafts';
import { stepOfPath, wallSteps } from '../state/steps';
import type { WallKind } from '../types';
import type { WallRun, WallViewId } from '../views/types';

/** Campos con borrador inválido y campos con JSON inválido: lo que bloquea «Calcular» y las exportaciones. */
export interface WallBlockers {
  /** Número de campos con texto que no es un número válido. */
  drafts: number;
  /** El JSON del editor no es válido (el documento se queda en el último válido). */
  jsonError: boolean;
}

/** Un resultado vale si es del documento actual (misma revisión del store) y nada lo bloquea. Sin cálculo, nunca vale. */
export function resultIsCurrent(run: WallRun, revision: number, blockers: WallBlockers): boolean {
  if (run.kind === 'idle') return false;
  return run.revision === revision && blockers.drafts === 0 && !blockers.jsonError;
}

/** Resultado de un cálculo anterior al documento que se ve: «Cambios sin calcular» en la barra de la acción. */
export function resultIsStale(run: WallRun, current: boolean): boolean {
  return run.kind === 'ok' && !current;
}

/**
 * Por qué no se puede exportar, o `null` si sí. Las exportaciones valen solo con un resultado del documento actual y sin
 * campos ni JSON inválidos (como el editor: «Solo se exporta el resultado de la revisión actual»).
 */
export function exportBlockedReason(input: WallBlockers & { run: WallRun; current: boolean }): string | null {
  if (input.drafts > 0) return 'Hay campos con texto no válido: corríjalos antes de exportar.';
  if (input.jsonError) return 'El JSON del documento no es válido: corríjalo antes de exportar.';
  if (input.run.kind === 'ok' && input.current) return null;
  if (input.run.kind === 'ok') return 'Hay cambios sin calcular: pulse «Calcular» antes de exportar.';
  if (input.run.kind === 'error') return 'El último cálculo falló: corrija el documento y pulse «Calcular».';
  return 'Pulse «Calcular» antes de exportar.';
}

/** Pista de exportación: se ve con un resultado obsoleto o tras intentar exportar (como `visibleExportHint` del editor). */
export function exportHintVisible(input: { blocked: string | null; stale: boolean; attempted: boolean }): boolean {
  return input.blocked !== null && (input.stale || input.attempted);
}

/** Estado del archivo y de los borradores, en la barra de estado: «· archivo sin cambios · 1 borrador sin aplicar». */
export function fileStatusText(input: { dirty: boolean; drafts: number; busy: boolean }): string {
  const parts = [input.dirty ? 'archivo con cambios sin guardar' : 'archivo sin cambios'];
  if (input.drafts === 1) parts.push('borrador sin aplicar');
  else if (input.drafts > 1) parts.push(`${input.drafts} borradores sin aplicar`);
  if (input.busy) parts.push('calculando…');
  return `· ${parts.join(' · ')}`;
}

/** Rótulo del documento en la cabecera del área: su título (o archivo) y si tiene cambios sin guardar. */
export function docLabelText(input: { fileName: string | null; title: string | null | undefined; example: boolean; dirty: boolean }): string {
  return `${documentTitle(input)} · ${input.dirty ? 'con cambios sin guardar' : 'sin cambios'}`;
}

/** Paso que se muestra: el pedido si el tipo lo tiene; si no, el primero del tipo. Sin tipo, ninguno (`''`). `stepIds`: los pasos del tipo si no son los del núcleo (los de la 0.3 vienen del módulo diferido). */
export function activeStepOf(kind: WallKind | null, step: string, stepIds?: readonly string[]): string {
  const ids = stepIds ?? (kind === null ? [] : wallSteps(kind).map((s) => s.id));
  return ids.includes(step) ? step : (ids[0] ?? '');
}

/** Vista que se muestra: la pedida si el tipo la tiene; si no, el lienzo (p. ej. «Alternativas» tras cambiar de tipo). */
export function activeViewOf(ids: readonly WallViewId[], view: WallViewId): WallViewId {
  return ids.includes(view) ? view : 'canvas';
}

/** Incidencias cuya ruta no pertenece a ningún paso: no se ven bajo un campo, así que se avisan aparte. */
export function unplacedIssues(kind: WallKind, issues: readonly Issue[], stepOf: (path: string) => string | null = (path) => stepOfPath(kind, path)): Issue[] {
  return issues.filter((issue) => stepOf(issue.path) === null);
}

/** Cuántos campos con borrador inválido pertenecen a un paso: cambiar de paso los descarta, así que se pide confirmación. */
export function draftsInStep(kind: WallKind, keys: readonly string[], step: string, stepOf: (path: string) => string | null = (path) => stepOfPath(kind, path)): number {
  return keys.filter((key) => stepOf(key) === step).length;
}

/** Barra «Modelo» plegada: la preferencia guardada solo cuenta desde 761 px (en el móvil la barra se apila). */
export function sideCollapsedNow(preference: boolean, desktop: boolean): boolean {
  return preference && desktop;
}

/** Texto para la línea de avisos de los borradores (`draftMessage`), o `null` sin borradores. */
export function draftNoticeText(drafts: readonly DraftIssue[]): string | null {
  return draftMessage(drafts);
}
