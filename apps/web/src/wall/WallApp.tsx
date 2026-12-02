// Armazón de la herramienta de muros (MB-E19, P1-U1): lo que `EditorApp` es para el talud. El chip de estado y los menús
// «Archivo» y «Exportar» van por portal en la cabecera que pone `WallPage`; la barra «Modelo» lista los pasos del tipo
// (`StepList`, `idPrefix='wa'`) con sus campos; el pie de acción tiene «Calcular» y el informe; el área principal lleva avisos,
// el título de la vista, deshacer y rehacer, las vistas (todas montadas, las ocultas con `hidden`) y la barra de estado.
// El documento vive en el store de `wall/state` (historial, revisión, guardado); la lógica pura de este armazón está en
// `wall/panels/model.ts`. `App` lo monta con `initial` y `onSwitchToSlope` (MB-E20): el muro y el talud son un solo documento activo.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import '../App.css';
import '../ui/targets.css';
import '../editor/app/shell/shell.css';
import '../editor/app/docLabel.css';
import '../editor/app/newModel.css';
import './wall.css';
import { EngineError, EngineFatalError } from '../engine/engine';
import type { SlopeOpen } from '../appKind';
import { editMenuLabel } from '../editor/app/editMenuLabel';
import { documentTitle } from '../editor/app/docTitle';
import { isEditableTag, runCheckShortcut, shortcutFor } from '../editor/app/shortcuts';
import { useNarrow } from '../editor/app/useNarrow';
import { ActionFoot, CollapsedActions, ExportHint } from '../editor/app/shell/ActionFoot';
import { browserSideStorage, readSideCollapsed, writeSideCollapsed } from '../editor/app/shell/sideState';
import { StepList } from '../editor/app/shell/StepList';
import { ViewTabs } from '../editor/app/shell/ViewTabs';
import { useIsDesktop } from '../editor/app/shell/useMedia';
import type { StepState } from '../editor/app/shellModel';
import { useConfirm } from '../ui/ConfirmDialog';
import { DropdownMenu } from '../ui/DropdownMenu';
import { IconCollapse, IconRedo, IconUndo } from '../ui/icons';
import { WALL_EXAMPLES } from './examples';
import { withDraft, type DraftMap } from './drafts';
import { WALL_DISCARD_CONFIRM, WALL_STEP_DRAFT_CONFIRM } from './confirm';
import { clearWallDraft, createWallDraftSaver, dropWallDraft, loadWallDraft, MEMORY_DRAFT_NOTE, resolveWallStorage, type WallDraft, type WallDraftStorage } from './draft';
import { detectDocumentFormat, notWallNotice } from './documentFormat';
import { parseWallError } from './format';
import { fieldId, type FormContext } from './formFields';
import { parseDocumentText, setAt, type Doc } from './form';
import { skeletonOf, validateDocument } from './form02';
import { alternativesFileName, reportFileName, serializeReport, serializeWall, wallFileName } from './io';
import { newDocumentNotice, wallStart, type WallInitial } from './start';
import { canRedo, canUndo as storeCanUndo, createWallStore, dirty as stateDirty, stepOfPath, wallStepStates, wallSteps } from './state';
import { missingFields } from './state/steps';
import { SymbolText } from './labels';
import { capitalizeFirst } from './text';
import { WallForm } from './WallForm';
import { WallForm02 } from './WallForm02';
import { globalReviewTitle, WallMenus } from './panels/WallMenus';
import {
  activeStepOf,
  activeViewOf,
  docLabelText,
  draftNoticeText,
  draftsInStep,
  exportBlockedReason,
  exportHintVisible,
  fileStatusText,
  resultIsCurrent,
  resultIsStale,
  sideCollapsedNow,
  unplacedIssues,
} from './panels/model';
import { WallAlternativesView, WallCanvasView, WallReportView, WallResultsView, wallRunStatus, wallViews, type WallExports, type WallJsonEditor, type WallRun, type WallViewId, type WallViewProps } from './views';
import { wallEngine } from './wasm';
import { wallKind, type WallAnyReport, type WallKind, type WallReport } from './types';


/** Nodos de la cabecera donde `WallApp` pone el chip de estado y los menús (los crea `WallPage`, como `App` para el editor). */
export interface WallHeaderSlots {
  chip: HTMLElement | null;
  menus: HTMLElement | null;
}

