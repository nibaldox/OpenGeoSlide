// Números de la tabla de comprobación frente a los valores publicados (B-04, RM1-B-04). Lógica pura, sin React: se prueba en Node.
//
// Un valor no nulo nunca se muestra como 0. El error y la tolerancia (en %) se muestran como siempre (dos decimales) mientras eso no da
// 0; más abajo, dos cifras significativas hasta 0,0001 % y, más abajo todavía, notación «1,36·10⁻⁶». El publicado se muestra con todas
// sus cifras significativas, sin redondeo.

const SUPERSCRIPT: Readonly<Record<string, string>> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

const ES = 'es';

function fixed(value: number, options: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(ES, options).format(value);
}

/** Un número en % con precisión adaptativa (ver el comentario del módulo). `null` o no finito: «—». */
export function formatCheckPercent(input: number | null | undefined): string {
  if (input === null || input === undefined || !Number.isFinite(input)) return '—';
  // Quita el ruido de coma flotante de la multiplicación por 100 (1e-6·100 = 0,00009999999999999999): 12 cifras bastan.
  const value = Number(input.toPrecision(12));
  if (value === 0) return '0';
  const a = Math.abs(value);
  // Lo que se ve distinto de cero con dos decimales se muestra igual que siempre (0,01 con dos decimales; 2 con «2»).
  const twoDecimals = fixed(value, { maximumFractionDigits: 2 });
  if (twoDecimals.replace(/^-/, '').replace('−', '') !== '0') return twoDecimals;
  // De 0,0001 % a 0,005 %: dos cifras significativas (0,0001 se ve como 0,0001).
  if (a >= 1e-4) return fixed(value, { maximumSignificantDigits: 2 });
  // Menos de 0,0001 %: notación científica con dos decimales en la mantisa, «1,36·10⁻⁶».
  const [mantissa, exponent] = value.toExponential(2).split('e');
  const sign = exponent !== undefined && exponent.startsWith('-') ? '-' : '';
  const digits = (exponent ?? '').replace('-', '').replace('+', '');
  const sup = `${sign}${digits}`
    .split('')
    .map((ch) => SUPERSCRIPT[ch] ?? ch)
    .join('');
  return `${(mantissa ?? '').replace('.', ',')}·10${sup}`;
}

/** El publicado de una comprobación con todas sus cifras significativas (`0,8184254`). `null` o no finito: «—». */
export function formatPublished(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  return fixed(value, { maximumSignificantDigits: 15 });
}
