// Cortante requerido del muro anclado 0.3 en dos fases (MB3-D2, E6 D-4 y E7). Es el port a TypeScript de `required_shear` de
// `verification/wall/prototypes/mb3_bridge_proto.py`, con la misma secuencia de llamadas al motor. Lógica pura: recibe una función
// `evaluate(talud) → resultados por método`, así que se prueba con las curvas sintéticas del fixture (sin motor) y se conecta al motor de
// taludes en el worker con `clientEvaluator` (sobre `engine/client.ts`).
//
// FS(F) es el menor FS entre los métodos de `methods` que convergen, con el talud de `slopeFromWall(..., { shear_capacity: F })`. F entra como una
// fuerza constante que se suma donde la superficie cruza el muro, así que FS no decrece con F. El cortante buscado es el menor F (a `tol`) con
// FS(F) ≥ `fsTarget`.
//
//   1. Fase 1, solo Bishop (el método barato: ≈ 1/9 del costo de los tres en FHWA ej. 1). F = 0: si cumple, el resultado es 0 (`already_met`).
//      Si no, cota de arriba por duplicación desde `start` (100 kN/m) hasta `f_max` (1e5) y bisección en (lo, hi] hasta hi − lo ≤ `tol` (1 kN/m).
//      Si Bishop no llega al objetivo con `f_max`, el resultado es `unreachable`.
//      Fallback (E8 D-3): si en un F la corrida de Bishop no tiene ningún método convergido, ese F se repite con todos los `methods` y ese FS rige la
//      fase 1 en ese F. Esa corrida se cuenta y se traza en la fase 1 (la de Bishop, que no da FS, no) y la caché se comparte con la fase 2. Si en ese F
//      no converge ningún método de `methods`, es `BridgeError`.
//   2. Fase 2, los tres métodos en el F de la fase 1 (`hi`). Como el menor de los tres no supera a Bishop, el cortante requerido de los tres es
//      ≥ ese F. Si el menor de los que convergen llega al objetivo, ese F es el resultado (una sola corrida de los tres). Si no, la bisección sigue
//      con el menor de los tres desde ese F: cota de arriba por duplicación hasta `f_max` y bisección a `tol`. Si no hay cota, `unreachable`.
//   Con un solo método (`methods: ['bishop']`) no hay fase 2. El resultado es **hi**, el menor F evaluado que cumple con todos los métodos.
//
// Siempre devuelve un resultado con `status` (`ok`, `already_met` o `unreachable`); solo los datos inválidos o un fallo del motor son error
// (`BridgeError`, y `BridgeCancelledError` si se cancela). Un método que no converge se informa siempre (`not_converged`), nunca se descarta en silencio.
//
// En la web corre bajo demanda, en un worker y con progreso por evaluación (`onProgress`); no es automático. Se cancela con una `AbortSignal`.

import type { Model } from '../engine/types';
import { BridgeError, METHODS, slopeFromWall, type SlopeFromWallOptions } from './wallToSlope03';

/** Objetivo de FS por omisión (E6 D-4); el diálogo lo deja editable. */
export const DEFAULT_FS_TARGET = 1.3;
/** Tolerancia absoluta de la bisección, kN por metro de muro. */
export const DEFAULT_TOL = 1.0;
/** Primer cortante de la cota por duplicación, kN por metro de muro. */
export const DEFAULT_START = 100.0;
/** Cota máxima de la búsqueda, kN por metro de muro. */
export const DEFAULT_F_MAX = 100000.0;

/** El usuario canceló el cálculo. No es un fallo del modelo ni del motor (como `EngineCancelledError` del cliente). */
export class BridgeCancelledError extends Error {
  constructor(message = 'Cálculo cancelado.') {
    super(message);
    this.name = 'BridgeCancelledError';
  }
}

/** Lo que el cortante requerido necesita de cada método del informe del motor de taludes (`AnalysisReport.results[]`). */
export interface MethodOutcome {
  method: string;
  fos: number | null;
  status: string;
}

