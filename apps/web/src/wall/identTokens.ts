// Los tokens de identificadores del motor, compartidos, sin JSX, entre `SourceText` (la fuente de las hipótesis del berlinés y de la 0.2, `Results.tsx`) y `EngineText`
// (los textos del motor de la 0.3, `anchored/engineText.tsx`) (MB3-E16 E16-4, C3-2). Todo con el flag `u`: las letras no ASCII (`örnek_değer`, `según_el_ensayo_de_placa`)
// y los dígitos (`table_6`, `a1_b2`) no se parten a medias. Sin lookbehind (Safari < 16.4): el borde izquierdo lo da la alternativa final, que se traga la palabra entera
// (`[\p{L}\p{N}][\p{L}\p{N}\p{M}]*`) para que ningún token empiece a la mitad de una palabra. `\p{M}` (MB3-E17 E17-4): una marca combinante (`fácil_değer` en NFD) no corta la palabra.

/** Un identificador: minúsculas y dígitos con «_» (`bond_ultimate_transfer`, `x_y`). */
export const IDENT = '\\p{Ll}[\\p{Ll}\\p{Nd}\\p{M}]*(?:_[\\p{Ll}\\p{Nd}][\\p{Ll}\\p{Nd}\\p{M}]*)*';
/** Índices de una ruta: `[1]`, y también `[]` (`ground.strata[].bond_ultimate_transfer`). */
export const INDEX = '(?:\\[\\d*\\])*';
/** Ruta con puntos: `wall.embedment.method`, `ground.strata[0].top_depth`, `interface.a_b`. */
export const PATH = `${IDENT}${INDEX}(?:\\.${IDENT}${INDEX})+`;
/** Ruta con corchetes: `rows[1]`. */
export const BRACKET_PATH = `${IDENT}(?:\\[\\d+\\])+`;
/** Palabra con «_», con mayúsculas y dígitos: `by_stratum`, `c_u`, `S_x`, `P_ap`. */
export const SNAKE_WORD = '[\\p{L}\\p{N}][\\p{L}\\p{N}\\p{M}]*(?:_[\\p{L}\\p{N}][\\p{L}\\p{N}\\p{M}]*)+';

/**
 * El regex de los tokens: `leading` (los que solo conoce el consumidor, como las comillas) y después `PATH`, `BRACKET_PATH` y `SNAKE_WORD`. El grupo 1 es el token;
 * lo que casa sin grupo 1 es una palabra tragada, que no es un token.
 */
export function tokenRegex(leading: readonly string[] = []): RegExp {
  return new RegExp(`(${[...leading, PATH, BRACKET_PATH, SNAKE_WORD].join('|')})|[\\p{L}\\p{N}][\\p{L}\\p{N}\\p{M}]*`, 'gu');
}

/** Un tramo del texto: texto corriente o un identificador (va en `<code>`). */
export interface Segment {
  text: string;
  code: boolean;
}

/** El texto partido en tramos: los tokens con `isCode(token)` y el texto que los separa; al unir los tramos sale el texto exacto. */
export function segments(text: string, re: RegExp, isCode: (token: string) => boolean): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m[1] === undefined || !isCode(m[1])) continue;
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), code: false });
    out.push({ text: m[1], code: true });
    last = at + m[1].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), code: false });
  return out;
}

const SNAKE_IDENT = new RegExp(`^${IDENT}$`, 'u');
const SOURCE_RE = tokenRegex();

/**
 * ¿Va en `<code>` en la fuente de una hipótesis? Una ruta con «_» (`interface.a_b`); una palabra en minúsculas con dos «_» o más (`builtin_w_shapes`) o con una sola y
 * de dos caracteres o más a su izquierda (`broms_with_active`, `table_6`, `a1_b2`, `örnek_değer`). Un símbolo con un subíndice (`P_ap`, `K_A`, `FS_min`, `γ_w`, `k_h`,
 * `ΔP_AE`, `c_a`, `x_1`) no lo es: conserva su `Sub`.
 */
function isSourceIdentifier(token: string): boolean {
  if (!token.includes('_')) return false;
  if (/[.[]/.test(token)) return true;
  if (!SNAKE_IDENT.test(token)) return false;
  const parts = token.split('_');
  return parts.length > 2 || [...parts[0]!.replace(/\p{M}/gu, '')].length >= 2;
}

/** La fuente de una hipótesis partida en tramos: los de `code` van en `<code>` y el resto con `Sub`. */
export function sourceSegments(text: string): Segment[] {
  return segments(text, SOURCE_RE, isSourceIdentifier);
}
