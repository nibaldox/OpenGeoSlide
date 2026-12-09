import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import examples03 from './examples03';
import { setAt, type Doc } from './form';
import { parseWallError } from './format';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import { expectedText, translateJsonMessage, translateSchemaMessage } from './schemaErrors';

// Errores de esquema de serde (MB-E23, punto 4): los patrones se traducen, la ruta se conserva y ningún texto visible del
// muro lleva los términos en inglés. Los casos de abajo son mensajes reales del motor (`ogs_wall_wasm`, versión 0.7.0).

const ENGLISH = /missing field|unknown field|unknown variant|invalid type|invalid value|invalid length|duplicate field|expected/;

describe('traducción de los patrones de serde', () => {
  it.each([
    ['missing field `id`', 'falta el campo «id»'],
    ['el documento no coincide con el esquema: missing field `format`', 'falta el campo «format»'],
    ['unknown field `bogus`, expected one of `format`, `version`, `units`', 'campo desconocido «bogus»'],
    ['unknown field `zz`, expected one of `from`, `to`, `step`', 'campo desconocido «zz»'],
    ['unknown variant `foo`, expected `rankine` or `coulomb`', 'valor desconocido «foo»; se esperaba «rankine» o «coulomb»'],
    ['unknown variant `cable`, expected `strand` or `bar`', 'valor desconocido «cable»; se esperaba «strand» o «bar»'],
    ['duplicate field `depth`', 'campo repetido «depth»'],
    ['invalid type: string "abc", expected f64', 'tipo no válido: se esperaba un número'],
    ['invalid type: null, expected f64', 'tipo no válido: se esperaba un número'],
    ['invalid type: boolean `true`, expected f64', 'tipo no válido: se esperaba un número'],
    ['invalid type: sequence, expected f64', 'tipo no válido: se esperaba un número'],
    ['invalid type: string "rankine", expected a sequence', 'tipo no válido: se esperaba una lista'],
    ['invalid type: integer `-1`, expected string or map', 'tipo no válido: se esperaba texto o un objeto'],
    ['invalid type: integer `5`, expected a string', 'tipo no válido: se esperaba un texto'],
    ['invalid value: integer `300`, expected u8', 'valor no válido: se esperaba un entero'],
    ['invalid length 3, expected 4', 'longitud no válida (3): se esperaba 4'],
    ['expected a list of numbers or a grid { from, to, step }', 'se esperaba una lista de números o una cuadrícula { from, to, step }'],
  ])('«%s» → «%s»', (engine, spanish) => {
    expect(translateSchemaMessage(engine)).toBe(spanish);
  });

  it('un mensaje en español del motor no cambia («debe ser mayor que 0», «indique una o dos teorías distintas»)', () => {
    expect(translateSchemaMessage('debe ser mayor que 0')).toBe('debe ser mayor que 0');
    expect(translateSchemaMessage('indique una o dos teorías distintas')).toBe('indique una o dos teorías distintas');
  });

  it('un patrón de serde que no conocemos no deja el inglés visible', () => {
    expect(translateSchemaMessage('wall: something strange happened, expected a unicorn')).toBe('el documento no es válido');
  });

  it('las descripciones de tipo: enteros, listas con «or» y las que pasan tal cual', () => {
    expect(expectedText('usize')).toBe('un entero');
    expect(expectedText('i64')).toBe('un entero');
    expect(expectedText('one of `a`, `b` or `c`')).toBe('«a», «b» o «c»');
    expect(expectedText('"opengeoslide-wall"')).toBe('"opengeoslide-wall"');
  });

  it('el error de JSON del motor da la posición en español, sin el detalle en inglés', () => {
    expect(translateJsonMessage('el texto no es un JSON válido: key must be a string at line 1 column 2')).toBe(
      'el texto no es un JSON válido (línea 1, columna 2)',
    );
    expect(translateJsonMessage('el texto no es un JSON válido: EOF while parsing a value')).toBe('el texto no es un JSON válido');
  });
});

