// Revisión del muro en el resultado del talud creado desde un muro (MB-E27.4, corregida por MB-E31). Lógica pura, sin React ni WASM: con
// el origen que el editor conserva (los polígonos rígidos, el pie y los anclajes) y el informe del motor dice si el resultado se bloquea
// o a qué distancia pasa la superficie bajo el pie.
//
// - **Bloqueo (MB-E31.4, MB-E37.1).** Sin tolerancia geométrica: bloquea si alguna base **de suelo** de cualquier método que convergió está
//   en el material del muro (`slices[].material`, índice en los materiales del modelo calculado; una base inerte, de aire, no cuenta: la
//   dovela aérea toma el material de la región que tiene debajo), o si la distancia con signo bajo el pie es negativa (la superficie pasa
//   dentro del muro). Con una región de c′ = 5000 kPa, 8 mm dentro de la tablestaca duplican
//   el FS (4,123 frente a 2,162): una medida geométrica con margen deja pasar justo lo que la revisión debe atajar.
// - **Distancia bajo el pie.** Se mide contra la unión de los polígonos rígidos (no rectángulo por rectángulo: las juntas internas no son
//   borde) en la vertical del pie, y se informa con su signo: positiva si la superficie pasa bajo el fondo del muro, negativa si lo cruza.
// - **Vigencia y descarte (MB-E31.3).** Con el resultado desactualizado el bloque no dice nada del muro; si el talud cambió (regiones,
//   material rígido, anclajes, k_h o k_v) el origen se descarta y no revive al deshacer.
// - **Sin origen (MB-E32.1).** La detección de bases de suelo en el material del muro (el predicado de `rigidMaterial.ts`) no depende del origen: con el origen
//   descartado, o sin origen (un archivo reabierto, un borrador sin origen), una base en él bloquea igual. La vigencia se agrega al bloqueo,
//   no lo reemplaza.

import { isInertSlice } from '../engine/rigidWall';
import type { AnalysisReport, MethodKind, MethodReport, Point } from '../engine/types';
import type { WallReviewSection } from '../report/types';
import { METHOD_LABELS } from '../ui/methodLabels';
import { formatFs } from '../ui/formatFs';
import { isRigidMaterial, type RigidCandidate } from './rigidMaterial';
import type { WallOrigin } from './wallToSlope';

// ───────── Textos fijos ─────────

export const BLOCKED_TEXT = 'La superficie crítica cruza el muro: este FS no es el de estabilidad global.';
export const APART_TEXT = 'La superficie crítica no llega a la vertical del pie del muro.';
export const CHANGED_TEXT = 'El talud cambió: la revisión del muro ya no aplica.';
/** MB-E32.1: el bloqueo cuando el origen está descartado o no existe (la revisión contra el pie no aplica, pero la base en el rígido sí). */
export const BLOCKED_NO_ORIGIN_TEXT = 'La superficie cruza la región rígida del muro: el FS no es válido para la estabilidad global.';
/** MB-E32.1: sin origen (archivo reabierto o borrador sin origen) solo se puede revisar el material de las bases. */
export const NO_ORIGIN_TEXT = 'Este talud no conserva el origen del muro (por ejemplo, se abrió desde un archivo): solo se revisa si la superficie cruza la región rígida.';
export const STALE_TEXT = 'Resultados desactualizados: pulse «Calcular»';
export const OUTSIDE_MASS_TEXT = 'Los anclajes no intervienen en la superficie crítica.';
export const NOT_A_DESIGN_TEXT = 'Esta revisión no reemplaza el diseño estructural del muro ni la capacidad de soporte.';
/** MB-E31.11. */
export const FS_REQUIRED_TEXT =
  'El FS mínimo exigible lo fija la norma o el criterio del proyecto; esta revisión no lo compara. No revisa la capacidad de soporte, las etapas constructivas ni la condición no drenada.';
/** MB-E31.5: la nota de que la búsqueda es circular. */
export const CIRCULAR_NOTE =
  'La búsqueda es circular. Con superficies no circulares el FS puede ser menor (GEO5, manual de ingeniería, cap. 8: 1,58 poligonal frente a 1,82 circular).';
/** MB-E32.3 (sobre MB-E31.5): algún método de la búsqueda no circular trae uno de `NON_CIRCULAR_FLAG_CODES`, sea nota o aviso en Diagnósticos. */
export const ENGINE_FLAGGED_TEXT = 'El motor marcó esta búsqueda con avisos (ver Diagnósticos): tome el FS como indicio de un mecanismo a revisar, no como el FS de diseño.';
/** MB-E32.3: la línea fija de todo mínimo no circular, con o sin avisos del motor. */
export const NON_CIRCULAR_FIXED_TEXT = 'Búsqueda no circular: el FS es sensible a la discretización; repita con otro número de dovelas antes de usarlo.';
/**
 * MB-E32.3: los códigos del motor que marcan una búsqueda no circular como dudosa (raíz con λ negativo, varias raíces admisibles, normal efectiva
 * negativa, cortante entre dovelas sobre la resistencia, tracción global rechazada). Importa el código, no su severidad en Diagnósticos: la misma
 * condición era «nota» o «aviso» según una dovela más o menos (FHWA con 20, 30, 40, 60 y 80 dovelas no llevaba la frase, y con 45, 50 y 100, sí).
 */
