// Vista «Alternativas» del muro berlinés (MB-E19 punto 6, MB-P1U2): el barrido de separación e inclinación, con el óptimo
// marcado, el filtro de factibles, la comparación con el documento y la sensibilidad. Solo existe para el berlinés.

import { reachable } from './runModel';
import { SweepSection } from '../Results';
import { reportKind, type WallReport } from '../types';
import type { FieldLink } from '../labels';
import { noResultNote } from './ResultsView';
import { ViewBody } from './ViewBody';
import type { WallExports, WallViewProps } from './types';

export function WallAlternativesView(props: WallViewProps & { exports: WallExports }) {
  const { kind, doc, run, current, exports: ex, onGoToField } = props;
  const link: FieldLink = { reachable: (path) => reachable(kind, path), go: onGoToField };
  const csv = ex.onAlternativesCsv;
  const hint = ex.blocked;
  const empty = noResultNote(run, link, current);
  return (
    <ViewBody name="Alternativas del barrido" testId="wall-alternatives">
      {csv ? (
        <div className="wall-view-bar">
          <button type="button" className="gs-btn" disabled={hint !== null} title={hint ?? 'Alternativas en CSV'} aria-describedby={hint !== null ? 'wall-alt-hint' : undefined} onClick={csv}>
            CSV de alternativas
          </button>
          {hint !== null ? (
            <span id="wall-alt-hint" className="wall-export-hint small">
              {hint}
            </span>
          ) : null}
        </div>
      ) : null}
      {empty}
      {run.kind === 'ok' && reportKind(run.report) === 'soldier_pile_lagging' ? (
        <>
          {!current ? (
            <p className="banner" role="status" data-testid="wall-alternatives-stale">
              Desactualizado: el barrido es de una versión anterior del documento. Pulse «Calcular».
            </p>
          ) : null}
          <SweepSection report={run.report as WallReport} doc={doc} />
        </>
      ) : null}
      {run.kind === 'ok' && reportKind(run.report) !== 'soldier_pile_lagging' ? <p className="muted wall-view-note">Este tipo no tiene barrido de alternativas.</p> : null}
    </ViewBody>
  );
}