describe.skipIf(!wallWasmBuilt)('errores reales del motor, traducidos', () => {
  const craig = (): Doc => JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'craig_ejemplo_6_4')!.text) as Doc;
  const cases: Array<{ name: string; doc: () => Doc; path: string; message: string }> = [
    { name: 'falta meta.id', doc: () => setAt(craig(), 'meta.id', undefined), path: 'meta', message: 'falta el campo «id»' },
    { name: 'campo desconocido en wall', doc: () => setAt(craig(), 'wall.foo', 1), path: 'wall', message: 'campo desconocido «foo»' },
    { name: 'campo desconocido en la raíz', doc: () => setAt(craig(), 'bogus', 1), path: '', message: 'campo desconocido «bogus»' },
    { name: 'texto donde va un número', doc: () => setAt(craig(), 'wall.unit_weight', 'abc'), path: 'wall', message: 'tipo no válido: se esperaba un número' },
    { name: 'booleano donde va un número', doc: () => setAt(craig(), 'wall.stem.height', true), path: 'wall', message: 'tipo no válido: se esperaba un número' },
    { name: 'falta el bloque stem', doc: () => setAt(craig(), 'wall.stem', undefined), path: 'wall', message: 'falta el campo «stem»' },
    { name: 'teoría desconocida', doc: () => setAt(craig(), 'stability.theories', ['foo']), path: 'stability', message: 'valor desconocido «foo»; se esperaba «rankine» o «coulomb»' },
    { name: 'k_h que no es lista ni grilla', doc: () => setAt(craig(), 'seismic', { kh: 'x', methods: ['mononobe_okabe'] }), path: 'seismic', message: 'se esperaba una lista de números o una cuadrícula { from, to, step }' },
    { name: 'método sísmico desconocido', doc: () => setAt(craig(), 'seismic', { kh: { from: 0, to: 0.1, step: 0.05 }, methods: ['foo'] }), path: 'seismic', message: 'valor desconocido «foo»; se esperaba «mononobe_okabe» o «seed_whitman»' },
    { name: 'documento vacío', doc: () => ({}), path: '', message: 'falta el campo «format»' },
  ];

  it.each(cases)('$name: ruta y texto traducidos, sin inglés', async ({ doc, path, message }) => {
    const module = await loadRealWallModule();
    expect(module).not.toBeNull();
    let engineText = '';
    try {
      module!.wall_design_json(JSON.stringify(doc()));
    } catch (error) {
      engineText = String(error instanceof Error ? error.message : error);
    }
    expect(engineText).not.toBe('');
    const view = parseWallError(engineText);
    expect(view.kind).toBe('document');
    expect(view.kind === 'document' ? view.path : null).toBe(path);
    expect(view.kind === 'document' ? view.message : null).toBe(message);
    expect(view.kind === 'document' ? view.message : '').not.toMatch(ENGLISH);
    expect(view.kind === 'document' ? view.raw : '').toMatch(/./);
  });
});

// MB3-E17 E17-1 (C3-7): un `wall` que no es un objeto. El motor lo rechaza con la ruta `wall` y el texto de la 0.1 en las
// tres versiones; la web lo traduce igual en todas (ruta `wall`, sin inglés). Sin tipo de muro no hay formulario: la ruta
// llega al mensaje como texto, sin «Ir al campo» (no hay campo al que ir).
describe.skipIf(!wallWasmBuilt)('wall que no es un objeto: errores reales del motor', () => {
  const example = (file: string): Doc => JSON.parse(examples03[file] ?? WALL_EXAMPLES.find((e) => e.file === file)!.text) as Doc;
  const versions: Array<[string, string]> = [
    ['0.1', 'fhwa_ejemplo_1'],
    ['0.2 cantilever_retaining', 'craig_ejemplo_6_4'],
    ['0.2 earth_thrust', 'kramer_ejemplo_11_1'],
    ['0.2 cantilever_sheet_pile', 'das_tablestaca'],
    ['0.3', 'mb3e_fhwa_ejemplo_1'],
  ];
  const wallValues: Array<[string, unknown, string]> = [
    ['5', 5, 'invalid type: integer `5`, expected un objeto JSON'],
    ['"x"', 'x', 'invalid type: string "x", expected un objeto JSON'],
    ['[]', [], 'invalid type: sequence, expected un objeto JSON'],
    ['null', null, 'invalid type: null, expected un objeto JSON'],
    ['true', true, 'invalid type: boolean `true`, expected un objeto JSON'],
  ];
  const rows = versions.flatMap(([version, file]) => wallValues.map(([label, value, raw]) => ({ version, file, label, value, raw })));

  it.each(rows)('$version con wall = $label: ruta wall y el texto del motor', async ({ file, value, raw }) => {
    const module = await loadRealWallModule();
    expect(module).not.toBeNull();
    let engineText = '';
    try {
      module!.wall_design_json(JSON.stringify(setAt(example(file), 'wall', value)));
    } catch (error) {
      engineText = String(error instanceof Error ? error.message : error);
    }
    expect(engineText).toBe(`InvalidDocument: wall: el documento no coincide con el esquema: ${raw}`);
    const view = parseWallError(engineText);
    expect(view.kind).toBe('document');
    expect(view.kind === 'document' ? view.path : null).toBe('wall');
    expect(view.kind === 'document' ? view.message : null).toBe('tipo no válido: se esperaba un objeto JSON');
    expect(view.kind === 'document' ? view.message : '').not.toMatch(ENGLISH);
    expect(view.kind === 'document' ? view.raw : '').toBe(`el documento no coincide con el esquema: ${raw}`);
  });
});
