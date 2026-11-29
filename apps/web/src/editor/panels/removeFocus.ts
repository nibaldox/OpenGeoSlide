// Foco tras quitar una fila de la curva o una familia de juntas (B-07, RM1-B-07; E18l §5). Lógica pura, sin React: se prueba en Node.
//
// Al quitar un elemento, el foco va al que ocupó su lugar; si era el último, al anterior; y si no queda ninguno, al botón de agregar.

export type RemoveFocusTarget = { kind: 'item'; index: number } | { kind: 'add' };

/**
 * Destino del foco tras quitar el elemento `removed` de una lista que queda con `remaining` elementos (índices de la lista ya
 * reducida). El que ocupó su lugar es el mismo índice; si ya no existe (era el último), el anterior; si no queda ninguno, el botón de agregar.
 */
export function focusAfterRemove(remaining: number, removed: number): RemoveFocusTarget {
  if (remaining <= 0) return { kind: 'add' };
  const at = Math.min(Math.max(removed, 0), remaining - 1);
  return { kind: 'item', index: at };
}
