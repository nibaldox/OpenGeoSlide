// AG WEB-agua (F10.10): el panel de agua con piezométricas con nombre y grillas de presiones, con los paneles reales sobre el renderizador
// mínimo (`hookHarness.ts`). Reglas de referencias: renombrar actualiza en cascada; borrar una fuente en uso se bloquea (precedente de `material/remove`).
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { PoreGrid } from '../../engine/types';
import { createEditorStore } from '../state';
import { baseDoc, mat } from '../state/testFixtures';
import { TIN_NO_EXTRAPOLATE_TEXT } from '../state/waterNamed';
import type { EditorStore, ModelDoc } from '../types';
import { getPendingDrafts } from './forms';
import { changeEvent, keyEvent, mount, type Mounted } from './hookHarness';
import { DocEpochContext } from './useStoreSelector';
import { WaterPanel } from './WaterPanel';

type Node = { props: Record<string, any> };
const grid = (id = 'g1', extra: Partial<PoreGrid> = {}): PoreGrid => ({ id, quantity: 'total_head', points: [[0, 0, 5], [10, 0, 4], [5, 8, 3]], interpolation: 'tin', ...extra });
const doc10 = (patch: (d: ModelDoc) => void = () => undefined): ModelDoc => {
  const d = structuredClone(baseDoc()) as ModelDoc;
  d.version = '0.10';
  patch(d);
  return d;
};
const withLines = (d: ModelDoc): void => {
  d.water = { ...d.water, piezometrics: [{ id: 'colgada', line: [[0, 8], [10, 7], [20, 6]] }, { id: 'otra', line: [[0, 3], [20, 3]] }] };
};

const mountPanel = (store: EditorStore): Mounted => mount(() => createElement(DocEpochContext as never, { value: store.getState().docEpoch }, createElement(WaterPanel as never, { store })));
const type = (m: Mounted, n: Node, v: string): void => m.act(() => n.props.onChange(changeEvent(v)));
const enter = (m: Mounted, n: Node): void => m.act(() => n.props.onKeyDown(keyEvent('Enter')));
const escape = (m: Mounted, n: Node): void => m.act(() => n.props.onKeyDown(keyEvent('Escape')));
const click = (m: Mounted, n: Node): void => m.act(() => n.props.onClick());
const choose = (m: Mounted, label: string, v: string): void => m.act(() => m.byLabel(label).props.onChange(changeEvent(v)));
const disabled = (n: Node): boolean => n.props.disabled === true;
/** Elige un archivo en un `<input type="file">` y espera la lectura. */
async function pick(m: Mounted, label: string, name: string, text: string | Uint8Array): Promise<void> {
  const input = m.byLabel(label);
  // El panel lee los bytes del archivo (UTF-8 estricto, como la CLI y el wheel; PUL-1, W-03).
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
  const ev = { target: { files: [{ name, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }], value: name } };
  await input.props.onChange(ev);
  m.act(() => undefined);
}
const CSV = 'x,y,v\n0,0,12\n50,0,9\n25,10,11\n0,10,13\n';

