import type { AnalysisReport, MethodKind, MethodReport, PileGoverns, ReinforcementApplication, ReinforcementForceStatus, SolveStatus } from './types';

const METHODS: readonly MethodKind[] = [
  'bishop',
  'spencer',
  'morgenstern_price',
  'janbu_simplified',
  'janbu_corrected',
];

const STATUSES: readonly SolveStatus[] = ['converged', 'not_converged', 'invalid'];
const FORCE_STATUSES: readonly ReinforcementForceStatus[] = ['applied', 'outside_mass', 'compression_ignored', 'no_capacity'];
const GOVERNS: readonly PileGoverns[] = ['soil', 'shear', 'bending'];
const APPLICATIONS: readonly ReinforcementApplication[] = ['active', 'passive'];
const PASSIVE_SLICE_FIELDS = ['passive_v', 'passive_h', 'passive_h_moment_base', 'passive_driving_extra'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPoint(value: unknown): boolean {
  return Array.isArray(value) && value.length === 2 && isFiniteNumber(value[0]) && isFiniteNumber(value[1]);
}

function isPointList(value: unknown, min: number): boolean {
  return Array.isArray(value) && value.length >= min && value.every(isPoint);
}

/** Superficie de un informe (F3.7): `{xc, yc, r}` de un círculo o `{points}` de una polilínea (≥ 2 puntos finitos). */
function isReportSurface(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if ('points' in value) return isPointList(value.points, 2);
  return isFiniteNumber(value.xc) && isFiniteNumber(value.yc) && isFiniteNumber(value.r);
}

/** `interslice` del informe de M-P: `{function, points?}`. */
function isIntersliceReport(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.function === 'string' &&
    (value.points === undefined || isPointList(value.points, 0))
  );
}

/** Fuerza de un refuerzo en un cruce (v0.4, F4.9, E14m-4). */
function isReinforcementForce(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    ['crossing', 'x', 'y', 'station', 'available', 'fx', 'fy'].every((k) => isFiniteNumber(value[k])) &&
    APPLICATIONS.includes(value.application as ReinforcementApplication) &&
    FORCE_STATUSES.includes(value.status as ReinforcementForceStatus) &&
    // Ito-Matsui (v0.5, E15i-7): solo los trae un pilote con `lateral_pressure`.
    (value.soil_force === undefined || isFiniteNumber(value.soil_force)) &&
    (value.arm === undefined || isFiniteNumber(value.arm)) &&
    (value.governs === undefined || GOVERNS.includes(value.governs as PileGoverns))
  );
}

/**
 * La grieta de tracción del resultado (v0.5, E15l-23): `x`, `depth` ≥ 0 y `water_force` ≥ 0, todos finitos; y, opcional, `face_height` finito y
 * ≥ 0 (E15m-15). Un `face_height` negativo, no finito o no numérico rechaza el informe.
 */
function isCrackReport(value: unknown): boolean {
  return (
    isRecord(value) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.depth) &&
    value.depth >= 0 &&
    isFiniteNumber(value.water_force) &&
    value.water_force >= 0 &&
    (value.face_height === undefined || (isFiniteNumber(value.face_height) && value.face_height >= 0))
  );
}

/** Estadísticas del refinamiento no circular (v0.6, F6.6). */
function isNonCircularStats(value: unknown): boolean {
  return (
    isRecord(value) &&
    isFiniteNumber(value.seeds) &&
    Number.isInteger(value.seeds) &&
    value.seeds >= 0 &&
    isFiniteNumber(value.evaluated) &&
    Number.isInteger(value.evaluated) &&
    value.evaluated >= 0 &&
    isFiniteNumber(value.seed_fos) &&
    (value.polyline_fos === undefined || isFiniteNumber(value.polyline_fos)) &&
    (value.global === undefined || isGlobalStats(value.global))
  );
}

function isCount(v: unknown): boolean {
  return isFiniteNumber(v) && Number.isInteger(v) && v >= 0;
}

/** Estadísticas de la búsqueda global (v0.7, F7.2). `global_fos` es un número o `null`. */
function isGlobalStats(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.algorithm === 'block' || value.algorithm === 'annealing') &&
    isCount(value.generated) &&
    isCount(value.attempts) &&
    isCount(value.converged) &&
    isCount(value.eligible) &&
    isCount(value.tension_rejected) &&
    isCount(value.refined) &&
    isCount(value.evaluated) &&
    isCount(value.polish_evaluated) &&
    (value.global_fos == null || isFiniteNumber(value.global_fos)) &&
    (value.winner === 'global' || value.winner === 'refinement')
  );
}

const isOptionalFinite = (v: unknown): boolean => v === undefined || isFiniteNumber(v);

