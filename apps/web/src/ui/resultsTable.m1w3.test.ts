// M1 W3 (B-02, RM1-B-02): la celda del método dice «Lazo de σ′n» con una ley del lazo nuevo y «Hoek-Brown» en los demás casos.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AnalysisReport, MethodReport, SliceStrength } from '../engine/types';
import { passesText, ResultsTable } from './ResultsTable';

const poly = (n: number) => ({ points: Array.from({ length: n }, (_, i): [number, number] => [i * 5, 10 - i]) });
const rep = (o: Partial<MethodReport>): MethodReport =>
  ({
    method: 'spencer',
    fos: 1.384,
    status: 'converged',
    iterations: 6,
    lambda: 0.25,
    surface: poly(9),
    slices: [],
    search: null,
    warnings: [],
    ...o,
  }) as MethodReport;

const render = (report: AnalysisReport): string =>
  renderToStaticMarkup(createElement(ResultsTable, { report, elapsedMs: 12.5, shownMethod: 'spencer', onShowMethod: () => undefined, lengthUnit: 'm' }));

const slice = (law: SliceStrength['law']): SliceStrength => ({ index: 0, law, normal_stress: 120 }) as SliceStrength;

describe('B-02: la celda del método rotula las pasadas según las leyes del lazo', () => {
  it('con Hoek-Brown solo dice «Hoek-Brown» (singular y plural), como hoy', () => {
    expect(passesText(11, [slice('hoek_brown')])).toBe('Hoek-Brown: 11 pasadas');
    expect(passesText(1, [slice('hoek_brown')])).toBe('Hoek-Brown: 1 pasada');
    expect(passesText(3, [])).toBe('Hoek-Brown: 3 pasadas');
  });

  it('con Barton-Bandis, curva τ–σ′n o junta en alguna dovela dice «Lazo de σ′n»', () => {
    for (const law of ['barton_bandis', 'shear_normal', 'joint'] as const) {
      expect(passesText(7, [slice('hoek_brown'), slice(law)]), law).toBe('Lazo de σ′n: 7 pasadas');
      expect(passesText(1, [slice(law)]), law).toBe('Lazo de σ′n: 1 pasada');
    }
  });

  it('una ley que no entra al lazo nuevo (SHANSEP, moduladora) no cambia el rótulo', () => {
    expect(passesText(4, [slice('shansep'), slice('anisotropy'), slice('hoek_brown')])).toBe('Hoek-Brown: 4 pasadas');
  });

  it('en la tabla: el rótulo nuevo sale en la celda del método', () => {
    const html = render({
      engine: 'ogs-core 0.7.0',
      results: [rep({ method: 'bishop', lambda: null, surface: { xc: 10, yc: 20, r: 15 }, strength: { passes: 5, slices: [slice('barton_bandis')] } })],
    });
    expect(html).toContain('Lazo de σ′n: 5 pasadas');
    expect(html).not.toContain('Hoek-Brown: 5 pasadas');
  });
});
