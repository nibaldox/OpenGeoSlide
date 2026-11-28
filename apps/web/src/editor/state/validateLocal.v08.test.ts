// Validación local de la v0.8 (briefs/07_CONTRATOS_M1.md F8.2 a F8.7): lo que la tabla de paridad (`parityCases.v08.ts`) no mira.
//  - la ruta de cada incidencia, que es el `data-path` del campo del panel;
//  - que se listan todos los errores de reglas independientes (el motor se detiene en el primero);
//  - `null` cuenta como ausente; los valores no finitos (que un JSON no puede traer, pero un comando sí);
//  - las funciones que comparten el formulario y la validación (`strengthCurveError`, `anisotropyError`, `missingResidual`, `modelAdmits*`).
import { describe, expect, it } from 'vitest';
import { MATERIAL_MODEL_VALUES } from '../../engine/materialModels';
import type { JointSpec, Material, Point } from '../../engine/types';
import type { ModelDoc } from '../types';
import {
  ANISOTROPY_MAX_POINTS,
  JOINTS_MAX,
  STRENGTH_CURVE_MAX_POINTS,
  V08_ENGINE_TEXT,
  anisotropyError,
  missingResidual,
  modelAdmitsAnisotropy,
  modelAdmitsJoints,
  modelAdmitsResidual,
  strengthCurveError,
  validateLocal,
} from './validateLocal';

const MC: Material = { id: 'm', name: 'Material', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 30 };
const BB: Material = { id: 'm', name: 'Estrato', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 };
const CURVE: Point[] = [[0, 0], [10, 8], [100, 55]];
const SHEAR: Material = { id: 'm', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, strength_curve: CURVE };
const jointMc = (extra: Partial<JointSpec> = {}): JointSpec => ({ dip: 35, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22 }, ...extra });

function doc(material: Material | Material[], analysis: Partial<ModelDoc['analysis']> = {}): ModelDoc {
  const materials = Array.isArray(material) ? material : [material];
  return {
    format: 'opengeoslide',
    version: '0.8',
    meta: {},
    units: 'SI',
    materials,
    regions: [{ material: materials[0]!.id, polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }],
    slope: { direction: 'auto' },
    analysis: { methods: ['spencer'], slices: 30, surface: { type: 'circle', xc: 26.17, yc: 59.59, r: 34.8 }, ...analysis },
  };
}
const errors = (d: ModelDoc): Array<[string | null, string]> => validateLocal(d).filter((i) => i.severity === 'error').map((i) => [i.path, i.text]);
const paths = (d: ModelDoc): Array<string | null> => errors(d).map(([p]) => p);

