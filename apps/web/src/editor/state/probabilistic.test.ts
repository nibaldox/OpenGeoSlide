// Validación local de `analysis.probabilistic` (v0.9, M2-WA): los textos E-01 a E-22 son los del motor. La prueba corre los 39 casos de la sonda `s10`
// de C1 (el oráculo de los textos, que `validate.rs` reproduce), compara cada texto con el `.out.txt` versionado de la sonda y comprueba lo que la
// sonda no cubre: E-22 con N pequeño, E19a.2 (`strength_gradient`, `gsi` en [0, 100], el par residual), el orden, la lista completa de errores y la
// matemática de la masa de truncación (erfc de fdlibm, Φ, Cholesky).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../types';
import { ERFC_CONSTANTS, cholesky, erfc, ndtr, nextDown, nextUp, stdMass } from './probMath';
import {
  PROB_DOMAINS,
  PROB_MATERIAL_PARAMS,
  PROB_PARAMS_BY_MODEL,
  lognormalParams,
  probModelValue,
  probParamOf,
  probQuantityOf,
  rustNumber,
  truncationMass,
  validateProbabilistic,
} from './probabilistic';
import { validateLocal } from './validateLocal';
import fixtures from './data/prob_errors_s10.json';

interface Case {
  id: string;
  model: ModelDoc;
  expected: string | null;
}
const CASES = fixtures as unknown as Case[];

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const first = (d: ModelDoc) => validateProbabilistic(d)[0];

/** Texto de la sonda por identificador: `ok  E-07   InvalidModel: …` del `.out.txt` versionado de C1. */
function oracleTexts(): Map<string, string> {
  const url = new URL('../../../../../docs/m2/contrato/c1/sondas/s10_errores.out.txt', import.meta.url);
  const out = new Map<string, string>();
  for (const line of readFileSync(url, 'utf8').split('\n')) {
    const m = /^ok\s+(\S+)\s+(InvalidModel: .*)$/.exec(line);
    if (m) out.set(m[1]!, m[2]!.slice('InvalidModel: '.length));
  }
  return out;
}

describe('validateProbabilistic: los 43 casos de la sonda s10 (los textos del motor)', () => {
  it('los casos son los 43 de la sonda (con E-12b de E19c.6 y E-04c a E-04f de E19d.8), con 4 que la referencia acepta', () => {
    expect(CASES).toHaveLength(43);
    expect(CASES.filter((c) => c.expected === null).map((c) => c.id)).toEqual(['E-04f', 'E-13c', 'E-22', 'R-1']);
  });

  for (const c of CASES) {
    it(`${c.id}: ${c.expected === null ? 'sin error' : c.expected.slice(0, 70)}`, () => {
      const issues = validateProbabilistic(clone(c.model));
      if (c.expected === null) expect(issues.map((i) => i.text)).toEqual([]);
      else expect(issues[0]?.text).toBe(c.expected);
    });
  }

  it('cada texto coincide con el `.out.txt` versionado de la sonda (la lista del motor)', () => {
    const oracle = oracleTexts();
    expect(oracle.size).toBe(39);
    for (const c of CASES) {
      if (c.expected === null) continue;
      expect(oracle.get(c.id), c.id).toBe(c.expected);
      expect(validateProbabilistic(clone(c.model))[0]?.text, c.id).toBe(oracle.get(c.id)!);
    }
  });

  it('el identificador de cada primer error es el de PROPUESTA §6', () => {
    const IDS: Record<string, string> = {
      'E-01': 'E-01', 'E-02': 'E-02', 'E-03': 'E-03', 'E-04': 'E-04', 'E-04c': 'E-04', 'E-04d': 'E-04', 'E-04e': 'E-04', 'E-04b': 'E-04b', 'E-05': 'E-05', 'E-05b': 'E-05', 'E-06': 'E-06', 'E-07': 'E-07',
      'E-08': 'E-08', 'E-09': 'E-09', 'E-09s': 'E-09', 'E-09b': 'E-09b', 'E-10': 'E-10', 'E-11': 'E-11', 'E-11u': 'E-11', 'E-11s': 'E-11', 'E-11b': 'E-11b',
      'E-11c': 'E-11c', 'E-12': 'E-12', 'E-12b': 'E-12b', 'E-13': 'E-13', 'E-13b': 'E-13', 'E-14': 'E-14', 'E-15': 'E-15', 'E-15b': 'E-15', 'E-15c': 'E-15', 'E-15d': 'E-15',
      'E-16': 'E-16', 'E-17': 'E-17', 'E-17b': 'E-17', 'E-18': 'E-18', 'E-18b': 'E-18b', 'E-19': 'E-19', 'E-20': 'E-20', 'E-20b': 'E-20',
    };
    for (const c of CASES) {
      if (c.expected === null) continue;
      expect(validateProbabilistic(clone(c.model))[0]?.id, c.id).toBe(IDS[c.id]);
    }
  });
});

