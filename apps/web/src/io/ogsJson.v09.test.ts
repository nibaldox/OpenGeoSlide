// Formato v0.9 en la web (F9.1, M2-WA): la puerta de la 0.9 con `analysis.probabilistic`, la versión mínima al guardar, la apertura con el mensaje del
// motor (E-01), la ida y vuelta sin pérdida del bloque, el orden canónico de sus claves y la forma estricta (solo mapas, E19a.10). Un documento sin el
// bloque no cambia de versión mínima aunque declare «0.9» (identidad, F9.1).
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import { applyCommand } from '../editor/state/reducer';
import { validateLocal } from '../editor/state/validateLocal';
import { OGS_V09, OGS_VERSIONS } from '../engine/materialModels';
import { VERSION_FIELD_TABLE, canonicalDoc, describePath, engineModel, minimalVersion, openOgsJson, saveOgsJson, v09Fields } from './ogsJson';

type Json = Record<string, unknown>;

const MC: Json = { id: 'arcilla', name: 'Arcilla', model: 'mohr_coulomb', unit_weight: 19, cohesion: 20, friction_angle: 28 };

const PROB: Json = {
  variables: [
    { id: 'c', target: { material: 'arcilla', param: 'cohesion' }, dist: 'normal', sd: 4, min: 0, source: 'ensayos CD' },
    { id: 'phi', target: { material: 'arcilla', param: 'friction_angle' }, dist: 'lognormal', sd: 2.5 },
    { id: 'napa', target: { water: 'piezometric_shift' }, dist: 'uniform', min: -1.5, max: 1 },
    { id: 'kh', target: { seismic: 'kh' }, dist: 'triangular', min: 0, max: 0.15 },
  ],
  correlations: [{ a: 'c', b: 'phi', rho: -0.5 }],
  reliability: { method: 'monte_carlo', samples: 5000, seed: 0, mode: 'fixed_surface', store_samples: false },
  sensitivity: { points: 11, span_sd: 2 },
};

const ABSENT = Symbol('sin bloque');

function model(version: string, probabilistic: unknown = PROB, analysis: Json = {}): Json {
  return {
    format: 'opengeoslide',
    version,
    meta: {},
    units: 'SI',
    materials: [MC],
    regions: [{ material: 'arcilla', polygon: [[0, 0], [30, 0], [30, 10], [10, 10], [0, 10]] }],
    water: { piezometric_line: [[0, 4], [30, 4]] },
    slope: { direction: 'auto' },
    analysis: { methods: ['bishop'], surface: { type: 'circle', xc: 12, yc: 18, r: 14 }, seismic: { kh: 0.05, kv: 0 }, ...(probabilistic === ABSENT ? {} : { probabilistic }), ...analysis },
  };
}

const open = (m: unknown) => openOgsJson(JSON.stringify(m));
const errors = (m: unknown) => open(m).issues.filter((i) => i.severity === 'error');
const docOf = (m: unknown): ModelDoc => {
  const r = open(m);
  expect(r.issues.filter((i) => i.severity === 'error'), 'el archivo debe abrirse').toEqual([]);
  return r.doc as ModelDoc;
};
const saved = (doc: ModelDoc): Json => JSON.parse(saveOgsJson(doc)) as Json;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const withProb = (patch: (p: Json) => void): Json => {
  const p = clone(PROB);
  patch(p);
  return p;
};

describe('v0.9: tabla «campo → versión» (F9.1)', () => {
  it('la puerta 0.9 con v09Fields va antes de la 0.10 y OGS_VERSIONS termina en 0.10', () => {
    expect(OGS_V09).toBe('0.9');
    expect(OGS_VERSIONS.at(-1)).toBe('0.10');
    expect(VERSION_FIELD_TABLE.at(-2)).toMatchObject({ version: '0.9', fields: v09Fields });
  });

  it('v09Fields detecta el bloque (también incompleto) y trata null y ausente como sin campo', () => {
    expect(v09Fields(model('0.9'))).toEqual([
      { path: '/analysis/probabilistic', field: 'analysis.probabilistic', what: 'el análisis probabilístico (variables aleatorias, confiabilidad y sensibilidad)' },
    ]);
    expect(v09Fields(model('0.9', {}))).toHaveLength(1);
    expect(v09Fields(model('0.9', null))).toEqual([]);
    expect(v09Fields(model('0.9', ABSENT))).toEqual([]);
    expect(v09Fields({})).toEqual([]);
    expect(v09Fields(null)).toEqual([]);
  });
});

