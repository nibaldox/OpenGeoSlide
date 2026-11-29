// Contenido del informe para las capacidades de M1 (v0.8, F8.2 a F8.6, F8.10 y F8.11 W-B): tablas de Barton-Bandis, de la curva τ–σ′n, de la
// residual, de la moduladora y de las juntas, el estado de resistencia y los parámetros por método. Funciones puras; `content.ts` las ensambla.
//
// Un modelo sin campos v0.8 no produce nada aquí: ningún bloque, ninguna fila y la misma etiqueta de las pasadas del lazo que la v0.6.0 (identidad).

import type { ModelDoc } from '../editor/types';
import type { Material, MethodReport, Point, ResidualSpec, StrengthState } from '../engine/types';
import { JOINT_LAW_LABEL, isNewLoopLaw } from '../render/joints';
import { isImperialUnits } from '../editor/state/units';
import type { ReportBlock } from './content';

const DASH = '—';

/** Número con hasta 6 cifras significativas y coma decimal; `—` si falta. */
function p(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return DASH;
  return String(Number(n.toPrecision(6))).replace('.', ',');
}

function fixed(n: number, digits: number): string {
  return Number.isFinite(n) ? n.toFixed(digits).replace('.', ',') : DASH;
}

function stressUnit(model: ModelDoc): string {
  return isImperialUnits(model.units) ? 'psf' : 'kPa';
}

export const STRENGTH_STATE_LABEL: Readonly<Record<StrengthState, string>> = { peak: 'Pico', residual: 'Residual' };

/** Fila del encabezado del análisis con el estado de resistencia (F8.6); `null` si el modelo no lo declara (un modelo v0.6 no cambia). */
export function strengthStateRow(model: ModelDoc): [string, string] | null {
  const state = model.analysis.strength_state;
  return state ? ['Estado de resistencia', STRENGTH_STATE_LABEL[state]] : null;
}

/** Párrafo del estado residual (F8.6): qué materiales usan su residual y cuáles conservan su resistencia. Solo con `residual`. */
export const RESIDUAL_STATE_NOTE =
  'Estado de resistencia residual (F8.6): los materiales y las juntas Mohr-Coulomb usan su cohesión y su ángulo de fricción residuales, también como base de la moduladora; ' +
  'Barton-Bandis toma JRC = 0, es decir τ = σ′n·tan φr. Los materiales no drenados, Hoek-Brown, SHANSEP y de curva τ–σ′n conservan su resistencia de pico: el estado residual es parcial para ellos.';

export const BARTON_BANDIS_REPORT_NOTE =
  'Barton-Bandis (Barton y Choubey, 1977): τ = σ′n·tan(φr + JRC·log10(JCS/σ′n)) con σ′n < JCS; con σ′n ≥ JCS el término de rugosidad se anula y τ = σ′n·tan φr. ' +
  'El ángulo se limita a 70° y con σ′n ≤ 0 la resistencia es nula (sin resistencia a tracción). En cada dovela se evalúa la tangente instantánea (c, tan φ) en el σ′n efectivo de su base, ' +
  'con el mismo lazo de resistencia no lineal que Hoek-Brown.';

export const SHEAR_NORMAL_REPORT_NOTE =
  'Curva τ–σ′n: τ se interpola linealmente entre los puntos; fuera del rango se extiende el primer o el último tramo y τ no baja de 0. Con σ′n ≤ 0 la base resiste solo τ(0) del primer tramo, sin fricción. ' +
  'En cada dovela se evalúa la tangente instantánea (c, tan φ) en el σ′n efectivo de su base; si esa tangente daría una cohesión negativa, se usa la secante por el origen.';

export const ANISOTROPY_REPORT_NOTE =
  'Moduladora f(α): multiplica la cohesión y el ángulo de fricción en grados de cada dovela (en un material no drenado y en SHANSEP, Su), con interpolación lineal entre los puntos y valor constante fuera de ellos. ' +
  'α es la inclinación de la base en el marco del deslizamiento: positiva donde la base baja en el sentido del deslizamiento (el escarpe) y negativa al pie. En el espejo de un modelo la moduladora no se refleja. ' +
  'Una función traída de SLOPE/W debe revisarse: allí el ángulo de la base parece medirse en el marco del modelo, y el signo puede ser el contrario.';

