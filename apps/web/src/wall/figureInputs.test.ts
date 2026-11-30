import { describe, expect, it, beforeAll } from 'vitest';
import { criticalAngleOf, pressureFigureInput, sectionFigureInput } from './figureInputs';
import type { Doc } from './form';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import type { WallReport } from './types';
import fhwaText from './examples/fhwa_ejemplo_1.ogw.json?raw';
import sinteticoText from './examples/sintetico_s1.ogw.json?raw';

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
