// Puente muro → talud (MB-E27, modelo A fase 3). Lógica pura, sin React ni WASM: del documento de un muro y de su informe al día arma
// el talud que revisa su estabilidad global con el motor de taludes, y la tabla de mapeo del diálogo «Revisar la estabilidad
// global» (qué se copia, qué se convierte, qué no se traslada y qué bloquea). Decisión del usuario: el muro es una región rígida
// (c′ = 5000 kPa, φ′ = 45°) que fija la geometría, y los anclajes son refuerzos que aportan las fuerzas; si la superficie crítica
// cruza el muro, el resultado se bloquea (`wallReview.ts`). Exploraciones: X5 §3 a §6 y X7a §5.3.
//
// Ejes: la cara expuesta del muro está en x = 0, el terreno retenido a la izquierda (x < 0) y la excavación a la derecha; la
// cota 0 es el fondo de la excavación. En el voladizo, x = 0 es la cara delantera del vástago: la puntera sigue a la derecha y el
// talón queda a la izquierda. No importa código del muro ni del editor (solo tipos): se carga con `import()` al pulsar.

import type { ModelDoc } from '../editor/types';
import type { Load, Material, Point, Reinforcement, Region } from '../engine/types';
import type { WallKind } from '../wall/types';
import { clean, count, es, RIGID_NAME, type BridgeRow } from './rows';

export { RIGID_NAME };

export const RIGID_COHESION = 5000;
export const RIGID_FRICTION = 45;
/** γ del hormigón si el documento no lo trae, kN/m³. */
export const DEFAULT_CONCRETE_GAMMA = 24;
/** Ancho de la franja que representa la tablestaca, m. */
export const SHEET_STRIP_WIDTH = 0.3;
/** Dovelas y malla de la búsqueda (la malla de X7a: 30 × 30 × 30; las dovelas, las del editor). */
export const SLICES = 50;
export const SEARCH_GRID = 30;
/** Tipos cuyo dominio incluye el empotramiento (MB-E32.7). */
export const EMBEDMENT_DOMAIN_KINDS: readonly WallKind[] = ['cantilever_sheet_pile'];
/** Separación de la entrada detrás de la cara trasera de una franja, y de la salida delante de la cara, m. */
export const ENTRY_MARGIN = 0.5;
export const EXIT_MARGIN = 0.1;
/** MB-E31.10: cómo se orienta el talud creado frente a la figura del muro (la del PDF del berlinés lo dibuja al revés). */
export const DIRECTION_TEXT = 'En el talud, el terreno retenido queda a la izquierda (x < 0).';
/**
 * MB-E32.12: lo que el modelo no hace con las pilas bajo el fondo y lo que eso no es (sin «conservador» ni «lado seguro», MB-E33.6). Es el mismo
 * texto de `PILES_TEXT` de `wallReview.ts`, copiado aquí para que este módulo (que se carga con `import()` desde el muro) no traiga la revisión;
 * una prueba (`wallToSlope.textos.test.ts`) falla si dejan de ser iguales.
 */
const PILES_UNMODELED =
  'Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.';
export const PILES_NOTE = `${PILES_UNMODELED} La franja rígida llega solo hasta el fondo y el suelo bajo él es continuo, así que la superficie puede pasar entre las pilas. En cuatro muros en arena, contar las pilas como pilotes pasivos (presión de Ito y Matsui) subió el FS menos de un 0,3 % con su eje en la cara de la franja y de un 3 a un 6,5 % con el eje en el centro (hasta un 9,8 % con la malla de búsqueda que crea el puente), y no hay un caso publicado que lo valide.`;
export const EARTH_THRUST_BLOCKED = 'El empuje sísmico no define un muro: no hay estabilidad global que revisar';
/**
 * MB3-D2: el muro continuo anclado 0.3 no pasa por este puente (0.9, franja rígida y talud 0.9): su estabilidad global se arma con `bridgeAnchoredWall` (`anchoredWall.ts`),
 * que lleva el muro como `sheet_pile` en el talud 0.10 y calcula el cortante requerido. No se deriva desde aquí a propósito: este módulo se carga con el diálogo del 0.9 y no
 * debe traer el puente nuevo hasta que MB3-E conecte la página de la 0.3 (precedente: `earth_thrust`, que también se rechaza con un mensaje y no se trata como tipo desconocido).
 */
export const ANCHORED_WALL_BLOCKED =
  'El muro continuo anclado 0.3 no se revisa con este puente: su estabilidad global se arma con bridgeAnchoredWall (talud 0.10, el muro como sheet_pile y el cortante requerido)';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const KINDS: readonly Exclude<WallKind, 'anchored_wall'>[] = ['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile'];

/** El valor de una ruta con puntos (`design.unbonded_length`), o `undefined`. */
function at(root: unknown, path: string): unknown {
  let node = root;
  for (const seg of path.split('.')) {
    if (!isRec(node)) return undefined;
    node = node[seg];
  }
  return node;
}
/** El valor numérico del supuesto `id` del informe (`assumptions[].id`), o `null`. */
function assumptionValue(report: unknown, id: string): number | null {
  const list = at(report, 'assumptions');
  if (!Array.isArray(list)) return null;
  const found = list.find((a) => isRec(a) && a.id === id);
  return isRec(found) && typeof found.value === 'number' && Number.isFinite(found.value) ? found.value : null;
}

/** Las causas de que el diseño del muro no sea factible (MB-E32.9): el motivo, y el campo del muro al que lleva «Ir al campo». */
const INFEASIBLE: Readonly<Record<string, { label: string; goTo: string }>> = {
  bond_exceeds_max: { label: 'el bulbo supera la longitud máxima', goTo: 'anchors.bond.max_length' },
  cover_below_min: { label: 'el recubrimiento queda bajo el mínimo', goTo: 'anchors.min_cover' },
  no_profile: { label: 'ningún perfil del catálogo resiste el momento', goTo: 'anchors.spacing' },
  spacing_below_3b: { label: 'el espaciamiento es menor que 3b (Broms)', goTo: 'anchors.spacing' },
};