export interface WallAppProps {
  headerSlots?: WallHeaderSlots;
  /** Avisa del tipo del documento que se ve (la cabecera pone su subtítulo «Diseño de muros · <tipo>»). */
  onKindChange?: (kind: WallKind | null) => void;
  /**
   * Con qué documento arranca (MB-E20.3): el texto de un `.ogw.json` o un tipo nuevo. Se lee una vez, al montar; sin él,
   * el borrador (si lo hay, se ofrece) o el ejemplo por omisión.
   */
  initial?: WallInitial;
  /**
   * Cambio al editor de taludes (MB-E22.2): «Talud vacío» o «Talud simple…» (`{ newSlope }`) y un `.ogs.json` abierto (`{ text,
   * fileName }`). Se llama después de confirmar el descarte del muro; el armazón monta el talud con ese arranque.
   */
  onSwitchToSlope: (open: SlopeOpen) => void;
}

export type { WallInitial } from './start';

type EngineState = { kind: 'checking' } | { kind: 'ready'; version: string } | { kind: 'unavailable'; message: string };

/** Lo que se lee al abrir la página: el almacenamiento, un borrador que ofrecer (si difiere del ejemplo inicial) y su aviso. */
interface WallBoot {
  storage: WallDraftStorage;
  persistent: boolean;
  offer: WallDraft | null;
  notice: string | null;
}

/** Lectura sin efectos (StrictMode puede llamarla dos veces): el borrador se borra después, al quedar sin cambios. Un borrador igual
 * al documento con el que se arranca no se ofrece. */
function bootDraft(start: Doc): WallBoot {
  const { storage, persistent } = resolveWallStorage();
  const loaded = loadWallDraft(storage);
  const offer = loaded.draft !== null && serializeWall(loaded.draft.doc) !== serializeWall(start) ? loaded.draft : null;
  return { storage, persistent, offer, notice: loaded.notice };
}

function titleOf(doc: Doc): string | null {
  const meta = doc.meta;
  if (typeof meta !== 'object' || meta === null) return null;
  const title = (meta as Doc).title;
  return typeof title === 'string' ? title : null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function whenOf(savedAt: string): string {
  return new Date(savedAt).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' });
}

/** Descarga un texto como archivo (un enlace temporal, liberado al terminar). */
function download(name: string, content: string | Blob, type: string) {
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type }) : content);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Un fallo del motor como resultado de la revisión que se calculaba. Un trap (fatal) se avisa aparte. */
function failureOf(error: unknown, revision: number): WallRun {
  if (error instanceof EngineFatalError) return { kind: 'error', revision, fatal: true, view: { kind: 'text', message: error.message } };
  if (error instanceof EngineError) return { kind: 'error', revision, fatal: false, view: parseWallError(error.message) };
  return { kind: 'error', revision, fatal: false, view: { kind: 'text', message: messageOf(error) } };
}

const noop = (): void => undefined;

// «Revisar la estabilidad global…» (MB-E27): el diálogo y el módulo del mapeo se piden al pulsar, no con la ruta de muros.
const WallToSlopeDialog = lazy(() => import('../bridge/WallToSlopeDialog'));

