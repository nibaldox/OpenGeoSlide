// Menús «Archivo» y «Exportar» de la cabecera de la herramienta de muros (MB-E19 punto 4). Los pinta `WallApp` por portal en el
// nodo de menús de `WallPage`. Mismos patrones que el editor: `DropdownMenu`, y el ejemplo publicado en un `<select>` dentro del
// menú (con su nombre accesible y su `id` `wall-example`, que usan los guiones e2e). Ese `<select>` lleva la clase
// `ex-select` del selector de ejemplos del editor (`editor/app/ExamplePicker.tsx`) y su hoja: alto mínimo de 32 px (W12).

import '../../editor/app/ExamplePicker.css';
import { DropdownMenu } from '../../ui/DropdownMenu';
import { WALL_EXAMPLE_GROUPS } from '../examples';
import { KIND_TITLES } from '../form02';
import { WALL_KINDS, type WallKind } from '../types';
import type { WallExports } from '../views/types';

export interface WallMenusProps {
  /** Ejemplo cargado (`''` si el documento es nuevo o se editó desde otro origen). */
  example: string;
  /** Hay campos con texto no válido: «Guardar» no se puede. */
  saveBlocked: boolean;
  saveTitle: string | undefined;
  exports: WallExports;
  /** Se abrió «Exportar» sin resultado válido: es un intento, y la pista de exportación se muestra. */
  onExportOpen: () => void;
  onNew: (kind: WallKind) => void;
  /** «Nuevo: Talud» (MB-E20.2): solo si el armazón puede cambiar al editor de taludes. */
  onNewSlope?: () => void;
  onOpen: () => void;
  onSave: () => void;
  onPickExample: (file: string) => void;
}

export function WallMenus({ example, saveBlocked, saveTitle, exports, onExportOpen, onNew, onNewSlope, onOpen, onSave, onPickExample }: WallMenusProps) {
  return (
    <div
      className="ua-menus"
      role="group"
      aria-label="Menús"
      onClickCapture={(event) => {
        // Abrir «Exportar» sin un resultado válido es un intento de exportar: la pista del pie se muestra.
        const trigger = event.target instanceof Element ? event.target.closest('button.dd-trigger') : null;
        if (trigger?.textContent?.trim().startsWith('Exportar') && exports.blocked !== null) onExportOpen();
      }}
    >
      <DropdownMenu label="Archivo">
        <span className="dd-note" id="wa-new-hint">
          Nuevo documento con la plantilla del tipo. Se conservan el identificador y el título.
        </span>
        {WALL_KINDS.map((k) => (
          <button key={k} type="button" onClick={() => onNew(k)} aria-describedby="wa-new-hint">
            Nuevo: {KIND_TITLES[k]}
          </button>
        ))}
        {onNewSlope ? (
          <>
            <hr />
            <button type="button" onClick={onNewSlope} title="Abre el editor de taludes con su modelo inicial">
              Nuevo: Talud
            </button>
          </>
        ) : null}
        <hr />
        <button type="button" onClick={onOpen} title="Ctrl+O" aria-keyshortcuts="Control+O">
          Abrir…
        </button>
        <button type="button" onClick={onSave} disabled={saveBlocked} title={saveTitle} aria-keyshortcuts="Control+S">
          Guardar
        </button>
        <hr />
        <label className="dd-note" htmlFor="wall-example">
          Ejemplo publicado
        </label>
        <select id="wall-example" className="ex-select" value={example} onChange={(event) => onPickExample(event.target.value)}>
          {example === '' ? (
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
      </DropdownMenu>
      <DropdownMenu label="Exportar">
        <button type="button" onClick={exports.onReportJson} disabled={exports.blocked !== null} title={exports.blocked ?? undefined}>
          Informe (JSON)
        </button>
        {exports.onAlternativesCsv ? (
          <button type="button" onClick={exports.onAlternativesCsv} disabled={exports.blocked !== null} title={exports.blocked ?? undefined}>
            Alternativas (CSV)
          </button>
        ) : null}
      </DropdownMenu>
    </div>
  );
}
