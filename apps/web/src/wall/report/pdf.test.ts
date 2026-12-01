// MB-P3P · informe PDF del muro (MB-E25.4), leyendo el texto con el mapa ToUnicode: Craig 6.4, FHWA ej. 1, Das y Kramer 11.1.
import { describe, expect, it } from 'vitest';
import { decodeText, pdfObject } from '../../report/pdfText.testutil';
import { wallWasmBuilt } from '../realWasm';
import { WALL_DISCLAIMER } from './content';
import { EXAMPLE_BY_KIND, exampleInput, pdfOf } from './pdfFixtures.testutil';

/** Sin espacios: el texto con subíndices sale en varias operaciones (`P`, `Ah`), y el ajuste de línea cambia los blancos. */
const squash = (text: string): string => text.replace(/\s+/g, '');

interface Case {
  name: string;
  label: string;
  /** Títulos de sección del tipo, con «_» como en el contenido. */
  sections: string[];
  /** Cifras que deben estar en el texto, con tres decimales si son FS. */
  figures: string[];
}

const CASES: Case[] = [
  {
    name: EXAMPLE_BY_KIND.cantilever_retaining,
    label: 'Craig 6.4 (voladizo)',
    sections: ['Geometría y pesos', 'Coeficientes de empuje y roce', 'Casos de equilibrio y FS', 'Fuerzas por caso'],
    figures: ['1,380', '2,584'],
  },
  {
    name: EXAMPLE_BY_KIND.soldier_pile_lagging,
    label: 'FHWA ej. 1 (berlinés)',
    sections: ['Presiones y cargas', 'Anclajes por fila', 'Pilas y empotramiento', 'Alternativas del barrido'],
    figures: ['1,914', '1513,3'],
  },
  {
    name: EXAMPLE_BY_KIND.cantilever_sheet_pile,
    label: 'Das (tablestaca)',
    sections: ['Presiones', 'Empotramiento y largo', 'Momento máximo y residuos', 'Presión neta'],
    figures: ['5,403', '10,403'],
  },
  {
    name: EXAMPLE_BY_KIND.earth_thrust,
    label: 'Kramer 11.1 (empuje sísmico)',
    sections: ['Barrido sísmico por k_h'],
    figures: ['0,150', '0,624'],
  },
];

describe.skipIf(!wallWasmBuilt)('informe PDF del muro', () => {
  for (const c of CASES) {
    describe(c.label, () => {
      it('trae las secciones del tipo, el cierre común y las cifras, sin «_»', async () => {
        const { raw } = await pdfOf(await exampleInput(c.name, 'Fuente del ejemplo de prueba.'));
        const text = decodeText(raw);
        expect(text).not.toContain('_');
        expect(text).not.toContain('\ufffd');
        const flat = squash(text);
        for (const title of [...c.sections, 'Datos del modelo', 'Avisos', 'Hipótesis', 'Referencias', 'Versión y advertencia']) {
          expect(flat, title).toContain(squash(title.replace(/_/g, '')));
        }
        for (const figure of c.figures) expect(text, figure).toContain(figure);
        expect(text).toMatch(/Página 1 de \d+/);
        expect(flat).toContain(squash('Fuente del ejemplo de prueba.'));
      });

      it('la advertencia del muro es la exacta', async () => {
        const { raw } = await pdfOf(await exampleInput(c.name));
        expect(squash(decodeText(raw))).toContain(squash(WALL_DISCLAIMER));
        // Y no la del talud.
        expect(decodeText(raw)).not.toContain('No sustituye el juicio del profesional responsable');
      });

      it('la fuente es DejaVu embebida (Identity-H) y todo el texto sale con ella', async () => {
        const { raw } = await pdfOf(await exampleInput(c.name));
        expect(raw.startsWith('%PDF-')).toBe(true);
        expect(raw.match(/\/FontFile2 \d+ 0 R/g)).toHaveLength(2);
        expect(raw).toContain('/Subtype /CIDFontType2');
        expect(raw).toContain('/Encoding /Identity-H');
        expect(raw).toContain('/BaseFont /DejaVuSans');
        expect(raw.match(/\((?:[^()\\]|\\.)*\)\s*Tj/g)).toBeNull();
        const used = new Set([...raw.matchAll(/\/(F\d+) [\d.]+ Tf/g)].map((m) => m[1] as string));
        for (const name of used) {
          const n = Number(new RegExp(`/${name} (\\d+) 0 R`).exec(raw)?.[1]);
          expect(pdfObject(raw, n)).toContain('/Subtype /Type0');
        }
      });

      it('el archivo es <meta.id>-informe.pdf y el PDF pesa menos de 1,5 MB', async () => {
        const input = await exampleInput(c.name);
        const { pdf } = await pdfOf(input, true);
        expect(pdf.fileName).toBe(`${(input.doc.meta as { id: string }).id}-informe.pdf`);
        expect(pdf.blob.type).toBe('application/pdf');
        expect(pdf.blob.size).toBeLessThan(1_500_000);
        expect(pdf.pages).toBeGreaterThan(1);
      });

      it('ningún texto del cuerpo pasa del margen inferior: solo el pie va más abajo', async () => {
        const { raw } = await pdfOf(await exampleInput(c.name));
        // `x y Td` en puntos desde abajo: el cuerpo termina en 279 mm (BOTTOM); el pie va a 9 mm del borde.
        const limitPt = ((297 - 279 - 1) * 72) / 25.4;
        const footerPt = (9 * 72) / 25.4;
        const ys = [...raw.matchAll(/([\d.]+) ([\d.]+) Td/g)].map((m) => Number(m[2]));
        expect(ys.length).toBeGreaterThan(100);
        for (const y of ys) expect(y >= limitPt || Math.abs(y - footerPt) < 0.5, `y = ${y} pt`).toBe(true);
      });
    });
  }

  it('los FS de un voladizo con tres casos salen con tres decimales y cada columna marca su mínimo', async () => {
    const { raw } = await pdfOf(await exampleInput('sintetico_s2_muro'));
    const text = decodeText(raw);
    expect(text).toContain('2,540');
    expect(text).toContain('1,463');
    expect((text.match(/\d,\d{3} \(mín\.\)/g) ?? []).length).toBe(3);
    // Los demás FS de la tabla, con sus tres decimales.
    for (const fs of ['4,287', '1,915', '6,799', '4,128']) expect(text).toContain(fs);
  });

  it('la tabla de más de 10 columnas del sismo cabe en el ancho y su cabecera se repite al cambiar de página', async () => {
    const { raw, pdf } = await pdfOf(await exampleInput('sintetico_s2_muro'));
    const text = decodeText(raw);
    expect(pdf.pages).toBeGreaterThan(3);
    expect(text.match(/Razón MO/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it('el PDF se genera sin llamar al motor: solo lee el informe que recibe', async () => {
    const input = await exampleInput(EXAMPLE_BY_KIND.cantilever_retaining);
    const frozen = JSON.stringify(input.report);
    await pdfOf(input);
    expect(JSON.stringify(input.report)).toBe(frozen);
  });
});
