// Informe PDF del muro (MB-E25). Se carga con `import()` al pulsar «Informe PDF»: ni este módulo, ni jsPDF, ni las fuentes
// DejaVu forman parte de lo que descarga la ruta de muros al abrirse. Usa el informe ya calculado (`WallReportInput`) y no llama
// al motor. El escritor es el compartido con el talud (`report/writer.ts`), con los subíndices compuestos encendidos.
//
// A4 vertical, DejaVu Sans (Identity-H, TrueType), un solo idioma. Portada, las secciones del tipo, «Avisos», «Hipótesis»,
// «Referencias» y «Versión y advertencia»; pie «Página X de Y».

import { CONTENT_W, drawFooter, fetchFont, type FontLoader, MARGIN, registerFonts, Writer } from '../../report/writer';
import { buildWallReportContent } from './content';
import { drawFigure, figureCount } from './figures';
import type { WallBlock, WallReportContent, WallReportInput } from './types';

export interface BuildWallPdfOptions {
  /** Origen de las fuentes; por omisión, `public/fonts/` con `fetch`. Las pruebas leen el disco. */
  loadFont?: FontLoader;
  /** Comprime los flujos (por omisión sí); las pruebas lo apagan para leer el texto. */
  compress?: boolean;
}

export interface WallPdf {
  blob: Blob;
  /** `<meta.id>-informe.pdf`. */
  fileName: string;
  pages: number;
}

class WallWriter extends Writer {
  figures = 0;

  constructor(doc: ConstructorParameters<typeof Writer>[0]) {
    super(doc);
    this.subscripts = true;
  }

  block(b: WallBlock): void {
    switch (b.kind) {
      case 'kv':
        this.kv(b.rows);
        break;
      case 'table':
        this.table(b.header, b.rows, b.title, b.keepWholeChars, { align: b.align });
        break;
      case 'paragraph':
        this.paragraph(b.text, b.size, b.bold ? 'bold' : 'normal');
        break;
      case 'bullets':
        this.bullets(b.title, b.items);
        break;
      case 'figure': {
        const first = this.figures + 1;
        drawFigure(this, b.figure, first);
        this.figures += figureCount(b.figure);
        break;
      }
    }
  }
}

function draw(w: WallWriter, content: WallReportContent): void {
  const doc = w.doc;
  w.font('bold', 18);
  for (const line of w.wrap(content.title, CONTENT_W)) {
    w.y += 8;
    w.text(line, MARGIN, w.y);
  }
  w.y += 2;
  w.paragraph(`Informe de diseño · ${content.kindLabel}`, 11);
  w.kv(content.cover);

  content.sections.forEach((section, i) => {
    w.heading(`${i + 1}. ${section.title}`, section.id === 'figure' ? 135 : 25);
    for (const b of section.blocks) w.block(b);
  });
  drawFooter(doc, content.title);
}

/** Genera el PDF del muro. `jspdf` y las fuentes se cargan aquí, no al abrir la ruta. */
export async function buildWallReportPdfWith(input: WallReportInput, options: BuildWallPdfOptions = {}): Promise<WallPdf> {
  const loadFont = options.loadFont ?? fetchFont;
  const [{ jsPDF: JsPdf }, regular, bold] = await Promise.all([import('jspdf'), loadFont('DejaVuSans.ttf'), loadFont('DejaVuSans-Bold.ttf')]);
  const content = buildWallReportContent(input);
  const doc = new JsPdf({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: options.compress ?? true });
  registerFonts(doc, regular, bold);
  doc.setProperties({ title: content.title, subject: `Informe de diseño de muros de contención · ${content.kindLabel}`, creator: 'OpenGeoSlide' });
  draw(new WallWriter(doc), content);
  return { blob: new Blob([doc.output('arraybuffer')], { type: 'application/pdf' }), fileName: content.fileName, pages: doc.getNumberOfPages() };
}

/** Firma que usa la página: carga las fuentes con `fetch` desde `public/fonts/`. */
export const buildWallReportPdf = (input: WallReportInput): Promise<WallPdf> => buildWallReportPdfWith(input);
