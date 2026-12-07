// Validación local del desembalse rápido (E20b §1): lo que la tabla de paridad (`parityCases.rapidDrawdown.ts`) no mira:
// la ruta de cada incidencia (el `data-path` del campo del panel), que se listan todos los errores de reglas independientes, la puerta de
// versión y el evaluador de líneas.
import { describe, expect, it } from 'vitest';
import { openOgsJson } from '../../io/ogsJson';
import type { Point } from '../../engine/types';
import type { ModelDoc } from '../types';
import { dam, type Json } from './parityCases.rapidDrawdown';
import { lineY, RD_ALLOWED_METHODS, RD_DEFAULT_METHOD, RD_METHOD_LABELS, RD_METHOD_ORDER } from './rapidDrawdown';
import { validateLocal } from './validateLocal';

const docOf = (m: Json): ModelDoc => openOgsJson(JSON.stringify(m)).doc as ModelDoc;
const errors = (d: ModelDoc): { path: string | null; text: string; code: string }[] =>
  validateLocal(d).filter((i) => i.severity === 'error').map((i) => ({ path: i.path, text: i.text, code: i.code }));
const rd = (m: Json): Json => (m.analysis as Json).rapid_drawdown as Json;
/** El documento del editor con la edición hecha directamente: `openOgsJson` no abre un archivo que el motor rechazaría (versión, bloque probabilístico). */
const edited = (edit: (d: Json) => void): ModelDoc => {
  const d = structuredClone(docOf(dam())) as unknown as Json;
  edit(d);
  return d as unknown as ModelDoc;
};

describe('desembalse rápido: validación local', () => {
  it('un modelo válido no da errores y la preselección es Duncan de 3 etapas (§G-1.b)', () => {
    expect(errors(docOf(dam()))).toEqual([]);
    expect(RD_DEFAULT_METHOD).toBe('duncan_3_stage');
    expect(RD_METHOD_ORDER[0]).toBe(RD_DEFAULT_METHOD);
    expect(Object.keys(RD_METHOD_LABELS)).toEqual([...RD_METHOD_ORDER]);
    expect(RD_ALLOWED_METHODS).toEqual(['bishop', 'spencer', 'morgenstern_price']);
  });

  it('cada error lleva el código `editor.rapid_drawdown` y la ruta del campo que lo causa', () => {
    const cases: [string, (m: Json) => void, string][] = [
      ['línea de antes corta', (m) => (rd(m).piezometric_line_before = [[0, 10]]), '/analysis/rapid_drawdown/piezometric_line_before'],
      ['sin línea de después', (m) => delete (m.water as Json).piezometric_line, '/water/piezometric_line'],
      ['c_r', (m) => (((m.materials as Json[])[0] as Json).drawdown = { c_r: -1, phi_r: 16 }), '/materials/0/drawdown/c_r'],
      ['phi_r', (m) => (((m.materials as Json[])[0] as Json).drawdown = { c_r: 1, phi_r: 95 }), '/materials/0/drawdown/phi_r'],
      ['sismo', (m) => ((m.analysis as Json).seismic = { kh: 0.1, kv: 0 }), '/analysis/seismic'],
      ['grieta', (m) => ((m.analysis as Json).tension_crack = { depth: 2, water_fill: 1 }), '/analysis/tension_crack'],
      ['método', (m) => ((m.analysis as Json).methods = ['janbu_corrected']), '/analysis/methods'],
      ['probabilístico', (m) => ((m.analysis as Json).probabilistic = { samples: 100, seed: 1, variables: [] }), '/analysis/probabilistic'],
    ];
    for (const [name, edit, path] of cases) {
      const found = errors(edited(edit)).filter((e) => e.code === 'editor.rapid_drawdown');
      expect(found.map((e) => e.path), name).toContain(path);
    }
  });

  it('lista todos los errores independientes: el motor se detiene en el primero, el editor da los demás', () => {
    const d = docOf(
      dam((m) => {
        (m.analysis as Json).seismic = { kh: 0.1, kv: 0 };
        (m.analysis as Json).tension_crack = { depth: 2, water_fill: 1 };
        (m.analysis as Json).methods = ['bishop', 'janbu_simplified'];
      }),
    );
    expect(errors(d).map((e) => e.text)).toEqual([
      'analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown',
      'analysis.tension_crack es incompatible con analysis.rapid_drawdown',
      'analysis.methods: "janbu_simplified" no se admite con analysis.rapid_drawdown (solo bishop, spencer y morgenstern_price)',
    ]);
  });

  it('con `rapid_drawdown: null` o `drawdown: null` el campo cuenta como ausente', () => {
    const m = dam((x) => {
      ((x.materials as Json[])[0] as Json).drawdown = null;
      (x.analysis as Json).rapid_drawdown = null;
    });
    expect(errors(docOf(m))).toEqual([]);
  });

  it('con una versión anterior a la 0.10 manda la puerta de versión', () => {
    const found = errors(edited((d) => (d.version = '0.9'))).map((e) => e.text);
    expect(found[0]).toBe('materials[0].drawdown requiere version "0.10"');
  });

  it('un archivo sin `method` o sin la línea de antes lo dice con el texto del motor', () => {
    expect(errors(docOf(dam((m) => delete rd(m).method)))[0]?.text).toBe('analysis.rapid_drawdown.method es obligatorio');
    expect(errors(docOf(dam((m) => delete rd(m).piezometric_line_before)))[0]?.text).toBe('analysis.rapid_drawdown.piezometric_line_before es obligatorio');
  });

  it('la comparación de las líneas es en todo x del modelo, con la ordenada constante fuera de los extremos', () => {
    const line: Point[] = [[10, 4], [20, 8]];
    expect(lineY(line, 0)).toBe(4);
    expect(lineY(line, 15)).toBe(6);
    expect(lineY(line, 99)).toBe(8);
    expect(lineY([], 1)).toBeNull();
    // Cruce a mitad de modelo entre dos vértices: lo ve el vértice de la otra línea (x = 25).
    const crossing = dam((m) => (rd(m).piezometric_line_before = [[0, 10], [25, 1], [50, 10]]));
    expect(errors(docOf(crossing))[0]?.text).toContain('en x = 25 (1 < 2)');
    // Igualdad: se permite.
    expect(errors(docOf(dam((m) => (rd(m).piezometric_line_before = [[0, 2], [50, 2]]))))).toEqual([]);
  });
});
