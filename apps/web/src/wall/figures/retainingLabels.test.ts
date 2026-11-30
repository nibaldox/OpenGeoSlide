// Rótulos de la figura del muro sin cruzar las líneas del dibujo (MB-F0A, pendiente visual de MB-E16): «relleno» y
// «terreno del frente» no cortan flechas, cotas ni bordes; con N ≤ 0 la base rotula «sin contacto» y no dibuja la flecha.

import { describe, expect, it } from 'vitest';
import { NO_CONTACT_LABEL, layoutLabels, retainingFigure, segmentHitsBox, type PlacedLabel, type PxLine, type RetainingFigureInput } from './retaining';

const BASE: RetainingFigureInput = {
  stemHeight: 3.6,
  stemThickness: 0.4,
  baseThickness: 0.5,
  toe: 0.8,
  heel: 1.6,
  key: { depth: 0.4, width: 0.4, offset: 0.8 },
  frontCover: 0.5,
  passiveDepth: 0.9,
  surcharge: 10,
  weights: [
    { part: 'stem', weight: 34.56 },
    { part: 'base', weight: 33.6 },
    { part: 'key', weight: 3.84 },
    { part: 'soil_over_heel', weight: 109.44 },
  ],
  forces: { activeH: 37.468, activeV: 15.6476, surchargeH: 12, surchargeV: 5, passiveH: 104.3852, passiveV: 42.5321, normal: 154.5555 },
};

/** Lo que pinta un rótulo (caja) y la línea que cruza: el propio punto de anclaje no cuenta. */
function crossesLine(label: PlacedLabel, line: PxLine): boolean {
  return segmentHitsBox(line, label.box, 0);
}

describe('segmentHitsBox (Liang-Barsky)', () => {
  const box = { x0: 10, y0: 10, x1: 30, y1: 20 };
  it('un segmento que atraviesa la caja corta', () => {
    expect(segmentHitsBox({ x1: 0, y1: 15, x2: 40, y2: 15 }, box)).toBe(true);
    expect(segmentHitsBox({ x1: 20, y1: 0, x2: 20, y2: 40 }, box)).toBe(true);
    expect(segmentHitsBox({ x1: 0, y1: 0, x2: 40, y2: 40 }, box)).toBe(true);
  });
  it('un segmento fuera, o que pasa a un lado, no corta', () => {
    expect(segmentHitsBox({ x1: 0, y1: 5, x2: 40, y2: 5 }, box)).toBe(false);
    expect(segmentHitsBox({ x1: 0, y1: 0, x2: 5, y2: 40 }, box)).toBe(false);
    expect(segmentHitsBox({ x1: 35, y1: 0, x2: 35, y2: 40 }, box)).toBe(false);
  });
  it('el margen (pad) cuenta: un segmento a 2 px de la caja corta con pad 3', () => {
    expect(segmentHitsBox({ x1: 0, y1: 23, x2: 40, y2: 23 }, box, 0)).toBe(false);
    expect(segmentHitsBox({ x1: 0, y1: 23, x2: 40, y2: 23 }, box, 3)).toBe(true);
  });
});

describe('layoutLabels con obstáculos', () => {
  const frame = { width: 300, height: 200, left: 60, right: 240, lineHeight: 14 };

  it('un rótulo móvil no se coloca sobre una línea del dibujo: elige otra fila', () => {
    // Una línea horizontal justo encima del punto: sin obstáculos el rótulo iría en la fila 0; con él, a otra fila.
    const free = layoutLabels([{ id: 'a', text: 'relleno', side: 'above', anchor: { x: 100, y: 100 } }], frame).placed[0];
    const line: PxLine = { x1: 0, y1: free.box.y0 + 4, x2: 300, y2: free.box.y0 + 4 };
    const moved = layoutLabels([{ id: 'a', text: 'relleno', side: 'above', anchor: { x: 100, y: 100 } }], { ...frame, obstacles: [line] }).placed[0];
    expect(crossesLine(moved, line)).toBe(false);
    expect(moved.y).not.toBe(free.y);
  });

  it('un rótulo fijo no se mueve, aunque cruce una línea', () => {
    const line: PxLine = { x1: 0, y1: 100, x2: 300, y2: 100 };
    const fixed = layoutLabels([{ id: 'h', text: 'H = 3,6 m', side: 'fixed', anchor: { x: 100, y: 100 } }], { ...frame, obstacles: [line] }).placed[0];
    expect(fixed.x).toBe(100);
    expect(fixed.y).toBe(100);
  });
});

