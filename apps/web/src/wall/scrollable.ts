// Regiones con desplazamiento enfocables solo si de verdad desbordan (MB-F0A, U-09). Una tabla angosta no es región: no
// recibe `tabIndex`, `role` ni nombre. Una que desborda sí (axe `scrollable-region-focusable`). Se mide al montar, al
// cambiar de tamaño el contenedor o su tabla (ResizeObserver) y al redimensionar la ventana.

import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** ¿Desborda el elemento en horizontal o, si tiene alto fijo, en vertical? (medido en px, con 1 px de tolerancia). */
export function isScrollable(el: { scrollWidth: number; clientWidth: number; scrollHeight: number; clientHeight: number }): boolean {
  return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
}

/**
 * `true` mientras `ref` desborda. Se vuelve a medir en cada pintado (cubre cambios de contenido), y un ResizeObserver sobre
 * el contenedor y sus hijos lo mantiene al día entre pintados.
 */
export function useScrollable<T extends HTMLElement>(ref: RefObject<T | null>): boolean {
  const [scrollable, setScrollable] = useState(false);
  const observer = useRef<ResizeObserver | null>(null);

  // Sin lista de dependencias: el contenido de la tabla cambia con el resultado (orden, «Mostrar todas»…).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setScrollable(isScrollable(el));
    if (observer.current === null && typeof ResizeObserver === 'function') {
      observer.current = new ResizeObserver(() => {
        if (ref.current) setScrollable(isScrollable(ref.current));
      });
    }
    if (observer.current) {
      observer.current.observe(el);
      for (const child of Array.from(el.children)) observer.current.observe(child);
    }
  });

  useLayoutEffect(() => {
    const onResize = (): void => {
      if (ref.current) setScrollable(isScrollable(ref.current));
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      observer.current?.disconnect();
      observer.current = null;
    };
  }, [ref]);

  return scrollable;
}
