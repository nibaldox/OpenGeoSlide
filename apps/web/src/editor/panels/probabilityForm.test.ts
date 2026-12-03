// Formulario del panel «Probabilidad» (v0.9, M2-WA): lo que se puede probar sin React. Variables (formulario ⇄ documento, distribución, valores por omisión,
// campos disponibles), operaciones sobre el bloque (renombrar y quitar con sus correlaciones), correlaciones, confiabilidad, sensibilidad y costo.
import { describe, expect, it } from 'vitest';
import type { ProbVariable, ProbabilisticSpec } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import { validateProbabilistic } from '../state/probabilistic';
import type { ModelDoc } from '../types';
import {
  COV_REFERENCE,
  PROB_HELP,
  addCorrelation,
  addVariable,
  changeDistribution,
  changeMethod,
  correlationFromForm,
  costText,
  displayNumber,
  distributionSd,
  evaluationCount,
  initialProbabilistic,
  kindOptions,
  newVariable,
  nextFreePair,
  nextFreeTarget,
  paramOptions,
  probParamLabel,
  probParamUnit,
  probabilisticCommand,
  reliabilityFromForm,
  reliabilityToForm,
  removeCorrelation,
  removeVariable,
  replaceVariable,
  retarget,
  sensitivityFromForm,
  sensitivityToForm,
  suggestSd,
  suggestVariableId,
  usedTargets,
  variableFromForm,
  variableStats,
  variableStatsText,
  variableToForm,
} from './probabilityForm';

const doc = (mutate: (d: ModelDoc) => void = () => undefined): ModelDoc => {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  mutate(d);
  return d;
};
const C: ProbVariable = { id: 'c', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 2, min: 0, source: 'ensayos' };

describe('variables: formulario ⇄ documento', () => {
  it('ida y vuelta: el texto lleva coma decimal y lo escrito vuelve igual', () => {
    const f = variableToForm({ ...C, sd: 2.5 });
    expect(f).toEqual({ id: 'c', kind: 'material', material: 'm1', param: 'cohesion', dist: 'normal', sd: '2,5', min: '0', max: '', source: 'ensayos' });
    expect(variableFromForm(f)).toEqual({ ok: true, value: { id: 'c', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 2.5, min: 0, source: 'ensayos' } });
  });

  it('los otros dos campos apuntados: la piezométrica y el kh', () => {
    const w = variableToForm({ id: 'n', target: { water: 'piezometric_shift' }, dist: 'uniform', min: -1, max: 1 });
    expect(w).toMatchObject({ kind: 'water', material: '', param: '' });
    expect(variableFromForm(w)).toEqual({ ok: true, value: { id: 'n', target: { water: 'piezometric_shift' }, dist: 'uniform', min: -1, max: 1 } });
    const k = variableToForm({ id: 'kh', target: { seismic: 'kh' }, dist: 'triangular', min: 0, max: 0.15 });
    expect(variableFromForm(k)).toMatchObject({ ok: true, value: { target: { seismic: 'kh' } } });
  });

  it('el orden de claves es el canónico y un texto vacío se omite (id, target, dist, sd, min, max, source)', () => {
    const r = variableFromForm({ ...variableToForm(C), min: '', source: '   ' });
    expect(r.ok && Object.keys(r.value)).toEqual(['id', 'target', 'dist', 'sd']);
    const full = variableFromForm({ ...variableToForm(C), max: '50' });
    expect(full.ok && Object.keys(full.value)).toEqual(['id', 'target', 'dist', 'sd', 'min', 'max', 'source']);
  });

  it('uniforme y triangular no escriben sd aunque el formulario lo traiga', () => {
    const r = variableFromForm({ ...variableToForm(C), dist: 'uniform', sd: '4', min: '5', max: '15' });
    expect(r).toEqual({ ok: true, value: { id: 'c', target: { material: 'm1', param: 'cohesion' }, dist: 'uniform', min: 5, max: 15, source: 'ensayos' } });
  });

  it('un número inválido es el único error del formulario; un campo vacío no lo es (lo pide el motor, E-11)', () => {
    const bad = variableFromForm({ ...variableToForm(C), sd: '1,2,3', max: 'x' });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && Object.keys(bad.errors)).toEqual(['sd', 'max']);
    expect(!bad.ok && bad.errors.max).toBe('Truncar hasta: escriba un número (admite coma o punto decimal)');
    const noSd = variableFromForm({ ...variableToForm(C), sd: '' });
    expect(noSd).toMatchObject({ ok: true });
    expect(noSd.ok && 'sd' in noSd.value).toBe(false);
  });

  it('acepta el signo menos tipográfico y el punto decimal', () => {
    expect(variableFromForm({ ...variableToForm(C), min: '\u22121.5' })).toMatchObject({ ok: true, value: { min: -1.5 } });
  });
});

