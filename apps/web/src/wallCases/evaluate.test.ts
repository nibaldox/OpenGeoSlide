import { describe, expect, it } from 'vitest';
import { evaluateCase, evaluateCheck, readPath } from './evaluate';
import type { WallCase, WallCaseCheck } from './types';

const report = {
  pressure: { pe: 43.5 },
  loads: { th: [168.5, 172.1] },
  seismic: { rows: [{ kh: 0, kae: 0.3 }, { kh: 0.15, kae: 0.362 }, { kh: 0.2, kae: 0.4 }] },
  stability: { cases: [{ id: 'rankine', normal: 212.2 }, { id: 'coulomb', normal: 220 }] },
  nulo: null,
  texto: 'x',
};

const check = (path: string, published: number, tolerance: number): WallCaseCheck => ({ id: 'X1', label: 'x', unit: '', path, published, tolerance, published_by: 'fuente' });

describe('readPath', () => {
  it('entra en objetos con puntos', () => {
    expect(readPath(report, 'pressure.pe')).toBe(43.5);
  });
  it('elige una posición con [n]', () => {
    expect(readPath(report, 'loads.th[0]')).toBe(168.5);
    expect(readPath(report, 'loads.th[1]')).toBe(172.1);
  });
  it('elige el elemento por un campo con [clave=valor], el número escrito como texto', () => {
    expect(readPath(report, 'seismic.rows[kh=0.15].kae')).toBe(0.362);
    expect(readPath(report, 'stability.cases[id=rankine].normal')).toBe(212.2);
    expect(readPath(report, 'stability.cases[id=coulomb].normal')).toBe(220);
  });
  it('lo que no existe da undefined, sin lanzar', () => {
    for (const p of ['pressure.nada', 'loads.th[2]', 'loads.th[x]', 'seismic.rows[kh=9].kae', 'stability.cases[id=rankine].nada', 'nulo.a', 'texto.a', 'pressure.pe.a', 'loads[0]', 'pressure[id=a]', '']) {
      expect(readPath(report, p), p).toBeUndefined();
    }
  });
});

describe('evaluateCheck', () => {
  it('pasa con |calculado − publicado| / publicado ≤ tolerancia, y da la diferencia con signo', () => {
    const ok = evaluateCheck(check('pressure.pe', 43.6, 0.005), report);
    expect(ok.ok).toBe(true);
    expect(ok.calculated).toBe(43.5);
    expect(ok.diffRel).toBeCloseTo((43.5 - 43.6) / 43.6, 12);
    expect(ok.diffRel).toBeLessThan(0);
  });
  it('no pasa fuera de la tolerancia', () => {
    expect(evaluateCheck(check('pressure.pe', 43.6, 0.001), report).ok).toBe(false);
  });
  it('en el límite exacto pasa', () => {
    expect(evaluateCheck(check('loads.th[0]', 200, 0.25), { loads: { th: [150] } }).ok).toBe(true);
  });
  it('una ruta sin número no cumple y dice por qué', () => {
    for (const path of ['pressure.nada', 'texto', 'nulo']) {
      const r = evaluateCheck(check(path, 1, 0.1), report);
      expect(r.ok, path).toBe(false);
      expect(r.calculated).toBeNull();
      expect(r.diffRel).toBeNull();
      expect(r.message).toContain(path);
    }
  });
  it('un valor no finito no cumple', () => {
    expect(evaluateCheck(check('v', 1, 0.5), { v: Number.POSITIVE_INFINITY }).ok).toBe(false);
  });
});

describe('evaluateCase', () => {
  it('da una fila por check, en su orden', () => {
    const wallCase: WallCase = {
      id: 'c', title: 't', document: 'apps/web/src/wall/examples/x.ogw.json', source: 's', source_note: 'n', excluded: [],
      checks: [check('pressure.pe', 43.6, 0.005), check('loads.th[1]', 172, 0.005)],
    };
    const rows = evaluateCase(wallCase, report);
    expect(rows.map((r) => r.check.path)).toEqual(['pressure.pe', 'loads.th[1]']);
    expect(rows.every((r) => r.ok)).toBe(true);
  });
});
