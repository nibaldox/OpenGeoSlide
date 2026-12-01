import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BridgeTable } from './BridgeTable';
import type { BridgeRow } from './rows';
import { symbolNodes } from './symbols';

const rows: BridgeRow[] = [
  { id: 'a', datum: 'γ del suelo', slope: '18,0 kN/m³', wall: 'γ = 18,0 kN/m³', status: 'copy', note: null, goTo: null },
  { id: 'b', datum: 'k_v', slope: '0,050', wall: '−0,050', status: 'convert', note: 'k_v del muro = −k_v del talud', goTo: null },
  { id: 'c', datum: 'Agua', slope: 'línea', wall: '', status: 'block', note: 'no', goTo: '/water' },
];

const html = (order?: 'slope-first' | 'wall-first', symbols?: boolean): string =>
  renderToStaticMarkup(createElement(BridgeTable, { rows, ariaLabel: 'Mapeo', onGoToField: () => undefined, order, symbols }));

const heads = (markup: string): string[] => [...markup.matchAll(/<th scope="col" role="columnheader">([^<]*)<\/th>/g)].map((m) => m[1]!);

describe('BridgeTable', () => {
  it('por omisión las columnas son Dato, En el talud, En el muro, Estado (el puente talud → muro no cambia)', () => {
    expect(heads(html())).toEqual(['Dato', 'En el talud', 'En el muro', 'Estado']);
    expect(html()).toContain('data-label="En el talud">18,0 kN/m³</td>');
    expect(html()).toContain('data-label="En el muro">γ = 18,0 kN/m³</td>');
  });

  it('hacia el talud las dos columnas centrales se invierten y cada valor sigue en su columna', () => {
    const m = html('wall-first');
    expect(heads(m)).toEqual(['Dato', 'En el muro', 'En el talud', 'Estado']);
    expect(m).toContain('data-label="En el muro">γ = 18,0 kN/m³</td>');
    expect(m).toContain('data-label="En el talud">18,0 kN/m³</td>');
  });

  it('un valor vacío del lado de la derecha se ve como «—» y «Ir al campo» solo sale en las filas que bloquean', () => {
    const m = html();
    expect(m).toContain('data-label="En el muro">—</td>');
    expect(m.match(/Ir al campo/g)).toHaveLength(2); // el aria-label y el texto del botón de la fila «c»
    expect(m).toContain('aria-label="Ir al campo: Agua"');
  });

  it('sin `symbols` el texto va tal cual; con `symbols` lleva subíndices reales', () => {
    expect(html()).toContain('>k_v<');
    const m = html(undefined, true);
    expect(m).not.toContain('k_v');
    expect(m).toContain('k<sub>v</sub>');
    expect(m).toContain('−k<sub>v</sub> del talud');
  });
});

describe('symbolNodes', () => {
  const text = (text: string): string => renderToStaticMarkup(createElement('p', null, ...symbolNodes(text)));

  it('pone el subíndice de un símbolo fuera de las comillas y deja el de un título tal cual', () => {
    expect(text('k_h = 0,15')).toBe('<p>k<sub>h</sub> = 0,15</p>');
    expect(text('γ_sat de «Arena_1» y k_v')).toBe('<p>γ<sub>sat</sub> de «Arena_1» y k<sub>v</sub></p>');
  });

  it('un texto sin símbolos no cambia', () => {
    expect(text('Muro (región rígida)')).toBe('<p>Muro (región rígida)</p>');
  });
});
