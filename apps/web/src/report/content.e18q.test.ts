// E18q §4 (RM1C2-03): `primaryResult` con `previousRules` elige la regla anterior a RCM-B-06 (el primer método convergido con dovelas);
// sin la opción, el método que rige (el mismo que el lienzo y el HUD, E17f §2).
import { describe, expect, it } from 'vitest';
import type { MethodReport } from '../engine/types';
import { primaryResult } from './content';

const method = (name: string, status: string, fos: number): MethodReport =>
  ({ method: name, status, fos, slices: [{}] }) as unknown as MethodReport;

describe('E18q §4: la figura con la regla anterior a RCM-B-06', () => {
  const results = [method('bishop', 'converged', 1.6), method('spencer', 'converged', 1.4)];

  it('sin previousRules dibuja el método que rige (el de menor FS)', () => {
    expect(primaryResult(results)?.method).toBe('spencer');
  });

  it('con previousRules dibuja el primer método convergido, la regla anterior', () => {
    expect(primaryResult(results, true)?.method).toBe('bishop');
  });
});
