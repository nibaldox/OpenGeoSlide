import { describe, expect, it, beforeAll } from 'vitest';
import { criticalAngleOf, cantileverFigureInput, pressureFigureInput, seismicFigureInput, sectionFigureInput, sheetPileFigureInput } from './figureInputs';
import type { Doc } from './form';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import type { WallCaseId, WallEarthThrustReport, WallReport, WallRetainingReport, WallSheetPileReport } from './types';
import fhwaText from './examples/fhwa_ejemplo_1.ogw.json?raw';
import sinteticoText from './examples/sintetico_s1.ogw.json?raw';
import craigText from './examples/craig_ejemplo_6_4.ogw.json?raw';
import s2Text from './examples/sintetico_s2_muro.ogw.json?raw';
import kramerText from './examples/kramer_ejemplo_11_1.ogw.json?raw';
import dasText from './examples/das_tablestaca.ogw.json?raw';
import s3Text from './examples/sintetico_s3_tablestaca.ogw.json?raw';

let fhwa: WallReport;
let fhwaDoc: Doc;
let s1: WallReport;
let s1Doc: Doc;

beforeAll(async () => {
  const mod = await loadRealWallModule();
  if (!mod) return;
  fhwa = JSON.parse(mod.wall_design_json(fhwaText)) as WallReport;
  fhwaDoc = JSON.parse(fhwaText) as Doc;
  s1 = JSON.parse(mod.wall_design_json(sinteticoText)) as WallReport;
  s1Doc = JSON.parse(sinteticoText) as Doc;
});

describe.skipIf(!wallWasmBuilt)('entradas de las figuras de la Parte 1 con el informe real', () => {
  it('el diagrama toma H, z₁ y z₂ del documento y los quiebres, p_e, p_s, T_H y R del informe', () => {
    const input = pressureFigureInput(fhwa, fhwaDoc);
    expect(input).not.toBeNull();
    expect(input).toEqual({
      h: 10,
      z1: 2.5,
      z2: 6.25,
      za: fhwa.pressure.breaks[0],
      zb: fhwa.pressure.breaks[1],
      pe: fhwa.pressure.pe,
      ps: fhwa.pressure.ps,
      th: [fhwa.loads.th[0], fhwa.loads.th[1]],
      reaction: fhwa.loads.reaction,
    });
  });

  it('la sección toma el empotramiento adoptado, θ, L_f y L_b por fila, χ y el diámetro b del informe y del documento', () => {
    const input = sectionFigureInput(fhwa, fhwaDoc);
    expect(input).not.toBeNull();
    expect(input?.embedment).toBe(fhwa.design.embedment_adopted);
    expect(input?.rows).toEqual([
      { depth: 2.5, inclination: 15, unbonded: fhwa.design.unbonded_length[0], bond: fhwa.design.bond_length[0] },
      { depth: 6.25, inclination: 15, unbonded: fhwa.design.unbonded_length[1], bond: fhwa.design.bond_length[1] },
    ]);
    expect(input?.margin).toBe(fhwa.design.margin);
    expect(input?.shaftDiameter).toBe(0.6);
    expect(input?.h).toBe(10);
  });

  it('el ángulo del plano crítico es la hipótesis critical_plane del informe (61,5° en FHWA, 61° en S1)', () => {
    expect(criticalAngleOf(fhwa)).toBe(61.5);
    expect(sectionFigureInput(fhwa, fhwaDoc)?.criticalAngle).toBe(61.5);
    expect(sectionFigureInput(s1, s1Doc)?.criticalAngle).toBe(61);
  });

  it('las dos figuras usan las profundidades del documento S1 (1,8 m y 5,0 m)', () => {
    const pressure = pressureFigureInput(s1, s1Doc);
    expect(pressure?.z1).toBe(1.8);
    expect(pressure?.z2).toBe(5);
    expect(sectionFigureInput(s1, s1Doc)?.rows.map((r) => r.depth)).toEqual([1.8, 5]);
  });
});

describe.skipIf(!wallWasmBuilt)('entradas de las figuras: datos que faltan', () => {
  it('sin altura en el documento no hay diagrama ni sección', () => {
    const noHeight = JSON.parse(JSON.stringify(fhwaDoc)) as Doc;
    delete (noHeight.wall as Doc).height;
    expect(pressureFigureInput(fhwa, noHeight)).toBeNull();
    expect(sectionFigureInput(fhwa, noHeight)).toBeNull();
  });

  it('sin fila de anclajes, la figura no se arma', () => {
    const noRows = JSON.parse(JSON.stringify(fhwaDoc)) as Doc;
    (noRows.anchors as Doc).rows = [];
    expect(pressureFigureInput(fhwa, noRows)).toBeNull();
  });

  it('sin la hipótesis del plano crítico, la sección no se arma', () => {
    const noPlane = { ...fhwa, assumptions: fhwa.assumptions.filter((a) => a.id !== 'critical_plane') };
    expect(criticalAngleOf(noPlane)).toBeNull();
    expect(sectionFigureInput(noPlane, fhwaDoc)).toBeNull();
  });
});