export const NON_CIRCULAR_FLAG_CODES: readonly string[] = [
  'negative_lambda',
  'multiple_admissible_roots',
  'negative_effective_normal',
  'negative_effective_normal_major',
  'interslice_shear_exceeds_strength',
  'non_circular_global_tension_rejected',
];
export const NON_CIRCULAR_BUTTON = 'Buscar también superficies no circulares';
/** MB-E31.6: igual para todos los tipos de muro. */
export const VALIDATION_TEXT =
  'El motor de taludes está verificado en los casos de verificación de taludes. La representación del muro como región rígida no tiene un caso publicado que la valide para este tipo de muro. GEO5, cap. 8 (muro de gravedad) reproduce el FS publicado a ±2 % sobre su superficie, que no cruza el muro.';
/** Chip de la cabecera, HUD, anuncio y cada método con el resultado bloqueado (MB-E31.2). */
export const CHIP_BLOCKED_TEXT = 'Bloqueado: la superficie cruza el muro';
export const HUD_BLOCKED_TEXT = 'FS no válido para la estabilidad global';
export const INVALID_FS_TEXT = 'FS no válido';
export const REVIEW_TITLE = 'Revisión del muro';

/** FS publicado de GEO5, cap. 8, con la búsqueda poligonal (Spencer) y con la circular (Bishop). */
export const GEO5_POLYGONAL_FS = 1.58;
/**
 * Lo que el motor da sobre el modelo de GEO5, cap. 8 (`bridge/fixtures/geo5_cap8_restringida.ogs.json`), con la búsqueda no circular que
 * activa el botón (3 semillas, 33 vértices): Spencer 1,457, a −7,8 % de 1,58, y Morgenstern-Price 1,342 (MB-E32.4), a −15,1 %: los dos
 * fuera de ±5 %. No se ajustó la representación para forzarlo: `globalStability.engine.test.ts` lo mide con el WASM y falla si cambia.
 */
export const GEO5_NON_CIRCULAR_MEASURED = 1.457;
export const GEO5_NON_CIRCULAR_MP_MEASURED = 1.342;
/** FHWA-IF-99-015, ap. A, ej. 1: FS publicado (el mínimo tras el anclaje superior). */
export const FHWA_PUBLISHED_FS = 2.5;
export const FHWA_TITLE_MARK = 'FHWA-IF-99-015';
/** MB-E32.4: la línea de un ejemplo publicado cuando el muro de origen no es el del catálogo. */
export const MODIFIED_MODEL_TEXT = 'Modelo modificado: no se compara con el ejemplo publicado.';

/**
 * MB-E32.4: los ejemplos publicados del catálogo (`wall/examples`) con los que se compara, por el `file` del ejemplo. `key` es la clave de sus
 * entradas (`wallInputsKey`: el documento sin `meta`, con las claves ordenadas): se copia aquí para que el editor no cargue el catálogo (la ruta
 * de muros mide su JS) y una prueba (`wallReview.test.ts`) falla si el ejemplo del catálogo deja de coincidir con ella.
 */
export const PUBLISHED_EXAMPLES: Readonly<Record<string, { key: string }>> = {
  fhwa_ejemplo_1: {
    key: '{"anchors":{"bond":{"factor_of_safety":2,"length_step":0.5,"max_length":12,"min_length":4.5,"ultimate_transfer":100},"inclination":15,"min_cover":4.5,"rows":[{"depth":2.5},{"depth":6.25}],"spacing":2.5,"tendon":{"strand_smts":260.7,"type":"strand"},"unbonded":{"margin":"auto","min_length":4.5}},"format":"opengeoslide-wall","ground":{"below_subgrade":{"cohesion":0,"friction_angle":39,"unit_weight":18},"retained":{"cohesion":0,"friction_angle":33,"unit_weight":18},"surcharge":11,"water":"none"},"optimization":{"inclination":{"from":10,"step":5,"to":30},"objective":{"count":"ceil","embedment":"minimum"},"spacing":{"from":2,"step":0.2,"to":3.6}},"pile":{"allowable_ratio":0.55,"catalog":"builtin_w_shapes","embedment":{"active_pressure":true,"factor_of_safety":1.5,"length_step":0.5,"method":"broms"},"radial_clearance":0.05,"steel_yield":345},"units":"SI","version":"0.1","wall":{"height":10,"length":100,"shaft_diameter":0.6,"type":"soldier_pile_lagging"}}',
  },
};

const MINUS = '\u2212';
const comma = (n: number, digits: number): string => n.toFixed(digits).replace('.', ',').replace('-', MINUS);
/** «−18,9 %», «+3,2 %». */
export function percentText(value: number, reference: number): string {
  const p = ((value - reference) / reference) * 100;
  return `${p >= 0 ? '+' : ''}${comma(p, 1)} %`;
}

/** «La superficie crítica pasa bajo el pie del muro (a 0,03 m).» */
export function underFootText(depth: number): string {
  return `La superficie crítica pasa bajo el pie del muro (a ${comma(depth, 2)} m).`;
}

/** MB-E32.12: lo que el modelo no hace con las pilas bajo el fondo (no se cuenta su resistencia) y lo que eso no es. Sin «el FS es conservador». */
export const PILES_TEXT =
  'Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.';

/** «La superficie crítica corta el tramo empotrado de las pilas (a 0,24 m bajo el fondo; la punta está a 2,00 m). Las pilas bajo el fondo no se modelan…» */
export function embeddedText(cut: EmbeddedCut): string {
  return `La superficie crítica corta el tramo empotrado de las pilas (a ${comma(cut.depth, 2)} m bajo el fondo; la punta está a ${comma(cut.tip, 2)} m). ${PILES_TEXT}`;
}

