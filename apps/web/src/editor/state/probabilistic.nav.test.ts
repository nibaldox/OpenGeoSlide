// Probabilidad (v0.9, M2-WA) en la conversión de unidades, el resumen del paso Análisis, los borradores y la navegación desde Diagnósticos.
import { describe, expect, it } from 'vitest';
import type { ProbVariable, ProbabilisticSpec } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import { issueTarget, fieldSelector } from '../app/issueNav';
import { draftStep, stepStates } from '../app/shellModel';
import { applyCommand } from '../state/reducer';
import { UNIT_FACTORS, convertDocUnits } from '../state/units';
import { probModelValue } from '../state/probabilistic';
import { validateProbabilistic } from '../state/probabilistic';
import type { ModelDoc } from '../types';

const V = (id: string, target: ProbVariable['target'], extra: Partial<ProbVariable> = {}): ProbVariable => ({ id, target, dist: 'normal', sd: 2, min: 1, max: 100, ...extra });

/** Modelo con una variable de cada magnitud: peso unitario, esfuerzo (c y Su), gradiente de Su, longitud (piezométrica) y sin unidad (φ, ru, kh, GSI, mi, D). */
function model(): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  d.version = '0.9';
  d.materials.push(
    { id: 'u', name: 'Arcilla', model: 'undrained', unit_weight: 17, undrained_strength: 40, strength_gradient: 1.5, strength_datum: 20 },
    { id: 'hb', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 60000, gsi: 55, mi: 12, disturbance: 0.5 },
  );
  d.materials[0]!.ru = 0.1;
  d.analysis.seismic = { kh: 0.05, kv: 0 };
  d.analysis.probabilistic = {
    variables: [
      V('g', { material: 'm1', param: 'unit_weight' }, { sd: 0.9, min: 15, max: 22 }),
      V('c', { material: 'm1', param: 'cohesion' }, { sd: 2, min: 0, max: 30 }),
      V('phi', { material: 'm1', param: 'friction_angle' }, { sd: 2, min: 15, max: 35 }),
      V('ru', { material: 'm1', param: 'ru' }, { dist: 'uniform', sd: undefined, min: 0.05, max: 0.3 }),
      V('su', { material: 'u', param: 'undrained_strength' }, { dist: 'lognormal', sd: 8, min: undefined, max: undefined }),
      V('grad', { material: 'u', param: 'strength_gradient' }, { sd: 0.3, min: 0, max: 3 }),
      V('ucs', { material: 'hb', param: 'ucs' }, { sd: 9000, min: 10000, max: 90000 }),
      V('gsi', { material: 'hb', param: 'gsi' }, { sd: 5, min: 30, max: 80 }),
      V('napa', { water: 'piezometric_shift' }, { dist: 'uniform', sd: undefined, min: -1.5, max: 1 }),
      V('kh', { seismic: 'kh' }, { dist: 'triangular', sd: undefined, min: 0, max: 0.15 }),
    ].map((v) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as unknown as ProbVariable),
    correlations: [{ a: 'c', b: 'phi', rho: -0.5 }],
    reliability: { method: 'monte_carlo', samples: 2000, seed: 5, mode: 'fixed_surface' },
    sensitivity: { points: 11, span_sd: 2 },
  };
  return d;
}

const byId = (d: ModelDoc, id: string): ProbVariable => d.analysis.probabilistic!.variables.find((v) => v.id === id)!;

