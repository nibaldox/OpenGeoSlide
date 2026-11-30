// Bloque «Nuevo» del menú «Archivo», igual en el talud y en el muro (MB-E22.1): el rótulo «Nuevo» (sección, no un botón),
// «Talud vacío» con su nota, «Talud simple…» y «Muro», un disclosure con `aria-expanded` que despliega los cuatro tipos de muro
// (sin «Nuevo:», sangrados, con guía vertical). Solo depende de `appKind` y `wall/types` (carga diferida, MB-E20.4): nunca del
// editor ni de `WallApp`. Lo usan `EditorApp` (talud) y `WallMenus` (muro).

import { useId, useState } from 'react';
import './NewDocumentItems.css';
import { WALL_TYPE_TITLES } from '../appKind';
import { WALL_KINDS, type WallKind } from '../wall/types';
import { IconChevronDown } from './icons';

export interface NewDocumentItemsProps {
  /** «Talud vacío»: el modelo vacío del talud (sin regiones, para dibujarlas). */
  onEmptySlope: () => void;
  /** «Talud simple…»: abre el diálogo de talud simple. */
  onSimpleSlope: () => void;
  /** Un tipo de muro: documento nuevo con su plantilla. Sin él, no hay «Muro» (un talud sin la herramienta de muros). */
  onNewWall?: (kind: WallKind) => void;
}

export function NewDocumentItems({ onEmptySlope, onSimpleSlope, onNewWall }: NewDocumentItemsProps) {
  const base = useId();
  const headId = `${base}-head`;
  const emptyNoteId = `${base}-empty-note`;
  const kindsId = `${base}-kinds`;
  const [open, setOpen] = useState(false);
  return (
    <div role="group" aria-labelledby={headId} className="nd-new">
      {/* El rótulo de sección sigue el estilo de «Ejemplos destacados» (`ex-heading`): no es un botón. */}
      <span id={headId} className="nd-heading">
        Nuevo
      </span>
      <button type="button" onClick={onEmptySlope} aria-describedby={emptyNoteId}>
        Talud vacío
      </button>
      <span id={emptyNoteId} className="dd-note">
        sin regiones, para dibujarlas
      </span>
      <button type="button" onClick={onSimpleSlope}>
        Talud simple…
      </button>
      {onNewWall ? (
        <>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={kindsId}
            onClick={(e) => {
              e.stopPropagation(); // el menú cierra con los clics de sus botones: este solo despliega la lista
              setOpen((o) => !o);
            }}
          >
            Muro{' '}
            {/* El ícono gira: abajo, desplegado; a la derecha, plegado. Sin dingbats en el nombre (A12). */}
            <span aria-hidden="true" className="nd-chevron" style={{ transform: open ? 'none' : 'rotate(-90deg)' }}>
              <IconChevronDown size={14} />
            </span>
          </button>
          {open ? (
            <div id={kindsId} role="group" aria-label="Tipo de muro" className="nd-kinds">
              {WALL_KINDS.map((k) => (
                <button key={k} type="button" onClick={() => onNewWall(k)}>
                  {WALL_TYPE_TITLES[k]}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
