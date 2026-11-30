import { describe, expect, it } from 'vitest';
import {
  designRows,
  feasibilityText,
  formatNumber,
  loadRows,
  parseWallError,
  type WallAlternative,
  type WallReport,
} from './format';

// Valores reales del informe de FHWA (ejemplo 1, ogs_wall_wasm 0.7.0), redondeados solo al formatear.
const alternative: WallAlternative = {
  spacing: 2.5,
  inclination: 15,
  piles: 40,
  anchors: 80,
  design_load: [436.09012570524084, 445.52724151906364],
  unbonded_length: [5.737210278641188, 4.5],
  bond_length: [9, 9],
  anchor_length: [14.737210278641188, 13.5],
  strands: [3, 3],
  cover: 5.149584988831622,
  section_modulus_required: 997.2093475936969,
  profile: 'W18x40',
  profile_section_modulus: 1120.8751776,
  embedment_min: 1.699352838028656,
  embedment_adopted: 2,
  embedment_fs: 1.9530012930112963,
  feasible: true,
  reasons: [],
};

const report: WallReport = {
  engine: 'ogs-wall 0.7.0',
  document_version: '0.1',
  loads: {
    th: [168.49228600333538, 172.13850755943633],
    reaction: 36.71434790265484,
    m1: 75.6881894823616,
    m23: 65.82836031436787,
    m_max: 75.6881894823616,
    governs: 'm1',
  },
  design: alternative,
  warnings: [],
};

describe('formatNumber', () => {
  it('usa coma decimal con las cifras pedidas', () => {
    expect(formatNumber(168.49228, 1)).toBe('168,5');
    expect(formatNumber(0.5, 2)).toBe('0,50');
    expect(formatNumber(1120.8751776, 0)).toBe('1121');
  });

  it('muestra «—» para lo que no aplica (null) o no es finito', () => {
    expect(formatNumber(null, 1)).toBe('—');
    expect(formatNumber(undefined, 1)).toBe('—');
    expect(formatNumber(Number.NaN, 2)).toBe('—');
    expect(formatNumber(Number.POSITIVE_INFINITY, 2)).toBe('—');
  });
});

describe('parseWallError', () => {
  it('separa la ruta y el mensaje de un error del documento', () => {
    expect(parseWallError('InvalidDocument: format: se esperaba "opengeoslide-wall"')).toEqual({
      kind: 'document',
      code: 'InvalidDocument',
      path: 'format',
      message: 'se esperaba "opengeoslide-wall"',
      raw: 'se esperaba "opengeoslide-wall"',
    });
  });

  it('admite índices de arreglo en la ruta', () => {
    const view = parseWallError('InvalidDocument: anchors.rows[0].depth: debe ser mayor que 0');
    expect(view).toMatchObject({ path: 'anchors.rows[0].depth', message: 'debe ser mayor que 0' });
  });

  it('un error de esquema con «:» en el mensaje conserva la sección como ruta y traduce el mensaje (MB-E23.4)', () => {
    const view = parseWallError('InvalidDocument: wall: el documento no coincide con el esquema: unknown field `x`');
    expect(view).toMatchObject({
      path: 'wall',
      message: 'campo desconocido «x»',
      raw: 'el documento no coincide con el esquema: unknown field `x`',
    });
  });

  it('sin ruta (la raíz no es un objeto), el mensaje va entero y la ruta queda vacía', () => {
    expect(parseWallError('InvalidDocument: el documento debe ser un objeto JSON')).toEqual({
      kind: 'document',
      code: 'InvalidDocument',
      path: '',
      message: 'el documento debe ser un objeto JSON',
      raw: 'el documento debe ser un objeto JSON',
    });
  });

  it('un texto que no es JSON es un error Json; su detalle en inglés no llega al mensaje', () => {
    expect(parseWallError('Json: el texto no es un JSON válido: expected value at line 1 column 0')).toEqual({
      kind: 'document',
      code: 'Json',
      path: '',
      message: 'el texto no es un JSON válido (línea 1, columna 0)',
      raw: 'el texto no es un JSON válido: expected value at line 1 column 0',
    });
  });

  it('un texto sin prefijo conocido se devuelve tal cual', () => {
    expect(parseWallError('El diseño de muros necesita el motor WASM')).toEqual({
      kind: 'text',
      message: 'El diseño de muros necesita el motor WASM',
    });
  });
});

describe('loadRows', () => {
  it('arma las seis filas de cargas con coma decimal y sus unidades', () => {
    const rows = loadRows(report);
    expect(rows.map((row) => row.symbol)).toEqual(['T_H1', 'T_H2', 'R', 'M_1', 'M_23', 'M_máx']);
    expect(rows.map((row) => row.value)).toEqual(['168,5', '172,1', '36,7', '75,7', '65,8', '75,7']);
    expect(rows[0].unit).toBe('kN/m');
    expect(rows[3].unit).toBe('kN·m/m');
  });

  it('dice qué momento gobierna', () => {
    expect(loadRows(report)[5].label).toBe('Momento máximo (gobierna M₁)');
    const m23 = loadRows({ ...report, loads: { ...report.loads, governs: 'm23', m_max: 65.8 } });
    expect(m23[5].label).toBe('Momento máximo (gobierna M₂₃)');
  });
});

describe('designRows', () => {
  it('da dos valores por fila de anclajes y uno para los datos de la pila', () => {
    const rows = designRows(alternative);
    const byName = Object.fromEntries(rows.map((row) => [row.symbol, row]));
    expect(byName.DL.values).toEqual(['436,1', '445,5']);
    expect(byName.L_f.values).toEqual(['5,74', '4,50']);
    expect(byName.L_b.values).toEqual(['9,00', '9,00']);
    expect(byName.torones.values).toEqual(['3', '3']);
    expect(byName.perfil.values).toEqual(['W18x40']);
    expect(byName.S_req.values).toEqual(['997']);
    expect(byName.S_x.values).toEqual(['1121']);
    expect(byName.D_mín.values).toEqual(['1,70']);
    expect(byName.D.values).toEqual(['2,00']);
    expect(byName.FS_D.values).toEqual(['1,953']);
  });

  it('con tendón de barra, los torones y el perfil sin valor se muestran como «—»', () => {
    const rows = designRows({ ...alternative, strands: null, profile: null, profile_section_modulus: null });
    const byName = Object.fromEntries(rows.map((row) => [row.symbol, row]));
    expect(byName.torones.values).toEqual(['—']);
    expect(byName.perfil.values).toEqual(['—']);
    expect(byName.S_x.values).toEqual(['—']);
  });
});

describe('feasibilityText', () => {
  it('una alternativa viable dice «Viable»', () => {
    expect(feasibilityText(alternative)).toBe('Viable');
  });

  it('una no viable enumera sus motivos en español', () => {
    const text = feasibilityText({ ...alternative, feasible: false, reasons: ['bond_exceeds_max', 'no_profile'] });
    expect(text).toBe('No viable: el bulbo supera la longitud máxima; ningún perfil del catálogo resiste el momento');
  });

  it('un código desconocido se muestra tal cual', () => {
    expect(feasibilityText({ ...alternative, feasible: false, reasons: ['codigo_nuevo'] })).toBe('No viable: codigo_nuevo');
  });
});
