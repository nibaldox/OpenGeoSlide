// Unidades de los campos de la v0.8 (briefs/07_CONTRATOS_M1.md F8.11; brief M1-1 W-A, punto 8; X42 §7 riesgo 4: «sin una prueba por campo,
// un campo de esfuerzo nuevo queda sin convertir sin error»). Una prueba por campo:
//  - se convierten como esfuerzo: `jcs`, las dos columnas de `strength_curve`, la cohesión de `residual`, y en cada junta su cohesión, su
//    `jcs`, las dos columnas de su curva y la cohesión de su residual;
//  - no cambian: `phi_r`, `jrc`, las dos columnas de `anisotropy` (α en grados y el factor f), el buzamiento, su sentido, la ventana A/B y
//    los ángulos de fricción.
// Con `OGS_V08_ENGINE` y un `OGS_BIN` que conozca la 0.8, el FS en imperial es igual al del SI, campo por campo, y dejar un campo sin
// convertir lo cambia (el control de que cada prueba mide su campo). El motor de referencia (v0.6.0) no lee la 0.8:
//   OGS_V08_ENGINE=1 OGS_BIN=<ogs con la 0.8> pnpm test
import { describe, expect, it } from 'vitest';
import type { JointSpec, Material, Point } from '../../engine/types';
import type { ModelDoc } from '../types';
import { engineRun, haveEngine, OGS_BIN } from './engineRun.testutil';
import { UNIT_FACTORS, convertDocUnits } from './units';

const K = UNIT_FACTORS.stress;
const haveV08Engine = process.env.OGS_V08_ENGINE !== undefined && haveEngine;

const MC: Material = { id: 'm', name: 'Roca', model: 'mohr_coulomb', unit_weight: 24, cohesion: 30, friction_angle: 35 };
const CURVE: Point[] = [[0, 2], [50, 30], [200, 95], [800, 300]];
const BB: Material = { id: 'm', name: 'Estratificación', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 };
const SHEAR: Material = { id: 'm', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, strength_curve: CURVE };
const ANISOTROPY: Point[] = [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]];

/** Junta que buza 30° hacia la izquierda: en este talud (desliza hacia −x) casi toda la base queda dentro de su ventana. */
const joint = (strength: JointSpec['strength']): JointSpec => ({ dip: 30, dip_direction: 'left', a: 20, b: 40, strength });
const JOINT_MC = joint({ model: 'mohr_coulomb', cohesion: 4, friction_angle: 20 });
const JOINT_MC_RESIDUAL = joint({ model: 'mohr_coulomb', cohesion: 4, friction_angle: 20, residual: { cohesion: 1, friction_angle: 14 } });
const JOINT_BB = joint({ model: 'barton_bandis', phi_r: 24, jrc: 6, jcs: 40000 });
const JOINT_CURVE = joint({ model: 'shear_normal', strength_curve: CURVE });

/** Talud de ACADS 1(a) (10 m, 2:1) con un círculo fijo, en SI. */
function model(material: Material, analysis: Partial<ModelDoc['analysis']> = {}): ModelDoc {
  return {
    format: 'opengeoslide',
    version: '0.8',
    meta: { id: 'unidades-v08', title: 'Unidades v0.8' },
    units: 'SI',
    materials: [material],
    regions: [{ material: material.id, polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }],
    slope: { direction: 'auto' },
    analysis: { methods: ['bishop', 'spencer'], slices: 30, surface: { type: 'circle', xc: 26.17, yc: 59.59, r: 34.8 }, ...analysis },
  };
}

const imperial = (doc: ModelDoc): Material => convertDocUnits(doc, 'imperial').materials[0] as Material;
const relErr = (a: number, b: number): number => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);

