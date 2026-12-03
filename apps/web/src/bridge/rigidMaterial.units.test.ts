// MB-E33.10.a (R-P-02, R-P-04): el criterio (a) del muro rígido mira las unidades del documento. Las propiedades exactas se comparan en SI: la
// cohesión se lleva a kPa con el factor de `state/units.ts` y debe ser 5000 con tolerancia relativa 1e-9; φ′ = 45 exacto. En imperial, el muro
// convertido (104 427,17 psf) se reconoce y un material con c′ = 5000 psf (un talud natural en roca) no.
import { describe, expect, it } from 'vitest';
import { convertDocUnits, UNIT_FACTORS } from '../editor/state/units';
import type { ModelDoc } from '../editor/types';
import type { Material } from '../engine/types';
import { isLegacyRigidMaterial as isRigidMaterial, RIGID_COHESION, RIGID_COHESION_TOLERANCE, RIGID_FRICTION, RIGID_NAME, usesReservedId as usesReservedIdIn, reservedIdNotes, type RigidCandidate, type RigidUnits } from './rigidMaterial';

// Estas pruebas son del criterio heredado con unidades (MB-E33.10.a, un documento sin `role`); el predicado en dos modos se prueba en `rigidMaterial.roles.test.ts` (MB-E35.3).
const usesReservedId = (m: RigidCandidate, units: RigidUnits): boolean => usesReservedIdIn(m, units, [m]);

/** La cohesión del muro, 5000 kPa, en psf con el factor de `state/units.ts`. */
const WALL_PSF = RIGID_COHESION * UNIT_FACTORS.stress;
const rock = (over: Partial<Material> = {}): Material =>
  ({ id: 'roca-caliza', name: 'Caliza meteorizada', model: 'mohr_coulomb', unit_weight: 135, cohesion: 5000, friction_angle: 45, ...over }) as Material;

