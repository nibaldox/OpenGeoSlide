import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { maxMomentDepthOf, sheetPileGeometry, spreadRows, type SheetPileFigureInput, type SixPoints } from './sheetPile';

// Pruebas de la geometría de la tablestaca. Los informes de referencia salen del WASM real y los documentos de
// crates/ogs-wall/tests/data (Das, S3 con agua y S3 seco); sin el WASM generado, esas pruebas se omiten.

const WASM_JS = import.meta.glob('../../wasm/ogs_wall_wasm.js') as Record<string, () => Promise<unknown>>;
const WASM_BYTES = fileURLToPath(new URL('../../wasm/ogs_wall_wasm_bg.wasm', import.meta.url));
const hasWasm = Object.keys(WASM_JS).length > 0 && existsSync(WASM_BYTES);
const DATA = new URL('../../../../../crates/ogs-wall/tests/data/', import.meta.url);

interface SheetPileReportFragment {
  sheet_pile: {
    l1: number;
    l3: number;
    l4: number;
    l5: number;
    z_prime: number;
    max_moment: number;
    max_moment_depth: number;
    embedment_adopted: number;
    total_length: number;
    diagram: SixPoints;
  };
}

interface WasmModule {
  initSync(input: { module: BufferSource }): unknown;
  wall_design_json(input: string): string;
}

interface SheetDoc {
  wall: { retained_height: number };
  ground: { water: 'none' | { depth: number } };
}

function readDoc(name: string): SheetDoc {
  return JSON.parse(readFileSync(new URL(`${name}.ogw.json`, DATA), 'utf8')) as SheetDoc;
}

async function reportOf(name: string): Promise<SheetPileReportFragment> {
  const load = WASM_JS['../../wasm/ogs_wall_wasm.js'];
  const mod = (await load()) as WasmModule;
  mod.initSync({ module: readFileSync(WASM_BYTES) });
  return JSON.parse(mod.wall_design_json(readFileSync(new URL(`${name}.ogw.json`, DATA), 'utf8'))) as SheetPileReportFragment;
}

/** Entrada de la figura a partir del documento y de su informe. */
function figureInput(name: string, report: SheetPileReportFragment): SheetPileFigureInput {
  const doc = readDoc(name);
  const sp = report.sheet_pile;
  return {
    retainedHeight: doc.wall.retained_height,
    waterDepth: doc.ground.water === 'none' ? null : doc.ground.water.depth,
    diagram: sp.diagram,
    embedmentAdopted: sp.embedment_adopted,
    l3: sp.l3,
    l4: sp.l4,
    l5: sp.l5,
    maxMoment: sp.max_moment,
    maxMomentDepth: sp.max_moment_depth,
  };
}

function expectNear(actual: number, expected: number, tolerance = 1e-9): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance * Math.max(1, Math.abs(expected)));
}

// Forma de los seis puntos con números sencillos (sin WASM): L₁ = 1,5; L₂ = 3; H = 4,5; L₃ = 0,5; L₄ = 3,5; L₅ = 0,8.
const H = 4.5;
const L3 = 0.5;
const L4 = 3.5;
const L5 = 0.8;
const D = L3 + L4;
const SYNTHETIC: SheetPileFigureInput = {
  retainedHeight: H,
  waterDepth: 1.5,
  diagram: [
    [0, 0],
    [1.5, 7.2],
    [4.5, 15.4],
    [H + L3, 0],
    [H + D - L5, -95.3],
    [H + D, 330.8],
  ],
  embedmentAdopted: D,
  l3: L3,
  l4: L4,
  l5: L5,
  maxMoment: 131.7,
  maxMomentDepth: maxMomentDepthOf(H, L3, 1.65),
};

