// MB3-E-SEAM paso 3: el módulo diferido de la 0.3 (`wall/anchored/module.ts`) y sus tres stubs (T1 editor, T2 resultados, T3 diálogo).
// Fija el contrato que `WallApp` usa y que T1, T2 y T3 llenan sin tocar `module.ts`; y que nada fuera de `wall/anchored/` lo trae al chunk principal.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Doc } from '../form';
import type { WallAnyReport } from '../types';
import { ANCHORED_PDF_UNAVAILABLE } from '../report/content';
import type { WallRun } from '../views/types';
import { isAnchoredReport } from './types03';
import fhwaReport from './fixtures/fhwa_ejemplo_1.report.json';

const SRC = fileURLToPath(new URL('../../', import.meta.url));
const ANCHORED = ['Muro', 'Suelo', 'Agua y sobrecarga', 'Anclajes', 'Sección', 'Fondo'];

const { anchoredModule: mod } = await import('./module');
const report = fhwaReport as unknown as WallAnyReport;
if (!isAnchoredReport(report)) throw new Error('la fixture no es un informe 0.3');
const ok: WallRun = { kind: 'ok', revision: 1, report, text: '{}' };
const link = { reachable: () => true, go: () => undefined };

describe('AnchoredModule: lo que WallApp pide al chunk de la 0.3', () => {
  it('trae todos los miembros de la interfaz', () => {
    for (const key of ['skeleton', 'steps', 'stepOfPath', 'validate', 'missingFields', 'stepStates', 'Form', 'Canvas', 'Results', 'contents', 'hud', 'status', 'csv', 'Dialog'] as const) {
      expect(mod[key], key).toBeDefined();
    }
  });

  it('los pasos son seis, en el orden de E9 E-3, con Sección y Fondo opcionales y ids únicos', () => {
    expect(mod.steps.map((s) => s.label)).toEqual(ANCHORED);
    expect(new Set(mod.steps.map((s) => s.id)).size).toBe(6);
    expect(mod.steps.map((s) => s.optional)).toEqual([false, false, false, false, true, true]);
  });

  it('el esqueleto es un documento 0.3 del tipo, y la validación, los faltantes y los resúmenes lo aceptan', () => {
    const doc: Doc = mod.skeleton();
    expect(doc.version).toBe('0.3');
    expect((doc.wall as { type: string }).type).toBe('anchored_wall');
    expect(Array.isArray(mod.validate(doc))).toBe(true);
    expect(Array.isArray(mod.missingFields(doc))).toBe(true);
    const states = mod.stepStates(doc, mod.validate(doc), []);
    expect(Object.keys(states).sort()).toEqual(mod.steps.map((s) => s.id).sort());
    for (const s of Object.values(states)) expect(s.summary.length).toBeGreaterThan(0);
  });

  it('stepOfPath da un paso del módulo o null', () => {
    const ids = new Set(mod.steps.map((s) => s.id));
    for (const path of ['wall.height', 'ground.strata[0].unit_weight', 'ground.water', 'anchors.rows[1].depth', 'structure.steel_yield', 'basal.method']) {
      const id = mod.stepOfPath(path);
      expect(id !== null && ids.has(id), path).toBe(true);
    }
    expect(mod.stepOfPath('format')).toBeNull();
  });

  it('el PDF está bloqueado con el texto de E9 E-2 (el mismo con que content.ts lo rechaza), y feasible lee las filas', () => {
    expect(mod.pdfBlocked).toBe(ANCHORED_PDF_UNAVAILABLE);
    expect(mod.feasible(report as never)).toBe(true);
    expect(mod.feasible({ ...(report as object), rows: [...(report as { rows: { feasible: boolean }[] }).rows, { feasible: false }] } as never)).toBe(false);
    expect(mod.feasible({} as never)).toBe(false);
  });

  it('el chunk lleva su marca exclusiva, que carga_diferida.mjs busca', () => {
    expect(mod.mark).toBe('ogs-wall-anchored-0.3');
  });

  it('el CSV se llama «Cargas por anclaje (CSV)» y el archivo es <slug>-cargas.csv', () => {
    expect(mod.csv.label).toBe('Cargas por anclaje (CSV)');
    expect(mod.csv.fileName({ meta: { id: 'Muro Anclado Nº 1' } })).toBe('muro-anclado-n-1-cargas.csv');
    expect(mod.csv.fileName({})).toBe('muro-cargas.csv');
  });

  it('el chip y el HUD salen del informe 0.3, sin inventar un FS', () => {
    const status = mod.status(report as never);
    expect(status.text).toMatch(/^Calculado/);
    expect(['neutral', 'warn']).toContain(status.tone);
    const hud = mod.hud(report as never);
    expect(hud === null || typeof hud.title === 'string').toBe(true);
    expect(mod.contents.length).toBeGreaterThan(0);
  });

  it('los módulos reales de T1 y T2 se pintan (ya no los stubs de la costura): el formulario con campos, el Lienzo con figuras y los Resultados con tablas', () => {
    const doc = mod.skeleton();
    const form = renderToStaticMarkup(createElement(mod.Form, { ctx: { doc, issues: [], onSet: () => undefined }, onReplace: () => undefined, step: mod.steps[0]!.id }));
    expect(form).not.toContain('en construcción');
    expect(form).toMatch(/<(input|select)\b/);
    const view = { kind: 'anchored_wall' as const, doc, run: ok, current: true, selectedCase: null, onSelectCase: () => undefined, onGoToField: () => undefined, onViewChange: () => undefined, missingNotice: null, link };
    const canvas = renderToStaticMarkup(createElement(mod.Canvas, view));
    expect(canvas).not.toContain('en construcción');
    expect(canvas).toContain('<svg');
    const results = renderToStaticMarkup(createElement(mod.Results, view));
    expect(results).not.toContain('en construcción');
    expect(results).toContain('<table');
  });

  it('el diálogo 0.3 es diferido y se pinta con sus opciones («Calcular el cortante requerido») y «Cancelar»', async () => {
    const { default: Dialog } = await import('../../bridge/WallToSlopeDialog03');
    const html = renderToStaticMarkup(createElement(Dialog, { text: '{}', report: report as never, onCancel: () => undefined, onOpenSlope: async () => true, onGoToField: () => undefined }));
    expect(html).not.toContain('en construcción');
    expect(html).toContain('Calcular el cortante requerido');
    expect(html).toContain('Cancelar');
  });
});