/** Texto con símbolos para el PDF y los anuncios, que no llevan subíndice real: `k_h` → `kh`, salvo dentro de «…». */
export function plainSymbols(text: string): string {
  return text
    .split(/(«[^»]*»)/)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/_([\p{L}\p{N}]+)/gu, '$1')))
    .join('');
}

/**
 * El origen con la identidad del muro de que viene (MB-E32.4): `example` es el `file` del ejemplo del catálogo con cuyas entradas el muro es
 * igual, o `null` si no es igual a ninguno. Sin el campo (un borrador anterior, un origen que no lo trae), la identidad se desconoce.
 */
export type IdentifiedOrigin = WallOrigin & { example?: string | null };

/** Las entradas de un documento de muro: todo menos `meta` (título e identificador), con las claves ordenadas y sin nulos. `null` si no es JSON. */
export function wallInputsKey(text: string): string | null {
  try {
    const doc: unknown = JSON.parse(text);
    if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) return null;
    const { meta: _meta, ...inputs } = doc as Record<string, unknown>;
    return stable(inputs);
  } catch {
    return null;
  }
}

/** El ejemplo publicado del catálogo al que el muro es igual campo a campo en sus entradas, o `null` (muro modificado, sin texto o sin ejemplo igual). */
export function publishedExampleOf(text: string | undefined): string | null {
  const key = text === undefined ? null : wallInputsKey(text);
  return key === null ? null : (Object.entries(PUBLISHED_EXAMPLES).find(([, p]) => p.key === key)?.[0] ?? null);
}

// ───────── Material rígido ─────────

// MB-E33.1: el criterio del material rígido es único y vive en `rigidMaterial.ts` (lo comparte `slopeToWall.ts`); aquí solo se llama.
export { isRigidMaterial, RIGID_MATERIAL_ID } from './rigidMaterial';

// ───────── Geometría ─────────

/** Ordenada de la superficie de un método en cada abscisa de su tramo `[x0, x1]`. */
interface Curve {
  x0: number;
  x1: number;
  y: (x: number) => number;
}

function curveOf(r: MethodReport): Curve | null {
  if (r.status !== 'converged') return null;
  const s = r.surface;
  if ('points' in s) {
    const pts = [...s.points].sort((a, b) => a[0] - b[0]);
    if (pts.length < 2) return null;
    return {
      x0: pts[0]![0],
      x1: pts[pts.length - 1]![0],
      y: (x) => {
        let k = 0;
        while (k + 2 < pts.length && pts[k + 1]![0] < x) k += 1;
        const [xa, ya] = pts[k]!;
        const [xb, yb] = pts[k + 1]!;
        return xb === xa ? ya : ya + ((x - xa) * (yb - ya)) / (xb - xa);
      },
    };
  }
  const slices = r.slices;
  if (slices.length === 0) return null;
  const x0 = Math.min(...slices.map((q) => q.x_left));
  const x1 = Math.max(...slices.map((q) => q.x_right));
  // La rama inferior del círculo: la base de las dovelas.
  return { x0, x1, y: (x) => s.yc - Math.sqrt(Math.max(0, s.r * s.r - (x - s.xc) ** 2)) };
}

/** Ordenadas en que la vertical `x` corta el polígono (cerrado): de la menor a la mayor, o `null` si no lo toca. */
function verticalSpan(poly: readonly Point[], x: number): [number, number] | null {
  const ys: number[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (a[0] === x && b[0] === x) ys.push(a[1], b[1]);
    else if ((a[0] <= x && x <= b[0]) || (b[0] <= x && x <= a[0])) ys.push(a[1] + ((x - a[0]) * (b[1] - a[1])) / (b[0] - a[0]));
  }
  return ys.length === 0 ? null : [Math.min(...ys), Math.max(...ys)];
}

/**
 * Cota más baja de la unión de los polígonos rígidos en la vertical `x`: los tramos de cada polígono se funden (las juntas internas no
 * cuentan) y vale el tramo continuo que contiene la cota `near` (el pie); si ninguno la contiene, el más cercano. `null` si la vertical no
 * toca ningún polígono.
 */
export function unionBottomAt(rigid: readonly (readonly Point[])[], x: number, near: number): number | null {
  const spans = rigid.flatMap((poly) => {
    const s = verticalSpan(poly, x);
    return s ? [s] : [];
  });
  if (spans.length === 0) return null;
  spans.sort((a, b) => a[0] - b[0]);
  const runs: [number, number][] = [];
  for (const [lo, hi] of spans) {
    const last = runs[runs.length - 1];
    if (last && lo <= last[1] + 1e-9) last[1] = Math.max(last[1], hi);
    else runs.push([lo, hi]);
  }
  const distance = ([lo, hi]: [number, number]): number => (near < lo ? lo - near : near > hi ? near - hi : 0);
  return runs.reduce((a, b) => (distance(b) < distance(a) ? b : a))[0];
}

/** Cota más baja de todos los polígonos rígidos, o `null` si no hay ninguno. */
export function lowestRigid(rigid: readonly (readonly Point[])[]): number | null {
  const ys = rigid.flatMap((poly) => poly.map((p) => p[1]));
  return ys.length === 0 ? null : Math.min(...ys);
}

/** Margen numérico para decir que el pie está por debajo de los polígonos rígidos (m): no es una tolerancia geométrica del bloqueo. */
const BELOW_EPS = 1e-6;

