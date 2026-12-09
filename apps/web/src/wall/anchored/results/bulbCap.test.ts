// MB3-E13 U-09 · el Lienzo acotado ante bulbos enormes. Un q_u diminuto (que el motor acepta) da bulbos de 10⁴ a 10¹¹ m: la caja del perfil seguía a la punta, las cotas llegaban
// a decenas de miles (y, pasado ~4·10¹² px, `RangeError: Invalid array length`) y el aviso del límite de figura quedaba fuera de la vista. La regla:
//   · la caja del perfil mide, como mucho, K·H más el anclaje que cuenta más largo (K = `BOX_REACH_FACTOR`) a lo ancho y a lo hondo; cuentan los factibles y los no factibles de longitud ≤ 4·H (MB3-E14 C1-4); sin ninguno, K·H;
//   · el anclaje que sale de la caja se dibuja hasta el borde, con una marca «continúa» que lleva su longitud total en el rótulo;
//   · las cotas tienen tope de cantidad (`MAX_TICKS`).
// Los casos son los de la lente: q_u = 1e-9 (bulbos de 10¹¹ m) y q_u = 0,05 (de 10⁴ m), con documentos que el motor acepta y sus informes (`./fixtures/`).

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AnchoredViewProps } from '../module';
import type { AnchoredDocument, AnchoredReport } from '../types03';
import { Canvas03, CanvasFigures03 } from './Canvas03';
import { CASES_03 } from './fixtures.testutil';
import { CHAR_PX, MAX_TICKS, clearLabelYs, layout03, lengthText, ticksFor } from './layout03';
import { BOX_LENGTH_FACTOR, BOX_REACH_FACTOR, profileGeometry } from './profile03';
import { ProfileDrawing03 } from './ProfileDrawing03';

const read = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const load = (name: string): { text: string; doc: AnchoredDocument; report: AnchoredReport } => {
  const text = read(`${name}.ogw.json`);
  return { text, doc: JSON.parse(text) as AnchoredDocument, report: JSON.parse(read(`${name}.report.json`)) as AnchoredReport };
};
/** Las longitudes totales de los anclajes de cada informe, como las dice la marca «continúa» (literales: no salen de la función que se prueba). */
const HUGE = [
  ['q_u = 1e-9', load('bulbo_enorme_qu_1e-9'), ['5,87·10¹¹', '5,42·10¹¹', '8,17·10¹¹']],
  ['q_u = 0,05', load('bulbo_enorme_qu_0_05'), ['11 740', '10 853', '16 344']],
] as const;

const count = (html: string, re: RegExp): number => html.match(re)?.length ?? 0;
const render = (c: (typeof HUGE)[number][1], stage = { w: 1200, h: 700 }): { html: string; layout: ReturnType<typeof layout03>; g: ReturnType<typeof profileGeometry> } => {
  const g = profileGeometry(c.report, c.doc);
  const layout = layout03({ stageWidth: stage.w, stageHeight: stage.h, box: g.box, bands: g.bands.length, rows: g.rows.length });
  return { html: renderToStaticMarkup(createElement(CanvasFigures03, { report: c.report, geometry: g, layout })), layout, g };
};