describe('validateProbabilistic: lo que la sonda no cubre', () => {
  const caso = (id: string): ModelDoc => clone(CASES.find((c) => c.id === id)!.model);
  const base = (): ModelDoc => caso('E-13c'); // un documento válido con una variable sobre el GSI de una roca

  it('sin el bloque no hay errores; con `null`, tampoco', () => {
    const d = caso('E-01');
    delete d.analysis.probabilistic;
    expect(validateProbabilistic(d)).toEqual([]);
    d.analysis.probabilistic = null;
    expect(validateProbabilistic(d)).toEqual([]);
  });

  it('E-01 es el único error con una versión anterior: nada más se evalúa', () => {
    const d = caso('E-02'); // 0.9 y variables vacío
    d.version = '0.8';
    expect(validateProbabilistic(d).map((i) => i.id)).toEqual(['E-01']);
    expect(first(d)?.path).toBe('/analysis/probabilistic');
  });

  it('E-22: hipercubo latino con correlaciones y N pequeño, con el texto del motor', () => {
    const d = caso('E-22');
    // 9 variables correlacionadas en cadena con N = 10 (9 + 1 ≥ 10): ya no alcanza.
    const mats = ['m', 'u', 'r'];
    d.materials = mats.map((id) => ({ id, name: id, model: 'mohr_coulomb', unit_weight: 18, cohesion: 20, friction_angle: 30 }));
    d.regions.forEach((r) => (r.material = 'm'));
    const params = ['unit_weight', 'cohesion', 'friction_angle'] as const;
    const variables = mats.flatMap((m) => params.map((p) => ({ id: `${m}_${p}`, target: { material: m, param: p }, dist: 'normal' as const, sd: 1 })));
    const correlations = variables.slice(1).map((v, i) => ({ a: variables[i]!.id, b: v.id, rho: 0.1 }));
    d.analysis.probabilistic = { variables, correlations, reliability: { method: 'latin_hypercube', samples: 10 } };
    const issues = validateProbabilistic(d);
    expect(issues.map((i) => i.id)).toEqual(['E-22']);
    expect(issues[0]?.text).toBe('latin_hypercube con correlaciones necesita más muestras que variables correlacionadas (9 variables, samples = 10)');
    // Con 11 muestras (> 9 + 1) se acepta, y por omisión (1000) también.
    d.analysis.probabilistic.reliability = { method: 'latin_hypercube', samples: 11 };
    expect(validateProbabilistic(d)).toEqual([]);
    d.analysis.probabilistic.reliability = { method: 'latin_hypercube' };
    expect(validateProbabilistic(d)).toEqual([]);
  });

  it('E-04 (E19d.8): el id no tiene espacios al inicio ni al final; los de Rust (U+0085 sí, U+FEFF no); dentro del id se admiten', () => {
    const d = base();
    const withId = (id: string): ModelDoc => {
      const c = clone(d);
      c.analysis.probabilistic = { variables: [{ id, target: { material: 'm', param: 'cohesion' }, dist: 'normal', sd: 2 }], reliability: { method: 'taylor' } };
      return c;
    };
    const TEXT = 'el id de la variable 0 está vacío o tiene espacios al inicio o al final';
    for (const id of ['', '   ', ' x', 'x ', 'x\t', '\n', '\u0085x', 'x\u00a0', '\u3000x\u2003', 'x\u2028']) {
      const [e] = validateProbabilistic(withId(id));
      expect(e?.id, JSON.stringify(id)).toBe('E-04');
      expect(e?.text, JSON.stringify(id)).toBe(TEXT);
      expect(e?.path).toBe('/analysis/probabilistic/variables/0/id');
    }
    for (const id of ['a b', 'x\ufeff', '\ufeffx', 'cohesión 1', 'x\u200b']) expect(validateProbabilistic(withId(id)), JSON.stringify(id)).toEqual([]);
    // El índice del texto es el de la variable que falla.
    const two = withId('a');
    two.analysis.probabilistic!.variables.push({ id: ' y', target: { material: 'm', param: 'friction_angle' }, dist: 'normal', sd: 1 });
    expect(validateProbabilistic(two)[0]?.text).toBe('el id de la variable 1 está vacío o tiene espacios al inicio o al final');
  });

  it('E-12b y E19c.6: la lognormal con CV extremo se acepta hasta q = 1e160 y se rechaza cuando q desborda', () => {
    const d = base();
    d.analysis.probabilistic = { variables: [{ id: 'c', target: { material: 'm', param: 'cohesion' }, dist: 'lognormal', sd: 20 * 1e160 }], reliability: { method: 'taylor' } };
    expect(validateProbabilistic(d)).toEqual([]);
    expect(lognormalParams(20, 20 * 1e160)!.s).toBeCloseTo(Math.sqrt(2 * Math.log(1e160)), 6);
    expect(lognormalParams(20, 20 * 1e-8)!.s).toBeCloseTo(1e-8, 15);
    // ru = 0,1 con sd = 1e308: q = 1e309 desborda.
    d.analysis.probabilistic.variables = [{ id: 'x', target: { material: 'm', param: 'ru' }, dist: 'lognormal', sd: 1e308 }];
    const [e] = validateProbabilistic(d);
    expect(e?.id).toBe('E-12b');
    expect(e?.text).toBe(`la variable 'x' es lognormal: la desviación (1${'0'.repeat(308)}) es demasiado grande para la media (0.1)`);
    expect(e?.path).toBe('/analysis/probabilistic/variables/0/sd');
  });

  it('E-07 lista los diez parámetros, con strength_gradient (E19a.2), en el orden del motor', () => {
    expect(PROB_MATERIAL_PARAMS).toEqual(['unit_weight', 'cohesion', 'friction_angle', 'ru', 'undrained_strength', 'strength_gradient', 'ucs', 'gsi', 'mi', 'disturbance']);
    expect(first(caso('E-07'))?.text).toContain('(admite: unit_weight, cohesion, friction_angle, ru, undrained_strength, strength_gradient, ucs, gsi, mi, disturbance)');
  });

  it('strength_gradient: variable válida en un material `undrained` (sin restricción de signo) y E-08 en otro modelo', () => {
    const d = caso('E-08'); // material 'u' undrained con Su
    d.materials.find((m) => m.id === 'u')!.strength_gradient = -1.5;
    d.analysis.probabilistic = { variables: [{ id: 'g', target: { material: 'u', param: 'strength_gradient' }, dist: 'normal', sd: 0.3 }], reliability: { method: 'taylor' } };
    expect(validateProbabilistic(d)).toEqual([]);
    expect(probModelValue(d, { material: 'u', param: 'strength_gradient' })).toBe(-1.5);
    // lognormal con la media negativa: E-12
    d.analysis.probabilistic.variables[0]!.dist = 'lognormal';
    expect(first(d)?.text).toBe("la variable 'g' es lognormal: el valor del modelo (-1.5) debe ser > 0");
    // el material mohr_coulomb no admite strength_gradient
    d.analysis.probabilistic.variables[0] = { id: 'g', target: { material: 'm', param: 'strength_gradient' }, dist: 'normal', sd: 0.3 };
    expect(first(d)?.text).toBe(`la variable 'g': el material 'm' con model "mohr_coulomb" no admite el parámetro 'strength_gradient'`);
    expect(PROB_PARAMS_BY_MODEL.undrained).toContain('strength_gradient');
    expect(PROB_PARAMS_BY_MODEL.mohr_coulomb).not.toContain('strength_gradient');
  });

  it('ru solo en mohr_coulomb; unit_weight en todo modelo (E-08 y aceptación)', () => {
    const d = caso('E-08');
    d.analysis.probabilistic = { variables: [{ id: 'x', target: { material: 'u', param: 'ru' }, dist: 'uniform', min: 0, max: 0.3 }], reliability: { method: 'taylor' } };
    expect(first(d)?.text).toBe(`la variable 'x': el material 'u' con model "undrained" no admite el parámetro 'ru'`);
    d.analysis.probabilistic.variables[0] = { id: 'x', target: { material: 'u', param: 'unit_weight' }, dist: 'normal', sd: 1 };
    expect(validateProbabilistic(d)).toEqual([]);
  });

  it('gsi: el dominio es [0, 100] (E19a.2): 3 es válido y 101 da E-13 con el dominio', () => {
    const d = base();
    expect(validateProbabilistic(d)).toEqual([]);
    d.materials.find((m) => m.id === 'r')!.gsi = 101;
    expect(first(d)?.text).toBe("la variable 'x': el valor del modelo (101) está fuera del dominio de gsi: [0, 100]");
    expect(PROB_DOMAINS.gsi.text).toBe('[0, 100]');
  });

  it('el par residual: bajo strength_state "residual" la media de cohesion es residual.cohesion (R-1)', () => {
    const d = caso('R-1');
    expect(probModelValue(d, { material: 'm', param: 'cohesion' })).toBe(2);
    expect(validateProbabilistic(d)).toEqual([]);
    // con el rango [5, 30] la media residual (2) queda fuera: el texto del motor la nombra
    d.analysis.probabilistic!.variables[0]!.min = 5;
    expect(first(d)?.text).toBe("la variable 'x': el valor del modelo (2) está fuera de [min, max] = [5, 30]");
    // con el estado de pico, la media es la cohesión de pico (20) y entra en [5, 30]
    d.analysis.strength_state = 'peak';
    expect(probModelValue(d, { material: 'm', param: 'cohesion' })).toBe(20);
    expect(validateProbabilistic(d)).toEqual([]);
  });

  it('el valor del modelo de ru sin declarar es 0; kh sin sismo es 0; el desplazamiento de la piezométrica es 0', () => {
    const d = caso('E-12');
    delete d.materials[0]!.ru;
    expect(probModelValue(d, { material: 'm', param: 'ru' })).toBe(0);
    delete d.analysis.seismic;
    expect(probModelValue(d, { seismic: 'kh' })).toBe(0);
    expect(probModelValue(d, { water: 'piezometric_shift' })).toBe(0);
    d.analysis.seismic = { kh: 0.07, kv: 0 };
    expect(probModelValue(d, { seismic: 'kh' })).toBe(0.07);
    expect(probModelValue(d, { material: 'zz', param: 'ru' })).toBeNull();
    expect(probModelValue(d, { material: 'm' })).toBeNull();
  });

  it('devuelve todos los errores, el primero es el del motor, y no calcula la masa de una variable con error', () => {
    const d = caso('E-10');
    const V = (id: string, param: string, extra: object) => ({ id, target: { material: 'm', param }, dist: 'normal', sd: 1, ...extra });
    d.analysis.probabilistic = {
      variables: [V('a', 'cohesion', { sd: 0 }), V('b', 'friction_angle', { min: 35, max: 40 }), V('c', 'unit_weight', { min: 18 - 1e-13, max: 18 + 1e-13 })],
      correlations: [{ a: 'a', b: 'zz', rho: 0.1 }],
      reliability: { method: 'taylor', seed: 1 },
      sensitivity: { points: 4 },
    } as unknown as ModelDoc['analysis']['probabilistic'];
    const got = validateProbabilistic(d);
    expect(got.map((i) => i.id)).toEqual(['E-11b', 'E-13', 'E-14', 'E-15', 'E-18', 'E-20']);
    expect(got[0]).toMatchObject({ path: '/analysis/probabilistic/variables/0/sd', variable: 'a' });
    expect(got[1]).toMatchObject({ path: '/analysis/probabilistic/variables/1/min', variable: 'b' });
    expect(got[2]).toMatchObject({ path: '/analysis/probabilistic/variables/2/min', variable: 'c' });
    expect(got[3]?.path).toBe('/analysis/probabilistic/correlations/0/b');
    expect(got[4]?.path).toBe('/analysis/probabilistic/reliability/seed');
    expect(got[5]?.path).toBe('/analysis/probabilistic/sensitivity/points');
  });

  it('E-03 y E-02 juntos: variables vacío y sin confiabilidad ni sensibilidad', () => {
    const d = caso('E-02');
    d.analysis.probabilistic = { variables: [] };
    expect(validateProbabilistic(d).map((i) => i.id)).toEqual(['E-02', 'E-03']);
  });

  it('E-16 nombra los pares en el orden dado y con el formato de Rust', () => {
    expect(first(caso('E-16'))?.text).toBe('la matriz de correlación no es definida positiva (pares: a~b = 0.9, b~c = 0.9, a~c = -0.9)');
  });

  it('un target con forma de {water} o {seismic} y dos en el mismo campo: E-10 nombra el primero', () => {
    const d = caso('E-09b');
    d.water = { piezometric_line: [[0, 3], [20, 3]] };
    d.analysis.probabilistic = {
      variables: [
        { id: 'n1', target: { water: 'piezometric_shift' }, dist: 'normal', sd: 0.5 },
        { id: 'n2', target: { water: 'piezometric_shift' }, dist: 'normal', sd: 0.5 },
      ],
      reliability: { method: 'taylor' },
    };
    expect(first(d)?.text).toBe("las variables 'n1' y 'n2' apuntan al mismo campo");
    d.analysis.probabilistic.variables[1] = { id: 'kh', target: { seismic: 'kh' }, dist: 'triangular', min: 0, max: 0.15 };
    expect(validateProbabilistic(d)).toEqual([]);
  });

  it('el campo `source` no cambia la validación (variables_without_source es una nota, no un error)', () => {
    const d = base();
    d.analysis.probabilistic!.variables[0]!.source = 'ensayos';
    expect(validateProbabilistic(d)).toEqual([]);
  });

  it('validateLocal integra los errores del bloque con los textos del motor y la puerta de versión, sin repetir E-01', () => {
    const d = caso('E-11b'); // sd = 0
    const local = validateLocal(d).filter((i) => i.path?.startsWith('/analysis/probabilistic'));
    const errors = local.filter((i) => i.severity === 'error');
    expect(errors.map((i) => i.text)).toEqual(["la variable 'x': sd debe ser finita y > 0, no 0"]);
    expect(errors[0]).toMatchObject({ code: 'editor.probabilistic', source: 'local', path: '/analysis/probabilistic/variables/0/sd' });
    // La nota de las variables de material sin `source` no bloquea: es informativa, como `variables_without_source` del motor.
    const notes = local.filter((i) => i.severity === 'nota');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ code: 'editor.variables_without_source', path: '/analysis/probabilistic/variables' });
    expect(notes[0]!.text).toContain('«x»');
    d.analysis.probabilistic!.variables[0]!.source = 'ensayos CD';
    expect(validateLocal(d).filter((i) => i.code === 'editor.variables_without_source')).toEqual([]);
    const old = caso('E-01'); // version 0.8
    const issues = validateLocal(old).filter((i) => i.text.includes('requiere version'));
    expect(issues.map((i) => i.text)).toEqual(['analysis.probabilistic requiere version "0.9"']);
  });
});

