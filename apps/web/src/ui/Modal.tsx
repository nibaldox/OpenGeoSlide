// Diálogo modal nativo de la aplicación (`<dialog>` + `showModal()`), en un módulo propio y pequeño: lo usan los diálogos del editor
// (importar DXF y CSV, talud simple, proyecto, «Diseñar un muro desde este talud») y el del puente muro → talud (MB-E27), que la ruta de
// muros pide con `import()` y no debe arrastrar el código de importación del editor. `editor/app/ImportDialogs.tsx` lo reexporta.

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { restoreFocus } from './focusReturn';

/** Elemento que recibe el foco al abrir un `Modal`: el pedido, si sigue conectado; si no, el título. */
export function pickInitialFocus<T extends { isConnected: boolean }>(requested: T | null | undefined, title: T | null | undefined): T | null {
  if (requested?.isConnected) return requested;
  return title ?? null;
}

/**
 * Diálogo modal nativo (`<dialog>` + `showModal()`): el navegador atrapa el foco, deja inerte el resto de la página y cierra
 * con Esc (R7-03). El foco inicial va al título para que se lea antes que las incidencias, salvo que el diálogo pida otro
 * elemento con `initialFocus` (se enfoca justo tras `showModal()`, sin temporizadores); al cerrar, vuelve al botón que lo abrió.
 */
export function Modal({ title, onCancel, children, initialFocus }: {
  title: string;
  onCancel: () => void;
  children: ReactNode;
  /** Elemento que recibe el foco al abrir (por defecto, el título). Su ref ya está asignada cuando corre el efecto del diálogo. */
  initialFocus?: RefObject<HTMLElement | null>;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Quien tenía el foco al abrir. Se fija una sola vez, al montar: en desarrollo (StrictMode) el efecto corre dos veces y la segunda el foco
  // ya estaría en el diálogo, de modo que «volver al disparador» devolvería el foco a <body> (u3o_onboarding 11b).
  const [previous] = useState<HTMLElement | null>(() => (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null));
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    pickInitialFocus(initialFocus?.current, titleRef.current)?.focus();
    // Al desmontar, el navegador saca el diálogo de la capa superior y devuelve la inercia al resto de la página;
    // solo falta devolver el foco (`restoreFocus`). No se llama a `close()`: su evento `close` volvería a invocar `onCancel`.
    return () => {
      // Si el disparador ya no se puede enfocar (elemento de un menú cerrado, botón retirado), va al botón del menú o a #main-content:
      // el foco nunca cae en <body> (R9-11c).
      restoreFocus(null, previous, { preventScroll: true });
    };
  }, [previous]);
  return (
    <dialog
      ref={dialogRef}
      className="ea-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault(); // el estado de React decide cuándo desaparece
        onCancel();
      }}
      onClose={onCancel}
    >
      <h2 id={titleId} ref={titleRef} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}