const num = (root: unknown, path: string): number | null => {
  const v = at(root, path);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
function nums(root: unknown, path: string): number[] | null {
  const v = at(root, path);
  return Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null;
}

/** El polígono rígido, el pie y los anclajes del talud creado: lo que la revisión del resultado necesita (MB-E27.4). Solo en memoria. */
export interface WallOrigin {
  /** `JSON.stringify(regions)` del talud creado: si cambia, la revisión del muro ya no aplica. */
  regions: string;
  /** Polígonos de la región rígida (rectángulos, de izquierda a derecha y de abajo arriba). */
  rigid: Point[][];
  /** El pie del muro: la esquina delantera de su punto más bajo. */
  foot: Point;
  anchors: { id: string; head: Point; tip: Point }[];
  /** MB-E31.1: el caso sísmico que usó el puente (k_h elegido y k_v ya invertido al signo del talud); `null` si es estático. Lo escribe el puente; lo muestra «Revisión del muro». */
  seismic?: { kh: number; kv: number } | null;
  /** MB-E31.7: una línea que declara la representación del muro (p. ej. la de las pilas del berlinés bajo el fondo). Lo escribe el puente; el bloque la muestra tal cual. */
  representation?: string;
}

/** Lo que el editor necesita para arrancar desde un muro (`SlopeOpen` de `appKind.ts`): solo datos. */
export interface WallToSlopeSeed {
  kind: WallKind;
  model: ModelDoc;
  origin: WallOrigin;
  /** Título del muro de origen, para el título del talud y el aviso. */
  wallTitle: string;
}

export interface WallToSlopeResult {
  kind: WallKind | null;
  rows: BridgeRow[];
  /** Filas «Bloquea». */
  blockers: number;
  /** El talud y su origen, o `null` si algo bloquea. */
  seed: WallToSlopeSeed | null;
  /** El selector «k_h para la revisión»; `null` si el muro no tiene sismo (solo el voladizo lo tiene). */
  kh: KhChoice | null;
}

/** Lo que el diálogo elige antes de armar el talud. */
export interface WallToSlopeOptions {
  /** k_h para la revisión (MB-E31.1): 0 es el caso estático y `'vertical'` el sismo solo vertical (MB-E32.5). Sin él, el mayor con solución. */
  kh?: number | 'vertical';
}

/** Título del muro para el título del talud y el aviso: su título, o su id, o «sin título». */
export function wallTitleOf(doc: unknown): string {
  const t = at(doc, 'meta.title');
  if (typeof t === 'string' && t.trim() !== '') return t.trim();
  const id = at(doc, 'meta.id');
  return typeof id === 'string' && id.trim() !== '' ? id.trim() : 'sin título';
}

/** Los valores de k_h que el muro declara: una lista, o la grilla de un barrido (de `from` a `to` cada `step`). */
function khValues(kh: unknown): number[] {
  if (Array.isArray(kh)) return kh.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (isRec(kh) && typeof kh.from === 'number' && typeof kh.to === 'number' && typeof kh.step === 'number' && kh.step > 0) {
    const n = Math.min(1000, Math.round((kh.to - kh.from) / kh.step));
    return Array.from({ length: n + 1 }, (_, i) => clean(kh.from as number + i * (kh.step as number)));
  }
  return [];
}

/** Cómo dice la fila el k_h del muro: una lista de valores o un barrido con su paso. */
function khText(kh: unknown): string {
  if (Array.isArray(kh)) return `lista de ${count(kh.length, 'valor', 'valores')}`;
  if (isRec(kh) && typeof kh.from === 'number' && typeof kh.to === 'number') {
    return `barrido de ${es(kh.from, 3)} a ${es(kh.to, 3)}${typeof kh.step === 'number' ? ` (paso ${es(kh.step, 3)})` : ''}`;
  }
  return 'sin dato';
}

/** El caso sísmico de la revisión: estático (k_h = 0 y k_v = 0), solo vertical (k_h = 0 y k_v ≠ 0, MB-E32.5) o con un k_h > 0. */
export type KhMode = 'static' | 'vertical' | 'kh';

/** El k_h para la revisión (MB-E31.1): lo que ofrece el selector del diálogo y lo que se eligió. */
export interface KhChoice {
  /** Valores con solución en el informe del muro y menores que k_h,lím, de menor a mayor, sin el 0 (el estático siempre se ofrece). */
  options: number[];
  /** Valores del muro que no se ofrecen: sin solución, o con k_h ≥ k_h,lím. */
  excluded: number[];
  /** k_h,lím del informe, o `null`. */
  limit: number | null;
  /** El elegido: 0 es el caso estático o el solo vertical (ver `mode`). */
  selected: number;
  /** ¿Es el de omisión (el mayor con solución, o el solo vertical si es el único)? */
  isDefault: boolean;
  /** El caso elegido (MB-E32.5). */
  mode: KhMode;
  /** ¿Se ofrece «Solo vertical»? El muro tiene k_v ≠ 0 y su caso k_h = 0 tiene solución en el informe. */
  vertical: boolean;
  /** El k_v que lleva el talud en ese caso (con el signo del talud, ya invertido); 0 si no se ofrece. */
  verticalKv: number;
  /** El informe no trae filas sísmicas ni k_h,lím: no se ofrece ningún k_h > 0 y solo queda el estático (MB-E32.5). */
  unavailable: boolean;
}

/** Los valores de k_h del muro con y sin solución. Con filas del informe manda su `status`; sin ellas, k_h < k_h,lím y < 1; sin filas ni k_h,lím no hay ninguno (MB-E32.5). */
function khCandidates(kh: unknown, report: unknown): Pick<KhChoice, 'options' | 'excluded' | 'limit' | 'unavailable'> & { zeroSolved: boolean } {
  const limit = num(report, 'seismic.kh_limit');
  const rows = at(report, 'seismic.rows');
  const fromReport = Array.isArray(rows) ? rows.filter(isRec).map((r) => ({ kh: r.kh, solved: r.status === 'ok' })) : [];
  const unavailable = fromReport.length === 0 && limit === null;
  const all = fromReport.length > 0 ? fromReport : unavailable ? [] : khValues(kh).map((v) => ({ kh: v, solved: true }));
  const options: number[] = [];
  const excluded: number[] = [];
  let zeroSolved = false;
  for (const { kh: v, solved } of all) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    if (v === 0) {
      zeroSolved = zeroSolved || solved;
      continue;
    }
    if (v < 0) continue;
    const list = solved && v < 1 && (limit === null || v < limit) ? options : excluded;
    if (!list.includes(clean(v))) list.push(clean(v));
  }
  return { options: options.sort((a, b) => a - b), excluded: excluded.sort((a, b) => a - b), limit, unavailable, zeroSolved };
}