describe('probabilistic: números y campos apuntados', () => {
  it('rustNumber escribe como format!("{x}") de Rust', () => {
    expect(rustNumber(30)).toBe('30');
    expect(rustNumber(0.1)).toBe('0.1');
    expect(rustNumber(-1.5)).toBe('-1.5');
    expect(rustNumber(89.5)).toBe('89.5');
    expect(rustNumber(1e-12)).toBe('0.000000000001');
    expect(rustNumber(1.5e-7)).toBe('0.00000015');
    expect(rustNumber(1e21)).toBe('1000000000000000000000');
    expect(rustNumber(1.2345e22)).toBe('12345000000000000000000');
    expect(rustNumber(9007199254740992)).toBe('9007199254740992');
    expect(rustNumber(-0)).toBe('-0');
    expect(rustNumber(Infinity)).toBe('inf');
    expect(rustNumber(NaN)).toBe('NaN');
  });

  it('probParamOf y probQuantityOf: cada campo apuntado tiene su magnitud (para convertir unidades)', () => {
    expect(probParamOf({ material: 'm', param: 'cohesion' })).toBe('cohesion');
    expect(probParamOf({ water: 'piezometric_shift' })).toBe('piezometric_shift');
    expect(probParamOf({ seismic: 'kh' })).toBe('kh');
    expect(probParamOf({ material: 'm', param: 'phi_r' })).toBeNull();
    expect(probParamOf({})).toBeNull();
    expect(probParamOf(null)).toBeNull();
    const q = (t: object) => probQuantityOf(t);
    expect(q({ material: 'm', param: 'unit_weight' })).toBe('unitWeight');
    for (const p of ['cohesion', 'undrained_strength', 'ucs']) expect(q({ material: 'm', param: p })).toBe('stress');
    expect(q({ material: 'm', param: 'strength_gradient' })).toBe('stressGradient');
    expect(q({ water: 'piezometric_shift' })).toBe('length');
    for (const p of ['friction_angle', 'ru', 'gsi', 'mi', 'disturbance']) expect(q({ material: 'm', param: p })).toBe('none');
    expect(q({ seismic: 'kh' })).toBe('none');
    expect(q({})).toBe('none');
  });
});