/** La superficie crítica corta el tramo empotrado de las pilas: a `depth` m bajo el fondo de la franja rígida; la punta está a `tip` m. */
export interface EmbeddedCut {
  depth: number;
  tip: number;
}

/** Lo que la vertical del pie dice de una superficie: la distancia con signo y, si corta el tramo empotrado, dónde. */
export interface FootMeasure {
  depth: number | null;
  embedded: EmbeddedCut | null;
}

/**
 * Mide una superficie contra el pie del muro en la vertical `x = foot.x` (MB-E31.4 y la punta de las pilas del berlinés, MB-E31.7).
 * - Con el pie sobre los polígonos rígidos (la puntera, la esquina de la base): distancia con signo del fondo de la unión a la superficie,
 *   negativa si la cruza.
 * - Con el pie POR DEBAJO de todos los polígonos (la punta de la pila, bajo la franja): el fondo es el de la franja. Si la superficie lo
 *   cruza, la distancia es negativa; si pasa bajo el fondo pero por encima de la punta, corta el tramo empotrado (`embedded`); si pasa bajo
 *   la punta, la distancia es la de la superficie a la punta.
 */
export function footMeasure(curve: Curve, rigid: readonly (readonly Point[])[], foot: Point): FootMeasure {
  const [fx, fy] = foot;
  if (fx < curve.x0 || fx > curve.x1) return { depth: null, embedded: null };
  const y = curve.y(fx);
  const low = lowestRigid(rigid);
  if (low === null || fy >= low - BELOW_EPS) return { depth: (unionBottomAt(rigid, fx, fy) ?? fy) - y, embedded: null };
  const bottom = unionBottomAt(rigid, fx, fy) ?? low;
  const fromBottom = bottom - y;
  if (fromBottom < 0) return { depth: fromBottom, embedded: null };
  if (y > fy) return { depth: fromBottom, embedded: { depth: fromBottom, tip: bottom - fy } };
  return { depth: fy - y, embedded: null };
}

/** Distancia con signo del fondo del muro (la unión de los polígonos rígidos, en la vertical del pie) a la superficie: negativa si la cruza. */
export function signedDepth(curve: Curve, rigid: readonly (readonly Point[])[], foot: Point): number | null {
  return footMeasure(curve, rigid, foot).depth;
}

// ───────── Revisión ─────────

export type WallReviewStatus = 'changed' | 'stale' | 'blocked' | 'under' | 'embedded' | 'apart';

export interface ReviewContext {
  /** Los materiales del modelo que se calculó: `slices[].material` es el índice en esta lista. */
  materials: readonly RigidCandidate[];
  /** Las unidades del modelo que se calculó (`doc.units`): la cohesión del muro se compara en kPa (MB-E33.10.a). */
  units?: string | null;
  /** El resultado es el del modelo que se ve (sin ediciones ni borradores sin aplicar desde el cálculo). */
  current: boolean;
  /** El origen se descartó: cambió algo de lo que la revisión valida (`WallState.changed`). */
  changed: boolean;
}

/** MB-E32.1: de dónde viene lo que el bloque sabe del muro: el origen vigente, el origen descartado o ningún origen (archivo reabierto, borrador sin origen). */
export type OriginState = 'current' | 'changed' | 'none';

export interface WallReviewResult {
  status: WallReviewStatus;
  originState: OriginState;
  /** Métodos que convergieron y cruzan el muro (base de una dovela en el rígido, o distancia con signo negativa). */
  crossing: MethodKind[];
  /** Distancia con signo bajo el pie de la superficie del método con menor FS, m; `null` si no llega a la vertical del pie. */
  depth: number | null;
  /** La superficie crítica corta el tramo empotrado de las pilas, bajo la franja rígida y sobre la punta (`status: 'embedded'`). */
  embedded: EmbeddedCut | null;
  /** El motor avisó `reinforcement_outside_mass`: los anclajes no intervienen en la superficie crítica. */
  outsideMass: boolean;
  /** Métodos que convergieron, en el orden del informe (para «FS no válido» junto a cada uno). */
  methods: MethodKind[];
}

/**
 * Revisa el resultado contra el origen del muro. Sin informe, o sin un método convergido con superficie, no hay revisión (`null`).
 * - Con el origen vigente (MB-E31.4): una base en el material del muro o una distancia con signo negativa bloquea.
 * - MB-E32.1: con el origen descartado (`ctx.changed`) o sin origen (`origin` nulo), una base en el material del muro bloquea igual; la
 *   distancia al pie ya no se mide (el origen no es el de este talud). Sin cruce, el origen descartado dice `changed` y sin origen no hay
 *   revisión: es un talud como cualquiera.
 * - Si el resultado no es el del modelo que se ve, `stale`: no se mide nada (con el origen descartado, `changed`; sin origen, nada).
 */
