// Subíndices reales (`<sub>`) para los rótulos de los casos de muro: lo que sigue a «_» (letras, cifras y comas entre ellas).
// Copia mínima de `Sub` de wall/labels.tsx, que no se importa para no arrastrar la página de muros a este módulo.

import type { ReactNode } from 'react';

const SUBSCRIPT = /_([\p{L}\p{N}]+(?:,[\p{L}\p{N}]+)*)/gu;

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

/** El mismo texto sin el «_» (para `aria-label` y `title`): `T_H1` queda «TH1», `M_máx` «Mmáx». */
export function plain(text: string): string {
  return text.replace(SUBSCRIPT, '$1');
}
