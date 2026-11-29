// E18q §3 (RM1C2-01): al repetir el encabezado en una continuación de tabla, la fila de datos que sigue sale en la fuente de datos (no en negrita).
// Se lee el flujo de contenido del PDF sin comprimir: cada `Tj` con la fuente (nombre base) y el tamaño del `Tf` que lo precede.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { m1Fixture } from './m1Fixtures';
import { buildReportPdfWith, type FontLoader } from './pdf';
import { parseToUnicode, pdfObject } from './pdfText.testutil';

const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));

interface Run { key: string; size: number; text: string }

/**
 * Cada cadena de texto del PDF con la clave de su fuente (`Fn`, que jsPDF registra por separado para la normal y la negrita: su `BaseFont` es el
 * mismo) y su tamaño.
 */
function textRuns(pdf: string): Run[] {
  const fontObj = new Map<string, number>();
  for (const m of pdf.matchAll(/\/(F\d+) (\d+) 0 R/g)) fontObj.set(m[1] as string, Number(m[2]));
  const maps = new Map<string, Map<number, string>>();
  const mapFor = (name: string): Map<number, string> => {
    const cached = maps.get(name);
    if (cached) return cached;
    const font = pdfObject(pdf, fontObj.get(name) as number);
    const toUni = /\/ToUnicode (\d+) 0 R/.exec(font);
    if (!toUni) throw new Error(`la fuente ${name} no tiene ToUnicode`);
    const map = parseToUnicode(pdfObject(pdf, Number(toUni[1])));
    maps.set(name, map);
    return map;
  };
  const runs: Run[] = [];
  let current = '';
  let size = 0;
  for (const m of pdf.matchAll(/\/(F\d+) ([\d.]+) Tf|<([0-9a-fA-F]+)>\s*Tj/g)) {
    if (m[1]) {
      current = m[1];
      size = Number(m[2]);
      continue;
    }
    const hex = m[3] as string;
    const map = mapFor(current);
    let text = '';
    for (let i = 0; i < hex.length; i += 4) text += map.get(parseInt(hex.slice(i, i + 4), 16)) ?? '\ufffd';
    runs.push({ key: current, size, text });
  }
  return runs;
}

describe('E18q §3: la fila de datos tras un encabezado repetido sale en la fuente de datos', () => {
  it('una tabla que pasa de página: el encabezado va en negrita y todas las celdas numéricas (también la primera de la continuación) en la fuente normal', async () => {
    const base = m1Fixture().input;
    const pts: [number, number][] = Array.from({ length: 100 }, (_, i): [number, number] => [i * 10, i * 3.5]);
    const input = {
      ...base,
      model: { ...base.model, materials: base.model.materials.map((m) => (m.id === 'arcilla' ? { ...m, strength_curve: pts } : m)) },
    };
    const pdf = decodeLatin1(Buffer.from(await (await buildReportPdfWith(input, { loadFont, compress: false })).arrayBuffer()));
    const runs = textRuns(pdf);
    const headers = runs.filter((r) => r.text.startsWith('σ′n'));
    // Referencia de la negrita: el título de la tabla, que se dibuja siempre en negrita (no depende de la repetición del encabezado).
    const title = runs.find((r) => r.text.startsWith('Curva τ–σ′n del material arcilla'));
    expect(title).toBeDefined();
    const boldKey = title!.key;
    // Cabecera en la primera página y en cada continuación: al menos dos, todas en negrita.
    expect(headers.length).toBeGreaterThanOrEqual(2);
    for (const h of headers) expect(h.key, h.text).toBe(boldKey);
    // Las celdas de datos (números, tamaño de la tabla): ninguna en negrita, incluida la primera fila de cada continuación.
    const cells = runs.filter((r) => r.size === 8.5 && /^[\d.,\-−]+$/.test(r.text));
    expect(cells.length).toBeGreaterThan(150);
    expect(cells.filter((c) => c.key === boldKey).map((c) => c.text).slice(0, 5)).toEqual([]);
  });
});

function decodeLatin1(buf: Buffer): string {
  return buf.toString('latin1');
}
