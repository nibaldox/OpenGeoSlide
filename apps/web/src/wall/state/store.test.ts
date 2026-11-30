import { describe, expect, it } from 'vitest';
import { setAt, type Doc } from '../form';
import {
  WALL_HISTORY_LIMIT,
  canRedo,
  canUndo,
  createWallState,
  dirty,
  isResultCurrent,
  reduceWall,
  sameDoc,
} from './reducer';
import { createWallStore } from './store';

const base: Doc = { format: 'opengeoslide-wall', version: '0.1', meta: { id: 'm1', title: 'Muro' }, wall: { height: 5 } };
const withHeight = (doc: Doc, h: number): Doc => setAt(doc, 'wall.height', h);

describe('estado inicial y sameDoc', () => {
  it('sin guardar queda con cambios; con saved:true queda limpio', () => {
    expect(dirty(createWallState(base))).toBe(true);
    expect(dirty(createWallState(base, 'a.ogw.json', true))).toBe(false);
  });

  it('sameDoc compara por estructura, sin importar el orden de las claves', () => {
    expect(sameDoc({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(sameDoc({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(sameDoc({ a: [1] }, { a: [1, 2] })).toBe(false);
    expect(sameDoc({ a: [1] }, { a: { 0: 1 } })).toBe(false);
    expect(sameDoc({ a: null }, { a: {} })).toBe(false);
  });
});

describe('edit, deshacer y rehacer', () => {
  it('una edición sin cambio real devuelve el mismo estado (sin revisión ni historial)', () => {
    const s = createWallState(base);
    expect(reduceWall(s, { type: 'edit', doc: withHeight(base, 5) })).toBe(s);
    expect(reduceWall(s, { type: 'edit', doc: base })).toBe(s);
  });

  it('cada cambio sube la revisión y apila el documento anterior', () => {
    const s0 = createWallState(base, null, true);
    const s1 = reduceWall(s0, { type: 'edit', doc: withHeight(base, 6) });
    expect(s1.revision).toBe(s0.revision + 1);
    expect(s1.history.past).toHaveLength(1);
    expect(s1.history.past[0]).toBe(base);
    expect(s1.doc).toEqual(withHeight(base, 6));
    expect(dirty(s1)).toBe(true);
  });

  it('deshacer vuelve al documento anterior y rehacer, al siguiente; ambos cambian la revisión', () => {
    let s = createWallState(base, null, true);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6) });
    s = reduceWall(s, { type: 'undo' });
    expect(s.doc).toEqual(base);
    expect(canRedo(s)).toBe(true);
    expect(s.revision).toBe(2);
    s = reduceWall(s, { type: 'redo' });
    expect(s.doc).toEqual(withHeight(base, 6));
    expect(canUndo(s)).toBe(true);
    expect(s.revision).toBe(3);
  });

  it('una edición después de deshacer vacía future', () => {
    let s = createWallState(base);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6) });
    s = reduceWall(s, { type: 'undo' });
    expect(canRedo(s)).toBe(true);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 7) });
    expect(canRedo(s)).toBe(false);
    expect(s.history.future).toHaveLength(0);
  });

  it('deshacer o rehacer sin historial no hace nada', () => {
    const s = createWallState(base);
    expect(reduceWall(s, { type: 'undo' })).toBe(s);
    expect(reduceWall(s, { type: 'redo' })).toBe(s);
  });

  it('las ediciones seguidas con la misma clave se juntan en una entrada; deshacer vuelve al inicio del grupo', () => {
    let s = createWallState(base, null, true);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6), key: 'wall.height' });
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6.5), key: 'wall.height' });
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 7), key: 'wall.height' });
    expect(s.history.past).toHaveLength(1);
    expect(s.revision).toBe(3); // la revisión sigue subiendo en cada cambio
    expect(s.doc).toEqual(withHeight(base, 7));
    s = reduceWall(s, { type: 'undo' });
    expect(s.doc).toEqual(base);
    expect(canUndo(s)).toBe(false);
  });

  it('claves distintas no se juntan, y una edición sin clave tampoco', () => {
    let s = createWallState(base);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6), key: 'wall.height' });
    s = reduceWall(s, { type: 'edit', doc: setAt(s.doc, 'meta.title', 'Otro'), key: 'meta.title' });
    s = reduceWall(s, { type: 'edit', doc: setAt(s.doc, 'meta.title', 'Otro 2') });
    s = reduceWall(s, { type: 'edit', doc: setAt(s.doc, 'meta.title', 'Otro 3') });
    expect(s.history.past).toHaveLength(4);
  });

  it('deshacer corta la unión: la siguiente edición con la misma clave abre otra entrada', () => {
    let s = createWallState(base);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6), key: 'wall.height' });
    s = reduceWall(s, { type: 'undo' });
    s = reduceWall(s, { type: 'redo' });
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 8), key: 'wall.height' });
    expect(s.history.past).toHaveLength(2); // rehacer no restaura la clave: el cambio a 8 abre entrada nueva
    expect(s.history.past[1]).toEqual(withHeight(base, 6));
  });

  it('el historial se corta en 200 entradas y se conservan las más recientes', () => {
    let s = createWallState(base);
    for (let i = 1; i <= WALL_HISTORY_LIMIT + 50; i += 1) s = reduceWall(s, { type: 'edit', doc: withHeight(base, i) });
    expect(s.history.past).toHaveLength(WALL_HISTORY_LIMIT);
    // 250 ediciones: el más antiguo que queda es el de tras la 50.ª (altura 50).
    for (let i = 0; i < WALL_HISTORY_LIMIT - 1; i += 1) s = reduceWall(s, { type: 'undo' });
    expect(s.doc).toEqual(withHeight(base, 51));
    expect(canUndo(s)).toBe(true);
    s = reduceWall(s, { type: 'undo' });
    expect(s.doc).toEqual(withHeight(base, 50));
    expect(canUndo(s)).toBe(false);
  });

  it('no muta los documentos de entrada', () => {
    const snapshot = JSON.stringify(base);
    let s = createWallState(base);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 9) });
    s = reduceWall(s, { type: 'undo' });
    expect(JSON.stringify(base)).toBe(snapshot);
  });
});

