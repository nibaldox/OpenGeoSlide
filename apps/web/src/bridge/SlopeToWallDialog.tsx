// Diálogo «Diseñar un muro desde este talud» (MB-E24.1 y MB-E24.2): el tipo de muro y la tabla de mapeo con el estado de cada
// dato (se copia, se convierte, no se traslada, bloquea). Con al menos una fila que bloquea, «Crear el muro» queda
// deshabilitado y un texto dice cuántas; «Ir al campo» cierra el diálogo y lleva al campo del talud (lo hace `EditorApp`).
// Usa el `<dialog>` modal nativo del editor (`Modal`: trampa de foco, Esc y foco de vuelta).

import { useId, useMemo, useState } from 'react';
import { WALL_TYPE_TITLES } from '../appKind';
import { Modal } from '../ui/Modal';
import type { ModelDoc } from '../editor/types';
import type { WallKind } from '../wall/types';
import { BridgeTable } from './BridgeTable';
import { bridgeSeed, slopeToWall, type BridgeSeed } from './slopeToWall';
import './bridge.css';

/** Los cuatro tipos en el orden de la maqueta: el voladizo es el de omisión. */
export const BRIDGE_KINDS: readonly WallKind[] = ['cantilever_retaining', 'soldier_pile_lagging', 'cantilever_sheet_pile', 'earth_thrust'];

/** Texto junto a «Crear el muro» con filas que bloquean: «1 fila bloquea el muro.» / «2 filas bloquean el muro.» */
export function blockersText(n: number): string {
  return n === 1 ? '1 fila bloquea el muro.' : `${n} filas bloquean el muro.`;
}

export function SlopeToWallDialog({ doc, fromWall, onCancel, onCreate, onGoToField }: {
  doc: ModelDoc;
  /** El talud tiene un origen de muro (se creó desde un muro): el mapeo bloquea y remite al muro original (MB-E31.9). */
  fromWall: boolean;
  onCancel: () => void;
  /** Resuelve a `false` si no se creó (el usuario no confirmó descartar los cambios): el diálogo sigue abierto. */
  onCreate: (seed: BridgeSeed) => boolean | Promise<boolean>;
  /** «Ir al campo»: puntero JSON del campo del talud (el mismo de los destinos de Diagnósticos). */
  onGoToField: (pointer: string) => void;
}) {
  const uid = useId();
  const [kind, setKind] = useState<WallKind>('cantilever_retaining');
  const result = useMemo(() => slopeToWall(doc, kind, { fromWall }), [doc, kind, fromWall]);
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
        <BridgeTable rows={result.rows} ariaLabel="Mapeo de los datos del talud al muro" onGoToField={onGoToField} />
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