describe.each(HUGE)('bulbo enorme · %s', (_name, c, lengths) => {
  const H = c.doc.wall.height as number;

  it('el informe es el de un bulbo enorme: todas las filas no factibles, con longitudes de 10⁴ m o más', () => {
    expect(c.report.rows.every((r) => !r.feasible && r.reasons.includes('bond_exceeds_max'))).toBe(true);
    expect(Math.min(...c.report.rows.map((r) => r.anchor_length))).toBeGreaterThan(1e4);
  });

  it('la caja mide como mucho K·H más lo que alcanza el anclaje factible más largo (aquí ninguna fila lo es)', () => {
    const g = profileGeometry(c.report, c.doc);
    const margin = 0.05 * H;
    expect(BOX_REACH_FACTOR).toBeGreaterThanOrEqual(1);
    expect(g.box.x1).toBeLessThanOrEqual(BOX_REACH_FACTOR * H + margin + 1e-9);
    expect(g.box.z1).toBeLessThanOrEqual(H + BOX_REACH_FACTOR * H + margin + 1e-9);
    expect(g.box.z1).toBeGreaterThanOrEqual(H);
    expect(g.box.x0).toBeLessThan(0);
  });

  it('cada fila que sale de la caja trae su marca «continúa» con la longitud total del anclaje; el extremo visible queda sobre el borde', () => {
    const g = profileGeometry(c.report, c.doc);
    for (const row of g.rows) {
      const r = c.report.rows[row.index]!;
      expect(row.continues, `fila ${row.index + 1}`).not.toBeNull();
      expect(row.continues!.length).toBeCloseTo(r.anchor_length, 6);
      const e = row.end;
      expect(e.x).toBeLessThanOrEqual(g.box.x1 + 1e-9);
      expect(e.z).toBeLessThanOrEqual(g.box.z1 + 1e-9);
      expect(Math.min(g.box.x1 - e.x, g.box.z1 - e.z)).toBeLessThan(1e-6); // toca el borde derecho o el inferior
      expect(row.tip.x).toBeCloseTo(r.x_tip, 3 - Math.floor(Math.log10(r.x_tip))); // la punta del informe no se toca
    }
  });

  it('se pinta sin RangeError, con las figuras visibles (muro, estratos, tramo libre y bulbo de cada fila) y menos de 200 rótulos', () => {
    const { html, layout } = render(c);
    expect(layout.profile.width).toBeLessThan(5000);
    expect(layout.profile.height).toBeLessThan(5000);
    expect(count(html, /data-testid="wa03-wall"/g)).toBe(1);
    expect(count(html, /data-testid="wa03-free"/g)).toBe(c.report.rows.length);
    expect(count(html, /data-testid="wa03-bulb"/g)).toBeGreaterThanOrEqual(c.report.rows.length);
    expect(count(html, /<text/g)).toBeLessThan(200);
    expect(count(html, /data-testid="wa03-continues"/g)).toBe(c.report.rows.length);
    // nada se dibuja fuera del svg (las coordenadas de las líneas del perfil quedan en [0, ancho] × [0, alto])
    const w = layout.profile.width;
    const h = layout.profile.height;
    for (const m of html.matchAll(/<line[^>]*\bx1="([-\d.e+]+)"[^>]*\by1="([-\d.e+]+)"[^>]*\bx2="([-\d.e+]+)"[^>]*\by2="([-\d.e+]+)"/g)) {
      const [x1, y1, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
      for (const x of [x1, x2]) expect(Math.abs(x)).toBeLessThanOrEqual(w * 1.01 + 40);
      for (const y of [y1, y2]) expect(Math.abs(y)).toBeLessThanOrEqual(h * 1.01 + 40);
    }
  });

  it('la marca «continúa» lleva la fila y la longitud total del anclaje (con coma decimal, espacios entre miles y notación científica desde 10⁶ m)', () => {
    const { html } = render(c);
    const marks = [...html.matchAll(/<text[^>]*data-testid="wa03-continues"[^>]*>([^<]*)</g)].map((m) => m[1]!);
    expect(marks).toEqual(lengths.map((len, i) => `F${i + 1} continúa: ${len} m`));
    // el rótulo de cada fila (columna de la derecha) también cabe: la longitud del bulbo va compacta
    const labels = [...html.matchAll(/data-testid="wa03-row-label"[^>]*>([^]*?)<\/text>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ' '));
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) expect(label.length).toBeLessThan(60);
  });

  it('las cotas tienen tope de cantidad', () => {
    const { layout, g } = render(c);
    expect(ticksFor(g.box.z1, layout.pxPerMeter).length).toBeLessThanOrEqual(MAX_TICKS);
  });

  it('el Lienzo completo (HUD y figuras) se pinta con el informe', () => {
    const props: AnchoredViewProps = {
      kind: 'anchored_wall',
      doc: c.doc as unknown as AnchoredViewProps['doc'],
      run: { kind: 'ok', revision: 1, report: c.report as never, text: c.text },
      current: true,
      selectedCase: null,
      onSelectCase: () => undefined,
      onGoToField: () => undefined,
      onViewChange: () => undefined,
      missingNotice: null,
      link: { reachable: () => true, go: () => undefined },
    };
    expect(() => renderToStaticMarkup(createElement(Canvas03, props))).not.toThrow();
  });
});

