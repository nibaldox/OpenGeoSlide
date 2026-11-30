// Borrador del documento de muros en `localStorage` (MB-F0A, U-02), con el patrón de `io/draft.ts` del editor:
//
// - Clave propia `ogs.wall.draft.v1` (el editor usa `ogs.editor.draft.v1`: un borrador de muro nunca aparece como borrador
//   del talud). Valor `{schema: 1, savedAt, fileName, doc}`, donde `doc` es el documento `.ogw.json` tal como está.
// - Autoguardado 1 s después de la última edición (`createWallDraftSaver`), y al ocultar o cerrar la página (`flush`).
// - El almacenamiento es inyectable (pruebas en Node). Si `localStorage` no existe o falla, se pasa a memoria y se
//   devuelve un aviso: el borrador solo vive mientras la página esté abierta.
// - Un borrador corrupto o de otro esquema no se usa y se informa; la página lo borra al quedar sin cambios.
//
// Puro: sin React ni DOM. La página (WallPage) lo conecta con el estado y con la guardia de salida.

import type { Doc } from './form';

export const WALL_DRAFT_KEY = 'ogs.wall.draft.v1';
export const WALL_DRAFT_DELAY_MS = 1000;
export const WALL_DRAFT_MAX_BYTES = 1_000_000;

/** Aviso que se muestra cuando el borrador solo vive en memoria. */
export const MEMORY_DRAFT_NOTE =
  'No se puede usar el almacenamiento local del navegador: el borrador solo se conserva mientras la página esté abierta.';

/** Subconjunto de `Storage` que usa el borrador. */
export interface WallDraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface WallDraft {
  schema: 1;
  savedAt: string;
  fileName: string;
  doc: Doc;
}

export type WallDraftSave = { ok: true; bytes: number; savedAt: string } | { ok: false; message: string };

export function createMemoryWallStorage(): WallDraftStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

export interface ResolvedWallStorage {
  storage: WallDraftStorage;
  /** `false` si se usa el almacenamiento en memoria (el borrador no sobrevive a recargar). */
  persistent: boolean;
}

function defaultStorage(): WallDraftStorage | null | undefined {
  return (globalThis as { localStorage?: WallDraftStorage }).localStorage;
}

/** Comprueba que el almacenamiento funciona (escritura y borrado); si no, cae a memoria. No lanza. */
export function resolveWallStorage(getter: () => WallDraftStorage | null | undefined = defaultStorage): ResolvedWallStorage {
  try {
    const s = getter();
    if (s) {
      const probe = `${WALL_DRAFT_KEY}.probe`;
      s.setItem(probe, '1');
      s.removeItem(probe);
      return { storage: s, persistent: true };
    }
  } catch {
    // Cae al modo memoria.
  }
  return { storage: createMemoryWallStorage(), persistent: false };
}

