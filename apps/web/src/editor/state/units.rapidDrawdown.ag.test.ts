// WEB-integ · tarea 2: unidades del desembalse rápido (E20b §1).
//  - se convierte como longitud: x e y de `analysis.rapid_drawdown.piezometric_line_before`;
//  - se convierte como esfuerzo: `materials[].drawdown.c_r`;
//  - no cambian: `phi_r` (grados), `method`, `hu`, `bbar` y `bbar_fill` (adimensionales o booleanos).
// Con OGS_BIN (e6bec85b o posterior) el FS es el mismo en SI y en imperial, por método.
import { describe, expect, it } from 'vitest';
import type { Material, Point } from '../../engine/types';
import type { ModelDoc } from '../types';
import { OGS_BIN, engineRun, haveEngine } from './engineRun.testutil';
import { dam, type Json } from './parityCases.rapidDrawdown';
import { UNIT_FACTORS, convertDocUnits } from './units';
import { openOgsJson } from '../../io/ogsJson';

const L = UNIT_FACTORS.length;
const S = UNIT_FACTORS.stress;
const docOf = (m: Json): ModelDoc => openOgsJson(JSON.stringify(m)).doc as ModelDoc;
const before = (d: ModelDoc): readonly Point[] => d.analysis.rapid_drawdown!.piezometric_line_before;

describe('convertDocUnits con desembalse rápido', () => {
  const si = docOf(dam((m) => ((m.analysis as Json).rapid_drawdown = { method: 'usace_2_stage', piezometric_line_before: [[0, 10], [25, 9.5], [50, 8]] })));
  const imp = convertDocUnits(si, 'imperial');

  it('la línea de antes: x e y como longitud, el método intacto', () => {
    expect(before(imp)).toEqual([[0, 10 * L], [25 * L, 9.5 * L], [50 * L, 8 * L]]);
    expect(imp.analysis.rapid_drawdown?.method).toBe('usace_2_stage');
  });

  it('la envolvente R: c_r como esfuerzo y phi_r (grados) sin cambio', () => {
    expect(imp.materials[0]?.drawdown?.c_r).toBeCloseTo(1200 * S, 6);
    expect(imp.materials[0]?.drawdown?.phi_r).toBe(16);
  });

  it('la línea de después (water.piezometric_line) sigue convirtiéndose y γw queda explícito', () => {
    expect(imp.water?.piezometric_line).toEqual([[0, 2 * L], [50 * L, 2 * L]]);
    expect(imp.water?.unit_weight).toBeCloseTo(9.81 * UNIT_FACTORS.unitWeight, 9);
  });

  it('hu, bbar y bbar_fill no se convierten (adimensionales o booleanos)', () => {
    const d = docOf(dam());
    const m0: Material = { ...d.materials[0]!, hu: 0.8, bbar: 0.6, bbar_fill: true };
    const out = convertDocUnits({ ...d, materials: [m0] }, 'imperial').materials[0]!;
    expect(out.hu).toBe(0.8);
    expect(out.bbar).toBe(0.6);
    expect(out.bbar_fill).toBe(true);
  });

  it('no modifica el documento de entrada', () => {
    expect(before(si)).toEqual([[0, 10], [25, 9.5], [50, 8]]);
    expect(si.materials[0]?.drawdown?.c_r).toBe(1200);
  });

  it('ida y vuelta SI → imperial → SI conserva línea, c_r y phi_r (hasta el redondeo)', () => {
    const back = convertDocUnits(imp, 'SI');
    before(back).forEach((p, i) => {
      expect(p[0]).toBeCloseTo(before(si)[i]![0], 9);
      expect(p[1]).toBeCloseTo(before(si)[i]![1], 9);
    });
    expect(back.materials[0]?.drawdown?.c_r).toBeCloseTo(1200, 9);
    expect(back.materials[0]?.drawdown?.phi_r).toBe(16);
    expect(back.analysis.rapid_drawdown?.method).toBe('usace_2_stage');
  });

  it('un desembalse sin material con envolvente (método bbar) también convierte la línea de antes', () => {
    const d = docOf(
      dam((m) => {
        (m.materials as Json[])[0] = { id: 'dam', name: 'Dam', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, bbar: 0.5 };
        (m.analysis as Json).rapid_drawdown = { method: 'bbar', piezometric_line_before: [[0, 10], [50, 10]] };
      }),
    );
    const out = convertDocUnits(d, 'imperial');
    expect(before(out)).toEqual([[0, 10 * L], [50 * L, 10 * L]]);
    expect(out.materials[0]?.bbar).toBe(0.5);
  });
});

describe.skipIf(!haveEngine)(`invariancia SI ⇄ imperial del desembalse rápido, motor real (${OGS_BIN})`, () => {
  const variants: Array<[string, (m: Json) => void]> = [
    ['duncan_3_stage', () => {}],
    ['usace_2_stage', (m) => ((m.analysis as Json).rapid_drawdown = { method: 'usace_2_stage', piezometric_line_before: [[0, 10], [50, 10]] })],
    [
      'bbar',
      (m) => {
        (m.materials as Json[])[0] = { id: 'dam', name: 'Dam', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, bbar: 0.6 };
        (m.analysis as Json).rapid_drawdown = { method: 'bbar', piezometric_line_before: [[0, 10], [50, 10]] };
      },
    ],
  ];
  it.each(variants)('%s: el mismo FS en SI y en imperial (1e-9)', (_name, edit) => {
    // El círculo de la tabla de paridad (solo se valida) no converge con Duncan; este sí, en los tres métodos.
    const d = docOf(dam((m) => { edit(m); (m.analysis as Json).surface = { type: 'circle', xc: 40, yc: 20, r: 20 }; }));
    const a = engineRun(d);
    const b = engineRun(convertDocUnits(d, 'imperial'));
    expect(a.code, a.out).toBe(0);
    expect(b.code, b.out).toBe(0);
    expect(a.results.length).toBeGreaterThan(0);
    for (const r of a.results) {
      const other = b.results.find((x) => x.method === r.method);
      expect(r.fos, `${r.method}: ${r.status}`).not.toBeNull();
      expect(Math.abs((r.fos as number) - (other!.fos as number)), `${r.method}: SI ${r.fos} vs imperial ${other?.fos}`).toBeLessThan(1e-9);
    }
  });
});