describe('lengthText (rótulo de una longitud)', () => {
  it.each([
    [0, '0,00'],
    [6.66, '6,66'],
    [999.994, '999,99'],
    [1000, '1 000'],
    [11739.71, '11 740'],
    [999999.4, '999 999'],
    [1e6, '1,00·10⁶'],
    [586668860633.7, '5,87·10¹¹'],
    [9.999e8, '1,00·10⁹'],
  ])('%d → %s', (value, text) => expect(lengthText(value)).toBe(text));
  it('sin valor finito, «—»', () => expect(lengthText(Number.POSITIVE_INFINITY)).toBe('—'));
});

describe('las cotas', () => {
  it('ticksFor nunca pasa de MAX_TICKS ni lanza, ni con 10¹² m a 1:1000', () => {
    for (const [zMax, k] of [[10, 5], [937, 0.3], [5.2e11, 0.3], [1e15, 1], [1e12, 100]] as const) {
      const ticks = ticksFor(zMax, k);
      expect(ticks.length, `${zMax} m`).toBeLessThanOrEqual(MAX_TICKS);
      expect(ticks[0]).toBe(0);
    }
  });
  it('con una caja normal no cambia: pasos de 1, 2, 5, 10… con 22 px entre una y otra', () => {
    expect(ticksFor(10, 5)).toEqual([0, 5, 10]);
    expect(ticksFor(10, 25)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe('los casos normales no cambian', () => {
  it('con anclajes dentro de K·H más el factible más largo, la caja es la de siempre y ninguna fila «continúa»', () => {
    for (const c of CASES_03) {
      const g = profileGeometry(c.report, c.doc);
      const H = c.doc.wall.height as number;
      const margin = 0.05 * H;
      const lastTop = Math.max(0, c.doc.ground.strata.at(-1)!.top_depth);
      const planeX = g.plane?.to.x ?? 0;
      const z1 = Math.max(H, lastTop, ...g.rows.map((r) => r.tip.z)) + margin;
      const x1 = Math.max(0, planeX, ...g.rows.map((r) => r.tip.x)) + margin;
      expect(g.box.z1, c.name).toBeCloseTo(z1, 9);
      expect(g.box.x1, c.name).toBeCloseTo(x1, 9);
      for (const row of g.rows) {
        expect(row.continues, `${c.name} fila ${row.index + 1}`).toBeNull();
        expect(row.end).toEqual(row.tip);
      }
      const layout = layout03({ stageWidth: 1200, stageHeight: 700, box: g.box, bands: g.bands.length, rows: g.rows.length });
      expect(renderToStaticMarkup(createElement(ProfileDrawing03, { geometry: g, report: c.report, layout }))).not.toContain('wa03-continues');
    }
  });
});

// ── MB3-E14 C1-4 · las filas no factibles moderadas se ven completas ───────────────────────────────────────────────────────────────────────────────────────────────────────────
// Caltrans 10-2 (L = 24,5 m, H = 9,14 m) y USS p. 116 (L = 27,9 m, H = 11,58 m) tienen una sola fila, no factible por `bond_exceeds_max`, y no son «bulbos enormes»: la caja contaba solo las filas
// factibles y las cortaba al 79 % y al 85 % con «continúa». Ahora cuenta también las no factibles de longitud total (libre más bulbo) ≤ `BOX_LENGTH_FACTOR`·H; solo las más largas salen con «continúa».

const readExample = (name: string): string => readFileSync(new URL(`../../examples/${name}.ogw.json`, import.meta.url), 'utf8');
const PUBLISHED = [
  ['Caltrans 10-2', 'mb3e_caltrans_ejemplo_10_2', 'caltrans_10_2'],
  ['USS p. 116', 'mb3e_uss_p116', 'uss_p116'],
] as const;

describe.each(PUBLISHED)('%s: una sola fila no factible, completa', (_title, example, fixture) => {
  const doc = JSON.parse(readExample(example)) as AnchoredDocument;
  const report = JSON.parse(read(`${fixture}.report.json`)) as AnchoredReport;
  const H = doc.wall.height as number;

  it('el informe es el del ejemplo publicado: una fila, no factible por bond_exceeds_max, con L entre 2·H y 4·H', () => {
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]!.feasible).toBe(false);
    expect(report.rows[0]!.reasons).toContain('bond_exceeds_max');
    expect(report.rows[0]!.anchor_length).toBeGreaterThan(2 * H);
    expect(report.rows[0]!.anchor_length).toBeLessThanOrEqual(BOX_LENGTH_FACTOR * H);
  });

  it('la caja llega a la punta del anclaje: sin «continúa» y con el bulbo dibujado hasta el final', () => {
    const g = profileGeometry(report, doc);
    const row = g.rows[0]!;
    expect(row.continues).toBeNull();
    expect(row.end).toEqual(row.tip);
    expect(g.box.x1).toBeGreaterThanOrEqual(row.tip.x);
    expect(g.box.z1).toBeGreaterThanOrEqual(row.tip.z);
    const drawn = row.segments.reduce((sum, p) => sum + p.length, 0);
    expect(drawn).toBeCloseTo(report.rows[0]!.anchor_length - report.rows[0]!.unbonded_length, 6);
  });

  it('el Lienzo no pinta «continúa» ni la marca de la flecha', () => {
    const g = profileGeometry(report, doc);
    const layout = layout03({ stageWidth: 1200, stageHeight: 700, box: g.box, bands: g.bands.length, rows: g.rows.length });
    const html = renderToStaticMarkup(createElement(ProfileDrawing03, { geometry: g, report, layout }));
    expect(html).not.toContain('wa03-continues');
  });
});

describe('el límite BOX_LENGTH_FACTOR·H de las filas no factibles', () => {
  const c = CASES_03.find((x) => x.name === 'fila_no_factible')!;
  const H = c.doc.wall.height as number;
  /** El informe con las longitudes totales y la factibilidad dadas (la geometría del perfil solo usa estas, la inclinación y la profundidad). */
  const withRows = (rows: readonly (readonly [feasible: boolean, length: number])[]): AnchoredReport => ({
    ...c.report,
    rows: c.report.rows.map((r, i) => ({ ...r, feasible: rows[i]![0], anchor_length: rows[i]![1], reasons: rows[i]![0] ? [] : ['bond_exceeds_max' as const] })),
  });
  const three = (a: readonly [boolean, number], b: readonly [boolean, number], d: readonly [boolean, number]): AnchoredReport => withRows([a, b, d]);

  it('BOX_LENGTH_FACTOR vale 4', () => expect(BOX_LENGTH_FACTOR).toBe(4));

  it('una fila no factible de longitud justo 4·H se cuenta y se dibuja entera; una de 4·H + 1 cm no se cuenta y sale con «continúa»', () => {
    const inside = profileGeometry(three([true, 5], [true, 6], [false, BOX_LENGTH_FACTOR * H]), c.doc);
    expect(inside.rows[2]!.continues).toBeNull();
    const outside = profileGeometry(three([true, 5], [true, 6], [false, BOX_LENGTH_FACTOR * H + 0.01]), c.doc);
    expect(outside.rows[2]!.continues).not.toBeNull();
    expect(outside.box.x1).toBeLessThan(inside.box.x1);
  });

  it('una fila enorme junto a una moderada: la moderada se ve entera y la enorme queda acotada', () => {
    const g = profileGeometry(three([false, 3 * H], [true, 6], [false, 1e9]), c.doc);
    expect(g.rows[0]!.continues).toBeNull();
    expect(g.rows[2]!.continues).not.toBeNull();
    expect(g.box.x1).toBeLessThanOrEqual(3 * H + BOX_REACH_FACTOR * H + 0.05 * H + 1e-9);
    expect(g.box.z1).toBeLessThan(10 * H);
  });

  it('con solo filas enormes la caja sigue siendo K·H (los bulbo_enorme_qu_* no cambian)', () => {
    for (const [, huge] of HUGE) {
      const g = profileGeometry(huge.report, huge.doc);
      expect(g.box.x1).toBeLessThanOrEqual(BOX_REACH_FACTOR * (huge.doc.wall.height as number) * 1 + 0.05 * (huge.doc.wall.height as number) + 1e-9);
    }
  });
});

// ── MB3-E14 C1-8 · el rótulo «continúa» no se pisa con las flechas, los anclajes ni las líneas guía ───────────────────────────────────────────────────────────────────────────────
// Se mide sobre el SVG que se pinta: la caja de cada rótulo (letra mono de 11 px: ~6,7 px por carácter) contra las flechas, los tramos de todos los anclajes, las líneas guía y los otros «continúa».

type Rect = { x0: number; y0: number; x1: number; y1: number };
const MEASURE_PX = 6.7; // medida aparte de la de `layout03` a propósito
const nums = (tag: string, names: string[]): number[] => names.map((n) => Number(new RegExp(`\\b${n}="([-\\d.e+]+)"`).exec(tag)![1]));
/** ¿El segmento toca el rectángulo? (Liang-Barsky). */
function segmentHits(r: Rect, [ax, ay, bx, by]: number[]): boolean {
  let t0 = 0;
  let t1 = 1;
  const d = [bx! - ax!, by! - ay!];
  for (const [p, q] of [[-d[0]!, ax! - r.x0], [d[0]!, r.x1 - ax!], [-d[1]!, ay! - r.y0], [d[1]!, r.y1 - ay!]] as const) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
  }
  return t0 <= t1;
}
const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Las cajas de los «continúa», con lo que pueden pisar: segmentos (anclajes, líneas guía, plano) y cajas (flechas). */
function continuesFigure(c: { doc: AnchoredDocument; report: AnchoredReport }, stageWidth: number): { texts: { text: string; box: Rect }[]; segments: number[][]; arrows: Rect[]; width: number } {
  const g = profileGeometry(c.report, c.doc);
  const layout = layout03({ stageWidth, stageHeight: 700, box: g.box, bands: g.bands.length, rows: g.rows.length });
  const html = renderToStaticMarkup(createElement(ProfileDrawing03, { geometry: g, report: c.report, layout }));
  const texts = [...html.matchAll(/<text[^>]*data-testid="wa03-continues"[^>]*>[^<]*<\/text>/g)].map((m) => {
    const [x, y] = nums(m[0], ['x', 'y']) as [number, number];
    const text = m[0].replace(/<[^>]*>/g, '');
    const w = [...text].length * MEASURE_PX;
    return { text, box: { x0: x - w, y0: y - 9, x1: x, y1: y + 3 } };
  });
  const segments = [...html.matchAll(/<line[^>]*class="(?:wa03-free|wa03-bulb|wa03-lead|fig-plane)"[^>]*>/g)].map((m) => nums(m[0], ['x1', 'y1', 'x2', 'y2']));
  const arrows = [...html.matchAll(/<polygon[^>]*data-testid="wa03-continues-mark"[^>]*points="([^"]+)"/g)].map((m) => {
    const pts = m[1]!.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
    return { x0: Math.min(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), x1: Math.max(...pts.map((p) => p[0])), y1: Math.max(...pts.map((p) => p[1])) };
  });
  return { texts, segments, arrows, width: layout.profile.width };
}