describe('v0.9: apertura y puerta de versión', () => {
  it('abre un archivo 0.9 con el bloque y conserva la versión', () => {
    const doc = docOf(model('0.9'));
    expect(doc.version).toBe('0.9');
    expect(doc.analysis.probabilistic?.variables).toHaveLength(4);
  });

  it('con una versión anterior a 0.9 el error es el del motor (E-01) y nombra el bloque', () => {
    for (const v of ['0.2', '0.5', '0.7', '0.8']) {
      const e = errors(model(v)).find((i) => i.code === 'io.version_fields');
      expect(e, `versión ${v}`).toMatchObject({ text: 'analysis.probabilistic requiere version "0.9"', path: '/analysis/probabilistic' });
    }
  });

  it('un archivo 0.9 sin el bloque se abre con la versión mínima de su contenido (la salida es la de antes)', () => {
    const plain = model('0.9', ABSENT);
    const doc = docOf(plain);
    expect(doc.version).toBe('0.2');
    expect(minimalVersion(doc)).toBe('0.2');
    expect(saved(doc).version).toBe('0.2');
    expect(JSON.stringify(canonicalDoc(doc))).not.toContain('probabilistic');
  });

  it('`probabilistic: null` es ausente: no sube la versión y no se escribe', () => {
    const doc = docOf(model('0.8', null));
    expect(minimalVersion(doc)).not.toBe('0.9');
    expect(JSON.stringify(canonicalDoc(doc))).not.toContain('probabilistic');
  });

  it('el motor simulado y validateLocal comparten la puerta: validateLocal da el mismo texto con version < 0.9', () => {
    const doc = clone(docOf(model('0.9')));
    const old = { ...doc, version: '0.8' as ModelDoc['version'] };
    const first = validateLocal(old).find((i) => i.path === '/version');
    expect(first?.text).toBe('analysis.probabilistic requiere version "0.9"');
    expect(validateLocal(doc).filter((i) => i.path === '/version')).toEqual([]);
  });
});