describe('estadísticos de lectura (E19d.6: valor del modelo y distribución que se muestrea)', () => {
  const d = doc();
  it('normal: la media de la distribución es el valor del modelo y el CV es sd / media (el dominio c ≥ 0 recorta 3e-7 con CV 20 %)', () => {
    const s = variableStats(d, C);
    expect(s.value).toBe(10);
    expect(s.mean).toBeCloseTo(10, 4);
    expect(s.sd).toBeCloseTo(2, 4);
    expect(s.cv).toBeCloseTo(0.2, 4);
    expect(variableStats(d, { ...C, sd: 1, min: undefined })).toEqual({ value: 10, mean: 10, sd: 1, cv: 0.1 });
  });
  it('uniforme y triangular simétricas: la desviación es la de la distribución', () => {
    const u = variableStats(d, { id: 'u', target: { material: 'm1', param: 'cohesion' }, dist: 'uniform', min: 4, max: 16 });
    expect(u.sd).toBeCloseTo(12 / Math.sqrt(12), 12);
    const t = variableStats(d, { id: 't', target: { material: 'm1', param: 'cohesion' }, dist: 'triangular', min: 4, max: 16 });
    expect(t.sd).toBeCloseTo(Math.sqrt((16 + 256 + 100 - 64 - 40 - 160) / 18), 12);
    expect(distributionSd('uniform', 10, null, null, 5)).toBeNull();
  });
  it('E19e.1/E19e.3: en ventanas de ancho relativo 1e-5 a 1e-9 la σ no es 0 ni se muestra como 0 (R-F-01, R-F-03)', () => {
    const d = doc();
    for (const k of [5, 6, 7, 8, 9]) {
      const w = 10 ** -k;
      const [min, max] = [10 * (1 - w), 10 * (1 + w)];
      const exact = (max - min) / Math.sqrt(12);
      // σ nominal de la triangular con la moda en 10: a = min − 10 y b = max − 10 son exactos (Sterbenz), σ² = (a² + b² − a·b)/18
      const [a, b] = [min - 10, max - 10];
      const nominal = distributionSd('triangular', 10, null, min, max)!;
      expect(Math.abs(nominal / Math.sqrt((a * a + b * b - a * b) / 18) - 1), `triangular nominal 1e-${k}`).toBeLessThan(1e-9);
      expect(nominal, `triangular nominal 1e-${k}`).toBeGreaterThan(0);
      for (const dist of ['uniform', 'triangular'] as const) {
        const st = variableStats(d, { id: 'x', target: { material: 'm1', param: 'cohesion' }, dist, min, max });
        expect(st.sd, `${dist} 1e-${k}`).toBeGreaterThan(0.5 * exact * 0.6);
        const t = variableStatsText(st, dist, 'kPa');
        expect(t, t).not.toMatch(/desviación 0 kPa/);
      }
      const n = variableStats(d, { id: 'n', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 2, min, max });
      expect(n.sd! / exact - 1, `normal 1e-${k}`).toBeLessThan(1e-3);
      expect(variableStatsText(n, 'normal', 'kPa'), `normal 1e-${k}`).not.toMatch(/desviación 0 kPa/);
    }
  });
  it('uniforme asimétrica: el valor del modelo no es la media; el CV usa la media de la distribución (R-U-07)', () => {
    // El desplazamiento de la piezométrica vale 0 y el rango es [−1,5; 1]: la media es −0,25 (el CV se calcula con ella y no se divide por 0).
    const w = doc((x) => (x.water = { piezometric_line: [[0, 1], [10, 1]] } as ModelDoc['water']));
    const s = variableStats(w, { id: 'n', target: { water: 'piezometric_shift' }, dist: 'uniform', min: -1.5, max: 1 });
    expect(s.value).toBe(0);
    expect(s.mean).toBeCloseTo(-0.25, 14);
    expect(s.sd).toBeCloseTo(2.5 / Math.sqrt(12), 14);
    expect(s.cv).toBeCloseTo(2.5 / Math.sqrt(12) / 0.25, 12);
  });
  it('triangular asimétrica: el valor del modelo es la moda; la media es (min + moda + máx)/3 y el CV usa esa media (R-U-07)', () => {
    const k = doc((x) => (x.analysis.seismic = { kh: 0.05, kv: 0 } as ModelDoc['analysis']['seismic']));
    const s = variableStats(k, { id: 'kh', target: { seismic: 'kh' }, dist: 'triangular', min: 0, max: 0.15 });
    expect(s.value).toBe(0.05);
    expect(s.mean).toBeCloseTo(0.2 / 3, 14);
    expect(s.sd).toBeCloseTo(0.031180478223116176, 12);
    expect(s.cv).toBeCloseTo(0.46770717334674265, 12);
    expect(displayNumber(s.cv! * 100)).toBe('46,77');
  });
  it('con truncamiento la media y la σ son las efectivas (las del motor), y el CV usa esa media', () => {
    const s = variableStats(d, { id: 'c', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 4, min: 8, max: 14 });
    // normal(10, 4) truncada a [8, 14]: media 10,5937…, σ 1,7367…
    expect(s.value).toBe(10);
    expect(s.mean).toBeGreaterThan(10.4);
    expect(s.sd).toBeLessThan(2);
    expect(s.cv).toBeCloseTo(s.sd! / s.mean!, 14);
  });
  it('un campo sin valor o de valor 0 no da CV; un formulario incompleto no da media ni desviación', () => {
    expect(variableStats(d, { id: 'x', target: { material: 'zz', param: 'cohesion' }, dist: 'normal', sd: 1 })).toEqual({ value: null, mean: null, sd: null, cv: null });
    // kh = 0 con sd = 0,02: el dominio kh ≥ 0 corta la mitad de la normal; la media efectiva es 0,02·√(2/π) y la σ, 0,02·√(1 − 2/π) (media seminormal).
    const k = variableStats(d, { id: 'k', target: { seismic: 'kh' }, dist: 'normal', sd: 0.02 });
    expect(k.value).toBe(0);
    expect(k.mean).toBeCloseTo(0.02 * Math.sqrt(2 / Math.PI), 12);
    expect(k.sd).toBeCloseTo(0.02 * Math.sqrt(1 - 2 / Math.PI), 12);
    expect(k.cv).toBeCloseTo(Math.sqrt(1 - 2 / Math.PI) / Math.sqrt(2 / Math.PI), 12);
    expect(variableStats(d, { id: 'x', target: { material: 'm1', param: 'cohesion' }, dist: 'normal' })).toEqual({ value: 10, mean: null, sd: null, cv: null });
  });
  it('variableStatsText: «Valor del modelo» (y «(moda)» en la triangular) y, aparte, la distribución que se muestrea', () => {
    expect(variableStatsText({ value: 0.05, mean: 0.2 / 3, sd: 0.031180478223116176, cv: 0.4677 }, 'triangular', '')).toBe(
      'Valor del modelo (moda): 0,05 · Distribución que se muestrea: media 0,06667, desviación 0,03118, CV 46,77 %',
    );
    expect(variableStatsText({ value: 10, mean: 10, sd: 1, cv: 0.1 }, 'normal', 'kPa')).toBe('Valor del modelo: 10 kPa · Distribución que se muestrea: media 10 kPa, desviación 1 kPa, CV 10 %');
    expect(variableStatsText({ value: 0, mean: 0, sd: 0.02, cv: null }, 'normal', '')).toBe('Valor del modelo: 0 · Distribución que se muestrea: media 0, desviación 0,02');
    expect(variableStatsText({ value: null, mean: null, sd: null, cv: null }, 'normal', '')).toBe('No se puede leer el valor del modelo de este campo.');
    expect(variableStatsText({ value: 10, mean: null, sd: null, cv: null }, 'normal', 'kPa')).toBe('Valor del modelo: 10 kPa');
  });
  it('displayNumber: cuatro cifras significativas con coma, o raya si no hay número', () => {
    expect(displayNumber(1.15470053838)).toBe('1,155');
    expect(displayNumber(20)).toBe('20');
    expect(displayNumber(null)).toBe('—');
    expect(displayNumber(NaN)).toBe('—');
  });
});

