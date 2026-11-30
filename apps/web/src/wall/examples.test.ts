import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES, WALL_EXAMPLES_V02, type WallExample } from './examples';

// src/wall/ → la raíz del repositorio está cuatro niveles arriba (apps/web/src/wall/).
const dataDir = fileURLToPath(new URL('../../../../crates/ogs-wall/tests/data/', import.meta.url));

const all: WallExample[] = [...WALL_EXAMPLES, ...WALL_EXAMPLES_V02];

describe('ejemplos del diseño de muros', () => {
  it('son los cinco casos (dos de la Parte 1 y tres de la Parte 2)', () => {
    expect(WALL_EXAMPLES.map((e) => e.file)).toEqual(['fhwa_ejemplo_1', 'sintetico_s1']);
    expect(WALL_EXAMPLES_V02.map((e) => e.file)).toEqual(['kramer_ejemplo_11_1', 'das_tablestaca', 'craig_ejemplo_6_4']);
  });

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
});
