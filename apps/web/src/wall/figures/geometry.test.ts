import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BAR_LENGTHS_M,
  BAR_MAX_SHARE,
  formatDecimal,
  linearMap,
  pressureDiagram,
  pxPerMeterAt,
  SCALE_DENOMINATORS,
  scaleFor,
  section,
  type PressureDiagramInput,
  type SectionInput,
} from './geometry';

// Pruebas de la geometría pura de las figuras. El informe de referencia sale del WASM real (crates/ogs-wall-wasm) cuando
// el módulo está generado (apps/web/scripts/build-wasm.sh); sin él, esas pruebas se omiten y quedan las de fórmulas.

const EXAMPLES = new URL('../examples/', import.meta.url);
const WASM_JS = import.meta.glob('../../wasm/ogs_wall_wasm.js') as Record<string, () => Promise<unknown>>;
const WASM_BYTES = fileURLToPath(new URL('../../wasm/ogs_wall_wasm_bg.wasm', import.meta.url));
const hasWasm = Object.keys(WASM_JS).length > 0 && existsSync(WASM_BYTES);

/** Lo que las pruebas leen del informe (sin importar los tipos del informe). */
interface ReportFragment {
  pressure: { pe: number; ps: number; breaks: [number, number] };
  loads: { th: [number, number]; reaction: number };
  design: {
    margin: number;
    crossing_length: [number, number];
    unbonded_length: [number, number];
    bond_length: [number, number];
    embedment_adopted: number;
    embedment_min: number;
  };
  assumptions: { id: string; value: number | string }[];
}

interface WasmModule {
  initSync(input: { module: BufferSource }): unknown;
  wall_design_json(input: string): string;
}

/** Documento FHWA (copia del ejemplo público de la web) y su informe real. */
const fhwaDoc = JSON.parse(readFileSync(new URL('fhwa_ejemplo_1.ogw.json', EXAMPLES), 'utf8')) as {
  wall: { height: number; shaft_diameter: number };
  ground: { retained: { friction_angle: number } };
  anchors: { rows: { depth: number }[]; inclination: number };
};

async function fhwaReport(): Promise<ReportFragment> {
  const load = WASM_JS['../../wasm/ogs_wall_wasm.js'];
  const mod = (await load()) as WasmModule;
  mod.initSync({ module: readFileSync(WASM_BYTES) });
  const text = readFileSync(new URL('fhwa_ejemplo_1.ogw.json', EXAMPLES), 'utf8');
  return JSON.parse(mod.wall_design_json(text)) as ReportFragment;
}

/** Tolerancia 1e-9 absoluta para magnitudes de orden 1, relativa para las grandes. */
function expectNear(actual: number, expected: number, tolerance = 1e-9): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance * Math.max(1, Math.abs(expected)));
}

/** Distancia de un punto a la recta que pasa por `from` con dirección `(dx, dz)`. */
function distanceToLine(point: { x: number; z: number }, from: { x: number; z: number }, dx: number, dz: number): number {
  const norm = Math.hypot(dx, dz);
  return Math.abs((point.x - from.x) * dz - (point.z - from.z) * dx) / norm;
}

const FHWA_ALPHA = 45 + 33 / 2; // MB-10: α = 45° + φ′₁/2, con φ′₁ = 33°.

function fhwaSectionInput(report: ReportFragment): SectionInput {
  return {
    h: fhwaDoc.wall.height,
    embedment: report.design.embedment_adopted,
    rows: fhwaDoc.anchors.rows.map((row, i) => ({
      depth: row.depth,
      inclination: fhwaDoc.anchors.inclination,
      unbonded: report.design.unbonded_length[i],
      bond: report.design.bond_length[i],
    })),
    criticalAngle: FHWA_ALPHA,
    margin: report.design.margin,
    shaftDiameter: fhwaDoc.wall.shaft_diameter,
  };
}

function fhwaPressureInput(report: ReportFragment): PressureDiagramInput {
  const z1 = fhwaDoc.anchors.rows[0].depth;
  const z2 = fhwaDoc.anchors.rows[1].depth;
  return {
    h: fhwaDoc.wall.height,
    z1,
    z2,
    za: report.pressure.breaks[0],
    zb: report.pressure.breaks[1],
    pe: report.pressure.pe,
    ps: report.pressure.ps,
    th: report.loads.th,
    reaction: report.loads.reaction,
  };
}

// Caso sintético de forma sencilla para las fórmulas, sin WASM.
const SIMPLE: SectionInput = {
  h: 8,
  embedment: 2.5,
  rows: [
    { depth: 1.8, inclination: 15, unbonded: 6.4, bond: 4.5 },
    { depth: 5, inclination: 15, unbonded: 3.5, bond: 4.5 },
  ],
  criticalAngle: 60,
  margin: 1.5,
  shaftDiameter: 0.5,
};

