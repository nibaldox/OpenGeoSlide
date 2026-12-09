// Lienzo del muro continuo anclado (MB3-E9 E-5): la tarjeta de siempre (`ua-canvas-card`, HUD compacto «N filas · T máx = … kN/m · M diseño = … kN·m/m» y, con `basal`, «FS fondo = …») con el
// perfil a la izquierda —muro, estratos, napa, filas con su tramo libre y el bulbo coloreado por estrato— y las presiones apiladas a la derecha, a la misma escala de profundidad
// (`layout03`). Lado a lado con 760 px o más de hueco; apiladas debajo de eso. Ningún hueco recorta su contenido: si no cabe, el hueco se desplaza y es una región enfocable
// con nombre. El HUD es siempre la línea compacta (como el berlinés), porque las dos figuras necesitan el ancho de la tarjeta.

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '../../../editor/app/resultSummary.css';
import '../../views/views.css';
import { IconChevronDown, IconWarning } from '../../../ui/icons';
import { wallErrorTitle } from '../../format';
import { FigureBoundary } from '../../figures/FigureBoundary';
import { PathLink, Sub } from '../../labels';
import { EngineText } from '../engineText';
import { useScrollable } from '../../scrollable';
import { MissingNotice } from '../../views/MissingNotice';
import { STALE_ERROR_TEXT, STALE_NOTE_TEXT } from '../../views/runModel';
import type { AnchoredViewProps } from '../module';
import type { AnchoredReport } from '../types03';
import './figures03.css';
import { layout03, type Layout03 } from './layout03';
import { ProfileDrawing03, ProfileLegend03 } from './ProfileDrawing03';
import { PressureLegend03, PressureStack03 } from './PressureStack03';
import { docOf, profileGeometry, type ProfileGeometry } from './profile03';
import { hud03 } from './summary03';

/** Tamaño mínimo con que se dibuja el hueco (px): sin medida (panel oculto o antes del primer pintado) se dibuja con él, para que el svg no se desmonte al ir y volver de cada vista. */
const MIN_STAGE_W = 240;
const MIN_STAGE_H = 200;

type HudState = 'empty' | 'busy' | 'error' | 'current' | 'stale';

const hudStateOf = (run: AnchoredViewProps['run'], current: boolean): HudState => (run.kind === 'running' ? 'busy' : run.kind === 'error' ? 'error' : run.kind === 'ok' ? (current ? 'current' : 'stale') : 'empty');

/** Las dos figuras con sus leyendas, cada una en su hueco y dentro de su límite de errores. */
export function CanvasFigures03({ report, geometry, layout }: { report: AnchoredReport; geometry: ProfileGeometry; layout: Layout03 }) {
  return (
    <>
      <div className="wall-fig-slot" data-testid="wall-fig-slot" style={{ width: layout.profile.width }}>
        <FigureBoundary name="perfil del muro">
          <ProfileDrawing03 geometry={geometry} report={report} layout={layout} />
          <ProfileLegend03 geometry={geometry} />
        </FigureBoundary>
      </div>
      <div className="wall-fig-slot" data-testid="wall-fig-slot" style={{ width: layout.pressure.width }}>
        <FigureBoundary name="presiones apiladas">
          <PressureStack03 report={report} layout={layout} />
          <PressureLegend03 report={report} />
        </FigureBoundary>
      </div>
    </>
  );
}

