import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES, WALL_EXAMPLE_GROUPS, type WallExample } from './examples';
import { wallKind, type WallKind } from './types';

// src/wall/ → la raíz del repositorio está cuatro niveles arriba (apps/web/src/wall/).
const dataDir = fileURLToPath(new URL('../../../../crates/ogs-wall/tests/data/', import.meta.url));

const all: WallExample[] = [...WALL_EXAMPLES];

describe('grupos de ejemplos del diseño de muros (selector)', () => {
  it('son cuatro grupos, con los de la Parte 1 primero', () => {
    expect(WALL_EXAMPLE_GROUPS.map((g) => g.label)).toEqual([
      'Muro berlinés anclado',
      'Muro en voladizo',
      'Empuje sísmico',
      'Tablestaca en voladizo',
    ]);
  });

  it('cada grupo lleva sus casos (FHWA y S1; Craig y S2; Kramer; Das y S3 con agua)', () => {
    expect(WALL_EXAMPLE_GROUPS.map((g) => g.examples.map((e) => e.file))).toEqual([
      ['fhwa_ejemplo_1', 'sintetico_s1'],
      ['craig_ejemplo_6_4', 'sintetico_s2_muro'],
      ['kramer_ejemplo_11_1'],
      ['das_tablestaca', 'sintetico_s3_tablestaca'],
    ]);
  });

  it('no hay ejemplos repetidos: son siete', () => {
    const files = all.map((e) => e.file);
    expect(new Set(files).size).toBe(files.length);
    expect(files).toHaveLength(7);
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
