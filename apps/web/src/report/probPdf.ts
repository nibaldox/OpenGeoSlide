// Gráficos del informe PDF de los resultados probabilísticos (M2-WB, F9.8): el histograma de 30 clases y la CDF empírica del FS con la
// línea FS = 1, dibujados en vectorial con los mismos modelos de datos que la pantalla (`prob/charts.ts`). Paleta fija sobre papel blanco:
// nunca lee CSS ni el tema. Se dibuja solo cuando el informe trae `probabilistic`; el PDF de un documento sin el bloque no pasa por aquí.

import type { jsPDF } from 'jspdf';
import { niceTicks, placeLabel, scale } from '../prob/charts';
import { cdfOneLabel, sig } from '../prob/format';
import { PDF_PALETTE as P, type Rgb } from './palette';
import type { ProbChartsBlock } from './probContent';
import { CONTENT_W, MARGIN, type Writer } from './writer';

/** Barras del histograma: azul claro sobre papel; las clases bajo FS = 1 con el rojo de la superficie crítica y trama. */
const BAR: Rgb = [147, 178, 224];
const BAR_BELOW: Rgb = [226, 132, 132];
const GAP = 8;
const PANEL_W = (CONTENT_W - GAP) / 2;
const PLOT_H = 46;
const LEFT = 11;
const TOP = 7;
const BOTTOM_PAD = 9;
export const PROB_CHART_HEIGHT = TOP + PLOT_H + BOTTOM_PAD + 6;

