// Estado del documento de muro (MB-E18, punto 3): reductor puro sobre el documento `Doc` de `wall/form.ts`. Sin React
// ni DOM. Inspirado en `editor/state/{reducer,history}.ts` (sin importarlos).
//
// Reglas:
//  - `edit` con un documento igual al actual no cambia nada: devuelve el mismo objeto de estado.
//  - Cada cambio sube `revision`. `edit` empuja el documento anterior a `history.past` (máximo 200) y vacía `future`.
//  - Ediciones seguidas con la misma `key` (la ruta del campo) se juntan en una sola entrada: la primera empuja el
//    documento anterior y las siguientes solo cambian el documento actual.
//  - `undo` y `redo` mueven el documento entre `past` y `future` y cortan la unión de ediciones.
//  - `load` reinicia el historial. Con `saved: true` el documento queda limpio; si no, queda con cambios.
//  - `dirty` = la revisión no es la guardada. `markSaved` fija la revisión actual como guardada.
//  - `isResultCurrent` dice si un resultado (con su revisión) corresponde al documento actual.

import type { Doc } from '../form';

/** Máximo de entradas en `past` (y en `future`), como `HISTORY_LIMIT` del editor. */
export const WALL_HISTORY_LIMIT = 200;

export interface WallHistory {
  readonly past: readonly Doc[];
  readonly future: readonly Doc[];
}

export interface WallDocState {
  readonly doc: Doc;
  readonly revision: number;
  /** Revisión guardada; `null` si el documento nunca se ha guardado (p. ej. se cargó sin guardar). */
  readonly savedRevision: number | null;
  readonly fileName: string | null;
  readonly history: WallHistory;
  /** Clave de la última edición: una siguiente con la misma clave se junta con ella. `null` tras deshacer o cargar. */
  readonly editKey: string | null;
}

export type WallAction =
  | { type: 'load'; doc: Doc; fileName: string | null; saved: boolean }
  | { type: 'edit'; doc: Doc; key?: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'markSaved'; fileName?: string | null };

const NO_HISTORY: WallHistory = { past: [], future: [] };

/** Estado inicial. `saved: true` deja el documento limpio (revisión 0 guardada). */
export function createWallState(doc: Doc, fileName: string | null = null, saved = false): WallDocState {
  return { doc, revision: 0, savedRevision: saved ? 0 : null, fileName, history: NO_HISTORY, editKey: null };
}

/** Igualdad estructural de documentos JSON (sin cambiar los argumentos). */
export function sameDoc(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const keys = Object.keys(ra);
  if (keys.length !== Object.keys(rb).length) return false;
  return keys.every((k) => Object.prototype.hasOwnProperty.call(rb, k) && sameDoc(ra[k], rb[k]));
}

/** Añade `doc` al final de `list` y corta el principio si pasa de `WALL_HISTORY_LIMIT`. */
function pushCapped(list: readonly Doc[], doc: Doc): Doc[] {
  const next = [...list, doc];
  return next.length > WALL_HISTORY_LIMIT ? next.slice(next.length - WALL_HISTORY_LIMIT) : next;
}

function editDoc(state: WallDocState, doc: Doc, key: string | undefined): WallDocState {
  if (sameDoc(doc, state.doc)) return state;
  // Las ediciones seguidas con la misma clave comparten la entrada que ya tiene el documento anterior a la primera.
  const joined = key !== undefined && key === state.editKey && state.history.past.length > 0;
  const past = joined ? state.history.past : pushCapped(state.history.past, state.doc);
  return { ...state, doc, revision: state.revision + 1, history: { past, future: [] }, editKey: key ?? null };
}

function undoDoc(state: WallDocState): WallDocState {
  const { past, future } = state.history;
  if (past.length === 0) return state;
  const previous = past[past.length - 1] as Doc;
  return {
    ...state,
    doc: previous,
    revision: state.revision + 1,
    history: { past: past.slice(0, -1), future: pushCapped(future, state.doc) },
    editKey: null,
  };
}

function redoDoc(state: WallDocState): WallDocState {
  const { past, future } = state.history;
  if (future.length === 0) return state;
  const next = future[future.length - 1] as Doc;
  return {
    ...state,
    doc: next,
    revision: state.revision + 1,
    history: { past: pushCapped(past, state.doc), future: future.slice(0, -1) },
    editKey: null,
  };
}

function loadDoc(state: WallDocState, doc: Doc, fileName: string | null, saved: boolean): WallDocState {
  const revision = state.revision + 1; // una revisión nueva: los resultados de un documento anterior ya no son actuales
  return { doc, revision, savedRevision: saved ? revision : null, fileName, history: NO_HISTORY, editKey: null };
}

function markSavedState(state: WallDocState, fileName: string | null | undefined): WallDocState {
  const name = fileName === undefined ? state.fileName : fileName;
  if (state.savedRevision === state.revision && name === state.fileName) return state;
  return { ...state, savedRevision: state.revision, fileName: name };
}

/** Reductor puro. Una acción sin efecto devuelve el mismo objeto de estado. */
export function reduceWall(state: WallDocState, action: WallAction): WallDocState {
  switch (action.type) {
    case 'load':
      return loadDoc(state, action.doc, action.fileName, action.saved);
    case 'edit':
      return editDoc(state, action.doc, action.key);
    case 'undo':
      return undoDoc(state);
    case 'redo':
      return redoDoc(state);
    case 'markSaved':
      return markSavedState(state, action.fileName);
  }
}

// ── Selectores ──────────────────────────────────────────────────────────────────────────────────────────────

/** ¿Hay cambios sin guardar? (la revisión no es la guardada; un documento nunca guardado está con cambios). */
export function dirty(state: WallDocState): boolean {
  return state.savedRevision !== state.revision;
}

export function canUndo(state: WallDocState): boolean {
  return state.history.past.length > 0;
}

export function canRedo(state: WallDocState): boolean {
  return state.history.future.length > 0;
}

/** Un resultado calculado con la revisión `resultRevision` corresponde al documento actual solo si es la misma revisión. */
export function isResultCurrent(resultRevision: number | null | undefined, state: WallDocState): boolean {
  return typeof resultRevision === 'number' && resultRevision === state.revision;
}
