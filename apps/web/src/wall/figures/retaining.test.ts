import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  baseWidth,
  momentOfWeights,
  retainingGeometry,
  totalHeight,
  weightArms,
  type RetainingFigureInput,
  type WeightPart,
} from './retaining';

// Pruebas de la geometría pura del muro en voladizo. Los informes de referencia salen del WASM real
// (apps/web/scripts/build-wasm.sh) y los documentos de crates/ogs-wall/tests/data; sin el WASM generado, esas pruebas
// se omiten y quedan las de fórmulas.

const WASM_JS = import.meta.glob('../../wasm/ogs_wall_wasm.js') as Record<string, () => Promise<unknown>>;
const WASM_BYTES = fileURLToPath(new URL('../../wasm/ogs_wall_wasm_bg.wasm', import.meta.url));
const hasWasm = Object.keys(WASM_JS).length > 0 && existsSync(WASM_BYTES);
const DATA = new URL('../../../../../crates/ogs-wall/tests/data/', import.meta.url);

/** Lo que estas pruebas leen del informe 0.2 (sin importar los tipos del informe). */
interface RetainingReportFragment {
  stability: {
    geometry: { b: number; h: number; passive_depth: number };
    weights: { part: WeightPart; weight: number; arm: number; moment: number }[];
    total_weight: number;
    resisting_moment_of_weights: number;
    default_case: string;
    cases: {
      id: string;
      active_h: number;
      active_v: number;
      surcharge_h: number;
      surcharge_v: number;
      passive_h: number;
      passive_v: number;
      normal: number;
    }[];
  };
}

interface WasmModule {
  initSync(input: { module: BufferSource }): unknown;
  wall_design_json(input: string): string;
}

/** Tolerancia 1e-9 absoluta para magnitudes de orden 1, relativa para las grandes. */
function expectNear(actual: number, expected: number, tolerance = 1e-9): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance * Math.max(1, Math.abs(expected)));
}

interface Doc {
  wall: {
    unit_weight: number;
    stem: { height: number; thickness: number };
    base: { thickness: number; toe: number; heel: number };
    key?: { depth: number; width: number; offset: number };
  };
  ground: { front_cover: number; surcharge?: number; backfill: { friction_angle: number } };
}

function readDoc(name: string): Doc {
  return JSON.parse(readFileSync(new URL(`${name}.ogw.json`, DATA), 'utf8')) as Doc;
}

async function reportOf(name: string): Promise<RetainingReportFragment> {
  const load = WASM_JS['../../wasm/ogs_wall_wasm.js'];
  const mod = (await load()) as WasmModule;
  mod.initSync({ module: readFileSync(WASM_BYTES) });
  return JSON.parse(mod.wall_design_json(readFileSync(new URL(`${name}.ogw.json`, DATA), 'utf8'))) as RetainingReportFragment;
}

/** Entrada de la figura a partir del documento y su informe (el caso por omisión define las fuerzas). */
function figureInput(doc: Doc, report: RetainingReportFragment): RetainingFigureInput {
  const caseRow = report.stability.cases.find((c) => c.id === report.stability.default_case);
  if (!caseRow) throw new Error('el informe no trae el caso por omisión');
  return {
    stemHeight: doc.wall.stem.height,
    stemThickness: doc.wall.stem.thickness,
    baseThickness: doc.wall.base.thickness,
    toe: doc.wall.base.toe,
    heel: doc.wall.base.heel,
    key: doc.wall.key ? { depth: doc.wall.key.depth, width: doc.wall.key.width, offset: doc.wall.key.offset } : null,
    frontCover: doc.ground.front_cover,
    passiveDepth: report.stability.geometry.passive_depth,
    surcharge: doc.ground.surcharge ?? 0,
    weights: report.stability.weights.map((w) => ({ part: w.part, weight: w.weight })),
    forces: {
      activeH: caseRow.active_h,
      activeV: caseRow.active_v,
      surchargeH: caseRow.surcharge_h,
      surchargeV: caseRow.surcharge_v,
      passiveH: caseRow.passive_h,
      passiveV: caseRow.passive_v,
      normal: caseRow.normal,
    },
  };
}

// Caso sintético de forma sencilla para las fórmulas, sin WASM (S2 con los números de su documento).
const S2_SIMPLE: RetainingFigureInput = {
  stemHeight: 3.6,
  stemThickness: 0.4,
  baseThickness: 0.5,
  toe: 0.8,
  heel: 1.6,
  key: { depth: 0.4, width: 0.4, offset: 0.8 },
  frontCover: 0.5,
  passiveDepth: 0.9,
  surcharge: 0,
  weights: [
    { part: 'stem', weight: 34.56 },
    { part: 'base', weight: 33.6 },
    { part: 'key', weight: 3.84 },
    { part: 'soil_over_heel', weight: 109.44 },
  ],
  forces: { activeH: 37.468, activeV: 15.6476, surchargeH: 0, surchargeV: 0, passiveH: 104.3852, passiveV: 42.5321, normal: 154.5555 },
};