describe('convertDocUnits: los campos de esfuerzo de la v0.8, uno por uno (1 kPa = 20,885434 psf)', () => {
  it('el factor de esfuerzo es el de siempre', () => {
    expect(K).toBeCloseTo(20.885434, 5);
  });

  it('jcs de un material Barton-Bandis', () => {
    expect(imperial(model(BB)).jcs).toBeCloseTo(50000 * K, 6);
  });

  it('la primera columna (σ′n) de strength_curve', () => {
    expect(imperial(model(SHEAR)).strength_curve?.map((p) => p[0])).toEqual(CURVE.map((p) => p[0] * K));
  });

  it('la segunda columna (τ) de strength_curve', () => {
    expect(imperial(model(SHEAR)).strength_curve?.map((p) => p[1])).toEqual(CURVE.map((p) => p[1] * K));
  });

  it('la cohesión de residual de un material Mohr-Coulomb', () => {
    expect(imperial(model({ ...MC, residual: { cohesion: 12, friction_angle: 25 } })).residual?.cohesion).toBeCloseTo(12 * K, 9);
  });

  it('la cohesión de una junta Mohr-Coulomb', () => {
    expect(imperial(model({ ...MC, joints: [JOINT_MC] })).joints?.[0]?.strength.cohesion).toBeCloseTo(4 * K, 9);
  });

  it('la cohesión de la residual de una junta Mohr-Coulomb', () => {
    expect(imperial(model({ ...MC, joints: [JOINT_MC_RESIDUAL] })).joints?.[0]?.strength.residual?.cohesion).toBeCloseTo(1 * K, 9);
  });

  it('jcs de una junta Barton-Bandis', () => {
    expect(imperial(model({ ...MC, joints: [JOINT_BB] })).joints?.[0]?.strength.jcs).toBeCloseTo(40000 * K, 6);
  });

  it('la primera columna (σ′n) de la curva de una junta', () => {
    expect(imperial(model({ ...MC, joints: [JOINT_CURVE] })).joints?.[0]?.strength.strength_curve?.map((p) => p[0])).toEqual(CURVE.map((p) => p[0] * K));
  });

  it('la segunda columna (τ) de la curva de una junta', () => {
    expect(imperial(model({ ...MC, joints: [JOINT_CURVE] })).joints?.[0]?.strength.strength_curve?.map((p) => p[1])).toEqual(CURVE.map((p) => p[1] * K));
  });

  it('todas las familias de un material, no solo la primera', () => {
    const out = imperial(model({ ...MC, joints: [JOINT_MC, JOINT_BB, JOINT_CURVE, JOINT_MC_RESIDUAL] })).joints as JointSpec[];
    expect(out[0]?.strength.cohesion).toBeCloseTo(4 * K, 9);
    expect(out[1]?.strength.jcs).toBeCloseTo(40000 * K, 6);
    expect(out[2]?.strength.strength_curve?.[3]).toEqual([800 * K, 300 * K]);
    expect(out[3]?.strength.residual?.cohesion).toBeCloseTo(1 * K, 9);
  });
});

describe('convertDocUnits: lo que no tiene unidad de esfuerzo no cambia', () => {
  it('phi_r y jrc de un material Barton-Bandis', () => {
    const out = imperial(model(BB));
    expect([out.phi_r, out.jrc]).toEqual([28, 8]);
  });

  it('las dos columnas de anisotropy (α en grados y el factor f)', () => {
    expect(imperial(model({ ...MC, anisotropy: ANISOTROPY })).anisotropy).toEqual(ANISOTROPY);
  });

  it('el ángulo de fricción de residual', () => {
    expect(imperial(model({ ...MC, residual: { cohesion: 12, friction_angle: 25 } })).residual?.friction_angle).toBe(25);
  });

  it('el buzamiento, su sentido y la ventana A/B de una junta', () => {
    const j = imperial(model({ ...MC, joints: [JOINT_MC] })).joints?.[0] as JointSpec;
    expect([j.dip, j.dip_direction, j.a, j.b]).toEqual([30, 'left', 20, 40]);
  });

  it('los ángulos de una junta: fricción, fricción residual, phi_r y jrc', () => {
    const out = imperial(model({ ...MC, joints: [JOINT_MC_RESIDUAL, JOINT_BB] })).joints as JointSpec[];
    expect(out[0]?.strength.friction_angle).toBe(20);
    expect(out[0]?.strength.residual?.friction_angle).toBe(14);
    expect([out[1]?.strength.phi_r, out[1]?.strength.jrc]).toEqual([24, 6]);
  });

  it('analysis.strength_state', () => {
    const doc = model({ ...MC, residual: { cohesion: 12, friction_angle: 25 } }, { strength_state: 'residual' });
    expect(convertDocUnits(doc, 'imperial').analysis.strength_state).toBe('residual');
  });
});

