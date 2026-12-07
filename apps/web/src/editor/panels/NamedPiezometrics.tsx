import { useEffect, useId } from 'react';
import type { Point, PiezometricLine } from '../../engine/types';
import { isImperialUnits } from '../state/units';
import { freshId, piezometricIdError, piezometricRemoveBlock } from '../state/waterNamed';
import type { EditorStore, ModelDoc } from '../types';
import { ErrorList, LabeledField, RowsPendingNote, TextInput } from './Fields';
import {
  appendPiezoPoint,
  DEFAULT_WATER_UNIT_WEIGHT_IMPERIAL,
  defaultPiezo,
  piezoFromForm,
  piezoToForm,
  removePiezoPoint,
  ROWS_PENDING_REASON,
  setPendingDraft,
  unitLabels,
  waterUnitWeightCommand,
} from './forms';
import { useDraft, useStoreSelector } from './useStoreSelector';

const NO_LINES: readonly PiezometricLine[] = [];

/** Borrador de la tarjeta `index` (id o tabla) sin aplicar: lo registra el panel para avisar antes de comprobar. */
const draftKey = (index: number, part: 'id' | 'rows'): string => `water:named:${index}:${part}`;

/**
 * Piezométricas con nombre (v0.10, F10.2): crear, renombrar, editar sus puntos y borrar. Se dibujan y se editan en el lienzo como la línea por
 * defecto, rotuladas con su id. Renombrar actualiza en cascada lo que la usa (materiales y variables probabilísticas); borrar una línea en uso
 * se bloquea con el motivo (el precedente de borrar un material que usa una región).
 */
export function NamedPiezometrics({ store }: { store: EditorStore }) {
  const lines = useStoreSelector(store, (s) => s.doc.water?.piezometrics) ?? NO_LINES;
  // El documento entero: el motivo de un borrado bloqueado depende de los materiales y de la probabilidad.
  const doc = useStoreSelector(store, (s) => s.doc);

  const create = (): void => {
    const d = store.getState().doc;
    const points = defaultPiezo(d);
    if (points === null) return;
    const id = freshId('linea', (d.water?.piezometrics ?? []).map((l) => l.id));
    // Como la línea por defecto (R9-09): en un modelo imperial sin γw, también fija γw = 62,4 pcf, en el mismo paso deshacible.
    store.beginGesture('Crear piezométrica con nombre');
    try {
      store.dispatch({ type: 'water/piezometric/add', id, line: points });
      if (isImperialUnits(d.units) && (d.water?.unit_weight === undefined || d.water?.unit_weight === null)) {
        store.dispatch(waterUnitWeightCommand(DEFAULT_WATER_UNIT_WEIGHT_IMPERIAL));
      }
      store.dispatch({ type: 'ui/select', selection: { kind: 'named_piezo_point', id, index: 0 } });
    } finally {
      store.endGesture();
    }
  };

  return (
    <>
      <h3>Piezométricas con nombre</h3>
      <p className="muted small">
        Líneas adicionales a la por defecto, con un id. Un material puede usar una de ellas como fuente de presión (en el panel de materiales). Se dibujan en el
        lienzo con su id y se editan con los mismos gestos que la línea por defecto.
      </p>
      {lines.length === 0 ? <p className="muted">Sin piezométricas con nombre.</p> : null}
      {lines.map((line, index) => (
        <NamedLineCard key={index} store={store} index={index} line={line} others={lines.filter((_, i) => i !== index).map((l) => l.id)} doc={doc} />
      ))}
      <div className="ep-actions">
        <button type="button" disabled={defaultPiezo(doc) === null} title={defaultPiezo(doc) === null ? 'El modelo no tiene geometría' : undefined} onClick={create}>
          Crear piezométrica con nombre
        </button>
      </div>
    </>
  );
}

