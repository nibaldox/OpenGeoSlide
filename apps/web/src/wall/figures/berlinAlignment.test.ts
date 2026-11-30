// MB-P2E2 (punto 2): con la maquetación lado a lado, el diagrama de presiones y la sección ponen z = 0 y z = H a la misma altura
// (en px del svg, que arrancan en el mismo borde superior del hueco) y con la misma escala de profundidad.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { anchorLabelWidth, berlinLayout, SECTION_PAD } from './berlinLayout';
import { pxPerMeterAt, section, type PressureDiagramInput, type SectionInput } from './geometry';
import { PressureDiagram } from './PressureDiagram';
import { SectionDrawing } from './SectionDrawing';

const SECTION: SectionInput = {
  h: 10,
  embedment: 2,
  rows: [
    { depth: 2.5, inclination: 15, unbonded: 5.74, bond: 9 },
    { depth: 6.25, inclination: 15, unbonded: 4.5, bond: 9 },
  ],
  criticalAngle: 61.5,
  margin: 2,
  shaftDiameter: 0.6,
};
const PRESSURE: PressureDiagramInput = {
  h: 10, z1: 2.5, z2: 6.25, za: 5 / 3, zb: 7.5, pe: 43.6, ps: 3.2, th: [168.5, 172.1], reaction: 36.7,
};

const g = section(SECTION);
const layoutAt = (stageWidth: number, stageHeight: number) =>
  berlinLayout({ stageWidth, stageHeight, gap: 8, boxWidthM: g.box.x1 - g.box.x0, boxHeightM: g.box.z1 - g.box.z0, labelWidthPx: anchorLabelWidth(g) })!;

/** El atributo numérico `attr` del primer elemento `<line class="…cls…">` del marcado. */
function lineAttr(html: string, cls: string, attr: string): number {
  const tag = new RegExp(`<line[^>]*class="${cls}"[^>]*>`).exec(html)?.[0] ?? '';
  const value = new RegExp(`${attr}="([^"]+)"`).exec(tag)?.[1];
  if (value === undefined) throw new Error(`no hay <line class="${cls}" ${attr}>`);
  return Number(value);
}

describe('diagrama y sección con la misma profundidad (MB-P2E2)', () => {
  for (const [name, stage] of [['1440', [1026, 562]], ['1280', [866, 462]], ['1920', [1506, 742]]] as const) {
    it(`a ${name}: z = 0 y z = H caen a la misma altura y la escala de profundidad es la declarada`, () => {
      const layout = layoutAt(stage[0], stage[1]);
      const pressure = renderToStaticMarkup(
        createElement(PressureDiagram, { input: PRESSURE, align: { widthPx: layout.diagramWidth, pxPerMeter: layout.pxPerMeter, topPx: SECTION_PAD.top } }),
      );
      const drawing = renderToStaticMarkup(createElement(SectionDrawing, { input: SECTION, layout }));
      const z0Pressure = lineAttr(pressure, 'fig-wall', 'y1');
      const zHPressure = lineAttr(pressure, 'fig-wall', 'y2');
      const z0Section = lineAttr(drawing, 'fig-ground', 'y1');
      const zHSection = lineAttr(drawing, 'fig-floor', 'y1');
      expect(Math.abs(z0Pressure - z0Section)).toBeLessThan(0.01);
      expect(Math.abs(zHPressure - zHSection)).toBeLessThan(0.01);
      expect((zHSection - z0Section) / SECTION.h).toBeCloseTo(pxPerMeterAt(layout.denominator), 6);
      expect(pressure).toContain(`width="${layout.diagramWidth}"`);
      expect(drawing).toContain(`width="${layout.sectionWidth}"`);
    });
  }

  it('sin maquetación común (apilado) el diagrama y la sección conservan su dibujo de siempre: 470 × 300 y escala por ancho', () => {
    const pressure = renderToStaticMarkup(createElement(PressureDiagram, { input: PRESSURE }));
    expect(pressure).toContain('viewBox="0 0 470 300"');
    expect(lineAttr(pressure, 'fig-wall', 'y1')).toBe(40);
    expect(lineAttr(pressure, 'fig-wall', 'y2')).toBe(270);
  });
});
