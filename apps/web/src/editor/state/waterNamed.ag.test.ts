// AG WEB-agua (F10.4): el CSV `x,y,v`, las reglas de los puntos y los ids. Los textos coinciden con los del motor (`pore_grid::check_points`).
import { describe, expect, it } from 'vitest';
import { checkPoreGridPoints, freshId, parsePoreGridCsv, piezometricIdError, poreGridIdError, TIN_NO_EXTRAPOLATE_TEXT } from './waterNamed';

describe('parsePoreGridCsv', () => {
  it('lee filas x,y,v con espacios, CRLF, BOM, líneas en blanco y comentarios', () => {
    const r = parsePoreGridCsv('\uFEFF# nivel\r\n0, 0, 5\r\n\r\n10,0,4.5\r\n 5 , 8 ,-3e0\r\n');
    expect(r).toEqual({ ok: true, header: false, points: [[0, 0, 5], [10, 0, 4.5], [5, 8, -3]] });
  });

  it('omite una primera fila de encabezado x,y,v y lo informa', () => {
    const r = parsePoreGridCsv('X,Y,V\n0,0,1\n1,0,2\n0,1,3');
    expect(r).toEqual({ ok: true, header: true, points: [[0, 0, 1], [1, 0, 2], [0, 1, 3]] });
  });

  it('un encabezado que no es x,y,v es un error con su línea (el criterio de la CLI y el wheel)', () => {
    const r = parsePoreGridCsv('# nivel\nx,y,h\n0,0,1\n1,0,2\n0,1,3');
    expect(r).toEqual({ ok: false, errors: ['Línea 2: el encabezado debe ser x,y,v (o no haber encabezado), no «x,y,h».'] });
  });

  it('un encabezado fuera de la primera fila es un error con su número de línea', () => {
    const r = parsePoreGridCsv('x,y,v\n0,0,1\nx,y,v\n1,0,2');
    expect(r).toEqual({ ok: false, errors: ['Línea 3: las columnas x, y, v no son números finitos («x,y,v»).'] });
  });

  it('errores por fila: columnas, valores no numéricos y no finitos, con la línea del archivo', () => {
    const r = parsePoreGridCsv('x,y,v\n0,0\n1,a,2\n2,Infinity,1\n3,3,3,3\n1;2;3');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual([
      'Línea 2: se esperan 3 columnas x,y,v y hay 2.',
      'Línea 3: la columna y no es un número finito («1,a,2»).',
      'Línea 4: la columna y no es un número finito («2,Infinity,1»).',
      'Línea 5: se esperan 3 columnas x,y,v y hay 4.',
      'Línea 6: se esperan 3 columnas x,y,v y hay 1.',
    ]);
  });

  it('una coma decimal parte la fila (no se adivina) y un archivo sin filas se dice', () => {
    expect(parsePoreGridCsv('0,5;1,2').ok).toBe(false);
    expect(parsePoreGridCsv('')).toEqual({ ok: false, errors: ['El archivo no tiene filas x,y,v.'] });
    expect(parsePoreGridCsv('x,y,v\n')).toEqual({ ok: false, errors: ['El archivo no tiene filas x,y,v.'] });
  });
});

describe('checkPoreGridPoints (F10.4)', () => {
  const ok: number[][] = [[0, 0, 1], [10, 0, 2], [0, 10, 3]];
  it('acepta tres puntos no colineales', () => expect(checkPoreGridPoints('g', ok, 'tin', undefined).errors).toEqual([]));
  it('menos de 3 puntos, con el texto del motor', () =>
    expect(checkPoreGridPoints('g', ok.slice(0, 2), 'tin', undefined).errors).toEqual(["la grilla 'g' necesita al menos 3 puntos no colineales, no 2"]));
  it('no finitos', () => expect(checkPoreGridPoints('g', [[0, 0, 1], [1, 0, Number.NaN], [0, 1, 1]], 'tin', undefined).errors).toEqual(["la grilla 'g' tiene valores no finitos"]));
  it('duplicados por (x, y), también con −0', () => {
    expect(checkPoreGridPoints('g', [[0, 0, 1], [0, 0, 2], [1, 1, 3]], 'tin', undefined).errors).toEqual(["la grilla 'g' tiene dos puntos con el mismo (x, y): (0, 0)"]);
    expect(checkPoreGridPoints('g', [[0, 0, 1], [-0, 0, 2], [1, 1, 3]], 'tin', undefined).errors).toHaveLength(1);
  });
  it('todos sobre una recta', () =>
    expect(checkPoreGridPoints('g', [[0, 0, 1], [1, 1, 2], [2, 2, 3], [5, 5, 0]], 'tin', undefined).errors).toEqual([
      "la grilla 'g' tiene todos sus puntos sobre una recta: necesita al menos 3 no colineales",
    ]));
  it('extrapolate solo con tps; tps hasta 2000 puntos', () => {
    expect(checkPoreGridPoints('g', ok, 'tin', 'extrapolate').errors).toEqual([`la grilla 'g': ${TIN_NO_EXTRAPOLATE_TEXT}`]);
    expect(checkPoreGridPoints('g', ok, 'tps', 'extrapolate').errors).toEqual([]);
    const many = Array.from({ length: 2001 }, (_, i) => [i, (i * 7) % 13, 0]);
    expect(checkPoreGridPoints('g', many, 'tps', undefined).errors).toEqual(["la grilla 'g' tiene 2001 puntos y tps admite hasta 2000: usa tin o reduce los puntos"]);
    expect(checkPoreGridPoints('g', many, 'tin', undefined).errors).toEqual([]);
  });
});

describe('ids', () => {
  it('piezométrica: no vacío, distinto de dry y único', () => {
    expect(piezometricIdError('a', ['b'])).toBeNull();
    expect(piezometricIdError('', [])).toMatch(/vacío/);
    expect(piezometricIdError('  ', [])).toMatch(/vacío/);
    expect(piezometricIdError('dry', [])).toMatch(/reservado/);
    expect(piezometricIdError('b', ['b'])).toMatch(/Ya existe/);
  });
  it('grilla: no vacío y único (dry sí vale: solo es reservado en un material)', () => {
    expect(poreGridIdError('dry', [])).toBeNull();
    expect(poreGridIdError('', [])).toMatch(/vacío/);
    expect(poreGridIdError('g', ['g'])).toMatch(/Ya existe/);
  });
  it('freshId evita repetidos y dry', () => {
    expect(freshId('linea', [])).toBe('linea');
    expect(freshId('linea', ['linea', 'linea2'])).toBe('linea3');
    expect(freshId('dry', [])).toBe('dry2');
  });
});