describe('entradas de las figuras sin motor (informe mínimo a mano)', () => {
  // Solo los campos que leen las funciones: así la correspondencia se prueba aunque el WASM no esté generado.
  const report = {
    pressure: { breaks: [1.2, 4.5], pe: 40, ps: 3 },
    loads: { th: [100, 120], reaction: 30 },
    design: {
      inclination: 12,
      embedment_adopted: 2.2,
      unbonded_length: [5, 4],
      bond_length: [8, 9],
      margin: 2,
    },
    assumptions: [{ id: 'critical_plane', value: 58, kind: 'method', source: 'FHWA §5.3.2' }],
  } as unknown as WallReport;
  const doc = {
    wall: { height: 7, shaft_diameter: 0.5 },
    anchors: { rows: [{ depth: 1.5 }, { depth: 4 }] },
  } as Doc;

  it('el diagrama usa los datos del informe y las profundidades del documento', () => {
    expect(pressureFigureInput(report, doc)).toEqual({
      h: 7,
      z1: 1.5,
      z2: 4,
      za: 1.2,
      zb: 4.5,
      pe: 40,
      ps: 3,
      th: [100, 120],
      reaction: 30,
    });
  });

  it('la sección pone la θ del diseño en cada fila y L_f, L_b por fila', () => {
    expect(sectionFigureInput(report, doc)).toEqual({
      h: 7,
      embedment: 2.2,
      rows: [
        { depth: 1.5, inclination: 12, unbonded: 5, bond: 8 },
        { depth: 4, inclination: 12, unbonded: 4, bond: 9 },
      ],
      criticalAngle: 58,
      margin: 2,
      shaftDiameter: 0.5,
    });
  });

  it('un dato no numérico en el documento deja la figura sin armar', () => {
    const bad = { ...doc, wall: { height: '7', shaft_diameter: 0.5 } } as unknown as Doc;
    expect(pressureFigureInput(report, bad)).toBeNull();
    expect(sectionFigureInput(report, bad)).toBeNull();
  });
});

// ── Figuras de la Parte 2 (MB-WE) ─────────────────────────────────────────────────────────────────────────────

let craig: WallRetainingReport;
let craigDoc: Doc;
let s2: WallRetainingReport;
let s2Doc: Doc;
let kramer: WallEarthThrustReport;
let das: WallSheetPileReport;
let dasDoc: Doc;
let s3: WallSheetPileReport;
let s3Doc: Doc;
let s3Dry: WallSheetPileReport;
let s3DryDoc: Doc;

beforeAll(async () => {
  const mod = await loadRealWallModule();
  if (!mod) return;
  const run = <T,>(text: string): T => JSON.parse(mod.wall_design_json(text)) as T;
  craig = run<WallRetainingReport>(craigText);
  craigDoc = JSON.parse(craigText) as Doc;
  s2 = run<WallRetainingReport>(s2Text);
  s2Doc = JSON.parse(s2Text) as Doc;
  kramer = run<WallEarthThrustReport>(kramerText);
  das = run<WallSheetPileReport>(dasText);
  dasDoc = JSON.parse(dasText) as Doc;
  s3 = run<WallSheetPileReport>(s3Text);
  s3Doc = JSON.parse(s3Text) as Doc;
  // S3 sin agua: el mismo documento con `ground.water` = "none" (el motor lo calcula de nuevo).
  s3DryDoc = JSON.parse(s3Text) as Doc;
  (s3DryDoc.ground as Doc).water = 'none';
  s3Dry = run<WallSheetPileReport>(JSON.stringify(s3DryDoc));
});