describe('valores por omisión', () => {
  it('suggestSd: CV 10 % del valor del modelo, con 3 cifras; con valor 0, uno típico en la unidad del modelo', () => {
    const d = doc();
    expect(suggestSd(d, { material: 'm1', param: 'cohesion' })).toBe(1);
    expect(suggestSd(d, { material: 'm1', param: 'friction_angle' })).toBe(2.5);
    expect(suggestSd(d, { material: 'm2', param: 'unit_weight' })).toBe(2.4);
    expect(suggestSd(d, { seismic: 'kh' })).toBe(0.02);
    expect(suggestSd(d, { water: 'piezometric_shift' })).toBe(0.5);
    const imp = doc((x) => (x.units = 'imperial'));
    expect(suggestSd(imp, { water: 'piezometric_shift' })).toBe(1.64);
    expect(suggestSd(imp, { seismic: 'kh' })).toBe(0.02);
  });

  it('el id sugerido es único: c_m1, c_m1_2, c_m1_3', () => {
    expect(suggestVariableId({ material: 'm1', param: 'cohesion' }, [])).toBe('c_m1');
    expect(suggestVariableId({ material: 'm1', param: 'cohesion' }, ['c_m1'])).toBe('c_m1_2');
    expect(suggestVariableId({ material: 'm1', param: 'cohesion' }, ['c_m1', 'c_m1_2'])).toBe('c_m1_3');
    expect(suggestVariableId({ water: 'piezometric_shift' }, [])).toBe('napa');
    expect(suggestVariableId({ seismic: 'kh' }, [])).toBe('kh');
  });

  it('nextFreeTarget recorre c, φ, γ, ru de cada material, luego la piezométrica y el kh', () => {
    const d = doc();
    expect(nextFreeTarget(d, null)).toEqual({ material: 'm1', param: 'cohesion' });
    let spec: ProbabilisticSpec = { variables: [] };
    const seen: unknown[] = [];
    for (let i = 0; i < 12; i += 1) {
      const t = nextFreeTarget(d, spec);
      if (t === null) break;
      seen.push(t);
      spec = addVariable(spec, { id: `v${i}`, target: t, dist: 'normal', sd: 1 });
    }
    expect(seen).toEqual([
      { material: 'm1', param: 'cohesion' }, { material: 'm1', param: 'friction_angle' }, { material: 'm1', param: 'unit_weight' }, { material: 'm1', param: 'ru' },
      { material: 'm2', param: 'cohesion' }, { material: 'm2', param: 'friction_angle' }, { material: 'm2', param: 'unit_weight' }, { material: 'm2', param: 'ru' },
      { water: 'piezometric_shift' }, { seismic: 'kh' },
    ]);
    expect(nextFreeTarget(d, spec)).toBeNull();
    expect(newVariable(d, spec)).toBeNull();
  });

  it('la variable nueva valida: normal, CV 10 % y sin errores del motor', () => {
    const d = doc((x) => (x.version = '0.9'));
    const spec = initialProbabilistic(d);
    expect(spec.variables).toEqual([{ id: 'c_m1', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 1 }]);
    expect(spec.reliability).toEqual({ method: 'monte_carlo', samples: 1000, seed: 0 });
    d.analysis.probabilistic = spec;
    expect(validateProbabilistic(d)).toEqual([]);
  });

  it('el bloque inicial sin ningún campo libre no tiene variables (el motor da E-02)', () => {
    const d = doc((x) => {
      x.materials = [];
      x.regions = [];
      delete x.water;
    });
    expect(initialProbabilistic(d).variables).toEqual([{ id: 'kh', target: { seismic: 'kh' }, dist: 'normal', sd: 0.02 }]);
  });
});