describe('retainingGeometry (fórmulas, sin WASM)', () => {
  it('B = puntera + t + talón y H = h_v + e (P2.3)', () => {
    expectNear(baseWidth(S2_SIMPLE), 2.8);
    expectNear(totalHeight(S2_SIMPLE), 4.1);
  });

  it('brazos de MV-1 desde O: vástago toe + t/2, losa B/2, llave offset + w/2, suelo toe + t + heel/2', () => {
    const arms = weightArms(S2_SIMPLE);
    expect(arms.map((a) => a.part)).toEqual(['stem', 'base', 'key', 'soil_over_heel']);
    expectNear(arms[0].arm, 0.8 + 0.2);
    expectNear(arms[1].arm, 2.8 / 2);
    expectNear(arms[2].arm, 0.8 + 0.2);
    expectNear(arms[3].arm, 0.8 + 0.4 + 0.8);
  });

  it('los momentos de los pesos son Σ W·brazo (kN·m/m)', () => {
    expectNear(momentOfWeights(S2_SIMPLE), 34.56 * 1.0 + 33.6 * 1.4 + 3.84 * 1.0 + 109.44 * 2.0, 1e-12);
  });

  it('sin llave no sale la parte «llave» y su peso no cuenta', () => {
    const noKey: RetainingFigureInput = { ...S2_SIMPLE, key: null, passiveDepth: 0.5, weights: S2_SIMPLE.weights.slice(0, 2).concat(S2_SIMPLE.weights.slice(3)) };
    expect(weightArms(noKey).map((a) => a.part)).toEqual(['stem', 'base', 'soil_over_heel']);
    const g = retainingGeometry(noKey, 720, 560);
    expect(g.key).toBeNull();
  });

  it('una llave sin peso de llave es un error de entrada', () => {
    const bad: RetainingFigureInput = { ...S2_SIMPLE, weights: S2_SIMPLE.weights.slice(0, 2) };
    expect(() => weightArms({ ...bad, key: null, weights: [{ part: 'key', weight: 1 }] })).toThrow(RangeError);
  });

  it('el pasivo baja hasta el fondo de la llave y su resultante está a D_p/3 de él', () => {
    const g = retainingGeometry(S2_SIMPLE, 720, 560);
    expect(g.passive).not.toBeNull();
    expectNear(g.passive!.top, 0.5);
    expectNear(g.passive!.bottom, 0.5 - 0.9);
    expectNear(g.passive!.y, 0.5 - 0.9 + 0.3);
    expectNear(g.passive!.x, 0.8);
  });

  it('sin pasivo (D_p = 0) no hay flecha de pasivo', () => {
    const g = retainingGeometry({ ...S2_SIMPLE, passiveDepth: 0 }, 720, 560);
    expect(g.hasPassive).toBe(false);
    expect(g.passive).toBeNull();
  });

  it('el plano del talón va de (B, 0) a (B, H), y las fuerzas de P_A y P_q salen en H/3 y H/2', () => {
    const g = retainingGeometry(S2_SIMPLE, 720, 560);
    expectNear(g.plane.from.x, 2.8);
    expect(g.plane.from.y).toBe(0);
    expectNear(g.plane.to.x, 2.8);
    expectNear(g.plane.to.y, 4.1);
    expectNear(g.activeAt.y, 4.1 / 3);
    expectNear(g.surchargeAt.y, 4.1 / 2);
    expectNear(g.activeAt.x, 2.8);
  });

  it('la figura cabe en la caja y la escala es una normalizada que cabe en el área', () => {
    const g = retainingGeometry(S2_SIMPLE, 720, 560);
    expect([50, 100, 200, 250, 500]).toContain(g.scale.denominator);
    expect(g.scale.fits).toBe(true);
    expect(g.widthPx).toBeLessThanOrEqual(720);
    expect(g.heightPx).toBeLessThanOrEqual(560);
    for (const soil of g.soils) {
      expect(soil.x0).toBeGreaterThanOrEqual(g.box.x0 - 1e-12);
      expect(soil.x1).toBeLessThanOrEqual(g.box.x1 + 1e-12);
      expect(soil.y0).toBeGreaterThanOrEqual(g.box.y0 - 1e-12);
      expect(soil.y1).toBeLessThanOrEqual(g.box.y1 + 1e-12);
    }
  });

  it('el recubrimiento de la puntera solo se dibuja si supera el espesor de la losa', () => {
    const bare = retainingGeometry({ ...S2_SIMPLE, frontCover: 0.5 }, 720, 560); // fc = e: sin cubierta sobre la losa
    const covered = retainingGeometry({ ...S2_SIMPLE, frontCover: 0.9 }, 720, 560);
    expect(bare.soils.length).toBe(4);
    expect(covered.soils.length).toBe(5);
  });

  it('la sobrecarga pone cinco flechas sobre el relleno y sin sobrecarga no pone ninguna', () => {
    expect(retainingGeometry(S2_SIMPLE, 720, 560).surchargeArrows).toEqual([]);
    const loaded = retainingGeometry({ ...S2_SIMPLE, surcharge: 10 }, 720, 560);
    expect(loaded.surchargeArrows).toHaveLength(5);
    for (const x of loaded.surchargeArrows) expect(x).toBeGreaterThan(2.8 - 1.6);
  });

  it('el ángulo de la fuerza activa es δ_a en Coulomb (P_Av = P_A sen δ, P_Ah = P_A cos δ)', () => {
    const delta = (22.6666666667 * Math.PI) / 180;
    const pa = 40;
    const g = retainingGeometry(
      { ...S2_SIMPLE, forces: { ...S2_SIMPLE.forces, activeH: pa * Math.cos(delta), activeV: pa * Math.sin(delta) } },
      720,
      560,
    );
    expectNear(g.activeAngle, delta, 1e-12);
  });
});

