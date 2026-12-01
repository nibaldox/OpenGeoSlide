// MB-P3P · prueba dorada del PDF del talud (MB-E25.1): extraer el escritor a `writer.ts` no cambia la salida.
//
// Para cada entrada se guardan el número de páginas, el texto (con el ToUnicode de la fuente) y la huella SHA-256 del PDF
// sin comprimir y sin la fecha de creación ni el identificador. Una página movida o un trazo distinto cambian la huella;
// el texto y las páginas dicen qué cambió. Se regenera solo a propósito: `OGS_UPDATE_GOLDEN=1 vitest run pdf.golden`.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hoekBrownFixture, nonCircularCircleWinsFixture, nonCircularPolylineWinsFixture, shansepFixture } from './f3bFixtures';
import { sampleInput } from './fixtures';
import { m1Fixture } from './m1Fixtures';
import { buildReportPdfWith, type FontLoader } from './pdf';
import { decodeText } from './pdfText.testutil';
import { syntheticItoMatsuiInput, syntheticReinforcedInput } from './reinforcementFixtures';
import type { ReportInput } from './types';

const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));
const GOLDEN = new URL('./pdf.golden.json', import.meta.url);

interface Entry {
  pages: number;
  text: string;
  sha256: string;
}

const CASES: { name: string; input: () => ReportInput; previousRules?: boolean }[] = [
  { name: 'V047a (muestra)', input: () => sampleInput() },
  { name: 'V047a (reglas anteriores)', input: () => sampleInput(), previousRules: true },
  { name: 'm1 (circular, polilínea)', input: () => m1Fixture().input },
  { name: 'm1 (reglas anteriores)', input: () => m1Fixture().input, previousRules: true },
  { name: 'Hoek-Brown', input: () => hoekBrownFixture().input },
  { name: 'SHANSEP', input: () => shansepFixture().input },
  { name: 'no circular gana la polilínea', input: () => nonCircularPolylineWinsFixture().input },
  { name: 'no circular gana el círculo', input: () => nonCircularCircleWinsFixture().input },
  { name: 'refuerzos sintéticos', input: () => syntheticReinforcedInput() },
  { name: 'Ito-Matsui (cortante)', input: () => syntheticItoMatsuiInput('shear') },
];

async function snapshot(input: ReportInput, previousRules: boolean): Promise<Entry> {
  const blob = await buildReportPdfWith(input, { loadFont, compress: false, previousRules });
  const raw = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  const stable = raw.replace(/\/CreationDate \([^)]*\)/g, '').replace(/\/ID \[[^\]]*\]/g, '');
  return {
    pages: (raw.match(/\/Type \/Page\b(?!s)/g) ?? []).length,
    text: decodeText(raw),
    sha256: createHash('sha256').update(stable, 'latin1').digest('hex'),
  };
}

// Genera diez PDF completos: solo tarda ~1,6 s, pero con la suite en paralelo y la máquina cargada pasó los 5 s por omisión.
const GOLDEN_TIMEOUT_MS = 30_000;

describe('PDF del talud: prueba dorada (MB-E25.1)', () => {
  it('cada entrada da las mismas páginas, el mismo texto y los mismos bytes que antes de extraer el escritor', async () => {
    const actual: Record<string, Entry> = {};
    for (const c of CASES) actual[c.name] = await snapshot(c.input(), c.previousRules === true);
    if (process.env.OGS_UPDATE_GOLDEN === '1') {
      writeFileSync(GOLDEN, `${JSON.stringify(actual, null, 1)}\n`);
      return;
    }
    const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, Entry>;
    expect(Object.keys(actual)).toEqual(Object.keys(golden));
    for (const name of Object.keys(golden)) {
      const g = golden[name] as Entry;
      const a = actual[name] as Entry;
      expect(a.pages, `${name}: páginas`).toBe(g.pages);
      expect(a.text, `${name}: texto`).toBe(g.text);
      expect(a.sha256, `${name}: huella de bytes`).toBe(g.sha256);
    }
  }, GOLDEN_TIMEOUT_MS);

  it('la huella es estable entre dos generaciones seguidas', async () => {
    const a = await snapshot(sampleInput(), false);
    const b = await snapshot(sampleInput(), false);
    expect(b.sha256).toBe(a.sha256);
  }, GOLDEN_TIMEOUT_MS);
});
