// Fuentes únicas de la web para (1) la lista de modelos de material, (2) el predicado «ley no lineal» y (3) la tabla de versiones
// del formato `.ogs.json` (briefs/07_CONTRATOS_M1.md F8.1 y F8.11; X42 §7.1, §7.2, §7.3 y §7.5).
//
// Antes cada una de estas listas estaba repetida en varios archivos (el rótulo en `scene.ts`, el selector en `forms.ts` y
// `MaterialsPanel.tsx`, el predicado en cinco sitios, la lista de versiones en `ogsJson.ts` y en el mensaje de apertura). Agregar un modelo o una
// versión se hace aquí, una sola vez; `materialModels.test.ts` busca en el código fuente que nadie las vuelva a copiar.
//
// Este módulo solo importa tipos: `ogsJson.ts` lo carga con `node --experimental-strip-types` (como `globalSearch.ts`), que no resuelve
// importaciones de valor sin extensión ni admite `enum`.

import type { JointModel, MaterialModel, Model } from './types';

// ---------------------------------------------------------------------------------------------------------------
// Versiones del formato
// ---------------------------------------------------------------------------------------------------------------

/** Versión que se guarda cuando el modelo no usa ningún campo de la v0.3 o superior (F3.9). */
export const OGS_SAVE_VERSION = '0.2';
/** Versión que se guarda cuando el modelo usa algún campo de la v0.3 (F3.9). */
export const OGS_V03 = '0.3';
/** Versión que se guarda cuando el modelo tiene refuerzos (F4.1). */
export const OGS_V04 = '0.4';
/** Versión que se guarda cuando el modelo tiene la grieta de tracción `analysis.tension_crack` o un pilote con presión del suelo (F5.1, E15i-1). */
export const OGS_V05 = '0.5';
/** Versión que se guarda cuando el modelo usa materiales `hoek_brown` o `shansep` o `analysis.search.non_circular` (F6.1). */
export const OGS_V06 = '0.6';
/** Versión que se guarda cuando el modelo usa la búsqueda global `analysis.search.non_circular.global` (F7.1). */
export const OGS_V07 = '0.7';
/** Versión que se guarda cuando el modelo usa algún campo de F8.1: `barton_bandis`, `shear_normal`, `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints`, `residual` o `analysis.strength_state`. */
export const OGS_V08 = '0.8';
/** Versión que se guarda cuando el modelo trae `analysis.probabilistic` (variables aleatorias, confiabilidad y sensibilidad; F9.1). */
export const OGS_V09 = '0.9';
/** Versión que se guarda cuando el modelo trae algún campo de AG-1 (presión de poros: piezométricas por material, grillas, Hu y B̄; F10.1). */
export const OGS_V10 = '0.10';
/** La palabra reservada de `materials[i].piezometric` para «sin presión» (v0.10, F10.2). */
export const PIEZOMETRIC_DRY = 'dry';

/** Todas las versiones que abre la web, en orden creciente. La última es la que escribe el motor y la que enumera el mensaje de F8.1. */
export const OGS_VERSIONS = ['0.1', OGS_SAVE_VERSION, OGS_V03, OGS_V04, OGS_V05, OGS_V06, OGS_V07, OGS_V08, OGS_V09, OGS_V10] as const;
export type KnownOgsVersion = (typeof OGS_VERSIONS)[number];

/** Versiones a partir de las cuales el motor da el error `<campo> requiere version "<v>"` (F6.1, F7.1, F8.1, F9.1); las anteriores tienen textos propios. */
export const ENGINE_GATE_FROM: KnownOgsVersion = OGS_V06;

export function isKnownOgsVersion(v: unknown): v is KnownOgsVersion {
  return typeof v === 'string' && (OGS_VERSIONS as readonly string[]).includes(v);
}

