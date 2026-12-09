// MB3-E9 E-7: un ejemplo de la 0.3 abierto desde el selector del editor llega a la página de muros como `{ text, fileName: null }`. Su texto no está en el núcleo
// (se pide diferido), así que `wallStart` lo reconoce por `meta.id` y el selector «Ejemplo publicado» lo muestra elegido, como con los de la 0.1 y la 0.2.
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLE_GROUPS } from './examples';
import { wallStart } from './start';

const lazy = WALL_EXAMPLE_GROUPS.flatMap((g) => g.examples).filter((e) => e.load !== undefined);

describe('wallStart con un ejemplo de la 0.3 abierto desde el editor', () => {
  it.each(lazy.map((e) => [e.file, e] as const))('%s: queda elegido en el selector y sin nombre de archivo', async (file, example) => {
    const text = await (example.load as () => Promise<string>)();
    const start = wallStart({ text, fileName: null });
    expect(start.example).toBe(file);
    expect(start.fileName).toBeNull();
    expect(start.notice).toBeNull();
    expect((start.doc.wall as { type: string }).type).toBe('anchored_wall');
  });

  it('un archivo abierto por nombre no es un ejemplo aunque su texto sea el de uno', async () => {
    const text = await (lazy[0]?.load as () => Promise<string>)();
    expect(wallStart({ text, fileName: 'mio.ogw.json' }).example).toBe('');
  });

  it('un documento 0.3 con otro meta.id no es un ejemplo', async () => {
    const doc = JSON.parse(await (lazy[0]?.load as () => Promise<string>)()) as { meta: { id: string } };
    doc.meta.id = 'mi-muro';
    expect(wallStart({ text: JSON.stringify(doc), fileName: null }).example).toBe('');
  });
});
