// M1 W3 (C-05, RM1-C-05): la nota de juntas del PDF dice cuándo rige la junta y cuándo la roca, también con A = B (E18l §5).
import { describe, expect, it } from 'vitest';
import { JOINTS_REPORT_NOTE } from './m1Content';

describe('C-05: la nota de juntas del PDF es precisa con el escalón', () => {
  it('lleva el texto de E18l §5 tal cual, con δ ≤ A y δ > A en el escalón', () => {
    expect(JOINTS_REPORT_NOTE).toContain(
      'Con δ ≤ A la base tiene la resistencia de la junta; con δ ≥ B, la de la roca, y entre A y B se interpola linealmente. Con A = B hay un escalón: δ ≤ A es junta y δ > A es roca.',
    );
  });

  it('ya no tiene la frase anterior, que dejaba ambiguo el caso A = B con δ = A', () => {
    expect(JOINTS_REPORT_NOTE).not.toContain('entre A y B se interpola linealmente la resistencia; con A = B hay un escalón.');
    expect(JOINTS_REPORT_NOTE).not.toContain('con δ ≥ B, la de la roca; ');
  });
});