export function WallApp({ headerSlots, onKindChange, initial, onSwitchToSlope }: WallAppProps) {
  // ───────── Documento (store de `wall/state`) ─────────
  // `initial` se lee una vez, al montar: para otro documento, el armazón monta el componente de nuevo.
  const [start] = useState(() => wallStart(initial));
  const [boot] = useState(() => bootDraft(start.doc));
  const [store] = useState(() => createWallStore(start.doc, start.fileName, start.saved));
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const doc = state.doc;
  const kind = wallKind(doc);
  const issues = useMemo(() => validateDocument(doc), [doc]);
  const docIsDirty = stateDirty(state);

  // Borradores de campos (MB-E16 punto 8): cada campo con texto inválido se anota aquí, por su ruta.
  const [drafts, setDrafts] = useState<DraftMap>({});
  const reportDraft = useCallback((key: string, label: string, text: string | null) => setDrafts((prev) => withDraft(prev, key, label, text)), []);
  const draftIssues = Object.values(drafts);
  const draftKeys = Object.keys(drafts);
  const draftCount = draftIssues.length;
  const draftNote = draftNoticeText(draftIssues);

  // JSON del documento (vista «Informe»): el texto se queda con lo que escribe; un JSON inválido no cambia el documento.
  const [jsonText, setJsonText] = useState(() => serializeWall(doc));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const jsonOrigin = useRef<Doc | null>(null);
  useEffect(() => {
    // Un cambio que no viene del JSON (formulario, deshacer, ejemplo) reescribe el texto; uno del JSON no lo toca.
    if (jsonOrigin.current === doc) return;
    setJsonText(serializeWall(doc));
    setJsonError(null);
  }, [doc]);

  // ───────── Cálculo ─────────
  const [engine, setEngine] = useState<EngineState>({ kind: 'checking' });
  const [run, setRun] = useState<WallRun>({ kind: 'idle' });
  const runId = useRef(0);
  useEffect(() => {
    let alive = true;
    wallEngine.version().then(
      (version) => {
        if (alive) setEngine({ kind: 'ready', version });
      },
      (error: unknown) => {
        if (alive) setEngine({ kind: 'unavailable', message: messageOf(error) });
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  const blockers = { drafts: draftCount, jsonError: jsonError !== null };
  const current = resultIsCurrent(run, state.revision, blockers);
  const stale = resultIsStale(run, current);
  const blocked = exportBlockedReason({ ...blockers, run, current });
  const canCalculate = run.kind !== 'running' && draftCount === 0;
  // Datos obligatorios que faltan (MB-E23): la lista sale del documento en cada cambio; el aviso aparece tras «Calcular».
  const missingNow = kind === null ? [] : missingFields(kind, doc);
  const [missingAttempt, setMissingAttempt] = useState(false);
  // Sin datos que faltan, el aviso ya no tiene sentido: el siguiente hueco vuelve a esperar a «Calcular».
  useEffect(() => {
    if (missingNow.length === 0) setMissingAttempt(false);
  }, [missingNow.length]);
  const missingNotice = missingAttempt && missingNow.length > 0 ? missingNow : null;

  async function calculate() {
    if (draftCount > 0) return;
    const snapshot = store.getState();
    // MB-E23.3: con datos obligatorios que faltan, no se llama al motor ni se toca el resultado anterior; el Lienzo lista
    // lo que falta. Un JSON inválido se avisa primero (es lo que impide leer el documento).
    const snapshotKind = wallKind(snapshot.doc);
    if (jsonError === null && snapshotKind !== null && missingFields(snapshotKind, snapshot.doc).length > 0) {
      setMissingAttempt(true);
      return;
    }
    const id = runId.current + 1;
    runId.current = id;
    if (jsonError !== null) {
      setRun({ kind: 'error', revision: snapshot.revision, fatal: false, view: { kind: 'text', message: `${capitalizeFirst(jsonError)}. Corrija el JSON y pulse «Calcular».` } });
      return;
    }
    setMissingAttempt(false);
    const text = serializeWall(snapshot.doc);
    setRun({ kind: 'running', revision: snapshot.revision });
    try {
      const report = JSON.parse(await wallEngine.design(text)) as WallAnyReport;
      if (runId.current === id) setRun({ kind: 'ok', revision: snapshot.revision, report, text });
    } catch (error) {
      if (runId.current === id) setRun(failureOf(error, snapshot.revision));
    }
  }

  // ───────── Archivo: ejemplos, nuevo, abrir, guardar, borrador ─────────
  const [example, setExample] = useState<string>(start.example); // '' = documento nuevo o editado
  const [notice, setNotice] = useState<string | null>(start.notice ?? boot.notice);
  const [offer, setOffer] = useState<WallDraft | null>(boot.offer);
  const [draftFailure, setDraftFailure] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0); // cambia al cargar otro documento: los formularios se montan de nuevo
  const confirm = useConfirm();
  const fileInput = useRef<HTMLInputElement>(null);

  // Borrador (U-02): autoguardado mientras hay cambios sin guardar; sin cambios, no hay borrador.
  const dirtyAll = docIsDirty || jsonError !== null;
  const saver = useMemo(() => createWallDraftSaver({ storage: boot.storage, onResult: (r) => setDraftFailure(r.ok ? null : r.message) }), [boot.storage]);
  useEffect(() => {
    if (offer !== null) return;
    if (!dirtyAll) {
      saver.cancel();
      clearWallDraft(boot.storage);
      return;
    }
    saver.schedule(doc, wallFileName(doc));
  }, [offer, dirtyAll, doc, saver, boot.storage]);
  // Al ocultar o cerrar la página, lo pendiente se guarda ya.
  useEffect(() => {
    const flush = () => {
      saver.flush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      saver.flush();
    };
  }, [saver]);
  // Guardia de salida: avisa solo si el trabajo se perdería (sin almacenamiento que sobreviva).
  const leaveWarning = dirtyAll && (!boot.persistent || draftFailure !== null);
  useEffect(() => {
    if (!leaveWarning) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [leaveWarning]);
  const storageNote = draftFailure ?? (boot.persistent ? null : MEMORY_DRAFT_NOTE);

  /** Un documento cargado (ejemplo, tipo, abrir, recuperar): reinicia historial, resultado, borradores y vista. */
  function replaceDocument(next: Doc, fileName: string | null, saved: boolean) {
    runId.current += 1;
    setRun({ kind: 'idle' });
    setDrafts({});
    setEpoch((e) => e + 1);
    setSelectedCase(null);
    setJsonError(null);
    setMissingAttempt(false);
    setPickedStep('');
    setPickedView('canvas');
    store.load(next, fileName, { saved });
  }

  /**
   * Antes de reemplazar el documento o de cambiar de tipo: con cambios sin guardar, pide la misma confirmación que al abrir
   * otro archivo (el diálogo del editor); si se acepta, borra el borrador de este muro (MB-E20.2). `true` si se puede seguir.
   */
  async function leaveDocument(): Promise<boolean> {
    if (!dirtyAll) return true;
    if (!(await confirm(WALL_DISCARD_CONFIRM))) return false;
    dropWallDraft(saver, boot.storage);
    setOffer(null);
    return true;
  }

  async function chooseExample(file: string) {
    const chosen = WALL_EXAMPLES.find((entry) => entry.file === file);
    if (!chosen) return;
    const parsed = parseDocumentText(chosen.text);
    if (!parsed.ok) return;
    if (!(await leaveDocument())) return;
    setExample(file);
    replaceDocument(parsed.doc, null, true);
    // El aviso era del documento que se reemplaza («Documento abierto: <archivo>.»): ya no dice nada cierto.
    setNotice(null);
  }

  /**
   * Un documento nuevo del tipo elegido, también si ya es de ese tipo (MB-E23.4): con cambios sin guardar, pide confirmación.
   * Nace con `meta` propia del tipo (MB-E23.3); el resto queda por escribir.
   */
  async function chooseKind(next: WallKind) {
    if (!(await leaveDocument())) return;
    setExample('');
    replaceDocument(skeletonOf(next), null, false);
    setNotice(newDocumentNotice(next));
  }

  /** Cambio al editor de taludes: confirma el descarte del muro y llama a `onSwitchToSlope` (lo monta el armazón). `false` si no se confirmó. */
  async function switchToSlope(open: SlopeOpen) {
    if (!(await leaveDocument())) return false;
    onSwitchToSlope(open);
    return true;
  }

  /** «Abrir»: un `.ogw.json` reemplaza el documento; un `.ogs.json`, cambia al editor de taludes (MB-E20.2). */
  async function openFile(file: File) {
    const text = await file.text();
    const detected = detectDocumentFormat(text);
    if (detected.kind === 'slope') {
      await switchToSlope({ text, fileName: file.name });
      return;
    }
    if (detected.kind !== 'wall') {
      setNotice(notWallNotice(file.name, detected));
      return;
    }
    if (!(await leaveDocument())) return;
    setExample('');
    replaceDocument(detected.doc, file.name, true);
    setNotice(`Documento abierto: ${file.name}.`);
  }

  function save() {
    if (draftCount > 0) return;
    if (jsonError !== null) {
      setNotice(`Corrija el JSON antes de guardar: ${jsonError}.`);
      return;
    }
    const snapshot = store.getState().doc;
    const name = wallFileName(snapshot);
    download(name, serializeWall(snapshot), 'application/json');
    store.markSaved(name);
    setExample('');
    setNotice(`Guardado: ${name}.`);
  }

  /** «Recuperar el borrador»: el documento guardado pasa al formulario, como trabajo sin guardar en archivo. */
  function recoverDraft() {
    if (offer === null) return;
    const recovered = offer;
    setOffer(null);
    setExample('');
    replaceDocument(recovered.doc, null, false);
    setNotice(`Borrador recuperado de «${recovered.fileName}». Guárdelo con «Guardar» para conservarlo en un archivo.`);
  }

  function discardDraft() {
    clearWallDraft(boot.storage);
    setOffer(null);
  }

  // ───────── Edición ─────────

  /** Un cambio del documento. Con `key` (la ruta del campo), las ediciones seguidas en ese campo se juntan en una entrada. */
  function editDoc(next: Doc, key?: string) {
    store.edit(next, key);
  }

  function setField(path: string, value: unknown) {
    editDoc(setAt(store.getState().doc, path, value), path);
  }

  function editJson(text: string) {
    setJsonText(text);
    const parsed = parseDocumentText(text);
    if (parsed.ok) {
      jsonOrigin.current = parsed.doc;
      setJsonError(null);
      editDoc(parsed.doc, 'json');
    } else {
      setJsonError(parsed.message);
    }
    setNotice(null);
  }

  // ───────── Exportar ─────────

  const [exportAttempted, setExportAttempted] = useState(false);
  useEffect(() => {
    if (current) setExportAttempted(false);
  }, [current]);

  async function exportCsv() {
    if (blocked !== null) return;
    const snapshot = store.getState().doc;
    const name = alternativesFileName(snapshot);
    try {
      const csv = await wallEngine.alternativesCsv(serializeWall(snapshot));
      download(name, csv, 'text/csv;charset=utf-8');
      setNotice(`CSV exportado: ${name}.`);
    } catch (error) {
      setNotice(`No se pudo exportar el CSV: ${messageOf(error)}`);
    }
  }

  /** `{ document, report }`: el documento con el que se calculó el informe mostrado (MB-E16 punto 14). */
  function exportReport() {
    if (blocked !== null || run.kind !== 'ok') return;
    const calculated = JSON.parse(run.text) as Doc;
    const name = reportFileName(calculated);
    download(name, serializeReport(calculated, run.report), 'application/json');
    setNotice(`Informe exportado: ${name}.`);
  }

  /** Informe PDF (MB-E25): el módulo del PDF, jsPDF y las fuentes se piden aquí, al pulsar; la ruta no los trae al abrirse. */
  const [pdfBusy, setPdfBusy] = useState(false);
  async function exportPdf() {
    if (blocked !== null || run.kind !== 'ok' || pdfBusy) return;
    setPdfBusy(true);
    try {
      const { buildWallReportPdf } = await import('./report/pdf');
      const source = example !== '' && !docIsDirty ? WALL_EXAMPLES.find((entry) => entry.file === example)?.source : undefined;
      const pdf = await buildWallReportPdf({ doc: JSON.parse(run.text) as Doc, report: run.report, generatedAt: new Date().toISOString(), source });
      download(pdf.fileName, pdf.blob, 'application/pdf');
      setNotice(`Informe PDF generado: ${pdf.fileName} (${Math.round(pdf.blob.size / 1024)} kB).`);
    } catch (error) {
      setNotice(`No se pudo generar el informe PDF: ${messageOf(error)}`);
    } finally {
      setPdfBusy(false);
    }
  }

  const [globalOpen, setGlobalOpen] = useState(false);
  const hintShown = exportHintVisible({ blocked, stale, attempted: exportAttempted });
  const hintText = hintShown ? blocked : null;
  const wallExports: WallExports = {
    blocked,
    onReportJson: exportReport,
    onReportPdf: () => void exportPdf(),
    reportPdfBusy: pdfBusy,
    onAlternativesCsv: kind === 'soldier_pile_lagging' ? () => void exportCsv() : null,
  };

  // ───────── Barra «Modelo»: pasos y panel ─────────

  const [pickedStep, setPickedStep] = useState('');
  const [sidePreference, setSidePreference] = useState(() => readSideCollapsed(browserSideStorage()));
  const desktop = useIsDesktop();
  const narrowBar = useNarrow();
  const collapsed = sideCollapsedNow(sidePreference, desktop);
  const sideToggled = useRef(false);
  const showSideRef = useRef<HTMLButtonElement>(null);
  const hideSideRef = useRef<HTMLButtonElement>(null);
  const [focusRequest, setFocusRequest] = useState<{ n: number; path: string } | null>(null);

  const stepDefs = kind === null ? [] : wallSteps(kind);
  const stepOrder = stepDefs.map((s) => s.id);
  const stepLabels: Record<string, string> = Object.fromEntries(stepDefs.map((s) => [s.id, s.label]));
  const stepStates: Record<string, StepState> = kind === null ? {} : wallStepStates(kind, doc, issues, draftKeys);
  const activeStep = activeStepOf(kind, pickedStep);

  /** Cambio de paso. Con un campo de texto inválido en el paso que se deja, pide confirmación (su texto se descarta). */
  async function selectStep(id: string) {
    if (id === activeStep) return;
    if (kind !== null && draftsInStep(kind, draftKeys, activeStep) > 0 && !(await confirm(WALL_STEP_DRAFT_CONFIRM))) return;
    setPickedStep(id);
  }

  function setSideCollapsed(next: boolean) {
    sideToggled.current = true;
    setSidePreference(next);
    writeSideCollapsed(browserSideStorage(), next);
  }

  function expandSide() {
    setSidePreference(false);
    writeSideCollapsed(browserSideStorage(), false);
  }

  // Al plegar o desplegar, el foco pasa al botón contrario (el que acaba de aparecer): nunca cae en <body>.
  useEffect(() => {
    if (!sideToggled.current) return;
    sideToggled.current = false;
    (collapsed ? showSideRef.current : hideSideRef.current)?.focus();
  }, [collapsed]);

  /** Llevar al campo de una ruta (un error o un aviso con ruta): elige su paso, despliega la barra si hace falta y enfoca. */
  function goToField(path: string) {
    const id = kind === null ? null : stepOfPath(kind, path);
    if (id === null) return;
    if (collapsed) expandSide();
    setPickedStep(id);
    setFocusRequest((f) => ({ n: (f?.n ?? 0) + 1, path }));
  }

  // Tras elegir el paso, el campo ya está en el DOM: se enfoca (o el primer campo del panel si no existe).
  useEffect(() => {
    if (focusRequest === null) return;
    const el = document.getElementById(fieldId(focusRequest.path));
    const target = el ?? document.querySelector<HTMLElement>('#ua-side [role="tabpanel"] input:not(:disabled), #ua-side [role="tabpanel"] select:not(:disabled)');
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
    setFocusRequest(null);
  }, [focusRequest]);

  // ───────── Vistas ─────────

  const [pickedView, setPickedView] = useState<WallViewId>('canvas');
  const [selectedCase, setSelectedCase] = useState<string | null>(null);
  const views = wallViews(kind);
  const activeView = activeViewOf(
    views.map((v) => v.id),
    pickedView,
  );
  const viewTitle = views.find((v) => v.id === activeView)?.label ?? '';
  const viewProps: WallViewProps | null =
    kind === null
      ? null
      : {
          kind,
          doc,
          run,
          current,
          selectedCase,
          onSelectCase: setSelectedCase,
          onGoToField: goToField,
          onViewChange: setPickedView,
          missingNotice,
        };
  const jsonEditor: WallJsonEditor = { text: jsonText, error: jsonError, onChange: editJson };

  function viewBody(id: WallViewId): ReactNode {
    if (viewProps === null) return <p className="wall-meta">Elija un tipo de muro en «Archivo» para ver sus vistas.</p>;
    if (id === 'canvas') return <WallCanvasView {...viewProps} />;
    if (id === 'results') return <WallResultsView {...viewProps} />;
    if (id === 'alternatives') return <WallAlternativesView {...viewProps} exports={wallExports} />;
    return <WallReportView {...viewProps} exports={wallExports} json={jsonEditor} />;
  }

  // ───────── Atajos (U-19, y Ctrl+Z, Ctrl+Y, Ctrl+Mayús+Z de la fase 1) ─────────

  // Se leen por referencia: el listener (que se monta una vez) usa siempre la versión de este render.
  const shortcutActions = useRef({ check: noop, save: noop, open: noop, undo: noop, redo: noop });
  shortcutActions.current = {
    check: () => {
      if (canCalculate) void calculate();
    },
    save,
    open: () => fileInput.current?.click(),
    undo: () => store.undo(),
    redo: () => store.redo(),
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const active = document.activeElement;
      if (active instanceof Element && active.closest('dialog[open]') !== null) return; // dentro de un diálogo, no
      const inField = active instanceof HTMLElement && isEditableTag(active.tagName, active.isContentEditable);
      const action = shortcutFor({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        defaultPrevented: event.defaultPrevented,
        inField,
      });
      if (action === null || action === undefined) return;
      if (action === 'check') {
        event.preventDefault();
        runCheckShortcut({
          // Con un campo enfocado, se saca el foco (confirma su valor) antes de calcular.
          commitFocused: () => {
            if (!inField || !(active instanceof HTMLElement)) return false;
            active.blur();
            return true;
          },
          check: () => shortcutActions.current.check(),
        });
      } else if (action === 'save') {
        event.preventDefault();
        shortcutActions.current.save();
      } else if (action === 'open') {
        event.preventDefault();
        shortcutActions.current.open();
      } else if (action === 'undo') {
        event.preventDefault();
        shortcutActions.current.undo();
      } else if (action === 'redo') {
        event.preventDefault();
        shortcutActions.current.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // ───────── Cabecera (chip y menús por portal) y onKindChange ─────────

  useEffect(() => {
    onKindChange?.(kind);
  }, [kind, onKindChange]);

  const status = wallRunStatus(run, current, missingNow.map((m) => m.label));
  const chipEl = (
    <span className="gs-chip ua-chip" data-tone={status.tone} title={status.title} data-testid="run-status">
      <span className="ua-chip-text">{status.text}</span>
    </span>
  );
  const menusEl = (
    <WallMenus
      example={example}
      saveBlocked={draftCount > 0}
      saveTitle={draftCount > 0 ? draftNote ?? undefined : 'Ctrl+S'}
      exports={wallExports}
      onExportOpen={() => setExportAttempted(true)}
      onNew={(k) => void chooseKind(k)}
      onNewSlope={(k) => void switchToSlope({ newSlope: k })}
      onGlobal={() => setGlobalOpen(true)}
      globalBlocked={globalReviewTitle(kind, blocked, run.kind === 'ok' && kind === 'soldier_pile_lagging' ? (run.report as WallReport).design.feasible : null)}
      onOpen={() => fileInput.current?.click()}
      onSave={save}
      onPickExample={(file) => void chooseExample(file)}
    />
  );

  // ───────── Pie de acción y estado ─────────

  const checkProps = {
    label: 'Calcular',
    disabled: !canCalculate,
    title: draftCount > 0 ? (draftNote ?? 'Hay campos con texto no válido') : 'Ctrl+Intro',
    onCheck: () => void calculate(),
  };
  const foot = (
    <ActionFoot
      check={{ ...checkProps, describedBy: undefined, variant: 'foot' }}
      stale={stale}
      busy={false}
      onCancel={noop}
      engineFailed={false}
      onRestartEngine={noop}
      reportBusy={pdfBusy}
      reportDisabled={blocked !== null}
      reportTitle={blocked ?? undefined}
      reportDescribedBy={hintShown ? 'ea-export-hint' : undefined}
      onReport={wallExports.onReportPdf ?? noop}
      exportHint={collapsed || hintText === null ? undefined : hintText}
      hidden={collapsed}
    />
  );

  const exampleNow = example !== '' && !docIsDirty;
  const docLabel = docLabelText({ fileName: state.fileName, title: titleOf(doc), example: exampleNow, dirty: dirtyAll });
  const fileTitle = documentTitle({ fileName: state.fileName, title: titleOf(doc), example: exampleNow });
  const unplaced = kind === null ? [] : unplacedIssues(kind, issues);
  const engineText =
    engine.kind === 'ready' ? `Motor ogs-wall ${engine.version}` : engine.kind === 'checking' ? 'Motor ogs-wall: cargando…' : 'Motor de muros no disponible';

  const undoRedo = (
    <>
      <button type="button" onClick={() => store.undo()} disabled={!storeCanUndo(state)} title="Ctrl+Z">
        Deshacer
      </button>
      <button type="button" onClick={() => store.redo()} disabled={!canRedo(state)} title="Ctrl+Mayús+Z o Ctrl+Y">
        Rehacer
      </button>
    </>
  );

  const ctx: FormContext = { doc, issues, onSet: setField, onDraft: reportDraft };

  return (
    <div className="wall-app ua-editor" data-testid="wall-app">
      {headerSlots?.chip ? createPortal(chipEl, headerSlots.chip) : null}
      {headerSlots?.menus ? createPortal(menusEl, headerSlots.menus) : null}

      {/* Barra lateral «Modelo»: pasos, panel en línea y pie de acción. En el orden de foco va antes que el área principal. */}
      <aside id="ua-side" className="ua-side" aria-label="Modelo" hidden={collapsed}>
        <div className="ua-side-head">
          <h2>Modelo</h2>
          <button type="button" ref={hideSideRef} className="gs-icon-btn" aria-label="Contraer panel" aria-expanded="true" aria-controls="ua-side" onClick={() => setSideCollapsed(true)}>
            <IconCollapse size={18} />
          </button>
        </div>
        {kind === null ? (
          <p className="wall-meta">Tipo no admitido: el documento no tiene un tipo de muro que la herramienta conozca.</p>
        ) : (
          <StepList<string> order={stepOrder} states={stepStates} active={activeStep} onSelect={(id) => void selectStep(id)} labels={stepLabels} idPrefix="wa" ariaLabel="Pasos del documento">
            {kind === 'soldier_pile_lagging' ? (
              <WallForm key={epoch} ctx={ctx} step={activeStep} />
            ) : (
              <WallForm02 key={epoch} ctx={ctx} onReplace={editDoc} kind={kind} step={activeStep} />
            )}
          </StepList>
        )}
      </aside>
      {foot}

      <main id="main-content" className="ua-main" tabIndex={-1} data-side={collapsed ? 'collapsed' : 'open'}>
        <div className="ua-notices">
          {engine.kind === 'unavailable' ? (
            <div className="banner banner-error" role="alert">
              {engine.message}
            </div>
          ) : null}
          {offer !== null ? (
            <div className="banner ea-draft" role="status">
              <span>
                Hay un borrador guardado de «{offer.fileName}», del {whenOf(offer.savedAt)}. Puede recuperarlo o descartarlo.
              </span>{' '}
              <button type="button" onClick={recoverDraft}>
                Recuperar el borrador
              </button>{' '}
              <button type="button" onClick={discardDraft}>
                Descartarlo
              </button>
            </div>
          ) : null}
          {storageNote ? <div className="banner banner-sim" role="status">{storageNote}</div> : null}
          {notice ? (
            <div className="banner" role="status">
              {start.noticeSymbols && notice === start.notice ? <SymbolText text={notice} /> : notice}
            </div>
          ) : null}
          {draftNote ? (
            <div className="banner banner-error" role="alert">
              {draftNote}
            </div>
          ) : null}
          {unplaced.length > 0 ? (
            <div className="banner banner-error" role="alert">
              <strong>Revise el documento:</strong>
              <ul className="wall-issue-list">
                {unplaced.map((issue, i) => (
                  <li key={i}>
                    <code>{issue.path || '—'}</code>: {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="ua-main-head">
          {headerSlots?.chip && headerSlots?.menus ? null : (
            <div className="ua-inline-header">
              {headerSlots?.chip ? null : chipEl}
              {headerSlots?.menus ? null : menusEl}
            </div>
          )}
          <div className="ua-title">
            {collapsed ? (
              <button type="button" ref={showSideRef} className="gs-btn ua-show-side" aria-expanded="false" aria-controls="ua-side" onClick={() => setSideCollapsed(false)}>
                <span className="ua-flip" aria-hidden="true">
                  <IconCollapse size={16} />
                </span>
                <span>Mostrar panel</span>
              </button>
            ) : null}
            <h2>{viewTitle}</h2>
            <span className="ua-spacer ua-doc-label" data-testid="doc-label" title={docLabel}>
              {docLabel}
            </span>
            {collapsed ? (
              <CollapsedActions check={checkProps} busy={false} onCancel={noop} engineFailed={false} onRestartEngine={noop} />
            ) : null}
            {narrowBar ? (
              <div className="ua-edit" role="group" aria-label="Edición">
                <DropdownMenu label={editMenuLabel()}>{undoRedo}</DropdownMenu>
              </div>
            ) : (
              <div className="ua-edit" role="group" aria-label="Edición">
                <button type="button" className="gs-icon-btn" onClick={() => store.undo()} disabled={!storeCanUndo(state)} title="Ctrl+Z" aria-label="Deshacer" aria-keyshortcuts="Control+Z">
                  <IconUndo size={18} />
                </button>
                <button type="button" className="gs-icon-btn" onClick={() => store.redo()} disabled={!canRedo(state)} title="Ctrl+Mayús+Z o Ctrl+Y" aria-label="Rehacer" aria-keyshortcuts="Control+Y">
                  <IconRedo size={18} />
                </button>
              </div>
            )}
          </div>
          {collapsed && hintText !== null ? <ExportHint text={hintText} /> : null}
          <ViewTabs view={activeView} onChange={setPickedView} views={views} />
        </div>

        {/* Todas las vistas quedan montadas: al cambiar de vista se conservan el resultado, el caso elegido y el informe. */}
        <div className="ua-panels">
          {views.map((v) => (
            <div key={v.id} id={v.panelId} className={`ua-view ua-view-${v.id}`} role="tabpanel" aria-labelledby={v.tabId} hidden={activeView !== v.id}>
              {viewBody(v.id)}
            </div>
          ))}
        </div>
      </main>

      <footer className="ua-status">
        <p className="ua-status-file" data-testid="file-status">
          <strong>{fileTitle}</strong> {fileStatusText({ dirty: dirtyAll, drafts: draftCount, busy: run.kind === 'running' })}
        </p>
        <p className="ua-status-item" data-testid="engine-status">
          {engineText}
        </p>
        <span className="ua-spacer" />
      </footer>

      {globalOpen && run.kind === 'ok' ? (
        <Suspense fallback={null}>
          <WallToSlopeDialog
            text={run.text}
            report={run.report}
            onCancel={() => setGlobalOpen(false)}
            onCreate={(seed) => switchToSlope({ fromWall: seed, wallText: run.text })}
            onGoToField={(path) => {
              setGlobalOpen(false);
              goToField(path);
            }}
          />
        </Suspense>
      ) : null}
      <input
        ref={fileInput}
        type="file"
        accept=".json,.ogw.json,application/json"
        hidden
        data-testid="file-open"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void openFile(file);
        }}
      />
    </div>
  );
}
