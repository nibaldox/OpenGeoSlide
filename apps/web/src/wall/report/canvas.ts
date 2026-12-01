// Lienzo de las figuras del informe PDF del muro (MB-E25.3): lleva a milímetros de página las primitivas en píxeles que dan
// `retaining.ts`, `sheetPile.ts`, `geometry.ts` y `seismic.ts`. A 96 px por pulgada, 1 px = 25,4/96 mm: así una figura que la
// aplicación declara a 1:N queda en el papel a 1:N exacto (`PX_MM` en los dos ejes). Solo la tablestaca y el gráfico sísmico, que
// no son dibujos a escala horizontal, usan otro factor en x.
//
// Sin DOM, sin React y sin importar el editor: pinta con el `Writer` compartido (`report/writer.ts`).

import type { Rgb } from '../../report/palette';
import { PDF_PALETTE as P } from '../../report/palette';
import type { Writer } from '../../report/writer';
import { typographicMinus } from '../text';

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
  /** Identificador del rótulo para las comprobaciones de no intersección (por omisión, su texto). */
  id?: string;
}

/** Caja de un rótulo en mm de página, medida con la fuente real. */
export interface LabelBox {
  id: string;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

/**
 * Lo que un rótulo no puede tocar (MB-E26.6), en mm de página:
 * - `arrow`: `pts` es `[cola, punta]`; los dos extremos cuentan (un rótulo junto a la cola se lee como el de la flecha);
 * - `dimension`: una cota, `[a, b]`;
 * - `contour`: el contorno de un diagrama (polilínea; los polígonos van cerrados);
 * - `guide`: la guía de un rótulo a su punto.
 * `owners` son los `id` de los rótulos a los que pertenece, que sí pueden estar junto a ella; sin dueños, no es de ningún rótulo.
 */
export interface Mark {
  kind: 'arrow' | 'dimension' | 'contour' | 'guide';
  owners?: readonly string[];
  pts: [number, number][];
}

/** Dueño o dueños de una marca: el `id` de un rótulo, varios, o ninguno. */
export type Owner = string | readonly string[] | undefined;

/** Altura de la caja de un rótulo sobre la línea de base y bajo ella, en em: lo que ocupa el texto con ascendentes y descendentes. */
const BOX_ASCENT_EM = 0.78;
const BOX_DESCENT_EM = 0.25;
/** Con subíndices, la base baja 0,3 em y el subíndice mide el 70 %: el texto llega más abajo. */
const BOX_DESCENT_SUB_EM = 0.3 + 0.25 * 0.7;
const PT_MM = 25.4 / 72;

/** Lienzo con origen `(x0, y0)` mm en la página y factores `fx`, `fy` mm por px. */
export class FigureCanvas {
  /** Los rótulos que se pintaron (`text`), con su caja medida con la fuente real. */
  readonly labels: LabelBox[] = [];
  /** Las flechas, cotas, contornos y guías que pintó, para comprobar que ningún rótulo ajeno las toca. */
  readonly marks: Mark[] = [];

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

  /** Anota una marca (`pts` en px del lienzo) que ningún rótulo ajeno debe tocar. */
  mark(kind: Mark['kind'], pts: readonly (readonly [number, number])[], owner?: Owner): void {
    const owners = owner === undefined ? undefined : typeof owner === 'string' ? [owner] : owner;
    this.marks.push({ kind, pts: pts.map(([x, y]) => [this.X(x), this.Y(y)] as [number, number]), ...(owners !== undefined ? { owners } : {}) });
  }

  line(x1: number, y1: number, x2: number, y2: number, stroke: Stroke): void {
    this.apply(stroke);
    this.w.doc.line(this.X(x1), this.Y(y1), this.X(x2), this.Y(y2));
    this.reset();
  }

  /** Con `contour`, la polilínea es el contorno de un diagrama (de `contour` es su dueño, o `''` si no tiene rótulo propio). */
  polyline(points: readonly (readonly [number, number])[], stroke: Stroke, contour?: Owner | ''): void {
    if (contour !== undefined) this.mark('contour', points, contour === '' ? undefined : contour);
    this.apply(stroke);
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1] as readonly [number, number];
      const b = points[i] as readonly [number, number];
      this.w.doc.line(this.X(a[0]), this.Y(a[1]), this.X(b[0]), this.Y(b[1]));
    }
    this.reset();
  }

  /** Polígono relleno (y con contorno si se da `stroke`). */
  polygon(points: readonly (readonly [number, number])[], fill: Rgb | null, stroke: Stroke | null, contour?: Owner | ''): void {
    if (points.length < 3) return;
    if (contour !== undefined) this.mark('contour', [...points, points[0] as readonly [number, number]], contour === '' ? undefined : contour);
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

  /** Flecha de `(x1, y1)` a `(x2, y2)` con punta triangular en `(x2, y2)`. `owner`: el rótulo al que pertenece. */
  arrow(x1: number, y1: number, x2: number, y2: number, color: Rgb, widthPx = 1.75, owner?: Owner): void {
    this.mark('arrow', [[x1, y1], [x2, y2]], owner);
    this.reset();
    this.w.arrow(this.X(x1), this.Y(y1), this.X(x2), this.Y(y2), color, widthPx * PX_MM);
  }

  /** Cota con punta en los dos extremos. `owner`: el rótulo al que pertenece. */
  dimension(x1: number, y1: number, x2: number, y2: number, color: Rgb = FIG.muted, widthPx = 1, owner?: Owner): void {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    this.mark('dimension', [[x1, y1], [x2, y2]], owner);
    this.reset();
    this.w.arrow(this.X(mx), this.Y(my), this.X(x1), this.Y(y1), color, widthPx * PX_MM);
    this.w.arrow(this.X(mx), this.Y(my), this.X(x2), this.Y(y2), color, widthPx * PX_MM);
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

  /** Caja (mm de página) de un texto en `(x, y)` px (línea de base), medida con la fuente real. */
  textBox(id: string, text: string, x: number, y: number, style: TextStyle = {}): LabelBox {
    const size = style.sizePx ?? 11;
    const width = this.textWidthPx(typographicMinus(text), size, style.bold) * this.fx;
    const x0 = this.X(x);
    const x1 = style.anchor === 'end' ? x0 - width : style.anchor === 'middle' ? x0 - width / 2 : x0;
    const em = size * PT_PER_PX * PT_MM;
    return { id, x1, x2: x1 + width, y1: this.Y(y) - BOX_ASCENT_EM * em, y2: this.Y(y) + (text.includes('_') ? BOX_DESCENT_SUB_EM : BOX_DESCENT_EM) * em };
  }

  /** Texto con subíndices en `(x, y)` px (línea de base). Su caja queda en `labels` con `style.id` (por omisión, el texto). */
  text(raw: string, x: number, y: number, style: TextStyle = {}): void {
    // Un número negativo con el signo menos tipográfico (MB-E26.5).
    const text = typographicMinus(raw);
    this.labels.push(this.textBox(style.id ?? raw, raw, x, y, style));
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