describe('load, guardado y resultados', () => {
  it('load con saved:true deja el documento limpio y reinicia el historial', () => {
    let s = createWallState(base);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6) });
    s = reduceWall(s, { type: 'load', doc: base, fileName: 'craig.ogw.json', saved: true });
    expect(dirty(s)).toBe(false);
    expect(s.fileName).toBe('craig.ogw.json');
    expect(canUndo(s)).toBe(false);
    expect(canRedo(s)).toBe(false);
  });

  it('load con saved:false deja cambios sin guardar; la revisión sigue subiendo', () => {
    const s0 = createWallState(base, null, true);
    const s = reduceWall(s0, { type: 'load', doc: base, fileName: null, saved: false });
    expect(dirty(s)).toBe(true);
    expect(s.revision).toBe(s0.revision + 1);
    expect(s.savedRevision).toBeNull();
  });

  it('markSaved fija la revisión guardada y puede cambiar el nombre', () => {
    let s = createWallState(base, null);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6) });
    s = reduceWall(s, { type: 'markSaved', fileName: 'nuevo.ogw.json' });
    expect(dirty(s)).toBe(false);
    expect(s.fileName).toBe('nuevo.ogw.json');
    expect(reduceWall(s, { type: 'markSaved' })).toBe(s);
  });

  it('volver al documento guardado con deshacer sigue marcando cambios (la revisión avanzó)', () => {
    let s = createWallState(base, null, true);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6) });
    s = reduceWall(s, { type: 'markSaved' });
    s = reduceWall(s, { type: 'undo' });
    expect(s.doc).toEqual(base);
    expect(dirty(s)).toBe(true);
  });

  it('un resultado solo es actual con su misma revisión', () => {
    let s = createWallState(base, null, true);
    expect(isResultCurrent(s.revision, s)).toBe(true);
    s = reduceWall(s, { type: 'edit', doc: withHeight(base, 6) });
    expect(isResultCurrent(0, s)).toBe(false);
    expect(isResultCurrent(s.revision, s)).toBe(true);
    expect(isResultCurrent(null, s)).toBe(false);
    expect(isResultCurrent(undefined, s)).toBe(false);
  });
});

describe('envoltura con suscripción', () => {
  it('avisa a los suscriptores solo cuando cambia el estado, y deja de avisar al darse de baja', () => {
    const store = createWallStore(base, 'a.ogw.json', true);
    let calls = 0;
    const off = store.subscribe(() => {
      calls += 1;
    });
    store.edit(withHeight(base, 6), 'wall.height');
    store.edit(withHeight(base, 6), 'wall.height'); // sin cambio: no avisa
    expect(calls).toBe(1);
    store.undo();
    store.redo();
    expect(calls).toBe(3);
    off();
    store.edit(withHeight(base, 7));
    expect(calls).toBe(3);
  });

  it('expone las acciones con nombre (load, edit, undo, redo, markSaved)', () => {
    const store = createWallStore(base);
    expect(dirty(store.getState())).toBe(true);
    store.markSaved('a.ogw.json');
    expect(dirty(store.getState())).toBe(false);
    store.edit(withHeight(base, 6));
    expect(store.getState().doc).toEqual(withHeight(base, 6));
    store.undo();
    expect(store.getState().doc).toEqual(base);
    store.redo();
    expect(store.getState().doc).toEqual(withHeight(base, 6));
    store.load(base, 'otro.ogw.json', { saved: true });
    expect(dirty(store.getState())).toBe(false);
    expect(store.getState().fileName).toBe('otro.ogw.json');
  });
});
