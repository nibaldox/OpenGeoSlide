// MB-P2E2 (punto 2): la maquetación del berlinés lado a lado. El ejemplo FHWA (H 10 m, D 2 m, dos filas de anclajes) en los
// huecos que dejan 1440 × 900, 1280 × 800 y 1920 × 1080: una escala común, el diagrama con su ancho mínimo, y el bloque de
// figuras llena el alto del hueco.
import { describe, expect, it } from 'vitest';
import {
  anchorLabelWidth,
  BERLIN_SCALES,
  BERLIN_SIDE_MAX_DENOMINATOR,
  berlinLayout,
  DIAGRAM_MAX_W,
  DIAGRAM_MIN_W,
  FIT_SLACK_PX,
  SECTION_PIE_1COL_PX,
  SECTION_PIE_2COL_PX,
  sectionSize,
} from './berlinLayout';
import { scaleAt, section, type SectionInput } from './geometry';

const FHWA: SectionInput = {
  h: 10,
  embedment: 2,
  rows: [
    { depth: 2.5, inclination: 15, unbonded: 5.74, bond: 9 },
    { depth: 6.25, inclination: 15, unbonded: 4.5, bond: 9 },
  ],
  criticalAngle: 61.5,
  margin: 2,
  shaftDiameter: 0.6,
};
const g = section(FHWA);
const boxWidthM = g.box.x1 - g.box.x0;
const boxHeightM = g.box.z1 - g.box.z0;
const labelWidthPx = anchorLabelWidth(g);
const at = (stageWidth: number, stageHeight: number) => berlinLayout({ stageWidth, stageHeight, gap: 8, boxWidthM, boxHeightM, labelWidthPx });

/** Huecos de las figuras medidos en Chrome (px): ancho de la tarjeta menos 24 y alto bajo el HUD compacto. */
const STAGES = { 1440: [1026, 562], 1280: [866, 462], 1920: [1506, 742] } as const;

describe('berlinLayout (MB-P2E2)', () => {
  it('solo escalas normalizadas, de mayor a menor detalle (decisión del coordinador del 30-nov)', () => {
    expect([...BERLIN_SCALES]).toEqual([20, 25, 50, 75, 100, 125, 150, 200, 250, 500]);
  });

  it('la sección usa siempre una escala de la serie normalizada', () => {
    for (const [w, h] of Object.values(STAGES)) expect(BERLIN_SCALES).toContain(at(w, h)!.denominator);
  });

  it.each(Object.entries(STAGES))('a %s: cabe lado a lado, con el diagrama entre su mínimo y su máximo y sin pasarse del hueco', (_w, [w, h]) => {
    const layout = at(w, h);
    expect(layout).not.toBeNull();
    if (!layout) return;
    expect(layout.diagramWidth).toBeGreaterThanOrEqual(DIAGRAM_MIN_W);
    expect(layout.diagramWidth).toBeLessThanOrEqual(DIAGRAM_MAX_W);
    expect(layout.diagramWidth + 8 + layout.sectionWidth).toBeLessThanOrEqual(w);
    expect(layout.fitsHeight).toBe(true);
    const pie = layout.legendColumns === 1 ? SECTION_PIE_1COL_PX : SECTION_PIE_2COL_PX;
    expect(layout.sectionHeight + pie).toBeLessThanOrEqual(h);
  });

  it('a 1440 × 900 la sección usa 1:150 y el bloque llena el 95 % del hueco o más (en la base: 1:250, 76 % del hueco)', () => {
    const layout = at(...STAGES[1440]);
    expect(layout?.denominator).toBe(150);
    expect(layout?.legendColumns).toBe(1);
    expect((layout!.sectionHeight + SECTION_PIE_1COL_PX) / STAGES[1440][1]).toBeGreaterThanOrEqual(0.95);
  });

  it('a 1280 × 800 la sección usa 1:250 y a 1920 × 1080, 1:100: escalas normalizadas, no 1:225 ni 1:85', () => {
    expect(at(...STAGES[1280])?.denominator).toBe(250);
    expect(at(...STAGES[1920])?.denominator).toBe(100);
  });

  it('con el alto justo, la leyenda en dos columnas conserva la escala (1:100 a 1920 con 680 px de alto)', () => {
    const layout = at(1506, 680)!;
    expect(layout.denominator).toBe(100);
    expect(layout.legendColumns).toBe(2);
    expect(layout.sectionHeight + SECTION_PIE_1COL_PX + FIT_SLACK_PX).toBeGreaterThan(680);
    expect(layout.sectionHeight + SECTION_PIE_2COL_PX + FIT_SLACK_PX).toBeLessThanOrEqual(680);
  });

  it('es la mayor escala de la lista que cabe: ninguna más detallada cabe en el ancho o en el alto', () => {
    for (const [, [w, h]] of Object.entries(STAGES)) {
      const layout = at(w, h)!;
      for (const denominator of BERLIN_SCALES.filter((n) => n < layout.denominator)) {
        const size = sectionSize(scaleAt(denominator, boxWidthM, boxHeightM), labelWidthPx);
        const widthFits = w - 8 - size.width >= DIAGRAM_MIN_W;
        const heightFits = size.height + SECTION_PIE_2COL_PX + FIT_SLACK_PX <= h;
        expect(widthFits && heightFits, `1:${denominator} a ${w}`).toBe(false);
      }
    }
  });

  it('una escala común: los píxeles por metro de profundidad son los de la escala declarada', () => {
    const layout = at(...STAGES[1440])!;
    expect(layout.pxPerMeter).toBeCloseTo(96 / (0.0254 * layout.denominator), 9);
  });

  it('con un hueco estrecho (1024: 640 px) no hay lado a lado: null, y el berlinés va apilado', () => {
    expect(at(616, 600)).toBeNull();
  });

  it('con poco alto (hueco de 150 px) usa la menor escala que cabe en el ancho (1:250) y avisa de que no cabe en el alto', () => {
    const layout = at(1016, 150);
    expect(layout?.fitsHeight).toBe(false);
    expect(layout?.denominator).toBe(250);
  });

  it('nunca lado a lado a 1:500 (los rótulos se pisan): con 786 px de hueco (ventana de 1200) es null y va apilado', () => {
    expect(at(786, 500)).toBeNull();
    expect(BERLIN_SIDE_MAX_DENOMINATOR).toBe(250);
  });

  it('el rótulo más largo de los anclajes fija el ancho de la columna de rótulos', () => {
    const wide = section({ ...FHWA, rows: [{ depth: 2.5, inclination: 15, unbonded: 12.5, bond: 15.25 }] });
    expect(anchorLabelWidth(wide)).toBeGreaterThan(anchorLabelWidth(g));
  });
});
