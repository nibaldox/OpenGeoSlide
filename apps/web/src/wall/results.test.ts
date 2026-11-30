import { beforeAll, describe, expect, it } from 'vitest';
import {
  EQUATIONS,
  anchorRowsOf,
  anchorScalarRows,
  assumptionRows,
  comparisonRows,
  comparisonText,
  diagramRows,
  equationRefs,
  gapText,
  loadRowsOf,
  optimumRows,
  pileRows,
  pressureRows,
  rankRows,
  sensitivityRows,
  sortSweep,
  sweepRowsOf,
  table6Cite,
  type SweepRow,
} from './results';
import type { Doc } from './form';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import { WALL_EXAMPLES } from './examples';
import type { WallReport } from './types';

const s1Doc = JSON.parse(WALL_EXAMPLES[1].text) as Doc;
let s1: WallReport;
let fhwa: WallReport;

beforeAll(async () => {
  const mod = await loadRealWallModule();
  if (!mod) return;
  s1 = JSON.parse(mod.wall_design_json(WALL_EXAMPLES[1].text)) as WallReport;
  fhwa = JSON.parse(mod.wall_design_json(WALL_EXAMPLES[0].text)) as WallReport;
});

/** Sintético de filas para las pruebas de orden, sin motor. */
function row(index: number, values: Partial<SweepRow['values']>): SweepRow {
  const base: SweepRow['values'] = {
    spacing: 2,
    inclination: 10,
    piles: 10,
    dl1: 100,
    dl2: 100,
    lf1: 4.5,
    lf2: 4.5,
    lb1: 5,
    lb2: 5,
    cover: 4.5,
    profile: 'W14x30',
    embedment: 1.2,
    objective: 100,
    feasible: 'Viable',
  };
  return { index, values: { ...base, ...values }, texts: {} as SweepRow['texts'], feasible: true, reasons: '' };
}

describe.skipIf(!wallWasmBuilt)('bloque 1: presiones y cargas con el informe real (S1, contrato O4)', () => {
  it('las cargas coinciden con las cifras del oráculo a la precisión de la tabla', () => {
    const rows = Object.fromEntries(loadRowsOf(s1).map((r) => [r.symbol, r.value]));
    expect(rows.T_H1).toBe('116,7');
    expect(rows.T_H2).toBe('124,8');
    expect(rows.R).toBe('26,0');
    expect(rows.M_1).toBe('34,6');
    expect(rows.M_23).toBe('42,0');
    expect(rows['M_máx']).toBe('42,0');
  });

  it('el momento que gobierna se nombra en la etiqueta de M_máx', () => {
    const mmax = loadRowsOf(s1).find((r) => r.symbol === 'M_máx');
    expect(mmax?.label).toBe('Momento máximo (gobierna M₂₃)');
  });

  it('la razón aparente/Rankine es 1,30 (P_ap = 1,3·P_R)', () => {
    const ratio = pressureRows(fhwa).find((r) => r.symbol === 'P_ap/P_R');
    expect(ratio?.value).toBe('1,30');
  });

  it('el diagrama trae cuatro puntos con las presiones del informe', () => {
    const rows = diagramRows(fhwa);
    expect(rows).toHaveLength(4);
    expect(rows[1]?.p).toBe(fhwa.pressure.diagram[1]?.[1].toFixed(1).replace('.', ','));
  });
});

describe.skipIf(!wallWasmBuilt)('bloque 2: anclajes por fila (S1)', () => {
  it('la fila de profundidad sale del documento; el tramo libre dice qué lo fijó', () => {
    const rows = anchorRowsOf(s1, s1Doc);
    expect(rows.find((r) => r.symbol === 'z')?.values).toEqual(['1,80', '5,00']);
    expect(rows.find((r) => r.symbol === 'origen')?.values).toEqual(['recubrimiento (MB-15)', 'tramo libre mínimo']);
  });

  it('la carga por anclaje y los torones son los del informe', () => {
    const rows = anchorRowsOf(s1, s1Doc);
    expect(rows.find((r) => r.symbol === 'DL')?.values).toEqual(['290,0', '310,1']);
    expect(rows.find((r) => r.symbol === 'torones')?.values).toEqual(['2', '2']);
  });

  it('χ y c son magnitudes de un solo valor', () => {
    const scalar = anchorScalarRows(s1);
    expect(scalar.find((r) => r.symbol === 'χ')?.value).toBe('1,60');
    expect(scalar.find((r) => r.symbol === 'c')?.value).toBe('4,50');
  });
});