describe('layoutLabels: caja real del texto, guías y margen de 4 px (MB-F0A)', () => {
  const frame = { width: 400, height: 300, left: 200, right: 240, lineHeight: 16 };

  it('una guía no cruza el texto del propio rótulo, aunque el punto esté a su derecha', () => {
    const { placed } = layoutLabels(
      [{ id: 'front', text: 'terreno del frente', side: 'above', anchor: { x: 150, y: 150 } }],
      frame,
    );
    const l = placed.find((p) => p.id === 'front');
    expect(l).toBeDefined();
    if (l?.guide) expect(segmentHitsBox({ x1: l.guide.x1, y1: l.guide.y1, x2: l.guide.x2, y2: l.guide.y2 }, l.box, 0)).toBe(false);
  });

  it('la caja de un subíndice llega 0,5 em bajo la línea de base (lo que mide Chrome con P_Ah)', () => {
    const { placed } = layoutLabels([{ id: 'a', text: 'P_Ah = 1,0', side: 'right', anchor: { x: 180, y: 100 } }], frame);
    const l = placed[0];
    expect(l.box.y1 - l.y).toBeGreaterThanOrEqual(0.5 * 11);
    expect(l.box.y0).toBeLessThanOrEqual(l.y - 11);
  });

  it('ningún rótulo móvil queda a menos de 4 px de una línea del dibujo (el eje del trazo, menos el medio trazo)', () => {
    const obstacles: PxLine[] = [{ x1: 0, y1: 120, x2: 400, y2: 120 }];
    const { placed } = layoutLabels(
      [{ id: 'a', text: 'PAh = 2,0', side: 'right', anchor: { x: 150, y: 110 } }],
      { ...frame, obstacles },
    );
    for (const l of placed) {
      // distancia de la caja (sin halo) a la línea horizontal y = 120: el borde inferior de la caja debe quedar ≥ 5 px por encima
      expect(l.box.y1 <= 120 - 5 || l.box.y0 >= 120 + 5).toBe(true);
    }
  });
});

describe('retainingFigure: rótulos y líneas del dibujo', () => {
  const fig = retainingFigure(BASE, 720, 640);
  const movable = fig.labels.filter((l) => l.id !== 'O' && !/^W\d$/.test(l.id) && l.id !== 'H' && l.id !== 'B');

  it('«relleno» y «terreno del frente» no cruzan ninguna línea del dibujo (con sobrecarga)', () => {
    const lines: PxLine[] = fig.segments.map((s) => ({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }));
    for (const id of ['relleno', 'front']) {
      const label = fig.labels.find((l) => l.id === id);
      expect(label, `«${id}» debe estar colocado`).toBeDefined();
      if (!label) continue;
      expect(lines.filter((line) => crossesLine(label, line)).length, `«${label.text}» cruza una línea`).toBe(0);
    }
  });

  it('ningún rótulo móvil cruza una flecha, una cota o un borde', () => {
    const lines: PxLine[] = fig.segments.map((s) => ({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }));
    for (const r of fig.rects) {
      lines.push({ x1: r.x, y1: r.y, x2: r.x + r.width, y2: r.y }, { x1: r.x, y1: r.y + r.height, x2: r.x + r.width, y2: r.y + r.height });
      lines.push({ x1: r.x, y1: r.y, x2: r.x, y2: r.y + r.height }, { x1: r.x + r.width, y1: r.y, x2: r.x + r.width, y2: r.y + r.height });
    }
    for (const label of movable) {
      const hits = lines.filter((line) => crossesLine(label, line));
      expect(hits.length, `«${label.text}» cruza ${hits.length} línea(s)`).toBe(0);
    }
  });

  it('con N > 0 hay flecha de N y el rótulo es «N = …»', () => {
    expect(fig.segments.some((s) => s.cls === 'fig-force-normal')).toBe(true);
    expect(fig.labels.some((l) => l.text.startsWith('N = '))).toBe(true);
    expect(fig.labels.some((l) => l.text === NO_CONTACT_LABEL)).toBe(false);
  });

  it('con N ≤ 0 no hay flecha de N y la base rotula «sin contacto»', () => {
    for (const normal of [0, -3.1]) {
      const neg = retainingFigure({ ...BASE, forces: { ...BASE.forces, normal } }, 720, 640);
      expect(neg.segments.some((s) => s.cls === 'fig-force-normal')).toBe(false);
      expect(neg.labels.some((l) => l.text === NO_CONTACT_LABEL)).toBe(true);
      expect(neg.labels.some((l) => l.text.startsWith('N = '))).toBe(false);
    }
  });
});

