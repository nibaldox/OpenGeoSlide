// MB-E33.3 (R-C-01, R-C-04, R-C-07, R-W-07, y la decisión 10 de la lente C): zonas del puente talud → muro.
//   - La zona bajo el fondo va de `x_pie − dir·H` hasta `x_corona + dir·2H` (el mismo extremo retenido que la zona retenida): con la cara
//     inclinada, un estrato bajo la coronación ya no se escapa.
//   - En la tablestaca la zona bajo el fondo tiene profundidad 2H (la ficha suele estar entre 1,2 H y 2 H).
//   - La tablestaca bloquea con `below-none` cuando no hay suelo bajo el fondo, como los otros tipos, y el bloqueo del retenido no lo oculta.
//   - La fila «Otros materiales del talud» nombra los materiales; en la tablestaca, la nota dice que los estratos más allá de 2H no se revisan.
//   - El área de intersección se calcula en coordenadas locales: la clasificación no cambia al trasladar el modelo hasta 1e9.
// Los modelos son los de la lente C (`inclined_clay_under_crest`, `no_below_region`, `sheet_clay_at_102H`) y la W (`capa-0.05`, `precision.mjs`).
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import type { Material, Point, Region } from '../engine/types';
import type { WallKind } from '../wall/types';
import { clipArea, slopeToWall, type BridgeResult } from './slopeToWall';

const SAND: Material = { id: 'sand', name: 'Arena densa', model: 'mohr_coulomb', unit_weight: 19, unit_weight_sat: 21, cohesion: 0, friction_angle: 35 };
const CLAY: Material = { id: 'clay', name: 'Arcilla blanda', model: 'mohr_coulomb', unit_weight: 17, unit_weight_sat: 18.5, cohesion: 12, friction_angle: 16 };
const LOOSE: Material = { id: 'loose', name: 'Arena suelta', model: 'mohr_coulomb', unit_weight: 17, unit_weight_sat: 19.5, cohesion: 0, friction_angle: 26 };

const makeDoc = (id: string, materials: Material[], regions: Region[]): ModelDoc =>
  ({
    format: 'opengeoslide',
    version: '0.3',
    meta: { id, title: `Talud ${id}` },
    units: 'SI',
    materials,
    regions,
    water: null,
    loads: [],
    slope: { direction: 'left_to_right' },
    analysis: { methods: ['bishop'], slices: 50 },
  }) as unknown as ModelDoc;
const shift = (doc: ModelDoc, dx: number, dy: number): ModelDoc =>
  ({ ...doc, regions: doc.regions.map((r) => ({ ...r, polygon: r.polygon.map(([x, y]) => [x + dx, y + dy] as Point) })) }) as ModelDoc;

const KINDS: readonly WallKind[] = ['soldier_pile_lagging', 'cantilever_retaining', 'cantilever_sheet_pile'];
const blockIds = (r: BridgeResult): string[] => r.rows.filter((x) => x.status === 'block').map((x) => x.id);
const row = (r: BridgeResult, id: string) => r.rows.find((x) => x.id === id);

/** C · `inclined_clay_under_crest`: cara 2,5H:1V (H = 6; meseta alta en x ≤ 20, pie en x = 35) y arcilla blanda bajo la coronación (x de 0 a 22, de −10 a 0). */
const inclinedClay = makeDoc('inclined_clay_under_crest', [SAND, CLAY], [
  { material: 'sand', polygon: [[0, 0], [35, 0], [20, 6], [0, 6]] },
  { material: 'clay', polygon: [[0, -10], [22, -10], [22, 0], [0, 0]] },
  { material: 'sand', polygon: [[22, -10], [55, -10], [55, 0], [22, 0]] },
]);

