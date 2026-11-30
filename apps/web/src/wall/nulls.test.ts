// Informes sintéticos con `null` (MB-E16 puntos 1 y 5): sin contacto en la base (`fs_sliding: null`, N ≤ 0) y filas
// sísmicas con altura y momento `null` con `status: "ok"`. Sin WASM: el motor de esta worktree todavía no los produce.

import { describe, expect, it } from 'vitest';
import { formatNumber, NO_VALUE } from './format';
import { seismicFigureInput } from './figureInputs';
import { caseForceCells, caseRows, minIndexOf, NO_CONTACT_TEXT, seismicCells, seismicColumns } from './results02';
import { isRetainingReport, isSeismicTable, reportKind, type WallRetainingCase, type WallRetainingReport, type WallSeismicRow, type WallSeismicTable } from './types';

const CASE: WallRetainingCase = {
  id: 'rankine',
  active_h: 37.5,
  active_v: 0,
  surcharge_h: 0,
  surcharge_v: 0,
  passive_h: 4,
  passive_v: 1.2,
  normal: -3.1,
  fs_sliding: null,
  fs_sliding_without_passive: 0.8,
  resisting_moment: 120,
  overturning_moment: 60,
  fs_overturning: 2,
  wedge_angle: null,
};

const ROW_NO_HEIGHT: WallSeismicRow = {
  kh: 0.1,
  psi: 5.7,
  kae: 0.42,
  pae: 88,
  delta_pae: 20,
  delta_pae_horizontal: 19,
  delta_pae_seed_whitman: 15,
  resultant_height: null,
  overturning_moment: null,
  status: 'ok',
};

function retaining(caseOverrides: Partial<WallRetainingCase> = {}, seismic: WallSeismicTable | null = null): WallRetainingReport {
  return {
    engine: 'ogs-wall 0.0.0-test',
    document_version: '0.2',
    wall_type: 'cantilever_retaining',
    assumptions: [],
    stability: {
      geometry: { b: 3, h: 4, passive_depth: 0.5 },
      weights: [{ part: 'stem', weight: 10, arm: 1, moment: 10 }],
      total_weight: 10,
      resisting_moment_of_weights: 10,
      coefficients: {
        ka_rankine: 0.3,
        kp_rankine: 3,
        ka_coulomb: 0.28,
        kp_coulomb: 3.4,
        kph_coulomb: 3.2,
        delta_active: 10,
        delta_base: 15,
        adhesion_corresponding_states: 0,
      },
      default_case: 'rankine',
      cases: [{ ...CASE, ...caseOverrides }],
    },
    seismic,
    warnings: [{ code: 'base_contact_lost', message: 'N ≤ 0: el caso no informa FS al deslizamiento.', path: 'stability.cases.0' }],
  };
}

function seismicTable(row: WallSeismicRow): WallSeismicTable {
  return { height: 4, delta: 15, kv: 0, static_thrust: 50, kh_limit: 0.4, rows: [row], methods: ['mononobe_okabe', 'seed_whitman'] };
}

describe('fs_sliding null (punto 1 de MB-E16)', () => {
  it('un informe con fs_sliding null es un informe de muro en voladizo', () => {
    const report = retaining();
    expect(isRetainingReport(report)).toBe(true);
    expect(reportKind(report)).toBe('cantilever_retaining');
  });

  it('fs_sliding debe ser número o null: un texto o ausente no es un informe', () => {
    expect(reportKind(retaining({ fs_sliding: 'abc' as unknown as null }))).toBeNull();
    const withoutField = retaining();
    delete (withoutField.stability.cases[0] as Partial<WallRetainingCase>).fs_sliding;
    expect(reportKind(withoutField)).toBeNull();
  });

  it('la tabla de casos dice «sin contacto (N ≤ 0)» en el FS al deslizamiento con pasivo, y el resto sigue numérico', () => {
    const report = retaining({}, null);
    const c = report.stability.cases[0];
    const rows = caseRows(report.stability.cases, report.stability.default_case);
    expect(rows[0]?.sliding).toBe(NO_CONTACT_TEXT);
    expect(NO_CONTACT_TEXT).toBe('sin contacto (N ≤ 0)');
    expect(rows[0]?.slidingWithoutPassive).toBe(formatNumber(c.fs_sliding_without_passive, 3));
    expect(caseForceCells(c)[6]).toBe('-3,10');
  });

  it('con fs_sliding numérico, la celda es el número a tres decimales', () => {
    const report = retaining({ fs_sliding: 1.2346 });
    const rows = caseRows(report.stability.cases, report.stability.default_case);
    expect(rows[0]?.sliding).toBe('1,235');
  });
});

