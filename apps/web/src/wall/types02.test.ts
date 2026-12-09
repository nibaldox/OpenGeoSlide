import { describe, expect, it, beforeAll } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import {
  isEarthThrustReport,
  isRetainingReport,
  isSheetPileReport,
  isWallReport,
  reportKind,
  WALL_KINDS,
  wallKind,
  type WallEarthThrustReport,
  type WallRetainingReport,
  type WallSheetPileReport,
} from './types';

type Report = Record<string, unknown>;

/** Informe real de cada ejemplo, por el nombre del archivo (el motor WASM de ogs-wall). */
const reports = new Map<string, Report>();

beforeAll(async () => {
  const mod = await loadRealWallModule();
  if (!mod) return;
  for (const example of WALL_EXAMPLES) {
    reports.set(example.file, JSON.parse(mod.wall_design_json(example.text)) as Report);
  }
});

const kindOf = (file: string): string => {
  const example = WALL_EXAMPLES.find((e) => e.file === file);
  return wallKind(JSON.parse(example?.text ?? 'null')) ?? '';
};

describe('tipos de muro y guardas sin motor', () => {
  it('son los cinco tipos de wall.type (el quinto, anchored_wall, es de la 0.3)', () => {
    expect([...WALL_KINDS]).toEqual(['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile', 'anchored_wall']);
  });

  it('wallKind lee wall.type de un documento y da null si no es uno de los cuatro', () => {
    expect(wallKind({ wall: { type: 'cantilever_retaining' } })).toBe('cantilever_retaining');
    expect(wallKind({ wall: { type: 'earth_thrust', height: 5 } })).toBe('earth_thrust');
    expect(wallKind({ wall: { type: 'otro' } })).toBeNull();
    expect(wallKind({ wall: [] })).toBeNull();
    expect(wallKind({})).toBeNull();
    expect(wallKind(null)).toBeNull();
    expect(wallKind('documento')).toBeNull();
  });

  it('wallKind de cada ejemplo es el tipo de su archivo', () => {
    expect(kindOf('fhwa_ejemplo_1')).toBe('soldier_pile_lagging');
    expect(kindOf('craig_ejemplo_6_4')).toBe('cantilever_retaining');
    expect(kindOf('sintetico_s2_muro')).toBe('cantilever_retaining');
    expect(kindOf('kramer_ejemplo_11_1')).toBe('earth_thrust');
    expect(kindOf('das_tablestaca')).toBe('cantilever_sheet_pile');
    expect(kindOf('sintetico_s3_tablestaca')).toBe('cantilever_sheet_pile');
  });

  it('reportKind de algo que no es un informe es null', () => {
    expect(reportKind(null)).toBeNull();
    expect(reportKind({})).toBeNull();
    expect(reportKind({ engine: 'ogs-wall 0.7.0', wall_type: 'earth_thrust' })).toBeNull();
  });

  it('una forma mínima de informe de empuje sísmico se reconoce, y sin filas no es de muro en voladizo', () => {
    const minimal: Report = {
      engine: 'ogs-wall 0.7.0',
      document_version: '0.2',
      wall_type: 'earth_thrust',
      assumptions: [],
      seismic: {
        height: 5,
        delta: 17,
        kv: 0,
        static_thrust: 50,
        kh_limit: 0.6,
        rows: [],
        methods: ['mononobe_okabe'],
      },
      warnings: [],
    };
    expect(isEarthThrustReport(minimal)).toBe(true);
    expect(isRetainingReport(minimal)).toBe(false);
    expect(reportKind(minimal)).toBe('earth_thrust');
  });

  it('una fila de barrido con un estado que no existe no pasa la guarda', () => {
    const bad: Report = {
      engine: 'ogs-wall 0.7.0',
      document_version: '0.2',
      wall_type: 'earth_thrust',
      assumptions: [],
      seismic: {
        height: 5,
        delta: 17,
        kv: 0,
        static_thrust: 50,
        kh_limit: 0.6,
        rows: [{ kh: 0.1, psi: 5, kae: 0.3, pae: 40, delta_pae: 1, delta_pae_horizontal: 1, delta_pae_seed_whitman: 2, resultant_height: 1.6, overturning_moment: 60, status: 'maybe' }],
        methods: ['mononobe_okabe'],
      },
      warnings: [],
    };
    expect(isEarthThrustReport(bad)).toBe(false);
  });
});

