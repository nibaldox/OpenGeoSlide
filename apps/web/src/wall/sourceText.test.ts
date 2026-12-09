// MB3-E16 E16-3 y E16-4 (C3-1, C3-2, C3-4) · `SourceText`, la fuente de una hipótesis del berlinés y de la 0.2.
// E16-3: la justificación que el usuario escribe en el documento, y que el motor pega al final de la fuente («; justificación del documento: {texto}», `report.rs`),
// se pinta literal en `span.wall-user-text`: ni `Sub` ni `<code>`. Las 25 justificaciones salen del CLI (lente C3, `p2/justificaciones.json`).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { engineSegments } from './anchored/engineText';
import { ROOT_KEYS, sourceSegments } from './identTokens';
import { cleanSource } from './report/content';
import { SourceText } from './Results';

const MARK = '; justificación del documento: ';
const BASE = 'dato del documento';
const render = (text: string): string => renderToStaticMarkup(createElement(SourceText, { text }));
const unescapeHtml = (html: string): string => html.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const subsOf = (html: string): string[] => [...html.matchAll(/<sub>([^<]*)<\/sub>/g)].map((m) => m[1]!);
const codesOf = (html: string): string[] => [...html.matchAll(/<code>([^<]*)<\/code>/g)].map((m) => m[1]!);

/** Las 25 justificaciones de C3-1: con guion bajo en todas las formas, identificadores, símbolos, comillas y letras no ASCII. */
const JUSTIFICATIONS = [
  'Ensayo de placa a campo',
  'ensayo_a_campo',
  '1_000 kPa',
  'valor_a',
  'x_1',
  'K_2026',
  'según_el_ensayo_de_placa',
  'muro_norte_2',
  'γ_w',
  'δ_a y δ_b',
  'c_a con k_h',
  'ΔP_AE',
  '_privado',
  'a_b c_d',
  'P_ap, FS_b, f_y, z_w',
  'sin fila en la tabla 6',
  'tabla 6, suelo "sand_and_gravel"',
  '«cita» y «cita con espacios»',
  'A_B',
  'caña_sured',
  'örnek_değer',
  'campos: interface.base_adhesion, ground.strata[].x_y',
  'código bond_density_mismatch',
  '1_2_3 y a1_b2',
  'foo_ bar',
];

describe('SourceText: la justificación del usuario va literal (MB3-E16 E16-3)', () => {
  it.each(JUSTIFICATIONS)('«%s»: en span.wall-user-text, sin <sub> ni <code>, y el texto visible es la fuente', (j) => {
    const html = render(`${BASE}${MARK}${j}`);
    expect(html.endsWith(`<span class="wall-user-text">${escapeHtml(j)}</span>`), html).toBe(true);
    const user = html.slice(html.indexOf('<span class="wall-user-text">'));
    expect(user).not.toMatch(/<(sub|code)\b/);
    expect(unescapeHtml(html)).toBe(`${BASE}${MARK}${j}`);
    expect(html.slice(0, html.indexOf('<span class="wall-user-text">'))).toBe(`${BASE}${MARK}`);
  });

  it('lo que va antes de la marca sigue con SourceText: símbolos con <sub> e identificadores en <code>', () => {
    const html = render(`FHWA §5.2.4 (P_ap = 0,65·K_A·γ·H²); dato del documento (interface.base_adhesion), "sand_and_gravel"${MARK}P_ap con medium_dense`);
    const [before, after] = html.split('<span class="wall-user-text">') as [string, string];
    expect(before).toContain('P<sub>ap</sub> = 0,65·K<sub>A</sub>');
    expect(codesOf(before)).toEqual(['interface.base_adhesion', 'sand_and_gravel']);
    expect(after).toBe('P_ap con medium_dense</span>');
  });

  it('sin justificación no hay span; con la marca y el texto vacío, tampoco', () => {
    expect(render('dato del documento (interface.base_adhesion)')).not.toContain('wall-user-text');
    expect(render(`${BASE}${MARK}`)).not.toContain('wall-user-text');
    expect(unescapeHtml(render(`${BASE}${MARK}`))).toBe(`${BASE}${MARK}`);
  });

  it('la primera marca es la del motor: una marca dentro del texto del usuario sigue siendo del usuario', () => {
    const html = render(`${BASE}${MARK}ver ${MARK}x_y`);
    expect(html.match(/wall-user-text/g)).toHaveLength(1);
    expect(unescapeHtml(html)).toBe(`${BASE}${MARK}ver ${MARK}x_y`);
    expect(html.endsWith(`ver ${MARK}x_y</span>`)).toBe(true);
  });
});