/** Evalúa un talud con el motor: los resultados por método. Rechaza si el motor falla (`BridgeError`) o se cancela (`BridgeCancelledError`). */
export type Evaluate = (slope: Model) => Promise<readonly MethodOutcome[]>;

export interface NotConverged {
  method: string;
  status: string | null;
}

/** Una corrida del motor: el cortante, el FS global (el menor de los métodos que convergen), los FS por método y los que no convergieron. */
export interface TraceEntry {
  shear: number;
  fs: number;
  phase: 1 | 2;
  methods: Record<string, number>;
  not_converged: NotConverged[];
}

export interface RequiredShearResult {
  status: 'ok' | 'already_met' | 'unreachable';
  /** El cortante requerido (hi); 0 con `already_met`; `null` con `unreachable`. */
  shear: number | null;
  /** El FS global en `shear`; con `unreachable`, el FS máximo alcanzado en la última fase corrida. */
  fs: number;
  lo: number | null;
  hi: number | null;
  tol: number;
  evaluations: number;
  evaluations_by_phase: { phase1: number; phase2: number };
  trace: TraceEntry[];
  methods: string[];
  /** Los métodos que no convergieron en el F final. */
  not_converged: NotConverged[];
  /** Segundos de reloj de pared de todo el cálculo y por fase. */
  seconds: number;
  seconds_by_phase: { phase1: number; phase2: number };
}

/** El avance tras cada evaluación del motor (las repetidas salen de la caché y no avisan). */
export interface RequiredShearProgress {
  /** Cuántas evaluaciones van, contando esta (1, 2, …). */
  evaluation: number;
  phase: 1 | 2;
  shear: number;
  fs: number;
  methods: Record<string, number>;
  not_converged: NotConverged[];
  /** Segundos desde que empezó el cálculo. */
  seconds: number;
}

/** Las opciones del cortante requerido: las del puente (menos `shear_capacity`, que es la incógnita), la búsqueda, la cancelación y el progreso. */
export interface RequiredShearOptions extends Omit<SlopeFromWallOptions, 'shear_capacity'> {
  /** Tolerancia absoluta de la bisección, kN/m (por omisión 1). */
  tol?: number;
  /** Primer cortante de la cota por duplicación, kN/m (por omisión 100). */
  start?: number;
  /** Cota máxima, kN/m (por omisión 1e5). */
  f_max?: number;
  signal?: AbortSignal;
  onProgress?: (progress: RequiredShearProgress) => void;
}

const positive = (name: string, value: unknown): number => {
  if (!(typeof value === 'number' && Number.isFinite(value) && value > 0.0)) throw new BridgeError(`${name}: debe ser un número finito > 0`);
  return value;
};

/** El FS de un resultado del motor: el menor entre los métodos que convergieron, y el FS de cada uno (`global_fs` del prototipo). */
function globalFs(results: readonly MethodOutcome[]): [number, Record<string, number>] {
  const byMethod: Record<string, number> = {};
  for (const r of results) if (r.status === 'converged' && r.fos !== null && r.fos !== undefined) byMethod[r.method] = r.fos;
  const values = Object.values(byMethod);
  if (values.length === 0) {
    throw new BridgeError(`ogs analyze: ningún método convergió: ${results.map((r) => `${r.method} ${r.status}`).join(', ')}`);
  }
  return [Math.min(...values), byMethod];
}

/**
 * Cortante del muro (kN por metro de muro) que da `fsTarget` con el motor de taludes, en dos fases (E6 D-4). `doc` es el documento 0.3 y `report` el
 * informe de `ogs wall` o del WASM de muros sobre `wallDocument(doc)`. `evaluate` corre un talud con el motor (`clientEvaluator` en la web). Las
 * opciones del puente (`embedment`, `methods`, `search`, `slices`, `bond_basis`, `allow_infeasible`, `extent`, `material_overrides`, `strength`) pasan a
 * `slopeFromWall`: sin `embedment` rige `wall.embedment` del documento; `wall.shear_capacity` del documento no pesa, F es explícito.
 */
