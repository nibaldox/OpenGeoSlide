// MB-E30.3: a 390 px el texto de las figuras no baja de 10 px. La letra no se escala con el `viewBox`: ninguna figura se encoge
// bajo `LEGIBLE_SCALE` de su ancho de diseño (si el hueco es más estrecho, se desplaza), y el gráfico sísmico se dibuja en los
// px de su contenedor. El e2e (`muros.mjs`, holguras a 390) mide el `font-size` renderizado de cada `<text>` en Chrome.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LEGIBLE_SCALE, legibleMinWidth } from './draw';
import type { PressureDiagramInput, SectionInput } from './geometry';
import { PressureDiagram } from './PressureDiagram';
import { SectionDrawing } from './SectionDrawing';
import { SeismicChart } from './SeismicChart';
import type { SeismicChartInput } from './seismic';
import { SheetPileDiagram } from './SheetPileDiagram';
import type { SheetPileFigureInput } from './sheetPile';

const SECTION: SectionInput = {
  h: 10, embedment: 2, rows: [{ depth: 2.5, inclination: 15, unbonded: 5.74, bond: 9 }, { depth: 6.25, inclination: 15, unbonded: 4.5, bond: 9 }], criticalAngle: 61.5, margin: 2, shaftDiameter: 0.6,
};
const PRESSURE: PressureDiagramInput = { h: 10, z1: 2.5, z2: 6.25, za: 5 / 3, zb: 7.5, pe: 43.6, ps: 3.2, th: [168.5, 172.1], reaction: 36.7 };
const SHEET: SheetPileFigureInput = {
  retainedHeight: 4.5, waterDepth: 1.5, diagram: [[0, 0], [1.5, 7.2], [4.5, 15.4], [5, 0], [7.7, -95.3], [8.5, 330.8]], embedmentAdopted: 4, l3: 0.5, l4: 3.5, l5: 0.8, maxMoment: 131.7, maxMomentDepth: 6.15,
};
const SEISMIC: SeismicChartInput = {
  khLimit: 0.62,
  rows: [
    { kh: 0, status: 'ok', deltaPae: -2.03, deltaPaeHorizontal: -1.87, deltaPaeSeedWhitman: 0 },
    { kh: 0.3, status: 'ok', deltaPae: 40.5, deltaPaeHorizontal: 37.1, deltaPaeSeedWhitman: 23.9 },
    { kh: 0.65, status: 'no_solution', deltaPae: null, deltaPaeHorizontal: null, deltaPaeSeedWhitman: 77.9 },
  ],
};

/** Ancho del `viewBox` y `min-width` en línea del primer `<svg>` del marcado. */
function widths(html: string): { view: number; min: number | null } {
  const svg = /<svg[^>]*>/.exec(html)?.[0] ?? '';
  const view = Number(/viewBox="0 0 ([\d.]+) /.exec(svg)?.[1]);
  const min = /min-width:([\d.]+)px/.exec(svg)?.[1];
  return { view, min: min === undefined ? null : Number(min) };
}

describe('letra de las figuras a 390 px (MB-E30.3)', () => {
  it('la escala mínima deja la letra más chica (11 px) en 10 px o más', () => {
    expect(11 * LEGIBLE_SCALE).toBeGreaterThanOrEqual(10);
    expect(legibleMinWidth(710)).toBe(Math.ceil(710 * LEGIBLE_SCALE));
  });

  const cases: [string, string, number][] = [
    ['diagrama de presiones apilado', renderToStaticMarkup(createElement(PressureDiagram, { input: PRESSURE })), 470],
    ['sección a escala', renderToStaticMarkup(createElement(SectionDrawing, { input: SECTION, maxWidthPx: 330 })), 0],
    ['tablestaca', renderToStaticMarkup(createElement(SheetPileDiagram, { input: SHEET })), 710],
    ['gráfico sísmico en 760 px', renderToStaticMarkup(createElement(SeismicChart, { input: SEISMIC, maxWidthPx: 760 })), 640],
  ];
  for (const [name, html, design] of cases) {
    it(`${name}: no se encoge bajo ${LEGIBLE_SCALE} de su ancho de diseño`, () => {
      const { view, min } = widths(html);
      if (design > 0) expect(view).toBe(design);
      expect(min, 'sin min-width en línea').not.toBeNull();
      expect(min).toBe(legibleMinWidth(view));
    });
  }

  it('el gráfico sísmico se dibuja en los px de su contenedor (escala 1) y no baja de 300', () => {
    for (const [w, expected] of [[330, 330], [640, 640], [900, 640], [280, 300]] as const) {
      const html = renderToStaticMarkup(createElement(SeismicChart, { input: SEISMIC, maxWidthPx: w }));
      expect(widths(html).view).toBe(expected);
    }
  });
});
