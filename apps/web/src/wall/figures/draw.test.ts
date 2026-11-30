import { describe, expect, it } from 'vitest';
import { CANTILEVER_SCALE_DENOMINATORS, SCALE_DENOMINATORS, displayText, scaleFor, splitSubscript } from './draw';

describe('splitSubscript', () => {
  it('el subíndice es lo que sigue al primer «_» (P_Ah → P con Ah en subíndice)', () => {
    expect(splitSubscript('P_Ah')).toEqual({ base: 'P', sub: 'Ah', tail: '' });
    expect(splitSubscript('ΔP_AE')).toEqual({ base: 'ΔP', sub: 'AE', tail: '' });
  });

  it('el subíndice termina en un espacio o un paréntesis: el resto es texto normal', () => {
    expect(splitSubscript('k_h (—)')).toEqual({ base: 'k', sub: 'h', tail: ' (—)' });
    expect(splitSubscript('P_Ph = 104,4 kN/m')).toEqual({ base: 'P', sub: 'Ph', tail: ' = 104,4 kN/m' });
  });

  it('admite comas dentro del subíndice (k_h,lím)', () => {
    expect(splitSubscript('k_h,lím')).toEqual({ base: 'k', sub: 'h,lím', tail: '' });
  });

  it('sin guion bajo no hay subíndice', () => {
    expect(splitSubscript('recubrimiento')).toEqual({ base: 'recubrimiento', sub: null, tail: '' });
  });

  it('displayText es lo que se ve: sin guion bajo', () => {
    expect(displayText('P_Ah = 37,5')).toBe('PAh = 37,5');
    expect(displayText('H = 4,10 m')).toBe('H = 4,10 m');
  });
});

// MB-P2E (punto 4): 1:75 entre 1:50 y 1:100, para que el voladizo a 1024 px use mejor el alto del lienzo.
describe('escalas normalizadas (MB-P2E)', () => {
  it('el voladizo tiene 1:75 entre 1:50 y 1:100; la lista general (tablestaca, resto) no cambia', () => {
    expect(CANTILEVER_SCALE_DENOMINATORS).toEqual([50, 75, 100, 200, 250, 500]);
    expect(SCALE_DENOMINATORS).toEqual([50, 100, 200, 250, 500]);
  });

  it('una caja de 6,4 m que cabe en 330 px se dibuja a 1:75 con la lista del voladizo, y a 1:100 con la general', () => {
    expect(scaleFor(3, 6.4, 1000, 330, CANTILEVER_SCALE_DENOMINATORS).denominator).toBe(75);
    expect(scaleFor(3, 6.4, 1000, 330).denominator).toBe(100);
  });
});