export function reviewWall(origin: WallOrigin | null, report: AnalysisReport | null, ctx: ReviewContext): WallReviewResult | null {
  if (report === null) return null;
  const outsideMass = report.results.some((r) => r.warnings.includes('reinforcement_outside_mass'));
  const curves = report.results.flatMap((r) => {
    const curve = curveOf(r);
    return curve ? [{ r, curve }] : [];
  });
  if (curves.length === 0) return null;
  const methods = curves.map(({ r }) => r.method);
  const originState: OriginState = origin === null ? 'none' : ctx.changed ? 'changed' : 'current';
  const base = { crossing: [] as MethodKind[], depth: null, embedded: null, outsideMass, methods, originState };
  if (originState === 'changed' && !ctx.current) return { ...base, status: 'changed' };
  if (!ctx.current) return originState === 'none' ? null : { ...base, status: 'stale' };
  const rigidIndex = new Set(ctx.materials.flatMap((m, i) => (isRigidMaterial(m, ctx.units, ctx.materials) ? [i] : [])));
  const measured = curves.map(({ r, curve }) => {
    // MB-E37.1: una base en el material del muro es una base de suelo (no inerte): una dovela aérea toma el `material` de la región que tiene debajo y no cruza nada.
    const inRigid = r.slices.some((s) => rigidIndex.has(s.material) && !isInertSlice(s));
    if (origin === null || originState !== 'current') return { r, depth: null, embedded: null, crosses: inRigid };
    const { depth, embedded } = footMeasure(curve, origin.rigid, origin.foot);
    return { r, depth, embedded, crosses: inRigid || (depth !== null && depth < 0) };
  });
  const crossing = measured.filter((m) => m.crosses).map((m) => m.r.method);
  // La superficie «crítica» es la del método con el menor FS.
  const critical = measured.reduce((a, b) => ((b.r.fos ?? Infinity) < (a.r.fos ?? Infinity) ? b : a));
  const { depth, embedded } = critical;
  if (crossing.length > 0) return { status: 'blocked', crossing, depth, embedded: null, outsideMass, methods, originState };
  if (originState === 'changed') return { ...base, status: 'changed' };
  if (originState === 'none') return null;
  // La crítica corta el tramo empotrado: no «pasa bajo el pie» (la punta de la pila está más abajo) y no cruza ningún polígono rígido.
  if (embedded !== null) return { status: 'embedded', crossing, depth, embedded, outsideMass, methods, originState };
  return { status: depth === null ? 'apart' : 'under', crossing, depth, embedded: null, outsideMass, methods, originState };
}

// ───────── Búsqueda circular y no circular ─────────

export interface SearchMinimum {
  fos: number;
  method: MethodKind;
  surface: 'circular' | 'non_circular';
}

export interface SearchMinima {
  /** Algún método trae el refinamiento no circular (`search.non_circular`) o una polilínea. */
  nonCircularActive: boolean;
  circular: SearchMinimum | null;
  /**
   * MB-E33.5: de dónde sale el mínimo circular con la no circular activa: `'previous'`, el cálculo circular de antes del botón (Bishop incluido, del
   * modelo vigente); `'seeds'`, solo los círculos semilla de los métodos de esta corrida (sin Bishop, que la búsqueda no circular no admite).
   * `null` sin búsqueda no circular o sin mínimo circular.
   */
  circularFrom: 'previous' | 'seeds' | null;
  nonCircular: SearchMinimum | null;
  /** El menor de los dos. */
  best: SearchMinimum | null;
}

/**
 * El mínimo de la búsqueda circular y el de la no circular de los métodos que convergieron (MB-E31.5). Con `search.non_circular`, el FS
 * circular es el del mejor círculo antes de refinar (`seed_fos`) y el no circular el de la mejor polilínea (`polyline_fos`); sin él, la
 * forma de la superficie dice de cuál se trata.
 *
 * MB-E32.2: `circularReport` es el resultado circular vigente antes de pulsar «Buscar también superficies no circulares» (todos sus métodos,
 * Bishop incluido): la búsqueda no circular no admite Bishop, y sin él el «circular» saldría de las semillas de Spencer y M-P, más alto que el
 * que ya se había calculado. Su mínimo (con el método que lo dio) se compara con el del nuevo informe.
 */
export function searchMinima(report: AnalysisReport, circularReport: AnalysisReport | null = null): SearchMinima {
  let circular: SearchMinimum | null = null;
  let nonCircular: SearchMinimum | null = null;
  let active = false;
  const lower = (cur: SearchMinimum | null, next: SearchMinimum): SearchMinimum => (cur === null || next.fos < cur.fos ? next : cur);
  for (const r of report.results) {
    if (r.status !== 'converged' || r.fos === null || !Number.isFinite(r.fos)) continue;
    const nc = r.search?.non_circular;
    if (nc) {
      active = true;
      if (Number.isFinite(nc.seed_fos)) circular = lower(circular, { fos: nc.seed_fos, method: r.method, surface: 'circular' });
      if (nc.polyline_fos !== undefined && Number.isFinite(nc.polyline_fos)) nonCircular = lower(nonCircular, { fos: nc.polyline_fos, method: r.method, surface: 'non_circular' });
    } else if ('points' in r.surface) {
      active = true;
      nonCircular = lower(nonCircular, { fos: r.fos, method: r.method, surface: 'non_circular' });
    } else {
      circular = lower(circular, { fos: r.fos, method: r.method, surface: 'circular' });
    }
  }
  const circularFrom = active && circular !== null ? (circularReport !== null ? 'previous' : 'seeds') : null;
  if (active && circularReport !== null) {
    for (const r of circularReport.results) {
      if (r.status !== 'converged' || r.fos === null || !Number.isFinite(r.fos) || 'points' in r.surface || r.search?.non_circular) continue;
      circular = lower(circular, { fos: r.fos, method: r.method, surface: 'circular' });
    }
  }
  const best = circular === null ? nonCircular : nonCircular === null ? circular : lower(circular, nonCircular);
  return { nonCircularActive: active, circular, circularFrom, nonCircular, best };
}

// ───────── Textos del bloque, el Informe y el PDF ─────────

