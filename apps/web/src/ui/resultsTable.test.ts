import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AnalysisReport, MethodReport } from '../engine/types';
import { FS_INVALID_CROSSING_TEXT, formatNumber, METHOD_LABELS, ResultsTable } from './ResultsTable';

function methodReport(overrides: Partial<MethodReport>): MethodReport {
  return {
    method: 'bishop',
    fos: 1.25,
    status: 'converged',
    iterations: 4,
    lambda: null,
    surface: { xc: 120, yc: 90, r: 80 },
    slices: [],
    search: null,
    warnings: [],
    ...overrides,
  };
}

function render(report: AnalysisReport): string {
  return renderToStaticMarkup(
    createElement(ResultsTable, { report, elapsedMs: 3, shownMethod: null, onShowMethod: () => {} }),
  );
}

describe('R9-12c: centro y radio de la superficie, con unidad', () => {
  const report: AnalysisReport = { engine: 'ogs-core 0.1.0', results: [methodReport({ surface: { xc: 49.579, yc: 34.823, r: 36.117 } })] };
  it('con `lengthUnit` muestra (xc; yc) y r con la unidad del modelo', () => {
    const si = renderToStaticMarkup(createElement(ResultsTable, { report, elapsedMs: 3, shownMethod: null, onShowMethod: () => {}, lengthUnit: 'm' }));
    expect(si).toContain('Centro (xc; yc) (m)');
    expect(si).toContain('Radio (m)');
    expect(si).toContain('49,58; 34,82');
    expect(si).toContain('36,12');
    const ft = renderToStaticMarkup(createElement(ResultsTable, { report, elapsedMs: 3, shownMethod: null, onShowMethod: () => {}, lengthUnit: 'ft' }));
    expect(ft).toContain('Centro (xc; yc) (ft)');
    expect(ft).toContain('Radio (ft)');
    expect(ft).toContain('colSpan="9"');
  });
  it('sin `lengthUnit` no inventa una unidad: omite las columnas', () => {
    expect(render(report)).not.toContain('Centro (xc');
  });
});

describe('ResultsTable', () => {
  it('muestra "—" en la columna FS cuando fos es null', () => {
    const html = render({
      engine: 'ogs-core 0.1.0',
      results: [methodReport({ fos: null, status: 'invalid', warnings: ['no_driving'] })],
    });
    expect(formatNumber(null)).toBe('—');
    expect(html).toContain('<td class="num">—</td>');
    expect(html).toContain('No válida');
  });

  it('muestra "—" en la columna FS cuando el método no convergió, aunque el motor dé un número (R4-06)', () => {
    const html = render({
      engine: 'ogs-core 0.1.0',
      results: [methodReport({ fos: 250.187978, status: 'not_converged', warnings: ['max_iterations'] })],
    });
    expect(html).toContain('<td class="num">—</td>');
    expect(html).not.toContain('250');
  });

  it('muestra negative_effective_normal como nota y air_gap_thrust como aviso', () => {
    const html = render({
      engine: 'ogs-core 0.1.0',
      results: [methodReport({ warnings: ['negative_effective_normal', 'air_gap_thrust'] })],
    });
    expect(html).toContain('class="notes"');
    expect(html).toContain('Normal efectiva negativa en algunas dovelas');
    expect(html).toContain('class="warnings"');
    // air_gap_thrust es de severidad «aviso» (water_above_ground pasó a nota en F3G: el agua embalsada se calcula).
    expect(html).toContain('La superficie transmite empuje a través de un tramo sin suelo');
    // La nota no se presenta como aviso.
    const avisosBlock = html.slice(html.indexOf('class="warnings"'));
    expect(avisosBlock).not.toContain('Normal efectiva negativa');
  });

  it('no muestra listas de avisos cuando no hay avisos', () => {
    const html = render({ engine: 'ogs-core 0.1.0', results: [methodReport({})] });
    expect(html).not.toContain('class="notes"');
    expect(html).not.toContain('class="warnings"');
  });

  it('asocia cada aviso al método que lo emitió (R2-09)', () => {
    const html = render({
      engine: 'ogs-core 0.1.0',
      results: [
        // air_gap_thrust: aviso (water_above_ground ya es una nota de agua embalsada, F3G).
        methodReport({ method: 'bishop', warnings: ['air_gap_thrust'] }),
        methodReport({ method: 'spencer', warnings: ['negative_effective_normal_major'] }),
      ],
    });
    const items = html.split('<li>').slice(1);
    const water = items.find((item) => item.includes('La superficie transmite empuje'));
    const major = items.find((item) => item.includes('Normal efectiva negativa en una parte importante'));
    expect(water).toBeDefined();
    expect(water).toContain(METHOD_LABELS.bishop);
    expect(water).not.toContain(METHOD_LABELS.spencer);
    expect(major).toBeDefined();
    expect(major).toContain(METHOD_LABELS.spencer);
    expect(major).not.toContain(METHOD_LABELS.bishop);
  });

  it('un mismo código emitido por los dos métodos aparece dos veces, cada una con su método', () => {
    const html = render({
      engine: 'ogs-core 0.1.0',
      results: [
        methodReport({ method: 'bishop', warnings: ['air_gap_thrust'] }),
        methodReport({ method: 'spencer', warnings: ['air_gap_thrust'] }),
      ],
    });
    const items = html.split('<li>').filter((item) => item.includes('La superficie transmite empuje'));
    expect(items).toHaveLength(2);
    expect(items[0]).toContain(METHOD_LABELS.bishop);
    expect(items[1]).toContain(METHOD_LABELS.spencer);
  });

  it('R7-01: λ solo se muestra si el método convergió', () => {
    const notConverged = render({
      engine: 'ogs-core 0.1.0',
      results: [methodReport({ method: 'spencer', fos: 9.9, status: 'not_converged', lambda: 0.4321 })],
    });
    expect(notConverged).not.toContain('0,432');
    const converged = render({
      engine: 'ogs-core 0.1.0',
      results: [methodReport({ method: 'spencer', status: 'converged', lambda: 0.4321 })],
    });
    expect(converged).toContain('0,432');
  });

  it('R7-21: los estados usan los mismos términos que el informe PDF', () => {
    const html = render({
      engine: 'ogs-core 0.1.0',
      results: [
        methodReport({ method: 'bishop', status: 'converged' }),
        methodReport({ method: 'spencer', status: 'not_converged', fos: null }),
      ],
    });
    expect(html).toContain('>Convergió<');
    expect(html).toContain('>No convergió<');
    expect(html).not.toContain('Convergido');
  });

  it('R7-21: el tiempo total aparece una sola vez, no en cada método', () => {
    const html = renderToStaticMarkup(
      createElement(ResultsTable, {
        report: { engine: 'ogs-core 0.1.0', results: [methodReport({ method: 'bishop' }), methodReport({ method: 'spencer' })] },
        elapsedMs: 1234.5,
        shownMethod: null,
        onShowMethod: () => {},
      }),
    );
    expect(html.match(/1\.234,5|1234,5/g)).toHaveLength(1);
    expect(html).toContain('Tiempo total del análisis');
    expect(html).not.toContain('<th scope="col">Tiempo (ms)</th>');
  });

  it('UX-14: la tabla tiene <caption> con nombre accesible', () => {
    const html = render({ engine: 'ogs-core 0.1.0', results: [methodReport({})] });
    expect(html).toMatch(/<table[^>]*><caption[^>]*>Resultados del análisis por método<\/caption>/);
  });
});

