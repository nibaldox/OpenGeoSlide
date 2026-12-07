// Validación local e inmediata del documento (X3 §2.5, nivel 1). Función pura, sin motor.
//
// Códigos `editor.*` de F1.4. La geometría sigue la semántica E12c (briefs/01_CONTRATOS_FASE1.md §F1.3):
// auto-intersección y solape son errores; aristas compartidas, tramos colineales compartidos y uniones en T
// son válidos. E12j (paridad con el motor): la región degenerada (área ≤ 1e-12·escala²) y el modelo sin `surface`
// ni `search` son errores; un vértice consecutivo repetido es un aviso (el motor lo acepta). Los rangos numéricos son los de briefs/00_CONTRATOS.md §1 y §4.5, más F1.1 (sismo y cargas).
// `path` es un puntero JSON. Los números de región y de arista de los textos son de base 1 (como en la UI).

import type { AnalysisSettings, GlobalSpec, JointSpec, Material, MaterialModel, Model, Point, Reinforcement, ResidualSpec } from '../../engine/types';
import { GLOBAL_GENERATED_MAX, GLOBAL_GENERATED_MIN, GLOBAL_SEED_MAX, GLOBAL_SEED_MIN, isGlobalAlgorithm } from '../../engine/globalSearch';
import type { Issue, ModelDoc } from '../types';
import { VERSION_FIELD_TABLE, roleValueErrors } from '../../io/ogsJson';
import { ENGINE_GATE_FROM, OGS_V08, OGS_V09, hasNonLinearStrength, isJointModel, isKnownOgsVersion, modelsIntroducedIn, unknownVersionMessage, versionAtLeast, versionGateMessage } from '../../engine/materialModels';
import { isFiniteNumber } from './docUtils';
import { WATER_UNIT_WEIGHT_DEFAULT_TEXT } from '../../engine/warnings';
import { geotechAdvisories, validPiezo } from './geotech';
import { checkPolylineAgainstModel } from './polylineGround';
import { validateProbabilistic } from './probabilistic';
import { validateRapidDrawdown } from './rapidDrawdown';
import { isImperialUnits } from './units';
import { reservedIdNotes } from '../../bridge/rigidMaterial';
import { PORE_GRID_INTERPOLATIONS, PORE_GRID_OUTSIDES, PORE_GRID_QUANTITIES, TIN_NO_EXTRAPOLATE_TEXT, checkPoreGridPoints, engineGridIdError, engineLineIdError } from './waterNamed';
import { validateV10Loads, validateV10Materials } from './validateLocal.v10mat';
import { boundsOf, dedupeConsecutive, findSelfIntersection, isDegenerateRegion, polygonsOverlap } from './polygonChecks';

// Los mensajes se redactan con las etiquetas de la interfaz (paneles y tabla), indican el rango válido con un
// ejemplo cuando ayuda y la acción a tomar. No nombran campos internos del JSON ni del motor: el código estable
// y el puntero JSON viajan aparte en `Issue.code` y `Issue.path`.

/**
 * Mensajes de cada regla numérica, completos y con la etiqueta del campo (también los usa panels/forms.ts, que los
 * muestra tal cual junto al campo). Empiezan con mayúscula y no terminan en punto.
 */
export const RULE_TEXT = {
  materialId: 'Identificador del material: no puede estar vacío; escriba un nombre corto (ej. arcilla)',
  unitWeight: 'Peso unitario γ: use un valor mayor que 0 (ej. 18 kN/m³ o 115 pcf)',
  unitWeightSat: 'Peso unitario saturado γsat: use un valor mayor que 0 (ej. 20 kN/m³ o 125 pcf), o déjelo vacío para usar γ',
  cohesion: 'Cohesión c: use un valor igual o mayor que 0 (ej. 5 kPa o 100 psf)',
  frictionAngle: 'Ángulo de fricción φ: use un valor desde 0° hasta menos de 90° (ej. 30)',
  ru: 'Coeficiente de presión de poros ru: use un valor desde 0 hasta menos de 1 (ej. 0,2), o déjelo vacío',
  waterUnitWeight: 'Peso unitario del agua γw: use un valor mayor que 0 (ej. 9,81 kN/m³ o 62,4 pcf)',
  piezoMinPoints: 'Línea piezométrica: indique al menos 2 puntos, o quítela si no hay nivel freático',
  piezoOrder: 'Línea piezométrica: la coordenada x debe aumentar de un punto al siguiente; ordene los puntos de izquierda a derecha',
  methodsEmpty: 'Métodos de análisis: marque al menos uno',
  methodsRepeated: 'Métodos de análisis: hay un método repetido; marque cada uno una sola vez',
  slices: 'Dovelas: use un número entero entre 3 y 2000 (ej. 50)',
  tolerance: 'Tolerancia: use un valor mayor que 0 y hasta 0,01 (ej. 0,00001)',
  maxIterations: 'Iteraciones máximas: use un número entero entre 1 y 100000 (ej. 500)',
  minMAlpha: 'm_α mínimo: use un valor mayor que 0 y hasta 1 (ej. 0,2)',
  surfaceCenterX: 'Centro xc del círculo de falla: escriba un número (ej. 45,5)',
  surfaceCenterY: 'Centro yc del círculo de falla: escriba un número (ej. 38,75)',
  surfaceCenter: 'Centro (xc, yc) del círculo de falla: escriba dos números (ej. 45,5 y 38,75)',
  surfaceRadius: 'Radio r del círculo de falla: use un valor mayor que 0 (ej. 25)',
  searchProduct:
    'Búsqueda: puntos de entrada × puntos de salida × radios por par no puede superar 2 000 000 de candidatos; reduzca alguno de los tres',
  maxRadiusFactor: 'Factor de radio máximo: use un valor mayor que 0,51 (ej. 5)',
  minWidth: 'Ancho mínimo: use un valor igual o mayor que 0, o déjelo vacío',
  kh: 'Coeficiente sísmico horizontal kh: use un valor entre 0 y 0,99 (ej. 0,15)',
  kv: 'Coeficiente sísmico vertical kv: use un valor entre −0,99 y 0,99 (ej. 0 o 0,05)',
  udlOrder: 'Carga distribuida: el inicio x1 debe ser menor que el fin x2; intercambie los valores',
  loadQ: 'Carga distribuida q: use un valor igual o mayor que 0 (ej. 20 kPa o 400 psf)',
  loadP: 'Carga lineal p: use un valor igual o mayor que 0 (ej. 50 kN/m o 3400 lbf/ft)',
  loadAngle: 'Ángulo de la carga lineal: use un valor entre −90° y 90° desde la vertical (ej. 0 = vertical hacia abajo)',
  loadDuplicateId: 'Identificador de carga: ya lo usa otra carga; use uno distinto',
  loadType: 'Tipo de carga: debe ser distribuida o lineal',
  version02:
    'Formato del archivo: las cargas y el sismo requieren el formato 0.2, pero este modelo declara el 0.1; cambie la versión del archivo a 0.2',
  noSurface:
    'Superficie de falla: no hay ninguna definida; en el panel «Superficie de falla» elija «Búsqueda» (superficie crítica automática) o «Fija» (círculo con centro y radio)',
  undrainedStrength: 'Resistencia no drenada Su: use un valor igual o mayor que 0 (ej. 25 kPa o 500 psf)',
  strengthDatum: 'Cota de referencia de Su: escriba un número (ej. 30 m); es una cota y, no una profundidad',
  strengthGradient: 'Gradiente de Su: escriba un número, positivo si Su crece hacia abajo (ej. 1,5 kPa/m o 10 psf/ft)',
  strengthLimit: 'Límite de Su: use un valor igual o mayor que 0, o déjelo vacío (ej. 60 kPa o 1200 psf)',
  suPair: 'Su variable con la cota: la cota de referencia y el gradiente van juntos; indique los dos o quite los dos',
  suLimitNeedsGradient: 'Límite de Su: solo se admite junto con el gradiente; indique el gradiente o quite el límite',
  mohrCoulombForbidsSu:
    'el modelo «Mohr-Coulomb» no admite la resistencia no drenada Su ni su variación con la cota; cambie el modelo a «No drenado (Su)» o quite ese dato',
  undrainedForbidsMohrCoulomb:
    'el modelo «No drenado (Su)» no admite cohesión ni ángulo de fricción (φ = 0); cambie el modelo a «Mohr-Coulomb» o quite ese dato',
  polylineMinPoints: 'Superficie fija (polilínea): indique al menos 2 puntos',
  polylineFinite: 'Superficie fija (polilínea): las coordenadas x e y deben ser números',
  polylineOrder:
    'Superficie fija (polilínea): la x debe ser estrictamente creciente, con una separación de al menos 1e-9 por el ancho del modelo; ordene los puntos de izquierda a derecha',
  // Texto del motor (`lib.rs`, F3.6), con el nombre del campo de la interfaz delante.
  bishopPolyline: "Métodos de análisis: el método 'bishop' solo admite superficies circulares; use spencer, morgenstern_price o janbu",
  intersliceNeedsMp:
    'Función de fuerzas entre dovelas: solo se usa con el método Morgenstern-Price; marque ese método o quite la función',
  intersliceNeedsPoints: 'Función de fuerzas entre dovelas: la función «Definida por puntos» requiere una tabla de puntos (ξ, f)',
  intersliceOnlyDataPoints: 'Función de fuerzas entre dovelas: la tabla de puntos solo se admite con la función «Definida por puntos»',
  intersliceMinPoints: 'Función de fuerzas entre dovelas: la tabla necesita al menos 2 puntos',
  intersliceFinite: 'Función de fuerzas entre dovelas: todos los valores de la tabla deben ser números finitos',
  intersliceStart: 'Función de fuerzas entre dovelas: la tabla debe empezar en ξ = 0',
  intersliceEnd: 'Función de fuerzas entre dovelas: la tabla debe terminar en ξ = 1',
  intersliceOrder: 'Función de fuerzas entre dovelas: ξ debe ser estrictamente creciente de un punto al siguiente',
  intersliceNegative: 'Función de fuerzas entre dovelas: f debe ser igual o mayor que 0 en todos los puntos',
  intersliceAllZero: 'Función de fuerzas entre dovelas: la tabla debe tener algún f > 0',
  // E15m-9: solo un γw EXPLÍCITO menor que 20 pcf es un error; un γw omitido es la nota `editor.water_unit_weight_default` (el motor usa 62,4 pcf).
  waterUnitWeightImperial:
    'Peso unitario del agua γw: el modelo está en unidades imperiales y γw es menor que 20 pcf (un valor como 9,81 es de kN/m³), así que el cálculo usaría un peso del agua ' +
    'varias veces menor que el real (62,4 pcf), las presiones de poros saldrían muy bajas y el factor de seguridad quedaría del lado inseguro. Escriba 62,4 pcf en la pestaña «Agua» o deje el campo vacío',
} as const;

/** Etiquetas de los campos de un refuerzo (v0.4); las usan los mensajes de aquí y los del panel «Refuerzos». */
export const REINFORCEMENT_LABEL = {
  id: 'Identificador',
  x1: 'Cabeza x1',
  y1: 'Cabeza y1',
  x2: 'Punta x2',
  y2: 'Punta y2',
  tensile_capacity: 'Capacidad a tracción',
  end1_capacity: 'Capacidad del extremo 1 (cabeza)',
  end2_capacity: 'Capacidad del extremo 2 (punta)',
  spacing: 'Espaciamiento',
  force: 'Fuerza de corte',
  angle: 'Ángulo',
  pressureModel: 'Modelo de presión del suelo',
  diameter: 'Diámetro',
  location: 'Ubicación de la fuerza',
  shear: 'Capacidad al corte',
  moment: 'Capacidad a momento',
  capacity: 'Capacidad',
  strength: 'Resistencia de adherencia por metro',
  bonded_length: 'Longitud adherida',
  adhesion: 'Adhesión de la interfaz',
  friction_angle: 'Fricción de la interfaz δ',
  coverage: 'Cobertura Rc',
  length1: 'Longitud de desarrollo en la cabeza',
  length2: 'Longitud de desarrollo en la punta',
} as const;

/** Reglas de los campos de un refuerzo, sin sujeto (siguen a la etiqueta: «<etiqueta>: <regla>»). */
export const REINFORCEMENT_RULE = {
  emptyId: 'no puede estar vacío; escriba un nombre corto (ej. ancla-1)',
  finite: 'escriba un número finito',
  nonNegative: 'use un valor igual o mayor que 0',
  positive: 'use un valor mayor que 0 (ej. 1)',
  friction: 'use un valor desde 0° hasta menos de 90° (ej. 25)',
  coverage: 'use un valor mayor que 0 y hasta 1 (ej. 0,8)',
  angleRange: 'use un valor entre −90° y 90°, sin incluirlos (0 es horizontal)',
  angleRequired: 'es obligatorio con la dirección «Ángulo»; escriba un valor entre −90° y 90°, sin incluirlos (0 es horizontal)',
  angleForbidden: 'solo se admite con la dirección «Ángulo»; quítelo o cambie la dirección',
  pressureBoth: 'un pilote lleva la fuerza de corte o la presión del suelo (Ito-Matsui), no las dos; quite una',
  pressureNeither: 'falta el dato; indique la fuerza de corte o elija la presión del suelo (Ito-Matsui)',
  pressureModel: 'solo se admite «ito_matsui»',
  pressureLocation: 'elija el centroide de la resultante («centroid») o la superficie de falla («slip_surface»)',
  capacityAlone: 'solo se admite junto con la presión del suelo (Ito-Matsui); quítela o elija la presión del suelo',
  capacityEmpty: 'indique la capacidad al corte, a momento o ambas; no puede quedar vacía',
} as const;