// --- MB-F0A (ronda de columnas): rótulo corto antes que la leyenda, fuerzas fuera solo en «Fuerzas del caso», cola y N ---

const NEG_31: RetainingFigureInput = {
  stemHeight: 5, stemThickness: 0.3, baseThickness: 0.4, toe: 0.95, heel: 1.75, key: null, frontCover: 0, passiveDepth: 3, surcharge: 10,
  weights: [{ part: 'stem', weight: 35.25 }, { part: 'base', weight: 28.2 }, { part: 'soil_over_heel', weight: 148.75 }],
  forces: { activeH: 51.97686820361792, activeV: 26.4835371347611, surchargeH: 11.323936427803469, surchargeV: 5.769833798422898, passiveH: 919.6896520001999, passiveV: 468.6052833307766, normal: -224.15191239759264 },
};
const CRAIG_64: RetainingFigureInput = {
  stemHeight: 5, stemThickness: 0.3, baseThickness: 0.4, toe: 0.95, heel: 1.75, key: null, frontCover: 0, passiveDepth: 0, surcharge: 10,
  weights: [{ part: 'stem', weight: 35.25 }, { part: 'base', weight: 28.2 }, { part: 'soil_over_heel', weight: 148.75 }],
  forces: { activeH: 64.34846728754438, activeV: 0, surchargeH: 14.019273918854987, surchargeV: 0, passiveH: 0, passiveV: 0, normal: 212.2 },
};

describe('figura del muro: fuerzas con su rótulo en el dibujo (MB-F0A, columnas)', () => {
  for (const [name, input] of [['negative-3-1', NEG_31], ['Craig 6.4', CRAIG_64]] as const) {
    it(`${name}: a 560 y 760 px, toda fuerza tiene su rótulo completo en el dibujo y ninguna va a «Fuerzas del caso» como «sin símbolo»`, () => {
      for (const width of [560, 760]) {
        const fig = retainingFigure(input, width, 640);
        expect(fig.forcesOutside, `ancho ${width}`).toEqual([]);
        expect(fig.legend.filter((t) => /kN\/m/.test(t)), `ancho ${width}`).toEqual([]);
      }
    });
  }

  it('la cola de P_Ah no pasa de la cota H (queda ≥ 10 px antes de su eje)', () => {
    const fig = retainingFigure(NEG_31, 760, 640);
    const hx = fig.geometry.px(fig.geometry.box.x1) + 8;
    const active = fig.segments.find((s) => s.cls === 'fig-force-active');
    expect(active).toBeDefined();
    expect(Math.max(active!.x1, active!.x2)).toBeLessThanOrEqual(hx - 10 + 1e-6);
  });

  it('con N > 0, la cola de N queda por encima de la cota B (no la cruza)', () => {
    const fig = retainingFigure(CRAIG_64, 560, 640);
    const dimY = fig.geometry.py(fig.geometry.box.y0 + 0.2);
    const normal = fig.segments.find((s) => s.cls === 'fig-force-normal');
    expect(normal).toBeDefined();
    expect(Math.max(normal!.y1, normal!.y2)).toBeLessThan(dimY - 2);
  });

  it('un rótulo de fuerza que no cabe ni en forma corta va a «forcesOutside» y no a la leyenda', () => {
    const fig = retainingFigure(NEG_31, 280, 640);
    for (const sym of fig.forcesOutside) expect(sym.startsWith('P') || sym === 'N').toBe(true);
    for (const t of fig.legend) expect(/kN\/m/.test(t)).toBe(false);
  });
});

