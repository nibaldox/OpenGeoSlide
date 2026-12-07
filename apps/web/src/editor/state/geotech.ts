// Avisos geotécnicos del modelo (R9-05c/d, R9-12a). Puro: lo usan `validateLocal` (Diagnósticos) y el informe PDF, de modo que
// los dos dicen lo mismo. Ninguno bloquea el cálculo ni cambia el contrato del motor (E12): solo hacen visible lo que el motor hace.
//
// - γsat: ya no lleva aviso de «sin verificar»: lo verifican V082a, V082b, V088 y V089 (E15k); solo avisa γsat < γ.
// - γsat < γ: un suelo saturado no pesa menos que el seco; casi siempre es un error de captura.
// - ru y piezométrica a la vez: en un material con `ru`, la presión de poros es `ru·σv` y la piezométrica **no se usa** para esa
//   presión (`crates/ogs-core/src/slicer.rs:604-610`: `if let Some(ru) = m.ru { ru·σv } else if let Some(z) = piezo {…}`).
// - ru en un material no drenado (F3.2): con φ = 0 la presión de poros no cambia la resistencia, así que ru no tiene efecto sobre Su.
// - piezométrica corta: fuera de su rango x el motor usa el nivel del extremo más cercano, es decir, la prolonga en horizontal
//   hasta los bordes del modelo (`crates/ogs-core/src/geometry.rs:621-627`, `piezometric_y`). Lo mismo vale para las líneas con nombre de la v0.10
//   (`water.piezometrics`, F10.8): su aviso las nombra por su id. Es un aviso solo de la web: el motor no emite un código para esto (W1a).

import type { Material, Point } from '../../engine/types';
import type { ModelDoc } from '../types';
import { isFiniteNumber } from './docUtils';
import { isImperialUnits, UNIT_FACTORS } from './units';

export interface GeotechAdvisory {
  /** Código estable (`editor.*`). */
  code: 'editor.gamma_sat_lt_gamma' | 'editor.ru_over_piezo' | 'editor.piezo_extrapolated' | 'editor.undrained_ru' | 'editor.hoek_brown_ucs';
  text: string;
  /** Puntero JSON al dato que lo causa. */
  path: string | null;
}

const isNum = (v: unknown): v is number => isFiniteNumber(v);

function num(n: number): string {
  return String(Number(n.toPrecision(6))).replace('.', ',');
}

/** Intervalo habitual de σci (X25 §5.2), en kPa; el aviso `editor.hoek_brown_ucs` lo cita en la unidad activa (R15B-05). */
const UCS_MIN_KPA = 1000;
const UCS_MAX_KPA = 300000;

/** Entero con espacios como separador de miles («6 265 630»). */
function spaced(n: number): string {
  const r = Math.round(n);
  return r < 10000 ? String(r) : String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** «1000 a 300 000 kPa (1 a 300 MPa)» en SI; «20 885 a 6 265 630 psf (145 a 43 511 psi)» en imperial. */
function ucsRangeText(imperial: boolean): string {
  if (!imperial) return `${spaced(UCS_MIN_KPA)} a ${spaced(UCS_MAX_KPA)} kPa (${UCS_MIN_KPA / 1000} a ${UCS_MAX_KPA / 1000} MPa)`;
  const psf = (kpa: number): number => kpa * UNIT_FACTORS.stress;
  return `${spaced(psf(UCS_MIN_KPA))} a ${spaced(psf(UCS_MAX_KPA))} psf (${spaced(psf(UCS_MIN_KPA) / 144)} a ${spaced(psf(UCS_MAX_KPA) / 144)} psi)`;
}

function materialName(m: Material): string {
  return `«${m.id}»`;
}

/** Línea piezométrica válida (≥ 2 puntos finitos), o `null`. */
export function validPiezo(doc: ModelDoc): Point[] | null {
  const line = doc.water?.piezometric_line;
  if (!Array.isArray(line) || line.length < 2) return null;
  for (const p of line) if (!(Array.isArray(p) && isNum(p[0]) && isNum(p[1]))) return null;
  return line;
}

/** Rango x del modelo (mínimo y máximo de los vértices de las regiones), o `null` si no hay vértices. */
export function modelExtentX(doc: ModelDoc): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of doc.regions) {
    for (const p of r.polygon) {
      if (Array.isArray(p) && isNum(p[0])) {
        lo = Math.min(lo, p[0]);
        hi = Math.max(hi, p[0]);
      }
    }
  }
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
}

