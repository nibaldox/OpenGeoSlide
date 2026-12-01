// MB-E26.6 · rótulos de las figuras del PDF: ninguno se superpone a otro, ninguno queda a menos de 1,5 mm de una punta de
// flecha, de una cota o del contorno de un diagrama que no sea el suyo, y todos quedan dentro del marco. Se mide con las cajas
// de los rótulos (ancho con la métrica real de DejaVu) y los segmentos de flechas, cotas, contornos y guías de cada dibujo.
import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import { registerFonts, Writer } from '../../report/writer';
import { wallWasmBuilt } from '../realWasm';
import type { LabelBox, Mark } from './canvas';
import { boxPointDistance, boxSegmentDistance, boxesOverlap, DIMENSION_LABEL_LINE_CLEAR_MM, labelProblems, LABEL_CLEAR_MM, markProblem, stackRows } from './clearance';
import { buildWallReportContent } from './content';
import { drawFigure } from './figures';
import { exampleInput, loadFont } from './pdfFixtures.testutil';
import type { WallFigureSpec } from './types';

async function newWriter(): Promise<Writer> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: false });
  registerFonts(doc, await loadFont('DejaVuSans.ttf'), await loadFont('DejaVuSans-Bold.ttf'));
  const w = new Writer(doc);
  w.subscripts = true;
  return w;
}

async function figureOf(name: string): Promise<WallFigureSpec> {
  const c = buildWallReportContent(await exampleInput(name));
  for (const s of c.sections) for (const b of s.blocks) if (b.kind === 'figure') return b.figure;
  throw new Error(`${name} no tiene figura`);
}

const box = (id: string, x1: number, y1: number, x2: number, y2: number): LabelBox => ({ id, x1, y1, x2, y2 });
const arrow = (pts: [number, number][], owners?: string[]): Mark => ({ kind: 'arrow', pts, ...(owners ? { owners } : {}) });

describe('geometría de la separación (pura)', () => {
  it('distancia de un punto y de un segmento a una caja', () => {
    const b = box('a', 0, 0, 10, 4);
    expect(boxPointDistance(b, [5, 2])).toBe(0);
    expect(boxPointDistance(b, [13, 4])).toBe(3);
    expect(boxPointDistance(b, [13, 8])).toBe(5);
    expect(boxSegmentDistance(b, [-5, 2], [15, 2])).toBe(0);
    expect(boxSegmentDistance(b, [12, -5], [12, 9])).toBe(2);
    expect(boxSegmentDistance(b, [0, 6], [10, 6])).toBe(2);
    expect(boxSegmentDistance(b, [11, 5], [14, 8])).toBeCloseTo(Math.hypot(1, 1), 9);
  });

  it('dos cajas se pisan si se cruzan; tocarse por el borde no cuenta', () => {
    expect(boxesOverlap(box('a', 0, 0, 10, 4), box('b', 9, 3, 20, 8))).toBe(true);
    expect(boxesOverlap(box('a', 0, 0, 10, 4), box('b', 10, 0, 20, 4))).toBe(false);
    expect(boxesOverlap(box('a', 0, 0, 10, 4), box('b', 11, 0, 20, 4), 2)).toBe(true);
  });

  it('un rótulo a menos de 1,5 mm de la cola o de la punta de una flecha ajena incumple; de la suya, no', () => {
    const label = box('H', 10, 10, 30, 14);
    const tail: [number, number][] = [[8.8, 12], [0, 12]];
    expect(markProblem(label, arrow(tail))).toMatch(/cola/);
    expect(markProblem(label, arrow([[0, 12], [8.8, 12]]))).toMatch(/punta/);
    expect(markProblem(label, arrow(tail, ['H']))).toBeNull();
    expect(markProblem(label, arrow([[0, 12], [8, 12]]))).toBeNull();
    expect(LABEL_CLEAR_MM).toBe(1.5);
  });

  it('una cota y el contorno de un diagrama ajenos a menos de 1,5 mm incumplen', () => {
    const label = box('p_e', 10, 10, 30, 14);
    expect(markProblem(label, { kind: 'dimension', pts: [[9, 0], [9, 30]] })).toMatch(/cota/);
    expect(markProblem(label, { kind: 'contour', pts: [[20, 0], [20, 30]] })).toMatch(/contorno/);
    expect(markProblem(label, { kind: 'contour', pts: [[20, 0], [20, 30]], owners: ['p_e'] })).toBeNull();
    expect(markProblem(label, { kind: 'contour', pts: [[40, 0], [40, 30]] })).toBeNull();
  });

  it('labelProblems: un rótulo fuera del marco y dos que se pisan', () => {
    const frame = { x: 0, y: 0, width: 50, height: 50 };
    expect(labelProblems([box('a', 1, 1, 10, 5), box('b', 20, 20, 30, 24)], [], frame)).toEqual([]);
    expect(labelProblems([box('a', -1, 1, 10, 5)], [], frame)).toEqual(['«a» sale del marco de la figura']);
    expect(labelProblems([box('a', 1, 1, 10, 5), box('b', 5, 3, 15, 8)], [], frame)).toEqual(['«a» y «b» se pisan']);
  });
});

