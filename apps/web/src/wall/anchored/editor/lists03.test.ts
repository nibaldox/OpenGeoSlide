// MB3-E-T1 paso 4 · las listas de estratos y de filas (puro): agregar, quitar y mover, con al menos un elemento, y el registro de borradores que los sigue
// al re-indexarse (`drafts03.ts`). Con borradores abiertos: quitar o reordenar no deja un borrador en la ruta equivocada ni uno huérfano.

import { describe, expect, it } from 'vitest';
import type { Doc } from '../../form';
import { withDraft, type DraftMap } from '../../drafts';
import { createDraftRegistry03 } from './drafts03';
import { addItem03, idsAfter03, listOf03, moveItem03, removeItem03, setAt03 } from './lists03';

const strata = (...tops: number[]): Doc => ({ ground: { strata: tops.map((top_depth, i) => ({ name: `e${i + 1}`, top_depth, unit_weight: 18 + i })), water: 'none' } });
const rows = (...depths: number[]): Doc => ({ anchors: { rows: depths.map((depth, i) => ({ depth, inclination: 10 * (i + 1) })) } });
const names = (doc: Doc): unknown[] => listOf03(doc, 'ground.strata').map((s) => (s as { name: string }).name);

describe('setAt03', () => {
  it('escribe una ruta sin cambiar el original y quita con undefined', () => {
    const doc = strata(0, 4);
    const next = setAt03(doc, 'ground.strata[1].unit_weight', 20);
    expect(listOf03(next, 'ground.strata')[1]).toMatchObject({ unit_weight: 20 });
    expect(listOf03(doc, 'ground.strata')[1]).toMatchObject({ unit_weight: 19 });
    expect(listOf03(setAt03(next, 'ground.strata[1].unit_weight', undefined), 'ground.strata')[1]).toEqual({ name: 'e2', top_depth: 4 });
    expect(setAt03(doc, 'wall.height', 10)).toMatchObject({ wall: { height: 10 } });
    expect(setAt03(doc, 'wall.height', undefined)).toBe(doc);
  });
});

describe('addItem03, removeItem03, moveItem03', () => {
  it('agregar pone un elemento vacío al final', () => {
    expect(listOf03(addItem03(strata(0, 4), 'ground.strata'), 'ground.strata')).toHaveLength(3);
    expect(listOf03(addItem03(strata(0, 4), 'ground.strata'), 'ground.strata')[2]).toEqual({});
    expect(listOf03(addItem03({}, 'anchors.rows'), 'anchors.rows')).toEqual([{}]);
  });

  it('quitar deja al menos un elemento', () => {
    expect(listOf03(removeItem03(strata(0), 'ground.strata', 0, 'top_depth'), 'ground.strata')).toHaveLength(1);
    expect(names(removeItem03(strata(0, 4, 8), 'ground.strata', 1, 'top_depth'))).toEqual(['e1', 'e3']);
  });

  it('quitar el primer estrato deja al siguiente empezando en 0 (el contrato lo fija)', () => {
    const next = removeItem03(strata(0, 4, 8), 'ground.strata', 0, 'top_depth');
    expect(listOf03(next, 'ground.strata').map((s) => (s as { top_depth: number }).top_depth)).toEqual([0, 8]);
    expect(names(next)).toEqual(['e2', 'e3']);
  });

  it('mover intercambia los elementos y deja cada profundidad en su lugar (el orden de profundidades no cambia)', () => {
    const up = moveItem03(strata(0, 4, 8), 'ground.strata', 1, -1, 'top_depth');
    expect(names(up)).toEqual(['e2', 'e1', 'e3']);
    expect(listOf03(up, 'ground.strata').map((s) => (s as { top_depth: number }).top_depth)).toEqual([0, 4, 8]);
    const down = moveItem03(rows(2, 5, 8), 'anchors.rows', 0, 1, 'depth');
    expect(listOf03(down, 'anchors.rows')).toEqual([
      { depth: 2, inclination: 20 },
      { depth: 5, inclination: 10 },
      { depth: 8, inclination: 30 },
    ]);
  });

  it('una profundidad que falta sigue faltando en su lugar', () => {
    const doc: Doc = { anchors: { rows: [{ depth: 2, inclination: 10 }, { inclination: 20 }] } };
    expect(listOf03(moveItem03(doc, 'anchors.rows', 0, 1, 'depth'), 'anchors.rows')).toEqual([{ depth: 2, inclination: 20 }, { inclination: 10 }]);
  });

  it('mover más allá de los extremos no cambia nada', () => {
    const doc = strata(0, 4);
    expect(moveItem03(doc, 'ground.strata', 0, -1, 'top_depth')).toBe(doc);
    expect(moveItem03(doc, 'ground.strata', 1, 1, 'top_depth')).toBe(doc);
  });

  it('no cambia el documento de entrada', () => {
    const doc = strata(0, 4, 8);
    const before = JSON.stringify(doc);
    removeItem03(doc, 'ground.strata', 1, 'top_depth');
    moveItem03(doc, 'ground.strata', 0, 1, 'top_depth');
    addItem03(doc, 'ground.strata');
    expect(JSON.stringify(doc)).toBe(before);
  });
});

