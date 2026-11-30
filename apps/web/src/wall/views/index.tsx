// Vistas del documento de muro (MB-E19). ESTE ARCHIVO ES UN ESQUELETO DEL COORDINADOR: fija los nombres y las firmas que
// importa `WallApp` (P1-U1). P1-U2 lo reemplaza por las vistas reales (puede repartirlas en varios archivos de esta carpeta,
// pero conserva estos exports y sus firmas).

import { IconCanvas, IconDoc, IconTable } from '../../ui/icons';
import type { WallKind } from '../types';
import type { WallExports, WallJsonEditor, WallRun, WallRunStatus, WallViewDef, WallViewProps } from './types';

export type { WallExports, WallJsonEditor, WallRun, WallRunStatus, WallViewDef, WallViewId, WallViewProps } from './types';

/** Vistas del tipo: Lienzo, Resultados, Alternativas (solo berlinés) e Informe, numeradas en ese orden. */
export function wallViews(kind: WallKind | null): readonly WallViewDef[] {
  const ids = kind === 'soldier_pile_lagging' ? (['canvas', 'results', 'alternatives', 'report'] as const) : (['canvas', 'results', 'report'] as const);
  const labels = { canvas: 'Lienzo', results: 'Resultados', alternatives: 'Alternativas', report: 'Informe' } as const;
  const icons = { canvas: IconCanvas, results: IconTable, alternatives: IconTable, report: IconDoc } as const;
  return ids.map((id, i) => ({ id, tabId: `wa-view-${id}`, panelId: `wa-view-${id}-panel`, label: labels[id], number: i + 1, icon: icons[id] }));
}

/** Chip de estado de la cabecera. */
export function wallRunStatus(run: WallRun, current: boolean): WallRunStatus {
  if (run.kind === 'running') return { text: 'Calculando…', tone: 'accent', title: 'Calculando el documento' };
  if (run.kind === 'error') return { text: 'Error de cálculo', tone: 'danger', title: 'El motor no pudo calcular el documento' };
  if (run.kind === 'ok') return current ? { text: 'Calculado', tone: 'neutral', title: 'Calculado' } : { text: 'Cambios sin calcular', tone: 'warn', title: 'El resultado es de una versión anterior' };
  return { text: 'Sin calcular', tone: 'neutral', title: 'Sin calcular' };
}

function Pending({ name }: { name: string }) {
  return <p className="small muted">Vista «{name}» pendiente (P1-U2).</p>;
}

/** Lienzo: tarjeta `section.ua-canvas-card` con la figura a escala del tipo y el HUD (`div.rs`, «Resumen del cálculo»). */
export function WallCanvasView(_props: WallViewProps) {
  return <Pending name="Lienzo" />;
}

/** Resultados: tablas del informe (sin las figuras, que viven en Lienzo), tabla de casos con selección, hipótesis y avisos. */
export function WallResultsView(_props: WallViewProps) {
  return <Pending name="Resultados" />;
}

/** Alternativas del berlinés: barrido con el óptimo marcado y filtro de factibles. */
export function WallAlternativesView(_props: WallViewProps & { exports: WallExports }) {
  return <Pending name="Alternativas" />;
}

/** Informe: título, contenido, exportaciones y el editor JSON del documento. */
export function WallReportView(_props: WallViewProps & { exports: WallExports; json: WallJsonEditor }) {
  return <Pending name="Informe" />;
}
