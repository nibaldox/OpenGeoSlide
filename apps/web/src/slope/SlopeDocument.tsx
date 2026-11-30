// Documento del talud (MB-E20, modelo A fase 2): el motor del editor, `EditorApp`, la vista «Casos de verificación» y la guía.
// `App` lo carga con `lazy` solo cuando el talud es el documento activo: con un muro, este módulo y el motor del editor no se
// descargan. La cabecera (chip, menús, Ayuda) sigue en `App`; aquí solo se llena con portales, como con el muro.

import { useEffect, useMemo, useState } from 'react';
import type { SlopeOpen, WallInitial } from '../appKind';
import { getEngineClient } from '../engine/client';
import { userMessage } from '../engine/errors';
import type { EngineInfo } from '../engine/protocol';
import { EditorApp, type HeaderSlots } from '../editor/EditorApp';
import type { ViewId } from '../editor/app/shell/views';
import { GuidedTour } from '../onboarding/GuidedTour';
import { EngineIndicator } from '../ui/EngineIndicator';
import { CasesView } from './CasesView';

/** Estado de la guía que `App` posee (la cabecera la cierra al abrir la Ayuda). */
export interface SlopeTourProps {
  open: boolean;
  index: number;
  focusOnOpen: boolean;
  onNext: () => void;
  onPrev: () => void;
  onSkip: () => void;
  fallbackFocus: () => HTMLElement | null;
}

export interface SlopeDocumentProps {
  view: ViewId;
  onViewChange: (view: ViewId) => void;
  headerSlots: HeaderSlots;
  /** Un `.ogs.json` que llega desde el muro («Abrir»); sin él, el modelo inicial del editor. */
  initialOpen?: SlopeOpen;
  onSwitchToWall: (init: WallInitial) => void;
  tour: SlopeTourProps;
}

export function SlopeDocument({ view, onViewChange, headerSlots, initialOpen, onSwitchToWall, tour }: SlopeDocumentProps) {
  const client = useMemo(() => getEngineClient(), []);
  const [info, setInfo] = useState<EngineInfo | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    client
      .info()
      .then((data) => {
        if (alive) setInfo(data);
      })
      .catch((err: unknown) => {
        if (alive) setEngineError(userMessage(err));
      });
    return () => {
      alive = false;
    };
  }, [client]);

  const simulated = info?.name === 'mock';

  return (
    <>
      {/* Justo después de la cabecera en el orden de tabulación: la guía no mueve el foco al abrirse sola. */}
      <GuidedTour
        open={tour.open}
        index={tour.index}
        focusOnOpen={tour.focusOnOpen}
        onNext={tour.onNext}
        onPrev={tour.onPrev}
        onSkip={tour.onSkip}
        fallbackFocus={tour.fallbackFocus}
      />

      {/* Las cuatro vistas permanecen montadas dentro de `EditorApp`: al volver a «Lienzo» se conservan el modelo, el historial y los resultados. */}
      <EditorApp
        client={client}
        view={view}
        onViewChange={onViewChange}
        headerSlots={headerSlots}
        engineSlot={<EngineIndicator info={info} error={engineError} />}
        casesView={<CasesView client={client} info={info} />}
        initialOpen={initialOpen}
        onSwitchToWall={onSwitchToWall}
        sessionBanners={
          <>
            {/* El estado normal del motor es el indicador de la barra de estado; el modo simulado y los fallos de carga siguen visibles con su explicación. */}
            {simulated && (
              <div className="banner banner-sim" role="status">
                <strong>Motor simulado.</strong> Los resultados son aproximados (Fellenius, 30 dovelas) y no provienen de ogs-core.
                {info?.fallback_reason ? <span className="small"> Motivo: {info.fallback_reason}.</span> : null}
              </div>
            )}
            {engineError && (
              <div className="banner banner-error" role="alert">
                {engineError}
              </div>
            )}
          </>
        }
      />
    </>
  );
}
