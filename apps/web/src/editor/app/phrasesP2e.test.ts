// MB-P2E (pulido de la fase 2): el verbo «Calcular» no se repite dentro de la misma frase. Antes, «Pulse «Calcular» para
// calcular…» salía en tres sitios (la exportación, el estado vacío del HUD y el aviso de talud simple).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { exportAvailability } from './reportInput';
import { ResultSummary } from './ResultSummary';

const SRC = fileURLToPath(new URL('../../', import.meta.url));

/** Archivos de producción (sin pruebas) bajo `src/`, con su ruta relativa a `src/`. */
function productionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return productionFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [relative(SRC, path)] : [];
  });
}

describe('frases sin el verbo repetido (MB-P2E, punto 1)', () => {
  it('la exportación sin cálculo dice «Pulse «Calcular» antes de exportar.»', () => {
    expect(exportAvailability(null, false).blockedTitle).toBe('Pulse «Calcular» antes de exportar.');
  });

  it('el estado vacío del HUD dice «Pulse «Calcular» para obtener el factor de seguridad (FS).»', () => {
    const html = renderToStaticMarkup(createElement(ResultSummary, { run: null, current: false, busy: false, shownMethod: null }));
    expect(html).toContain('Sin resultados. Pulse «Calcular» para obtener el factor de seguridad (FS).');
    expect(html).not.toContain('para calcular');
  });

  it('ningún archivo de producción de la web repite «Calcular» para calcular», ni en el talud ni en el muro', () => {
    const repetidos = productionFiles(SRC).filter((file) => readFileSync(join(SRC, file), 'utf8').includes('Calcular» para calcular'));
    expect(repetidos).toEqual([]);
  });
});
