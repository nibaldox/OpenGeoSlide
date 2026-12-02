// Textos en español de la salida probabilística (M2-WB, F9.7 y F9.8): notas y avisos por código del motor, causas de las muestras
// fallidas, rótulos de variables y de métodos de confiabilidad. Es un catálogo aparte de `engine/warnings.ts`: los códigos de M2 no
// entran en la lista E6 del contrato base (la web los incorpora aquí, con el mismo patrón nota/aviso).

import { describeWarning } from '../engine/warnings';
import type { FailureCount, ProbDist, ProbMaterialParam, ProbMode, ProbTarget, ReliabilityMethod, ReportSurface, SolveStatus } from '../engine/types';
import { fixed } from './format';

export type ProbSeverity = 'nota' | 'aviso';

export interface ProbWarning {
  code: string;
  severity: ProbSeverity;
  text: string;
}

interface Entry {
  severity: ProbSeverity;
  text: string;
}

/** Códigos de M2 (F9.7 y `prob_constant_fos` de E19a.9): `nota` informa, `aviso` condiciona el resultado. */
export const PROB_WARNING_CATALOG: Record<string, Entry> = {
  variables_without_source: {
    severity: 'nota',
    text: 'Alguna variable aleatoria no declara su fuente (campo «source»): documente de dónde salen su media y su desviación (ensayos, informe, literatura).',
  },
  prob_truncated_variables: {
    severity: 'nota',
    text: 'Alguna variable queda truncada por su dominio físico o por sus límites mínimo y máximo: su media y su desviación efectivas difieren de las nominales (ver la tabla de variables).',
  },
  pof_zero_count: {
    severity: 'nota',
    text: 'Ninguna muestra válida dio FS < 1: la PoF por conteo no es 0 %, solo queda acotada por 3/N (regla de tres). Use más muestras o los índices β para comparar.',
  },
  prob_constant_fos: {
    severity: 'nota',
    text: 'Todas las muestras válidas dieron el mismo FS (σ = 0): β y Φ(−β) no están definidos. Revise que las variables aleatorias afecten a la superficie analizada.',
  },
  pof_few_failures: {
    severity: 'aviso',
    text: 'Menos de 10 muestras con FS < 1: la PoF por conteo es poco precisa y su intervalo de Wilson es amplio. Aumente el número de muestras antes de concluir.',
  },
  probabilistic_failed_samples: {
    severity: 'aviso',
    text: 'Más del 1 % de las muestras fallaron (ver las causas): no entran en el denominador de la PoF, que puede quedar sesgada. Revise los rangos de las variables.',
  },
  prob_no_valid_samples: {
    severity: 'aviso',
    text: 'Quedaron menos de 2 muestras válidas: no hay estadísticos ni índices de confiabilidad para este método.',
  },
};

/** Texto de un código de M2; uno desconocido se muestra tal cual y como aviso (nunca se oculta, como en `engine/warnings.ts`). */
export function describeProbWarning(code: string): ProbWarning {
  const entry = PROB_WARNING_CATALOG[code];
  return entry ? { code, ...entry } : { code, severity: 'aviso', text: code };
}

export function describeProbWarnings(codes: readonly string[]): ProbWarning[] {
  return codes.map(describeProbWarning);
}

const STATUS_LABEL: Record<SolveStatus, string> = { converged: 'Convergió', not_converged: 'No convergió', invalid: 'No válida' };

const FAILURE_REASON_LABEL: Record<string, string> = {
  invalid_unit_weight_sat: 'peso unitario saturado no positivo tras desplazarlo con γ',
};

/** Causa de una muestra fallida: «No convergió: <razón en español si hay>». El código del motor queda entre paréntesis. */
export function failureText(f: Pick<FailureCount, 'status' | 'reason'>): string {
  const known = FAILURE_REASON_LABEL[f.reason] ?? safeWarningText(f.reason);
  const reason = known ? `${known} (${f.reason})` : f.reason;
  return `${STATUS_LABEL[f.status] ?? f.status}: ${reason}`;
}

