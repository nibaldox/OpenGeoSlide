// MB-P3P · fronteras de módulos del informe PDF (MB-E25.1 y MB-E25.2): el escritor compartido y el informe del muro no arrastran
// el editor, el render ni el motor, y el informe del muro no importa el del talud.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const importsOf = (url: URL): string[] => [...readFileSync(url, 'utf8').matchAll(/^(?:import|export)\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1] as string);

describe('report/writer.ts', () => {
  it('no importa nada del editor, de render/** ni de geometry/viewport', () => {
    const imports = importsOf(new URL('../../report/writer.ts', import.meta.url));
    expect(imports.sort()).toEqual(['./palette', 'jspdf']);
    for (const spec of imports) expect(spec).not.toMatch(/editor|render|geometry\/viewport/);
  });
});

describe('wall/report/**', () => {
  const dir = new URL('./', import.meta.url);
  const sources = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('.testutil.ts'));

  it('hay módulos del informe (contenido, figuras, lienzo, PDF)', () => {
    expect(sources).toEqual(expect.arrayContaining(['canvas.ts', 'content.ts', 'figures.ts', 'pdf.ts', 'types.ts']));
  });

  for (const file of sources) {
    it(`${file} no importa el editor, render/**, geometry/viewport, el motor (wasm) ni el informe del talud`, () => {
      for (const spec of importsOf(new URL(file, dir))) {
        expect(spec, `${file}: ${spec}`).not.toMatch(/\/editor\/|\/render\/|geometry\/viewport|\/wasm|\/engine\/|report\/pdf'?$|report\/content'?$/);
        expect(spec, `${file}: ${spec}`).not.toBe('../../report/pdf');
      }
    });
  }

  it('jsPDF solo entra en pdf.ts, con import() dinámico; el resto lo usa como tipo', () => {
    for (const file of sources) {
      const text = readFileSync(new URL(file, dir), 'utf8');
      const staticValue = text.match(/^import\s+(?!type)[^;]*from\s+'jspdf'/m);
      expect(staticValue, file).toBeNull();
    }
    expect(readFileSync(new URL('pdf.ts', dir), 'utf8')).toContain("import('jspdf')");
  });
});
