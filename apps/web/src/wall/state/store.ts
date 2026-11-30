// Store del documento de muro: envoltura mínima sobre el reductor (`reducer.ts`) con suscripción, para
// `useSyncExternalStore` (la página lo conecta en la ola 2). Puro: sin React ni DOM.

import type { Doc } from '../form';
import { createWallState, reduceWall, type WallAction, type WallDocState } from './reducer';

export interface WallStore {
  getState(): WallDocState;
  /** Avisa solo cuando cambia el objeto de estado. Devuelve la función para darse de baja. */
  subscribe(listener: () => void): () => void;
  dispatch(action: WallAction): void;
  load(doc: Doc, fileName: string | null, options: { saved: boolean }): void;
  edit(doc: Doc, key?: string): void;
  undo(): void;
  redo(): void;
  markSaved(fileName?: string | null): void;
}

export function createWallStore(doc: Doc, fileName: string | null = null, saved = false): WallStore {
  let state: WallDocState = createWallState(doc, fileName, saved);
  const listeners = new Set<() => void>();

  const dispatch = (action: WallAction): void => {
    const next = reduceWall(state, action);
    if (next === state) return;
    state = next;
    for (const listener of [...listeners]) listener();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch,
    load: (next, name, options) => dispatch({ type: 'load', doc: next, fileName: name, saved: options.saved }),
    edit: (next, key) => dispatch(key === undefined ? { type: 'edit', doc: next } : { type: 'edit', doc: next, key }),
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    markSaved: (name) => dispatch(name === undefined ? { type: 'markSaved' } : { type: 'markSaved', fileName: name }),
  };
}
