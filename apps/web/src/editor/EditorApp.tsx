// Aplicación del editor en el armazón A «Flujo de trabajo»: barra lateral «Modelo» con los diez pasos y el pie de acción, vistas
// (lienzo, resultados, casos, informe), cabecera (menús y chip por portal) y barra de estado (abrir, guardar, importar, calcular, informe).
// Parte del documento y llega al informe PDF. Toda la lógica no visual vive en `app/` (con pruebas en Node).

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DEMO_KEY_PREFIX, loadBuiltinCases } from '../cases';
import type { EngineClient } from '../engine/client';
import type { MethodKind } from '../engine/types';
import { loadDraftChain, type Draft } from '../io/draft';
import { parseCsv } from '../io/csv';
import { parseDxf, type DxfParseResult } from '../io/dxf';
import { sha256Hex, openOgsJson } from '../io/ogsJson';
import type { CsvImportResult } from '../io/types';
import { buildReportPdf } from '../report/pdf';
import './app/editor-app.css';
import './app/newModel.css';
import './app/docLabel.css';
import { buildScene } from '../render/scene';
import { CrackSummary } from '../ui/CrackResults';
import { useConfirm } from '../ui/ConfirmDialog';
import { DropdownMenu } from '../ui/DropdownMenu';
import { Legend } from '../ui/Legend';
import { IconCollapse, IconRedo, IconUndo } from '../ui/icons';
import { EditorCanvas } from './canvas/EditorCanvas';
import { piezoExtension } from './canvas/piezoExtension';
import { isImperialUnits } from './state/units';
import { applyPiezoImport, applyRegionImport } from './app/applyImport';
import { downloadBlob, downloadText } from './app/download';
import { createConfirmDiscard, createTabSwitch, createToolSwitch, runIfDiscarded } from './app/discard';
import { commitFocusedField, saveDocument } from './app/saveDocument';
import { visibleExportHint } from './app/exportHint';
import { editMenuLabel } from './app/editMenuLabel';
import { useNarrow } from './app/useNarrow';
import { docFromCase, newDoc } from './app/docTemplates';
import { EmptyCanvasState } from './app/EmptyCanvasState';
import { NewSlopeDialog } from './app/NewSlopeDialog';
import { emptyModel, simpleSlope, type SlopeInput } from './app/newModel';
import { CsvImportDialog, DxfImportDialog } from './app/ImportDialogs';
import type { RegionImportPlan } from './app/importPlan';
import type { PanelTabId } from './app/issueNav';
import { documentTitle } from './app/docTitle';
import { fieldSelector, findIssueFocus, issueTarget, type IssueTarget } from './app/issueNav';
import { LiveRegions } from './app/LiveRegions';
import { NoticeList } from './app/NoticeList';
import { addNotice, noticeLifetimeMs, type Notice } from './app/notices';
import { ResultSummary } from './app/ResultSummary';
import { calcAnnouncement, focusResultsTable } from './app/resultSummary';
import { useAnnouncer } from './app/useAnnouncer';
import { CANCELLED_TEXT, checkButtonState } from './app/engineCheck';
import { hasErrors } from './app/diagnostics';
import { validateLocal } from './state/validateLocal';
import { reportContents, runStatus, stepStates, STEP_ORDER } from './app/shellModel';
import { hasSamples, hasSensitivity, samplesCsv, sensitivityCsv } from '../prob/csv';
import { engineJson, guardSearchPerSample, searchPerSampleSamples } from '../prob/searchCost';
import { withProbSection } from '../prob/reportContents';
import { ActionFoot, CollapsedActions, ExportHint } from './app/shell/ActionFoot';
import { advisoryCounts, focusDiagnostics } from './app/shell/advisories';
import { issueNavPlan } from './app/shell/issueNavPlan';
import { reportDocTitle, reportNotice } from './app/shell/reportTitle';
import { pickShownMethod } from './app/shell/shownMethod';
import { buildRunStatusInput } from './app/shell/statusInput';
import { useCanvasHeight } from './app/shell/useCanvasHeight';
import { useHudInsets } from './app/shell/useHudInsets';
import { PaletteTools } from './app/shell/PaletteTools';
import { ReportView } from './app/shell/ReportView';
import { ResultsView } from './app/shell/ResultsView';
import { browserSideStorage, readSideCollapsed, sideLayout, writeSideCollapsed } from './app/shell/sideState';
import { StepList } from './app/shell/StepList';
import { toolStatusText } from './app/shell/tools';
import { useIsDesktop } from './app/shell/useMedia';
import { ViewTabs } from './app/shell/ViewTabs';
import { shortcutDisposition, viewTitle, type ViewId } from './app/shell/views';
import { openReadText, readTextFile } from './app/openFile';
import { NewDocumentItems } from '../ui/NewDocumentItems';
import { SlopeToWallDialog } from '../bridge/SlopeToWallDialog';
import { WallReviewBlock } from '../bridge/WallReview';
import { buildWallReview, parseWallState, reviewSection, startWallState, wallChanged, type WallState } from '../bridge/wallReview';
import type { BridgeSeed } from '../bridge/slopeToWall';
import { isWallDocumentText, type SlopeOpen, type WallInitial } from '../appKind';
import type { WallExample } from '../wall/examples';
import { openWallExample as loadWallExample, WALL_EXAMPLE_GROUPS } from '../wall/examples';
import type { WallKind } from '../wall/types';
import { baseFileName, buildReportInput, exportAvailability, hasExportableSurface, hasRapidDrawdown, hasReinforcementForces, rapidDrawdownDownload, reinforcementForcesCsv, resultCaption, resultsCsv, slicesCsv, surfaceCoordsCsv } from './app/reportInput';
import { createSingleFlight } from './app/singleFlight';
import { ExamplePicker } from './app/ExamplePicker';
import { isEditableTag, runCheckShortcut, shortcutFor, type ShortcutAction } from './app/shortcuts';
import { OPEN_ELSEWHERE_TEXT } from './app/draftTabs';
import { SAME_DRAFT_TEXT, clearOwnDraft, discardOfferedDraft, offeredDraftEntry, resolveTabDraftStorage, shouldWarnBeforeUnload, useDraftAutosave, useDraftOpenElsewhere, useSameDraftWarning, useUnloadGuard } from './app/useDraftAutosave';
import { useEngineCheck } from './app/useEngineCheck';
import { PENDING_DRAFTS_TEXT, clearPendingDrafts, getPendingDrafts, pendingDraftsNotice } from './panels/forms';
import {
  AnalysisPanel,
  DiagnosticsPanel,
  GeometryPanel,
  LoadsPanel,
  MaterialsPanel,
  ProjectPanel,
  ReinforcementsPanel,
  SearchPanel,
  SeismicPanel,
  SurfacePanel,
  WaterPanel,
} from './panels';
import { DocEpochContext } from './panels/useStoreSelector';
import { exampleLabelFor, isStartDocument, startRestoration } from './app/startDocument';
import { slopeStart } from './app/slopeStart';
import { canSearchNonCircular, circularBaselineOf, circularReportFor, nonCircularCommands, type CircularBaseline } from './app/nonCircular';
import { createEditorStore, useEditorStore, useLocalIssues, type EditorStoreWithSave } from './state';
import type { EditorStore, ModelDoc } from './types';

/** Pasos de la barra lateral (`PanelTabId` incluye «Refuerzos», v0.4). El orden y los rótulos viven en `app/shell/steps.ts`. */
type TabId = PanelTabId;

const PANELS: Record<TabId, ComponentType<{ store: EditorStore }>> = {
  geometry: GeometryPanel,
  materials: MaterialsPanel,
  water: WaterPanel,
  surface: SurfacePanel,
  search: SearchPanel,
  analysis: AnalysisPanel,
  loads: LoadsPanel,
  reinforcements: ReinforcementsPanel,
  seismic: SeismicPanel,
  project: ProjectPanel,
};

/** Modelo de partida: ACADS 1(a) (V047a) si está entre los casos publicados; si no, el primero. */
function initialDoc(): { doc: ModelDoc; name: string } {
  const cases = loadBuiltinCases();
  const chosen = cases.find((c) => c.caseData.id === 'V047a') ?? cases[0];
  const opened = chosen ? docFromCase(chosen.caseData) : null;
  return opened ? { doc: opened.doc, name: chosen!.caseData.id } : { doc: newDoc(), name: 'nuevo' };
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('es');
}

/**
 * Estado del archivo y de los borradores en la cabecera del editor (W-R15c): distingue el estado guardado del
 * documento del de los borradores de tarjetas sin aplicar, evitando decir «sin cambios pendientes» junto a un
 * borrador abierto.
 */
export function fileStatusText({
  dirty,
  pendingDraftCount = 0,
  busy = false,
}: {
  dirty: boolean;
  pendingDraftCount?: number;
  busy?: boolean;
}): string {
  const parts = [dirty ? 'archivo con cambios sin guardar' : 'archivo sin cambios'];
  if (pendingDraftCount === 1) parts.push('borrador sin aplicar');
  else if (pendingDraftCount > 1) parts.push(`${pendingDraftCount} borradores sin aplicar`);
  if (busy) parts.push('calculando…');
  return `· ${parts.join(' · ')}`;
}

/**
 * Rótulo del documento abierto en la cabecera del área (X35 §3, punto 8): el mismo título que la barra de estado
 * (`documentTitle`: «Ejemplo: …» mientras es un ejemplo sin archivo propio) y, tras un punto medio, si tiene cambios sin guardar.
 * Una sola línea: el estilo la recorta con puntos suspensivos, y el texto completo queda en el DOM y en el `title`.
 */
