import { describe, expect, it } from 'vitest';
import {
  FIGURE_DEFAULT_WIDTH_PX,
  FIGURE_MAX_WIDTH_PX,
  FIGURE_MIN_WIDTH_PX,
  figureWidthPx,
} from './figureWidth';

describe('figureWidthPx: el ancho que se pide a una figura', () => {
  it('sigue al contenedor dentro del intervalo y redondea hacia abajo', () => {
    expect(figureWidthPx(500)).toBe(500);
    expect(figureWidthPx(512.9)).toBe(512);
  });

  it('nunca pide menos que el mínimo ni más que el máximo', () => {
    expect(figureWidthPx(120)).toBe(FIGURE_MIN_WIDTH_PX);
    expect(figureWidthPx(5000)).toBe(FIGURE_MAX_WIDTH_PX);
    expect(FIGURE_MIN_WIDTH_PX).toBeLessThan(FIGURE_MAX_WIDTH_PX);
  });

  it('antes de medir (o con un valor que no sirve) usa el ancho por omisión', () => {
    expect(figureWidthPx(undefined)).toBe(FIGURE_DEFAULT_WIDTH_PX);
    expect(figureWidthPx(null)).toBe(FIGURE_DEFAULT_WIDTH_PX);
    expect(figureWidthPx(0)).toBe(FIGURE_DEFAULT_WIDTH_PX);
    expect(figureWidthPx(-40)).toBe(FIGURE_DEFAULT_WIDTH_PX);
    expect(figureWidthPx(Number.NaN)).toBe(FIGURE_DEFAULT_WIDTH_PX);
    expect(figureWidthPx(Number.POSITIVE_INFINITY)).toBe(FIGURE_DEFAULT_WIDTH_PX);
  });

  it('el valor por omisión está dentro del intervalo', () => {
    expect(FIGURE_DEFAULT_WIDTH_PX).toBeGreaterThanOrEqual(FIGURE_MIN_WIDTH_PX);
    expect(FIGURE_DEFAULT_WIDTH_PX).toBeLessThanOrEqual(FIGURE_MAX_WIDTH_PX);
  });
});
