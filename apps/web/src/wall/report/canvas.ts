// Lienzo de las figuras del informe PDF del muro (MB-E25.3): lleva a milímetros de página las primitivas en píxeles que dan
// `retaining.ts`, `sheetPile.ts`, `geometry.ts` y `seismic.ts`. A 96 px por pulgada, 1 px = 25,4/96 mm: así una figura que la
// aplicación declara a 1:N queda en el papel a 1:N exacto (`PX_MM` en los dos ejes). Solo la tablestaca y el gráfico sísmico, que
// no son dibujos a escala horizontal, usan otro factor en x.
//
// Sin DOM, sin React y sin importar el editor: pinta con el `Writer` compartido (`report/writer.ts`).

import type { Rgb } from '../../report/palette';
import { PDF_PALETTE as P } from '../../report/palette';
import type { Writer } from '../../report/writer';

/** Milímetros por píxel a 96 px por pulgada: la conversión que hace verdadera la escala declarada. */
export const PX_MM = 25.4 / 96;
/** Puntos tipográficos por píxel CSS. */
export const PT_PER_PX = 0.75;

/** Colores de las figuras sobre papel blanco: los de la hoja de estilos de las figuras (`figures.css`), en RGB fijo. */
export const FIG = {
  ink: P.ink as Rgb,
  muted: P.inkMuted as Rgb,
  soil: [243, 244, 246] as Rgb,
  hatch: [160, 166, 176] as Rgb,
  concrete: [205, 209, 217] as Rgb,
  accent: [29, 78, 216] as Rgb,
  accentFill: [219, 230, 252] as Rgb,
  ok: [21, 128, 61] as Rgb,
  info: [3, 105, 161] as Rgb,
  infoFill: [219, 234, 254] as Rgb,
  err: [185, 28, 28] as Rgb,
  warn: [180, 83, 9] as Rgb,
  grid: [214, 218, 224] as Rgb,
  frame: [150, 156, 166] as Rgb,
} as const;

export interface Stroke {
  color: Rgb;
  /** Grosor en px. */
  width: number;
  /** Patrón de trazos en px (por omisión, continuo). */
  dash?: readonly number[];
}

export type Anchor = 'start' | 'middle' | 'end';

export interface TextStyle {
  anchor?: Anchor;
  /** Tamaño en px CSS (11 por omisión, el de los rótulos numéricos de las figuras). */
  sizePx?: number;
  color?: Rgb;
  bold?: boolean;
  /** Halo blanco para que el rótulo se lea sobre trazos y rellenos. */
  halo?: boolean;
}

/** Lienzo con origen `(x0, y0)` mm en la página y factores `fx`, `fy` mm por px. */
export class FigureCanvas {
  constructor(
    readonly w: Writer,
    readonly x0: number,
    readonly y0: number,
    readonly fx: number = PX_MM,
    readonly fy: number = PX_MM,
  ) {}

  X(px: number): number {
    return this.x0 + px * this.fx;
  }

  Y(py: number): number {
    return this.y0 + py * this.fy;
  }

  private apply(stroke: Stroke): void {
    const doc = this.w.doc;
    doc.setDrawColor(...stroke.color);
    doc.setLineWidth(stroke.width * PX_MM);
    doc.setLineDashPattern(stroke.dash ? stroke.dash.map((d) => d * this.fx) : [], 0);
  }

  private reset(): void {
    this.w.doc.setLineDashPattern([], 0);
  }

  line(x1: number, y1: number, x2: number, y2: number, stroke: Stroke): void {
    this.apply(stroke);
    this.w.doc.line(this.X(x1), this.Y(y1), this.X(x2), this.Y(y2));
    this.reset();
  }