describe('MB-E33.3 · la zona bajo el fondo con la cara inclinada (R-C-01)', () => {
  it('la arcilla blanda bajo la coronación bloquea en los tres tipos, con los nombres de los dos materiales', () => {
    for (const kind of KINDS) {
      const r = slopeToWall(inclinedClay, kind);
      expect(blockIds(r), kind).toContain('below-strata');
      expect(r.patches, kind).toEqual([]);
      const below = row(r, 'below-strata')!;
      expect(below.slope, kind).toContain('«Arena densa»');
      expect(below.slope, kind).toContain('«Arcilla blanda»');
    }
  });

  it('con la cara vertical la zona es la de MB-E32.6: la misma arcilla delante de la zona (a más de H del pie) no bloquea', () => {
    // Cara vertical en x = 20 (H = 6; meseta alta a la izquierda): la zona bajo el fondo va de x = 26 a x = 8. La arcilla de x = 30 a 55 queda fuera.
    const vertical = makeDoc('vertical', [SAND, CLAY], [
      { material: 'sand', polygon: [[0, -10], [0, 6], [20, 6], [20, 0], [28, 0], [28, -10]] },
      { material: 'clay', polygon: [[28, -10], [28, 0], [55, 0], [55, -10]] },
    ]);
    for (const kind of KINDS) expect(blockIds(slopeToWall(vertical, kind)), kind).not.toContain('below-strata');
  });

  it('la misma arcilla bajo la coronación, al otro lado (el talud espejado en x), bloquea igual', () => {
    const mirrored = { ...inclinedClay, regions: inclinedClay.regions.map((r) => ({ ...r, polygon: r.polygon.map(([x, y]) => [-x, y] as Point).reverse() })) } as ModelDoc;
    for (const kind of KINDS) expect(blockIds(slopeToWall(mirrored, kind)), kind).toContain('below-strata');
  });
});

describe('MB-E33.3 · tablestaca: bajo el fondo 2H, `below-none` y la nota de estratos (R-C-04, R-C-07, decisión 10 de C)', () => {
  /** C · `sheet_clay_at_102H`: H = 5; arena hasta `sandBottom` bajo el fondo y arcilla blanda debajo. */
  const sheet = (sandBottom: number) =>
    makeDoc(`sheet_clay_${sandBottom}`, [SAND, CLAY], [
      { material: 'sand', polygon: [[-20, 0], [0, 0], [0, 5], [-20, 5]] },
      { material: 'sand', polygon: [[-20, sandBottom], [20, sandBottom], [20, 0], [-20, 0]] },
      { material: 'clay', polygon: [[-20, sandBottom - 8], [20, sandBottom - 8], [20, sandBottom], [-20, sandBottom]] },
    ]);

  it('arcilla a −1,02 H (−5,1 m) y a −1,8 H (−9 m): bloquea por la zona de 2H, con los nombres y la profundidad', () => {
    for (const bottom of [-5.1, -9]) {
      const r = slopeToWall(sheet(bottom), 'cantilever_sheet_pile');
      expect(blockIds(r), `${bottom}`).toContain('below-strata');
      const below = row(r, 'below-strata')!;
      expect(below.slope, `${bottom}`).toContain('hasta 10,00 m bajo el fondo');
      expect(below.slope, `${bottom}`).toContain('«Arena densa»');
      expect(below.slope, `${bottom}`).toContain('«Arcilla blanda»');
      expect(r.patches).toEqual([]);
    }
  });

  it('la arcilla más allá de 2H (−10,5 m) no bloquea y la fila «Otros materiales» la nombra con la nota de la tablestaca', () => {
    const r = slopeToWall(sheet(-10.5), 'cantilever_sheet_pile');
    expect(blockIds(r)).toEqual([]);
    expect(row(r, 'strata')).toMatchObject({
      status: 'skip',
      slope: '1 material: «Arcilla blanda»',
      note: 'la tablestaca usa un solo suelo a ambos lados; los estratos bajo el fondo más allá de 2H no se revisan',
    });
    expect(r.notCarried).toContain('otros materiales');
  });

  it('los otros dos tipos conservan la profundidad H: la arcilla a −1,02 H no bloquea al berlinés ni al voladizo', () => {
    for (const kind of ['soldier_pile_lagging', 'cantilever_retaining'] as const) {
      expect(blockIds(slopeToWall(sheet(-5.1), kind)), kind).not.toContain('below-strata');
    }
  });

  /** C · `no_below_region`: el único suelo bajo el fondo es una lámina de 1e-7 m: por debajo del umbral 1e-6·H². */
  const noBelow = makeDoc('no_below_region', [SAND], [
    { material: 'sand', polygon: [[0, 0], [20, 0], [20, 6], [0, 6]] },
    { material: 'sand', polygon: [[20, -1e-7], [35, -1e-7], [35, 0], [20, 0]] },
  ]);

  it('sin suelo bajo el fondo la tablestaca bloquea con `below-none`, como los otros tipos', () => {
    for (const kind of KINDS) {
      const r = slopeToWall(noBelow, kind);
      expect(blockIds(r), kind).toContain('below-none');
      expect(row(r, 'below-none'), kind).toMatchObject({ status: 'block', slope: 'sin región', note: 'no hay suelo bajo el fondo de la excavación' });
    }
  });

  it('el bloqueo del suelo retenido no oculta el de bajo el fondo', () => {
    const both = makeDoc('both', [SAND, LOOSE], [
      { material: 'sand', polygon: [[0, 0], [20, 0], [20, 3], [0, 3]] },
      { material: 'loose', polygon: [[0, 3], [20, 3], [20, 6], [0, 6]] },
      { material: 'sand', polygon: [[20, -1e-7], [35, -1e-7], [35, 0], [20, 0]] },
    ]);
    for (const kind of KINDS) {
      const ids = blockIds(slopeToWall(both, kind));
      expect(ids, kind).toContain('retained-strata');
      expect(ids, kind).toContain('below-none');
    }
  });
});

