// Catálogo de la web con los ejemplos de demostración (07_CONTRATOS_M1.md E18h §1): `examples/rajo_estratificado.ogs.json` entra al selector
// como demostración sin comprobaciones, con la clave `example:rajo_estratificado`, el rótulo de `exampleLabel(meta.id, meta.title)` y sin
// título en `exampleTitles.ts`. Los números salen de las fuentes (los archivos de `verification/cases` y `loadDemoExamples`), no de literales.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO_KEY_PREFIX, loadBuiltinCases, loadDemoExamples } from './cases';
import { docFromCase } from './editor/app/docTemplates';
import { exampleKind, EXAMPLE_KINDS, filterExamples, groupExamples } from './editor/app/ExamplePicker';
import { validateLocal } from './editor/state/validateLocal';
import type { Model } from './engine/types';
import { exampleLabel, exampleTitles } from './examples/exampleTitles';
import { minimalVersion, saveOgsJson, v08Fields } from './io/ogsJson';

const casesDir = new URL('../../../verification/cases/', import.meta.url);
const caseFiles = readdirSync(casesDir).filter((f) => /^[A-Z][\w-]*\.json$/.test(f));
const rajoFile = JSON.parse(readFileSync(new URL('../../../examples/rajo_estratificado.ogs.json', import.meta.url), 'utf8')) as Model;

describe('catálogo: casos publicados y ejemplos de demostración', () => {
  const catalog = loadBuiltinCases();
  const demos = loadDemoExamples();

  it('son los casos de verification/cases y, al final, las demostraciones', () => {
    expect(caseFiles.length).toBeGreaterThan(0);
    expect(demos.length).toBeGreaterThan(0);
    expect(catalog).toHaveLength(caseFiles.length + demos.length);
    expect(catalog.slice(caseFiles.length)).toEqual(demos);
    expect(catalog.slice(0, caseFiles.length).every((e) => !e.key.startsWith(DEMO_KEY_PREFIX))).toBe(true);
    expect(demos.every((e) => e.key.startsWith(DEMO_KEY_PREFIX))).toBe(true);
  });

  it('las claves y los ids no se repiten', () => {
    expect(new Set(catalog.map((e) => e.key)).size).toBe(catalog.length);
    expect(new Set(catalog.map((e) => e.caseData.id)).size).toBe(catalog.length);
  });

  it('el modelo de partida sigue siendo un caso publicado: el primero del catálogo y V047a', () => {
    expect(catalog[0]!.key.startsWith(DEMO_KEY_PREFIX)).toBe(false);
    expect(catalog.find((c) => c.caseData.id === 'V047a')?.caseData.checks.length).toBeGreaterThan(0);
  });
});

describe('el ejemplo de demostración rajo_estratificado', () => {
  const entry = loadBuiltinCases().find((e) => e.key === 'example:rajo_estratificado')!;

  it('está en el catálogo con su clave, su id y el modelo del archivo de examples/, sin tocarlo', () => {
    expect(entry).toBeDefined();
    expect(entry.caseData.id).toBe(rajoFile.meta.id);
    expect(entry.caseData.id).toBe('rajo_estratificado');
    expect(entry.caseData.title).toBe(rajoFile.meta.title);
    expect(entry.caseData.model).toEqual(rajoFile);
  });

  it('no tiene comprobaciones ni fuente: no es un caso de verificación', () => {
    expect(entry.caseData.checks).toEqual([]);
    expect(entry.caseData.source).toBeUndefined();
    expect(caseFiles).not.toContain('rajo_estratificado.json');
  });

  it('su rótulo es el de exampleLabel(meta.id, meta.title), sin título en exampleTitles.ts', () => {
    expect(exampleTitles[entry.caseData.id]).toBeUndefined();
    expect(entry.label).toBe(exampleLabel(rajoFile.meta.id!, rajoFile.meta.title!));
    expect(entry.label).toBe(`rajo_estratificado: ${rajoFile.meta.title}`);
  });

  it('va en la categoría «Con juntas o anisotropía»', () => {
    expect(exampleKind(entry.caseData.model)).toBe('joints');
    const group = groupExamples(loadBuiltinCases()).find((g) => g.entries.some((e) => e.key === entry.key))!;
    expect(group.kind).toBe('joints');
    expect(EXAMPLE_KINDS.find((k) => k.id === group.kind)?.label).toBe('Con juntas o anisotropía');
  });

  it('el filtro lo encuentra por su id y por palabras de su título', () => {
    const all = loadBuiltinCases();
    const keys = (query: string): string[] => filterExamples(all, query).map((e) => e.key);
    expect(keys('rajo_estratificado')).toEqual([entry.key]);
    expect(keys('rajo estratificación')).toContain(entry.key);
    expect(keys('RAJO')).toContain(entry.key);
  });

  it('se abre como modelo sin errores, con su título, y es un modelo de la v0.8 con juntas', () => {
    const opened = docFromCase(entry.caseData)!;
    expect(opened).not.toBeNull();
    expect(opened.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(opened.doc.meta.title).toBe(rajoFile.meta.title);
    expect(validateLocal(opened.doc).filter((i) => i.severity === 'error')).toEqual([]);
    expect(minimalVersion(opened.doc)).toBe('0.8');
    expect(v08Fields(opened.doc).map((f) => f.field)).toContain('materials[0].joints');
    const joints = opened.doc.materials[0]!.joints!;
    expect(joints.map((j) => j.strength.model)).toEqual(['barton_bandis', 'mohr_coulomb']);
  });

  it('abrirlo y guardarlo no pierde nada: el archivo guardado es el mismo modelo', () => {
    const opened = docFromCase(entry.caseData)!;
    expect(JSON.parse(saveOgsJson(opened.doc))).toEqual(rajoFile);
  });
});
