// MB-E33.1 (R-W-01, R-W-06, R-C-06): un solo criterio del material «muro rígido», compartido por `wallReview.ts` y `slopeToWall.ts`.
// Es muro rígido si (a) tiene exactamente las propiedades que escribe el puente (c′ = RIGID_COHESION y φ′ = RIGID_FRICTION, comparación
// exacta) o (b) tiene `id = "muro-rigido"` y `name = RIGID_NAME`. Un material con el id reservado que no cumple (a) ni (b) no es muro.
import { describe, expect, it } from 'vitest';
import { isRigidMaterial as viaReview } from './wallReview';
import { RIGID_IDS, RIGID_NAME as ROWS_NAME } from './rows';
import { RIGID_COHESION as MAP_COHESION, RIGID_FRICTION as MAP_FRICTION } from './wallToSlope';
import { isLegacyRigidMaterial as isRigidMaterial, isRigidMaterial as predicate, RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME, reservedIdNotes, reservedIdText, usesReservedId as usesReservedIdIn, type RigidCandidate, type RigidUnits } from './rigidMaterial';

// Estas pruebas son del criterio heredado (MB-E33.1, un documento sin `role`); el predicado en dos modos se prueba en `rigidMaterial.roles.test.ts` (MB-E35.3).
const usesReservedId = (m: RigidCandidate, units: RigidUnits): boolean => usesReservedIdIn(m, units, [m]);

const wall = { id: 'muro-rigido', name: RIGID_NAME, cohesion: 5000, friction_angle: 45 };

describe('rigidMaterial · constantes', () => {
  it('son las que escribe el puente muro → talud (una prueba las ata a `rows.ts` y `wallToSlope.ts`: el editor no carga el mapeo)', () => {
    expect(RIGID_MATERIAL_ID).toBe('muro-rigido');
    expect(RIGID_IDS).toContain(RIGID_MATERIAL_ID);
    expect(RIGID_NAME).toBe(ROWS_NAME);
    expect(RIGID_COHESION).toBe(MAP_COHESION);
    expect(RIGID_FRICTION).toBe(MAP_FRICTION);
  });

  it('`wallReview.ts` usa este criterio y no otro (R-C-06)', () => {
    expect(viaReview).toBe(predicate); // el predicado en dos modos de MB-E35.3, no el criterio heredado suelto
  });
});

describe('rigidMaterial · el criterio por propiedades es solo de Mohr-Coulomb (MB-E33.11.e.5, R-R-05)', () => {
  it('(a) exige `model` ausente o mohr_coulomb: otra ley con c′ y φ′ sobrantes no es el muro', () => {
    expect(isRigidMaterial({ ...wall, id: 'x', model: 'mohr_coulomb' }, 'SI')).toBe(true);
    expect(isRigidMaterial({ ...wall, id: 'x', model: undefined }, 'SI')).toBe(true);
    expect(isRigidMaterial({ ...wall, id: 'x', model: null }, 'SI')).toBe(true);
    for (const model of ['hoek_brown', 'undrained', 'shansep', 'power_law']) expect(isRigidMaterial({ ...wall, id: 'x', model }, 'SI')).toBe(false);
  });

  it('(b) no cambia: el id y el nombre reservados siguen siendo el muro con cualquier ley', () => {
    expect(isRigidMaterial({ id: 'muro-rigido', name: RIGID_NAME, model: 'hoek_brown', cohesion: 5000, friction_angle: 45 }, 'SI')).toBe(true);
  });
});