describe.each(HUGE)('el rótulo «continúa» sin pisarse · %s', (_name, c) => {
  it.each([1200, 700, 480])('con un hueco de %d px: ni las flechas, ni los anclajes, ni las líneas guía, ni los otros rótulos', (stage) => {
    const f = continuesFigure(c, stage);
    expect(f.texts.length).toBe(c.report.rows.length);
    f.texts.forEach((t, i) => {
      for (const a of f.arrows) expect(overlaps(t.box, a), `${t.text}: flecha`).toBe(false);
      for (const s of f.segments) expect(segmentHits(t.box, s), `${t.text}: línea ${JSON.stringify(s.map(Math.round))}`).toBe(false);
      f.texts.forEach((o, j) => j !== i && expect(overlaps(t.box, o.box), `${t.text} con ${o.text}`).toBe(false));
      expect(t.box.x0, t.text).toBeGreaterThanOrEqual(0);
    });
  });
});

describe('clearLabelYs', () => {
  it('baja el rótulo hasta el primer sitio que no toca un segmento, una caja ni otro rótulo; sin sitio, devuelve null', () => {
    const text = 'F1 continúa: 24,51 m';
    const w = [...text].length * CHAR_PX;
    // una línea horizontal a y = 12 que cruza todo el ancho: el rótulo no puede estar en ella y baja justo debajo
    const [y] = clearLabelYs([text], 300, 0, 12, 200, [[0, 12, 300, 12]], []);
    expect(y).toBeGreaterThan(12 + 4);
    expect(y).toBeLessThan(40);
    // dos rótulos: el segundo queda debajo del primero
    const [a, b] = clearLabelYs([text, text], 300, 0, 12, 200, [], []);
    expect(b! - a!).toBeGreaterThanOrEqual(14);
    // una caja (flecha) en el sitio de arriba lo desplaza
    const [c] = clearLabelYs([text], 300, 0, 12, 200, [], [{ x0: 300 - w, y0: 0, x1: 300, y1: 30 }]);
    expect(c).toBeGreaterThan(30);
    // sin sitio (el hueco es más angosto que el rótulo, o todo el alto lo cruza una línea): null (E16-5)
    expect(clearLabelYs([text], 300, 280, 12, 200, [], [])).toEqual([null]);
    expect(clearLabelYs([text], 300, 0, 12, 40, Array.from({ length: 30 }, (_, i) => [0, 12 + i, 300, 12 + i]), [])).toEqual([null]);
  });

  // MB3-E16 E16-7 (C3-9): el primer sitio libre, no uno cualquiera. Con un paso de búsqueda de 9 px en vez de 2 (el mutante M16 de C3) el resto de las pruebas pasaba entero.
  it('con dos líneas, en y = 0 y en y = 22, el rótulo queda en y = 12: el primer sitio de 2 en 2 px donde cabe su caja (y − 11 … y + 4)', () => {
    const text = 'F1 continúa: 24,51 m';
    const lines = [[0, 0, 300, 0], [0, 22, 300, 22]];
    // y = 10 toca la línea de 0 (caja −1…14); y = 12 es el primero libre (1…16); y = 18 ya toca la de 22 (7…22)
    expect(clearLabelYs([text], 300, 0, 10, 200, lines, [])).toEqual([12]);
    // las cajas de los rótulos ya puestos cuentan: el segundo baja justo bajo la línea de 22 (y − 11 > 22 → y = 34)
    expect(clearLabelYs([text, text], 300, 0, 10, 200, lines, [])).toEqual([12, 34]);
  });
});