describe('stackRows: una columna de rótulos que no se pisan', () => {
  const gaps = (ys: number[]): number[] => ys.slice(1).map((y, i) => y - (ys[i] as number));

  it('lo que ya está separado no se mueve', () => {
    expect(stackRows([10, 40, 80], 15, 0, 200)).toEqual([10, 40, 80]);
  });

  it('el de abajo baja lo justo; el orden de entrada se conserva', () => {
    expect(stackRows([100, 104, 108], 15, 0, 300)).toEqual([100, 115, 130]);
    expect(stackRows([108, 100, 104], 15, 0, 300)).toEqual([130, 100, 115]);
  });

  it('si el último se sale por abajo, la columna sube sin pasar del mínimo', () => {
    const ys = stackRows([180, 184, 188], 15, 0, 190);
    expect(ys[2]).toBeLessThanOrEqual(190);
    expect(gaps(ys).every((g) => g >= 15 - 1e-9)).toBe(true);
    const tight = stackRows([5, 6, 7], 15, 0, 20);
    expect(tight.every((y) => y >= 0)).toBe(true);
    expect(gaps(tight).every((g) => g >= 15 - 1e-9)).toBe(true);
  });
});

describe.skipIf(!wallWasmBuilt)('rótulos de las figuras de los cuatro tipos (MB-E26.6)', () => {
  const CASES = ['craig_ejemplo_6_4', 'fhwa_ejemplo_1', 'das_tablestaca', 'kramer_ejemplo_11_1', 'sintetico_s2_muro'];

  for (const name of CASES) {
    it(`${name}: sin intersecciones entre rótulos, flechas, cotas y contornos, y dentro del marco`, async () => {
      const spec = await figureOf(name);
      const w = await newWriter();
      const drawn = drawFigure(w, spec, 1);
      expect(drawn.length).toBeGreaterThan(0);
      for (const [i, d] of drawn.entries()) {
        expect(d.labels.length, `${name} figura ${i + 1}: rótulos medidos`).toBeGreaterThan(0);
        expect(labelProblems(d.labels, d.marks, d.box), `${name} figura ${i + 1}`).toEqual([]);
      }
    });
  }

  it('las pruebas miden algo: la figura del voladizo tiene flechas, cotas y guías, y el berlinés y la tablestaca, contornos', async () => {
    const kinds = async (name: string): Promise<Set<string>> => {
      const drawn = drawFigure(await newWriter(), await figureOf(name), 1);
      return new Set(drawn.flatMap((d) => d.marks.map((m) => m.kind)));
    };
    expect([...(await kinds('craig_ejemplo_6_4'))].sort()).toEqual(expect.arrayContaining(['arrow', 'dimension']));
    expect([...(await kinds('fhwa_ejemplo_1'))].sort()).toEqual(expect.arrayContaining(['arrow', 'contour', 'dimension']));
    expect([...(await kinds('das_tablestaca'))].sort()).toEqual(expect.arrayContaining(['contour', 'dimension', 'guide']));
    expect([...(await kinds('kramer_ejemplo_11_1'))]).toContain('contour');
  });

  it('el rótulo de la cota H queda a 5 mm o más de la línea de las colas de P_qh y P_Ah (no se lee como el de una flecha)', async () => {
    for (const name of ['craig_ejemplo_6_4', 'sintetico_s2_muro']) {
      const [d] = drawFigure(await newWriter(), await figureOf(name), 1);
      const h = d?.labels.find((l) => l.id === 'H');
      expect(h, `${name}: rótulo H`).toBeDefined();
      for (const m of (d?.marks ?? []).filter((x) => x.kind === 'arrow' && (x.owners?.includes('Ah') || x.owners?.includes('qh')))) {
        expect(markProblem(h as LabelBox, m, DIMENSION_LABEL_LINE_CLEAR_MM), `${name}: H frente a ${m.owners?.join('/')}`).toBeNull();
      }
    }
  });

  it('en el voladizo la cota H va por fuera de las flechas de fuerza (a la derecha de sus colas)', async () => {
    const [d] = drawFigure(await newWriter(), await figureOf('craig_ejemplo_6_4'), 1);
    const dims = (d?.marks ?? []).filter((m) => m.kind === 'dimension' && m.owners?.includes('H'));
    const arrows = (d?.marks ?? []).filter((m) => m.kind === 'arrow' && (m.owners?.includes('Ah') || m.owners?.includes('qh')));
    expect(dims).toHaveLength(1);
    expect(arrows.length).toBeGreaterThanOrEqual(2);
    const hx = (dims[0]?.pts[0] as [number, number])[0];
    for (const a of arrows) for (const p of a.pts) expect(p[0], 'extremo de flecha de fuerza').toBeLessThan(hx - 1e-6);
  });
});
