import { describe, expect, it } from 'vitest';
import type { Doc } from './form';
import {
  WALL_DRAFT_DELAY_MS,
  WALL_DRAFT_KEY,
  WALL_DRAFT_MAX_BYTES,
  clearWallDraft,
  createMemoryWallStorage,
  createWallDraftSaver,
  dropWallDraft,
  loadWallDraft,
  resolveWallStorage,
  saveWallDraft,
  type WallDraftSave,
  type WallDraftStorage,
} from './draft';

const doc = (title = 'uno'): Doc => ({ format: 'opengeoslide-wall', version: '0.1', meta: { id: 'x', title } });

/** Almacenamiento que falla al escribir (cuota llena o bloqueado). */
function failingWrites(): WallDraftStorage {
  const base = createMemoryWallStorage();
  return {
    getItem: base.getItem,
    removeItem: base.removeItem,
    setItem: (key, value) => {
      if (key === WALL_DRAFT_KEY) throw new Error('QuotaExceededError');
      base.setItem(key, value);
    },
  };
}

describe('borrador de muros: guardar y recuperar', () => {
  it('guarda {schema, savedAt, fileName, doc} y lo devuelve al cargar', () => {
    const s = createMemoryWallStorage();
    const r = saveWallDraft(s, doc('a'), 'a.ogw.json', new Date('2026-11-30T12:00:00Z'));
    expect(r.ok).toBe(true);
    const raw = JSON.parse(s.getItem(WALL_DRAFT_KEY) as string) as Record<string, unknown>;
    expect(Object.keys(raw).sort()).toEqual(['doc', 'fileName', 'savedAt', 'schema']);
    expect(raw.schema).toBe(1);
    expect(raw.savedAt).toBe('2026-11-30T12:00:00.000Z');
    const loaded = loadWallDraft(s);
    expect(loaded.notice).toBeNull();
    expect(loaded.draft).toEqual({ schema: 1, savedAt: '2026-11-30T12:00:00.000Z', fileName: 'a.ogw.json', doc: doc('a') });
  });

  it('sin borrador no hay nada y no hay aviso', () => {
    expect(loadWallDraft(createMemoryWallStorage())).toEqual({ draft: null, notice: null });
  });

  it('usa la clave propia del muro, no la del editor', () => {
    expect(WALL_DRAFT_KEY).toBe('ogs.wall.draft.v1');
    const s = createMemoryWallStorage();
    saveWallDraft(s, doc(), 'a.ogw.json');
    expect(s.getItem('ogs.editor.draft.v1')).toBeNull();
  });

  it('un borrador mayor que el tope no se guarda y lo dice', () => {
    const s = createMemoryWallStorage();
    const big = doc('x'.repeat(WALL_DRAFT_MAX_BYTES));
    const r: WallDraftSave = saveWallDraft(s, big, 'grande.ogw.json');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/supera el tope de 1 MB/);
    expect(s.getItem(WALL_DRAFT_KEY)).toBeNull();
  });

  it('si el almacenamiento falla al escribir, no lanza y lo dice', () => {
    const r = saveWallDraft(failingWrites(), doc(), 'a.ogw.json');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/No se pudo guardar el borrador/);
  });

  it('un borrador corrupto o de otro esquema no se usa y se informa', () => {
    const cases: [string, string][] = [
      ['{no es json', 'no es JSON válido'],
      ['[1,2]', 'formato desconocido'],
      [JSON.stringify({ schema: 2, savedAt: '2026-11-30T12:00:00Z', fileName: 'a', doc: {} }), 'esquema desconocido'],
      [JSON.stringify({ schema: 1, savedAt: 'ayer', fileName: 'a', doc: {} }), 'fecha inválida'],
      [JSON.stringify({ schema: 1, savedAt: '2026-11-30T12:00:00Z', fileName: 7, doc: {} }), 'nombre de archivo inválido'],
      [JSON.stringify({ schema: 1, savedAt: '2026-11-30T12:00:00Z', fileName: 'a', doc: [1] }), 'el documento no es un objeto JSON'],
    ];
    for (const [text, why] of cases) {
      const s = createMemoryWallStorage();
      s.setItem(WALL_DRAFT_KEY, text);
      const r = loadWallDraft(s);
      expect(r.draft).toBeNull();
      expect(r.notice).toBe(`Se descartó el borrador local: ${why}.`);
    }
  });

  it('si leer el almacenamiento lanza, no hay borrador y se avisa', () => {
    const broken: WallDraftStorage = {
      getItem: () => {
        throw new Error('denegado');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(loadWallDraft(broken)).toEqual({ draft: null, notice: 'No se pudo leer el borrador local.' });
  });

  it('clearWallDraft borra el borrador y no lanza si falla', () => {
    const s = createMemoryWallStorage();
    saveWallDraft(s, doc(), 'a.ogw.json');
    clearWallDraft(s);
    expect(s.getItem(WALL_DRAFT_KEY)).toBeNull();
    expect(() =>
      clearWallDraft({
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => {
          throw new Error('x');
        },
      }),
    ).not.toThrow();
  });
});

