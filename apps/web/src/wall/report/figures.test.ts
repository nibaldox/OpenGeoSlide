// MB-P3P · figuras vectoriales del informe PDF del muro (MB-E25.3): escala de la serie normalizada y verdadera sobre el papel,
// rótulos que no se pisan (medidos con DejaVu) y figuras dentro de la página.
import { readFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import { CONTENT_W, registerFonts, Writer } from '../../report/writer';
import { cantileverFigureInput } from '../figureInputs';
import { BERLIN_SCALES } from '../figures/berlinLayout';
import { wallWasmBuilt } from '../realWasm';
import type { WallRetainingReport } from '../types';
import { buildWallReportContent } from './content';
import { drawFigure, RETAINING_SCALES, SHEET_SCALES, scaleText } from './figures';
import { exampleInput, loadFont, pdfOf } from './pdfFixtures.testutil';
import { PX_MM } from './canvas';
import { decodeText } from '../../report/pdfText.testutil';
import type { WallFigureSpec } from './types';

async function newWriter(): Promise<{ w: Writer; doc: jsPDF }> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: false });
  registerFonts(doc, await loadFont('DejaVuSans.ttf'), await loadFont('DejaVuSans-Bold.ttf'));
  const w = new Writer(doc);
  w.subscripts = true;
  return { w, doc };
}

async function figureOf(name: string): Promise<WallFigureSpec> {
  const c = buildWallReportContent(await exampleInput(name));
  for (const s of c.sections) for (const b of s.blocks) if (b.kind === 'figure') return b.figure;
  throw new Error(`${name} no tiene figura`);
}

/** Las cajas se pisan si se cruzan (tocarse por el borde no cuenta). */
const overlap = (a: { x1: number; x2: number; y1: number; y2: number }, b: { x1: number; x2: number; y1: number; y2: number }): boolean =>
  a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

describe('escala escrita en el pie', () => {
  it('scaleText dice 1:N y cuántos milímetros mide un metro', () => {
    expect(scaleText(100)).toBe('Escala 1:100 (a 100 % sobre el papel; 1 m = 10 mm)');
    expect(scaleText(75)).toBe('Escala 1:75 (a 100 % sobre el papel; 1 m = 13,3 mm)');
  });
});