describe('piezométricas con nombre: crear, renombrar, editar, borrar', () => {
  it('sin líneas con nombre ofrece «Crear piezométrica con nombre»; crea una con id libre y la selecciona', () => {
    const store = createEditorStore(doc10());
    const m = mountPanel(store);
    expect(m.text()).toContain('Piezométricas con nombre');
    click(m, m.byText('button', 'Crear piezométrica con nombre'));
    const lines = store.getState().doc.water?.piezometrics;
    expect(lines?.map((l) => l.id)).toEqual(['linea']);
    expect(lines?.[0]?.line).toHaveLength(2);
    expect(store.getState().doc.water?.piezometric_line).toEqual(baseDoc().water?.piezometric_line); // la por defecto no se toca
    click(m, m.byText('button', 'Crear piezométrica con nombre'));
    expect(store.getState().doc.water?.piezometrics?.map((l) => l.id)).toEqual(['linea', 'linea2']);
    store.undo();
    expect(store.getState().doc.water?.piezometrics?.map((l) => l.id)).toEqual(['linea']);
  });

  it('un modelo imperial sin γw fija 62,4 pcf al crear la primera línea con nombre, en el mismo paso deshacible', () => {
    const d = doc10((x) => {
      x.units = 'imperial';
      delete x.water?.unit_weight;
      delete x.water?.piezometric_line;
    });
    const store = createEditorStore(d);
    const m = mountPanel(store);
    click(m, m.byText('button', 'Crear piezométrica con nombre'));
    expect(store.getState().doc.water?.unit_weight).toBeCloseTo(62.4, 1);
    store.undo();
    expect(store.getState().doc.water?.piezometrics).toBeUndefined();
    expect(store.getState().doc.water?.unit_weight).toBeUndefined();
  });

  it('lista cada línea con su id y sus puntos', () => {
    const m = mountPanel(createEditorStore(doc10(withLines)));
    expect(m.byPath('/water/piezometrics/0/id').props.value).toBe('colgada');
    expect(m.byPath('/water/piezometrics/1/id').props.value).toBe('otra');
    expect(m.byPath('/water/piezometrics/0/line/2/x').props.value).toBe('20');
    expect(m.byPath('/water/piezometrics/0/line/2/y').props.value).toBe('6');
  });

  it('renombrar: confirmar el id lo cambia y actualiza el material que la usa', () => {
    const d = doc10((x) => {
      withLines(x);
      x.materials = [mat('m1', { piezometric: 'colgada' }), mat('m2')];
    });
    const store = createEditorStore(d);
    const m = mountPanel(store);
    type(m, m.byPath('/water/piezometrics/0/id'), 'napa');
    enter(m, m.byPath('/water/piezometrics/0/id'));
    expect(store.getState().doc.water?.piezometrics?.map((l) => l.id)).toEqual(['napa', 'otra']);
    expect(store.getState().doc.materials[0]?.piezometric).toBe('napa');
    expect(m.byPath('/water/piezometrics/0/id').props.value).toBe('napa');
  });

  it('un id vacío, «dry» o repetido no se aplica: error visible, campo inválido y borrador pendiente; Esc lo descarta', () => {
    const store = createEditorStore(doc10(withLines));
    const m = mountPanel(store);
    const before = JSON.stringify(store.getState().doc.water);
    for (const [bad, re] of [['', /vacío/], ['dry', /reservado/], ['otra', /Ya existe/]] as const) {
      type(m, m.byPath('/water/piezometrics/0/id'), bad);
      enter(m, m.byPath('/water/piezometrics/0/id'));
      expect(m.byPath('/water/piezometrics/0/id').props['aria-invalid'], bad).toBe(true);
      expect(m.text()).toMatch(re);
      expect(JSON.stringify(store.getState().doc.water)).toBe(before);
      expect(getPendingDrafts(store).length).toBeGreaterThan(0);
    }
    escape(m, m.byPath('/water/piezometrics/0/id'));
    expect(m.byPath('/water/piezometrics/0/id').props.value).toBe('colgada');
    expect(getPendingDrafts(store)).toEqual([]);
  });

  it('editar un punto: confirmar x e y reemplaza la línea; un orden de x inválido no se aplica', () => {
    const store = createEditorStore(doc10(withLines));
    const m = mountPanel(store);
    type(m, m.byPath('/water/piezometrics/0/line/1/y'), '7,5');
    enter(m, m.byPath('/water/piezometrics/0/line/1/y'));
    expect(store.getState().doc.water?.piezometrics?.[0]?.line[1]).toEqual([10, 7.5]);
    const before = JSON.stringify(store.getState().doc.water);
    type(m, m.byPath('/water/piezometrics/0/line/1/x'), '25'); // pasa del punto 3 (x = 20)
    enter(m, m.byPath('/water/piezometrics/0/line/1/x'));
    expect(m.byPath('/water/piezometrics/0/line/2/x').props['aria-invalid']).toBe(true);
    expect(getPendingDrafts(store).length).toBeGreaterThan(0);
    expect(JSON.stringify(store.getState().doc.water)).toBe(before);
  });

  it('enfocar un punto lo selecciona en el lienzo (named_piezo_point)', () => {
    const store = createEditorStore(doc10(withLines));
    const m = mountPanel(store);
    m.act(() => m.byPath('/water/piezometrics/1/line/0/x').props.onFocus());
    expect(store.getState().ui.selection).toEqual({ kind: 'named_piezo_point', id: 'otra', index: 0 });
  });

  it('«Agregar punto» y «Quitar» con el mínimo de 2 puntos', () => {
    const store = createEditorStore(doc10(withLines));
    const m = mountPanel(store);
    click(m, m.byLabel('Agregar un punto a la piezométrica «otra»'));
    expect(store.getState().doc.water?.piezometrics?.[1]?.line).toHaveLength(3);
    expect(disabled(m.byLabel('Quitar el punto 1 de la piezométrica «otra»'))).toBe(false);
    click(m, m.byLabel('Quitar el punto 3 de la piezométrica «otra»'));
    expect(store.getState().doc.water?.piezometrics?.[1]?.line).toHaveLength(2);
    expect(disabled(m.byLabel('Quitar el punto 1 de la piezométrica «otra»'))).toBe(true);
    expect(m.byLabel('Quitar el punto 1 de la piezométrica «otra»').props.title).toBe('Mínimo 2 puntos');
  });

  it('borrar: una línea en uso por un material queda deshabilitada con el motivo; una sin uso se borra', () => {
    const d = doc10((x) => {
      withLines(x);
      x.materials = [mat('m1', { piezometric: 'colgada' }), mat('m2')];
    });
    const store = createEditorStore(d);
    const m = mountPanel(store);
    const used = m.byLabel('Borrar la piezométrica «colgada»');
    expect(disabled(used)).toBe(true);
    expect(used.props.title).toContain('«m1»');
    expect(used.props.title).toContain('cambie esa fuente');
    click(m, m.byLabel('Borrar la piezométrica «otra»'));
    expect(store.getState().doc.water?.piezometrics?.map((l) => l.id)).toEqual(['colgada']);
  });
});