// ── El chunk 0.3 no entra al chunk principal ───────────────────────────────────────────────────────────────────

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'wasm' ? [] : sources(path);
    return /\.(ts|tsx)$/.test(e.name) && !/\.(test|testutil)\.(ts|tsx)$/.test(e.name) ? [path] : [];
  });
}

describe('el chunk de la 0.3 solo se pide con import() dinámico', () => {
  const files = sources(SRC).map((f) => relative(SRC, f).split('\\').join('/'));
  const outside = files.filter((f) => !f.startsWith('wall/anchored/') && f !== 'bridge/WallToSlopeDialog03.tsx');
  const specifiers = (text: string) => [...text.matchAll(/(import\s+type\b[^;]*?from\s*|import\s*\(\s*|(?:^|\n)\s*import\b[^;]*?from\s*|export\b[^;]*?from\s*)['"]([^'"]+)['"]/g)].map((m) => ({ text: m[0], spec: m[2]! }));

  it('la lectura de los archivos funciona', () => {
    expect(outside.length).toBeGreaterThan(100);
    expect(files).toContain('wall/anchored/module.ts');
  });

  it('fuera de wall/anchored/, solo `import type` y `import("./anchored/module")` nombran sus archivos', () => {
    const offenders: string[] = [];
    for (const f of outside) {
      for (const { text, spec } of specifiers(readFileSync(join(SRC, f), 'utf8'))) {
        if (!/(^|\/)anchored\//.test(spec) && !/WallToSlopeDialog03$/.test(spec)) continue;
        const isType = /^import\s+type\b/.test(text.trimStart());
        const isModuleLoad = /^import\s*\(/.test(text.trimStart()) && /(^|\/)anchored\/module$/.test(spec);
        if (!isType && !isModuleLoad) offenders.push(`${f}: ${text.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('solo module.ts nombra a los stubs de las pistas (T1, T2 y T3), el diálogo con import() dinámico', () => {
    const text = readFileSync(join(SRC, 'wall/anchored/module.ts'), 'utf8');
    expect(text).toMatch(/from\s+'\.\/editor'/);
    expect(text).toMatch(/from\s+'\.\/results'/);
    expect(text).toMatch(/import\(\s*'\.\.\/\.\.\/bridge\/WallToSlopeDialog03'\s*\)/);
    expect(text).not.toMatch(/^import[^;]*WallToSlopeDialog03/m);
  });
});