export async function requiredShear(
  doc: unknown,
  report: unknown,
  fsTarget: number,
  evaluate: Evaluate,
  options: RequiredShearOptions = {},
): Promise<RequiredShearResult> {
  const { tol: tolOption, start: startOption, f_max: fMaxOption, signal, onProgress, methods: methodsOption, ...bridge } = options;
  const target = positive('fs_target', fsTarget);
  const tol = positive('tol', tolOption ?? DEFAULT_TOL);
  const start = positive('start', startOption ?? DEFAULT_START);
  const fMax = positive('f_max', fMaxOption ?? DEFAULT_F_MAX);
  if ('shear_capacity' in bridge) throw new BridgeError('shear_capacity: es la incógnita de required_shear');
  const methods = [...(methodsOption ?? METHODS)];
  if (methods.length === 0 || new Set(methods).size !== methods.length) throw new BridgeError('methods: debe tener al menos un método y sin repetir');
  const fast = methods.includes('bishop') ? ['bishop'] : methods.slice(0, 1);
  const twoPhase = methods.some((m) => !fast.includes(m));

  const t0 = performance.now();
  const trace: TraceEntry[] = [];
  const cache = new Map<string, TraceEntry | null>();
  const count = { phase1: 0, phase2: 0 };
  const seconds = { phase1: 0.0, phase2: 0.0 };
  const key = (shear: number, names: readonly string[]): string => `${shear}|${names.join(',')}`;

  /**
   * Una corrida del motor con los métodos `names` (en la caché por cortante y métodos). Con `soft`, una corrida sin ningún método convergido da
   * `null` (se guarda, sin contarla ni trazarla) en vez de `BridgeError`: es la de Bishop de la fase 1, que tiene el fallback de E8 D-3.
   */
  const run = async (shear: number, names: readonly string[], phase: 1 | 2, soft = false): Promise<TraceEntry | null> => {
    const k = key(shear, names);
    if (cache.has(k)) return cache.get(k)!;
    if (signal?.aborted) throw new BridgeCancelledError();
    const t1 = performance.now();
    const slope = slopeFromWall(doc, report, { ...bridge, shear_capacity: shear, methods: names });
    const results = await evaluate(slope);
    if (signal?.aborted) throw new BridgeCancelledError();
    if (soft && !results.some((r) => r.status === 'converged' && r.fos !== null && r.fos !== undefined)) {
      cache.set(k, null);
      return null;
    }
    const [fs, byMethod] = globalFs(results);
    const bad = results
      .filter((r) => !(r.status === 'converged' && r.fos !== null && r.fos !== undefined))
      .map((r): NotConverged => ({ method: r.method, status: r.status ?? null }));
    const entry: TraceEntry = { shear, fs, phase, methods: byMethod, not_converged: bad };
    cache.set(k, entry);
    trace.push(entry);
    count[phase === 1 ? 'phase1' : 'phase2'] += 1;
    seconds[phase === 1 ? 'phase1' : 'phase2'] += (performance.now() - t1) / 1000;
    onProgress?.({ evaluation: trace.length, phase, shear, fs, methods: byMethod, not_converged: bad, seconds: (performance.now() - t0) / 1000 });
    return entry;
  };

  const result = (status: RequiredShearResult['status'], shear: number | null, lo: number | null, hi: number | null, entry: TraceEntry): RequiredShearResult => ({
    status,
    shear,
    fs: entry.fs,
    lo,
    hi,
    tol,
    evaluations: trace.length,
    evaluations_by_phase: { ...count },
    trace,
    methods,
    not_converged: entry.not_converged,
    seconds: (performance.now() - t0) / 1000,
    seconds_by_phase: { ...seconds },
  });

  /** Sin cota: el FS máximo de las corridas de la última fase y la traza. */
  const unreachable = (phase: 1 | 2): RequiredShearResult => {
    let best = trace.find((t) => t.phase === phase)!;
    for (const t of trace) if (t.phase === phase && t.fs > best.fs) best = t;
    return { ...result('unreachable', null, null, null, best), fs: best.fs, not_converged: trace[trace.length - 1]!.not_converged };
  };

  /** Cota de arriba por duplicación desde `hi` y bisección hasta `tol`: `[lo, hi]`, o `null` si no hay cota hasta `f_max`. */
  const search = async (fsOf: (f: number) => Promise<number>, lo0: number, hi0: number): Promise<[number, number] | null> => {
    let lo = lo0;
    let hi = hi0;
    while ((await fsOf(hi)) < target) {
      if (hi >= fMax) return null;
      lo = hi;
      hi = Math.min(2.0 * hi, fMax);
    }
    while (hi - lo > tol) {
      const mid = 0.5 * (lo + hi);
      if ((await fsOf(mid)) >= target) hi = mid;
      else lo = mid;
    }
    return [lo, hi];
  };

  /** FS de la fase 1 en F: el de Bishop, o (E8 D-3) el de todos los métodos si Bishop no converge en ese F. */
  const fs1 = async (f: number): Promise<number> => {
    const entry = await run(f, fast, 1, twoPhase);
    return (entry ?? (await run(f, methods, 1))!).fs;
  };
  let lo1: number;
  let hi1: number;
  if ((await fs1(0.0)) >= target) {
    lo1 = 0.0;
    hi1 = 0.0;
  } else {
    const bracket = await search(fs1, 0.0, start);
    if (bracket === null) return unreachable(1);
    [lo1, hi1] = bracket;
  }
  if (!twoPhase) return result(hi1 === 0.0 ? 'already_met' : 'ok', hi1, lo1, hi1, cache.get(key(hi1, fast))!);
  const fs2 = async (f: number): Promise<number> => (await run(f, methods, 2))!.fs;
  let lo: number;
  let hi: number;
  if ((await fs2(hi1)) >= target) {
    lo = lo1;
    hi = hi1;
  } else {
    // Bishop no gobernaba en hi1: la bisección sigue con el menor de los tres desde ese F
    const bracket = await search(fs2, hi1, Math.min(Math.max(2.0 * hi1, start), fMax));
    if (bracket === null) return unreachable(2);
    [lo, hi] = bracket;
  }
  return result(hi === 0.0 ? 'already_met' : 'ok', hi, lo, hi, cache.get(key(hi, methods))!);
}

