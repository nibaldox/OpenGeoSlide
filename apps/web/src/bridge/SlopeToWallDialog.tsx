// Diálogo «Diseñar un muro desde este talud» (MB-E24.1 y MB-E24.2): el tipo de muro y la tabla de mapeo con el estado de cada
// dato (se copia, se convierte, no se traslada, bloquea). Con al menos una fila que bloquea, «Crear el muro» queda
// deshabilitado y un texto dice cuántas; «Ir al campo» cierra el diálogo y lleva al campo del talud (lo hace `EditorApp`).
// Usa el `<dialog>` modal nativo del editor (`Modal`: trampa de foco, Esc y foco de vuelta).

import { useId, useMemo, useState } from 'react';
import { WALL_TYPE_TITLES } from '../appKind';
import { Modal } from '../editor/app/ImportDialogs';
import type { ModelDoc } from '../editor/types';
import type { WallKind } from '../wall/types';
import { bridgeSeed, slopeToWall, STATUS_LABELS, type BridgeSeed, type BridgeStatus } from './slopeToWall';
import './bridge.css';

/** Los cuatro tipos en el orden de la maqueta: el voladizo es el de omisión. */
export const BRIDGE_KINDS: readonly WallKind[] = ['cantilever_retaining', 'soldier_pile_lagging', 'cantilever_sheet_pile', 'earth_thrust'];

const TONES: Readonly<Record<BridgeStatus, 'ok' | 'accent' | 'neutral' | 'nok'>> = {
  copy: 'ok',
  convert: 'accent',
  skip: 'neutral',
  block: 'nok',
};

/** Texto junto a «Crear el muro» con filas que bloquean: «1 fila bloquea el muro.» / «2 filas bloquean el muro.» */
export function blockersText(n: number): string {
  return n === 1 ? '1 fila bloquea el muro.' : `${n} filas bloquean el muro.`;
}

export function SlopeToWallDialog({ doc, onCancel, onCreate, onGoToField }: {
  doc: ModelDoc;
  onCancel: () => void;
  /** Resuelve a `false` si no se creó (el usuario no confirmó descartar los cambios): el diálogo sigue abierto. */
  onCreate: (seed: BridgeSeed) => boolean | Promise<boolean>;
  /** «Ir al campo»: puntero JSON del campo del talud (el mismo de los destinos de Diagnósticos). */
  onGoToField: (pointer: string) => void;
}) {
  const uid = useId();
  const [kind, setKind] = useState<WallKind>('cantilever_retaining');
  const result = useMemo(() => slopeToWall(doc, kind), [doc, kind]);
  const blockedId = `${uid}-blocked`;
  const blocked = result.blockers > 0;

  return (
    <Modal title="Diseñar un muro desde este talud" onCancel={onCancel}>
      <form
        className="br-body"
        data-testid="bridge-dialog"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const seed = bridgeSeed(doc, result);
          if (seed) void Promise.resolve(onCreate(seed)).then((created) => created && onCancel());
        }}
      >
        <p className="muted small">
          Crea un documento de muro nuevo con los datos del talud que el muro usa: el suelo, la altura, el agua, la sobrecarga y el sismo. Lo demás queda por
          completar. El talud se cierra.
        </p>
        <fieldset className="br-kinds">
          <legend>Tipo de muro</legend>
          <div className="ep-radios">
            {BRIDGE_KINDS.map((k) => (
              <label key={k}>
                <input type="radio" name={`${uid}-kind`} checked={kind === k} onChange={() => setKind(k)} />
                {WALL_TYPE_TITLES[k]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="br-table-wrap" role="region" aria-label="Mapeo de los datos del talud al muro" tabIndex={0}>
          <table className="br-table" data-testid="bridge-table" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  Dato
                </th>
                <th scope="col" role="columnheader">
                  En el talud
                </th>
                <th scope="col" role="columnheader">
                  En el muro
                </th>
                <th scope="col" role="columnheader">
                  Estado
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {result.rows.map((row) => (
                <tr key={row.id} role="row" data-status={row.status} data-row={row.id}>
                  <th scope="row" role="rowheader">
                    {row.datum}
                  </th>
                  <td role="cell" className="br-num" data-label="En el talud">
                    {row.slope}
                  </td>
                  <td role="cell" data-label="En el muro">
                    {row.wall === '' ? '—' : row.wall}
                  </td>
                  <td role="cell" data-label="Estado">
                    <span className="gs-chip br-status" data-tone={TONES[row.status] === 'neutral' ? undefined : TONES[row.status]}>
                      {STATUS_LABELS[row.status]}
                    </span>
                    {row.note ? <span className="br-note">{row.note}</span> : null}
                    {row.goTo ? (
                      <button type="button" className="br-goto" aria-label={`Ir al campo: ${row.datum}`} onClick={() => onGoToField(row.goTo!)}>
                        Ir al campo
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ep-actions br-actions">
          <button type="submit" className="primary" disabled={blocked} aria-describedby={blocked ? blockedId : undefined}>
            Crear el muro
          </button>
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
          {blocked ? (
            <span id={blockedId} className="br-blocked" data-testid="bridge-blocked">
              {blockersText(result.blockers)}
            </span>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