/**
 * Tramos de la piezométrica que el motor **prolonga** en horizontal hasta los bordes del modelo (misma regla que
 * `geometry.rs:621-627`): a la izquierda con el nivel del primer punto, a la derecha con el del último.
 */
export function piezoExtension(doc: ModelDoc): { left: [Point, Point] | null; right: [Point, Point] | null } | null {
  const line = validPiezo(doc);
  const extent = modelExtentX(doc);
  if (!line || !extent) return null;
  const sorted = [...line].sort((a, b) => a[0] - b[0]);
  const first = sorted[0] as Point;
  const last = sorted[sorted.length - 1] as Point;
  const tol = 1e-9 * Math.max(1, extent[1] - extent[0]);
  const left: [Point, Point] | null = first[0] - extent[0] > tol ? [[extent[0], first[1]], first] : null;
  const right: [Point, Point] | null = extent[1] - last[0] > tol ? [last, [extent[1], last[1]]] : null;
  return left || right ? { left, right } : null;
}

/** Avisos geotécnicos del documento, en el orden γsat < γ, ru + piezométrica, piezométrica corta. */
export function geotechAdvisories(doc: ModelDoc): GeotechAdvisory[] {
  const out: GeotechAdvisory[] = [];
  const materials = Array.isArray(doc.materials) ? doc.materials : [];
  const piezo = validPiezo(doc);

  for (let i = 0; i < materials.length; i += 1) {
    const m = materials[i] as Material;
    if (m.model === 'hoek_brown' && isNum(m.ucs)) {
      const imperial = isImperialUnits(doc.units);
      const kpa = imperial ? m.ucs / UNIT_FACTORS.stress : m.ucs;
      if (kpa < UCS_MIN_KPA || kpa > UCS_MAX_KPA) out.push({
        code: 'editor.hoek_brown_ucs',
        text:
          `Material ${materialName(m)}: σci = ${num(m.ucs)} ${imperial ? 'psf' : 'kPa'} está fuera del intervalo habitual de ${ucsRangeText(imperial)}; ` +
          'revise si escribió un valor en MPa en lugar de la unidad de esfuerzo del modelo. No bloquea el cálculo.',
        path: `/materials/${i}/ucs`,
      });
    }
    if (isNum(m.unit_weight_sat) && isNum(m.unit_weight) && m.unit_weight > 0 && m.unit_weight_sat < m.unit_weight) {
      out.push({
        code: 'editor.gamma_sat_lt_gamma',
        text:
          `Material ${materialName(m)}: γsat (${num(m.unit_weight_sat)}) es menor que γ (${num(m.unit_weight)}). ` +
          'Un suelo saturado no pesa menos que el mismo suelo sin saturar; revise los dos valores. No bloquea el cálculo.',
        path: `/materials/${i}/unit_weight_sat`,
      });
    }
  }

  const undrainedRu = materials.map((m, i) => ({ m, i })).filter(({ m }) => m.model === 'undrained' && isNum(m.ru));
  if (undrainedRu.length > 0) {
    const names = undrainedRu.map(({ m }) => materialName(m)).join(', ');
    const many = undrainedRu.length > 1;
    out.push({
      code: 'editor.undrained_ru',
      text:
        `${many ? 'Los materiales no drenados' : 'El material no drenado'} ${names} ${many ? 'tienen' : 'tiene'} ru. ` +
        'Con el modelo «No drenado (Su)» el ángulo de fricción es 0, así que la presión de poros no cambia la resistencia y ru no tiene efecto sobre ella; ' +
        'solo el peso del suelo y la piezométrica siguen contando. No bloquea el cálculo.',
      path: `/materials/${(undrainedRu[0] as { i: number }).i}/ru`,
    });
  }

  if (piezo) {
    const withRu = materials.map((m, i) => ({ m, i })).filter(({ m }) => isNum(m.ru));
    if (withRu.length > 0) {
      const names = withRu.map(({ m }) => materialName(m)).join(', ');
      out.push({
        code: 'editor.ru_over_piezo',
        text:
          `El modelo tiene línea piezométrica y, a la vez, ru en ${withRu.length === 1 ? 'el material' : 'los materiales'} ${names}. ` +
          `En ${withRu.length === 1 ? 'ese material' : 'esos materiales'} la presión de poros sale de ru y no de la piezométrica: ru tiene precedencia. ` +
          'La piezométrica sigue actuando: con γsat, define dónde rige γsat (en el peso y en σv, bajo la línea) y, si queda sobre el terreno, ' +
          'aporta el agua embalsada con su peso y su empuje. Quite ru si quiere que la piezométrica fije también la presión de poros.',
        path: `/materials/${(withRu[0] as { i: number }).i}/ru`,
      });
    }

    const ext = piezoExtension(doc);
    const extent = modelExtentX(doc);
    if (ext && extent) {
      const u = isImperialUnits(doc.units) ? 'ft' : 'm';
      const sorted = [...piezo].sort((a, b) => a[0] - b[0]);
      const first = sorted[0] as Point;
      const last = sorted[sorted.length - 1] as Point;
      out.push({
        code: 'editor.piezo_extrapolated',
        text:
          `La línea piezométrica cubre x de ${num(first[0])} a ${num(last[0])} ${u} y el modelo va de ${num(extent[0])} a ${num(extent[1])} ${u}. ` +
          'Fuera de ese tramo el cálculo la extiende en horizontal hasta los bordes con el nivel del extremo más cercano. ' +
          'Agregue puntos hasta los bordes si el nivel real es otro.',
        path: '/water/piezometric_line',
      });
    }
  }

  // F10.8 (WEB-avisos): las líneas con nombre (`water.piezometrics`, v0.10) se prolongan igual que la línea por defecto, y el aviso nombra la línea por su id.
  // Una línea que no es válida (menos de 2 puntos o un punto que no es número) ya la rechaza la validación local: aquí no avisa.
  const extent = modelExtentX(doc);
  const named = doc.water?.piezometrics;
  if (extent && Array.isArray(named)) {
    named.forEach((entry, i) => {
      const line = entry?.line;
      if (!Array.isArray(line) || line.length < 2) return;
      if (!line.every((p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1]))) return;
      const sorted = [...line].sort((a, b) => a[0] - b[0]);
      const first = sorted[0] as Point;
      const last = sorted[sorted.length - 1] as Point;
      const tol = 1e-9 * Math.max(1, extent[1] - extent[0]);
      if (!(first[0] - extent[0] > tol || extent[1] - last[0] > tol)) return;
      const u = isImperialUnits(doc.units) ? 'ft' : 'm';
      out.push({
        code: 'editor.piezo_extrapolated',
        text:
          `La piezométrica «${entry.id}» cubre x de ${num(first[0])} a ${num(last[0])} ${u} y el modelo va de ${num(extent[0])} a ${num(extent[1])} ${u}. ` +
          'Fuera de ese tramo el cálculo la extiende en horizontal hasta los bordes con el nivel del extremo más cercano. ' +
          'Agregue puntos hasta los bordes si el nivel real es otro.',
        path: `/water/piezometrics/${i}/line`,
      });
    });
  }
  return out;
}