describe('v0.9: guardar, ida y vuelta y orden canónico', () => {
  it('guarda la versión 0.9 y abre lo guardado sin cambios (ida y vuelta)', () => {
    const doc = docOf(model('0.9'));
    const text = saveOgsJson(doc);
    expect(saved(doc).version).toBe('0.9');
    const again = docOf(JSON.parse(text));
    expect(again.analysis.probabilistic).toEqual(doc.analysis.probabilistic);
    expect(saveOgsJson(again)).toBe(text);
    expect(doc.analysis.probabilistic).toEqual(PROB);
  });

  it('`probabilistic` va al final de `analysis` y sus claves salen en el orden del contrato', () => {
    const shuffled = {
      sensitivity: { span_sd: 2, points: 11 },
      reliability: { store_samples: false, mode: 'fixed_surface', seed: 0, samples: 5000, method: 'monte_carlo' },
      correlations: [{ rho: -0.5, b: 'phi', a: 'c' }],
      variables: [{ source: 's', max: 9, min: 1, sd: 2, dist: 'normal', target: { param: 'cohesion', material: 'arcilla' }, id: 'c' }],
    };
    const out = saved(docOf(model('0.9', shuffled)));
    const analysis = out.analysis as Json;
    expect(Object.keys(analysis).at(-1)).toBe('probabilistic');
    const p = analysis.probabilistic as Json;
    expect(Object.keys(p)).toEqual(['variables', 'correlations', 'reliability', 'sensitivity']);
    expect(Object.keys((p.variables as Json[])[0]!)).toEqual(['id', 'target', 'dist', 'sd', 'min', 'max', 'source']);
    expect(Object.keys(((p.variables as Json[])[0]!.target) as Json)).toEqual(['material', 'param']);
    expect(Object.keys((p.correlations as Json[])[0]!)).toEqual(['a', 'b', 'rho']);
    expect(Object.keys(p.reliability as Json)).toEqual(['method', 'samples', 'seed', 'mode', 'store_samples']);
    expect(Object.keys(p.sensitivity as Json)).toEqual(['points', 'span_sd']);
  });

  it('los null de los opcionales y las correlaciones vacías no se escriben (un null es ausente)', () => {
    const p = {
      variables: [{ id: 'c', target: { material: 'arcilla', param: 'cohesion' }, dist: 'normal', sd: 4, min: null, max: null, source: null }],
      correlations: [],
      reliability: { method: 'taylor', samples: null, seed: null, mode: null, store_samples: null },
      sensitivity: null,
    };
    const out = saved(docOf(model('0.9', p))).analysis as Json;
    expect(out.probabilistic).toEqual({
      variables: [{ id: 'c', target: { material: 'arcilla', param: 'cohesion' }, dist: 'normal', sd: 4 }],
      reliability: { method: 'taylor' },
    });
  });

  it('`sensitivity: {}` se conserva (activa los valores por omisión)', () => {
    const out = saved(docOf(model('0.9', { variables: (PROB.variables as unknown[]).slice(0, 1), sensitivity: {} }))).analysis as Json;
    expect((out.probabilistic as Json).sensitivity).toEqual({});
  });

  it('los números no se redondean: 0,1 + 0,2 y 1e-12 vuelven iguales', () => {
    const p = withProb((x) => {
      (x.variables as Json[])[0]!.sd = 0.1 + 0.2;
      (x.variables as Json[])[1]!.sd = 1e-12;
      (x.correlations as Json[])[0]!.rho = -0.123456789012345;
    });
    const out = (saved(docOf(model('0.9', p))).analysis as Json).probabilistic as Json;
    expect((out.variables as Json[])[0]!.sd).toBe(0.1 + 0.2);
    expect((out.variables as Json[])[1]!.sd).toBe(1e-12);
    expect((out.correlations as Json[])[0]!.rho).toBe(-0.123456789012345);
  });

  it('una semilla de 2^53 − 1 vuelve exacta', () => {
    const p = withProb((x) => {
      (x.reliability as Json).seed = 9007199254740991;
    });
    const out = (saved(docOf(model('0.9', p))).analysis as Json).probabilistic as Json;
    expect((out.reliability as Json).seed).toBe(9007199254740991);
  });

  it('engineModel sube la versión a 0.9 cuando el documento en memoria declara una anterior', () => {
    const doc = docOf(model('0.9'));
    expect(engineModel({ ...doc, version: '0.5' }).version).toBe('0.9');
    expect(engineModel(doc).version).toBe('0.9');
  });

  it('el reductor sube la versión a 0.9 al agregar el bloque y no la baja al quitarlo (se recalcula al guardar)', () => {
    const base = docOf(model('0.9', ABSENT));
    expect(base.version).toBe('0.2');
    const withBlock = applyCommand(base, { type: 'analysis/patch', patch: { probabilistic: PROB as unknown as ModelDoc['analysis']['probabilistic'] } });
    expect(withBlock?.version).toBe('0.9');
    const without = applyCommand(withBlock!, { type: 'analysis/patch', patch: { probabilistic: undefined } });
    expect(without?.analysis.probabilistic).toBeUndefined();
    expect(without?.version).toBe('0.9');
    expect(saved(without!).version).toBe('0.2');
  });
});

