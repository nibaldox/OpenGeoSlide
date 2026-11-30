// «Archivo ▸ Nuevo ▸ Muro ▸» del talud (MB-E20 punto 2): el botón «Muro» despliega los cuatro tipos de muro dentro del menú, y
// cada tipo abre un documento nuevo con su plantilla. El botón no cierra el menú (el menú cierra con cualquier botón; aquí se
// corta la propagación del clic). La confirmación del descarte la hace `EditorApp` antes de llamar a `onNew`.

import { useId, useState } from 'react';
import { WALL_TYPE_TITLES } from '../../appKind';
import { IconChevronDown } from '../../ui/icons';
import { WALL_KINDS, type WallKind } from '../../wall/types';

export interface NewWallMenuProps {
  /** Un tipo de muro elegido: `EditorApp` confirma el descarte del talud y cambia de documento. */
  onNew: (kind: WallKind) => void;
}

export function NewWallMenu({ onNew }: NewWallMenuProps) {
  const base = useId();
  const noteId = `${base}-note`;
  const groupId = `${base}-group`;
  const [open, setOpen] = useState(false);
  return (
    <>
      <span id={noteId} className="dd-note">
        Muro: documento nuevo con la plantilla del tipo.
      </span>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={groupId}
        aria-describedby={noteId}
        onClick={(e) => {
          e.stopPropagation(); // el menú cierra con los clics de sus botones: este solo despliega la lista
          setOpen((o) => !o);
        }}
      >
        Muro{' '}
        {/* El ícono de la flecha gira: abajo, desplegado; a la derecha, plegado. Sin dingbats en el nombre (A12). */}
        <span aria-hidden="true" style={{ display: 'inline-block', transform: open ? 'none' : 'rotate(-90deg)' }}>
          <IconChevronDown size={14} />
        </span>
      </button>
      {open ? (
        <div id={groupId} role="group" aria-label="Tipo de muro" className="ea-new-wall">
          {WALL_KINDS.map((k) => (
            <button key={k} type="button" onClick={() => onNew(k)}>
              {WALL_TYPE_TITLES[k]}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
