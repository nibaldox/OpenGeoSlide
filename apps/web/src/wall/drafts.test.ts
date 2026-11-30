// Registro de borradores inválidos (MB-E16 punto 8): alta, baja y mensaje. Sin DOM.

import { describe, expect, it } from 'vitest';
import { draftMessage, withDraft, type DraftMap } from './drafts';

describe('withDraft', () => {
  it('anota un borrador inválido y lo quita con null', () => {
    const one = withDraft({}, 'pile.embedment.length_step', 'Paso de redondeo', '0,');
    expect(one).toEqual({ 'pile.embedment.length_step': { key: 'pile.embedment.length_step', label: 'Paso de redondeo', text: '0,' } });
    expect(withDraft(one, 'pile.embedment.length_step', 'Paso de redondeo', null)).toEqual({});
  });

  it('quitar un borrador que no existe no cambia el registro (misma referencia)', () => {
    const map: DraftMap = {};
    expect(withDraft(map, 'x', 'X', null)).toBe(map);
  });

  it('repetir el mismo borrador no cambia el registro (misma referencia)', () => {
    const one = withDraft({}, 'k', 'Campo', '-');
    expect(withDraft(one, 'k', 'Campo', '-')).toBe(one);
  });

  it('un texto nuevo para la misma clave sustituye al anterior', () => {
    const one = withDraft({}, 'k', 'Campo', '-');
    expect(withDraft(one, 'k', 'Campo', '-1,')['k'].text).toBe('-1,');
  });
});

describe('draftMessage', () => {
  it('sin borradores, no hay mensaje', () => {
    expect(draftMessage([])).toBeNull();
  });

  it('con uno, dice el rótulo, el texto y qué hacer', () => {
    const message = draftMessage([{ key: 'k', label: 'Coeficiente vertical k_v', text: '0,' }]);
    expect(message).toBe(
      '«Coeficiente vertical k_v» tiene «0,», que no es un número válido. Corrija el campo para calcular, guardar o exportar.',
    );
  });

  it('con varios, cuenta los demás', () => {
    const message = draftMessage([
      { key: 'a', label: 'A', text: '-' },
      { key: 'b', label: 'B', text: '1,,' },
      { key: 'c', label: 'C', text: 'x' },
    ]);
    expect(message).toContain('«A» tiene «-»');
    expect(message).toMatch(/Hay 2 campos más con el mismo problema\.$/);
  });
});