interface Frame {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

function drawAxes(doc: jsPDF, f: Frame, xTicks: number[], sx: (v: number) => number, yTicks: number[], sy: (v: number) => number, yFormat: (v: number) => string, xLabel: string, yLabel: string): void {
  doc.setDrawColor(...P.tableRule);
  doc.setLineWidth(0.12);
  for (const t of yTicks) doc.line(f.x0, sy(t), f.x0 + f.w, sy(t));
  doc.setTextColor(...P.inkMuted);
  doc.setFontSize(6.5);
  for (const t of yTicks) doc.text(yFormat(t), f.x0 - 1.2, sy(t) + 0.9, { align: 'right' });
  for (const t of xTicks) {
    doc.setDrawColor(...P.frame);
    doc.setLineWidth(0.2);
    doc.line(sx(t), f.y0 + f.h, sx(t), f.y0 + f.h + 1);
    doc.text(sig(t, 3), sx(t), f.y0 + f.h + 4, { align: 'center' });
  }
  doc.setFontSize(7);
  doc.text(xLabel, f.x0 + f.w / 2, f.y0 + f.h + 7.6, { align: 'center' });
  // Texto girado: jsPDF no centra un texto con ángulo, así que se arranca abajo y sube (la mitad de su ancho bajo el centro).
  doc.text(yLabel, f.x0 - 8.4, f.y0 + f.h / 2 + doc.getTextWidth(yLabel) / 2, { angle: 90 });
  doc.setDrawColor(...P.frame);
  doc.setLineWidth(0.25);
  doc.line(f.x0, f.y0, f.x0, f.y0 + f.h);
  doc.line(f.x0, f.y0 + f.h, f.x0 + f.w, f.y0 + f.h);
}

/** Línea FS = 1 con su rótulo; el rótulo va a la derecha si cabe en la caja del gráfico y, si no, a la izquierda (E19d.3). Devuelve el lado. */
function drawOneLine(doc: jsPDF, f: Frame, x: number, side?: 'start' | 'end'): void {
  doc.setDrawColor(...P.surface);
  doc.setLineWidth(0.4);
  doc.setLineDashPattern([1.6, 1], 0);
  doc.line(x, f.y0, x, f.y0 + f.h);
  doc.setLineDashPattern([], 0);
  doc.setTextColor(...P.surface);
  doc.setFontSize(7);
  const place = side ? { x: side === 'start' ? x + 1.2 : x - 1.2, anchor: side } : placeLabel(x, doc.getTextWidth('FS = 1'), f.x0, f.x0 + f.w, 1.2);
  doc.text('FS = 1', place.x, f.y0 + 2.8, { align: place.anchor === 'end' ? 'right' : 'left' });
}

/** Dibuja el histograma (izquierda) y la CDF (derecha) de un método, con su título y un pie; salta de página si no caben. */
export function drawProbCharts(w: Writer, b: ProbChartsBlock): void {
  const doc = w.doc;
  const titleH = 6;
  const captionLines = b.caption ? w.wrap(b.caption, CONTENT_W) : [];
  w.font('normal', 8);
  const capH = captionLines.length * w.lineHeight(8);
  w.ensure(titleH + PROB_CHART_HEIGHT + capH + 3);
  w.font('bold', 9);
  doc.setTextColor(...P.ink);
  doc.text(`${b.method}: histograma y distribución acumulada del FS`, MARGIN, w.y + 3.5);
  const top = w.y + titleH;
  w.font('normal', 7);

  if (b.histogram) {
    const h = b.histogram;
    const f: Frame = { x0: MARGIN + LEFT + 3, y0: top + TOP, w: PANEL_W - LEFT - 3 - 2, h: PLOT_H };
    const [d0, d1] = h.domain;
    const sx = scale(d0, d1, f.x0, f.x0 + f.w);
    const yTicks = niceTicks(0, h.maxCount, 4);
    const sy = scale(0, yTicks[yTicks.length - 1] as number, f.y0 + f.h, f.y0);
    const xTicks = niceTicks(d0, d1, 5).filter((t) => t >= d0 - 1e-9 && t <= d1 + 1e-9);
    drawAxes(doc, f, xTicks, sx, yTicks, sy, (v) => String(v), 'Factor de seguridad (FS)', 'Muestras por clase');
    doc.setLineWidth(0.1);
    for (const bar of h.bars) {
      const x = sx(bar.x0);
      const width = Math.max(0.3, sx(Math.max(bar.x1, bar.x0 + (h.degenerate ? 0.02 : 0))) - x);
      const y = sy(bar.count);
      doc.setFillColor(...(bar.below ? BAR_BELOW : BAR));
      doc.setDrawColor(...P.regionEdge);
      doc.rect(x, y, width, f.y0 + f.h - y, 'FD');
    }
    // El eje se vuelve a dibujar sobre las barras.
    doc.setDrawColor(...P.frame);
    doc.setLineWidth(0.25);
    doc.line(f.x0, f.y0 + f.h, f.x0 + f.w, f.y0 + f.h);
    drawOneLine(doc, f, sx(1));
    doc.setFontSize(7.5);
    doc.setTextColor(...P.ink);
    doc.text('Histograma del FS (30 clases)', f.x0, top + 3);
  }

  if (b.cdf) {
    const c = b.cdf;
    const f: Frame = { x0: MARGIN + PANEL_W + GAP + LEFT + 3, y0: top + TOP, w: PANEL_W - LEFT - 3 - 2, h: PLOT_H };
    const [d0, d1] = c.domain;
    const sx = scale(d0, d1, f.x0, f.x0 + f.w);
    const sy = scale(0, 1, f.y0 + f.h, f.y0);
    const xTicks = niceTicks(d0, d1, 5).filter((t) => t >= d0 - 1e-9 && t <= d1 + 1e-9);
    drawAxes(doc, f, xTicks, sx, [0, 0.25, 0.5, 0.75, 1], sy, (v) => `${v * 100} %`, 'Factor de seguridad (FS)', 'Probabilidad acumulada');
    doc.setDrawColor(...P.piezo);
    doc.setLineWidth(0.5);
    for (let i = 1; i < c.points.length; i += 1) {
      const a = c.points[i - 1] as [number, number];
      const z = c.points[i] as [number, number];
      doc.line(sx(a[0]), sy(a[1]), sx(z[0]), sy(z[1]));
    }
    // E19d.3: el rótulo de P(FS < 1) y el de FS = 1 van del mismo lado de la recta, el que cabe en la caja del gráfico.
    const pLabel = cdfOneLabel(c.atOne, c.zero);
    doc.setFontSize(7);
    const place = placeLabel(sx(1), Math.max(doc.getTextWidth(pLabel), doc.getTextWidth('FS = 1')), f.x0, f.x0 + f.w, 1.2);
    drawOneLine(doc, f, sx(1), place.anchor);
    const my = sy(c.atOne);
    doc.setFillColor(...P.surface);
    doc.setDrawColor(...P.ink);
    doc.setLineWidth(0.15);
    doc.circle(sx(1), my, 0.9, 'FD');
    doc.setTextColor(...P.ink);
    doc.setFontSize(7);
    doc.text(pLabel, place.anchor === 'start' ? sx(1) + 1.6 : sx(1) - 1.6, f.y0 + 7, { align: place.anchor === 'end' ? 'right' : 'left' });
    doc.setFontSize(7.5);
    doc.text(c.source === 'samples' ? 'CDF empírica (todas las muestras)' : 'CDF empírica (bordes de las clases)', f.x0, top + 3);
  }
  doc.setTextColor(...P.ink);
  w.y = top + PROB_CHART_HEIGHT - 4;
  if (captionLines.length > 0) {
    w.font('normal', 8);
    for (const line of captionLines) {
      w.ensure(w.lineHeight(8));
      doc.setTextColor(...P.inkMuted);
      doc.text(line, MARGIN, w.y + 3);
      w.y += w.lineHeight(8);
    }
    doc.setTextColor(...P.ink);
  }
  w.y += 4;
}
