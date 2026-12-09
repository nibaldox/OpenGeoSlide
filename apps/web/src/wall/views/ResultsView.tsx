// Vista «Resultados» (MB-E19 punto 6, MB-P1U2): las tablas del informe sin figuras (van en Lienzo). En el voladizo, la tabla de
// casos se elige con un clic y el HUD y la figura siguen el caso elegido. Sin cálculo o con error, lo dice; con un resultado
// de otra versión del documento, lo marca como desactualizado.

import { PathLink, type FieldLink } from '../labels';
import { Results } from '../Results';
import { RetainingResults, SheetResults, ThrustResults } from '../Results02';
import { wallErrorTitle, type WallErrorView } from '../format';
import { reportKind, type WallEarthThrustReport, type WallReport, type WallRetainingReport, type WallSheetPileReport } from '../types';
import { reachable, STALE_ERROR_TEXT } from './runModel';
import { ViewBody } from './ViewBody';
import type { WallRun, WallViewProps } from './types';

/** Un error del motor o del documento, con «Ir al campo» si la ruta del error lo permite. */
export function WallErrorNote({ view, link, stale = false }: { view: WallErrorView; link: FieldLink; stale?: boolean }) {
  return (
    <div className="banner banner-error" role="alert" data-testid="wall-error" title={wallErrorTitle(view)}>
      {view.kind === 'document' && view.path ? (
        <>
          <PathLink path={view.path} link={link} />
          {': '}
        </>
      ) : null}
      {view.message}
      {stale ? (
        <p className="small" data-testid="wall-error-stale">
          {STALE_ERROR_TEXT}
        </p>
      ) : null}
    </div>
  );
}

/** Lo que muestra la vista sin un resultado que pintar: calculando, sin calcular o con error. `null` si hay resultado. */
export function noResultNote(run: WallRun, link: FieldLink, current = true) {
  if (run.kind === 'running') return <p className="muted wall-view-note">Calculando…</p>;
  if (run.kind === 'error') return <WallErrorNote view={run.view} link={link} stale={!current} />;
  if (run.kind === 'idle') return <p className="muted wall-view-note">Sin resultados. Pulse «Calcular» para ver las tablas del documento.</p>;
  return null;
}

export function WallResultsView(props: WallViewProps) {
  const { kind, doc, run, current, selectedCase, onSelectCase, onGoToField, onViewChange } = props;
  const link: FieldLink = { reachable: (path) => reachable(kind, path), go: onGoToField };
  const empty = noResultNote(run, link, current);
  if (empty !== null || run.kind !== 'ok') return <ViewBody name="Resultados" testId="wall-results">{empty}</ViewBody>;

  const report = run.report;
  const rk = reportKind(report);
  return (
    <ViewBody name="Resultados" testId="wall-results">
      {!current ? (
        <p className="banner" role="status" data-testid="wall-results-stale">
          Desactualizado: estas tablas son de una versión anterior del documento. Pulse «Calcular».
        </p>
      ) : null}
      {rk === 'cantilever_retaining' ? (
        <RetainingResults report={report as WallRetainingReport} selectedCase={selectedCase} onSelectCase={onSelectCase} link={link} />
      ) : null}
      {rk === 'earth_thrust' ? <ThrustResults report={report as WallEarthThrustReport} link={link} /> : null}
      {rk === 'cantilever_sheet_pile' ? <SheetResults report={report as WallSheetPileReport} link={link} /> : null}
      {rk === 'soldier_pile_lagging' ? (
        <Results report={report as WallReport} doc={doc} link={link} onOpenSweep={() => onViewChange('alternatives')} />
      ) : null}
    </ViewBody>
  );
}