function utf8Length(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** Guarda el documento como borrador. No lanza: devuelve el motivo del fallo en `message`. */
export function saveWallDraft(storage: WallDraftStorage, doc: Doc, fileName: string, now: Date = new Date()): WallDraftSave {
  const savedAt = now.toISOString();
  let payload: string;
  try {
    const draft: WallDraft = { schema: 1, savedAt, fileName, doc };
    payload = JSON.stringify(draft);
  } catch (e) {
    return { ok: false, message: `No se pudo preparar el borrador: ${e instanceof Error ? e.message : String(e)}.` };
  }
  const bytes = utf8Length(payload);
  if (bytes > WALL_DRAFT_MAX_BYTES) {
    return { ok: false, message: `El borrador (${(bytes / 1_000_000).toFixed(2).replace('.', ',')} MB) supera el tope de 1 MB y no se guardó.` };
  }
  try {
    storage.setItem(WALL_DRAFT_KEY, payload);
  } catch {
    return {
      ok: false,
      message: 'No se pudo guardar el borrador (almacenamiento lleno o bloqueado). Guarde el archivo con «Guardar» para no perder el trabajo.',
    };
  }
  return { ok: true, bytes, savedAt };
}

export interface LoadWallDraftResult {
  draft: WallDraft | null;
  /** Aviso si el borrador guardado no servía y se descartó; `null` si no había nada o era válido. */
  notice: string | null;
}

function isPlainObject(value: unknown): value is Doc {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Lee el borrador sin tocarlo (no borra nada: la página es quien lo limpia cuando no hay cambios). Uno corrupto o de otro
 * esquema no se devuelve y se informa con `notice`.
 */
export function loadWallDraft(storage: WallDraftStorage): LoadWallDraftResult {
  let text: string | null;
  try {
    text = storage.getItem(WALL_DRAFT_KEY);
  } catch {
    return { draft: null, notice: 'No se pudo leer el borrador local.' };
  }
  if (text === null) return { draft: null, notice: null };

  const discard = (why: string): LoadWallDraftResult => ({ draft: null, notice: `Se descartó el borrador local: ${why}.` });

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return discard('no es JSON válido');
  }
  if (!isPlainObject(raw)) return discard('formato desconocido');
  if (raw.schema !== 1) return discard('esquema desconocido');
  if (typeof raw.savedAt !== 'string' || Number.isNaN(Date.parse(raw.savedAt))) return discard('fecha inválida');
  if (typeof raw.fileName !== 'string') return discard('nombre de archivo inválido');
  if (!isPlainObject(raw.doc)) return discard('el documento no es un objeto JSON');
  return { draft: { schema: 1, savedAt: raw.savedAt, fileName: raw.fileName, doc: raw.doc }, notice: null };
}

export function clearWallDraft(storage: WallDraftStorage): void {
  try {
    storage.removeItem(WALL_DRAFT_KEY);
  } catch {
    // Sin efecto.
  }
}

export interface WallDraftSaverOptions {
  storage: WallDraftStorage;
  delayMs?: number;
  now?: () => Date;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  onResult?: (result: WallDraftSave) => void;
}

export interface WallDraftSaver {
  /** Programa el guardado `delayMs` después de la última llamada. */
  schedule(doc: Doc, fileName: string): void;
  /** Guarda ya lo pendiente (p. ej. al ocultar la página). Devuelve `null` si no había nada pendiente. */
  flush(): WallDraftSave | null;
  /** Descarta lo pendiente sin guardar. */
  cancel(): void;
}

export function createWallDraftSaver(options: WallDraftSaverOptions): WallDraftSaver {
  const delayMs = options.delayMs ?? WALL_DRAFT_DELAY_MS;
  const now = options.now ?? ((): Date => new Date());
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number): unknown => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((h: unknown): void => clearTimeout(h as ReturnType<typeof setTimeout>));
  let handle: unknown = null;
  let pending: { doc: Doc; fileName: string } | null = null;

  const run = (): WallDraftSave | null => {
    handle = null;
    if (!pending) return null;
    const { doc, fileName } = pending;
    pending = null;
    const result = saveWallDraft(options.storage, doc, fileName, now());
    options.onResult?.(result);
    return result;
  };

  return {
    schedule(doc, fileName) {
      pending = { doc, fileName };
      if (handle !== null) clearTimer(handle);
      handle = setTimer(run, delayMs);
    },
    flush() {
      if (handle !== null) clearTimer(handle);
      return run();
    },
    cancel() {
      if (handle !== null) clearTimer(handle);
      handle = null;
      pending = null;
    },
  };
}

/**
 * Borra el borrador de muros al cambiar de documento con confirmación (MB-E20.2). Lo pendiente del guardado se descarta
 * antes, para que un guardado en curso no lo vuelva a escribir.
 */
export function dropWallDraft(saver: WallDraftSaver, storage: WallDraftStorage): void {
  saver.cancel();
  clearWallDraft(storage);
}
