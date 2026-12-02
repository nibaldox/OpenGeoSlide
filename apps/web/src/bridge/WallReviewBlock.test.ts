// El bloque «Revisión del muro» (MB-E27.4, MB-E31): SSR; el flujo en el navegador, en `docs/mb/e2e/estabilidad_global.mjs`.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AnalysisReport, Circle, MethodReport, Point } from '../engine/types';
import { WallReviewBlock } from './WallReview';
import { reviewText, reviewWall, type ReviewContext } from './wallReview';
import { RIGID_NAME, type WallOrigin } from './wallToSlope';

const strip = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const ORIGIN: WallOrigin = { regions: '[]', rigid: [strip(-0.6, -2, 0, 10)], foot: [0, -2], anchors: [], seismic: { kh: 0.15, kv: -0.05 }, representation: 'La franja rígida llega hasta el fondo.' };
const ctx = (over: Partial<ReviewContext> = {}): ReviewContext => ({ materials: [{ id: 's' }, { id: 'muro-rigido', name: RIGID_NAME }], current: true, changed: false, ...over });
const circle: Circle = { xc: 3, yc: 11.5, r: 14 };
const result = (material: number): MethodReport => ({ method: 'bishop', status: 'converged', fos: 2, lambda: null, iterations: 3, surface: circle, slices: [{ x_left: -10, x_right: 10, material } as never], search: null, warnings: [] });
const report = (material: number): AnalysisReport => ({ engine: 't', results: [result(material)] });
const render = (r: AnalysisReport, c: Partial<ReviewContext> = {}, onSearchNonCircular?: () => void): string => {
  const review = reviewWall(ORIGIN, r, ctx(c))!;
  return renderToStaticMarkup(createElement(WallReviewBlock, { review, text: reviewText(review, ORIGIN, r, 'Estabilidad global de «Craig»'), onSearchNonCircular }));
};
const visible = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('WallReviewBlock', () => {
  it('sin bloqueo: dónde pasa, el k_h con subíndice real, la representación, las notas, el botón y la validación', () => {
    const html = render(report(0), {}, () => undefined);
    expect(html).toContain('data-status="under"');
    expect(visible(html)).toMatch(/La superficie crítica pasa bajo el pie del muro \(a \d,\d\d m\)\./);
    expect(html).toContain('k<sub>h</sub>');
    expect(html).toContain('k<sub>v</sub>');
    expect(visible(html)).toContain('La franja rígida llega hasta el fondo.');
    expect(visible(html)).toContain('El FS mínimo exigible lo fija la norma o el criterio del proyecto');
    expect(visible(html)).toContain('La búsqueda es circular.');
    expect(html).toContain('data-testid="wall-review-noncircular"');
    expect(visible(html)).toContain('Buscar también superficies no circulares');
    expect(html).toContain('data-testid="wall-review-validation"');
    expect(visible(html)).not.toContain('_');
    expect(html).not.toContain('Bloquea');
  });

  it('bloquea: «Bloquea» en rojo con el texto del contrato y los métodos que cruzan', () => {
    const html = render(report(1));
    expect(html).toContain('data-status="blocked"');
    expect(html).toMatch(/<span class="gs-chip" data-tone="nok">\s*Bloquea\s*<\/span>/);
    expect(visible(html)).toContain('La superficie crítica cruza el muro: este FS no es el de estabilidad global.');
    expect(visible(html)).toContain('Cruzan el muro: Bishop simplificado.');
  });

  it('desactualizado: solo «Resultados desactualizados: pulse «Calcular»», sin distancia ni validación ni botón', () => {
    const html = render(report(0), { current: false }, () => undefined);
    expect(html).toContain('data-status="stale"');
    expect(visible(html)).toBe('Revisión del muro Resultados desactualizados: pulse «Calcular»');
    expect(html).not.toContain('wall-review-validation');
    expect(html).not.toContain('wall-review-noncircular');
  });

  it('descartado: solo «El talud cambió», aunque además esté desactualizado', () => {
    for (const c of [{ changed: true }, { changed: true, current: false }]) {
      const html = render(report(0), c, () => undefined);
      expect(html).toContain('data-status="changed"');
      expect(visible(html)).toBe('Revisión del muro El talud cambió: la revisión del muro ya no aplica.');
    }
  });

  it('MB-E32.3: con un mínimo no circular, el bloque trae la frase de los avisos del motor y la línea fija', () => {
    const nc: MethodReport = {
      ...result(0),
      method: 'spencer',
      fos: 1.1,
      surface: { points: [[-10, 8], [-1, -2.5], [1, -2.5], [10, 6]] },
      warnings: ['negative_lambda'],
      search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 9, seed_fos: 2, polyline_fos: 1.1 } },
    };
    const text = visible(render({ engine: 't', results: [nc] }));
    expect(text).toContain('FS mínimo de las dos búsquedas: 1,100 (Spencer, superficie no circular).');
    expect(text).toContain('El motor marcó esta búsqueda con avisos (ver Diagnósticos)');
    expect(text).toContain('Búsqueda no circular: el FS es sensible a la discretización; repita con otro número de dovelas antes de usarlo.');
    expect(text).not.toContain('_');
  });

  it('el botón solo aparece si el editor lo ofrece', () => {
    expect(render(report(0))).not.toContain('wall-review-noncircular');
  });
});
