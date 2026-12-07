import { useEffect, useId } from 'react';
import type { Point, RapidDrawdownMethod } from '../../engine/types';
import {
  RD_METHOD_HINTS,
  RD_METHOD_LABELS,
  RD_METHOD_ORDER,
  appendLineBeforePoint,
  rapidDrawdownLineCommand,
  rapidDrawdownMethodCommand,
  rapidDrawdownOffCommand,
  rapidDrawdownOnCommand,
  removeLineBeforePoint,
} from '../state/rapidDrawdown';
import { validateLocalCached } from '../state/validateLocal';
import type { EditorStore } from '../types';
import { ErrorList, RowsPendingNote, TextInput } from './Fields';
import { ROWS_PENDING_REASON, piezoFromForm, piezoToForm, setPendingDraft, unitLabels } from './forms';
import { useDraft, useStoreSelector } from './useStoreSelector';

/** R16c: registro del borrador de la línea de antes (tabla con una fila que no se puede aplicar). */
export const RD_BEFORE_DRAFT = { key: 'analysis:rapid_drawdown', label: 'Desembalse rápido: línea de antes' } as const;

const NO_POINTS: readonly Point[] = [];

/** Los mensajes de `piezoFromForm` hablan de «la línea piezométrica»; aquí la tabla es la de antes. */
function beforeErrors(errors: Record<string, string>, rows: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, text] of Object.entries(errors)) {
    if (key === 'table') out[key] = rows < 2 ? 'Línea de antes: indique al menos 2 puntos' : 'Línea de antes: la coordenada x debe aumentar de un punto al siguiente; ordene los puntos de izquierda a derecha';
    else out[key] = text.replace(/^Línea piezométrica/, 'Línea de antes');
  }
  return out;
}

/**
 * Desembalse rápido (v0.10, E20b §1): casilla que lo enciende, el método (Duncan de 3 etapas preseleccionado, §G-1.b) y la línea piezométrica de antes.
 * La línea de después es la piezométrica del panel «Agua» (`water.piezometric_line`); la envolvente R y el B̄ de cada material se definen en
 * «Materiales». Los errores de las reglas del desembalse aparecen aquí con el texto del motor (`validateRapidDrawdown`).
 */
