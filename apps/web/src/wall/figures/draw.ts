// Utilidades puras de las figuras de la Parte 2 (WC): escala declarada, formato con coma decimal y ticks redondos.
// Copia de las de geometry.ts (WA) que necesitan estas figuras; geometry.ts no se toca. Sin DOM ni React.

export const DPI = 96;
/**
 * MB-E30.3: una figura no se encoge bajo esta parte de su ancho de diseño (el `viewBox` escala la letra con ella). La letra más chica
 * es de 11 px (`.fig-num`): 11 × 0,92 ≥ 10 px. Si el hueco es más estrecho, la figura conserva este ancho y el hueco se desplaza.
 */
export const LEGIBLE_SCALE = 0.92;
/** `min-width` (px) de una figura de `designWidthPx` de ancho de `viewBox`. */
export const legibleMinWidth = (designWidthPx: number): number => Math.ceil(designWidthPx * LEGIBLE_SCALE);
export const INCH_M = 0.0254;
/** Denominadores de escala normalizados, de mayor a menor detalle (como en WA). */
export const SCALE_DENOMINATORS: readonly number[] = [50, 100, 200, 250, 500];
/**
 * Denominadores del voladizo (MB-P2E, punto 4): los de arriba con 1:75 entre 1:50 y 1:100. Solo el muro en voladizo los usa:
 * a 1024 × 768 el muro llegaba a 39 % del alto de la tarjeta con 1:100, y 1:75 lo lleva a ~52 %. La tablestaca y el resto
 * siguen con `SCALE_DENOMINATORS`.
 */
export const CANTILEVER_SCALE_DENOMINATORS: readonly number[] = [50, 75, 100, 200, 250, 500];
/** Longitudes redondas, en metros, para la barra de escala. */
export const BAR_LENGTHS_M: readonly number[] = [0.5, 1, 2, 5, 10, 20, 50, 100];
/** Fracción máxima del ancho de la figura que puede ocupar la barra. */
export const BAR_MAX_SHARE = 0.3;

export interface ScaleChoice {
  /** Denominador N de la escala 1:N. */
  denominator: number;
  /** `false` si ni 1:500 cabe: la figura se dibuja a 1:500 y se corta. */
  fits: boolean;
  /** Píxeles (a 100 %) por metro real a esta escala. */
  pxPerMeter: number;
  /** Tamaño de la caja a esta escala (px). */
  widthPx: number;
  heightPx: number;
  /** Barra de escala: longitud redonda en metros y su longitud en px. */
  bar: { meters: number; px: number };
}

/** Píxeles por metro real a escala 1:N, con 96 px por pulgada. */
export function pxPerMeterAt(denominator: number): number {
  return DPI / (INCH_M * denominator);
}

function barFor(pxPerMeter: number, widthPx: number): { meters: number; px: number } {
  const limit = widthPx * BAR_MAX_SHARE;
  let best = BAR_LENGTHS_M[0];
  for (const meters of BAR_LENGTHS_M) {
    if (meters * pxPerMeter <= limit) best = meters;
  }
  return { meters: best, px: best * pxPerMeter };
}

/** Mayor escala normalizada que hace caber la caja (metros) en el área (px). Si ni 1:500 cabe, `fits: false`. */
export function scaleFor(
  boxWidthM: number,
  boxHeightM: number,
  pxWidth: number,
  pxHeight: number,
  denominators: readonly number[] = SCALE_DENOMINATORS,
): ScaleChoice {
  for (const name of [boxWidthM, boxHeightM, pxWidth, pxHeight]) {
    if (!Number.isFinite(name) || name <= 0) throw new RangeError('scaleFor: las medidas deben ser finitas y mayores que 0');
  }
  let chosen = denominators[denominators.length - 1];
  let fits = false;
  for (const denominator of denominators) {
    const k = pxPerMeterAt(denominator);
    if (boxWidthM * k <= pxWidth && boxHeightM * k <= pxHeight) {
      chosen = denominator;
      fits = true;
      break;
    }
  }
  const pxPerMeter = pxPerMeterAt(chosen);
  const widthPx = boxWidthM * pxPerMeter;
  return {
    denominator: chosen,
    fits,
    pxPerMeter,
    widthPx,
    heightPx: boxHeightM * pxPerMeter,
    bar: barFor(pxPerMeter, widthPx),
  };
}

/** Número con coma decimal y `decimals` cifras. No finito → «—». */
export function formatDecimal(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(decimals).replace('.', ',');
}

/** Texto con subíndice: lo que sigue al primer «_» (hasta un espacio o paréntesis) va en subíndice. */
export interface SubscriptParts {
  base: string;
  sub: string | null;
  tail: string;
}

/** Separa «P_Ah = 37,5» en base «P», subíndice «Ah» y resto « = 37,5». Sin «_» no hay subíndice. */
export function splitSubscript(text: string): SubscriptParts {
  const m = /^(.*?)_([^\s()]+)(.*)$/s.exec(text);
  if (!m) return { base: text, sub: null, tail: '' };
  return { base: m[1], sub: m[2], tail: m[3] };
}

/** Lo que se ve de un texto con subíndices (sin el «_»): la base para medir su ancho. */
export function displayText(text: string): string {
  const p = splitSubscript(text);
  return p.base + (p.sub ?? '') + p.tail;
}

/** Transformación lineal de un dominio a un rango (`a → c`, `b → d`). */
export function linearMap(domain: [number, number], range: [number, number]): (value: number) => number {
  const [a, b] = domain;
  const [c, d] = range;
  const span = b - a;
  if (span === 0) return () => (c + d) / 2;
  return (value) => c + ((value - a) * (d - c)) / span;
}

/**
 * Paso «redondo» (1, 2 o 5 × 10ⁿ) que da unos `target` intervalos en `[min, max]`. El resultado se redondea a
 * 12 cifras significativas para que los múltiplos no arrastren ruido de coma flotante.
 */
export function niceStep(min: number, max: number, target = 5): number {
  const span = max - min;
  if (!(span > 0)) return 1;
  const raw = span / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const mantissa = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return Number((mantissa * magnitude).toPrecision(12));
}

/** Ticks redondos de `[min, max]` con el paso de `niceStep`, y el dominio ampliado a esos ticks. */
export function niceTicks(min: number, max: number, target = 5): { step: number; domain: [number, number]; ticks: number[] } {
  const step = niceStep(min, max, target);
  const lo = Math.floor(min / step + 1e-9);
  const hi = Math.ceil(max / step - 1e-9);
  const ticks: number[] = [];
  for (let k = lo; k <= hi; k += 1) ticks.push(Number((k * step).toPrecision(12)));
  return { step, domain: [ticks[0], ticks[ticks.length - 1]], ticks };
}

/** Mantisa de un valor con paso redondo: 1, 2 o 5 (para pruebas y para no mostrar ticks «raros»). */
export function roundMantissa(value: number): number | null {
  if (value === 0) return 0;
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  const mantissa = Math.abs(value) / 10 ** exponent;
  for (const m of [1, 2, 5, 10]) {
    if (Math.abs(mantissa - m) < 1e-9) return m;
  }
  return null;
}
