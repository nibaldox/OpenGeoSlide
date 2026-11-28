// Escena, leyenda y Canvas 2D con las capacidades de M1 (F8.5, F8.10), con el informe armado a mano de `m1Fixtures`; y la identidad de un modelo sin
// campos v0.8 (la escena, la leyenda y el trazo son los de siempre).
import { describe, expect, it } from 'vitest';
import { m1Fixture, m1Model, m1Report } from '../report/m1Fixtures';
import { hoekBrownFixture } from '../report/f3bFixtures';
import { resolveLegendItems } from '../ui/Legend';
import { legendItems, GOVERNED_BASE_LABEL } from '../ui/legendItems';
import { LIGHT_SECTION_PALETTE } from '../theme/lightPalette';
import { drawSection } from './drawSection';
import { buildScene } from './scene';

function recorder() {
  const calls: string[] = [];
  const strokes: string[] = [];
  const dashes: number[][] = [];
  const clips: number[] = [];
  let saves = 0;
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'measureText') return () => ({ width: 10 });
        if (k === 'save') return () => void (saves += 1);
        if (k === 'clip') return () => void clips.push(saves);
        if (k === 'setLineDash') return (d: number[]) => void dashes.push([...d]);
        return (..._a: unknown[]) => void calls.push(String(k));
      },
      set: (_t, k, v) => {
        if (k === 'strokeStyle') strokes.push(String(v));
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, strokes, dashes, clips };
}

describe('buildScene con juntas y bases gobernadas (F8.5, F8.10)', () => {
  const { model, report } = m1Fixture();
  const scene = buildScene(model, report.results[0]!);

  it('cada material con juntas trae sus familias con β y texto; los demás no traen la clave', () => {
    const roca = scene.materials.find((m) => m.id === 'roca')!;
    expect(roca.joints?.map((j) => [j.family, j.dip, j.direction, j.angle, j.model])).toEqual([
      [0, 35, 'right', -35, 'barton_bandis'],
      [1, 55, 'left', 55, 'shear_normal'],
      [2, 70, 'left', 70, 'mohr_coulomb'],
    ]);
    expect(roca.joints?.[0]?.label).toContain('Familia 1: buzamiento 35° hacia la derecha');
    expect(scene.materials.find((m) => m.id === 'macizo')?.joints).toHaveLength(1);
    for (const id of ['estrato', 'arcilla', 'resid', 'lutita']) expect('joints' in scene.materials.find((m) => m.id === id)!).toBe(false);
  });

  it('las bases gobernadas por una junta son las entradas `joint` con t < 1: dovelas 2 (t 0,25) y 3 (t 0)', () => {
    expect(scene.surface?.governed).toEqual([
      { index: 2, family: 0, rockFraction: 0.25 },
      { index: 3, family: 2, rockFraction: 0 },
    ]);
  });

  it('un modelo sin juntas ni entradas `joint` no agrega claves a la escena (identidad)', () => {
    const { model: hb, report: r } = hoekBrownFixture();
    const s = buildScene(hb, r.results[0]!);
    expect(s.surface && 'governed' in s.surface).toBe(false);
    for (const m of s.materials) expect('joints' in m).toBe(false);
  });
});