describe('rigidMaterial · isRigidMaterial', () => {
  it('el material del puente, tal cual, es el muro', () => {
    expect(isRigidMaterial(wall, 'SI')).toBe(true);
  });

  it('(a) por las propiedades: con otro id (R-W-01) o con otro nombre, o con ambos, sigue siendo el muro', () => {
    expect(isRigidMaterial({ ...wall, id: 'estructura' }, 'SI')).toBe(true);
    expect(isRigidMaterial({ ...wall, name: 'Hormigón' }, 'SI')).toBe(true);
    expect(isRigidMaterial({ ...wall, id: 'estructura', name: 'Hormigón' }, 'SI')).toBe(true);
    expect(isRigidMaterial({ id: 'muro-rigido-bajo-fondo', name: 'Roca', cohesion: 5000, friction_angle: 45 }, 'SI')).toBe(true);
  });

  it('(b) por el id y el nombre: con las propiedades editadas sigue siendo el muro', () => {
    expect(isRigidMaterial({ ...wall, cohesion: 0 }, 'SI')).toBe(true);
    expect(isRigidMaterial({ ...wall, friction_angle: 30 }, 'SI')).toBe(true);
    expect(isRigidMaterial({ ...wall, cohesion: 12, friction_angle: 30 }, 'SI')).toBe(true);
    expect(isRigidMaterial({ id: 'muro-rigido', name: RIGID_NAME }, 'SI')).toBe(true);
  });

  it('el id reservado con otro nombre y otras propiedades NO es el muro (R-W-06): modela otro material', () => {
    expect(isRigidMaterial({ id: 'muro-rigido', name: 'Arena natural', cohesion: 5, friction_angle: 35 }, 'SI')).toBe(false);
    expect(isRigidMaterial({ id: 'muro-rigido', cohesion: 5, friction_angle: 35 }, 'SI')).toBe(false);
    expect(isRigidMaterial({ id: 'muro-rigido' }, 'SI')).toBe(false);
    expect(isRigidMaterial({ id: 'muro-rigido', name: null, cohesion: null, friction_angle: null }, 'SI')).toBe(false);
  });

  it('cambiar a la vez el id y las propiedades (con el nombre) es modelar otro material: la garantía declarada', () => {
    expect(isRigidMaterial({ id: 'estructura', name: RIGID_NAME, cohesion: 12, friction_angle: 30 }, 'SI')).toBe(false);
  });

  it('la comparación de las propiedades es exacta: 5000,0001 o 44,999 no son el muro', () => {
    expect(isRigidMaterial({ id: 'x', cohesion: 5000.0001, friction_angle: 45 }, 'SI')).toBe(false);
    expect(isRigidMaterial({ id: 'x', cohesion: 5000, friction_angle: 44.999 }, 'SI')).toBe(false);
    expect(isRigidMaterial({ id: 'x', cohesion: 5000 }, 'SI')).toBe(false);
  });

  it('un id parecido o el nombre solo con otro id no son el muro', () => {
    expect(isRigidMaterial({ id: 'muro-rigido-2', name: RIGID_NAME }, 'SI')).toBe(false);
    expect(isRigidMaterial({ id: 'otro', name: RIGID_NAME }, 'SI')).toBe(false);
    expect(isRigidMaterial({ id: 'suelo', name: 'Suelo', cohesion: 0, friction_angle: 33 }, 'SI')).toBe(false);
  });
});

describe('rigidMaterial · el id reservado sin ser el muro (R-W-06)', () => {
  const soil = { id: 'muro-rigido', name: 'Arena natural', cohesion: 5, friction_angle: 35 };

  it('usesReservedId: solo con el id reservado y sin ser el muro', () => {
    expect(usesReservedId(soil, 'SI')).toBe(true);
    expect(usesReservedId(wall, 'SI')).toBe(false);
    expect(usesReservedId({ id: 'estructura', name: RIGID_NAME, cohesion: 5000, friction_angle: 45 }, 'SI')).toBe(false);
    expect(usesReservedId({ id: 'arena' }, 'SI')).toBe(false);
  });

  it('el texto del contrato, con el nombre del material', () => {
    expect(reservedIdText('Arena natural')).toBe(
      'El material «Arena natural» usa el identificador reservado «muro-rigido» pero no tiene las propiedades de la región rígida del puente; no se trata como muro.',
    );
  });

  it('una nota por material con el id reservado, con el puntero a su nombre', () => {
    expect(reservedIdNotes([{ id: 'arena', name: 'Arena' }, soil, wall], 'SI')).toEqual([{ index: 1, text: reservedIdText('Arena natural') }]);
    expect(reservedIdNotes([wall, { id: 'arena', name: 'Arena' }], 'SI')).toEqual([]);
  });
});