describe('convertDocUnits con analysis.probabilistic (F9.8)', () => {
  const si = model();
  const imp = convertDocUnits(si, 'imperial');

  it('el modelo de prueba es válido en SI y en imperial', () => {
    expect(validateProbabilistic(si).filter((i) => i.id !== 'E-14')).toEqual([]);
    expect(validateProbabilistic(imp).map((i) => i.text)).toEqual(validateProbabilistic(si).map((i) => i.text));
  });

  it('sd, min y max se convierten con la magnitud del campo apuntado', () => {
    const near = (a: number | null | undefined, b: number): void => expect(a).toBeCloseTo(b, 9);
    const check = (id: string, factor: number): void => {
      for (const key of ['sd', 'min', 'max'] as const) {
        const before = byId(si, id)[key];
        if (typeof before === 'number') near(byId(imp, id)[key], before * factor);
      }
    };
    check('g', UNIT_FACTORS.unitWeight);
    check('c', UNIT_FACTORS.stress);
    check('su', UNIT_FACTORS.stress);
    check('ucs', UNIT_FACTORS.stress);
    check('grad', UNIT_FACTORS.stressGradient);
    check('napa', UNIT_FACTORS.length);
    // El peso unitario: 0,9 kN/m³ son 5,7 pcf; 2 kPa son 41,77 psf; 0,3 kPa/m son 1,91 psf/ft; 1,5 m son 4,92 ft.
    expect(byId(imp, 'g').sd).toBeCloseTo(5.7293, 3);
    expect(byId(imp, 'c').sd).toBeCloseTo(41.7709, 3);
    expect(byId(imp, 'grad').sd).toBeCloseTo(1.9102, 3);
    expect(byId(imp, 'napa').min).toBeCloseTo(-4.9213, 3);
  });

  it('lo que no tiene unidad queda igual: φ, ru, GSI, kh, ρ, muestras, semilla, puntos y amplitud', () => {
    for (const id of ['phi', 'ru', 'gsi', 'kh']) expect(byId(imp, id)).toEqual(byId(si, id));
    const p = imp.analysis.probabilistic!;
    expect(p.correlations).toEqual(si.analysis.probabilistic!.correlations);
    expect(p.reliability).toEqual(si.analysis.probabilistic!.reliability);
    expect(p.sensitivity).toEqual(si.analysis.probabilistic!.sensitivity);
    expect(p.variables.map((v) => [v.id, v.dist, JSON.stringify(v.target)])).toEqual(si.analysis.probabilistic!.variables.map((v) => [v.id, v.dist, JSON.stringify(v.target)]));
  });

  it('el CV y el valor del modelo siguen siendo coherentes: la media convertida es la del modelo convertido', () => {
    for (const v of si.analysis.probabilistic!.variables) {
      if (v.dist === 'uniform' || v.dist === 'triangular') continue;
      const mean = probModelValue(si, v.target);
      const meanImp = probModelValue(imp, byId(imp, v.id).target);
      if (mean === null || meanImp === null || mean === 0 || v.sd == null) continue;
      expect(byId(imp, v.id).sd! / meanImp, v.id).toBeCloseTo(v.sd / mean, 10);
    }
  });

  it('ida y vuelta SI → imperial → SI recupera el bloque (a 1e-12 relativo)', () => {
    const back = convertDocUnits(imp, 'SI');
    for (const v of si.analysis.probabilistic!.variables) {
      for (const key of ['sd', 'min', 'max'] as const) {
        const a = v[key];
        const b = byId(back, v.id)[key];
        if (typeof a === 'number') expect(Math.abs((b as number) - a) / Math.max(Math.abs(a), 1e-300), `${v.id}.${key}`).toBeLessThan(1e-12);
        else expect(b).toBeUndefined();
      }
    }
  });

  it('un documento sin el bloque no gana la clave `probabilistic` al convertirse', () => {
    const plain = structuredClone(makeDoc()) as unknown as ModelDoc;
    const out = convertDocUnits(plain, 'imperial');
    expect('probabilistic' in out.analysis).toBe(false);
  });

  it('un bloque con un campo apuntado desconocido no se pierde ni cambia (la validación lo señala)', () => {
    const d = model();
    (d.analysis.probabilistic as ProbabilisticSpec).variables.push({ id: 'raro', target: { material: 'm1', param: 'phi_r' as never }, dist: 'normal', sd: 3 });
    const out = convertDocUnits(d, 'imperial');
    expect(byId(out, 'raro').sd).toBe(3);
  });

  it('el comando units/convert del reductor convierte también el bloque', () => {
    const next = applyCommand(si, { type: 'units/convert', units: 'imperial' });
    expect(next?.analysis.probabilistic?.variables.find((v) => v.id === 'c')?.sd).toBeCloseTo(2 * UNIT_FACTORS.stress, 9);
    expect(next?.version).toBe('0.9');
  });
});

