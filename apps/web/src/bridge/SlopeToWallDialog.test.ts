import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Material, Point } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import { SlopeToWallDialog } from './SlopeToWallDialog';
import { FROM_WALL_TEXT } from './slopeToWall';

const sand: Material = { id: 'sand', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32 };
const CUT: Point[] = [[0, -10], [0, 6], [20, 6], [20, 0], [40, 0], [40, -10]];
const doc = { format: 'opengeoslide', version: '0.2', meta: { id: 'corte', title: 'Corte de 6 m' }, units: 'SI', materials: [sand], regions: [{ material: 'sand', polygon: CUT }], analysis: { methods: ['bishop'] } } as unknown as ModelDoc;

const render = (fromWall: boolean): string =>
  renderToStaticMarkup(createElement(SlopeToWallDialog, { doc, fromWall, onCancel: () => {}, onCreate: () => true, onGoToField: () => {} }));
const decoded = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

describe('SlopeToWallDialog: la prop fromWall llega al mapeo (MB-E31.9)', () => {
  it('con fromWall, un talud que no trae la región rígida bloquea: «Este talud se creó desde un muro…» y «Crear el muro» deshabilitado', () => {
    const html = render(true);
    expect(decoded(html)).toContain(FROM_WALL_TEXT);
    expect(html).toContain('data-testid="bridge-blocked"');
    expect(decoded(html)).toContain('1 fila bloquea el muro.');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Crear el muro<\/button>|<button[^>]*type="submit"[^>]*disabled=""/);
  });

  it('sin fromWall, el mismo talud no bloquea', () => {
    const html = render(false);
    expect(decoded(html)).not.toContain(FROM_WALL_TEXT);
    expect(html).not.toContain('data-testid="bridge-blocked"');
  });
});
