// «Casos de verificación» con el filtro en «Muros» (MB-E28 punto 2): el selector de casos de muro, el resumen del caso, «Calcular
// caso» con el motor de muros y la tabla «Verificación» frente a lo publicado, con «Magnitudes publicadas que no se comparan» debajo. Este
// módulo y el motor (`engine.ts`) se cargan con import() al elegir «Muros»; no importa `wall/WallApp.tsx` ni `ui/ResultsTable.tsx`.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadWallCases } from './catalog';
import { designDocument, loadWallEngine } from './engine';
import { evaluateCase } from './evaluate';
import { formatCalculated, formatCheckPercent, formatDifference, formatPublished } from './format';
import { Sub, plain } from './Sub';
import { summarizeDocument } from './summary';
import type { WallCheckOutcome } from './types';
import './wallCases.css';

type EngineState = { kind: 'loading' } | { kind: 'ready'; version: string } | { kind: 'error'; message: string };

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Rótulo con su unidad, en una sola celda: «p_e (kPa)». */
function Quantity({ label, unit }: { label: string; unit: string }) {
  return (
    <>
      <Sub text={label} />
      {unit ? <span className="muted wc-unit"> ({unit})</span> : null}
    </>
  );
}

export default function WallCasesView({ filter }: { filter: ReactNode }) {
  const entries = useMemo(() => loadWallCases(), []);
  const [caseKey, setCaseKey] = useState('');
  const [engine, setEngine] = useState<EngineState>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<WallCheckOutcome[]>([]);
  const request = useRef(0);

  // El motor se pide al abrir «Muros»: el WASM llega aquí y no antes.
  useEffect(() => {
    let alive = true;
    loadWallEngine()
      .then((e) => ({ kind: 'ready', version: e.version() }) as const)
      .catch((err: unknown) => ({ kind: 'error', message: messageOf(err) }) as const)
      .then((state) => {
        if (alive) setEngine(state);
      });
    return () => {
      alive = false;
    };
  }, []);

  const current = entries.find((e) => e.key === caseKey) ?? entries[0];
  const summary = useMemo(() => (current?.documentText ? summarizeDocument(current.documentText) : null), [current]);

  function selectCase(key: string) {
    request.current += 1;
    setCaseKey(key);
    setRows([]);
    setError(null);
    setBusy(false);
  }

  async function calcular() {
    if (!current || engine.kind !== 'ready') return;
    if (current.documentText === null) {
      setError(`El documento del caso (${current.wallCase.document}) no está entre los ejemplos de la web.`);
      return;
    }
    const id = (request.current += 1);
    setBusy(true);
    setError(null);
    setRows([]);
    try {
      const report = await designDocument(current.documentText);
      if (id !== request.current) return;
      setRows(evaluateCase(current.wallCase, report));
    } catch (err) {
      if (id === request.current) setError(messageOf(err));
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  const passed = rows.filter((r) => r.ok).length;
  const engineText =
    engine.kind === 'ready' ? `Motor de muros listo (versión ${engine.version}).` : engine.kind === 'loading' ? 'Cargando el motor de muros…' : 'Motor de muros no disponible.';

  if (!current) {
    return (
      <div className="layout">
        <aside className="sidebar">
          <section className="panel" aria-labelledby="wc-controls-title">
            <h2 id="wc-controls-title">Análisis</h2>
            {filter}
          </section>
        </aside>
        <div className="content">
          <p className="muted">No hay casos de muro en esta compilación.</p>
        </div>
      </div>
    );
  }
  const c = current.wallCase;

  return (
    <div className="layout" data-testid="wall-cases-view">
      <aside className="sidebar">
        <section className="panel" aria-labelledby="wc-controls-title">
          <h2 id="wc-controls-title">Análisis</h2>
          {filter}
          <label className="field">
            Caso
            <select value={current.key} disabled={busy} onChange={(e) => selectCase(e.target.value)} data-testid="wall-case-select">
              {entries.map((e) => (
                <option key={e.key} value={e.key}>
                  {plain(e.wallCase.title)}
                </option>
              ))}
            </select>
          </label>
          {/* El selector nativo corta el título largo: se repite completo debajo, partido en líneas (MB-E30.2). */}
          <p className="small wc-selected-title" data-testid="wall-case-title">
            <Sub text={c.title} />
          </p>
          <p className="muted small">{summary ? `${summary.type} · ${c.checks.length} magnitudes publicadas` : `${c.checks.length} magnitudes publicadas`}</p>
          <div className="ep-actions">
            <button type="button" className="primary" onClick={calcular} disabled={busy || engine.kind !== 'ready'} data-testid="wall-cases-run">
              {busy ? 'Calculando…' : 'Calcular caso'}
            </button>
          </div>
          <p className={engine.kind === 'error' ? 'small ea-caption-unconverged' : 'muted small'} role="status" data-testid="wall-cases-engine">
            {engineText}
          </p>
        </section>
      </aside>

      <div className="content">
        {error && (
          <div className="banner banner-error" role="alert">
            {error}
          </div>
        )}

        <section className="panel" aria-labelledby="wc-case-title">
          <h2 id="wc-case-title">Caso de muro</h2>
          <dl className="wc-data">
            <dt>Tipo de muro</dt>
            <dd data-testid="wall-case-type">{summary?.type ?? '—'}</dd>
            <dt>Fuente</dt>
            <dd data-testid="wall-case-source">
              <Sub text={c.source} />
              <span className="muted small wc-block">
                <Sub text={c.source_note} />
              </span>
            </dd>
            <dt>Datos</dt>
            <dd>
              {summary && summary.lines.length > 0 ? (
                <ul className="wc-list">
                  {summary.lines.map((line) => (
                    <li key={line}>
                      <Sub text={line} />
                    </li>
                  ))}
                </ul>
              ) : (
                '—'
              )}
              <span className="muted small wc-block">
                Documento: <code>{c.document.slice(c.document.lastIndexOf('/') + 1)}</code> (el mismo ejemplo de la herramienta de muros).
              </span>
            </dd>
          </dl>
        </section>

        {rows.length > 0 && (
          <section className="panel" aria-labelledby="wc-checks-title">
            <h2 id="wc-checks-title">Verificación</h2>
            <p className="small muted">
              Comparación con el valor publicado. Criterio: |calculado − publicado| / publicado ≤ tolerancia. La tolerancia es de verificación (la fija el oráculo
              del repositorio), no la de la fuente.
            </p>
            <p className="small" role="status" data-testid="wall-cases-summary">
              {passed} de {rows.length} magnitudes cumplen.
            </p>
            <div className="table-scroll" role="region" aria-label="Tabla de comprobación frente a los valores publicados" tabIndex={0}>
              <table className="checks" data-testid="wall-cases-table">
                <caption className="visually-hidden">Comprobación de un caso de muro frente a los valores publicados</caption>
                <thead>
                  <tr>
                    <th scope="col">Magnitud</th>
                    <th scope="col">Publicado</th>
                    <th scope="col">Calculado</th>
                    <th scope="col">Diferencia (%)</th>
                    <th scope="col">Tolerancia (%)</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Fuente</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.check.id} data-testid="wall-cases-row" data-ok={row.ok ? 'true' : 'false'}>
                      <th scope="row" className="wc-quantity">
                        <Quantity label={row.check.label} unit={row.check.unit} />
                      </th>
                      <td className="num">{formatPublished(row.check.published)}</td>
                      <td className="num">{formatCalculated(row.calculated)}</td>
                      <td className="num">{formatDifference(row.diffRel)}</td>
                      <td className="num">{formatCheckPercent(row.check.tolerance * 100)}</td>
                      <td>
                        <span className={row.ok ? 'badge badge-ok' : 'badge badge-fail'}>{row.ok ? 'Cumple' : 'No cumple'}</span>
                        {row.message ? <div className="muted small">{row.message}</div> : null}
                      </td>
                      <td>
                        <Sub text={row.check.published_by} />
                        {row.check.note ? (
                          <div className="muted small">
                            <Sub text={row.check.note} />
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="panel" aria-labelledby="wc-excluded-title" data-testid="wall-cases-excluded">
          <h2 id="wc-excluded-title">Magnitudes publicadas que no se comparan</h2>
          {c.excluded_note ? (
            <p className="small muted" data-testid="wall-cases-excluded-note">
              <Sub text={c.excluded_note} />
            </p>
          ) : null}
          {c.excluded.length === 0 ? (
            <p className="small muted">Este caso compara todas las magnitudes que publica su fuente.</p>
          ) : (
            <div className="table-scroll" role="region" aria-label="Magnitudes publicadas que no se comparan del caso" tabIndex={0}>
              <table className="checks">
                <caption className="visually-hidden">Magnitudes de la fuente que este caso no compara, con el motivo</caption>
                <thead>
                  <tr>
                    <th scope="col">Magnitud</th>
                    <th scope="col">Valor de la fuente</th>
                    <th scope="col">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {c.excluded.map((e) => (
                    <tr key={e.id}>
                      <th scope="row" className="wc-quantity">
                        <Quantity label={e.label} unit={e.unit} />
                      </th>
                      <td className="num">{e.published === undefined ? '—' : formatPublished(e.published)}</td>
                      <td>
                        <Sub text={e.reason} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
