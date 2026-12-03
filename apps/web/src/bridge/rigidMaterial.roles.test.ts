// MB-E35.3: el predicado del muro rígido en dos modos (`isRigidMaterial(m, units, materials)`). Si algún material del documento tiene `role`, el muro es solo el material con
// `role: "rigid_wall"` (un suelo de c′ = 5000 kPa con φ′ = 45° o con el id reservado no es muro); si ninguno lo tiene, el criterio heredado de MB-E33.1 sigue igual.
import { describe, expect, it } from 'vitest';
import { UNIT_FACTORS } from '../editor/state/units';
import { isLegacyRigidMaterial, isRigidMaterial, reservedIdNotes, RIGID_COHESION, RIGID_MATERIAL_ID, RIGID_NAME, usesReservedId, type RigidCandidate } from './rigidMaterial';

const soil: RigidCandidate = { id: 'suelo', name: 'Suelo', model: 'mohr_coulomb', cohesion: 5, friction_angle: 30 };
const rockAs5000: RigidCandidate = { id: 'roca', name: 'Roca', model: 'mohr_coulomb', cohesion: 5000, friction_angle: 45 };
const reservedSoil: RigidCandidate = { id: RIGID_MATERIAL_ID, name: 'Mi suelo', model: 'mohr_coulomb', cohesion: 12, friction_angle: 25 };
const reservedPair: RigidCandidate = { id: RIGID_MATERIAL_ID, name: RIGID_NAME, model: 'mohr_coulomb', cohesion: 12, friction_angle: 25 };
const wallWithRole: RigidCandidate = { id: 'hormigon', name: 'Hormigón', model: 'mohr_coulomb', cohesion: 4200, friction_angle: 38, role: 'rigid_wall' };

describe('MB-E35.3: modo del rol (algún material tiene role)', () => {
  const docs: [string, RigidCandidate[]][] = [
    ['con un suelo de 5000/45', [soil, rockAs5000, wallWithRole]],
    ['con el id reservado y su nombre', [soil, reservedPair, wallWithRole]],
  ];

  it('el muro es solo el material con role, sea cual sea su c′ y su φ′', () => {
    for (const [label, list] of docs) {
      expect(isRigidMaterial(wallWithRole, 'SI', list), label).toBe(true);
      expect(isLegacyRigidMaterial(wallWithRole, 'SI'), 'por sus propiedades no sería muro').toBe(false);
    }
  });

  it('un suelo de c′ = 5000 kPa con φ′ = 45° no es muro, ni con el id reservado ni con su nombre', () => {
    for (const [label, list] of docs) {
      expect(isRigidMaterial(rockAs5000, 'SI', list), label).toBe(false);
      expect(isRigidMaterial(reservedPair, 'SI', list), label).toBe(false);
      expect(isRigidMaterial(reservedSoil, 'SI', [...list, reservedSoil]), label).toBe(false);
    }
  });

  it('en imperial el rol decide igual: la roca de 5000 psf y el valor del muro convertido en un material sin rol no son muro', () => {
    const converted: RigidCandidate = { ...rockAs5000, id: 'otra', cohesion: RIGID_COHESION * UNIT_FACTORS.stress };
    const list = [rockAs5000, converted, { ...wallWithRole, cohesion: 100 }];
    expect(isRigidMaterial(rockAs5000, 'imperial', list)).toBe(false);
    expect(isRigidMaterial(converted, 'imperial', list)).toBe(false);
    expect(isRigidMaterial(list[2]!, 'imperial', list)).toBe(true);
  });

  it('el id reservado ya no se avisa: ni usesReservedId ni la nota de reservedIdNotes (un suelo con ese id es un suelo)', () => {
    const list = [soil, reservedSoil, wallWithRole];
    expect(usesReservedId(reservedSoil, 'SI', list)).toBe(false);
    expect(reservedIdNotes(list, 'SI')).toEqual([]);
  });

  it('cualquier material con role cuenta como muro (hay más de uno)', () => {
    const second = { ...wallWithRole, id: 'franja' };
    expect(isRigidMaterial(second, 'SI', [soil, wallWithRole, second])).toBe(true);
  });
});

describe('MB-E35.3: modo heredado (ningún material tiene role)', () => {
  it('el criterio de MB-E33.1 sigue igual: por propiedades o por id y nombre', () => {
    const list = [soil, rockAs5000, reservedPair, reservedSoil];
    expect(isRigidMaterial(rockAs5000, 'SI', list)).toBe(true);
    expect(isRigidMaterial(reservedPair, 'SI', list)).toBe(true);
    expect(isRigidMaterial(reservedSoil, 'SI', list)).toBe(false);
    expect(isRigidMaterial(soil, 'SI', list)).toBe(false);
  });

  it('`role: null` o ausente no es rol: el documento sigue en el modo heredado', () => {
    const list = [soil, { ...rockAs5000, role: null }];
    expect(isRigidMaterial(list[1]!, 'SI', list)).toBe(true);
  });

  it('el id reservado sin ser el muro se sigue avisando', () => {
    const list = [soil, reservedSoil];
    expect(usesReservedId(reservedSoil, 'SI', list)).toBe(true);
    expect(reservedIdNotes(list, 'SI')).toHaveLength(1);
  });

  it('es el mismo resultado que el criterio heredado, material por material', () => {
    const list = [soil, rockAs5000, reservedPair, reservedSoil];
    for (const m of list) expect(isRigidMaterial(m, 'SI', list)).toBe(isLegacyRigidMaterial(m, 'SI'));
  });
});