  polyline(points: readonly (readonly [number, number])[], stroke: Stroke): void {
    this.apply(stroke);
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1] as readonly [number, number];
      const b = points[i] as readonly [number, number];
      this.w.doc.line(this.X(a[0]), this.Y(a[1]), this.X(b[0]), this.Y(b[1]));
    }
    this.reset();
  }

  /** Polígono relleno (y con contorno si se da `stroke`). */
  polygon(points: readonly (readonly [number, number])[], fill: Rgb | null, stroke: Stroke | null): void {
    if (points.length < 3) return;
    const doc = this.w.doc;
    const pts = points.map(([x, y]) => [this.X(x), this.Y(y)] as const);
    const first = pts[0] as readonly [number, number];
    const deltas = pts.slice(1).map((p, i) => [p[0] - (pts[i] as readonly [number, number])[0], p[1] - (pts[i] as readonly [number, number])[1]]);
    if (fill) doc.setFillColor(...fill);
    if (stroke) this.apply(stroke);
    doc.lines(deltas, first[0], first[1], [1, 1], fill && stroke ? 'FD' : fill ? 'F' : 'S', true);
    this.reset();
  }

  rect(x: number, y: number, width: number, height: number, fill: Rgb | null, stroke: Stroke | null): void {
    const doc = this.w.doc;
    if (fill) doc.setFillColor(...fill);
    if (stroke) this.apply(stroke);
    const style = fill && stroke ? 'FD' : fill ? 'F' : 'S';
    doc.rect(this.X(x), this.Y(y), width * this.fx, height * this.fy, style);
    this.reset();
  }

  circle(cx: number, cy: number, rPx: number, fill: Rgb): void {
    const doc = this.w.doc;
    doc.setFillColor(...fill);
    doc.circle(this.X(cx), this.Y(cy), rPx * this.fx, 'F');
  }

  /** Flecha de `(x1, y1)` a `(x2, y2)` con punta triangular en `(x2, y2)`. */
  arrow(x1: number, y1: number, x2: number, y2: number, color: Rgb, widthPx = 1.75): void {
    this.reset();
    this.w.arrow(this.X(x1), this.Y(y1), this.X(x2), this.Y(y2), color, widthPx * PX_MM);
  }

  /** Cota con punta en los dos extremos. */
  dimension(x1: number, y1: number, x2: number, y2: number, color: Rgb = FIG.muted, widthPx = 1): void {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    this.arrow(mx, my, x1, y1, color, widthPx);
    this.arrow(mx, my, x2, y2, color, widthPx);
  }

  /** Rayado oblicuo (el del terreno): líneas a 60° bajo la horizontal, separadas `spacing` px, recortadas al rectángulo. */
  hatch(x: number, y: number, width: number, height: number, spacing = 10): void {
    const dx = 0.5;
    const dy = Math.sqrt(3) / 2;
    const nx = dy;
    const ny = -dx;
    const corners: [number, number][] = [
      [x, y],
      [x + width, y],
      [x, y + height],
      [x + width, y + height],
    ];
    const cs = corners.map(([px, py]) => px * nx + py * ny);
    const lo = Math.min(...cs);
    const hi = Math.max(...cs);
    const stroke: Stroke = { color: FIG.hatch, width: 0.6 };
    this.apply(stroke);
    for (let c = Math.ceil(lo / spacing) * spacing; c <= hi; c += spacing) {
      // Punto de la recta: c·n + t·d. Se recorta a x ∈ [x, x+w] e y ∈ [y, y+h].
      let t0 = -Infinity;
      let t1 = Infinity;
      for (const [axis, d, a, b] of [
        [c * nx, dx, x, x + width],
        [c * ny, dy, y, y + height],
      ] as const) {
        const ta = (a - axis) / d;
        const tb = (b - axis) / d;
        t0 = Math.max(t0, Math.min(ta, tb));
        t1 = Math.min(t1, Math.max(ta, tb));
      }
      if (t1 - t0 < 1e-6) continue;
      this.w.doc.line(this.X(c * nx + t0 * dx), this.Y(c * ny + t0 * dy), this.X(c * nx + t1 * dx), this.Y(c * ny + t1 * dy));
    }
    this.reset();
  }

  /** Texto con subíndices en `(x, y)` px (línea de base). */
  text(text: string, x: number, y: number, style: TextStyle = {}): void {
    const w = this.w;
    w.font(style.bold ? 'bold' : 'normal', (style.sizePx ?? 11) * PT_PER_PX);
    w.doc.setTextColor(...(style.color ?? FIG.ink));
    const align = style.anchor === 'middle' ? 'center' : style.anchor === 'end' ? 'right' : 'left';
    if (style.halo) w.haloText(text, this.X(x), this.Y(y), align);
    else w.text(text, this.X(x), this.Y(y), { align });
    w.doc.setTextColor(...FIG.ink);
  }

  /** Ancho (px del lienzo) de `text` con la letra de `sizePx`, medido con la fuente real. */
  textWidthPx(text: string, sizePx = 11, bold = false): number {
    this.w.font(bold ? 'bold' : 'normal', sizePx * PT_PER_PX);
    return this.w.textWidth(text) / this.fx;
  }
}