// E16-4 (C3-2): los tokens de identificadores los comparte, sin JSX, `identTokens.ts` entre `SourceText` (berlinés y 0.2) y `engineText` (0.3), con el flag `u`:
// las letras no ASCII, los dígitos y las rutas con un campo de una letra ya no se parten a medias.
const CODE_TOKENS = ['builtin_w_shapes', 'broms_with_active', 'table_6', 'a1_b2', 'örnek_değer', 'según_el_ensayo_de_placa', 'ground.strata[].x_y', 'interface.a_b'];
const SYMBOLS = ['P_ap', 'K_A', 'FS_b', 'FS_min', 'γ_w', 'k_h', 'ΔP_AE', 'c_a', 'x_1'];

describe('SourceText: identificadores y símbolos (MB3-E16 E16-4)', () => {
  it.each(CODE_TOKENS)('«%s» va entero en <code>, sin subíndices', (token) => {
    const html = render(`${BASE}: ${token}.`);
    expect(codesOf(html)).toEqual([token]);
    expect(subsOf(html)).toEqual([]);
    expect(unescapeHtml(html)).toBe(`${BASE}: ${token}.`);
  });

  it.each(SYMBOLS)('el símbolo «%s» sigue con <sub> y no va a <code>', (symbol) => {
    const html = render(`${BASE} (${symbol} = 1)`);
    expect(codesOf(html)).toEqual([]);
    const [head, tail] = symbol.split('_') as [string, string];
    expect(html).toContain(`${head}<sub>${tail}</sub>`);
  });

  it('los ocho identificadores y los nueve símbolos juntos, en una misma fuente', () => {
    const html = render(`${CODE_TOKENS.join('; ')}; ${SYMBOLS.join(', ')}`);
    expect(codesOf(html)).toEqual(CODE_TOKENS);
    expect(subsOf(html)).toEqual(['ap', 'A', 'b', 'min', 'w', 'h', 'AE', 'a', '1']);
  });

  it('los identificadores de siempre se ven igual (ASCII, rutas, valores entre comillas)', () => {
    const html = render('tabla 6, suelo "sand_and_gravel", densidad "medium_dense"; ground.strata[].bond_ultimate_transfer, anchors.rows[1].bond.ultimate_transfer.spt_n, interface.base_adhesion');
    expect(codesOf(html)).toEqual(['sand_and_gravel', 'medium_dense', 'ground.strata[].bond_ultimate_transfer', 'anchors.rows[1].bond.ultimate_transfer.spt_n', 'interface.base_adhesion']);
    expect(subsOf(html)).toEqual([]);
  });

  it('las rutas sin «_» y las cifras con «_» quedan como estaban: texto, sin <code>', () => {
    // MB3-E17 E17-3: las rutas sin «_» ya van en <code> cuando su primer segmento es una clave raíz del formato (ver el bloque de E17-3 abajo); lo que no es ruta sigue como texto.
    expect(codesOf(render('ver muro-anclado.md, p. ej. 1.5 y 2.50 kN'))).toEqual([]);
    expect(render('1_000 kPa')).toBe('1<sub>000</sub> kPa');
  });

  it('la 0.3 (engineText) reconoce los mismos ocho identificadores, cada uno entero, con los mismos tokens', () => {
    for (const token of CODE_TOKENS) expect(engineSegments(`el campo ${token} no vale`).filter((s) => s.code).map((s) => s.text), token).toEqual([token]);
  });

  it('los tramos (sourceSegments) unidos son la fuente, sin dividir una palabra: el borde izquierdo lo da la palabra entera, sin lookbehind', () => {
    const text = `ñandú_x.y; Año_nuevo ${CODE_TOKENS.join(' ')} ${SYMBOLS.join(' ')} «a_b_c» _privado café.más`;
    const segs = sourceSegments(text);
    expect(segs.map((s) => s.text).join('')).toBe(text);
    expect(segs.filter((s) => s.code).map((s) => s.text)).toEqual(['ñandú_x.y', ...CODE_TOKENS, 'a_b_c']);
    const code = readFileSync(fileURLToPath(new URL('./identTokens.ts', import.meta.url)), 'utf8').replace(/\/\/.*$/gm, '');
    expect(/\(\?<[!=]/.test(code)).toBe(false);
  });
});

// MB3-E17 E17-4 (C5-1): las marcas combinantes. Un identificador con la tilde descompuesta (NFD: «a» + U+0301) se segmenta igual que en NFC, entero en `<code>`,
// y el texto no se normaliza: se muestra literal.
const MARKED = ['fácil_değer', 'según_el_ensayo_de_placa', 'örnek_değer'];

describe('identificadores con marcas combinantes, NFC y NFD (MB3-E17 E17-4)', () => {
  const forms = MARKED.flatMap((token) => [
    [token, 'NFC', token.normalize('NFC')],
    [token, 'NFD', token.normalize('NFD')],
  ] as const);
  it('la prueba sí usa las dos formas: las NFD tienen más caracteres que las NFC', () => {
    for (const token of MARKED) expect(token.normalize('NFD').length).toBeGreaterThan(token.normalize('NFC').length);
  });
  it.each(forms)('«%s» en %s: un solo tramo `code` con el texto literal, en la fuente y en el texto del motor', (_t, _form, id) => {
    const text = `el campo ${id} no vale; (${id}).`;
    for (const segs of [sourceSegments(text), engineSegments(text)]) {
      expect(segs.map((s) => s.text).join('')).toBe(text);
      expect(segs.filter((s) => s.code).map((s) => s.text)).toEqual([id, id]);
    }
    const html = render(`${BASE}: ${id}.`);
    expect(codesOf(html)).toEqual([id]);
    expect(subsOf(html)).toEqual([]);
    expect(unescapeHtml(html)).toBe(`${BASE}: ${id}.`);
  });
  it('NFD y NFC dan los mismos tramos, uno a uno (el NFD es el NFC descompuesto)', () => {
    const text = `${MARKED.join(' ')} P_ap k_h`;
    const nfc = sourceSegments(text.normalize('NFC'));
    const nfd = sourceSegments(text.normalize('NFD'));
    expect(nfd.map((s) => s.code)).toEqual(nfc.map((s) => s.code));
    expect(nfd.map((s) => s.text.normalize('NFC'))).toEqual(nfc.map((s) => s.text));
  });
  it('un símbolo de una letra con la marca (ñ_x en NFD) sigue con <sub>: la marca no cuenta como segundo carácter', () => {
    const html = render(`${BASE} (${'ñ_x'.normalize('NFD')} = 1)`);
    expect(codesOf(html)).toEqual([]);
    expect(subsOf(html)).toEqual(['x']);
  });
  it('una marca combinante después de la palabra no la parte: «según_x.y» en NFD va entero en <code>', () => {
    const text = `${'según'.normalize('NFD')}_x.y`;
    const segs = sourceSegments(text);
    expect(segs.map((s) => s.text).join('')).toBe(text);
    expect(segs.filter((s) => s.code).map((s) => s.text)).toEqual([text]);
  });
});

// MB3-E17 E17-3 (C3-8, clase de C3-2): una ruta con puntos o corchetes cuyo primer segmento es una clave raíz del formato va en <code> aunque no tenga «_». La lista de claves
// raíz es una sola (`ROOT_KEYS`, `identTokens.ts`) y la comparten `SourceText`, `EngineText` y `cleanSource`.
describe('rutas sin «_» con una clave raíz (MB3-E17 E17-3)', () => {
  const PATHS = ['ground.surcharge', 'stability.passive.depth', 'anchors.rows[1]', 'ground.surcharge.coefficient', 'structure.kind', 'basal.firm_depth', 'meta.id', 'wall.height'];
  it.each(PATHS)('«%s» va entero en <code>, en la fuente y en el texto del motor, y el texto unido es el de entrada', (path) => {
    const text = `dato del documento (${path}), kPa`;
    const html = render(text);
    expect(codesOf(html)).toEqual([path]);
    expect(subsOf(html)).toEqual([]);
    expect(unescapeHtml(html)).toBe(text);
    expect(engineSegments(text).filter((s) => s.code).map((s) => s.text)).toEqual([path]);
    expect(sourceSegments(text).map((s) => s.text).join('')).toBe(text);
  });
  it('la ruta como sujeto de la frase: «ground.surcharge.coefficient: K_A de Rankine…» → ruta en <code> y K con su subíndice', () => {
    const html = render('ground.surcharge.coefficient: K_A de Rankine de cada estrato; stability.passive.depth');
    expect(codesOf(html)).toEqual(['ground.surcharge.coefficient', 'stability.passive.depth']);
    expect(subsOf(html)).toEqual(['A']);
  });
  it.each(['muro-anclado.md', 'docs/empujes-y-muros.md', 'p. ej.', '1.5 m', 'foo.bar', 'rows[1]', 'ej.: x', 'www.ejemplo.com'])('«%s» sigue como texto (el primer segmento no es una clave raíz)', (text) => {
    const html = render(`ver ${text} y ya`);
    expect(codesOf(html)).toEqual([]);
    expect(unescapeHtml(html)).toBe(`ver ${text} y ya`);
  });
  it('los símbolos con subíndice de E16-4 siguen con <sub> junto a una ruta', () => {
    const html = render(`ground.surcharge; ${SYMBOLS.join(', ')}`);
    expect(codesOf(html)).toEqual(['ground.surcharge']);
    expect(subsOf(html)).toEqual(['ap', 'A', 'b', 'min', 'w', 'h', 'AE', 'a', '1']);
  });
  it('una sola lista: las doce claves raíz (las de cleanSource, más structure y basal) van en <code> y cleanSource las quita', () => {
    expect([...ROOT_KEYS].sort()).toEqual(['anchors', 'basal', 'design', 'ground', 'interface', 'meta', 'optimization', 'pile', 'seismic', 'stability', 'structure', 'wall']);
    for (const key of ROOT_KEYS) {
      expect(codesOf(render(`el campo ${key}.zz y ya`)), key).toEqual([`${key}.zz`]);
      expect(engineSegments(`el campo ${key}.zz y ya`).filter((s) => s.code).map((s) => s.text), key).toEqual([`${key}.zz`]);
      expect(cleanSource(`dato del documento (${key}.zz; kPa)`), key).toBe('dato del documento (kPa)');
    }
  });
  it('el texto del motor (0.3) ya cumple la regla: pone en <code> toda ruta (con «_» o con clave raíz); no cambia', () => {
    const codes = (m: string): string[] => engineSegments(m).filter((s) => s.code).map((s) => s.text);
    expect(codes('ground.surcharge, stability.passive.depth y anchors.rows[1] con section.profile')).toEqual(['ground.surcharge', 'stability.passive.depth', 'anchors.rows[1]', 'section.profile']);
    expect(codes('ver muro-anclado.md, p. ej. 1.5 m')).toEqual(['anclado.md']);
  });
});
