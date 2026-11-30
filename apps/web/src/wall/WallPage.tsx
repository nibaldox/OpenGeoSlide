// Página «Diseño de muros» (`?herramienta=muros`, MB-E1). Mínima a propósito: un ejemplo o un documento .ogw.json,
// «Calcular» (el motor WASM corre en el hilo principal, MB-E14) y el resultado: cargas, diseño, avisos y errores.
// Sin el módulo WASM generado, lo dice y no muestra ningún informe inventado.

import { useEffect, useRef, useState } from 'react';
import './wall.css';
import { EngineError, EngineFatalError } from '../engine/engine';
import { BrandMark } from '../ui/BrandMark';
import { ThemeToggle } from '../ui/ThemeToggle';
import { WALL_EXAMPLES } from './examples';
import {
  designRows,
  feasibilityText,
  loadRows,
  parseWallError,
  type DesignRow,
  type ValueRow,
  type WallErrorView,
  type WallReport,
} from './format';
import { wallEngine } from './wasm';

type Outcome =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok'; report: WallReport }
  | { kind: 'error'; fatal: boolean; view: WallErrorView };

type EngineState = { kind: 'checking' } | { kind: 'ready'; version: string } | { kind: 'unavailable'; message: string };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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

/** Símbolo con subíndice: lo que va después de «_» se escribe como <sub> (p. ej. T_H1, M_máx, FS_D). */
function Sym({ text }: { text: string }) {
  const at = text.indexOf('_');
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <sub>{text.slice(at + 1)}</sub>
    </>
  );
}

function LoadsTable({ rows }: { rows: ValueRow[] }) {
  return (
    <table className="wall-table">
      <caption>Cargas por metro de muro</caption>
      <thead>
        <tr>
          <th scope="col">Símbolo</th>
          <th scope="col">Magnitud</th>
          <th scope="col">Valor</th>
          <th scope="col">Unidad</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.symbol}>
            <td>
              <Sym text={row.symbol} />
            </td>
            <td>{row.label}</td>
            <td className="num">{row.value}</td>
            <td className="wall-unit">{row.unit}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DesignTable({ rows }: { rows: DesignRow[] }) {
  return (
    <table className="wall-table">
      <caption>Diseño del documento</caption>
      <thead>
        <tr>
          <th scope="col">Magnitud</th>
          <th scope="col">Unidad</th>
          <th scope="col">Fila 1</th>
          <th scope="col">Fila 2</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.symbol}>
            <td>
              {row.label} <span className="wall-sym">(<Sym text={row.symbol} />)</span>
            </td>
            <td className="wall-unit">{row.unit}</td>
            {row.values.length === 1 ? (
              <td className="num" colSpan={2}>
                {row.values[0]}
              </td>
            ) : (
              row.values.map((value, index) => (
                <td key={index} className="num">
                  {value}
                </td>
              ))
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ResultView({ outcome }: { outcome: Outcome }) {
  if (outcome.kind === 'idle') {
    return <p className="wall-meta">Elija un ejemplo o pegue un documento y pulse «Calcular».</p>;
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

  const report = outcome.report;
  return (
    <div className="wall-result">
      <div className="wall-status">
        <span className="gs-chip" data-tone={report.design.feasible ? 'ok' : 'nok'}>
          {feasibilityText(report.design)}
        </span>
        <span className="wall-meta">
          {report.engine} · documento {report.document_version}
        </span>
      </div>
      {report.warnings.length > 0 ? (
        <ul className="wall-warnings" aria-label="Avisos">
          {report.warnings.map((warning, index) => (
            <li key={index}>
              {warning.path ? (
                <>
                  <code>{warning.path}</code>{' '}
                </>
              ) : null}
              {warning.message}
            </li>
          ))}
        </ul>
      ) : null}
      <LoadsTable rows={loadRows(report)} />
      <DesignTable rows={designRows(report.design)} />
    </div>
  );
}

export default function WallPage() {
  const [exampleFile, setExampleFile] = useState(WALL_EXAMPLES[0].file);
  const [text, setText] = useState(WALL_EXAMPLES[0].text);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const [engine, setEngine] = useState<EngineState>({ kind: 'checking' });
  // Cada cálculo lleva un número; cambiar el documento lo invalida, así que un resultado tardío no se muestra.
  const runId = useRef(0);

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

  const example = WALL_EXAMPLES.find((entry) => entry.file === exampleFile) ?? WALL_EXAMPLES[0];

  function changeText(next: string) {
    runId.current += 1;
    setText(next);
    setOutcome({ kind: 'idle' });
  }

  function chooseExample(file: string) {
    const chosen = WALL_EXAMPLES.find((entry) => entry.file === file);
    if (!chosen) return;
    setExampleFile(file);
    changeText(chosen.text);
  }

  async function calculate() {
    const id = runId.current + 1;
    runId.current = id;
    setOutcome({ kind: 'running' });
    try {
      const report = JSON.parse(await wallEngine.design(text)) as WallReport;
      if (runId.current === id) setOutcome({ kind: 'ok', report });
    } catch (error) {
      if (runId.current === id) setOutcome(failureOf(error));
    }
  }

  return (
    <div className="wall-page" lang="es">
      <header className="app-header ua-header wall-header">
        <div className="app-brand ua-brand">
          <BrandMark />
          <div className="ua-brand-text">
            <h1>Diseño de muros</h1>
            <p className="app-sub">Muro berlinés con anclajes · ogs-wall</p>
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
          <div className="wall-field">
            <label htmlFor="wall-example">Ejemplo</label>
            <select id="wall-example" value={exampleFile} onChange={(event) => chooseExample(event.target.value)}>
              {WALL_EXAMPLES.map((entry) => (
                <option key={entry.file} value={entry.file}>
                  {entry.title}
                </option>
              ))}
            </select>
            <p className="wall-meta">Fuente: {example.source}</p>
          </div>
          <div className="wall-field">
            <label htmlFor="wall-doc">Documento .ogw.json</label>
            <textarea
              id="wall-doc"
              className="wall-doc"
              spellCheck={false}
              value={text}
              onChange={(event) => changeText(event.target.value)}
            />
          </div>
          <div className="wall-actions">
            <button type="button" className="gs-btn-primary" onClick={() => void calculate()} disabled={outcome.kind === 'running'}>
              Calcular
            </button>
            {engine.kind === 'ready' ? <span className="wall-meta">Motor ogs-wall {engine.version}</span> : null}
          </div>
        </section>

        <section className="wall-panel gs-card" aria-labelledby="wall-result-title" aria-live="polite">
          <h2 id="wall-result-title">Resultado</h2>
          <ResultView outcome={outcome} />
        </section>
      </main>
    </div>
  );
}
