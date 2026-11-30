// MB-P3P · texto con subíndices compuestos del escritor compartido (MB-E25.3): base en tamaño normal, subíndice al 70 %,
// bajado 0,3 em, sin «_» en el papel, y el ajuste de líneas y de columnas mide con los subíndices.
import { readFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import { drawSubText, registerFonts, splitSubSegments, SUB_DROP_EM, SUB_SCALE, subTextWidth, Writer } from './writer';

function newDoc(): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: false });
  const bytes = (file: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));
  registerFonts(doc, bytes('DejaVuSans.ttf'), bytes('DejaVuSans-Bold.ttf'));
  doc.setFont('DejaVuSans', 'normal');
  return doc;
}

/** Registra cada `doc.text` con el tamaño de letra vigente en ese momento. */
function recordTexts(doc: jsPDF): { text: string; x: number; y: number; size: number }[] {
  const calls: { text: string; x: number; y: number; size: number }[] = [];
  const original = doc.text.bind(doc);
  (doc as unknown as { text: unknown }).text = (text: string, x: number, y: number, ...rest: unknown[]) => {
    calls.push({ text, x, y, size: doc.getFontSize() });
    return (original as (...args: unknown[]) => jsPDF)(text, x, y, ...rest);
  };
  return calls;
}

describe('splitSubSegments', () => {
  it('separa la base, el subíndice y el resto', () => {
    expect(splitSubSegments('P_Ah = 37,5')).toEqual([
      { text: 'P', sub: false },
      { text: 'Ah', sub: true },
      { text: ' = 37,5', sub: false },
    ]);
  });

  it('un subíndice compuesto lleva comas entre letras y cifras (L_f,geom, K_A,c, k_h,lím)', () => {
    expect(splitSubSegments('L_f,geom y k_h,lím')).toEqual([
      { text: 'L', sub: false },
      { text: 'f,geom', sub: true },
      { text: ' y k', sub: false },
      { text: 'h,lím', sub: true },
    ]);
  });

  it('una coma seguida de espacio no entra en el subíndice (D_mín, sin activo)', () => {
    const segs = splitSubSegments('D_mín, sin activo');
    expect(segs[1]).toEqual({ text: 'mín', sub: true });
    expect(segs[2]).toEqual({ text: ', sin activo', sub: false });
  });

  it('un «_» que no abre un subíndice se vuelve espacio: nunca queda un guion bajo', () => {
    for (const text of ['abc_', 'a_ b', '_', 'interface._x', 'soldier_pile_lagging', 'γ_c y h_v']) {
      expect(splitSubSegments(text).map((s) => s.text).join('')).not.toContain('_');
    }
  });

  it('sin «_» devuelve un solo tramo', () => {
    expect(splitSubSegments('Resultados')).toEqual([{ text: 'Resultados', sub: false }]);
  });
});

