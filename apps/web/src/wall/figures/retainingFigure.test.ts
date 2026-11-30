import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  boxesOverlap,
  labelWidth,
  layoutLabels,
  retainingFigure,
  type PlacedLabel,
  type RetainingFigure,
  type RetainingFigureInput,
  type WeightPart,
} from './retaining';

// Rótulos de la figura del muro: ninguno se solapa con otro, todos caben en el dibujo y la escala es la mayor que cabe
// en maxWidthPx × maxHeightPx (720 × 640 por omisión). Los casos reales salen del WASM (si está generado).

const WASM_JS = import.meta.glob('../../wasm/ogs_wall_wasm.js') as Record<string, () => Promise<unknown>>;
const WASM_BYTES = fileURLToPath(new URL('../../wasm/ogs_wall_wasm_bg.wasm', import.meta.url));
const hasWasm = Object.keys(WASM_JS).length > 0 && existsSync(WASM_BYTES);
const DATA = new URL('../../../../../crates/ogs-wall/tests/data/', import.meta.url);

interface Report {
  stability: {
    geometry: { b: number; h: number; passive_depth: number };
    weights: { part: WeightPart; weight: number }[];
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
interface Doc {
  wall: {
    stem: { height: number; thickness: number };
    base: { thickness: number; toe: number; heel: number };
    key?: { depth: number; width: number; offset: number };
  };
  ground: { front_cover: number; surcharge?: number };
}
interface WasmModule {
  initSync(input: { module: BufferSource }): unknown;
  wall_design_json(input: string): string;
}

async function wasmInput(name: string): Promise<RetainingFigureInput> {
  const load = WASM_JS['../../wasm/ogs_wall_wasm.js'];
  const mod = (await load()) as WasmModule;
  mod.initSync({ module: readFileSync(WASM_BYTES) });
  const text = readFileSync(new URL(`${name}.ogw.json`, DATA), 'utf8');
  const report = JSON.parse(mod.wall_design_json(text)) as Report;
  const doc = JSON.parse(text) as Doc;
  const row = report.stability.cases.find((c) => c.id === report.stability.default_case);
  if (!row) throw new Error('sin caso por omisión');
  return {
    stemHeight: doc.wall.stem.height,
    stemThickness: doc.wall.stem.thickness,
    baseThickness: doc.wall.base.thickness,
    toe: doc.wall.base.toe,
    heel: doc.wall.base.heel,
    key: doc.wall.key ? { ...doc.wall.key } : null,
    frontCover: doc.ground.front_cover,
    passiveDepth: report.stability.geometry.passive_depth,
    surcharge: doc.ground.surcharge ?? 0,
    weights: report.stability.weights.map((w) => ({ part: w.part, weight: w.weight })),
    forces: {
      activeH: row.active_h,
      activeV: row.active_v,
      surchargeH: row.surcharge_h,
      surchargeV: row.surcharge_v,
      passiveH: row.passive_h,
      passiveV: row.passive_v,
      normal: row.normal,
    },
  };
}

const S2: RetainingFigureInput = {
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

/** S2 sin llave: la puntera pasiva llega hasta la base (to_key_bottom sin llave = recubrimiento). */
const S2_NO_KEY: RetainingFigureInput = {
  ...S2,
  key: null,
  passiveDepth: 0.5,
  weights: S2.weights.filter((w) => w.part !== 'key'),
};

function expectLabelsClean(labels: PlacedLabel[], width: number, height: number): void {
  for (let i = 0; i < labels.length; i += 1) {
    const a = labels[i];
    expect(a.box.x0, `${a.text} fuera por la izquierda`).toBeGreaterThanOrEqual(0);
    expect(a.box.y0, `${a.text} fuera por arriba`).toBeGreaterThanOrEqual(0);
    expect(a.box.x1, `${a.text} fuera por la derecha`).toBeLessThanOrEqual(width);
    expect(a.box.y1, `${a.text} fuera por abajo`).toBeLessThanOrEqual(height);
    for (let j = i + 1; j < labels.length; j += 1) {
      const b = labels[j];
      expect(boxesOverlap(a.box, b.box, 0), `«${a.text}» se solapa con «${b.text}»`).toBe(false);
    }
  }
}

describe('labelWidth: 0,6 · tamaño de fuente por carácter del texto que se ve', () => {
  it('P_Ah = 37,5 a 11 px: 10 caracteres visibles', () => {
    expect(labelWidth('P_Ah = 37,5', 11)).toBeCloseTo(0.6 * 11 * 10, 12);
  });
});

describe('layoutLabels (función pura)', () => {
  const frame = { width: 300, height: 200, left: 120, right: 180, lineHeight: 14 };

  it('dos rótulos a la izquierda con el mismo ancla quedan en columna, sin solaparse', () => {
    const { placed: out } = layoutLabels(
      [
        { id: 'a', text: 'P_Ah = 1,0', side: 'left', anchor: { x: 150, y: 100 } },
        { id: 'b', text: 'P_Ph = 2,0', side: 'left', anchor: { x: 150, y: 100 } },
      ],
      frame,
    );
    expectLabelsClean(out, frame.width, frame.height);
    const a = out.find((l) => l.id === 'a');
    const b = out.find((l) => l.id === 'b');
    expect(a?.textAnchor).toBe('end');
    expect(a?.x).toBe(120);
    expect(Math.abs((a?.y ?? 0) - (b?.y ?? 0))).toBeGreaterThanOrEqual(14);
    expect(a?.guide).not.toBeNull();
  });

  it('un rótulo fijo no se mueve aunque haya otro en el mismo sitio', () => {
    const { placed: out } = layoutLabels(
      [
        { id: 'f', text: 'O', side: 'fixed', anchor: { x: 50, y: 50 }, textAnchor: 'end' },
        { id: 'g', text: 'N = 3', side: 'below', anchor: { x: 50, y: 50 } },
      ],
      frame,
    );
    const f = out.find((l) => l.id === 'f');
    expect(f?.x).toBe(50);
    expect(f?.y).toBe(50);
    expect(f?.guide).toBeNull();
    expectLabelsClean(out, frame.width, frame.height);
  });

  it('un identificador repetido es un error', () => {
    expect(() =>
      layoutLabels(
        [
          { id: 'x', text: 'a', side: 'left', anchor: { x: 10, y: 10 } },
          { id: 'x', text: 'b', side: 'left', anchor: { x: 10, y: 10 } },
        ],
        frame,
      ),
    ).toThrow(RangeError);
  });

  it('si un rótulo no cabe en ningún sitio, no lanza: pasa a la leyenda y no se solapa con los colocados (MB-E16 punto 10)', () => {
    const tight = { width: 20, height: 12, left: 15, right: 18, lineHeight: 14 };
    let layout: ReturnType<typeof layoutLabels> | undefined;
    expect(() => {
      layout = layoutLabels(
        [
          { id: 'x', text: 'MUCHO TEXTO', side: 'left', anchor: { x: 10, y: 10 } },
          { id: 'y', text: 'N = -224,2 kN/m', side: 'below', anchor: { x: 10, y: 10 } },
        ],
        tight,
      );
    }).not.toThrow();
    expect(layout?.legend.map((r) => r.id).sort()).toEqual(['x', 'y']);
    expect(layout?.placed).toEqual([]);
  });

  it('un rótulo que cabe se coloca y el que no cabe va a la leyenda, sin mover al otro', () => {
    const frame = { width: 300, height: 200, left: 120, right: 180, lineHeight: 14 };
    const layout = layoutLabels(
      [
        { id: 'a', text: 'P_Ah = 1,0', side: 'left', anchor: { x: 150, y: 100 } },
        { id: 'fijo', text: 'W1', side: 'fixed', anchor: { x: 50, y: 50 }, textAnchor: 'end' },
        { id: 'huge', text: 'X'.repeat(200), side: 'left', anchor: { x: 150, y: 100 } },
      ],
      frame,
    );
    expect(layout.placed.map((l) => l.id).sort()).toEqual(['a', 'fijo']);
    expect(layout.legend.map((r) => r.id)).toEqual(['huge']);
    expectLabelsClean(layout.placed, frame.width, frame.height);
  });

  it('retainingFigure con un marco mínimo no lanza y deja los rótulos sin sitio en legend', () => {
    const tiny = retainingFigure(S2, 90, 90);
    expect(tiny.labels.length + tiny.legend.length).toBeGreaterThan(0);
    expect(tiny.legend.every((text) => text.length > 0)).toBe(true);
  });

});

describe('retainingFigure: escala y ausencia de solapes (fórmulas)', () => {
  it('S2 a 720 × 640 px queda en 1:50', () => {
    expect(retainingFigure(S2, 720, 640).scale.denominator).toBe(50);
  });

  it('S2 sin llave a 720 × 640 px queda en 1:50', () => {
    expect(retainingFigure(S2_NO_KEY, 720, 640).scale.denominator).toBe(50);
  });

  it('S2: ningún par de rótulos se solapa y todos caben en el dibujo', () => {
    const f = retainingFigure(S2, 720, 640);
    expect(f.widthPx).toBeLessThanOrEqual(720);
    expect(f.heightPx).toBeLessThanOrEqual(640);
    expectLabelsClean(f.labels, f.widthPx, f.heightPx);
  });

  it('S2 sin llave: ningún par de rótulos se solapa', () => {
    const f = retainingFigure(S2_NO_KEY, 720, 640);
    expectLabelsClean(f.labels, f.widthPx, f.heightPx);
  });

  it('S2 con sobrecarga y resultante del pasivo vertical: ningún rótulo se solapa', () => {
    const f = retainingFigure({ ...S2, surcharge: 10, forces: { ...S2.forces, surchargeH: 25.5, surchargeV: 4.1 } }, 720, 640);
    expect(f.labels.some((l) => l.text.startsWith('q = '))).toBe(true);
    expectLabelsClean(f.labels, f.widthPx, f.heightPx);
  });

  it('los rótulos de los pesos se llaman W1…W4 y van junto a su flecha', () => {
    const f = retainingFigure(S2, 720, 640);
    const texts = f.labels.map((l) => l.text);
    for (const w of ['W1', 'W2', 'W3', 'W4']) expect(texts).toContain(w);
  });
});

describe('retainingFigure contra los informes reales (WASM)', () => {
  it.skipIf(!hasWasm)('S2 (Coulomb, por omisión): 1:50 a 720 × 640 y sin solapes', async () => {
    const f = retainingFigure(await wasmInput('sintetico_s2_muro'), 720, 640);
    expect(f.scale.denominator).toBe(50);
    expectLabelsClean(f.labels, f.widthPx, f.heightPx);
  });

  it.skipIf(!hasWasm)('Craig 6.4 (con sobrecarga): 1:50 a 720 × 640 y sin solapes', async () => {
    const f = retainingFigure(await wasmInput('craig_ejemplo_6_4'), 720, 640);
    expect(f.scale.denominator).toBe(50);
    expectLabelsClean(f.labels, f.widthPx, f.heightPx);
  });
});

// Cota de D_p dentro del marco (MB-E16, figura del muro): con un pasivo más profundo que la base, la línea de la cota, la
// flecha del pasivo y sus rótulos quedan dentro de la figura. Entradas de los informes reales (valores copiados).

const CRAIG: RetainingFigureInput = {
  stemHeight: 5,
  stemThickness: 0.3,
  baseThickness: 0.4,
  toe: 0.95,
  heel: 1.75,
  key: null,
  frontCover: 0,
  passiveDepth: 0,
  surcharge: 10,
  weights: [
    { part: 'stem', weight: 35.25 },
    { part: 'base', weight: 28.2 },
    { part: 'soil_over_heel', weight: 148.75 },
  ],
  forces: { activeH: 64.34846728754438, activeV: 0, surchargeH: 14.019273918854987, surchargeV: 0, passiveH: 0, passiveV: 0, normal: 212.2 },
};

/** negative-3-1 (N < 0, D_p = 3,00 m, fondo del pasivo a −3 m): la cota de D_p cae bajo la base. */
const NEGATIVE_3_1: RetainingFigureInput = {
  stemHeight: 5,
  stemThickness: 0.3,
  baseThickness: 0.4,
  toe: 0.95,
  heel: 1.75,
  key: null,
  frontCover: 0,
  passiveDepth: 3,
  surcharge: 10,
  weights: [
    { part: 'stem', weight: 35.25 },
    { part: 'base', weight: 28.2 },
    { part: 'soil_over_heel', weight: 148.75 },
  ],
  forces: { activeH: 51.97686820361792, activeV: 26.4835371347611, surchargeH: 11.323936427803469, surchargeV: 5.769833798422898, passiveH: 919.6896520001999, passiveV: 468.6052833307766, normal: -224.15191239759264 },
};

/** contacto_no_aviso5 (D_p = 5,00 m, frente del terreno a 5 m): el pasivo sube hasta 5 m sobre la base. */
const CONTACTO_5: RetainingFigureInput = {
  ...NEGATIVE_3_1,
  frontCover: 5,
  passiveDepth: 5,
  forces: { ...NEGATIVE_3_1.forces, passiveH: 1536.1518557129193, passiveV: 338.22151699576744, normal: -93.76814606258347 },
};

/** Cajas de todo lo que pinta la figura: segmentos (con la punta de la flecha), rectángulos, guías y rótulos. */
function shapeBoxes(fig: RetainingFigure): { name: string; x0: number; y0: number; x1: number; y1: number }[] {
  const ARROW_PAD = 6;
  const out: { name: string; x0: number; y0: number; x1: number; y1: number }[] = [];
  for (const s of fig.segments) {
    const pad = s.marker ? ARROW_PAD : 0;
    out.push({ name: `segmento ${s.cls}`, x0: Math.min(s.x1, s.x2) - pad, x1: Math.max(s.x1, s.x2) + pad, y0: Math.min(s.y1, s.y2) - pad, y1: Math.max(s.y1, s.y2) + pad });
  }
  for (const r of fig.rects) out.push({ name: `rectángulo ${r.cls}`, x0: r.x, x1: r.x + r.width, y0: r.y, y1: r.y + r.height });
  for (const l of fig.labels) {
    out.push({ name: `rótulo ${l.text}`, x0: l.box.x0, x1: l.box.x1, y0: l.box.y0, y1: l.box.y1 });
    if (l.guide) out.push({ name: `guía ${l.text}`, x0: Math.min(l.guide.x1, l.guide.x2), x1: Math.max(l.guide.x1, l.guide.x2), y0: Math.min(l.guide.y1, l.guide.y2), y1: Math.max(l.guide.y1, l.guide.y2) });
  }
  return out;
}

describe('figura del muro: todo dentro del marco, también con la cota de D_p (MB-E16)', () => {
  const cases: [string, RetainingFigureInput][] = [
    ['S2 (D_p 0,9 m)', S2],
    ['Craig 6.4 (sin pasivo)', CRAIG],
    ['negative-3-1 (D_p 3,00 m)', NEGATIVE_3_1],
    ['contacto_no_aviso5 (D_p 5,00 m)', CONTACTO_5],
  ];
  it.each(cases)('%s: líneas, flechas, rectángulos y rótulos dentro de su SVG', (_name, input) => {
    const fig = retainingFigure(input, 720, 640);
    const outside = shapeBoxes(fig).filter((b) => b.x0 < -0.5 || b.y0 < -0.5 || b.x1 > fig.widthPx + 0.5 || b.y1 > fig.heightPx + 0.5);
    expect(outside.map((b) => `${b.name} [${b.x0.toFixed(1)}, ${b.y0.toFixed(1)}, ${b.x1.toFixed(1)}, ${b.y1.toFixed(1)}] en ${fig.widthPx}×${fig.heightPx}`)).toEqual([]);
  });

  it('la cota de D_p de negative-3-1 baja hasta el fondo del pasivo, dentro de la figura', () => {
    const fig = retainingFigure(NEGATIVE_3_1, 720, 640);
    const dim = fig.segments.find((s) => s.cls === 'fig-dim' && Math.abs(s.x1 - s.x2) < 1e-9 && Math.abs(s.y1 - s.y2) > 10 && s.x1 < fig.geometry.px(0));
    expect(dim).toBeDefined();
    expect(Math.max(dim?.y1 ?? 0, dim?.y2 ?? 0)).toBeLessThanOrEqual(fig.heightPx);
  });
});
