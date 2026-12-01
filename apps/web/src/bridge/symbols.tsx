// Texto con símbolos de la aplicación: `k_v` se ve como k con v en subíndice real, y no con el guion bajo. Lo usan la tabla de los puentes
// (`BridgeTable`) y la Ayuda. Pequeño y sin dependencias, para que la Ayuda no cargue la tabla.

import type { ReactNode } from 'react';

/** Subíndices: lo que sigue a «_» (letras, cifras y comas entre ellas) va en `<sub>`. */
const SUBSCRIPT = /_([\p{L}\p{N}]+(?:,[\p{L}\p{N}]+)*)/gu;

/** Un texto con símbolos (`k_v`, `γ_sat`): subíndice real fuera de «…», literal dentro (un título o un archivo puede llevar «_»). */
export function symbolNodes(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  text.split(/(«[^»]*»)/).forEach((part, i) => {
    if (i % 2 === 1) {
      out.push(part);
      return;
    }
    let last = 0;
    for (const m of part.matchAll(SUBSCRIPT)) {
      const at = m.index ?? 0;
      out.push(part.slice(last, at), <sub key={`${i}-${at}`}>{m[1]}</sub>);
      last = at + m[0].length;
    }
    out.push(part.slice(last));
  });
  return out;
}