/** Regla del espaciamiento de un pilote con presión del suelo (E15i-1: `spacing > diameter`), con el diámetro ya escrito con su unidad. */
export function spacingOverDiameterRule(diameterText: string): string {
  return `debe ser mayor que el diámetro del pilote (${diameterText}); aumente el espaciamiento o reduzca el diámetro`;
}

/** Mensaje de un campo del refuerzo `index` (base 0): `Refuerzo 2, capacidad a tracción: use un valor…`. */
export function reinforcementFieldText(index: number, label: string, rule: string): string {
  return `Refuerzo ${index + 1}, ${lcFirst(label)}: ${rule}`;
}

/** Texto del motor (`reinforcements requiere version "0.4"`) con las palabras de la interfaz (E14a). */
function version04Text(declared: string): string {
  return `Formato del archivo: los refuerzos requieren el formato 0.4, pero este modelo declara el ${declared}; cambie la versión del archivo a 0.4`;
}

/** Texto del motor (`lateral_pressure requiere version "0.5"`, E15i-1) con las palabras de la interfaz. */
function version05PressureText(declared: string): string {
  return `Formato del archivo: la presión del suelo de un pilote (Ito-Matsui) y su capacidad requieren el formato 0.5, pero este modelo declara el ${declared}; cambie la versión del archivo a 0.5`;
}

/** Texto del motor (`tension_crack requiere version "0.5"`) con las palabras de la interfaz (E15a). */
function version05Text(declared: string): string {
  return `Formato del archivo: la grieta de tracción requiere el formato 0.5, pero este modelo declara el ${declared}; cambie la versión del archivo a 0.5`;
}

const crackValue = (v: unknown): string => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : fmt(v));

/**
 * Texto del motor (`analysis.tension_crack.depth debe ser finito y mayor que 0 (o "auto"), no {d}`) con las palabras de la interfaz
 * (E15b). Sin la cita del valor cuando el campo falta.
 */
export function crackDepthText(depth: unknown): string {
  return `Grieta de tracción, profundidad: debe ser finito y mayor que 0 (o «Automática»), no ${crackValue(depth)}`;
}

/** Texto del motor (`analysis.tension_crack.water_fill debe ser finito y estar en [0, 1], no {w}`) con las palabras de la interfaz (E15b). */
export function crackWaterFillText(fill: unknown): string {
  return `Grieta de tracción, fracción de agua: debe ser finito y estar en [0, 1], no ${crackValue(fill)}`;
}

/** Texto del motor (`analysis.tension_crack.<campo> es obligatorio`) con la etiqueta del campo; `water_fill` no tiene valor por defecto. */
export function crackMissingText(field: 'depth' | 'water_fill'): string {
  return field === 'depth'
    ? 'Grieta de tracción, profundidad: es obligatoria; escriba un valor mayor que 0 o elija «Automática»'
    : 'Grieta de tracción, fracción de agua: es obligatoria y no tiene valor por defecto; escriba un valor de 0 (seca) a 1 (llena)';
}

/** Texto del motor (`<campo> requiere version "0.3"`) con el nombre del campo de la interfaz (R10B-08). */
function version03Text(what: string, declared: string): string {
  return `Formato del archivo: ${what} requiere el formato 0.3, pero este modelo declara el ${declared}; cambie la versión del archivo a 0.3`;
}

// ───────────────────────── Formato de números y textos ─────────────────────────

/** Número con coma decimal (hasta 6 decimales, sin ceros sobrantes) para citar el valor actual en un mensaje. */
function fmt(v: unknown): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'no es un número';
  return String(Number(v.toPrecision(8))).replace('.', ',');
}

function lcFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** «Valor actual: 1,2» para añadir al mensaje de un campo fuera de rango. */
function withValue(text: string, v: unknown): string {
  const shown = v === undefined || v === null ? 'vacío' : fmt(v);
  return `${text}. Valor actual: ${shown}.`;
}

/** `Sujeto, etiqueta en minúscula: regla` (p. ej. «Material «arcilla», peso unitario γ: use…»). */
function under(subject: string, text: string): string {
  return `${subject}, ${lcFirst(text)}`;
}

/** Unidad de longitud según `units` del modelo. */
function lengthUnit(units: string | undefined): string {
  return isImperialUnits(units) ? 'ft' : 'm';
}

/** γw mínimo plausible en un modelo imperial (pcf): el agua pesa ≈ 62,4 pcf; por debajo de esto el valor es de otro sistema (R9-03b). */
export const MIN_IMPERIAL_GAMMA_W = 20;

const COUNT_LABEL = { n_entry: 'Puntos de entrada', n_exit: 'Puntos de salida', n_radius: 'Radios por par' } as const;
const RANGE_LABEL = { entry: 'Entrada (coronamiento)', exit: 'Salida (pie)' } as const;
const LOAD_X_LABEL = {
  x: 'Posición x de la carga lineal',
  x1: 'Inicio x1 de la carga distribuida',
  x2: 'Fin x2 de la carga distribuida',
} as const;

/** Entero con espacios como separador de miles (independiente del ICU del entorno). */
function groups(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
}

/** `Puntos de entrada: use un número entero entre 1 y 200 (ej. 20)`. */
export function searchCountText(field: keyof typeof COUNT_LABEL): string {
  return `${COUNT_LABEL[field]}: use un número entero entre 1 y 200 (ej. 20)`;
}

/** Candidatos de la rejilla de búsqueda, con separador de miles. */
export function searchProductText(candidates: number): string {
  return `${RULE_TEXT.searchProduct} (ahora son ${groups(candidates)})`;
}

/** Rango con mínimo mayor que máximo. `current` es el par escrito, si se conoce. */
export function rangeOrderText(which: 'entry' | 'exit', current?: readonly [number, number]): string {
  const shown = current ? ` (mínimo ${fmt(current[0])}, máximo ${fmt(current[1])})` : '';
  return `${RANGE_LABEL[which]}: el mínimo no puede ser mayor que el máximo${shown}; intercambie los valores`;
}

/** Rango fuera del ancho del modelo. `extent` y `unit` dan el límite válido. */
export function rangeExtentText(which: 'entry' | 'exit', extent?: { min: number; max: number } | null, unit?: string): string {
  const limit = extent ? ` (de ${fmt(extent.min)} a ${fmt(extent.max)}${unit ? ` ${unit}` : ''})` : '';
  return `${RANGE_LABEL[which]}: el rango debe quedar dentro del ancho del modelo${limit}; ajuste el mínimo y el máximo`;
}

/** Posición de una carga fuera del ancho del modelo. */
export function loadXText(field: keyof typeof LOAD_X_LABEL, extent?: { min: number; max: number } | null, unit?: string): string {
  const limit = extent ? ` (de ${fmt(extent.min)} a ${fmt(extent.max)}${unit ? ` ${unit}` : ''})` : '';
  return `${LOAD_X_LABEL[field]}: la posición debe estar dentro del ancho del modelo${limit}`;
}

/** Los dos rótulos de rango tal como los muestra el panel de búsqueda. */
export const SEARCH_RANGE_LABEL = RANGE_LABEL;

type Code = Issue['code'];

function error(code: Code, text: string, path: string | null): Issue {
  return { source: 'local', severity: 'error', code, text, path };
}

function note(code: Code, text: string, path: string | null): Issue {
  return { source: 'local', severity: 'nota', code, text, path };
}

function warning(code: Code, text: string, path: string | null): Issue {
  return { source: 'local', severity: 'aviso', code, text, path };
}

/** Texto de la nota de una grieta de profundidad fija con búsqueda (E15l-20, R12 A-13): la convención G9 descarta las superficies más someras. */
export const CRACK_FIXED_SEARCH_TEXT = 'Una grieta de profundidad fija descarta las superficies más someras que su profundidad; compare con un análisis sin grieta.';

/**
 * Nota informativa `editor.crack_fixed_search` (E15l-20): grieta de profundidad fija (un número mayor que 0) y búsqueda de la superficie crítica.
 * Solo se agrega si no existe ya una equivalente. No bloquea nada.
 */
function crackFixedSearchNote(doc: ModelDoc, existing: readonly Issue[]): Issue | null {
  const crack = doc.analysis?.tension_crack;
  if (!crack || !isNum(crack.depth) || !(crack.depth > 0) || !doc.analysis?.search) return null;
  if (existing.some((i) => i.code === 'editor.crack_fixed_search' || i.text === CRACK_FIXED_SEARCH_TEXT)) return null;
  return { source: 'local', severity: 'nota', code: 'editor.crack_fixed_search', text: CRACK_FIXED_SEARCH_TEXT, path: '/analysis/tension_crack/depth' };
}

/** Texto del aviso local de escalón (E18l §5, RM1-B-06 y RM1-C-01): una familia con A = B. */
export const JOINT_STEP_LOCAL_TEXT = 'Escalón (A = B): el FS puede cambiar varios por ciento con el número de dovelas. Use A < B, o compare varias particiones.';

/** Texto del aviso local de empate (E18l §5, RM1-A-07 y RM1-C-02): dos familias del mismo material con el mismo buzamiento y el mismo sentido. */
export function jointTieLocalText(n: number, m: number): string {
  return `Las familias ${n} y ${m} tienen la misma orientación: gobierna la de menor número, y la otra no se usa.`;
}

/** Texto del aviso local de curva que baja (E18l §5): entre dos puntos la τ cae al crecer σ′n. */
export function curveDescendsLocalText(x: number, y: number): string {
  return `La curva baja entre σ′n = ${fmt(x)} y σ′n = ${fmt(y)}. Con una curva que baja, el resultado del lazo puede no ser único, y el FS puede cambiar con el número de dovelas.`;
}

/** Primer tramo de una curva válida (`strengthCurveError` = null) en que τ baja: el índice del punto de llegada, o `null`. */
function firstDescent(points: unknown): number | null {
  if (strengthCurveError(points) !== null) return null;
  const pts = points as Point[];
  const i = pts.findIndex((p, n) => n > 0 && p[1] < (pts[n - 1] as Point)[1]);
  return i > 0 ? i : null;
}

/**
 * Avisos locales de la resistencia de las juntas y de las curvas τ–σ′n (E18l §5): una familia con A = B (escalón), dos familias del mismo
 * material con el mismo buzamiento y sentido, y una curva que baja entre dos puntos. Son avisos del editor, antes de calcular: no bloquean.
 */
function strengthShapeAdvisories(doc: ModelDoc): Issue[] {
  const out: Issue[] = [];
  const materials = Array.isArray(doc.materials) ? doc.materials : [];
  materials.forEach((m, k) => {
    if (!m) return;
    const joints = Array.isArray(m.joints) ? m.joints : [];
    joints.forEach((j, jj) => {
      if (j && isNum(j.a) && isNum(j.b) && j.a === j.b) {
        out.push(warning('editor.joint_step', JOINT_STEP_LOCAL_TEXT, `/materials/${k}/joints/${jj}/b`));
      }
    });
    for (let i = 0; i < joints.length; i++) {
      for (let j = i + 1; j < joints.length; j++) {
        const first = joints[i];
        const later = joints[j];
        if (first && later && isNum(first.dip) && isNum(later.dip) && first.dip === later.dip && first.dip_direction === later.dip_direction) {
          out.push(warning('editor.joint_tie', jointTieLocalText(i + 1, j + 1), `/materials/${k}/joints/${j}/dip`));
        }
      }
    }
    if (m.model === 'shear_normal') {
      const i = firstDescent(m.strength_curve);
      if (i !== null) {
        const pts = m.strength_curve as Point[];
        out.push(warning('editor.curve_descends', curveDescendsLocalText(pts[i - 1]![0], pts[i]![0]), `/materials/${k}/strength_curve/${i}/1`));
      }
    }
    joints.forEach((j, jj) => {
      if (!j || j.strength?.model !== 'shear_normal') return;
      const i = firstDescent(j.strength.strength_curve);
      if (i === null) return;
      const pts = j.strength.strength_curve as Point[];
      out.push(warning('editor.curve_descends', curveDescendsLocalText(pts[i - 1]![0], pts[i]![0]), `/materials/${k}/joints/${jj}/strength/strength_curve/${i}/1`));
    });
  });
  return out;
}

function isNum(v: unknown): v is number {
  return isFiniteNumber(v);
}

function isInt(v: unknown): v is number {
  return isFiniteNumber(v) && Number.isInteger(v);
}

/** Escala del modelo para la tolerancia geométrica: mayor lado del rectángulo envolvente de todos los vértices. */
function modelScale(points: readonly Point[]): number {
  if (points.length === 0) return 1;
  const b = boundsOf(points);
  const scale = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  return scale > 0 && Number.isFinite(scale) ? scale : 1;
}

const isPresent = (v: unknown): boolean => v !== undefined && v !== null;

