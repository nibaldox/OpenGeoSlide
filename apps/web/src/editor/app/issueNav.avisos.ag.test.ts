// AG WEB-avisos (F10.8, E20b): cada aviso o motivo del bloque AG lleva, desde Diagnósticos, al control del panel que lo corrige.
// Los punteros del catálogo (`warningPath`) son de colección (`/water`, `/water/pore_grids`, `/analysis/rapid_drawdown`): `issueTarget` los
// resuelve con el modelo, y `issueTargetFor` elige el elemento (la grilla con esa política, el material con la envolvente R o con B̄).
import { describe, expect, it } from 'vitest';
import { humanizeEngineError } from '../../engine/errors';
import type { Material, PoreGrid } from '../../engine/types';
import { ENGINE_REASON_CODES, ENGINE_WARNING_CODES, warningPath } from '../../engine/warnings';
import type { ModelDoc } from '../types';
import { newDoc } from './docTemplates';
import { issueTarget, issueTargetFor } from './issueNav';

const grid = (id: string, outside: 'error' | 'extrapolate', n = 3): PoreGrid =>
  ({ id, quantity: 'total_head', interpolation: 'tps', outside, points: Array.from({ length: n }, (_, i) => [i, (i * i) % 7, 1]) }) as PoreGrid;

const mat = (id: string, extra: Partial<Material> = {}): Material => ({ id, name: id, model: 'mohr_coulomb', unit_weight: 18, cohesion: 5, friction_angle: 30, ...extra });

/** Un modelo con todo lo que los avisos del bloque AG señalan: dos grillas (la 1 con `error`, la 0 con `extrapolate`), el desembalse y materiales con cada control. */
function doc(extra: Partial<ModelDoc> = {}): ModelDoc {
  const base = newDoc();
  return {
    ...base,
    version: '0.10',
    materials: [mat('m0'), mat('m1', { piezometric: 'a', bbar: 0.4 }), mat('m2', { drawdown: { c_r: 10, phi_r: 20 } })],
    water: {
      unit_weight: 9.81,
      piezometric_line: [[0, 1], [10, 1]],
      piezometrics: [{ id: 'a', line: [[0, 2], [5, 2]] }],
      pore_grids: [grid('g0', 'extrapolate'), grid('g1', 'error')],
    },
    analysis: { ...base.analysis, rapid_drawdown: { method: 'duncan_3_stage', piezometric_line_before: [[0, 5], [10, 5]] } },
    ...extra,
  } as ModelDoc;
}

const forWarning = (code: string, d: ModelDoc = doc()) => issueTargetFor({ code, path: warningPath(code) }, d);

describe('issueTarget: los punteros de colección del agua y del desembalse', () => {
  it('/water lleva a la pestaña «Agua»', () => {
    expect(issueTarget('/water', doc())).toMatchObject({ tab: 'water' });
  });
  it('/water/pore_grids lleva a la política «outside» de la primera grilla (o a la pestaña sin grillas)', () => {
    expect(issueTarget('/water/pore_grids', doc())).toMatchObject({ tab: 'water', fieldPath: '/water/pore_grids/0/outside', selection: { kind: 'pore_grid', id: 'g0' } });
    const none = doc({ water: { piezometric_line: [[0, 1], [10, 1]] } } as Partial<ModelDoc>);
    expect(issueTarget('/water/pore_grids', none)).toMatchObject({ tab: 'water', fieldPath: null });
  });
  it('/analysis/rapid_drawdown lleva a la casilla del desembalse, o al método si está activo', () => {
    expect(issueTarget('/analysis/rapid_drawdown', doc())).toMatchObject({ tab: 'analysis', fieldPath: '/analysis/rapid_drawdown/method' });
    const off = doc();
    delete (off.analysis as { rapid_drawdown?: unknown }).rapid_drawdown;
    expect(issueTarget('/analysis/rapid_drawdown', off)).toMatchObject({ tab: 'analysis', fieldPath: '/analysis/rapid_drawdown' });
  });
});