describe('idsAfter03: la identidad de cada elemento sigue al elemento', () => {
  it('agregar, quitar y mover', () => {
    expect(idsAfter03(['a', 'b'], { kind: 'add' }, () => 'c')).toEqual(['a', 'b', 'c']);
    expect(idsAfter03(['a', 'b', 'c'], { kind: 'remove', index: 1 }, () => 'x')).toEqual(['a', 'c']);
    expect(idsAfter03(['a', 'b', 'c'], { kind: 'move', index: 2, delta: -1 }, () => 'x')).toEqual(['a', 'c', 'b']);
    expect(idsAfter03(['a'], { kind: 'remove', index: 0 }, () => 'x')).toEqual(['a']);
  });
});

describe('createDraftRegistry03: los borradores abiertos siguen a su elemento', () => {
  /** Un `onDraft` como el de WallApp: `withDraft` sobre un registro. */
  function page() {
    let map: DraftMap = {};
    const onDraft = (key: string, label: string, text: string | null): void => {
      map = withDraft(map, key, label, text);
    };
    return { onDraft, keys: () => Object.keys(map).sort(), text: (key: string) => map[key]?.text };
  }

  it('cada elemento anuncia sus borradores con su ruta; al anunciar de nuevo con otra ruta, la anterior se retira', () => {
    const p = page();
    const reg = createDraftRegistry03(p.onDraft);
    reg.report('s2', 'ground.strata[1].unit_weight', 'γ', 'abc');
    expect(p.keys()).toEqual(['ground.strata[1].unit_weight']);
    reg.report('s2', 'ground.strata[1].unit_weight', 'γ', null);
    reg.report('s2', 'ground.strata[0].unit_weight', 'γ', 'abc');
    expect(p.keys()).toEqual(['ground.strata[0].unit_weight']);
  });

  it('quitar un elemento (sin que React corra sus limpiezas) retira sus borradores y deja los de los demás', () => {
    const p = page();
    const reg = createDraftRegistry03(p.onDraft);
    reg.report('a', 'ground.strata[0].unit_weight', 'γ', 'x1');
    reg.report('b', 'ground.strata[1].unit_weight', 'γ', 'x2');
    reg.report('b', 'ground.strata[1].friction_angle', 'φ', 'x3');
    reg.report('c', 'ground.strata[2].unit_weight', 'γ', 'x4');
    reg.drop('b');
    expect(p.keys()).toEqual(['ground.strata[0].unit_weight', 'ground.strata[2].unit_weight']);
  });

  it('en cualquier orden de limpiezas y altas, mover o quitar deja cada borrador en la ruta nueva de su elemento', () => {
    // El estrato «b» tenía su borrador en [1] y pasa a [0] (otro pasa a [1] sin borrador): las limpiezas y altas llegan en el orden de la pasada de efectos de la prueba.
    for (const order of [['cleanup-a', 'cleanup-b', 'mount-b', 'mount-a'], ['cleanup-a', 'mount-a', 'cleanup-b', 'mount-b'], ['cleanup-b', 'mount-b', 'cleanup-a', 'mount-a']]) {
      const p = page();
      const reg = createDraftRegistry03(p.onDraft);
      reg.report('b', 'ground.strata[1].unit_weight', 'γ', '1,x');
      const steps: Record<string, () => void> = {
        'cleanup-a': () => reg.report('a', 'ground.strata[0].unit_weight', 'γ', null),
        'cleanup-b': () => reg.report('b', 'ground.strata[1].unit_weight', 'γ', null),
        'mount-b': () => reg.report('b', 'ground.strata[0].unit_weight', 'γ', '1,x'),
        'mount-a': () => reg.report('a', 'ground.strata[1].unit_weight', 'γ', null),
      };
      for (const step of order) (steps[step] as () => void)();
      expect(p.keys(), order.join(' ')).toEqual(['ground.strata[0].unit_weight']);
      expect(p.text('ground.strata[0].unit_weight')).toBe('1,x');
    }
  });

  it('el borrador de otro elemento no se retira con la limpieza de uno que ya no es su dueño', () => {
    const p = page();
    const reg = createDraftRegistry03(p.onDraft);
    reg.report('a', 'ground.strata[0].unit_weight', 'γ', 'x');
    reg.report('b', 'ground.strata[0].unit_weight', 'γ', 'y');
    reg.report('a', 'ground.strata[0].unit_weight', 'γ', null);
    expect(p.text('ground.strata[0].unit_weight')).toBe('y');
  });
});