describe('leyenda con juntas y bases gobernadas', () => {
  const { model, report } = m1Fixture();

  it('una entrada con texto por familia de cada material con juntas, tras las dovelas y la base gobernada', () => {
    const items = legendItems(buildScene(model, report.results[0]!));
    expect(items.map((i) => i.key)).toEqual(['surface', 'slices', 'governed', 'joints-roca-0', 'joints-roca-1', 'joints-roca-2', 'joints-macizo-0']);
    const roca0 = items.find((i) => i.key === 'joints-roca-0')!;
    expect(roca0.swatch).toBe('hatch-joint');
    expect(roca0.joint).toEqual({ angle: -35, family: 0 });
    // El rótulo usa el nombre del material, sin el « · Mohr-Coulomb» que la leyenda de materiales agrega en un modelo con leyes no lineales.
    expect(roca0.label).toBe('Juntas de Roca con juntas, familia 1: 35° hacia la derecha (A 10°, B 20°)');
    const gov = items.find((i) => i.key === 'governed')!;
    expect(gov).toEqual({ key: 'governed', label: GOVERNED_BASE_LABEL, swatch: 'line-governed' });
    // El texto dice que el trazo es discontinuo y con marca: no se apoya en el color.
    expect(GOVERNED_BASE_LABEL).toMatch(/discontinua/);
  });

  it('en el editor sin resultado: las familias aparecen, la base gobernada no', () => {
    const items = legendItems(buildScene(model, null), { surface: false, slices: false });
    expect(items.map((i) => i.key)).toEqual(['joints-roca-0', 'joints-roca-1', 'joints-roca-2', 'joints-macizo-0']);
  });

  it('`resolveLegendItems` conserva las entradas nuevas', () => {
    expect(resolveLegendItems(buildScene(model, report.results[0]!)).filter((i) => i.swatch === 'hatch-joint')).toHaveLength(4);
  });

  it('sin juntas, la leyenda es la de siempre', () => {
    const { model: hb, report: r } = hoekBrownFixture();
    expect(legendItems(buildScene(hb, r.results[0]!)).map((i) => i.key)).toEqual(['surface', 'slices']);
  });
});

describe('drawSection (Canvas 2D) con juntas', () => {
  const { model, report } = m1Fixture();

  it('recorta el achurado a la región (clip dentro de save) y dibuja un trazo por línea con el token de las juntas', () => {
    const r = recorder();
    drawSection(r.ctx, 800, 500, 1, buildScene(model, null), { ...LIGHT_SECTION_PALETTE, joint: 'JOINT' });
    // Una región de roca y una del macizo: un clip por cada una.
    expect(r.clips).toHaveLength(2);
    expect(r.strokes.filter((s) => s === 'JOINT').length).toBeGreaterThanOrEqual(2);
    // Un `stroke` por línea del achurado: muchas más que en la escena sin juntas.
    const plain = recorder();
    drawSection(plain.ctx, 800, 500, 1, buildScene({ ...model, materials: model.materials.map((m) => ({ ...m, joints: undefined })) }, null), { ...LIGHT_SECTION_PALETTE, joint: 'JOINT' });
    expect(r.calls.filter((c) => c === 'stroke').length).toBeGreaterThan(plain.calls.filter((c) => c === 'stroke').length + 30);
    // Cada familia lleva su trazo: continuo, discontinuo (`6 4`) y punteado.
    expect(r.dashes).toContainEqual([6, 4]);
    expect(r.dashes).toContainEqual([1.5, 3.5]);
  });

  it('sin juntas no hay clip ni trazo de juntas (identidad)', () => {
    const { model: hb, report: rep } = hoekBrownFixture();
    const r = recorder();
    drawSection(r.ctx, 800, 500, 1, buildScene(hb, rep.results[0]!), { ...LIGHT_SECTION_PALETTE, joint: 'JOINT' });
    expect(r.clips).toHaveLength(0);
    expect(r.strokes).not.toContain('JOINT');
  });

  it('las bases gobernadas se trazan con huecos de color del halo y una marca con el color de la superficie', () => {
    const r = recorder();
    drawSection(r.ctx, 800, 500, 1, buildScene(model, report.results[0]!), { ...LIGHT_SECTION_PALETTE, joint: 'JOINT', halo: 'HALO', surface: 'SURF' });
    expect(r.dashes).toContainEqual([4, 4]);
    const withoutStrength = recorder();
    const noStrength = { ...report.results[0]!, strength: undefined };
    drawSection(withoutStrength.ctx, 800, 500, 1, buildScene(model, noStrength), { ...LIGHT_SECTION_PALETTE, joint: 'JOINT', halo: 'HALO', surface: 'SURF' });
    expect(withoutStrength.dashes).not.toContainEqual([4, 4]);
  });
});

describe('el informe armado a mano', () => {
  it('trae una entrada por dovela en orden de índice y las leyes de F8.10', () => {
    const slices = m1Report().results[0]!.strength!.slices;
    expect(slices.map((s) => s.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(slices.map((s) => s.law)).toEqual(['barton_bandis', 'shear_normal', 'joint', 'joint', 'anisotropy', 'hoek_brown']);
    expect(m1Model().analysis.strength_state).toBe('residual');
  });
});
