// MB3-E17 E17-6 reabierto en MB3-E18-1: el puente 0.3 (`wallToSlope03.ts`, `anchorsOf`) toma la resistencia al arranque como `design_load / bond_required` del informe y
// NO lee el supuesto `bond_transfer`; en las filas sin `by_stratum` eso es `q_u / FS`, el criterio del puente 0.9. Antes de E18-1 el puente rechazaba todo documento con la
// tabla 6 de FHWA (`bond.ultimate_transfer` = `{table: "fhwa_table_6", soil, density}`, por documento o por fila) con «debe ser un número finito»; ahora la resuelve como
// `_table6` del prototipo. Esta prueba lo fija: con los documentos con la tabla 6, `strength` de cada anclaje = `q_u / FS` con 1e-12 relativo, con `q_u` del supuesto
// `bond_transfer` (o de `bond_transfer_row_{i}`, 1-based, si la fila trae su propia tabla) del informe del motor y FS el `factor_of_safety` de la fila (el de su `bond`, o el
// común de `anchors.bond`). Con `bond_basis: "ultimate"` la resistencia es `q_u`.
//
// Los documentos: ni el fixture del puente (41 documentos con un número en `ultimate_transfer`) ni los ejemplos 0.3 traen la tabla 6, así que salen de
// `crates/ogs-wall/tests/data/mb3_proto_fixture_rows.json` (118 documentos 0.3: 10 con la tabla 6, 22 filas), con el informe del motor de muros (WASM, el mismo `ogs wall`).
// Sin el WASM generado la prueba se omite, como las demás de motor del puente.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { slopeFromWall, wallDocument } from './wallToSlope03';

type Rec = Record<string, any>;
interface FixtureCase {
  id: string;
  input: Rec;
}
const fixture = JSON.parse(readFileSync(new URL('../../../../crates/ogs-wall/tests/data/mb3_proto_fixture_rows.json', import.meta.url), 'utf8')) as { cases: FixtureCase[] };
const TABLE6_CASES = fixture.cases.filter((c) => JSON.stringify(c.input).includes('fhwa_table_6'));

/** Las filas con la tabla 6 que se comparan: 10 documentos, 22 filas (el recuento de E17-6; si el fixture cambia, esta cifra se revisa a conciencia). */
const EXPECTED_DOCS = 10;
const EXPECTED_ROWS = 22;
/** Las filas con su propio `bond_transfer_row_{i}` (la fila trae su propia tabla): 4, en `rows-spt-01` a `03`. */
const EXPECTED_ROW_OVERRIDES = 4;

const relative = (a: number, b: number): number => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)));
const anchorsOf = (slope: Rec): Rec[] => slope.reinforcements.filter((r: Rec) => r.type === 'anchor');