function NamedLineCard({ store, index, line, others, doc }: { store: EditorStore; index: number; line: PiezometricLine; others: string[]; doc: ModelDoc }) {
  const u = unitLabels(doc.units);
  const selection = useStoreSelector(store, (s) => s.ui.selection);
  const base = `/water/piezometrics/${index}`;
  const label = `«${line.id}»`;

  // Id: confirmar lo renombra (con cascada); un id inválido queda como borrador sin aplicar.
  const [idText, setIdText, resetId] = useDraft(() => line.id, [line.id]);
  const idError = idText === line.id ? null : piezometricIdError(idText, others);
  const idPending = idText !== line.id && idError !== null;
  useEffect(() => {
    setPendingDraft(store, draftKey(index, 'id'), idPending ? `Piezométrica ${index + 1}: id` : null);
    return () => setPendingDraft(store, draftKey(index, 'id'), null);
  }, [store, index, idPending]);
  const commitId = (): void => {
    if (idText !== line.id && idError === null) store.dispatch({ type: 'water/piezometric/rename', id: line.id, to: idText });
  };

  // Puntos: confirmar con la tabla válida reemplaza la línea.
  const [rows, setRows, resetRows] = useDraft(() => piezoToForm(line.line), [line.line]);
  const table = piezoFromForm(rows);
  const tableErrors = table.ok ? {} : table.errors;
  const rowsPending = !table.ok && JSON.stringify(rows) !== JSON.stringify(piezoToForm(line.line));
  useEffect(() => {
    setPendingDraft(store, draftKey(index, 'rows'), rowsPending ? `Piezométrica ${index + 1}: puntos` : null);
    return () => setPendingDraft(store, draftKey(index, 'rows'), null);
  }, [store, index, rowsPending]);
  const commitRows = (): void => {
    if (!table.ok || table.value === null) return;
    const same = table.value.length === line.line.length && table.value.every((p, i) => p[0] === line.line[i]![0] && p[1] === line.line[i]![1]);
    if (!same) store.dispatch({ type: 'water/piezometric/setLine', id: line.id, line: table.value });
  };
  const select = (i: number): void => store.dispatch({ type: 'ui/select', selection: { kind: 'named_piezo_point', id: line.id, index: i } });
  const pendingNoteId = useId();
  const reason = rowsPending ? ROWS_PENDING_REASON : undefined;
  const describedBy = rowsPending ? pendingNoteId : undefined;
  const setLine = (points: Point[]): void => store.dispatch({ type: 'water/piezometric/setLine', id: line.id, line: points });

  const block = piezometricRemoveBlock(doc, line.id);

  return (
    <fieldset className="ep-card ep-named-line" data-named-piezometric={line.id}>
      <legend>Piezométrica {index + 1}</legend>
      <LabeledField
        label="Id"
        scope={`Piezométrica ${index + 1}`}
        mode="text"
        value={idText}
        path={`${base}/id`}
        error={idError ?? undefined}
        hint="Único, no vacío y distinto de «dry»."
        onChange={setIdText}
        onCommit={commitId}
        onReset={resetId}
      />
      <div className="ep-table-wrap" role="region" aria-label={`Puntos de la piezométrica ${label}`} tabIndex={0}>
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
              const remaining = removePiezoPoint(line.line, i);
              const isSel = selection.kind === 'named_piezo_point' && selection.id === line.id && selection.index === i;
              return (
                <tr key={i} className={isSel ? 'ep-row-selected' : undefined}>
                  <td>{i + 1}</td>
                  {(['x', 'y'] as const).map((axis) => (
                    <td key={axis}>
                      <TextInput
                        value={row[axis]}
                        ariaLabel={`Piezométrica ${label}, punto ${i + 1}: ${axis}`}
                        path={`${base}/line/${i}/${axis}`}
                        invalid={`${i}.${axis}` in tableErrors}
                        onChange={(v) => setRows(rows.map((r, j) => (j === i ? { ...r, [axis]: v } : r)))}
                        onCommit={commitRows}
                        onReset={resetRows}
                        onFocus={() => select(i)}
                      />
                    </td>
                  ))}
                  <td>
                    <button
                      type="button"
                      disabled={remaining === null || rowsPending}
                      title={reason ?? (remaining === null ? 'Mínimo 2 puntos' : 'Quitar punto')}
                      aria-describedby={describedBy}
                      aria-label={`Quitar el punto ${i + 1} de la piezométrica ${label}`}
                      onClick={() => remaining && setLine(remaining)}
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
      <RowsPendingNote id={pendingNoteId} pending={rowsPending} />
      <div className="ep-actions">
        <button
          type="button"
          disabled={rowsPending}
          title={reason}
          aria-describedby={describedBy}
          aria-label={`Agregar un punto a la piezométrica ${label}`}
          onClick={() => setLine(appendPiezoPoint(line.line, doc))}
        >
          Agregar punto
        </button>
        <button
          type="button"
          disabled={block !== null || rowsPending}
          title={block ?? reason ?? 'Borrar la piezométrica'}
          aria-describedby={describedBy}
          aria-label={`Borrar la piezométrica ${label}`}
          onClick={() => store.dispatch({ type: 'water/piezometric/remove', id: line.id })}
        >
          Borrar
        </button>
      </div>
    </fieldset>
  );
}
