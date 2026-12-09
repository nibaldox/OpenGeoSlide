// Menús «Archivo» y «Exportar» de la cabecera de la herramienta de muros (MB-E19 punto 4). Los pinta `WallApp` por portal en el
// nodo de menús de `WallPage`. Mismos patrones que el editor: `DropdownMenu`, y el ejemplo publicado en un `<select>` dentro del
// menú (con su nombre accesible y su `id` `wall-example`, que usan los guiones e2e). Ese `<select>` lleva la clase
// `ex-select` del selector de ejemplos del editor (`editor/app/ExamplePicker.tsx`) y su hoja: alto mínimo de 32 px (W12).

import '../../editor/app/ExamplePicker.css';
import { NewDocumentItems } from '../../ui/NewDocumentItems';
import { DropdownMenu } from '../../ui/DropdownMenu';
import { WALL_EXAMPLE_GROUPS } from '../examples';
import { type WallKind } from '../types';
import type { WallExports } from '../views/types';
import type { SlopeNew } from '../../appKind';

/** `title` del ítem «Revisar la estabilidad global…» del empuje sísmico: no define un muro (MB-E27.1). */
export const GLOBAL_EARTH_THRUST_TITLE = 'El empuje sísmico no define un muro: no hay estabilidad global que revisar';

/** `title` del ítem con el muro no factible (MB-E31.8): no hay muro que revisar. */
export const GLOBAL_NOT_FEASIBLE_TITLE = 'El muro no es factible: corríjalo antes de revisar su estabilidad global';

/**
 * Por qué «Revisar la estabilidad global…» está deshabilitado, o `null` si se puede (MB-E27.1): con la misma regla que «Informe PDF»
 * (`blocked`, el motivo de exportación), porque el empuje sísmico no define un muro, o (MB-E31.8) porque el informe del muro no es
 * factible (`feasible === false`; solo el berlinés lo informa): revisar la estabilidad global de un muro que no existe tranquiliza sin base.
 */
export function globalReviewTitle(kind: WallKind | null, blocked: string | null, feasible: boolean | null = null): string | null {
  if (kind === 'earth_thrust') return GLOBAL_EARTH_THRUST_TITLE;
  return blocked?.replace('exportar', 'revisar la estabilidad global') ?? (feasible === false ? GLOBAL_NOT_FEASIBLE_TITLE : null);
}

export interface WallMenusProps {
  /** Ejemplo cargado (`''` si el documento es nuevo o se editó desde otro origen). */
  example: string;
  /** Hay campos con texto no válido: «Guardar» no se puede. */
  saveBlocked: boolean;
  saveTitle: string | undefined;
  exports: WallExports;
  /** Se abrió «Exportar» sin resultado válido: es un intento, y la pista de exportación se muestra. */
  onExportOpen: () => void;
  /** «Muro ▸ <tipo>» del bloque «Nuevo»: documento nuevo con la plantilla del tipo. */
  onNew: (kind: WallKind) => void;
  /** «Talud vacío» y «Talud simple…» del bloque «Nuevo» (MB-E22.1): cambian al editor de taludes, tras confirmar el descarte. */
  onNewSlope: (kind: SlopeNew) => void;
  /** «Revisar la estabilidad global…» (MB-E27.1): abre el diálogo del puente muro → talud. `globalBlocked` es por qué no se puede, o `null`. */
  onGlobal: () => void;
  globalBlocked: string | null;
  onOpen: () => void;
  onSave: () => void;
  onPickExample: (file: string) => void;
  /** Llega el texto de un ejemplo de la 0.3 (se pide diferido): el selector queda `aria-busy` y un `role="status"` lo dice. */
  exampleBusy?: boolean;
}

export function WallMenus({ example, saveBlocked, saveTitle, exports, onExportOpen, onNew, onNewSlope, onGlobal, globalBlocked, onOpen, onSave, onPickExample, exampleBusy }: WallMenusProps) {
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
        {/* El mismo bloque «Nuevo» que el talud (MB-E22.1): mismos nombres, mismo orden. */}
        <NewDocumentItems onEmptySlope={() => onNewSlope('empty')} onSimpleSlope={() => onNewSlope('simple')} onNewWall={onNew} />
        <hr />
        <button type="button" onClick={onGlobal} disabled={globalBlocked !== null} title={globalBlocked ?? undefined}>
          Revisar la estabilidad global…
        </button>
        <hr />
        <button type="button" onClick={onOpen} title="Ctrl+O" aria-keyshortcuts="Control+O">
          Abrir
        </button>
        <button type="button" onClick={onSave} disabled={saveBlocked} title={saveTitle} aria-keyshortcuts="Control+S">
          Guardar
        </button>
        <hr />
        <label className="dd-note" htmlFor="wall-example">
          Ejemplo publicado
        </label>
        <select id="wall-example" className="ex-select" value={example} aria-busy={exampleBusy || undefined} onChange={(event) => onPickExample(event.target.value)}>
          {example === '' ? (
            <option value="" disabled>
              Documento nuevo o editado
            </option>
          ) : null}
          {WALL_EXAMPLE_GROUPS.filter((group) => group.examples.length > 0).map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.examples.map((entry) => (
                <option key={entry.file} value={entry.file}>
                  {entry.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {exampleBusy ? (
          <p className="dd-note" role="status">
            Cargando el ejemplo…
          </p>
        ) : null}
      </DropdownMenu>
      <DropdownMenu label="Exportar">
        <button type="button" onClick={exports.onReportJson} disabled={exports.blocked !== null} title={exports.blocked ?? undefined}>
          Informe (JSON)
        </button>
        {exports.onAlternativesCsv ? (
          <button type="button" onClick={exports.onAlternativesCsv} disabled={exports.blocked !== null} title={exports.blocked ?? undefined}>
            {exports.alternativesLabel ?? 'Alternativas (CSV)'}
          </button>
        ) : null}
      </DropdownMenu>
    </div>
  );
}