describe.skipIf(!wallWasmBuilt)('entradas de la Parte 2 con el informe real', () => {
  it('el muro de Craig toma la geometría del documento, el pasivo, los pesos y las fuerzas del caso por omisión', () => {
    const input = cantileverFigureInput(craig, craigDoc, craig.stability.default_case);
    const row = craig.stability.cases.find((c) => c.id === craig.stability.default_case);
    expect(input).not.toBeNull();
    expect(input).toEqual({
      stemHeight: 5,
      stemThickness: 0.3,
      baseThickness: 0.4,
      toe: 0.95,
      heel: 1.75,
      key: null,
      frontCover: 0,
      passiveDepth: craig.stability.geometry.passive_depth,
      surcharge: 10,
      weights: craig.stability.weights.map((w) => ({ part: w.part, weight: w.weight })),
      forces: {
        activeH: row?.active_h,
        activeV: row?.active_v,
        surchargeH: row?.surcharge_h,
        surchargeV: row?.surcharge_v,
        passiveH: row?.passive_h,
        passiveV: row?.passive_v,
        normal: row?.normal,
      },
    });
  });

  it('la llave de S2 sale del documento; la sobrecarga ausente vale 0', () => {
    const input = cantileverFigureInput(s2, s2Doc, s2.stability.default_case);
    expect(input?.key).toEqual({ depth: 0.4, width: 0.4, offset: 0.8 });
    expect(input?.frontCover).toBe(0.5);
    expect(input?.surcharge).toBe(0);
  });

  it('el selector de caso cambia las fuerzas: cada caso del informe da su fila', () => {
    for (const row of s2.stability.cases) {
      const input = cantileverFigureInput(s2, s2Doc, row.id as WallCaseId);
      expect(input?.forces.activeH).toBe(row.active_h);
      expect(input?.forces.passiveH).toBe(row.passive_h);
      expect(input?.forces.normal).toBe(row.normal);
    }
    const [first, second] = s2.stability.cases;
    if (first.active_h !== second.active_h) {
      expect(cantileverFigureInput(s2, s2Doc, first.id)?.forces.activeH).not.toBe(
        cantileverFigureInput(s2, s2Doc, second.id)?.forces.activeH,
      );
    }
  });

  it('el barrido sísmico de S2 y el de Kramer pasan k_h,lím y cada fila tal cual', () => {
    const table = s2.seismic;
    expect(table).not.toBeNull();
    const input = seismicFigureInput(table!);
    expect(input.khLimit).toBe(table!.kh_limit);
    expect(input.rows).toHaveLength(table!.rows.length);
    input.rows.forEach((r, i) => {
      expect(r).toEqual({
        kh: table!.rows[i].kh,
        status: table!.rows[i].status,
        deltaPae: table!.rows[i].delta_pae,
        deltaPaeHorizontal: table!.rows[i].delta_pae_horizontal,
        deltaPaeSeedWhitman: table!.rows[i].delta_pae_seed_whitman,
      });
    });
    expect(seismicFigureInput(kramer.seismic).rows[0].deltaPaeSeedWhitman).toBe(kramer.seismic.rows[0].delta_pae_seed_whitman);
  });

  it('la tablestaca de Das toma H y el agua del documento; el diagrama, las cotas y el momento del informe', () => {
    const input = sheetPileFigureInput(das, dasDoc);
    expect(input).toEqual({
      retainedHeight: 5,
      waterDepth: 2,
      diagram: das.sheet_pile.diagram,
      embedmentAdopted: das.sheet_pile.embedment_adopted,
      l3: das.sheet_pile.l3,
      l4: das.sheet_pile.l4,
      l5: das.sheet_pile.l5,
      maxMoment: das.sheet_pile.max_moment,
      maxMomentDepth: das.sheet_pile.max_moment_depth,
    });
    expect(input?.maxMoment).toBeCloseTo(209.6, 1);
  });

  it('S3 con agua da la profundidad del agua; S3 sin agua la deja en null', () => {
    expect(sheetPileFigureInput(s3, s3Doc)?.waterDepth).toBe(1.5);
    expect(sheetPileFigureInput(s3Dry, s3DryDoc)?.waterDepth).toBeNull();
    expect(sheetPileFigureInput(s3Dry, s3DryDoc)?.retainedHeight).toBe(4.5);
  });
});

describe.skipIf(!wallWasmBuilt)('entradas de la Parte 2: datos que faltan', () => {
  it('sin caso pedido en el informe, el muro no se arma', () => {
    expect(cantileverFigureInput(s2, s2Doc, 'no_existe' as WallCaseId)).toBeNull();
  });

  it('una llave a medias en el documento deja el muro sin armar', () => {
    const half = JSON.parse(JSON.stringify(s2Doc)) as Doc;
    delete ((half.wall as Doc).key as Doc).width;
    expect(cantileverFigureInput(s2, half, s2.stability.default_case)).toBeNull();
  });

  it('sin altura de la retenida, la tablestaca no se arma', () => {
    const noHeight = JSON.parse(JSON.stringify(dasDoc)) as Doc;
    delete (noHeight.wall as Doc).retained_height;
    expect(sheetPileFigureInput(das, noHeight)).toBeNull();
  });
});

