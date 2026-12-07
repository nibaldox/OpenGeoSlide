// AG WEB-agua (F10.10): dibujo de las piezométricas con nombre (con su id como rótulo) y de las marcas de las grillas de presiones.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../types';
import { EditorCanvas, CANVAS_INSTRUCTIONS } from './EditorCanvas';
import { createFakeStore, makeDoc } from './fakeStore';

function docWithNamed(): ModelDoc {
  const doc = makeDoc();
  doc.version = '0.10';
  doc.water = {
    ...doc.water,
    piezometrics: [{ id: 'colgada', line: [[0, 14], [30, 12], [60, 10]] }, { id: 'otra', line: [[0, 3], [60, 3]] }],
    pore_grids: [{ id: 'g1', quantity: 'total_head', points: [[5, 2, 9], [50, 2, 8], [25, 9, 7], [10, 9, 6]], interpolation: 'tin' }, { id: 'g2', quantity: 'pore_pressure', points: [[1, 1, 5], [2, 1, 5], [1, 2, 5]], interpolation: 'tps' }],
  };
  return doc;
}
const render = (doc: ModelDoc, ui: Parameters<typeof createFakeStore>[1] = {}): string => renderToStaticMarkup(createElement(EditorCanvas, { store: createFakeStore(doc, ui) }));

describe('piezométricas con nombre en el lienzo', () => {
  const html = render(docWithNamed());

  it('dibuja cada línea con nombre en su capa, con la misma pluma que la por defecto, y la rotula con su id', () => {
    expect(html).toContain('data-layer="named-piezometrics"');
    expect(html).toContain('data-named-piezometric="colgada"');
    expect(html).toContain('data-named-piezometric="otra"');
    expect(html).toMatch(/data-named-piezometric-label="colgada"[^>]*>colgada</);
    const layer = html.slice(html.indexOf('data-layer="named-piezometrics"'), html.indexOf('data-layer="pore-grids"'));
    expect(layer).toContain('var(--canvas-piezo)');
    expect(layer).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  });

  it('la línea por defecto se dibuja como antes', () => {
    expect(html).toContain('<g data-layer="piezometric">');
  });

  it('cada punto es un tirador con nombre accesible estable', () => {
    expect((html.match(/data-handle="named_piezo_point"/g) ?? []).length).toBe(5);
    expect(html).toContain('aria-label="Piezométrica «colgada», punto 2: x 30,0 m, y 12,0 m"');
    expect(html).toContain('data-handle-key="np-colgada-1"');
  });

  it('el punto seleccionado queda pulsado', () => {
    const sel = render(docWithNamed(), { selection: { kind: 'named_piezo_point', id: 'otra', index: 0 } });
    expect(sel).toContain('aria-label="Piezométrica «otra», punto 1: x 0,0 m, y 3,0 m" aria-pressed="true"');
  });

  it('sin líneas con nombre no hay capa', () => {
    expect(render(makeDoc())).not.toContain('named-piezometrics');
  });

  it('las instrucciones del lienzo mencionan las piezométricas con nombre', () => {
    expect(CANVAS_INSTRUCTIONS).toContain('piezométricas con nombre');
  });
});

describe('marcas de las grillas de presiones', () => {
  const html = render(docWithNamed());
  it('una marca por punto, agrupadas por grilla, sin interferir con el puntero y ocultas a los lectores', () => {
    expect(html).toContain('data-layer="pore-grids" aria-hidden="true" pointer-events="none"');
    expect(html).toContain('data-pore-grid="g1" data-pore-grid-points="4"');
    expect(html).toContain('data-pore-grid="g2" data-pore-grid-points="3"');
    expect((html.match(/data-pore-grid-mark=/g) ?? []).length).toBe(7);
  });
  it('rotula la grilla con su id y su cantidad en el título', () => {
    expect(html).toMatch(/data-pore-grid-label="g1"[^>]*>g1</);
    expect(html).toContain('Grilla g1: 4 puntos, altura total');
  });
  it('la grilla seleccionada se resalta', () => {
    const sel = render(docWithNamed(), { selection: { kind: 'pore_grid', id: 'g2' } });
    expect((sel.match(/data-pore-grid-selected/g) ?? []).length).toBe(1);
    expect(sel).toMatch(/data-pore-grid="g2"[^>]*data-pore-grid-selected/);
  });
  it('solo usa tokens de color del lienzo', () => {
    const layer = html.slice(html.indexOf('data-layer="pore-grids"'), html.indexOf('data-layer="handles"'));
    expect(layer).toContain('var(--canvas-piezo)');
    expect(layer).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  });
  it('sin grillas no hay capa', () => {
    expect(render(makeDoc())).not.toContain('pore-grids');
  });
});
