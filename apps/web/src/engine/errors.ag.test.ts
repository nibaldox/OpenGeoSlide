// AG WEB-avisos (F10.8): los motivos de «sin superficie válida» del bloque AG (`pore_grid_outside` y `rapid_drawdown_non_finite_strength`) se
// traducen sin el código interno y con el consejo que lleva al control, como `tension_crack_not_reached` (E15l-16).
import { describe, expect, it } from 'vitest';
import { PORE_GRID_OUTSIDE_HINT, RD_NON_FINITE_HINT, engineSurfaceReason, humanizeEngineError } from './errors';

// Los textos son los del motor (`pore_grid_outside_reason` en lib.rs y `require_finite` en drawdown.rs).
const GRID_RAW = 'NoValidSurface: pore_grid_outside: la base de una dovela queda fuera de la envolvente de la grilla de presiones (outside = error)';
const FINITE_RAW =
  'NoValidSurface: rapid_drawdown_non_finite_strength: la dovela 3 de la etapa 2 tiene cohesion = inf; la resistencia no se puede calcular con estas entradas ' +
  '(¿una envolvente R con φ_r cerca de 90° y un c_r enorme?)';
const FINITE_SEARCH_RAW = `${FINITE_RAW} Candidata de la búsqueda: círculo (xc = 12, yc = 30, r = 22). La búsqueda se aborta: una resistencia no finita en una candidata impide afirmar que la crítica sea el mínimo del dominio (E20l §2)`;

describe('humanizeEngineError: los motivos del bloque AG', () => {
  it('pore_grid_outside: sin el código, con el detalle y el consejo de la grilla', () => {
    const text = humanizeEngineError(GRID_RAW);
    expect(text.startsWith('No hay ninguna superficie de deslizamiento válida: ')).toBe(true);
    expect(text).not.toContain('pore_grid_outside');
    expect(text).toContain('la base de una dovela queda fuera de la envolvente de la grilla de presiones');
    expect(text.endsWith(PORE_GRID_OUTSIDE_HINT)).toBe(true);
    expect(PORE_GRID_OUTSIDE_HINT).toMatch(/grilla/);
  });

  it('rapid_drawdown_non_finite_strength: sin el código y con el consejo de la envolvente R', () => {
    for (const raw of [FINITE_RAW, FINITE_SEARCH_RAW]) {
      const text = humanizeEngineError(raw);
      expect(text).not.toContain('rapid_drawdown_non_finite_strength');
      expect(text).toContain('la dovela 3 de la etapa 2');
      expect(text.endsWith(RD_NON_FINITE_HINT)).toBe(true);
    }
    expect(RD_NON_FINITE_HINT).toMatch(/c_r/);
    expect(RD_NON_FINITE_HINT).toMatch(/φ_r/);
  });

  it('un NoValidSurface sin esos motivos no cambia', () => {
    expect(humanizeEngineError('NoValidSurface: el círculo no corta el terreno')).toBe('No hay ninguna superficie de deslizamiento válida: el círculo no corta el terreno');
  });

  it('el motivo de la grieta sigue con su propio consejo', () => {
    const text = humanizeEngineError('NoValidSurface: tension_crack_not_reached: la superficie no alcanza la grieta');
    expect(text).not.toContain('tension_crack_not_reached');
  });
});

describe('engineSurfaceReason: el motivo, en el texto crudo del motor y en el ya traducido', () => {
  it('reconoce los dos motivos del bloque AG', () => {
    expect(engineSurfaceReason(GRID_RAW)).toBe('pore_grid_outside');
    expect(engineSurfaceReason(humanizeEngineError(GRID_RAW))).toBe('pore_grid_outside');
    expect(engineSurfaceReason(FINITE_RAW)).toBe('rapid_drawdown_non_finite_strength');
    expect(engineSurfaceReason(humanizeEngineError(FINITE_SEARCH_RAW))).toBe('rapid_drawdown_non_finite_strength');
  });
  it('un texto sin esos motivos da null', () => {
    expect(engineSurfaceReason('NoValidSurface: el círculo no corta el terreno')).toBeNull();
    expect(engineSurfaceReason('')).toBeNull();
    expect(engineSurfaceReason('NoValidSurface: tension_crack_not_reached: x')).toBeNull();
  });
});
