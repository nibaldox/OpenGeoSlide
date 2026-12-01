// Tabla de mapeo de los puentes talud ↔ muro (MB-E24.2 y MB-E27.1): las mismas filas y los mismos estados en los dos diálogos.
// Se extrajo de `SlopeToWallDialog` sin cambiar lo que muestra: con `order = 'slope-first'` (por omisión) las columnas son Dato ·
// En el talud · En el muro · Estado, como siempre; hacia el talud (`'wall-first'`) las dos centrales se invierten. Con
// `symbols`, el texto de la fila pinta subíndices reales (k_v → k<sub>v</sub>) fuera de «…», donde va el nombre que puso el usuario.

import type { ReactNode } from 'react';
import { STATUS_LABELS, type BridgeRow, type BridgeStatus } from './rows';
import './bridge.css';

const TONES: Readonly<Record<BridgeStatus, 'ok' | 'accent' | 'neutral' | 'nok'>> = {
  copy: 'ok',
  convert: 'accent',
  skip: 'neutral',
  block: 'nok',
};

/** Subíndices: lo que sigue a «_» (letras, cifras y comas entre ellas) va en `<sub>`. */
const SUBSCRIPT = /_([\p{L}\p{N}]+(?:,[\p{L}\p{N}]+)*)/gu;

/** Un texto con símbolos (`k_v`, `γ_sat`): subíndice real fuera de «…», literal dentro (un título o un archivo puede llevar «_»). */
export function symbolNodes(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  text.split(/(«[^»]*»)/).forEach((part, i) => {
    if (i % 2 === 1) {
      out.push(part);
      return;
    }
    let last = 0;
    for (const m of part.matchAll(SUBSCRIPT)) {
      const at = m.index ?? 0;
      out.push(part.slice(last, at), <sub key={`${i}-${at}`}>{m[1]}</sub>);
      last = at + m[0].length;
    }
    out.push(part.slice(last));
  });
  return out;
}

export function BridgeTable({
  rows,
  ariaLabel,
  onGoToField,
  order = 'slope-first',
  symbols = false,
}: {
  rows: readonly BridgeRow[];
  ariaLabel: string;
  onGoToField: (target: string) => void;
  order?: 'slope-first' | 'wall-first';
  symbols?: boolean;
}) {
  const t = (text: string): ReactNode => (symbols ? symbolNodes(text) : text);
  const slopeFirst = order === 'slope-first';
  const heads = slopeFirst ? ['En el talud', 'En el muro'] : ['En el muro', 'En el talud'];
  return (
    <div className="br-table-wrap" role="region" aria-label={ariaLabel} tabIndex={0}>
      <table className="br-table" data-testid="bridge-table" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              Dato
            </th>
            {heads.map((head) => (
              <th key={head} scope="col" role="columnheader">
                {head}
              </th>
            ))}
            <th scope="col" role="columnheader">
              Estado
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row) => {
            const first = slopeFirst ? row.slope : row.wall;
            const second = slopeFirst ? row.wall : row.slope;
            return (
              <tr key={row.id} role="row" data-status={row.status} data-row={row.id}>
                <th scope="row" role="rowheader">
                  {t(row.datum)}
                </th>
                <td role="cell" className="br-num" data-label={heads[0]}>
                  {first === '' && !slopeFirst ? '—' : t(first)}
                </td>
                <td role="cell" data-label={heads[1]}>
                  {second === '' ? '—' : t(second)}
                </td>
                <td role="cell" data-label="Estado">
                  <span className="gs-chip br-status" data-tone={TONES[row.status] === 'neutral' ? undefined : TONES[row.status]}>
                    {STATUS_LABELS[row.status]}
                  </span>
                  {row.note ? <span className="br-note">{t(row.note)}</span> : null}
                  {row.goTo ? (
                    <button type="button" className="br-goto" aria-label={`Ir al campo: ${row.datum}`} onClick={() => onGoToField(row.goTo!)}>
                      Ir al campo
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