function safeWarningText(code: string): string | null {
  const info = describeWarning(code);
  // `describeWarning` devuelve el código tal cual cuando no lo conoce.
  return info.text && info.text !== code ? firstSentence(info.text) : null;
}

function firstSentence(text: string): string {
  const cut = text.search(/[.;]\s/);
  const head = cut > 0 ? text.slice(0, cut) : text.replace(/[.]$/, '');
  return head.length > 140 ? `${head.slice(0, 137)}…` : head;
}

/** Causa guardada en `samples.failure` («<estado>: <razón>», texto del motor). */
export function sampleFailureText(cause: string): string {
  return cause;
}

export const DIST_LABEL: Record<ProbDist, string> = {
  normal: 'Normal',
  lognormal: 'Lognormal',
  uniform: 'Uniforme',
  triangular: 'Triangular',
};

export const RELIABILITY_LABEL: Record<ReliabilityMethod, string> = {
  monte_carlo: 'Monte Carlo',
  latin_hypercube: 'Hipercubo latino (LHS)',
  taylor: 'Taylor (FOSM)',
};

export const MODE_LABEL: Record<ProbMode, string> = {
  fixed_surface: 'Superficie fija (la del análisis determinista)',
  search_per_sample: 'Búsqueda en cada muestra',
};

const PARAM_LABEL: Record<ProbMaterialParam, string> = {
  unit_weight: 'peso unitario γ',
  cohesion: 'cohesión c′',
  friction_angle: 'ángulo de fricción φ′',
  ru: 'coeficiente de presión de poros ru',
  undrained_strength: 'resistencia no drenada Su',
  strength_gradient: 'gradiente de resistencia',
  ucs: 'resistencia a compresión simple σci',
  gsi: 'GSI',
  mi: 'mi',
  disturbance: 'perturbación D',
};

/** Unidad del campo apuntado según el sistema del modelo; vacía si no tiene. */
export function paramUnit(param: ProbMaterialParam, length: 'm' | 'ft'): string {
  const si = length === 'm';
  switch (param) {
    case 'unit_weight':
      return si ? 'kN/m³' : 'pcf';
    case 'cohesion':
    case 'undrained_strength':
    case 'ucs':
      return si ? 'kPa' : 'psf';
    case 'strength_gradient':
      return si ? 'kPa/m' : 'psf/ft';
    case 'friction_angle':
      return '°';
    default:
      return '';
  }
}

/** Rótulo de a qué apunta una variable: «Material arcilla: cohesión c′», «Piezométrica: desplazamiento vertical», «Sismo: kh». */
export function targetLabel(target: ProbTarget, materialName?: (id: string) => string | undefined): string {
  if ('material' in target) {
    const name = materialName?.(target.material) ?? target.material;
    return `Material ${name}: ${PARAM_LABEL[target.param] ?? target.param}`;
  }
  if ('water' in target) return 'Piezométrica: desplazamiento vertical';
  return 'Sismo: kh';
}

/** Unidad de la variable según su `target`. */
export function targetUnit(target: ProbTarget, length: 'm' | 'ft'): string {
  if ('material' in target) return paramUnit(target.param, length);
  if ('water' in target) return length;
  return '';
}

/** Superficie usada por un método: «Círculo (xc; yc) = (4,05; 19,42), R = 14,45 m» o «Polilínea (n puntos)». */
export function surfaceText(surface: ReportSurface, length: 'm' | 'ft'): string {
  if ('points' in surface) return `Polilínea (${surface.points.length} puntos)`;
  const n = (v: number): string => fixed(v, 2);
  return `Círculo (xc; yc) = (${n(surface.xc)}; ${n(surface.yc)}) ${length}, R = ${n(surface.r)} ${length}`;
}