/** Mohr-Coulomb (F3.2): ninguno de los campos del no drenado; cohesión y fricción obligatorias y en rango. */
function validateMohrCoulombFields(m: Material, base: string, label: string, issues: Issue[]): void {
  for (const key of ['undrained_strength', 'strength_datum', 'strength_gradient', 'strength_limit'] as const) {
    if (isPresent(m[key])) issues.push(error('editor.out_of_range', `${label}: ${RULE_TEXT.mohrCoulombForbidsSu}.`, `${base}/${key}`));
  }
  if (!(isNum(m.cohesion) && m.cohesion >= 0)) {
    issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.cohesion), m.cohesion), `${base}/cohesion`));
  }
  if (!(isNum(m.friction_angle) && m.friction_angle >= 0 && m.friction_angle < 90)) {
    issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.frictionAngle), m.friction_angle), `${base}/friction_angle`));
  }
}

/**
 * No drenado (F3.2): Su obligatoria, finita y ≥ 0; la cota y el gradiente van juntos; el límite solo con gradiente y ≥ 0; sin cohesión ni
 * fricción. Un `null` cuenta como ausente, como en el motor.
 */
function validateUndrainedFields(m: Material, base: string, label: string, issues: Issue[]): void {
  for (const key of ['cohesion', 'friction_angle'] as const) {
    if (isPresent(m[key])) issues.push(error('editor.out_of_range', `${label}: ${RULE_TEXT.undrainedForbidsMohrCoulomb}.`, `${base}/${key}`));
  }
  if (!(isNum(m.undrained_strength) && m.undrained_strength >= 0)) {
    issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.undrainedStrength), m.undrained_strength), `${base}/undrained_strength`));
  }
  const datum = isPresent(m.strength_datum);
  const gradient = isPresent(m.strength_gradient);
  if (datum && !isNum(m.strength_datum)) {
    issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.strengthDatum), m.strength_datum), `${base}/strength_datum`));
  }
  if (gradient && !isNum(m.strength_gradient)) {
    issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.strengthGradient), m.strength_gradient), `${base}/strength_gradient`));
  }
  if (datum !== gradient) {
    issues.push(error('editor.out_of_range', `${label}: ${lcFirst(RULE_TEXT.suPair)}.`, datum ? `${base}/strength_gradient` : `${base}/strength_datum`));
  }
  if (isPresent(m.strength_limit)) {
    if (!gradient) {
      issues.push(error('editor.out_of_range', `${label}: ${lcFirst(RULE_TEXT.suLimitNeedsGradient)}.`, `${base}/strength_limit`));
    } else if (!(isNum(m.strength_limit) && m.strength_limit >= 0)) {
      issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.strengthLimit), m.strength_limit), `${base}/strength_limit`));
    }
  }
}

function validateV06Material(m: Material, base: string, issues: Issue[]): void {
  const add = (message: string, path: string) => issues.push(error('editor.out_of_range', message, `${base}/${path}`));
  const oldFields = ['cohesion', 'friction_angle', 'undrained_strength', 'strength_datum', 'strength_gradient', 'strength_limit'] as const;
  const hbFields = ['ucs', 'gsi', 'mi', 'disturbance'] as const;
  const forbidden = m.model === 'hoek_brown' ? [...oldFields, 'shansep' as const]
    : m.model === 'shansep' ? [...oldFields, ...hbFields] : [...hbFields, 'shansep' as const];
  for (const key of forbidden) if (isPresent(m[key])) add(`el material '${m.id}' con model "${m.model}" no admite el campo '${key}'`, key);
  const required = (key: typeof hbFields[number] | 'shansep'): boolean => {
    if (isPresent(m[key])) return true;
    add(`el material '${m.id}' con model "${m.model}" requiere el campo '${key}'`, key);
    return false;
  };
  if (m.model === 'hoek_brown') {
    const checks = [
      ['ucs', (n: number) => n > 0, `el ucs del material '${m.id}' debe ser finito y > 0`],
      ['gsi', (n: number) => n >= 0 && n <= 100, `el GSI del material '${m.id}' debe estar en [0, 100]`],
      ['mi', (n: number) => n > 0, `el mi del material '${m.id}' debe ser finito y > 0`],
      ['disturbance', (n: number) => n >= 0 && n <= 1, `el disturbance del material '${m.id}' debe estar en [0, 1]`],
    ] as const;
    for (const [key, accept, text] of checks) if (required(key) && !(isNum(m[key]) && accept(m[key] as number))) add(text, key);
  } else if (m.model === 'shansep' && required('shansep') && m.shansep) {
    const s = m.shansep;
    if (!(isNum(s.ratio) && s.ratio > 0)) add(`el shansep.ratio del material '${m.id}' debe ser finito y > 0`, 'shansep/ratio');
    if (isPresent(s.exponent) && !(isNum(s.exponent) && s.exponent >= 0 && s.exponent <= 1)) add(`el shansep.exponent del material '${m.id}' debe estar en [0, 1]`, 'shansep/exponent');
    if ([s.ocr, s.pop, s.ocr_by_elevation].filter(isPresent).length !== 1) add(`el material '${m.id}' requiere exactamente uno de shansep.ocr, shansep.pop o shansep.ocr_by_elevation`, 'shansep');
    if (isPresent(s.ocr) && !(isNum(s.ocr) && s.ocr >= 1)) add(`el shansep.ocr del material '${m.id}' debe ser finito y ≥ 1`, 'shansep/ocr');
    if (isPresent(s.pop) && !(isNum(s.pop) && s.pop >= 0)) add(`el shansep.pop del material '${m.id}' debe ser finito y ≥ 0`, 'shansep/pop');
    const t = s.ocr_by_elevation;
    if (Array.isArray(t)) {
      if (t.length < 2) add(`el shansep.ocr_by_elevation del material '${m.id}' necesita al menos 2 filas`, 'shansep/ocr_by_elevation');
      else if (t.some(p => !Array.isArray(p) || !isNum(p[0]) || !isNum(p[1]) || p[1] < 1)) add(`el shansep.ocr_by_elevation del material '${m.id}' tiene valores no finitos o OCR < 1`, 'shansep/ocr_by_elevation');
      else if (t.some((p, i) => i > 0 && p[0] <= t[i - 1][0])) add(`el shansep.ocr_by_elevation del material '${m.id}' debe tener y estrictamente creciente`, 'shansep/ocr_by_elevation');
    }
  }
}

// ───────────────────────── Materiales de la v0.8 (F8.2 a F8.7) ─────────────────────────
//
// Los mensajes son los del motor, letra por letra (`crates/ogs-core/src/loads.rs`: `validate_v08_material`, `validate_joint`,
// `validate_barton_bandis`, `validate_curve`, `validate_anisotropy` y `validate_residual`), y salen en su mismo orden. El motor se detiene en el
// primer error; aquí se listan todos los de reglas independientes, así que el primero de la lista es el que da el motor.
// `v08.rules.test.ts` busca cada texto en el código fuente del motor y `parity.v08.test.ts` lo compara con el binario real.

/** Modelos de material que llegaron con la v0.8 (`barton_bandis` y `shear_normal`), de la lista única. */
const V08_MODELS: readonly MaterialModel[] = modelsIntroducedIn(OGS_V08).map((m) => m.value);

/** Campos de resistencia de los modelos anteriores a la v0.8, en el orden del motor (F3.2, F6.2, F6.3). */
const PRE_V08_STRENGTH_KEYS = [
  'cohesion',
  'friction_angle',
  'undrained_strength',
  'strength_datum',
  'strength_gradient',
  'strength_limit',
  'ucs',
  'gsi',
  'mi',
  'disturbance',
  'shansep',
] as const;

type V08Key = 'phi_r' | 'jrc' | 'jcs' | 'strength_curve' | 'anisotropy' | 'joints' | 'residual';

/** Campos de la v0.8 que cada modelo prohíbe, en el orden del motor (F8.2 a F8.7). */
function forbiddenV08Keys(model: MaterialModel): readonly V08Key[] {
  switch (model) {
    case 'barton_bandis':
      return ['strength_curve', 'anisotropy', 'joints', 'residual'];
    case 'shear_normal':
      return ['phi_r', 'jrc', 'jcs', 'anisotropy', 'joints', 'residual'];
    case 'mohr_coulomb':
      return ['phi_r', 'jrc', 'jcs', 'strength_curve'];
    case 'undrained':
    case 'shansep':
      return ['phi_r', 'jrc', 'jcs', 'strength_curve', 'joints', 'residual'];
    case 'hoek_brown':
      return ['phi_r', 'jrc', 'jcs', 'strength_curve', 'anisotropy', 'residual'];
    default: {
      const unreachable: never = model;
      void unreachable;
      return ['phi_r', 'jrc', 'jcs', 'strength_curve'];
    }
  }
}

/** ¿El modelo admite la moduladora `anisotropy` (F8.4)? Solo Mohr-Coulomb, no drenado y SHANSEP. */
export function modelAdmitsAnisotropy(model: MaterialModel | null | undefined): boolean {
  return !forbiddenV08Keys(model ?? 'mohr_coulomb').includes('anisotropy');
}

/** ¿El modelo admite familias de juntas `joints` (F8.5)? Solo Mohr-Coulomb y Hoek-Brown. */
export function modelAdmitsJoints(model: MaterialModel | null | undefined): boolean {
  return !forbiddenV08Keys(model ?? 'mohr_coulomb').includes('joints');
}

/** ¿El modelo admite la resistencia `residual` (F8.6)? Solo Mohr-Coulomb. */
export function modelAdmitsResidual(model: MaterialModel | null | undefined): boolean {
  return !forbiddenV08Keys(model ?? 'mohr_coulomb').includes('residual');
}

/** Límites de las tablas y de las listas de la v0.8 (F8.3, F8.4, F8.5). */
export const STRENGTH_CURVE_MIN_POINTS = 2;
export const STRENGTH_CURVE_MAX_POINTS = 100;
export const ANISOTROPY_MIN_POINTS = 2;
export const ANISOTROPY_MAX_POINTS = 50;
export const JOINTS_MAX = 4;

/** Primera regla que incumple una tabla de pares, con la fila (desde 0) o `null` si la regla es de toda la tabla. */
export interface PairTableError<R extends string> {
  rule: R;
  index: number | null;
}

export type CurveRule = 'count' | 'finite' | 'negative_sigma' | 'order' | 'negative_tau';
export type AnisotropyRule = 'count' | 'finite' | 'alpha_range' | 'order' | 'negative_factor';

const pairIsFinite = (p: unknown): p is Point => Array.isArray(p) && isNum(p[0]) && isNum(p[1]);

/**
 * Primera regla que incumple una curva τ–σ′n (F8.3, `validate_curve`), en el orden del motor: de 2 a 100 pares, finitos, σ′n ≥ 0,
 * σ′n estrictamente creciente y τ ≥ 0. La usan `validateLocal` (con el texto del motor) y el formulario (con el de la interfaz).
 */
export function strengthCurveError(points: unknown): PairTableError<CurveRule> | null {
  if (!Array.isArray(points) || points.length < STRENGTH_CURVE_MIN_POINTS || points.length > STRENGTH_CURVE_MAX_POINTS) return { rule: 'count', index: null };
  const bad = points.findIndex((p) => !pairIsFinite(p));
  if (bad >= 0) return { rule: 'finite', index: bad };
  const pts = points as Point[];
  const negative = pts.findIndex((p) => p[0] < 0);
  if (negative >= 0) return { rule: 'negative_sigma', index: negative };
  const order = pts.findIndex((p, i) => i > 0 && p[0] <= (pts[i - 1] as Point)[0]);
  if (order > 0) return { rule: 'order', index: order };
  const tau = pts.findIndex((p) => p[1] < 0);
  if (tau >= 0) return { rule: 'negative_tau', index: tau };
  return null;
}

/**
 * Primera regla que incumple la moduladora (F8.4, `validate_anisotropy`), en el orden del motor: de 2 a 50 pares, finitos, α en [−90, 90],
 * α estrictamente creciente y f ≥ 0.
 */
export function anisotropyError(points: unknown): PairTableError<AnisotropyRule> | null {
  if (!Array.isArray(points) || points.length < ANISOTROPY_MIN_POINTS || points.length > ANISOTROPY_MAX_POINTS) return { rule: 'count', index: null };
  const bad = points.findIndex((p) => !pairIsFinite(p));
  if (bad >= 0) return { rule: 'finite', index: bad };
  const pts = points as Point[];
  const range = pts.findIndex((p) => !(p[0] >= -90 && p[0] <= 90));
  if (range >= 0) return { rule: 'alpha_range', index: range };
  const order = pts.findIndex((p, i) => i > 0 && p[0] <= (pts[i - 1] as Point)[0]);
  if (order > 0) return { rule: 'order', index: order };
  const factor = pts.findIndex((p) => p[1] < 0);
  if (factor >= 0) return { rule: 'negative_factor', index: factor };
  return null;
}