describe('borrador de muros: almacenamiento inyectable', () => {
  it('con localStorage que funciona, persistente', () => {
    const s = createMemoryWallStorage();
    const r = resolveWallStorage(() => s);
    expect(r.persistent).toBe(true);
    expect(r.storage).toBe(s);
  });

  it('sin localStorage o si falla, cae a memoria sin lanzar', () => {
    expect(resolveWallStorage(() => null).persistent).toBe(false);
    expect(
      resolveWallStorage(() => {
        throw new Error('bloqueado');
      }).persistent,
    ).toBe(false);
    expect(resolveWallStorage(() => failingWrites()).persistent).toBe(true); // la sonda usa otra clave y pasa
    const memory = resolveWallStorage(() => null).storage;
    saveWallDraft(memory, doc(), 'a.ogw.json');
    expect(loadWallDraft(memory).draft?.fileName).toBe('a.ogw.json');
  });
});

describe('borrador de muros: autoguardado con retardo', () => {
  function fakeTimers() {
    let now = 0;
    let next = 1;
    const pending = new Map<number, { at: number; fn: () => void }>();
    return {
      now: () => new Date(Date.UTC(2026, 10, 30, 12, 0, 0) + now),
      setTimer: (fn: () => void, ms: number) => {
        const id = next;
        next += 1;
        pending.set(id, { at: now + ms, fn });
        return id;
      },
      clearTimer: (h: unknown) => {
        pending.delete(h as number);
      },
      advance(ms: number) {
        now += ms;
        for (const [id, t] of [...pending]) {
          if (t.at <= now) {
            pending.delete(id);
            t.fn();
          }
        }
      },
      count: () => pending.size,
    };
  }

  it('guarda 1 s después de la última edición, con el último documento', () => {
    const s = createMemoryWallStorage();
    const t = fakeTimers();
    const results: WallDraftSave[] = [];
    const saver = createWallDraftSaver({ storage: s, setTimer: t.setTimer, clearTimer: t.clearTimer, now: t.now, onResult: (r) => results.push(r) });
    saver.schedule(doc('1'), 'a.ogw.json');
    t.advance(WALL_DRAFT_DELAY_MS - 1);
    saver.schedule(doc('2'), 'a.ogw.json');
    t.advance(WALL_DRAFT_DELAY_MS - 1);
    expect(s.getItem(WALL_DRAFT_KEY)).toBeNull();
    t.advance(1);
    expect(loadWallDraft(s).draft?.doc).toEqual(doc('2'));
    expect(results.length).toBe(1);
    expect(results[0].ok).toBe(true);
  });

  it('flush guarda ya lo pendiente y cancel lo descarta', () => {
    const s = createMemoryWallStorage();
    const t = fakeTimers();
    const saver = createWallDraftSaver({ storage: s, setTimer: t.setTimer, clearTimer: t.clearTimer, now: t.now });
    saver.schedule(doc('3'), 'a.ogw.json');
    expect(saver.flush()?.ok).toBe(true);
    expect(loadWallDraft(s).draft?.doc).toEqual(doc('3'));
    expect(t.count()).toBe(0);
    saver.schedule(doc('4'), 'a.ogw.json');
    saver.cancel();
    expect(saver.flush()).toBeNull();
    expect(t.count()).toBe(0);
    expect(loadWallDraft(s).draft?.doc).toEqual(doc('3'));
  });
});

describe('borrador de muros: cambio de documento (MB-E20.2)', () => {
  it('dropWallDraft borra el borrador y descarta lo pendiente: un guardado tardío no lo vuelve a escribir', () => {
    const s = createMemoryWallStorage();
    const saver = createWallDraftSaver({ storage: s, setTimer: () => 1, clearTimer: () => undefined });
    saver.schedule(doc('uno'), 'x.ogw.json');
    saver.flush();
    expect(loadWallDraft(s).draft?.doc).toEqual(doc('uno'));
    saver.schedule(doc('dos'), 'x.ogw.json');
    dropWallDraft(saver, s);
    expect(loadWallDraft(s).draft).toBeNull();
    expect(saver.flush()).toBeNull();
    expect(loadWallDraft(s).draft).toBeNull();
  });
});