describe('distribución y campo', () => {
  const d = doc();
  const form = variableToForm({ ...C, min: undefined, source: undefined });

  it('normal → uniforme: sin sd y con un rango de ±2 desviaciones alrededor de la media', () => {
    expect(changeDistribution(form, 'uniform', d)).toMatchObject({ dist: 'uniform', sd: '', min: '6', max: '14' });
  });

  it('uniforme → normal: la desviación sale del ancho del rango y se quita el rango (no es truncamiento)', () => {
    const u = changeDistribution(form, 'uniform', d);
    expect(changeDistribution(u, 'normal', d)).toMatchObject({ dist: 'normal', sd: '2,31', min: '', max: '' });
  });

  it('normal → lognormal y uniforme → triangular conservan lo escrito', () => {
    expect(changeDistribution(form, 'lognormal', d)).toEqual({ ...form, dist: 'lognormal' });
    const u = changeDistribution(form, 'uniform', d);
    expect(changeDistribution(u, 'triangular', d)).toEqual({ ...u, dist: 'triangular' });
  });

  it('un rango inválido al volver a normal usa la desviación sugerida', () => {
    const u = { ...changeDistribution(form, 'uniform', d), min: 'x', max: '' };
    expect(changeDistribution(u, 'normal', d).sd).toBe('1');
  });

  it('retarget propone la desviación del campo nuevo y borra el truncamiento', () => {
    expect(retarget({ ...form, param: 'friction_angle', min: '3' }, d)).toMatchObject({ sd: '2,5', min: '', max: '' });
    expect(retarget({ ...form, dist: 'triangular', sd: '', param: 'friction_angle' }, d)).toMatchObject({ sd: '', min: '20', max: '30' });
  });
});