/** Lo que el bloque, la vista Informe y el PDF dicen de la revisión. Los símbolos llevan `_` (`k_h`): la app los pinta con subíndice real; `plainSymbols` para el PDF. */
export interface ReviewText {
  /** La línea de estado, según el contrato de cada estado. */
  status: string;
  blocked: boolean;
  /** Detalle del resultado: la distancia ya está en `status`; aquí el sismo, la representación y el aviso de los anclajes. */
  details: string[];
  /** El FS mínimo de las búsquedas circular y no circular, si la no circular está activa (con la frase de los avisos del motor, si la hay). */
  search: string | null;
  /** MB-E32.3: la línea fija de todo mínimo no circular (`NON_CIRCULAR_FIXED_TEXT`); `null` si el mínimo no es no circular o no se da. */
  searchNote: string | null;
  /** Lo que la revisión no es: el descargo, el FS exigible y la nota de la búsqueda circular. */
  notes: string[];
  /** La línea de validación honesta y, según el caso, la de FHWA y la de GEO5 no circular. */
  validation: string[];
}

function seismicLine(origin: WallOrigin): string | null {
  const s = origin.seismic;
  if (s === undefined) return null;
  if (s === null) return 'Caso estático: k_h = 0.';
  return `Sismo pseudoestático: k_h = ${comma(s.kh, 3)} y k_v = ${comma(s.kv, 3)} (k_v positivo hacia abajo, como en el talud).`;
}

/**
 * FHWA-IF-99-015, ej. 1: «el motor da X frente a 2,5 publicado (Y %)», solo si el muro de origen es el ejemplo canónico del catálogo, por su
 * identidad (`example`, MB-E32.4) y no por el título. Con el título de FHWA pero otro muro, o sin identidad, «Modelo modificado…»; sin el título,
 * nada.
 */
export function fhwaLine(example: string | null | undefined, title: string, fos: number): string | null {
  if (example === 'fhwa_ejemplo_1') {
    return `FHWA-IF-99-015, ej. 1: el motor da ${formatFs(fos)} frente a ${comma(FHWA_PUBLISHED_FS, 1)} publicado (${percentText(fos, FHWA_PUBLISHED_FS)}), sin validar: la fuente no da método ni superficie.`;
  }
  return title.includes(FHWA_TITLE_MARK) ? MODIFIED_MODEL_TEXT : null;
}

function geo5NonCircularLine(): string {
  const spencer = `${formatFs(GEO5_NON_CIRCULAR_MEASURED)} con Spencer (${percentText(GEO5_NON_CIRCULAR_MEASURED, GEO5_POLYGONAL_FS)})`;
  const mp = `${formatFs(GEO5_NON_CIRCULAR_MP_MEASURED)} con Morgenstern-Price (${percentText(GEO5_NON_CIRCULAR_MP_MEASURED, GEO5_POLYGONAL_FS)})`;
  return `Superficies no circulares: GEO5, cap. 8 publica ${comma(GEO5_POLYGONAL_FS, 2)} (poligonal, Spencer); el motor da ${spencer} y ${mp} sobre su modelo: no validado.`;
}

/**
 * ¿Algún método de la búsqueda no circular trae uno de los códigos que la marcan? Se clasifica por la búsqueda ejecutada (MB-E32.3), no por la
 * forma final de la superficie: un método con `search.non_circular` cuenta aunque su resultado sea un círculo, y también una polilínea fija.
 */
function nonCircularFlagged(report: AnalysisReport): boolean {
  return report.results.some((r) => (r.search?.non_circular !== undefined || 'points' in r.surface) && r.warnings.some((code) => NON_CIRCULAR_FLAG_CODES.includes(code)));
}

