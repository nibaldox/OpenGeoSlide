// MB-E35.1: «Ir al campo» desde un error del rol (`/materials/<i>/role`, de `validateLocal`) lleva a la tarjeta de ese material, por su nombre (el rol no es un control del panel: el material
// con rol es de solo lectura y lo crea el diseño de muros).
import { describe, expect, it } from 'vitest';
import { baseDoc, mat } from '../state/testFixtures';
import type { ModelDoc } from '../types';
import { issueTarget } from './issueNav';

describe('MB-E35.1 · «Ir al campo» del rol', () => {
  const doc: ModelDoc = { ...baseDoc(), version: '0.9', materials: [mat('m1'), mat('muro', { role: 'rigid_wall' })] };

  it('`/materials/1/role` lleva a la pestaña Materiales, al nombre del material 1', () => {
    expect(issueTarget('/materials/1/role', doc)).toMatchObject({ tab: 'materials', fieldPath: '/materials/1/name' });
  });

  it('un índice que no existe no lleva a ninguna parte', () => {
    expect(issueTarget('/materials/7/role', doc)).toBeNull();
  });
});
