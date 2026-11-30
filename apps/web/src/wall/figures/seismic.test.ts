import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { roundMantissa } from './draw';
import { boxesOverlap, type Box } from './retaining';
import { chartMap, placeChartLabels, seismicChart, type SeismicChartInput, type SeismicRowInput } from './seismic';

// Pruebas del gráfico ΔP_AE frente a k_h. Los barridos de referencia salen del WASM real (apps/web/scripts/build-wasm.sh)
// y de los documentos de crates/ogs-wall/tests/data; sin el WASM generado, esas pruebas se omiten.

const WASM_JS = import.meta.glob('../../wasm/ogs_wall_wasm.js') as Record<string, () => Promise<unknown>>;
const WASM_BYTES = fileURLToPath(new URL('../../wasm/ogs_wall_wasm_bg.wasm', import.meta.url));
const hasWasm = Object.keys(WASM_JS).length > 0 && existsSync(WASM_BYTES);
const DATA = new URL('../../../../../crates/ogs-wall/tests/data/', import.meta.url);

interface SeismicReportFragment {
  seismic?: {
    static_thrust: number;
    kh_limit: number;
    rows: {
      kh: number;
      delta_pae: number | null;
      delta_pae_horizontal: number | null;
      delta_pae_seed_whitman: number;
      status: 'ok' | 'no_solution';
    }[];
  };
}

interface WasmModule {
  initSync(input: { module: BufferSource }): unknown;
  wall_design_json(input: string): string;
}

async function reportOf(name: string): Promise<SeismicReportFragment> {
  const load = WASM_JS['../../wasm/ogs_wall_wasm.js'];
  const mod = (await load()) as WasmModule;
  mod.initSync({ module: readFileSync(WASM_BYTES) });
  return JSON.parse(mod.wall_design_json(readFileSync(new URL(`${name}.ogw.json`, DATA), 'utf8'))) as SeismicReportFragment;
}

function inputOf(report: SeismicReportFragment): SeismicChartInput {
  if (!report.seismic) throw new Error('el informe no trae barrido sísmico');
  return {
    khLimit: report.seismic.kh_limit,
    rows: report.seismic.rows.map(
      (r): SeismicRowInput => ({
        kh: r.kh,
        status: r.status,
        deltaPae: r.delta_pae,
        deltaPaeHorizontal: r.delta_pae_horizontal,
        deltaPaeSeedWhitman: r.delta_pae_seed_whitman,
      }),
    ),
  };
}

const SYNTHETIC: SeismicChartInput = {
  khLimit: 0.62,
  rows: [
    { kh: 0, status: 'ok', deltaPae: -2.03, deltaPaeHorizontal: -1.87, deltaPaeSeedWhitman: 0 },
    { kh: 0.3, status: 'ok', deltaPae: 40.5, deltaPaeHorizontal: 37.1, deltaPaeSeedWhitman: 23.9 },
    { kh: 0.6, status: 'ok', deltaPae: 172.8, deltaPaeHorizontal: 159.5, deltaPaeSeedWhitman: 71.9 },
    { kh: 0.65, status: 'no_solution', deltaPae: null, deltaPaeHorizontal: null, deltaPaeSeedWhitman: 77.9 },
    { kh: 0.7, status: 'no_solution', deltaPae: null, deltaPaeHorizontal: null, deltaPaeSeedWhitman: 83.8 },
  ],
};

describe('seismicChart (fórmulas, sin WASM)', () => {
  const g = seismicChart(SYNTHETIC);

  it('las filas sin solución no generan puntos en ninguna serie', () => {
    for (const s of g.series) {
      expect(s.points.every((p) => p.x < 0.65)).toBe(true);
    }
    expect(g.series[0].points).toHaveLength(3);
    expect(g.series[1].points).toHaveLength(3);
    expect(g.series[2].points).toHaveLength(3);
  });

  it('los k_h sin solución se marcan en el eje y el límite es la recta k_h,lím', () => {
    expect(g.noSolution).toEqual([0.65, 0.7]);
    expect(g.limit).toBe(0.62);
  });

  it('la escala de los ejes contiene todos los puntos con solución', () => {
    for (const s of g.series) {
      for (const p of s.points) {
        expect(p.x).toBeGreaterThanOrEqual(g.x.domain[0]);
        expect(p.x).toBeLessThanOrEqual(g.x.domain[1]);
        expect(p.y).toBeGreaterThanOrEqual(g.y.domain[0]);
        expect(p.y).toBeLessThanOrEqual(g.y.domain[1]);
      }
    }
    expect(g.y.domain[0]).toBeLessThanOrEqual(-2.03);
    expect(g.y.domain[1]).toBeGreaterThanOrEqual(172.8);
  });

  it('el eje de k_h llega hasta las filas sin solución (0,70)', () => {
    expect(g.x.domain[1]).toBeGreaterThanOrEqual(0.7);
  });

  it('los ticks son redondos: paso 1, 2 o 5 × 10ⁿ y todos los ticks son múltiplos del paso', () => {
    for (const axis of [g.x, g.y]) {
      expect([1, 2, 5]).toContain(roundMantissa(axis.step));
      for (const t of axis.ticks) {
        const k = t / axis.step;
        expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
      }
      expect(axis.ticks[0]).toBe(axis.domain[0]);
      expect(axis.ticks[axis.ticks.length - 1]).toBe(axis.domain[1]);
    }
  });

  it('el eje de ΔP incluye el cero aunque todos los puntos sean positivos o negativos', () => {
    const pos = seismicChart({ khLimit: 0.5, rows: [{ kh: 0.1, status: 'ok', deltaPae: 5, deltaPaeHorizontal: 4, deltaPaeSeedWhitman: 2 }] });
    expect(pos.y.domain[0]).toBeLessThanOrEqual(0);
    expect(pos.zero).toBe(0);
  });
});

