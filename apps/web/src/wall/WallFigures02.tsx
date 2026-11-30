// Hueco de las figuras a escala de un tipo de la versión 0.2 (MB-WE, Parte 2): `section[data-figures]` con el ancho que
// marca el contenedor, igual que WallFigures (MB-WD) para la Parte 1. El CSS oculta el hueco si no tiene hijos.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { figureWidthPx } from './figureWidth';

/** Sección de figuras de un tipo: `children` recibe el ancho máximo (px CSS) que pide el contenedor medido. */
export function FigureSection({ kind, children }: { kind: string; children: (maxWidthPx: number) => ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [width, setWidth] = useState<number | undefined>(undefined);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width;
      if (measured !== undefined) setWidth(measured);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={ref} data-figures data-kind={kind} className="wall-figures" aria-label="Figuras a escala">
      {children(figureWidthPx(width))}
    </section>
  );
}
