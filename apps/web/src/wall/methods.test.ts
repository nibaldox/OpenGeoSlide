import { describe, expect, it } from 'vitest';
import { equationBody, METHOD_NAMES, methodName, splitCode } from './methods';

describe('splitCode: el código del contrato va aparte del rótulo', () => {
  it('quita un código al final del rótulo', () => {
    expect(splitCode('Carga de diseño por anclaje (MB-9)')).toEqual({ text: 'Carga de diseño por anclaje', codes: ['MB-9'] });
    expect(splitCode('Diagrama aparente (MB-4): vértices')).toEqual({ text: 'Diagrama aparente: vértices', codes: ['MB-4'] });
    expect(splitCode('Ángulo de la cuña (MV-4b)')).toEqual({ text: 'Ángulo de la cuña', codes: ['MV-4b'] });
  });

  it('varios códigos y códigos con resto entre paréntesis', () => {
    expect(splitCode('Tramo libre adoptado (MB-13 y MB-15)')).toEqual({ text: 'Tramo libre adoptado', codes: ['MB-13', 'MB-15'] });
    expect(splitCode('Empotramiento mínimo sin empuje activo (MB-20, referencia)')).toEqual({
      text: 'Empotramiento mínimo sin empuje activo (referencia)',
      codes: ['MB-20'],
    });
    expect(splitCode('Presión neta, seis puntos (TV-9; presión positiva hacia la excavación)')).toEqual({
      text: 'Presión neta, seis puntos (presión positiva hacia la excavación)',
      codes: ['TV-9'],
    });
  });

  it('código dentro del paréntesis, al final o en medio', () => {
    expect(splitCode('Empotramiento mínimo (Broms sin empuje activo, MB-20)')).toEqual({
      text: 'Empotramiento mínimo (Broms sin empuje activo)',
      codes: ['MB-20'],
    });
    expect(splitCode('Perforación total (objetivo MB-23 con la opción del documento)')).toEqual({
      text: 'Perforación total (objetivo con la opción del documento)',
      codes: ['MB-23'],
    });
    expect(splitCode('Empate cercano (MB-24)')).toEqual({ text: 'Empate cercano', codes: ['MB-24'] });
  });

  it('sin código no cambia el rótulo, y «MB-E16» de un comentario no cuenta', () => {
    expect(splitCode('Momento por pila')).toEqual({ text: 'Momento por pila', codes: [] });
    expect(splitCode('Coeficiente vertical, positivo hacia arriba')).toEqual({ text: 'Coeficiente vertical, positivo hacia arriba', codes: [] });
    expect(splitCode('Punto (MB-E16)').codes).toEqual([]);
  });

  it('el rótulo visible de cualquier dato del informe no contiene un código', () => {
    const labels = [
      'Empotramiento mínimo con empuje activo (MB-19)',
      'Factor de seguridad del empotramiento adoptado (MB-21)',
      'Sensibilidad al redondeo del bulbo (MB-25)',
      'Adhesión equivalente de la cuña, a = c′₂·tan δ_b / tan φ′₂ (MV-4a)',
      'Pesos y momentos por metro de muro (MV-1)',
    ];
    for (const label of labels) expect(splitCode(label).text).not.toMatch(/\b(MB|MV|EM|TV)-\d/);
  });
});

describe('nombres de método y cuerpo de las ecuaciones', () => {
  it('cada código de la tabla tiene su nombre, y un código desconocido se muestra tal cual', () => {
    expect(methodName('MB-19')).toBe('Broms con empuje activo');
    expect(methodName('EM-4')).toBe('Mononobe-Okabe');
    expect(methodName('MV-99')).toBe('MV-99');
    for (const name of Object.values(METHOD_NAMES)) expect(name).not.toMatch(/\b(MB|MV|EM|TV)-\d/);
  });

  it('quita del texto el nombre que ya trae al principio', () => {
    expect(equationBody('EM-4', 'Mononobe-Okabe: ψ = atan[k_h/(1 − k_v)]')).toBe('ψ = atan[k_h/(1 − k_v)]');
    expect(equationBody('MV-3', 'Profundidad del pasivo D_p: hasta la base de la llave')).toBe('hasta la base de la llave');
    expect(equationBody('MV-4a', 'Coulomb, estados correspondientes: K_Ph = K_P,c')).toBe('K_Ph = K_P,c');
  });

  it('sin prefijo, el texto no cambia', () => {
    expect(equationBody('MB-1', 'K_A = tan²(45° − φ′/2)')).toBe('K_A = tan²(45° − φ′/2)');
    expect(equationBody('MV-99', 'texto')).toBe('texto');
  });
});
