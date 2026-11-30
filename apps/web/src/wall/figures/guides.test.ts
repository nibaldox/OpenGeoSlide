import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cantileverFigureInput } from '../figureInputs';
import type { Doc } from '../form';
import { loadRealWallModule, wallWasmBuilt } from '../realWasm';
import type { WallRetainingReport } from '../types';
import { boxesOverlap, retainingFigure, segmentsCross, type Box, type PxLine } from './retaining';

// Guías de los rótulos de la figura del voladizo (MB-P1U2): dos guías nunca se cruzan, y un rótulo no cae sobre una caja
// que el HUD cubre. Los casos salen del motor WASM real (si está generado); `segmentsCross` se prueba siempre.

const EXAMPLES = new URL('../examples/', import.meta.url);
const CANTILEVER = ['sintetico_s2_muro', 'craig_ejemplo_6_4'] as const;

function line(x1: number, y1: number, x2: number, y2: number): PxLine {
  return { x1, y1, x2, y2 };
}

describe('segmentsCross', () => {
  it('detecta un cruce en el interior de los dos segmentos', () => {
    expect(segmentsCross(line(0, 0, 10, 10), line(0, 10, 10, 0))).toBe(true);
  });

  it('no cuenta dos segmentos que solo comparten un extremo ni los paralelos', () => {
    expect(segmentsCross(line(0, 0, 10, 0), line(10, 0, 10, 10))).toBe(false);
    expect(segmentsCross(line(0, 0, 10, 0), line(0, 5, 10, 5))).toBe(false);
  });

  it('no cuenta segmentos que se cruzarían fuera de uno de ellos', () => {
    expect(segmentsCross(line(0, 0, 10, 0), line(20, -5, 20, 5))).toBe(false);
  });
});

/** El informe del motor real y el documento de un caso del voladizo, o `null` si el WASM no está generado. */
async function cantileverCase(name: (typeof CANTILEVER)[number]) {
  const module = await loadRealWallModule();
  if (module === null) return null;
  const text = readFileSync(new URL(`${name}.ogw.json`, EXAMPLES), 'utf8');
  const report = JSON.parse(module.wall_design_json(text)) as WallRetainingReport;
  const doc = JSON.parse(text) as Doc;
  return { report, doc };
}

describe.skipIf(!wallWasmBuilt)('guías de la figura del voladizo (motor real)', () => {
  for (const name of CANTILEVER) {
    it(`${name}: ninguna guía cruza a otra, a 760 × 640 y 560 × 420`, async () => {
      const loaded = await cantileverCase(name);
      if (loaded === null) return;
      const { report, doc } = loaded;
      for (const row of report.stability.cases) {
        const input = cantileverFigureInput(report, doc, row.id);
        if (input === null) continue;
        for (const [w, h] of [
          [760, 640],
          [560, 420],
        ] as const) {
          const fig = retainingFigure(input, w, h);
          const guides = fig.labels.flatMap((l) => (l.guide ? [l.guide] : []));
          for (let i = 0; i < guides.length; i += 1) {
            for (let j = i + 1; j < guides.length; j += 1) {
              expect(segmentsCross(guides[i], guides[j]), `${name} ${row.id} ${w}×${h}: guías ${i} y ${j}`).toBe(false);
            }
          }
        }
      }
    });

    it(`${name}: un rótulo no se solapa con la caja cubierta por el HUD`, async () => {
      const loaded = await cantileverCase(name);
      if (loaded === null) return;
      const input = cantileverFigureInput(loaded.report, loaded.doc, loaded.report.stability.default_case);
      if (input === null) return;
      // Una caja arriba a la izquierda, como la del HUD (tamaño en px de la figura).
      const covered: Box = { x0: 0, y0: 0, x1: 260, y1: 170 };
      const fig = retainingFigure(input, 760, 640, [covered]);
      for (const l of fig.labels) {
        expect(boxesOverlap(l.box, covered), `${name}: rótulo ${l.id} bajo el HUD`).toBe(false);
      }
    });
  }
});

// Tamaños reales del hueco de la figura en el lienzo (MB-P1U2, corrección 2): ancho del hueco × alto menos el pie del voladizo
// (60 px). 722 × 596 es el de 1440 px, 676 × 424 el de 1024 px y 340 × 420 el del teléfono de 390 px.
const REAL_SIZES = [
  [722, 596],
  [676, 424],
  [340, 420],
] as const;

describe.skipIf(!wallWasmBuilt)('guías en los tamaños reales del lienzo (motor real)', () => {
  for (const name of CANTILEVER) {
    it(`${name}: ninguna guía cruza a otra en 1440, 1024 y 390 px`, async () => {
      const loaded = await cantileverCase(name);
      if (loaded === null) return;
      const { report, doc } = loaded;
      for (const row of report.stability.cases) {
        const input = cantileverFigureInput(report, doc, row.id);
        if (input === null) continue;
        for (const [w, h] of REAL_SIZES) {
          const fig = retainingFigure(input, w, h);
          const guides = fig.labels.flatMap((l) => (l.guide ? [l.guide] : []));
          for (let i = 0; i < guides.length; i += 1) {
            for (let j = i + 1; j < guides.length; j += 1) {
              expect(segmentsCross(guides[i], guides[j]), `${name} ${row.id} ${w}×${h}: guías ${i} y ${j}`).toBe(false);
            }
          }
        }
      }
    });
  }

  it('en 340 px (teléfono) la figura usa rótulos cortos y la base mide al menos 90 px', async () => {
    const loaded = await cantileverCase('craig_ejemplo_6_4');
    if (loaded === null) return;
    const { report, doc } = loaded;
    const input = cantileverFigureInput(report, doc, report.stability.default_case);
    if (input === null) return;
    const fig = retainingFigure(input, 340, 420);
    expect(fig.scale.denominator).toBe(100);
    expect(fig.geometry.b * fig.scale.pxPerMeter).toBeGreaterThanOrEqual(90);
    // Ningún rótulo largo: ni «terreno del frente», ni «recubrimiento», ni cifras con su unidad.
    for (const l of fig.labels) expect(l.text.length, `rótulo ${l.id}: «${l.text}»`).toBeLessThanOrEqual(8);
  });
});
