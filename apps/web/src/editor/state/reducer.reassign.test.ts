// MB-E33.10.g: reasignar la región del muro sigue permitido, y el reductor deja el anuncio: «La región del muro quedó con «{nombre}»: el muro ya no está
// en el modelo y el FS es el de ese material.» (el lector de pantalla lo oye y el aviso informativo lo muestra). Si el muro sigue en otra región
// (por ejemplo, después de «Dividir región»), el anuncio no dice que ya no está.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import type { EditorState, ModelDoc } from '../types';
import { redo, undo } from './history';
import { createInitialState, reduce } from './reducer';
import { baseDoc, mat, square } from './testFixtures';

const wall = (over: Partial<Material> = {}): Material => ({ id: RIGID_MATERIAL_ID, name: RIGID_NAME, model: 'mohr_coulomb', unit_weight: 24, cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION, ...over });
const withWall = (regions: ModelDoc['regions'], m: Material = wall()): ModelDoc => ({ ...baseDoc(), version: '0.3', materials: [mat('m1', { name: 'Arena de relleno' }), m], regions });
const ONE = withWall([{ material: 'm1', polygon: square(0, 0, 10, 10) }, { material: RIGID_MATERIAL_ID, polygon: square(10, 0, 20, 10) }]);
const fresh = (doc: ModelDoc): EditorState => createInitialState(doc, 'talud.ogs.json');
const reassign = (s: EditorState, regionIndex: number, materialId: string): EditorState => reduce(s, { type: 'region/setMaterial', regionIndex, materialId });

describe('MB-E33.10.g · reasignar la región del muro', () => {
  it('el anuncio es el del contrato, con el nombre del material', () => {
    const next = reassign(fresh(ONE), 1, 'm1');
    expect(next.doc.regions[1]!.material).toBe('m1');
    expect(next.announcement).toEqual({ n: 1, text: 'La región del muro quedó con «Arena de relleno»: el muro ya no está en el modelo y el FS es el de ese material.' });
  });

  it('con el muro por propiedades (otro id y nombre) también', () => {
    const doc = withWall([{ material: 'm1', polygon: square(0, 0, 10, 10) }, { material: 'pantalla', polygon: square(10, 0, 20, 10) }], wall({ id: 'pantalla', name: 'Pantalla' }));
    expect(reassign(fresh(doc), 1, 'm1').announcement?.text).toContain('La región del muro quedó con «Arena de relleno»');
  });

  it('si el muro sigue en otra región, el anuncio lo dice y no afirma que ya no está', () => {
    const doc = withWall([{ material: 'm1', polygon: square(0, 0, 10, 10) }, { material: RIGID_MATERIAL_ID, polygon: square(10, 0, 15, 10) }, { material: RIGID_MATERIAL_ID, polygon: square(15, 0, 20, 10) }]);
    const text = reassign(fresh(doc), 2, 'm1').announcement?.text ?? '';
    expect(text).toBe('La región 3 quedó con «Arena de relleno»: el muro sigue en el modelo en la región 2 («Muro (región rígida)»).');
    expect(text).not.toContain('ya no está');
  });

  it('cada reasignación sube el contador (el mismo texto se anuncia otra vez)', () => {
    const s1 = reassign(fresh(ONE), 1, 'm1');
    const s2 = reassign(reduce(s1, { type: 'region/setMaterial', regionIndex: 1, materialId: RIGID_MATERIAL_ID }), 1, 'm1');
    expect(s1.announcement?.n).toBe(1);
    expect(s2.announcement?.n).toBe(2);
    expect(s2.announcement?.text).toBe(s1.announcement?.text);
  });

  it('sin anuncio: reasignar una región que no es el muro, asignar al muro, o a otro material protegido', () => {
    expect(reassign(fresh(ONE), 0, RIGID_MATERIAL_ID).announcement).toBeUndefined();
    const two = withWall([{ material: RIGID_MATERIAL_ID, polygon: square(0, 0, 10, 10) }, { material: 'pantalla', polygon: square(10, 0, 20, 10) }], wall());
    const doc = { ...two, materials: [...two.materials, wall({ id: 'pantalla', name: 'Pantalla' })] };
    expect(reassign(fresh(doc), 0, 'pantalla').announcement).toBeUndefined();
    expect(reassign(fresh(ONE), 1, RIGID_MATERIAL_ID).announcement).toBeUndefined(); // sin cambio
  });

  it('deshacer y rehacer no anuncian otra vez (el estado conserva el último anuncio)', () => {
    const s1 = reassign(fresh(ONE), 1, 'm1');
    expect(undo(s1).announcement).toEqual(s1.announcement);
    expect(redo(undo(s1)).announcement).toEqual(s1.announcement);
  });

  it('un suelo con el id reservado (no es el muro) se reasigna sin anuncio', () => {
    const doc = withWall([{ material: 'm1', polygon: square(0, 0, 10, 10) }, { material: RIGID_MATERIAL_ID, polygon: square(10, 0, 20, 10) }], mat(RIGID_MATERIAL_ID, { name: 'Arena natural', cohesion: 5, friction_angle: 35 }));
    expect(reassign(fresh(doc), 1, 'm1').announcement).toBeUndefined();
  });
});

// MB-E33.11.a (R-Q-01): las regiones donde «el muro sigue» son las que quedan con CUALQUIER material protegido, nombradas con su material.
// `dos-muros.ogs.json` es el modelo del revisor (RMG, lente Q): `hormigon-q` (región 3) y `segundo-q` (región 4) son dos muros con ids distintos.
const DOS = JSON.parse(readFileSync(new URL('../../../../../docs/mb/e2e/fixtures/dos-muros.ogs.json', import.meta.url), 'utf8')) as ModelDoc;

describe('MB-E33.11.a · otro material protegido en otra región', () => {
  it('reasignar la región 3 deja el muro «Segundo muro» en la región 4 y el anuncio lo nombra (no dice que ya no está)', () => {
    const next = reassign(fresh(DOS), 2, 'relleno-q');
    expect(next.doc.regions[2]!.material).toBe('relleno-q');
    expect(next.announcement?.text).toBe('La región 3 quedó con «Arena Q»: el muro sigue en el modelo en la región 4 («Bloque protegido 2»).');
    expect(next.announcement?.text).not.toContain('ya no está');
  });

  it('con tres regiones protegidas de materiales distintos las nombra a todas, con su material', () => {
    const doc: ModelDoc = {
      ...DOS,
      materials: [...DOS.materials, { ...DOS.materials[3]!, id: 'tercero-q', name: 'Tercer muro' }],
      regions: [...DOS.regions, { material: 'tercero-q', polygon: square(30, 0, 31, 3) }],
    };
    expect(reassign(fresh(doc), 2, 'relleno-q').announcement?.text).toBe(
      'La región 3 quedó con «Arena Q»: el muro sigue en el modelo en las regiones 4 («Bloque protegido 2»), 5 («Tercer muro»).',
    );
  });

  it('cuando no queda ninguna región protegida, sigue diciendo que el muro ya no está (con los dos muros reasignados en orden)', () => {
    const first = reassign(fresh(DOS), 2, 'relleno-q');
    const second = reassign(first, 3, 'relleno-q');
    expect(second.announcement?.text).toBe('La región del muro quedó con «Arena Q»: el muro ya no está en el modelo y el FS es el de ese material.');
  });
});