// ── MB3-E16 E16-5 (C3-3) · un «continúa» sin sitio libre no se pinta en el SVG: va a una lista bajo la figura ─────────────────────────────────────────────────────────────────────
// En un hueco de 390 px, con seis filas inclinadas 45° y bulbos enormes, los anclajes cruzan la columna de rótulos y `clearLabelYs` no encontraba sitio: el rótulo se pintaba junto
// al extremo, sobre un anclaje, una línea guía o la cota. Ahora ese rótulo sale del dibujo y va a `ul[data-testid="wa03-continues-list"]`, «F1 continúa: L = … m», con coma decimal.
describe('el «continúa» sin sitio va a una lista bajo la figura (MB3-E16 E16-5)', () => {
  const t45 = load('huge_6filas_t45');
  const html = (c: { doc: AnchoredDocument; report: AnchoredReport }, w: number, h: number): string => {
    const g = profileGeometry(c.report, c.doc);
    const layout = layout03({ stageWidth: w, stageHeight: h, box: g.box, bands: g.bands.length, rows: g.rows.length });
    return renderToStaticMarkup(createElement(ProfileDrawing03, { geometry: g, report: c.report, layout }));
  };
  const inSvg = (h: string): string[] => [...h.matchAll(/<text[^>]*data-testid="wa03-continues"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);
  const inList = (h: string): string[] => [...(/<ul[^>]*data-testid="wa03-continues-list"[^>]*>([^]*?)<\/ul>/.exec(h)?.[1] ?? '').matchAll(/<li[^>]*>([^<]*)<\/li>/g)].map((m) => m[1]!);
  const lengths = (c: { report: AnchoredReport }): string[] => c.report.rows.map((r) => lengthText(r.anchor_length));

  it('a 390 px con seis filas a 45°: cada fila «continúa» una sola vez, o en el dibujo o en la lista; lo del dibujo no toca nada', () => {
    const h = html(t45, 390, 500);
    const svg = inSvg(h);
    const list = inList(h);
    expect(list.length, 'hay filas sin sitio: la lista no está vacía').toBeGreaterThan(0);
    const all = [...svg, ...list.map((t) => t.replace(': L = ', ': '))];
    expect(all.sort()).toEqual(lengths(t45).map((len, i) => `F${i + 1} continúa: ${len} m`).sort());
    for (const item of list) expect(item).toMatch(/^F\d continúa: L = \S+ m$/);
    const f = continuesFigure(t45, 390);
    f.texts.forEach((t, i) => {
      for (const a of f.arrows) expect(overlaps(t.box, a), `${t.text}: flecha`).toBe(false);
      for (const s of f.segments) expect(segmentHits(t.box, s), `${t.text}: línea`).toBe(false);
      f.texts.forEach((o, j) => j !== i && expect(overlaps(t.box, o.box), `${t.text} con ${o.text}`).toBe(false));
    });
  });

  it('la lista es una lista accesible bajo el dibujo, dentro de la figura', () => {
    const h = html(t45, 390, 500);
    expect(/<\/svg><ul class="wa03-continues-list" aria-label="[^"]+" data-testid="wa03-continues-list">/.test(h)).toBe(true);
    expect(h.indexOf('data-testid="wa03-continues-list"')).toBeGreaterThan(h.indexOf('</svg>'));
    expect(h.indexOf('data-testid="wa03-continues-list"')).toBeLessThan(h.indexOf('</figure>'));
  });

  it('en escritorio no cambia nada: todos los «continúa» tienen sitio y no hay lista, con los bulbos enormes de 1, 3 y 6 filas', () => {
    for (const [, c] of HUGE) for (const w of [1440, 1200, 700, 480]) {
      const h = html(c, w, 700);
      expect(h, `${w}`).not.toContain('wa03-continues-list');
      expect(inSvg(h).length).toBe(c.report.rows.length);
    }
    for (const w of [1440, 1200]) {
      const h = html(t45, w, 700);
      expect(h, `t45 ${w}`).not.toContain('wa03-continues-list');
      expect(inSvg(h).length).toBe(6);
    }
  });

  it('sin «continúa» (el informe del ejemplo publicado) no hay lista', () => {
    for (const c of CASES_03) expect(html(c, 390, 500), c.name).not.toContain('wa03-continues-list');
  });
});
