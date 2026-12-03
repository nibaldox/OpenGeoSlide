// M2-WB: formato de las cifras probabilísticas (coma decimal, cifras significativas, PoF con conteo 0).
import { describe, expect, it } from 'vitest';
import { cdfOneLabel, cdfOneReading, count, fixed, fixedNonZero, limitsText, percent, pofCountText, raw, sig, trimmedNonZero, wilsonText } from './format';

describe('formato probabilístico', () => {
  it('fixed: coma decimal, sin signo en un cero redondeado y «—» sin valor', () => {
    expect(fixed(1.33709, 3)).toBe('1,337');
    expect(fixed(-0.0001, 3)).toBe('0,000');
    expect(fixed(null)).toBe('—');
    expect(fixed(Number.NaN)).toBe('—');
  });

  it('sig: 3 cifras significativas y exponente fuera de [1e-3, 1e7)', () => {
    expect(sig(0.0017582264429853202)).toBe('0,00176');
    expect(sig(3.624348391596026e-25)).toBe('3,62e-25');
    expect(sig(0)).toBe('0');
    expect(sig(2.918566121944441)).toBe('2,92');
  });

  it('percent: la PoF en porcentaje; las muy pequeñas no se redondean a 0', () => {
    expect(percent(0.0025)).toBe('0,25 %');
    expect(percent(0.7193830760838663)).toBe('71,9 %');
    expect(percent(3.624348391596026e-25)).toBe('3,62e-23 %');
  });

  it('count: entero sin separador de miles (Node y Chrome no coinciden en el agrupado)', () => {
    expect(count(2000)).toBe('2000');
    expect(count(100000)).toBe('100000');
  });

  it('PoF con conteo 0: «0 de N muestras con FS < 1: PoF < 3/N = …», nunca «0 %»', () => {
    const t = pofCountText({ count: 0, value: 0, ci_low: 0, ci_high: 0.0038, upper_bound: 0.003 }, 1000);
    expect(t).toBe('0 de 1000 muestras con FS < 1: PoF < 3/1000 = 0,3 %');
    expect(t).not.toMatch(/(^|\s)0 %/);
  });

  it('PoF con conteo > 0 y su intervalo de Wilson', () => {
    const pof = { count: 5, value: 0.0025, ci_low: 0.0010683087284139143, ci_high: 0.005839153316432755 };
    expect(pofCountText(pof, 2000)).toBe('5 de 2000 muestras con FS < 1: PoF = 0,25 %');
    expect(wilsonText(pof)).toBe('IC 95 % de Wilson: 0,107 % a 0,584 %');
  });

  it('raw: sin redondeo y con punto; vacío si no es finito', () => {
    expect(raw(2.569194281369461)).toBe('2.569194281369461');
    expect(raw(null)).toBe('');
    expect(raw(Number.POSITIVE_INFINITY)).toBe('');
  });

  it('E19d.2: la CDF con conteo 0 rotula la cota 3/N, nunca «= 0 %» ni «vale 0 %»', () => {
    const zero = { n: 500, bound: 0.006 };
    expect(cdfOneLabel(0, zero)).toBe('P(FS < 1) < 3/500 = 0,6 %');
    expect(cdfOneReading(0, zero)).toBe('En las 500 muestras ninguna tuvo FS < 1 (cota 3/500 = 0,6 %)');
    for (const t of [cdfOneLabel(0, zero), cdfOneReading(0, zero)]) expect(t).not.toMatch(/= 0 %|vale 0 %/);
  });

  it('E19d.2: con conteo > 0 el rótulo y la lectura son los de siempre', () => {
    expect(cdfOneLabel(0.993, null)).toBe('P(FS < 1) = 99,3 %');
    expect(cdfOneLabel(1, null)).toBe('P(FS < 1) = 100 %');
    expect(cdfOneReading(0.5, null)).toBe('En FS = 1 la CDF vale 50 %');
  });
});

// E19e.3 (R-F-03): una σ positiva nunca se muestra como 0 y dos límites distintos nunca se muestran iguales.
describe('E19e.3: σ y límites visibles', () => {
  // Las ventanas angostas de la lente: [50(1 − w); 50(1 + w)] con w de 1e-5 a 1e-9; σ de una uniforme = ancho/√12.
  const windows = [1e-5, 1e-6, 1e-7, 1e-8, 1e-9];

  it('fixedNonZero: igual que fixed salvo que una cifra positiva que se redondearía a 0 sale con cifras significativas', () => {
    expect(fixedNonZero(2.5491, 4)).toBe(fixed(2.5491, 4));
    expect(fixedNonZero(0.0123, 4)).toBe('0,0123');
    expect(fixed(5.773502693728714e-6, 4)).toBe('0,0000'); // el defecto que se corrige
    expect(fixedNonZero(5.773502693728714e-6, 4)).toBe('5,77e-6');
    expect(fixedNonZero(0, 4)).toBe('0,0000'); // un cero verdadero sigue siendo cero
    expect(fixedNonZero(-4e-8, 4)).toBe('-4,00e-8');
    expect(fixedNonZero(null, 4)).toBe('—');
  });

  it('trimmedNonZero: sin ceros finales para lo ordinario y notación científica para lo que daría 0', () => {
    expect(trimmedNonZero(19.7317)).toBe('19,7317');
    expect(trimmedNonZero(18)).toBe('18');
    expect(trimmedNonZero(0)).toBe('0');
    expect(trimmedNonZero(1.4433756729e-6)).toBe('1,443e-6');
    for (const w of windows) expect(trimmedNonZero((100 * w) / Math.sqrt(12))).not.toMatch(/^0([,.]0*)?$/);
  });

  it('limitsText: las ventanas de ancho relativo 1e-5 a 1e-9 dan dos extremos distintos', () => {
    for (const w of windows) {
      const lo = 50 * (1 - w);
      const hi = 50 * (1 + w);
      const t = limitsText(lo, hi, true);
      const m = /^\[([^;]+); ([^\]]+)\] trunca$/.exec(t);
      expect(m, t).not.toBeNull();
      expect(m![1], t).not.toBe(m![2]);
      // y cada extremo se lee como el número que es (hasta la cifra que lo distingue)
      expect(Math.abs(Number(m![1]!.replace(',', '.')) - lo) / 50, t).toBeLessThan(w);
      expect(Math.abs(Number(m![2]!.replace(',', '.')) - hi) / 50, t).toBeLessThan(w);
    }
  });

  it('limitsText: sin ventana angosta no cambia (4 cifras)', () => {
    expect(limitsText(0, 89, false)).toBe('[0; 89]');
    expect(limitsText(undefined, undefined, false)).toBe('—');
    expect(limitsText(5e-324, undefined, false)).toBe('[0; +∞]');
    expect(limitsText(-15, 15, true)).toBe('[-15; 15] trunca');
    expect(limitsText(49, 51, true)).toBe('[49; 51] trunca');
  });
});
