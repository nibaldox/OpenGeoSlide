// Página «Diseño de muros» (`?herramienta=muros`, MB-E1 y MB-E19): anfitrión del armazón del editor. Pone la cabecera de la
// aplicación (marca, «OpenGeoSlide», el subtítulo «Diseño de muros · <tipo>», un enlace «Taludes» al editor, el tema y las
// ranuras del chip de estado y de los menús); dentro, `WallApp` pinta la barra «Modelo», el área principal y la barra de
// estado. Toda la lógica vive en `wall/` (store, formularios, motor, lógica pura con prueba).

import { useMemo, useState } from 'react';
import { BrandMark } from '../ui/BrandMark';
import { ConfirmHost } from '../ui/ConfirmDialog';
import { IconCanvas } from '../ui/icons';
import { ThemeToggle } from '../ui/ThemeToggle';
import { WALL_EXAMPLES } from './examples';
import { KIND_TITLES } from './form02';
import { parseDocumentText } from './form';
import { wallKind, type WallKind } from './types';
import { WallApp, type WallHeaderSlots } from './WallApp';

export default function WallPage() {
  // Nodos de la cabecera donde `WallApp` pone el chip de estado y los menús (un portal, como el editor en `App`).
  const [chipNode, setChipNode] = useState<HTMLElement | null>(null);
  const [menuNode, setMenuNode] = useState<HTMLElement | null>(null);
  const slots = useMemo<WallHeaderSlots>(() => ({ chip: chipNode, menus: menuNode }), [chipNode, menuNode]);
  // Tipo del documento que se ve, para el subtítulo de la cabecera.
  const [kind, setKind] = useState<WallKind | null>(() => {
    const parsed = parseDocumentText(WALL_EXAMPLES[0].text);
    return parsed.ok ? wallKind(parsed.doc) : null;
  });

  return (
    <div className="app ua-app wall-page" lang="es">
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>
      <header className="app-header ua-header">
        <div className="app-brand ua-brand">
          <BrandMark />
          <div className="ua-brand-text">
            <h1>OpenGeoSlide</h1>
            <p className="app-sub">Diseño de muros · {kind === null ? 'Tipo no admitido' : KIND_TITLES[kind]}</p>
          </div>
        </div>
        <div className="ua-chip-slot" ref={setChipNode} />
        <div className="ua-header-actions">
          <a className="gs-btn ua-taludes-link" href="./" title="Editor de taludes">
            <IconCanvas size={16} />
            <span className="ua-btn-label">Taludes</span>
          </a>
          <ThemeToggle />
          <div className="ua-menu-slot" ref={setMenuNode} />
        </div>
      </header>

      <WallApp headerSlots={slots} onKindChange={setKind} />
      {/* Único anfitrión de `useConfirm()` en la herramienta de muros. */}
      <ConfirmHost />
    </div>
  );
}
