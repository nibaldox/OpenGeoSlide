// AG WEB-avisos (F10.8): el aviso de prolongación de la piezométrica se extiende a las líneas con nombre y nombra la línea por su id.
// Es un aviso solo de la web: el motor no emite un código para esto (decisión de W1a).
import { describe, expect, it } from 'vitest';
import type { PiezometricLine } from '../../engine/types';
import type { ModelDoc } from '../types';
import { geotechAdvisories } from './geotech';
import { baseDoc } from './testFixtures';
import { validateLocal } from './validateLocal';

// `baseDoc` va de x = 0 a x = 20 y su línea por defecto (de 0 a 20) cubre todo el ancho.
const withLines = (lines: PiezometricLine[], extra: Partial<NonNullable<ModelDoc['water']>> = {}): ModelDoc => {
  const doc = baseDoc();
  return { ...doc, version: '0.10', water: { ...doc.water, piezometrics: lines, ...extra } } as ModelDoc;
};
const named = (doc: ModelDoc) => geotechAdvisories(doc).filter((a) => a.code === 'editor.piezo_extrapolated' && a.path?.startsWith('/water/piezometrics/'));

describe('prolongación de las líneas con nombre (F10.8)', () => {
  it('una línea con nombre que cubre todo el ancho no avisa', () => {
    expect(named(withLines([{ id: 'a', line: [[0, 2], [20, 2]] }]))).toEqual([]);
    expect(named(withLines([{ id: 'a', line: [[-5, 2], [25, 2]] }]))).toEqual([]);
  });

  it('una línea más corta que el modelo avisa y la nombra por su id, con su rango y el del modelo', () => {
    const [a, ...rest] = named(withLines([{ id: 'colgada', line: [[5, 3], [12, 4]] }]));
    expect(rest).toEqual([]);
    expect(a?.code).toBe('editor.piezo_extrapolated');
    expect(a?.path).toBe('/water/piezometrics/0/line');
    expect(a?.text).toContain('«colgada»');
    expect(a?.text).toContain('x de 5 a 12 m');
    expect(a?.text).toContain('el modelo va de 0 a 20 m');
    expect(a?.text).toContain('horizontal');
    expect(a?.text).not.toContain('piezometric_line');
  });

  it('con dos líneas cortas hay un aviso por línea, cada uno con su id y el índice de su línea; la de cobertura completa no avisa', () => {
    const out = named(withLines([{ id: 'a', line: [[0, 1], [10, 1]] }, { id: 'b', line: [[0, 1], [20, 1]] }, { id: 'c', line: [[8, 2], [20, 2]] }]));
    expect(out.map((x) => x.path)).toEqual(['/water/piezometrics/0/line', '/water/piezometrics/2/line']);
    expect(out[0]?.text).toContain('«a»');
    expect(out[1]?.text).toContain('«c»');
    expect(out.some((x) => x.text.includes('«b»'))).toBe(false);
  });

  it('en unidades imperiales usa ft', () => {
    const doc = { ...withLines([{ id: 'a', line: [[5, 3], [12, 4]] }]), units: 'imperial' } as ModelDoc;
    expect(named(doc)[0]?.text).toContain('x de 5 a 12 ft');
  });

  it('solo avisa del lado que falta: el texto cita el extremo más cercano', () => {
    const a = named(withLines([{ id: 'a', line: [[0, 3], [12, 4]] }]))[0];
    expect(a?.text).toContain('x de 0 a 12');
  });

  it('no avisa si la línea no es válida (menos de 2 puntos o un punto que no es número): ya la rechaza la validación local', () => {
    expect(named(withLines([{ id: 'a', line: [[5, 3]] }]))).toEqual([]);
    expect(named(withLines([{ id: 'a', line: [[5, 3], [Number.NaN, 4]] }]))).toEqual([]);
    expect(named(withLines([{ id: 'a', line: 'x' as unknown as [number, number][] }]))).toEqual([]);
  });

  it('el orden de los puntos no cambia el rango que cita (la línea se ordena por x)', () => {
    expect(named(withLines([{ id: 'a', line: [[12, 4], [5, 3]] }]))[0]?.text).toContain('x de 5 a 12');
  });

  it('la línea por defecto conserva su aviso, sin cambios, y no se confunde con las de nombre', () => {
    const doc = withLines([{ id: 'a', line: [[5, 3], [12, 4]] }], { piezometric_line: [[2, 5], [20, 5]] });
    const all = geotechAdvisories(doc).filter((x) => x.code === 'editor.piezo_extrapolated');
    expect(all.map((x) => x.path)).toEqual(['/water/piezometric_line', '/water/piezometrics/0/line']);
    expect(all[0]?.text).toContain('La línea piezométrica cubre x de 2 a 20 m');
  });

  it('la línea con nombre avisa aunque el modelo no tenga línea por defecto', () => {
    const doc = withLines([{ id: 'a', line: [[5, 3], [12, 4]] }], { piezometric_line: undefined });
    expect(named(doc)).toHaveLength(1);
  });

  it('Diagnósticos (validateLocal) lleva el aviso a la línea con nombre, como incidencia que no bloquea', () => {
    const issues = validateLocal(withLines([{ id: 'colgada', line: [[5, 3], [12, 4]] }])).filter((i) => i.code === 'editor.piezo_extrapolated' && i.path === '/water/piezometrics/0/line');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.severity).not.toBe('error');
    expect(issues[0]?.text).toContain('«colgada»');
  });
});