describe('MB-E33.3 · la fila «Otros materiales del talud» nombra los materiales (R-C-07)', () => {
  // La arena llega a −7 m (más abajo de H = 6): la arcilla (de −13 a −7) y la arena suelta (de −20 a −13) quedan fuera de la zona bajo el fondo.
  const far = makeDoc('far', [SAND, CLAY, LOOSE], [
    { material: 'sand', polygon: [[-40, 0], [0, 0], [0, 6], [-40, 6]] },
    { material: 'sand', polygon: [[-40, -7], [40, -7], [40, 0], [-40, 0]] },
    { material: 'clay', polygon: [[-40, -13], [40, -13], [40, -7], [-40, -7]] },
    { material: 'loose', polygon: [[-40, -20], [40, -20], [40, -13], [-40, -13]] },
  ]);

  it('en el berlinés los dos materiales de más abajo se nombran: «2 materiales: «Arcilla blanda» y «Arena suelta»»', () => {
    const r = slopeToWall(far, 'soldier_pile_lagging');
    expect(blockIds(r)).toEqual([]);
    expect(row(r, 'strata')!.slope).toBe('2 materiales: «Arcilla blanda» y «Arena suelta»');
    expect(row(r, 'strata')!.note).toBe('el muro tiene un estrato retenido y uno bajo el fondo');
  });
});