describe('resumen, borradores y navegación del paso Análisis', () => {
  it('el resumen del paso nombra «prob.» solo con el bloque', () => {
    const plain = structuredClone(makeDoc()) as unknown as ModelDoc;
    expect(stepStates(plain, [], []).analysis.summary).toBe('Bishop · 50 dovelas');
    const withBlock = { ...plain, analysis: { ...plain.analysis, probabilistic: { variables: [], reliability: { method: 'taylor' as const } } } };
    expect(stepStates(withBlock, [], []).analysis.summary).toBe('Bishop · 50 dovelas · prob.');
  });

  it('los borradores de «Probabilidad» pertenecen al paso Análisis (por clave y por etiqueta)', () => {
    for (const d of ['analysis:prob:var:0', 'analysis:prob:rel', 'Probabilidad: variable c_m1', 'Probabilidad: confiabilidad', 'Probabilidad: correlación 1', 'Probabilidad: sensibilidad']) {
      expect(draftStep(d), d).toBe('analysis');
    }
    expect(draftStep('Probabilístico')).toBeNull();
    const plain = structuredClone(makeDoc()) as unknown as ModelDoc;
    expect(stepStates(plain, [], ['Probabilidad: variable c']).analysis.status).toBe('draft');
  });

  it('un error del motor en el bloque marca el paso Análisis', () => {
    const d = model();
    d.analysis.probabilistic!.variables[1]!.sd = 0;
    const issues = validateProbabilistic(d).map((e) => ({ source: 'local' as const, severity: 'error' as const, code: 'editor.probabilistic', text: e.text, path: e.path }));
    expect(stepStates(d, issues, []).analysis).toMatchObject({ status: 'error', errorCount: 1 });
  });

  it('issueTarget lleva cada puntero del bloque al campo de la sección «Probabilidad» del paso Análisis', () => {
    const d = model();
    const t = (path: string) => issueTarget(path, d);
    const B = '/analysis/probabilistic';
    expect(t(B)).toMatchObject({ tab: 'analysis', fieldPath: B });
    expect(t(`${B}/variables`)).toMatchObject({ tab: 'analysis', fieldPath: `${B}/variables` });
    for (const f of ['id', 'sd', 'min', 'max', 'dist', 'source']) expect(t(`${B}/variables/1/${f}`)).toMatchObject({ tab: 'analysis', fieldPath: `${B}/variables/1/${f}` });
    expect(t(`${B}/variables/1/target`)).toMatchObject({ fieldPath: `${B}/variables/1/target` });
    expect(t(`${B}/variables/1/target/material`)).toMatchObject({ fieldPath: `${B}/variables/1/target/material` });
    expect(t(`${B}/variables/1/target/param`)).toMatchObject({ fieldPath: `${B}/variables/1/target/param` });
    expect(t(`${B}/variables/99/sd`)).toMatchObject({ fieldPath: `${B}/variables` });
    expect(t(`${B}/correlations/0/rho`)).toMatchObject({ fieldPath: `${B}/correlations/0/rho` });
    expect(t(`${B}/correlations/0/b`)).toMatchObject({ fieldPath: `${B}/correlations/0/b` });
    expect(t(`${B}/correlations/5/rho`)).toMatchObject({ fieldPath: `${B}/correlations` });
    expect(t(`${B}/correlations`)).toMatchObject({ fieldPath: `${B}/correlations` });
    expect(t(`${B}/reliability`)).toMatchObject({ fieldPath: `${B}/reliability` });
    for (const f of ['method', 'samples', 'seed', 'mode', 'store_samples']) expect(t(`${B}/reliability/${f}`)).toMatchObject({ fieldPath: `${B}/reliability/${f}` });
    expect(t(`${B}/sensitivity`)).toMatchObject({ fieldPath: `${B}/sensitivity` });
    expect(t(`${B}/sensitivity/points`)).toMatchObject({ fieldPath: `${B}/sensitivity/points` });
    expect(t(`${B}/sensitivity/span_sd`)).toMatchObject({ fieldPath: `${B}/sensitivity/span_sd` });
    expect(fieldSelector(`${B}/variables/1/sd`)).toBe('[data-path="/analysis/probabilistic/variables/1/sd"]');
  });
});