export function Canvas03({ run, current, onGoToField, onViewChange, missingNotice, link }: AnchoredViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [hudOpen, setHudOpen] = useState(false);
  const scrollable = useScrollable(stageRef);

  // Antes de pintar se mide el hueco y se vuelve a medir cuando cambia de tamaño (la barra «Modelo» o la ventana).
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => setSize((prev) => (prev !== null && prev.w === stage.clientWidth && prev.h === stage.clientHeight ? prev : { w: stage.clientWidth, h: stage.clientHeight }));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const state = hudStateOf(run, current);
  const report = run.kind === 'ok' ? (run.report as unknown as AnchoredReport) : null;
  const text = run.kind === 'ok' ? run.text : '';
  const hud = useMemo(() => (report === null ? null : hud03(report)), [report]);
  const geometry = useMemo(() => (report === null ? null : profileGeometry(report, docOf(text))), [report, text]);
  const layout = useMemo(() => (geometry === null ? null : layout03({ stageWidth: Math.max(size?.w ?? 0, MIN_STAGE_W), stageHeight: Math.max(size?.h ?? 0, MIN_STAGE_H), box: geometry.box, bands: geometry.bands.length, rows: geometry.rows.length })), [geometry, size]);
  const shownMissing = missingNotice !== null && missingNotice.length > 0;
  const showHud = hud !== null && (state === 'current' || state === 'stale');
  const error = run.kind === 'error' ? run.view : null;

  return (
    <section className="ua-canvas-card wall-canvas-card" data-kind="anchored_wall" data-state={state} data-compact="true" data-testid="wall-canvas">
      <div className="rs wall-hud" role="group" aria-label="Resumen del cálculo" data-testid="result-summary" data-state={state} data-compact="true" data-notice={shownMissing ? 'yes' : undefined}>
        {state === 'busy' ? (
          <p className="rs-empty" data-testid="calc-progress">
            <span className="gs-spinner" aria-hidden="true" /> Calculando…
          </p>
        ) : null}
        {shownMissing ? <MissingNotice missing={missingNotice} onGoToFirst={() => onGoToField(missingNotice[0]?.path ?? '')} /> : null}
        {state === 'empty' && !shownMissing ? <p className="rs-empty muted">Sin resultados. Pulse «Calcular» para ver el resultado del documento.</p> : null}
        {state === 'error' && error ? (
          <p className="rs-error" data-testid="rs-engine-error" title={wallErrorTitle(error)}>
            <IconWarning size={14} />
            <span className="rs-error-text">
              {error.kind === 'document' && error.path ? (
                <>
                  <PathLink path={error.path} link={link} />: <EngineText text={error.message} />
                </>
              ) : (
                <EngineText text={error.message} />
              )}
            </span>
          </p>
        ) : null}
        {state === 'error' && error && !current ? (
          <p className="rs-stale-note small" role="status" data-testid="rs-error-stale">
            {STALE_ERROR_TEXT}
          </p>
        ) : null}
        {showHud ? (
          <button type="button" className="wall-hud-pill" aria-expanded={hudOpen} aria-controls={bodyId} data-testid="wall-hud-pill" title={hud.compact} onClick={() => setHudOpen((open) => !open)}>
            <span className="gs-mono wall-hud-pill-text">
              {hud.compactParts.map((part, i) => (
                <span key={part.text}>
                  {i > 0 ? ' · ' : ''}
                  {part.text}
                </span>
              ))}
            </span>
            {state === 'stale' ? (
              <span className="gs-chip rs-chip" data-tone="warn">
                Desactualizado
              </span>
            ) : null}
            <IconChevronDown size={16} />
          </button>
        ) : null}
        {showHud ? (
          <div id={bodyId} className="wall-hud-body" hidden={!hudOpen}>
            <p className="gs-eyebrow rs-eyebrow">Resultado · {hud.title}</p>
            <dl className="wall-hud-lines">
              {hud.lines.map((line) => (
                <div key={line.label} className="wall-hud-line">
                  <dt>
                    <Sub text={line.label} />
                  </dt>
                  <dd>
                    <span className="gs-mono wall-hud-value" data-tone={state === 'stale' ? 'stale' : undefined}>
                      <Sub text={line.value} />
                    </span>
                    {line.detail ? (
                      <span className="wall-hud-detail">
                        <Sub text={line.detail} />
                      </span>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
            {hud.verdict ? <p className="rs-verdict small">{hud.verdict}</p> : null}
            {hud.notes.map((note) => (
              <p key={note} className="rs-global small">
                {note}
              </p>
            ))}
            {hud.warnings > 0 ? (
              <p className="rs-advisories small" data-testid="rs-advisories">
                <IconWarning size={13} />
                <span>{hud.warnings === 1 ? '1 aviso del motor' : `${hud.warnings} avisos del motor`}</span>
              </p>
            ) : null}
            {state === 'stale' ? (
              <p className="rs-stale-note small" role="status" data-testid="rs-stale-note">
                {STALE_NOTE_TEXT}
              </p>
            ) : null}
            <button type="button" className="rs-table-link link-button" onClick={() => onViewChange('results')}>
              Ver tabla de resultados
            </button>
          </div>
        ) : null}
      </div>

      <div
        ref={stageRef}
        className="wall-stage"
        data-direction={layout?.direction === 'row' ? 'row' : 'column'}
        data-state={state}
        role={scrollable ? 'region' : undefined}
        aria-label={scrollable ? 'Figura a escala' : undefined}
        tabIndex={scrollable ? 0 : undefined}
      >
        {report === null || geometry === null || layout === null ? (
          <p className="wall-stage-note muted">La figura a escala sale del cálculo: pulse «Calcular».</p>
        ) : (
          <CanvasFigures03 report={report} geometry={geometry} layout={layout} />
        )}
      </div>
    </section>
  );
}