describe('pressureDiagram (fórmulas, sin WASM)', () => {
  const input: PressureDiagramInput = {
    h: 10,
    z1: 2.5,
    z2: 6.25,
    za: (2 * 2.5) / 3,
    zb: 10 - (2 * 3.75) / 3,
    pe: 43.6,
    ps: 3.2,
    th: [168, 172],
    reaction: 37,
  };
  const g = pressureDiagram(input);

  it('el trapecio del suelo tiene la meseta de p_e entre z_a y z_b, y cae a cero en el fondo', () => {
    expect(g.soil).toEqual([
      { p: 0, z: 0 },
      { p: 43.6, z: input.za },
      { p: 43.6, z: input.zb },
      { p: 0, z: 10 },
    ]);
  });

  it('el diagrama total es el trapecio más la sobrecarga, con los cuatro puntos de MB-4', () => {
    expect(g.total.map((pt) => pt.z)).toEqual([0, input.za, input.zb, 10]);
    expect(g.total.map((pt) => pt.p)).toEqual([3.2, expect.any(Number), expect.any(Number), 3.2]);
    expectNear(g.total[1].p, 46.8);
    expectNear(g.total[2].p, 46.8);
    expect(g.surcharge.map((pt) => pt.p)).toEqual([0, 3.2, 3.2, 0]);
  });

  it('las cotas son 2H₁/3 y 2H₃/3', () => {
    expectNear(g.topRamp.value, (2 * 2.5) / 3);
    expectNear(g.bottomRamp.value, (2 * 3.75) / 3);
    expect(g.bottomRamp.z1).toBe(10);
  });

  it('las cargas van a z₁, z₂ y al fondo, con sus magnitudes', () => {
    expect(g.loads).toEqual([
      { symbol: 'T_H1', z: 2.5, value: 168 },
      { symbol: 'T_H2', z: 6.25, value: 172 },
      { symbol: 'R', z: 10, value: 37 },
    ]);
  });

  it('el área del diagrama es P_ap + p_s·H (la suma de cargas, con los números de la fórmula)', () => {
    const pAp = 43.6 * (10 - 2.5 / 3 - 3.75 / 3);
    expectNear(g.area, pAp + 3.2 * 10, 1e-12);
  });
});

describe('section (fórmulas, sin WASM)', () => {
  const g = section(SIMPLE);
  const alpha = (SIMPLE.criticalAngle * Math.PI) / 180;

  it('el muro ocupa de 0 a H + D, entre −b y 0', () => {
    expect(g.wall).toEqual({ x0: -0.5, x1: 0, z0: 0, z1: 10.5 });
  });

  it('el plano crítico pasa por (0, H) con pendiente −tan α en coordenadas de profundidad', () => {
    expect(g.criticalPlane.from).toEqual({ x: 0, z: 8 });
    const { from, to } = g.criticalPlane;
    expectNear((to.z - from.z) / (to.x - from.x), -Math.tan(alpha));
    expect(to.z).toBe(0);
  });

  it('el cruce de cada fila está sobre el plano y a L_cr de la cara (MB-11)', () => {
    for (const anchor of g.anchors) {
      const lcr = ((8 - anchor.depth) * Math.cos(alpha)) / Math.sin(alpha + (anchor.inclination * Math.PI) / 180);
      expectNear(anchor.crossingLength, lcr);
      expectNear(anchor.crossing.z, 8 - anchor.crossing.x * Math.tan(alpha));
      expectNear(Math.hypot(anchor.crossing.x, anchor.crossing.z - anchor.depth), lcr);
    }
  });

  it('la paralela está a margin del plano, normal a él (distancia punto-recta)', () => {
    const { parallel, criticalPlane } = g;
    const dx = Math.cos(alpha);
    const dz = -Math.sin(alpha);
    expectNear(distanceToLine(parallel.from, criticalPlane.from, dx, dz), SIMPLE.margin);
    expectNear(distanceToLine(parallel.to, criticalPlane.from, dx, dz), SIMPLE.margin);
  });

  it('la punta de cada bulbo está a (L_f + L_b) a lo largo del anclaje', () => {
    const [a1, a2] = g.anchors;
    const theta = (15 * Math.PI) / 180;
    expectNear(a1.tip.x, (6.4 + 4.5) * Math.cos(theta));
    expectNear(a1.tip.z, 1.8 + (6.4 + 4.5) * Math.sin(theta));
    expectNear(a2.freeEnd.x, 3.5 * Math.cos(theta));
    expectNear(a2.freeEnd.z, 5 + 3.5 * Math.sin(theta));
  });

  it('la caja contiene el muro, el fondo, los anclajes, el plano y la paralela', () => {
    const { box } = g;
    const points = [
      ...g.anchors.flatMap((a) => [a.origin, a.freeEnd, a.tip, a.crossing]),
      g.criticalPlane.to,
      g.parallel.from,
      g.parallel.to,
      { x: g.wall.x0, z: g.wall.z1 },
      g.floor.from,
    ];
    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(box.x0 - 1e-12);
      expect(p.x).toBeLessThanOrEqual(box.x1 + 1e-12);
      expect(p.z).toBeGreaterThanOrEqual(box.z0 - 1e-12);
      expect(p.z).toBeLessThanOrEqual(box.z1 + 1e-12);
    }
  });

  it.skipIf(!hasWasm)('FHWA, con el informe real: cruce, bulbo y plano según el informe', async () => {
    const report = await fhwaReport();
    const fhwa = section(fhwaSectionInput(report));
    fhwa.anchors.forEach((anchor, i) => {
      expectNear(anchor.crossingLength, report.design.crossing_length[i]);
      expect(anchor.crossingLength).toBeGreaterThan(0);
    });
    const [row1] = fhwa.anchors;
    const theta = (fhwaDoc.anchors.inclination * Math.PI) / 180;
    const lSum = report.design.unbonded_length[0] + report.design.bond_length[0];
    expectNear(row1.tip.x, lSum * Math.cos(theta));
    expectNear(row1.tip.z, fhwaDoc.anchors.rows[0].depth + lSum * Math.sin(theta));
    expectNear(fhwa.criticalPlane.from.z, fhwaDoc.wall.height);
    const alpha = (FHWA_ALPHA * Math.PI) / 180;
    expectNear(
      (fhwa.criticalPlane.to.z - fhwa.criticalPlane.from.z) / (fhwa.criticalPlane.to.x - fhwa.criticalPlane.from.x),
      -Math.tan(alpha),
    );
    expectNear(distanceToLine(fhwa.parallel.from, fhwa.criticalPlane.from, Math.cos(alpha), -Math.sin(alpha)), report.design.margin);
    // El ejemplo cabe en 720 × 560 px a 1:200 (la escala más detallada que cabe).
    const choice = scaleFor(fhwa.box.x1 - fhwa.box.x0, fhwa.box.z1 - fhwa.box.z0, 720, 560);
    expect(choice.denominator).toBe(200);
    expect(choice.fits).toBe(true);
    expect(choice.bar.px).toBeLessThanOrEqual(BAR_MAX_SHARE * choice.widthPx);
  });

  it.skipIf(!hasWasm)('FHWA, con el informe real: diagrama y cargas', async () => {
    const report = await fhwaReport();
    const input = fhwaPressureInput(report);
    const diagram = pressureDiagram(input);
    expectNear(diagram.area, report.loads.th[0] + report.loads.th[1] + report.loads.reaction);
    expectNear(input.za, (2 * fhwaDoc.anchors.rows[0].depth) / 3);
    expectNear(input.zb, fhwaDoc.wall.height - (2 * (fhwaDoc.wall.height - fhwaDoc.anchors.rows[1].depth)) / 3);
    expectNear(diagram.total[1].p, report.pressure.pe + report.pressure.ps);
    expect(diagram.loads.map((load) => load.value)).toEqual([report.loads.th[0], report.loads.th[1], report.loads.reaction]);
  });
});

