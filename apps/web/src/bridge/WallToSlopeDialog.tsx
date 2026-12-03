// Diálogo «Revisar la estabilidad global» (MB-E27.1): la tabla de mapeo del muro al talud, con el estado de cada dato (se copia, se
// convierte, no se traslada, bloquea), y los botones «Crear el talud» y «Cancelar». Con al menos una fila que bloquea, «Crear el
// talud» queda deshabilitado y un texto dice cuántas; «Ir al campo» cierra el diálogo y lleva al campo del muro (lo hace `WallApp`).
// Es el módulo que `WallApp` pide con `import()` al pulsar el ítem de «Archivo»: trae también el mapeo (`wallToSlope.ts`). Usa el
// `<dialog>` modal nativo de la aplicación (`ui/Modal`: trampa de foco, Esc y foco de vuelta) y la misma tabla que el puente talud → muro.

import { useId, useMemo, useState } from 'react';
import { Modal } from '../ui/Modal';
import { BridgeTable } from './BridgeTable';
import { es } from './rows';
import { symbolNodes } from './symbols';
import { DIRECTION_TEXT, wallToSlope, type WallToSlopeSeed } from './wallToSlope';
import './bridge.css';

/** Texto junto a «Crear el talud» con filas que bloquean: «1 fila bloquea el talud.» / «2 filas bloquean el talud.» */
export function blockersText(n: number): string {
  return n === 1 ? '1 fila bloquea el talud.' : `${n} filas bloquean el talud.`;
}

export default function WallToSlopeDialog({ text, report, onCancel, onCreate, onGoToField }: {
  /** El documento del muro con el que se calculó el informe (`run.text`). */
  text: string;
  /** El informe de `ogs wall`: de él salen el empotramiento, los largos y la carga de diseño de los anclajes. */
  report: unknown;
  onCancel: () => void;
  /** Resuelve a `false` si no se creó (el usuario no confirmó descartar los cambios): el diálogo sigue abierto. */
  onCreate: (seed: WallToSlopeSeed) => Promise<boolean>;
  /** «Ir al campo»: ruta del campo del muro (la misma de los avisos del documento, `ground.soil.unit_weight`). */
  onGoToField: (path: string) => void;
}) {
  const uid = useId();
  const [kh, setKh] = useState<number | 'vertical' | undefined>(undefined);
  const result = useMemo(() => wallToSlope(JSON.parse(text), report, { kh }), [text, report, kh]);
  const choice = result.kh;
  const khId = `${uid}-kh`;
  const blockedId = `${uid}-blocked`;
  const blocked = result.blockers > 0;

  return (
    <Modal title="Revisar la estabilidad global" onCancel={onCancel}>
      <form
        className="br-body"
        data-testid="bridge-dialog"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (result.seed) void onCreate(result.seed).then((created) => created && onCancel());
        }}
      >
        <p className="muted small">
          Crea un talud nuevo para revisar la estabilidad global del muro con el motor de taludes, sin cambiar el muro. El muro es una región rígida de
          resistencia alta (c′ = 5000 kPa, φ′ = 45°) que fija la geometría y por la que la superficie de falla no debe pasar, y los anclajes son refuerzos que
          aportan las fuerzas del informe. {DIRECTION_TEXT} El muro se cierra y el talud se abre en su lugar.
        </p>
        {choice ? (
          <div className="br-kh">
            <label htmlFor={khId}>{symbolNodes('k_h para la revisión')}</label>
            <select
              id={khId}
              data-testid="bridge-kh"
              value={choice.mode === 'vertical' ? 'vertical' : String(choice.selected)}
              onChange={(e) => setKh(e.target.value === 'vertical' ? 'vertical' : Number(e.target.value))}
            >
              <option value="0">Estático (kh = 0)</option>
              {choice.vertical ? <option value="vertical">Solo vertical (kh = 0, kv = {es(choice.verticalKv, 3)}, en el talud)</option> : null}
              {choice.options.map((v) => (
                <option key={v} value={String(v)}>
                  kh = {es(v, 3)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <BridgeTable rows={result.rows} ariaLabel="Mapeo de los datos del muro al talud" onGoToField={onGoToField} order="wall-first" symbols />
        <div className="ep-actions br-actions">
          <button type="submit" className="primary" disabled={blocked} aria-describedby={blocked ? blockedId : undefined}>
            Crear el talud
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
