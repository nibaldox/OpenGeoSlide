// Aplicación: un solo documento activo bajo la misma cabecera (MB-E20, modelo A fase 2). El documento es un talud
// (`SlopeDocument`, con el editor) o un muro (`WallApp`); cada uno se descarga al activarse y el otro no se carga. La URL
// refleja el tipo: `?herramienta=muros` con un muro y sin parámetro con un talud (los enlaces viejos siguen abriendo un
// muro). Aquí solo viven la cabecera, la Ayuda, la guía (su estado) y el cambio de documento; el código de cada tipo está
// en `slope/` y en `wall/`.

import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import './App.css';
import './ui/targets.css';
import './editor/app/shell/shell.css';
import type { HeaderSlots } from './editor/EditorApp';
import { DEFAULT_VIEW, type ViewId } from './editor/app/shell/views';
import { headerSubtitle, kindFromSearch, searchForKind, type AppKind, type SlopeOpen, type WallInitial } from './appKind';
import { autoOpenTour, initialTour, tourReducer } from './onboarding/tour';
import { BrandMark } from './ui/BrandMark';
import { ConfirmHost } from './ui/ConfirmDialog';
import { IconHelp } from './ui/icons';
import { InstallButton } from './ui/InstallButton';
import { ThemeToggle } from './ui/ThemeToggle';
import type { WallKind } from './wall/types';

// Los tres documentos y la Ayuda se cargan con `lazy`: la ruta de un tipo no descarga el código del otro.
const SlopeDocument = lazy(() => import('./slope/SlopeDocument').then((m) => ({ default: m.SlopeDocument })));
const WallApp = lazy(() => import('./wall/WallApp').then((m) => ({ default: m.WallApp })));
const HelpDialog = lazy(() => import('./ui/HelpDialog').then((m) => ({ default: m.HelpDialog })));

/**
 * Contrato con `WallApp` (MB-E20 punto 3): `initial` lo lee al montarse y `onSwitchToSlope` lo llama tras confirmar el
 * descarte. Se pasa como objeto aparte para que el contrato quede en un solo sitio hasta que `WallAppProps` lo declare.
 */
interface WallSideContract {
  initial?: WallInitial;
  onSwitchToSlope?: (open: SlopeOpen | null) => void;
}