/**
 * Una versión del formato como el par de enteros `[mayor, menor]` (F10.1): `'0.10'` es `[0, 10]`. Una versión nunca se compara como texto
 * (`'0.10' < '0.9'`) ni como número (`parseFloat('0.10')` es 0,1). `null` si el texto no es `<dígitos>.<dígitos>` sin signo, espacios ni ceros a la izquierda
 * (`'0.09'`, `'00.9'`, `'0.9 '`, `'v0.9'` y `'0.9.1'` no son versiones).
 */
export function parseOgsVersion(version: unknown): readonly [number, number] | null {
  if (typeof version !== 'string') return null;
  const m = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.exec(version);
  return m === null ? null : [Number(m[1]), Number(m[2])];
}

/** ¿`declared` es igual o posterior a `required`, por las tuplas (mayor, menor) de `parseOgsVersion`? Un texto que no es una versión es anterior a todas. */
export function versionAtLeast(declared: string, required: KnownOgsVersion): boolean {
  const d = parseOgsVersion(declared);
  const r = parseOgsVersion(required);
  if (d === null || r === null) return false;
  return d[0] > r[0] || (d[0] === r[0] && d[1] >= r[1]);
}

/** `"0.1", "0.2", … o "0.10"`: la lista del mensaje de versión desconocida, generada de `OGS_VERSIONS`. */
function quotedVersionList(): string {
  const quoted = OGS_VERSIONS.map((v) => `"${v}"`);
  return `${quoted.slice(0, -1).join(', ')} o ${quoted[quoted.length - 1]}`;
}

/** Mensaje de versión desconocida, igual en Rust, Python y la web (F6.1, F8.1, F10.1): enumera las diez versiones. */
export function unknownVersionMessage(version: unknown): string {
  return `version debe ser ${quotedVersionList()}, no "${String(version)}"`;
}

/** `0.1, 0.2, … y 0.10`: la lista de versiones del aviso de apertura de un archivo con otra versión. */
export function supportedVersionsText(): string {
  return `${OGS_VERSIONS.slice(0, -1).join(', ')} y ${OGS_VERSIONS[OGS_VERSIONS.length - 1]}`;
}

/** Error de la puerta de versión del motor (F6.1, F7.1, F8.1, F9.1): `<campo> requiere version "<v>"`. */
export function versionGateMessage(field: string, version: KnownOgsVersion): string {
  return `${field} requiere version "${version}"`;
}

// ---------------------------------------------------------------------------------------------------------------
// Modelos de material
// ---------------------------------------------------------------------------------------------------------------

export interface MaterialModelInfo {
  value: MaterialModel;
  /** Rótulo de la interfaz, el de la leyenda, el selector y el informe. */
  label: string;
  /** Versión mínima del formato que admite el modelo (F3.2, F6.1, F8.1). */
  minVersion: KnownOgsVersion;
  /** Ley no lineal en σ′n: pasa por el lazo de resistencia de F8.8 y comparte las restricciones de Hoek-Brown (F6.5, F8.7). */
  nonLinear: boolean;
}

/** Los modelos de material, en el orden en que los muestra la interfaz. Una sola lista: el resto se deriva de ella. */
export const MATERIAL_MODELS = [
  { value: 'mohr_coulomb', label: 'Mohr-Coulomb', minVersion: '0.1', nonLinear: false },
  { value: 'undrained', label: 'No drenado (Su)', minVersion: OGS_V03, nonLinear: false },
  { value: 'hoek_brown', label: 'Hoek-Brown', minVersion: OGS_V06, nonLinear: true },
  { value: 'shansep', label: 'SHANSEP', minVersion: OGS_V06, nonLinear: true },
  { value: 'barton_bandis', label: 'Barton-Bandis', minVersion: OGS_V08, nonLinear: true },
  { value: 'shear_normal', label: 'Curva τ–σ′n', minVersion: OGS_V08, nonLinear: true },
] as const satisfies readonly MaterialModelInfo[];

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
// Falla al compilar (`true` no es asignable a `never`) si `MaterialModel` tiene un modelo que no está en la lista, o al revés.
const modelListIsExhaustive: Equal<(typeof MATERIAL_MODELS)[number]['value'], MaterialModel> = true;
void modelListIsExhaustive;