describe('convertDocUnits: no inventa campos ni toca el documento original', () => {
  const all: Material[] = [BB, SHEAR, { ...MC, residual: { cohesion: 12, friction_angle: 25 }, joints: [JOINT_MC, JOINT_MC_RESIDUAL, JOINT_BB, JOINT_CURVE] }, { ...MC, anisotropy: ANISOTROPY }];

  it.each(all.map((m) => [m.model + (m.joints ? ' con juntas' : m.anisotropy ? ' con moduladora' : ''), m] as const))('las mismas claves, en cada nivel (%s)', (_name, material) => {
    const out = imperial(model(material));
    const keys = (v: unknown): unknown => (Array.isArray(v) ? v.map(keys) : typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, keys(x)])) : typeof v);
    expect(keys(out)).toEqual(keys(material));
  });

  it('un material sin campos de la v0.8 no gana ninguno', () => {
    expect(Object.keys(imperial(model(MC))).sort()).toEqual(['cohesion', 'friction_angle', 'id', 'model', 'name', 'unit_weight']);
  });

  it('el documento de partida queda igual (las tablas y las juntas no se comparten)', () => {
    const material: Material = { ...MC, residual: { cohesion: 12, friction_angle: 25 }, joints: [structuredClone(JOINT_CURVE), structuredClone(JOINT_MC_RESIDUAL)] };
    const doc = model(material);
    const before = JSON.stringify(doc);
    const out = convertDocUnits(doc, 'imperial');
    expect(JSON.stringify(doc)).toBe(before);
    expect(out.materials[0]?.joints?.[0]).not.toBe(material.joints?.[0]);
    expect(out.materials[0]?.joints?.[0]?.strength.strength_curve).not.toBe(material.joints?.[0]?.strength.strength_curve);
    expect(out.materials[0]?.residual).not.toBe(material.residual);
  });

  it('una junta con null en un opcional (un archivo ajeno) no se rompe ni gana campos', () => {
    const odd = { ...JOINT_MC, strength: { model: 'mohr_coulomb', cohesion: 4, friction_angle: 20, residual: null, jcs: null, strength_curve: null } } as unknown as JointSpec;
    const out = imperial(model({ ...MC, joints: [odd] })).joints?.[0]?.strength as unknown as Record<string, unknown>;
    expect(out.cohesion).toBeCloseTo(4 * K, 9);
    expect([out.residual, out.jcs, out.strength_curve]).toEqual([null, null, null]);
  });
});