/** Textos del motor de las reglas de F8.2 a F8.7. `of` es «del material 'id'» o «de la junta k del material 'id'» (`owner` del motor). */
export const V08_ENGINE_TEXT = {
  forbidden: (id: string, model: string, field: string): string => `el material '${id}' con model "${model}" no admite el campo '${field}'`,
  required: (id: string, model: string, field: string): string => `el material '${id}' con model "${model}" requiere el campo '${field}'`,
  jointForbidden: (id: string, k: number, model: string, field: string): string => `la junta ${k + 1} del material '${id}' con model "${model}" no admite el campo '${field}'`,
  jointRequired: (id: string, k: number, model: string, field: string): string => `la junta ${k + 1} del material '${id}' con model "${model}" requiere el campo '${field}'`,
  phiR: (of: string): string => `el phi_r ${of} debe ser finito y estar en (0, 70)`,
  jrc: (of: string): string => `el JRC ${of} debe estar en [0, 20]`,
  jcs: (of: string): string => `el JCS ${of} debe ser finito y > 0`,
  curve: (of: string, rule: CurveRule, count: number): string => {
    const head = `la strength_curve ${of}`;
    switch (rule) {
      case 'count':
        return `${head} debe tener de ${STRENGTH_CURVE_MIN_POINTS} a ${STRENGTH_CURVE_MAX_POINTS} pares, no ${count}`;
      case 'finite':
        return `${head} tiene valores no finitos`;
      case 'negative_sigma':
        return `${head} debe tener σ′n ≥ 0`;
      case 'order':
        return `${head} debe tener σ′n estrictamente creciente`;
      case 'negative_tau':
        return `${head} debe tener τ ≥ 0`;
    }
  },
  anisotropy: (id: string, rule: AnisotropyRule, count: number): string => {
    const head = `la anisotropy del material '${id}'`;
    switch (rule) {
      case 'count':
        return `${head} debe tener de ${ANISOTROPY_MIN_POINTS} a ${ANISOTROPY_MAX_POINTS} pares, no ${count}`;
      case 'finite':
        return `${head} tiene valores no finitos`;
      case 'alpha_range':
        return `${head} debe tener α en [-90, 90]`;
      case 'order':
        return `${head} debe tener α estrictamente creciente`;
      case 'negative_factor':
        return `${head} debe tener f ≥ 0`;
    }
  },
  jointsAndAnisotropy: (id: string): string => `el material '${id}' no admite joints y anisotropy a la vez`,
  residualCohesion: (of: string): string => `la cohesión residual ${of} debe ser finita, ≥ 0 y no mayor que la de pico`,
  residualFriction: (of: string): string => `el ángulo de fricción residual ${of} debe estar en [0, 90) y no ser mayor que el de pico`,
  residualRequired: (i: number): string => `materials[${i}].residual es obligatorio con analysis.strength_state "residual"`,
  jointResidualRequired: (i: number, k: number): string => `materials[${i}].joints[${k}].strength.residual es obligatorio con analysis.strength_state "residual"`,
  jointsCount: (id: string, count: number): string => `el material '${id}' debe tener de 1 a ${JOINTS_MAX} juntas, no ${count}`,
  jointDip: (of: string): string => `el dip ${of} debe ser finito y estar en [0, 90]`,
  jointWindow: (of: string): string => `a y b ${of} deben ser finitos, con 0 ≤ a ≤ b ≤ 90`,
  jointCohesion: (of: string): string => `la cohesión ${of} debe ser ≥ 0`,
  jointFriction: (of: string): string => `el ángulo de fricción ${of} debe estar en [0, 90)`,
} as const;

/** «del material 'roca'» o «de la junta 1 del material 'roca'» (las familias se cuentan desde 1 en el texto y desde 0 en las rutas). */
function ownerText(id: string, joint?: number): string {
  return joint === undefined ? `del material '${id}'` : `de la junta ${joint + 1} del material '${id}'`;
}

type Add = (message: string, path: string) => void;

/** F8.2: φr finito en (0, 70), JRC finito en [0, 20] y JCS finito y > 0, de un material o de una junta. */
function validateBartonBandisValues(v: { phi_r?: unknown; jrc?: unknown; jcs?: unknown }, of: string, base: string, add: Add): void {
  if (!(isNum(v.phi_r) && v.phi_r > 0 && v.phi_r < 70)) add(V08_ENGINE_TEXT.phiR(of), `${base}/phi_r`);
  if (!(isNum(v.jrc) && v.jrc >= 0 && v.jrc <= 20)) add(V08_ENGINE_TEXT.jrc(of), `${base}/jrc`);
  if (!(isNum(v.jcs) && v.jcs > 0)) add(V08_ENGINE_TEXT.jcs(of), `${base}/jcs`);
}

/** F8.3: la primera regla que incumple la curva, con la ruta de su fila. */
function validateCurveValues(points: unknown, of: string, base: string, add: Add): void {
  const e = strengthCurveError(points);
  if (e) add(V08_ENGINE_TEXT.curve(of, e.rule, Array.isArray(points) ? points.length : 0), `${base}/strength_curve${e.index === null ? '' : `/${e.index}`}`);
}

/**
 * F8.6: c_r finita, ≥ 0 y no mayor que la de pico; φ_r en [0, 90) y no mayor que el de pico. Un valor de pico ausente no se compara aquí
 * (lo señala la regla de F3.2), igual que en el motor.
 */
function validateResidualValues(r: ResidualSpec, peakC: unknown, peakPhi: unknown, of: string, base: string, add: Add): void {
  const raw = r as unknown as Record<string, unknown>;
  const c = raw.cohesion;
  const phi = raw.friction_angle;
  if (!(isNum(c) && c >= 0 && (!isNum(peakC) || c <= peakC))) add(V08_ENGINE_TEXT.residualCohesion(of), `${base}/residual/cohesion`);
  if (!(isNum(phi) && phi >= 0 && phi < 90 && (!isNum(peakPhi) || phi <= peakPhi))) add(V08_ENGINE_TEXT.residualFriction(of), `${base}/residual/friction_angle`);
}

/** Una familia de juntas (F8.5, F8.6, `validate_joint`): la geometría, los campos de su ley y la residual que exige el estado «residual». */
function validateJoint(i: number, id: string, k: number, joint: JointSpec, residualState: boolean, add: Add): void {
  const base = `/materials/${i}/joints/${k}`;
  const of = ownerText(id, k);
  const raw = joint as unknown as Record<string, unknown>;
  if (!(isNum(raw.dip) && raw.dip >= 0 && raw.dip <= 90)) add(V08_ENGINE_TEXT.jointDip(of), `${base}/dip`);
  // Una familia sin sentido no llega aquí por los comandos ni al abrir un archivo (`ogsJson.ts`); el motor la rechaza al leer el JSON.
  if (raw.dip_direction !== 'right' && raw.dip_direction !== 'left') {
    add(`el dip_direction ${of} debe ser "right" o "left"`, `${base}/dip_direction`);
  }
  const a = raw.a;
  const b = raw.b;
  if (!(isNum(a) && isNum(b) && a >= 0 && a <= b && b <= 90)) add(V08_ENGINE_TEXT.jointWindow(of), isNum(a) && a >= 0 ? `${base}/b` : `${base}/a`);
  const s = raw.strength as Record<string, unknown> | null | undefined;
  const sb = `${base}/strength`;
  if (typeof s !== 'object' || s === null || !isJointModel(s.model)) {
    add(`la junta ${k + 1} del material '${id}' requiere el campo 'strength' con una ley reconocida en su campo 'model'`, sb);
    return;
  }
  const model = s.model;
  const forbidden = (keys: readonly string[]): void => {
    for (const key of keys) if (isPresent(s[key])) add(V08_ENGINE_TEXT.jointForbidden(id, k, model, key), `${sb}/${key}`);
  };
  const required = (key: string): boolean => {
    if (isPresent(s[key])) return true;
    add(V08_ENGINE_TEXT.jointRequired(id, k, model, key), `${sb}/${key}`);
    return false;
  };
  if (model === 'mohr_coulomb') {
    forbidden(['phi_r', 'jrc', 'jcs', 'strength_curve']);
    const hasC = required('cohesion');
    const hasPhi = required('friction_angle');
    if (hasC && !(isNum(s.cohesion) && s.cohesion >= 0)) add(V08_ENGINE_TEXT.jointCohesion(of), `${sb}/cohesion`);
    if (hasPhi && !(isNum(s.friction_angle) && s.friction_angle >= 0 && s.friction_angle < 90)) add(V08_ENGINE_TEXT.jointFriction(of), `${sb}/friction_angle`);
    if (isPresent(s.residual)) validateResidualValues(s.residual as ResidualSpec, s.cohesion, s.friction_angle, of, sb, add);
    else if (residualState) add(V08_ENGINE_TEXT.jointResidualRequired(i, k), `${sb}/residual`);
  } else if (model === 'barton_bandis') {
    forbidden(['cohesion', 'friction_angle', 'strength_curve', 'residual']);
    const present = [required('phi_r'), required('jrc'), required('jcs')];
    if (present.every(Boolean)) validateBartonBandisValues(s, of, sb, add);
  } else {
    forbidden(['cohesion', 'friction_angle', 'phi_r', 'jrc', 'jcs', 'residual']);
    if (required('strength_curve')) validateCurveValues(s.strength_curve, of, sb, add);
  }
}

/**
 * F8.2 a F8.7 del material `i` (`validate_v08_material`): los campos de la v0.8 que su `model` exige o prohíbe (con el mensaje de F3.2), sus
 * rangos, la forma de las tablas, `joints` con `anisotropy`, la residual que exige el estado «residual» y cada familia de juntas. Un
 * material sin campos de la v0.8 y con otro modelo no tiene nada que comprobar aquí. Un `null` cuenta como ausente, como en el motor.
 */
function validateV08Material(m: Material, i: number, residualState: boolean, issues: Issue[]): void {
  const add: Add = (message, path) => {
    issues.push(error('editor.out_of_range', message, path));
  };
  const base = `/materials/${i}`;
  const model: MaterialModel = m.model ?? 'mohr_coulomb';
  const isV08Model = V08_MODELS.includes(model);
  const raw = m as unknown as Record<string, unknown>;
  // Barton-Bandis y la curva prohíben además todos los campos de resistencia de los demás modelos, que van primero (F8.2, F8.3).
  for (const key of [...(isV08Model ? PRE_V08_STRENGTH_KEYS : []), ...forbiddenV08Keys(model)]) {
    if (isPresent(raw[key])) add(V08_ENGINE_TEXT.forbidden(m.id, model, key), `${base}/${key}`);
  }
  const required = (key: V08Key): boolean => {
    if (isPresent(raw[key])) return true;
    add(V08_ENGINE_TEXT.required(m.id, model, key), `${base}/${key}`);
    return false;
  };
  const of = ownerText(m.id);
  if (model === 'barton_bandis') {
    const present = [required('phi_r'), required('jrc'), required('jcs')];
    if (present.every(Boolean)) validateBartonBandisValues(m, of, base, add);
  } else if (model === 'shear_normal') {
    if (required('strength_curve')) validateCurveValues(m.strength_curve, of, base, add);
  }
  const joints = isPresent(m.joints);
  const anisotropy = isPresent(m.anisotropy);
  if (joints && anisotropy) add(V08_ENGINE_TEXT.jointsAndAnisotropy(m.id), `${base}/anisotropy`);
  if (anisotropy) {
    const e = anisotropyError(m.anisotropy);
    if (e) add(V08_ENGINE_TEXT.anisotropy(m.id, e.rule, Array.isArray(m.anisotropy) ? m.anisotropy.length : 0), `${base}/anisotropy${e.index === null ? '' : `/${e.index}`}`);
  }
  if (isPresent(m.residual)) validateResidualValues(m.residual as ResidualSpec, m.cohesion, m.friction_angle, of, base, add);
  else if (residualState && model === 'mohr_coulomb') add(V08_ENGINE_TEXT.residualRequired(i), `${base}/residual`);
  if (joints) {
    const list = m.joints;
    if (!Array.isArray(list) || list.length < 1 || list.length > JOINTS_MAX) {
      add(V08_ENGINE_TEXT.jointsCount(m.id, Array.isArray(list) ? list.length : 0), `${base}/joints`);
      return;
    }
    list.forEach((joint, k) => validateJoint(i, m.id, k, joint, residualState, add));
  }
}

/** F8.2 a F8.7 de todos los materiales, en el orden de la lista (`validate_v08`). */
function validateV08(doc: ModelDoc, issues: Issue[]): void {
  const state: unknown = doc.analysis?.strength_state;
  // Un estado que no existe no llega aquí por los comandos ni al abrir un archivo (`ogsJson.ts`); el motor lo rechaza al leer el JSON.
  if (isPresent(state) && state !== 'peak' && state !== 'residual') {
    issues.push(error('editor.out_of_range', 'analysis.strength_state debe ser "peak" o "residual"', '/analysis/strength_state'));
  }
  const residualState = state === 'residual';
  doc.materials.forEach((m, i) => validateV08Material(m, i, residualState, issues));
}

/**
 * Materiales y juntas Mohr-Coulomb sin `residual` (F8.6): con `analysis.strength_state = "residual"` el motor los rechaza. Lo usa el panel
 * «Análisis» para decir cuáles faltan antes de cambiar el estado.
 */
