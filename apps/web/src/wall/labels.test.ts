// MB-E26.3: los avisos del motor de la app usan la misma mayúscula inicial que el PDF.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SymbolText, WarningList } from './labels';

const html = (message: string): string => renderToStaticMarkup(createElement(WarningList, { items: [{ path: '', message }] }));

describe('WarningList: mayúscula inicial (MB-E26.3)', () => {
  it('«el muro…» pasa a «El muro…»', () => {
    expect(html('el muro no cumple')).toContain('El muro no cumple');
  });

  it('un símbolo queda como está: k_h (con subíndice real), φ′, δ_b y q', () => {
    expect(html('k_h = 0,550 supera el límite')).toContain('k<sub>h</sub> = 0,550 supera el límite');
    expect(html('k_h = 0,550 supera el límite')).not.toContain('K<sub>');
    expect(html('φ′ fuera de rango')).toContain('φ′ fuera de rango');
    expect(html('δ_b mayor que φ′')).toContain('δ<sub>b</sub> mayor');
    expect(html('q = 10 kPa')).toContain('q = 10 kPa');
  });
});

describe('SymbolText (MB-E26.1)', () => {
  it('pinta k_v con subíndice real y no deja guion bajo fuera de las comillas', () => {
    const out = renderToStaticMarkup(createElement(SymbolText, { text: 'se invirtió el signo de k_v (en el muro, positivo hacia arriba).' }));
    expect(out).toBe('se invirtió el signo de k<sub>v</sub> (en el muro, positivo hacia arriba).');
    expect(out).not.toContain('_');
  });

  it('lo que va entre «…» queda tal cual, con su guion bajo', () => {
    const out = renderToStaticMarkup(createElement(SymbolText, { text: 'Muro desde el talud «ACADS_1_a»: se invirtió k_v.' }));
    expect(out).toBe('Muro desde el talud «ACADS_1_a»: se invirtió k<sub>v</sub>.');
  });
});