describe('campos disponibles', () => {
  it('usedTargets: cada variable ocupa su campo; la propia se excluye', () => {
    const spec: ProbabilisticSpec = { variables: [C, { id: 'n', target: { water: 'piezometric_shift' }, dist: 'normal', sd: 1 }] };
    expect([...usedTargets(spec)].sort()).toEqual(['material:m1:cohesion', 'water']);
    expect([...usedTargets(spec, 0)]).toEqual(['water']);
  });

  it('paramOptions: solo los parámetros del modelo, con los usados deshabilitados', () => {
    const d = doc((x) => {
      x.materials.push({ id: 'hb', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 6e4, gsi: 55, mi: 12, disturbance: 0.5 });
    });
    const spec: ProbabilisticSpec = { variables: [C] };
    expect(paramOptions(d, spec, 'm1', 1).map((o) => [o.value, o.disabled])).toEqual([['unit_weight', false], ['cohesion', true], ['friction_angle', false], ['ru', false]]);
    expect(paramOptions(d, spec, 'm1', 0).find((o) => o.value === 'cohesion')?.disabled).toBe(false);
    expect(paramOptions(d, spec, 'hb', 1).map((o) => o.value)).toEqual(['unit_weight', 'ucs', 'gsi', 'mi', 'disturbance']);
    expect(paramOptions(d, spec, 'zz', 1)).toEqual([]);
  });

  it('kindOptions deshabilita la piezométrica sin línea y el sismo ya usado, con su razón', () => {
    const d = doc((x) => delete x.water);
    const spec: ProbabilisticSpec = { variables: [{ id: 'kh', target: { seismic: 'kh' }, dist: 'normal', sd: 0.02 }] };
    const k = kindOptions(d, spec, 1);
    expect(k.find((o) => o.value === 'water')).toMatchObject({ disabled: true, reason: 'Requiere una línea piezométrica (paso Agua)' });
    expect(k.find((o) => o.value === 'seismic')).toMatchObject({ disabled: true, reason: 'Ya hay una variable en este campo' });
    expect(k.find((o) => o.value === 'material')?.disabled).toBe(false);
    expect(kindOptions(d, spec, 0).find((o) => o.value === 'seismic')?.disabled).toBe(false);
  });
});