describe('rigidMaterial · criterio (a) con unidades (MB-E33.10.a)', () => {
  it('la cohesión del muro en imperial es 5000 kPa × el factor de unidades (≈ 104 427,17 psf)', () => {
    expect(WALL_PSF).toBeCloseTo(104427.17, 1);
  });

  it('en imperial, el muro convertido se reconoce por sus propiedades (otro id y otro nombre)', () => {
    expect(isRigidMaterial(rock({ cohesion: WALL_PSF, friction_angle: RIGID_FRICTION }), 'imperial')).toBe(true);
    expect(isRigidMaterial(rock({ cohesion: 104427.17116575067 }), 'imperial')).toBe(true);
  });

  it('R-P-04: en imperial, c′ = 5000 psf con φ′ = 45° (roca meteorizada) NO es el muro', () => {
    expect(isRigidMaterial(rock(), 'imperial')).toBe(false);
    expect(isRigidMaterial(rock(), 'Imperial')).toBe(false);
    expect(isRigidMaterial(rock(), ' IMPERIAL ')).toBe(false);
  });

  it('en SI sigue valiendo 5000 kPa y no su valor en psf', () => {
    expect(isRigidMaterial(rock(), 'SI')).toBe(true);
    expect(isRigidMaterial(rock(), undefined)).toBe(true);
    expect(isRigidMaterial(rock(), null)).toBe(true);
    expect(isRigidMaterial(rock({ cohesion: WALL_PSF }), 'SI')).toBe(false);
  });

  it('las variantes de la etiqueta imperial (`Imperial`, ` imperial `) se tratan como imperial', () => {
    for (const u of ['Imperial', ' IMPERIAL ', 'imp']) expect(isRigidMaterial(rock({ cohesion: WALL_PSF }), u), u).toBe(true);
  });

  it('una etiqueta sin convención conocida cuenta como SI (como en todo el editor)', () => {
    expect(isRigidMaterial(rock(), 'metrico')).toBe(true);
    expect(isRigidMaterial(rock({ cohesion: WALL_PSF }), 'metrico')).toBe(false);
  });

  it('tolerancia relativa 1e-9 sobre c′ en kPa y φ′ exacto', () => {
    expect(RIGID_COHESION_TOLERANCE).toBe(1e-9);
    expect(isRigidMaterial(rock({ cohesion: 5000 * (1 + 1e-10) }), 'SI')).toBe(true);
    expect(isRigidMaterial(rock({ cohesion: 5000 * (1 - 1e-10) }), 'SI')).toBe(true);
    expect(isRigidMaterial(rock({ cohesion: 5000 * (1 + 1e-8) }), 'SI')).toBe(false);
    expect(isRigidMaterial(rock({ cohesion: WALL_PSF * (1 + 1e-10) }), 'imperial')).toBe(true);
    expect(isRigidMaterial(rock({ cohesion: WALL_PSF * (1 + 1e-8) }), 'imperial')).toBe(false);
    expect(isRigidMaterial(rock({ cohesion: 5000, friction_angle: 44.999999 }), 'SI')).toBe(false);
    expect(isRigidMaterial(rock({ cohesion: WALL_PSF, friction_angle: 44.999999 }), 'imperial')).toBe(false);
  });

  it('un material sin cohesión o sin ángulo no cumple (a) en ningún sistema', () => {
    expect(isRigidMaterial({ id: 'x', friction_angle: 45 }, 'imperial')).toBe(false);
    expect(isRigidMaterial({ id: 'x', cohesion: WALL_PSF, friction_angle: null }, 'imperial')).toBe(false);
    expect(isRigidMaterial({ id: 'x', cohesion: Number.NaN, friction_angle: 45 }, 'SI')).toBe(false);
  });

  it('el criterio (b) (id y nombre) no depende de las unidades', () => {
    const named = { id: 'muro-rigido', name: RIGID_NAME, cohesion: 80, friction_angle: 35 };
    expect(isRigidMaterial(named, 'SI')).toBe(true);
    expect(isRigidMaterial(named, 'imperial')).toBe(true);
  });

  it('ida y vuelta SI → imperial → SI con `convertDocUnits`: el muro se reconoce en cada paso (redondeos de coma flotante)', () => {
    const si = { units: 'SI', materials: [rock({ id: 'pantalla', name: 'Pantalla', unit_weight: 24 })], regions: [], analysis: { methods: ['spencer'] } } as unknown as ModelDoc;
    let doc: ModelDoc = si;
    for (let i = 0; i < 6; i += 1) {
      doc = convertDocUnits(doc, i % 2 === 0 ? 'imperial' : 'SI');
      expect(isRigidMaterial(doc.materials[0]!, doc.units), `paso ${i + 1} (${doc.units})`).toBe(true);
    }
  });

  it('R-P-04: el talud natural de roca en imperial se queda como suelo al convertir a SI y volver', () => {
    let doc = { units: 'imperial', materials: [rock()], regions: [], analysis: { methods: ['spencer'] } } as unknown as ModelDoc;
    expect(isRigidMaterial(doc.materials[0]!, doc.units)).toBe(false);
    doc = convertDocUnits(doc, 'SI');
    expect(doc.materials[0]!.cohesion).toBeCloseTo(5000 / UNIT_FACTORS.stress, 6);
    expect(isRigidMaterial(doc.materials[0]!, doc.units)).toBe(false);
    doc = convertDocUnits(doc, 'imperial');
    expect(isRigidMaterial(doc.materials[0]!, doc.units)).toBe(false);
  });
});

describe('rigidMaterial · el id reservado con unidades (MB-E33.10.a)', () => {
  it('usesReservedId y reservedIdNotes reciben las unidades', () => {
    const own = { id: 'muro-rigido', name: 'Arena natural', cohesion: 5000, friction_angle: 45 };
    // En imperial c′ = 5000 psf no es el muro: el suelo con el id reservado se señala; en SI sí lo es.
    expect(usesReservedId(own, 'imperial')).toBe(true);
    expect(usesReservedId(own, 'SI')).toBe(false);
    expect(reservedIdNotes([own], 'imperial')).toHaveLength(1);
    expect(reservedIdNotes([own], 'SI')).toEqual([]);
    expect(usesReservedId({ ...own, cohesion: WALL_PSF }, 'imperial')).toBe(false);
  });
});
