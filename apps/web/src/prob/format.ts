// Formato de las cifras probabilísticas (M2-WB, F9.8): coma decimal, cifras significativas y la PoF siempre acompañada de su
// conteo. Lógica pura, sin React ni DOM: la comparten la tarjeta de resultados, el informe PDF y las pruebas.

import type { PofOut } from '../engine/types';

const integer = new Intl.NumberFormat('es', { useGrouping: false, maximumFractionDigits: 0 });
const decimals = (digits: number): Intl.NumberFormat => new Intl.NumberFormat('es', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
const fixedCache = new Map<number, Intl.NumberFormat>();

/** `value` con `digits` decimales fijos y coma decimal; «—» si no es un número finito. */
export function fixed(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  let f = fixedCache.get(digits);
  if (!f) {
    f = decimals(digits);
    fixedCache.set(digits, f);
  }
  // `-0,000` no es un resultado: un cero redondeado no lleva signo.
  const text = f.format(value);
  return /^-0(,0+)?$/.test(text) ? text.slice(1) : text;
}

/** `value` con hasta `digits` decimales y sin ceros finales: 19,7317 · 18 · 3,6 (valores con su unidad en las listas). «—» si no es finito. */
export function trimmed(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const text = new Intl.NumberFormat('es', { minimumFractionDigits: 0, maximumFractionDigits: digits, useGrouping: false }).format(value);
  return /^-0$/.test(text) ? '0' : text;
}

/** Entero sin separador de miles (muestras): 2000 → «2000», 100000 → «100000». Node y Chrome no coinciden en el agrupado de `es`, así que no se agrupa. */
export function count(value: number): string {
  return integer.format(value);
}

/**
 * `value` con `digits` cifras significativas; exponente («3,62e-25») fuera de [1e-3, 1e7). Es el formato de las PoF pequeñas (Φ(−β) con β = 10
 * da 4e-25): un redondeo a decimales fijos las mostraría como «0».
 */
export function sig(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs < 1e-3 || abs >= 1e7) return value.toExponential(digits - 1).replace('.', ',');
  return new Intl.NumberFormat('es', { maximumFractionDigits: 12, useGrouping: false }).format(Number(value.toPrecision(digits)));
}

/** Probabilidad en porcentaje con 3 cifras significativas: 0.0025 → «0,25 %». */
export function percent(p: number | null | undefined, digits = 3): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—';
  return `${sig(p * 100, digits)} %`;
}

/**
 * Texto de la PoF por conteo (F9.4, F9.8). Con conteo 0 no es «0 %»: dice cuántas muestras se miraron y la cota de la regla de tres
 * (`upper_bound` = 3/n): «0 de 1000 muestras con FS < 1: PoF < 3/1000 = 0,3 %».
 */
export function pofCountText(pof: PofOut, nValid: number): string {
  if (pof.count === 0) {
    const bound = pof.upper_bound ?? (nValid > 0 ? 3 / nValid : NaN);
    return `0 de ${count(nValid)} muestras con FS < 1: PoF < 3/${count(nValid)} = ${percent(bound)}`;
  }
  return `${count(pof.count)} de ${count(nValid)} muestras con FS < 1: PoF = ${percent(pof.value)}`;
}

/** Cota de la regla de tres de una CDF sin muestras con FS < 1 (E19d.2): `n` muestras válidas y `bound` = 3/n (o la `upper_bound` del motor). */
export interface ZeroCountBound {
  n: number;
  bound: number;
}

/**
 * Rótulo de la CDF en FS = 1 (E19d.2). Con conteo 0 no es «0 %»: «P(FS < 1) < 3/500 = 0,6 %»; con conteo > 0, «P(FS < 1) = 99,3 %».
 */
export function cdfOneLabel(atOne: number, zero: ZeroCountBound | null): string {
  return zero ? `P(FS < 1) < 3/${count(zero.n)} = ${percent(zero.bound)}` : `P(FS < 1) = ${percent(atOne)}`;
}

