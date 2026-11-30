// Lienzo del muro (MB-E19 punto 6, MB-P1U2): una tarjeta `section.ua-canvas-card` con la figura a escala del tipo y el HUD
// («Resumen del cálculo», `div.rs`) flotando arriba a la izquierda, como en el editor. La figura se dibuja en el hueco que el
// HUD deja libre (`stageFor`), y los rótulos de la figura no cubren el HUD (`covered`). En ventanas estrechas el HUD va
// estático debajo de la figura.

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import '../../editor/app/resultSummary.css';
import './views.css';
import { IconWarning } from '../../ui/icons';
import { FigureBoundary } from '../figures/FigureBoundary';
import { PressureDiagram } from '../figures/PressureDiagram';
import { RetainingDrawing } from '../figures/RetainingDrawing';
import { SectionDrawing } from '../figures/SectionDrawing';
import { SeismicChart } from '../figures/SeismicChart';
import { SheetPileDiagram } from '../figures/SheetPileDiagram';
import type { Box } from '../figures/retaining';
import { cantileverFigureInput, pressureFigureInput, sectionFigureInput, seismicFigureInput, sheetPileFigureInput } from '../figureInputs';
import type { Doc } from '../form';
import { PathLink, type FieldLink } from '../labels';
import { CASE_LABEL } from '../results02';
import { reportKind, type WallEarthThrustReport, type WallReport, type WallRetainingReport, type WallSheetPileReport } from '../types';
import { caseFor, hudOf, reachable, STALE_NOTE_TEXT } from './runModel';
import { hudInStage, stageFor, type HudBox, type StageRect } from './stage';
import { useScrollable } from '../scrollable';
import type { WallRun, WallViewProps } from './types';

/** Separación entre dos figuras del mismo lienzo (px). */
const GAP_PX = 8;

/** Medida del lienzo: el HUD flota sobre la tarjeta (`overlay`) y la figura va en `stage`; `width`/`height` es su hueco. */
interface Geo {
  overlay: boolean;
  stage: StageRect | null;
  hud: HudBox | null;
  width: number;
  height: number;
}

/** Mide la tarjeta y el HUD. Sobre la tarjeta, la figura va en el hueco que el HUD deja libre; estático, toda la anchura. */
function measure(card: HTMLElement, hud: HTMLElement, stage: HTMLElement): Geo {
  if (getComputedStyle(hud).position !== 'absolute') {
    return { overlay: false, stage: null, hud: null, width: stage.clientWidth, height: stage.clientHeight };
  }
  const c = card.getBoundingClientRect();
  const h = hud.getBoundingClientRect();
  const ox = c.left + card.clientLeft;
  const oy = c.top + card.clientTop;
  const hudBox: HudBox = { left: h.left - ox, top: h.top - oy, right: h.right - ox, bottom: h.bottom - oy };
  const rect = stageFor({ width: card.clientWidth, height: card.clientHeight }, hudBox);
  return { overlay: true, stage: rect, hud: hudBox, width: rect.width, height: rect.height };
}

/** Una figura del lienzo: su nombre (para el respaldo de error) y cómo se dibuja en un hueco de `w` × `h` px. */
interface FigureSpec {
  key: string;
  name: string;
  render: (w: number, h: number, covered: readonly Box[]) => ReactNode;
}

/** Las figuras del tipo, con sus números (`figureInputs.ts`): voladizo (sección y sismo), berlinés (presiones y sección), empuje, tablestaca. */
function figuresOf(run: WallRun, doc: Doc, selectedCase: WallViewProps['selectedCase']): FigureSpec[] {
  if (run.kind !== 'ok') return [];
  const report = run.report;
  const kind = reportKind(report);
  const specs: FigureSpec[] = [];
  if (kind === 'cantilever_retaining') {
    const r = report as WallRetainingReport;
    const chosen = caseFor(r, selectedCase);
    const input = chosen ? cantileverFigureInput(r, doc, chosen.id) : null;
    if (chosen && input) {
      const label = CASE_LABEL[chosen.id];
      specs.push({
        key: 'cantilever',
        name: 'muro en voladizo',
        // El pie (caption y leyenda sin sitio) ocupa unos 36 px bajo el dibujo: el dibujo se mide sin ellos.
        render: (w, h, covered) => <RetainingDrawing input={input} caseName={label} maxWidthPx={w} maxHeightPx={h - 36} covered={covered} compact />,
      });
    }
    if (r.seismic) {
      const sin = seismicFigureInput(r.seismic);
      specs.push({ key: 'seismic', name: 'gráfico sísmico', render: (w) => <SeismicChart input={sin} maxWidthPx={w} /> });
    }
  } else if (kind === 'soldier_pile_lagging') {
    const pressure = pressureFigureInput(report as WallReport, doc);
    const section = sectionFigureInput(report as WallReport, doc);
    if (pressure) specs.push({ key: 'pressure', name: 'diagrama aparente', render: () => <PressureDiagram input={pressure} /> });
    if (section) specs.push({ key: 'section', name: 'sección del muro', render: (w, h) => <SectionDrawing input={section} maxWidthPx={w} maxHeightPx={h} /> });
  } else if (kind === 'earth_thrust') {
    const sin = seismicFigureInput((report as WallEarthThrustReport).seismic);
    specs.push({ key: 'seismic', name: 'gráfico sísmico', render: (w) => <SeismicChart input={sin} maxWidthPx={w} /> });
  } else if (kind === 'cantilever_sheet_pile') {
    const sheet = sheetPileFigureInput(report as WallSheetPileReport, doc);
    if (sheet) specs.push({ key: 'sheet', name: 'tablestaca', render: (_w, h) => <SheetPileDiagram input={sheet} maxHeightPx={h} /> });
  }
  return specs;
}