describe('v0.9: forma estricta (E19a.10)', () => {
  const bad = (p: unknown) => errors(model('0.9', p));
  const shape = (p: unknown) => bad(p).filter((i) => i.code === 'io.shape');

  it('el bloque debe ser un mapa: un arreglo, un texto o un número se rechazan', () => {
    for (const p of [[], [1, 2], 'x', 7, true]) {
      expect(shape(p), JSON.stringify(p)).toHaveLength(1);
      expect(shape(p)[0]?.path).toBe('/analysis/probabilistic');
    }
  });

  it('`variables` es obligatoria y debe ser una lista de mapas', () => {
    expect(shape({ reliability: { method: 'taylor' } })[0]?.path).toBe('/analysis/probabilistic/variables');
    expect(shape({ variables: {} })[0]?.path).toBe('/analysis/probabilistic/variables');
    expect(shape({ variables: [[]] })[0]?.path).toBe('/analysis/probabilistic/variables/0');
    expect(shape({ variables: [['c', 'cohesion']] })[0]?.path).toBe('/analysis/probabilistic/variables/0');
  });

  it('`target`, `reliability`, `sensitivity` y cada correlación se rechazan si son arreglos', () => {
    const v = (extra: Json) => ({ id: 'c', target: { material: 'arcilla', param: 'cohesion' }, dist: 'normal', sd: 1, ...extra });
    expect(shape({ variables: [v({ target: [] })] })[0]?.path).toBe('/analysis/probabilistic/variables/0/target');
    expect(shape({ variables: [v({})], reliability: [] })[0]?.path).toBe('/analysis/probabilistic/reliability');
    expect(shape({ variables: [v({})], sensitivity: [] })[0]?.path).toBe('/analysis/probabilistic/sensitivity');
    expect(shape({ variables: [v({})], correlations: [[]] })[0]?.path).toBe('/analysis/probabilistic/correlations/0');
    expect(shape({ variables: [v({})], correlations: {} })[0]?.path).toBe('/analysis/probabilistic/correlations');
  });

  it('las enumeraciones cerradas y los tipos los rechaza la forma, como serde', () => {
    const paths = (p: unknown): string[] => shape(p).map((i) => i.path ?? '');
    expect(paths(withProb((x) => ((x.variables as Json[])[0]!.dist = 'beta')))).toEqual(['/analysis/probabilistic/variables/0/dist']);
    expect(paths(withProb((x) => ((x.reliability as Json).method = 'fosm')))).toEqual(['/analysis/probabilistic/reliability/method']);
    expect(paths(withProb((x) => ((x.reliability as Json).mode = 'otro')))).toEqual(['/analysis/probabilistic/reliability/mode']);
    expect(paths(withProb((x) => ((x.reliability as Json).samples = 10.5)))).toEqual(['/analysis/probabilistic/reliability/samples']);
    expect(paths(withProb((x) => ((x.reliability as Json).seed = -1)))).toEqual(['/analysis/probabilistic/reliability/seed']);
    expect(paths(withProb((x) => ((x.reliability as Json).store_samples = 'si')))).toEqual(['/analysis/probabilistic/reliability/store_samples']);
    expect(paths(withProb((x) => ((x.sensitivity as Json).points = 2.5)))).toEqual(['/analysis/probabilistic/sensitivity/points']);
    expect(paths(withProb((x) => ((x.variables as Json[])[0]!.sd = '4')))).toEqual(['/analysis/probabilistic/variables/0/sd']);
    expect(paths(withProb((x) => ((x.variables as Json[])[0]!.id = 3)))).toEqual(['/analysis/probabilistic/variables/0/id']);
    expect(paths(withProb((x) => ((x.correlations as Json[])[0]!.rho = '0.5')))).toEqual(['/analysis/probabilistic/correlations/0/rho']);
  });

  it('un campo desconocido en cualquier parte del bloque es un error con su puntero (deny_unknown_fields)', () => {
    const unknown = (p: unknown) => bad(p).filter((i) => i.code === 'io.unknown_field').map((i) => i.path);
    expect(unknown(withProb((x) => ((x as Json).mean = 1)))).toEqual(['/analysis/probabilistic/mean']);
    expect(unknown(withProb((x) => ((x.variables as Json[])[1]!.mean = 20)))).toEqual(['/analysis/probabilistic/variables/1/mean']);
    expect(unknown(withProb((x) => (((x.variables as Json[])[1]!.target as Json).unit = 'kPa')))).toEqual(['/analysis/probabilistic/variables/1/target/unit']);
    expect(unknown(withProb((x) => ((x.correlations as Json[])[0]!.method = 'spearman')))).toEqual(['/analysis/probabilistic/correlations/0/method']);
    expect(unknown(withProb((x) => ((x.reliability as Json).tolerance = 1)))).toEqual(['/analysis/probabilistic/reliability/tolerance']);
    expect(unknown(withProb((x) => ((x.sensitivity as Json).step = 1)))).toEqual(['/analysis/probabilistic/sensitivity/step']);
  });

  it('los rangos y las reglas E-02 a E-22 no cierran el archivo: los señala validateLocal', () => {
    const doc = docOf(model('0.9', withProb((x) => ((x.variables as Json[])[0]!.sd = -1))));
    expect(doc.analysis.probabilistic?.variables[0]?.sd).toBe(-1);
  });

  it('describePath nombra el bloque en palabras de la interfaz', () => {
    expect(describePath('/analysis/probabilistic')).toBe('el análisis probabilístico');
    expect(describePath('/analysis/probabilistic/variables/2')).toBe('la variable 3');
    expect(describePath('/analysis/probabilistic/variables/2/sd')).toBe('la variable 3 (desviación estándar)');
    expect(describePath('/analysis/probabilistic/variables/0/target/param')).toBe('la variable 1 (campo apuntado, parámetro)');
    expect(describePath('/analysis/probabilistic/correlations/1/rho')).toBe('la correlación 2 (coeficiente de correlación)');
    expect(describePath('/analysis/probabilistic/reliability/samples')).toBe('la confiabilidad (muestras)');
    expect(describePath('/analysis/probabilistic/sensitivity')).toBe('la sensibilidad');
  });
});