/**
 * Estado de esfuerzo de una dovela (v0.6, F6.6; v0.8, F8.10): `hoek_brown`, `shansep` (con `factor` opcional), `barton_bandis` y `shear_normal`
 * (con `normal_stress`), `joint` (`joint` entero ≥ 0, `rock_fraction` en [0, 1] y `normal_stress` opcional) y `anisotropy` (`factor` ≥ 0).
 */
function isSliceStrength(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (!(isFiniteNumber(value.index) && Number.isInteger(value.index) && value.index >= 0)) return false;
  switch (value.law) {
    case 'hoek_brown':
    case 'barton_bandis':
    case 'shear_normal':
      return isFiniteNumber(value.normal_stress);
    case 'shansep':
      return isFiniteNumber(value.vertical_stress) && isFiniteNumber(value.ocr) && isOptionalFinite(value.factor);
    case 'joint':
      return (
        isFiniteNumber(value.joint) &&
        Number.isInteger(value.joint) &&
        value.joint >= 0 &&
        isFiniteNumber(value.rock_fraction) &&
        value.rock_fraction >= 0 &&
        value.rock_fraction <= 1 &&
        isOptionalFinite(value.normal_stress)
      );
    case 'anisotropy':
      return isFiniteNumber(value.factor) && value.factor >= 0;
    default:
      return false;
  }
}

/** Informe de resistencia por método (v0.6, F6.6): `passes` opcional y arreglo `slices`. */
function isStrengthReport(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.passes === undefined || (isFiniteNumber(value.passes) && Number.isInteger(value.passes) && value.passes >= 0)) &&
    Array.isArray(value.slices) &&
    value.slices.every(isSliceStrength)
  );
}

function isMethodReport(value: unknown): value is MethodReport {
  if (!isRecord(value)) return false;
  return (
    METHODS.includes(value.method as MethodKind) &&
    (value.fos === null || isFiniteNumber(value.fos)) &&
    STATUSES.includes(value.status as SolveStatus) &&
    isFiniteNumber(value.iterations) &&
    (value.lambda === null || isFiniteNumber(value.lambda)) &&
    isReportSurface(value.surface) &&
    Array.isArray(value.slices) &&
    value.slices.every(
      (s) =>
        isRecord(s) &&
        isFiniteNumber(s.x_left) &&
        isFiniteNumber(s.x_right) &&
        isFiniteNumber(s.weight) &&
        isFiniteNumber(s.alpha) &&
        isFiniteNumber(s.material) &&
        PASSIVE_SLICE_FIELDS.every((k) => s[k] === undefined || isFiniteNumber(s[k])),
    ) &&
    (value.search === null ||
      (isRecord(value.search) &&
        isFiniteNumber(value.search.evaluated) &&
        isFiniteNumber(value.search.valid) &&
        (value.search.non_circular === undefined || isNonCircularStats(value.search.non_circular)))) &&
    Array.isArray(value.warnings) &&
    value.warnings.every((w) => typeof w === 'string') &&
    (value.correction_factor === undefined || isFiniteNumber(value.correction_factor)) &&
    (value.interslice === undefined || isIntersliceReport(value.interslice)) &&
    (value.reinforcement_forces === undefined ||
      (Array.isArray(value.reinforcement_forces) && value.reinforcement_forces.every(isReinforcementForce))) &&
    // El motor omite `tension_crack` sin grieta (E15b): ausente o con la forma del contrato.
    (value.tension_crack === undefined || isCrackReport(value.tension_crack)) &&
    // El motor omite `strength` sin materiales `hoek_brown` ni `shansep` (F6.6).
    (value.strength === undefined || isStrengthReport(value.strength))
  );
}

/** Comprobación en tiempo de ejecución de los campos clave de un AnalysisReport (§3). */
/**
 * Completa lo que el motor omite al serializar (R-U-01): `strength.slices` va con `skip_serializing_if = "Vec::is_empty"`,
 * así que un método que no converge con Hoek-Brown o SHANSEP trae `"strength": {"passes": 1}` sin `slices`. Aquí se
 * repone `slices: []` para que el tipo `StrengthReport` siga siendo cierto. No toca nada más ni valida: eso lo hace
 * `isAnalysisReport`. Copia superficial de lo que cambia; el resto se devuelve tal cual.
 */
export function normalizeAnalysisReport(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.results)) return value;
  let changed = false;
  const results = value.results.map((r: unknown) => {
    if (!isRecord(r) || !isRecord(r.strength) || r.strength.slices !== undefined) return r;
    changed = true;
    return { ...r, strength: { ...r.strength, slices: [] } };
  });
  return changed ? { ...value, results } : value;
}

export function isAnalysisReport(value: unknown): value is AnalysisReport {
  return (
    isRecord(value) &&
    typeof value.engine === 'string' &&
    Array.isArray(value.results) &&
    value.results.every(isMethodReport)
  );
}