// ── el motor de taludes en el worker ───────────────────────────────────────────────────────────────────────

/** Lo que `clientEvaluator` necesita de `EngineClient` (`engine/client.ts`): `analyze` y `cancel`. */
export interface AnalyzeClient {
  analyze(modelJson: string): Promise<{ report: { results: readonly MethodOutcome[] } }>;
  cancel(): void;
}

/**
 * Evalúa con el motor de taludes en el worker (`getEngineClient()` o un `EngineClient` propio). Con `signal`, cancelar la señal cancela al cliente
 * (`EngineClient.cancel()` termina el worker y lo recrea): para no interrumpir el cálculo del editor, el diálogo conviene que use un cliente propio.
 * Un error del motor (de modelo o fatal) es un `BridgeError`; una cancelación (la de la señal o la del cliente) es un `BridgeCancelledError`.
 */
export function clientEvaluator(client: AnalyzeClient, signal?: AbortSignal): Evaluate {
  return async (slope) => {
    if (signal?.aborted) throw new BridgeCancelledError();
    const onAbort = (): void => client.cancel();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const { report } = await client.analyze(JSON.stringify(slope));
      return report.results.map((r): MethodOutcome => ({ method: r.method, fos: r.fos ?? null, status: r.status }));
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'EngineCancelledError')) throw new BridgeCancelledError();
      throw new BridgeError(`ogs analyze: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  };
}
