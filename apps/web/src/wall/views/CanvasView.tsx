// Lienzo del muro (MB-E19 punto 6, MB-P1U2): una tarjeta `section.ua-canvas-card` con la figura a escala del tipo y el HUD
// («Resumen del cálculo», `div.rs`). Con 1200 px o más, el HUD flota arriba a la izquierda y la figura usa el hueco libre
// (`stageFor`); los rótulos no cubren el HUD (`covered`). Bajo 1200 px, y siempre en el berlinés (sus dos figuras van a todo
// el ancho), el HUD es una línea compacta con un botón que la despliega. El berlinés, con 1200 px o más y si caben, pone el
// diagrama a la izquierda y la sección a la derecha con la misma escala de profundidad (`berlinLayout`, MB-P2E2); si no, una
// debajo de otra. Ningún hueco recorta su contenido: si
// no cabe, se desplaza dentro y es una región enfocable con nombre.

import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import '../../editor/app/resultSummary.css';
import './views.css';
import { IconChevronDown, IconWarning } from '../../ui/icons';
import { FigureBoundary } from '../figures/FigureBoundary';
import { SECTION_PAD, anchorLabelWidth, berlinLayout, type BerlinLayout } from '../figures/berlinLayout';
import { section as sectionGeometry } from '../figures/geometry';
import { PressureDiagram } from '../figures/PressureDiagram';
import { RetainingDrawing } from '../figures/RetainingDrawing';
import { SectionDrawing } from '../figures/SectionDrawing';
import { SeismicChart } from '../figures/SeismicChart';
import { SheetPileDiagram } from '../figures/SheetPileDiagram';
import type { Box } from '../figures/retaining';
import { cantileverFigureInput, pressureFigureInput, sectionFigureInput, seismicFigureInput, sheetPileFigureInput } from '../figureInputs';
import type { Doc } from '../form';
import { PathLink, Sub, type FieldLink } from '../labels';
import { plainSub } from '../plainSub';
import { wallErrorTitle } from '../format';
import { CASE_LABEL } from '../results02';
import { reportKind, type WallEarthThrustReport, type WallReport, type WallRetainingReport, type WallSheetPileReport } from '../types';
import { useScrollable } from '../scrollable';
import { MissingNotice } from './MissingNotice';
import { caseFor, hudOf, reachable, STALE_ERROR_TEXT, STALE_NOTE_TEXT } from './runModel';
import { hudInStage, stageFor, type HudBox, type StageRect } from './stage';
import { useMediaQuery } from './useMediaQuery';
import type { WallRun, WallViewProps } from './types';

/** Separación entre dos figuras del mismo lienzo (px). */
const GAP_PX = 8;
/** Ancho (px de ventana) desde el que el HUD flota y el berlinés va lado a lado. */
const WIDE_QUERY = '(min-width: 1200px)';
/** Teléfono: la página se apila y la figura tiene un alto fijo (la tarjeta crece con su contenido, sin hueco vacío). */
const PHONE_QUERY = '(max-width: 760px)';
const PHONE_FIG_H = 480;
/**
 * Pie bajo el dibujo del voladizo (el pie de la figura en el lienzo: una o dos líneas de caption), px. Con 60 px, a 1024 × 768
 * el muro caía a 1:100 (39 % del alto de la tarjeta); con 36 px cabe 1:75 (MB-P2E, punto 4).
 */
const CANTILEVER_PIE_PX = 36;
/** Pie bajo la sección del berlinés apilado (leyenda de seis filas y caption), px. Lado a lado lo da `berlinLayout`. */
const SECTION_PIE_PX = 160;

/** Medida del lienzo: el HUD flota sobre la tarjeta (`overlay`) y la figura va en `stage`; `width`/`height` es su hueco. */
interface Geo {
  overlay: boolean;
  stage: StageRect | null;
  hud: HudBox | null;
  width: number;
  height: number;
}

/** Medida igual a la anterior: no se vuelve a pintar (evita bucles entre el hueco y la medida). */
function sameGeo(a: Geo | null, b: Geo): boolean {
  return a !== null && a.overlay === b.overlay && a.width === b.width && a.height === b.height && JSON.stringify([a.stage, a.hud]) === JSON.stringify([b.stage, b.hud]);
}

/** Tamaño mínimo con que se dibuja una figura (px). Sin medida (panel oculto, o antes del primer cálculo de la medida) se
 * dibuja con él: el dibujo no se desmonta por el tamaño, así el nodo `svg` se conserva al ir y volver de cada vista (MB-E19). */
const MIN_FIG_W = 240;
const MIN_FIG_H = 200;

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

/** Una figura del lienzo: su nombre (para el respaldo de error y la región) y cómo se dibuja en un hueco de `w` × `h` px. */
interface FigureSpec {
  key: string;
  name: string;
  render: (w: number, h: number, covered: readonly Box[]) => ReactNode;
}

