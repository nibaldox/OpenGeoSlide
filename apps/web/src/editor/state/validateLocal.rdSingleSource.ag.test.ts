// WEB-integ · tarea 1: las reglas de `drawdown::validate` sobre materiales y cargas (envolvente R, fuente única de u, `bbar_fill`, carga con exceso;
// E20b §1, E20c §2-3) las emite UN solo sitio (`validateRapidDrawdown`) y la lista sigue el orden real del motor: `pore::validate` y después
// `drawdown::validate` (`loads::validate_document`).
import { describe, expect, it } from 'vitest';
import { openOgsJson } from '../../io/ogsJson';
import type { ModelDoc } from '../types';
import { AG_PARITY_CASES } from './parityCases.ag';
import { dam, type Json, RD_PARITY_CASES } from './parityCases.rapidDrawdown';
import { validateLocal } from './validateLocal';

const docOf = (model: Json): ModelDoc => openOgsJson(JSON.stringify(model)).doc as ModelDoc;
const errors = (d: ModelDoc): { path: string | null; text: string; code: string }[] =>
  validateLocal(d).filter((i) => i.severity === 'error').map((i) => ({ path: i.path, text: i.text, code: i.code }));

function repeated(list: readonly { path: string | null; text: string }[]): string[] {
  const seen = new Set<string>();
  const dup: string[] = [];
  for (const e of list) {
    const key = `${e.path}\u0000${e.text}`;
    if (seen.has(key)) dup.push(`${e.path}: ${e.text}`);
    seen.add(key);
  }
  return dup;
}

describe('desembalse rápido: una sola fuente para las reglas de materiales y cargas', () => {
  it('ningún modelo de la tabla de paridad de materiales y cargas repite una incidencia (mismo path y mismo mensaje)', () => {
    for (const c of AG_PARITY_CASES) expect(repeated(errors(c.doc)), c.name).toEqual([]);
  });

  it('ningún modelo de la tabla de paridad del desembalse repite una incidencia (mismo path y mismo mensaje)', () => {
    for (const c of RD_PARITY_CASES) expect(repeated(errors(docOf(c.model))), c.name).toEqual([]);
  });

  it('los modelos de las dos tablas son suficientes: hay rechazos con desembalse en ambas', () => {
    expect(AG_PARITY_CASES.filter((c) => c.doc.analysis.rapid_drawdown != null && c.verdict === 'reject').length).toBeGreaterThanOrEqual(8);
    expect(RD_PARITY_CASES.filter((c) => c.verdict === 'reject').length).toBeGreaterThanOrEqual(20);
  });

  it('cada regla de materiales y cargas sale una vez, con el código del desembalse', () => {
    const m = dam((x) => {
      const mat = (x.materials as Json[])[0] as Json;
      mat.bbar_fill = 0.5;
      mat.ru = 0.2;
      x.loads = [{ type: 'udl', id: 'u1', x1: 1, x2: 5, q: 10, excess_pore_pressure: true }];
    });
    const found = errors(docOf(m));
    expect(repeated(found)).toEqual([]);
    const text = found.map((e) => e.text);
    expect(text).toContain("con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[0].ru no se admite");
    expect(text).toContain('materials[0].bbar_fill es incompatible con analysis.rapid_drawdown');
    expect(text).toContain('loads[0].excess_pore_pressure es incompatible con analysis.rapid_drawdown');
    for (const e of found.filter((x) => /analysis\.rapid_drawdown/.test(x.text))) expect(e.code, e.text).toBe('editor.rapid_drawdown');
  });

  it('el orden es el del motor: pore::validate (una fuente por material) antes que drawdown::validate (sismo)', () => {
    const m = dam((x) => {
      const mat = (x.materials as Json[])[0] as Json;
      mat.ru = 0.3;
      mat.piezometric = 'dry';
      (x.analysis as Json).seismic = { kh: 0.1, kv: 0 };
    });
    const texts = errors(docOf(m)).map((e) => e.text);
    expect(texts[0]).toBe("el material 'dam' tiene piezometric y ru: un material usa una sola fuente de presión");
    const iPore = texts.indexOf(texts[0] as string);
    const iSeismic = texts.indexOf('analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown');
    expect(iSeismic).toBeGreaterThan(iPore);
  });
});