export function missingResidual(doc: Pick<ModelDoc, 'materials'>): { material: Material; index: number; joint: number | null }[] {
  const out: { material: Material; index: number; joint: number | null }[] = [];
  (doc.materials ?? []).forEach((m, index) => {
    if ((m.model ?? 'mohr_coulomb') === 'mohr_coulomb' && !isPresent(m.residual)) out.push({ material: m, index, joint: null });
    if (Array.isArray(m.joints)) {
      m.joints.forEach((j, k) => {
        if (j?.strength?.model === 'mohr_coulomb' && !isPresent(j.strength.residual)) out.push({ material: m, index, joint: k });
      });
    }
  });
  return out;
}

/**
 * Reglas de los campos de resistencia propios de cada modelo, con un `switch` exhaustivo: un modelo nuevo en `MaterialModel` no compila hasta que
 * tenga su `case` (X42 §7.3). Antes era un `else` que mandaba todo modelo desconocido a las reglas de Mohr-Coulomb.
 */
function validateModelFields(m: Material, base: string, label: string, issues: Issue[]): void {
  const model = m.model;
  switch (model) {
    case 'undrained':
      validateUndrainedFields(m, base, label, issues);
      return;
    case 'hoek_brown':
    case 'shansep':
      return; // sus campos los valida `validateV06Material`
    case 'barton_bandis':
    case 'shear_normal':
      return; // sus campos, sus rangos y sus mensajes (F8.2, F8.3) los valida `validateV08Material`
    case 'mohr_coulomb':
    case undefined:
      validateMohrCoulombFields(m, base, label, issues);
      return;
    default: {
      // Solo compila si el `switch` cubre todos los modelos. En ejecución, un valor desconocido (un archivo a mano) conserva el comportamiento de siempre.
      const unreachable: never = model;
      void unreachable;
      validateMohrCoulombFields(m, base, label, issues);
    }
  }
}

function validateMaterials(doc: ModelDoc, issues: Issue[]): void {
  const seen = new Set<string>();
  doc.materials.forEach((m: Material, i) => {
    const base = `/materials/${i}`;
    const label = `Material «${m.id}»`;
    if (typeof m.id !== 'string' || m.id === '') {
      issues.push(error('editor.out_of_range', `Material ${i + 1}: ${lcFirst(RULE_TEXT.materialId)}.`, `${base}/id`));
    } else if (seen.has(m.id)) {
      issues.push(
        error('editor.duplicate_material', `${label}: el identificador está repetido; cada material necesita uno distinto.`, `${base}/id`),
      );
    } else {
      seen.add(m.id);
    }
    if (!(isNum(m.unit_weight) && m.unit_weight > 0)) {
      issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.unitWeight), m.unit_weight), `${base}/unit_weight`));
    }
    if (m.unit_weight_sat !== undefined && m.unit_weight_sat !== null && !(isNum(m.unit_weight_sat) && m.unit_weight_sat > 0)) {
      issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.unitWeightSat), m.unit_weight_sat), `${base}/unit_weight_sat`));
    }
    // Barton-Bandis y la curva: `validateV08Material` ya nombra los campos de Hoek-Brown y de SHANSEP que no admiten, en el orden del motor.
    if (!V08_MODELS.includes(m.model)) validateV06Material(m, base, issues);
    validateModelFields(m, base, label, issues);
    if (m.ru !== undefined && m.ru !== null && !(isNum(m.ru) && m.ru >= 0 && m.ru < 1)) {
      issues.push(error('editor.out_of_range', withValue(under(label, RULE_TEXT.ru), m.ru), `${base}/ru`));
    }
  });
}

interface CleanRegion {
  index: number;
  polygon: Point[];
}

function validateRegions(doc: ModelDoc, scale: number, tol: number, issues: Issue[]): void {
  const materialIds = new Set(doc.materials.map((m) => m.id));
  const clean: CleanRegion[] = [];
  if (doc.regions.length === 0) {
    issues.push(error('editor.out_of_range', 'El modelo no tiene regiones: dibuje una con la herramienta «Dibujar región» (tecla R), cree un «Talud simple…» desde Archivo ▸ Nuevo, importe un DXF o abra un ejemplo.', '/regions'));
  }
  doc.regions.forEach((region, k) => {
    const base = `/regions/${k}`;
    const label = `Región ${k + 1}`;
    if (!materialIds.has(region.material)) {
      issues.push(
        error(
          'editor.missing_material',
          `${label}: usa el material «${region.material}», que no existe. Asígnele uno de los materiales definidos o cree ese material en el panel «Materiales».`,
          `${base}/material`,
        ),
      );
    }
    const polygon = region.polygon;
    if (polygon.length < 3) {
      issues.push(
        error(
          'editor.too_few_vertices',
          `${label}: tiene ${polygon.length} ${polygon.length === 1 ? 'vértice' : 'vértices'} y necesita al menos 3. Agregue vértices o elimine la región.`,
          `${base}/polygon`,
        ),
      );
      return;
    }
    let finite = true;
    polygon.forEach((p, i) => {
      if (!(Array.isArray(p) && isNum(p[0]) && isNum(p[1]))) {
        finite = false;
        issues.push(
          error(
            'editor.out_of_range',
            `${label}, vértice ${i + 1}: las coordenadas x e y deben ser números. Corrija el valor (ej. 12,5).`,
            `${base}/polygon/${i}`,
          ),
        );
      }
    });
    if (!finite) return;
    // Igual que el motor, la degeneración se evalúa sobre el polígono tal como está (con sus repetidos).
    if (isDegenerateRegion(polygon, scale)) {
      issues.push(
        error(
          'editor.degenerate_region',
          `${label}: no encierra superficie (los vértices están alineados o casi coinciden). Mueva algún vértice para que el contorno tenga área.`,
          `${base}/polygon`,
        ),
      );
      return;
    }
    const { points, indices } = dedupeConsecutive(polygon, tol);
    let duplicated = false;
    // Un vértice repetido es el que desaparece al deduplicar: se informa el segundo de cada par consecutivo.
    const kept = new Set(indices);
    polygon.forEach((_, i) => {
      if (!kept.has(i)) {
        duplicated = true;
        issues.push(
          warning(
            'editor.duplicate_vertex',
            `${label}, vértice ${i + 1}: repite al vértice anterior. No afecta al cálculo, pero puede eliminarlo.`,
            `${base}/polygon/${i}`,
          ),
        );
      }
    });
    if (points.length < 3) {
      if (duplicated) {
        issues.push(
          error(
            'editor.too_few_vertices',
            `${label}: tiene menos de 3 vértices distintos. Elimine los repetidos o agregue vértices.`,
            `${base}/polygon`,
          ),
        );
      }
      return;
    }
    const si = findSelfIntersection(points, tol);
    if (si) {
      const vi = indices[si.edgeA] ?? 0;
      const detail = si.kind === 'spike' ? 'dos aristas consecutivas se superponen' : 'dos aristas se tocan o se cruzan';
      issues.push(
        error(
          'editor.self_intersection',
          `${label}: el contorno se cruza consigo mismo (aristas ${si.edgeA + 1} y ${si.edgeB + 1}; ${detail}). Mueva los vértices para que el contorno no se cruce.`,
          `${base}/polygon/${vi}`,
        ),
      );
      return;
    }
    clean.push({ index: k, polygon: points });
  });
  for (let a = 0; a < clean.length; a += 1) {
    for (let b = a + 1; b < clean.length; b += 1) {
      const ra = clean[a] as CleanRegion;
      const rb = clean[b] as CleanRegion;
      if (polygonsOverlap(ra.polygon, rb.polygon, tol)) {
        issues.push(
          error(
            'editor.region_overlap',
            `Las regiones ${ra.index + 1} y ${rb.index + 1} se solapan. Ajuste sus vértices para que solo compartan bordes.`,
            `/regions/${rb.index}`,
          ),
        );
      }
    }
  }
}

function validateWater(doc: ModelDoc, issues: Issue[]): void {
  const water = doc.water;
  if (!water) return;
  if (water.unit_weight !== undefined && !(isNum(water.unit_weight) && water.unit_weight > 0)) {
    issues.push(error('editor.out_of_range', withValue(RULE_TEXT.waterUnitWeight, water.unit_weight), '/water/unit_weight'));
  }
  const line = water.piezometric_line;
  // E15l-14: el agua de la grieta también usa γw. Sin piezométrica, un γw en kN/m³ en un modelo imperial es el mismo error de unidades.
  const crackFill = doc.analysis.tension_crack?.water_fill;
  const gwCrack = water.unit_weight;
  if (
    isImperialUnits(doc.units) &&
    typeof crackFill === 'number' &&
    crackFill > 0 &&
    !(Array.isArray(line) && line.length >= 2) &&
    isNum(gwCrack) &&
    gwCrack > 0 &&
    gwCrack < MIN_IMPERIAL_GAMMA_W
  ) {
    issues.push(error('editor.water_unit_weight', `${RULE_TEXT.waterUnitWeightImperial}.`, '/water/unit_weight'));
  }
  if (line === undefined || line === null) return;
  const base = '/water/piezometric_line';
  if (line.length < 2) {
    issues.push(error('editor.out_of_range', `${RULE_TEXT.piezoMinPoints}.`, base));
  }
  let finite = true;
  line.forEach((p, i) => {
    if (!(Array.isArray(p) && isNum(p[0]) && isNum(p[1]))) {
      finite = false;
      issues.push(
        error(
          'editor.out_of_range',
          `Línea piezométrica, punto ${i + 1}: las coordenadas x e y deben ser números. Corrija el valor (ej. 12,5).`,
          `${base}/${i}`,
        ),
      );
    }
  });
  if (!finite) return;
  for (let i = 1; i < line.length; i += 1) {
    const prev = line[i - 1] as Point;
    const cur = line[i] as Point;
    if (!(cur[0] > prev[0])) {
      issues.push(
        error(
          'editor.piezo_order',
          `Línea piezométrica, punto ${i + 1}: la coordenada x (${fmt(cur[0])}) debe ser mayor que la del punto anterior (${fmt(prev[0])}); ordene los puntos de izquierda a derecha.`,
          `${base}/${i}`,
        ),
      );
    }
  }
  // R9-03b: no se compara con 9,81 exacto. En pcf el agua pesa ≈ 62,4; cualquier γw explícito menor que 20 pcf (9,8; 9,80665; 10…) es un valor en
  // kN/m³ o un error de captura y bloquea «Comprobar» (el FS quedaría del lado inseguro); `units` se detecta sin distinguir mayúsculas.
  // E15m-9: un γw omitido ya no bloquea. Desde E15l-6 el motor toma 62,4 pcf en imperial, y la nota local lo dice (`waterUnitWeightDefaultNote`).
  const gw = water.unit_weight;
  if (isImperialUnits(doc.units) && line.length >= 2 && isNum(gw) && gw > 0 && gw < MIN_IMPERIAL_GAMMA_W) {
    issues.push(error('editor.water_unit_weight', `${RULE_TEXT.waterUnitWeightImperial}.`, '/water/unit_weight'));
  }
}

/**
 * AG WEB-agua (F10.2, F10.4): las piezométricas con nombre y las grillas de presiones. Las rutas son las del panel de agua. Los textos son los del motor
 * (`pore::validate` y `pore_grid::check_points`), tal cual los escribe, y van **antes** que los de los materiales, como en `pore::validate`: primero las líneas,
 * después las grillas, después los materiales. Lo que el panel puede decir de más (el punto y la x) va en `detail`. El motor sigue siendo el juez final.
 */
