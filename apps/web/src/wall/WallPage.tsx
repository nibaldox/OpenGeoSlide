// Página «Diseño de muros» (`?herramienta=muros`, MB-E1). Parte 1 completa (MB-WB): formulario y JSON sincronizados,
// abrir y guardar .ogw.json, «Calcular» (motor WASM en el hilo principal, MB-E14), resultados por pregunta, CSV.
// Toda la lógica vive en form.ts, io.ts y results.ts (puros, con prueba); aquí solo se conectan y se pintan.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// Las mismas hojas globales que App.tsx (sin shell.css, que no aplica a esta página). Antes llegaban en el chunk de entrada
// porque App estaba ahí; con la carga diferida del editor la página de muros las pide por su cuenta (MB-F0C).
import '../App.css';
import '../ui/targets.css';
import './wall.css';
import { EngineError, EngineFatalError } from '../engine/engine';
import { isEditableTag, runCheckShortcut, shortcutFor } from '../editor/app/shortcuts';
import { BrandMark } from '../ui/BrandMark';
import { ConfirmHost, useConfirm } from '../ui/ConfirmDialog';
import { ThemeToggle } from '../ui/ThemeToggle';
import { WALL_EXAMPLE_GROUPS, WALL_EXAMPLES } from './examples';
import { draftMessage, withDraft, type DraftMap } from './drafts';
import { WALL_DISCARD_CONFIRM } from './confirm';
import { clearWallDraft, createWallDraftSaver, loadWallDraft, MEMORY_DRAFT_NOTE, resolveWallStorage, type WallDraft, type WallDraftStorage } from './draft';
import { parseWallError, type WallErrorView } from './format';
import { parseDocumentText, setAt, type Doc } from './form';
import { KIND_TITLES, skeletonOf, validateDocument } from './form02';
import { alternativesFileName, openWallText, reportFileName, serializeReport, serializeWall, wallFileName } from './io';
import { Results } from './Results';
import { Results02 } from './Results02';
import { WallForm } from './WallForm';
import { WallForm02 } from './WallForm02';
import { isWallReport, WALL_KINDS, wallKind, type WallAnyReport, type WallKind } from './types';
import { wallEngine } from './wasm';

type Outcome =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok'; report: WallAnyReport; text: string }
  | { kind: 'error'; fatal: boolean; view: WallErrorView };


type EngineState = { kind: 'checking' } | { kind: 'ready'; version: string } | { kind: 'unavailable'; message: string };
type Tab = 'form' | 'json';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Lo que se lee al abrir la página: el almacenamiento, un borrador que ofrecer (si difiere del ejemplo inicial) y su aviso. */
interface WallBoot {
  storage: WallDraftStorage;
  persistent: boolean;
  offer: WallDraft | null;
  notice: string | null;
}

/** Lectura sin efectos (StrictMode puede llamarla dos veces): el borrador se borra después, al quedar sin cambios. */
function bootDraft(): WallBoot {
  const { storage, persistent } = resolveWallStorage();
  const loaded = loadWallDraft(storage);
  const initial = serializeWall(docOf(WALL_EXAMPLES[0].text));
  const offer = loaded.draft !== null && serializeWall(loaded.draft.doc) !== initial ? loaded.draft : null;
  return { storage, persistent, offer, notice: loaded.notice };
}

function whenOf(savedAt: string): string {
  return new Date(savedAt).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' });
}

/** Primera letra en mayúscula, para una frase que empieza el texto del motor en minúscula. */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Convierte un fallo del motor en el estado de error de la página. Un trap (fatal) se avisa aparte. */
function failureOf(error: unknown): Outcome {
  if (error instanceof EngineFatalError) return { kind: 'error', fatal: true, view: { kind: 'text', message: error.message } };
  if (error instanceof EngineError) return { kind: 'error', fatal: false, view: parseWallError(error.message) };
  return { kind: 'error', fatal: false, view: { kind: 'text', message: messageOf(error) } };
}

/** Documento de un texto de ejemplo (los ejemplos son JSON objeto; si no lo fuera, un documento vacío). */
function docOf(text: string): Doc {
  const parsed = parseDocumentText(text);
  return parsed.ok ? parsed.doc : {};
}