// ── Geometría ──────────────────────────────────────────────────────────────────────────────────────────────

/** Un rectángulo de la región rígida. `soil` dice qué suelo desplaza, para su γ (la franja); el hormigón usa `concrete`. */
interface Rect {
  id: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  material: 'rigid';
}

const rectPolygon = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/**
 * Regiones sin solapes a partir de los rectángulos rígidos y de las dos regiones de suelo: el modelo se divide en celdas por todas
 * las abscisas y ordenadas que importan, cada celda toma su material (rígido, suelo retenido sobre la cota 0 o suelo bajo el fondo) y
 * las celdas vecinas del mismo material se funden en rectángulos. El terreno es la coronación a la izquierda de la cara y la cota 0
 * a la derecha (la puntera, si sobresale, es de la región rígida).
 */
export function decompose(rects: readonly Rect[], xL: number, xR: number, yB: number, crest: number): { material: string; polygon: Point[] }[] {
  const xs = [...new Set([xL, xR, 0, ...rects.flatMap((r) => [r.x0, r.x1])].map(clean))].sort((a, b) => a - b);
  const ys = [...new Set([yB, 0, crest, ...rects.flatMap((r) => [r.y0, r.y1])].map(clean))].sort((a, b) => a - b);
  type Run = { i: number; y0: number; y1: number; key: string };
  const runs: Run[] = [];
  for (let i = 0; i + 1 < xs.length; i += 1) {
    const cx = (xs[i]! + xs[i + 1]!) / 2;
    let open: Run | null = null;
    for (let j = 0; j + 1 < ys.length; j += 1) {
      const cy = (ys[j]! + ys[j + 1]!) / 2;
      const inside = rects.find((r) => cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1);
      let key: string | null = null;
      if (inside) key = inside.id;
      else if (cy <= (cx < 0 ? crest : 0)) key = cy > 0 ? 'retained' : 'below';
      if (key !== null && open && open.key === key && open.y1 === ys[j]) {
        open.y1 = ys[j + 1]!;
      } else {
        open = key === null ? null : { i, y0: ys[j]!, y1: ys[j + 1]!, key };
        if (open) runs.push(open);
      }
    }
  }
  // Fusión horizontal: una celda con la misma ordenada y material que la de su izquierda extiende ese rectángulo.
  const out: { material: string; polygon: Point[]; i0: number; i1: number; y0: number; y1: number; key: string }[] = [];
  for (const run of runs) {
    const left = out.find((o) => o.i1 === run.i - 1 && o.y0 === run.y0 && o.y1 === run.y1 && o.key === run.key);
    if (left) left.i1 = run.i;
    else out.push({ material: '', polygon: [], i0: run.i, i1: run.i, y0: run.y0, y1: run.y1, key: run.key });
  }
  return out
    .map((o) => ({
      material: o.key === 'retained' || o.key === 'below' ? o.key : rects.find((r) => r.id === o.key)!.material,
      polygon: rectPolygon(xs[o.i0]!, o.y0, xs[o.i1 + 1]!, o.y1),
    }))
    .sort((a, b) => a.polygon[0]![0] - b.polygon[0]![0] || a.polygon[0]![1] - b.polygon[0]![1]);
}

// ── Mapeo ──────────────────────────────────────────────────────────────────────────────────────────────────

interface Soil {
  gamma: number;
  phi: number;
  c: number;
  gammaSat: number | null;
}

/** Lo que no se traslada, por tipo (MB-E27.2): una fila por cada comprobación del muro que el talud no repite. */
const NOT_TRANSLATED: Readonly<Record<WallKind, readonly string[]>> = {
  cantilever_retaining: ['Vuelco', 'Deslizamiento de la base', 'Capacidad de soporte', 'Interfaz muro–suelo (δ)'],
  soldier_pile_lagging: ['Momentos y perfil de la pila', 'Pretensado de los anclajes', 'Deflexión del muro', 'Interfaz muro–suelo'],
  cantilever_sheet_pile: ['Momento máximo y perfil de la tablestaca', 'Deflexión del muro', 'Interfaz muro–suelo'],
  earth_thrust: [],
  anchored_wall: [], // se bloquea antes (`ANCHORED_WALL_BLOCKED`): sin filas
};

const SOIL_PATHS: Readonly<Record<Exclude<WallKind, 'earth_thrust' | 'anchored_wall'>, { retained: string; below: string; belowLabel: string }>> = {
  soldier_pile_lagging: { retained: 'ground.retained', below: 'ground.below_subgrade', belowLabel: 'Estrato 2' },
  cantilever_retaining: { retained: 'ground.backfill', below: 'ground.foundation', belowLabel: 'Cimentación' },
  cantilever_sheet_pile: { retained: 'ground.soil', below: 'ground.soil', belowLabel: 'Suelo' },
};

const KIND_PHRASE: Readonly<Record<WallKind, string>> = {
  soldier_pile_lagging: 'El muro berlinés anclado',
  cantilever_retaining: 'El muro en voladizo',
  earth_thrust: 'El empuje sísmico',
  cantilever_sheet_pile: 'La tablestaca en voladizo',
  anchored_wall: 'El muro continuo anclado',
};

function soilOf(doc: unknown, path: string, withSat: boolean): Soil | null {
  const gamma = num(doc, `${path}.unit_weight`);
  const phi = num(doc, `${path}.friction_angle`);
  if (gamma === null || phi === null) return null;
  const gammaSat = withSat ? num(doc, `${path}.unit_weight_sat`) : null;
  return { gamma, phi, c: num(doc, `${path}.cohesion`) ?? 0, gammaSat };
}

const soilText = (s: Soil): string => `γ = ${es(s.gamma, 1)} kN/m³ · φ′ = ${es(s.phi, 1)}° · c′ = ${es(s.c, 1)} kPa${s.gammaSat !== null ? ` · γ_sat = ${es(s.gammaSat, 1)} kN/m³` : ''}`;

/**
 * Mapeo del documento `doc` del muro y de su informe `report` al talud que revisa la estabilidad global (MB-E27.2). Cada dato de la
 * tabla va con su estado; con al menos una fila «Bloquea» no se arma el talud (`seed` es `null`).
 */