describe('operaciones sobre el bloque', () => {
  const spec = (): ProbabilisticSpec => ({
    variables: [C, { id: 'phi', target: { material: 'm1', param: 'friction_angle' }, dist: 'normal', sd: 2 }, { id: 'g', target: { material: 'm1', param: 'unit_weight' }, dist: 'normal', sd: 1 }],
    correlations: [{ a: 'c', b: 'phi', rho: -0.5 }, { a: 'phi', b: 'g', rho: 0.2 }],
    reliability: { method: 'monte_carlo' },
  });

  it('replaceVariable renombra el id también en las correlaciones y no toca el resto', () => {
    const next = replaceVariable(spec(), 1, { ...spec().variables[1]!, id: 'fi' });
    expect(next.variables.map((v) => v.id)).toEqual(['c', 'fi', 'g']);
    expect(next.correlations).toEqual([{ a: 'c', b: 'fi', rho: -0.5 }, { a: 'fi', b: 'g', rho: 0.2 }]);
    expect(replaceVariable(spec(), 0, { ...C, sd: 3 }).correlations).toEqual(spec().correlations);
  });

  it('removeVariable quita también las correlaciones que la nombran, y `correlations` si no queda ninguna', () => {
    expect(removeVariable(spec(), 1).correlations).toBeUndefined();
    expect(removeVariable(spec(), 2).correlations).toEqual([{ a: 'c', b: 'phi', rho: -0.5 }]);
    expect(removeVariable(spec(), 0).variables.map((v) => v.id)).toEqual(['phi', 'g']);
  });

  it('las operaciones no modifican el bloque original', () => {
    const s = spec();
    const before = JSON.stringify(s);
    removeVariable(s, 0);
    replaceVariable(s, 0, { ...C, id: 'otro' });
    addCorrelation(s);
    removeCorrelation(s, 0);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('nextFreePair y addCorrelation: el primer par sin correlación, con ρ = −0,5; sin pares libres, no cambia', () => {
    const s = spec();
    expect(nextFreePair(s)).toEqual(['c', 'g']);
    expect(addCorrelation(s).correlations?.at(-1)).toEqual({ a: 'c', b: 'g', rho: -0.5 });
    const full = addCorrelation(s);
    expect(nextFreePair(full)).toBeNull();
    expect(addCorrelation(full)).toBe(full);
    expect(nextFreePair({ variables: [C] })).toBeNull();
    expect(nextFreePair({ variables: [C, { ...C, id: 'z' }], correlations: [{ a: 'z', b: 'c', rho: 0.1 }] })).toBeNull();
  });

  it('removeCorrelation quita `correlations` cuando queda vacía', () => {
    expect(removeCorrelation(spec(), 0).correlations).toEqual([{ a: 'phi', b: 'g', rho: 0.2 }]);
    expect('correlations' in removeCorrelation({ variables: [C], correlations: [{ a: 'c', b: 'x', rho: 0 }] }, 0)).toBe(false);
  });

  it('correlationFromForm: ρ obligatorio y numérico; el rango lo da el motor (E-15)', () => {
    expect(correlationFromForm({ a: 'c', b: 'phi', rho: '-0,5' })).toEqual({ ok: true, value: { a: 'c', b: 'phi', rho: -0.5 } });
    expect(correlationFromForm({ a: 'c', b: 'phi', rho: '1' })).toMatchObject({ ok: true, value: { rho: 1 } });
    expect(correlationFromForm({ a: 'c', b: 'phi', rho: '' })).toMatchObject({ ok: false });
    expect(correlationFromForm({ a: 'c', b: 'phi', rho: 'x' })).toMatchObject({ ok: false });
  });

  it('probabilisticCommand es un solo comando analysis/patch; null quita el bloque', () => {
    expect(probabilisticCommand(spec())).toEqual({ type: 'analysis/patch', patch: { probabilistic: spec() } });
    expect(probabilisticCommand(null)).toEqual({ type: 'analysis/patch', patch: { probabilistic: undefined } });
  });
});

describe('confiabilidad y sensibilidad', () => {
  it('con Taylor no se escribe nada de muestreo', () => {
    const f = { ...reliabilityToForm({ method: 'monte_carlo', samples: 500, seed: 3, mode: 'search_per_sample', store_samples: true }), method: 'taylor' as const };
    expect(reliabilityFromForm(f)).toEqual({ ok: true, value: { method: 'taylor' } });
  });

  it('con muestreo: samples y seed con texto, modo y guardar solo si se apartan del valor por omisión', () => {
    expect(reliabilityFromForm(reliabilityToForm({ method: 'monte_carlo', samples: 500, seed: 3 }))).toEqual({ ok: true, value: { method: 'monte_carlo', samples: 500, seed: 3 } });
    expect(reliabilityFromForm(reliabilityToForm({ method: 'latin_hypercube' }))).toEqual({ ok: true, value: { method: 'latin_hypercube' } });
    expect(reliabilityFromForm(reliabilityToForm({ method: 'monte_carlo', mode: 'search_per_sample', store_samples: true }))).toEqual({
      ok: true,
      value: { method: 'monte_carlo', mode: 'search_per_sample', store_samples: true },
    });
  });

  it('un decimal o un texto en muestras y semilla son errores del formulario', () => {
    const base = reliabilityToForm({ method: 'monte_carlo' });
    const r = reliabilityFromForm({ ...base, samples: '10,5', seed: 'a' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors).toEqual({ samples: 'Muestras: escriba un número entero, sin decimales', seed: 'Semilla: escriba un número (admite coma o punto decimal)' });
  });

  it('changeMethod: Taylor quita el muestreo; el regreso lo restituye con 1000 y 0, y conserva el modo y guardar', () => {
    expect(changeMethod({ method: 'monte_carlo', samples: 500, seed: 9, mode: 'search_per_sample', store_samples: true }, 'taylor')).toEqual({ method: 'taylor' });
    expect(changeMethod({ method: 'taylor' }, 'monte_carlo')).toEqual({ method: 'monte_carlo', samples: 1000, seed: 0 });
    expect(changeMethod({ method: 'monte_carlo', samples: 500, seed: 9, mode: 'search_per_sample' }, 'latin_hypercube')).toEqual({ method: 'latin_hypercube', samples: 500, seed: 9, mode: 'search_per_sample' });
    expect(changeMethod(null, 'monte_carlo')).toEqual({ method: 'monte_carlo', samples: 1000, seed: 0 });
  });

  it('evaluationCount y costText: N muestras, 2n + 1 con Taylor, búsquedas completas con search_per_sample', () => {
    const v = [C, { ...C, id: 'b' }];
    expect(evaluationCount({ variables: v })).toBeNull();
    expect(evaluationCount({ variables: v, reliability: { method: 'monte_carlo' } })).toBe(1000);
    expect(evaluationCount({ variables: v, reliability: { method: 'monte_carlo', samples: 2500 } })).toBe(2500);
    expect(evaluationCount({ variables: v, reliability: { method: 'taylor' } })).toBe(5);
    expect(costText({ variables: v }, 1)).toBeNull();
    expect(costText({ variables: v, reliability: { method: 'taylor' } }, 2)).toBe('Taylor: 5 evaluaciones de la superficie por método (2 por variable y una en los valores del modelo), con 2 métodos.');
    expect(costText({ variables: v, reliability: { method: 'monte_carlo', samples: 200, mode: 'search_per_sample' } }, 1)).toBe('200 búsquedas completas por método, con 1 método: es mucho más lento que con la superficie fija.');
  });

  it('sensibilidad: points entero y span_sd numérico, ambos opcionales; vacío es {}', () => {
    expect(sensitivityFromForm(sensitivityToForm({ points: 11, span_sd: 2 }))).toEqual({ ok: true, value: { points: 11, span_sd: 2 } });
    expect(sensitivityFromForm({ points: '', span_sd: '' })).toEqual({ ok: true, value: {} });
    const bad = sensitivityFromForm({ points: '2,5', span_sd: 'x' });
    expect(!bad.ok && Object.keys(bad.errors)).toEqual(['points', 'span_sd']);
  });
});

describe('ayuda y etiquetas', () => {
  it('cada campo del panel tiene su ayuda corta (una línea o dos), no vacía', () => {
    const keys = Object.keys(PROB_HELP);
    for (const k of ['include', 'id', 'target', 'material', 'param', 'mean', 'dist', 'sd', 'rangeRequired', 'truncMin', 'truncMax', 'source', 'correlation', 'method', 'samples', 'seed', 'mode', 'storeSamples', 'sensitivity', 'points', 'span']) {
      expect(keys, k).toContain(k);
    }
    for (const [k, text] of Object.entries(PROB_HELP)) {
      expect(text.length, k).toBeGreaterThan(20);
      expect(text.length, k).toBeLessThan(180);
    }
  });

  it('las ayudas citan los límites del motor (muestras 10 a 100000, semilla hasta 2^53 − 1, puntos 3 a 101, amplitud hasta 5)', () => {
    expect(PROB_HELP.samples).toContain('10 a 100000');
    expect(PROB_HELP.seed).toContain('9007199254740991');
    expect(PROB_HELP.points).toContain('3 a 101');
    expect(PROB_HELP.span).toContain('Hasta 5');
  });

  it('probParamLabel y probParamUnit: cada parámetro tiene rótulo y la unidad de su magnitud', () => {
    expect(probParamLabel('cohesion')).toBe('Cohesión c');
    expect(probParamLabel('strength_gradient')).toBe('Gradiente de Su');
    expect(probParamUnit('cohesion', 'SI')).toBe('kPa');
    expect(probParamUnit('cohesion', 'imperial')).toBe('psf');
    expect(probParamUnit('unit_weight', undefined)).toBe('kN/m³');
    expect(probParamUnit('unit_weight', 'imperial')).toBe('pcf');
    expect(probParamUnit('strength_gradient', 'SI')).toBe('kPa/m');
    expect(probParamUnit('strength_gradient', 'imperial')).toBe('psf/ft');
    expect(probParamUnit('piezometric_shift', 'SI')).toBe('m');
    expect(probParamUnit('piezometric_shift', 'imperial')).toBe('ft');
    expect(probParamUnit('friction_angle', 'imperial')).toBe('°');
    for (const p of ['ru', 'gsi', 'mi', 'disturbance', 'kh'] as const) expect(probParamUnit(p, 'SI')).toBeUndefined();
    expect(probParamUnit(null, 'SI')).toBeUndefined();
  });

  it('la tabla de referencia del CV cita su fuente en cada fila', () => {
    expect(COV_REFERENCE.length).toBeGreaterThanOrEqual(5);
    for (const r of COV_REFERENCE) {
      expect(r.source).toMatch(/\(\d{4}\)/);
      expect(r.range.length).toBeGreaterThan(3);
    }
  });
});
