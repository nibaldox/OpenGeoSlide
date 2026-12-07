// AG WEB-agua (F10.10): las piezométricas con nombre en el lienzo se editan con los mismos gestos que la línea por defecto (arrastrar un punto,
// «Agregar vértice» sobre un tramo, doble clic y teclado), y cada punto es un tirador con nombre accesible. Pruebas puras, sin DOM.
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../types';
import { createFakeStore, makeDoc, makeState, toPx, VP, type FakeStore } from './fakeStore';
import { applyPreview, doubleClick, IDLE, pointerDown, pointerMove, pointerUp, runActions, type GestureResult, type GestureState, type PointerInput } from './gesture';
import { handleKey, handleList, handleSelection, handleWorldPoint, selectionHandle } from './handles';
import { hitTest } from './hitTest';
import { keyActions, type KeyInput } from './keys';
import { namedPiezoLabel, namedPiezoAnnouncement } from './layout';
import { namedPiezoLines, poreGridMarks } from './geom';

/** `makeDoc` con una línea con nombre bien arriba de la por defecto (y = 14, 12, 10) y una grilla. */
function docWithNamed(): ModelDoc {
  const doc = makeDoc();
  doc.version = '0.10';
  doc.water = {
    ...doc.water,
    piezometrics: [{ id: 'colgada', line: [[0, 14], [30, 12], [60, 10]] }, { id: 'otra', line: [[0, 3], [60, 3]] }],
    pore_grids: [{ id: 'g1', quantity: 'total_head', points: [[5, 2, 9], [50, 2, 8], [25, 9, 7], [10, 9, 6]], interpolation: 'tin' }],
  };
  return doc;
}

function driver(store: FakeStore) {
  let st: GestureState = IDLE;
  const run = (r: GestureResult): GestureResult => {
    st = r.state;
    runActions(store, r.actions);
    return r;
  };
  const at = (x: number, y: number, extra: Partial<PointerInput> = {}): PointerInput => ({ x, y, button: 0, ...extra });
  return {
    down: (x: number, y: number) => run(pointerDown(st, store.getState(), at(x, y))),
    move: (x: number, y: number) => run(pointerMove(st, store.getState(), at(x, y))),
    up: (x: number, y: number) => run(pointerUp(st, store.getState(), at(x, y))),
    dbl: (x: number, y: number) => runActions(store, doubleClick(store.getState(), at(x, y))),
    get state() {
      return st;
    },
  };
}
const lineOf = (store: FakeStore, id: string) => store.getState().doc.water?.piezometrics?.find((l) => l.id === id)?.line;
const key = (k: string, extra: Partial<KeyInput> = {}): KeyInput => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...extra });

describe('geom y rótulos', () => {
  it('namedPiezoLines y poreGridMarks', () => {
    expect(namedPiezoLines(makeDoc())).toEqual([]);
    expect(namedPiezoLines(docWithNamed()).map((l) => l.id)).toEqual(['colgada', 'otra']);
    expect(poreGridMarks(makeDoc())).toEqual([]);
    expect(poreGridMarks(docWithNamed())).toEqual([{ id: 'g1', quantity: 'total_head', points: [[5, 2, 9], [50, 2, 8], [25, 9, 7], [10, 9, 6]] }]);
  });

  it('nombre accesible y anuncio de un punto con el id y la unidad de longitud', () => {
    expect(namedPiezoLabel('colgada', 1, [30, 12], 'SI')).toBe('Piezométrica «colgada», punto 2: x 30,0 m, y 12,0 m');
    expect(namedPiezoLabel('colgada', 0, [1, 2], 'imperial')).toBe('Piezométrica «colgada», punto 1: x 1,0 ft, y 2,0 ft');
    expect(namedPiezoAnnouncement('colgada', 1, [30, 12], 'SI')).toBe('Punto 2 de la piezométrica «colgada»: x 30,0 m, y 12,0 m');
  });
});

describe('hitTest', () => {
  const doc = docWithNamed();
  it('un punto de una línea con nombre es un tirador con su id', () => {
    const [sx, sy] = toPx(30, 12);
    expect(hitTest(doc, VP, sx + 2, sy, 10)).toMatchObject({ kind: 'named_piezo_point', id: 'colgada', index: 1 });
    const [ox, oy] = toPx(60, 3);
    expect(hitTest(doc, VP, ox, oy - 2, 10)).toMatchObject({ kind: 'named_piezo_point', id: 'otra', index: 1 });
  });
  it('un tramo de una línea con nombre es un named_piezo_edge', () => {
    const [qx, qy] = toPx(45, 11);
    expect(hitTest(doc, VP, qx, qy - 3, 10)).toMatchObject({ kind: 'named_piezo_edge', id: 'colgada', afterIndex: 1 });
  });
  it('la línea por defecto sigue igual', () => {
    const [px, py] = toPx(30, 8);
    expect(hitTest(doc, VP, px + 2, py, 10)).toMatchObject({ kind: 'piezo_point', index: 1 });
  });
});

describe('tiradores', () => {
  const doc = docWithNamed();
  it('van después de los de la línea por defecto, con clave estable', () => {
    const list = handleList(doc);
    const first = list.findIndex((h) => h.kind === 'named_piezo_point');
    expect(list.slice(first - 3, first).every((h) => h.kind === 'piezo_point')).toBe(true);
    expect(list.filter((h) => h.kind === 'named_piezo_point')).toHaveLength(5);
    expect(handleKey({ kind: 'named_piezo_point', id: 'colgada', index: 1 })).toBe('np-colgada-1');
  });
  it('selección ↔ tirador ↔ posición', () => {
    const h = { kind: 'named_piezo_point', id: 'colgada', index: 2 } as const;
    expect(handleSelection(h)).toEqual({ kind: 'named_piezo_point', id: 'colgada', index: 2 });
    expect(selectionHandle({ kind: 'named_piezo_point', id: 'colgada', index: 2 })).toEqual(h);
    expect(handleWorldPoint(doc, h)).toEqual([60, 10]);
    expect(handleWorldPoint(doc, { kind: 'named_piezo_point', id: 'nada', index: 0 })).toBeNull();
  });
});

