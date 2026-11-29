// M1 W3 (B-03 y B-05, RM1-B-03 y RM1-B-05): el pie del PDF abrevia el título con «…» sin pisar el número de página, y las páginas de
// continuación de una tabla repiten la cabecera con sus unidades.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { m1Fixture } from './m1Fixtures';
import { buildReportPdfWith, fitFooterText, registerFonts, type FontLoader } from './pdf';
import { decodeText } from './pdfText.testutil';

const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));

async function pdfText(input: ReturnType<typeof m1Fixture>['input']): Promise<string> {
  const blob = await buildReportPdfWith(input, { loadFont, compress: false });
  return decodeText(Buffer.from(await blob.arrayBuffer()).toString('latin1'));
}

const count = (text: string, needle: string): number => text.split(needle).length - 1;

/** Ancho útil de la página en mm (210 − 2 · 15 de margen, como en `pdf.ts`). */
const CONTENT_W = 180;

/** Cabecera completa de la tabla de la curva (las dos columnas seguidas; «τ–σ′n (kPa)» de la nota no cuenta). */
const HEADER = 'σ′n (kPa) τ (kPa)';

describe('B-05: las páginas de continuación de una tabla repiten la cabecera', () => {
  it('una curva de 100 puntos ocupa varias páginas y la cabecera con sus unidades sale en cada una', async () => {
    const base = m1Fixture().input;
    const pts: [number, number][] = Array.from({ length: 100 }, (_, i): [number, number] => [i * 10, i * 3.5]);
    const input = {
      ...base,
      model: { ...base.model, materials: base.model.materials.map((m) => (m.id === 'arcilla' ? { ...m, strength_curve: pts } : m)) },
    };
    const text = await pdfText(input);
    const pages = Number(/Página \d+ de (\d+)/.exec(text)?.[1] ?? 0);
    expect(pages).toBeGreaterThanOrEqual(2);
    // Una cabecera por página en la que sigue la curva: al menos dos (la primera y la de continuación), con las dos columnas.
    expect(count(text, HEADER)).toBeGreaterThanOrEqual(2);
    expect(text).not.toContain('\ufffd');
  });

  it('una tabla corta no repite la cabecera (la curva de 5 puntos del modelo de prueba)', async () => {
    const text = await pdfText(m1Fixture().input);
    expect(count(text, HEADER)).toBe(1);
  });
});

describe('B-03: el pie del PDF abrevia el título con «…» y reserva el número de página', () => {
  it('fitFooterText: un título que cabe vuelve igual; uno largo se corta con «…» dentro del ancho', async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    registerFonts(doc, await loadFont('DejaVuSans.ttf'), await loadFont('DejaVuSans-Bold.ttf'));
    doc.setFont('DejaVuSans', 'normal');
    doc.setFontSize(8);
    const prefix = 'OpenGeoSlide · ';
    expect(fitFooterText(doc, 'Talud corto', 100, prefix)).toBe('Talud corto');

    const long = 'Rajo de la mina norte, sección 3, con juntas de escalón y curva τ–σ′n, análisis de la base con el lazo de resistencia no lineal '.repeat(3);
    const right = 'Página 12 de 40';
    const maxWidth = CONTENT_W - doc.getTextWidth(right) - 4;
    const cut = fitFooterText(doc, long, maxWidth, prefix);
    expect(cut.endsWith('…')).toBe(true);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
    expect(doc.getTextWidth(prefix + cut)).toBeLessThanOrEqual(maxWidth + 1e-6);
    // Con el corte el pie nunca cruza el número de página.
    expect(doc.getTextWidth(prefix + cut) + doc.getTextWidth(right)).toBeLessThanOrEqual(CONTENT_W - 4 + 1e-6);
  });

  it('en el PDF: un título largo sale abreviado en el pie y el número de página sigue completo', async () => {
    const base = m1Fixture().input;
    const longTitle = 'Rajo de la mina norte con juntas de escalón y curva τ–σ′n en el sector sur, sección 3 con el lazo no lineal '.repeat(3);
    const input = { ...base, model: { ...base.model, meta: { ...base.model.meta, title: longTitle } } };
    const text = await pdfText(input);
    expect(text).toContain('OpenGeoSlide · Rajo de la mina norte');
    expect(text).toContain('…');
    expect(text).toMatch(/Página 1 de \d+/);
    // El título entero sigue en la portada; el pie lo abrevia.
    expect(/OpenGeoSlide · [^]*?…/.test(text)).toBe(true);
    expect(text).not.toContain(`OpenGeoSlide · ${longTitle}`);
  });
});