describe('rutas de las incidencias: el puntero JSON del campo', () => {
  it('Barton-Bandis: cada campo fuera de rango lleva su ruta, y se listan los tres', () => {
    expect(errors(doc({ ...BB, phi_r: 80, jrc: 30, jcs: 0 }))).toEqual([
      ['/materials/0/phi_r', "el phi_r del material 'm' debe ser finito y estar en (0, 70)"],
      ['/materials/0/jrc', "el JRC del material 'm' debe estar en [0, 20]"],
      ['/materials/0/jcs', "el JCS del material 'm' debe ser finito y > 0"],
    ]);
  });

  it('un campo que falta o que el modelo no admite: la ruta de ese campo', () => {
    expect(paths(doc({ ...BB, jrc: undefined, cohesion: 5 }))).toEqual(['/materials/0/cohesion', '/materials/0/jrc']);
    expect(paths(doc({ ...MC, strength_curve: CURVE, phi_r: 20 }))).toEqual(['/materials/0/phi_r', '/materials/0/strength_curve']);
  });

  it('la curva y la moduladora: la fila culpable, o la tabla si la regla es de toda la tabla', () => {
    expect(paths(doc({ ...SHEAR, strength_curve: [[0, 0], [10, 8], [5, 9]] }))).toEqual(['/materials/0/strength_curve/2']);
    expect(paths(doc({ ...SHEAR, strength_curve: [[0, 0], [10, -8]] }))).toEqual(['/materials/0/strength_curve/1']);
    expect(paths(doc({ ...SHEAR, strength_curve: [[0, 0]] }))).toEqual(['/materials/0/strength_curve']);
    expect(paths(doc({ ...MC, anisotropy: [[-90, 1], [95, 1]] }))).toEqual(['/materials/0/anisotropy/1']);
    expect(paths(doc({ ...MC, anisotropy: [[0, 1]] }))).toEqual(['/materials/0/anisotropy']);
  });

  it('la residual: el campo de la residual', () => {
    expect(paths(doc({ ...MC, residual: { cohesion: 99, friction_angle: 99 } }))).toEqual(['/materials/0/residual/cohesion', '/materials/0/residual/friction_angle']);
    expect(paths(doc(MC, { strength_state: 'residual' }))).toEqual(['/materials/0/residual']);
  });

  it('las juntas: la familia y el campo', () => {
    expect(paths(doc({ ...MC, joints: [jointMc(), jointMc({ dip: 95 })] }))).toEqual(['/materials/0/joints/1/dip']);
    expect(paths(doc({ ...MC, joints: [jointMc({ a: 30, b: 10 })] }))).toEqual(['/materials/0/joints/0/b']);
    expect(paths(doc({ ...MC, joints: [jointMc({ a: -1, b: 10 })] }))).toEqual(['/materials/0/joints/0/a']);
    expect(paths(doc({ ...MC, joints: [jointMc({ strength: { model: 'barton_bandis', phi_r: 26, jrc: 25, jcs: 40000 } })] }))).toEqual(['/materials/0/joints/0/strength/jrc']);
    expect(paths(doc({ ...MC, joints: [jointMc({ strength: { model: 'shear_normal', strength_curve: [[0, 0], [10, -1]] } })] }))).toEqual(['/materials/0/joints/0/strength/strength_curve/1']);
    expect(paths(doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22, residual: { cohesion: 3, friction_angle: 10 } } })] }))).toEqual([
      '/materials/0/joints/0/strength/residual/cohesion',
    ]);
    expect(paths(doc({ ...MC, residual: { cohesion: 1, friction_angle: 2 }, joints: [jointMc()] }, { strength_state: 'residual' }))).toEqual(['/materials/0/joints/0/strength/residual']);
    expect(paths(doc({ ...MC, joints: [] }))).toEqual(['/materials/0/joints']);
  });

  it('juntas con moduladora: la ruta de la moduladora (lo que se quita desde el panel)', () => {
    expect(errors(doc({ ...MC, joints: [jointMc()], anisotropy: [[-90, 1], [90, 1]] }))).toEqual([['/materials/0/anisotropy', "el material 'm' no admite joints y anisotropy a la vez"]]);
  });

  it('el segundo material lleva su índice', () => {
    expect(paths(doc([MC, { ...BB, id: 'n', jrc: 30 }]))).toEqual(['/materials/1/jrc']);
  });

  it('un estado de resistencia que no existe', () => {
    expect(errors(doc(MC, { strength_state: 'otro' as 'peak' }))).toEqual([['/analysis/strength_state', 'analysis.strength_state debe ser "peak" o "residual"']]);
  });

  it('todas las incidencias son errores con el código de rango', () => {
    const issues = validateLocal(doc({ ...BB, jrc: 30 })).filter((i) => i.path?.startsWith('/materials/0/'));
    expect(issues.map((i) => [i.severity, i.code])).toEqual([['error', 'editor.out_of_range']]);
  });
});

describe('null cuenta como ausente (F8.1)', () => {
  it('los campos de la v0.8 en null no son campos prohibidos ni piden nada', () => {
    const material = { ...MC, phi_r: null, jrc: null, jcs: null, strength_curve: null, anisotropy: null, joints: null, residual: null } as Material;
    expect(errors(doc(material))).toEqual([]);
    expect(errors({ ...doc(material), version: '0.2' })).toEqual([]);
  });

  it('en una junta, los opcionales en null tampoco', () => {
    const joint = jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22, phi_r: null, jrc: null, jcs: null, strength_curve: null, residual: null } });
    expect(errors(doc({ ...MC, joints: [joint] }))).toEqual([]);
  });

  it('strength_state null es «pico»', () => {
    expect(errors(doc(MC, { strength_state: null }))).toEqual([]);
  });

  it('un obligatorio en null sí falta', () => {
    expect(errors(doc({ ...BB, jcs: null }))).toEqual([['/materials/0/jcs', `el material 'm' con model "barton_bandis" requiere el campo 'jcs'`]]);
  });
});

