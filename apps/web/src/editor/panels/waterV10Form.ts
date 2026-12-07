// Agua del material y de las cargas de la v0.10 (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5, F10.10 y E20b §1; pista WEB-mat del bloque AG).
// Lógica pura, sin React: la fuente de la presión de poros (una sola por material), Hu, B̄, el relleno que genera exceso, la envolvente R del
// desembalse y las razones por las que un control queda deshabilitado. Las reglas son las de `pore::validate` y `drawdown::validate` del motor,
// vistas desde el formulario de un material: cada combinación inválida es **imposible de armar** en el panel (el control queda deshabilitado con
// su motivo) y, si un archivo la trae, `validateLocal.v10mat.ts` la dice con el texto del motor.

import type { MaterialModel, RapidDrawdownMethod } from '../../engine/types';
import { PIEZOMETRIC_DRY } from '../../engine/materialModels';
import type { ModelDoc } from '../types';

// ───────────────────────── Fuente de la presión ─────────────────────────

/** La fuente de la presión de poros del material (F10.2.1): una sola. `default`, `dry` y `ru` son palabras; `line:<id>` y `grid:<id>` llevan el id. */
export const SOURCE_DEFAULT = 'default';
export const SOURCE_DRY = 'dry';
export const SOURCE_RU = 'ru';
export const lineSource = (id: string): string => `line:${id}`;
export const gridSource = (id: string): string => `grid:${id}`;

export type ParsedSource =
  | { kind: 'default' }
  | { kind: 'dry' }
  | { kind: 'ru' }
  | { kind: 'line'; id: string }
  | { kind: 'grid'; id: string };

export function parsePressureSource(value: string): ParsedSource {
  if (value === SOURCE_DRY) return { kind: 'dry' };
  if (value === SOURCE_RU) return { kind: 'ru' };
  if (value.startsWith('line:')) return { kind: 'line', id: value.slice(5) };
  if (value.startsWith('grid:')) return { kind: 'grid', id: value.slice(5) };
  return { kind: 'default' };
}

/** Los campos del formulario de un material que son de la v0.10. Todos opcionales: un material sin ellos da el formulario de siempre. */
export interface MaterialV10Fields {
  /** Fuente elegida. Ausente: la deducida (`ru` si el campo `ru` tiene texto; si no, la línea por defecto). */
  pressureSource?: string;
  /** Hu (F10.3): vacío = ausente (1), `auto` o un número en [0, 1]. */
  hu?: string;
  /** B̄ del material (F10.5): vacío = ausente (0), o un número en [0, 1]. */
  bbar?: string;
  /** «Su peso genera exceso» (F10.5). `false` solo se guarda si el material ya lo traía así (un valor neutro idéntico a su ausencia). */
  bbar_fill?: boolean;
  /** Envolvente R del desembalse (E20b §1): casilla y sus dos valores. */
  drawdownOn?: boolean;
  drawdown_c_r?: string;
  drawdown_phi_r?: string;
}

/** Lo que estas reglas leen de un formulario de material (el `MaterialForm` de `forms.ts` lo cumple). */
export interface V10FormLike extends MaterialV10Fields {
  model?: MaterialModel;
  ru: string;
  joints?: readonly unknown[];
  anisotropyOn?: boolean;
}

/** Lo que las reglas leen del modelo: los ids de las líneas y grillas con nombre, la línea por defecto y el método del desembalse. */
export interface WaterV10Context {
  lineIds: readonly string[];
  gridIds: readonly string[];
  hasDefaultLine: boolean;
  /** Método de `analysis.rapid_drawdown`, o `null` si el análisis no tiene desembalse. */
  rapidDrawdown: RapidDrawdownMethod | null;
}

export const NO_WATER_V10: WaterV10Context = { lineIds: [], gridIds: [], hasDefaultLine: false, rapidDrawdown: null };

const isNonNull = (v: unknown): boolean => v !== undefined && v !== null;

export function waterV10Context(doc: Pick<ModelDoc, 'water' | 'analysis'>): WaterV10Context {
  const water = doc.water;
  const lines = Array.isArray(water?.piezometrics) ? water.piezometrics : [];
  const grids = Array.isArray(water?.pore_grids) ? water.pore_grids : [];
  const method = doc.analysis?.rapid_drawdown?.method ?? null;
  return {
    lineIds: lines.map((l) => l.id),
    gridIds: grids.map((g) => g.id),
    hasDefaultLine: Array.isArray(water?.piezometric_line) && water.piezometric_line.length >= 2,
    rapidDrawdown: method,
  };
}

