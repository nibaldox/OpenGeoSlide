// M1 (07_CONTRATOS_M1.md E18j §3): la vista «Casos de verificación» no lista los ejemplos de demostración (clave `example:`), que no tienen
// comprobaciones; siguen en el catálogo del editor (el selector de ejemplos).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { verificationCases } from './slope/CasesView';
import { DEMO_KEY_PREFIX, loadBuiltinCases, loadDemoExamples, type CaseEntry } from './cases';
import type { Model } from './engine/types';

const caseFiles = readdirSync(new URL('../../../verification/cases/', import.meta.url)).filter((f) => /^[A-Z][\w-]*\.json$/.test(f));
const entry = (key: string, id: string, checks: number): CaseEntry => ({
  key,
  label: id,
  caseData: { id, title: id, model: {} as Model, checks: Array.from({ length: checks }, () => ({}) as CaseEntry['caseData']['checks'][number]) },
});

describe('«Casos de verificación» lista solo casos publicados', () => {
  const catalog = loadBuiltinCases();
  const shown = verificationCases();

  it('son los casos de verification/cases, en el orden del catálogo, sin las demostraciones', () => {
    const demos = loadDemoExamples();
    expect(demos.length).toBeGreaterThan(0);
    expect(shown).toHaveLength(caseFiles.length);
    expect(shown).toHaveLength(catalog.length - demos.length);
    expect(shown.map((c) => c.key)).toEqual(catalog.filter((c) => !c.key.startsWith(DEMO_KEY_PREFIX)).map((c) => c.key));
    expect(shown.some((c) => c.key.startsWith(DEMO_KEY_PREFIX))).toBe(false);
    expect(shown.map((c) => c.caseData.id)).not.toContain('rajo_estratificado');
  });

  it('la demostración sigue en el catálogo del editor', () => {
    expect(catalog.map((c) => c.key)).toContain('example:rajo_estratificado');
  });

  it('el primero de la lista sigue siendo el primero del catálogo: el filtro no cambia el orden', () => {
    expect(shown[0]!.key).toBe(catalog[0]!.key);
  });

  it('con un catálogo dado: quita las claves example: y deja lo demás como está', () => {
    const list = [entry('a.json', 'A', 2), entry('example:demo', 'demo', 0), entry('b.json', 'B', 0), entry('upload:x', 'X', 1)];
    expect(verificationCases(list).map((c) => c.key)).toEqual(['a.json', 'b.json', 'upload:x']);
  });

  it('sin ningún caso publicado, conserva el ejemplo de respaldo (tiene comprobaciones) y no las demostraciones', () => {
    const fallback = [entry('example:acads1a', 'ACADS', 2), entry('example:demo', 'demo', 0)];
    expect(verificationCases(fallback).map((c) => c.key)).toEqual(['example:acads1a']);
    expect(verificationCases([])).toEqual([]);
  });

  it('la vista usa esa lista, no el catálogo entero', () => {
    // La vista vive en `slope/CasesView.tsx` (módulo diferido con el editor): el cuerpo de `CasesView` es el que importa.
    const src = readFileSync(new URL('./slope/CasesView.tsx', import.meta.url), 'utf8');
    const view = src.slice(src.indexOf('export function CasesView('));
    expect(view).toContain('useState<CaseEntry[]>(() => verificationCases())');
    expect(view).not.toContain('loadBuiltinCases');
  });
});