/** Texto de cada estado. `title` es el del talud (para la línea de FHWA); `null` si no hay nada que decir (sin resultado). */
export function reviewText(review: WallReviewResult, origin: IdentifiedOrigin | null, report: AnalysisReport | null, title: string, circularReport: AnalysisReport | null = null): ReviewText {
  const empty: ReviewText = { status: '', blocked: false, details: [], search: null, searchNote: null, notes: [], validation: [] };
  if (review.status === 'changed') return { ...empty, status: CHANGED_TEXT };
  if (review.status === 'stale') return { ...empty, status: STALE_TEXT };
  const blocked = review.status === 'blocked';
  const details: string[] = [];
  // Lo que el origen dice (k_h y representación) solo vale mientras el origen es el de este talud.
  const valid = origin !== null && review.originState === 'current';
  const seismic = valid ? seismicLine(origin) : null;
  if (seismic) details.push(seismic);
  // MB-E33.6: con la crítica en el tramo empotrado, la línea de estado ya trae el texto de las pilas (MB-E32.12): no se repite en la representación.
  if (valid && origin.representation) details.push(review.status === 'embedded' ? origin.representation.replace(` ${PILES_TEXT}`, '') : origin.representation);
  if (blocked && review.crossing.length > 0) details.push(`Cruzan el muro: ${review.crossing.map((m) => METHOD_LABELS[m]).join(', ')}.`);
  // MB-E32.1: la vigencia se agrega al bloqueo, no lo reemplaza.
  if (blocked && review.originState === 'changed') details.push(CHANGED_TEXT);
  if (blocked && review.originState === 'none') details.push(NO_ORIGIN_TEXT);
  if (review.outsideMass) details.push(OUTSIDE_MASS_TEXT);
  const minima = report ? searchMinima(report, circularReport) : null;
  let search: string | null = null;
  let searchNote: string | null = null;
  if (minima?.nonCircularActive && minima.best && !blocked) {
    const kind = minima.best.surface === 'non_circular' ? 'no circular' : 'circular';
    // MB-E33.5: sin el cálculo circular de antes (tras editar y recalcular) el círculo es el de las semillas de los métodos de esta corrida, sin Bishop:
    // el texto dice qué se comparó y no llama «mínimo de las dos búsquedas» a lo que no incluye el círculo completo.
    const seedsOnly = minima.circularFrom === 'seeds';
    const circularText = minima.circular ? `circular ${formatFs(minima.circular.fos)} (${METHOD_LABELS[minima.circular.method]}${seedsOnly ? '; Bishop no se calculó en esta corrida' : ''})` : null;
    const parts = [circularText, minima.nonCircular ? `no circular ${formatFs(minima.nonCircular.fos)} (${METHOD_LABELS[minima.nonCircular.method]})` : null].filter((p): p is string => p !== null);
    search = `FS mínimo ${seedsOnly ? 'de esta corrida' : 'de las dos búsquedas'}: ${formatFs(minima.best.fos)} (${METHOD_LABELS[minima.best.method]}, superficie ${kind}). ${parts.join('; ').replace(/^./, (c) => c.toUpperCase())}.`;
    // MB-E32.3: la frase va si cualquier método de la búsqueda no circular trae alguno de los códigos; la línea fija, con todo mínimo no circular.
    if (report && nonCircularFlagged(report)) search += ` ${ENGINE_FLAGGED_TEXT}`;
    if (minima.best.surface === 'non_circular') searchNote = NON_CIRCULAR_FIXED_TEXT;
  }
  const notes = [NOT_A_DESIGN_TEXT, FS_REQUIRED_TEXT];
  if (!minima?.nonCircularActive) notes.push(CIRCULAR_NOTE);
  const validation = [VALIDATION_TEXT];
  // La cifra de FHWA es la del motor sobre este talud: con la superficie cruzando el muro no es de nadie.
  const fhwa = !blocked && minima?.best ? fhwaLine(origin?.example, title, minima.best.fos) : null;
  if (fhwa) validation.push(fhwa);
  if (minima?.nonCircularActive) validation.push(geo5NonCircularLine());
  const status = blocked
    ? valid
      ? BLOCKED_TEXT
      : BLOCKED_NO_ORIGIN_TEXT
    : review.status === 'embedded' && review.embedded !== null
      ? embeddedText(review.embedded)
      : review.status === 'under' && review.depth !== null
        ? underFootText(review.depth)
        : APART_TEXT;
  return { status, blocked, details, search, searchNote, notes, validation };
}

/**
 * La sección «Revisión del muro» de la vista Informe y del PDF (MB-E31.2): el estado, el texto del bloque con los símbolos sin `_`
 * (`kh`, no k_h) y, si bloquea, «FS no válido» junto a cada método.
 */
export function reviewSection(review: WallReviewResult, text: ReviewText): WallReviewSection {
  const state = review.status === 'changed' ? 'El talud cambió' : review.status === 'stale' ? 'Resultados desactualizados' : text.blocked ? 'Bloquea' : 'Sin bloqueo';
  const paragraphs = [text.status, ...text.details, ...(text.search ? [text.search] : []), ...(text.searchNote ? [text.searchNote] : []), ...text.notes, ...text.validation].map(plainSymbols);
  const methods = text.blocked ? review.methods.map((m) => ({ name: METHOD_LABELS[m], fs: INVALID_FS_TEXT })) : [];
  return { state, blocked: text.blocked, paragraphs, methods };
}

/** Lo que el editor necesita de un cálculo para revisar el muro: el informe y el modelo que se calculó. */
export interface ReviewedRun {
  report: AnalysisReport;
  doc: { materials: ReviewContext['materials']; units?: string | null; meta?: { title?: string | null } };
}

/**
 * La revisión y sus textos tal como el editor los muestra (bloque, chip, HUD, anuncio, tabla, Informe y PDF), con el estado del origen
 * (`null` si el talud no viene de un muro o se abrió sin él) y el documento que se ve. `null` si no hay nada que decir.
 */
export function buildWallReview(
  state: WallState | null,
  doc: SignedDoc & { meta?: { title?: string | null } },
  run: ReviewedRun | null,
  current: boolean,
  circularReport: AnalysisReport | null = null,
): { review: WallReviewResult; text: ReviewText } | null {
  const report = run?.report ?? null;
  const changed = state !== null && wallChanged(state, doc);
  const review = reviewWall(state?.origin ?? null, report, { materials: run?.doc.materials ?? doc.materials, units: run ? run.doc.units : doc.units, current, changed });
  if (review === null) return null;
  // MB-E33.4: la comparación publicada solo vale si el talud que se calculó es el que creó el puente; si no, el origen pierde su identidad.
  const shown = run?.doc ?? doc;
  const comparable = state !== null && state.model !== undefined && modelSignature(shown) === state.model;
  const origin = state === null ? null : comparable ? state.origin : { ...state.origin, example: null };
  return { review, text: reviewText(review, origin, report, run?.doc.meta?.title ?? doc.meta?.title ?? '', circularReport) };
}

// ───────── Vigencia y descarte del origen (MB-E31.3) ─────────