/** La fuente del formulario: la elegida, o la que dice el campo `ru` (un material de la v0.1 con `ru` la conserva) o la línea por defecto. */
export function pressureSourceOf(form: Pick<V10FormLike, 'pressureSource' | 'ru'>): string {
  if (form.pressureSource !== undefined) return form.pressureSource;
  return form.ru.trim() !== '' ? SOURCE_RU : SOURCE_DEFAULT;
}

/** ¿La fuente es una línea (la por defecto o una con nombre)? Solo entonces Hu tiene sentido (F10.3). */
export function sourceIsLine(source: string): boolean {
  const kind = parsePressureSource(source).kind;
  return kind === 'default' || kind === 'line';
}

/**
 * Cambia la fuente. Una fuente excluye a las otras (F10.2.1): `ru` solo vive con la fuente `ru`, y Hu solo con una línea. Lo que la fuente nueva no
 * admite se vacía, de modo que la combinación inválida no se puede armar desde el panel.
 */
export function setPressureSource<F extends V10FormLike>(form: F, source: string): F {
  const next: F = { ...form, pressureSource: source === SOURCE_DEFAULT ? undefined : source };
  if (next.pressureSource === undefined) delete next.pressureSource;
  if (source !== SOURCE_RU) next.ru = '';
  if (!sourceIsLine(source)) next.hu = '';
  return next;
}

// ───────────────────────── Textos ─────────────────────────

export const V10_TEXT = {
  sourceLabel: 'Fuente de la presión de poros',
  sourceHint: 'Una sola por material: la línea por defecto, una línea con nombre, seco, una grilla o ru',
  sourceDefault: 'Línea piezométrica por defecto',
  sourceDry: 'Seco (sin presión de poros)',
  sourceRu: 'Coeficiente ru',
  noLines: 'El modelo no tiene líneas piezométricas con nombre: créelas en el panel «Agua»',
  noGrids: 'El modelo no tiene grillas de presiones: impórtelas en el panel «Agua»',
  rapidOnlyDefault: 'Con desembalse rápido todo material toma su presión de la línea por defecto (solo se admite «seco»)',
  drawdownOnlyDefault: 'Un material con envolvente R toma su presión de la línea por defecto',
  huLabel: 'Hu',
  huHint: 'Un número de 0 a 1, o «auto» (cos² de la inclinación de la línea). Vacío = 1',
  huOnlyLine: 'Hu solo se usa con una línea piezométrica',
  huUndrained: 'Un material no drenado no usa Hu (sus parámetros de agua no se usan)',
  huNoLine: 'El modelo no tiene línea piezométrica por defecto ni propia: dibújela en el panel «Agua»',
  huDrawdown: 'Un material con envolvente R no admite Hu',
  bbarLabel: 'B̄',
  bbarHint: 'Exceso de presión de poros por incremento de tensión vertical, de 0 a 1. Vacío = 0',
  bbarUndrained: 'Un material no drenado no usa B̄ (sus parámetros de agua no se usan)',
  bbarDrawdownStages: 'Con el método de tres etapas o el de 1970 la envolvente R va en el material; B̄ solo se lee con el método «B̄»',
  bbarDry: 'Un material seco no tiene presión de agua retenida',
  bbarDrawdown: 'Un material con envolvente R no usa B̄',
  fillLabel: 'Su peso genera exceso (B̄)',
  fillHelp: 'Relleno de la segunda etapa: el peso de este material suma al exceso de presión de los materiales con B̄ debajo de él',
  fillRapid: 'El relleno que genera exceso es incompatible con el desembalse rápido',
  drawdownTitle: 'Desembalse rápido: envolvente R',
  drawdownLabel: 'Definir la envolvente R del desembalse',
  drawdownHelp: 'Resistencia no drenada en tensiones totales (ensayo CU). Se usa solo con el desembalse rápido de tres etapas o de 1970; un material sin envolvente R drena libremente',
  drawdownCr: 'Cohesión de la envolvente R, c_R',
  drawdownPhi: 'Ángulo de fricción de la envolvente R, φ_R',
  drawdownNoAnalysis: 'El análisis no tiene desembalse rápido: actívelo en el panel «Análisis»',
  drawdownBbarMethod: 'Con el método B̄ la envolvente R no se usa: ese método lee el B̄ del material',
  drawdownSource: 'Un material con envolvente R toma su presión de la línea por defecto: elija esa fuente antes de definirla',
  drawdownHu: 'Un material con envolvente R no admite Hu: quite el valor de Hu antes de definirla',
  drawdownBbar: 'Un material con envolvente R no admite B̄: quite el valor de B̄ antes de definirla',
  drawdownJointsAnisotropy: 'Un material con envolvente R no admite juntas ni anisotropía por inclinación de la base (E20c §2): quítelas antes de definirla',
  drawdownJoints: 'Un material con envolvente R no admite juntas (E20c §2)',
  drawdownAnisotropy: 'Un material con envolvente R no admite anisotropía por inclinación de la base (E20c §2)',
} as const;

