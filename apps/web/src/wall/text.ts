// Texto compartido de la herramienta de muros (MB-E26): la mayúscula inicial y el signo menos tipográfico que usan la
// aplicación y el informe PDF. Puro: sin DOM ni jsPDF.

/**
 * Primera letra en mayúscula, para una frase del motor que empieza en minúscula («el muro…» → «El muro…»).
 *
 * Solo cambia la primera letra si la primera palabra es una palabra: dos o más letras latinas en minúscula, sin «_», «′»,
 * cifras ni letras griegas. Un símbolo no es una palabra, y su mayúscula es otro símbolo: «k_h = 0,550…» no pasa a
 * «K_h…», y «φ′ …», «δ_b …» y «q = 10…» quedan como están.
 */
export function capitalizeFirst(text: string): string {
  const word = /^\S+/.exec(text)?.[0] ?? '';
  const core = word.replace(/[.,;:!?)»"”]+$/u, '');
  if (!/^(?:(?=\p{Script=Latin})\p{Ll}){2,}$/u.test(core)) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** El signo menos tipográfico (U+2212). Los campos editables conservan el guion para poder escribir. */
export const MINUS = '\u2212';

/**
 * Un número negativo con el signo menos tipográfico: el guion que va pegado a una cifra, al principio del texto o tras un
 * espacio, un paréntesis, «;», «=» o «:». Un guion entre dos palabras o dos cifras («FHWA-IF-99-015», «2-3») no cambia.
 */
export function typographicMinus(text: string): string {
  return text.replace(/(^|[\s([;=:])-(?=\d)/g, `$1${MINUS}`);
}
