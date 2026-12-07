// AG WEB-avisos (F10.8): los motivos de «sin superficie válida» del bloque AG (`pore_grid_outside` y `rapid_drawdown_non_finite_strength`) se
// traducen sin el código interno y con el consejo que lleva al control, como `tension_crack_not_reached` (E15l-16).
import { describe, expect, it } from 'vitest';
import { CRACK_NOT_REACHED_HINT, PORE_GRID_OUTSIDE_HINT, RD_NON_FINITE_HINT, engineSurfaceReason, humanizeEngineError, isCrackNotReached } from './errors';

// Los textos son los del motor (`pore_grid_outside_reason` en lib.rs y `require_finite` en drawdown.rs).
const GRID_RAW =
  'NoValidSurface: pore_grid_outside: la base de una dovela, o un punto de un refuerzo que la superficie usa, queda fuera de la envolvente de la grilla de presiones (outside = error)';
const FINITE_RAW =
  'NoValidSurface: rapid_drawdown_non_finite_strength: la dovela 3 de la etapa 2 tiene cohesion = inf; la resistencia no se puede calcular con estas entradas ' +
  '(¿una envolvente R con φ_r cerca de 90° y un c_r enorme?)';
const FINITE_SEARCH_RAW = `${FINITE_RAW} Candidata de la búsqueda: círculo (xc = 12, yc = 30, r = 22). La búsqueda se aborta: una resistencia no finita en una candidata impide afirmar que la crítica sea el mínimo del dominio (E20l §2)`;

describe('humanizeEngineError: los motivos del bloque AG', () => {
  it('pore_grid_outside: sin el código, con el detalle y el consejo de la grilla', () => {
    const text = humanizeEngineError(GRID_RAW);
    expect(text.startsWith('No hay ninguna superficie de deslizamiento válida: ')).toBe(true);
    expect(text).not.toContain('pore_grid_outside');
    expect(text).toContain('la base de una dovela, o un punto de un refuerzo que la superficie usa, queda fuera de la envolvente de la grilla de presiones');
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

// O-pre (revisión L, casos 3 y 4 de `errors_probe_run.ts`): en la forma de búsqueda el código va al final del paréntesis (`, pore_grid_outside)`) y,
// con la grieta y la grilla a la vez, los dos consejos acompañan al texto. Los textos son los de `search_failure_message` (lib.rs).
const SEARCH_HEAD = 'NoValidSurface: la búsqueda con bishop no encontró ninguna superficie convergida';
const GRID_SEARCH_RAW = `${SEARCH_HEAD} (1 evaluada, 0 válidas; 1 queda fuera de la envolvente de una grilla de presiones, pore_grid_outside)`;
const BOTH_SEARCH_RAW = `${SEARCH_HEAD} (2 evaluadas, 0 válidas; 1 no alcanza la grieta de tracción, tension_crack_not_reached; 1 queda fuera de la envolvente de una grilla de presiones, pore_grid_outside)`;
const CRACK_SEARCH_RAW = `${SEARCH_HEAD} (1 evaluada, 0 válidas; 1 no alcanza la grieta de tracción, tension_crack_not_reached)`;

describe('humanizeEngineError: el código al final del paréntesis de la búsqueda (O-pre)', () => {
  it('pore_grid_outside en la forma de búsqueda: sin el código y con el consejo de la grilla', () => {
    const text = humanizeEngineError(GRID_SEARCH_RAW);
    expect(text).not.toContain('pore_grid_outside');
    expect(text).toBe(
      'No hay ninguna superficie de deslizamiento válida: la búsqueda con bishop no encontró ninguna superficie convergida ' +
        `(1 evaluada, 0 válidas; 1 queda fuera de la envolvente de una grilla de presiones). ${PORE_GRID_OUTSIDE_HINT}`,
    );
    expect(isCrackNotReached(text)).toBe(false);
    expect(engineSurfaceReason(text)).toBe('pore_grid_outside');
  });

  it('con la grieta y la grilla a la vez: sin los dos códigos y con los dos consejos, el de la grieta primero (el orden del motor)', () => {
    const text = humanizeEngineError(BOTH_SEARCH_RAW);
    expect(text).not.toContain('pore_grid_outside');
    expect(text).not.toContain('tension_crack_not_reached');
    expect(text).toBe(
      'No hay ninguna superficie de deslizamiento válida: la búsqueda con bishop no encontró ninguna superficie convergida ' +
        '(2 evaluadas, 0 válidas; 1 no alcanza la grieta de tracción; 1 queda fuera de la envolvente de una grilla de presiones). ' +
        `${CRACK_NOT_REACHED_HINT} ${PORE_GRID_OUTSIDE_HINT}`,
    );
    expect(isCrackNotReached(text)).toBe(true);
    expect(engineSurfaceReason(text)).toBe('pore_grid_outside');
  });

  it('solo con la grieta no cambia', () => {
    expect(humanizeEngineError(CRACK_SEARCH_RAW)).toBe(
      'No hay ninguna superficie de deslizamiento válida: la búsqueda con bishop no encontró ninguna superficie convergida ' +
        `(1 evaluada, 0 válidas; 1 no alcanza la grieta de tracción). ${CRACK_NOT_REACHED_HINT}`,
    );
  });

  it('la forma de prefijo de la grilla no cambia', () => {
    expect(humanizeEngineError(GRID_RAW)).toBe(
      `No hay ninguna superficie de deslizamiento válida: la base de una dovela, o un punto de un refuerzo que la superficie usa, queda fuera de la envolvente de la grilla de presiones (outside = error). ${PORE_GRID_OUTSIDE_HINT}`,
    );
  });
});

// PUL-5: el pilote cuyo punto queda fuera de la grilla (K-03) es un InvalidModel; también pierde el código interno y lleva el consejo de la grilla.
// Los textos son los del CLI (`ogs analyze`) de los modelos del informe P (`K_k04_search_pile_lateral`, `p3_pile_*`).
const PILE_RAW = (index: number, grid: string) =>
  `InvalidModel: reinforcements[${index}].lateral_pressure: la grilla de presiones no da la presión de poros en un punto del pilote: pore_grid_outside: el punto queda fuera de la envolvente de la grilla '${grid}' (outside = error)`;

describe('humanizeEngineError: el pilote fuera de la grilla (InvalidModel)', () => {
  it.each([
    [0, 'g'],
    [0, 'gB'],
    [1, 'gB'],
    [2, 'gA'],
    [0, 'gC'],
  ])('reinforcements[%i] con la grilla %s: sin el código y con el consejo de la grilla', (index, grid) => {
    const text = humanizeEngineError(PILE_RAW(index, grid));
    expect(text).toBe(
      `Modelo no válido: reinforcements[${index}].lateral_pressure: la grilla de presiones no da la presión de poros en un punto del pilote: el punto queda fuera de la envolvente de la grilla '${grid}' (outside = error). ${PORE_GRID_OUTSIDE_HINT}`,
    );
    expect(text).not.toContain('pore_grid_outside');
  });

  it('el motivo se reconoce en el texto crudo y en el traducido', () => {
    expect(engineSurfaceReason(PILE_RAW(0, 'g'))).toBe('pore_grid_outside');
    expect(engineSurfaceReason(humanizeEngineError(PILE_RAW(0, 'g')))).toBe('pore_grid_outside');
  });

  it('un InvalidModel sin el código no cambia', () => {
    expect(humanizeEngineError('InvalidModel: search.min_width debe ser finito y ≥ 0, no -1')).toBe(
      'Modelo no válido: search.min_width debe ser finito y ≥ 0, no -1',
    );
  });
});
