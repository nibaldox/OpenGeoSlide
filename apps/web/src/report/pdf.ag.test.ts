// AG WEB-informe (F10.10): el PDF con el agua de la v0.10 y la sección de desembalse. El texto llega con los glifos correctos (B̄, Δ, τ, φ, ₙ) y sin NaN.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeText } from './pdfText.testutil';
import { agRapidInput, agWaterInput } from './agFixtures';
import { sampleInput } from './fixtures';
import { buildReportPdfWith, type FontLoader } from './pdf';
import type { ReportInput } from './types';

const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));

async function pdfText(input: ReportInput): Promise<string> {
  const blob = await buildReportPdfWith(input, { loadFont, compress: false });
  return decodeText(Buffer.from(await blob.arrayBuffer()).toString('latin1'));
}

describe('PDF: entrada con agua de la v0.10 y pore_excess', () => {
  it('lista líneas, grillas, fuente de presión, Hu, B̄, relleno, la udl con exceso y el exceso por dovela', async () => {
    const text = await pdfText(agWaterInput());
    for (const needle of [
      'Líneas piezométricas con nombre',
      'nivel_alto',
      'Grillas de presiones',
      'g_tps',
      'extrapolate',
      'Agua por material',
      'Línea «nivel_alto»',
      'auto (cos²α)',
      'Su peso genera exceso (B̄)',
      'Genera exceso (B̄)',
      'Exceso de presión de poros por dovela (Bishop simplificado)',
      'pore_excess',
      'u inicial (kPa)',
    ]) {
      expect(text, needle).toContain(needle);
    }
    expect(text).not.toContain('\ufffd');
    expect(text).not.toContain('NaN');
  });
});

describe('PDF: sección «Desembalse rápido»', () => {
  it('trae el título, el método, las etapas, el FS final y el peso del suelo, con los glifos correctos', async () => {
    const text = await pdfText(agRapidInput());
    for (const needle of [
      'Desembalse rápido',
      'Duncan, Wright y Wong (3 etapas)',
      'Línea piezométrica de antes',
      'Envolvente R del desembalse',
      'c_R = 1200 kPa · φ_R = 16°',
      'Gobierna',
      'Etapa que gobierna',
      'Dovelas con el recurso τff = mín(τ₁, τ_Kf)',
      'Dovelas con u recortada a 0 (B̄)',
      'Peso del suelo con la línea de antes',
      'La etapa que gobierna no convergió: no hay FS final',
    ]) {
      expect(text, needle).toContain(needle);
    }
    expect(text).not.toContain('\ufffd');
    expect(text).not.toContain('NaN');
  });

  it('un informe sin agua nueva ni desembalse no las trae', async () => {
    const text = await pdfText(sampleInput());
    for (const needle of ['Desembalse rápido', 'Agua por material', 'Líneas piezométricas con nombre', 'pore_excess']) expect(text, needle).not.toContain(needle);
  });
});