describe.skipIf(!wallWasmBuilt)('guardas de la versión 0.2 con los informes reales del motor WASM', () => {
  it('reportKind da el tipo del documento de cada ejemplo (los siete)', () => {
    for (const example of WALL_EXAMPLES) {
      expect(reportKind(reports.get(example.file)), example.file).toBe(kindOf(example.file));
    }
  });

  it('cada guarda acepta solo su tipo: un informe no pasa las guardas de los otros tipos', () => {
    for (const example of WALL_EXAMPLES) {
      const report = reports.get(example.file);
      const kind = kindOf(example.file);
      expect(isWallReport(report), `${example.file} parte 1`).toBe(kind === 'soldier_pile_lagging');
      expect(isRetainingReport(report), `${example.file} voladizo`).toBe(kind === 'cantilever_retaining');
      expect(isEarthThrustReport(report), `${example.file} sísmico`).toBe(kind === 'earth_thrust');
      expect(isSheetPileReport(report), `${example.file} tablestaca`).toBe(kind === 'cantilever_sheet_pile');
    }
  });

  it('el muro en voladizo S2 trae tres casos en orden, el caso por omisión y el barrido sísmico de 15 filas', () => {
    const s2 = reports.get('sintetico_s2_muro') as unknown as WallRetainingReport;
    expect(isRetainingReport(s2)).toBe(true);
    expect(s2.stability.cases.map((c) => c.id)).toEqual(['rankine', 'coulomb_corresponding_states', 'coulomb_wedge_without_adhesion']);
    expect(s2.stability.default_case).toBe('coulomb_corresponding_states');
    expect(s2.seismic?.rows).toHaveLength(15);
    expect(s2.seismic?.rows.filter((r) => r.status === 'no_solution')).toHaveLength(2);
  });

  it('la fila sin solución de Mononobe-Okabe tiene los campos en null y el de Seed y Whitman con cifra', () => {
    const s2 = reports.get('sintetico_s2_muro') as unknown as WallRetainingReport;
    const row = s2.seismic?.rows.find((r) => r.status === 'no_solution');
    expect(row?.kae).toBeNull();
    expect(row?.pae).toBeNull();
    expect(typeof row?.delta_pae_seed_whitman).toBe('number');
  });

  it('el empuje sísmico de Kramer da el informe con las columnas del documento (Mononobe-Okabe y Seed y Whitman)', () => {
    const kramer = reports.get('kramer_ejemplo_11_1') as unknown as WallEarthThrustReport;
    expect(isEarthThrustReport(kramer)).toBe(true);
    expect(kramer.seismic.methods).toEqual(['mononobe_okabe', 'seed_whitman']);
    expect(kramer.seismic.rows).toHaveLength(1);
  });

  it('la tablestaca trae los seis puntos de la presión neta y su residuo de fuerza', () => {
    for (const file of ['das_tablestaca', 'sintetico_s3_tablestaca']) {
      const sheet = reports.get(file) as unknown as WallSheetPileReport;
      expect(isSheetPileReport(sheet), file).toBe(true);
      expect(sheet.sheet_pile.diagram).toHaveLength(6);
      expect(Math.abs(sheet.sheet_pile.residuals.force)).toBeLessThan(1e-9);
    }
  });

  it('rechaza un informe de muro en voladizo al que le falta un bloque o trae un punto de más', () => {
    const noCases = JSON.parse(JSON.stringify(reports.get('sintetico_s2_muro'))) as Report;
    delete (noCases.stability as Report).cases;
    expect(isRetainingReport(noCases)).toBe(false);

    const extraPoint = JSON.parse(JSON.stringify(reports.get('sintetico_s3_tablestaca'))) as Report;
    ((extraPoint.sheet_pile as Report).diagram as unknown[]).push([10, 0]);
    expect(isSheetPileReport(extraPoint)).toBe(false);
  });

  it('rechaza un informe con un caso desconocido y acepta wedge_angle null o numérico', () => {
    const unknownCase = JSON.parse(JSON.stringify(reports.get('sintetico_s2_muro'))) as Report;
    (((unknownCase.stability as Report).cases as Report[])[0] as Report).id = 'otro_caso';
    expect(isRetainingReport(unknownCase)).toBe(false);

    const s2 = reports.get('sintetico_s2_muro') as unknown as WallRetainingReport;
    expect(s2.stability.cases.map((c) => c.wedge_angle)).toEqual([null, null, expect.any(Number)]);
  });
});