describe.skipIf(!wallWasmBuilt)('bloque 3: pilas (S1)', () => {
  it('el perfil, el módulo requerido y los dos empotramientos salen del informe', () => {
    const rows = Object.fromEntries(pileRows(s1).map((r) => [r.symbol, r.value]));
    expect(rows.perfil).toMatch(/^W16x26 \(S_x 629 cm³, diagonal 422,5 mm\)$/);
    expect(rows.D_mín).toBe('1,497'); // MB-E16 punto 4: Broms con la sobrecarga bajo el fondo
    expect(rows['D_mín, sin activo']).toBe('1,161');
    expect(rows.D_adopt).toBe('1,50');
  });
});

describe.skipIf(!wallWasmBuilt)('bloque 4: barrido (S1, contrato O4)', () => {
  it('45 alternativas, las 36 viables, y el óptimo 3,4 m y 15° con 1264,4', () => {
    const opt = s1.optimization;
    if (!opt) throw new Error('S1 trae barrido');
    expect(sweepRowsOf(opt)).toHaveLength(45);
    expect(opt.feasible).toBe(36);
    const rows = Object.fromEntries(optimumRows(opt).map((r) => [r.symbol, r.value]));
    expect(rows.s).toBe('3,40');
    expect(rows.θ).toBe('15,0');
    expect(rows.objetivo).toBe('1264,4');
  });

  it('las nueve inviables salen con su código en español', () => {
    const rows = sweepRowsOf(s1.optimization as NonNullable<WallReport['optimization']>).filter((r) => !r.feasible);
    expect(rows).toHaveLength(9);
    expect(rows.every((r) => r.reasons === 'el bulbo supera la longitud máxima')).toBe(true);
  });

  it('el ranking y la brecha con sus dos formatos; el aviso de empate no aplica (brecha 4,62 %)', () => {
    const opt = s1.optimization as NonNullable<WallReport['optimization']>;
    const ranks = rankRows(opt.ranking);
    expect(ranks.map((r) => [r.spacing, r.inclination])).toEqual([
      ['3,40', '15,0'],
      ['3,20', '20,0'],
      ['3,20', '15,0'],
    ]);
    expect(gapText(opt)).toBe('58,4 m (4,62 %)');
    expect(opt.near_tie).toEqual([]);
  });

  it('la sensibilidad dice que el óptimo no cambia al no redondear el bulbo', () => {
    const rows = Object.fromEntries(sensitivityRows(s1.optimization as NonNullable<WallReport['optimization']>).map((r) => [r.symbol, r.value]));
    expect(rows['óptimo cambia']).toBe('no');
  });

  it('la comparación: el diseño del documento frente al óptimo, por cada 100 m', () => {
    const rows = comparisonRows(s1, 100);
    const pick = (symbol: string) => rows.find((r) => r.symbol === symbol);
    expect(pick('pilas / 100 m')).toMatchObject({ design: '42,0', optimum: '30,0', difference: '-12,0' });
    expect(pick('perfil')).toMatchObject({ design: 'W16x26', optimum: 'W16x31', difference: 'distinto' });
    expect(pick('torones 1')?.design).toBe('2');
    expect(pick('perforación')?.design).toBe('1551,0');
  });

  it('la comparación en texto da el ahorro del informe (286,6 m, 18,48 %)', () => {
    expect(comparisonText(s1.optimization as NonNullable<WallReport['optimization']>)).toBe(
      'ahorro 286,6 m de perforación (18,48 % del objetivo del diseño del documento)',
    );
  });

  it('cada número de las tablas viene del informe: la cifra del óptimo es la del informe', () => {
    const opt = s1.optimization as NonNullable<WallReport['optimization']>;
    const first = opt.ranking[0];
    expect(first?.objective).toBe(opt.optimum?.objective);
  });
});

describe.skipIf(!wallWasmBuilt)('ecuaciones y supuestos', () => {
  it('cada identificador de ecuación que trae el informe tiene su texto', () => {
    const ids = [
      ...s1.pressure.equations,
      ...s1.loads.equations,
      ...s1.design.equations,
      ...(s1.optimization?.equations ?? []),
    ];
    for (const id of ids) expect(EQUATIONS[id], id).toBeTruthy();
    expect(equationRefs(['MB-23']).map((e) => e.text)).toEqual([EQUATIONS['MB-23']]);
  });

  it('las trece hipótesis con su fuente y su tipo en español', () => {
    const rows = assumptionRows(s1.assumptions);
    expect(rows.map((r) => r.id)).toEqual([
      'apparent_pressure',
      'tributary_loads',
      'surcharge',
      'critical_plane',
      'unbonded_margin',
      'bond_transfer',
      'bond_factor_of_safety',
      'tendon_capacity',
      'allowable_bending',
      'profile_catalog',
      'embedment',
      'embedment_factor_of_safety',
      'objective',
    ]);
    expect(rows.find((r) => r.id === 'embedment')).toMatchObject({ value: 'Broms con empuje activo', kind: 'método' });
    expect(rows.find((r) => r.id === 'surcharge')).toMatchObject({ value: '10', kind: 'dato' });
    expect(rows.every((r) => r.source.length > 0)).toBe(true);
  });
});

