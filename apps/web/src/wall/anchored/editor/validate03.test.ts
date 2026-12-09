// MB3-E-T1 paso 2 · `validateLocal03` sin el motor: es una lista en el orden del motor, no da datos que faltan, no lanza con basura y no cambia su entrada.

import { describe, expect, it } from 'vitest';
import type { Doc } from '../../form';
import base from '../fixtures/tres_filas_napa_basal.ogw.json';
import { skeleton03 } from './skeleton03';
import { validateLocal03 } from './validate03';

const doc = (): Doc => JSON.parse(JSON.stringify(base)) as Doc;

describe('validateLocal03', () => {
  it('el documento publicado y el esqueleto no dan incidencias (lo que falta no es un error)', () => {
    expect(validateLocal03(doc())).toEqual([]);
    expect(validateLocal03(skeleton03())).toEqual([]);
  });

  it('da una lista: varios errores, en el orden del motor (el primero es el que daría el motor)', () => {
    const d = doc();
    (d.anchors as { min_cover: number }).min_cover = -1;
    (d.meta as { title: string }).title = '';
    (d.ground as { strata: { unit_weight: number }[] }).strata[1]!.unit_weight = 0;
    const issues = validateLocal03(d);
    expect(issues.map((i) => i.path)).toEqual(['meta.title', 'ground.strata[1].unit_weight', 'anchors.min_cover']);
  });

  it('un campo con dos reglas da solo la primera, como el motor (profundidad 0 es «mayor que 0», no «menor que H»)', () => {
    const d = doc();
    (d.anchors as { rows: { depth: number }[] }).rows[0]!.depth = 0;
    expect(validateLocal03(d)).toEqual([{ path: 'anchors.rows[0].depth', message: 'debe ser mayor que 0' }]);
  });

  it('no cambia el documento que recibe', () => {
    const d = doc();
    (d.wall as { height: number }).height = -2;
    const before = JSON.stringify(d);
    validateLocal03(d);
    expect(JSON.stringify(d)).toBe(before);
  });

  it('con valores de otro tipo, o con secciones que no son objetos, no lanza (lo dice el esquema del motor)', () => {
    const garbage: Doc[] = [
      {},
      { wall: 3, ground: 'x', anchors: [], meta: null, structure: 1, basal: [] },
      { wall: { height: 'diez', embedment: [] }, ground: { strata: 'x', water: 7, surcharge: [] }, anchors: { rows: [null, 3, { depth: 'a' }], tendon: 5, bond: 'x', unbonded: 1 } },
      { ground: { strata: [null, 4, { top_depth: 'x' }], water: { table_depth: 'x' } }, anchors: { rows: [{ bond: 3, unbonded: 'x' }], bond: { ultimate_transfer: { table: 'fhwa_table_6' } } }, structure: { catalog: [null, 1] } },
    ];
    for (const g of garbage) expect(() => validateLocal03(g)).not.toThrow();
  });

  it('un valor que no es un número no es una incidencia de rango: lo dice el esquema', () => {
    const d = doc();
    (d.wall as Record<string, unknown>).height = '10';
    expect(validateLocal03(d)).toEqual([]);
  });
});
