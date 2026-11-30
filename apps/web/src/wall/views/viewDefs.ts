// Definiciones de las pestañas del tablist «Vistas» (MB-E19 punto 6): Lienzo, Resultados, Alternativas (solo berlinés) e
// Informe, numeradas en ese orden. Las firmas son las de `types.ts`.

import { IconCanvas, IconDoc, IconTable } from '../../ui/icons';
import type { WallKind } from '../types';
import type { WallViewDef, WallViewId } from './types';

/** Vistas del tipo: Lienzo, Resultados, Alternativas (solo berlinés) e Informe, numeradas en ese orden. */
export function wallViews(kind: WallKind | null): readonly WallViewDef[] {
  const ids: readonly WallViewId[] = kind === 'soldier_pile_lagging' ? ['canvas', 'results', 'alternatives', 'report'] : ['canvas', 'results', 'report'];
  const labels: Record<WallViewId, string> = { canvas: 'Lienzo', results: 'Resultados', alternatives: 'Alternativas', report: 'Informe' };
  const icons = { canvas: IconCanvas, results: IconTable, alternatives: IconTable, report: IconDoc } as const;
  return ids.map((id, i) => ({
    id,
    tabId: `wa-view-${id}`,
    panelId: `wa-view-${id}-panel`,
    label: labels[id],
    number: i + 1,
    icon: icons[id],
  }));
}
