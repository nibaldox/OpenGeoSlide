// Rótulos de las cotas del voladizo frente a las flechas de fuerzas (MB-E29.2): la cota «H» chocaba con la flecha de P_qh (Craig,
// S2). La regla es la del PDF (MB-E26.6) en px del SVG: el rótulo de una cota queda a 8 px o más de la línea de la cola de una
// flecha horizontal ajena, y ningún rótulo a menos de 4 px de la punta de una flecha ajena ni pisa a otro.

import { describe, expect, it } from 'vitest';
import { layoutLabels, retainingFigure, segmentHitsBox, type PxLine, type RetainingFigure, type RetainingFigureInput } from './retaining';

const CRAIG: RetainingFigureInput = {
  stemHeight: 5,
  stemThickness: 0.3,
  baseThickness: 0.4,
  toe: 0.8,
  heel: 1.9,
  key: null,
  frontCover: 0,
  passiveDepth: 0,
  surcharge: 10,
  weights: [
    { part: 'stem', weight: 36 },
    { part: 'base', weight: 28.2 },
    { part: 'soil_over_heel', weight: 190 },
  ],
  forces: { activeH: 64.3, activeV: 0, surchargeH: 14, surchargeV: 0, passiveH: 0, passiveV: 0, normal: 212.2 },
};

const WITH_PASSIVE: RetainingFigureInput = {
  ...CRAIG,
  frontCover: 0.6,
  passiveDepth: 1.4,
  forces: { ...CRAIG.forces, passiveH: 30, passiveV: 8 },
};

/** Distancia (px) de un punto a una caja, y de un segmento a una caja (cortándola: 0). */
const pointBox = (b: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number): number => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
function segBox(b: { x0: number; y0: number; x1: number; y1: number }, s: [number, number, number, number]): number {
  const n = 400;
  let best = Infinity;
  for (let i = 0; i <= n; i += 1) best = Math.min(best, pointBox(b, s[0] + ((s[2] - s[0]) * i) / n, s[1] + ((s[3] - s[1]) * i) / n));
  return best;
}

const DIM_IDS = new Set(['H', 'B', 'cover', 'Dp']);
/** Qué flecha es de qué rótulo (la más cercana a su cola, entre las del mismo tipo). */
const OWN: Record<string, string> = { Ah: 'fig-force-active', Av: 'fig-force-active', qh: 'fig-force-surcharge', q: 'fig-force-surcharge', Ph: 'fig-force-passive', Pv: 'fig-force-passive', N: 'fig-force-normal' };

function problems(fig: RetainingFigure): string[] {
  const out: string[] = [];
  const arrows = fig.segments.filter((s) => s.marker !== null && s.marker !== 'dim' && s.cls.startsWith('fig-force-'));
  fig.labels.forEach((a, i) => {
    for (const b of fig.labels.slice(i + 1)) if (a.box.x0 < b.box.x1 && b.box.x0 < a.box.x1 && a.box.y0 < b.box.y1 && b.box.y0 < a.box.y1) out.push(`${a.id} pisa a ${b.id}`);
    for (const s of arrows) {
      if (OWN[a.id] === s.cls || (a.id.startsWith('W') && s.cls === 'fig-force-weight')) continue;
      const tip = pointBox(a.box, s.x2, s.y2);
      if (tip < 4) out.push(`${a.id} a ${tip.toFixed(1)} px de la punta de ${s.cls}`);
      const dx = s.x1 - s.x2;
      const dy = s.y1 - s.y2;
      const len = Math.hypot(dx, dy);
      if (DIM_IDS.has(a.id) && len > 0 && Math.abs(dx) >= Math.abs(dy)) {
        const ray = segBox(a.box, [s.x1, s.y1, s.x1 + (dx / len) * 60, s.y1 + (dy / len) * 60]);
        if (ray < 8) out.push(`${a.id} a ${ray.toFixed(1)} px de la línea de la cola de ${s.cls}`);
      }
    }
  });
  return out;
}

describe('cotas del voladizo frente a las flechas de fuerzas (MB-E29.2)', () => {
  for (const [name, input] of [['Craig (sin pasivo)', CRAIG], ['con pasivo', WITH_PASSIVE]] as const) {
    for (const [maxW, maxH] of [[1100, 640], [720, 560], [420, 560]] as const) {
      it(`${name}, ${maxW} px: ningún rótulo pisa a otro ni queda en la línea de una flecha ajena`, () => {
        const fig = retainingFigure(input, maxW, maxH);
        expect(problems(fig)).toEqual([]);
      });
    }
  }
});

describe('layoutLabels: la prolongación de una cola solo la respetan los rótulos de cotas (MB-E29.2)', () => {
  const frame = { width: 300, height: 200, left: 120, right: 200, lineHeight: 16 };
  const ray: PxLine = { x1: 100, y1: 100, x2: 40, y2: 100, clear: 9, dim: true };
  const request = { id: 'a', text: 'D_p = 3,00 m', side: 'left' as const, anchor: { x: 100, y: 100 } };

  it('un rótulo de cota se aparta de la línea de la cola a 8 px o más', () => {
    const placed = layoutLabels([{ ...request, dim: true }], { ...frame, obstacles: [ray] }).placed[0];
    expect(placed).toBeDefined();
    expect(segmentHitsBox(ray, placed!.box, 8)).toBe(false);
  });
  it('el rótulo de la propia flecha (no es de cota) sí queda en su línea', () => {
    const placed = layoutLabels([request], { ...frame, obstacles: [ray] }).placed[0];
    expect(segmentHitsBox(ray, placed!.box, 0)).toBe(true);
  });
});
