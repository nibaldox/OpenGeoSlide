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

describe('SlopeToWallDialog: resistencia residual y modificadores (MB-E33.2)', () => {
  const residualDoc = {
    ...doc,
    version: '0.8',
    materials: [{ ...sand, residual: { cohesion: 0, friction_angle: 12 }, anisotropy: [[-90, 0.5], [90, 0.5]] }],
    analysis: { methods: ['bishop'], strength_state: 'residual' },
  } as unknown as ModelDoc;
  const html = renderToStaticMarkup(createElement(SlopeToWallDialog, { doc: residualDoc, fromWall: false, onCancel: () => {}, onCreate: () => true, onGoToField: () => {} }));

  it('la tabla dice que se copió la residual, cuál era la de pico y qué modificador no se traslada', () => {
    const text = decoded(html);
    expect(text).toContain('se copió la resistencia residual (la del análisis del talud); la de pico es φ′ = 32,0°, c′ = 0,0 kPa: elija en el muro cuál corresponde al diseño');
    expect(text).toContain('Se convierte');
    expect(text).toContain('Anisotropía de la resistencia del suelo retenido «Arena»');
    expect(text).toContain('No se traslada');
  });

  it('con solo residual y anisotropía no hay bloqueo: «Crear el muro» queda habilitado', () => {
    expect(html).not.toContain('data-testid="bridge-blocked"');
  });
});
