// El puente 0.3 (`wallToSlope03.ts`, `requiredShear03.ts` y `anchoredWall.ts`) es biblioteca que solo usa el diálogo diferido de la 0.3 (MB3-E-SEAM paso 4; antes, hasta MB3-D2, ningún módulo
// lo importaba). Así no entra en el chunk principal de la ruta de muros ni en el del módulo 0.3: solo en el del diálogo, que se pide al abrirlo (`import()` desde `wall/anchored/module.ts`).
// Esta prueba lo vigila sobre el código fuente; la medida del build (`docs/mb/e2e/carga_diferida.mjs`) lo confirma sobre el resultado.

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const MODULES = ['wallToSlope03', 'requiredShear03', 'anchoredWall'];
const OWN = new Set(MODULES.map((m) => `bridge/${m}.ts`));
/** El único archivo de la aplicación que puede importar el puente 0.3 (T3 lo escribe). */
const DIALOG = 'bridge/WallToSlopeDialog03.tsx';
/** Sus módulos de apoyo (T3: `wallToSlope03.dialog.ts` puro y `wallToSlope03.dialog.run.ts` con el motor): van en el mismo chunk, el del diálogo. */
const isDialogFile = (f: string): boolean => f === DIALOG || /^bridge\/wallToSlope03\.dialog(\.[a-z]+)?\.tsx?$/.test(f);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'wasm' ? [] : sources(path);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.(ts|tsx)$/.test(e.name) && !/\.testutil\.(ts|tsx)$/.test(e.name) ? [path] : [];
  });
}

describe('el puente 0.3 solo lo importa el diálogo diferido de la 0.3 (MB3-E-SEAM)', () => {
  const files = sources(SRC).map((f) => relative(SRC, f).split('\\').join('/'));
  const text = (f: string) => readFileSync(join(SRC, f), 'utf8');

  it('el código de la aplicación existe, con los tres módulos del puente y el diálogo', () => {
    expect(files.length).toBeGreaterThan(100);
    for (const own of OWN) expect(files, own).toContain(own);
    expect(files).toContain(DIALOG);
  });

  it.each(MODULES)('ningún archivo de la aplicación, salvo el diálogo 0.3 y sus módulos de apoyo, importa %s', (name) => {
    const pattern = new RegExp(`(?:from|import)\\s*\\(?\\s*['"][^'"]*\\b${name}(?:\\.ts)?['"]`);
    const importers = files.filter((f) => !OWN.has(f) && !isDialogFile(f) && pattern.test(text(f)));
    expect(importers).toEqual([]);
  });

  it('los tres módulos solo se importan entre ellos (y de tipos del motor y del puente 0.3), más `wall/form` en `wallToSlope03` para la tabla 6 (MB3-E18-1)', () => {
    for (const own of OWN) {
      const imports = [...text(own).matchAll(/^import[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1]);
      // MB3-E18-1: la tabla 6 de FHWA no se copia: `wallToSlope03.ts` usa `table6Row` de `wall/form.ts` (el único import de la aplicación que se admite).
      const allowed = own === 'bridge/wallToSlope03.ts' ? ['../wall/form'] : [];
      expect(imports.filter((i) => !/^\.\/(wallToSlope03|requiredShear03|anchoredWall)$/.test(i!) && i !== '../engine/types' && !allowed.includes(i!)), own).toEqual([]);
    }
    expect([...text('bridge/wallToSlope03.ts').matchAll(/^import[^;]*?from\s+'(\.\.\/wall\/[^']+)'/gms)].map((m) => m[0])).toEqual(["import { table6Row } from '../wall/form'"]);
  });

  it('el diálogo 0.3 lo pide solo `wall/anchored/module.ts`, con import() dinámico: chunk propio, solo al abrirlo', () => {
    const importers = files.filter((f) => f !== DIALOG && /WallToSlopeDialog03['"]/.test(text(f)));
    expect(importers).toEqual(['wall/anchored/module.ts']);
    expect(text('wall/anchored/module.ts')).toMatch(/lazy\(\(\) => import\('\.\.\/\.\.\/bridge\/WallToSlopeDialog03'\)\)/);
  });

  it('el encabezado de `anchoredWall.ts` ya no dice que está sin conectar y nombra `wallEngine`, que existe en wall/wasm.ts', () => {
    const header = text('bridge/anchoredWall.ts').split('\nimport ')[0]!;
    expect(header).not.toMatch(/No está conectada/);
    expect(header).not.toContain('getWallEngine');
    expect(header).toContain('wallEngine');
    expect(readFileSync(join(SRC, 'wall/wasm.ts'), 'utf8')).toMatch(/export const wallEngine\b/);
  });
});
