// MB-P2E (punto 2): la notación con guion bajo no se ve en la página de muros. En texto plano (`<option>`, `title`,
// `aria-label`, resúmenes) el símbolo va con subíndices Unicode cuando todos sus caracteres los tienen (p_e → pₑ,
// γ_sat → γₛₐₜ, k_h,lím → kₕ,lím); si no, una forma legible sin guion bajo (D_mín → «D mín»).
import { describe, expect, it } from 'vitest';
import { plainSub } from './plainSub';

/** La misma regla de «Diseño de muros» (MB-P2E): ningún texto visible con «X_y» entre letras. */
const NOTACION = /[A-Za-zΑ-ωΔ′]_[A-Za-z0-9áéíóú]/;

describe('plainSub (texto plano con subíndices, MB-P2E)', () => {
  it('convierte a subíndices Unicode los símbolos que los tienen', () => {
    expect(plainSub('p_e')).toBe('pₑ');
    expect(plainSub('p_s 3,2 kPa')).toBe('pₛ 3,2 kPa');
    expect(plainSub('γ_sat')).toBe('γₛₐₜ');
    expect(plainSub('D_p')).toBe('Dₚ');
    expect(plainSub('L_1')).toBe('L₁');
    expect(plainSub('δ_a/φ′')).toBe('δₐ/φ′');
  });

  it('el subíndice de letras sin equivalente Unicode va en forma legible: «D mín», «T H1», «P AE»', () => {
    expect(plainSub('D_mín')).toBe('D mín');
    expect(plainSub('T_H1 + T_H2')).toBe('T H1 + T H2');
    expect(plainSub('P_AE (kN/m)')).toBe('P AE (kN/m)');
    expect(plainSub('M_máx')).toBe('M máx');
  });

  it('una coma tras el subíndice no entra en él: k_h,lím → kₕ,lím', () => {
    expect(plainSub('k_h,lím = 0,624')).toBe('kₕ,lím = 0,624');
  });

  it('sin guion bajo, el texto no cambia', () => {
    expect(plainSub('Mononobe-Okabe (EM-4 y EM-5)')).toBe('Mononobe-Okabe (EM-4 y EM-5)');
  });

  it('ningún resultado conserva la notación de guion bajo entre letras', () => {
    const textos = [
      'Mínimo, D_mín',
      'Adoptado, D (paso Δ_D)',
      'Razón δ_a/φ′ (de 0 a 1)',
      'Diagrama aparente de presiones, en kPa. Presión máxima del suelo p_e 43,6 kPa; sobrecarga p_s 3,2 kPa.',
      'Cargas: T_H1 168,5 kN/m a 2,50 m; T_H2 172 kN/m; R 37 kN/m',
      'γ_sat 19,33 / γ_w 9,81 · k_v 0,075 · FS_p 1,0',
      'profundidad del pasivo D_p 0,00 m, límite k_h,lím 0,624',
    ];
    for (const texto of textos) expect(plainSub(texto)).not.toMatch(NOTACION);
  });
});
