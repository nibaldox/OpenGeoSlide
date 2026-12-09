// T2 · figuras del Lienzo de la 0.3 (E9 E-5), pintadas a HTML estático (sin jsdom, como las demás pruebas de vistas): el perfil con sus bulbos coloreados por estrato y las presiones
// apiladas con patrón además de color. Las posiciones salen de `profile03`, `pressure03` y `layout03` (ya probados); aquí se comprueba lo que se pinta.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CASES_03, caseNamed, type Case03 } from './fixtures.testutil';
import { layout03, PAD } from './layout03';
import { hatchOf, stratumPaint } from './palette03';
import { ProfileDrawing03, ProfileLegend03, profileLabel } from './ProfileDrawing03';
import { docOf, profileGeometry } from './profile03';
import { PressureStack03 } from './PressureStack03';
import { stackedPressure } from './pressure03';

const STAGE = { w: 1100, h: 640 };
const NARROW = { w: 366, h: 480 };

const profileHtml = (c: Case03, stage = STAGE) => {
  const geometry = profileGeometry(c.report, docOf(c.text));
  const layout = layout03({ stageWidth: stage.w, stageHeight: stage.h, box: geometry.box });
  return { html: renderToStaticMarkup(createElement(ProfileDrawing03, { geometry, report: c.report, layout })), geometry, layout };
};
const pressureHtml = (c: Case03, stage = STAGE) => {
  const geometry = profileGeometry(c.report, docOf(c.text));
  const layout = layout03({ stageWidth: stage.w, stageHeight: stage.h, box: geometry.box });
  return { html: renderToStaticMarkup(createElement(PressureStack03, { report: c.report, layout })), layout };
};
const textOf = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const attr = (tag: string, name: string): string | null => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const tags = (html: string, re: RegExp): string[] => html.match(re) ?? [];