/** Lo que de un talud (`ModelDoc`) mira la firma del origen. */
export interface SignedDoc {
  regions: readonly { material: string; polygon: readonly Point[] }[];
  materials: readonly {
    id: string;
    name?: string | null;
    model?: string | null;
    cohesion?: number | null;
    friction_angle?: number | null;
    unit_weight?: number | null;
    unit_weight_sat?: number | null;
    ru?: number | null;
    /** MB-E35.3: con rol en algún material, el muro de la firma es solo el material con `role`. */
    role?: unknown;
  }[];
  reinforcements?: readonly unknown[];
  analysis?: { seismic?: { kh?: number; kv?: number } | null };
  /** El sistema de unidades (MB-E33.10.e): cambiarlo, aunque sea solo la etiqueta, descarta el origen (R-P-07). */
  units?: string | null;
}

/** JSON con las claves ordenadas y sin `undefined` ni `null`: igual para un documento y para su copia canónica del borrador. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined || v === null ? 'null' : stable(v))).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * La firma de lo que la revisión valida: las regiones (y con ellas el material de cada una), el modelo, c′, φ′, γ, γ_sat y r_u del material
 * rígido (MB-E32.10: γ_sat y r_u cambian el peso y el empuje sin tocar la geometría; r_u ausente es 0), los refuerzos (cabezas, puntas y
 * capacidades, y todo lo demás de cada uno) y k_h y k_v. Cambiar cualquiera de ellos descarta el origen.
 */
export function originSignature(doc: SignedDoc): string {
  return stable({
    regions: doc.regions.map((r) => [r.material, r.polygon]),
    units: doc.units ?? 'SI',
    rigid: doc.materials.filter((m) => isRigidMaterial(m, doc.units, doc.materials)).map((m) => [m.id, m.model, m.cohesion, m.friction_angle, m.unit_weight, m.unit_weight_sat, m.ru ?? 0]),
    reinforcements: doc.reinforcements ?? [],
    seismic: [doc.analysis?.seismic?.kh ?? 0, doc.analysis?.seismic?.kv ?? 0],
  });
}

/**
 * MB-E33.4: la firma de las entradas del problema del talud, para decir si un resultado sigue siendo el del ejemplo publicado: todo menos `meta`,
 * la versión y los controles de la búsqueda y la discretización (`analysis.methods`, `slices`, `search`, `tolerance`, `max_iterations`,
 * `min_m_alpha`, `surface`, `interslice`: el botón «Buscar también superficies no circulares» y las dovelas no cambian el problema, y la línea
 * ya dice que la fuente no da método ni superficie). Materiales, regiones, agua, cargas, refuerzos, sentido, unidades, sismo, grieta y
 * estado de resistencia sí. Las claves van ordenadas y los nulos fuera, como en `originSignature`.
 */
export function modelSignature(doc: unknown): string {
  const { meta: _meta, version: _version, analysis, ...inputs } = (doc ?? {}) as Record<string, unknown>;
  const a = (analysis ?? {}) as Record<string, unknown>;
  return stable({ ...inputs, analysis: { seismic: a.seismic, tension_crack: a.tension_crack, strength_state: a.strength_state } });
}

/** El origen con la firma del talud que lo creó (`signature`: lo que la revisión valida) y la de sus entradas (`model`, MB-E33.4), y si ya se descartó (no revive al deshacer). */
export interface WallState {
  origin: IdentifiedOrigin;
  signature: string;
  /** Un estado sin ella (un borrador anterior) no compara con el ejemplo publicado. */
  model?: string;
  changed: boolean;
}

export function startWallState(origin: IdentifiedOrigin, doc: SignedDoc): WallState {
  return { origin, signature: originSignature(doc), model: modelSignature(doc), changed: false };
}

/** ¿Cambió el talud respecto del que creó el origen? Una vez que cambia, queda descartado. */
export function wallChanged(state: WallState, doc: SignedDoc): boolean {
  return state.changed || originSignature(doc) !== state.signature;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isPoint = (x: unknown): x is Point => Array.isArray(x) && x.length === 2 && isNum(x[0]) && isNum(x[1]);

/** El origen que el borrador guardó, o `null` si no trae uno válido (un borrador sin origen es un talud como cualquiera). */
export function parseWallState(raw: unknown): WallState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const s = raw as Record<string, unknown>;
  const o = s.origin as Record<string, unknown> | null | undefined;
  if (typeof o !== 'object' || o === null || typeof s.signature !== 'string' || typeof s.changed !== 'boolean') return null;
  if (s.model !== undefined && typeof s.model !== 'string') return null;
  if (typeof o.regions !== 'string' || !Array.isArray(o.rigid) || !o.rigid.every((p) => Array.isArray(p) && p.every(isPoint)) || !isPoint(o.foot)) return null;
  if (!Array.isArray(o.anchors) || !o.anchors.every((a) => typeof a === 'object' && a !== null && typeof (a as { id?: unknown }).id === 'string' && isPoint((a as { head?: unknown }).head) && isPoint((a as { tip?: unknown }).tip))) return null;
  const seismic = o.seismic;
  if (seismic !== undefined && seismic !== null && !(typeof seismic === 'object' && isNum((seismic as { kh?: unknown }).kh) && isNum((seismic as { kv?: unknown }).kv))) return null;
  if (o.representation !== undefined && typeof o.representation !== 'string') return null;
  if (o.example !== undefined && o.example !== null && typeof o.example !== 'string') return null;
  return { origin: o as unknown as IdentifiedOrigin, signature: s.signature, ...(s.model === undefined ? {} : { model: s.model }), changed: s.changed };
}