describe('grillas de presiones: importar CSV', () => {
  it('importa un CSV x,y,v con cantidad y tin preseleccionados, y lo agrega al documento', async () => {
    const store = createEditorStore(doc10());
    const m = mountPanel(store);
    expect(m.byLabel('Interpolación de la grilla nueva').props.value).toBe('tin');
    expect(m.byLabel('Cantidad de la grilla nueva').props.value).toBe('total_head');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(true); // sin archivo
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'piezo.csv', CSV);
    expect(m.text()).toContain('piezo.csv');
    expect(m.text()).toContain('4 puntos');
    type(m, m.byLabel('Id de la grilla nueva'), 'malla');
    choose(m, 'Cantidad de la grilla nueva', 'pressure_head');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(false);
    click(m, m.byText('button', 'Importar grilla'));
    expect(store.getState().doc.water?.pore_grids).toEqual([
      { id: 'malla', quantity: 'pressure_head', points: [[0, 0, 12], [50, 0, 9], [25, 10, 11], [0, 10, 13]], interpolation: 'tin' },
    ]);
    expect(store.getState().doc.version).toBe('0.10');
    expect(store.getState().ui.selection).toEqual({ kind: 'pore_grid', id: 'malla' });
    // El formulario queda vacío para la siguiente importación.
    expect(m.byLabel('Id de la grilla nueva').props.value).toBe('');
    store.undo();
    expect(store.getState().doc.water?.pore_grids).toBeUndefined();
  });

  it('el id sugerido es libre; un id repetido o vacío bloquea «Importar grilla» con el motivo', async () => {
    const store = createEditorStore(doc10((x) => {
      x.water = { ...x.water, pore_grids: [grid('malla')] };
    }));
    const m = mountPanel(store);
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'a.csv', CSV);
    expect(m.byLabel('Id de la grilla nueva').props.value).toBe('malla2');
    type(m, m.byLabel('Id de la grilla nueva'), 'malla');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(true);
    expect(m.text()).toMatch(/Ya existe una grilla con el id «malla»/);
    type(m, m.byLabel('Id de la grilla nueva'), '');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(true);
    expect(m.text()).toMatch(/no puede estar vacío/);
  });

  it('un CSV con filas inválidas muestra los errores con su línea y no se puede importar', async () => {
    const store = createEditorStore(doc10());
    const m = mountPanel(store);
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'mal.csv', 'x,y,v\n0,0,1\n1,a,2\n3,3\n');
    expect(m.text()).toContain('Línea 3: la columna y no es un número finito');
    expect(m.text()).toContain('Línea 4: se esperan 3 columnas');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(true);
  });

  it('un archivo que no es UTF-8 (UTF-16, Latin-1) da el error de la codificación y no se puede importar (W-03)', async () => {
    const store = createEditorStore(doc10());
    const m = mountPanel(store);
    const latin1 = Uint8Array.from([...Array.from('# ca', (c) => c.charCodeAt(0)), 0xf1, ...Array.from('a\n0,0,1\n1,0,2\n0,1,3\n', (c) => c.charCodeAt(0))]);
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'latin1.csv', latin1);
    expect(m.text()).toContain('El archivo no es UTF-8.');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(true);
    const utf16 = Uint8Array.from([0xff, 0xfe, ...Array.from('0,0,1\n', (c) => [c.charCodeAt(0), 0]).flat()]);
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'utf16.csv', utf16);
    expect(m.text()).toContain('El archivo no es UTF-8.');
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'ok.csv', '# caña\n0,0,1\n1,0,2\n0,1,3\n');
    expect(m.text()).not.toContain('no es UTF-8');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(false);
  });

  it('valida como F10.4: menos de 3 puntos, colineales y duplicados (los textos del motor)', async () => {
    const store = createEditorStore(doc10());
    const m = mountPanel(store);
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'a.csv', '0,0,1\n1,1,2\n');
    expect(m.text()).toContain('necesita al menos 3 puntos no colineales, no 2');
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'b.csv', '0,0,1\n1,1,2\n2,2,3\n');
    expect(m.text()).toContain('todos sus puntos sobre una recta');
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'c.csv', '0,0,1\n0,0,2\n2,5,3\n');
    expect(m.text()).toContain('dos puntos con el mismo (x, y)');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(true);
    expect(store.getState().doc.water?.pore_grids).toBeUndefined();
  });

  it('extrapolate solo con tps: con tin la opción está deshabilitada y se explica con el texto del contrato', async () => {
    const store = createEditorStore(doc10());
    const m = mountPanel(store);
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'a.csv', CSV);
    expect(m.byLabel('Fuera de la envolvente de la grilla nueva').props.value).toBe('error');
    const ext = m.find((n) => n.type === 'option' && n.props.value === 'extrapolate')!;
    expect(ext.props.disabled).toBe(true);
    expect(m.text()).toContain(TIN_NO_EXTRAPOLATE_TEXT);
    choose(m, 'Interpolación de la grilla nueva', 'tps');
    expect(m.find((n) => n.type === 'option' && n.props.value === 'extrapolate')!.props.disabled).toBeFalsy();
    choose(m, 'Fuera de la envolvente de la grilla nueva', 'extrapolate');
    type(m, m.byLabel('Id de la grilla nueva'), 'g');
    click(m, m.byText('button', 'Importar grilla'));
    expect(store.getState().doc.water?.pore_grids?.[0]).toMatchObject({ id: 'g', interpolation: 'tps', outside: 'extrapolate' });
    // Volver a tin con extrapolate elegido restablece la política a error.
  });

  it('pasar a tin con extrapolate elegido restablece «error»', async () => {
    const m = mountPanel(createEditorStore(doc10()));
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'a.csv', CSV);
    choose(m, 'Interpolación de la grilla nueva', 'tps');
    choose(m, 'Fuera de la envolvente de la grilla nueva', 'extrapolate');
    choose(m, 'Interpolación de la grilla nueva', 'tin');
    expect(m.byLabel('Fuera de la envolvente de la grilla nueva').props.value).toBe('error');
  });

  it('tps admite hasta 2000 puntos: con más, el texto sugiere tin', async () => {
    const rows = Array.from({ length: 2001 }, (_, i) => `${i},${(i * 7) % 13},${i % 5}`).join('\n');
    const m = mountPanel(createEditorStore(doc10()));
    await pick(m, 'Archivo CSV de la grilla (x,y,v)', 'big.csv', rows);
    choose(m, 'Interpolación de la grilla nueva', 'tps');
    expect(m.text()).toContain('tps admite hasta 2000: usa tin o reduce los puntos');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(true);
    choose(m, 'Interpolación de la grilla nueva', 'tin');
    expect(disabled(m.byText('button', 'Importar grilla'))).toBe(false);
  });
});