/** `Línea «id» (no existe)` y su gemela: la fuente de un archivo que nombra un id que el modelo no tiene sigue visible y se puede cambiar. */
const missingLabel = (what: string, id: string): string => `${what} «${id}» (no existe en el modelo)`;

// ───────────────────────── Opciones del selector ─────────────────────────

export interface SourceOption {
  value: string;
  label: string;
  disabled: boolean;
  reason?: string;
}

/**
 * Las opciones del selector de fuente (F10.10): línea por defecto, una línea por cada id de `water.piezometrics`, seco, una grilla por cada id de
 * `water.pore_grids` y `ru`. Sin ids, la opción de líneas o de grillas aparece deshabilitada con su motivo. Con desembalse rápido solo se admite la
 * línea por defecto y «seco» (E20b §1); con envolvente R, solo la línea por defecto (E20c §3).
 */
export function pressureSourceOptions(form: V10FormLike, ctx: WaterV10Context): SourceOption[] {
  const rapid = ctx.rapidDrawdown !== null;
  const drawdown = form.drawdownOn === true;
  const current = parsePressureSource(pressureSourceOf(form));
  const limit = drawdown ? V10_TEXT.drawdownOnlyDefault : rapid ? V10_TEXT.rapidOnlyDefault : undefined;
  const opt = (value: string, label: string, reason?: string): SourceOption => ({ value, label, disabled: reason !== undefined, ...(reason !== undefined ? { reason } : {}) });
  const out: SourceOption[] = [opt(SOURCE_DEFAULT, V10_TEXT.sourceDefault)];
  if (ctx.lineIds.length === 0) out.push(opt('line:', 'Línea con nombre', V10_TEXT.noLines));
  for (const id of ctx.lineIds) out.push(opt(lineSource(id), `Línea «${id}»`, limit));
  if (current.kind === 'line' && !ctx.lineIds.includes(current.id)) out.push(opt(lineSource(current.id), missingLabel('Línea', current.id), limit));
  out.push(opt(SOURCE_DRY, V10_TEXT.sourceDry, drawdown ? V10_TEXT.drawdownOnlyDefault : undefined));
  if (ctx.gridIds.length === 0) out.push(opt('grid:', 'Grilla de presiones', V10_TEXT.noGrids));
  for (const id of ctx.gridIds) out.push(opt(gridSource(id), `Grilla «${id}»`, limit));
  if (current.kind === 'grid' && !ctx.gridIds.includes(current.id)) out.push(opt(gridSource(current.id), missingLabel('Grilla', current.id), limit));
  out.push(opt(SOURCE_RU, V10_TEXT.sourceRu, limit));
  return out;
}

// ───────────────────────── Razones de bloqueo ─────────────────────────

const model = (form: V10FormLike): MaterialModel => form.model ?? 'mohr_coulomb';

/** Hu se habilita solo con una línea y en un material que no es no drenado (F10.3). `null` si se puede escribir. */
export function huBlockedReason(form: V10FormLike, ctx: WaterV10Context): string | null {
  if (model(form) === 'undrained') return V10_TEXT.huUndrained;
  if (form.drawdownOn === true) return V10_TEXT.huDrawdown;
  const source = pressureSourceOf(form);
  if (!sourceIsLine(source)) return V10_TEXT.huOnlyLine;
  if (parsePressureSource(source).kind === 'default' && !ctx.hasDefaultLine) return V10_TEXT.huNoLine;
  return null;
}