describe('issueTargetFor: cada aviso del bloque AG llega a su control', () => {
  it('pond_vs_material_line: la fuente de presión del primer material que no usa la línea por defecto', () => {
    expect(forWarning('pond_vs_material_line')).toMatchObject({ tab: 'materials', fieldPath: '/materials/1/piezometric', selection: { kind: 'material', materialId: 'm1' } });
  });
  it('pond_vs_material_line sin material con otra fuente: la pestaña «Agua»', () => {
    expect(forWarning('pond_vs_material_line', doc({ materials: [mat('m0')] }))).toMatchObject({ tab: 'water' });
  });
  it('pore_grid_extrapolated: la tabla de puntos de la grilla que extrapola', () => {
    expect(forWarning('pore_grid_extrapolated')).toMatchObject({ tab: 'water', fieldPath: '/water/pore_grids/0/points/0/x', selection: { kind: 'pore_grid', id: 'g0' } });
  });
  it('pore_grid_outside: la política «outside» de la grilla con `error`, no la primera', () => {
    expect(forWarning('pore_grid_outside')).toMatchObject({ tab: 'water', fieldPath: '/water/pore_grids/1/outside', selection: { kind: 'pore_grid', id: 'g1' } });
  });
  it('rapid_drawdown_kc_clamped, kc_fallback y non_finite_strength: c_r de la primera envolvente R', () => {
    for (const code of ['rapid_drawdown_kc_clamped', 'rapid_drawdown_kc_fallback', 'rapid_drawdown_non_finite_strength']) {
      expect(forWarning(code), code).toMatchObject({ tab: 'materials', fieldPath: '/materials/2/drawdown/c_r', selection: { kind: 'material', materialId: 'm2' } });
    }
  });
  it('rapid_drawdown_u_clipped: el B̄ del primer material que lo tiene', () => {
    expect(forWarning('rapid_drawdown_u_clipped')).toMatchObject({ tab: 'materials', fieldPath: '/materials/1/bbar' });
  });
  it('sin material con envolvente R ni B̄, esos avisos llevan al desembalse', () => {
    const bare = doc({ materials: [mat('m0')] });
    for (const code of ['rapid_drawdown_kc_clamped', 'rapid_drawdown_kc_fallback', 'rapid_drawdown_u_clipped', 'rapid_drawdown_non_finite_strength']) {
      expect(forWarning(code, bare), code).toMatchObject({ tab: 'analysis', fieldPath: '/analysis/rapid_drawdown/method' });
    }
  });
  it('rapid_drawdown_stage1_unstable, rapid_drawdown_no_undrained e interslice_shear_not_evaluated: el desembalse', () => {
    for (const code of ['rapid_drawdown_stage1_unstable', 'rapid_drawdown_no_undrained', 'interslice_shear_not_evaluated']) {
      expect(forWarning(code), code).toMatchObject({ tab: 'analysis', fieldPath: '/analysis/rapid_drawdown/method' });
    }
  });
  it('interslice_shear_exceeds_strength: la superficie (ya tenía destino)', () => {
    expect(forWarning('interslice_shear_exceeds_strength')).toMatchObject({ tab: 'surface' });
  });
});

describe('issueTargetFor: los motivos de «sin superficie válida» del bloque AG', () => {
  const GRID_RAW = 'NoValidSurface: pore_grid_outside: la base de una dovela queda fuera de la envolvente de la grilla de presiones (outside = error)';
  const FINITE_RAW = 'NoValidSurface: rapid_drawdown_non_finite_strength: la dovela 3 de la etapa 2 tiene cohesion = inf; la resistencia no se puede calcular con estas entradas';
  const issue = (raw: string, translated: boolean) => ({ code: 'NoValidSurface', path: null, text: translated ? humanizeEngineError(raw) : raw });

  it('pore_grid_outside, en crudo y ya traducido: la política de la grilla con `error`', () => {
    for (const translated of [false, true]) {
      expect(issueTargetFor(issue(GRID_RAW, translated), doc()), String(translated)).toMatchObject({ tab: 'water', fieldPath: '/water/pore_grids/1/outside' });
    }
  });
  it('rapid_drawdown_non_finite_strength, en crudo y ya traducido: la envolvente R', () => {
    for (const translated of [false, true]) {
      expect(issueTargetFor(issue(FINITE_RAW, translated), doc()), String(translated)).toMatchObject({ tab: 'materials', fieldPath: '/materials/2/drawdown/c_r' });
    }
  });
  it('un NoValidSurface sin esos motivos sigue yendo a la superficie o a la búsqueda', () => {
    expect(issueTargetFor({ code: 'NoValidSurface', path: null, text: 'NoValidSurface: el círculo no corta el terreno' }, doc())).toMatchObject({ tab: expect.stringMatching(/^(surface|search)$/) });
  });
});

describe('todo código del bloque AG tiene destino en un modelo completo', () => {
  it('cada código del catálogo del bloque AG resuelve a una pestaña', () => {
    const codes = [...ENGINE_WARNING_CODES, ...ENGINE_REASON_CODES].filter((c) => /^(rapid_drawdown_|pore_grid_|pond_vs_|interslice_)/.test(c));
    expect(new Set(codes).size).toBe(11);
    for (const code of new Set(codes)) expect(forWarning(code)?.tab ?? null, code).not.toBeNull();
  });
});
