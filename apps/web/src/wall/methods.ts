// Métodos por su nombre (MB-F0A, U-13). Los códigos del contrato (MB-n, MV-n, EM-n, TV-n) no se imprimen como texto en la
// página: el rótulo dice el método o la magnitud y el código queda en `title`. Los rótulos de los datos (results.ts,
// results02.ts) conservan su código entre paréntesis; aquí se separa al pintar. Puro, sin DOM.

/** Nombre del método o de la magnitud de cada ecuación del contrato (lo que se ve en la página). */
export const METHOD_NAMES: Readonly<Record<string, string>> = {
  'MB-1': 'Coeficientes de Rankine',
  'MB-2': 'Resultante del diagrama aparente',
  'MB-3': 'Presión máxima del diagrama aparente',
  'MB-4': 'Diagrama aparente de presiones',
  'MB-5': 'Presión de la sobrecarga',
  'MB-6': 'Cargas de los anclajes y reacción del fondo',
  'MB-7': 'Momento del primer tramo',
  'MB-8': 'Momento de los tramos inferiores',
  'MB-9': 'Carga de diseño por anclaje',
  'MB-10': 'Plano crítico',
  'MB-11': 'Largo hasta el plano crítico',
  'MB-12': 'Margen normal al plano crítico',
  'MB-13': 'Tramo libre',
  'MB-14': 'Bulbo de anclaje',
  'MB-15': 'Recubrimiento del bulbo',
  'MB-16': 'Torones por anclaje',
  'MB-17': 'Momento por pila y módulo de sección',
  'MB-18': 'Perfil de la pila',
  'MB-19': 'Broms con empuje activo',
  'MB-20': 'Broms sin empuje activo',
  'MB-21': 'Empotramiento adoptado',
  'MB-22': 'Separación mínima de Broms (s ≥ 3b)',
  'MB-23': 'Óptimo del barrido',
  'MB-24': 'Brecha entre alternativas',
  'MB-25': 'Sensibilidad al redondeo del bulbo',
  'EM-1': 'Rankine',
  'EM-2': 'Coulomb activo',
  'EM-3': 'Coulomb pasivo',
  'EM-4': 'Mononobe-Okabe',
  'EM-5': 'Empuje sísmico incremental',
  'EM-6': 'Seed y Whitman',
  'MV-1': 'Pesos y momentos',
  'MV-2': 'Empuje activo en el talón',
  'MV-2b': 'Sobrecarga sobre el talón',
  'MV-3': 'Profundidad del pasivo',
  'MV-4a': 'Coulomb, estados correspondientes',
  'MV-4b': 'Coulomb, cuña plana',
  'MV-5': 'Deslizamiento',
  'MV-6': 'Volcamiento',
  'TV-1': 'Coeficientes de Rankine y módulo k',
  'TV-2': 'Presiones efectivas en los estratos',
  'TV-3': 'Profundidad de la presión nula',
  'TV-4': 'Empuje y punto de aplicación',
  'TV-5': 'Presión pasiva neta al pie',
  'TV-6': 'Ficha de la tablestaca',
  'TV-7': 'Presiones al pie y punto de giro',
  'TV-8': 'Momento máximo',
  'TV-9': 'Residuos de la presión neta',
};

const CODE = '(?:MB|MV|EM|TV)-\\d+[a-z]?';
const CODES = `${CODE}(?:\\s+y\\s+${CODE})*`;

/** Nombre visible de un código (o el propio código si no está en la tabla). */
export function methodName(id: string): string {
  return METHOD_NAMES[id] ?? id;
}

/**
 * Cuerpo de una ecuación sin el nombre que ya trae al principio: «Rankine: K_A = …» → «K_A = …» (el nombre va aparte).
 * Solo quita un prefijo que empieza por el nombre del método y acaba en «: ».
 */
export function equationBody(id: string, text: string): string {
  const name = METHOD_NAMES[id];
  if (!name) return text;
  const prefix = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^:]*: `);
  const match = prefix.exec(text);
  return match ? text.slice(match[0].length) : text;
}

/**
 * Separa los códigos del contrato de un rótulo. El texto queda con el nombre del método o la magnitud; los códigos van
 * aparte (para `title`). Casos: «Carga de diseño (MB-9)», «Tramo libre (MB-13 y MB-15)», «Broms (MB-20, referencia)»,
 * «Empotramiento (Broms sin empuje activo, MB-20)», «Perforación (objetivo MB-23 con la opción)» y «(TV-9; presión)».
 */
export function splitCode(label: string): { text: string; codes: string[] } {
  const codes: string[] = [];
  const collect = (list: string): void => {
    for (const c of list.match(new RegExp(CODE, 'g')) ?? []) codes.push(c);
  };
  let text = label;
  // (CÓDIGO) o (CÓDIGO, resto) o (CÓDIGO; resto): el resto se conserva entre paréntesis.
  text = text.replace(new RegExp(`\\s*\\((${CODES})(?:[,;]\\s*([^)]*))?\\)`, 'g'), (_m, list: string, rest: string | undefined) => {
    collect(list);
    return rest && rest.trim() !== '' ? ` (${rest.trim()})` : '';
  });
  // (texto, CÓDIGO): el código va al final del paréntesis.
  text = text.replace(new RegExp(`\\s*\\(([^()]*?)[,;]\\s*(${CODES})\\)`, 'g'), (_m, inner: string, list: string) => {
    collect(list);
    return ` (${inner.trim()})`;
  });
  // Un código suelto dentro del texto.
  text = text.replace(new RegExp(`\\s*\\b(${CODES})\\b`, 'g'), (_m, list: string) => {
    collect(list);
    return '';
  });
  return { text: text.replace(/\s{2,}/g, ' ').trim(), codes: [...new Set(codes)] };
}
