// `isAnalysisReport` con el informe armado a mano de las entradas nuevas de `strength.slices` (F8.10): lo que valida la web antes de pintarlo.
import { describe, expect, it } from 'vitest';
import { m1Report } from '../report/m1Fixtures';
import { isAnalysisReport } from './validate';

describe('validación del informe con las entradas de F8.10', () => {
  it('acepta el informe con barton_bandis, shear_normal, joint (con y sin σ′n), anisotropy y hoek_brown', () => {
    expect(isAnalysisReport(m1Report())).toBe(true);
  });

  it('rechaza una entrada joint con la fracción de roca fuera de [0, 1] o sin familia', () => {
    const bad = (entry: unknown) => {
      const r = m1Report();
      (r.results[0]!.strength!.slices as unknown[])[2] = entry;
      return isAnalysisReport(r);
    };
    expect(bad({ index: 2, law: 'joint', joint: 0, rock_fraction: 1.2 })).toBe(false);
    expect(bad({ index: 2, law: 'joint', joint: 0, rock_fraction: -0.1 })).toBe(false);
    expect(bad({ index: 2, law: 'joint', rock_fraction: 0.5 })).toBe(false);
    expect(bad({ index: 2, law: 'joint', joint: 1.5, rock_fraction: 0.5 })).toBe(false);
  });

  it('rechaza una ley desconocida y un factor negativo', () => {
    const bad = (entry: unknown) => {
      const r = m1Report();
      (r.results[0]!.strength!.slices as unknown[])[4] = entry;
      return isAnalysisReport(r);
    };
    expect(bad({ index: 4, law: 'power_curve', normal_stress: 1 })).toBe(false);
    expect(bad({ index: 4, law: 'anisotropy', factor: -1 })).toBe(false);
    expect(bad({ index: 4, law: 'anisotropy', factor: 0.6 })).toBe(true);
  });
});