describe('valores no finitos', () => {
  it('en Barton-Bandis, en la curva y en la moduladora', () => {
    expect(errors(doc({ ...BB, phi_r: Number.NaN }))[0]![1]).toBe("el phi_r del material 'm' debe ser finito y estar en (0, 70)");
    expect(errors(doc({ ...BB, jcs: Number.POSITIVE_INFINITY }))[0]![1]).toBe("el JCS del material 'm' debe ser finito y > 0");
    expect(errors(doc({ ...SHEAR, strength_curve: [[0, 0], [10, Number.NaN]] }))[0]).toEqual(['/materials/0/strength_curve/1', "la strength_curve del material 'm' tiene valores no finitos"]);
    expect(errors(doc({ ...MC, anisotropy: [[-90, 1], [Number.POSITIVE_INFINITY, 1]] }))[0]).toEqual(['/materials/0/anisotropy/1', "la anisotropy del material 'm' tiene valores no finitos"]);
  });

  it('en una junta', () => {
    expect(errors(doc({ ...MC, joints: [jointMc({ dip: Number.NaN })] }))[0]![1]).toBe("el dip de la junta 1 del material 'm' debe ser finito y estar en [0, 90]");
    expect(errors(doc({ ...MC, joints: [jointMc({ b: Number.POSITIVE_INFINITY })] }))[0]![1]).toBe("a y b de la junta 1 del material 'm' deben ser finitos, con 0 ≤ a ≤ b ≤ 90");
  });
});

describe('strengthCurveError y anisotropyError: la primera regla, en el orden del motor', () => {
  it('curva: cantidad, finitos, σ′n ≥ 0, σ′n creciente y τ ≥ 0', () => {
    expect(strengthCurveError(CURVE)).toBeNull();
    expect(strengthCurveError([[0, 0]])).toEqual({ rule: 'count', index: null });
    expect(strengthCurveError(null)).toEqual({ rule: 'count', index: null });
    expect(strengthCurveError(Array.from({ length: STRENGTH_CURVE_MAX_POINTS + 1 }, (_, i) => [i, i]))).toEqual({ rule: 'count', index: null });
    expect(strengthCurveError(Array.from({ length: STRENGTH_CURVE_MAX_POINTS }, (_, i) => [i, i]))).toBeNull();
    expect(strengthCurveError([[0, 0], [1, Number.NaN]])).toEqual({ rule: 'finite', index: 1 });
    expect(strengthCurveError([[0, 0], ['a', 1]])).toEqual({ rule: 'finite', index: 1 });
    expect(strengthCurveError([[-1, 0], [1, 1]])).toEqual({ rule: 'negative_sigma', index: 0 });
    expect(strengthCurveError([[0, 0], [1, 1], [1, 2]])).toEqual({ rule: 'order', index: 2 });
    expect(strengthCurveError([[0, 0], [1, -1]])).toEqual({ rule: 'negative_tau', index: 1 });
    // Dos reglas a la vez: gana la que el motor mira antes.
    expect(strengthCurveError([[-1, -1], [-2, 0]])).toEqual({ rule: 'negative_sigma', index: 0 });
    expect(strengthCurveError([[0, -1], [0, 0]])).toEqual({ rule: 'order', index: 1 });
  });

  it('moduladora: cantidad, finitos, α en [−90, 90], α creciente y f ≥ 0', () => {
    expect(anisotropyError([[-90, 1], [90, 1]])).toBeNull();
    expect(anisotropyError([[0, 1]])).toEqual({ rule: 'count', index: null });
    expect(anisotropyError(Array.from({ length: ANISOTROPY_MAX_POINTS + 1 }, (_, i) => [-90 + i, 1]))).toEqual({ rule: 'count', index: null });
    expect(anisotropyError([[-90, 1], [Number.NaN, 1]])).toEqual({ rule: 'finite', index: 1 });
    expect(anisotropyError([[-91, 1], [90, 1]])).toEqual({ rule: 'alpha_range', index: 0 });
    expect(anisotropyError([[-90, 1], [90.5, 1]])).toEqual({ rule: 'alpha_range', index: 1 });
    expect(anisotropyError([[10, 1], [10, 1]])).toEqual({ rule: 'order', index: 1 });
    expect(anisotropyError([[-90, 1], [90, -0.01]])).toEqual({ rule: 'negative_factor', index: 1 });
    expect(anisotropyError([[-90, 0], [90, 0]])).toBeNull();
  });

  it('los textos del motor llevan la cantidad', () => {
    expect(V08_ENGINE_TEXT.curve("del material 'm'", 'count', 1)).toBe("la strength_curve del material 'm' debe tener de 2 a 100 pares, no 1");
    expect(V08_ENGINE_TEXT.anisotropy('m', 'count', 51)).toBe("la anisotropy del material 'm' debe tener de 2 a 50 pares, no 51");
    expect(V08_ENGINE_TEXT.jointsCount('m', 5)).toBe(`el material 'm' debe tener de 1 a ${JOINTS_MAX} juntas, no 5`);
  });
});

