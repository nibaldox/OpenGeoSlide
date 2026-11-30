import { describe, expect, it } from 'vitest';
import { displayText, splitSubscript } from './draw';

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