describe('figura del muro: pesos dentro de su pieza, cotas y rótulos W/O sin chocar (MB-F0A, decisiones del coordinador)', () => {
  const SINTETICO_S2: RetainingFigureInput = {
    stemHeight: 3.6, stemThickness: 0.4, baseThickness: 0.5, toe: 0.8, heel: 1.6,
    key: { depth: 0.4, width: 0.4, offset: 0.8 }, frontCover: 0.5, passiveDepth: 0.9, surcharge: 0,
    weights: [{ part: 'stem', weight: 34.56 }, { part: 'base', weight: 33.6 }, { part: 'key', weight: 3.84 }, { part: 'soil_over_heel', weight: 109.44 }],
    forces: { activeH: 37.5, activeV: 15.6, surchargeH: 0, surchargeV: 0, passiveH: 104.4, passiveV: 42.5, normal: 154.6 },
  };

  it('la flecha de la losa (W2) termina dentro de la losa: no pasa su borde inferior ni toca la base', () => {
    const fig = retainingFigure(CRAIG_64, 560, 640);
    const slabBottom = fig.geometry.py(0);
    const w2 = fig.segments.filter((s) => s.cls === 'fig-force-weight').find((s) => Math.abs(s.x1 - fig.geometry.px(fig.geometry.weights.find((w) => w.part === 'base')!.cx)) < 0.5);
    if (w2) expect(Math.max(w2.y1, w2.y2)).toBeLessThanOrEqual(slabBottom - 2 + 1e-6);
  });

  it('con una losa o llave tan delgada que no cabe una flecha legible (< 12 px), el peso va como punto', () => {
    // Losa de 0,20 m (MB-P2E): a 1:75 mide 10 px; con 0,50 m, el voladizo a 560 px ya caía en una escala donde la flecha cabe.
    const fig = retainingFigure({ ...SINTETICO_S2, baseThickness: 0.2 }, 560, 640);
    expect(fig.points.length).toBeGreaterThan(0);
  });

  it('la cota D_p (y la de recubrimiento) quedan a la izquierda de la cola de P_Ph', () => {
    const fig = retainingFigure(NEG_31, 760, 640);
    const passiveTail = Math.min(...fig.segments.filter((s) => s.cls === 'fig-force-passive').map((s) => Math.min(s.x1, s.x2)));
    const dim = fig.segments.find((s) => s.cls === 'fig-dim' && Math.abs(s.x1 - s.x2) < 0.5 && s.x1 < fig.geometry.px(0));
    expect(dim).toBeDefined();
    expect(dim!.x1).toBeLessThan(passiveTail);
  });

  it('el rótulo de cada peso queda sin tocar ninguna línea del dibujo (lado libre)', () => {
    const fig = retainingFigure(CRAIG_64, 560, 640);
    const lines = fig.segments.map((s) => ({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, clear: s.marker ? 9 : 5 }));
    for (const label of fig.labels.filter((l) => /^W\d$/.test(l.text))) {
      const hits = lines.filter((line) => segmentHitsBox(line, label.box, line.clear));
      expect(hits.length, `«${label.text}» toca ${hits.length} línea(s)`).toBe(0);
    }
  });
});