describe.skipIf(!wallWasmBuilt)('puente 0.3: la resistencia al arranque es q_u / FS en las filas con la tabla 6 (MB3-E17 E17-6)', () => {
  it('el fixture trae los documentos con la tabla 6 que la prueba fija (cantidad)', () => {
    expect(TABLE6_CASES).toHaveLength(EXPECTED_DOCS);
  });

  it(`strength = q_u / FS a 1e-12 en ${EXPECTED_ROWS} filas, con q_u de bond_transfer o de bond_transfer_row_{i} del informe`, async () => {
    const wall = (await loadRealWallModule())!;
    let compared = 0;
    let overrides = 0;
    let worst = 0;
    for (const c of TABLE6_CASES) {
      const doc = c.input;
      const report = JSON.parse(wall.wall_design_json(JSON.stringify(wallDocument(doc)))) as Rec;
      const rows = doc.anchors.rows as Rec[];
      expect(report.rows, c.id).toHaveLength(rows.length);
      // el bridge acepta filas no factibles solo con allow_infeasible: aquí solo importa la aritmética de la resistencia
      const slope = slopeFromWall(doc, report, { shear_capacity: 1000, allow_infeasible: true });
      const anchors = anchorsOf(slope);
      expect(anchors, c.id).toHaveLength(rows.length);
      const common = (report.assumptions as Rec[]).find((a) => a.id === 'bond_transfer');
      for (let i = 0; i < rows.length; i += 1) {
        const own = (report.assumptions as Rec[]).find((a) => a.id === `bond_transfer_row_${i + 1}`);
        if (own !== undefined) overrides += 1;
        const qu = (own ?? common)!.value as number;
        const fs = (rows[i]!.bond?.factor_of_safety ?? doc.anchors.bond.factor_of_safety) as number;
        expect(qu, `${c.id} fila ${i + 1}: q_u`).toBeGreaterThan(0);
        expect(fs, `${c.id} fila ${i + 1}: FS`).toBeGreaterThan(0);
        const strength = anchors[i]!.pullout.strength as number;
        const diff = relative(strength, qu / fs);
        worst = Math.max(worst, diff);
        expect(diff, `${c.id} fila ${i + 1}: strength ${strength} frente a q_u/FS ${qu / fs}`).toBeLessThanOrEqual(1e-12);
        // con la base de la resistencia última el puente copia q_u
        const ultimate = anchorsOf(slopeFromWall(doc, report, { shear_capacity: 1000, allow_infeasible: true, bond_basis: 'ultimate' }))[i]!.pullout.strength as number;
        expect(relative(ultimate, qu), `${c.id} fila ${i + 1}: strength última ${ultimate} frente a q_u ${qu}`).toBeLessThanOrEqual(1e-12);
        compared += 1;
      }
    }
    expect(compared).toBe(EXPECTED_ROWS);
    expect(overrides).toBe(EXPECTED_ROW_OVERRIDES);
    expect(worst).toBeLessThanOrEqual(1e-12);
  });

  // MB3-E19-2 (R1-03): la procedencia. En los documentos del repositorio el `q_u` del documento y el del informe coinciden siempre, así que la prueba de arriba no distingue de dónde
  // sale `strength`. Aquí el informe es el de OTRA densidad: el documento A (tabla 6) con el informe del documento B (la misma geometría, otra celda de la tabla 6).
  // `strength` sigue al informe (`design_load / bond_required`, que es `q_u(B) / FS`), no al documento (`q_u(A) / FS`): un puente que leyera la tabla del documento
  // (mutación M5b de R1: `strength = q_u / FS` del documento) no pasa.
  it('strength sigue al informe y no a la tabla 6 del documento: con el informe de otra densidad da q_u(informe) / FS, distinto de q_u(documento) / FS', async () => {
    const wall = (await loadRealWallModule())!;
    /** Otra celda de la tabla 6 (con otro `q_u`) para cada referencia: arena y grava densa (290) o, si ya lo es, arena suelta (100). */
    const other = (ref: Rec): Rec => (ref.soil === 'sand_and_gravel' && ref.density === 'dense' ? { table: 'fhwa_table_6', soil: 'sand', density: 'loose' } : { table: 'fhwa_table_6', soil: 'sand_and_gravel', density: 'dense' });
    let checked = 0;
    for (const c of TABLE6_CASES) {
      const docA = c.input;
      const docB = JSON.parse(JSON.stringify(docA)) as Rec;
      if (typeof docB.anchors.bond.ultimate_transfer === 'object') docB.anchors.bond.ultimate_transfer = other(docB.anchors.bond.ultimate_transfer);
      for (const row of docB.anchors.rows as Rec[]) if (typeof row.bond?.ultimate_transfer === 'object') row.bond.ultimate_transfer = other(row.bond.ultimate_transfer);
      const reportA = JSON.parse(wall.wall_design_json(JSON.stringify(wallDocument(docA)))) as Rec;
      const reportB = JSON.parse(wall.wall_design_json(JSON.stringify(wallDocument(docB)))) as Rec;
      const options = { shear_capacity: 1000, allow_infeasible: true };
      const fromReportB = anchorsOf(slopeFromWall(docA, reportB, options));
      const fromReportA = anchorsOf(slopeFromWall(docA, reportA, options));
      const rows = docA.anchors.rows as Rec[];
      for (let i = 0; i < rows.length; i += 1) {
        const quOf = (report: Rec): number => ((report.assumptions as Rec[]).find((a) => a.id === `bond_transfer_row_${i + 1}`) ?? (report.assumptions as Rec[]).find((a) => a.id === 'bond_transfer'))!.value as number;
        const fs = (rows[i]!.bond?.factor_of_safety ?? docA.anchors.bond.factor_of_safety) as number;
        const quA = quOf(reportA);
        const quB = quOf(reportB);
        expect(relative(quA, quB), `${c.id} fila ${i + 1}: las dos densidades dan un q_u distinto`).toBeGreaterThan(0.05);
        const strengthB = fromReportB[i]!.pullout.strength as number;
        expect(relative(strengthB, quB / fs), `${c.id} fila ${i + 1}: strength ${strengthB} frente a q_u(informe) / FS ${quB / fs}`).toBeLessThanOrEqual(1e-12);
        expect(relative(strengthB, quA / fs), `${c.id} fila ${i + 1}: no debe seguir al documento (${quA / fs})`).toBeGreaterThan(0.05);
        expect(relative(fromReportA[i]!.pullout.strength as number, quA / fs), `${c.id} fila ${i + 1}: con su propio informe sí`).toBeLessThanOrEqual(1e-12);
        checked += 1;
      }
    }
    expect(checked).toBe(EXPECTED_ROWS);
  });
});