// El tipo `Model['version']` (types.ts) y `OGS_VERSIONS` dicen lo mismo: no compila si uno tiene una versión que el otro no.
const versionTypeMatchesList: Equal<Model['version'], KnownOgsVersion> = true;
void versionTypeMatchesList;

export const MATERIAL_MODEL_VALUES: readonly MaterialModel[] = MATERIAL_MODELS.map((m) => m.value);

/** Rótulo legible de cada ley constitutiva para la leyenda de materiales, el selector y el informe (F6.2, F6.3, F6.13, F8.11). */
export const MATERIAL_MODEL_LABEL: Readonly<Record<MaterialModel, string>> = Object.fromEntries(
  MATERIAL_MODELS.map((m) => [m.value, m.label]),
) as Record<MaterialModel, string>;

/** Versión mínima de cada modelo (F8.1). */
export const MATERIAL_MODEL_MIN_VERSION: Readonly<Record<MaterialModel, KnownOgsVersion>> = Object.fromEntries(
  MATERIAL_MODELS.map((m) => [m.value, m.minVersion]),
) as Record<MaterialModel, KnownOgsVersion>;

export function isMaterialModel(v: unknown): v is MaterialModel {
  return typeof v === 'string' && (MATERIAL_MODEL_VALUES as readonly string[]).includes(v);
}

/**
 * ¿Es una ley no lineal en σ′n (Hoek-Brown, SHANSEP, Barton-Bandis o curva τ–σ′n)? Un modelo ausente es Mohr-Coulomb. Es el único predicado de la
 * web para las reglas que el motor aplica a Hoek-Brown y a SHANSEP (F6.5, F8.7): la grieta automática, la presión del suelo de Ito-Matsui,
 * el rótulo del modelo en la leyenda y el tipo de caso de los ejemplos.
 */
export function isNonLinearModel(model: MaterialModel | null | undefined): boolean {
  return MATERIAL_MODELS.some((m) => m.value === (model ?? 'mohr_coulomb') && m.nonLinear);
}

/** `true` si el modelo incluye al menos un material con una ley no lineal (F6.5, F8.7). */
export function hasNonLinearStrength(materials: readonly { model?: MaterialModel | null }[]): boolean {
  return materials.some((m) => isNonLinearModel(m.model));
}

/** Modelos presentes en `materials`, en el orden de `MATERIAL_MODELS` y sin repetir (un modelo ausente cuenta como Mohr-Coulomb). */
export function modelsPresent(materials: readonly { model?: MaterialModel | null }[]): MaterialModel[] {
  return MATERIAL_MODEL_VALUES.filter((v) => materials.some((m) => (m.model ?? 'mohr_coulomb') === v));
}

/** Los modelos cuya versión mínima es exactamente `version` (los que abre cada puerta de `VERSION_FIELD_TABLE`). */
export function modelsIntroducedIn(version: KnownOgsVersion): readonly MaterialModelInfo[] {
  return MATERIAL_MODELS.filter((m) => m.minVersion === version);
}

/** Leyes de resistencia de una familia de juntas (v0.8, F8.5): Mohr-Coulomb, Barton-Bandis y la curva τ–σ′n, en el orden del contrato. */
export const JOINT_MODELS: readonly JointModel[] = ['mohr_coulomb', 'barton_bandis', 'shear_normal'];

export function isJointModel(v: unknown): v is JointModel {
  return typeof v === 'string' && (JOINT_MODELS as readonly string[]).includes(v);
}

/**
 * Lista del mensaje de modelo desconocido al abrir un archivo: `«Mohr-Coulomb» (mohr_coulomb), …, «SHANSEP» (shansep) o …`. Se genera de
 * `MATERIAL_MODELS`, así que crece sola con cada modelo.
 */
export function modelChoicesText(): string {
  const items = MATERIAL_MODELS.map((m) => `«${m.label}» (${m.value})`);
  return `${items.slice(0, -1).join(', ')} o ${items[items.length - 1]}`;
}
