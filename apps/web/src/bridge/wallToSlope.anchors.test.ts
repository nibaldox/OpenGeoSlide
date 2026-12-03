// MB-E32.8 y MB-E32.9 (R-3-01, R-3-07): los datos de anclaje del berlinés cuando `anchors.bond.ultimate_transfer` es la tabla 6 de FHWA, y los
// bloqueos del módulo puro por cada causa de `design.feasible = false`. Los informes son los de `ogs wall` sobre los muros `m8_*` de la
// revisión (solo los campos que el puente lee).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TensionReinforcement } from '../engine/types';
import { wallToSlope, type WallToSlopeResult } from './wallToSlope';

const doc = (name: string): Record<string, any> => JSON.parse(readFileSync(new URL(`./fixtures/rmc_${name}.ogw.json`, import.meta.url), 'utf8'));
const REPORTS = JSON.parse(readFileSync(new URL('./fixtures/rmc_m8_reports.json', import.meta.url), 'utf8')) as Record<string, any>;
const row = (r: WallToSlopeResult, id: string) => r.rows.find((x) => x.id === id);
const blocks = (r: WallToSlopeResult) => r.rows.filter((x) => x.status === 'block');

describe('tabla 6 de FHWA en los anclajes (MB-E32.8)', () => {
  it('m8_table6: `ultimate_transfer` es un objeto (tabla 6) y el puente toma q_u del supuesto `bond_transfer` del informe (145 kN/m)', () => {
    const d = doc('m8_table6');
    expect(typeof d.anchors.bond.ultimate_transfer).toBe('object');
    const r = wallToSlope(d, REPORTS.m8_table6);
    expect(blocks(r).map((x) => `${x.id}: ${x.note}`)).toEqual([]);
    const anchors = r.seed!.model.reinforcements as TensionReinforcement[];
    // 145 / FS_b (2) = 72,5 kN/m sobre el bulbo del informe.
    expect(anchors.map((a) => a.pullout)).toEqual([
      { model: 'bond', strength: 72.5, bonded_length: 4.5 },
      { model: 'bond', strength: 72.5, bonded_length: 5 },
    ]);
    expect(row(r, 'anchor-A1')!.note).toContain('145,0 / 2,0 kN/m');
    expect(row(r, 'anchor-A1')!.note).toContain('tabla 6 de FHWA');
  });

  it('con un número, `ultimate_transfer` sigue siendo el del documento y no se lee el supuesto', () => {
    const d = doc('m8_table6');
    d.anchors.bond.ultimate_transfer = 100;
    const r = wallToSlope(d, REPORTS.m8_table6);
    expect(blocks(r)).toEqual([]);
    expect((r.seed!.model.reinforcements as TensionReinforcement[])[0]!.pullout).toMatchObject({ strength: 50 });
    expect(row(r, 'anchor-A1')!.note).not.toContain('tabla 6');
  });

  it('si el informe no trae el supuesto `bond_transfer` (o no es numérico), bloquea por «sin dato» del informe', () => {
    const d = doc('m8_table6');
    for (const assumptions of [[], [{ id: 'bond_transfer', value: 'n/d' }], undefined]) {
      const report = { ...REPORTS.m8_table6, assumptions };
      const r = wallToSlope(d, report);
      expect(r.seed).toBeNull();
      expect(blocks(r).map((x) => [x.id, x.wall, x.note])).toEqual([['anchor-assumptions.bond_transfer', 'sin dato', 'el informe no trae «assumptions.bond_transfer»']]);
    }
  });

  it('un `ultimate_transfer` ausente sigue bloqueando por el documento', () => {
    const d = doc('m8_table6');
    delete d.anchors.bond.ultimate_transfer;
    const r = wallToSlope(d, REPORTS.m8_table6);
    expect(blocks(r).map((x) => [x.id, x.note])).toEqual([['anchor-anchors.bond.ultimate_transfer', 'el documento no trae «anchors.bond.ultimate_transfer»']]);
  });
});

describe('bloqueos del módulo puro por cada causa de no factibilidad (MB-E32.9)', () => {
  const CASES: [string, string, string, string][] = [
    ['m8_cover_min', 'cover_below_min', 'el recubrimiento queda bajo el mínimo', 'anchors.min_cover'],
    ['m8_no_profile', 'no_profile', 'ningún perfil del catálogo resiste el momento', 'anchors.spacing'],
    ['m8_spacing_3b', 'spacing_below_3b', 'el espaciamiento es menor que 3b (Broms)', 'anchors.spacing'],
  ];
  for (const [name, reason, label, goTo] of CASES) {
    it(`${name}: «${reason}» bloquea, con su motivo y el campo al que ir; no se arma el talud`, () => {
      const r = wallToSlope(doc(name), REPORTS[name]);
      expect(r.seed).toBeNull();
      expect(r.blockers).toBe(1);
      expect(row(r, `design-${reason}`)).toMatchObject({ status: 'block', wall: label, goTo });
      expect(row(r, `design-${reason}`)!.note).toContain('el muro no es factible');
    });
  }

  it('m8_bond_max: `bond_exceeds_max` sigue bloqueando por cada anclaje, sin una fila duplicada', () => {
    const r = wallToSlope(doc('m8_bond_max'), REPORTS.m8_bond_max);
    expect(r.seed).toBeNull();
    expect(blocks(r).map((x) => x.id)).toEqual(['anchor-A1-limit', 'anchor-A2-limit']);
  });

  it('`bond_exceeds_max` sin el máximo en el documento igual bloquea (una fila por la causa)', () => {
    const d = doc('m8_bond_max');
    delete d.anchors.bond.max_length;
    const r = wallToSlope(d, REPORTS.m8_bond_max);
    expect(r.seed).toBeNull();
    expect(blocks(r).map((x) => x.id)).toEqual(['design-bond_exceeds_max']);
  });

  it('varias causas a la vez: una fila por cada una; un muro factible no agrega ninguna', () => {
    const report = { ...REPORTS.m8_cover_min, design: { ...REPORTS.m8_cover_min.design, reasons: ['cover_below_min', 'no_profile'] } };
    expect(blocks(wallToSlope(doc('m8_cover_min'), report)).map((x) => x.id)).toEqual(['design-cover_below_min', 'design-no_profile']);
    expect(blocks(wallToSlope(doc('m8_table6'), REPORTS.m8_table6))).toEqual([]);
  });

  it('`feasible = false` sin causas listadas también bloquea', () => {
    const report = { ...REPORTS.m8_table6, design: { ...REPORTS.m8_table6.design, feasible: false, reasons: [] } };
    const r = wallToSlope(doc('m8_table6'), report);
    expect(r.seed).toBeNull();
    expect(blocks(r).map((x) => x.id)).toEqual(['design-infeasible']);
  });
});
