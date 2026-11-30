import { describe, expect, it } from 'vitest';
import { SHEET_BOTTOM, SHEET_TOP, sheetPileFrame } from './sheetPile';

// La altura del dibujo nunca pasa de maxHeightPx y el fondo de la tablestaca no queda cortado: el alto se calcula con
// las mismas constantes que pinta el componente.

describe('sheetPileFrame', () => {
  it('el alto del dibujo no pasa de maxHeightPx, para cualquier profundidad', () => {
    for (const zMax of [4.5, 5.0, 6.15, 8.2, 13.3]) {
      for (const max of [400, 560]) {
        expect(sheetPileFrame(zMax, max).height).toBeLessThanOrEqual(max);
      }
    }
  });

  it('el fondo de la tablestaca y la barra de 1 m caben dentro del dibujo', () => {
    const f = sheetPileFrame(8.2, 560);
    expect(f.bottomY + SHEET_BOTTOM).toBeLessThanOrEqual(f.height + 1e-9);
    expect(f.barY).toBeGreaterThan(f.bottomY);
    expect(f.barY + 4).toBeLessThanOrEqual(f.height);
  });

  it('la escala es la mayor 1:N de la lista que cabe, y la barra mide 1 m a esa escala', () => {
    const f = sheetPileFrame(8.2, 560);
    expect([50, 100, 200, 250, 500]).toContain(f.scale.denominator);
    expect(f.k).toBeCloseTo(f.scale.pxPerMeter, 12);
    expect(SHEET_TOP + 8.2 * f.k).toBeCloseTo(f.bottomY, 9);
  });

  it('con 560 px y la tablestaca de Das (zMax 9,4 m) la escala baja a 1:100 y el dibujo sigue dentro', () => {
    const f = sheetPileFrame(9.4, 560);
    expect(f.scale.denominator).toBe(100);
    expect(f.height).toBeLessThanOrEqual(560);
  });

  it('una profundidad no positiva es un error', () => {
    expect(() => sheetPileFrame(0, 560)).toThrow(RangeError);
  });
});