/** Lectura de la CDF en FS = 1 para el pie de la figura (E19d.2): «En FS = 1 la CDF vale 50 %» o «En las 500 muestras ninguna tuvo FS < 1 (cota 3/500 = 0,6 %)». */
export function cdfOneReading(atOne: number, zero: ZeroCountBound | null): string {
  return zero ? `En las ${count(zero.n)} muestras ninguna tuvo FS < 1 (cota 3/${count(zero.n)} = ${percent(zero.bound)})` : `En FS = 1 la CDF vale ${percent(atOne)}`;
}

/** Intervalo de Wilson al 95 % de la PoF por conteo. */
export function wilsonText(pof: PofOut): string {
  return `IC 95 % de Wilson: ${percent(pof.ci_low)} a ${percent(pof.ci_high)}`;
}

/** Número para un CSV o un atributo de datos: sin redondeo, con punto decimal (`null` y no finitos → cadena vacía). */
export function raw(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? '' : String(value);
}

/**
 * `fixed`, salvo que una cifra distinta de cero que se redondearía a 0 (σ de una ventana angosta: 5,8e-6 con 4 decimales sería «0,0000») sale
 * con 3 cifras significativas y exponente: una σ positiva nunca se muestra como 0 (E19e.3, R-F-03).
 */
export function fixedNonZero(value: number | null | undefined, digits = 4): string {
  if (value !== null && value !== undefined && Number.isFinite(value) && value !== 0 && Math.abs(value) < 10 ** (1 - digits)) return sig(value, 3);
  return fixed(value, digits);
}

/** `trimmed`, con la misma regla que `fixedNonZero`: lo positivo que daría 0 sale con 4 cifras significativas y exponente (E19e.3). */
export function trimmedNonZero(value: number | null | undefined, digits = 4): string {
  if (value !== null && value !== undefined && Number.isFinite(value) && value !== 0 && Math.abs(value) < 10 ** (1 - digits)) return sig(value, 4);
  return trimmed(value, digits);
}

/** Un límite del dominio de una variable con `digits` cifras: los extremos abiertos del motor son el siguiente flotante (5e-324 para «> 0», 1 − ε para «< 1»), que se leen como 0 y 1. */
function boundText(v: number | undefined, infinite: string, digits: number): string {
  if (v === undefined) return infinite;
  if (Math.abs(v) < 1e-300) return '0';
  return sig(v, digits);
}

/**
 * «[0; +∞]», «[0; 89]» o «[−15; 15] trunca»; «—» si la variable no tiene límites efectivos. Con 4 cifras significativas, salvo que los dos
 * extremos sean distintos y se lean iguales (ventana angosta: «[50; 50]»): entonces se agregan cifras hasta distinguirlos (E19e.3).
 */
export function limitsText(lower: number | undefined, upper: number | undefined, truncated: boolean): string {
  if (lower === undefined && upper === undefined) return '—';
  let digits = 4;
  let lo = boundText(lower, '−∞', digits);
  let hi = boundText(upper, '+∞', digits);
  if (lower !== undefined && upper !== undefined && lower < upper) {
    // Distintos y cada uno leído con un error menor que la décima parte de la distancia que los separa.
    const read = (t: string): number => Number(t.replace(',', '.'));
    const gap = upper - lower;
    const blurred = (): boolean => lo === hi || Math.abs(read(lo) - lower) > gap / 10 || Math.abs(read(hi) - upper) > gap / 10;
    while (blurred() && digits < 17) {
      digits += 1;
      lo = boundText(lower, '−∞', digits);
      hi = boundText(upper, '+∞', digits);
    }
  }
  return `[${lo}; ${hi}]${truncated ? ' trunca' : ''}`;
}

/** Cotas de la PoF con muestras fallidas (E19b.1): «entre 0,79 % y 1,5 %». */
export function boundsText(b: { low: number; high: number }): string {
  return `entre ${percent(b.low)} y ${percent(b.high)}`;
}
