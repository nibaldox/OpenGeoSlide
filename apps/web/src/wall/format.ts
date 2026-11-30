// Lógica de la página de muros que no es de React: formato de números con coma decimal, lectura de los errores del
// motor (`InvalidDocument: ruta: mensaje`) y armado de las filas de las tablas a partir del informe. Sin DOM.

import { translateJsonMessage, translateSchemaMessage } from './schemaErrors';

/** Subconjunto del informe de `ogs_wall::design_json` (crates/ogs-wall, formato del informe 0.1) que muestra la página. */
export interface WallWarning {
  code: string;
  message: string;
  path: string;
}

export interface WallLoads {
  th: number[];
  reaction: number;
  m1: number;
  m23: number;
  m_max: number;
  governs: 'm1' | 'm23';
}

export interface WallAlternative {
  spacing: number;
  inclination: number;
  piles: number;
  anchors: number;
  design_load: number[];
  unbonded_length: number[];
  bond_length: number[];
  anchor_length: number[];
  strands: number[] | null;
  cover: number;
  section_modulus_required: number;
  profile: string | null;
  profile_section_modulus: number | null;
  embedment_min: number;
  embedment_adopted: number;
  embedment_fs: number;
  feasible: boolean;
  reasons: string[];
}

export interface WallReport {
  engine: string;
  document_version: string;
  loads: WallLoads;
  design: WallAlternative;
  warnings: WallWarning[];
}

/** Una fila de una tabla de magnitudes: símbolo (con «_» para el subíndice), nombre, unidad y valor ya formateado. */
export interface ValueRow {
  symbol: string;
  label: string;
  unit: string;
  value: string;
}

/** Una fila de la tabla de diseño: uno o dos valores (uno por fila de anclajes) o un valor escalar. */
export interface DesignRow {
  symbol: string;
  label: string;
  unit: string;
  values: string[];
}

export const NO_VALUE = '—';

/** Número con coma decimal y `decimals` cifras. `null`, `undefined` o no finito → «—» (el informe lo usa para «no aplica»). */
export function formatNumber(value: number | null | undefined, decimals: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_VALUE;
  return value.toFixed(decimals).replace('.', ',');
}

/** Decimales de todo factor de seguridad del muro (HUD, tablas, chip): tres, como el editor (UX9-05; MB-E18 punto 4). */
export const FS_DECIMALS = 3;

/** Un factor de seguridad con `FS_DECIMALS` cifras y coma (`1,380`). `null` → «—». */
export function fsText(value: number | null | undefined): string {
  return formatNumber(value, FS_DECIMALS);
}

/**
 * Un error del documento: `message` es el texto para el usuario (traducido, MB-E23.4) y `raw` el del motor, que va en el
 * `title` del mensaje.
 */
export type WallErrorView =
  | { kind: 'document'; code: 'InvalidDocument' | 'Json'; path: string; message: string; raw: string }
  | { kind: 'text'; message: string };

const DOCUMENT_PREFIX = 'InvalidDocument: ';
const JSON_PREFIX = 'Json: ';
// Una ruta del esquema: letras, dígitos, «_», «.», «[» y «]», seguida de «: ». Un mensaje en prosa no la cumple.
const PATH_PATTERN = /^([A-Za-z0-9_.[\]]+): ([\s\S]*)$/;

/** Lee un texto de error del motor. Sin prefijo conocido, es un error de otra clase (p. ej. el módulo no está). */
export function parseWallError(text: string): WallErrorView {
  if (text.startsWith(DOCUMENT_PREFIX)) {
    const rest = text.slice(DOCUMENT_PREFIX.length);
    const match = PATH_PATTERN.exec(rest);
    if (match) {
      const raw = match[2] ?? '';
      return { kind: 'document', code: 'InvalidDocument', path: match[1] ?? '', message: translateSchemaMessage(raw), raw };
    }
    return { kind: 'document', code: 'InvalidDocument', path: '', message: translateSchemaMessage(rest), raw: rest };
  }
  if (text.startsWith(JSON_PREFIX)) {
    const raw = text.slice(JSON_PREFIX.length);
    return { kind: 'document', code: 'Json', path: '', message: translateJsonMessage(raw), raw };
  }
  return { kind: 'text', message: text };
}

/** Texto del `title` de un error: el original del motor (documento) o el mensaje (texto). */
export function wallErrorTitle(view: WallErrorView): string {
  return view.kind === 'document' ? view.raw : view.message;
}