describe.skipIf(!wallWasmBuilt)('figuras de los cuatro tipos', () => {
  for (const name of ['craig_ejemplo_6_4', 'sintetico_s2_muro']) {
    it(`${name}: la escala es de la serie normalizada, está en el pie y es la del papel`, async () => {
      const spec = await figureOf(name);
      if (spec.type !== 'retaining') throw new Error('se esperaba el muro en voladizo');
      const { w, doc } = await newWriter();
      const rects: { w: number; h: number }[] = [];
      const original = doc.rect.bind(doc);
      (doc as unknown as { rect: unknown }).rect = (x: number, y: number, rw: number, rh: number, style?: string) => {
        rects.push({ w: rw, h: rh });
        return original(x, y, rw, rh, style);
      };
      const [drawn] = drawFigure(w, spec, 1);
      expect(drawn?.denominator).not.toBeNull();
      expect(RETAINING_SCALES as readonly number[]).toContain(drawn?.denominator);
      expect(drawn?.caption).toContain(scaleText(drawn?.denominator as number));
      // El ancho de la losa en el papel es B·1000/N mm: la escala escrita es la dibujada.
      const input = spec.input;
      const b = input.toe + input.stemThickness + input.heel;
      const expected = (b * 1000) / (drawn?.denominator as number);
      expect(rects.some((r) => Math.abs(r.w - expected) < 1e-6), `losa de ${expected} mm`).toBe(true);
      // La figura cabe en la columna de texto y en la página.
      expect((drawn?.box.width as number) <= CONTENT_W + 8 + 1e-6).toBe(true);
      expect((drawn?.box.y as number) + (drawn?.box.height as number)).toBeLessThan(279);
    });

    it(`${name}: los rótulos de la figura no se pisan entre sí ni salen del marco`, async () => {
      const spec = await figureOf(name);
      const { w } = await newWriter();
      const [drawn] = drawFigure(w, spec, 1);
      const labels = drawn?.labels ?? [];
      expect(labels.length).toBeGreaterThan(5);
      for (let i = 0; i < labels.length; i += 1) {
        const a = labels[i];
        if (!a || !drawn) continue;
        expect(a.x1, `${a.id} a la izquierda`).toBeGreaterThanOrEqual(drawn.box.x - 1e-6);
        expect(a.x2, `${a.id} a la derecha`).toBeLessThanOrEqual(drawn.box.x + drawn.box.width + 1e-6);
        for (let j = i + 1; j < labels.length; j += 1) {
          const b = labels[j];
          if (b) expect(overlap(a, b), `${a.id} y ${b.id} se pisan`).toBe(false);
        }
      }
    });
  }

  it('berlinés: sección y diagrama a la misma escala de la serie, y la barra mide lo que dice', async () => {
    const spec = await figureOf('fhwa_ejemplo_1');
    if (spec.type !== 'berlin') throw new Error('se esperaba el berlinés');
    const { w } = await newWriter();
    const drawn = drawFigure(w, spec, 1);
    expect(drawn).toHaveLength(2);
    expect(drawn[0]?.denominator).toBe(drawn[1]?.denominator);
    expect(BERLIN_SCALES as readonly number[]).toContain(drawn[0]?.denominator);
    for (const d of drawn) expect(d.box.y + d.box.height).toBeLessThan(279);
    expect(drawn[0]?.caption).toContain(`Escala 1:${drawn[0]?.denominator}`);
  });

  it('tablestaca: escala vertical de la serie; el gráfico sísmico no declara escala', async () => {
    const sheet = await figureOf('das_tablestaca');
    const seismic = await figureOf('kramer_ejemplo_11_1');
    const { w } = await newWriter();
    const [s] = drawFigure(w, sheet, 1);
    expect(SHEET_SCALES as readonly number[]).toContain(s?.denominator);
    expect(s?.caption).toContain('no está a escala horizontal');
    const { w: w2 } = await newWriter();
    const [g] = drawFigure(w2, seismic, 1);
    expect(g?.denominator).toBeNull();
    expect(g?.caption).toContain('no lleva escala de longitud');
  });

  it('una figura al pie de la página pasa entera a la siguiente: nunca queda cortada', async () => {
    const spec = await figureOf('craig_ejemplo_6_4');
    const { w, doc } = await newWriter();
    w.y = 230;
    const [drawn] = drawFigure(w, spec, 1);
    expect(doc.getNumberOfPages()).toBe(2);
    expect(drawn?.box.y).toBeLessThan(40);
  });

  it('el caso sin contacto en la base (N ≤ 0) dibuja la figura y dice «sin contacto»', async () => {
    const doc = JSON.parse(readFileSync(new URL('../../../../../docs/mb/e2e/negative-3-1.ogw.json', import.meta.url), 'utf8'));
    const { loadRealWallModule } = await import('../realWasm');
    const module = await loadRealWallModule();
    const report = JSON.parse((module as { wall_design_json: (t: string) => string }).wall_design_json(JSON.stringify(doc))) as WallRetainingReport;
    const input = cantileverFigureInput(report, doc, report.stability.default_case);
    expect(input).not.toBeNull();
    const { raw } = await pdfOf({ doc, report, generatedAt: '2026-11-30T12:00:00Z' });
    const text = decodeText(raw);
    expect(text).toContain('sin contacto');
    expect(text).not.toContain('_');
    // Los rótulos de esta figura (con N ≤ 0 y el pasivo) tampoco se pisan.
    const content = buildWallReportContent({ doc, report, generatedAt: '2026-11-30T12:00:00Z' });
    const spec = content.sections.flatMap((s) => s.blocks).find((b) => b.kind === 'figure');
    if (spec?.kind !== 'figure') throw new Error('sin figura');
    const { w } = await newWriter();
    const labels = drawFigure(w, spec.figure, 1)[0]?.labels ?? [];
    for (let i = 0; i < labels.length; i += 1) for (let j = i + 1; j < labels.length; j += 1) expect(overlap(labels[i] as never, labels[j] as never), `${labels[i]?.id} y ${labels[j]?.id}`).toBe(false);
  });
});

describe('conversión de px a mm', () => {
  it('PX_MM es 25,4/96: a 96 px por pulgada, 1 px es 0,2646 mm', () => {
    expect(PX_MM).toBeCloseTo(0.26458, 5);
  });
});