/** B̄ del material (F10.5, E20b §1). `null` si se puede escribir. */
export function bbarBlockedReason(form: V10FormLike, ctx: WaterV10Context): string | null {
  if (model(form) === 'undrained') return V10_TEXT.bbarUndrained;
  if (form.drawdownOn === true) return V10_TEXT.bbarDrawdown;
  if (ctx.rapidDrawdown === 'duncan_3_stage' || ctx.rapidDrawdown === 'usace_2_stage') return V10_TEXT.bbarDrawdownStages;
  if (ctx.rapidDrawdown !== null && pressureSourceOf(form) === SOURCE_DRY) return V10_TEXT.bbarDry;
  return null;
}

/** «Su peso genera exceso»: incompatible con el desembalse rápido (E20b §1). `null` si se puede marcar. */
export function bbarFillBlockedReason(_form: V10FormLike, ctx: WaterV10Context): string | null {
  return ctx.rapidDrawdown !== null ? V10_TEXT.fillRapid : null;
}

/**
 * Motivo por el que no se puede definir la envolvente R (E20b §1, E20c §2-3), o `null`. Solo en Mohr-Coulomb y con `analysis.rapid_drawdown` de método
 * `duncan_3_stage` o `usace_2_stage`; el material debe tomar su presión de la línea por defecto y no traer `hu`, `bbar`, juntas ni anisotropía.
 */
export function drawdownBlockedReason(form: V10FormLike, ctx: WaterV10Context): string | null {
  if (ctx.rapidDrawdown === null) return V10_TEXT.drawdownNoAnalysis;
  if (ctx.rapidDrawdown === 'bbar') return V10_TEXT.drawdownBbarMethod;
  if (pressureSourceOf(form) !== SOURCE_DEFAULT) return V10_TEXT.drawdownSource;
  if ((form.hu ?? '').trim() !== '') return V10_TEXT.drawdownHu;
  if ((form.bbar ?? '').trim() !== '') return V10_TEXT.drawdownBbar;
  if ((form.joints?.length ?? 0) > 0 || form.anisotropyOn === true) return V10_TEXT.drawdownJointsAnisotropy;
  return null;
}

/** Con la envolvente R puesta, juntas y anisotropía quedan bloqueadas (E20c §2): el motivo para sus controles, o `null`. */
export function drawdownExcludesReason(form: Pick<V10FormLike, 'drawdownOn' | 'model'>, what: 'joints' | 'anisotropy'): string | null {
  if (form.drawdownOn !== true || (form.model ?? 'mohr_coulomb') !== 'mohr_coulomb') return null;
  return what === 'joints' ? V10_TEXT.drawdownJoints : V10_TEXT.drawdownAnisotropy;
}

/** Activa o desactiva la envolvente R. Al activarla los dos valores quedan vacíos: es un dato de ensayo y no se inventa (como la residual). */
export function setDrawdownOn<F extends V10FormLike>(form: F, on: boolean): F {
  if (!on) return { ...form, drawdownOn: false };
  return { ...form, drawdownOn: true, drawdown_c_r: form.drawdown_c_r ?? '', drawdown_phi_r: form.drawdown_phi_r ?? '' };
}

// ───────────────────────── Cargas ─────────────────────────

export const EXCESS_TEXT = {
  label: 'Genera exceso de presión de poros (B̄)',
  help: 'La carga suma al exceso de presión de poros de cada dovela que carga: Δu = B̄ del material de la base × el incremento de tensión vertical. Un material sin B̄ no genera exceso',
  rapid: 'El exceso de presión de una carga es incompatible con el desembalse rápido',
} as const;

/** «Genera exceso (B̄)» de una carga `udl`: incompatible con el desembalse rápido (E20b §1). `null` si se puede marcar. */
export function excessBlockedReason(ctx: WaterV10Context): string | null {
  return ctx.rapidDrawdown !== null ? EXCESS_TEXT.rapid : null;
}

/** ¿El formulario trae algún campo de la v0.10? (Para mostrar sus bloques en la tarjeta de solo lectura del material protegido.) */
export function hasV10Fields(form: V10FormLike): boolean {
  return (
    isNonNull(form.pressureSource) ||
    (form.hu ?? '') !== '' ||
    (form.bbar ?? '') !== '' ||
    form.bbar_fill !== undefined ||
    form.drawdownOn === true
  );
}

export { PIEZOMETRIC_DRY };
