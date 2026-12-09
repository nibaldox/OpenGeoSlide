// Los textos del motor, tal como los escribe el motor (MB3-E13 U-08): ni `Sub` ni ninguna otra transformación los toca, porque `Sub` convertía `_xxx` en un subíndice y
// mutilaba los identificadores («bond_exceeds_max» se veía «bondₑₓcₑₑ𝒹ₛₘₐₓ»). Lo único que se hace es poner en `<code>` lo que es un identificador: las palabras con «_»
// (`by_stratum`, `c_u`), las rutas con puntos o corchetes (`wall.embedment.method`, `anchors.rows[1]`) y los valores entre comillas rectas, entre «» sin espacios o entre acentos graves (`"das_chang"`,
// `` `top_depth` ``). El texto visible sin las etiquetas es el mensaje del motor, carácter por carácter. `Sub` queda solo para los rótulos propios (z_w, γ′…).
//
// `engineSegments` es puro y se prueba en Node; `EngineText` solo lo pinta. Lo usan el editor, los Resultados, el Lienzo y el diálogo del puente.

import { Fragment, type ReactNode } from 'react';
import { segments, tokenRegex, type Segment } from '../identTokens';

/** Un tramo del mensaje: texto corriente o un identificador (va en `<code>`). */
export type EngineSegment = Segment;

// Los identificadores (palabras con «_», rutas con puntos o corchetes) los comparte con `SourceText` `wall/identTokens.ts` (MB3-E16 E16-4); aquí van los valores entre comillas.
const TOKEN = tokenRegex([
  '"(?:[^"\\\\]|\\\\.)*"', // «"das_chang"», también con comillas escapadas dentro
  '«[^\\s«»]+»', // «medium_dense», «sand»: un valor entre comillas angulares sin espacios (con espacios es prosa)
  '`[^`]*`', // los nombres de campo y de variante del esquema
]);

/** El mensaje partido en texto corriente e identificadores; al unir los tramos sale el mensaje exacto. */
export function engineSegments(message: string): EngineSegment[] {
  return segments(message, TOKEN, () => true);
}

/** Un mensaje del motor con sus identificadores en `<code>`. */
export function EngineText({ text }: { text: string }): ReactNode {
  return (
    <>
      {engineSegments(text).map((s, i) => (s.code ? <code key={i}>{s.text}</code> : <Fragment key={i}>{s.text}</Fragment>))}
    </>
  );
}