export const JOINTS_REPORT_NOTE =
  'Juntas: el buzamiento está en el marco del modelo, no depende del sentido del deslizamiento, y «Buza hacia» dice hacia dónde baja la junta; en el espejo de un modelo se invierte. ' +
  'En cada dovela gobierna la familia cuyo ángulo agudo δ con la base es menor (la de menor índice si empatan). Con δ ≤ A la base tiene la resistencia de la junta; con δ ≥ B, la de la roca, y entre A y B se interpola linealmente. Con A = B hay un escalón: δ ≤ A es junta y δ > A es roca. Las caras entre dovelas, la profundidad automática de la grieta, el ranking de la búsqueda global y los pilotes ' +
  'usan la ley de la roca, sin juntas. Una junta con c = 0 puede cambiar la clase del bloque de Janbu.';

export const RESIDUAL_REPORT_NOTE =
  'Resistencia residual (c_r, φ_r) de los materiales Mohr-Coulomb. Con el estado de resistencia «Residual» el cálculo la usa, también como base de la moduladora; con «Pico» se guarda sin usarla.';

/** `(σ′n; τ)` de los puntos de una curva; con más de 6 puntos se abrevia (los tres primeros, «…» y el último). */
function curvePoints(points: readonly Point[]): string {
  const f = ([a, b]: Point): string => `(${p(a)}; ${p(b)})`;
  return points.length <= 6 ? points.map(f).join(' ') : `${points.slice(0, 3).map(f).join(' ')} … ${f(points[points.length - 1] as Point)} (${points.length} puntos)`;
}

function residualText(r: ResidualSpec | null | undefined, stress: string): string {
  return r ? `; residual c = ${p(r.cohesion)} ${stress}, φ = ${p(r.friction_angle)}°` : '';
}

/** Parámetros de la ley de una junta, en una celda. */
export function jointStrengthText(strength: NonNullable<Material['joints']>[number]['strength'], stress: string): string {
  switch (strength.model) {
    case 'mohr_coulomb':
      return `c = ${p(strength.cohesion)} ${stress}; φ = ${p(strength.friction_angle)}°${residualText(strength.residual, stress)}`;
    case 'barton_bandis':
      return `φr = ${p(strength.phi_r)}°; JRC = ${p(strength.jrc)}; JCS = ${p(strength.jcs)} ${stress}`;
    case 'shear_normal':
      return `curva τ–σ′n (${stress}): ${curvePoints(strength.strength_curve ?? [])}`;
  }
}

/**
 * Bloques de materiales de M1, después de los de Hoek-Brown y SHANSEP: Barton-Bandis, curva τ–σ′n, moduladora, residual y juntas. Vacío si el modelo no
 * usa ninguna capacidad nueva, así que el informe de un modelo v0.6 es el mismo.
 */