describe('qué admite cada modelo (F8.4, F8.5, F8.6)', () => {
  it('moduladora: Mohr-Coulomb, no drenado y SHANSEP', () => {
    expect(MATERIAL_MODEL_VALUES.filter((m) => modelAdmitsAnisotropy(m))).toEqual(['mohr_coulomb', 'undrained', 'shansep']);
  });

  it('juntas: Mohr-Coulomb y Hoek-Brown', () => {
    expect(MATERIAL_MODEL_VALUES.filter((m) => modelAdmitsJoints(m))).toEqual(['mohr_coulomb', 'hoek_brown']);
  });

  it('residual: solo Mohr-Coulomb', () => {
    expect(MATERIAL_MODEL_VALUES.filter((m) => modelAdmitsResidual(m))).toEqual(['mohr_coulomb']);
  });

  it('un modelo ausente es Mohr-Coulomb', () => {
    expect([modelAdmitsAnisotropy(undefined), modelAdmitsJoints(null), modelAdmitsResidual(undefined)]).toEqual([true, true, true]);
  });

  it('lo que el predicado dice es lo que la validación rechaza', () => {
    const base: Record<string, Material> = {
      mohr_coulomb: MC,
      undrained: { id: 'm', name: 'a', model: 'undrained', unit_weight: 18, undrained_strength: 40 },
      hoek_brown: { id: 'm', name: 'a', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7 },
      shansep: { id: 'm', name: 'a', model: 'shansep', unit_weight: 18, shansep: { ratio: 0.25, ocr: 2 } },
      barton_bandis: BB,
      shear_normal: SHEAR,
    };
    for (const model of MATERIAL_MODEL_VALUES) {
      const material = base[model]!;
      const rejects = (extra: Partial<Material>, field: string): boolean => errors(doc({ ...material, ...extra })).some(([, text]) => text.includes(`no admite el campo '${field}'`));
      expect(rejects({ anisotropy: [[-90, 1], [90, 1]] }, 'anisotropy'), `${model}: anisotropy`).toBe(!modelAdmitsAnisotropy(model));
      expect(rejects({ joints: [jointMc()] }, 'joints'), `${model}: joints`).toBe(!modelAdmitsJoints(model));
      expect(rejects({ residual: { cohesion: 0, friction_angle: 0 } }, 'residual'), `${model}: residual`).toBe(!modelAdmitsResidual(model));
    }
  });
});

describe('missingResidual: lo que falta para el estado «Residual»', () => {
  it('materiales Mohr-Coulomb y juntas Mohr-Coulomb sin residual, con su índice', () => {
    const rock: Material = { id: 'roca', name: 'r', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7, joints: [jointMc({ strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } }), jointMc()] };
    const list = missingResidual({ materials: [MC, rock, { ...MC, id: 'ok', residual: { cohesion: 1, friction_angle: 2 } }, BB] });
    expect(list.map((x) => [x.material.id, x.index, x.joint])).toEqual([
      ['m', 0, null],
      ['roca', 1, 1],
    ]);
  });

  it('coincide con lo que la validación rechaza con el estado «Residual»', () => {
    const materials: Material[] = [MC, { ...MC, id: 'n', residual: { cohesion: 1, friction_angle: 2 }, joints: [jointMc()] }];
    const expected = missingResidual({ materials }).map((x) => (x.joint === null ? `/materials/${x.index}/residual` : `/materials/${x.index}/joints/${x.joint}/strength/residual`));
    expect(paths(doc(materials, { strength_state: 'residual' }))).toEqual(expected);
    expect(paths(doc(materials))).toEqual([]);
  });

  it('un modelo sin materiales no rompe', () => {
    expect(missingResidual({ materials: [] })).toEqual([]);
  });
});