/** Descarga un texto como archivo (un enlace temporal, liberado al terminar). */
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function ResultView({
  outcome,
  stale,
  exportBlocked,
  onCsv,
  onReport,
}: {
  outcome: Outcome;
  stale: boolean;
  exportBlocked: boolean;
  onCsv: () => void;
  onReport: () => void;
}) {
  if (outcome.kind === 'idle') {
    return <p className="wall-meta">Elija un ejemplo, abra un documento o edite el formulario, y pulse «Calcular».</p>;
  }
  if (outcome.kind === 'running') {
    return (
      <p className="wall-meta" role="status">
        Calculando…
      </p>
    );
  }
  if (outcome.kind === 'error') {
    const { fatal, view } = outcome;
    return (
      <div className="wall-error" role="alert">
        {fatal ? (
          <>
            <strong>El motor de muros falló.</strong> {view.message}. La siguiente vez que pulse «Calcular» se vuelve a cargar; si
            vuelve a pasar, recargue la página.
          </>
        ) : view.kind === 'document' ? (
          <>
            <strong>El documento no es válido.</strong>{' '}
            {view.path ? (
              <>
                Ruta <code>{view.path}</code>: {view.message}
              </>
            ) : (
              capitalize(view.message)
            )}
          </>
        ) : (
          view.message
        )}
      </div>
    );
  }
  return (
    <>
      <div className="wall-status">
        {isWallReport(outcome.report) ? (
          <span className="gs-chip" data-tone={outcome.report.design.feasible ? 'ok' : 'nok'}>
            {outcome.report.design.feasible ? 'Diseño del documento: viable' : 'Diseño del documento: no viable'}
          </span>
        ) : null}
        <span className="wall-meta">
          {outcome.report.engine} · documento {outcome.report.document_version}
        </span>
        {stale ? (
          <span className="gs-chip" data-tone="warn">
            Documento cambiado: pulse «Calcular»
          </span>
        ) : null}
        <button type="button" className="gs-btn" onClick={onCsv} disabled={exportBlocked || stale}>
          Exportar CSV
        </button>
        <button type="button" className="gs-btn" onClick={onReport} disabled={exportBlocked || stale}>
          Exportar informe (JSON)
        </button>
        {stale ? <span className="wall-meta">Recalcula para exportar</span> : null}
      </div>
      {isWallReport(outcome.report) ? (
        <Results key={outcome.text} report={outcome.report} doc={JSON.parse(outcome.text) as Doc} />
      ) : (
        <Results02 key={outcome.text} report={outcome.report} doc={JSON.parse(outcome.text) as Doc} />
      )}
    </>
  );
}


