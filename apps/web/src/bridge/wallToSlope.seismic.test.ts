// MB-E32.5: sismo solo vertical (k_h = 0, k_v ≠ 0) y k_h sin filas del informe (R-1-05, R-3-08). El informe de `ogs wall` de un muro con
// `kh: [0]` y `kv: 0.08` trae una fila con k_h = 0 «ok» y k_h,lím = 0,6205.
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../wall/examples';
import { wallToSlope, type WallToSlopeResult } from './wallToSlope';

const s2 = (): Record<string, unknown> => JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'sintetico_s2_muro')!.text) as Record<string, unknown>;
const withSeismic = (kh: unknown, kv: number): Record<string, unknown> => {
  const doc = s2();
  (doc.seismic as Record<string, unknown>).kh = kh;
  (doc.seismic as Record<string, unknown>).kv = kv;
  return doc;
};
const report = (rows: { kh: number; status: string }[], limit: number | null = 0.6205478354950327) => ({ seismic: { ...(limit === null ? {} : { kh_limit: limit }), rows } });
const row = (r: WallToSlopeResult, id: string) => r.rows.find((x) => x.id === id);
const seed = (r: WallToSlopeResult) => {
  expect(r.blockers, r.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ')).toBe(0);
  return r.seed!;
};

describe('sismo solo vertical (MB-E32.5, R-1-05)', () => {
  const ONLY_ZERO = report([{ kh: 0, status: 'ok' }]);

  it('kh = [0] con k_v = 0,08: el selector ofrece «Solo vertical», nunca «Sin sismo», y el talud lleva k_h = 0 y k_v = −0,08', () => {
    const r = wallToSlope(withSeismic([0], 0.08), ONLY_ZERO);
    expect(r.kh).toMatchObject({ options: [], mode: 'vertical', selected: 0, isDefault: true });
    expect(r.kh!.vertical).toBe(true);
    expect(seed(r).model.analysis.seismic).toEqual({ kh: 0, kv: -0.08 });
    expect(seed(r).origin.seismic).toEqual({ kh: 0, kv: -0.08 });
    expect(row(r, 'seismic')).toBeUndefined();
    expect(row(r, 'kh')).toMatchObject({ status: 'convert', slope: 'Solo vertical (k_h = 0, k_v = −0,080)' });
    expect(row(r, 'kv')).toMatchObject({ status: 'convert', wall: '0,080', slope: '−0,080' });
    expect(JSON.stringify(r.rows)).not.toContain('Sin sismo');
    expect(JSON.stringify(r.rows)).not.toContain('Talud estático');
  });

  it('con k_v = −0,08 el talud lleva k_v = +0,08', () => {
    const r = wallToSlope(withSeismic([0], -0.08), ONLY_ZERO);
    expect(seed(r).model.analysis.seismic).toEqual({ kh: 0, kv: 0.08 });
  });

  it('elegir «Estático» deja el talud sin sismo y la fila nombra el k_v que no se aplica', () => {
    const r = wallToSlope(withSeismic([0], 0.08), ONLY_ZERO, { kh: 0 });
    expect(r.kh).toMatchObject({ mode: 'static', selected: 0, isDefault: false });
    expect(seed(r).model.analysis.seismic == null).toBe(true);
    expect(seed(r).origin.seismic).toBeNull();
    expect(row(r, 'kh')).toMatchObject({ slope: 'Estático (k_h = 0)' });
    expect(row(r, 'kh')!.note).toContain('no se aplica k_v = 0,080 del muro');
  });

  it('elegir «Solo vertical» expresamente da el mismo talud que el valor por omisión', () => {
    const r = wallToSlope(withSeismic([0], 0.08), ONLY_ZERO, { kh: 'vertical' });
    expect(r.kh).toMatchObject({ mode: 'vertical' });
    expect(seed(r).model.analysis.seismic).toEqual({ kh: 0, kv: -0.08 });
    expect(row(r, 'kh')!.note).toContain('con solo la componente vertical');
  });

  it('un barrido desde 0 con k_v ≠ 0 ofrece también «Solo vertical»; el valor por omisión sigue siendo el mayor k_h con solución', () => {
    const rep = report([{ kh: 0, status: 'ok' }, { kh: 0.1, status: 'ok' }, { kh: 0.2, status: 'ok' }]);
    const r = wallToSlope(withSeismic({ from: 0, to: 0.2, step: 0.1 }, 0.05), rep);
    expect(r.kh).toMatchObject({ options: [0.1, 0.2], vertical: true, mode: 'kh', selected: 0.2, isDefault: true });
    const v = wallToSlope(withSeismic({ from: 0, to: 0.2, step: 0.1 }, 0.05), rep, { kh: 'vertical' });
    expect(v.kh).toMatchObject({ mode: 'vertical', isDefault: false });
    expect(seed(v).model.analysis.seismic).toEqual({ kh: 0, kv: -0.05 });
  });

  it('sin k_v (k_v = 0) con kh = [0] sigue siendo un muro sin sismo, sin selector', () => {
    const r = wallToSlope(withSeismic([0], 0), ONLY_ZERO);
    expect(r.kh).toBeNull();
    expect(row(r, 'seismic')).toMatchObject({ wall: 'Sin sismo en el muro', slope: 'Talud estático' });
    expect(seed(r).model.analysis.seismic == null).toBe(true);
  });

  it('si el caso k_h = 0 no tiene solución en el muro, no se ofrece «Solo vertical»', () => {
    const r = wallToSlope(withSeismic([0], 0.08), report([{ kh: 0, status: 'no_solution' }]));
    expect(r.kh).toMatchObject({ vertical: false, mode: 'static' });
    expect(seed(r).model.analysis.seismic == null).toBe(true);
    expect(row(r, 'kh')!.note).toContain('no se aplica k_v = 0,080 del muro');
  });
});

describe('k_h sin filas ni k_h,lím del informe (MB-E32.5, R-3-08)', () => {
  it('sin filas y sin límite no se ofrece ningún k_h > 0: solo el estático, con una nota que lo dice', () => {
    const doc = withSeismic([0.1, 0.75], 0.05);
    for (const rep of [{}, { seismic: {} }, { seismic: { rows: [] } }]) {
      const r = wallToSlope(doc, rep);
      expect(r.kh, JSON.stringify(rep)).toMatchObject({ options: [], excluded: [], unavailable: true, selected: 0, mode: 'static' });
      expect(seed(r).model.analysis.seismic == null).toBe(true);
      expect(row(r, 'kh')!.note).toContain('el informe del muro no trae filas sísmicas ni k_h,lím: solo se ofrece el caso estático');
      expect(row(r, 'kh')!.note).not.toContain('el valor que eligió');
    }
  });

  it('pedir un k_h > 0 sin informe tampoco lo acepta', () => {
    const r = wallToSlope(withSeismic([0.1, 0.75], 0.05), {}, { kh: 0.75 });
    expect(seed(r).model.analysis.seismic == null).toBe(true);
  });

  it('con k_h = [0] y k_v ≠ 0 sin informe no se ofrece nada más que el estático', () => {
    const r = wallToSlope(withSeismic([0], 0.08), {});
    expect(r.kh).toMatchObject({ vertical: false, unavailable: true, mode: 'static' });
    expect(seed(r).model.analysis.seismic == null).toBe(true);
  });

  it('con límite pero sin filas se conserva la lista del documento, filtrada por el límite', () => {
    const r = wallToSlope(withSeismic([0.1, 0.75], 0.05), { seismic: { kh_limit: 0.6 } });
    expect(r.kh).toMatchObject({ options: [0.1], excluded: [0.75], unavailable: false });
  });
});

describe('un solo valor válido (MB-E32.5)', () => {
  it('la nota por omisión no habla de «el valor que eligió»', () => {
    const rep = report([{ kh: 0.1, status: 'ok' }, { kh: 0.7, status: 'no_solution' }]);
    const r = wallToSlope(withSeismic([0.1, 0.7], 0.05), rep);
    expect(r.kh).toMatchObject({ options: [0.1], selected: 0.1, isDefault: true });
    expect(row(r, 'kh')!.note).not.toContain('el valor que eligió');
    expect(row(r, 'kh')!.note).toContain('el único valor del muro con solución');
    // si el usuario lo elige expresamente sí es «el valor que eligió»
    expect(row(wallToSlope(withSeismic([0.1, 0.7], 0.05), rep, { kh: 0.1 }), 'kh')!.note).not.toContain('el valor que eligió');
  });
});