describe('sheetPileGeometry (fórmulas, sin WASM)', () => {
  const g = sheetPileGeometry(SYNTHETIC, 560);

  it('L₃, L₄ y L₅ son diferencias de profundidad entre los puntos del diagrama', () => {
    expectNear(g.l3.value, L3);
    expectNear(g.l4.value, L4);
    expectNear(g.l5.value, L5);
    expect(g.l3.from).toBe(H);
    expect(g.l4.to).toBe(H + D);
  });

  it('la ficha es la profundidad de la punta bajo la excavación: D = z₆ − H', () => {
    expectNear(g.embedment.value, D);
    expectNear(g.embedment.from, H);
    expectNear(g.toe, H + D);
  });

  it('los puntos se numeran del 1 al 6 y sin agua los puntos 2 y 3 coinciden (se marca el duplicado)', () => {
    expect(g.points.map((p) => p.index)).toEqual([1, 2, 3, 4, 5, 6]);
    const dry = sheetPileGeometry({ ...SYNTHETIC, waterDepth: null, diagram: [[0, 0], [H, 21.6], [H, 21.6], [4.9, 0], [7.4, -140.5], [8.2, 474.4]] }, 560);
    expect(dry.points[2].duplicate).toBe(true);
    expect(dry.points[1].duplicate).toBe(false);
    expect(dry.waterLevel).toBeNull();
  });

  it('el nivel del agua es L₁ con agua; el momento máximo va a H + L₃ + z′ desde el coronamiento', () => {
    expect(g.waterLevel).toBe(1.5);
    expectNear(g.maxMoment.z, H + L3 + 1.65);
    expect(maxMomentDepthOf(H, L3, 1.65)).toBeCloseTo(H + L3 + 1.65, 12);
  });

  it('la presión extrema y la caja vertical cubren los seis puntos y el momento máximo', () => {
    expect(g.pressure.min).toBe(-95.3);
    expect(g.pressure.max).toBe(330.8);
    expect(g.zMax).toBeGreaterThanOrEqual(H + D);
    expect(g.scale.fits).toBe(true);
    expect([50, 100, 200, 250, 500]).toContain(g.scale.denominator);
  });
});

describe('sheetPileGeometry contra el informe real (WASM)', () => {
  const cases: [string, string][] = [
    ['das_tablestaca', 'Das (agua a 2,00 m)'],
    ['sintetico_s3_tablestaca', 'S3 con agua (1,50 m)'],
    ['sintetico_s3_seco', 'S3 sin agua'],
  ];

  for (const [name, title] of cases) {
    it.skipIf(!hasWasm)(`${title}: seis puntos, L₃, L₄, L₅, ficha y M_máx coinciden con el informe`, async () => {
      const report = await reportOf(name);
      const input = figureInput(name, report);
      const sp = report.sheet_pile;
      const g = sheetPileGeometry(input, 560);

      // Los seis puntos son los del informe, tal cual.
      g.points.forEach((pt, i) => {
        expectNear(pt.z, sp.diagram[i][0]);
        expectNear(pt.p, sp.diagram[i][1]);
      });

      // L₃, L₄ y L₅ como diferencias de profundidad entre puntos (incremento 0: D = D adoptada).
      expectNear(g.l3.value, sp.l3);
      expectNear(g.l4.value, sp.l4);
      expectNear(g.l5.value, sp.l5);
      expectNear(g.embedment.value, sp.embedment_adopted);
      expectNear(g.toe, sp.total_length);
      expectNear(g.toe, input.retainedHeight + sp.embedment_adopted);

      // La marca de M_máx va en su profundidad del informe, y esa profundidad es H + L₃ + z′.
      expectNear(g.maxMoment.z, sp.max_moment_depth);
      expectNear(g.maxMoment.z, maxMomentDepthOf(input.retainedHeight, sp.l3, sp.z_prime));
      expectNear(g.maxMoment.value, sp.max_moment);

      expect(g.waterLevel).toBe(input.waterDepth);
      expect(g.scale.fits).toBe(true);
    });
  }

  it.skipIf(!hasWasm)('S3 sin agua: L₁ = H y el nivel del agua no se dibuja', async () => {
    const report = await reportOf('sintetico_s3_seco');
    const input = figureInput('sintetico_s3_seco', report);
    expect(input.waterDepth).toBeNull();
    expectNear(report.sheet_pile.l1, input.retainedHeight);
    expect(sheetPileGeometry(input, 560).waterLevel).toBeNull();
  });
});

describe('spreadRows: columna de rótulos sin pisarse (MB-E29.2)', () => {
  it('lo que ya está separado no se mueve', () => {
    expect(spreadRows([10, 40, 90], 20)).toEqual([10, 40, 90]);
  });
  it('el rótulo demasiado cerca del de arriba baja lo justo, y los siguientes con él', () => {
    expect(spreadRows([10, 14, 20, 100], 20)).toEqual([10, 30, 50, 100]);
  });
  it('conserva el orden de entrada aunque lleguen desordenados', () => {
    expect(spreadRows([50, 10, 14], 20)).toEqual([50, 10, 30]);
  });
  it('dos consecutivos, en cualquier lista, quedan a `gap` o más', () => {
    const wanted = [3, 5, 5, 9, 40, 41, 41.5, 200, 201];
    const rows = [...spreadRows(wanted, 20)].sort((a, b) => a - b);
    for (let i = 1; i < rows.length; i += 1) expect((rows[i] as number) - (rows[i - 1] as number)).toBeGreaterThanOrEqual(20);
    expect(spreadRows([], 20)).toEqual([]);
  });
});