export function docLabelText(input: { fileName: string | null; title: string | null | undefined; example: boolean; dirty: boolean }): string {
  return `${documentTitle(input)} · ${input.dirty ? 'con cambios sin guardar' : 'sin cambios'}`;
}

/**
 * Aviso al abrir una entrada del catálogo como modelo. Un caso publicado pierde sus comprobaciones al abrirse; una demostración (clave
 * `example:`, 07_CONTRATOS_M1.md E18j §4) no tiene ninguna que descartar, y el aviso no lo dice.
 */
export function caseOpenedNotice(entry: { key: string; caseData: { id: string } }): string {
  return entry.key.startsWith(DEMO_KEY_PREFIX)
    ? `Ejemplo ${entry.caseData.id} abierto como modelo.`
    : `Caso ${entry.caseData.id} abierto como modelo (se descartan sus comprobaciones publicadas).`;
}

/** Nodos de la cabecera (los crea `App`) donde el editor muestra el chip de estado y los menús «Archivo» y «Exportar». */
export interface HeaderSlots {
  chip: HTMLElement | null;
  menus: HTMLElement | null;
}

export interface EditorAppProps {
  client: EngineClient;
  /** Vista activa (la lleva `App`: la guía y la cabecera dependen de ella). Todas quedan montadas; las ocultas llevan `hidden`. */
  view: ViewId;
  onViewChange: (view: ViewId) => void;
  /** Cabecera de la aplicación: si un nodo aún no existe, el control se muestra en línea. */
  headerSlots?: HeaderSlots;
  /** `EngineIndicator` para la barra de estado. */
  engineSlot?: ReactNode;
  /** Avisos de sesión de `App` (motor simulado, error del motor), sobre las vistas. */
  sessionBanners?: ReactNode;
  /** Vista «Casos de verificación» (`CasesView`), que vive en `App`. */
  casesView?: ReactNode;
  /** Un `.ogs.json` que llega del muro («Abrir» allí): el editor arranca con él en vez del modelo inicial (MB-E20 punto 3). */
  initialOpen?: SlopeOpen;
  /**
   * Cambio al muro (MB-E20 punto 2): «Archivo ▸ Nuevo ▸ Muro ▸ <tipo>», un ejemplo de muro del selector o «Abrir» con un
   * `.ogw.json`. El editor confirma antes el descarte de sus cambios y borra su borrador; `App` hace el cambio.
   */
  onSwitchToWall?: (init: WallInitial) => void;
}

/**
 * Con la vista «Casos de verificación» el editor sigue montado pero oculto (conserva modelo, historial y resultados) y sus
 * atajos de teclado no actúan (R7-07): `shortcutActsIn(view, action)`.
 */