describe('convertDocUnits: ida y vuelta SI → imperial → SI con error relativo < 1e-9', () => {
  const material: Material = { ...MC, residual: { cohesion: 12, friction_angle: 25 }, joints: [JOINT_MC_RESIDUAL, JOINT_BB, JOINT_CURVE] };

  it('la residual y las juntas', () => {
    const back = convertDocUnits(convertDocUnits(model(material), 'imperial'), 'SI').materials[0] as Material;
    expect(relErr(back.residual?.cohesion as number, 12)).toBeLessThan(1e-9);
    expect(relErr(back.joints?.[0]?.strength.cohesion as number, 4)).toBeLessThan(1e-9);
    expect(relErr(back.joints?.[0]?.strength.residual?.cohesion as number, 1)).toBeLessThan(1e-9);
    expect(relErr(back.joints?.[1]?.strength.jcs as number, 40000)).toBeLessThan(1e-9);
    back.joints?.[2]?.strength.strength_curve?.forEach((p, i) => {
      expect(relErr(p[0], CURVE[i]![0]) < 1e-9 || CURVE[i]![0] === 0, `σ′n de la fila ${i + 1}`).toBe(true);
      expect(relErr(p[1], CURVE[i]![1]), `τ de la fila ${i + 1}`).toBeLessThan(1e-9);
    });
  });

  it('Barton-Bandis y la curva', () => {
    expect(relErr((convertDocUnits(convertDocUnits(model(BB), 'imperial'), 'SI').materials[0] as Material).jcs as number, 50000)).toBeLessThan(1e-9);
    const curve = (convertDocUnits(convertDocUnits(model(SHEAR), 'imperial'), 'SI').materials[0] as Material).strength_curve as Point[];
    curve.forEach((p, i) => expect(relErr(p[1], CURVE[i]![1])).toBeLessThan(1e-9));
  });
});

// ── FS en imperial igual al del SI, campo por campo (motor real con la 0.8) ──

interface FieldCase {
  /** Campo que mide el caso. */
  field: string;
  make: () => ModelDoc;
  /** Deja ese campo en su valor del SI dentro del modelo imperial: el FS tiene que cambiar. */
  spoil: (imp: Material, si: Material) => Material;
}

const withJoint = (m: Material, change: (s: JointSpec['strength']) => JointSpec['strength']): Material => ({
  ...m,
  joints: (m.joints ?? []).map((j, k) => (k === 0 ? { ...j, strength: change(j.strength) } : j)),
});
const siJoint = (si: Material): JointSpec['strength'] => (si.joints as JointSpec[])[0]!.strength;

const FIELD_CASES: FieldCase[] = [
  { field: 'materials[i].jcs', make: () => model(BB), spoil: (imp, si) => ({ ...imp, jcs: si.jcs }) },
  {
    field: 'materials[i].strength_curve, columna σ′n',
    make: () => model(SHEAR),
    spoil: (imp, si) => ({ ...imp, strength_curve: (imp.strength_curve as Point[]).map((p, i): Point => [(si.strength_curve as Point[])[i]![0], p[1]]) }),
  },
  {
    field: 'materials[i].strength_curve, columna τ',
    make: () => model(SHEAR),
    spoil: (imp, si) => ({ ...imp, strength_curve: (imp.strength_curve as Point[]).map((p, i): Point => [p[0], (si.strength_curve as Point[])[i]![1]]) }),
  },
  {
    field: 'materials[i].residual.cohesion',
    make: () => model({ ...MC, residual: { cohesion: 12, friction_angle: 25 } }, { strength_state: 'residual' }),
    spoil: (imp, si) => ({ ...imp, residual: { ...imp.residual!, cohesion: si.residual!.cohesion } }),
  },
  {
    field: 'materials[i].joints[k].strength.cohesion',
    make: () => model({ ...MC, joints: [JOINT_MC] }),
    spoil: (imp, si) => withJoint(imp, (s) => ({ ...s, cohesion: siJoint(si).cohesion })),
  },
  {
    field: 'materials[i].joints[k].strength.residual.cohesion',
    make: () => model({ ...MC, residual: { cohesion: 12, friction_angle: 25 }, joints: [JOINT_MC_RESIDUAL] }, { strength_state: 'residual' }),
    spoil: (imp, si) => withJoint(imp, (s) => ({ ...s, residual: { ...s.residual!, cohesion: siJoint(si).residual!.cohesion } })),
  },
  {
    field: 'materials[i].joints[k].strength.jcs',
    make: () => model({ ...MC, joints: [JOINT_BB] }),
    spoil: (imp, si) => withJoint(imp, (s) => ({ ...s, jcs: siJoint(si).jcs })),
  },
  {
    field: 'materials[i].joints[k].strength.strength_curve, columna σ′n',
    make: () => model({ ...MC, joints: [JOINT_CURVE] }),
    spoil: (imp, si) => withJoint(imp, (s) => ({ ...s, strength_curve: (s.strength_curve as Point[]).map((p, i): Point => [(siJoint(si).strength_curve as Point[])[i]![0], p[1]]) })),
  },
  {
    field: 'materials[i].joints[k].strength.strength_curve, columna τ',
    make: () => model({ ...MC, joints: [JOINT_CURVE] }),
    spoil: (imp, si) => withJoint(imp, (s) => ({ ...s, strength_curve: (s.strength_curve as Point[]).map((p, i): Point => [p[0], (siJoint(si).strength_curve as Point[])[i]![1]]) })),
  },
];

