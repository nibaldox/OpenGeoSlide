import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MB3-E16 E16-6 (C3-6): el encabezado al que lleva «Ir al campo <raíz>» (`.wall-section > h3[tabindex]`, tabindex -1) se enfoca por programa tras un clic: Chrome no le enciende
// `:focus-visible`, y el foco quedaba sin contorno. Ahora el contorno va también con `:focus`.
const CSS = readFileSync(new URL('./form03.css', import.meta.url), 'utf8');
/** El cuerpo de la regla cuya lista de selectores incluye exactamente `selector` (sin comentarios; el CSS de este archivo no anida). */
function ruleOf(selector: string): string | undefined {
  for (const m of CSS.replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.split(',').some((sel) => sel.trim() === selector)) return m[2];
  }
  return undefined;
}

describe('form03.css · el contorno del encabezado de «Ir al campo» (MB3-E16 E16-6)', () => {
  it('`.wall-section > h3[tabindex]:focus` tiene su contorno de 2 px', () => {
    expect(ruleOf('.wall-section > h3[tabindex]:focus')).toMatch(/outline:\s*2px solid/);
  });
  it('sigue con `:focus-visible` (teclado) y el título de cada elemento de lista conserva el suyo', () => {
    expect(ruleOf('.wall-section > h3[tabindex]:focus-visible')).toMatch(/outline:\s*2px solid/);
    expect(ruleOf('.wall-item03-head h4:focus-visible')).toMatch(/outline:\s*2px solid/);
  });
});