describe('retainingGeometry contra el informe real (WASM)', () => {
  const cases: [string, string][] = [
    ['sintetico_s2_muro', 'S2 (muro con llave y pasivo)'],
    ['craig_ejemplo_6_4', 'Craig 6.4 (sin llave, sobrecarga, sin pasivo)'],
  ];

  for (const [name, title] of cases) {
    it.skipIf(!hasWasm)(`${title}: B, H, D_p, brazos y sumas coinciden con el informe`, async () => {
      const doc = readDoc(name);
      const report = await reportOf(name);
      const input = figureInput(doc, report);
      const stab = report.stability;

      expectNear(baseWidth(input), stab.geometry.b);
      expectNear(totalHeight(input), stab.geometry.h);
      expectNear(input.passiveDepth, stab.geometry.passive_depth);

      const arms = weightArms(input);
      expect(arms.map((a) => a.part)).toEqual(stab.weights.map((w) => w.part));
      arms.forEach((a, i) => {
        expectNear(a.arm, stab.weights[i].arm);
        expectNear(a.weight, stab.weights[i].weight);
        expectNear(a.moment, stab.weights[i].moment);
      });

      expectNear(
        arms.reduce((s, a) => s + a.weight, 0),
        stab.total_weight,
      );
      expectNear(momentOfWeights(input), stab.resisting_moment_of_weights);

      const g = retainingGeometry(input, 720, 560);
      expect(g.scale.fits).toBe(true);
      expectNear(g.b, stab.geometry.b);
      expectNear(g.h, stab.geometry.h);
      expect(g.hasPassive).toBe(stab.geometry.passive_depth > 0);
    });
  }

  it.skipIf(!hasWasm)('S2: el pasivo baja a la arista inferior de la llave (to_key_bottom) y Craig no tiene pasivo', async () => {
    const s2 = figureInput(readDoc('sintetico_s2_muro'), await reportOf('sintetico_s2_muro'));
    const craig = figureInput(readDoc('craig_ejemplo_6_4'), await reportOf('craig_ejemplo_6_4'));
    const gs2 = retainingGeometry(s2, 720, 560);
    expectNear(gs2.passive!.bottom, -s2.key!.depth);
    expect(retainingGeometry(craig, 720, 560).passive).toBeNull();
  });

  it.skipIf(!hasWasm)('la sobrecarga de Craig pone sus flechas; S2 no tiene sobrecarga', async () => {
    const craig = figureInput(readDoc('craig_ejemplo_6_4'), await reportOf('craig_ejemplo_6_4'));
    expect(craig.surcharge).toBe(10);
    expect(retainingGeometry(craig, 720, 560).surchargeArrows).toHaveLength(5);
    const s2 = figureInput(readDoc('sintetico_s2_muro'), await reportOf('sintetico_s2_muro'));
    expect(retainingGeometry(s2, 720, 560).surchargeArrows).toEqual([]);
  });
});