describe('probMath: erfc de fdlibm, Φ, masa de truncación y Cholesky', () => {
  it('los 55 coeficientes de erfc: el decimal y los 64 bits coinciden', () => {
    expect(ERFC_CONSTANTS).toHaveLength(55);
    const dv = new DataView(new ArrayBuffer(8));
    for (const [name, value, hex] of ERFC_CONSTANTS) {
      dv.setFloat64(0, value);
      const bits = `0x${dv.getBigUint64(0).toString(16).toUpperCase().padStart(16, '0')}`;
      expect(bits, name).toBe(hex);
    }
  });

  it('erfc coincide con la de la biblioteca de Python (a 1e-15 relativo)', () => {
    const table: [number, number][] = [
      [0.5, 0.4795001221869535],
      [2, 0.004677734981047266],
      [10, 2.088487583762545e-45],
      [-1, 1.8427007929497148],
      [1, 0.15729920705028513],
      [0.1, 0.887537083981715],
      [5, 1.537459794428035e-12],
      [1.5, 0.033894853524689274],
      [20, 5.395865611607901e-176],
      [-3, 1.9999779095030015],
      [0.8, 0.2578990352923395],
    ];
    for (const [x, want] of table) expect(Math.abs(erfc(x) - want) / want, `erfc(${x})`).toBeLessThan(1e-15);
    expect(erfc(0)).toBe(1);
    expect(erfc(Infinity)).toBe(0);
    expect(erfc(-Infinity)).toBe(2);
    expect(erfc(NaN)).toBeNaN();
    expect(erfc(30)).toBe(0);
  });

  it('Φ: simetría, valores conocidos y colas', () => {
    expect(ndtr(0)).toBe(0.5);
    expect(ndtr(Infinity)).toBe(1);
    expect(ndtr(-Infinity)).toBe(0);
    expect(ndtr(1.959963984540054)).toBeCloseTo(0.975, 12);
    expect(Math.abs(ndtr(-8) - 6.22096057427182e-16) / 6.22096057427182e-16).toBeLessThan(1e-14);
    expect(ndtr(-1) + ndtr(1)).toBeCloseTo(1, 15);
  });

  it('stdMass: ±1σ deja 0,6827 y una cola extrema conserva la precisión', () => {
    const [m, lost] = stdMass(-1, 1);
    expect(m).toBeCloseTo(0.6826894921370859, 14);
    expect(m + lost).toBeCloseTo(1, 15);
    // [8, 9]: masa ≈ Φ(−8) − Φ(−9): sin cancelación contra 1
    const [tail] = stdMass(8, 9);
    expect(tail).toBeGreaterThan(6e-16);
    expect(tail).toBeLessThan(6.3e-16);
  });

  it('nextUp y nextDown: el siguiente flotante representable', () => {
    expect(nextUp(0)).toBe(5e-324);
    expect(nextDown(1)).toBe(1 - 2 ** -53);
    expect(nextUp(1)).toBe(1 + 2 ** -52);
    expect(nextDown(0)).toBe(-5e-324);
    expect(nextUp(-1)).toBe(-(1 - 2 ** -53));
    expect(nextUp(Infinity)).toBe(Infinity);
  });

  it('truncationMass: normal ±1σ, uniforme, triangular y la cola del dominio', () => {
    expect(truncationMass('normal', 'cohesion', 20, 4, 16, 24).mass).toBeCloseTo(0.6826894921370859, 14);
    expect(truncationMass('uniform', 'cohesion', 20, null, 10, 30).mass).toBe(1);
    expect(truncationMass('uniform', 'ru', 0.1, null, 0, 1.5)).toMatchObject({ a: 0, b: 1 - 2 ** -53 });
    expect(truncationMass('triangular', 'kh', 0.05, null, 0, 0.15).mass).toBeCloseTo(1, 15);
    // normal con la media a 0 en un dominio [0, ∞): queda la mitad
    expect(truncationMass('normal', 'cohesion', 0, 1, null, null).mass).toBeCloseTo(0.5, 15);
    // lognormal sin truncar: masa 1
    expect(truncationMass('lognormal', 'unit_weight', 18, 1, null, null).mass).toBeCloseTo(1, 14);
    // un intervalo estrecho lejos de la media no deja masa (E-14)
    expect(truncationMass('normal', 'cohesion', 20, 1, 60, 61).mass).toBeLessThan(1e-12);
  });

  it('cholesky: una matriz definida positiva, una singular y una que no lo es', () => {
    const l = cholesky([[1, 0.5], [0.5, 1]])!;
    expect(l[0]![0]).toBe(1);
    expect(l[1]![0]).toBe(0.5);
    expect(l[1]![1]).toBeCloseTo(Math.sqrt(0.75), 15);
    expect(cholesky([[1, 1], [1, 1]])).toBeNull();
    expect(cholesky([[1, 0.9, -0.9], [0.9, 1, 0.9], [-0.9, 0.9, 1]])).toBeNull();
    expect(cholesky([[1]])).toEqual([[1]]);
  });
});