export function wallToSlope(doc: unknown, report: unknown, options: WallToSlopeOptions = {}): WallToSlopeResult {
  const type = at(doc, 'wall.type');
  const kind = typeof type === 'string' && (KINDS as readonly string[]).includes(type) ? (type as Exclude<WallKind, 'anchored_wall'>) : null;
  const rows: BridgeRow[] = [];
  const add = (row: Omit<BridgeRow, 'note' | 'goTo'> & { note?: string; goTo?: string }): void => {
    rows.push({ ...row, note: row.note ?? null, goTo: row.goTo ?? null });
  };
  const block = (id: string, datum: string, wall: string, note: string, goTo?: string): void => {
    add({ id, datum, wall, slope: '', status: 'block', note, goTo });
  };
  let khChoice: KhChoice | null = null;
  const done = (seed: WallToSlopeSeed | null): WallToSlopeResult => {
    const blockers = rows.filter((r) => r.status === 'block').length;
    return { kind, rows, blockers, seed: blockers === 0 ? seed : null, kh: khChoice };
  };

  if (type === 'anchored_wall') {
    block('kind', 'Tipo de muro', 'muro continuo anclado (0.3)', ANCHORED_WALL_BLOCKED);
    return done(null);
  }
  if (kind === null) {
    block('kind', 'Tipo de muro', 'sin tipo', 'el documento no tiene un tipo de muro que la herramienta conozca', 'wall.type');
    return done(null);
  }
  if (kind === 'earth_thrust') {
    block('kind', 'Tipo de muro', KIND_PHRASE[kind], EARTH_THRUST_BLOCKED);
    return done(null);
  }
  const units = at(doc, 'units');
  if (units !== 'SI') block('units', 'Unidades', String(units ?? 'sin dato'), 'la revisión se arma en unidades SI');

  const paths = SOIL_PATHS[kind];
  const sheet = kind === 'cantilever_sheet_pile';
  const water = sheet ? at(doc, 'ground.water') : null;
  const waterDepth = isRec(water) && typeof water.depth === 'number' && Number.isFinite(water.depth) ? water.depth : null;
  const retained = soilOf(doc, paths.retained, waterDepth !== null);
  const below = soilOf(doc, paths.below, waterDepth !== null);
  if (!retained) block('retained', 'Suelo retenido', 'sin datos', `el documento no trae γ y φ′ de «${paths.retained}»`, paths.retained);
  if (!below) block('below', 'Suelo bajo el fondo', 'sin datos', `el documento no trae γ y φ′ de «${paths.below}»`, paths.below);
  if (waterDepth !== null && retained && retained.gammaSat === null) {
    block('gsat', 'γ_sat del suelo', 'sin dato', 'con agua, el suelo necesita γ_sat', `${paths.retained}.unit_weight_sat`);
  }

  // Geometría del muro y datos del informe ─────────────────────────────────────────────────────────────────
  const rects: Rect[] = [];
  let crest = 0;
  let back = 0; // distancia de la cara (x = 0) a lo más trasero del muro
  let front = 0; // x de lo más delantero del muro
  let foot: Point = [0, 0];
  let rigidGamma = DEFAULT_CONCRETE_GAMMA;
  let udlX2 = 0;
  let pileText = 'Pila de acero en cada espaciamiento';
  let representation = '';
  let entryMargin = ENTRY_MARGIN;
  let bodyRow: Omit<BridgeRow, 'note' | 'goTo'> & { note?: string } | null = null;
  let heightRow: Omit<BridgeRow, 'note' | 'goTo'> & { note?: string } | null = null;

  const missing = (id: string, datum: string, path: string): void => {
    block(id, datum, 'sin dato', `el informe no trae «${path}»`);
  };
  const FRAME = 'el fondo de la excavación es la cota 0 y la cara expuesta del muro, x = 0; el terreno retenido queda a la izquierda';

  if (kind === 'cantilever_retaining') {
    const t = num(doc, 'wall.stem.thickness');
    const h = num(doc, 'wall.stem.height');
    const e = num(doc, 'wall.base.thickness');
    const toe = num(doc, 'wall.base.toe');
    const heel = num(doc, 'wall.base.heel');
    const fc = num(doc, 'ground.front_cover') ?? 0;
    const concrete = num(doc, 'wall.unit_weight');
    rigidGamma = concrete ?? DEFAULT_CONCRETE_GAMMA;
    if (t === null || h === null || e === null || toe === null || heel === null) {
      block('geometry', 'Geometría del muro', 'incompleta', 'faltan el vástago o la losa (espesores, altura, puntera o talón)', 'wall.stem.height');
    } else {
      const yb = clean(-fc);
      const slabTop = clean(yb + e);
      crest = clean(slabTop + h);
      back = clean(t + heel);
      front = toe;
      udlX2 = -back;
      entryMargin = 0;
      representation = 'Representación: vástago, losa y llave como regiones rígidas; la superficie debe pasar bajo la losa.';
      rects.push({ id: 'slab', x0: -back, x1: toe, y0: yb, y1: slabTop, material: 'rigid' });
      rects.push({ id: 'stem', x0: -t, x1: 0, y0: slabTop, y1: crest, material: 'rigid' });
      foot = [toe, yb];
      const kd = num(doc, 'wall.key.depth');
      const kw = num(doc, 'wall.key.width');
      const ko = num(doc, 'wall.key.offset');
      let keyText = '';
      if (kd !== null && kw !== null && ko !== null) {
        const kx1 = clean(toe - ko);
        rects.push({ id: 'key', x0: clean(kx1 - kw), x1: kx1, y0: clean(yb - kd), y1: yb, material: 'rigid' });
        foot = [kx1, clean(yb - kd)];
        keyText = ` · llave ${es(kw)} × ${es(kd)} m`;
      }
      const H = clean(h + e);
      heightRow = {
        id: 'height',
        datum: 'Altura total H (vástago + losa) y recubrimiento delante de la puntera',
        wall: `H = ${es(H)} m · recubrimiento ${es(fc)} m`,
        slope: `Terreno retenido en y = ${es(crest)} m; terreno delantero en y = 0`,
        status: 'convert',
        note: `${FRAME}; la base de la losa queda a ${es(fc)} m bajo el fondo`,
      };
      bodyRow = {
        id: 'body',
        datum: 'Vástago, losa y llave',
        wall: `Vástago ${es(h)} × ${es(t)} m · losa ${es(e)} m (puntera ${es(toe)} m, talón ${es(heel)} m)${keyText}`,
        slope: `${rects.length} polígonos rígidos «${RIGID_NAME}», γ = ${es(rigidGamma, 1)} kN/m³`,
        status: 'convert',
        note: `región rígida de c′ = ${RIGID_COHESION} kPa y φ′ = ${RIGID_FRICTION}°: la superficie de falla no la cruza y debe pasar bajo la losa${concrete === null ? '; el documento no trae γ del hormigón y se toma 24 kN/m³' : ''}`,
      };
    }
  } else {
    // Berlinés y tablestaca: una franja rígida desde la coronación hasta el pie.
    const sheetPile = kind === 'cantilever_sheet_pile';
    const H = num(doc, sheetPile ? 'wall.retained_height' : 'wall.height');
    const w = sheetPile ? SHEET_STRIP_WIDTH : num(doc, 'wall.shaft_diameter');
    const embedPath = sheetPile ? 'sheet_pile.embedment_adopted' : 'design.embedment_adopted';
    const D = num(report, embedPath);
    if (H === null || w === null) {
      block('geometry', 'Geometría del muro', 'incompleta', sheetPile ? 'falta la altura retenida' : 'faltan la altura o el diámetro de la pila', sheetPile ? 'wall.retained_height' : 'wall.height');
    }
    if (D === null) missing('embedment', 'Empotramiento adoptado', embedPath);
    if (H !== null && w !== null && D !== null) {
      crest = H;
      back = w;
      udlX2 = -w;
      foot = [0, clean(-D)];
      rigidGamma = retained?.gamma ?? DEFAULT_CONCRETE_GAMMA;
      // MB-E31.7: la tablestaca es una pantalla continua hasta el pie; en el berlinés la franja llega solo hasta el fondo y la pila bajo él es suelo.
      rects.push({ id: 'strip', x0: -w, x1: 0, y0: sheetPile ? clean(-D) : 0, y1: crest, material: 'rigid' });
      pileText = `Pilas de acero Ø ${es(w)} m cada ${es(num(report, 'design.spacing') ?? 0)} m · empotramiento D = ${es(D)} m`;
      representation = sheetPile
        ? `Representación: la tablestaca es una franja rígida continua de ${es(w)} m desde la coronación hasta el pie.`
        : `Representación: franja rígida solo desde la coronación hasta el fondo; la superficie puede pasar entre las pilas. ${PILES_UNMODELED}`;
      heightRow = {
        id: 'height',
        datum: sheetPile ? 'Altura retenida H' : 'Altura de la excavación H',
        wall: `H = ${es(H)} m`,
        slope: `Terreno retenido en y = ${es(crest)} m; fondo de la excavación en y = 0`,
        status: 'convert',
        note: FRAME,
      };
      bodyRow = {
        id: 'body',
        datum: sheetPile ? 'Tablestaca' : 'Pilas y entablado',
        wall: sheetPile ? `Empotramiento adoptado D = ${es(D)} m` : `Ø ${es(w)} m · empotramiento adoptado D = ${es(D)} m`,
        slope: `Franja rígida «${RIGID_NAME}» de ${es(w)} m, de y = ${es(sheetPile ? -D : 0)} a y = ${es(crest)} m`,
        status: 'convert',
        note: `región rígida de c′ = ${RIGID_COHESION} kPa y φ′ = ${RIGID_FRICTION}° con el γ del suelo retenido${sheetPile ? '; el ancho de 0,3 m es el de la franja que representa la tablestaca, continua hasta el pie' : `; llega solo hasta el fondo. ${PILES_UNMODELED}`}`,
      };
    }
  }

  // Anclajes del berlinés ──────────────────────────────────────────────────────────────────────────────────
  const reinforcements: Reinforcement[] = [];
  const anchors: WallOrigin['anchors'] = [];
  const anchorRows: BridgeRow[] = [];
  let reach = 0;
  if (kind === 'soldier_pile_lagging' && rects.length > 0) {
    const doc_rows = at(doc, 'anchors.rows');
    const depths = Array.isArray(doc_rows) ? doc_rows.map((r) => (isRec(r) && typeof r.depth === 'number' ? r.depth : NaN)) : [];
    const free = nums(report, 'design.unbonded_length');
    const bulb = nums(report, 'design.bond_length');
    const load = nums(report, 'design.design_load');
    const incl = num(doc, 'anchors.inclination');
    const spacing = num(doc, 'anchors.spacing');
    // MB-E32.8: con la tabla 6 de FHWA (`ultimate_transfer` es un objeto) la transferencia última sale del supuesto `bond_transfer` del informe.
    const ultRaw = at(doc, 'anchors.bond.ultimate_transfer');
    const table6 = isRec(ultRaw);
    const ult = table6 ? assumptionValue(report, 'bond_transfer') : num(doc, 'anchors.bond.ultimate_transfer');
    const fs = num(doc, 'anchors.bond.factor_of_safety');
    const maxBulb = num(doc, 'anchors.bond.max_length');
    let ok = true;
    const need = (value: unknown, path: string, fromReport: boolean): void => {
      if (value !== null && value !== undefined) return;
      ok = false;
      if (fromReport) missing(`anchor-${path}`, 'Anclajes', path);
      else block(`anchor-${path}`, 'Anclajes', 'sin dato', `el documento no trae «${path}»`, path);
    };
    need(free, 'design.unbonded_length', true);
    need(bulb, 'design.bond_length', true);
    need(load, 'design.design_load', true);
    need(incl, 'anchors.inclination', false);
    need(spacing, 'anchors.spacing', false);
    if (table6) need(ult, 'assumptions.bond_transfer', true);
    else need(ult, 'anchors.bond.ultimate_transfer', false);
    need(fs, 'anchors.bond.factor_of_safety', false);
    if (ok && free && bulb && load && incl !== null && spacing !== null && ult !== null && fs !== null) {
      if (depths.length === 0 || depths.some((d) => !Number.isFinite(d)) || free.length !== depths.length || bulb.length !== depths.length || load.length !== depths.length) {
        block('anchor-rows', 'Anclajes', `${depths.length} filas`, `el informe no trae un largo libre, un bulbo y una carga de diseño por fila («design.unbonded_length», «design.bond_length» y «design.design_load»)`);
      } else {
        const th = (incl * Math.PI) / 180;
        const strength = clean(ult / fs);
        depths.forEach((depth, i) => {
          const L = free[i]! + bulb[i]!;
          const head: Point = [0, clean(crest - depth)];
          const tip: Point = [clean(-L * Math.cos(th)), clean(head[1] - L * Math.sin(th))];
          const length = Math.hypot(tip[0] - head[0], tip[1] - head[1]);
          reach = Math.max(reach, -tip[0]);
          const id = `A${i + 1}`;
          reinforcements.push({
            type: 'anchor',
            id,
            application: 'active',
            x1: head[0],
            y1: head[1],
            x2: tip[0],
            y2: tip[1],
            tensile_capacity: clean(load[i]!),
            end1_capacity: clean(load[i]!),
            spacing,
            direction: 'axial',
            pullout: { model: 'bond', strength, bonded_length: clean(Math.min(bulb[i]!, length)) },
          });
          anchors.push({ id, head, tip });
          // MB-E31.8: un bulbo que pasa el máximo del propio documento es un muro que no es factible: no se revisa.
          if (maxBulb !== null && bulb[i]! > maxBulb + 1e-9) {
            anchorRows.push({
              id: `anchor-${id}-limit`,
              datum: `Anclaje ${id}: bulbo frente al máximo del documento`,
              wall: `Bulbo ${es(bulb[i]!)} m · máximo ${es(maxBulb)} m`,
              slope: '',
              status: 'block',
              note: 'el bulbo del informe pasa el máximo del documento: el muro no es factible y sus anclajes no se revisan; corríjalo en el muro',
              goTo: 'anchors.bond.max_length',
            });
          }
          anchorRows.push({
            id: `anchor-${id}`,
            datum: `Anclaje ${id} (fila a ${es(depth)} m de la coronación)`,
            wall: `Carga de diseño ${es(load[i]!, 1)} kN · largo libre ${es(free[i]!)} m · bulbo ${es(bulb[i]!)} m · ${es(incl, 1)}° · s = ${es(spacing)} m`,
            slope: `Anclaje activo de ${es(load[i]!, 1)} kN con la cabeza en la cara a y = ${es(head[1])} m; el bulbo resiste ${es(strength, 1)} kN/m`,
            status: 'convert',
            note: `largos y carga de diseño del informe; el arrancamiento del bulbo es la transferencia última${table6 ? ' (tabla 6 de FHWA, del informe del muro)' : ''} entre el factor de seguridad (${es(ult, 1)} / ${es(fs, 1)} kN/m)`,
            goTo: null,
          });
        });
      }
    }
  }

  // MB-E32.9: un diseño que el propio muro marca no factible no se revisa, aunque el menú ya deshabilite el ítem: una fila por causa.
  if (kind === 'soldier_pile_lagging' && at(report, 'design.feasible') === false) {
    const reasons = at(report, 'design.reasons');
    const list = Array.isArray(reasons) ? reasons.filter((r): r is string => typeof r === 'string') : [];
    // `bond_exceeds_max` ya tiene una fila por anclaje con su bulbo y el máximo.
    const covered = anchorRows.some((r) => r.status === 'block');
    const note = 'el muro no es factible: no se revisa su estabilidad global; corríjalo en el muro';
    for (const reason of list) {
      if (reason === 'bond_exceeds_max' && covered) continue;
      const info = INFEASIBLE[reason];
      block(`design-${reason}`, 'Diseño del muro', info?.label ?? reason, note, info?.goTo);
    }
    if (list.length === 0) block('design-infeasible', 'Diseño del muro', 'no factible', note);
  }

  // Sobrecarga, agua y sismo ───────────────────────────────────────────────────────────────────────────────
  const surchargeQ = kind === 'cantilever_sheet_pile' ? 0 : (num(doc, 'ground.surcharge') ?? 0);
  const seismic = kind === 'cantilever_retaining' ? at(doc, 'seismic') : undefined;
  const kv = seismic === undefined ? 0 : (num(seismic, 'kv') ?? 0);
  const cand = seismic === undefined ? null : khCandidates(at(seismic, 'kh'), report);
  const hasSeismic = cand !== null && (cand.options.length + cand.excluded.length > 0 || kv !== 0 || khValues(at(seismic, 'kh')).some((v) => v > 0));
  if (cand !== null && hasSeismic) {
    // MB-E32.5: «Solo vertical» (k_h = 0, k_v ≠ 0) se ofrece además del estático si el caso k_h = 0 del muro tiene solución.
    const vertical = kv !== 0 && cand.zeroSolved;
    const top = cand.options.length > 0 ? cand.options[cand.options.length - 1]! : 0;
    const defaultMode: KhMode = cand.options.length > 0 ? 'kh' : vertical ? 'vertical' : 'static';
    let mode: KhMode = defaultMode;
    let selected = top;
    if (options.kh === 'vertical') {
      if (vertical) mode = 'vertical';
      selected = vertical ? 0 : top;
    } else if (options.kh !== undefined) {
      const want = options.kh;
      const chosen = [0, ...cand.options].find((v) => Math.abs(v - want) < 1e-9);
      if (chosen !== undefined) {
        selected = chosen;
        mode = chosen === 0 ? 'static' : 'kh';
      }
    }
    if (mode === 'vertical') selected = 0;
    khChoice = { ...cand, selected, mode, vertical, verticalKv: vertical ? clean(-kv) : 0, isDefault: mode === defaultMode && selected === (defaultMode === 'kh' ? top : 0) };
  }
  const khSel = khChoice?.selected ?? 0;
  const khMode: KhMode = khChoice?.mode ?? 'static';

  // Extensión del modelo (MB-E27.2) ─────────────────────────────────────────────────────────────────────────
  const hasBody = rects.length > 0;
  if (hasBody && crest <= 0) block('height', 'Altura retenida', es(crest), 'el terreno retenido no queda sobre el fondo de la excavación');
  const ready = hasBody && crest > 0;
  // MB-E32.7: el dominio incluye el empotramiento D = |y_punta − y_fondo|: la crítica de una tablestaca profunda pasa bajo la punta (R-3-02).
  // Solo la tablestaca: el contrato lo extiende al berlinés, pero con D el FHWA ej. 1 pasa de 1,563 a 1,5975 (Bishop) y las cifras de S1 (que conservan
  // 1,563) dejan de calzar; la revisión solo mostró el defecto en tablestacas. Decisión del coordinador: agregar `'soldier_pile_lagging'` aquí.
  const embeds = EMBEDMENT_DOMAIN_KINDS.includes(kind);
  const depth = embeds ? Math.abs(foot[1]) : 0;
  const xL = clean(-Math.max(3 * (crest + depth), reach + 5, back + 3 * crest));
  const xR = clean(Math.max(2 * (crest + depth), 10, front + 2));
  const yB = clean(foot[1] - Math.max(crest, 5));
  const entry: [number, number] = [xL, clean(-back - entryMargin)];
  const exit: [number, number] = [clean(front + EXIT_MARGIN), xR];
  // MB-E31.1: el caso estático no lleva sismo; con sismo, k_v va invertido al signo del talud.
  // MB-E32.5: el sismo solo vertical lleva k_h = 0 y k_v.
  const seismicOut = khMode === 'static' ? null : { kh: khSel, kv: kv === 0 ? 0 : clean(-kv) };
  const title = wallTitleOf(doc);

  let seed: WallToSlopeSeed | null = null;
  if (ready && retained && below && !rows.some((r) => r.status === 'block')) {
    const materials: Material[] = [];
    const withSat = waterDepth !== null;
    const soilMaterial = (id: string, name: string, s: Soil): Material => ({
      id,
      name,
      model: 'mohr_coulomb',
      unit_weight: s.gamma,
      ...(withSat && s.gammaSat !== null ? { unit_weight_sat: s.gammaSat } : {}),
      cohesion: s.c,
      friction_angle: s.phi,
    });
    const rigidMaterial = (id: string, name: string, gamma: number, gammaSat: number | null): Material => ({
      id,
      name,
      model: 'mohr_coulomb',
      unit_weight: gamma,
      ...(withSat && gammaSat !== null ? { unit_weight_sat: gammaSat } : {}),
      cohesion: RIGID_COHESION,
      friction_angle: RIGID_FRICTION,
      // MB-E35.4: el rol explícito del muro (formato 0.9). La revisión, el editor y la protección lo reconocen por él, no por las cifras ni por el id.
      role: 'rigid_wall',
    });
    materials.push(soilMaterial('suelo-retenido', 'Suelo retenido', retained), soilMaterial('suelo-bajo-fondo', 'Suelo bajo el fondo', below));
    materials.push(rigidMaterial('muro-rigido', RIGID_NAME, rigidGamma, retained.gammaSat));
    const materialId: Record<string, string> = { retained: 'suelo-retenido', below: 'suelo-bajo-fondo', rigid: 'muro-rigido' };
    const regions: Region[] = decompose(rects, xL, xR, yB, crest).map((r) => ({ material: materialId[r.material]!, polygon: r.polygon }));
    const loads: Load[] = surchargeQ > 0 ? [{ type: 'udl', id: 'sobrecarga', x1: xL, x2: clean(udlX2), q: surchargeQ }] : [];
    let piezometric: Point[] | null = null;
    if (waterDepth !== null) {
      const yw = clean(crest - waterDepth);
      piezometric = [[xL, yw], [xR, yw]]; // MB-E31.8: el mismo nivel a ambos lados, como en el muro (delante queda agua embalsada sobre el fondo)
    }
    const gw = isRec(water) && typeof water.unit_weight === 'number' ? water.unit_weight : 9.81;
    const model: ModelDoc = {
      format: 'opengeoslide',
      version: '0.9', // MB-E35.4: la mínima que exige el rol del material rígido (con o sin anclajes)
      meta: {
        id: 'estabilidad-global',
        title: `Estabilidad global de «${title}»`,
        notes: `Talud creado desde ${KIND_PHRASE[kind].toLowerCase()} «${title}» para revisar su estabilidad global con el motor de taludes, sin cambiar el muro. El muro es una región rígida (c′ = ${RIGID_COHESION} kPa, φ′ = ${RIGID_FRICTION}°) que fija la geometría${reinforcements.length > 0 ? ' y los anclajes son refuerzos activos con la carga de diseño del informe' : ''}. No reemplaza el diseño estructural del muro ni la capacidad de soporte.`,
      },
      units: 'SI',
      materials,
      regions,
      water: piezometric ? { unit_weight: gw, piezometric_line: piezometric } : null,
      loads,
      ...(reinforcements.length > 0 ? { reinforcements } : {}),
      slope: { direction: 'left_to_right' },
      analysis: {
        methods: ['bishop', 'spencer', 'morgenstern_price'],
        slices: SLICES,
        tolerance: 1e-5,
        max_iterations: 500,
        min_m_alpha: 0.2,
        search: {
          type: 'circular_entry_exit',
          entry,
          exit,
          n_entry: SEARCH_GRID,
          n_exit: SEARCH_GRID,
          n_radius: SEARCH_GRID,
          max_radius_factor: 5,
          min_width: null,
          refine: true,
        },
        ...(seismicOut ? { seismic: seismicOut } : {}),
      },
    };
    seed = {
      kind,
      model,
      wallTitle: title,
      origin: {
        regions: JSON.stringify(regions),
        rigid: rects.map((r) => rectPolygon(r.x0, r.y0, r.x1, r.y1)),
        foot,
        anchors,
        representation: `${representation} ${DIRECTION_TEXT}`,
        ...(kind === 'cantilever_retaining' ? { seismic: seismicOut } : {}),
      },
    };
  }

  // Tabla ────────────────────────────────────────────────────────────────────────────────────────────────────
  if (heightRow) add(heightRow);
  if (bodyRow) add(bodyRow);
  if (retained) add({ id: 'retained', datum: 'Suelo retenido', wall: soilText(retained), slope: `Material «Suelo retenido» sobre la cota 0, con esos valores`, status: 'copy' });
  if (below) {
    add({
      id: 'below',
      datum: sheet ? 'Suelo bajo el fondo (el mismo suelo)' : 'Suelo bajo el fondo',
      wall: soilText(below),
      slope: `Material «Suelo bajo el fondo» bajo la cota 0, con esos valores`,
      status: 'copy',
    });
  }
  for (const row of anchorRows) rows.push(row);
  if (kind === 'soldier_pile_lagging') {
    add({ id: 'piles', datum: 'Pilas del berlinés bajo el fondo', wall: pileText, slope: 'Suelo bajo el fondo: las pilas no se cuentan', status: 'skip', note: PILES_NOTE });
  }
  if (surchargeQ > 0) {
    add({
      id: 'surcharge',
      datum: 'Sobrecarga q',
      wall: `q = ${es(surchargeQ, 1)} kPa`,
      slope: `Carga uniforme de ${es(surchargeQ, 1)} kPa desde x = ${es(xL)} m hasta x = ${es(udlX2)} m`,
      status: 'convert',
      note: kind === 'cantilever_retaining' ? 'hasta la cara trasera del muro, que en el voladizo es el talón: el muro no cuenta la sobrecarga sobre el talón como peso' : 'desde el extremo izquierdo del modelo hasta la cara trasera del muro',
    });
  }
  if (waterDepth !== null) {
    add({
      id: 'water',
      datum: 'Nivel freático',
      wall: `Agua · profundidad = ${es(waterDepth)} m`,
      slope: `Línea piezométrica horizontal en y = ${es(clean(crest - waterDepth))} m a ambos lados del muro`,
      status: 'convert',
      note: `la hipótesis del muro: el mismo nivel a ambos lados, sin diferencia de presión de agua sobre la tablestaca${crest - waterDepth > 0 ? '; delante queda agua embalsada hasta esa cota sobre el fondo' : ''}`,
    });
  } else if (sheet || kind === 'soldier_pile_lagging' || kind === 'cantilever_retaining') {
    add({ id: 'water', datum: 'Nivel freático', wall: 'Sin agua', slope: 'Sin línea piezométrica', status: 'copy' });
  }
  if (kind === 'cantilever_retaining') {
    if (khChoice === null) {
      add({ id: 'seismic', datum: 'Sismo', wall: 'Sin sismo en el muro', slope: 'Talud estático', status: 'copy' });
    } else {
      const { options: offered, excluded, limit, selected, isDefault, mode, unavailable, vertical } = khChoice;
      const lim = limit === null ? '' : ` (k_h,lím = ${es(limit, 3)})`;
      const named = excluded.length === 0 ? '' : `; no se ofrece${excluded.length === 1 ? '' : 'n'} k_h = ${excluded.map((v) => es(v, 3)).join(', ')}: sin solución en el muro${lim}`;
      let why: string;
      if (mode === 'vertical') {
        why = isDefault ? 'el caso del muro: k_h = 0 con solo la componente vertical; puede elegir el caso estático en el selector de k_h' : 'el caso solo vertical que eligió en el selector de k_h';
      } else if (unavailable) {
        why = 'el informe del muro no trae filas sísmicas ni k_h,lím: solo se ofrece el caso estático, la revisión va sin sismo';
      } else if (mode === 'static') {
        why = offered.length === 0 && isDefault ? `ningún valor del muro tiene solución${lim}, así que la revisión es estática` : 'el caso estático que eligió en el selector de k_h: la revisión va sin sismo';
      } else if (isDefault && offered.length > 1) {
        why = 'el mayor con solución, que es el conservador; puede elegir otro en el selector de k_h';
      } else if (isDefault) {
        why = 'el único valor del muro con solución';
      } else {
        why = 'el valor que eligió en el selector de k_h';
      }
      // MB-E32.5: un k_v que el caso elegido no aplica se nombra, no se pierde.
      const dropped = mode === 'static' && kv !== 0 ? `; no se aplica k_v = ${es(kv, 3)} del muro${vertical ? ' (elija «Solo vertical» para incluirlo)' : ''}` : '';
      add({
        id: 'kh',
        datum: 'k_h',
        wall: khText(at(seismic, 'kh')),
        slope: mode === 'vertical' ? `Solo vertical (k_h = 0, k_v = ${es(seismicOut!.kv, 3)})` : selected === 0 ? 'Estático (k_h = 0)' : `k_h = ${es(selected, 3)}`,
        status: 'convert',
        note: `${why}${named}${selected > 0 ? '; la fuerza actúa hacia la excavación, en el sentido del deslizamiento' : ''}${dropped}`,
      });
      if (kv !== 0 && seismicOut) {
        add({
          id: 'kv',
          datum: 'k_v',
          wall: es(kv, 3),
          slope: es(seismicOut.kv, 3),
          status: 'convert',
          note: 'muro: ↑ positivo hacia arriba → talud: ↓ positivo hacia abajo; k_v del talud = −k_v del muro',
        });
      }
    }
  }
  if (ready) {
    add({
      id: 'extent',
      datum: 'Extensión del modelo',
      wall: '',
      slope: `x de ${es(xL)} a ${es(xR)} m · y de ${es(yB)} a ${es(crest)} m`,
      status: 'convert',
      // MB-E33.6: la fórmula con D solo donde el dominio la usa (la tablestaca); en el berlinés y el voladizo el dominio es 3H y 2H.
      note: `del lado retenido, hasta el mayor de ${embeds ? '3(H + D)' : '3H'}, el alcance del anclaje más largo + 5 m y el talón + 3 H; del lado de la excavación, hasta el mayor de ${embeds ? '2(H + D)' : '2H'} y 10 m; hacia abajo, hasta el pie − el mayor de H y 5 m${embeds ? '; D es el empotramiento bajo el fondo' : ''}`,
    });
    add({
      id: 'search',
      datum: 'Búsqueda de la superficie crítica',
      wall: '',
      slope: `Circular con entrada en x de ${es(entry[0])} a ${es(entry[1])} m y salida de ${es(exit[0])} a ${es(exit[1])} m · Bishop, Spencer y Morgenstern-Price · ${SLICES} dovelas`,
      status: 'convert',
      note: 'la entrada en la coronación detrás del muro y la salida en el fondo delante de él evitan los arcos someros que el motor encuentra sin restricción',
    });
  }
  for (const name of NOT_TRANSLATED[kind]) {
    add({
      id: `skip-${name.toLowerCase().replace(/[^a-záéíóúñ]+/g, '-')}`,
      datum: name,
      wall: '',
      slope: '',
      status: 'skip',
      note: 'la revisión mide el equilibrio global del conjunto; esa comprobación sigue en el diseño del muro',
    });
  }

  return done(seed);
}
