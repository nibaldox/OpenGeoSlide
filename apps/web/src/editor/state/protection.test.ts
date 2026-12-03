// MB-E33.10.c: la invariante de la protección, como función pura de dos documentos (antes y después de una acción): ninguna acción deja con el mismo
// id un material que era protegido y ya no lo es (`lost`), ni agrega un material que sea copia de uno protegido, mismos campos salvo id y nombre,
// sin serlo (`copy`). Quitar el material protegido, o reasignar su región, no la rompe.
import { describe, expect, it } from 'vitest';
import { RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import { protectionBreach } from './protection';
import { UNIT_FACTORS } from './units';

const base = (over: Partial<Material> = {}): Material => ({ id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 5, friction_angle: 30, ...over });
/** El muro por id y nombre (criterio b), con propiedades distintas de 5000/45. */
const wallB = (over: Partial<Material> = {}): Material => ({ ...base(), id: RIGID_MATERIAL_ID, name: RIGID_NAME, unit_weight: 24, cohesion: 3500, friction_angle: 40, ...over });
/** El muro por propiedades (criterio a), con otro id y otro nombre. */
const wallA = (over: Partial<Material> = {}): Material => ({ ...base(), id: 'pantalla', name: 'Pantalla', unit_weight: 24, cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION, ...over });
const doc = (materials: Material[], units = 'SI') => ({ materials, units });

describe('protectionBreach · lost (el mismo id deja de ser protegido)', () => {
  it('(b) cambia el nombre → perdió la protección', () => {
    expect(protectionBreach(doc([base(), wallB()]), doc([base(), wallB({ name: 'Bloque' })]))).toBe('lost');
  });
  it('(a) cambia φ′ o c′ → perdió la protección', () => {
    expect(protectionBreach(doc([base(), wallA()]), doc([base(), wallA({ friction_angle: 44 })]))).toBe('lost');
    expect(protectionBreach(doc([base(), wallA()]), doc([base(), wallA({ cohesion: 4000 })]))).toBe('lost');
  });
  it('conversión de unidades que deriva más allá de la tolerancia: perdió la protección', () => {
    const drifted = wallA({ cohesion: RIGID_COHESION * UNIT_FACTORS.stress * (1 + 1e-6) });
    expect(protectionBreach(doc([wallA()]), doc([drifted], 'imperial'))).toBe('lost');
  });
  it('conversión exacta de SI a imperial: la protección se conserva', () => {
    const converted = wallA({ cohesion: RIGID_COHESION * UNIT_FACTORS.stress, unit_weight: 24 * UNIT_FACTORS.unitWeight });
    expect(protectionBreach(doc([wallA()]), doc([converted], 'imperial'))).toBeNull();
    expect(protectionBreach(doc([converted], 'imperial'), doc([wallA()]))).toBeNull();
  });
  it('un cambio dentro de lo protegido (γ) que sigue siendo muro no es de esta invariante (lo rechaza `material/upsert`)', () => {
    expect(protectionBreach(doc([wallA()]), doc([wallA({ unit_weight: 25 })]))).toBeNull();
  });
});

describe('protectionBreach · copy (una copia sin protección)', () => {
  it('(b): un material nuevo con los mismos campos salvo id y nombre, que no es el muro', () => {
    const copy = { ...wallB(), id: 'estrato-3', name: 'Estrato 3' };
    expect(protectionBreach(doc([base(), wallB()]), doc([base(), wallB(), copy]))).toBe('copy');
  });
  it('un material nuevo parecido pero con un campo distinto no es una copia', () => {
    const near = { ...wallB(), id: 'estrato-3', name: 'Estrato 3', friction_angle: 39 };
    expect(protectionBreach(doc([base(), wallB()]), doc([base(), wallB(), near]))).toBeNull();
    const withRu = { ...wallB(), id: 'estrato-3', name: 'Estrato 3', ru: 0.1 };
    expect(protectionBreach(doc([base(), wallB()]), doc([base(), wallB(), withRu]))).toBeNull();
  });
  it('un suelo nuevo cualquiera no es una copia', () => {
    expect(protectionBreach(doc([base(), wallB()]), doc([base(), wallB(), base({ id: 'arcilla', name: 'Arcilla', cohesion: 25 })]))).toBeNull();
  });
  it('sin material protegido en el modelo no hay nada que copiar', () => {
    expect(protectionBreach(doc([base()]), doc([base(), base({ id: 'b', name: 'B' })]))).toBeNull();
  });
});

describe('protectionBreach · lo permitido', () => {
  it('quitar el material protegido (sin uso) no es una pérdida', () => {
    expect(protectionBreach(doc([base(), wallB()]), doc([base()]))).toBeNull();
    expect(protectionBreach(doc([base(), wallA()]), doc([base()]))).toBeNull();
  });
  it('editar otro material', () => {
    expect(protectionBreach(doc([base(), wallB()]), doc([base({ friction_angle: 31 }), wallB()]))).toBeNull();
  });
  it('un suelo propio con el id reservado (no es el muro) se edita', () => {
    const own = base({ id: RIGID_MATERIAL_ID, name: 'Arena natural' });
    expect(protectionBreach(doc([own]), doc([{ ...own, friction_angle: 33 }]))).toBeNull();
  });
});

describe('protectionBreach · created (un material pasa a ser protegido, MB-E33.10.d)', () => {
  it('un material nuevo con las propiedades del muro (o con su id y nombre) en un modelo sin muro', () => {
    expect(protectionBreach(doc([base()]), doc([base(), wallA({ id: 'm3', name: 'M3' })]))).toBe('created');
    expect(protectionBreach(doc([base()]), doc([base(), wallB({ cohesion: 80, friction_angle: 35 })]))).toBe('created');
  });
  it('un suelo existente que pasa a cumplir el criterio (editado a 5000 kPa y 45°, o con el nombre del muro y el id reservado)', () => {
    expect(protectionBreach(doc([base()]), doc([base({ cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION })]))).toBe('created');
    const own = base({ id: RIGID_MATERIAL_ID, name: 'Arena natural' });
    expect(protectionBreach(doc([own]), doc([{ ...own, name: RIGID_NAME }]))).toBe('created');
  });
  it('una roca imperial (5000 psf) que al cambiar solo la etiqueta a SI cumpliría el criterio', () => {
    const rock = base({ id: 'roca', name: 'Roca', cohesion: 5000, friction_angle: 45 });
    expect(protectionBreach(doc([rock], 'imperial'), doc([rock], 'SI'))).toBe('created');
  });
  it('un material que ya era protegido y lo sigue siendo no es nuevo', () => {
    expect(protectionBreach(doc([wallB()]), doc([wallB({ unit_weight: 25 })]))).toBeNull();
  });
  it('una roca imperial (5000 psf) convertida a SI (239 kPa) no cumple el criterio', () => {
    const rock = base({ id: 'roca', name: 'Roca', cohesion: 5000, friction_angle: 45 });
    expect(protectionBreach(doc([rock], 'imperial'), doc([{ ...rock, cohesion: 5000 / UNIT_FACTORS.stress }], 'SI'))).toBeNull();
  });
});