describe('ordenar la tabla del barrido', () => {
  const rows = [
    row(0, { spacing: 2.4, objective: 300, profile: 'W14x30' }),
    row(1, { spacing: 2.2, objective: null, profile: null }),
    row(2, { spacing: 3.0, objective: 100, profile: 'W18x35' }),
    row(3, { spacing: 2.8, objective: 100, profile: 'W14x30' }),
  ];

  it('sin columna, el orden del barrido', () => {
    expect(sortSweep(rows, null, 'asc').map((r) => r.index)).toEqual([0, 1, 2, 3]);
  });

  it('ordena por una columna numérica en los dos sentidos', () => {
    expect(sortSweep(rows, 'spacing', 'asc').map((r) => r.index)).toEqual([1, 0, 3, 2]);
    expect(sortSweep(rows, 'spacing', 'desc').map((r) => r.index)).toEqual([2, 3, 0, 1]);
  });

  it('un valor ausente (inviable, sin perfil) va al final en los dos sentidos', () => {
    expect(sortSweep(rows, 'objective', 'asc').map((r) => r.index)).toEqual([2, 3, 0, 1]);
    expect(sortSweep(rows, 'objective', 'desc').map((r) => r.index)).toEqual([0, 2, 3, 1]);
    expect(sortSweep(rows, 'profile', 'asc').at(-1)?.index).toBe(1);
  });

  it('los empates conservan el orden del barrido', () => {
    expect(sortSweep(rows, 'objective', 'asc').slice(0, 2).map((r) => r.index)).toEqual([2, 3]);
  });

  it('ordena las cadenas en español (perfil)', () => {
    expect(sortSweep(rows, 'profile', 'asc').map((r) => r.values.profile).slice(0, 3)).toEqual(['W14x30', 'W14x30', 'W18x35']);
  });

  it('no cambia la lista de entrada', () => {
    const copy = rows.map((r) => r.index);
    sortSweep(rows, 'spacing', 'desc');
    expect(rows.map((r) => r.index)).toEqual(copy);
  });
});

describe('texto de la tabla 6 y de la comparación sin motor', () => {
  it('la cita de la transferencia dice suelo, densidad, N y valor', () => {
    expect(table6Cite('sand', 'medium_dense')).toBe('Arena, Media (N 11–30): 145 kN/m');
    expect(table6Cite('sand', 'stiff')).toBe('combinación no válida de la tabla 6');
  });

  it('sin barrido, la comparación no tiene columna de óptimo', () => {
    const rows = comparisonRows(fhwaFallback(), 100);
    expect(rows.every((r) => r.optimum === '—')).toBe(true);
  });
});

/** Informe mínimo para las pruebas sin motor: solo lo que lee `comparisonRows`. */
function fhwaFallback(): WallReport {
  const alt = {
    spacing: 2.5,
    inclination: 15,
    piles: 40,
    anchors: 80,
    design_load: [436, 445],
    vertical_load: [1, 1],
    margin: 2,
    crossing_length: [1, 1],
    unbonded_geometric: [1, 1],
    unbonded_length: [5, 4.5],
    unbonded_governs: ['geometry', 'minimum'],
    bond_required: [8, 8],
    bond_length: [9, 9],
    anchor_length: [14, 13.5],
    cover: 5,
    strands: [3, 3],
    pile_reaction: 1,
    embedment_min: 1.7,
    embedment_min_without_active: 1.2,
    embedment_adopted: 2,
    embedment_fs: 1.9,
    pile_moment: 1,
    section_modulus_required: 1,
    profile: 'W18x40',
    profile_section_modulus: 1120,
    profile_diagonal: 500,
    feasible: true,
    reasons: [],
    drilled_anchors: 1,
    drilled_piles: 1,
    drilled_total: 1500,
    drilled_total_adopted: 1510,
    objective: 1500,
    equations: [],
  } as const;
  return {
    engine: 'ogs-wall 0.7.0',
    document_version: '0.1',
    wall_type: 'soldier_pile_lagging',
    assumptions: [],
    pressure: {} as WallReport['pressure'],
    loads: {} as WallReport['loads'],
    design: { ...alt, unbonded_governs: ['geometry', 'minimum'] } as unknown as WallReport['design'],
    optimization: null,
    warnings: [],
  };
}
