// Los tres códigos de aviso de M1 (F8.10): están en la lista de códigos del motor, con su texto (el del contrato, pulido por W-B sin cambiar el
// código ni la severidad: M1_1_WB_salidas.md §5), su severidad y su ruta.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ENGINE_WARNING_CODES, describeWarning, describeWarnings, warningPath } from './warnings';

const M1_CODES = ['nonlinear_not_converged', 'nonlinear_tension', 'shear_normal_extrapolated'] as const;

const TEXT: Record<(typeof M1_CODES)[number], string> = {
  nonlinear_not_converged:
    'El cálculo con resistencia no lineal no convergió: la resistencia de la base no se estabilizó con el factor de seguridad, y ese FS no es fiable. Revise la presión de poros y los parámetros de la ley no lineal (Barton-Bandis, curva τ–σ′n o junta).',
  nonlinear_tension:
    'En parte de la base el esfuerzo normal efectivo es de tracción (σ′n ≤ 0); ahí la resistencia de Barton-Bandis, de la curva τ–σ′n o de una junta no lineal se tomó sin fricción.',
  shear_normal_extrapolated:
    'En parte de la base el esfuerzo normal supera el último punto de la curva τ–σ′n (la del material o la de una junta); ahí se extendió el último tramo. Agregue puntos a la curva hasta cubrir ese esfuerzo.',
};

describe('avisos de M1 (F8.10)', () => {
  it('los tres códigos están en ENGINE_WARNING_CODES, sin repetir', () => {
    for (const code of M1_CODES) expect(ENGINE_WARNING_CODES).toContain(code);
    expect(new Set(ENGINE_WARNING_CODES).size).toBe(ENGINE_WARNING_CODES.length);
  });

  it('están en la lista E6 de briefs/00_CONTRATOS.md (el contrato y la web dicen lo mismo)', () => {
    const contract = readFileSync(fileURLToPath(new URL('../../../../briefs/00_CONTRATOS.md', import.meta.url)), 'utf8');
    const block = /Los códigos de aviso \(([\s\S]*?)\)\s+son\s+identificadores\s+estables/.exec(contract);
    expect(block, 'no se encuentra la lista E6 en el contrato').not.toBeNull();
    const codes = [...block![1].matchAll(/`([a-z_]+)`/g)].map((m) => m[1]);
    for (const code of M1_CODES) expect(codes).toContain(code);
  });

  it('cada código tiene su texto exacto, su severidad y su ruta (/materials)', () => {
    expect(describeWarning('nonlinear_not_converged')).toEqual({ code: 'nonlinear_not_converged', severity: 'aviso', text: TEXT.nonlinear_not_converged });
    expect(describeWarning('nonlinear_tension')).toEqual({ code: 'nonlinear_tension', severity: 'nota', text: TEXT.nonlinear_tension });
    expect(describeWarning('shear_normal_extrapolated')).toEqual({ code: 'shear_normal_extrapolated', severity: 'nota', text: TEXT.shear_normal_extrapolated });
    for (const code of M1_CODES) expect(warningPath(code), code).toBe('/materials');
  });

  it('el texto no depende del contexto (sin sugerencias de método ni de Hoek-Brown)', () => {
    for (const code of M1_CODES) {
      expect(describeWarning(code, { surface: 'polyline', method: 'spencer', hoekBrown: true, nonCircular: true }).text, code).toBe(TEXT[code]);
    }
  });

  it('una lista con los tres avisos los describe en orden y con su severidad', () => {
    const infos = describeWarnings([...M1_CODES]);
    expect(infos.map((i) => [i.code, i.severity])).toEqual([
      ['nonlinear_not_converged', 'aviso'],
      ['nonlinear_tension', 'nota'],
      ['shear_normal_extrapolated', 'nota'],
    ]);
  });

  it('no se muestran como código desconocido (que saldría como aviso con el código por texto)', () => {
    for (const code of M1_CODES) expect(describeWarning(code).text).not.toBe(code);
  });
});
