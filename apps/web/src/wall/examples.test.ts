import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES, WALL_EXAMPLE_GROUPS, openWallExample, wallExampleByFile, type WallExample, type WallExampleText } from './examples';
import { wallKind, type WallKind } from './types';

// src/wall/ → la raíz del repositorio está cuatro niveles arriba (apps/web/src/wall/).
const dataDir = fileURLToPath(new URL('../../../../crates/ogs-wall/tests/data/', import.meta.url));

const all: WallExampleText[] = [...WALL_EXAMPLES];
const lazy: WallExample[] = WALL_EXAMPLE_GROUPS.flatMap((g) => g.examples).filter((e) => e.load !== undefined);

describe('grupos de ejemplos del diseño de muros (selector)', () => {
  it('son cinco grupos, con los de la Parte 1 primero y el de la 0.3 al final', () => {
    expect(WALL_EXAMPLE_GROUPS.map((g) => g.label)).toEqual([
      'Muro berlinés anclado',
      'Muro en voladizo',
      'Empuje sísmico',
      'Tablestaca en voladizo',
      'Muro continuo anclado',
    ]);
  });

  it('cada grupo lleva sus casos (FHWA y S1; Craig y S2; Kramer; Das y S3 con agua)', () => {
    expect(WALL_EXAMPLE_GROUPS.map((g) => g.examples.map((e) => e.file))).toEqual([
      ['fhwa_ejemplo_1', 'sintetico_s1'],
      ['craig_ejemplo_6_4', 'sintetico_s2_muro'],
      ['kramer_ejemplo_11_1'],
      ['das_tablestaca', 'sintetico_s3_tablestaca'],
      [
        'mb3e_fhwa_ejemplo_1',
        'mb3e_das_ejemplo_9_5',
        'mb3e_nysdot_gdp11',
        'mb3e_das_ejemplo_10_3',
        'mb3e_uss_p116',
        'mb3e_caltrans_ejemplo_10_2',
      ], // «Muro continuo anclado» (0.3): los seis casos de MB3-E9 E-7, cargados diferidos
    ]);
  });

  it('no hay ejemplos repetidos: siete de la 0.1 y la 0.2 con su texto y seis de la 0.3 diferidos', () => {
    const files = WALL_EXAMPLE_GROUPS.flatMap((g) => g.examples).map((e) => e.file);
    expect(new Set(files).size).toBe(files.length);
    expect(files).toHaveLength(13);
    expect(all).toHaveLength(7);
    expect(lazy).toHaveLength(6);
  });
});

describe('ejemplos de la 0.3 (MB3-E9 E-7): se cargan diferidos', () => {
  it('no llevan el texto en el núcleo: solo `load`, y WALL_EXAMPLES no los lista', () => {
    for (const e of lazy) {
      expect('text' in e, e.file).toBe(false);
      expect(typeof e.load, e.file).toBe('function');
      expect(e.title.length, e.file).toBeGreaterThan(0);
    }
    expect(WALL_EXAMPLES.map((e) => e.file)).not.toContain('mb3e_fhwa_ejemplo_1');
  });

  it.each(lazy.map((e) => [e.file, e] as const))('%s: load() da el texto idéntico byte a byte a su original del crate, 0.3 anchored_wall', async (_name, example) => {
    const text = await (example.load as () => Promise<string>)();
    expect(Buffer.from(text, 'utf8').equals(readFileSync(`${dataDir}${example.file}.ogw.json`))).toBe(true);
    const doc = JSON.parse(text) as { version: string; meta: { notes: string } };
    expect(doc.version).toBe('0.3');
    expect(wallKind(doc as never)).toBe('anchored_wall');
    expect(doc.meta.notes).toMatch(/pp?\. [A-Z]?-?\d|página no indicada/);
  });

  it('wallExampleByFile encuentra un ejemplo por su archivo en cualquier grupo', () => {
    expect(wallExampleByFile('mb3e_uss_p116')?.title).toContain('USS');
    expect(wallExampleByFile('fhwa_ejemplo_1')?.title).toContain('FHWA');
    expect(wallExampleByFile('no_existe')).toBeUndefined();
  });
});

describe('openWallExample: el camino que abre un ejemplo entrega el texto o un error legible', () => {
  const errors: string[] = [];
  const fail = (m: string) => errors.push(m);
  const lazyOne = (load: () => Promise<string>): WallExample => ({ file: 'x', title: 'Caso X', load });

  it('con texto (0.1 y 0.2) lo entrega sin pasar por la red y sin error', async () => {
    errors.length = 0;
    expect(await openWallExample(all[0] as WallExample, fail)).toBe(all[0]?.text);
    expect(errors).toEqual([]);
  });

  it('diferido: la promesa queda pendiente hasta que llega el texto y entonces lo entrega', async () => {
    errors.length = 0;
    let resolve: (t: string) => void = () => undefined;
    let done = false;
    const pending = openWallExample(lazyOne(() => new Promise((r) => (resolve = r))), fail).then((t) => ((done = true), t));
    await Promise.resolve();
    expect(done).toBe(false);
    resolve('{}');
    expect(await pending).toBe('{}');
    expect(errors).toEqual([]);
  });

  it('si la carga falla, entrega null y un error legible con el título (sin el texto técnico del navegador)', async () => {
    errors.length = 0;
    const text = await openWallExample(lazyOne(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'))), fail);
    expect(text).toBeNull();
    expect(errors).toEqual(['No se pudo cargar «Caso X». Revise la conexión.']);
    expect(errors.join('|')).not.toMatch(/Failed|assets/);
  });
});

describe('ejemplos del diseño de muros', () => {
  it.each(all.map((e) => [e.file, e] as const))('%s es idéntico byte a byte a su original del crate', (_name, example) => {
    const original = readFileSync(`${dataDir}${example.file}.ogw.json`);
    expect(Buffer.from(example.text, 'utf8').equals(original)).toBe(true);
  });

  it.each(all.map((e) => [e.file, e] as const))('%s es JSON del formato opengeoslide-wall con título y fuente', (_name, example) => {
    const doc = JSON.parse(example.text) as { format: string; version: string; meta: { title: string } };
    expect(doc.format).toBe('opengeoslide-wall');
    expect(['0.1', '0.2']).toContain(doc.version);
    expect(example.title.length).toBeGreaterThan(0);
    expect(example.source.length).toBeGreaterThan(0);
  });

  it('cada ejemplo tiene el tipo de muro de su grupo, y la versión es 0.1 solo en la Parte 1', () => {
    const expectedKinds: WallKind[] = [
      'soldier_pile_lagging',
      'soldier_pile_lagging',
      'cantilever_retaining',
      'cantilever_retaining',
      'earth_thrust',
      'cantilever_sheet_pile',
      'cantilever_sheet_pile',
    ];
    const docs = all.map((e) => JSON.parse(e.text) as { version: string });
    expect(all.map((e) => wallKind(JSON.parse(e.text)))).toEqual(expectedKinds);
    expect(docs.map((d) => d.version)).toEqual(['0.1', '0.1', '0.2', '0.2', '0.2', '0.2', '0.2']);
  });
});