export function RapidDrawdownSection({ store }: { store: EditorStore }) {
  const base = useId();
  const nameId = `${base}-method`;
  const noteId = `${base}-note`;
  const spec = useStoreSelector(store, (s) => s.doc.analysis.rapid_drawdown ?? null);
  const after = useStoreSelector(store, (s) => s.doc.water?.piezometric_line ?? null);
  const doc = useStoreSelector(store, (s) => s.doc);
  const units = useStoreSelector(store, (s) => s.doc.units);
  const u = unitLabels(units);
  const line = spec?.piezometric_line_before ?? NO_POINTS;
  const [rows, setRows, resetRows] = useDraft(() => piezoToForm(line), [line]);
  const table = piezoFromForm(rows);
  const tableErrors = table.ok ? {} : beforeErrors(table.errors, rows.length);
  const rowsPending = spec !== null && !table.ok && JSON.stringify(rows) !== JSON.stringify(piezoToForm(line));
  const pendingNoteId = useId();
  const rowsReason = rowsPending ? ROWS_PENDING_REASON : undefined;
  const rowsDescribedBy = rowsPending ? pendingNoteId : undefined;
  useEffect(() => {
    setPendingDraft(store, RD_BEFORE_DRAFT.key, rowsPending ? RD_BEFORE_DRAFT.label : null);
    return () => setPendingDraft(store, RD_BEFORE_DRAFT.key, null);
  }, [store, rowsPending]);

  const issues = validateLocalCached(doc).filter((i) => i.code === 'editor.rapid_drawdown' && i.severity === 'error');
  const commitRows = (): void => {
    if (!table.ok || table.value === null) return;
    const cmd = rapidDrawdownLineCommand(store.getState().doc, table.value);
    if (cmd) store.dispatch(cmd);
  };
  const dispatch = (cmd: ReturnType<typeof rapidDrawdownOnCommand>): void => {
    if (cmd) store.dispatch(cmd);
  };

  return (
    <fieldset className="field" data-testid="rapid-drawdown">
      <legend>Desembalse rápido</legend>
      <div className="checkbox">
        <input
          id={`${base}-on`}
          type="checkbox"
          data-path="/analysis/rapid_drawdown"
          checked={spec !== null}
          aria-describedby={noteId}
          onChange={(e) => dispatch(e.target.checked ? rapidDrawdownOnCommand(store.getState().doc) : rapidDrawdownOffCommand(store.getState().doc))}
        />
        <label htmlFor={`${base}-on`}>Incluir desembalse rápido</label>
      </div>
      <span id={noteId} className="muted small">
        Baja el agua de la línea piezométrica de antes (la de abajo) a la de después (la del panel «Agua»). La resistencia no drenada del descenso sale de la envolvente R o del B̄ que se
        definen en el panel «Materiales»; un material sin ellos drena libremente. Solo con Bishop, Spencer y Morgenstern-Price, sin sismo, refuerzos, grieta ni análisis probabilístico.
      </span>

      {spec !== null ? (
        <>
          <div className="ep-radios" role="radiogroup" aria-label="Método del desembalse rápido">
            {RD_METHOD_ORDER.map((method: RapidDrawdownMethod, i) => (
              <div key={method}>
                <label>
                  <input
                    type="radio"
                    name={nameId}
                    value={method}
                    data-path={i === 0 ? '/analysis/rapid_drawdown/method' : undefined}
                    checked={spec.method === method}
                    aria-describedby={`${base}-hint-${method}`}
                    onChange={() => dispatch(rapidDrawdownMethodCommand(store.getState().doc, method))}
                  />
                  {RD_METHOD_LABELS[method]}
                </label>
                <p id={`${base}-hint-${method}`} className="muted small">
                  {RD_METHOD_HINTS[method]}
                </p>
              </div>
            ))}
          </div>

          <p
            className={after === null ? 'ep-error' : 'ep-note small'}
            role={after === null ? 'alert' : undefined}
            data-testid="rapid-drawdown-after"
          >
            {after === null
              ? 'Falta la línea de después: cree la piezométrica en el panel «Agua»; es la línea del agua después del descenso.'
              : `Línea de después: la piezométrica del panel «Agua» (${after.length} ${after.length === 1 ? 'punto' : 'puntos'}).`}
          </p>

          <h3>Línea piezométrica de antes</h3>
          <div className="ep-table-wrap" role="region" aria-label="Puntos de la línea piezométrica de antes" tabIndex={0}>
            <table className="ep-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">x ({u.length})</th>
                  <th scope="col">y ({u.length})</th>
                  <th scope="col">
                    <span className="visually-hidden">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => {
                  const remaining = removeLineBeforePoint(line, i);
                  return (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      {(['x', 'y'] as const).map((axis) => (
                        <td key={axis}>
                          <TextInput
                            value={row[axis]}
                            ariaLabel={`Línea de antes, punto ${i + 1}: ${axis}`}
                            path={`/analysis/rapid_drawdown/piezometric_line_before/${i}/${axis}`}
                            invalid={`${i}.${axis}` in tableErrors}
                            onChange={(v) => setRows(rows.map((r, j) => (j === i ? { ...r, [axis]: v } : r)))}
                            onCommit={commitRows}
                            onReset={resetRows}
                          />
                        </td>
                      ))}
                      <td>
                        <button
                          type="button"
                          disabled={remaining === null || rowsPending}
                          title={rowsReason ?? (remaining === null ? 'Mínimo 2 puntos' : 'Quitar punto')}
                          aria-describedby={rowsDescribedBy}
                          aria-label={`Quitar el punto ${i + 1} de la línea de antes`}
                          onClick={() => remaining && dispatch(rapidDrawdownLineCommand(store.getState().doc, remaining))}
                        >
                          Quitar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ErrorList errors={tableErrors} />
          <p className="muted small">Mínimo 2 puntos, con x estrictamente creciente. En todo x del modelo la línea de antes debe quedar por encima o al nivel de la de después.</p>
          <RowsPendingNote id={pendingNoteId} pending={rowsPending} />
          <div className="ep-actions">
            <button
              type="button"
              disabled={rowsPending || line.length === 0}
              title={rowsReason}
              aria-describedby={rowsDescribedBy}
              aria-label="Agregar un punto a la línea de antes"
              onClick={() => dispatch(rapidDrawdownLineCommand(store.getState().doc, appendLineBeforePoint(line, store.getState().doc)))}
            >
              Agregar punto
            </button>
          </div>
        </>
      ) : null}

      {issues.length > 0 ? (
        <div className="ep-error-list" role="alert" data-testid="rapid-drawdown-issues">
          <ul>
            {issues.map((i) => (
              <li key={`${i.path}:${i.text}`}>{i.text}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </fieldset>
  );
}
