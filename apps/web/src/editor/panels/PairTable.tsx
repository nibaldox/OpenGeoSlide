import { useEffect, useId, useRef } from 'react';
import { ErrorList, RowsPendingNote, TextInput } from './Fields';
import { ROWS_PENDING_REASON, insertPairRow, pairRowsPending, pairTableErrors, removePairRow, type PairRow } from './forms';
import { focusAfterRemove } from './removeFocus';
import './m1.css';

// Tabla editable de pares numéricos de un material (F8.11): la curva τ–σ′n `[σ′n, τ]` y la moduladora `[α, f]`. Sigue la plantilla de la
// función entre dovelas (`AnalysisPanel`): encabezados de columna y de fila, «Agregar» y «Quitar» por fila, Intro confirma, Esc descarta,
// Ctrl+Intro comprueba el modelo (lo deja pasar `TextInput`) y, con una fila que no se puede aplicar, los botones que reemplazan las filas
// quedan deshabilitados con el motivo enlazado.

export interface PairTableProps {
  /** Prefijo de los nombres accesibles: «Material roca» o «Material roca, familia 1». */
  scope: string;
  /** Nombre de la tabla: «Curva τ–σ′n» o «Anisotropía por inclinación de la base». */
  caption: string;
  /** Encabezado visible de cada columna (con su unidad) y su nombre corto para las celdas («σ′n», «τ»). */
  columns: readonly [{ header: string; name: string }, { header: string; name: string }];
  rows: readonly PairRow[];
  /** Errores del formulario del material; la tabla lee los de su `prefix`. */
  errors: Readonly<Record<string, string>>;
  /** Prefijo de las claves de error de esta tabla (`curve`, `aniso`, `joint0.curve`). */
  prefix: string;
  /** Puntero JSON de la tabla en el modelo (`/materials/0/strength_curve`), para `data-path`; sin él (material nuevo) no se escribe. */
  basePath?: string;
  min?: number;
  max: number;
  /** Tope de la primera columna al agregar después de la última fila (90 para α). */
  maxX?: number;
  /** Borrador nuevo de las filas mientras se escribe. */
  onRows: (rows: PairRow[]) => void;
  /** Filas nuevas por una acción de estructura (agregar o quitar): se guardan y se confirman de una vez. */
  onStructure: (rows: PairRow[]) => void;
  onCommit: () => void;
  onReset?: () => void;
  /**
   * Solo lectura (MB-E33.10.f, tarjeta del material protegido): las celdas son campos `readOnly` y no hay «Agregar» ni «Quitar». `noteId` es el texto
   * que explica por qué (se suma a la descripción de cada celda).
   */
  readOnly?: boolean;
  noteId?: string;
}

export function PairTable({ scope, caption, columns, rows, errors, prefix, basePath, min = 2, max, maxX, onRows, onStructure, onCommit, onReset, readOnly = false, noteId }: PairTableProps) {
  const pendingNoteId = useId();
  const errorsId = useId();
  const tableErrors = pairTableErrors(errors, prefix);
  const hasErrors = Object.keys(tableErrors).length > 0;
  const rowsPending = pairRowsPending(errors, prefix);
  const rowsReason = rowsPending ? ROWS_PENDING_REASON : undefined;
  const rowsDescribedBy = rowsPending ? pendingNoteId : undefined;
  const full = rows.length >= max;
  // B-07: al quitar una fila, el foco va a la que ocupó su lugar (ver `focusAfterRemove`), a su botón «Quitar»; si está deshabilitado (en el
  // mínimo), a su «Agregar», y si tampoco, a su primer valor. Foco en un botón y no en un campo: Ctrl+Z sigue deshaciendo en la aplicación.
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const pendingRemove = useRef<number | null>(null);
  useEffect(() => {
    const removed = pendingRemove.current;
    if (removed === null) return;
    pendingRemove.current = null;
    const target = focusAfterRemove(rows.length, removed);
    if (target.kind !== 'item') return;
    const tr = bodyRef.current?.querySelectorAll('tr')[target.index];
    // En cada fila: «Agregar» y luego «Quitar».
    const [add, remove] = Array.from(tr?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    if (remove && !remove.disabled) remove.focus();
    else if (add && !add.disabled) add.focus();
    else tr?.querySelector('input')?.focus();
  });

  return (
    <>
      <div className="ep-table-wrap" role="region" aria-label={`${scope}: ${caption}`} tabIndex={0}>
        <table className="ep-table ep-pair-table">
          <caption className="visually-hidden">
            {scope}: {caption}
          </caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{columns[0].header}</th>
              <th scope="col">{columns[1].header}</th>
              {readOnly ? null : (
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody ref={bodyRef}>
            {rows.map((row, i) => {
              const inserted = full ? null : insertPairRow(rows, i, { maxX });
              const remaining = removePairRow(rows, i, min);
              return (
                <tr key={i}>
                  <th scope="row">{i + 1}</th>
                  {(['x', 'y'] as const).map((col, c) => {
                    const invalid = `${prefix}${i}${col}` in errors;
                    return (
                      <td key={col}>
                        <TextInput
                          value={row[col]}
                          ariaLabel={`${scope}: ${caption}, fila ${i + 1}, ${columns[c]!.name}`}
                          path={basePath ? `${basePath}/${i}/${c}` : undefined}
                          invalid={invalid}
                          readOnly={readOnly}
                          describedBy={readOnly ? noteId : invalid ? errorsId : undefined}
                          onChange={(v) => onRows(rows.map((r, j) => (j === i ? { ...r, [col]: v } : r)))}
                          onCommit={onCommit}
                          onReset={onReset}
                        />
                      </td>
                    );
                  })}
                  {readOnly ? null : (
                  <td>
                    <button
                      type="button"
                      disabled={rowsPending || inserted === null}
                      title={
                        rowsReason ??
                        (full
                          ? `La tabla admite hasta ${max} filas`
                          : inserted === null
                            ? `No cabe una fila después de esta: ${columns[0].name} debe seguir creciendo`
                            : i < rows.length - 1
                              ? 'Agregar una fila a medio camino de la siguiente'
                              : 'Agregar una fila después de la última')
                      }
                      aria-describedby={rowsDescribedBy}
                      aria-label={`${scope}: ${caption}, agregar una fila después de la fila ${i + 1}`}
                      onClick={() => inserted && onStructure(inserted)}
                    >
                      Agregar
                    </button>{' '}
                    <button
                      type="button"
                      disabled={rowsPending || remaining === null}
                      title={rowsReason ?? (remaining === null ? `Mínimo ${min} filas` : 'Quitar la fila')}
                      aria-describedby={rowsDescribedBy}
                      aria-label={`${scope}: ${caption}, quitar la fila ${i + 1}`}
                      onClick={() => {
                        if (!remaining) return;
                        pendingRemove.current = i;
                        onStructure(remaining);
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {hasErrors ? <ErrorList errors={tableErrors} id={errorsId} /> : null}
      <RowsPendingNote id={pendingNoteId} pending={rowsPending} />
    </>
  );
}
