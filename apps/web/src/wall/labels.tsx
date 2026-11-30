// Rótulos y regiones de la herramienta de muros (MB-F0A, U-09 y U-13): un rótulo sin código del contrato (el código va en
// `title`) y el contenedor enfocable de una tabla que puede desplazarse. Solo pinta; la lógica está en methods.ts.

import type { ReactNode } from 'react';
import { splitCode } from './methods';

/** Rótulo visible sin los códigos del contrato; los códigos quedan en `title` (U-13). */
export function Label({ text }: { text: string }) {
  const { text: plain, codes } = splitCode(text);
  if (codes.length === 0) return <>{plain}</>;
  return <span title={codes.join(', ')}>{plain}</span>;
}

/**
 * Contenedor de una tabla o bloque con desplazamiento propio (U-09): recibe el foco del teclado y tiene nombre accesible
 * (axe `scrollable-region-focusable`). `name` es el título de la tabla, sin códigos, y debe ser único en la página.
 */
export function ScrollRegion({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="table-scroll wall-scroll" role="region" aria-label={splitCode(name).text} tabIndex={0}>
      {children}
    </div>
  );
}