describe('scaleFor', () => {
  it('FHWA: la mayor escala normalizada que cabe en 720 × 560 px, y la barra es redonda', () => {
    const g = section(SIMPLE);
    const choice = scaleFor(g.box.x1 - g.box.x0, g.box.z1 - g.box.z0, 720, 560);
    expect(choice.fits).toBe(true);
    expect(choice.widthPx).toBeLessThanOrEqual(720);
    expect(choice.heightPx).toBeLessThanOrEqual(560);
    // Ninguna escala más detallada que la elegida cabe.
    for (const denominator of SCALE_DENOMINATORS.filter((n) => n < choice.denominator)) {
      expect((g.box.x1 - g.box.x0) * pxPerMeterAt(denominator)).toBeGreaterThan(720);
    }
    expect(BAR_LENGTHS_M).toContain(choice.bar.meters);
    expectNear(choice.bar.px, choice.bar.meters * choice.pxPerMeter);
  });

  it('a 96 px por pulgada, 1:200 da 18,897 px por metro real', () => {
    expectNear(pxPerMeterAt(200), 96 / (0.0254 * 200));
  });

  it('una caja pequeña cabe en 1:50', () => {
    expect(scaleFor(2, 1, 720, 560).denominator).toBe(50);
  });

  it('una caja que no cabe ni en 1:500 se dice con fits = false', () => {
    const choice = scaleFor(500, 500, 720, 560);
    expect(choice.denominator).toBe(500);
    expect(choice.fits).toBe(false);
  });

  it('rechaza medidas no positivas', () => {
    expect(() => scaleFor(0, 1, 100, 100)).toThrow(RangeError);
    expect(() => scaleFor(1, Number.NaN, 100, 100)).toThrow(RangeError);
  });
});

describe('utilidades de presentación', () => {
  it('formatDecimal usa coma decimal y «—» para los no finitos', () => {
    expect(formatDecimal(43.5684, 1)).toBe('43,6');
    expect(formatDecimal(Number.POSITIVE_INFINITY, 2)).toBe('—');
  });

  it('linearMap lleva los extremos del dominio a los del rango', () => {
    const f = linearMap([0, 10], [100, 0]);
    expect(f(0)).toBe(100);
    expect(f(10)).toBe(0);
    expect(f(5)).toBe(50);
  });
});