describe('MB-E32.1 (R-2-06): «FS no válido (cruza el muro)» en cada método que cruza', () => {
  const report: AnalysisReport = {
    engine: 'ogs-core 0.1.0',
    results: [
      methodReport({ method: 'bishop', fos: 7.876 }),
      methodReport({ method: 'spencer', fos: 7.938 }),
      methodReport({ method: 'morgenstern_price', fos: 7.831 }),
    ],
  };
  const withInvalid = (invalidMethods: readonly ('bishop' | 'spencer' | 'morgenstern_price')[]): string =>
    renderToStaticMarkup(createElement(ResultsTable, { report, elapsedMs: 3, shownMethod: null, onShowMethod: () => {}, invalidMethods }));
  const visible = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  it('el texto es «FS no válido (cruza el muro)»', () => {
    expect(FS_INVALID_CROSSING_TEXT).toBe('FS no válido (cruza el muro)');
  });

  it('cada método que cruza lleva el rótulo, y el valor crudo solo como diagnóstico rotulado', () => {
    const html = withInvalid(['bishop', 'spencer', 'morgenstern_price']);
    expect(html.match(/FS no válido \(cruza el muro\)/g)).toHaveLength(3);
    expect(visible(html)).toContain('Valor crudo (solo diagnóstico): 7,876');
    expect(visible(html)).toContain('Valor crudo (solo diagnóstico): 7,938');
    expect(visible(html)).toContain('Valor crudo (solo diagnóstico): 7,831');
    // La cifra suelta, sin rótulo, no queda en una celda de FS.
    expect(html).not.toMatch(/<td class="num">7,\d{3}<\/td>/);
  });

  it('solo los métodos que cruzan: los demás dejan su FS como siempre', () => {
    const html = withInvalid(['spencer']);
    expect(html.match(/FS no válido \(cruza el muro\)/g)).toHaveLength(1);
    expect(html).toContain('<td class="num">7,876</td>');
    expect(html).toContain('<td class="num">7,831</td>');
    expect(visible(html)).toContain('Valor crudo (solo diagnóstico): 7,938');
  });

  it('sin `invalidMethods` la tabla es la de siempre', () => {
    const html = renderToStaticMarkup(createElement(ResultsTable, { report, elapsedMs: 3, shownMethod: null, onShowMethod: () => {} }));
    expect(html).not.toContain('FS no válido');
    expect(html).toContain('<td class="num">7,876</td>');
  });
});
