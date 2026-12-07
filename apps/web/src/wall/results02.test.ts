import { beforeAll, describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import {
  assumptionRows02,
  caseEquations,
  caseRows,
  coefficientRows,
  EQUATIONS02,
  equationRefs02,
  geometryRows,
  seismicCells,
  seismicColumns,
  seismicKvNote,
  seismicRatio,
  sheetDiagramRows,
  sheetEmbedmentRows,
  sheetLengthRows,
  sheetMomentRows,
  sheetPressureRows,
  sheetResidualRows,
  weightTableRows,
  weightTotals,
} from './results02';
import { reportKind, type WallAnyReport, type WallEarthThrustReport, type WallRetainingReport, type WallSeismicRow, type WallSheetPileReport } from './types';
import { formatNumber, NO_VALUE } from './format';

const reports = new Map<string, WallAnyReport>();

beforeAll(async () => {
  const mod = await loadRealWallModule();
  if (!mod) return;
  for (const example of WALL_EXAMPLES) {
    if (example.file === 'fhwa_ejemplo_1' || example.file === 'sintetico_s1') continue;
    reports.set(example.file, JSON.parse(mod.wall_design_json(example.text)) as WallAnyReport);
  }
});

const get = <T extends WallAnyReport>(file: string): T => reports.get(file) as T;

describe('ecuaciones de los tipos 0.2', () => {
  const ids = ['EM-1', 'EM-2', 'EM-3', 'EM-4', 'EM-5', 'EM-6', 'MV-1', 'MV-2', 'MV-2b', 'MV-3', 'MV-4a', 'MV-4b', 'MV-5', 'MV-6', 'TV-1', 'TV-2', 'TV-3', 'TV-4', 'TV-5', 'TV-6', 'TV-7', 'TV-8', 'TV-9'];

  it('cada identificador de los bloques tiene su texto (el contrato P2.2 a P2.4)', () => {
    for (const id of ids) expect(EQUATIONS02[id], id).toBeTruthy();
    expect(Object.keys(EQUATIONS02).sort()).toEqual([...ids].sort());
  });

  it('un identificador desconocido queda sin texto, y equationRefs02 lo conserva', () => {
    expect(equationRefs02(['MV-99'])).toEqual([{ id: 'MV-99', text: '' }]);
  });

  it('la ecuación de Mononobe-Okabe dice cuándo no hay solución (φ < ψ)', () => {
    expect(EQUATIONS02['EM-4']).toContain('si φ < ψ');
  });
});

describe.skipIf(!wallWasmBuilt)('casos del muro en voladizo', () => {
  it('la tabla de casos sigue el orden del informe y marca el caso por omisión', () => {
    const s2 = get<WallRetainingReport>('sintetico_s2_muro');
    const rows = caseRows(s2.stability.cases, s2.stability.default_case);
    expect(rows.map((r) => r.id)).toEqual(s2.stability.cases.map((c) => c.id));
    expect(rows.filter((r) => r.isDefault).map((r) => r.id)).toEqual([s2.stability.default_case]);
    expect(rows).toHaveLength(s2.stability.cases.length);
  });

  it('el FS al volcamiento de la tabla es el del informe, a tres decimales', () => {
    const craig = get<WallRetainingReport>('craig_ejemplo_6_4');
    const rows = caseRows(craig.stability.cases, craig.stability.default_case);
    expect(rows[0]?.overturning).toBe(formatNumber(craig.stability.cases[0].fs_overturning, 3));
  });

  it('las ecuaciones del bloque de casos siguen lo que trae el informe', () => {
    const s2 = get<WallRetainingReport>('sintetico_s2_muro');
    const craig = get<WallRetainingReport>('craig_ejemplo_6_4');
    expect(caseEquations(s2.stability.cases)).toEqual(['MV-2', 'MV-3', 'MV-4a', 'MV-4b', 'MV-5', 'MV-6']);
    expect(caseEquations(craig.stability.cases)).toEqual(['MV-2', 'MV-2b', 'MV-3', 'MV-5', 'MV-6']);
  });

  it('pesos, totales y geometría salen del informe', () => {
    const s2 = get<WallRetainingReport>('sintetico_s2_muro').stability;
    const weights = weightTableRows(s2);
    expect(weights).toHaveLength(s2.weights.length);
    expect(weights[0].weight).toBe(formatNumber(s2.weights[0].weight, 2));
    const totals = weightTotals(s2);
    expect(totals.find((r) => r.symbol === 'W')?.value).toBe(formatNumber(s2.total_weight, 2));
    expect(geometryRows(s2).find((r) => r.symbol === 'B')?.value).toBe(formatNumber(s2.geometry.b, 2));
  });

  it('los coeficientes llevan K_A, K_P y los roces con su unidad', () => {
    const s2 = get<WallRetainingReport>('sintetico_s2_muro').stability;
    const rows = coefficientRows(s2.coefficients);
    expect(rows.find((r) => r.symbol === 'K_A')?.value).toBe(formatNumber(s2.coefficients.ka_rankine, 4));
    expect(rows.find((r) => r.symbol === 'δ_a')?.unit).toBe('°');
  });
});

describe('barrido sísmico', () => {
  const both: ['mononobe_okabe', 'seed_whitman'] = ['mononobe_okabe', 'seed_whitman'];

  it('con los dos métodos, las columnas son las de Mononobe-Okabe, Seed y Whitman, la razón y el estado', () => {
    expect(seismicColumns(both).map((c) => c.key)).toEqual(['kh', 'psi', 'kae', 'pae', 'delta', 'delta_h', 'height', 'moment', 'sw', 'ratio', 'status']);
  });

  it('con un solo método no salen las columnas del otro, ni la razón', () => {
    expect(seismicColumns(['seed_whitman']).map((c) => c.key)).toEqual(['kh', 'sw', 'status']);
    expect(seismicColumns(['mononobe_okabe']).map((c) => c.key)).not.toContain('ratio');
  });

  it.skipIf(!wallWasmBuilt)('una fila sin solución dice «sin solución» y sus columnas de MO van en guion', () => {
    const s2 = get<WallRetainingReport>('sintetico_s2_muro');
    const row = s2.seismic?.rows.find((r) => r.status === 'no_solution') as WallSeismicRow;
    const columns = seismicColumns(both);
    const cells = seismicCells(row, columns);
    expect(cells[columns.findIndex((c) => c.key === 'psi')]).toBe('sin solución');
    expect(cells[columns.findIndex((c) => c.key === 'kae')]).toBe(NO_VALUE);
    expect(cells[columns.findIndex((c) => c.key === 'sw')]).toBe(formatNumber(row.delta_pae_seed_whitman, 2));
    expect(cells[columns.findIndex((c) => c.key === 'ratio')]).toBe(NO_VALUE);
    expect(cells[columns.length - 1]).toBe('sin solución');
  });

  it.skipIf(!wallWasmBuilt)('una fila con solución da la razón MO / SW con tres decimales; con k_h = 0 no hay cociente', () => {
    const s2 = get<WallRetainingReport>('sintetico_s2_muro');
    const rows = s2.seismic?.rows ?? [];
    const row = rows.find((r) => r.status === 'ok' && r.kh > 0) as WallSeismicRow;
    const ratio = seismicRatio(row);
    expect(ratio).toBe((row.delta_pae as number) / row.delta_pae_seed_whitman);
    const columns = seismicColumns(both);
    expect(seismicCells(row, columns)[columns.findIndex((c) => c.key === 'ratio')]).toBe(formatNumber(ratio, 3));
    expect(seismicRatio(rows[0])).toBeNull();
  });

  it.skipIf(!wallWasmBuilt)('el empuje sísmico de Kramer trae una fila y la razón es ΔP_AE/ΔP_SW', () => {
    const kramer = get<WallEarthThrustReport>('kramer_ejemplo_11_1');
    expect(kramer.seismic.rows).toHaveLength(1);
    expect(seismicRatio(kramer.seismic.rows[0])).toBeGreaterThan(0);
  });

  it('una fila sin solución no tiene razón', () => {
    const row: WallSeismicRow = { kh: 0.5, psi: null, kae: null, pae: null, delta_pae: null, delta_pae_horizontal: null, delta_pae_seed_whitman: 3, resultant_height: null, overturning_moment: null, status: 'no_solution' };
    expect(seismicRatio(row)).toBeNull();
  });
});

describe.skipIf(!wallWasmBuilt)('tablestaca', () => {
  it.each(['das_tablestaca', 'sintetico_s3_tablestaca'])('%s: el diagrama tiene seis puntos con nombre, el primero en el coronamiento', (file) => {
    const sheet = get<WallSheetPileReport>(file).sheet_pile;
    const rows = sheetDiagramRows(sheet);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual({ name: 'Coronamiento', z: '0,000', p: '0,00' });
    expect(rows[5].name).toBe('Pie de la tablestaca (H + D)');
  });

  it('las filas de presiones, empotramiento, momento y largo salen del informe', () => {
    const sheet = get<WallSheetPileReport>('das_tablestaca').sheet_pile;
    expect(sheetPressureRows(sheet).find((r) => r.symbol === 'K_A')?.value).toBe(formatNumber(sheet.ka, 4));
    expect(sheetEmbedmentRows(sheet).find((r) => r.symbol === 'D')?.value).toBe(formatNumber(sheet.embedment, 3));
    expect(sheetMomentRows(sheet).find((r) => r.symbol === 'M_máx')?.value).toBe(formatNumber(sheet.max_moment, 2));
    expect(sheetLengthRows(sheet).find((r) => r.symbol === 'largo')?.value).toBe(formatNumber(sheet.total_length, 3));
  });

  it('los residuos salen con doce decimales, para ver que son cero', () => {
    const sheet = get<WallSheetPileReport>('sintetico_s3_tablestaca').sheet_pile;
    const rows = sheetResidualRows(sheet);
    expect(rows).toHaveLength(4);
    expect(rows[0].value).toBe(formatNumber(sheet.residuals.force, 12));
  });
});

describe('hipótesis de los tipos 0.2', () => {
  it.skipIf(!wallWasmBuilt)('el empuje sísmico de Kramer: el roce sale como dato en grados, y el método, como método', () => {
    const kramer = get<WallEarthThrustReport>('kramer_ejemplo_11_1');
    const rows = assumptionRows02(kramer.assumptions);
    const wall = rows.find((r) => r.id === 'wall_friction');
    expect(wall?.label).toBe('Roce muro–relleno δ_a (°)');
    expect(wall?.value).toBe('17');
    expect(wall?.kind).toBe('dato');
  });

  it('un valor de texto se traduce; uno desconocido se deja tal cual', () => {
    const rows = assumptionRows02([
      { id: 'coulomb_passive_cohesion', value: 'corresponding_states', kind: 'method', source: 'x' },
      { id: 'otro', value: 'texto sin traducir', kind: 'reference', source: 'y' },
    ]);
    expect(rows[0].value).toBe('estados correspondientes');
    expect(rows[1].label).toBe('otro');
    expect(rows[1].value).toBe('texto sin traducir');
  });
});

describe.skipIf(!wallWasmBuilt)('el tipo de cada informe', () => {
  it('reportKind reconoce los cinco ejemplos de la versión 0.2 con su tipo', () => {
    expect(reportKind(get('craig_ejemplo_6_4'))).toBe('cantilever_retaining');
    expect(reportKind(get('sintetico_s2_muro'))).toBe('cantilever_retaining');
    expect(reportKind(get('kramer_ejemplo_11_1'))).toBe('earth_thrust');
    expect(reportKind(get('das_tablestaca'))).toBe('cantilever_sheet_pile');
    expect(reportKind(get('sintetico_s3_tablestaca'))).toBe('cantilever_sheet_pile');
  });
});

describe.skipIf(!wallWasmBuilt)('con el motor real: los informes tienen lo que pinta la página', () => {
  it('cada informe trae el bloque de su tipo y sus avisos son una lista', () => {
    expect(get<WallRetainingReport>('sintetico_s2_muro').seismic).not.toBeNull();
    expect(get<WallRetainingReport>('craig_ejemplo_6_4').seismic).toBeNull();
    for (const file of ['craig_ejemplo_6_4', 'sintetico_s2_muro', 'kramer_ejemplo_11_1', 'das_tablestaca', 'sintetico_s3_tablestaca']) {
      expect(Array.isArray(get<WallAnyReport>(file).warnings), file).toBe(true);
    }
  });
});

describe('nota de k_v bajo la tabla sísmica', () => {
  it('con k_v distinto de cero, la nota lleva el texto de MB-WE (ΔP_AE frente al estático sin k_v)', () => {
    const note = seismicKvNote(0.075);
    expect(note).toBe(
      'Con k_v ≠ 0, ΔP_AE = P_AE − P_A compara con el empuje estático sin k_v (P_A con k_h = k_v = 0), como Kramer (1996); por eso en k_h = 0 vale −k_v·P_A.',
    );
    expect(seismicKvNote(-0.05)).toBe(note);
  });

  it('con k_v = 0 no hay nota', () => {
    expect(seismicKvNote(0)).toBeNull();
  });

  it('el barrido de Kramer y el de S2 (k_v ≠ 0) muestran la nota; sin WASM se omite', () => {
    const kramer = get<WallEarthThrustReport>('kramer_ejemplo_11_1');
    const s2 = get<WallRetainingReport>('sintetico_s2_muro');
    if (!kramer || !s2) return;
    expect(seismicKvNote(kramer.seismic.kv)).not.toBeNull();
    expect(seismicKvNote(s2.seismic?.kv ?? 0)).not.toBeNull();
  });
});
