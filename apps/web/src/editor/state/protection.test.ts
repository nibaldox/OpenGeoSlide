// MB-E33.10.c: la invariante de la protección, como función pura de dos documentos (antes y después de una acción): ninguna acción deja con el mismo
// id un material que era protegido y ya no lo es (`lost`), ni agrega un material que sea copia de uno protegido, mismos campos salvo id y nombre,
// sin serlo (`copy`). Quitar el material protegido, o reasignar su región, no la rompe.
import { describe, expect, it } from 'vitest';
import { RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import { protectionBreach, unitsLabelRefusal } from './protection';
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


// MB-E33.11.b (R-Q-02 y R-Q-03): «Solo cambiar la etiqueta» la decide el invariante (`protectionBreach`) con el documento tal como quedaría; la
// respuesta es el texto que dice qué hacer, o `null` si se ofrece.
describe('unitsLabelRefusal', () => {
  const T_CONVERT = 'Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los valores».';
  const T_SI_FIRST = 'Cambie primero la etiqueta a «SI» (el muro ya cuenta en SI) y después use «Convertir los valores».';
  const T_UNUSED = (name: string): string =>
    `El material «${name}» del muro sigue en la lista aunque ninguna región lo usa: quítelo en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».`;
  const poly = [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][];
  const model = (materials: Material[], used: string[], units = 'SI') => ({ materials, units, regions: used.map((material) => ({ material, polygon: poly })) });

  it('sistema conocido, muro por propiedades en una región: se deshabilita con «Convertir los valores»', () => {
    expect(unitsLabelRefusal(model([base(), wallA()], ['arena', 'pantalla']), 'imperial')).toBe(T_CONVERT);
  });

  it('imperial con el muro convertido: volver a SI solo con la etiqueta también se deshabilita', () => {
    const wall = wallA({ cohesion: RIGID_COHESION * UNIT_FACTORS.stress });
    expect(unitsLabelRefusal(model([base(), wall], ['pantalla'], 'imperial'), 'SI')).toBe(T_CONVERT);
  });

  it('sin muro, o con un suelo natural de 5000 psf en imperial (no es el muro), se ofrece', () => {
    expect(unitsLabelRefusal(model([base()], ['arena']), 'imperial')).toBeNull();
    expect(unitsLabelRefusal(model([base({ cohesion: 5000, friction_angle: 30 })], ['arena'], 'imperial'), 'SI')).toBeNull();
  });

  it('MB-E33.11.d: el muro por id y nombre (el del puente) conserva la protección pero la etiqueta le cambiaría la resistencia: se deshabilita', () => {
    expect(unitsLabelRefusal(model([base(), wallB()], ['arena', RIGID_MATERIAL_ID]), 'imperial')).toBe(T_CONVERT);
    const puente = wallB({ cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION });
    expect(unitsLabelRefusal(model([base(), puente], ['arena', RIGID_MATERIAL_ID]), 'imperial')).toBe(T_CONVERT);
    expect(unitsLabelRefusal(model([base(), puente], ['arena', RIGID_MATERIAL_ID], 'imperial'), 'SI')).toBe(T_CONVERT);
  });

  it('MB-E33.11.d: sin convención («kPa») a «SI» no cambia la cohesión en kPa: se ofrece, también con el muro por id y nombre', () => {
    expect(unitsLabelRefusal(model([base(), wallB()], ['arena', RIGID_MATERIAL_ID], 'kPa'), 'SI')).toBeNull();
    expect(unitsLabelRefusal(model([base(), wallB()], ['arena', RIGID_MATERIAL_ID], 'kPa'), 'imperial')).toBe(T_SI_FIRST);
  });

  it('MB-E33.11.d: el muro por id y nombre sin región nombra el material (misma prioridad que 11.b)', () => {
    expect(unitsLabelRefusal(model([base(), wallB()], ['arena']), 'imperial')).toBe(T_UNUSED('Muro (región rígida)'));
  });

  it('sistema sin convención conocida: «SI» se ofrece (el muro ya cuenta en SI) y la imperial dice qué hacer primero', () => {
    const doc = model([base(), wallA()], ['arena', 'pantalla'], 'kPa');
    expect(unitsLabelRefusal(doc, 'SI')).toBeNull();
    expect(unitsLabelRefusal(doc, 'imperial')).toBe(T_SI_FIRST);
  });

  it('el material del muro sin región: el texto nombra el material y no dice «El modelo tiene el muro del puente»', () => {
    const text = unitsLabelRefusal(model([base(), wallA()], ['arena']), 'imperial');
    expect(text).toBe(T_UNUSED('Pantalla'));
    expect(text).not.toContain('El modelo tiene el muro del puente');
  });

  it('el muro sin región con el sistema desconocido sigue mandando primero a «SI» (desde ahí se puede convertir)', () => {
    expect(unitsLabelRefusal(model([base(), wallA()], ['arena'], 'kPa'), 'imperial')).toBe(T_SI_FIRST);
  });

  it('con un muro en una región y otro sin región manda convertir (convertir resuelve los dos)', () => {
    const otro = wallA({ id: 'otro', name: 'Otro' });
    expect(unitsLabelRefusal(model([base(), wallA(), otro], ['arena', 'pantalla']), 'imperial')).toBe(T_CONVERT);
  });

  it('la misma etiqueta no es un cambio', () => {
    expect(unitsLabelRefusal(model([base(), wallA()], ['pantalla']), 'SI')).toBeNull();
  });

  it('un suelo que pasaría a valer 5000 kPa con 45° al cambiar la etiqueta se rechaza (`created`) y el texto dice que se convierta', () => {
    const suelo = base({ cohesion: RIGID_COHESION * UNIT_FACTORS.stress, friction_angle: 45 });
    const text = unitsLabelRefusal(model([suelo], ['arena']), 'imperial');
    expect(text).toContain('«Arena»');
    expect(text).toContain('Convertir los valores');
  });

  // MB-E33.11.e.1 (R-R-01): `created` con un sistema sin convención no manda a un botón que no existe.
  const T_CREATED_OTHER = (name: string): string =>
    `Cambiar solo la etiqueta haría que «${name}» valga c′ = 5000 kPa con φ′ = 45°, que está reservado al muro del puente; con un sistema sin convención no se pueden convertir los valores: cambie ese material en Materiales.`;
  const granito = base({ id: 'granito', name: 'Granito R', cohesion: RIGID_COHESION * UNIT_FACTORS.stress, friction_angle: 45 });

  it('MB-E33.11.e.1: created con un sistema sin convención («kPa», «cgs», «si») dice que se cambie el material, sin «Convertir los valores»', () => {
    for (const u of ['kPa', 'cgs', 'si']) {
      const text = unitsLabelRefusal(model([granito], ['granito'], u), 'imperial');
      expect(text).toBe(T_CREATED_OTHER('Granito R'));
      expect(text).not.toContain('use «Convertir');
    }
    // También junto a un muro del puente por id y nombre.
    expect(unitsLabelRefusal(model([wallB(), granito], [RIGID_MATERIAL_ID, 'granito'], 'kPa'), 'imperial')).toBe(T_CREATED_OTHER('Granito R'));
  });

  it('MB-E33.11.e.1: con un sistema conocido (SI) created sigue diciendo «Convertir los valores»', () => {
    expect(unitsLabelRefusal(model([granito], ['granito']), 'imperial')).toContain('use «Convertir los valores».');
  });

  // MB-E33.11.e.4 (R-R-04): todos los materiales del muro sin región.
  it('MB-E33.11.e.4: dos o tres materiales del muro sin región se nombran todos, en plural', () => {
    const b = wallA({ id: 'tabique', name: 'Tabique Norte' });
    expect(unitsLabelRefusal(model([base(), wallA(), b], ['arena']), 'imperial')).toBe(
      'Los materiales «Pantalla» y «Tabique Norte» del muro siguen en la lista aunque ninguna región los usa: quítelos en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».',
    );
    const c = wallA({ id: 'contrafuerte', name: 'Contrafuerte' });
    expect(unitsLabelRefusal(model([base(), wallA(), b, c], ['arena']), 'imperial')).toContain('Los materiales «Pantalla», «Tabique Norte» y «Contrafuerte» del muro siguen');
  });

  it('MB-E33.11.e.4: uno sin región y otro con región sigue mandando convertir (convertir resuelve los dos)', () => {
    const b = wallA({ id: 'tabique', name: 'Tabique Norte' });
    expect(unitsLabelRefusal(model([base(), wallA(), b], ['arena', 'tabique']), 'imperial')).toBe(T_CONVERT);
  });

  // MB-E33.11.e.6 (R-R-06): `units` vacío o solo espacios cuenta como SI.
  it('MB-E33.11.e.6: units vacío o con espacios cuenta como SI: manda convertir (no «cambie primero a SI») y «SI» no es un cambio', () => {
    for (const u of ['', '   ']) {
      expect(unitsLabelRefusal(model([base(), wallA()], ['arena', 'pantalla'], u), 'imperial')).toBe(T_CONVERT);
      expect(unitsLabelRefusal(model([base(), wallA()], ['arena', 'pantalla'], u), 'SI')).toBeNull();
    }
  });
});