export function EditorApp({ client, view, onViewChange, headerSlots, engineSlot, sessionBanners, casesView, initialOpen, onSwitchToWall }: EditorAppProps) {
  // Con qué arranca (MB-E22.2): un `.ogs.json` que llega del muro, «Talud vacío» / «Talud simple…» o el modelo inicial. Se lee
  // una sola vez, al montarse. Con un `.ogs.json` de texto válido, es el documento de arranque; con errores, el editor arranca
  // con el modelo inicial y muestra los avisos (como un archivo abierto).
  const [arrival] = useState(() => slopeStart(initialOpen));
  const [opening] = useState(() => (arrival.from === 'file' ? openOgsJson(arrival.text) : null));
  const openedDoc = arrival.from === 'file' && opening?.doc ? opening.doc : null;
  const [store] = useState<EditorStoreWithSave>(() => {
    if (openedDoc && arrival.from === 'file') return createEditorStore(openedDoc, arrival.fileName);
    if (arrival.from === 'wall') return createEditorStore(arrival.model, null);
    return createEditorStore(arrival.from === 'empty' ? emptyModel() : initialDoc().doc, null);
  });
  // «Revisar la estabilidad global…» desde el muro (MB-E27.4, MB-E31.3): el origen (polígonos rígidos, pie y anclajes) con la firma del talud que
  // lo creó. No se guarda en el archivo, porque el formato no cambia. Se descarta (y no revive al deshacer) cuando cambia algo de lo que la
  // revisión valida, y al abrir, crear o recuperar otro documento.
  const [wallState, setWallState] = useState<WallState | null>(() => (arrival.from === 'wall' ? startWallState(arrival.origin, arrival.model) : null));
  // «Buscar también superficies no circulares» conserva el resultado circular vigente (todos sus métodos, Bishop incluido) para compararlo con el
  // nuevo (MB-E32.2); vale solo para el cálculo que le sigue (por su hash) y se descarta al cargar otro documento.
  const [circularBaseline, setCircularBaseline] = useState<CircularBaseline | null>(null);
  const cases = useMemo(() => loadBuiltinCases(), []);
  const draftStorage = useMemo(() => resolveTabDraftStorage(), []);
  // El borrador se lee una sola vez (uno corrupto, también el heredado, se elimina al leerlo y solo se avisa esa vez; se ofrece el siguiente).
  const [boot] = useState(() => loadDraftChain(draftStorage.storage));
  // La entrada del índice que se ofrece (la más reciente), para avisar si su pestaña sigue abierta.
  const [offeredEntry] = useState(() => (boot.draft ? offeredDraftEntry(draftStorage.storage) : null));
  const draftOpenElsewhere = useDraftOpenElsewhere(offeredEntry);
  const [draft, setDraft] = useState<Draft | null>(boot.draft);
  const [notices, setNotices] = useState<Notice[]>(() => {
    let first: Notice[] = [];
    boot.issues.forEach((i, k) => {
      first = addNotice(first, { id: k + 1, kind: 'aviso', text: i.text });
    });
    if (draftStorage.issue) first = addNotice(first, { id: first.length + 1, kind: 'aviso', text: draftStorage.issue.text });
    if (arrival.from === 'file' && opening) {
      for (const i of opening.issues) first = addNotice(first, { id: first.length + 1, kind: i.severity === 'error' ? 'error' : 'aviso', text: `${arrival.fileName}: ${i.text}` });
      if (openedDoc) first = addNotice(first, { id: first.length + 1, kind: 'info', text: `Abierto «${arrival.fileName}» desde el muro.` });
    }
    if (arrival.from === 'wall') first = addNotice(first, { id: first.length + 1, kind: 'info', text: arrival.notice });
    return first;
  });
  const noticeId = useRef(100);
  const [noticesPaused, setNoticesPaused] = useState(false);
  const live = useAnnouncer();
  const { announce, announceError } = live;
  const [tab, setTabState] = useState<TabId>('geometry');
  const [pendingFocus, setPendingFocus] = useState<{ n: number; target: IssueTarget } | null>(null);
  const [sideCollapsed, setSideCollapsedState] = useState(() => readSideCollapsed(browserSideStorage()));
  const sideToggled = useRef(false);
  const showSideRef = useRef<HTMLButtonElement>(null);
  const hideSideRef = useRef<HTMLButtonElement>(null);
  const setSideCollapsed = useCallback((collapsed: boolean): void => {
    sideToggled.current = true;
    setSideCollapsedState(collapsed);
    writeSideCollapsed(browserSideStorage(), collapsed);
  }, []);
  /** Despliega la barra desde un flujo programático (Diagnósticos, «Editar título»): se guarda y el foco lo lleva el destino, no el botón «Contraer» (A-09). */
  const expandSide = useCallback((): void => {
    setSideCollapsedState(false);
    writeSideCollapsed(browserSideStorage(), false);
  }, []);
  // Al plegar o desplegar, el foco pasa al botón contrario (el que acaba de aparecer): nunca cae en <body>.
  useEffect(() => {
    if (!sideToggled.current) return;
    sideToggled.current = false;
    (sideCollapsed ? showSideRef.current : hideSideRef.current)?.focus();
  }, [sideCollapsed]);
  const [dxf, setDxf] = useState<{ fileName: string; result: DxfParseResult } | null>(null);
  const [csv, setCsv] = useState<{ fileName: string; result: CsvImportResult } | null>(null);
  // «Talud simple…» que llega del muro abre el diálogo al montarse (MB-E22.2); si se cancela, queda el modelo vacío.
  const [slopeOpen, setSlopeOpen] = useState(() => arrival.from === 'empty' && arrival.simpleDialog);
  // «Diseñar un muro desde este talud…» (MB-E24): el diálogo del puente talud → muro.
  const [bridgeOpen, setBridgeOpen] = useState(false);
  const [shownMethod, setShownMethod] = useState<MethodKind | null>(null);
  // `true` si el usuario eligió el método mostrado (en Resultados): un nuevo cálculo lo respeta. Si no, se muestra el del FS mínimo (B-05).
  const methodChosen = useRef(false);
  const chooseMethod = useCallback((m: MethodKind): void => {
    methodChosen.current = true;
    setShownMethod(m);
  }, []);
  const [reportBusy, setReportBusy] = useState(false);
  // El modelo de partida y los de «Ejemplos» son ejemplos hasta que se guardan con nombre propio (UX-11).
  const [isExample, setIsExample] = useState(() => openedDoc === null && arrival.from !== 'empty' && arrival.from !== 'wall');
  const saveFlight = useRef(createSingleFlight());
  const engineStatus = useSyncExternalStore(
    useCallback((listener: () => void) => client.subscribe(listener), [client]),
    () => client.getStatus(),
  );
  const openRef = useRef<HTMLInputElement>(null);
  const dxfRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  const engine = useEngineCheck(store, client);
  // El origen del muro va en el borrador (MB-E31.3): se lee al escribir, con lo que valga entonces (la ref se pone más abajo, tras calcular `wallIsChanged`).
  const wallStateRef = useRef<WallState | null>(null);
  const draftFailure = useDraftAutosave(store, draftStorage.storage, draft === null, () => (wallStateRef.current ? { wallOrigin: wallStateRef.current } : undefined));
  const sameDraftElsewhere = useSameDraftWarning();

  const doc = useEditorStore(store, (s) => s.doc);
  const fileName = useEditorStore(store, (s) => s.file.name);
  const docDirty = useEditorStore(store, (s) => s.revision !== s.file.savedRevision);
  // RCM-B-09: el documento de arranque, por identidad. Al deshacer hasta él (p. ej. la primera importación) vuelve el rótulo de ejemplo,
  // el estado limpio y «Reemplazar» por defecto, sin comparar documentos enteros en cada render. Un «Talud vacío» que llega del muro
  // no es el de arranque (como «Nuevo» en el talud): su identidad no es la del modelo del store.
  const [startDoc] = useState(() => (arrival.from === 'empty' || arrival.from === 'wall' ? emptyModel() : store.getState().doc));
  const atStart = useEditorStore(store, (s) => isStartDocument(s, startDoc));
  // Los modelos nuevos que crea «Reemplazar» sobre el arranque: Deshacer y Rehacer cruzan esa frontera y el rótulo la sigue.
  const [freshDocs] = useState(() => new WeakSet<ModelDoc>());
  useEffect(() => {
    const state = store.getState();
    const example = exampleLabelFor(state, startDoc, freshDocs);
    if (example !== null) setIsExample(example);
    const restore = startRestoration(state, startDoc);
    if (restore?.markClean) store.markSaved(null);
  }, [store, startDoc, freshDocs, doc, atStart, docDirty]);
  // Un trazo a medias no está en el documento ni en el borrador, pero se perdería al cerrar: cuenta como cambio sin guardar (R9-11a).
  const tracePoints = useEditorStore(store, (s) => s.ui.tracePoints ?? 0);
  // CM-WC: el modelo de arranque sin cambios (ningún documento cargado ni edición desde que se abrió la página) es el único para el que
  // «Reemplazar» es el destino por defecto al importar; el diálogo también lo usa para nombrar a qué modelo se agrega.
  const pristineStart = useEditorStore(store, (s) => isStartDocument(s, startDoc));
  const dirty = docDirty || tracePoints > 0;
  const docLabel = docLabelText({ fileName, title: doc.meta.title, example: isExample, dirty });
  const tool = useEditorStore(store, (s) => s.ui.tool);
  useUnloadGuard(shouldWarnBeforeUnload({ dirty: docDirty, autosaveEnabled: draft === null, persistent: draftStorage.persistent, failure: draftFailure, tracePoints, pendingDrafts: engine.pendingDrafts.length }));
  const canUndo = useEditorStore(store, (s) => s.history.past.length > 0);
  const canRedo = useEditorStore(store, (s) => s.history.future.length > 0);

  // Cada aviso se muestra (máximo 3, sin repetidos) y se anuncia en la región viva que corresponde (R7-12).
  const notify = useCallback(
    (kind: Notice['kind'], text: string) => {
      noticeId.current += 1;
      const id = noticeId.current;
      setNotices((prev) => addNotice(prev, { id, kind, text }));
      if (kind === 'error') announceError(text);
      else announce(text);
    },
    [announce, announceError],
  );
  // MB-E33.9: el reductor rechazó un cambio al material del muro; el usuario lo ve (aviso) y el lector de pantalla lo oye (región viva).
  const refusal = useEditorStore(store, (s) => s.refusal);
  useEffect(() => {
    if (refusal) notify('aviso', refusal.text);
  }, [refusal, notify]);
  // MB-E33.10.g: el reductor aplicó un cambio que el usuario debe oír (la región del muro quedó con otro material).
  const announcement = useEditorStore(store, (s) => s.announcement);
  useEffect(() => {
    if (announcement) notify('info', announcement.text);
  }, [announcement, notify]);
  const dismiss = useCallback((id: number): void => setNotices((prev) => prev.filter((n) => n.id !== id)), []);

  // Los informativos se cierran solos a los 6 s (UX-10); el puntero o el foco sobre la lista los mantienen.
  useEffect(() => {
    if (noticesPaused) return;
    const timers = notices.flatMap((n) => {
      const ms = noticeLifetimeMs(n.kind);
      return ms === null ? [] : [window.setTimeout(() => dismiss(n.id), ms)];
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [notices, noticesPaused, dismiss]);

  // ───────── Documento: nuevo, abrir, guardar ─────────

  // Con cambios sin guardar pregunta con el diálogo de la aplicación (`useConfirm`, asíncrono); sin cambios no pregunta.
  const confirm = useConfirm();
  const confirmDiscard = useMemo(() => createConfirmDiscard(store, confirm, () => getPendingDrafts(store)), [store, confirm]);
  // R16B-02: cambiar de pestaña desmonta el panel y con él el formulario de sus tarjetas; con borradores sin aplicar se pide confirmación.
  const confirmTabSwitch = useMemo(
    () =>
      createTabSwitch<TabId>({
        getPendingDrafts: () => getPendingDrafts(store),
        clearDrafts: () => clearPendingDrafts(store),
        confirm,
        // Al cancelar, el foco vuelve a la pestaña que sigue activa (con las flechas ya había pasado a la pestaña de destino).
        confirmExtras: (from) => ({ returnFocus: () => document.getElementById(`ea-tab-${from}`) }),
      }),
    [store, confirm],
  );
  const tabRef = useRef<TabId>(tab);
  tabRef.current = tab;
  /** Único camino para cambiar de pestaña (botones, flechas del `tablist`, Diagnósticos): `false` si el usuario cancela. */
  const setTab = useCallback(
    async (next: TabId): Promise<boolean> => {
      if (!(await confirmTabSwitch(tabRef.current, next))) return false;
      setTabState(next);
      return true;
    },
    [confirmTabSwitch],
  );
  /** Pasos de la barra lateral y «Editar título» del informe: el paso se abre con la barra a la vista. */
  const selectStep = useCallback((id: TabId): void => void setTab(id), [setTab]);
  // Cambiar de herramienta con un trazo de 3 o más puntos pide confirmación (A-04); con menos, el lienzo lo descarta y lo anuncia.
  const switchTool = useMemo(() => createToolSwitch(store, confirm), [store, confirm]);

  const resetEngine = engine.reset;
  /** UA-E3 §1: lo que carga o crea un modelo (y lo importado) se ve en Lienzo, no detrás de otra vista. */
  const backToCanvas = useCallback((): void => {
    if (view !== 'canvas') onViewChange('canvas');
  }, [view, onViewChange]);
  /**
   * Carga otro documento (Nuevo, Abrir, Ejemplos, Recuperar): reinicia el historial (`doc/load`) y descarta el resultado,
   * el diagnóstico y las respuestas pendientes del modelo anterior (R7-05, R7-08). `saved` marca el documento como guardado.
   */
  const loadDoc = useCallback(
    (next: ModelDoc, name: string | null, opts: { saved: boolean; example: boolean }) => {
      store.dispatch({ type: 'doc/load', doc: next, fileName: name });
      setWallState(null); // otro documento: la revisión del muro de este talud no le corresponde (MB-E31.3)
      setCircularBaseline(null);
      if (opts.saved) store.markSaved(name);
      store.dispatch({ type: 'ui/viewport', viewport: null });
      resetEngine();
      setShownMethod(null);
      methodChosen.current = false;
      setIsExample(opts.example);
      backToCanvas();
    },
    [store, resetEngine, backToCanvas],
  );

  // «Nuevo» = «Modelo vacío»: sin regiones y con un material por defecto; el lienzo invita a «Dibujar región» (UX-01).
  const onNew = useCallback(
    () =>
      void runIfDiscarded(confirmDiscard, () => {
        loadDoc(emptyModel(), null, { saved: true, example: false });
        notify('info', 'Modelo vacío creado. Dibuje una región con la herramienta «Dibujar región» (tecla R).');
      }),
    [confirmDiscard, loadDoc, notify],
  );

  /** «Talud simple…»: crea el modelo parametrizado. Resuelve a `false` si el usuario no confirma descartar los cambios. */
  const onCreateSlope = useCallback(
    (input: SlopeInput): Promise<boolean> =>
      runIfDiscarded(confirmDiscard, () => {
        loadDoc(simpleSlope(input), null, { saved: true, example: false });
        notify('info', 'Talud simple creado. Pulse «Calcular» para obtener el factor de seguridad (FS).');
      }),
    [confirmDiscard, loadDoc, notify],
  );

  /** «Abrir un ejemplo» del estado vacío: abre el menú Archivo y lleva el foco a la lista de ejemplos. */
  const openExamples = useCallback((): void => {
    const trigger = Array.from(document.querySelectorAll<HTMLButtonElement>('button.dd-trigger')).find((b) => b.textContent?.trim().startsWith('Archivo'));
    trigger?.click();
    window.setTimeout(() => {
      const select = document.querySelector<HTMLSelectElement>('select[aria-label="Abrir un caso publicado como modelo"]');
      select?.focus();
      try {
        select?.showPicker();
      } catch {
        /* sin showPicker (o sin gesto del usuario): queda enfocada la lista */
      }
    }, 50);
  }, []);

  // ───────── Muro: cambio de documento (MB-E20 punto 2) ─────────

  /**
   * Pasa al muro: se borra el borrador del talud (el descarte ya está confirmado, o no había cambios) y `App` cambia de
   * documento. El talud se desmonta después: su borrador no se vuelve a escribir.
   */
  const goToWall = useCallback(
    (init: WallInitial): void => {
      clearOwnDraft(draftStorage.storage);
      onSwitchToWall?.(init);
    },
    [draftStorage, onSwitchToWall],
  );
  /** «Archivo ▸ Nuevo ▸ Muro ▸ <tipo>»: confirma el descarte del talud y abre un muro nuevo con la plantilla del tipo. */
  const newWall = useCallback(
    (kind: WallKind): void => {
      void runIfDiscarded(confirmDiscard, () => goToWall({ newKind: kind }));
    },
    [confirmDiscard, goToWall],
  );
  /** Un ejemplo de muro del selector: confirma el descarte y abre el documento publicado. */
  const openWallExample = useCallback(
    (example: WallExample): void => {
      // Un ejemplo de la 0.3 llega diferido: la región viva lo dice mientras tanto y, si no llega, el aviso de error.
      if (example.load) announce('Cargando el ejemplo…');
      void loadWallExample(example, (message) => notify('error', message)).then((text) => {
        if (text !== null) void runIfDiscarded(confirmDiscard, () => goToWall({ text, fileName: null }));
      });
    },
    [announce, confirmDiscard, goToWall, notify],
  );

  const onOpenFile = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const read = await readTextFile(file);
    if (!read.ok) {
      notify(read.notice.kind, read.notice.text);
      return;
    }
    // Un `.ogw.json` pasa al muro: con el mismo descarte que al abrir otro archivo (`confirmDiscard` va antes de cualquier aviso).
    if (isWallDocumentText(read.text)) {
      const text = read.text;
      void runIfDiscarded(confirmDiscard, () => goToWall({ text, fileName: file.name }));
      return;
    }
    // La confirmación de descarte va antes de los avisos del archivo: si se cancela, no queda ruido (R7-28).
    const opened = await openReadText(file.name, read.text, confirmDiscard);
    for (const n of opened.notices) notify(n.kind, n.text);
    if (!opened.doc) return;
    loadDoc(opened.doc, file.name, { saved: true, example: false });
    notify('info', `Abierto «${file.name}».`);
  };

  const onSave = useCallback(
    () =>
      // Un doble clic (o Ctrl+S repetido) mientras se calcula el SHA-256 no descarga dos veces (R7-28).
      void saveFlight.current.run(async () => {
        // R16B-01: con borradores de tarjeta sin aplicar no se descarga nada: avisa, igual que «Comprobar».
        await saveDocument({
          getState: () => store.getState(),
          markSaved: (name) => store.markSaved(name),
          getPendingDrafts: () => getPendingDrafts(store),
          download: downloadText,
          notify,
          sha256: sha256Hex,
          afterSave: () => {
            setIsExample(false);
            clearOwnDraft(draftStorage.storage); // solo el de esta pestaña: el de otra pestaña abierta sigue a salvo (R9-01)
          },
        });
      }),
    [store, draftStorage, notify],
  );

  const onCase = async (key: string): Promise<void> => {
    const entry = cases.find((c) => c.key === key);
    if (!entry || !(await confirmDiscard())) return;
    const opened = docFromCase(entry.caseData);
    if (!opened) {
      notify('error', `No se pudo abrir el caso ${entry.caseData.id}.`);
      return;
    }
    loadDoc(opened.doc, null, { saved: true, example: true });
    notify('info', caseOpenedNotice(entry));
  };

  // ───────── Importar y exportar ─────────

  const onDxfFile = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const read = await readTextFile(file);
    if (!read.ok) {
      notify(read.notice.kind, read.notice.text);
      return;
    }
    const s = store.getState();
    const result = parseDxf(read.text, { materials: s.doc.materials.map((m) => ({ id: m.id, name: m.name })) });
    if (!result.ok) {
      notify('error', `${file.name}: ${result.issues.filter((i) => i.severity === 'error').map((i) => i.text).join(' ') || 'No se pudo leer el DXF.'}`);
      return;
    }
    setDxf({ fileName: file.name, result });
  };

  const onCsvFile = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const read = await readTextFile(file);
    if (!read.ok) {
      notify(read.notice.kind, read.notice.text);
      return;
    }
    setCsv({ fileName: file.name, result: parseCsv(read.text) });
  };

  const applyRegions = (plan: RegionImportPlan, mode: 'add' | 'replace', source: string, fresh: boolean): void => {
    applyRegionImport(store, plan, mode, fresh ? { fileName: source } : undefined);
    if (fresh) {
      freshDocs.add(store.getState().doc);
      // CM-W2: es otro modelo (el de «Nuevo» con lo importado): el resultado y el método elegido del ejemplo de arranque ya no le corresponden, y
      // deja de ser un «ejemplo» en el rótulo.
      resetEngine();
      setWallState(null);
      setCircularBaseline(null);
      setShownMethod(null);
      methodChosen.current = false;
      setIsExample(false);
    }
    setDxf(null);
    setCsv(null);
    backToCanvas();
    notify(
      'info',
      fresh
        ? `${source}: modelo nuevo creado con ${plan.regions.length} región(es) y ${plan.newMaterials.length} material(es) del archivo. Se deshace con Ctrl+Z.`
        : `${source}: ${plan.regions.length} región(es) importada(s) (${mode === 'add' ? 'agregadas' : 'reemplazan a las anteriores'}). Se deshace con Ctrl+Z.`,
    );
  };

  // Solo se exporta el resultado de la revisión actual: tras editar, hay que volver a pulsar «Comprobar» (E12i).
  // R15B-01: tampoco se permite comprobar ni exportar mientras exista un borrador sin aplicar en cualquier tarjeta.
  const pendingDrafts = engine.pendingDrafts;
  const hasDrafts = pendingDrafts.length > 0;
  // Un resultado con borradores sin aplicar no es el del modelo que se ve: nunca es «actual» (UA3 A-02, B-01).
  const resultCurrent = engine.current && !hasDrafts;
  // La revisión del muro (MB-E31.2 y .3; MB-E32.1): cambió el talud respecto del que creó el origen, y qué dice del resultado vigente. Sin origen
  // (un archivo reabierto, un borrador sin él) o con el origen descartado, una base en el material del muro bloquea igual.
  const wallIsChanged = wallState !== null && wallChanged(wallState, doc);
  useEffect(() => {
    if (wallState !== null && !wallState.changed && wallIsChanged) setWallState({ ...wallState, changed: true });
  }, [wallState, wallIsChanged]);
  wallStateRef.current = wallState !== null && wallIsChanged && !wallState.changed ? { ...wallState, changed: true } : wallState;
  const wallReviewView = useMemo(
    () => buildWallReview(wallIsChanged && wallState !== null && !wallState.changed ? { ...wallState, changed: true } : wallState, doc, engine.run, resultCurrent, circularReportFor(circularBaseline, engine.run)),
    [wallState, wallIsChanged, engine.run, resultCurrent, doc, circularBaseline],
  );
  const wallBlocked = wallReviewView?.review.status === 'blocked';
  const wallBlockedRef = useRef(wallBlocked);
  wallBlockedRef.current = wallBlocked;
  const rawExport = exportAvailability(engine.run, engine.current);
  const canExport = rawExport.canExport && !hasDrafts;
  const canExportSurface = rawExport.canExportSurface && !hasDrafts;
  const exportBlockedTitle = hasDrafts ? PENDING_DRAFTS_TEXT : rawExport.blockedTitle;
  const exportSurfaceTitle = hasDrafts ? PENDING_DRAFTS_TEXT : rawExport.surfaceTitle;
  const exportHintText = rawExport.hint;
  // La pista se ve con un resultado obsoleto o tras intentar exportar; en el estado inicial el resumen ya dice «Pulse «Comprobar»» (B-06).
  const [exportAttempted, setExportAttempted] = useState(false);
  useEffect(() => {
    if (engine.current) setExportAttempted(false);
  }, [engine.current]);
  const exportHint = hasDrafts ? undefined : visibleExportHint({ hint: exportHintText, hasRun: engine.run !== null, current: engine.current, attempted: exportAttempted });
  const exportDescribedBy = hasDrafts ? 'ea-pending-drafts' : exportHint ? 'ea-export-hint' : undefined;

  const exportResults = (): void => {
    if (hasDrafts || !engine.run || !engine.current) return;
    // MB-E32.1: con el cruce del muro, el CSV rotula los FS que no son los de la estabilidad global (columna `fs_valido_global`).
    const invalid = wallReviewView?.review.status === 'blocked' ? wallReviewView.review.crossing : undefined;
    downloadText(resultsCsv(engine.run.report, engine.run.doc.units, invalid), `${baseFileName(fileName, doc)}-resultados.csv`, 'text/csv;charset=utf-8');
  };
  const exportSlices = (): void => {
    if (hasDrafts || !engine.run || !engine.current || !hasExportableSurface(engine.run.report.results)) return;
    downloadText(slicesCsv(engine.run), `${baseFileName(fileName, engine.run.doc)}-dovelas.csv`, 'text/csv;charset=utf-8');
  };
  const exportSurface = (): void => {
    if (hasDrafts || !engine.run || !engine.current || !hasExportableSurface(engine.run.report.results)) return;
    downloadText(surfaceCoordsCsv(engine.run.report.results, engine.run.doc.units), `${baseFileName(fileName, doc)}-superficie.csv`, 'text/csv;charset=utf-8');
  };

  const exportForces = (): void => {
    if (hasDrafts || !engine.run || !engine.current || !hasReinforcementForces(engine.run.report.results)) return;
    downloadText(reinforcementForcesCsv(engine.run), `${baseFileName(fileName, doc)}-fuerzas-refuerzos.csv`, 'text/csv;charset=utf-8');
  };

  // AG WEB-csv (F10.10): CSV del desembalse rápido (una fila por etapa y método); solo existe si el cálculo trae `rapid_drawdown`.
  const exportDrawdown = (): void => {
    if (hasDrafts || !engine.run || !engine.current) return;
    const d = rapidDrawdownDownload(engine.run, fileName);
    if (d) downloadText(d.text, d.fileName, d.mime);
  };

  // M2-WB (F9.8): CSV de la sensibilidad y de las muestras (`store_samples`); solo existen con el bloque probabilístico calculado.
  const exportSensitivity = (): void => {
    const prob = engine.run?.report.probabilistic;
    if (hasDrafts || !engine.run || !engine.current || !prob || !hasSensitivity(prob)) return;
    downloadText(sensitivityCsv(prob, engine.run.doc.units), `${baseFileName(fileName, doc)}-sensibilidad.csv`, 'text/csv;charset=utf-8');
  };
  const exportSamples = (): void => {
    const prob = engine.run?.report.probabilistic;
    if (hasDrafts || !engine.run || !engine.current || !prob || !hasSamples(prob)) return;
    downloadText(samplesCsv(prob, engine.run.doc.units), `${baseFileName(fileName, doc)}-muestras.csv`, 'text/csv;charset=utf-8');
  };

  const onReport = async (): Promise<void> => {
    if (reportBusy) return;
    if (hasDrafts) {
      notify('aviso', pendingDraftsNotice(pendingDrafts));
      return;
    }
    if (!engine.run || !engine.current) {
      setExportAttempted(true);
      notify('aviso', 'El informe necesita un cálculo del modelo actual. Pulse «Calcular» y después «Informe PDF».');
      return;
    }
    setReportBusy(true);
    try {
      const blob = await buildReportPdf(buildReportInput(engine.run, new Date(), wallReviewView ? reviewSection(wallReviewView.review, wallReviewView.text) : null));
      downloadBlob(blob, `${baseFileName(fileName, doc)}-informe.pdf`);
      notify('info', `Informe PDF generado (${Math.round(blob.size / 1024)} kB).`);
    } catch (err) {
      notify('error', `No se pudo generar el informe: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setReportBusy(false);
    }
  };

  // E19d.9 (R-U-06): mientras se mide el costo de `search_per_sample` (una búsqueda determinista) el cálculo está en curso para el usuario: «Calcular» se
  // deshabilita y «Cancelar cálculo» detiene la medición.
  const [measuring, setMeasuring] = useState(false);
  const calcBusy = engine.busy || measuring;
  const checkState = checkButtonState({ busy: calcBusy, engineStatus });
  const checkDisabled = checkState.disabled || hasDrafts;
  const costGuard = useRef(false);
  const cancelCalc = useCallback((): void => {
    if (measuring) {
      client.cancel();
      setMeasuring(false);
      notify('info', CANCELLED_TEXT);
      return;
    }
    engine.cancel();
  }, [measuring, client, notify, engine]);
  const onCheck = useCallback(async () => {
    if (hasDrafts) {
      notify('aviso', pendingDraftsNotice(pendingDrafts));
      return null;
    }
    if (engineStatus !== 'ready') return null; // el botón ya está deshabilitado; esto cubre Ctrl+Intro
    // M2-WB (F9.8): «Búsqueda en cada muestra» repite la búsqueda completa en cada muestra: tope de 200 y aviso de costo con la estimación antes de calcular.
    const spsSamples = searchPerSampleSamples(store.getState().doc);
    if (spsSamples !== null) {
      if (costGuard.current) return null; // la medición del costo ya está en curso: un segundo clic no abre otro aviso
      costGuard.current = true;
      try {
        const verdict = await guardSearchPerSample({
          json: engineJson(store.getState().doc),
          samples: spsSamples,
          analyze: (json) => client.analyze(json),
          confirm: (o) => confirm(o),
          warn: (text) => notify('aviso', text),
          localErrors: hasErrors(validateLocal(store.getState().doc)),
          onMeasuring: setMeasuring,
        });
        if (verdict === 'stop') return null;
      } finally {
        costGuard.current = false;
      }
    }
    const run = await engine.check();
    if (run) setShownMethod((m) => pickShownMethod(run.report, methodChosen.current ? m : null));
    return run ?? null;
  }, [engine, engineStatus, hasDrafts, pendingDrafts, notify, store, client, confirm]);
  // El último render del motor: «Buscar también superficies no circulares» necesita el resultado vigente de antes del botón.
  const engineRef = useRef(engine);
  engineRef.current = engine;

  // ───────── Anuncios (regiones vivas persistentes) ─────────

  // Resumen al terminar un cálculo: «Cálculo completado: Bishop FS 0,985; Spencer FS 0,984; 2 notas».
  const announcedRun = useRef<unknown>(null);
  useEffect(() => {
    if (engine.run && engine.run !== announcedRun.current) {
      announcedRun.current = engine.run;
      // MB-E31.2: el anuncio nombra el bloqueo del muro (MB-E32.1: también sin origen o con el origen descartado).
      const review = buildWallReview(wallStateRef.current, engine.run.doc, engine.run, true);
      announce(calcAnnouncement(engine.run.report, review?.review.status === 'blocked'));
    }
  }, [engine.run, announce]);
  // Errores del motor y mensajes de la última pulsación (errores locales, cálculo cancelado).
  const diagnostics = useEditorStore(store, (s) => s.diagnostics);
  const engineErrorText = diagnostics.status === 'error' ? (diagnostics.issues.find((i) => i.source === 'engine' && i.severity === 'error')?.text ?? null) : null;
  useEffect(() => {
    if (engineErrorText) announceError(engineErrorText);
  }, [engineErrorText, announceError]);
  useEffect(() => {
    if (!engine.message) return;
    if (engine.messageKind === 'error') announceError(engine.message);
    else announce(engine.message);
  }, [engine.message, engine.messageKind, announce, announceError]);
  useEffect(() => {
    if (draftFailure) announce(draftFailure);
  }, [draftFailure, announce]);
  useEffect(() => {
    if (sameDraftElsewhere) notify('aviso', SAME_DRAFT_TEXT);
  }, [sameDraftElsewhere, notify]);
  const draftAnnounced = useRef(false);
  useEffect(() => {
    if (draft && !draftAnnounced.current) {
      draftAnnounced.current = true;
      announce(`Hay un borrador guardado el ${formatWhen(draft.savedAt)}. Puede recuperarlo o descartarlo.`);
    }
  }, [draft, announce]);
  // La presencia de las otras pestañas llega después de montar: se anuncia cuando aparece (la franja visible no es una región viva).
  useEffect(() => {
    if (draft && draftOpenElsewhere) announce(OPEN_ELSEWHERE_TEXT);
  }, [draft, draftOpenElsewhere, announce]);
  const bootNotices = useRef(notices);
  useEffect(() => {
    for (const n of bootNotices.current) announce(n.text);
  }, [announce]);

  // ───────── Navegación desde Diagnósticos (R7-11) ─────────

  // R16B-02: con borradores sin aplicar, abrir otra pestaña pide confirmación; si se cancela no se navega ni se mueve el foco.
  const navigateIssue = useCallback(
    (_issue: unknown, target: IssueTarget): void => {
      void (async () => {
        const plan = issueNavPlan(target);
        if (plan.step && !(await setTab(plan.step))) return;
        // Un campo de un paso se abre en la barra lateral (si estaba plegada, se despliega y se guarda); un destino en el lienzo o en su
        // paleta vuelve a «Lienzo» (A-10).
        if (plan.expandSide) expandSide();
        if (plan.toCanvas) onViewChange('canvas');
        setPendingFocus((p) => ({ n: (p?.n ?? 0) + 1, target }));
      })();
    },
    [setTab, onViewChange, expandSide],
  );
  /** «Ir al campo» del puente (MB-E24.2): cierra el diálogo y lleva al paso del talud y al campo, como un destino de Diagnósticos. */
  const onBridgeGoToField = useCallback(
    (pointer: string): void => {
      setBridgeOpen(false);
      const target = issueTarget(pointer, store.getState().doc);
      if (!target) return;
      store.dispatch({ type: 'ui/select', selection: target.selection });
      navigateIssue(null, target);
    },
    [store, navigateIssue],
  );
  /** «Crear el muro» del puente: confirma el descarte del talud (como MB-E20) y abre el muro con los datos mapeados. */
  const onBridgeCreate = useCallback(
    (seed: BridgeSeed): Promise<boolean> => runIfDiscarded(confirmDiscard, () => goToWall({ fromSlope: seed })),
    [confirmDiscard, goToWall],
  );
  /** «Editar título» del informe: confirma el cambio de paso (borradores), despliega la barra y enfoca el título (A-09). */
  const editTitle = useCallback((): void => {
    void (async () => {
      if (!(await setTab('project'))) return;
      expandSide();
      setPendingFocus((p) => ({ n: (p?.n ?? 0) + 1, target: { tab: 'project', selection: { kind: 'none' }, fieldPath: '/meta/title' } }));
    })();
  }, [setTab, expandSide]);
  // Tras abrir la pestaña (el panel ya está en el DOM), el foco va al campo; si no existe, al primer control del panel.
  useEffect(() => {
    if (!pendingFocus) return;
    const { target } = pendingFocus;
    let el: HTMLElement | null = null;
    if (target.tab === null) {
      el = document.querySelector<HTMLElement>('[data-testid="editor-canvas"] [role="application"], [data-testid="editor-canvas"] svg');
    } else {
      const panel = document.getElementById('ea-tabpanel');
      el = findIssueFocus(target) ?? (target.fieldPath ? panel?.querySelector<HTMLElement>(fieldSelector(target.fieldPath)) : null) ?? panel?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), button:not(:disabled)') ?? panel;
    }
    if (el) {
      if (!el.matches('input, select, button, textarea, [tabindex]')) el.tabIndex = -1;
      el.focus();
      el.scrollIntoView({ block: 'nearest' });
    }
    setPendingFocus(null);
  }, [pendingFocus]);

  // ───────── Borrador ─────────

  const recoverDraft = async (): Promise<void> => {
    if (!draft) return;
    // Recuperar reemplaza el modelo actual: si se editó tras arrancar, se pregunta antes de descartarlo.
    if (!(await confirmDiscard())) return;
    // Lo recuperado sigue siendo trabajo sin guardar en archivo: no se marca como guardado y el borrador se conserva.
    loadDoc(draft.doc, draft.fileName, { saved: false, example: false });
    setWallState(parseWallState(draft.wallOrigin)); // el origen del muro vuelve con el borrador (MB-E31.3); sin él, es un talud como cualquiera
    setDraft(null);
    notify('info', `Borrador recuperado (${formatWhen(draft.savedAt)}).`);
  };
  const discardDraft = (): void => {
    // Si el borrador es de otra pestaña que sigue abierta, solo se oculta el aviso aquí: no se borra su trabajo (R9-01).
    const removed = discardOfferedDraft(draftStorage.storage, offeredEntry, draftOpenElsewhere);
    setDraft(null);
    notify('info', removed ? 'Borrador descartado.' : 'Aviso oculto: el borrador sigue guardado porque es de otra pestaña que sigue abierta.');
  };

  // ───────── Atajos globales ─────────

  const onCheckRef = useRef(onCheck);
  onCheckRef.current = onCheck;
  /** «Buscar también superficies no circulares» del bloque «Revisión del muro» (MB-E31.5): activa la búsqueda no circular en el mismo modelo (un solo paso deshacible) y recalcula. */
  const onSearchNonCircular = useCallback((): void => {
    const commands = nonCircularCommands(store.getState().doc);
    if (commands.length === 0) return;
    // MB-E32.2: el resultado circular vigente (con Bishop) es el de este momento; el botón quita Bishop del modelo y, después, se compara con él.
    const before = engineRef.current.current ? engineRef.current.run : null;
    const beforeBlocked = wallBlockedRef.current; // un resultado que cruzaba el muro no es un mínimo circular válido
    store.beginGesture('Búsqueda no circular');
    for (const command of commands) store.dispatch(command);
    store.endGesture();
    void onCheckRef.current().then((run) => setCircularBaseline(circularBaselineOf(before, run, beforeBlocked)));
  }, [store]);
  const actions = useRef<Record<ShortcutAction, () => void>>({} as Record<ShortcutAction, () => void>);
  actions.current = {
    undo: () => store.undo(),
    redo: () => store.redo(),
    // R16: con el foco en un campo, su valor se confirma (blur) antes de guardar: el archivo lleva lo que muestra la tarjeta.
    save: () => {
      commitFocusedField(document.activeElement);
      onSave();
    },
    open: () => openRef.current?.click(),
    // Ctrl+Intro con el foco en un campo: se confirma el campo y se comprueba con el estado ya repintado (`runCheckShortcut`).
    // `onCheckRef` apunta al `onCheck` del último render, porque la confirmación del campo cambia los borradores pendientes.
    check: () => runCheckShortcut({ commitFocused: () => commitFocusedField(document.activeElement), check: () => void onCheckRef.current() }),
    'tool:select': () => void switchTool('select'),
    'tool:add_vertex': () => void switchTool('add_vertex'),
    'tool:draw_region': () => void switchTool('draw_region'),
    'tool:split_region': () => void switchTool('split_region'),
    'tool:draw_reinforcement': () => void switchTool('draw_reinforcement'),
    'tool:pan': () => void switchTool('pan'),
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (dxf || csv || slopeOpen || bridgeOpen) return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      // Con un diálogo modal abierto (confirmación, ayuda) las teclas son del diálogo: Ctrl+Z o R no deben tocar el modelo de detrás.
      if (t?.closest('dialog')) return;
      const action = shortcutFor({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        defaultPrevented: e.defaultPrevented,
        inField: isEditableTag(t?.tagName, t?.isContentEditable ?? false),
      });
      // En «Casos de verificación» el editor sigue montado pero oculto: ningún atajo actúa (R7-07); las herramientas solo en «Lienzo».
      // Fuera de un campo de Casos, un atajo de documento se traga (UA-E3 §1): el navegador no aplica su Ctrl+Z a un campo del editor.
      const disposition = action ? shortcutDisposition(view, action, isEditableTag(t?.tagName, t?.isContentEditable ?? false)) : 'ignore';
      if (!action || disposition === 'ignore') return;
      e.preventDefault();
      if (disposition === 'run') actions.current[action]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dxf, csv, slopeOpen, bridgeOpen, view]);

  // ───────── Presentación ─────────

  const shown = engine.run?.report.results.find((r) => r.method === shownMethod) ?? engine.run?.report.results[0] ?? null;
  // La superficie del informe (círculo o polilínea ajustada al terreno, F3.7) y sus dovelas se superponen al lienzo.
  const canvasResult = engine.current && shown && shown.slices.length > 0 ? { surface: shown.surface, slices: shown.slices, reinforcementForces: shown.reinforcement_forces, tensionCrack: shown.tension_crack, strength: shown.strength } : undefined;
  // El método mostrado puede no haber convergido: su superficie es solo la última evaluada (R7-01).
  const surfaceConverged = shown?.status === 'converged';
  const ActivePanel = PANELS[tab];
  const scene = useMemo(() => buildScene(doc, canvasResult && shown ? shown : null), [doc, canvasResult, shown]);
  // Contrato con el lienzo (U2-C): superficie no convergida discontinua, unidades de las etiquetas y anuncios del teclado.
  const canvasContract = {
    surfaceConverged,
    units: (isImperialUnits(doc.units) ? 'imperial' : 'SI') as 'SI' | 'imperial',
    onAnnounce: announce,
    emptyState: <EmptyCanvasState onDraw={() => void switchTool('draw_region')} onExample={openExamples} />,
  };

  // ───────── Armazón A ─────────

  const narrow = useNarrow();
  const desktop = useIsDesktop();
  // Qué se ve de la barra lateral: plegada solo desde 761 px, y oculta en Casos (UA-E3 §1 y §2).
  const side = sideLayout({ view, preference: sideCollapsed, desktop });
  // UA2-F1: el encuadre deja libre el HUD (se mide en la tarjeta del lienzo).
  const canvasCardRef = useRef<HTMLElement>(null);
  const docEpoch = useEditorStore(store, (s) => s.docEpoch);
  const { insets: fitInsets, covered: coveredBoxes, compact: hudCompact } = useHudInsets(canvasCardRef, doc, desktop, docEpoch);
  // UA-E6: hasta 760 px el alto del lienzo se mide para que la paleta termine encima del pie fijo.
  useCanvasHeight(canvasCardRef, view === 'canvas');
  const localIssues = useLocalIssues(store);
  const steps = useMemo(() => stepStates(doc, localIssues, pendingDrafts), [doc, localIssues, pendingDrafts]);
  // UA-E3 §4: avisos locales y avisos del cálculo actual. Los del cálculo solo cuentan si es el del modelo que se ve.
  const advisories = advisoryCounts(localIssues, resultCurrent && engine.run ? engine.run.report : null);
  // A-03: un fallo del motor (`NoValidSurface`…) llega al chip aunque `engine.message` esté vacío.
  const status = runStatus(
    buildRunStatusInput({
      engineStatus,
      busy: calcBusy,
      run: engine.run,
      current: engine.current,
      pendingDrafts: pendingDrafts.length,
      regions: doc.regions.length,
      localErrors: localIssues.filter((i) => i.severity === 'error').length,
      methodsRequested: doc.analysis.methods?.length ?? 1,
      message: engine.message,
      messageKind: engine.messageKind,
      engineErrorText,
      advisories: advisories.total,
      wallBlocked,
    }),
  );
  const hasWallReview = wallReviewView !== null;
  const contents = useMemo(() => (engine.run ? withProbSection(reportContents(engine.run, hasWallReview), engine.run.report) : reportContents(engine.run, hasWallReview)), [engine.run, hasWallReview]);
  const wallReviewReport = useMemo(() => (wallReviewView ? reviewSection(wallReviewView.review, wallReviewView.text) : null), [wallReviewView]);

  // UA-E4: el HUD muestra el error del motor (A-03) con «Ver diagnósticos». La prop `engineError` la declara `ResultSummary` en la rama de C2;
  // va como objeto para compilar también contra la firma anterior.

  // «Ver tabla de resultados» del HUD: abre «Resultados» y enfoca la tabla cuando el panel ya está a la vista.
  const [tableFocus, setTableFocus] = useState(0);
  const showTable = useCallback((): void => {
    onViewChange('results');
    setTableFocus((n) => n + 1);
  }, [onViewChange]);
  useEffect(() => {
    if (tableFocus > 0) focusResultsTable();
  }, [tableFocus]);
  // «Ver avisos» / «Ver diagnósticos» del HUD (UA-E3 §4, A-03): abre «Resultados» y enfoca Diagnósticos.
  const [diagFocus, setDiagFocus] = useState(0);
  const showAdvisories = useCallback((): void => {
    onViewChange('results');
    setDiagFocus((n) => n + 1);
  }, [onViewChange]);
  useEffect(() => {
    if (diagFocus > 0) focusDiagnostics();
  }, [diagFocus]);

  const checkProps = {
    label: checkState.label,
    disabled: checkDisabled,
    title: hasDrafts ? PENDING_DRAFTS_TEXT : 'Ctrl+Intro',
    describedBy: hasDrafts ? 'ea-pending-drafts' : undefined,
    onCheck: () => void onCheck(),
  };
  const reportDisabled = reportBusy || calcBusy || !canExport;

  const undoRedoMenu = (
    <>
      <button type="button" onClick={() => store.undo()} disabled={!canUndo} title="Ctrl+Z">
        Deshacer
      </button>
      <button type="button" onClick={() => store.redo()} disabled={!canRedo} title="Ctrl+Mayús+Z o Ctrl+Y">
        Rehacer
      </button>
    </>
  );

  const chipEl = (
    <span className="gs-chip ua-chip" data-tone={status.tone} title={status.title} data-testid="run-status">
      <span className="ua-chip-text">{status.text}</span>
    </span>
  );
  const menusEl = (
    <div
      className="ua-menus"
      role="group"
      aria-label="Menús"
      onClickCapture={(e) => {
        // Abrir «Exportar» sin resultado vigente es un intento de exportar: se muestra la pista.
        const trigger = e.target instanceof Element ? e.target.closest('button.dd-trigger') : null;
        if (trigger?.textContent?.trim().startsWith('Exportar') && !canExport) setExportAttempted(true);
      }}
    >
      <DropdownMenu label="Archivo">
        <NewDocumentItems onEmptySlope={onNew} onSimpleSlope={() => setSlopeOpen(true)} onNewWall={onSwitchToWall ? newWall : undefined} />
        {onSwitchToWall ? (
          <>
            <hr />
            <button type="button" onClick={() => setBridgeOpen(true)}>
              Diseñar un muro desde este talud…
            </button>
          </>
        ) : null}
        <hr />
        <button type="button" onClick={() => openRef.current?.click()} title="Ctrl+O">
          Abrir
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={hasDrafts}
          title={hasDrafts ? PENDING_DRAFTS_TEXT : 'Ctrl+S'}
          aria-describedby={hasDrafts ? 'ea-pending-drafts' : undefined}
        >
          Guardar
        </button>
        <hr />
        <button type="button" onClick={() => dxfRef.current?.click()}>
          Importar DXF
        </button>
        <button type="button" onClick={() => csvRef.current?.click()}>
          Importar CSV
        </button>
        <hr />
        <ExamplePicker cases={cases} onOpen={(key) => void onCase(key)} wallGroups={onSwitchToWall ? WALL_EXAMPLE_GROUPS : undefined} onOpenWall={openWallExample} />
      </DropdownMenu>
      <DropdownMenu label="Exportar">
        <button type="button" onClick={exportResults} disabled={!canExport} title={exportBlockedTitle} aria-describedby={exportDescribedBy}>
          Exportar resultados (CSV)
        </button>
        <button type="button" onClick={exportSlices} disabled={!canExportSurface} title={exportSurfaceTitle} aria-describedby={exportDescribedBy}>
          Exportar dovelas (CSV)
        </button>
        <button type="button" onClick={exportSurface} disabled={!canExportSurface} title={exportSurfaceTitle} aria-describedby={exportDescribedBy}>
          Exportar superficie (CSV)
        </button>
        {engine.run && hasReinforcementForces(engine.run.report.results) ? (
          <button type="button" onClick={exportForces} disabled={!canExport} title={exportBlockedTitle} aria-describedby={exportDescribedBy}>
            Exportar fuerzas de refuerzos (CSV)
          </button>
        ) : null}
        {engine.run && hasRapidDrawdown(engine.run.report.results) ? (
          <button type="button" onClick={exportDrawdown} disabled={!canExport} title={exportBlockedTitle} aria-describedby={exportDescribedBy}>
            Exportar desembalse (CSV)
          </button>
        ) : null}
        {hasSensitivity(engine.run?.report.probabilistic) ? (
          <button type="button" onClick={exportSensitivity} disabled={!canExport} title={exportBlockedTitle} aria-describedby={exportDescribedBy}>
            Exportar sensibilidad (CSV)
          </button>
        ) : null}
        {hasSamples(engine.run?.report.probabilistic) ? (
          <button type="button" onClick={exportSamples} disabled={!canExport} title={exportBlockedTitle} aria-describedby={exportDescribedBy}>
            Exportar muestras (CSV)
          </button>
        ) : null}
      </DropdownMenu>
    </div>
  );

  return (
    <div className="editor-app ua-editor" lang="es" data-testid="editor-app" data-view={view}>
      <LiveRegions polite={live.polite} alert={live.alert} />
      {headerSlots?.chip ? createPortal(chipEl, headerSlots.chip) : null}
      {headerSlots?.menus ? createPortal(menusEl, headerSlots.menus) : null}

      {/* Barra lateral «Modelo»: pasos, panel en línea y pie de acción. En el orden de foco va antes que el área principal. */}
      <aside id="ua-side" className="ua-side" aria-label="Modelo" hidden={side.hidden}>
        <div className="ua-side-head">
          <h2>Modelo</h2>
          <button type="button" ref={hideSideRef} className="gs-icon-btn" aria-label="Contraer panel" aria-expanded="true" aria-controls="ua-side" onClick={() => setSideCollapsed(true)}>
            <IconCollapse size={18} />
          </button>
        </div>
        <StepList order={STEP_ORDER} states={steps} active={tab} onSelect={selectStep}>
          <DocEpochContext.Provider value={docEpoch}>
            <ActivePanel store={store} />
          </DocEpochContext.Provider>
        </StepList>
      </aside>
      <ActionFoot
        check={{ ...checkProps, variant: 'foot' }}
        stale={engine.run !== null && !resultCurrent}
        busy={calcBusy}
        onCancel={cancelCalc}
        engineFailed={engineStatus === 'failed'}
        onRestartEngine={() => client.cancel()}
        reportBusy={reportBusy}
        reportDisabled={reportDisabled}
        reportTitle={exportBlockedTitle}
        reportDescribedBy={exportDescribedBy}
        onReport={() => void onReport()}
        exportHint={side.hidden ? undefined : exportHint}
        hidden={side.hidden}
      />

      <main id="main-content" className="ua-main" tabIndex={-1} data-side={side.hidden ? 'collapsed' : 'open'}>
        <div className="ua-notices">
          {sessionBanners}
          {draft && (
            <div className="banner ea-draft" data-testid="draft-banner">
              <span>
                Hay un borrador guardado el {formatWhen(draft.savedAt)} ({draft.fileName ?? 'sin nombre'}).
                {draftOpenElsewhere && (
                  <>
                    {' '}
                    <strong data-testid="draft-open-elsewhere">{OPEN_ELSEWHERE_TEXT}</strong>
                  </>
                )}
              </span>
              <button type="button" onClick={() => void recoverDraft()}>
                Recuperar
              </button>
              <button type="button" onClick={discardDraft}>
                Descartar
              </button>
            </div>
          )}
          {draftFailure && <div className="banner banner-sim">{draftFailure}</div>}
          {engine.message && <div className={engine.messageKind === 'error' ? 'banner banner-error' : 'banner'}>{engine.message}</div>}
          <NoticeList notices={notices} onDismiss={dismiss} onDismissAll={() => setNotices([])} onPausedChange={setNoticesPaused} />
        </div>

        <div className="ua-main-head">
          {!headerSlots?.chip || !headerSlots?.menus ? (
            <div className="ua-inline-header">
              {headerSlots?.chip ? null : chipEl}
              {headerSlots?.menus ? null : menusEl}
            </div>
          ) : null}
          <div className="ua-title">
            {side.collapsed ? (
              <button type="button" ref={showSideRef} className="gs-btn ua-show-side" aria-expanded="false" aria-controls="ua-side" onClick={() => setSideCollapsed(false)}>
                <span className="ua-flip" aria-hidden="true">
                  <IconCollapse size={16} />
                </span>
                <span>Mostrar panel</span>
              </button>
            ) : null}
            <h2>{viewTitle(view)}</h2>
            {view === 'cases' ? (
              <span className="ua-spacer" />
            ) : (
              // El rótulo ocupa el lugar del espaciador: ni agrega alto ni empuja nada (con 320 px se recorta con puntos suspensivos).
              <span className="ua-spacer ua-doc-label" data-testid="doc-label" title={docLabel}>
                {docLabel}
              </span>
            )}
            {side.collapsed ? <CollapsedActions check={checkProps} busy={calcBusy} onCancel={cancelCalc} engineFailed={engineStatus === 'failed'} onRestartEngine={() => client.cancel()} /> : null}
            {view === 'cases' ? null : narrow ? (
              // Con 480 px o menos, Deshacer y Rehacer se pliegan en un menú «Editar» (B-09). Las herramientas viven en la paleta.
              <div className="ua-edit" role="group" aria-label="Edición">
                <DropdownMenu label={editMenuLabel()}>{undoRedoMenu}</DropdownMenu>
              </div>
            ) : (
              <div className="ua-edit" role="group" aria-label="Edición">
                <button type="button" className="gs-icon-btn" onClick={() => store.undo()} disabled={!canUndo} title="Ctrl+Z" aria-label="Deshacer" aria-keyshortcuts="Control+Z">
                  <IconUndo size={18} />
                </button>
                <button type="button" className="gs-icon-btn" onClick={() => store.redo()} disabled={!canRedo} title="Ctrl+Mayús+Z o Ctrl+Y" aria-label="Rehacer" aria-keyshortcuts="Control+Y">
                  <IconRedo size={18} />
                </button>
              </div>
            )}
          </div>
          {/* Con la barra plegada el pie no se ve: la pista de bloqueo vive aquí (UA-E3 §2). En Casos no hay pista: el pie y el aviso son del editor. */}
          {side.collapsed && exportHint ? <ExportHint text={exportHint} /> : null}
          <ViewTabs view={view} onChange={onViewChange} />
        </div>

        {/* Los cuatro paneles permanecen montados: al volver a «Lienzo» se conservan el modelo, el historial, el trazo y la vista. */}
        <div className="ua-panels">
          <div id="mode-edit-panel" className="ua-view ua-view-canvas" role="tabpanel" aria-labelledby="mode-edit" hidden={view !== 'canvas'}>
            <section className="ua-canvas-card" aria-label="Sección del modelo" ref={canvasCardRef} data-hud-compact={hudCompact ? 'true' : undefined}>
              <div className="ea-canvas ua-canvas" data-testid="editor-canvas">
                <EditorCanvas
                  store={store}
                  result={canvasResult}
                  {...canvasContract}
                  paletteTools={<PaletteTools tool={tool} onSelect={(t) => void switchTool(t)} />}
                  fitInsets={fitInsets}
                  coveredBoxes={coveredBoxes}
                />
              </div>
              {/* El HUD y la leyenda se colocan solos sobre la tarjeta (posicionada): `resultSummary.css` y `legend.css`. */}
              <ResultSummary run={engine.run} current={engine.current} hasPendingDrafts={hasDrafts} busy={engine.busy} shownMethod={shownMethod ?? shown?.method ?? null} onShowTable={showTable} compact={hudCompact} localAdvisories={advisories.local} onShowAdvisories={showAdvisories} engineError={engineErrorText} wallBlocked={wallBlocked} />
              <Legend
                scene={scene}
                label="Leyenda de la sección"
                options={{
                  surface: Boolean(canvasResult),
                  unconverged: Boolean(canvasResult) && !surfaceConverged,
                  invalid: shown?.status === 'invalid',
                  fixedCircle: Boolean(canvasResult) && Boolean(shown) && !shown?.search,
                  slices: Boolean(canvasResult),
                  bands: Boolean(doc.analysis.search),
                  loads: (doc.loads?.length ?? 0) > 0,
                  seismic: Boolean(doc.analysis.seismic),
                  piezoExtrapolated: piezoExtension(doc) !== null,
                  fixedPolyline: doc.analysis.surface?.type === 'polyline',
                }}
              />
            </section>
            {(engine.run && !engine.current) || (canvasResult && shown) ? (
              <div className="ua-canvas-notes">
                {engine.run && !engine.current && (
                  <p className="small ea-stale" data-testid="stale-result">
                    El resultado mostrado es de una versión anterior del modelo. Pulse «Calcular» para actualizarlo.
                  </p>
                )}
                {canvasResult && shown && (
                  <p className={surfaceConverged ? 'small muted' : 'small ea-caption-unconverged'} data-testid="result-caption">
                    {resultCaption(shown.method, shown.status, !shown.search)}
                  </p>
                )}
              </div>
            ) : null}
          </div>

          <div id="view-results-panel" className="ua-view" role="tabpanel" aria-labelledby="view-results" hidden={view !== 'results'}>
            <ResultsView
              run={engine.run}
              current={engine.current}
              hasDrafts={hasDrafts}
              shownMethod={shownMethod ?? shown?.method ?? null}
              onShowMethod={chooseMethod}
              invalidMethods={wallReviewView?.review.status === 'blocked' ? wallReviewView.review.crossing : undefined}
              review={
                wallReviewView ? (
                  <WallReviewBlock
                    review={wallReviewView.review}
                    text={wallReviewView.text}
                    onSearchNonCircular={wallReviewView.review.status !== 'changed' && wallReviewView.review.status !== 'stale' && !engine.busy && canSearchNonCircular(doc) ? onSearchNonCircular : undefined}
                  />
                ) : undefined
              }
              diagnostics={
                <DiagnosticsPanel
                  store={store}
                  onNavigate={navigateIssue}
                  resultInfo={engine.run ? <CrackSummary report={engine.run.report} tensionCrack={engine.run.doc.analysis.tension_crack} units={engine.run.doc.units} /> : undefined}
                />
              }
            />
          </div>

          <div id="mode-cases-panel" className="ua-view" role="tabpanel" aria-labelledby="mode-cases" hidden={view !== 'cases'}>
            <div className="ua-scroll">{casesView}</div>
          </div>

          <div id="view-report-panel" className="ua-view" role="tabpanel" aria-labelledby="view-report" hidden={view !== 'report'}>
            <ReportView
              title={reportDocTitle(doc.meta.title, doc.meta.id)}
              notice={reportNotice({ hasRun: engine.run !== null, current: engine.current, hasDrafts, draftsText: PENDING_DRAFTS_TEXT, staleText: exportHintText })}
              contents={contents}
              hasRun={engine.run !== null}
              reportBusy={reportBusy}
              reportDisabled={reportDisabled}
              reportTitle={exportBlockedTitle}
              onReport={() => void onReport()}
              csvDisabled={!canExport}
              onCsv={exportResults}
              onEditTitle={editTitle}
              wallReview={wallReviewReport}
            />
          </div>
        </div>
      </main>

      <footer className="ua-status">
        <p className="ea-status ua-status-file" data-testid="file-status">
          <strong>{documentTitle({ fileName, title: doc.meta.title, example: isExample })}</strong>{' '}
          {fileStatusText({ dirty, pendingDraftCount: pendingDrafts.length, busy: engine.busy })}
        </p>
        {checkState.status && (
          <p className="ea-engine-status ua-status-item" data-testid="engine-status">
            {checkState.status}
          </p>
        )}
        {hasDrafts && (
          <p id="ea-pending-drafts" className="ea-export-hint ep-error ua-status-item" role="status" data-testid="pending-drafts-hint">
            {pendingDraftsNotice(pendingDrafts)}
          </p>
        )}
        <p className="ua-status-item ua-status-tool">{toolStatusText(tool)}</p>
        <span className="ua-spacer" />
        {engineSlot}
      </footer>

      <input ref={openRef} type="file" accept=".json,.ogs.json,application/json" hidden data-testid="file-open" onChange={(e) => void onOpenFile(e)} />
      <input ref={dxfRef} type="file" accept=".dxf" hidden data-testid="file-dxf" onChange={(e) => void onDxfFile(e)} />
      <input ref={csvRef} type="file" accept=".csv,text/csv" hidden data-testid="file-csv" onChange={(e) => void onCsvFile(e)} />

      {slopeOpen && <NewSlopeDialog initialUnits={isImperialUnits(doc.units) ? 'imperial' : 'SI'} onCancel={() => setSlopeOpen(false)} onCreate={onCreateSlope} />}
      {bridgeOpen && onSwitchToWall ? <SlopeToWallDialog doc={doc} fromWall={wallState !== null} onCancel={() => setBridgeOpen(false)} onCreate={onBridgeCreate} onGoToField={onBridgeGoToField} /> : null}
      {dxf && (
        <DxfImportDialog
          fileName={dxf.fileName}
          result={dxf.result}
          materials={doc.materials}
          units={doc.units}
          base={{ regionCount: doc.regions.length, title: doc.meta?.title ?? null, pristineStart }}
          onCancel={() => setDxf(null)}
          onApply={(plan, mode, fresh) => applyRegions(plan, mode, dxf.fileName, fresh)}
        />
      )}
      {csv && (
        <CsvImportDialog
          fileName={csv.fileName}
          result={csv.result}
          materials={doc.materials}
          units={doc.units}
          base={{ regionCount: doc.regions.length, title: doc.meta?.title ?? null, pristineStart }}
          onCancel={() => setCsv(null)}
          onApplyRegions={(plan, mode, fresh) => applyRegions(plan, mode, csv.fileName, fresh)}
          onApplyPiezo={(points) => {
            applyPiezoImport(store, points);
            backToCanvas();
            notify('info', `${csv.fileName}: piezométrica importada (${points.length} puntos). Se deshace con Ctrl+Z.`);
            setCsv(null);
          }}
        />
      )}
    </div>
  );
}