/** Estado del HUD: sin cálculo, calculando, con error, vigente o desactualizado. */
type HudState = 'empty' | 'busy' | 'error' | 'current' | 'stale';

function hudStateOf(run: WallRun, current: boolean): HudState {
  if (run.kind === 'running') return 'busy';
  if (run.kind === 'error') return 'error';
  if (run.kind === 'ok') return current ? 'current' : 'stale';
  return 'empty';
}

export function WallCanvasView(props: WallViewProps) {
  const { kind, doc, run, current, selectedCase, onGoToField, onViewChange } = props;
  const cardRef = useRef<HTMLElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);
  // Si la figura desborda su hueco (dos figuras en un hueco bajo), el hueco es una región enfocable con nombre (axe).
  const scrollable = useScrollable(stageRef);

  // Antes de pintar: se mide la tarjeta y el HUD, y se vuelve a medir cuando cambian de tamaño (el HUD cambia con el cálculo).
  useLayoutEffect(() => {
    const card = cardRef.current;
    const hud = hudRef.current;
    const stage = stageRef.current;
    if (!card || !hud || !stage || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => setGeo(measure(card, hud, stage));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(card);
    observer.observe(hud);
    return () => observer.disconnect();
  }, []);

  const state = hudStateOf(run, current);
  const hud = run.kind === 'ok' ? hudOf(run.report, selectedCase) : null;
  const link: FieldLink = { reachable: (path) => reachable(kind, path), go: onGoToField };
  const covered = geo?.overlay && geo.hud && geo.stage ? hudInStage(geo.hud, geo.stage) : null;
  const coveredList = covered ? [covered] : [];

  const specs = figuresOf(run, doc, selectedCase);
  const width = geo?.width ?? 0;
  const height = geo?.height ?? 0;
  const horizontal = specs.length === 2 && width >= 1.2 * height;
  const slotW = horizontal ? Math.floor((width - GAP_PX) / 2) : width;
  const slotH = specs.length === 2 && !horizontal ? Math.floor((height - GAP_PX) / 2) : height;
  const stageStyle = geo?.overlay && geo.stage ? { left: geo.stage.left, top: geo.stage.top, width: geo.stage.width, height: geo.stage.height } : undefined;

  const error = run.kind === 'error' ? run.view : null;
  return (
    <section ref={cardRef} className="ua-canvas-card wall-canvas-card" data-kind={kind} data-state={state} data-testid="wall-canvas">
      <div ref={hudRef} className="rs wall-hud" role="group" aria-label="Resumen del cálculo" data-testid="result-summary" data-state={state}>
        {state === 'busy' ? (
          <p className="rs-empty" data-testid="calc-progress">
            <span className="gs-spinner" aria-hidden="true" /> Calculando…
          </p>
        ) : null}
        {state === 'empty' ? <p className="rs-empty muted">Sin resultados. Pulse «Calcular» para ver el resultado del documento.</p> : null}
        {state === 'error' && error ? (
          <p className="rs-error" data-testid="rs-engine-error" title={error.message}>
            <IconWarning size={14} />
            <span className="rs-error-text">
              {error.kind === 'document' && error.path ? (
                <>
                  <PathLink path={error.path} link={link} />: {error.message}
                </>
              ) : (
                error.message
              )}
            </span>
          </p>
        ) : null}
        {hud !== null && (state === 'current' || state === 'stale') ? (
          <>
            <p className="gs-eyebrow rs-eyebrow">Resultado · {hud.title}</p>
            <dl className="wall-hud-lines">
              {hud.lines.map((line) => (
                <div key={line.label} className="wall-hud-line">
                  <dt>{line.label}</dt>
                  <dd>
                    <span className="gs-mono wall-hud-value" data-tone={state === 'stale' ? 'stale' : undefined}>
                      {line.value}
                    </span>
                    {line.detail ? <span className="wall-hud-detail">{line.detail}</span> : null}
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
                <span>
                  {hud.warnings === 1 ? '1 aviso del motor' : `${hud.warnings} avisos del motor`}
                </span>{' '}
                <button type="button" className="rs-advisories-link link-button" onClick={() => onViewChange('results')}>
                  Ver en Resultados
                </button>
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
          </>
        ) : null}
      </div>

      <div
        ref={stageRef}
        className="wall-stage"
        data-direction={horizontal ? 'row' : 'column'}
        data-state={state}
        style={stageStyle}
        role={scrollable ? 'region' : undefined}
        aria-label={scrollable ? 'Figura a escala' : undefined}
        tabIndex={scrollable ? 0 : undefined}
      >
        {run.kind !== 'ok' || specs.length === 0 ? (
          <p className="wall-stage-note muted">
            {run.kind === 'ok' ? 'Este documento no tiene figura a escala.' : 'La figura a escala sale del cálculo: pulse «Calcular».'}
          </p>
        ) : width < 120 || height < 120 ? (
          <p className="wall-stage-note muted">El lienzo es demasiado pequeño para la figura: amplíe la ventana.</p>
        ) : (
          specs.map((spec) => (
            <div key={spec.key} className="wall-fig-slot" style={{ width: slotW, height: slotH }}>
              <FigureBoundary name={spec.name}>{spec.render(slotW, slotH, coveredList)}</FigureBoundary>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
