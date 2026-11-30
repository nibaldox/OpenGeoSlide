import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { alternativesFileName, fileSlug, openWallText, reportFileName, serializeReport, serializeWall, wallFileName } from './io';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import { WALL_EXAMPLES } from './examples';

const exampleText = (name: string) => readFileSync(new URL(`./examples/${name}.ogw.json`, import.meta.url), 'utf8');

describe('abrir y guardar sin pérdida', () => {
  it.each(WALL_EXAMPLES.map((e) => [e.file, e.text] as const))('%s: abrir y guardar da el mismo objeto', (_file, text) => {
    const opened = openWallText(text);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const saved = serializeWall(opened.doc);
    expect(JSON.parse(saved)).toEqual(JSON.parse(text));
  });

  it('el guardado conserva optimization cuando viene, y no lo añade cuando no viene', () => {
    const fhwa = openWallText(exampleText('fhwa_ejemplo_1'));
    if (!fhwa.ok) throw new Error(fhwa.message);
    expect(JSON.parse(serializeWall(fhwa.doc))).toHaveProperty('optimization');

    const withoutSweep = { ...fhwa.doc };
    delete withoutSweep.optimization;
    const reopened = JSON.parse(serializeWall(withoutSweep)) as Record<string, unknown>;
    expect(reopened).not.toHaveProperty('optimization');
    expect(reopened).toEqual(JSON.parse(JSON.stringify(withoutSweep)));
  });

  it('conserva los campos opcionales ausentes (no añade surcharge, unbonded ni active_pressure)', () => {
    const text = JSON.stringify({
      format: 'opengeoslide-wall',
      version: '0.1',
      units: 'SI',
      meta: { id: 'x', title: 'Y' },
      wall: { type: 'soldier_pile_lagging', height: 8, shaft_diameter: 0.6, length: 100 },
      ground: {
        retained: { unit_weight: 19, friction_angle: 32, cohesion: 0 },
        below_subgrade: { unit_weight: 20, friction_angle: 36, cohesion: 0 },
        water: 'none',
      },
      anchors: {
        rows: [{ depth: 1.8 }, { depth: 5 }],
        inclination: 15,
        spacing: 2.4,
        tendon: { type: 'bar' },
        bond: { ultimate_transfer: 75, factor_of_safety: 2, min_length: 4.5, max_length: 12, length_step: 0.5 },
        min_cover: 4.5,
      },
      pile: {
        steel_yield: 345,
        allowable_ratio: 0.55,
        radial_clearance: 0.05,
        embedment: { method: 'broms', factor_of_safety: 1.5, length_step: 0.5 },
      },
      campo_futuro: { nota: 'se conserva' },
    });
    const opened = openWallText(text);
    if (!opened.ok) throw new Error(opened.message);
    expect(JSON.parse(serializeWall(opened.doc))).toEqual(JSON.parse(text));
  });

  it('el texto guardado termina en fin de línea y va con sangría de 2 espacios', () => {
    const saved = serializeWall({ a: 1, b: { c: [2] } });
    expect(saved.endsWith('\n')).toBe(true);
    expect(saved.split('\n')[1]).toBe('  "a": 1,');
  });
});

describe('abrir: errores', () => {
  it('un texto que no es JSON da un mensaje en español', () => {
    const opened = openWallText('{ no es json');
    expect(opened.ok).toBe(false);
    if (!opened.ok) expect(opened.message.startsWith('el texto no es un JSON válido: ')).toBe(true);
  });

  it('un JSON que no es objeto se rechaza', () => {
    expect(openWallText('[1, 2]')).toEqual({ ok: false, message: 'el documento debe ser un objeto JSON' });
    expect(openWallText('"texto"')).toEqual({ ok: false, message: 'el documento debe ser un objeto JSON' });
  });
});

describe('nombres de archivo', () => {
  it('el nombre por omisión sale de meta.id', () => {
    const doc = { meta: { id: 'fhwa-ejemplo-1', title: 'FHWA' } };
    expect(wallFileName(doc)).toBe('fhwa-ejemplo-1.ogw.json');
    expect(alternativesFileName(doc)).toBe('fhwa-ejemplo-1-alternativas.csv');
  });

  it('el slug quita acentos y símbolos, y cae en «muro» si no queda nada', () => {
    expect(fileSlug('Muro de la Ñandú · 2026 (rev. B)')).toBe('muro-de-la-nandu-2026-rev-b');
    expect(fileSlug('¡¡¡')).toBe('muro');
    expect(fileSlug(undefined)).toBe('muro');
    expect(wallFileName({})).toBe('muro.ogw.json');
  });
});

describe.skipIf(!wallWasmBuilt)('el documento guardado sigue siendo entrada válida del motor', () => {
  it('abrir, guardar y calcular el ejemplo FHWA da el mismo informe que el texto original', async () => {
    const mod = await loadRealWallModule();
    if (!mod) throw new Error('el módulo WASM debía estar generado');
    const original = exampleText('fhwa_ejemplo_1');
    const opened = openWallText(original);
    if (!opened.ok) throw new Error(opened.message);
    expect(mod.wall_design_json(serializeWall(opened.doc))).toBe(mod.wall_design_json(original));
  });
});

describe.skipIf(!wallWasmBuilt)('exportar CSV: la tabla del motor tal cual (RFC 4180)', () => {
  it('S1 da 46 líneas (cabecera y 45 alternativas), cada registro terminado en CRLF', async () => {
    const mod = await loadRealWallModule();
    if (!mod) throw new Error('el módulo WASM debía estar generado');
    const csv = mod.wall_alternatives_csv(exampleText('sintetico_s1'));
    expect(csv.endsWith('\r\n')).toBe(true);
    const records = csv.split('\r\n').filter((line) => line.length > 0);
    expect(records).toHaveLength(46);
    expect(records[0]?.startsWith('spacing,inclination,feasible,reasons,')).toBe(true);
  });
});

describe('exportar el informe JSON (MB-E16 punto 14)', () => {
  it('el nombre es el slug del identificador con -informe.json', () => {
    expect(reportFileName({ meta: { id: 'Muro Berlinés 1' } })).toBe('muro-berlines-1-informe.json');
    expect(reportFileName({})).toBe('muro-informe.json');
  });

  it('el texto es { document, report } con sangría de 2 espacios y fin de línea', () => {
    const document = { meta: { id: 'x' }, wall: { type: 'cantilever_retaining' } };
    const report = { engine: 'ogs-wall 0.0.0', warnings: [] };
    const text = serializeReport(document, report);
    expect(text.endsWith('}\n')).toBe(true);
    expect(JSON.parse(text)).toEqual({ document, report });
    expect(text.startsWith('{\n  "document": {\n    "meta"')).toBe(true);
  });
});
