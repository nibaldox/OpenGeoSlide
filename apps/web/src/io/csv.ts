// Importación y exportación CSV con papaparse 5.7.1 (X3 §2.8).
//
// Importación: cabecera obligatoria, delimitador automático (`,`, `;`, tabulación), BOM fuera, cabeceras en
// minúsculas. La coma decimal solo se acepta cuando el delimitador NO es la coma (R11).
// Exportación: los textos que empiezan por `= + - @` (o tabulación / retorno) llevan un `'` delante (R10).

import { parse, unparse } from 'papaparse';
import { isPolylineReport, reportCircle } from '../engine/surface';
import { isM1StrengthEntry, isNewLoopLaw } from '../render/joints';
import { analyzedPolyline, methodDetails } from '../report/methodInfo';
import { NO_CRACK_TEXT, crackCsvHeader, hasFace, isNoCrack } from '../report/crackReport';
import { csvRowNote, hasItoMatsui, mobilizedForce, type ForceRecord } from '../report/reinforcementReport';
import type { Material, MethodKind, MethodReport, Point, SliceStrength } from '../engine/types';
import { isImperialUnits } from '../editor/state/units';
import type { ModelDoc } from '../editor/types';
import type { CsvImportResult, ImportIssue } from './types';

const TEXT_COLUMNS = new Set(['capa', 'layer', 'material', 'nombre', 'name', 'id']);
const DECIMAL_COMMA = /^[-+]?\d+,\d+$/;
const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;

/** Tamaño máximo de un CSV importado: 2 MB en UTF-8, igual que el DXF (R5-06). */
export const CSV_MAX_BYTES = 2 * 1024 * 1024;

