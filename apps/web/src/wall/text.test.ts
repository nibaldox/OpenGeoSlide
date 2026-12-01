import { describe, expect, it } from 'vitest';
import { capitalizeFirst, MINUS, typographicMinus } from './text';

describe('capitalizeFirst (MB-E26.3)', () => {
  it('una palabra pasa a mayúscula inicial', () => {
    expect(capitalizeFirst('el muro no cumple')).toBe('El muro no cumple');
    expect(capitalizeFirst('debe ser positivo')).toBe('Debe ser positivo');
    expect(capitalizeFirst('más de un estrato')).toBe('Más de un estrato');
  });

  it('un símbolo no es una palabra: k_h, φ′, δ_b y q quedan como están', () => {
    expect(capitalizeFirst('k_h = 0,550 supera el límite')).toBe('k_h = 0,550 supera el límite');
    expect(capitalizeFirst('φ′ debe estar entre 0 y 90')).toBe('φ′ debe estar entre 0 y 90');
    expect(capitalizeFirst('δ_b mayor que φ′')).toBe('δ_b mayor que φ′');
    expect(capitalizeFirst('q = 10 kPa')).toBe('q = 10 kPa');
  });

  it('sin «_», «′», cifras ni griegas en la primera palabra; lo que ya está en mayúscula o vacío no cambia', () => {
    expect(capitalizeFirst('kh = 0,5')).toBe('Kh = 0,5');
    expect(capitalizeFirst('k1 = 2')).toBe('k1 = 2');
    expect(capitalizeFirst('γ debe ser positivo')).toBe('γ debe ser positivo');
    expect(capitalizeFirst('Muro')).toBe('Muro');
    expect(capitalizeFirst('')).toBe('');
    expect(capitalizeFirst('el, muro')).toBe('El, muro');
  });
});

describe('typographicMinus (MB-E26.5)', () => {
  it('un negativo usa U+2212', () => {
    expect(typographicMinus('-0,05')).toBe(`${MINUS}0,05`);
    expect(typographicMinus('k_v -0,05 · 2 métodos')).toBe(`k_v ${MINUS}0,05 · 2 métodos`);
    expect(typographicMinus('(-3,2 m)')).toBe(`(${MINUS}3,2 m)`);
    expect(typographicMinus('z = -1')).toBe(`z = ${MINUS}1`);
  });

  it('un guion entre palabras o cifras no cambia', () => {
    expect(typographicMinus('FHWA-IF-99-015')).toBe('FHWA-IF-99-015');
    expect(typographicMinus('2-3 m')).toBe('2-3 m');
    expect(typographicMinus('Mononobe-Okabe')).toBe('Mononobe-Okabe');
    expect(MINUS).toBe('−');
  });
});