describe('drawSubText', () => {
  it('base al tamaño normal, subíndice al 70 % y bajado 0,3 em', () => {
    const doc = newDoc();
    const calls = recordTexts(doc);
    doc.setFontSize(10);
    drawSubText(doc, 'P_Ah', 20, 50);
    expect(calls).toHaveLength(2);
    const [base, sub] = calls as [(typeof calls)[number], (typeof calls)[number]];
    expect(base).toMatchObject({ text: 'P', size: 10, y: 50 });
    expect(sub.text).toBe('Ah');
    expect(sub.size).toBeCloseTo(10 * SUB_SCALE, 6);
    expect(sub.y - 50).toBeCloseTo(SUB_DROP_EM * 10 * (25.4 / 72), 6);
    expect(SUB_SCALE).toBe(0.7);
    expect(SUB_DROP_EM).toBe(0.3);
    // El subíndice empieza donde acaba la base.
    doc.setFontSize(10);
    expect(sub.x).toBeCloseTo(20 + doc.getTextWidth('P'), 6);
    expect(doc.getFontSize()).toBe(10);
  });

  it('el tamaño de la base se restaura y el ancho coincide con la suma de los tramos', () => {
    const doc = newDoc();
    doc.setFontSize(12);
    const w = subTextWidth(doc, 'T_H1 = 1');
    const expected = doc.getTextWidth('T') + (doc.setFontSize(12 * SUB_SCALE), doc.getTextWidth('H1')) + (doc.setFontSize(12), doc.getTextWidth(' = 1'));
    expect(w).toBeCloseTo(expected, 6);
    expect(doc.getFontSize()).toBe(12);
  });

  it('un subíndice mide menos que el mismo texto en tamaño normal', () => {
    const doc = newDoc();
    doc.setFontSize(10);
    const full = doc.getTextWidth('FSb');
    expect(subTextWidth(doc, 'FS_b')).toBeLessThan(full);
  });

  it('alinear a la derecha o al centro mueve el conjunto', () => {
    const doc = newDoc();
    doc.setFontSize(10);
    const calls = recordTexts(doc);
    const w = subTextWidth(doc, 'M_máx');
    drawSubText(doc, 'M_máx', 100, 10, { align: 'right' });
    expect(calls[0]?.x).toBeCloseTo(100 - w, 6);
    drawSubText(doc, 'M_máx', 100, 10, { align: 'center' });
    expect(calls[2]?.x).toBeCloseTo(100 - w / 2, 6);
  });
});

describe('Writer con subíndices', () => {
  it('apagado (el talud) no toca el texto: el «_» sale tal cual', () => {
    const doc = newDoc();
    const calls = recordTexts(doc);
    const w = new Writer(doc);
    w.paragraph('x_y');
    expect(calls.map((c) => c.text)).toEqual(['x_y']);
  });

  it('encendido, el párrafo se compone con subíndices y no deja «_»', () => {
    const doc = newDoc();
    const calls = recordTexts(doc);
    const w = new Writer(doc);
    w.subscripts = true;
    w.paragraph('El valor de P_Ah y de K_A,c es positivo', 10);
    expect(calls.map((c) => c.text).join('')).not.toContain('_');
    expect(calls.some((c) => c.text === 'Ah' && Math.abs(c.size - 7) < 1e-6)).toBe(true);
    expect(calls.some((c) => c.text === 'A,c' && Math.abs(c.size - 7) < 1e-6)).toBe(true);
  });

  it('el ajuste de líneas mide con subíndices: ninguna línea pasa del ancho', () => {
    const doc = newDoc();
    const w = new Writer(doc);
    w.subscripts = true;
    w.font('normal', 10);
    const text = Array.from({ length: 40 }, (_v, i) => `L_f${i} = ${i},00 m`).join(' ');
    const lines = w.wrap(text, 60);
    expect(lines.length).toBeGreaterThan(3);
    for (const line of lines) expect(subTextWidth(doc, line)).toBeLessThanOrEqual(60 + 1e-9);
    expect(lines.join(' ')).toBe(text);
  });

  it('una palabra más larga que el ancho se corta por caracteres', () => {
    const doc = newDoc();
    const w = new Writer(doc);
    w.subscripts = true;
    w.font('normal', 10);
    const lines = w.wrap('x_1 ' + 'a'.repeat(120), 40);
    for (const line of lines) expect(subTextWidth(doc, line)).toBeLessThanOrEqual(40 + 1e-9);
  });

  it('las columnas de una tabla con subíndices se reparten sin pasar del ancho de la página', () => {
    const doc = newDoc();
    const w = new Writer(doc);
    w.subscripts = true;
    w.table(['Símbolo', 'Valor'], [['P_Ah', '1,00'], ['T_H1 + T_H2 + R', '2,00']], 'Tabla', undefined, { align: ['left', 'right'] });
    expect(w.y).toBeGreaterThan(15);
  });
});