describe('seismicChart contra el barrido real (WASM)', () => {
  it.skipIf(!hasWasm)('S2: 15 filas, 13 con solución; las dos sin solución no generan puntos', async () => {
    const input = inputOf(await reportOf('sintetico_s2_muro'));
    const g = seismicChart(input);
    expect(input.rows).toHaveLength(15);
    expect(g.series[0].points).toHaveLength(13);
    expect(g.series[1].points).toHaveLength(13);
    expect(g.series[2].points).toHaveLength(13);
    expect(g.noSolution).toEqual([0.65, 0.7]);
    expect(g.limit).toBeCloseTo(0.6407830910003054, 12);
  });

  it.skipIf(!hasWasm)('S2: la escala contiene la mayor ΔP con solución (k_h = 0,60)', async () => {
    const input = inputOf(await reportOf('sintetico_s2_muro'));
    const g = seismicChart(input);
    const top = Math.max(...g.series[0].points.map((p) => p.y));
    expect(top).toBeCloseTo(172.84545, 3);
    expect(g.y.domain[1]).toBeGreaterThanOrEqual(top);
  });

  it.skipIf(!hasWasm)('Kramer 11.1: el punto de k_h = 0,15 es ΔP_AE 16,99 y su horizontal 16,25; SW 24,28', async () => {
    const g = seismicChart(inputOf(await reportOf('kramer_ejemplo_11_1')));
    const mo = g.series[0].points.find((p) => p.x === 0.15);
    const horiz = g.series[1].points.find((p) => p.x === 0.15);
    const sw = g.series[2].points.find((p) => p.x === 0.15);
    expect(mo?.y).toBeCloseTo(16.9914306072165, 9);
    expect(horiz?.y).toBeCloseTo(16.248985900297026, 9);
    expect(sw?.y).toBeCloseTo(24.27975, 9);
    expect(g.noSolution).toEqual([]);
  });
});

describe.skipIf(!hasWasm)('rótulos del gráfico contra el barrido real (WASM, MB-WE)', () => {
  // Trazado de SeismicChart: 78 a 612 px; franjas del límite (arriba) y de las filas sin solución (abajo).
  const LEFT = 78;
  const RIGHT = 612;
  const BANDS = { plotRightPx: RIGHT, limitBaselineY: 40, noSolutionBaselineY: 292, fontPx: 11 };
  const inside = (b: Box) => b.x0 >= LEFT - 1e-9 && b.x1 <= RIGHT + 1e-9;

  it('S2 (kv 0,05, k_h,lím 0,6408, eje hasta 0,70): el rótulo del límite va a la izquierda de la recta y cabe en el trazado', async () => {
    const g = seismicChart(inputOf(await reportOf('sintetico_s2_muro')));
    expect(g.limit).toBeCloseTo(0.6408, 4);
    expect(g.x.domain[1]).toBeCloseTo(0.7, 9);
    const x = chartMap(g.x, LEFT, RIGHT);
    const labels = placeChartLabels(g, x, BANDS);
    expect(labels.limit.anchor).toBe('end');
    expect(labels.limit.box.x1).toBeLessThanOrEqual(x(g.limit));
    expect(inside(labels.limit.box)).toBe(true);
    // Los dos rótulos de S2 (límite y filas sin solución) no se solapan.
    expect(labels.noSolution).not.toBeNull();
    expect(boxesOverlap(labels.limit.box, labels.noSolution!.box)).toBe(false);
  });

  it('Kramer 11.1: el rótulo del límite cabe en el trazado y no solapa', async () => {
    const g = seismicChart(inputOf(await reportOf('kramer_ejemplo_11_1')));
    const x = chartMap(g.x, LEFT, RIGHT);
    const labels = placeChartLabels(g, x, BANDS);
    expect(inside(labels.limit.box)).toBe(true);
    expect(labels.noSolution).toBeNull();
  });
});

