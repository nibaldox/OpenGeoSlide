// El texto del aviso `pore_grid_extrapolated` muestra el conteo de bases extrapoladas (F10.4, F10.8; revisión G-03).
import { describe, expect, it } from 'vitest';
import { describeResultWarnings, warningContext } from './warnings';
import type { MethodReport } from './types';

function result(count?: number): Pick<MethodReport, 'method' | 'surface' | 'warnings' | 'tension_crack'> & Partial<Pick<MethodReport, 'pore_grid_extrapolated_count'>> {
  return {
    method: 'bishop',
    surface: { xc: 0, yc: 0, r: 1 } as MethodReport['surface'],
    warnings: ['pore_grid_extrapolated'],
    tension_crack: undefined,
    ...(count === undefined ? {} : { pore_grid_extrapolated_count: count }),
  };
}

describe('pore_grid_extrapolated con su conteo', () => {
  it('muestra el número de bases', () => {
    expect(describeResultWarnings(result(15))[0].text).toContain('15 bases quedaron fuera de la envolvente');
    expect(describeResultWarnings(result(1))[0].text).toContain('1 base quedó fuera de la envolvente');
    expect(warningContext(result(15)).poreGridExtrapolatedCount).toBe(15);
  });

  it('sin el campo (un informe antiguo) conserva el texto general', () => {
    const text = describeResultWarnings(result())[0].text;
    expect(text).toContain('Algunas bases quedaron fuera de la envolvente');
    expect(warningContext(result(0)).poreGridExtrapolatedCount).toBeUndefined();
  });
});