describe('unidades de la v0.8: la tabla de campos del motor', () => {
  it('hay un caso por cada campo de esfuerzo de la v0.8 (F8.11), sin repetir', () => {
    expect(FIELD_CASES.map((c) => c.field)).toEqual([
      'materials[i].jcs',
      'materials[i].strength_curve, columna σ′n',
      'materials[i].strength_curve, columna τ',
      'materials[i].residual.cohesion',
      'materials[i].joints[k].strength.cohesion',
      'materials[i].joints[k].strength.residual.cohesion',
      'materials[i].joints[k].strength.jcs',
      'materials[i].joints[k].strength.strength_curve, columna σ′n',
      'materials[i].joints[k].strength.strength_curve, columna τ',
    ]);
  });

  it.each(FIELD_CASES)('dejar sin convertir $field cambia el modelo imperial (el caso mide ese campo)', (c) => {
    const si = c.make();
    const imp = convertDocUnits(si, 'imperial');
    const spoiled = c.spoil(imp.materials[0] as Material, si.materials[0] as Material);
    expect(JSON.stringify(spoiled)).not.toBe(JSON.stringify(imp.materials[0]));
  });
});

describe.skipIf(!haveV08Engine)(`el FS no cambia al convertir, campo por campo (OGS_V08_ENGINE, motor: ${OGS_BIN})`, () => {
  const fos = (doc: ModelDoc): Record<string, number> => {
    const r = engineRun(doc);
    expect(r.code, r.out.slice(0, 400)).toBe(0);
    for (const x of r.results) expect(x.status, `${x.method} debe converger`).toBe('converged');
    return Object.fromEntries(r.results.map((x) => [x.method, x.fos as number]));
  };

  describe.each(FIELD_CASES)('$field', (c) => {
    it('Bishop y Spencer dan el mismo FS en SI y en imperial', () => {
      const si = c.make();
      const a = fos(si);
      const b = fos(convertDocUnits(si, 'imperial'));
      for (const method of ['bishop', 'spencer']) {
        expect(Number.isFinite(a[method]), `${method} SI`).toBe(true);
        expect(Math.abs((a[method] as number) - (b[method] as number)), `${method}: SI ${a[method]} vs imperial ${b[method]}`).toBeLessThan(1e-6);
      }
    });

    it('sin convertir ese campo el FS cambia (la prueba mide algo)', () => {
      const si = c.make();
      const imp = convertDocUnits(si, 'imperial');
      const wrong: ModelDoc = { ...imp, materials: [c.spoil(imp.materials[0] as Material, si.materials[0] as Material)] };
      expect(Math.abs((fos(si).bishop as number) - (fos(wrong).bishop as number))).toBeGreaterThan(1e-3);
    });
  });

  it('la moduladora no tiene unidades: el FS con anisotropy es el mismo en SI y en imperial', () => {
    const si = model({ ...MC, anisotropy: ANISOTROPY });
    const a = fos(si);
    const b = fos(convertDocUnits(si, 'imperial'));
    expect(Math.abs((a.bishop as number) - (b.bishop as number))).toBeLessThan(1e-6);
  });
});