/** Importa un CSV. `rows` trae las cadenas ya normalizadas (coma decimal → punto cuando corresponde). */
export function parseCsv(text: string): CsvImportResult {
  const issues: ImportIssue[] = [];
  // Cada unidad UTF-16 ocupa al menos 1 byte en UTF-8: pasado el límite en unidades, ya no hace falta codificar.
  if (text.length > CSV_MAX_BYTES || new TextEncoder().encode(text).length > CSV_MAX_BYTES) {
    issues.push({ severity: 'error', text: 'El archivo CSV supera el límite de 2 MB.' });
    return { ok: false, delimiter: '', rows: [], issues };
  }
  const parsed = parse<Record<string, string>>(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text, {
    header: true,
    skipEmptyLines: true,
    delimitersToGuess: [',', ';', '\t'],
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  const delimiter = parsed.meta.delimiter;

  for (const e of parsed.errors) {
    const row = e.row === undefined ? undefined : e.row + 1; // fila de datos, desde 1
    if (e.type === 'Delimiter') {
      issues.push({ severity: 'aviso', text: `No se pudo detectar el delimitador; se usa «${delimiter}».` });
      continue;
    }
    const where = row === undefined ? '' : ` (fila de datos ${row})`;
    issues.push({
      severity: 'error',
      ...(row === undefined ? {} : { line: row + 1 }),
      text: `${e.type === 'FieldMismatch' ? 'Número de columnas incorrecto' : e.message}${where}.`,
    });
  }

  const decimalComma = delimiter !== ',';
  const rows = parsed.data.map((raw) => {
    const row: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      const v = typeof value === 'string' ? value.trim() : '';
      row[key] = decimalComma && !TEXT_COLUMNS.has(key) && DECIMAL_COMMA.test(v) ? v.replace(',', '.') : v;
    }
    return row;
  });

  if (rows.length === 0) {
    issues.push({ severity: 'error', text: 'El archivo CSV no tiene filas de datos.' });
  }
  return { ok: !issues.some((i) => i.severity === 'error'), delimiter, rows, issues };
}

function toNumber(s: string | undefined): number | null {
  if (s === undefined) return null;
  const v = s.trim();
  if (!NUMBER.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function readPoint(row: Record<string, string>, index: number, issues: ImportIssue[]): Point | null {
  const x = toNumber(row.x);
  const y = toNumber(row.y);
  if (x === null || y === null) {
    issues.push({
      severity: 'error',
      line: index + 2,
      text: `Fila de datos ${index + 1}: x e y deben ser números (recibido x «${row.x ?? ''}», y «${row.y ?? ''}»).`,
    });
    return null;
  }
  return [x, y];
}

function missingColumns(result: CsvImportResult, required: string[], issues: ImportIssue[]): boolean {
  const first = result.rows[0];
  if (!first) return true;
  const missing = required.filter((c) => !(c in first));
  if (missing.length > 0) {
    issues.push({ severity: 'error', text: `Falta la columna ${missing.map((m) => `«${m}»`).join(' y ')} en la cabecera.` });
    return true;
  }
  return false;
}

/** Texto de un número con coma decimal, para los mensajes. */
const shown = (n: number): string => String(n).replace('.', ',');

/**
 * Formato `x,y` de la línea piezométrica: debe tener x estrictamente creciente (la misma regla que aplica el motor).
 * Si no, es un error y no se devuelve ningún punto (UX-07).
 */
export function csvToPoints(result: CsvImportResult): { points: Point[]; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  if (!result.ok || missingColumns(result, ['x', 'y'], issues)) return { points: [], issues };
  const points: Point[] = [];
  result.rows.forEach((row, i) => {
    const p = readPoint(row, i, issues);
    if (p) points.push(p);
  });
  if (issues.length > 0) return { points: [], issues };
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1] as Point;
    const cur = points[i] as Point;
    if (!(cur[0] > prev[0])) {
      issues.push({
        severity: 'error',
        line: i + 2,
        text: `La línea piezométrica necesita x estrictamente creciente: en la fila de datos ${i + 1}, x = ${shown(cur[0])} no es mayor que la anterior (${shown(prev[0])}). Ordene o corrija las filas del archivo.`,
      });
      return { points: [], issues };
    }
  }
  return { points, issues };
}

/**
 * Formato `capa,x,y` (una fila por vértice; también se acepta `layer`). Cada tramo de filas consecutivas con la misma
 * capa es un polígono; si repite el primer vértice al final, el cierre se quita. La UI mapea la capa a un material.
 */
export function csvToRegions(result: CsvImportResult): { regions: { layer: string; polygon: Point[] }[]; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  const first = result.rows[0];
  if (!result.ok || !first) return { regions: [], issues };
  const layerKey = 'capa' in first ? 'capa' : 'layer' in first ? 'layer' : null;
  if (layerKey === null) {
    issues.push({ severity: 'error', text: 'Falta la columna «capa» en la cabecera.' });
    return { regions: [], issues };
  }
  if (missingColumns(result, ['x', 'y'], issues)) return { regions: [], issues };

  const regions: { layer: string; polygon: Point[] }[] = [];
  result.rows.forEach((row, i) => {
    const p = readPoint(row, i, issues);
    if (!p) return;
    const layer = row[layerKey] ?? '';
    if (layer === '') {
      issues.push({ severity: 'error', line: i + 2, text: `Fila de datos ${i + 1}: la capa está vacía.` });
      return;
    }
    const last = regions[regions.length - 1];
    if (last && last.layer === layer) last.polygon.push(p);
    else regions.push({ layer, polygon: [p] });
  });
  if (issues.length > 0) return { regions: [], issues };

  for (const r of regions) {
    const a = r.polygon[0];
    const b = r.polygon[r.polygon.length - 1];
    if (r.polygon.length > 3 && a && b && a[0] === b[0] && a[1] === b[1]) r.polygon.pop();
    if (r.polygon.length < 3) {
      issues.push({ severity: 'aviso', text: `La capa «${r.layer}» tiene menos de 3 vértices en un tramo y no forma una región.` });
    }
  }
  return {
    regions: regions.filter((r) => r.polygon.length >= 3),
    issues,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Exportación
// ---------------------------------------------------------------------------------------------------------------

export type CsvCell = string | number | null | undefined;

/** Protege un texto contra la inyección de fórmulas en hojas de cálculo (prefijo `'`). */
export function escapeCsvText(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export interface ToCsvOptions {
  delimiter?: ',' | ';' | '\t';
  /** Coma decimal en los números; solo con delimitador distinto de la coma. */
  decimalComma?: boolean;
  /** Línea de comentario (`# …`) antes de la cabecera. */
  comment?: string;
}

/** Unidades con que se declaran los CSV de resultados (B-04). Sin sistema indicado, SI (igual que el modelo). */
export interface CsvUnits {
  system: 'SI' | 'imperial';
  /** Longitud: `m` o `ft`. */
  length: string;
  /** Peso unitario. */
  unitWeight: string;
  /** Tensión y presión. */
  stress: string;
  /**
   * Texto de la columna `unidades` de cada fila (`SI` o `imperial`). R9-07: ya no hay línea de comentario `#` (sus comas partían la
   * primera fila en Excel y `pandas.read_csv` fallaba); el CSV es RFC 4180 puro y se lee sin opciones.
   */
  label: string;
  /** Descripción legible de las unidades (para la interfaz, no para el CSV). */
  description: string;
}

export function csvUnits(units: string | null | undefined): CsvUnits {
  return isImperialUnits(units)
    ? { system: 'imperial', length: 'ft', unitWeight: 'pcf', stress: 'psf', label: 'imperial', description: 'imperial (ft, pcf, psf)' }
    : { system: 'SI', length: 'm', unitWeight: 'kN/m³', stress: 'kPa', label: 'SI', description: 'SI (m, kN/m³, kPa)' };
}

function formatNumber(n: number, comma: boolean): string {
  if (!Number.isFinite(n)) return '';
  const s = String(n); // representación de ida y vuelta más corta de JS: sin redondeo (E12g)
  return comma ? s.replace('.', ',') : s;
}

/** Tabla → texto CSV. Los números se escriben tal cual; los textos se protegen contra fórmulas. */
export function toCsv(header: string[], rows: CsvCell[][], options: ToCsvOptions = {}): string {
  const delimiter = options.delimiter ?? ',';
  const comma = (options.decimalComma ?? false) && delimiter !== ',';
  const data = rows.map((r) =>
    r.map((c) => {
      if (c === null || c === undefined) return '';
      if (typeof c === 'number') return formatNumber(c, comma);
      return escapeCsvText(c);
    }),
  );
  const body = unparse({ fields: header.map(escapeCsvText), data }, { delimiter, newline: '\r\n', escapeFormulae: false });
  return options.comment === undefined ? body : `${options.comment}\r\n${body}`;
}

/** Coordenadas de las regiones: `capa,x,y` con el id del material como capa. */
export function modelToCsv(doc: ModelDoc, options: ToCsvOptions = {}): string {
  const rows: CsvCell[][] = [];
  for (const region of doc.regions) {
    for (const [x, y] of region.polygon) rows.push([region.material, x, y]);
  }
  return toCsv(['capa', 'x', 'y'], rows, options);
}

/** Piezométrica: `x,y`. */
export function piezoToCsv(doc: ModelDoc, options: ToCsvOptions = {}): string {
  const rows: CsvCell[][] = (doc.water?.piezometric_line ?? []).map(([x, y]) => [x, y]);
  return toCsv(['x', 'y'], rows, options);
}

/** Separador de los códigos de aviso dentro de la celda `avisos` (no es un delimitador CSV). */
export const WARNING_SEPARATOR = '|';

export interface ResultsCsvOptions extends ToCsvOptions {
  /** `doc.units` del modelo calculado (`'SI'`, `'imperial'` o ausente = SI). */
  units?: string | null;
  /**
   * Métodos cuya superficie cruza el muro del que viene el talud (MB-E32.1): su FS no es el de la estabilidad global. Con al menos uno, la tabla
   * de resultados agrega la columna `fs_valido_global` (`no: cruza el muro` o `si`); sin ellos, el CSV no cambia.
   */
  invalidMethods?: readonly MethodKind[];
}

/** Separador entre los pares (ξ; f) de la celda `puntos_interslice` y entre ξ y f (no son delimitadores CSV). */
export const INTERSLICE_PAIR_SEPARATOR = '|';

/** `ξ:f|ξ:f|…` de la función `data_points` de un resultado; `null` si no la usa o no trae los puntos. */
function intersliceCell(r: MethodReport, comma: boolean): string | null {
  const spec = r.interslice;
  if (!spec || spec.function !== 'data_points' || !spec.points || spec.points.length === 0) return null;
  return spec.points.map(([xi, f]) => `${formatNumber(xi, comma)}:${formatNumber(f, comma)}`).join(INTERSLICE_PAIR_SEPARATOR);
}

/**
 * Celdas de la grieta: `x_c`, profundidad y Pw; con `depth ≤ 0` y sin cara («sin grieta», E15l-15) solo el texto en la profundidad. Con la cara cortada
 * (E15m-15, `withFace`) agrega su altura; un corte sin grieta de tracción (`depth` 0 y cara > 0) conserva los números: `x_c`, 0, Pw y la cara.
 */
function crackCsvCells(r: MethodReport, withFace: boolean): CsvCell[] {
  const c = r.tension_crack;
  const face: CsvCell[] = withFace ? [c && hasFace(c) ? (c.face_height as number) : null] : [];
  if (c && isNoCrack(c)) return [null, NO_CRACK_TEXT, null, ...face];
  return [c?.x ?? null, c?.depth ?? null, c?.water_force ?? null, ...face];
}

/**
 * Tabla de FS por método. El FS y `lambda` solo se escriben si el método convergió; `avisos` lleva los códigos del
 * motor separados por `|` (el texto pasa por `toCsv`, que protege contra fórmulas). Las columnas con dimensión llevan
 * la unidad en la cabecera (`xc_m`, `yc_ft`…) y la columna `unidades` (`SI` o `imperial`) repite el sistema en cada fila (B-04, R9-07).
 */
export function resultsToCsv(results: MethodReport[], options: ResultsCsvOptions = {}): string {
  const u = csvUnits(options.units);
  // Columnas que solo existen cuando algún método las necesita: así el CSV de un modelo v0.5 o anterior no cambia byte a byte.
  const withNonCircular = results.some((r) => r.search?.non_circular !== undefined);
  const withSurface = results.some((r) => isPolylineReport(r.surface)) || withNonCircular;
  const withFunction = results.some((r) => r.interslice !== undefined);
  const withF0 = results.some((r) => methodDetails(r).f0 !== undefined);
  // F5.4: la grieta de tracción (`x_c`, profundidad usada y `Pw`) solo agrega columnas cuando algún método la trae; sin grieta el CSV no cambia.
  const withCrack = results.some((r) => r.tension_crack !== undefined);
  // E15m-15: la columna de la cara cortada solo existe si algún método la informa (el motor la omite cuando coincide con la profundidad).
  const withFace = results.some((r) => hasFace(r.tension_crack));
  // R10B-07: con `data_points` la función son sus pares (ξ; f); sin ellos el CSV no identifica la f(ξ) usada.
  const withPoints = results.some((r) => intersliceCell(r, false) !== null);
  // F6.6: pasadas del lazo de Hoek-Brown y estadísticas de búsqueda no circular, solo cuando algún método las informa.
  const withHbPasses = results.some((r) => r.strength?.passes !== undefined);
  // v0.8: con Barton-Bandis, curva o juntas el lazo ya no es solo de Hoek-Brown, y la columna se llama `pasadas_lazo`; sin ellas sigue `pasadas_hb`.
  const passesColumn = results.some((r) => r.strength?.slices.some((s) => isNewLoopLaw(s.law)) ?? false) ? 'pasadas_lazo' : 'pasadas_hb';
  // F7.5: las columnas de la búsqueda global solo existen si algún método trae `non_circular.global`; sin ella el CSV no cambia.
  const withGlobal = results.some((r) => r.search?.non_circular?.global !== undefined);
  // MB-E32.1: con métodos que cruzan el muro, el FS de la tabla no es el de la estabilidad global: la columna lo rotula.
  const withInvalid = (options.invalidMethods?.length ?? 0) > 0;
  // v0.10 (E20b §7): el método del desembalse y la etapa que gobierna, solo si algún método trae `rapid_drawdown`; sin él el CSV no cambia.
  const withDrawdown = results.some((r) => r.rapid_drawdown !== undefined);
  const decimalComma = (options.decimalComma ?? false) && (options.delimiter ?? ',') !== ',';
  const rows: CsvCell[][] = results.map((r) => {
    const circle = reportCircle(r.surface);
    const nc = r.search?.non_circular;
    return [
      r.method,
      r.status,
      r.status === 'converged' ? r.fos : null,
      r.iterations,
      r.status === 'converged' ? r.lambda : null,
      // Una polilínea no tiene centro ni radio: celdas vacías (sus puntos van en el CSV de la superficie).
      circle?.xc ?? null,
      circle?.yc ?? null,
      circle?.r ?? null,
      r.search?.evaluated ?? null,
      r.search?.valid ?? null,
      r.warnings.join(WARNING_SEPARATOR),
      u.label,
      ...(withSurface ? [isPolylineReport(r.surface) ? 'polilinea' : 'circulo'] : []),
      ...(withFunction ? [r.interslice?.function ?? null] : []),
      ...(withPoints ? [intersliceCell(r, decimalComma)] : []),
      ...(withF0 ? [methodDetails(r).f0 ?? null] : []),
      ...(withCrack ? crackCsvCells(r, withFace) : []),
      ...(withHbPasses ? [r.strength?.passes ?? null] : []),
      ...(withNonCircular ? [nc?.seeds ?? null, nc?.evaluated ?? null, nc?.seed_fos ?? null, nc?.polyline_fos ?? null] : []),
      ...(withGlobal
        ? [
            nc?.global?.algorithm ?? null,
            nc?.global?.generated ?? null,
            nc?.global?.eligible ?? null,
            nc?.global?.tension_rejected ?? null,
            nc?.global?.global_fos ?? null,
            nc?.global?.winner ?? null,
          ]
        : []),
      ...(withInvalid ? [options.invalidMethods!.includes(r.method) ? 'no: cruza el muro' : 'si'] : []),
      ...(withDrawdown ? [r.rapid_drawdown?.method ?? null, r.rapid_drawdown?.governing_stage ?? null] : []),
    ];
  });
  const header = [
    'metodo',
    'estado',
    'fs',
    'iteraciones',
    'lambda',
    `xc_${u.length}`,
    `yc_${u.length}`,
    `r_${u.length}`,
    'evaluadas',
    'validas',
    'avisos',
    'unidades',
    ...(withSurface ? ['superficie'] : []),
    ...(withFunction ? ['funcion_interslice'] : []),
    ...(withPoints ? ['puntos_interslice'] : []),
    ...(withF0 ? ['f0'] : []),
    ...(withCrack ? crackCsvHeader(options.units, withFace) : []),
    ...(withHbPasses ? [passesColumn] : []),
    ...(withNonCircular ? ['semillas_nc', 'evaluadas_nc', 'fs_semilla', 'fs_polilinea'] : []),
    ...(withGlobal
      ? ['global_algoritmo', 'global_generados', 'global_elegibles', 'global_rechazados_traccion', 'global_fs', 'global_ganador']
      : []),
    ...(withInvalid ? ['fs_valido_global'] : []),
    ...(withDrawdown ? ['desembalse_metodo', 'desembalse_etapa_gobierna'] : []),
  ];
  return toCsv(header, rows, options);
}

/**
 * Desembalse rápido (v0.10, E20b §7): una fila por etapa de cada método que trae `rapid_drawdown`, con los datos del método repetidos en cada fila (como `fs`
 * en el CSV de fuerzas): `metodo,metodo_desembalse,etapa,estado,fs,iteraciones,gobierna,fs_final,etapa_gobierna,dovelas_drenadas,kc_acotado,kc_recurso,
 * u_recortada,peso_linea_antes,unidades`. `metodo`, `metodo_desembalse` y `estado` llevan el valor del formato; `gobierna` es `si` o `no`; `fs` solo si la etapa
 * convergió; `fs_final` y `etapa_gobierna` quedan vacíos cuando la etapa que gobierna no convergió; `peso_linea_antes` es `si` o `no`, o vacío si el informe es
 * de un motor que no trae el campo (E20m §6). Sin `rapid_drawdown` en ningún método, solo la cabecera.
 */
export function rapidDrawdownToCsv(results: readonly MethodReport[], options: ResultsCsvOptions = {}): string {
  const u = csvUnits(options.units);
  const rows: CsvCell[][] = [];
  for (const r of results) {
    const rd = r.rapid_drawdown;
    if (!rd) continue;
    const soil = typeof rd.soil_weight_before_line === 'boolean' ? (rd.soil_weight_before_line ? 'si' : 'no') : null;
    for (const s of rd.stages) {
      rows.push([
        r.method, rd.method, s.stage, s.status, s.status === 'converged' ? s.fos : null, s.iterations, rd.governing_stage === s.stage ? 'si' : 'no',
        rd.fos_final, rd.governing_stage, rd.drained_slices, rd.kc_clamped, rd.kc_fallback, rd.u_clipped, soil, u.label,
      ]);
    }
  }
  return toCsv(
    ['metodo', 'metodo_desembalse', 'etapa', 'estado', 'fs', 'iteraciones', 'gobierna', 'fs_final', 'etapa_gobierna', 'dovelas_drenadas', 'kc_acotado', 'kc_recurso', 'u_recortada', 'peso_linea_antes', 'unidades'],
    rows,
    options,
  );
}

/**
 * Filas `[método, estado, n, x, y]` de una superficie **polilínea**: un punto del informe por fila (la polilínea ajustada al terreno,
 * sin redondear). Vacío con un círculo, cuya superficie se exporta con los puntos de la base de las dovelas.
 */
export function polylineSurfaceRows(r: MethodReport): CsvCell[][] {
  if (!isPolylineReport(r.surface)) return [];
  return (analyzedPolyline(r) ?? []).map(([x, y], i) => [r.method, r.status, i + 1, x, y]);
}

/**
 * Puntos de la base de las dovelas por método: `metodo,estado,punto,x_<unidad>,y_<unidad>,unidades`.
 * Es el CSV de **resultados** (superficie crítica), distinto del CSV de geometría que se importa (`capa,x,y`).
 */
export function surfaceToCsv(rows: CsvCell[][], options: ResultsCsvOptions = {}): string {
  const u = csvUnits(options.units);
  return toCsv(['metodo', 'estado', 'punto', `x_${u.length}`, `y_${u.length}`, 'unidades'], rows.map((r) => [...r, u.label]), options);
}

export interface SlicesCsvOptions extends ResultsCsvOptions {
  /** Materiales del modelo (opcional): permite distinguir `mohr_coulomb` de `undrained` en las dovelas lineales cuando el informe trae `strength`. */
  materials?: readonly Pick<Material, 'model'>[];
}

/**
 * Tabla CSV por dovela (F6.6, F6.13): geometría, peso, resistencia instantánea (`cohesion`, `tan_phi`) y presión de poros de cada dovela.
 * Las columnas nuevas (`ley`, `normal_stress_<unidad>`, `vertical_stress_<unidad>` y `ocr`) solo aparecen cuando algún método del informe
 * trae `strength`, de modo que el CSV de un modelo v0.5 o anterior no incluye columnas de v0.6.
 *
 * v0.8 (F8.10, F8.11 W-B): si el informe trae entradas de las leyes nuevas (`barton_bandis`, `shear_normal`, `joint`, `anisotropy`, o el `factor` de
 * `shansep`), el CSV agrega al final, en este orden, `familia` (la familia de juntas que gobierna la base, empezando en 1 como `dovela`),
 * `fraccion_roca` (el peso t de la roca, de 0 a menos de 1), `sigma_n_<unidad>` (el σ′n de la base en la última pasada del lazo, de toda ley que lo
 * informe) y `factor` (el de la moduladora). Sin esas entradas el CSV es el de la v0.6.0, byte a byte.
 */
export function slicesToCsv(results: readonly MethodReport[], options: SlicesCsvOptions = {}): string {
  const u = csvUnits(options.units);
  const line = u.system === 'imperial' ? 'lbf_ft' : 'kn_m';
  const stress = u.system === 'imperial' ? 'psf' : 'kpa';
  const withStrength = results.some((r) => r.strength !== undefined);
  const withNormal = results.some((r) => r.strength?.slices.some((s) => s.law === 'hoek_brown') ?? false);
  const withShansep = results.some((r) => r.strength?.slices.some((s) => s.law === 'shansep') ?? false);
  const withM1 = results.some((r) => r.strength?.slices.some(isM1StrengthEntry) ?? false);
  // v0.10 (F10.8): `exceso_poros_<unidad>` (el `pore_excess` de B̄, ya incluido en la presión de poros) solo si alguna dovela exportada lo trae; el motor lo omite cuando vale 0.
  const withExcess = results.some((r) => r.status === 'converged' && r.slices.some((s) => typeof s.pore_excess === 'number'));

  const rows: CsvCell[][] = [];
  for (const r of results) {
    if (r.status !== 'converged') continue;
    const byIndex = new Map<number, SliceStrength>();
    for (const st of r.strength?.slices ?? []) byIndex.set(st.index, st);
    r.slices.forEach((sl, idx) => {
      const entry = byIndex.get(idx);
      const fallbackLaw = options.materials?.[sl.material]?.model ?? 'linear';
      const law = entry ? entry.law : fallbackLaw;
      rows.push([
        r.method,
        r.status,
        idx + 1,
        sl.x_left,
        sl.x_right,
        sl.y_base_left,
        sl.y_base_right,
        sl.y_top_mid,
        sl.width,
        sl.alpha,
        sl.base_length,
        sl.weight,
        sl.cohesion,
        sl.tan_phi,
        sl.pore_pressure,
        sl.material,
        u.label,
        ...(withStrength ? [law] : []),
        ...(withNormal ? [entry?.law === 'hoek_brown' ? entry.normal_stress : null] : []),
        ...(withShansep ? [entry?.law === 'shansep' ? entry.vertical_stress : null, entry?.law === 'shansep' ? entry.ocr : null] : []),
        ...(withM1 ? [entry?.law === 'joint' ? entry.joint + 1 : null, entry?.law === 'joint' ? entry.rock_fraction : null, entry && 'normal_stress' in entry ? (entry.normal_stress ?? null) : null, entry && 'factor' in entry ? (entry.factor ?? null) : null] : []),
        ...(withExcess ? [sl.pore_excess ?? 0] : []),
      ]);
    });
  }

  const header = [
    'metodo',
    'estado',
    'dovela',
    `x_izq_${u.length}`,
    `x_der_${u.length}`,
    `y_base_izq_${u.length}`,
    `y_base_der_${u.length}`,
    `y_sup_${u.length}`,
    `ancho_${u.length}`,
    'alfa_rad',
    `long_base_${u.length}`,
    `peso_${line}`,
    `cohesion_${stress}`,
    'tan_phi',
    `presion_poros_${stress}`,
    'material',
    'unidades',
    ...(withStrength ? ['ley'] : []),
    ...(withNormal ? [`normal_stress_${stress}`] : []),
    ...(withShansep ? [`vertical_stress_${stress}`, 'ocr'] : []),
    ...(withM1 ? ['familia', 'fraccion_roca', `sigma_n_${stress}`, 'factor'] : []),
    ...(withExcess ? [`exceso_poros_${stress}`] : []),
  ];
  return toCsv(header, rows, options);
}

/**
 * Tabla de fuerzas de los refuerzos por cruce (F4.9, E14m-4, E14o-13):
 * `metodo,id,tipo,cruce,x_m,y_m,estacion_m,disponible_<fuerza>,fx_<fuerza>,fy_<fuerza>,aplicacion,estado,fs,movilizada_fx_<fuerza>,movilizada_fy_<fuerza>,unidades,nota`.
 * `cruce` empieza en 1; `tipo`, `aplicacion` y `estado` llevan el valor del formato (`anchor`, `active`, `applied`…), como `metodo` y `estado` de los
 * demás CSV; `fx` y `fy` son la fuerza aplicada por metro de talud, en coordenadas del modelo, y en una pasiva la disponible **antes de dividir por F**.
 * `fs` es el F del método; `movilizada_*` es la fuerza que actúa en el equilibrio: en una pasiva, la aplicada dividida por F; en una activa, la aplicada.
 * `nota` dice «pasiva: se moviliza dividida por F» y, en un pilote o una tablestaca, el límite estructural de F4.8.
 * Con un pilote de presión del suelo (E15i-7) agrega `fuerza_suelo_<fuerza>` (por metro, antes del tope), `gobierna` (`soil`, `shear` o `bending`) y
 * `brazo_<longitud>` entre `movilizada_fy_*` y `unidades`; en las filas de los demás refuerzos van vacías.
 */
export function reinforcementForcesToCsv(records: readonly ForceRecord[], options: ResultsCsvOptions = {}): string {
  const u = csvUnits(options.units);
  const line = u.system === 'imperial' ? 'lbf_ft' : 'kn_m';
  // E15i-7: con un pilote de presión del suelo, tres columnas más antes de `unidades`; sin él, el CSV no cambia (identidad).
  const ito = hasItoMatsui(records);
  const rows: CsvCell[][] = records.map((r) => {
    const m = mobilizedForce(r);
    const head: CsvCell[] = [r.method, r.id, r.type, r.crossing, r.x, r.y, r.station, r.available, r.fx, r.fy, r.application, r.status, r.fs, m ? m[0] : null, m ? m[1] : null];
    return [...head, ...(ito ? [r.soilForce ?? null, r.governs ?? null, r.arm ?? null] : []), u.label, csvRowNote(r)];
  });
  return toCsv(
    [
      'metodo', 'id', 'tipo', 'cruce', `x_${u.length}`, `y_${u.length}`, `estacion_${u.length}`, `disponible_${line}`, `fx_${line}`, `fy_${line}`, 'aplicacion', 'estado', 'fs',
      `movilizada_fx_${line}`, `movilizada_fy_${line}`,
      ...(ito ? [`fuerza_suelo_${line}`, 'gobierna', `brazo_${u.length}`] : []),
      'unidades', 'nota',
    ],
    rows,
    options,
  );
}