describe('grillas de presiones: editar y borrar', () => {
  const withGrids = (d: ModelDoc): void => {
    d.water = { ...d.water, pore_grids: [grid('g1'), grid('g2', { quantity: 'pore_pressure', interpolation: 'tps' })] };
  };

  it('lista cada grilla con su id, su cantidad y su interpolación', () => {
    const m = mountPanel(createEditorStore(doc10(withGrids)));
    expect(m.byPath('/water/pore_grids/0/id').props.value).toBe('g1');
    expect(m.byLabel('Cantidad de la grilla «g2»').props.value).toBe('pore_pressure');
    expect(m.byLabel('Interpolación de la grilla «g2»').props.value).toBe('tps');
    expect(m.text()).toContain('3 puntos');
  });

  it('cambiar la cantidad, la interpolación y la política fuera de la envolvente actualiza la grilla', () => {
    const store = createEditorStore(doc10(withGrids));
    const m = mountPanel(store);
    choose(m, 'Cantidad de la grilla «g1»', 'pressure_head');
    expect(store.getState().doc.water?.pore_grids?.[0]?.quantity).toBe('pressure_head');
    choose(m, 'Interpolación de la grilla «g1»', 'tps');
    choose(m, 'Fuera de la envolvente de la grilla «g1»', 'extrapolate');
    expect(store.getState().doc.water?.pore_grids?.[0]).toMatchObject({ interpolation: 'tps', outside: 'extrapolate' });
    // Volver a tin quita extrapolate en el mismo paso (el contrato: tin no extrapola).
    choose(m, 'Interpolación de la grilla «g1»', 'tin');
    expect(store.getState().doc.water?.pore_grids?.[0]?.outside).toBeUndefined();
    expect(store.getState().doc.water?.pore_grids?.[0]?.interpolation).toBe('tin');
  });

  it('renombrar la grilla actualiza en cascada el material que la usa', () => {
    const d = doc10((x) => {
      withGrids(x);
      x.materials = [mat('m1', { pore_grid: 'g1' }), mat('m2')];
    });
    const store = createEditorStore(d);
    const m = mountPanel(store);
    type(m, m.byPath('/water/pore_grids/0/id'), 'malla');
    enter(m, m.byPath('/water/pore_grids/0/id'));
    expect(store.getState().doc.water?.pore_grids?.map((g) => g.id)).toEqual(['malla', 'g2']);
    expect(store.getState().doc.materials[0]?.pore_grid).toBe('malla');
    type(m, m.byPath('/water/pore_grids/1/id'), 'malla');
    enter(m, m.byPath('/water/pore_grids/1/id'));
    expect(m.byPath('/water/pore_grids/1/id').props['aria-invalid']).toBe(true);
    expect(store.getState().doc.water?.pore_grids?.[1]?.id).toBe('g2');
  });

  it('edita un punto de la tabla (x, y, v); un valor inválido o un duplicado no se aplica', () => {
    const store = createEditorStore(doc10(withGrids));
    const m = mountPanel(store);
    type(m, m.byPath('/water/pore_grids/0/points/1/v'), '4,5');
    enter(m, m.byPath('/water/pore_grids/0/points/1/v'));
    expect(store.getState().doc.water?.pore_grids?.[0]?.points[1]).toEqual([10, 0, 4.5]);
    const before = JSON.stringify(store.getState().doc.water);
    type(m, m.byPath('/water/pore_grids/0/points/1/x'), '0'); // duplica el punto 1: (0, 0)
    enter(m, m.byPath('/water/pore_grids/0/points/1/x'));
    expect(m.text()).toContain('el mismo (x, y)');
    expect(JSON.stringify(store.getState().doc.water)).toBe(before);
    type(m, m.byPath('/water/pore_grids/0/points/2/y'), 'abc');
    enter(m, m.byPath('/water/pore_grids/0/points/2/y'));
    expect(m.byPath('/water/pore_grids/0/points/2/y').props['aria-invalid']).toBe(true);
    expect(JSON.stringify(store.getState().doc.water)).toBe(before);
  });

  it('«Quitar punto» no deja menos de 3 puntos', () => {
    const store = createEditorStore(doc10((x) => {
      x.water = { ...x.water, pore_grids: [grid('g1', { points: [[0, 0, 5], [10, 0, 4], [5, 8, 3], [9, 9, 1]] })] };
    }));
    const m = mountPanel(store);
    click(m, m.byLabel('Quitar el punto 4 de la grilla «g1»'));
    expect(store.getState().doc.water?.pore_grids?.[0]?.points).toHaveLength(3);
    expect(disabled(m.byLabel('Quitar el punto 1 de la grilla «g1»'))).toBe(true);
  });

  it('reemplazar los puntos desde un CSV conserva el id y la configuración', async () => {
    const store = createEditorStore(doc10(withGrids));
    const m = mountPanel(store);
    await pick(m, 'Reemplazar los puntos de la grilla «g2» desde un CSV', 'nuevo.csv', CSV);
    const g = store.getState().doc.water?.pore_grids?.[1];
    expect(g).toMatchObject({ id: 'g2', quantity: 'pore_pressure', interpolation: 'tps' });
    expect(g?.points).toHaveLength(4);
  });

  it('un CSV inválido al reemplazar muestra el error y no cambia la grilla', async () => {
    const store = createEditorStore(doc10(withGrids));
    const m = mountPanel(store);
    const before = JSON.stringify(store.getState().doc.water);
    await pick(m, 'Reemplazar los puntos de la grilla «g2» desde un CSV', 'mal.csv', '0,0,1\n1,1,2\n');
    expect(m.text()).toContain('necesita al menos 3 puntos no colineales, no 2');
    expect(JSON.stringify(store.getState().doc.water)).toBe(before);
  });

  it('mostrar en el lienzo selecciona la grilla; borrar: bloqueada si un material la usa, y si no, la quita', () => {
    const d = doc10((x) => {
      withGrids(x);
      x.materials = [mat('m1', { pore_grid: 'g1' }), mat('m2')];
    });
    const store = createEditorStore(d);
    const m = mountPanel(store);
    click(m, m.byLabel('Mostrar la grilla «g2» en el lienzo'));
    expect(store.getState().ui.selection).toEqual({ kind: 'pore_grid', id: 'g2' });
    const used = m.byLabel('Borrar la grilla «g1»');
    expect(disabled(used)).toBe(true);
    expect(used.props.title).toContain('cambie su fuente de presión');
    click(m, m.byLabel('Borrar la grilla «g2»'));
    expect(store.getState().doc.water?.pore_grids?.map((g) => g.id)).toEqual(['g1']);
    expect(store.getState().ui.selection).toEqual({ kind: 'none' });
  });
});

describe('la línea por defecto sigue igual', () => {
  it('conserva sus controles y su tabla, y no se mezcla con las líneas con nombre', () => {
    const store = createEditorStore(doc10(withLines));
    const m = mountPanel(store);
    expect(m.byPath('/water/piezometric_line/0/x').props.value).toBe('0');
    expect(m.byText('button', 'Quitar piezométrica')).toBeDefined();
    type(m, m.byPath('/water/piezometric_line/0/y'), '5,5');
    enter(m, m.byPath('/water/piezometric_line/0/y'));
    expect(store.getState().doc.water?.piezometric_line?.[0]).toEqual([0, 5.5]);
    expect(store.getState().doc.water?.piezometrics).toHaveLength(2);
  });
});
