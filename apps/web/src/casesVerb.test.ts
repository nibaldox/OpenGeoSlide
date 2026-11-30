import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// R7-24 residual, MB-E21: un solo verbo, «Calcular», en el editor y en la vista de Casos («Calcular caso»).
describe('verbo de Casos de verificación', () => {
  // La vista de Casos vive en `slope/CasesView.tsx` desde MB-E20 (sacada de `App.tsx`).
  const src = readFileSync(new URL('./slope/CasesView.tsx', import.meta.url), 'utf8');
  it('el botón y el texto de ayuda dicen «Calcular caso»', () => {
    expect(src).toContain("'Calcular caso'");
    expect(src).toContain('Pulse «Calcular caso»');
  });
  it('no queda «Comprobar» como nombre de botón ni en las instrucciones', () => {
    expect(src).not.toMatch(/'Comprobar'|«Comprobar»|Comprobar caso/);
    expect(src).not.toContain("'Comprobando…'");
    expect(src).toContain("'Calculando…'");
  });
});
