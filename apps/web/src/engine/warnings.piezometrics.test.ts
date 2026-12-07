// La nota de prolongación de una piezométrica con nombre (F10.2.3, F10.8; AG-W1a-fix): está entre los códigos del motor, es una nota, nombra
// la línea desde `extended_piezometrics` y lleva a /water (el editor no tiene un panel por línea).
import { describe, expect, it } from 'vitest';
import { ENGINE_WARNING_CODES, PENDING_E6_WARNING_CODES, describeResultWarnings, describeWarning, warningContext, warningPath } from './warnings';
import type { MethodReport } from './types';

const CODE = 'piezometric_line_extended';

function result(extended?: string[]): Pick<MethodReport, 'method' | 'surface' | 'warnings' | 'tension_crack'> & Partial<Pick<MethodReport, 'extended_piezometrics'>> {
  return {
    method: 'bishop',
    surface: { xc: 0, yc: 0, r: 1 } as MethodReport['surface'],
    warnings: [CODE],
    tension_crack: undefined,
    ...(extended === undefined ? {} : { extended_piezometrics: extended }),
  };
}

describe('piezometric_line_extended (F10.2.3, F10.8)', () => {
  it('está en ENGINE_WARNING_CODES (una sola vez) y ya no está pendiente de la lista E6 (E6 la lista, en briefs/00_CONTRATOS.md)', () => {
    expect(ENGINE_WARNING_CODES.filter((c) => c === CODE)).toHaveLength(1);
    expect(PENDING_E6_WARNING_CODES as readonly string[]).not.toContain(CODE);
  });

  it('es una nota con ruta a /water', () => {
    expect(describeWarning(CODE).severity).toBe('nota');
    expect(warningPath(CODE)).toBe('/water');
  });

  it('nombra la línea, o las líneas, que trae el informe', () => {
    const one = describeResultWarnings(result(['corta']))[0];
    expect(one.code).toBe(CODE);
    expect(one.text).toContain('La piezométrica «corta» es más corta');
    const two = describeResultWarnings(result(['corta', 'otra']))[0];
    expect(two.text).toContain('Las piezométricas «corta», «otra» son más cortas');
    expect(warningContext(result(['corta'])).extendedPiezometrics).toEqual(['corta']);
  });

  it('sin el campo (un informe antiguo) el texto no nombra ninguna', () => {
    const text = describeResultWarnings(result())[0].text;
    expect(text).toContain('Una piezométrica con nombre es más corta');
    expect(text).not.toContain('«');
    expect(warningContext(result([])).extendedPiezometrics).toBeUndefined();
  });
});
