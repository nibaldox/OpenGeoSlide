// Tabla de paridad entre la validación local del editor y el motor para las reglas de la v0.8 (briefs/07_CONTRATOS_M1.md F8.1 a F8.7 y E18b).
//
// Un caso por regla. Cada caso lleva el veredicto del motor (`ogs analyze`) y, si lo rechaza, su mensaje exacto (lo que sigue a
// «ogs: InvalidModel: »): el editor debe dar el mismo veredicto y ese mismo texto en su **primer** error, porque el motor se detiene en el
// primero. Los casos `order` incumplen dos reglas a la vez, para fijar el orden.
// `parity.v08.test.ts` comprueba la tabla contra el editor siempre, y contra el binario real con `OGS_V08_ENGINE` y `OGS_BIN`.
// Solo para tests; no se importa desde código de producción.

import type { JointSpec, Material, Point, Reinforcement } from '../../engine/types';
import type { ModelDoc } from '../types';
import { itoPile } from './reinforcementFixtures';

export interface V08ParityCase {
  name: string;
  /** Sección del contrato que fija la regla. */
  rule: 'F8.1' | 'F8.2' | 'F8.3' | 'F8.4' | 'F8.5' | 'F8.6' | 'F8.7' | 'E18b' | 'orden';
  doc: ModelDoc;
  verdict: 'accept' | 'reject';
  /** Mensaje exacto del motor. Sin él, el rechazo es del analizador del JSON (un campo que falta o un valor que no existe) y solo se compara el veredicto. */
  message?: string;
}

const MC: Material = { id: 'm', name: 'Material', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 30 };
const HB: Material = { id: 'm', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7 };
const UNDRAINED: Material = { id: 'm', name: 'Arcilla', model: 'undrained', unit_weight: 18, undrained_strength: 60 };
const SHANSEP: Material = { id: 'm', name: 'Arcilla', model: 'shansep', unit_weight: 18, shansep: { ratio: 0.25, ocr: 2 } };
const BB: Material = { id: 'm', name: 'Estratificación', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 };
const CURVE_POINTS: Point[] = [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]];
const CURVE: Material = { id: 'm', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, strength_curve: CURVE_POINTS };
const ANISOTROPY: Point[] = [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]];

const jointMc = (extra: Partial<JointSpec> = {}): JointSpec => ({ dip: 35, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22 }, ...extra });
const jointBb = (extra: Partial<JointSpec['strength']> = {}): JointSpec => ({ dip: 35, dip_direction: 'right', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000, ...extra } });
const jointCurve = (points: Point[] = CURVE_POINTS): JointSpec => ({ dip: 50, dip_direction: 'left', a: 5, b: 5, strength: { model: 'shear_normal', strength_curve: points } });

/** Talud de ACADS 1(a) (10 m, 2:1) con un círculo fijo: se puede calcular con todas las leyes. */
function doc(material: Material | Material[], extra: Partial<ModelDoc> = {}, analysis: Partial<ModelDoc['analysis']> = {}): ModelDoc {
  const materials = Array.isArray(material) ? material : [material];
  return {
    format: 'opengeoslide',
    version: '0.8',
    meta: { id: 'paridad-v08', title: 'Paridad v0.8' },
    units: 'SI',
    materials,
    regions: [{ material: materials[0]!.id, polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }],
    slope: { direction: 'auto' },
    analysis: { methods: ['bishop', 'spencer'], slices: 30, surface: { type: 'circle', xc: 26.17, yc: 59.59, r: 34.8 }, ...analysis },
    ...extra,
  };
}

/** `n` pares con la primera columna creciente desde `from`, de a `step`. */
const ramp = (n: number, from: number, step: number, y: (i: number) => number): Point[] => Array.from({ length: n }, (_, i): Point => [from + i * step, y(i)]);

const forbidden = (model: string, field: string): string => `el material 'm' con model "${model}" no admite el campo '${field}'`;
const required = (model: string, field: string): string => `el material 'm' con model "${model}" requiere el campo '${field}'`;
const jointForbidden = (k: number, model: string, field: string): string => `la junta ${k} del material 'm' con model "${model}" no admite el campo '${field}'`;
const jointRequired = (k: number, model: string, field: string): string => `la junta ${k} del material 'm' con model "${model}" requiere el campo '${field}'`;
const CRACK_AUTO = 'analysis.tension_crack.depth "auto" no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal; use una profundidad fija';
const ITO_MATSUI = 'lateral_pressure (Ito-Matsui) no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal';
/** Pilote vertical con presión del suelo de Ito-Matsui, de la superficie (y = 30 en x = 40) hacia abajo. */
const pile: Reinforcement = itoPile({ x1: 40, y1: 30, x2: 40, y2: 22 });
/** El campo `shansep` del material (el bloque de parámetros), que se llama igual que el modelo. */
const SHANSEP_BLOCK = 'shansep';
const without = <T extends object>(value: T, key: string): T => Object.fromEntries(Object.entries(value).filter(([k]) => k !== key)) as T;