function validateNamedWater(doc: ModelDoc, issues: Issue[]): void {
  const water = doc.water;
  const lines = Array.isArray(water?.piezometrics) ? water!.piezometrics! : [];
  const grids = Array.isArray(water?.pore_grids) ? water!.pore_grids! : [];
  lines.forEach((p, i) => {
    const base = `/water/piezometrics/${i}`;
    const idError = engineLineIdError(p.id, i, lines.slice(0, i).map((q) => q.id));
    if (idError !== null) issues.push(error('editor.piezometric_id', idError, `${base}/id`));
    const id = typeof p.id === 'string' ? p.id : '';
    const name = id !== '' ? `«${id}»` : `${i + 1}`;
    const line = p.line;
    if (!Array.isArray(line) || line.length < 2) {
      issues.push({ ...error('editor.piezometric_line', `la piezométrica '${id}' necesita al menos 2 puntos`, `${base}/line`), detail: `Piezométrica ${name}: indique al menos 2 puntos, o bórrela.` });
      return;
    }
    let finite = true;
    line.forEach((q, j) => {
      if (!(Array.isArray(q) && isNum(q[0]) && isNum(q[1]))) {
        finite = false;
        issues.push({ ...error('editor.piezometric_line', `coordenadas no finitas en la piezométrica '${id}'`, `${base}/line/${j}`), detail: `Piezométrica ${name}, punto ${j + 1}: las coordenadas x e y deben ser números. Corrija el valor (ej. 12,5).` });
      }
    });
    if (!finite) return;
    for (let j = 1; j < line.length; j += 1) {
      const prev = line[j - 1] as Point;
      const cur = line[j] as Point;
      if (!(cur[0] > prev[0])) {
        issues.push({ ...error('editor.piezo_order', `la piezométrica '${id}' debe tener x estrictamente creciente`, `${base}/line/${j}`), detail: `Piezométrica ${name}, punto ${j + 1}: la coordenada x (${fmt(cur[0])}) debe ser mayor que la del punto anterior (${fmt(prev[0])}); ordene los puntos de izquierda a derecha.` });
      }
    }
  });
  grids.forEach((g, i) => {
    const base = `/water/pore_grids/${i}`;
    const idError = engineGridIdError(g.id, i, grids.slice(0, i).map((q) => q.id));
    if (idError !== null) issues.push(error('editor.pore_grid', idError, `${base}/id`));
    const id = typeof g.id === 'string' ? g.id : '';
    if (!PORE_GRID_QUANTITIES.includes(g.quantity)) issues.push(error('editor.pore_grid', `La grilla '${id}': la cantidad debe ser una de total_head, pressure_head o pore_pressure.`, `${base}/quantity`));
    if (!PORE_GRID_INTERPOLATIONS.includes(g.interpolation)) issues.push(error('editor.pore_grid', `La grilla '${id}': la interpolación debe ser tin o tps.`, `${base}/interpolation`));
    if (g.outside !== undefined && g.outside !== null && !PORE_GRID_OUTSIDES.includes(g.outside)) issues.push(error('editor.pore_grid', `La grilla '${id}': la política fuera de la envolvente debe ser error o extrapolate.`, `${base}/outside`));
    if (!Array.isArray(g.points)) {
      issues.push(error('editor.pore_grid', `la grilla '${id}' necesita al menos 3 puntos no colineales, no 0`, `${base}/points`));
      return;
    }
    const interpolation = PORE_GRID_INTERPOLATIONS.includes(g.interpolation) ? g.interpolation : 'tin';
    for (const text of checkPoreGridPoints(id, g.points, interpolation, g.outside ?? undefined).errors) {
      // «TIN no extrapola» es de la política de `outside`; los demás son de los puntos. El texto es el del motor, sin cambiar la inicial ni agregar un punto final.
      const path = text.includes(TIN_NO_EXTRAPOLATE_TEXT) ? `${base}/outside` : `${base}/points`;
      issues.push(error('editor.pore_grid', text, path));
    }
  });
}

/** El γw de un modelo imperial que solo usa agua con nombre: el mismo error de unidades que con la línea por defecto (va después de `validateWater`). */
function validateNamedWaterUnits(doc: ModelDoc, issues: Issue[]): void {
  const water = doc.water;
  const lines = Array.isArray(water?.piezometrics) ? water!.piezometrics! : [];
  const grids = Array.isArray(water?.pore_grids) ? water!.pore_grids! : [];
  const gw = water?.unit_weight;
  if (isImperialUnits(doc.units) && lines.length + grids.filter((g) => g.quantity !== 'pore_pressure').length > 0 && isNum(gw) && gw > 0 && gw < MIN_IMPERIAL_GAMMA_W && !issues.some((x) => x.code === 'editor.water_unit_weight')) {
    issues.push(error('editor.water_unit_weight', `${RULE_TEXT.waterUnitWeightImperial}.`, '/water/unit_weight'));
  }
}

/**
 * E15m-9 (R13B-01): nota de que, sin `water.unit_weight` en un modelo imperial que usa agua (piezométrica, agua embalsada o agua en la grieta),
 * el motor toma 62,4 pcf. Es la misma información que el aviso `water_unit_weight_default` del motor, antes de calcular. No bloquea.
 */
function waterUnitWeightDefaultNote(doc: ModelDoc): Issue | null {
  if (!isImperialUnits(doc.units)) return null;
  const gw = doc.water?.unit_weight;
  if (gw !== undefined && gw !== null) return null;
  const crackFill = doc.analysis.tension_crack?.water_fill;
  const usesWater = validPiezo(doc) !== null || (typeof crackFill === 'number' && crackFill > 0);
  if (!usesWater) return null;
  return note('editor.water_unit_weight_default', WATER_UNIT_WEIGHT_DEFAULT_TEXT, '/water/unit_weight');
}

function validateRange(
  value: unknown,
  name: 'entry' | 'exit',
  extent: { min: number; max: number } | null,
  tol: number,
  unit: string,
  issues: Issue[],
): void {
  if (value === undefined || value === null) return;
  const path = `/analysis/search/${name}`;
  if (!(Array.isArray(value) && value.length === 2 && isNum(value[0]) && isNum(value[1]))) {
    issues.push(error('editor.out_of_range', `${RANGE_LABEL[name]}: escriba dos números, el mínimo y el máximo.`, path));
    return;
  }
  const lo = value[0] as number;
  const hi = value[1] as number;
  if (lo > hi) {
    issues.push(error('editor.out_of_range', `${rangeOrderText(name, [lo, hi])}.`, path));
  } else if (extent && (lo < extent.min - tol || hi > extent.max + tol)) {
    issues.push(error('editor.out_of_range', `${rangeExtentText(name, extent, unit)}. Valor actual: ${fmt(lo)} a ${fmt(hi)}.`, path));
  }
}

/** Formato de la polilínea fija (F3.3, `validate_polyline`): al menos 2 puntos finitos, x estrictamente creciente con separación mínima 1e-9·ancho. */
function validatePolyline(points: unknown, extent: { min: number; max: number } | null, issues: Issue[]): void {
  const base = '/analysis/surface/points';
  if (!Array.isArray(points) || points.length < 2) {
    const n = Array.isArray(points) ? points.length : 0;
    issues.push(error('editor.out_of_range', `${RULE_TEXT.polylineMinPoints} (ahora hay ${n}).`, base));
    return;
  }
  let finite = true;
  points.forEach((p, i) => {
    if (!(Array.isArray(p) && isNum(p[0]) && isNum(p[1]))) {
      finite = false;
      issues.push(error('editor.out_of_range', `${RULE_TEXT.polylineFinite}; corrija el punto ${i + 1}.`, `${base}/${i}`));
    }
  });
  if (!finite) return;
  const minDx = extent ? 1e-9 * (extent.max - extent.min) : 0;
  const pts = points as Point[];
  for (let i = 1; i < pts.length; i += 1) {
    const dx = (pts[i] as Point)[0] - (pts[i - 1] as Point)[0];
    if (!(dx > 0 && dx >= minDx)) {
      issues.push(error('editor.out_of_range', `${RULE_TEXT.polylineOrder}. Fallan los puntos ${i} y ${i + 1}.`, `${base}/${i}`));
      return;
    }
  }
}

/** Texto de cada razón con que el motor rechaza una polilínea fija bien formada (R10B-04b), con las etiquetas de la interfaz. */
const POLYLINE_MODEL_TEXT = {
  polyline_no_ground_crossing:
    'Superficie fija (polilínea): prolongada desde sus extremos no corta el terreno dentro del modelo; acerque los extremos al terreno o mueva el punto vecino',
  polyline_outside_ground:
    'Superficie fija (polilínea): pasa por encima del terreno, o sus puntos intermedios no quedan bajo él, entre los extremos; mueva los puntos intermedios bajo el terreno',
  polyline_outside_model:
    'Superficie fija (polilínea): sale del modelo por debajo de su base; suba los puntos intermedios para que queden dentro de las regiones',
} as const;

/** La polilínea bien formada es admisible contra el terreno y la base (`checkPolylineAgainstModel`); si no, un error con el motivo del motor. */
function validatePolylineAgainstModel(doc: ModelDoc, points: readonly Point[], issues: Issue[]): void {
  const regions = doc.regions;
  const sane =
    regions.length > 0 &&
    regions.every((r) => Array.isArray(r.polygon) && r.polygon.length >= 3 && r.polygon.every((p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1])));
  if (!sane) return;
  const check = checkPolylineAgainstModel(regions, points);
  if (check.ok) return;
  issues.push(error(`editor.${check.reason}`, `${POLYLINE_MODEL_TEXT[check.reason]}.`, '/analysis/surface'));
}

/** `analysis.interslice` (F3.4, `validate_interslice`): solo con morgenstern_price; `points` solo, y siempre, con data_points. */
function validateInterslice(a: AnalysisSettings, issues: Issue[]): void {
  const spec = a.interslice;
  if (spec === undefined || spec === null) return;
  const base = '/analysis/interslice';
  if (!(a.methods ?? []).includes('morgenstern_price')) {
    issues.push(error('editor.out_of_range', `${RULE_TEXT.intersliceNeedsMp}.`, base));
    return;
  }
  const points = spec.points;
  const has = points !== undefined && points !== null;
  if (spec.function === 'data_points') {
    if (!has) {
      issues.push(error('editor.out_of_range', `${RULE_TEXT.intersliceNeedsPoints}.`, `${base}/points`));
      return;
    }
    const e = intersliceTableError(points);
    if (e) issues.push(error('editor.out_of_range', `${e.text}.`, `${base}/points${e.index === null ? '' : `/${e.index}`}`));
  } else if (has) {
    issues.push(error('editor.out_of_range', `${RULE_TEXT.intersliceOnlyDataPoints}.`, `${base}/points`));
  }
}

/**
 * Primera regla que incumple la tabla de puntos (ξ, f) de la función «Definida por puntos» (F3.4): al menos 2 puntos finitos, ξ de 0 a 1
 * estrictamente creciente, f ≥ 0 y algún f > 0. `index` es el punto (desde 0) o `null` si la regla es de toda la tabla. Lo usa también el
 * formulario del panel «Análisis».
 */
export function intersliceTableError(points: unknown): { text: string; index: number | null } | null {
  if (!Array.isArray(points) || points.length < 2) return { text: RULE_TEXT.intersliceMinPoints, index: null };
  const bad = points.findIndex((p) => !(Array.isArray(p) && isNum(p[0]) && isNum(p[1])));
  if (bad >= 0) return { text: RULE_TEXT.intersliceFinite, index: bad };
  const pts = points as Point[];
  if ((pts[0] as Point)[0] !== 0) return { text: RULE_TEXT.intersliceStart, index: 0 };
  if ((pts[pts.length - 1] as Point)[0] !== 1) return { text: RULE_TEXT.intersliceEnd, index: pts.length - 1 };
  const order = pts.findIndex((p, i) => i > 0 && !(p[0] > (pts[i - 1] as Point)[0]));
  if (order > 0) return { text: RULE_TEXT.intersliceOrder, index: order };
  const negative = pts.findIndex((p) => p[1] < 0);
  if (negative >= 0) return { text: RULE_TEXT.intersliceNegative, index: negative };
  if (!pts.some((p) => p[1] > 0)) return { text: RULE_TEXT.intersliceAllZero, index: null };
  return null;
}

/** `analysis.tension_crack` (E15b): `depth` finito y mayor que 0 (o «auto») y `water_fill` finito y en [0, 1]; los dos son obligatorios. */
function validateCrack(a: AnalysisSettings, issues: Issue[]): void {
  const c = a.tension_crack;
  if (c === undefined || c === null) return;
  const base = '/analysis/tension_crack';
  const raw = c as unknown as Record<string, unknown>;
  if (raw.depth === undefined || raw.depth === null) {
    issues.push(error('editor.crack_depth', `${crackMissingText('depth')}.`, `${base}/depth`));
  } else if (raw.depth !== 'auto' && !(isNum(raw.depth) && raw.depth > 0)) {
    issues.push(error('editor.crack_depth', `${crackDepthText(raw.depth)}.`, `${base}/depth`));
  }
  if (raw.water_fill === undefined || raw.water_fill === null) {
    issues.push(error('editor.crack_water_fill', `${crackMissingText('water_fill')}.`, `${base}/water_fill`));
  } else if (!(isNum(raw.water_fill) && raw.water_fill >= 0 && raw.water_fill <= 1)) {
    issues.push(error('editor.crack_water_fill', `${crackWaterFillText(raw.water_fill)}.`, `${base}/water_fill`));
  }
}