describe('gestos', () => {
  it('arrastrar un punto: una sola entrada de historial, x acotada entre vecinos, y la línea por defecto intacta', () => {
    const store = createFakeStore(docWithNamed());
    const d = driver(store);
    const [sx, sy] = toPx(30, 12);
    const [tx, ty] = toPx(75, 12.5);
    d.down(sx, sy);
    expect(store.getState().ui.selection).toEqual({ kind: 'named_piezo_point', id: 'colgada', index: 1 });
    d.move(tx, ty);
    // La vista previa se ve en el documento mostrado, no en el del store.
    const st = d.state;
    expect(st.mode === 'drag' && st.preview?.kind).toBe('named_piezo_point');
    expect(lineOf(store, 'colgada')).toEqual([[0, 14], [30, 12], [60, 10]]);
    if (st.mode === 'drag') expect(applyPreview(store.getState().doc, st.preview).water?.piezometrics?.[0]?.line[1]).toEqual([59.999, 12.5]);
    d.up(tx, ty);
    expect(lineOf(store, 'colgada')).toEqual([[0, 14], [59.999, 12.5], [60, 10]]);
    expect(lineOf(store, 'otra')).toEqual([[0, 3], [60, 3]]);
    expect(store.getState().doc.water?.piezometric_line).toEqual([[0, 8], [30, 8], [60, 6]]);
    expect(store.past).toHaveLength(1);
  });

  it('un clic sin mover solo selecciona y no deja historial', () => {
    const store = createFakeStore(docWithNamed());
    const d = driver(store);
    const [sx, sy] = toPx(30, 12);
    d.down(sx, sy);
    d.up(sx, sy);
    expect(store.past).toHaveLength(0);
    expect(store.getState().ui.selection).toEqual({ kind: 'named_piezo_point', id: 'colgada', index: 1 });
  });

  it('«Agregar vértice» sobre un tramo inserta un punto y lo selecciona; sobre un tirador solo selecciona', () => {
    const store = createFakeStore(docWithNamed(), { tool: 'add_vertex' });
    const d = driver(store);
    const [qx, qy] = toPx(45, 11);
    d.down(qx, qy - 3);
    const line = lineOf(store, 'colgada') ?? [];
    expect(line).toHaveLength(4);
    expect(line[2]![0]).toBeCloseTo(45, 1);
    expect(line[2]![1]).toBeCloseTo(11, 1);
    expect(store.getState().ui.selection).toEqual({ kind: 'named_piezo_point', id: 'colgada', index: 2 });
    const [vx, vy] = toPx(0, 3);
    d.down(vx, vy);
    expect(lineOf(store, 'otra')).toHaveLength(2);
  });

  it('con «Seleccionar», pulsar un tramo no inserta nada (no roba el clic)', () => {
    const store = createFakeStore(docWithNamed());
    const d = driver(store);
    const [qx, qy] = toPx(45, 11);
    d.down(qx, qy - 3);
    expect(lineOf(store, 'colgada')).toHaveLength(3);
  });

  it('doble clic quita un punto si quedan 2; con 2 no hace nada', () => {
    const store = createFakeStore(docWithNamed());
    const d = driver(store);
    const [px, py] = toPx(30, 12);
    d.dbl(px, py);
    expect(lineOf(store, 'colgada')).toEqual([[0, 14], [60, 10]]);
    const [ox, oy] = toPx(60, 3);
    store.log.length = 0;
    d.dbl(ox, oy);
    expect(store.log).toEqual([]);
  });
});

describe('teclado', () => {
  const ctx = (sel: Parameters<typeof makeState>[1]) => makeState(docWithNamed(), sel);
  it('las flechas mueven el punto seleccionado un paso de 0,1 y anuncian su posición', () => {
    const r = keyActions(ctx({ selection: { kind: 'named_piezo_point', id: 'colgada', index: 1 } }), key('ArrowUp'));
    expect(r.handled).toBe(true);
    expect(r.actions[0]).toEqual({ type: 'water/piezometric/setLine', id: 'colgada', line: [[0, 14], [30, 12.1], [60, 10]] });
    expect(r.announce).toBe('Punto 2 de la piezométrica «colgada»: x 30,0 m, y 12,1 m');
  });
  it('Supr quita el punto (mínimo 2) y pasa el foco al anterior', () => {
    const r = keyActions(ctx({ selection: { kind: 'named_piezo_point', id: 'colgada', index: 1 } }), key('Delete'));
    expect(r.actions).toEqual([
      { type: 'water/piezometric/setLine', id: 'colgada', line: [[0, 14], [60, 10]] },
      { type: 'ui/select', selection: { kind: 'named_piezo_point', id: 'colgada', index: 0 } },
    ]);
    expect(r.focus).toEqual({ kind: 'named_piezo_point', id: 'colgada', index: 0 });
    const refused = keyActions(ctx({ selection: { kind: 'named_piezo_point', id: 'otra', index: 0 } }), key('Delete'));
    expect(refused).toMatchObject({ handled: true, actions: [], announce: 'No se puede eliminar: la piezométrica «otra» necesita al menos 2 puntos' });
  });
});
