// PDF con las capacidades de M1 (F8.11 W-B): las tablas de materiales, juntas, moduladora y residual, el estado de resistencia y los avisos de F8.10
// salen en el documento, con la fuente incrustada (τ, σ′, φ, δ, α) y sin que ninguna palabra de una cabecera quede más ancha que su columna (B-07).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { describeWarning } from '../engine/warnings';
import { buildReportContent, type ReportBlock } from './content';
import { m1Fixture } from './m1Fixtures';
import { CELL_PAD, buildReportPdfWith, registerFonts, tableColumnWidths, type FontLoader } from './pdf';
import { decodeText } from './pdfText.testutil';

const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));

describe('PDF de un modelo con las capacidades de M1', () => {
  it('renderiza las tablas nuevas, las notas, el estado de resistencia y los avisos', async () => {
    const blob = await buildReportPdfWith(m1Fixture().input, { loadFont, compress: false });
    const text = decodeText(Buffer.from(await blob.arrayBuffer()).toString('latin1'));
    for (const needle of [
      'Estado de resistencia',
      'Residual',
      'Materiales Barton-Bandis',
      'φr (°)',
      'JCS (kPa)',
      'Curva τ–σ′n del material arcilla',
      'Moduladora de la resistencia del material lutita',
      'marco del deslizamiento',
      'Resistencia residual',
      'Juntas',
      'Buzamiento (°)',
      'Buza hacia',
      'Izquierda',
      'Parámetros de la ley',
      'Pasadas del lazo de resistencia no lineal',
      'Dovelas con la base gobernada por una junta',
      'Factor de la moduladora',
      describeWarning('nonlinear_tension').text.slice(0, 60),
      describeWarning('shear_normal_extrapolated').text.slice(0, 60),
    ]) {
      expect(text, needle).toContain(needle);
    }
    expect(text).not.toContain('\ufffd');
  });

  it('con el estado «pico» no aparece la nota del estado residual', async () => {
    const { input } = m1Fixture();
    const peak = { ...input, model: { ...input.model, analysis: { ...input.model.analysis, strength_state: 'peak' as const } } };
    const text = decodeText(Buffer.from(await (await buildReportPdfWith(peak, { loadFont, compress: false })).arrayBuffer()).toString('latin1'));
    expect(text).toContain('Pico');
    expect(text).not.toContain('el estado residual es parcial');
  });

  it('B-07: ninguna palabra de las cabeceras nuevas queda más ancha que su columna en DejaVu Sans', async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    registerFonts(doc, await loadFont('DejaVuSans.ttf'), await loadFont('DejaVuSans-Bold.ttf'));
    const content = buildReportContent(m1Fixture().input);
    const allTables = content.sections.flatMap((s) => s.blocks).filter((b): b is Extract<ReportBlock, { kind: 'table' }> => b.kind === 'table');
    expect(allTables.some((t) => t.title === 'Juntas')).toBe(true);
    for (const t of allTables) {
      const size = t.header.length >= 11 ? 7 : 8.5;
      const widths = tableColumnWidths(doc, t.header, t.rows, size);
      doc.setFont('DejaVuSans', 'bold');
      doc.setFontSize(size);
      t.header.forEach((h, c) => {
        for (const word of h.split(/\s+/)) {
          expect(doc.getTextWidth(word) + CELL_PAD, `${t.title ?? ''} · ${h} → ${word}`).toBeLessThanOrEqual((widths[c] as number) + 1e-6);
        }
      });
    }
  });
});
