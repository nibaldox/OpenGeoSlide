// M2-WB: formato de las cifras probabilísticas (coma decimal, cifras significativas, PoF con conteo 0).
import { describe, expect, it } from 'vitest';
import { cdfOneLabel, cdfOneReading, count, fixed, percent, pofCountText, raw, sig, wilsonText } from './format';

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