/** Filas de la tabla de cargas (por metro de muro): T_H1, T_H2, R, M₁, M₂₃ y M_máx. */
export function loadRows(report: WallReport): ValueRow[] {
  const loads = report.loads;
  const governing = loads.governs === 'm1' ? 'M₁' : 'M₂₃';
  return [
    { symbol: 'T_H1', label: 'Carga horizontal, zona 1', unit: 'kN/m', value: formatNumber(loads.th[0], 1) },
    { symbol: 'T_H2', label: 'Carga horizontal, zona 2', unit: 'kN/m', value: formatNumber(loads.th[1], 1) },
    { symbol: 'R', label: 'Reacción bajo el fondo', unit: 'kN/m', value: formatNumber(loads.reaction, 1) },
    { symbol: 'M_1', label: 'Momento en la zona 1', unit: 'kN·m/m', value: formatNumber(loads.m1, 1) },
    { symbol: 'M_23', label: 'Momento en las zonas 2 y 3', unit: 'kN·m/m', value: formatNumber(loads.m23, 1) },
    {
      symbol: 'M_máx',
      label: `Momento máximo (gobierna ${governing})`,
      unit: 'kN·m/m',
      value: formatNumber(loads.m_max, 1),
    },
  ];
}

/** Filas de la tabla de diseño de la alternativa del documento: anclajes por fila, pilas y empotramiento. */
export function designRows(design: WallAlternative): DesignRow[] {
  const perRow = (values: number[], decimals: number): string[] => values.map((v) => formatNumber(v, decimals));
  return [
    { symbol: 's', label: 'Espaciamiento de las pilas', unit: 'm', values: [formatNumber(design.spacing, 2)] },
    { symbol: 'θ', label: 'Inclinación de los anclajes', unit: '°', values: [formatNumber(design.inclination, 1)] },
    { symbol: 'N', label: 'Número de pilas', unit: '', values: [formatNumber(design.piles, 0)] },
    { symbol: 'DL', label: 'Carga de diseño por anclaje', unit: 'kN', values: perRow(design.design_load, 1) },
    { symbol: 'L_f', label: 'Tramo libre', unit: 'm', values: perRow(design.unbonded_length, 2) },
    { symbol: 'L_b', label: 'Bulbo', unit: 'm', values: perRow(design.bond_length, 2) },
    { symbol: 'L', label: 'Longitud total del anclaje', unit: 'm', values: perRow(design.anchor_length, 2) },
    {
      symbol: 'torones',
      label: 'Torones por anclaje',
      unit: '',
      values: design.strands ? perRow(design.strands, 0) : [NO_VALUE],
    },
    { symbol: 'c', label: 'Recubrimiento del centro del bulbo', unit: 'm', values: [formatNumber(design.cover, 2)] },
    { symbol: 'perfil', label: 'Perfil de la pila', unit: '', values: [design.profile ?? NO_VALUE] },
    {
      symbol: 'S_req',
      label: 'Módulo de sección requerido',
      unit: 'cm³',
      values: [formatNumber(design.section_modulus_required, 0)],
    },
    {
      symbol: 'S_x',
      label: 'Módulo de sección del perfil',
      unit: 'cm³',
      values: [formatNumber(design.profile_section_modulus, 0)],
    },
    { symbol: 'D_mín', label: 'Empotramiento mínimo (Broms)', unit: 'm', values: [formatNumber(design.embedment_min, 2)] },
    { symbol: 'D', label: 'Empotramiento adoptado', unit: 'm', values: [formatNumber(design.embedment_adopted, 2)] },
    { symbol: 'FS_D', label: 'Factor de seguridad del empotramiento', unit: '', values: [fsText(design.embedment_fs)] },
  ];
}

/** Texto en español de cada código de viabilidad (§2.4). Un código desconocido se muestra tal cual. */
export const REASON_TEXT: Record<string, string> = {
  bond_exceeds_max: 'el bulbo supera la longitud máxima',
  cover_below_min: 'el recubrimiento queda bajo el mínimo',
  no_profile: 'ningún perfil del catálogo resiste el momento',
  spacing_below_3b: 'el espaciamiento es menor que 3b (Broms)',
};

/** Texto de la viabilidad de la alternativa del documento. Un código desconocido se muestra tal cual. */
export function feasibilityText(design: WallAlternative): string {
  if (design.feasible) return 'Viable';
  const reasons = design.reasons.map((code) => REASON_TEXT[code] ?? code);
  return `No viable: ${reasons.join('; ')}`;
}
