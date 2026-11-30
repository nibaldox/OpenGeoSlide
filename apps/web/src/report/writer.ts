// Escritor del informe PDF (MB-E25.1): lo que comparten el informe del talud (`pdf.ts`) y el del muro (`wall/report`).
//
// Aquí van la clase `Writer` (títulos, párrafos, listas, tablas, texto con halo y flechas, con salto de página), el reparto
// de anchos de columna, el pie de página, las fuentes DejaVu Sans (Identity-H) y la función de texto con subíndices.
// Sin dependencias del editor, de `render/**` ni de `geometry/viewport`: el muro lo carga con `import()` al pulsar y no
// debe arrastrar el editor. `jspdf` entra solo como tipo; quien genera el documento lo importa con `import('jspdf')`.

import type { jsPDF } from 'jspdf';
import { PDF_PALETTE as P, type Rgb } from './palette';

export type { Rgb };

export type FontFile = 'DejaVuSans.ttf' | 'DejaVuSans-Bold.ttf';

/** Devuelve los bytes de un TTF de `public/fonts/`. Inyectable para las pruebas (Node no tiene un servidor). */
export type FontLoader = (file: FontFile) => Promise<Uint8Array>;

export const FONT = 'DejaVuSans';
export const MARGIN = 15;
export const PAGE_W = 210;
export const PAGE_H = 297;
export const CONTENT_W = PAGE_W - 2 * MARGIN;
export const BOTTOM = PAGE_H - 18;

// Caché de módulo (R7-25): las dos fuentes (~1,4 MB) se piden una sola vez por sesión y su conversión a cadena binaria
// (la que pide jsPDF) también. Se guarda la promesa, así que dos exportaciones simultáneas comparten la misma petición; un
// fallo NO se guarda (la siguiente exportación reintenta). Con un `loadFont` inyectado no hay caché (lo controla quien lo da).
const fontBytesCache = new Map<FontFile, Promise<Uint8Array>>();
const binaryStringCache = new WeakMap<Uint8Array, string>();

/** Vacía las cachés (solo para las pruebas). */
export function clearFontCache(): void {
  fontBytesCache.clear();
}