describe('filas sísmicas con altura y momento null (punto 5 de MB-E16)', () => {
  it('un informe con una fila sísmica sin altura ni momento, con status ok, es válido', () => {
    const report = retaining({}, seismicTable(ROW_NO_HEIGHT));
    expect(isRetainingReport(report)).toBe(true);
    expect(isSeismicTable(report.seismic)).toBe(true);
  });

  it('la celda de h y la de M dicen «—» (no hay valor) y el resto de la fila sale', () => {
    const columns = seismicColumns(['mononobe_okabe', 'seed_whitman']);
    const cells = seismicCells(ROW_NO_HEIGHT, columns);
    expect(cells[columns.findIndex((c) => c.key === 'height')]).toBe(NO_VALUE);
    expect(cells[columns.findIndex((c) => c.key === 'moment')]).toBe(NO_VALUE);
    expect(cells[columns.findIndex((c) => c.key === 'status')]).toBe('con solución');
    expect(cells[columns.findIndex((c) => c.key === 'pae')]).toBe('88,00');
  });

  it('la figura sísmica no depende de la altura ni del momento', () => {
    const input = seismicFigureInput(seismicTable(ROW_NO_HEIGHT));
    expect(input.rows[0]).toEqual({ kh: 0.1, status: 'ok', deltaPae: 20, deltaPaeHorizontal: 19, deltaPaeSeedWhitman: 15 });
  });
});

describe('mín. en la tabla de casos (punto 13 de MB-E16)', () => {
  const at = (fs: number | null, fsNoPassive: number, overturning: number, id: WallRetainingCase['id'] = 'rankine'): WallRetainingCase => ({
    ...CASE,
    id,
    fs_sliding: fs,
    fs_sliding_without_passive: fsNoPassive,
    fs_overturning: overturning,
    wedge_angle: id === 'coulomb_wedge_without_adhesion' ? 30 : null,
  });
  const cases: WallRetainingCase[] = [
    at(1.5, 1.2, 2.0),
    at(1.2, 0.9, 3.1, 'coulomb_corresponding_states'),
    at(null, 0.7, 1.4, 'coulomb_wedge_without_adhesion'),
  ];

  it('«mín.» va en el caso del menor FS al deslizamiento y al volcamiento; con sin contacto, ese caso no cuenta', () => {
    const rows = caseRows(cases, 'rankine');
    expect(rows.findIndex((r) => r.minSliding)).toBe(1);
    expect(rows.findIndex((r) => r.minOverturning)).toBe(2);
    expect(rows[2]?.minSliding).toBe(false);
  });

  it('la columna «sin pasivo» también marca su mínimo (MB-E16 punto 13): el de 0,7 del tercer caso', () => {
    const rows = caseRows(cases, 'rankine');
    expect(rows.findIndex((r) => r.minSlidingWithout)).toBe(2);
    expect(rows.filter((r) => r.minSlidingWithout)).toHaveLength(1);
  });

  it('sin ningún FS numérico al deslizamiento, no hay «mín.» en esa columna', () => {
    const none = cases.map((c) => ({ ...c, fs_sliding: null }));
    expect(caseRows(none, 'rankine').some((r) => r.minSliding)).toBe(false);
  });


  it('todos sin contacto: no hay mínimo', () => {
    expect(minIndexOf([null, null])).toBeNull();
    expect(minIndexOf([])).toBeNull();
  });

  it('en empate, la primera columna', () => {
    expect(minIndexOf([2, 1, 1])).toBe(1);
  });
});