export const V08_PARITY_CASES: V08ParityCase[] = [
  // ── F8.1: la puerta de la versión ──
  { name: 'puerta: barton_bandis con version 0.7', rule: 'F8.1', doc: doc(BB, { version: '0.7' }), verdict: 'reject', message: 'materials[0].model = "barton_bandis" requiere version "0.8"' },
  { name: 'puerta: shear_normal con version 0.6', rule: 'F8.1', doc: doc(CURVE, { version: '0.6' }), verdict: 'reject', message: 'materials[0].model = "shear_normal" requiere version "0.8"' },
  { name: 'puerta: anisotropy con version 0.7', rule: 'F8.1', doc: doc({ ...MC, anisotropy: ANISOTROPY }, { version: '0.7' }), verdict: 'reject', message: 'materials[0].anisotropy requiere version "0.8"' },
  { name: 'puerta: joints con version 0.7', rule: 'F8.1', doc: doc({ ...MC, joints: [jointMc()] }, { version: '0.7' }), verdict: 'reject', message: 'materials[0].joints requiere version "0.8"' },
  { name: 'puerta: residual con version 0.7', rule: 'F8.1', doc: doc({ ...MC, residual: { cohesion: 5, friction_angle: 20 } }, { version: '0.7' }), verdict: 'reject', message: 'materials[0].residual requiere version "0.8"' },
  { name: 'puerta: strength_state con version 0.7', rule: 'F8.1', doc: doc(MC, { version: '0.7' }, { strength_state: 'peak' }), verdict: 'reject', message: 'analysis.strength_state requiere version "0.8"' },
  { name: 'puerta: un modelo sin campos de la 0.8 vale con version 0.8', rule: 'F8.1', doc: doc(MC), verdict: 'accept' },

  // ── F8.2: Barton-Bandis ──
  { name: 'Barton-Bandis válido', rule: 'F8.2', doc: doc(BB), verdict: 'accept' },
  { name: 'Barton-Bandis con ru y γsat', rule: 'F8.2', doc: doc({ ...BB, ru: 0.2, unit_weight_sat: 27 }), verdict: 'accept' },
  { name: 'Barton-Bandis: JRC = 0 (extremo válido)', rule: 'F8.2', doc: doc({ ...BB, jrc: 0 }), verdict: 'accept' },
  { name: 'Barton-Bandis: JRC = 20 (extremo válido)', rule: 'F8.2', doc: doc({ ...BB, jrc: 20 }), verdict: 'accept' },
  { name: 'Barton-Bandis: phi_r = 0', rule: 'F8.2', doc: doc({ ...BB, phi_r: 0 }), verdict: 'reject', message: "el phi_r del material 'm' debe ser finito y estar en (0, 70)" },
  { name: 'Barton-Bandis: phi_r = 70', rule: 'F8.2', doc: doc({ ...BB, phi_r: 70 }), verdict: 'reject', message: "el phi_r del material 'm' debe ser finito y estar en (0, 70)" },
  { name: 'Barton-Bandis: JRC = 20,5', rule: 'F8.2', doc: doc({ ...BB, jrc: 20.5 }), verdict: 'reject', message: "el JRC del material 'm' debe estar en [0, 20]" },
  { name: 'Barton-Bandis: JRC negativo', rule: 'F8.2', doc: doc({ ...BB, jrc: -1 }), verdict: 'reject', message: "el JRC del material 'm' debe estar en [0, 20]" },
  { name: 'Barton-Bandis: JCS = 0', rule: 'F8.2', doc: doc({ ...BB, jcs: 0 }), verdict: 'reject', message: "el JCS del material 'm' debe ser finito y > 0" },
  { name: 'Barton-Bandis sin phi_r', rule: 'F8.2', doc: doc(without(BB, 'phi_r')), verdict: 'reject', message: required('barton_bandis', 'phi_r') },
  { name: 'Barton-Bandis sin jrc', rule: 'F8.2', doc: doc(without(BB, 'jrc')), verdict: 'reject', message: required('barton_bandis', 'jrc') },
  { name: 'Barton-Bandis sin jcs', rule: 'F8.2', doc: doc(without(BB, 'jcs')), verdict: 'reject', message: required('barton_bandis', 'jcs') },
  { name: 'Barton-Bandis con cohesion', rule: 'F8.2', doc: doc({ ...BB, cohesion: 5 }), verdict: 'reject', message: forbidden('barton_bandis', 'cohesion') },
  { name: 'Barton-Bandis con friction_angle', rule: 'F8.2', doc: doc({ ...BB, friction_angle: 30 }), verdict: 'reject', message: forbidden('barton_bandis', 'friction_angle') },
  { name: 'Barton-Bandis con undrained_strength', rule: 'F8.2', doc: doc({ ...BB, undrained_strength: 30 }), verdict: 'reject', message: forbidden('barton_bandis', 'undrained_strength') },
  { name: 'Barton-Bandis con ucs', rule: 'F8.2', doc: doc({ ...BB, ucs: 30000 }), verdict: 'reject', message: forbidden('barton_bandis', 'ucs') },
  { name: 'Barton-Bandis con shansep', rule: 'F8.2', doc: doc({ ...BB, shansep: { ratio: 0.25, ocr: 1 } }), verdict: 'reject', message: forbidden('barton_bandis', SHANSEP_BLOCK) },
  { name: 'Barton-Bandis con strength_curve', rule: 'F8.2', doc: doc({ ...BB, strength_curve: CURVE_POINTS }), verdict: 'reject', message: forbidden('barton_bandis', 'strength_curve') },
  { name: 'Barton-Bandis con anisotropy', rule: 'F8.2', doc: doc({ ...BB, anisotropy: ANISOTROPY }), verdict: 'reject', message: forbidden('barton_bandis', 'anisotropy') },
  { name: 'Barton-Bandis con joints', rule: 'F8.2', doc: doc({ ...BB, joints: [jointMc()] }), verdict: 'reject', message: forbidden('barton_bandis', 'joints') },
  { name: 'Barton-Bandis con residual', rule: 'F8.2', doc: doc({ ...BB, residual: { cohesion: 0, friction_angle: 20 } }), verdict: 'reject', message: forbidden('barton_bandis', 'residual') },
  { name: 'Mohr-Coulomb con phi_r', rule: 'F8.2', doc: doc({ ...MC, phi_r: 28 }), verdict: 'reject', message: forbidden('mohr_coulomb', 'phi_r') },
  { name: 'no drenado con jrc', rule: 'F8.2', doc: doc({ ...UNDRAINED, jrc: 8 }), verdict: 'reject', message: forbidden('undrained', 'jrc') },
  { name: 'Hoek-Brown con jcs', rule: 'F8.2', doc: doc({ ...HB, jcs: 50000 }), verdict: 'reject', message: forbidden('hoek_brown', 'jcs') },
  { name: 'SHANSEP con phi_r', rule: 'F8.2', doc: doc({ ...SHANSEP, phi_r: 28 }), verdict: 'reject', message: forbidden('shansep', 'phi_r') },

  // ── F8.3: curva τ–σ′n ──
  { name: 'curva válida (la del contrato)', rule: 'F8.3', doc: doc({ ...CURVE, ru: 0.3 }), verdict: 'accept' },
  { name: 'curva de 2 puntos (el mínimo)', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: [[0, 5], [200, 120]] }), verdict: 'accept' },
  { name: 'curva de 100 puntos (el máximo)', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: ramp(100, 0, 10, (i) => 2 + i * 5) }), verdict: 'accept' },
  { name: 'curva con τ que baja (no se exige monotonía ni convexidad)', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: [[0, 10], [50, 40], [100, 35], [400, 150]] }), verdict: 'accept' },
  { name: 'curva que no empieza en σ′n = 0', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: [[10, 12], [100, 60], [500, 250]] }), verdict: 'accept' },
  { name: 'curva de 1 punto', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: [[0, 0]] }), verdict: 'reject', message: "la strength_curve del material 'm' debe tener de 2 a 100 pares, no 1" },
  { name: 'curva de 101 puntos', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: ramp(101, 0, 10, (i) => i * 5) }), verdict: 'reject', message: "la strength_curve del material 'm' debe tener de 2 a 100 pares, no 101" },
  { name: 'curva con σ′n negativo', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: [[-1, 0], [10, 8], [100, 55]] }), verdict: 'reject', message: "la strength_curve del material 'm' debe tener σ′n ≥ 0" },
  { name: 'curva con σ′n repetido', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: [[0, 0], [10, 8], [10, 9], [100, 55]] }), verdict: 'reject', message: "la strength_curve del material 'm' debe tener σ′n estrictamente creciente" },
  { name: 'curva con σ′n decreciente', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: [[0, 0], [100, 55], [10, 8]] }), verdict: 'reject', message: "la strength_curve del material 'm' debe tener σ′n estrictamente creciente" },
  { name: 'curva con τ negativo', rule: 'F8.3', doc: doc({ ...CURVE, strength_curve: [[0, 0], [10, -1], [100, 55]] }), verdict: 'reject', message: "la strength_curve del material 'm' debe tener τ ≥ 0" },
  { name: 'shear_normal sin strength_curve', rule: 'F8.3', doc: doc(without(CURVE, 'strength_curve')), verdict: 'reject', message: required('shear_normal', 'strength_curve') },
  { name: 'curva con cohesion', rule: 'F8.3', doc: doc({ ...CURVE, cohesion: 5 }), verdict: 'reject', message: forbidden('shear_normal', 'cohesion') },
  { name: 'curva con phi_r', rule: 'F8.3', doc: doc({ ...CURVE, phi_r: 28 }), verdict: 'reject', message: forbidden('shear_normal', 'phi_r') },
  { name: 'curva con anisotropy', rule: 'F8.3', doc: doc({ ...CURVE, anisotropy: ANISOTROPY }), verdict: 'reject', message: forbidden('shear_normal', 'anisotropy') },
  { name: 'curva con joints', rule: 'F8.3', doc: doc({ ...CURVE, joints: [jointMc()] }), verdict: 'reject', message: forbidden('shear_normal', 'joints') },
  { name: 'curva con residual', rule: 'F8.3', doc: doc({ ...CURVE, residual: { cohesion: 0, friction_angle: 20 } }), verdict: 'reject', message: forbidden('shear_normal', 'residual') },
  { name: 'Mohr-Coulomb con strength_curve', rule: 'F8.3', doc: doc({ ...MC, strength_curve: CURVE_POINTS }), verdict: 'reject', message: forbidden('mohr_coulomb', 'strength_curve') },
  { name: 'Hoek-Brown con strength_curve', rule: 'F8.3', doc: doc({ ...HB, strength_curve: CURVE_POINTS }), verdict: 'reject', message: forbidden('hoek_brown', 'strength_curve') },

  // ── F8.4: moduladora ──
  { name: 'moduladora en Mohr-Coulomb (la del contrato)', rule: 'F8.4', doc: doc({ ...MC, anisotropy: ANISOTROPY }), verdict: 'accept' },
  { name: 'moduladora en no drenado', rule: 'F8.4', doc: doc({ ...UNDRAINED, anisotropy: ANISOTROPY }), verdict: 'accept' },
  { name: 'moduladora en SHANSEP', rule: 'F8.4', doc: doc({ ...SHANSEP, anisotropy: ANISOTROPY }), verdict: 'accept' },
  { name: 'moduladora de 2 pares (el mínimo)', rule: 'F8.4', doc: doc({ ...MC, anisotropy: [[-90, 1], [90, 0.8]] }), verdict: 'accept' },
  { name: 'moduladora de 50 pares (el máximo)', rule: 'F8.4', doc: doc({ ...MC, anisotropy: ramp(50, -90, 3.5, () => 1) }), verdict: 'accept' },
  { name: 'moduladora en Hoek-Brown', rule: 'F8.4', doc: doc({ ...HB, anisotropy: ANISOTROPY }), verdict: 'reject', message: forbidden('hoek_brown', 'anisotropy') },
  { name: 'moduladora de 1 par', rule: 'F8.4', doc: doc({ ...MC, anisotropy: [[0, 1]] }), verdict: 'reject', message: "la anisotropy del material 'm' debe tener de 2 a 50 pares, no 1" },
  { name: 'moduladora de 51 pares', rule: 'F8.4', doc: doc({ ...MC, anisotropy: ramp(51, -90, 3.5, () => 1) }), verdict: 'reject', message: "la anisotropy del material 'm' debe tener de 2 a 50 pares, no 51" },
  { name: 'moduladora con α = 91', rule: 'F8.4', doc: doc({ ...MC, anisotropy: [[-90, 1], [91, 1]] }), verdict: 'reject', message: "la anisotropy del material 'm' debe tener α en [-90, 90]" },
  { name: 'moduladora con α = −90,5', rule: 'F8.4', doc: doc({ ...MC, anisotropy: [[-90.5, 1], [90, 1]] }), verdict: 'reject', message: "la anisotropy del material 'm' debe tener α en [-90, 90]" },
  { name: 'moduladora con α repetido', rule: 'F8.4', doc: doc({ ...MC, anisotropy: [[-90, 1], [10, 1], [10, 0.6], [90, 1]] }), verdict: 'reject', message: "la anisotropy del material 'm' debe tener α estrictamente creciente" },
  { name: 'moduladora con f negativo', rule: 'F8.4', doc: doc({ ...MC, anisotropy: [[-90, 1], [10, -0.1], [90, 1]] }), verdict: 'reject', message: "la anisotropy del material 'm' debe tener f ≥ 0" },

  // ── F8.5: juntas ──
  { name: 'juntas Mohr-Coulomb en Mohr-Coulomb', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc()] }), verdict: 'accept' },
  { name: 'juntas en Hoek-Brown (Barton-Bandis y Mohr-Coulomb con residual, las del contrato)', rule: 'F8.5', doc: doc({ ...HB, joints: [jointBb(), jointMc({ dip: 70, a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30, residual: { cohesion: 0, friction_angle: 24 } } })] }), verdict: 'accept' },
  { name: 'junta con curva τ–σ′n', rule: 'F8.5', doc: doc({ ...MC, joints: [jointCurve()] }), verdict: 'accept' },
  { name: '4 familias (el máximo)', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc(), jointMc({ dip: 60 }), jointBb(), jointCurve()] }), verdict: 'accept' },
  { name: 'buzamiento 0 y 90, con su sentido', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ dip: 0 }), jointMc({ dip: 90, dip_direction: 'right' })] }), verdict: 'accept' },
  { name: 'ventana A = B (escalón) y A = 0, B = 90', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ a: 15, b: 15 }), jointMc({ dip: 60, a: 0, b: 90 })] }), verdict: 'accept' },
  { name: 'juntas en no drenado', rule: 'F8.5', doc: doc({ ...UNDRAINED, joints: [jointMc()] }), verdict: 'reject', message: forbidden('undrained', 'joints') },
  { name: 'juntas en SHANSEP', rule: 'F8.5', doc: doc({ ...SHANSEP, joints: [jointMc()] }), verdict: 'reject', message: forbidden('shansep', 'joints') },
  { name: 'lista de juntas vacía', rule: 'F8.5', doc: doc({ ...MC, joints: [] }), verdict: 'reject', message: "el material 'm' debe tener de 1 a 4 juntas, no 0" },
  { name: '5 familias', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc(), jointMc(), jointMc(), jointMc(), jointMc()] }), verdict: 'reject', message: "el material 'm' debe tener de 1 a 4 juntas, no 5" },
  { name: 'buzamiento 91', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ dip: 91 })] }), verdict: 'reject', message: "el dip de la junta 1 del material 'm' debe ser finito y estar en [0, 90]" },
  { name: 'buzamiento negativo', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ dip: -5 })] }), verdict: 'reject', message: "el dip de la junta 1 del material 'm' debe ser finito y estar en [0, 90]" },
  { name: 'ventana con A mayor que B', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ a: 20, b: 10 })] }), verdict: 'reject', message: "a y b de la junta 1 del material 'm' deben ser finitos, con 0 ≤ a ≤ b ≤ 90" },
  { name: 'ventana con B mayor que 90', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ a: 10, b: 91 })] }), verdict: 'reject', message: "a y b de la junta 1 del material 'm' deben ser finitos, con 0 ≤ a ≤ b ≤ 90" },
  { name: 'ventana con A negativo', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ a: -1, b: 10 })] }), verdict: 'reject', message: "a y b de la junta 1 del material 'm' deben ser finitos, con 0 ≤ a ≤ b ≤ 90" },
  { name: 'la segunda familia con buzamiento 95', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc(), jointMc({ dip: 95 })] }), verdict: 'reject', message: "el dip de la junta 2 del material 'm' debe ser finito y estar en [0, 90]" },
  { name: 'familia sin dip_direction', rule: 'F8.5', doc: doc({ ...MC, joints: [without(jointMc(), 'dip_direction')] }), verdict: 'reject' },
  { name: 'familia con dip_direction desconocido', rule: 'F8.5', doc: doc({ ...MC, joints: [{ ...jointMc(), dip_direction: 'up' as 'left' }] }), verdict: 'reject' },
  { name: 'junta Mohr-Coulomb sin cohesion', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', friction_angle: 22 } })] }), verdict: 'reject', message: jointRequired(1, 'mohr_coulomb', 'cohesion') },
  { name: 'junta Mohr-Coulomb sin friction_angle', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2 } })] }), verdict: 'reject', message: jointRequired(1, 'mohr_coulomb', 'friction_angle') },
  { name: 'junta Mohr-Coulomb con phi_r', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22, phi_r: 26 } })] }), verdict: 'reject', message: jointForbidden(1, 'mohr_coulomb', 'phi_r') },
  { name: 'junta Mohr-Coulomb con strength_curve', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22, strength_curve: CURVE_POINTS } })] }), verdict: 'reject', message: jointForbidden(1, 'mohr_coulomb', 'strength_curve') },
  { name: 'junta Mohr-Coulomb con cohesión negativa', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: -1, friction_angle: 22 } })] }), verdict: 'reject', message: "la cohesión de la junta 1 del material 'm' debe ser ≥ 0" },
  { name: 'junta Mohr-Coulomb con fricción 90', rule: 'F8.5', doc: doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 90 } })] }), verdict: 'reject', message: "el ángulo de fricción de la junta 1 del material 'm' debe estar en [0, 90)" },
  { name: 'junta Barton-Bandis con cohesion', rule: 'F8.5', doc: doc({ ...MC, joints: [jointBb({ cohesion: 2 })] }), verdict: 'reject', message: jointForbidden(1, 'barton_bandis', 'cohesion') },
  { name: 'junta Barton-Bandis con residual', rule: 'F8.5', doc: doc({ ...MC, joints: [jointBb({ residual: { cohesion: 0, friction_angle: 20 } })] }), verdict: 'reject', message: jointForbidden(1, 'barton_bandis', 'residual') },
  { name: 'junta Barton-Bandis sin jcs', rule: 'F8.5', doc: doc({ ...MC, joints: [{ ...jointBb(), strength: { model: 'barton_bandis', phi_r: 26, jrc: 6 } }] }), verdict: 'reject', message: jointRequired(1, 'barton_bandis', 'jcs') },
  { name: 'junta Barton-Bandis con JRC = 21 (el ejemplo de F8.7)', rule: 'F8.5', doc: doc({ ...MC, joints: [jointBb({ jrc: 21 })] }), verdict: 'reject', message: "el JRC de la junta 1 del material 'm' debe estar en [0, 20]" },
  { name: 'junta Barton-Bandis con phi_r = 75', rule: 'F8.5', doc: doc({ ...MC, joints: [jointBb({ phi_r: 75 })] }), verdict: 'reject', message: "el phi_r de la junta 1 del material 'm' debe ser finito y estar en (0, 70)" },
  { name: 'junta Barton-Bandis con JCS negativo', rule: 'F8.5', doc: doc({ ...MC, joints: [jointBb({ jcs: -1 })] }), verdict: 'reject', message: "el JCS de la junta 1 del material 'm' debe ser finito y > 0" },
  { name: 'junta de curva con 1 punto', rule: 'F8.5', doc: doc({ ...MC, joints: [jointCurve([[0, 0]])] }), verdict: 'reject', message: "la strength_curve de la junta 1 del material 'm' debe tener de 2 a 100 pares, no 1" },
  { name: 'junta de curva con τ negativo', rule: 'F8.5', doc: doc({ ...MC, joints: [jointCurve([[0, 0], [10, -2]])] }), verdict: 'reject', message: "la strength_curve de la junta 1 del material 'm' debe tener τ ≥ 0" },
  { name: 'junta de curva sin strength_curve', rule: 'F8.5', doc: doc({ ...MC, joints: [{ ...jointCurve(), strength: { model: 'shear_normal' } }] }), verdict: 'reject', message: jointRequired(1, 'shear_normal', 'strength_curve') },
  { name: 'junta de curva con jrc', rule: 'F8.5', doc: doc({ ...MC, joints: [{ ...jointCurve(), strength: { model: 'shear_normal', strength_curve: CURVE_POINTS, jrc: 5 } }] }), verdict: 'reject', message: jointForbidden(1, 'shear_normal', 'jrc') },
  { name: 'junta con una ley que no existe', rule: 'F8.5', doc: doc({ ...MC, joints: [{ ...jointMc(), strength: { model: 'hoek_brown', cohesion: 2, friction_angle: 22 } as unknown as JointSpec['strength'] }] }), verdict: 'reject' },

  // ── F8.6: residual y estado de resistencia ──
  { name: 'residual con el estado «pico» (se guarda sin usarla)', rule: 'F8.6', doc: doc({ ...MC, residual: { cohesion: 5, friction_angle: 20 } }), verdict: 'accept' },
  { name: 'residual igual a la de pico', rule: 'F8.6', doc: doc({ ...MC, residual: { cohesion: 12, friction_angle: 30 } }), verdict: 'accept' },
  { name: 'estado «residual» con la residual definida', rule: 'F8.6', doc: doc({ ...MC, residual: { cohesion: 5, friction_angle: 20 } }, {}, { strength_state: 'residual' }), verdict: 'accept' },
  { name: 'estado «peak» explícito', rule: 'F8.6', doc: doc(MC, {}, { strength_state: 'peak' }), verdict: 'accept' },
  { name: 'estado «residual» con no drenado (conserva su resistencia)', rule: 'F8.6', doc: doc(UNDRAINED, {}, { strength_state: 'residual' }), verdict: 'accept' },
  { name: 'estado «residual» con Barton-Bandis (JRC = 0)', rule: 'F8.6', doc: doc(BB, {}, { strength_state: 'residual' }), verdict: 'accept' },
  { name: 'estado «residual» con juntas Mohr-Coulomb y sus residuales', rule: 'F8.6', doc: doc({ ...MC, residual: { cohesion: 5, friction_angle: 20 }, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22, residual: { cohesion: 0, friction_angle: 15 } } })] }, {}, { strength_state: 'residual' }), verdict: 'accept' },
  { name: 'estado «residual» con Hoek-Brown y una junta Barton-Bandis (ninguno pide residual)', rule: 'F8.6', doc: doc({ ...HB, joints: [jointBb()] }, {}, { strength_state: 'residual' }), verdict: 'accept' },
  { name: 'cohesión residual mayor que la de pico', rule: 'F8.6', doc: doc({ ...MC, residual: { cohesion: 13, friction_angle: 20 } }), verdict: 'reject', message: "la cohesión residual del material 'm' debe ser finita, ≥ 0 y no mayor que la de pico" },
  { name: 'cohesión residual negativa', rule: 'F8.6', doc: doc({ ...MC, residual: { cohesion: -1, friction_angle: 20 } }), verdict: 'reject', message: "la cohesión residual del material 'm' debe ser finita, ≥ 0 y no mayor que la de pico" },
  { name: 'fricción residual mayor que la de pico', rule: 'F8.6', doc: doc({ ...MC, residual: { cohesion: 5, friction_angle: 31 } }), verdict: 'reject', message: "el ángulo de fricción residual del material 'm' debe estar en [0, 90) y no ser mayor que el de pico" },
  { name: 'residual en no drenado', rule: 'F8.6', doc: doc({ ...UNDRAINED, residual: { cohesion: 5, friction_angle: 0 } }), verdict: 'reject', message: forbidden('undrained', 'residual') },
  { name: 'residual en Hoek-Brown', rule: 'F8.6', doc: doc({ ...HB, residual: { cohesion: 5, friction_angle: 20 } }), verdict: 'reject', message: forbidden('hoek_brown', 'residual') },
  { name: 'residual en SHANSEP', rule: 'F8.6', doc: doc({ ...SHANSEP, residual: { cohesion: 5, friction_angle: 0 } }), verdict: 'reject', message: forbidden('shansep', 'residual') },
  { name: 'estado «residual» y un Mohr-Coulomb sin residual', rule: 'F8.6', doc: doc(MC, {}, { strength_state: 'residual' }), verdict: 'reject', message: 'materials[0].residual es obligatorio con analysis.strength_state "residual"' },
  { name: 'estado «residual» y el segundo material sin residual', rule: 'F8.6', doc: doc([{ ...MC, residual: { cohesion: 5, friction_angle: 20 } }, { ...MC, id: 'n', name: 'Otro' }], {}, { strength_state: 'residual' }), verdict: 'reject', message: 'materials[1].residual es obligatorio con analysis.strength_state "residual"' },
  { name: 'estado «residual» y una junta Mohr-Coulomb sin residual', rule: 'F8.6', doc: doc({ ...MC, residual: { cohesion: 5, friction_angle: 20 }, joints: [jointMc()] }, {}, { strength_state: 'residual' }), verdict: 'reject', message: 'materials[0].joints[0].strength.residual es obligatorio con analysis.strength_state "residual"' },
  { name: 'estado «residual»: Hoek-Brown con la segunda junta Mohr-Coulomb sin residual', rule: 'F8.6', doc: doc({ ...HB, joints: [jointBb(), jointMc()] }, {}, { strength_state: 'residual' }), verdict: 'reject', message: 'materials[0].joints[1].strength.residual es obligatorio con analysis.strength_state "residual"' },
  { name: 'residual de una junta con cohesión mayor que la de pico de la junta', rule: 'F8.6', doc: doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22, residual: { cohesion: 3, friction_angle: 15 } } })] }), verdict: 'reject', message: "la cohesión residual de la junta 1 del material 'm' debe ser finita, ≥ 0 y no mayor que la de pico" },
  { name: 'residual de una junta con fricción mayor que la de pico de la junta', rule: 'F8.6', doc: doc({ ...MC, joints: [jointMc({ strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22, residual: { cohesion: 1, friction_angle: 23 } } })] }), verdict: 'reject', message: "el ángulo de fricción residual de la junta 1 del material 'm' debe estar en [0, 90) y no ser mayor que el de pico" },
  { name: 'estado de resistencia que no existe', rule: 'F8.6', doc: doc(MC, {}, { strength_state: 'otro' as 'peak' }), verdict: 'reject' },

  // ── F8.7 y E18b: interacciones ──
  { name: 'joints y anisotropy en el mismo material', rule: 'F8.7', doc: doc({ ...MC, joints: [jointMc()], anisotropy: ANISOTROPY }), verdict: 'reject', message: "el material 'm' no admite joints y anisotropy a la vez" },
  { name: 'joints en un material y anisotropy en otro', rule: 'F8.7', doc: doc([{ ...MC, joints: [jointMc()] }, { ...MC, id: 'n', name: 'Otro', anisotropy: ANISOTROPY }]), verdict: 'accept' },
  { name: 'grieta automática con Barton-Bandis', rule: 'E18b', doc: doc(BB, {}, { tension_crack: { depth: 'auto', water_fill: 0 } }), verdict: 'reject', message: CRACK_AUTO },
  { name: 'grieta automática con curva τ–σ′n', rule: 'E18b', doc: doc(CURVE, {}, { tension_crack: { depth: 'auto', water_fill: 0 } }), verdict: 'reject', message: CRACK_AUTO },
  { name: 'grieta de profundidad fija con Barton-Bandis', rule: 'E18b', doc: doc(BB, {}, { tension_crack: { depth: 1, water_fill: 0 } }), verdict: 'accept' },
  { name: 'grieta automática con Mohr-Coulomb y una junta Barton-Bandis (las juntas no cuentan)', rule: 'E18b', doc: doc({ ...MC, joints: [jointBb()] }, {}, { tension_crack: { depth: 'auto', water_fill: 0 } }), verdict: 'accept' },
  { name: 'pilote Ito-Matsui con Barton-Bandis', rule: 'E18b', doc: doc(BB, { reinforcements: [pile] }), verdict: 'reject', message: ITO_MATSUI },
  { name: 'pilote Ito-Matsui con curva τ–σ′n', rule: 'E18b', doc: doc(CURVE, { reinforcements: [pile] }), verdict: 'reject', message: ITO_MATSUI },

  // ── Orden: dos reglas incumplidas a la vez; manda la primera del motor ──
  { name: 'orden: la puerta de la versión va antes que el rango', rule: 'orden', doc: doc({ ...BB, jrc: 25 }, { version: '0.7' }), verdict: 'reject', message: 'materials[0].model = "barton_bandis" requiere version "0.8"' },
  { name: 'orden: la puerta nombra el modelo antes que sus campos', rule: 'orden', doc: doc([{ ...MC, anisotropy: ANISOTROPY }, { ...BB, id: 'n', name: 'Otro' }], { version: '0.7' }), verdict: 'reject', message: 'materials[0].anisotropy requiere version "0.8"' },
  { name: 'orden: la grieta automática va antes que las reglas del material', rule: 'orden', doc: doc({ ...BB, phi_r: 0 }, {}, { tension_crack: { depth: 'auto', water_fill: 0 } }), verdict: 'reject', message: CRACK_AUTO },
  { name: 'orden: un campo prohibido va antes que el rango', rule: 'orden', doc: doc({ ...BB, cohesion: 5, phi_r: 0 }), verdict: 'reject', message: forbidden('barton_bandis', 'cohesion') },
  { name: 'orden: un campo que falta va antes que el rango de otro', rule: 'orden', doc: doc({ ...without(BB, 'jcs'), phi_r: 0 }), verdict: 'reject', message: required('barton_bandis', 'jcs') },
  { name: 'orden: phi_r, después JRC y después JCS', rule: 'orden', doc: doc({ ...BB, phi_r: 80, jrc: 30, jcs: 0 }), verdict: 'reject', message: "el phi_r del material 'm' debe ser finito y estar en (0, 70)" },
  { name: 'orden: la curva, primero σ′n creciente y después τ ≥ 0', rule: 'orden', doc: doc({ ...CURVE, strength_curve: [[0, 0], [10, -1], [5, 3]] }), verdict: 'reject', message: "la strength_curve del material 'm' debe tener σ′n estrictamente creciente" },
  { name: 'orden: joints con anisotropy va antes que la forma de la moduladora', rule: 'orden', doc: doc({ ...MC, joints: [jointMc({ dip: 95 })], anisotropy: [[0, 1]] }), verdict: 'reject', message: "el material 'm' no admite joints y anisotropy a la vez" },
  { name: 'orden: la residual del material va antes que sus juntas', rule: 'orden', doc: doc({ ...MC, residual: { cohesion: 99, friction_angle: 20 }, joints: [jointMc({ dip: 95 })] }), verdict: 'reject', message: "la cohesión residual del material 'm' debe ser finita, ≥ 0 y no mayor que la de pico" },
  { name: 'orden: la residual obligatoria del material va antes que la de su junta', rule: 'orden', doc: doc({ ...MC, joints: [jointMc()] }, {}, { strength_state: 'residual' }), verdict: 'reject', message: 'materials[0].residual es obligatorio con analysis.strength_state "residual"' },
  { name: 'orden: en una junta, el buzamiento va antes que la ventana y que la ley', rule: 'orden', doc: doc({ ...MC, joints: [jointMc({ dip: 95, a: 30, b: 10, strength: { model: 'mohr_coulomb', cohesion: -1, friction_angle: 22 } })] }), verdict: 'reject', message: "el dip de la junta 1 del material 'm' debe ser finito y estar en [0, 90]" },
  { name: 'orden: la primera familia va antes que la segunda', rule: 'orden', doc: doc({ ...MC, joints: [jointMc({ a: 30, b: 10 }), jointMc({ dip: 95 })] }), verdict: 'reject', message: "a y b de la junta 1 del material 'm' deben ser finitos, con 0 ≤ a ≤ b ≤ 90" },
  { name: 'orden: el primer material va antes que el segundo', rule: 'orden', doc: doc([{ ...MC, anisotropy: [[0, 1]] }, { ...BB, id: 'n', name: 'Otro', jrc: 30 }]), verdict: 'reject', message: "la anisotropy del material 'm' debe tener de 2 a 50 pares, no 1" },
];
