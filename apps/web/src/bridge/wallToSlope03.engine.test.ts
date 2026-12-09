// De punta a punta con el motor real (MB3-D3, E6 D-1 y E7): un muro 0.3 con `basal`, `wall.embedment = {method: "given"}` y `wall.shear_capacity` pasa por
// el WASM de muros sobre `wallDocument(doc)` (el documento tal cual), el informe trae `basal` y el puente arma el talud con el largo dado bajo el sello
// y la capacidad. El talud lo corre el motor de taludes. Es la prueba de TypeScript de `test_ogs_wall_acepta_basal_embedment_given_y_capacidad_...`
// de `verification/wall/prototypes/test_mb3_bridge_proto.py`, con el mismo documento.
//
// Con `OGS_V08_ENGINE` definido (y los WASM generados por `scripts/build-wasm.sh`); sin ellos se omite.

import { describe, expect, it } from 'vitest';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { loadRealSlopeModule, slopeWasmBuilt } from './slopeWasm.testutil';
import { slopeFromWall, wallDocument } from './wallToSlope03';

const haveEngines = process.env.OGS_V08_ENGINE !== undefined && slopeWasmBuilt && wallWasmBuilt;
const COARSE = { n_entry: 8, n_exit: 8, n_radius: 8 };

/** `basal_clay_doc()` de Python: tres estratos, arcilla bajo el sello (H = 8 m) con c_u, `basal`, empotramiento dado de 4 m y capacidad de 650 kN/m. */
function basalClayDoc(cu: number | null = 60): Record<string, any> {
  const clay: Record<string, unknown> = { name: 'arcilla', top_depth: 8.0, unit_weight: 18.0, unit_weight_sat: 18.0, friction_angle: 25.0 };
  if (cu !== null) clay.undrained_strength = cu;
  return {
    format: 'opengeoslide-wall',
    version: '0.3',
    units: 'SI',
    meta: { id: 'puente-tres-estratos', title: 'Tres estratos (prueba del puente)' },
    wall: {
      type: 'anchored_wall',
      construction: 'secant_pile',
      height: 8.0,
      profile_spacing: 1.2,
      embedment: { method: 'given', depth: 4.0 },
      shear_capacity: 650.0,
    },
    ground: {
      strata: [
        { name: 'relleno', top_depth: 0.0, unit_weight: 18.0, unit_weight_sat: 20.0, friction_angle: 31.0 },
        { name: 'arena', top_depth: 3.0, unit_weight: 19.5, unit_weight_sat: 20.5, friction_angle: 35.0 },
        clay,
      ],
      water: 'none',
      surcharge: { pressure: 20.0, coefficient: 'ka' },
    },
    anchors: {
      rows: [
        { depth: 1.5, inclination: 20.0 },
        { depth: 5.5, inclination: 15.0 },
      ],
      spacing: 2.0,
      min_cover: 4.5,
      tendon: { type: 'strand', strand_smts: 260.7 },
      bond: { ultimate_transfer: 120.0, factor_of_safety: 2.0, min_length: 4.5, max_length: 25.0, length_step: 0.5 },
      unbonded: { min_length: 4.5, margin: 'auto' },
    },
    structure: { steel_yield: 345.0, allowable_ratio: 0.55 },
    basal: { method: 'das_chang', width: 6.0, length: 20.0, firm_depth: 16.0, condition: 'temporary' },
  };
}

const sheetPile = (slope: any): any => slope.reinforcements.find((r: any) => r.type === 'sheet_pile');

describe.skipIf(!haveEngines)('muro 0.3 con basal, embedment given y shear_capacity, con el motor real (OGS_V08_ENGINE)', () => {
  it('el WASM de muros acepta el documento tal cual, el informe trae basal y el puente arma el talud con el largo dado y la capacidad', async () => {
    const doc = basalClayDoc();
    expect(wallDocument(doc)).toEqual(doc); // al motor le llega el documento tal cual
    const wall = (await loadRealWallModule())!;
    const report = JSON.parse(wall.wall_design_json(JSON.stringify(wallDocument(doc))));
    expect(report.basal).toMatchObject({ method: 'das_chang', condition: 'temporary', ok: true });
    expect(report.basal.fs).toBeGreaterThanOrEqual(report.basal.fs_min);
    expect(report.basal.c_base).toBeCloseTo(60, 9);
    expect(report.basal.mechanism_depth).toBeGreaterThan(0);

    // los campos del puente no cambian las filas del muro: son las del mismo documento sin `basal`, empotramiento ni capacidad
    const plain = basalClayDoc();
    delete plain.basal;
    delete plain.wall.embedment;
    delete plain.wall.shear_capacity;
    const plainReport = JSON.parse(wall.wall_design_json(JSON.stringify(wallDocument(plain))));
    expect(plainReport.basal).toBeUndefined();
    expect(report.rows).toEqual(plainReport.rows);

    // el talud: largo dado bajo el sello (y2 = -4) y capacidad del documento (fuerza = 650)
    const slope = slopeFromWall(doc, report, { search: COARSE });
    const pile = sheetPile(slope);
    expect(pile).toMatchObject({ y1: 8, y2: -4, force: 650, application: 'passive' });
    const real = (await loadRealSlopeModule())!;
    const analysis = JSON.parse(real.analyze_json(JSON.stringify(slope))) as { results: { method: string; status: string; fos: number }[] };
    expect(analysis.results.map((r) => r.method)).toEqual(['bishop', 'spencer', 'morgenstern_price']);
    expect(analysis.results.every((r) => r.status === 'converged' && r.fos > 1)).toBe(true);

    // los parámetros mandan sobre los campos del documento
    const explicit = sheetPile(slopeFromWall(doc, report, { embedment: 2, shear_capacity: 320, search: COARSE }));
    expect(explicit).toMatchObject({ y2: -2, force: 320 });
  }, 120_000);

  it('con basal el motor exige c_u en la arcilla bajo el sello: wallDocument no lo quita', async () => {
    const wall = (await loadRealWallModule())!;
    const doc = basalClayDoc(null);
    expect(() => wall.wall_design_json(JSON.stringify(wallDocument(doc)))).toThrow(/ground\.strata\[2\]\.undrained_strength: falta/);
  });
});