export function m1MaterialBlocks(model: ModelDoc): ReportBlock[] {
  const stress = stressUnit(model);
  const blocks: ReportBlock[] = [];

  const bb = model.materials.filter((m) => m.model === 'barton_bandis');
  if (bb.length > 0) {
    blocks.push({ kind: 'table', title: 'Materiales Barton-Bandis', header: ['Id', 'φr (°)', 'JRC', `JCS (${stress})`], rows: bb.map((m) => [m.id, p(m.phi_r), p(m.jrc), p(m.jcs)]) });
    blocks.push({ kind: 'paragraph', text: BARTON_BANDIS_REPORT_NOTE });
  }

  const curves = model.materials.filter((m) => m.model === 'shear_normal');
  for (const m of curves) {
    blocks.push({ kind: 'table', title: `Curva τ–σ′n del material ${m.id}`, header: [`σ′n (${stress})`, `τ (${stress})`], rows: (m.strength_curve ?? []).map(([s, t]) => [p(s), p(t)]) });
  }
  if (curves.length > 0) blocks.push({ kind: 'paragraph', text: SHEAR_NORMAL_REPORT_NOTE });

  const modulated = model.materials.filter((m) => (m.anisotropy?.length ?? 0) > 0);
  for (const m of modulated) {
    blocks.push({ kind: 'table', title: `Moduladora de la resistencia del material ${m.id} (α en el marco del deslizamiento)`, header: ['α (°)', 'f'], rows: (m.anisotropy ?? []).map(([a, f]) => [p(a), p(f)]) });
  }
  if (modulated.length > 0) blocks.push({ kind: 'paragraph', text: ANISOTROPY_REPORT_NOTE });

  const withResidual = model.materials.filter((m) => m.residual);
  if (withResidual.length > 0) {
    blocks.push({
      kind: 'table',
      title: 'Resistencia residual',
      header: ['Id', `c pico (${stress})`, `c residual (${stress})`, 'φ pico (°)', 'φ residual (°)'],
      rows: withResidual.map((m) => [m.id, p(m.cohesion), p(m.residual?.cohesion), p(m.friction_angle), p(m.residual?.friction_angle)]),
    });
    blocks.push({ kind: 'paragraph', text: RESIDUAL_REPORT_NOTE });
  }

  const withJoints = model.materials.filter((m) => (m.joints?.length ?? 0) > 0);
  if (withJoints.length > 0) {
    const rows: string[][] = [];
    for (const m of withJoints) {
      (m.joints ?? []).forEach((j, k) => {
        rows.push([m.id, String(k + 1), p(j.dip), j.dip_direction === 'right' ? 'Derecha' : 'Izquierda', p(j.a), p(j.b), JOINT_LAW_LABEL[j.strength.model], jointStrengthText(j.strength, stress)]);
      });
    }
    blocks.push({ kind: 'table', title: 'Juntas', header: ['Material', 'Familia', 'Buzamiento (°)', 'Buza hacia', 'A (°)', 'B (°)', 'Ley', 'Parámetros de la ley'], rows });
    blocks.push({ kind: 'paragraph', text: JOINTS_REPORT_NOTE });
  }
  return blocks;
}

/** ¿Alguna dovela del informe trae una entrada de una ley nueva (Barton-Bandis, curva τ–σ′n o junta)? Entonces el lazo ya no es solo de Hoek-Brown. */
export function hasNewLoopLaws(r: MethodReport): boolean {
  return (r.strength?.slices ?? []).some((s) => isNewLoopLaw(s.law));
}

/** Rótulo de las pasadas del lazo: el de siempre (Hoek-Brown) salvo que entren las leyes nuevas. */
export function loopPassesLabel(r: MethodReport): string {
  return hasNewLoopLaws(r) ? 'Pasadas del lazo de resistencia no lineal' : 'Pasadas del lazo de Hoek-Brown';
}

/**
 * Filas de «Parámetros por método» de M1 (F8.10): las dovelas con la base gobernada por una junta (con sus familias) y el rango del factor de la moduladora.
 * Vacío sin entradas `joint`, `anisotropy` ni `factor` de SHANSEP.
 */
export function m1MethodParameterRows(label: string, r: MethodReport): string[][] {
  const rows: string[][] = [];
  const entries = r.strength?.slices ?? [];
  const joints = entries.filter((s) => s.law === 'joint');
  if (joints.length > 0) {
    const families = [...new Set(joints.map((s) => (s.law === 'joint' ? s.joint + 1 : 0)))].sort((a, b) => a - b);
    rows.push([label, 'Dovelas con la base gobernada por una junta', `${joints.length} de ${r.slices.length} (${families.length === 1 ? 'familia' : 'familias'} ${families.join(', ')})`]);
  }
  const factors: number[] = [];
  for (const s of entries) {
    if (s.law === 'anisotropy') factors.push(s.factor);
    else if (s.law === 'shansep' && s.factor !== undefined) factors.push(s.factor);
  }
  if (factors.length > 0) {
    rows.push([label, 'Factor de la moduladora (mínimo a máximo)', `${fixed(Math.min(...factors), 3)} a ${fixed(Math.max(...factors), 3)} en ${factors.length} ${factors.length === 1 ? 'dovela' : 'dovelas'}`]);
  }
  return rows;
}
