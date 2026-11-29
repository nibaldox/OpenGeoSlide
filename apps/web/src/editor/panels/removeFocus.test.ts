// M1 W3 (B-07, RM1-B-07; E18l §5): al quitar una fila de la curva o una familia, el foco va a la que ocupó su lugar; si no hay, a la anterior;
// si no queda ninguna, al botón de agregar.
import { describe, expect, it } from 'vitest';
import { focusAfterRemove } from './removeFocus';

describe('B-07: destino del foco tras quitar una fila o una familia', () => {
  it('1) no era la última: va a la que ocupó su lugar (mismo índice)', () => {
    // Cuatro elementos, se quita el 2 (índice 1): quedan 3 y el que ocupa el lugar 1 es el antiguo 2.
    expect(focusAfterRemove(3, 1)).toEqual({ kind: 'item', index: 1 });
    // Se quita el primero: queda el antiguo segundo en el índice 0.
    expect(focusAfterRemove(3, 0)).toEqual({ kind: 'item', index: 0 });
  });

  it('2) era la última: va a la anterior', () => {
    // Cuatro elementos, se quita el 4 (índice 3): quedan 3 y el foco va al índice 2 (el antiguo 3).
    expect(focusAfterRemove(3, 3)).toEqual({ kind: 'item', index: 2 });
    // Dos elementos, se quita el segundo: queda el primero.
    expect(focusAfterRemove(1, 1)).toEqual({ kind: 'item', index: 0 });
  });

  it('3) no queda ninguna: va al botón de agregar', () => {
    expect(focusAfterRemove(0, 0)).toEqual({ kind: 'add' });
  });

  it('con una sola fila que queda y se quita la primera, el foco va a esa (la única)', () => {
    expect(focusAfterRemove(1, 0)).toEqual({ kind: 'item', index: 0 });
  });

  it('un índice fuera de rango no lleva el foco fuera de la lista', () => {
    expect(focusAfterRemove(2, 9)).toEqual({ kind: 'item', index: 1 });
    expect(focusAfterRemove(2, -1)).toEqual({ kind: 'item', index: 0 });
  });
});