describe('MB-E33.3 · el área en coordenadas locales (R-W-07)', () => {
  it('clipArea de un rectángulo de 14 × 0,05 m da 0,7 en el origen y a 1e9 (la fórmula con coordenadas absolutas daba 0)', () => {
    const rect = (x0: number, y0: number): Point[] => [[x0, y0], [x0 + 14, y0], [x0 + 14, y0 + 0.05], [x0, y0 + 0.05]];
    for (const [dx, dy] of [[0, 0], [500000, 7000000], [1e9, 1e9], [1e9, 1e9 + 1]] as const) {
      const area = clipArea(rect(dx, dy), [dx - 1, dy - 1, dx + 20, dy + 1]);
      expect(area, `${dx},${dy}`).toBeCloseTo(0.7, 4);
    }
  });

  it('un rectángulo de 14 × 0,00001 m a (500000; 7000000) conserva su área (1,4e-4 m², sobre el umbral de 4,9e-5 de H = 7 m)', () => {
    const rect: Point[] = [[500000, 7000000], [500014, 7000000], [500014, 7000000.00001], [500000, 7000000.00001]];
    expect(clipArea(rect, [499990, 6999990, 500030, 7000010])).toBeGreaterThan(1.3e-4);
  });

  /** W · `capa-0.05`: corte de 7 m con una capa débil de 0,05 m justo bajo el fondo (de −0,88 a −0,83). */
  const thin = (d: number) =>
    makeDoc('capa', [SAND, CLAY], [
      { material: 'sand', polygon: [[0, -0.83], [0, 7], [22, 7], [22, 0], [44, 0], [44, -0.83]] },
      { material: 'clay', polygon: [[0, -0.83 - d], [0, -0.83], [44, -0.83], [44, -0.83 - d]] },
      { material: 'sand', polygon: [[0, -11], [0, -0.83 - d], [44, -0.83 - d], [44, -11]] },
    ]);
  const TRASLADOS: readonly (readonly [number, number])[] = [[0, 0], [500000, 7000000], [1e9, 1e9], [1e9, 1e9 + 1]];

  it('invariancia por traslación hasta 1e9: la capa de 0,05 m bloquea en los tres tipos en cada traslado', () => {
    for (const [dx, dy] of TRASLADOS) {
      for (const kind of KINDS) {
        const r = slopeToWall(shift(thin(0.05), dx, dy), kind);
        expect(blockIds(r), `${kind} (${dx}, ${dy})`).toContain('below-strata');
        expect(r.patches, `${kind} (${dx}, ${dy})`).toEqual([]);
      }
    }
  });

  it('invariancia por traslación: la capa de 1e-5 m (1,4e-4 m², sobre el umbral) bloquea a (500000; 7000000), y la de 1e-7 m (1,4e-6) no bloquea en ninguno', () => {
    for (const kind of KINDS) {
      expect(blockIds(slopeToWall(shift(thin(1e-5), 500000, 7000000), kind)), kind).toContain('below-strata');
      for (const [dx, dy] of [[0, 0], [500000, 7000000]] as const) expect(blockIds(slopeToWall(shift(thin(1e-7), dx, dy), kind)), `${kind} ${dx}`).not.toContain('below-strata');
    }
  });

  it('invariancia por traslación: la arcilla bajo la coronación con la cara inclinada y la arcilla a −1,8 H bloquean igual a 1e9', () => {
    const sheet = makeDoc('sheet', [SAND, CLAY], [
      { material: 'sand', polygon: [[-20, 0], [0, 0], [0, 5], [-20, 5]] },
      { material: 'sand', polygon: [[-20, -9], [20, -9], [20, 0], [-20, 0]] },
      { material: 'clay', polygon: [[-20, -17], [20, -17], [20, -9], [-20, -9]] },
    ]);
    for (const [dx, dy] of TRASLADOS) {
      for (const kind of KINDS) expect(blockIds(slopeToWall(shift(inclinedClay, dx, dy), kind)), `${kind} (${dx}, ${dy})`).toContain('below-strata');
      expect(blockIds(slopeToWall(shift(sheet, dx, dy), 'cantilever_sheet_pile')), `sheet (${dx}, ${dy})`).toContain('below-strata');
    }
  });

  it('sin capa débil no bloquea, en cada traslado (los traslados no inventan estratos)', () => {
    const homogeneous = makeDoc('homog', [SAND], [{ material: 'sand', polygon: [[0, -11], [0, 7], [22, 7], [22, 0], [44, 0], [44, -11]] }]);
    for (const [dx, dy] of TRASLADOS) for (const kind of KINDS) expect(blockIds(slopeToWall(shift(homogeneous, dx, dy), kind)), `${kind} (${dx}, ${dy})`).toEqual([]);
  });
});
