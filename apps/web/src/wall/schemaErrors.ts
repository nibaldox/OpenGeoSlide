// Traducción de los errores de esquema de serde que llegan del motor de muros (MB-E23, punto 4). Puro: sin DOM.
//
// El motor da el error como «el documento no coincide con el esquema: <mensaje de serde>», con la ruta del objeto donde
// falló (`wall: …`). Los mensajes de serde vienen en inglés; aquí se traducen los patrones que el motor ya produce
// («missing field», «unknown field», «unknown variant», «invalid type», «invalid value», «invalid length», «duplicate
// field» y el «expected …» de los tipos propios). Lo que no es un patrón del esquema (mensajes en español del motor, como
// «debe ser mayor que 0») se deja tal cual. El texto original lo conserva quien llama, para el `title`.

const SCHEMA_PREFIX = 'el documento no coincide con el esquema: ';

/** Descripciones de tipo que serde (y el motor) usan tras «expected». Clave: la descripción tal cual; valor: en español. */
const EXPECTED_TEXT: Readonly<Record<string, string>> = {
  f32: 'un número',
  f64: 'un número',
  'a floating point number': 'un número',
  'a string': 'un texto',
  string: 'un texto',
  'string or map': 'texto o un objeto',
  'a sequence': 'una lista',
  'a map': 'un objeto',
  'a boolean': 'verdadero o falso',
  bool: 'verdadero o falso',
  'a list of numbers or a grid { from, to, step }': 'una lista de números o una cuadrícula { from, to, step }',
};

/** Enteros (`u8`… `usize`, `i8`… `isize`): «un entero». */
const INTEGER_TYPE = /^[ui](8|16|32|64|128|size)$/;

/** Una lista de variantes entre comillas invertidas («`a` or `b`», «`a`, `b` or `c`»): ««a» o «b»». */
function quotedList(text: string): string {
  return text.replace(/`([^`]*)`/g, '«$1»').replace(/^one of /, '').replace(/,? or /g, ' o ');
}

/** Lo que el motor espera tras «expected», en español. Lo que no está en la tabla pasa tal cual. */
export function expectedText(expected: string): string {
  const text = expected.trim().replace(/\.$/, '');
  const known = EXPECTED_TEXT[text];
  if (known !== undefined) return known;
  if (INTEGER_TYPE.test(text)) return 'un entero';
  if (/`/.test(text)) return quotedList(text);
  return text;
}

/** Quita el prefijo del esquema y traduce el mensaje de serde. Un mensaje sin patrón conocido vuelve tal cual. */
export function translateSchemaMessage(text: string): string {
  const body = text.startsWith(SCHEMA_PREFIX) ? text.slice(SCHEMA_PREFIX.length) : text;
  let match: RegExpExecArray | null;
  match = /^missing field `([^`]+)`$/.exec(body);
  if (match) return `falta el campo «${match[1]}»`;
  match = /^unknown field `([^`]+)`(?:, expected .*)?$/.exec(body);
  if (match) return `campo desconocido «${match[1]}»`;
  match = /^duplicate field `([^`]+)`$/.exec(body);
  if (match) return `campo repetido «${match[1]}»`;
  match = /^unknown variant `([^`]+)`, expected (.+)$/.exec(body);
  if (match) return `valor desconocido «${match[1]}»; se esperaba ${expectedText(match[2] ?? '')}`;
  match = /^invalid type: (.*?), expected (.+)$/.exec(body);
  if (match) return `tipo no válido: se esperaba ${expectedText(match[2] ?? '')}`;
  match = /^invalid value: (.*?), expected (.+)$/.exec(body);
  if (match) return `valor no válido: se esperaba ${expectedText(match[2] ?? '')}`;
  match = /^invalid length (\d+), expected (.+)$/.exec(body);
  if (match) return `longitud no válida (${match[1]}): se esperaba ${expectedText(match[2] ?? '')}`;
  match = /^expected (.+)$/.exec(body);
  if (match) return `se esperaba ${expectedText(match[1] ?? '')}`;
  // Un mensaje de serde que no conocemos no llega al texto visible en inglés: se dice en español y el original queda en `title`.
  if (/missing field|unknown (field|variant)|invalid (type|value|length)|duplicate field|expected /.test(body)) {
    return 'el documento no es válido';
  }
  return body;
}

/** Texto de un error de JSON del motor («… at line 1 column 2»): sin el detalle en inglés, con la posición. */
export function translateJsonMessage(text: string): string {
  const at = /at line (\d+) column (\d+)/.exec(text);
  return at ? `el texto no es un JSON válido (línea ${at[1]}, columna ${at[2]})` : 'el texto no es un JSON válido';
}