export default function WallPage() {
  const [exampleFile, setExampleFile] = useState(WALL_EXAMPLES[0].file);
  const [doc, setDoc] = useState<Doc>(() => docOf(WALL_EXAMPLES[0].text));
  const [jsonText, setJsonText] = useState(WALL_EXAMPLES[0].text);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('form');
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const [engine, setEngine] = useState<EngineState>({ kind: 'checking' });
  // Borrador (U-02): lo que se lee al abrir (almacenamiento, oferta y aviso), el fallo del último autoguardado.
  const [boot] = useState(bootDraft);
  const [offer, setOffer] = useState<WallDraft | null>(boot.offer);
  const [draftFailure, setDraftFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(boot.notice);

  // Borradores inválidos de los campos (MB-E16 punto 8): mientras haya alguno, no se calcula, guarda ni exporta.
  const [drafts, setDrafts] = useState<DraftMap>({});
  // Cambia al elegir un ejemplo, un tipo o abrir un archivo: el formulario se monta de nuevo (sus borradores se van).
  const [epoch, setEpoch] = useState(0);
  // Texto del último documento abierto, cargado de ejemplo o guardado: lo que se compara para saber si hay cambios sin guardar.
  const [baseline, setBaseline] = useState(() => serializeWall(docOf(WALL_EXAMPLES[0].text)));
  const confirm = useConfirm();
  // Cada cálculo lleva un número: un resultado tardío de un documento anterior no se muestra.
  const runId = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const reportDraft = useCallback((key: string, label: string, text: string | null) => setDrafts((prev) => withDraft(prev, key, label, text)), []);
  const draftIssues = Object.values(drafts);
  const draftBlock = draftIssues.length > 0;
  const draftNote = draftMessage(draftIssues);

  // El editor fija `html, body { overflow: hidden }` en escritorio (shell.css); esta página sí hace scroll de documento.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('ogs-wall-tool');
    return () => root.classList.remove('ogs-wall-tool');
  }, []);

  useEffect(() => {
    let current = true;
    wallEngine.version().then(
      (version) => {
        if (current) setEngine({ kind: 'ready', version });
      },
      (error: unknown) => {
        if (current) setEngine({ kind: 'unavailable', message: messageOf(error) });
      },
    );
    return () => {
      current = false;
    };
  }, []);

  const issues = useMemo(() => validateDocument(doc), [doc]);
  const currentText = useMemo(() => serializeWall(doc), [doc]);
  const kind: WallKind | null = wallKind(doc);

  /** Un cambio en el documento: el JSON se reescribe; un resultado anterior queda marcado como viejo. */
  function changed(next: Doc) {
    setDoc(next);
    setJsonText(serializeWall(next));
    setJsonError(null);
    setNotice(null);
  }

  function setField(path: string, value: unknown) {
    changed(setAt(doc, path, value));
  }

  function editJson(text: string) {
    setJsonText(text);
    const parsed = parseDocumentText(text);
    if (parsed.ok) {
      setDoc(parsed.doc);
      setJsonError(null);
    } else {
      setJsonError(parsed.message);
    }
    setNotice(null);
  }

  /** Hay cambios sin guardar: el texto difiere del último abierto, cargado de ejemplo o guardado, o hay JSON sin válido. */
  const dirty = currentText !== baseline || jsonError !== null;

  // Autoguardado del borrador (U-02): mientras se ofrece uno no se pisa; sin cambios sin guardar no hay borrador.
  const saver = useMemo(
    () => createWallDraftSaver({ storage: boot.storage, onResult: (r) => setDraftFailure(r.ok ? null : r.message) }),
    [boot.storage],
  );
  useEffect(() => {
    if (offer !== null) return;
    if (!dirty) {
      saver.cancel();
      clearWallDraft(boot.storage);
      return;
    }
    saver.schedule(doc, wallFileName(doc));
  }, [offer, dirty, doc, saver, boot.storage]);

  // Al ocultar o cerrar la página, lo pendiente se guarda ya (como el editor).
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

  // Guardia de salida (como la del editor): avisa solo si el trabajo se perdería, es decir, sin almacenamiento que sobreviva.
  const leaveWarning = dirty && (!boot.persistent || draftFailure !== null);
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

  /** Pregunta antes de reemplazar un documento con cambios sin guardar (el mismo diálogo del editor). `true` si se puede seguir. */
  async function discardOk(): Promise<boolean> {
    return dirty ? confirm(WALL_DISCARD_CONFIRM) : true;
  }

  /** Un documento cargado (ejemplo, tipo, abrir): reemplaza el formulario y el JSON, y es la nueva referencia de «sin cambios». */
  function replaceDocument(next: Doc, loadedText: string) {
    runId.current += 1;
    setOutcome({ kind: 'idle' });
    setDrafts({});
    setEpoch((e) => e + 1);
    setBaseline(loadedText);
    changed(next);
  }

  async function chooseExample(file: string) {
    const chosen = WALL_EXAMPLES.find((entry) => entry.file === file);
    if (!chosen) return;
    const parsed = parseDocumentText(chosen.text);
    if (!parsed.ok) return;
    if (!(await discardOk())) return;
    setExampleFile(file);
    replaceDocument(parsed.doc, serializeWall(parsed.doc));
  }

  /** Un documento nuevo del tipo elegido. Se conservan `meta` (identificador y título); el resto queda por escribir. */
  async function chooseKind(next: WallKind) {
    if (next === kind) return;
    if (!(await discardOk())) return;
    setExampleFile('');
    runId.current += 1;
    setOutcome({ kind: 'idle' });
    setDrafts({});
    setEpoch((e) => e + 1);
    changed(skeletonOf(next, doc));
    setNotice(`Documento nuevo de tipo «${KIND_TITLES[next]}». Se conservan el identificador y el título.`);
  }

  async function openFile(file: File) {
    const opened = openWallText(await file.text());
    if (!opened.ok) {
      setNotice(`No se pudo abrir «${file.name}»: ${opened.message}.`);
      return;
    }
    if (!(await discardOk())) return;
    replaceDocument(opened.doc, serializeWall(opened.doc));
    setNotice(`Documento abierto: ${file.name}.`);
  }

  function save() {
    if (draftBlock) return;
    if (jsonError) {
      setNotice(`Corrija el JSON antes de guardar: ${jsonError}.`);
      return;
    }
    const text = serializeWall(doc);
    download(wallFileName(doc), text, 'application/json');
    setBaseline(text);
    setNotice(`Guardado: ${wallFileName(doc)}.`);
  }

  /** «Recuperar el borrador»: el documento guardado pasa al formulario. Cuenta como cambio sin guardar (la referencia sigue siendo el ejemplo). */
  function recoverDraft() {
    if (offer === null) return;
    const recovered = offer;
    setOffer(null);
    setExampleFile('');
    runId.current += 1;
    setOutcome({ kind: 'idle' });
    setDrafts({});
    setEpoch((e) => e + 1);
    changed(recovered.doc);
    setNotice(`Borrador recuperado de «${recovered.fileName}». Guárdelo con «Guardar» para conservarlo en un archivo.`);
  }

  function discardDraft() {
    clearWallDraft(boot.storage);
    setOffer(null);
  }

  async function calculate() {
    if (draftBlock) return;
    const id = runId.current + 1;
    runId.current = id;
    if (jsonError) {
      setOutcome({ kind: 'error', fatal: false, view: { kind: 'text', message: `${capitalize(jsonError)}. Corrija el JSON y pulse «Calcular».` } });
      return;
    }
    const text = serializeWall(doc);
    setOutcome({ kind: 'running' });
    try {
      const report = JSON.parse(await wallEngine.design(text)) as WallAnyReport;
      if (runId.current === id) setOutcome({ kind: 'ok', report, text });
    } catch (error) {
      if (runId.current === id) setOutcome(failureOf(error));
    }
  }

  async function exportCsv() {
    if (draftBlock || stale) return;
    if (jsonError) {
      setNotice(`Corrija el JSON antes de exportar: ${jsonError}.`);
      return;
    }
    try {
      const csv = await wallEngine.alternativesCsv(serializeWall(doc));
      download(alternativesFileName(doc), csv, 'text/csv;charset=utf-8');
      setNotice(`CSV exportado: ${alternativesFileName(doc)}.`);
    } catch (error) {
      setNotice(`No se pudo exportar el CSV: ${messageOf(error)}`);
    }
  }

  /** `{ document, report }`: el documento con el que se calculó el informe mostrado, y el informe (MB-E16 punto 14). */
  function exportReport() {
    if (draftBlock || stale || outcome.kind !== 'ok') return;
    const calculated = JSON.parse(outcome.text) as Doc;
    const name = reportFileName(calculated);
    download(name, serializeReport(calculated, outcome.report), 'application/json');
    setNotice(`Informe exportado: ${name}.`);
  }

  const stale = outcome.kind === 'ok' && outcome.text !== currentText;
  const canCalculate = outcome.kind !== 'running' && !draftBlock;

  // Atajos del editor (U-19): Ctrl+Intro calcula, Ctrl+S guarda y Ctrl+O abre, también con el foco en un campo.
  // Se leen por referencia para que el listener (que se monta una vez) use siempre la versión de este render.
  const shortcutActions = useRef({ check: (): void => undefined, save: (): void => undefined, open: (): void => undefined });
  shortcutActions.current = {
    check: () => {
      if (canCalculate) void calculate();
    },
    save,
    open: () => fileInput.current?.click(),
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="wall-page" lang="es">
      <header className="app-header ua-header wall-header">
        <div className="app-brand ua-brand">
          <BrandMark />
          <div className="ua-brand-text">
            <h1>Diseño de muros</h1>
            <p className="app-sub">{kind === null ? 'Tipo no admitido' : KIND_TITLES[kind]} · ogs-wall</p>
          </div>
        </div>
        <div className="ua-header-actions">
          <a className="gs-btn" href="./">
            Volver al editor
          </a>
          <ThemeToggle />
        </div>
      </header>

      {engine.kind === 'unavailable' ? (
        <p className="wall-notice" role="status">
          {engine.message}
        </p>
      ) : null}

      <main id="main-content" className="wall-main">
        <section className="wall-panel gs-card" aria-labelledby="wall-input-title">
          <h2 id="wall-input-title">Documento</h2>
          {offer !== null ? (
            <div className="wall-draft" role="status">
              <p className="wall-meta">
                Hay un borrador guardado de «{offer.fileName}», del {whenOf(offer.savedAt)}. Puede recuperarlo o descartarlo.
              </p>
              <div className="wall-actions">
                <button type="button" className="gs-btn-primary" onClick={recoverDraft}>
                  Recuperar el borrador
                </button>
                <button type="button" className="gs-btn" onClick={discardDraft}>
                  Descartarlo
                </button>
              </div>
            </div>
          ) : null}
          <div className="wall-toolbar">
            <div className="wall-field">
              <label htmlFor="wall-kind">Tipo de muro</label>
              <select id="wall-kind" value={kind ?? ''} onChange={(event) => void chooseKind(event.target.value as WallKind)}>
                {kind === null ? (
                  <option value="" disabled>
                    Tipo no admitido
                  </option>
                ) : null}
                {WALL_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_TITLES[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="wall-field">
              <label htmlFor="wall-example">Ejemplo</label>
              <select id="wall-example" value={exampleFile} onChange={(event) => void chooseExample(event.target.value)}>
                {exampleFile === '' ? (
                  <option value="" disabled>
                    Documento nuevo o editado
                  </option>
                ) : null}
                {WALL_EXAMPLE_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.examples.map((entry) => (
                      <option key={entry.file} value={entry.file}>
                        {entry.title}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <div className="wall-actions">
              <button type="button" className="gs-btn" onClick={() => fileInput.current?.click()} title="Ctrl+O" aria-keyshortcuts="Control+O">
                Abrir…
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".json,.ogw.json,application/json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void openFile(file);
                }}
              />
              <button type="button" className="gs-btn" onClick={save} disabled={draftBlock} title="Ctrl+S" aria-keyshortcuts="Control+S">
                Guardar
              </button>
              <button
                type="button"
                className="gs-btn-primary gs-btn-lg"
                title="Ctrl+Intro"
                aria-keyshortcuts="Control+Enter"
                onClick={() => void calculate()}
                disabled={!canCalculate}
              >
                Calcular
              </button>
              {engine.kind === 'ready' ? <span className="wall-meta">Motor ogs-wall {engine.version}</span> : null}
            </div>
          </div>
          {notice ? (
            <p className="wall-meta" role="status">
              {notice}
            </p>
          ) : null}
          {storageNote ? (
            <p className="wall-meta" role="status">
              {storageNote}
            </p>
          ) : null}
          {draftNote ? (
            <p className="wall-issue" role="alert">
              {draftNote}
            </p>
          ) : null}

          <div className="wall-tabs" role="tablist" aria-label="Vista del documento">
            <button
              type="button"
              role="tab"
              id="wall-tab-form"
              aria-selected={tab === 'form'}
              aria-controls="wall-panel-form"
              className="wall-tab"
              onClick={() => setTab('form')}
            >
              Formulario
            </button>
            <button
              type="button"
              role="tab"
              id="wall-tab-json"
              aria-selected={tab === 'json'}
              aria-controls="wall-panel-json"
              className="wall-tab"
              onClick={() => setTab('json')}
            >
              JSON
            </button>
          </div>

          {/* Los dos paneles siguen montados: un borrador a medio escribir sobrevive al cambio de pestaña. */}
          <div role="tabpanel" id="wall-panel-form" aria-labelledby="wall-tab-form" hidden={tab !== 'form'}>
            {kind === null || kind === 'soldier_pile_lagging' ? (
              <WallForm key={epoch} ctx={{ doc, issues, onSet: setField, onDraft: reportDraft }} />
            ) : (
              <WallForm02 key={epoch} ctx={{ doc, issues, onSet: setField, onDraft: reportDraft }} onReplace={changed} kind={kind} />
            )}
          </div>

          <div role="tabpanel" id="wall-panel-json" aria-labelledby="wall-tab-json" className="wall-json" hidden={tab !== 'json'}>
            <label htmlFor="wall-doc">Documento .ogw.json (se sincroniza con el formulario)</label>
            <textarea
              id="wall-doc"
              className="wall-doc"
              spellCheck={false}
              value={jsonText}
              aria-invalid={jsonError !== null || undefined}
              onChange={(event) => editJson(event.target.value)}
            />
            {jsonError ? (
              <p className="wall-issue" role="alert">
                {capitalize(jsonError)}. El formulario conserva el último documento válido.
              </p>
            ) : null}
          </div>
        </section>

        <section className="wall-panel gs-card" aria-labelledby="wall-result-title" aria-live="polite">
          <h2 id="wall-result-title">Resultado</h2>
          <ResultView
            outcome={outcome}
            stale={stale}
            exportBlocked={draftBlock}
            onCsv={() => void exportCsv()}
            onReport={exportReport}
          />
        </section>
      </main>
      <ConfirmHost />
    </div>
  );
}