function validateAnalysis(doc: ModelDoc, extent: { min: number; max: number } | null, tol: number, issues: Issue[]): void {
  const a = doc.analysis;
  const unit = lengthUnit(doc.units);
  if (a.methods !== undefined) {
    if (a.methods.length === 0) {
      issues.push(error('editor.out_of_range', `${RULE_TEXT.methodsEmpty}.`, '/analysis/methods'));
    } else if (new Set(a.methods).size !== a.methods.length) {
      issues.push(error('editor.out_of_range', `${RULE_TEXT.methodsRepeated}.`, '/analysis/methods'));
    }
  }
  if (a.slices !== undefined && !(isInt(a.slices) && a.slices >= 3 && a.slices <= 2000)) {
    issues.push(error('editor.out_of_range', withValue(RULE_TEXT.slices, a.slices), '/analysis/slices'));
  }
  if (a.tolerance !== undefined && !(isNum(a.tolerance) && a.tolerance > 0 && a.tolerance <= 0.01)) {
    issues.push(error('editor.out_of_range', withValue(RULE_TEXT.tolerance, a.tolerance), '/analysis/tolerance'));
  }
  if (a.max_iterations !== undefined && !(isInt(a.max_iterations) && a.max_iterations >= 1 && a.max_iterations <= 100000)) {
    issues.push(error('editor.out_of_range', withValue(RULE_TEXT.maxIterations, a.max_iterations), '/analysis/max_iterations'));
  }
  if (a.min_m_alpha !== undefined && !(isNum(a.min_m_alpha) && a.min_m_alpha > 0 && a.min_m_alpha <= 1)) {
    issues.push(error('editor.out_of_range', withValue(RULE_TEXT.minMAlpha, a.min_m_alpha), '/analysis/min_m_alpha'));
  }
  const s = a.surface;
  if ((s === undefined || s === null) && (a.search === undefined || a.search === null)) {
    issues.push(error('editor.no_surface', `${RULE_TEXT.noSurface}.`, '/analysis'));
  }
  if (s !== undefined && s !== null && s.type === 'polyline') {
    const before = issues.length;
    validatePolyline(s.points, extent, issues);
    // R10B-04b: con el formato correcto y la polilínea en uso (sin búsqueda, que la ignora), admisibilidad contra el terreno y la base, con el
    // mismo código que el motor (`checkPolylineAgainstModel`).
    if (issues.length === before && (a.search === undefined || a.search === null)) validatePolylineAgainstModel(doc, s.points, issues);
    // F3.6: Bishop depende del eje de momentos en una polilínea; solo importa cuando la polilínea es la superficie que se analiza (sin búsqueda).
    if ((a.search === undefined || a.search === null) && (a.methods ?? ['bishop']).includes('bishop')) {
      issues.push(error('editor.out_of_range', `${RULE_TEXT.bishopPolyline}.`, '/analysis/methods'));
    }
  }
  if (s !== undefined && s !== null && s.type !== 'polyline') {
    if (!(isNum(s.xc) && isNum(s.yc))) {
      issues.push(
        error('editor.out_of_range', `${RULE_TEXT.surfaceCenter}. Valores actuales: xc ${fmt(s.xc)}, yc ${fmt(s.yc)}.`, '/analysis/surface'),
      );
    }
    if (!(isNum(s.r) && s.r > 0)) {
      issues.push(error('editor.out_of_range', withValue(RULE_TEXT.surfaceRadius, s.r), '/analysis/surface/r'));
    }
  }
  validateInterslice(a, issues);
  validateCrack(a, issues);
  const q = a.search;
  if (q !== undefined && q !== null) {
    const counts: ['n_entry' | 'n_exit' | 'n_radius', number | undefined][] = [
      ['n_entry', q.n_entry],
      ['n_exit', q.n_exit],
      ['n_radius', q.n_radius],
    ];
    for (const [name, value] of counts) {
      if (value !== undefined && !(isInt(value) && value >= 1 && value <= 200)) {
        issues.push(error('editor.out_of_range', withValue(searchCountText(name), value), `/analysis/search/${name}`));
      }
    }
    const product = (q.n_entry ?? 20) * (q.n_exit ?? 20) * (q.n_radius ?? 20);
    if (counts.every(([, v]) => v === undefined || isInt(v)) && product > 2e6) {
      issues.push(error('editor.out_of_range', `${searchProductText(product)}.`, '/analysis/search'));
    }
    if (q.max_radius_factor !== undefined && !(isNum(q.max_radius_factor) && q.max_radius_factor > 0.51)) {
      issues.push(error('editor.out_of_range', withValue(RULE_TEXT.maxRadiusFactor, q.max_radius_factor), '/analysis/search/max_radius_factor'));
    }
    if (q.min_width !== undefined && q.min_width !== null && !(isNum(q.min_width) && q.min_width >= 0)) {
      issues.push(error('editor.out_of_range', withValue(RULE_TEXT.minWidth, q.min_width), '/analysis/search/min_width'));
    }
    validateRange(q.entry, 'entry', extent, tol, unit, issues);
    validateRange(q.exit, 'exit', extent, tol, unit, issues);
  }
  const seismic = a.seismic;
  if (seismic !== undefined && seismic !== null) {
    const kh = seismic.kh ?? 0;
    const kv = seismic.kv ?? 0;
    if (!(isNum(kh) && kh >= 0 && kh < 1)) {
      issues.push(error('editor.out_of_range', withValue(RULE_TEXT.kh, kh), '/analysis/seismic/kh'));
    }
    if (!(isNum(kv) && kv > -1 && kv < 1)) {
      issues.push(error('editor.out_of_range', withValue(RULE_TEXT.kv, kv), '/analysis/seismic/kv'));
    }
  }
}

function validateLoads(doc: ModelDoc, extent: { min: number; max: number } | null, tol: number, issues: Issue[]): void {
  const loads = doc.loads ?? [];
  const ids = new Set<string>();
  const unit = lengthUnit(doc.units);
  const inExtent = (x: number): boolean => extent === null || (x >= extent.min - tol && x <= extent.max + tol);
  loads.forEach((load, i) => {
    const base = `/loads/${i}`;
    const label = `Carga ${i + 1}`;
    if (load.id !== undefined && load.id !== null) {
      if (ids.has(load.id)) {
        issues.push(error('editor.load_range', `${label}: el identificador «${load.id}» ya lo usa otra carga; use uno distinto.`, `${base}/id`));
      }
      ids.add(load.id);
    }
    if (load.type === 'udl') {
      if (!(isNum(load.x1) && isNum(load.x2))) {
        issues.push(error('editor.load_range', `${label}: el inicio x1 y el fin x2 de la carga distribuida deben ser números.`, base));
      } else {
        if (!(load.x1 < load.x2)) {
          issues.push(
            error('editor.load_range', `${label}: ${lcFirst(RULE_TEXT.udlOrder)}. Valores actuales: x1 ${fmt(load.x1)}, x2 ${fmt(load.x2)}.`, `${base}/x1`),
          );
        }
        if (!inExtent(load.x1)) {
          issues.push(error('editor.load_range', withValue(under(label, loadXText('x1', extent, unit)), load.x1), `${base}/x1`));
        }
        if (!inExtent(load.x2)) {
          issues.push(error('editor.load_range', withValue(under(label, loadXText('x2', extent, unit)), load.x2), `${base}/x2`));
        }
      }
      if (!(isNum(load.q) && load.q >= 0)) {
        issues.push(error('editor.load_range', withValue(`${label}: ${lcFirst(RULE_TEXT.loadQ)}`, load.q), `${base}/q`));
      }
    } else if (load.type === 'line') {
      if (!(isNum(load.x) && inExtent(load.x))) {
        issues.push(error('editor.load_range', withValue(under(label, loadXText('x', extent, unit)), load.x), `${base}/x`));
      }
      if (!(isNum(load.p) && load.p >= 0)) {
        issues.push(error('editor.load_range', withValue(`${label}: ${lcFirst(RULE_TEXT.loadP)}`, load.p), `${base}/p`));
      }
      if (!(isNum(load.angle) && load.angle >= -90 && load.angle <= 90)) {
        issues.push(error('editor.load_range', withValue(`${label}: ${lcFirst(RULE_TEXT.loadAngle)}`, load.angle), `${base}/angle`));
      }
    } else {
      issues.push(error('editor.load_range', `${label}: ${lcFirst(RULE_TEXT.loadType)}.`, `${base}/type`));
    }
  });
}

/** `14,56 m` para citar una longitud de un refuerzo en un mensaje. */
function lengthText(v: number, unit: string): string {
  return `${fmt(Math.round(v * 100) / 100)} ${unit}`;
}

/**
 * Reglas de F4.2 de `reinforcements`, las mismas que el motor (`reinforcement::validate`): id no vacío y único, números
 * finitos, longitud > 0, capacidades y fuerza ≥ 0, `spacing` > 0, `pullout`, `bonded_length` ≤ L, `angle` solo con
 * `direction: "angle"` y en (−90, 90), y `x1 = x2` en la tablestaca. Un campo no finito no genera además un error de rango.
 */
function validateReinforcements(doc: ModelDoc, tol: number, issues: Issue[]): void {
  const list: readonly Reinforcement[] = doc.reinforcements ?? [];
  const unit = lengthUnit(doc.units);
  const L = REINFORCEMENT_LABEL;
  const R = REINFORCEMENT_RULE;
  const seen = new Map<string, number>();
  list.forEach((r, i) => {
    const base = `/reinforcements/${i}`;
    const put = (code: Code, path: string, label: string, rule: string, value?: unknown, withCurrent = true): void => {
      const text = reinforcementFieldText(i, label, rule);
      issues.push(error(code, withCurrent ? withValue(text, value) : `${text}.`, path));
    };
    // Número obligatorio: `true` si es finito; si no, anota `non_finite`.
    const finite = (path: string, label: string, v: unknown): v is number => {
      if (isNum(v)) return true;
      put('editor.reinforcement_non_finite', path, label, R.finite, v);
      return false;
    };
    // Número opcional: ausente (`undefined` o `null`) vale.
    const optional = (path: string, label: string, v: unknown): v is number => isPresent(v) && finite(path, label, v);
    const atLeastZero = (code: Code, path: string, label: string, v: unknown): void => {
      if (finite(path, label, v) && v < 0) put(code, path, label, R.nonNegative, v);
    };

    if (typeof r.id !== 'string' || r.id === '') {
      put('editor.reinforcement_empty_id', `${base}/id`, L.id, R.emptyId, undefined, false);
    } else if (seen.has(r.id)) {
      issues.push(
        error(
          'editor.reinforcement_duplicate_id',
          `Refuerzo ${i + 1}, identificador: «${r.id}» ya lo usa el refuerzo ${(seen.get(r.id) ?? 0) + 1}; use uno distinto.`,
          `${base}/id`,
        ),
      );
    } else seen.set(r.id, i);

    const coordsOk = [
      finite(`${base}/x1`, L.x1, r.x1),
      finite(`${base}/y1`, L.y1, r.y1),
      finite(`${base}/x2`, L.x2, r.x2),
      finite(`${base}/y2`, L.y2, r.y2),
    ].every(Boolean);
    const length = coordsOk ? Math.hypot(r.x2 - r.x1, r.y2 - r.y1) : Number.NaN;
    if (coordsOk && !(length > 0)) {
      issues.push(error('editor.reinforcement_zero_length', `Refuerzo ${i + 1}: la cabeza y la punta coinciden, así que la longitud es 0; separe los dos extremos.`, base));
    }

    if (r.type === 'anchor' || r.type === 'nail' || r.type === 'geosynthetic') {
      atLeastZero('editor.reinforcement_capacity', `${base}/tensile_capacity`, L.tensile_capacity, r.tensile_capacity);
      for (const key of ['end1_capacity', 'end2_capacity'] as const) {
        if (isPresent(r[key])) atLeastZero('editor.reinforcement_capacity', `${base}/${key}`, L[key], r[key]);
      }
      if (optional(`${base}/spacing`, L.spacing, r.spacing) && !(r.spacing > 0)) put('editor.reinforcement_spacing', `${base}/spacing`, L.spacing, R.positive, r.spacing);
      const p = r.pullout;
      if (p === undefined || p === null) return;
      const pb = `${base}/pullout`;
      const bad = (key: string, label: string, rule: string, v: unknown): void => put('editor.reinforcement_pullout', `${pb}/${key}`, label, rule, v);
      if (p.model === 'bond') {
        if (finite(`${pb}/strength`, L.strength, p.strength) && p.strength < 0) bad('strength', L.strength, R.nonNegative, p.strength);
        if (optional(`${pb}/bonded_length`, L.bonded_length, p.bonded_length)) {
          if (!(p.bonded_length > 0)) bad('bonded_length', L.bonded_length, R.positive, p.bonded_length);
          else if (coordsOk && p.bonded_length > length) {
            put(
              'editor.reinforcement_bonded_length',
              `${pb}/bonded_length`,
              L.bonded_length,
              `no puede superar la longitud del refuerzo (${lengthText(length, unit)}); reduzca la longitud adherida o alargue el refuerzo`,
              p.bonded_length,
            );
          }
        }
      } else if (p.model === 'interface') {
        if (finite(`${pb}/adhesion`, L.adhesion, p.adhesion) && p.adhesion < 0) bad('adhesion', L.adhesion, R.nonNegative, p.adhesion);
        if (finite(`${pb}/friction_angle`, L.friction_angle, p.friction_angle) && !(p.friction_angle >= 0 && p.friction_angle < 90)) {
          bad('friction_angle', L.friction_angle, R.friction, p.friction_angle);
        }
        if (finite(`${pb}/coverage`, L.coverage, p.coverage) && !(p.coverage > 0 && p.coverage <= 1)) bad('coverage', L.coverage, R.coverage, p.coverage);
      } else if (p.model === 'development') {
        for (const key of ['length1', 'length2'] as const) {
          if (finite(`${pb}/${key}`, L[key], p[key]) && p[key] < 0) bad(key, L[key], R.nonNegative, p[key]);
        }
      }
    } else if (r.type === 'pile' || r.type === 'sheet_pile') {
      // E15i-1: en un pilote, `force` y `lateral_pressure` se excluyen y tiene que haber exactamente uno.
      const lat = r.type === 'pile' && isPresent(r.lateral_pressure) ? r.lateral_pressure : null;
      const forcePresent = isPresent(r.force);
      if (r.type === 'pile' && lat && forcePresent) {
        put('editor.reinforcement_pressure_xor', `${base}/lateral_pressure`, L.pressureModel, R.pressureBoth, undefined, false);
      } else if (r.type === 'pile' && !lat && !forcePresent) {
        put('editor.reinforcement_pressure_xor', `${base}/force`, L.force, R.pressureNeither, undefined, false);
      } else if (!lat) {
        atLeastZero('editor.reinforcement_capacity', `${base}/force`, L.force, r.force);
      }
      if (r.type === 'pile' && optional(`${base}/spacing`, L.spacing, r.spacing) && !(r.spacing > 0)) {
        put('editor.reinforcement_spacing', `${base}/spacing`, L.spacing, R.positive, r.spacing);
      }
      if (r.type === 'pile') {
        const cap = r.capacity;
        if (lat) {
          const lb = `${base}/lateral_pressure`;
          if (lat.model !== 'ito_matsui') put('editor.reinforcement_pressure_model', `${lb}/model`, L.pressureModel, R.pressureModel, lat.model);
          const diameterOk = finite(`${lb}/diameter`, L.diameter, lat.diameter);
          if (diameterOk && !(lat.diameter > 0)) put('editor.reinforcement_pressure_diameter', `${lb}/diameter`, L.diameter, R.positive, lat.diameter);
          if (lat.location !== 'centroid' && lat.location !== 'slip_surface') {
            put('editor.reinforcement_pressure_location', `${lb}/location`, L.location, R.pressureLocation, lat.location, lat.location !== undefined && lat.location !== null);
          }
          // E15i-1: el pilote es vertical, |x2 − x1| ≤ tol, y `spacing > diameter` (sin `spacing`, vale 1).
          if (coordsOk && Math.abs(r.x2 - r.x1) > tol) {
            issues.push(
              error(
                'editor.reinforcement_pile_vertical',
                `Refuerzo ${i + 1}, punta x2: un pilote con presión del suelo es vertical; la x de la punta debe ser igual a la de la cabeza (x1 = ${lengthText(r.x1, unit)}). Valor actual: ${fmt(r.x2)}.`,
                `${base}/x2`,
              ),
            );
          }
          const s = isNum(r.spacing) ? r.spacing : isPresent(r.spacing) ? Number.NaN : 1;
          if (diameterOk && lat.diameter > 0 && Number.isFinite(s) && s > 0 && !(s > lat.diameter)) {
            put(
              'editor.reinforcement_spacing',
              `${base}/spacing`,
              L.spacing,
              spacingOverDiameterRule(lengthText(lat.diameter, unit)),
              isNum(r.spacing) ? r.spacing : s,
            );
          }
        }
        if (cap !== undefined && cap !== null) {
          const cb = `${base}/capacity`;
          if (!lat) put('editor.reinforcement_capacity_alone', cb, L.capacity, R.capacityAlone, undefined, false);
          else if (!isPresent(cap.shear) && !isPresent(cap.moment)) put('editor.reinforcement_capacity_empty', cb, L.capacity, R.capacityEmpty, undefined, false);
          for (const key of ['shear', 'moment'] as const) {
            const v = cap[key];
            if (isPresent(v) && finite(`${cb}/${key}`, L[key], v) && !(v > 0)) put('editor.reinforcement_capacity', `${cb}/${key}`, L[key], R.positive, v);
          }
        }
      }
      if (r.type === 'sheet_pile' && coordsOk && r.x1 !== r.x2) {
        issues.push(
          error(
            'editor.reinforcement_sheet_pile_vertical',
            `Refuerzo ${i + 1}, punta x2: la tablestaca es vertical; la x de la punta debe ser igual a la de la cabeza (x1 = ${lengthText(r.x1, unit)}). Valor actual: ${fmt(r.x2)}.`,
            `${base}/x2`,
          ),
        );
      }
      const a = r.angle;
      if (r.direction === 'angle') {
        if (!isPresent(a)) put('editor.reinforcement_angle', `${base}/angle`, L.angle, R.angleRequired, undefined, false);
        else if (finite(`${base}/angle`, L.angle, a) && !(a > -90 && a < 90)) put('editor.reinforcement_angle', `${base}/angle`, L.angle, R.angleRange, a);
      } else if (isPresent(a)) {
        put('editor.reinforcement_angle', `${base}/angle`, L.angle, R.angleForbidden, a);
      }
    }
  });
}

