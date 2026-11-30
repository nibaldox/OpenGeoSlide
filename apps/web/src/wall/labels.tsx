// Rótulos y regiones de la herramienta de muros (MB-F0A, U-09 y U-13): un rótulo sin código del contrato (el código va en
// `title`) y el contenedor enfocable de una tabla que puede desplazarse. Solo pinta; la lógica está en methods.ts.

import { useRef, type ReactNode } from 'react';
import { splitCode } from './methods';
import { useScrollable } from './scrollable';

/** Subíndices: lo que sigue a «_» (hasta el primer carácter que no es letra, cifra o coma entre ellas) va en `<sub>`. */
const SUBSCRIPT = /_([\p{L}\p{N}]+(?:,[\p{L}\p{N}]+)*)/gu;

/**
 * Texto con subíndices (MB-F0A, pendiente visual de MB-E16): `M_W` se ve como M con W debajo, y no con el guion bajo. Igual
 * que `Sym` de Results.tsx, pero para rótulos y ecuaciones enteras (`K_P,c`, `k_h,lím`).
 */
export function Sub({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(SUBSCRIPT)) {
    const at = m.index ?? 0;
    parts.push(text.slice(last, at));
    parts.push(<sub key={at}>{m[1]}</sub>);
    last = at + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

/** Rótulo visible sin los códigos del contrato; los códigos quedan en `title` (U-13). Con subíndices. */
export function Label({ text }: { text: string }) {
  const { text: plain, codes } = splitCode(text);
  if (codes.length === 0) return <Sub text={plain} />;
  return (
    <span title={codes.join(', ')}>
      <Sub text={plain} />
    </span>
  );
}

/**
 * Contenedor de una tabla o bloque con desplazamiento propio (U-09). Solo si desborda, recibe `role=region`, `tabIndex=0` y
 * su nombre accesible (axe `scrollable-region-focusable`); una tabla angosta no suma paradas de tabulación. `name` es el
 * título de la tabla, sin códigos, y debe ser único en la página.
 */
export function ScrollRegion({ name, children }: { name: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollable = useScrollable(ref);
  return (
    <div
      ref={ref}
      className="table-scroll wall-scroll"
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? splitCode(name).text : undefined}
      tabIndex={scrollable ? 0 : undefined}
    >
      {children}
    </div>
  );
}
