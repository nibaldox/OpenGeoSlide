// E18o §2 (RM1C-02): la excepción E18n exige que el PDF del árbol actual con las reglas anteriores sea igual, byte a byte, al de la base. El sondeo
// de la confirmación (un encabezado repetido más un cambio de la figura) antes pasaba solo por el texto; ahora debe dar DIFERENTE.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import { e18nCauseNames, e18nDecision, type ContentLike } from './identityE18n';

const HEADER = 'N.o   x (m)   y (m)';
const hasPdftotext = !spawnSync('pdftotext', ['-v']).error;

/**
 * Un PDF con una tabla de 120 filas que pasa de página. `repeatHeader` repite la cabecera al inicio de cada continuación (las reglas de hoy);
 * `figureY` es la altura (pt) de una línea roja de la figura, que se dibuja sobre la primera página. Sin fecha ni azar: el texto y el dibujo son lo
 * único que cambia entre dos llamadas con los mismos argumentos (la fecha de jsPDF se fija con `setCreationDate`).
 */
function informe(figureY: number, repeatHeader: boolean): Uint8Array {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setCreationDate(new Date('2026-11-27T12:00:00Z'));
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Tabla resistencia', 40, 40);
  let y = 60;
  doc.text(HEADER, 40, y);
  y += 14;
  for (let i = 0; i < 120; i++) {
    if (y > 790) {
      doc.addPage();
      y = 50;
      if (repeatHeader) {
        doc.text(HEADER, 40, y);
        y += 14;
      }
    }
    doc.text(`${i + 1}   ${(i * 1.5).toFixed(2)}   ${(10 + i * 0.3).toFixed(2)}`, 40, y);
    y += 12;
  }
  doc.setDrawColor(255, 0, 0);
  doc.line(300, figureY, 500, figureY);
  return new Uint8Array(doc.output('arraybuffer'));
}

const content: ContentLike = {
  title: 'Informe de prueba',
  sections: [{ blocks: [{ kind: 'table', header: ['N.o', 'x (m)', 'y (m)'], title: 'Tabla resistencia' }] }],
};

describe('E18o §2: la excepción E18n exige que el PDF con las reglas anteriores sea igual a la base', () => {
  it('(a) el sondeo de la confirmación (un encabezado repetido más un cambio de la figura) da DIFERENTE', () => {
    const base = informe(80, false); // la v0.6.0: sin cabecera repetida, figura a 80 pt
    const now = informe(250, true); // el árbol actual: cabecera repetida y figura a 250 pt
    const nowPrevious = informe(250, false); // el mismo árbol con las reglas anteriores: la figura cambia, la cabecera no se repite
    // Con el texto solo, el cambio pasaría (la única diferencia de texto es la cabecera repetida): la prueba lo fija.
    if (hasPdftotext) expect(e18nCauseNames(base, now, content)).not.toBeNull();
    expect(e18nDecision(base, now, nowPrevious, content)).toBeNull();
  });

  it('una cabecera repetida sola sí es excepción, si el árbol con las reglas anteriores es igual a la base, y nombra la tabla', () => {
    const base = informe(80, false);
    const now = informe(80, true);
    // Con las reglas anteriores el PDF es el mismo que la base (aquí, los mismos bytes).
    const causes = e18nDecision(base, now, base, content);
    expect(causes).not.toBeNull();
    if (hasPdftotext) expect(causes).toEqual(['RM1-B-05: Tabla resistencia']);
  });
});

describe('E18q §4 y §5: la decisión por bytes y sin texto', () => {
  it('(§4) si solo cambia la figura (el texto es el mismo), no es E18n: la decisión da null (la figura la decide el guion por bytes)', () => {
    const base = informe(80, false);
    const now = informe(250, false);
    if (hasPdftotext) expect(e18nDecision(base, now, base, content)).toBeNull();
  });

  it('(§5) sin pdftotext (PATH sin él) no lanza ENOENT: después de comparar los bytes, devuelve la causa genérica', () => {
    const base = informe(80, false);
    const now = informe(80, true);
    const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'e18q-path-'));
    const oldPath = process.env.PATH;
    try {
      process.env.PATH = dir; // un directorio vacío: `pdftotext` no se encuentra
      expect(() => e18nDecision(base, now, base, content)).not.toThrow();
      expect(e18nDecision(base, now, base, content)).toEqual(['RM1-B-05/B-03 (causa sin nombre en el texto)']);
      // Los bytes siguen decidiendo: si las reglas anteriores no son la base, no hay excepción aunque falte pdftotext.
      expect(e18nDecision(base, now, informe(250, false), content)).toBeNull();
    } finally {
      if (oldPath === undefined) delete process.env.PATH;
      else process.env.PATH = oldPath;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