export default function App() {
  // Documento activo: el que pide la URL al cargar; después lo cambian los menús, y la URL lo sigue.
  const [kind, setKind] = useState<AppKind>(() => kindFromSearch(window.location.search));
  // Tipo del muro que se ve (lo informa `WallApp`): `undefined` mientras no lo dice, `null` si no es un tipo admitido.
  const [wallType, setWallType] = useState<WallKind | null | undefined>(undefined);
  const [wallInit, setWallInit] = useState<WallInitial | undefined>(undefined);
  const [slopeInit, setSlopeInit] = useState<SlopeOpen | undefined>(undefined);
  // Vista del talud: vive aquí porque la guía y la Ayuda la necesitan (la guía solo se ofrece en las vistas del editor).
  const [view, setView] = useState<ViewId>(DEFAULT_VIEW);
  // Nodos de la cabecera donde el documento pone el chip de estado y los menús «Archivo» y «Exportar» (portal).
  const [chipNode, setChipNode] = useState<HTMLElement | null>(null);
  const [menuNode, setMenuNode] = useState<HTMLElement | null>(null);
  const headerSlots = useMemo<HeaderSlots>(() => ({ chip: chipNode, menus: menuNode }), [chipNode, menuNode]);

  // La URL refleja el documento activo sin entrada nueva en el historial. Solo toca el parámetro `herramienta`.
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if ((kind === 'wall') === (kindFromSearch(search) === 'wall')) return;
    window.history.replaceState(window.history.state, '', `${pathname}${searchForKind(search, kind)}${hash}`);
  }, [kind]);

  // Guía de primera visita y ayuda (UX-12). La guía no es modal: se abre sola solo la primera vez (`ogs.onboarding.v1`) y se
  // reabre desde «Ayuda ▸ Recorrido guiado». Señala piezas del editor: solo se ofrece con un talud activo, en sus vistas.
  const editing = kind === 'slope' && view !== 'cases';
  const [tour, dispatchTour] = useReducer(tourReducer, undefined, initialTour);
  const [tourFocus, setTourFocus] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      /* sin almacenamiento */
    }
    if (autoOpenTour(storage, { editing })) {
      setTourFocus(false);
      dispatchTour({ type: 'open' });
    }
  }, [editing]);
  // En «Casos de verificación», o con un muro, la guía no tiene destino y se cierra.
  useEffect(() => {
    if (!editing) dispatchTour({ type: 'skip' });
  }, [editing]);
  const skipTour = useCallback(() => dispatchTour({ type: 'skip' }), []);
  const nextStep = useCallback(() => dispatchTour({ type: 'next' }), []);
  const prevStep = useCallback(() => dispatchTour({ type: 'prev' }), []);
  const helpFallback = useCallback(() => helpButtonRef.current, []);
  const startTourFromHelp = (): void => {
    setHelpOpen(false);
    setTourFocus(true);
    // Los destinos de la guía (HUD, paleta, pie de acción) están en «Lienzo»: se vuelve a esa vista para que existan.
    setView('canvas');
    dispatchTour({ type: 'open' });
  };

  // Cambio de documento. Cada lado confirma antes el descarte de sus cambios y luego llama aquí.
  const switchToWall = useCallback((init: WallInitial) => {
    setWallInit(init);
    setWallType(undefined);
    setKind('wall');
  }, []);
  const switchToSlope = useCallback((open: SlopeOpen | null) => {
    setSlopeInit(open ?? undefined);
    setView(DEFAULT_VIEW);
    setKind('slope');
  }, []);
  const wallContract: WallSideContract = { initial: wallInit, onSwitchToSlope: switchToSlope };

  return (
    // `wall-page` solo con un muro: `wall/wall.css` la usa para que las vistas ocultas (`hidden`) no se vean.
    <div className={kind === 'wall' ? 'app ua-app wall-page' : 'app ua-app'} lang="es">
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>
      <header className="app-header ua-header">
        <div className="app-brand ua-brand">
          <BrandMark />
          <div className="ua-brand-text">
            <h1>OpenGeoSlide</h1>
            <p className="app-sub">{headerSubtitle(kind, wallType)}</p>
          </div>
        </div>
        <div className="ua-chip-slot" ref={setChipNode} />
        <div className="ua-header-actions">
          <InstallButton />
          <button
            type="button"
            ref={helpButtonRef}
            className="help-button gs-btn"
            aria-haspopup="dialog"
            onClick={() => {
              skipTour();
              setHelpOpen(true);
            }}
          >
            <IconHelp size={16} />
            <span className="ua-btn-label">Ayuda</span>
          </button>
          <ThemeToggle />
          <div className="ua-menu-slot" ref={setMenuNode} />
        </div>
      </header>

      {kind === 'slope' ? (
        <Suspense fallback={<p role="status">Cargando el editor…</p>}>
          <SlopeDocument
            view={view}
            onViewChange={setView}
            headerSlots={headerSlots}
            initialOpen={slopeInit}
            onSwitchToWall={switchToWall}
            tour={{
              open: tour.open && editing,
              index: tour.index,
              focusOnOpen: tourFocus,
              onNext: nextStep,
              onPrev: prevStep,
              onSkip: skipTour,
              fallbackFocus: helpFallback,
            }}
          />
        </Suspense>
      ) : (
        <Suspense fallback={<p role="status">Cargando el diseño de muros…</p>}>
          <WallApp headerSlots={headerSlots} onKindChange={setWallType} {...wallContract} />
        </Suspense>
      )}

      {helpOpen ? (
        <Suspense fallback={null}>
          {/* Con un muro activo no hay guía: la Ayuda no ofrece «Recorrido guiado». */}
          <HelpDialog onClose={() => setHelpOpen(false)} onStartTour={kind === 'slope' ? startTourFromHelp : undefined} />
        </Suspense>
      ) : null}
      {/* Único anfitrión de `useConfirm()`: todas las confirmaciones de la aplicación pasan por aquí. */}
      <ConfirmHost />
    </div>
  );
}