/**
 * Berlinés lado a lado (MB-P2E2): la escala, el ancho del diagrama y las columnas de la leyenda para el hueco `stage` (px), o
 * `null` si no caben lado a lado. Las dos figuras comparten escala de profundidad y altura de z = 0 (`berlinLayout`).
 */
function berlinSideLayout(run: WallRun, doc: Doc, stage: { width: number; height: number }): BerlinLayout | null {
  if (run.kind !== 'ok' || reportKind(run.report) !== 'soldier_pile_lagging') return null;
  const input = sectionFigureInput(run.report as WallReport, doc);
  if (!input) return null;
  const g = sectionGeometry(input);
  return berlinLayout({
    stageWidth: stage.width,
    stageHeight: stage.height,
    gap: GAP_PX,
    boxWidthM: g.box.x1 - g.box.x0,
    boxHeightM: g.box.z1 - g.box.z0,
    labelWidthPx: anchorLabelWidth(g),
  });
}

/** Las figuras del tipo, con sus números (`figureInputs.ts`): voladizo (sección y sismo), berlinés (presiones y sección), empuje, tablestaca. */
function figuresOf(run: WallRun, doc: Doc, selectedCase: WallViewProps['selectedCase'], side: BerlinLayout | null): FigureSpec[] {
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
        render: (w, h, covered) => (
          <RetainingDrawing input={input} caseName={label} maxWidthPx={w} maxHeightPx={h - CANTILEVER_PIE_PX} covered={covered} compact />
        ),
      });
    }
    if (r.seismic) {
      const sin = seismicFigureInput(r.seismic);
      specs.push({ key: 'seismic', name: 'gráfico sísmico', render: (w) => <SeismicChart input={sin} maxWidthPx={w} /> });
    }
  } else if (kind === 'soldier_pile_lagging') {
    const pressure = pressureFigureInput(report as WallReport, doc);
    const section = sectionFigureInput(report as WallReport, doc);
    if (pressure) {
      const align = side ? { widthPx: side.diagramWidth, pxPerMeter: side.pxPerMeter, topPx: SECTION_PAD.top } : undefined;
      specs.push({ key: 'pressure', name: 'diagrama aparente', render: () => <PressureDiagram input={pressure} align={align} /> });
    }
    if (section) {
      specs.push({
        key: 'section',
        name: 'sección del muro',
        render: (w, h) => <SectionDrawing input={section} maxWidthPx={w} maxHeightPx={Math.max(120, h - SECTION_PIE_PX)} layout={side ?? undefined} />,
      });
    }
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

/** Un trozo de la línea compacta: «M_máx» va con la _ como subíndice, como en las figuras. */
function PillText({ text }: { text: string }) {
  const at = text.indexOf('_');
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <sub>{text.slice(at + 1)}</sub>
    </>
  );
}

/** Hueco de una figura: si su contenido desborda, es una región enfocable con nombre (no se recorta). */
function FigSlot({ name, style, children }: { name: string; style: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollable = useScrollable(ref);
  return (
    <div
      ref={ref}
      className="wall-fig-slot"
      style={style}
      data-testid="wall-fig-slot"
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? name : undefined}
      tabIndex={scrollable ? 0 : undefined}
    >
      {children}
    </div>
  );
}

