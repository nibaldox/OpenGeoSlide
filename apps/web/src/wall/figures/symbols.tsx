// Símbolos con subíndice para las figuras. Dentro de un <svg> el subíndice es un <tspan> con baseline-shift; en HTML
// (figcaption, leyenda) es un <sub>. Nunca mezclar: un <tspan> fuera de un <svg> no se pinta.

import { splitSubscript } from './draw';

/** Para usar dentro de un <text> de SVG. */
export function SymSvg({ text }: { text: string }) {
  const p = splitSubscript(text);
  return (
    <>
      {p.base}
      {p.sub !== null && (
        <tspan baselineShift="sub" fontSize="80%">
          {p.sub}
        </tspan>
      )}
      {p.tail}
    </>
  );
}

/** Para usar en HTML (pies, leyendas). */
export function SymHtml({ text }: { text: string }) {
  const p = splitSubscript(text);
  return (
    <>
      {p.base}
      {p.sub !== null && <sub>{p.sub}</sub>}
      {p.tail}
    </>
  );
}