/** Valida el documento sin llamar al motor. Devuelve las incidencias ordenadas por sección del documento. */
export function validateLocal(doc: ModelDoc): Issue[] {
  const issues: Issue[] = [];
  const allPoints: Point[] = [];
  for (const r of doc.regions) {
    for (const p of r.polygon) {
      if (Array.isArray(p) && isNum(p[0]) && isNum(p[1])) allPoints.push(p);
    }
  }
  const scale = modelScale(allPoints);
  const tol = 1e-9 * scale;
  let extent: { min: number; max: number } | null = null;
  if (allPoints.length > 0) {
    const b = boundsOf(allPoints);
    extent = { min: b.minX, max: b.maxX };
  }
  if (!isKnownOgsVersion(doc.version)) {
    issues.push(error('editor.out_of_range', unknownVersionMessage(doc.version), '/version'));
  } else {
    // Compuertas de versión con la tabla única `VERSION_FIELD_TABLE` (`ogsJson.ts`), en el mismo orden que `loads::validate_document`:
    // las puertas anteriores quedan abiertas a 0.8; las de 0.6 en adelante usan el mensaje exacto del motor (`<campo> requiere version "0.8"`).
    for (const gate of VERSION_FIELD_TABLE) {
      if (versionAtLeast(doc.version, gate.version)) continue;
      const fields = gate.fields(doc);
      if (fields.length === 0) continue;
      if (gate.version === '0.2') {
        issues.push(error('editor.out_of_range', `${RULE_TEXT.version02}.`, '/version'));
      } else if (gate.version === '0.3') {
        issues.push(error('editor.out_of_range', `${version03Text(fields[0]!.what, doc.version)}.`, '/version'));
      } else if (gate.version === '0.4') {
        issues.push(error('editor.reinforcement_version', `${version04Text(doc.version)}.`, '/version'));
      } else if (gate.version === '0.5') {
        if (fields.some((f) => f.path.startsWith('/analysis/'))) {
          issues.push(error('editor.crack_version', `${version05Text(doc.version)}.`, '/version'));
        }
        if (fields.some((f) => f.path.startsWith('/reinforcements/'))) {
          issues.push(error('editor.reinforcement_pressure_version', `${version05PressureText(doc.version)}.`, '/version'));
        }
      } else if (versionAtLeast(gate.version, ENGINE_GATE_FROM)) {
        issues.push(error('editor.out_of_range', versionGateMessage(fields[0]!.field, gate.version), '/version'));
      }
    }
  }
  // El orden es el de `loads::validate_document`: después de la puerta de versión van las interacciones de F6.4 y F6.5 (`validate_v06` y
  // `validate_v07`), luego las reglas de los materiales de la v0.8 (`validate_v08`) y, al resolver los materiales, las de cada modelo.
  const nc = doc.analysis.search?.non_circular;
  if (nc) {
    if (nc.seeds != null && !(Number.isInteger(nc.seeds) && nc.seeds >= 1 && nc.seeds <= 10)) issues.push(error('editor.out_of_range', `analysis.search.non_circular.seeds debe estar en [1, 10], no ${nc.seeds}`, '/analysis/search/non_circular/seeds'));
    if (nc.max_vertices != null && ![9, 17, 33].includes(nc.max_vertices)) issues.push(error('editor.out_of_range', `analysis.search.non_circular.max_vertices debe ser 9, 17 o 33, no ${nc.max_vertices}`, '/analysis/search/non_circular/max_vertices'));
    if ((doc.analysis.methods ?? ['bishop']).includes('bishop')) issues.push(error('editor.out_of_range', 'el método bishop no se admite con analysis.search.non_circular (la superficie crítica es una polilínea)', '/analysis/methods'));
    validateGlobal(nc.global, issues);
  }
  if (hasNonLinearStrength(doc.materials)) {
    if (doc.analysis.tension_crack?.depth === 'auto') issues.push(error('editor.out_of_range', 'analysis.tension_crack.depth "auto" no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal; use una profundidad fija', '/analysis/tension_crack/depth'));
    if (doc.reinforcements?.some(r => r.type === 'pile' && r.lateral_pressure != null)) issues.push(error('editor.out_of_range', 'lateral_pressure (Ito-Matsui) no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal', '/reinforcements'));
  }
  validateV08(doc, issues);
  // MB-E35.1: el valor de `materials[i].role` va después de las reglas de la 0.8 (`validate_roles` de `loads.rs`); con una versión anterior ya habló la puerta.
  if (isKnownOgsVersion(doc.version) && versionAtLeast(doc.version, OGS_V09)) {
    for (const e of roleValueErrors(doc)) issues.push(error('editor.out_of_range', e.text, e.path));
  }
  // v0.10 (F10.2 a F10.5): la fuente de la presión, Hu y B̄ (`pore::validate`), y después el desembalse rápido (E20b §1, `drawdown::validate`, con la
  // envolvente R y lo que excluye de materiales y cargas): el orden de `validate_document` del motor, tras las reglas de la 0.8 y de los roles.
  // PUL-1 (W-06): las líneas con nombre y las grillas van antes que los materiales, como en `pore::validate` (líneas, grillas, materiales).
  validateNamedWater(doc, issues);
  validateV10Materials(doc, issues);
  validateRapidDrawdown(doc, issues);
  validateMaterials(doc, issues);
  validateRegions(doc, scale, tol, issues);
  validateWater(doc, issues);
  validateNamedWaterUnits(doc, issues);
  const gwNote = waterUnitWeightDefaultNote(doc);
  if (gwNote) issues.push(gwNote);
  // MB-E33.1 (R-W-06): un material con el id reservado del muro que no es el muro no bloquea; se dice.
  for (const r of reservedIdNotes(doc.materials ?? [], doc.units)) issues.push(note('editor.reserved_material_id', r.text, `/materials/${r.index}/name`));
  validateLoads(doc, extent, tol, issues);
  validateV10Loads(doc, issues);
  validateReinforcements(doc, tol, issues);
  validateAnalysis(doc, extent, tol, issues);
  validateProbabilisticLocal(doc, issues);
  for (const a of geotechAdvisories(doc)) issues.push(warning(a.code, a.text, a.path));
  for (const a of strengthShapeAdvisories(doc)) issues.push(a);
  const crackNote = crackFixedSearchNote(doc, issues);
  if (crackNote) issues.push(crackNote);
  return issues;
}

/**
 * `analysis.probabilistic` (v0.9, F9.1): los errores E-02 a E-22 con los textos del motor (`probabilistic.ts`) y la nota `variables_without_source`.
 * Con una versión anterior a la 0.9 la puerta de `VERSION_FIELD_TABLE` ya dio E-01 y no se repite.
 */
function validateProbabilisticLocal(doc: ModelDoc, issues: Issue[]): void {
  const spec = doc.analysis.probabilistic;
  if (spec == null || typeof spec !== 'object' || !versionAtLeast(doc.version, OGS_V09)) return;
  for (const e of validateProbabilistic(doc)) issues.push(error('editor.probabilistic', e.text, e.path));
  const withoutSource = (Array.isArray(spec.variables) ? spec.variables : []).filter(
    (v) => v != null && typeof v === 'object' && v.target != null && (v.target as { material?: unknown }).material != null && (v.source == null || String(v.source).trim() === ''),
  );
  if (withoutSource.length > 0) {
    const ids = withoutSource.map((v) => `«${v.id}»`).join(', ');
    issues.push(note('editor.variables_without_source', `Sin fuente (campo source): ${ids}. Indique de dónde sale la desviación o el rango de cada variable de material.`, '/analysis/probabilistic/variables'));
  }
}

/** Rangos de `analysis.search.non_circular.global` (F7.1), con el mismo patrón de mensajes que `seeds` y `max_vertices`. */
function validateGlobal(g: GlobalSpec | null | undefined, issues: Issue[]): void {
  if (g == null) return;
  const base = '/analysis/search/non_circular/global';
  const name = 'analysis.search.non_circular.global';
  if (g.algorithm != null && !isGlobalAlgorithm(g.algorithm)) {
    issues.push(error('editor.out_of_range', `${name}.algorithm debe ser "auto", "block" o "annealing", no "${String(g.algorithm)}"`, `${base}/algorithm`));
  }
  if (g.generated != null && !(Number.isInteger(g.generated) && g.generated >= GLOBAL_GENERATED_MIN && g.generated <= GLOBAL_GENERATED_MAX)) {
    issues.push(error('editor.out_of_range', `${name}.generated debe estar en [${GLOBAL_GENERATED_MIN}, ${GLOBAL_GENERATED_MAX}], no ${g.generated}`, `${base}/generated`));
  }
  if (g.seed != null && !(Number.isInteger(g.seed) && g.seed >= GLOBAL_SEED_MIN && g.seed <= GLOBAL_SEED_MAX)) {
    issues.push(error('editor.out_of_range', `${name}.seed debe estar en [0, 9007199254740991], no ${g.seed}`, `${base}/seed`));
  }
}

const cache = new WeakMap<Model, Issue[]>();

/** `validateLocal` memorizado por referencia del documento (los documentos del editor son inmutables). */
export function validateLocalCached(doc: ModelDoc): Issue[] {
  let issues = cache.get(doc);
  if (!issues) {
    issues = validateLocal(doc);
    cache.set(doc, issues);
  }
  return issues;
}