export function WallCanvasView(props: WallViewProps) {
  const { kind, doc, run, current, selectedCase, onGoToField, onViewChange, missingNotice } = props;
  const shownMissing = missingNotice !== null && missingNotice.length > 0;
  const wide = useMediaQuery(WIDE_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  const cardRef = useRef<HTMLElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const [geo, setGeo] = useState<Geo | null>(null);
  const [hudOpen, setHudOpen] = useState(false);
  // Si la figura desborda su hueco, el hueco es una región enfocable con nombre (axe).
  const scrollable = useScrollable(stageRef);

  const berlin = kind === 'soldier_pile_lagging';
  // HUD compacto: bajo 1200 px, y siempre en el berlinés, cuyas dos figuras necesitan el ancho del lienzo.
  const compactHud = !wide || berlin;

  // Antes de pintar: se mide la tarjeta y el HUD, y se vuelve a medir cuando cambian de tamaño (el HUD cambia con el cálculo).
  // El hueco también se observa: al volver a mostrarse el panel, la tarjeta cambia de tamaño antes que el hueco (que a veces se
  // lee con ancho 0 en ese mismo instante), y sin él la medida se quedaba en 0 hasta redimensionar la ventana (MB-P1U2).
  useLayoutEffect(() => {
    const card = cardRef.current;
    const hud = hudRef.current;
    const stage = stageRef.current;
    if (!card || !hud || !stage || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => {
      const next = measure(card, hud, stage);
      setGeo((prev) => (sameGeo(prev, next) ? prev : next));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(card);
    observer.observe(hud);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const state = hudStateOf(run, current);
  const hud = run.kind === 'ok' ? hudOf(run.report, selectedCase) : null;
  const link: FieldLink = { reachable: (path) => reachable(kind, path), go: onGoToField };
  const covered = geo?.overlay && geo.hud && geo.stage ? hudInStage(geo.hud, geo.stage) : null;
  const coveredList = covered ? [covered] : [];

  const width = Math.max(geo?.width ?? 0, MIN_FIG_W);
  const height = phone ? PHONE_FIG_H : Math.max(geo?.height ?? 0, MIN_FIG_H);
  // Berlinés con 1200 px o más: si caben lado a lado, una escala y un alto comunes (el diagrama y la sección alineados en z).
  const side = berlin && wide && !phone && geo !== null ? berlinSideLayout(run, doc, { width, height }) : null;
  const specs = figuresOf(run, doc, selectedCase, side);
  const pair = specs.length === 2;
  // Dos figuras lado a lado: el berlinés si `berlinLayout` los coloca; el resto, si el hueco es ancho (como antes).
  const sideBySide = pair && (berlin ? side !== null : width >= 1.2 * height);
  const usable = Math.max(0, width - GAP_PX);
  // Berlinés: el diagrama a la izquierda con su ancho y la sección a la derecha con el suyo. Resto: mitades.
  const slotWidths = side && sideBySide ? [side.diagramWidth, side.sectionWidth] : sideBySide ? [Math.floor(usable / 2), usable - Math.floor(usable / 2)] : specs.map(() => width);
  // Apiladas: cada figura puede usar todo el alto del hueco y la tarjeta se desplaza si no caben las dos. Repartir el alto
  // obligaba a escalas más pequeñas que las que caben (el voladizo del ejemplo S2 caía a 1:200 con 1:100 disponible).
  const stackedH = height;
  const stageStyle = geo?.overlay && geo.stage ? { left: geo.stage.left, top: geo.stage.top, width: geo.stage.width, height: geo.stage.height } : undefined;

  const error = run.kind === 'error' ? run.view : null;
  const showHud = hud !== null && (state === 'current' || state === 'stale');
  return (
    <section
      ref={cardRef}
      className="ua-canvas-card wall-canvas-card"
      data-kind={kind}
      data-state={state}
      data-compact={compactHud ? 'true' : undefined}
      data-testid="wall-canvas"
    >
      <div
        ref={hudRef}
        className="rs wall-hud"
        role="group"
        aria-label="Resumen del cálculo"
        data-testid="result-summary"
        data-state={state}
        data-compact={compactHud ? 'true' : undefined}
        data-notice={shownMissing ? 'yes' : undefined}
      >
        {state === 'busy' ? (
          <p className="rs-empty" data-testid="calc-progress">
            <span className="gs-spinner" aria-hidden="true" /> Calculando…
          </p>
        ) : null}
        {missingNotice !== null && missingNotice.length > 0 ? <MissingNotice missing={missingNotice} onGoToFirst={() => onGoToField(missingNotice[0]?.path ?? '')} /> : null}
        {state === 'empty' && !shownMissing ? <p className="rs-empty muted">Sin resultados. Pulse «Calcular» para ver el resultado del documento.</p> : null}
        {state === 'error' && error ? (
          <p className="rs-error" data-testid="rs-engine-error" title={wallErrorTitle(error)}>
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
        {state === 'error' && error && !current ? (
          <p className="rs-stale-note small" role="status" data-testid="rs-error-stale">
            {STALE_ERROR_TEXT}
          </p>
        ) : null}
        {showHud && compactHud ? (
          <button
            type="button"
            className="wall-hud-pill"
            aria-expanded={hudOpen}
            aria-controls={bodyId}
            data-testid="wall-hud-pill"
            title={plainSub(hud.compact)}
            onClick={() => setHudOpen((open) => !open)}
          >
            <span className="gs-mono wall-hud-pill-text">
              {hud.compactParts.map((part, i) => (
                <span key={part.text} className={part.optional ? 'wall-hud-opt' : undefined}>
                  {i > 0 ? ' · ' : ''}
                  <PillText text={part.text} />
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
          <div id={bodyId} className="wall-hud-body" hidden={compactHud && !hudOpen}>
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
            {hud.verdict ? (
              <p className="rs-verdict small">
                <Sub text={hud.verdict} />
              </p>
            ) : null}
            {hud.notes.map((note) => (
              <p key={note} className="rs-global small">
                <Sub text={note} />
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
        data-direction={sideBySide ? 'row' : 'column'}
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
        ) : (
          specs.map((spec, i) => (
            <FigSlot key={spec.key} name={spec.name} style={{ width: slotWidths[i], height: sideBySide ? height : undefined }}>
              <FigureBoundary name={spec.name}>
                {spec.render(slotWidths[i], sideBySide || !pair ? height : stackedH, coveredList)}
              </FigureBoundary>
            </FigSlot>
          ))
        )}
      </div>
    </section>
  );
}