describe.each(CASES_03.map((c) => [c.name, c] as const))('perfil de %s', (_name, c) => {
  const { html, geometry, layout } = profileHtml(c);

  it('es una figura con nombre accesible que dice filas y estratos', () => {
    const svg = tags(html, /<svg [^>]*>/)[0]!;
    expect(attr(svg, 'role')).toBe('img');
    expect(attr(svg, 'aria-label')).toBe(profileLabel(c.report, geometry));
    expect(attr(svg, 'aria-label')).toContain(`${c.report.rows.length} ${c.report.rows.length === 1 ? 'fila' : 'filas'}`);
    expect(Number(attr(svg, 'width'))).toBeCloseTo(layout.profile.width, 0);
    expect(Number(attr(svg, 'height'))).toBeCloseTo(layout.profile.height, 0);
  });

  it('cada segmento del bulbo es una línea con el color de su estrato, y los de un mismo estrato comparten el color', () => {
    const lines = tags(html, /<line [^>]*data-testid="wa03-bulb"[^>]*>/g);
    expect(lines.length).toBe(c.report.rows.reduce((n, r) => n + r.bulb.segments.length, 0));
    const byStratum = new Map<string, Set<string>>();
    for (const line of lines) {
      const idx = attr(line, 'data-stratum')!;
      const stroke = /stroke:([^;"]+(?:\([^)]*\))?[^;"]*)/.exec(attr(line, 'style') ?? '')?.[1];
      expect(stroke, line).toBe(stratumPaint(Number(idx)).solid);
      byStratum.set(idx, (byStratum.get(idx) ?? new Set()).add(stroke!));
    }
    for (const colors of byStratum.values()) expect(colors.size).toBe(1);
    const used = new Set(c.report.rows.flatMap((r) => r.bulb.segments.map((s) => String(s.index))));
    expect(new Set(byStratum.keys())).toEqual(used);
  });

  it('una banda por estrato del documento, con su tinte, y un rayado desde el noveno', () => {
    const bands = tags(html, /<rect [^>]*data-testid="wa03-band"[^>]*>/g);
    const strata = c.doc.ground.strata.length;
    expect(new Set(bands.map((b) => attr(b, 'data-stratum'))).size).toBe(strata);
    for (const b of bands) {
      const idx = Number(attr(b, 'data-stratum'));
      expect(attr(b, 'style')).toContain(stratumPaint(idx).tint);
    }
    const hatched = tags(html, /<rect [^>]*data-hatch="[12]"[^>]*>/g);
    expect(new Set(hatched.map((h) => attr(h, 'data-stratum')))).toEqual(new Set(Array.from({ length: Math.max(0, strata - 8) }, (_, i) => String(8 + i))));
    expect(hatchOf(8)).toBe(1);
  });

  it('el muro, el terreno, el plano crítico, y la napa solo si el documento la trae', () => {
    expect(html).toContain('data-testid="wa03-wall"');
    expect(html).toContain('class="fig-ground"');
    expect(html).toContain('class="fig-plane"');
    expect(html.includes('data-testid="wa03-water-table"')).toBe(c.doc.ground.water !== 'none');
    expect(html.includes('data-testid="wa03-water-excavation"')).toBe(c.doc.ground.water !== 'none');
  });

  it('un rótulo por fila, en orden, separados verticalmente (completos o solo el número según el ancho)', () => {
    const labels = tags(html, /<text [^>]*data-testid="wa03-row-label"[^>]*>/g);
    expect(labels.length).toBe(c.report.rows.length);
    const ys = labels.map((l) => Number(attr(l, 'y')));
    for (let i = 1; i < ys.length; i += 1) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(layout.labelMode === 'full' ? 30 : 14);
    for (const l of labels) {
      expect(Number(attr(l, 'x'))).toBeGreaterThan(layout.profile.width - layout.labelColumn - PAD.right - 1);
      expect(Number(attr(l, 'x'))).toBeLessThan(layout.profile.width);
    }
  });

  it('todos los textos quedan dentro del svg y no hay «_» a la vista', () => {
    for (const t of tags(html, /<text [^>]*>/g)) {
      const x = Number(attr(t, 'x'));
      const y = Number(attr(t, 'y'));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(layout.profile.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(layout.profile.height);
    }
    expect(textOf(html)).not.toMatch(/_/);
  });
});

describe('perfil con muchos estratos en un hueco bajo', () => {
  it('los nueve números de estrato y los rótulos de las filas quedan dentro del svg, separados', () => {
    const c = caseNamed('nueve_estratos_por_estrato');
    const geometry = profileGeometry(c.report, docOf(c.text));
    const layout = layout03({ stageWidth: 1100, stageHeight: 230, box: geometry.box, bands: geometry.bands.length, rows: geometry.rows.length });
    const html = renderToStaticMarkup(createElement(ProfileDrawing03, { geometry, report: c.report, layout }));
    const numbers = tags(html, /<text [^>]*data-testid="wa03-stratum-number"[^>]*>/g).map((t) => Number(attr(t, 'y')));
    expect(numbers.length).toBe(9);
    for (let i = 1; i < numbers.length; i += 1) expect(numbers[i]! - numbers[i - 1]!).toBeGreaterThanOrEqual(16 - 1e-9);
    for (const t of tags(html, /<text [^>]*>/g)) {
      expect(Number(attr(t, 'y'))).toBeGreaterThan(0);
      expect(Number(attr(t, 'y'))).toBeLessThan(layout.profile.height - 4);
    }
    const labelYs = tags(html, /<text [^>]*data-testid="wa03-row-label"[^>]*>/g).map((t) => Number(attr(t, 'y')));
    expect(Math.max(...labelYs) + 16 + 3).toBeLessThanOrEqual(layout.profile.height - PAD.bottom + 4);
  });
});

describe('leyenda del perfil', () => {
  const legend = (c: Case03): string => renderToStaticMarkup(createElement(ProfileLegend03, { geometry: profileGeometry(c.report, docOf(c.text)) }));
  it('una entrada por estrato, con su número y su nombre, y el rayado del noveno en adelante', () => {
    const html = legend(caseNamed('nueve_estratos_por_estrato'));
    expect(tags(html, /<rect [^>]*data-testid="wa03-swatch"[^>]*>/g).length).toBe(9);
    expect(textOf(html)).toContain('1 · capa 1');
    expect(textOf(html)).toContain('9 · capa 9');
    expect(tags(html, /<pattern /g).length).toBe(1);
  });
  it('«Fila no factible (×)» solo si alguna fila no lo es; la napa solo si el documento la trae', () => {
    expect(textOf(legend(caseNamed('fila_no_factible')))).toContain('Fila no factible (×)');
    expect(textOf(legend(caseNamed('tres_filas_napa_basal')))).not.toContain('no factible');
    expect(textOf(legend(caseNamed('tres_filas_napa_basal')))).toContain('Napa: w = 5,00 m, e = 8,00 m');
    expect(textOf(legend(caseNamed('fhwa_ejemplo_1')))).not.toContain('Napa');
  });
});

describe('perfil: casos concretos', () => {
  it('en ancho de teléfono los rótulos son solo el número de la fila', () => {
    const { html } = profileHtml(caseNamed('tres_filas_napa_basal'), NARROW);
    const labels = tags(html, /<text [^>]*data-testid="wa03-row-label"[^>]*>[^]*?<\/text>/g).map((l) => textOf(l).trim());
    expect(labels).toEqual(['1', '2', '3']);
  });
  it('en ancho de escritorio, completos: fila, z, θ, tramo libre y bulbo', () => {
    const { html } = profileHtml(caseNamed('tres_filas_napa_basal'));
    const first = tags(html, /<text [^>]*data-testid="wa03-row-label"[^>]*>[^]*?<\/text>/g)[0]!;
    expect(textOf(first)).toContain('F1');
    expect(textOf(first)).toContain('z 2,00 m');
    expect(textOf(first)).toContain('θ 15,0°');
    expect(textOf(first)).toContain('Lf 6,66 m');
    expect(textOf(first)).toContain('Lb 6,00 m');
  });
  it('una fila no factible se marca (×) y su tramo libre lleva el estado', () => {
    const { html } = profileHtml(caseNamed('fila_no_factible'));
    const labels = tags(html, /<text [^>]*data-testid="wa03-row-label"[^>]*>[^]*?<\/text>/g).map((l) => textOf(l));
    expect(labels[0]).toContain('×');
    expect(labels[1]).not.toContain('×');
    expect(labels[2]).toContain('×');
    expect(tags(html, /<line [^>]*data-feasible="false"[^>]*>/g).length).toBe(2);
  });
  it('las marcas de la napa: z_w y z_e con su profundidad en el rótulo accesible', () => {
    const c = caseNamed('tres_filas_napa_basal');
    const { html, geometry } = profileHtml(c);
    expect(profileLabel(c.report, geometry)).toContain('napa a 5,00 m');
    expect(profileLabel(c.report, geometry)).toContain('2 estratos');
    expect(html).toContain('data-testid="wa03-water-table"');
  });
});

describe.each(CASES_03.map((c) => [c.name, c] as const))('presiones apiladas de %s', (_name, c) => {
  const { html, layout } = pressureHtml(c);
  const stack = stackedPressure(c.report.pressure);

  it('es una figura con nombre accesible y la altura del perfil', () => {
    const svg = tags(html, /<svg [^>]*>/)[0]!;
    expect(attr(svg, 'role')).toBe('img');
    expect(attr(svg, 'aria-label')).toContain('Presiones apiladas');
    expect(Number(attr(svg, 'height'))).toBeCloseTo(layout.pressure.height, 0);
    expect(layout.pressure.height).toBeGreaterThan(layout.profile.height);
  });

  it('una capa por componente no vacía, con su patrón (no solo color), y las tres juntas son el total', () => {
    const layers = tags(html, /<polygon [^>]*data-layer="[a-z]+"[^>]*>/g);
    const ids = stack.layers.filter((l) => !l.empty).map((l) => l.id);
    expect(layers.map((l) => attr(l, 'data-layer'))).toEqual(ids);
    for (const l of layers) {
      expect(attr(l, 'fill')).toMatch(/^url\(#[^)]+-(earth|surcharge|water)\)$/);
      expect(attr(l, 'class')).toMatch(/wa03-layer/);
    }
    expect(html).toContain('<pattern');
    expect(tags(html, /<pattern /g).length).toBe(ids.length);
    const total = tags(html, /<polyline [^>]*class="fig-total"[^>]*>/g)[0]!;
    expect(attr(total, 'points')!.trim().split(/\s+/).length).toBe(stack.total.length);
  });

  it('sin «_» a la vista y con el p máx rotulado', () => {
    expect(textOf(html)).not.toMatch(/_/);
    expect(textOf(html)).toContain(`p máx = ${stack.pMax.toFixed(1).replace('.', ',')} kPa`);
  });
});

describe('presiones: el agua', () => {
  it('con agua sobre el sello hay capa de agua; sin ella no', () => {
    expect(pressureHtml(caseNamed('tres_filas_napa_basal')).html).toContain('data-layer="water"');
    expect(pressureHtml(caseNamed('fhwa_ejemplo_1')).html).not.toContain('data-layer="water"');
  });
});