async function downloadFont(file: FontFile): Promise<Uint8Array> {
  const res = await fetch(`${import.meta.env.BASE_URL}fonts/${file}`);
  if (!res.ok) throw new Error(`No se pudo cargar la fuente ${file} (HTTP ${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Descarga la fuente desde `public/fonts/` respetando la base de Vite; la segunda llamada no vuelve a pedirla. */
export const fetchFont: FontLoader = (file) => {
  const cached = fontBytesCache.get(file);
  if (cached) return cached;
  const pending = downloadFont(file).catch((error: unknown) => {
    fontBytesCache.delete(file);
    throw error;
  });
  fontBytesCache.set(file, pending);
  return pending;
};

function convertToBinaryString(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

/** Cadena binaria de los bytes de una fuente, convertida una sola vez por objeto (caché débil). */
export function toBinaryString(bytes: Uint8Array): string {
  const cached = binaryStringCache.get(bytes);
  if (cached !== undefined) return cached;
  const out = convertToBinaryString(bytes);
  binaryStringCache.set(bytes, out);
  return out;
}

/** Registra DejaVu Sans (normal y negrita, Identity-H) en el documento. */
export function registerFonts(doc: jsPDF, regular: Uint8Array, bold: Uint8Array): void {
  doc.addFileToVFS('DejaVuSans.ttf', toBinaryString(regular));
  doc.addFont('DejaVuSans.ttf', FONT, 'normal', undefined, 'Identity-H');
  doc.addFileToVFS('DejaVuSans-Bold.ttf', toBinaryString(bold));
  doc.addFont('DejaVuSans-Bold.ttf', FONT, 'bold', undefined, 'Identity-H');
}

// ───────── Anchos de columna (B-07) ─────────

/** Relleno horizontal de una celda (mm): 1 a cada lado más un margen para que la palabra no toque el borde. */
export const CELL_PAD = 2.6;
/** Un fragmento de una celda de datos de hasta esta longitud (un número, un id) tampoco debe partirse. */
export const KEEP_WHOLE_MAX_CHARS = 14;

/**
 * Reparte `total` mm entre las columnas: proporcional a `weights`, pero ninguna menor que su mínimo (la palabra más larga
 * que no debe partirse). Si los mínimos no caben, se reducen todos en la misma proporción. La suma es siempre `total`.
 */
export function allocateColumnWidths(weights: number[], mins: number[], total: number): number[] {
  const n = weights.length;
  const minSum = mins.reduce((a, b) => a + b, 0);
  if (minSum >= total) return mins.map((m) => (m / minSum) * total);
  const widths = new Array<number>(n).fill(0);
  const fixed = new Array<boolean>(n).fill(false);
  for (let pass = 0; pass <= n; pass += 1) {
    const freeWeight = weights.reduce((a, w, i) => a + (fixed[i] ? 0 : w), 0);
    const freeTotal = total - widths.reduce((a, w, i) => a + (fixed[i] ? w : 0), 0);
    let changed = false;
    for (let i = 0; i < n; i += 1) {
      if (fixed[i]) continue;
      const w = freeWeight > 0 ? ((weights[i] as number) / freeWeight) * freeTotal : freeTotal / n;
      if (w < (mins[i] as number)) {
        widths[i] = mins[i] as number;
        fixed[i] = true;
        changed = true;
      } else widths[i] = w;
    }
    if (!changed) break;
  }
  return widths;
}

/**
 * Anchos de las columnas de una tabla, medidos con la fuente activa (DejaVu Sans). Cada columna es al menos tan ancha como
 * la palabra más larga de su cabecera (en negrita) y de los textos cortos de sus celdas, para no partir palabras.
 */
export function tableColumnWidths(
  doc: jsPDF,
  header: string[],
  rows: string[][],
  size: number,
  total: number = CONTENT_W,
  keepWholeChars: number = KEEP_WHOLE_MAX_CHARS,
  /** Ancho de un texto con la fuente activa; por omisión `doc.getTextWidth` (el muro mide con subíndices). */
  measure: (text: string) => number = (text) => doc.getTextWidth(text),
): number[] {
  const weights = header.map((h, c) => Math.max(h.length * 0.9, ...rows.map((r) => (r[c] ?? '').length), 4));
  doc.setFontSize(size);
  const widest = (texts: string[], style: 'normal' | 'bold', onlyShort: boolean): number => {
    doc.setFont(FONT, style);
    let w = 0;
    for (const t of texts) for (const word of String(t).split(/\s+/)) if (word !== '' && (!onlyShort || word.length <= keepWholeChars)) w = Math.max(w, measure(word));
    return w;
  };
  const mins = header.map((h, c) => Math.max(widest([h], 'bold', false), widest(rows.map((r) => r[c] ?? ''), 'normal', true)) + CELL_PAD);
  return allocateColumnWidths(weights, mins, total);
}

/** Opciones de `Writer.table`: alineación por columna (por omisión, a la izquierda; las cifras van a la derecha en el muro). */
export interface TableOptions {
  align?: ('left' | 'right')[];
}

// ───────── Texto con subíndices compuestos (MB-E25.3) ─────────

/** Tamaño del subíndice respecto de la base y cuánto baja (en em de la base). */
export const SUB_SCALE = 0.7;
export const SUB_DROP_EM = 0.3;
/** Milímetros por punto tipográfico. */
const MM_PER_PT = 25.4 / 72;
/** «_» seguido de letras o cifras (con comas entre ellas: `L_f,geom`): es lo que pasa a subíndice. */
const SUBSCRIPT = /_([\p{L}\p{N}]+(?:,[\p{L}\p{N}]+)*)/gu;

export interface SubSegment {
  text: string;
  sub: boolean;
}

/**
 * Parte `text` en tramos de base y de subíndice: `P_Ah = 37,5` → «P», «Ah» (sub), « = 37,5». Un «_» que no abre un subíndice
 * (al final, o seguido de un espacio) se vuelve espacio: en el papel no queda ningún guion bajo.
 */
export function splitSubSegments(text: string): SubSegment[] {
  const out: SubSegment[] = [];
  let last = 0;
  const base = (t: string): void => {
    const clean = t.replace(/_/g, ' ');
    if (clean !== '') out.push({ text: clean, sub: false });
  };
  for (const m of text.matchAll(SUBSCRIPT)) {
    const at = m.index ?? 0;
    base(text.slice(last, at));
    out.push({ text: m[1] as string, sub: true });
    last = at + m[0].length;
  }
  base(text.slice(last));
  return out;
}

/** Ancho (mm) de `text` con subíndices, con la fuente y el tamaño activos del documento. */
export function subTextWidth(doc: jsPDF, text: string): number {
  const size = doc.getFontSize();
  let w = 0;
  for (const seg of splitSubSegments(text)) {
    if (seg.sub) {
      doc.setFontSize(size * SUB_SCALE);
      w += doc.getTextWidth(seg.text);
      doc.setFontSize(size);
    } else w += doc.getTextWidth(seg.text);
  }
  return w;
}

/**
 * Escribe `text` con subíndices compuestos en `(x, y)` (línea de base de la base): la base en el tamaño activo y cada subíndice
 * al 70 %, bajado 0,3 em. `align` mueve el conjunto, no cada tramo.
 */
export function drawSubText(doc: jsPDF, text: string, x: number, y: number, options: { align?: 'left' | 'center' | 'right'; renderingMode?: 'fill' | 'stroke' } = {}): void {
  const size = doc.getFontSize();
  const total = subTextWidth(doc, text);
  let cx = options.align === 'right' ? x - total : options.align === 'center' ? x - total / 2 : x;
  const mode = options.renderingMode === undefined ? undefined : { renderingMode: options.renderingMode };
  for (const seg of splitSubSegments(text)) {
    if (seg.sub) {
      doc.setFontSize(size * SUB_SCALE);
      const w = doc.getTextWidth(seg.text);
      if (mode) doc.text(seg.text, cx, y + SUB_DROP_EM * size * MM_PER_PT, mode);
      else doc.text(seg.text, cx, y + SUB_DROP_EM * size * MM_PER_PT);
      doc.setFontSize(size);
      cx += w;
    } else {
      const w = doc.getTextWidth(seg.text);
      if (mode) doc.text(seg.text, cx, y, mode);
      else doc.text(seg.text, cx, y);
      cx += w;
    }
  }
}

/** Ajuste de líneas con subíndices: palabra a palabra (las partes más largas que el ancho se cortan por caracteres). */
function wrapSub(doc: jsPDF, text: string, width: number): string[] {
  const out: string[] = [];
  const w = (s: string): number => subTextWidth(doc, s);
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const trial = line === '' ? word : `${line} ${word}`;
      if (w(trial) <= width) {
        line = trial;
        continue;
      }
      if (line !== '') out.push(line);
      line = '';
      let rest = word;
      while (w(rest) > width && Array.from(rest).length > 1) {
        let cut = '';
        for (const ch of rest) {
          if (cut !== '' && w(cut + ch) > width) break;
          cut += ch;
        }
        out.push(cut);
        rest = rest.slice(cut.length);
      }
      line = rest;
    }
    out.push(line === '' ? ' ' : line);
  }
  return out;
}

export class Writer {
  y = MARGIN;

  /**
   * Texto con subíndices compuestos (MB-E25.3): lo que sigue a «_» pasa a subíndice (70 %, bajado 0,3 em) y no queda ningún
   * «_» en el papel. Apagado por omisión: el informe del talud no lo usa y su salida no cambia. El del muro lo enciende.
   */
  subscripts = false;

  /** `previousRules`: sin cabecera repetida en las continuaciones (E18o §2; ver `BuildPdfOptions`). */
  constructor(readonly doc: jsPDF, readonly previousRules = false) {}

  font(style: 'normal' | 'bold', size: number): void {
    this.doc.setFont(FONT, style);
    this.doc.setFontSize(size);
  }

  ensure(h: number): void {
    if (this.y + h > BOTTOM) {
      this.doc.addPage();
      this.y = MARGIN;
    }
  }

  /** Escribe `text` en `(x, y)`; con `subscripts` encendido y un «_» en el texto, lo compone con subíndices. */
  text(text: string, x: number, y: number, options?: { align?: 'left' | 'center' | 'right'; renderingMode?: 'fill' | 'stroke' }): void {
    if (this.subscripts && text.includes('_')) drawSubText(this.doc, text, x, y, options);
    else if (options) this.doc.text(text, x, y, options);
    else this.doc.text(text, x, y);
  }

  /** Ancho (mm) de `text` con la fuente activa, con los subíndices si están encendidos. */
  textWidth(text: string): number {
    return this.subscripts && text.includes('_') ? subTextWidth(this.doc, text) : this.doc.getTextWidth(text);
  }

  /** Ajusta a un ancho en mm; parte las palabras más largas que el ancho. */
  wrap(text: string, width: number): string[] {
    if (this.subscripts && text.includes('_')) return wrapSub(this.doc, text, width);
    const out: string[] = [];
    for (const paragraph of String(text).split('\n')) {
      const lines = this.doc.splitTextToSize(paragraph === '' ? ' ' : paragraph, width) as string[];
      for (const line of lines) {
        if (this.doc.getTextWidth(line) <= width) {
          out.push(line);
          continue;
        }
        let cur = '';
        for (const ch of line) {
          if (this.doc.getTextWidth(cur + ch) > width && cur !== '') {
            out.push(cur);
            cur = ch;
          } else {
            cur += ch;
          }
        }
        if (cur !== '') out.push(cur);
      }
    }
    return out;
  }

  lineHeight(size: number): number {
    return size * 0.3528 * 1.35;
  }

  /** `keepWith`: alto (mm) que debe caber a continuación para no dejar el título huérfano al pie de página. */
  heading(text: string, keepWith = 25, size = 13): void {
    this.font('bold', size);
    const lines = this.wrap(text, CONTENT_W);
    const h = this.lineHeight(size) * lines.length;
    this.ensure(h + 8 + keepWith);
    this.y += 3;
    for (const line of lines) {
      this.y += this.lineHeight(size);
      this.text(line, MARGIN, this.y - 1);
    }
    this.doc.setDrawColor(...P.headingRule);
    this.doc.setLineWidth(0.2);
    this.doc.line(MARGIN, this.y + 0.5, MARGIN + CONTENT_W, this.y + 0.5);
    this.y += 3;
  }

  paragraph(text: string, size = 10, style: 'normal' | 'bold' = 'normal'): void {
    this.font(style, size);
    const lh = this.lineHeight(size);
    for (const line of this.wrap(text, CONTENT_W)) {
      this.ensure(lh);
      this.y += lh;
      this.text(line, MARGIN, this.y - 1);
    }
    this.y += 2;
  }

  kv(rows: [string, string][]): void {
    const size = 9.5;
    const labelW = 62;
    const lh = this.lineHeight(size);
    for (const [label, value] of rows) {
      this.font('bold', size);
      const l = this.wrap(label, labelW - 2);
      this.font('normal', size);
      const v = this.wrap(value, CONTENT_W - labelW);
      const n = Math.max(l.length, v.length);
      this.ensure(lh * n + 1);
      this.font('bold', size);
      l.forEach((t, i) => this.text(t, MARGIN, this.y + lh * (i + 1) - 1));
      this.font('normal', size);
      v.forEach((t, i) => this.text(t, MARGIN + labelW, this.y + lh * (i + 1) - 1));
      this.y += lh * n + 1;
    }
    this.y += 2;
  }

  table(header: string[], rows: string[][], title?: string, keepWholeChars?: number, options: TableOptions = {}): void {
    const align = options.align ?? [];
    // Una tabla de 11 columnas o más (la de fuerzas con Ito-Matsui, E15i-7) baja la letra para que ninguna palabra se parta.
    const size = header.length >= 11 ? 7 : 8.5;
    const lh = this.lineHeight(size);
    // Ancho de columna proporcional al contenido, pero nunca menor que la palabra más larga de la cabecera (B-07).
    const widths = tableColumnWidths(this.doc, header, rows, size, CONTENT_W, keepWholeChars, this.subscripts ? (word) => this.textWidth(word) : undefined);
    // El título, la cabecera y la primera fila van juntos: una cabecera sola al pie de la página, con sus filas en la siguiente, no se lee.
    const rowHeight = (cells: string[], bold: boolean): number => {
      this.font(bold ? 'bold' : 'normal', size);
      return lh * Math.max(...cells.map((c, i) => this.wrap(c, (widths[i] as number) - 2).length)) + 1.5;
    };
    this.ensure((title ? this.lineHeight(10) + 3 : 0) + rowHeight(header, true) + (rows[0] ? rowHeight(rows[0], false) : 0) + 1);
    if (title) this.paragraph(title, 10, 'bold');

    const drawRow = (cells: string[], bold: boolean, fill: boolean, continued = false): void => {
      this.font(bold ? 'bold' : 'normal', size);
      const wrapped = cells.map((c, i) => this.wrap(c, (widths[i] as number) - 2));
      const n = Math.max(...wrapped.map((w) => w.length));
      const h = lh * n + 1.5;
      // B-05 (RM1-B-05): una fila de datos que pasa a la página siguiente lleva la cabecera de nuevo, con su regla y sus unidades.
      if (continued && this.y + h > BOTTOM) {
        this.ensure(h);
        this.doc.setDrawColor(...P.tableTopRule);
        this.doc.setLineWidth(0.3);
        this.doc.line(MARGIN, this.y, MARGIN + CONTENT_W, this.y);
        drawRow(header, true, true);
      } else {
        this.ensure(h);
      }
      if (fill) {
        this.doc.setFillColor(...P.tableHeaderBg);
        this.doc.rect(MARGIN, this.y, CONTENT_W, h, 'F');
      }
      // E18q §3 (RM1C2-01): el encabezado repetido deja la negrita; la fila que sigue vuelve a su fuente y tamaño antes de dibujar su texto.
      this.font(bold ? 'bold' : 'normal', size);
      let x = MARGIN;
      wrapped.forEach((lines, i) => {
        lines.forEach((t, k) => (align[i] === 'right' ? this.text(t, x + (widths[i] as number) - 1, this.y + lh * (k + 1) + 0.2, { align: 'right' }) : this.text(t, x + 1, this.y + lh * (k + 1) + 0.2)));
        x += widths[i] as number;
      });
      this.doc.setDrawColor(...P.tableRule);
      this.doc.setLineWidth(0.15);
      this.doc.line(MARGIN, this.y + h, MARGIN + CONTENT_W, this.y + h);
      this.y += h;
    };

    this.doc.setDrawColor(...P.tableTopRule);
    this.doc.setLineWidth(0.3);
    this.doc.line(MARGIN, this.y, MARGIN + CONTENT_W, this.y);
    drawRow(header, true, true);
    for (const row of rows) drawRow(row, false, false, !this.previousRules);
    this.y += 4;
  }

  bullets(title: string, items: string[]): void {
    this.paragraph(title, 10, 'bold');
    const size = 9;
    const lh = this.lineHeight(size);
    for (const item of items) {
      this.font('normal', size);
      const lines = this.wrap(item, CONTENT_W - 4);
      this.ensure(lh * lines.length + 1);
      this.doc.text('•', MARGIN, this.y + lh - 1);
      lines.forEach((t, i) => this.text(t, MARGIN + 4, this.y + lh * (i + 1) - 1));
      this.y += lh * lines.length + 1;
    }
    this.y += 2;
  }

  list(items: { severity: 'nota' | 'aviso'; label: string; text: string }[]): void {
    const size = 9.5;
    const lh = this.lineHeight(size);
    for (const item of items) {
      this.font('normal', size);
      const lines = this.wrap(`${item.severity === 'aviso' ? 'Aviso' : 'Nota'} · ${item.label}: ${item.text}`, CONTENT_W - 4);
      this.ensure(lh * lines.length + 1);
      this.doc.text('•', MARGIN, this.y + lh - 1);
      lines.forEach((t, i) => this.text(t, MARGIN + 4, this.y + lh * (i + 1) - 1));
      this.y += lh * lines.length + 1;
    }
    this.y += 2;
  }

  /** Texto con halo blanco (R9-05a): ninguna cota ni rótulo se pierde sobre el arco crítico, las dovelas ni los materiales. */
  haloText(text: string, x: number, y: number, align: 'left' | 'center' | 'right' = 'left'): void {
    const doc = this.doc;
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.9);
    // Primero el halo (solo trazo) y encima el relleno: con `fillThenStroke` el trazo blanco de 0,9 mm cubre el relleno y el rótulo desaparece
    // (en el PDF de U6-G solo quedaban puntos). El texto va dos veces en el archivo, pero se lee una sola vez como texto seleccionable.
    this.text(text, x, y, { align, renderingMode: 'stroke' });
    this.text(text, x, y, { align, renderingMode: 'fill' });
    doc.setLineWidth(0.25);
    doc.setDrawColor(...P.frame);
  }

  /** Flecha de `(x1, y1)` a `(x2, y2)` en mm de página, con punta triangular rellena. */
  arrow(x1: number, y1: number, x2: number, y2: number, color: Rgb, width = 0.35): void {
    const doc = this.doc;
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 1e-6) return;
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    const head = Math.min(1.8, len * 0.45);
    const bx = x2 - ux * head;
    const by = y2 - uy * head;
    doc.setDrawColor(...color);
    doc.setFillColor(...color);
    doc.setLineWidth(width);
    doc.line(x1, y1, bx, by);
    doc.triangle(x2, y2, bx - uy * head * 0.4, by + ux * head * 0.4, bx + uy * head * 0.4, by - ux * head * 0.4, 'F');
  }
}

/** Hueco mínimo (mm) entre el título del pie y el número de página. */
const FOOTER_GAP_MM = 4;

/**
 * El texto del pie abreviado con «…» para que, con `prefix` delante, quepa en `maxWidth` mm con la fuente ya fijada (B-03). Un texto que cabe
 * vuelve tal cual; el corte se hace por caracteres (no por unidades de código), así que un par sustituto no se parte.
 */
export function fitFooterText(doc: jsPDF, text: string, maxWidth: number, prefix = ''): string {
  const fits = (s: string): boolean => doc.getTextWidth(prefix + s) <= maxWidth;
  if (fits(text)) return text;
  const chars = Array.from(text);
  let cut = chars.length;
  while (cut > 0 && !fits(`${chars.slice(0, cut).join('').trimEnd()}…`)) cut -= 1;
  return cut > 0 ? `${chars.slice(0, cut).join('').trimEnd()}…` : '…';
}

/**
 * Pie de página en todas las páginas: «<marca> · <título>» a la izquierda, abreviado con «…» para que no pise el número
 * (B-03, RM1-B-03), y «Página X de Y» a la derecha. Con `previousRules` el título va sin abreviar (E18o §2).
 */
export function drawFooter(doc: jsPDF, title: string, previousRules = false, brand = 'OpenGeoSlide'): void {
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont(FONT, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...P.inkMuted);
    const right = `Página ${p} de ${total}`;
    // E18o §2: con `previousRules` el pie va sin abreviar (las reglas anteriores a RM1-B-03).
    const left = previousRules ? `${brand} · ${title}` : `${brand} · ${fitFooterText(doc, title, CONTENT_W - doc.getTextWidth(right) - FOOTER_GAP_MM, `${brand} · `)}`;
    doc.text(left, MARGIN, PAGE_H - 9);
    doc.text(right, PAGE_W - MARGIN, PAGE_H - 9, { align: 'right' });
    doc.setTextColor(...P.ink);
  }
}
