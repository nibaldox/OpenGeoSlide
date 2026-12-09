// Puente talud → muro (MB-E24, modelo A fase 3). Lógica pura, sin React ni WASM: de un modelo de talud (`ModelDoc`) y un tipo de
// muro saca la tabla de mapeo del diálogo «Diseñar un muro desde este talud» (qué se copia, qué se convierte, qué no se traslada
// y qué bloquea) y, si nada bloquea, los datos que van al documento de muro nuevo. Los nombres de los campos del muro son los de
// `schema/ogw-0.2.schema.json`. No importa nada del código del muro: el editor (talud) no debe descargarlo (carga diferida,
// MB-E20.4); el documento lo arma `wall/start.ts` con el esqueleto del tipo y estos datos.

import { groundPieces } from '../editor/state/polylineGround';
import { isImperialUnits } from '../editor/state/units';
import type { Material, Point, Region } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import type { WallKind } from '../wall/types';
import { clean, count, es, type BridgeRow } from './rows';
import { isRigidMaterial, RIGID_NAME } from './rigidMaterial';

export { STATUS_LABELS, type BridgeRow, type BridgeStatus } from './rows';

/** Tolerancia de «horizontal» y de coincidencia de cotas, en m (MB-E24.3). */
export const TERRAIN_TOLERANCE = 0.01;
/** Un estrato cuenta en una zona si su área de intersección con ella pasa de esta fracción de H² (MB-E32.6). */
const AREA_FRACTION = 1e-6;

/** MB-E33.2: lo que el aviso del muro creado nombra cuando se copió la resistencia residual o se dejó la residual sin usar. */
export const PEAK_NAMED = 'la resistencia de pico (se copió la residual)';
export const RESIDUAL_UNUSED_NAMED = 'la resistencia residual (el análisis usa la de pico)';
/** Campos de `materials[]` que el mapeo trata uno por uno; cualquier otro con valor se nombra (MB-E33.2). */
const HANDLED_MATERIAL_FIELDS: ReadonlySet<string> = new Set(['id', 'name', 'model', 'unit_weight', 'unit_weight_sat', 'cohesion', 'friction_angle', 'ru', 'anisotropy', 'joints', 'residual']);

/** Un dato que va al documento de muro: ruta con puntos (`ground.soil.unit_weight`) y valor. */
export interface BridgePatch {
  path: string;
  value: unknown;
  /** ¿Cuenta como dato copiado en el aviso del muro? (no cuentan los valores por omisión ni el k_v convertido). */
  counted: boolean;
}

export interface BridgeResult {
  kind: WallKind;
  rows: BridgeRow[];
  /** Filas «Bloquea». */
  blockers: number;
  /** Datos para el documento de muro (vacío si hay bloqueos). */
  patches: BridgePatch[];
  /** Datos copiados al documento (los de `patches` con `counted`). */
  copied: number;
  /** ¿Se invirtió k_v? (solo si hay sismo en el tipo y k_v ≠ 0). */
  kvConverted: boolean;
  /** Altura retenida H (m), o `null` si el terreno no la da. */
  height: number | null;
  /** Lo del talud que el muro no recibe (MB-E31.9): el aviso del muro creado lo nombra. Vacío si hay bloqueos. */
  notCarried: string[];
}

export interface SlopeToWallOptions {
  /** El talud trae el origen de un muro (MB-E31.9): bloquea igual que un material rígido. */
  fromWall?: boolean;
}

/** MB-E31.9: el talud se creó desde un muro. */
export const FROM_WALL_TEXT = 'Este talud se creó desde un muro: abra el muro original en lugar de crear otro.';

/** Lo que el muro necesita para arrancar desde un talud (`WallInitial` de `wall/start.ts`): solo datos. */
export interface BridgeSeed {
  kind: WallKind;
  patches: readonly { path: string; value: unknown }[];
  /** Título del talud de origen, para el título del muro y el aviso. */
  slopeTitle: string;
  copied: number;
  kvConverted: boolean;
  /** Lo que el muro no recibió (MB-E31.9), para el aviso: «No se trasladaron: sismo y carga parcial.». */
  notCarried?: readonly string[];
}

// ── Qué admite cada tipo (del esquema `ogw-0.2`) ───────────────────────────────────────────────────────────

interface SoilTarget {
  /** Ruta del suelo en el documento de muro. */
  path: string;
  /** Rótulo de la subsección en la tabla. */
  label: string;
  /** El esquema fija c′ = 0 (`suelo.cohesion` es `const 0`). */
  cohesionZero: boolean;
  /** Tiene γ_sat (solo el suelo de la tablestaca). */
  gammaSat: boolean;
}

interface KindSpec {
  heightPath: string | null;
  heightLabel: string;
  retained: SoilTarget;
  below: SoilTarget | null;
  surchargePath: string | null;
  /** Ruta del nivel freático, o `null` si el tipo no admite agua. */
  waterPath: string | null;
  seismicPath: string | null;
  /** Nombre del tipo en una frase: «el muro en voladizo». */
  phrase: string;
}

/** El muro continuo anclado 0.3 no tiene puente talud → muro (MB3-E9 E-2): `slopeToWall` lo bloquea antes de leer su tabla. */
export const NO_SLOPE_TO_ANCHORED = 'El muro continuo anclado (0.3) no se crea desde un talud: use «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado»';

const KIND_SPECS: Readonly<Record<WallKind, KindSpec>> = {
  soldier_pile_lagging: {
    heightPath: 'wall.height',
    heightLabel: 'Altura de la excavación H',
    retained: { path: 'ground.retained', label: 'Estrato 1', cohesionZero: true, gammaSat: false },
    below: { path: 'ground.below_subgrade', label: 'Estrato 2', cohesionZero: true, gammaSat: false },
    surchargePath: 'ground.surcharge',
    waterPath: null,
    seismicPath: null,
    phrase: 'el muro berlinés anclado',
  },
  cantilever_retaining: {
    heightPath: null,
    heightLabel: 'Altura total H (vástago + base)',
    retained: { path: 'ground.backfill', label: 'Relleno', cohesionZero: true, gammaSat: false },
    below: { path: 'ground.foundation', label: 'Cimentación', cohesionZero: false, gammaSat: false },
    surchargePath: 'ground.surcharge',
    waterPath: null,
    seismicPath: 'seismic',
    phrase: 'el muro en voladizo',
  },
  earth_thrust: {
    heightPath: 'wall.height',
    heightLabel: 'Altura del muro H',
    retained: { path: 'ground.backfill', label: 'Relleno', cohesionZero: true, gammaSat: false },
    below: null,
    surchargePath: null,
    waterPath: null,
    seismicPath: 'seismic',
    phrase: 'el empuje sísmico',
  },
  // Solo describe dónde están los datos en el documento 0.3: `slopeToWall` bloquea este tipo antes de leerlos (`NO_SLOPE_TO_ANCHORED`).
  anchored_wall: {
    heightPath: 'wall.height',
    heightLabel: 'Altura de la excavación H',
    retained: { path: 'ground.strata', label: 'Estratos', cohesionZero: true, gammaSat: true },
    below: null,
    surchargePath: 'ground.surcharge',
    waterPath: 'ground.water',
    seismicPath: null,
    phrase: 'el muro continuo anclado',
  },
  cantilever_sheet_pile: {
    heightPath: 'wall.retained_height',
    heightLabel: 'Altura retenida H',
    retained: { path: 'ground.soil', label: 'Suelo', cohesionZero: true, gammaSat: true },
    below: null,
    surchargePath: null,
    waterPath: 'ground.water',
    seismicPath: null,
    phrase: 'la tablestaca en voladizo',
  },
};

// ── Formato ────────────────────────────────────────────────────────────────────────────────────────────────

// ── Terreno ────────────────────────────────────────────────────────────────────────────────────────────────

export type Terrain =
  | {
      ok: true;
      /** Lado de la meseta alta: el muro retiene hacia ese lado. */
      highSide: 'left' | 'right';
      /** +1 si lo retenido está a la derecha de la cara, −1 si a la izquierda. */
      dir: 1 | -1;
      yHigh: number;
      yLow: number;
      /** H = meseta alta − meseta baja, m. */
      height: number;
      /** x del borde de la meseta alta junto a la cara (la coronación). */
      xCrest: number;
      /** x del borde de la meseta baja junto a la cara (el pie). */
      xToe: number;
      /** x del extremo lejano de la meseta alta. */
      xFar: number;
    }
  | { ok: false; reason: string };

const NO_TERRAIN = 'el muro exige terreno horizontal a cada lado';

/**
 * El terreno del talud (el borde superior de las regiones, `groundPieces`) tiene que ser dos mesetas horizontales unidas por la
 * cara del talud, con una tolerancia de 0,01 m (MB-E24.3). La cara puede ser vertical, inclinada o de varios tramos, pero
 * monótona.
 */
export function analyzeTerrain(regions: readonly Region[]): Terrain {
  const fail = (reason = NO_TERRAIN): Terrain => ({ ok: false, reason });
  if (regions.length === 0) return fail('el talud no tiene regiones');
  const pts: Point[] = [];
  for (const g of groundPieces(regions)) {
    for (const p of [[g.x0, g.y0], [g.x1, g.y1]] as Point[]) {
      const last = pts[pts.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
    }
  }
  if (pts.length < 2) return fail();
  // Tramos en corridas de «horizontal» / «no horizontal».
  const runs: { flat: boolean; from: number; to: number }[] = [];
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const flat = Math.abs(pts[i + 1]![1] - pts[i]![1]) <= TERRAIN_TOLERANCE;
    const last = runs[runs.length - 1];
    if (last && last.flat === flat) last.to = i + 1;
    else runs.push({ flat, from: i, to: i + 1 });
  }
  if (runs.length !== 3 || !runs[0]!.flat || runs[1]!.flat || !runs[2]!.flat) return fail();
  for (const r of [runs[0]!, runs[2]!]) {
    const ys = pts.slice(r.from, r.to + 1).map((p) => p[1]);
    if (Math.max(...ys) - Math.min(...ys) > TERRAIN_TOLERANCE) return fail();
  }
  const face = runs[1]!;
  let sign = 0;
  for (let i = face.from; i < face.to; i += 1) {
    const s = Math.sign(pts[i + 1]![1] - pts[i]![1]);
    if (sign !== 0 && s !== sign) return fail();
    sign = s;
  }
  const left = runs[0]!;
  const right = runs[2]!;
  const leftHigh = sign < 0; // la cara baja hacia la derecha: la meseta alta es la izquierda
  const yLeft = pts[left.to]![1];
  const yRight = pts[right.from]![1];
  const yHigh = leftHigh ? yLeft : yRight;
  const yLow = leftHigh ? yRight : yLeft;
  const height = clean(yHigh - yLow);
  if (height <= TERRAIN_TOLERANCE) return fail();
  return {
    ok: true,
    highSide: leftHigh ? 'left' : 'right',
    dir: leftHigh ? -1 : 1,
    yHigh,
    yLow,
    height,
    xCrest: leftHigh ? pts[left.to]![0] : pts[right.from]![0],
    xToe: leftHigh ? pts[right.from]![0] : pts[left.to]![0],
    xFar: leftHigh ? pts[left.from]![0] : pts[right.to]![0],
  };
}

/** Un rectángulo `[x0, y0, x1, y1]`. */
export type Box = readonly [number, number, number, number];

/**
 * Área del polígono `polygon` dentro del rectángulo `box`, exacta (recorte de Sutherland–Hodgman contra los cuatro lados; vale para polígonos
 * cóncavos). MB-E33.3 (R-W-07): se calcula en coordenadas locales, restando la esquina del rectángulo a cada punto: la fórmula del área con
 * coordenadas absolutas (UTM, o 1e9) pierde por cancelación una capa delgada y la deja bajo el umbral, de modo que la clasificación de las zonas
 * no depende de dónde esté el modelo.
 */
export function clipArea(polygon: readonly Point[], box: Box): number {
  const [bx0, by0, bx1, by1] = box;
  const x0 = 0;
  const y0 = 0;
  const x1 = bx1 - bx0;
  const y1 = by1 - by0;
  // Cada lado: ¿está dentro? y el cruce del segmento con el lado.
  const sides: { inside: (p: Point) => boolean; cut: (a: Point, b: Point) => Point }[] = [
    { inside: (p) => p[0] >= x0, cut: (a, b) => [x0, a[1] + ((x0 - a[0]) * (b[1] - a[1])) / (b[0] - a[0])] },
    { inside: (p) => p[0] <= x1, cut: (a, b) => [x1, a[1] + ((x1 - a[0]) * (b[1] - a[1])) / (b[0] - a[0])] },
    { inside: (p) => p[1] >= y0, cut: (a, b) => [a[0] + ((y0 - a[1]) * (b[0] - a[0])) / (b[1] - a[1]), y0] },
    { inside: (p) => p[1] <= y1, cut: (a, b) => [a[0] + ((y1 - a[1]) * (b[0] - a[0])) / (b[1] - a[1]), y1] },
  ];
  let poly: Point[] = polygon.map((p) => [p[0] - bx0, p[1] - by0] as Point);
  for (const side of sides) {
    const next: Point[] = [];
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      const aIn = side.inside(a);
      const bIn = side.inside(b);
      if (aIn !== bIn) next.push(side.cut(a, b));
      if (bIn) next.push(b);
    }
    poly = next;
    if (poly.length === 0) return 0;
  }
  let area = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area) / 2;
}

/** Los nombres en una frase: «A»; «A» y «B»; «A», «B» y «C». */
function listText(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** Un material presente en una zona: su área de intersección total y la primera región que lo trae en ella. */
interface ZoneMaterial {
  id: string;
  area: number;
  region: number;
}

/**
 * Materiales distintos (por `id`: dos regiones del mismo material son uno) con área de intersección con `box` mayor que
 * `AREA_FRACTION·H²` (MB-E32.6), de mayor a menor área.
 */
function zoneMaterials(regions: readonly Region[], box: Box, height: number): ZoneMaterial[] {
  const byId = new Map<string, ZoneMaterial>();
  regions.forEach((r, k) => {
    const area = clipArea(r.polygon, box);
    if (area <= 0) return;
    const prev = byId.get(r.material);
    if (prev) prev.area += area;
    else byId.set(r.material, { id: r.material, area, region: k });
  });
  return [...byId.values()].filter((m) => m.area > AREA_FRACTION * height * height).sort((a, b) => b.area - a.area);
}

// ── Mapeo ──────────────────────────────────────────────────────────────────────────────────────────────────

const REINFORCEMENT_LABELS: Readonly<Record<string, string>> = {
  anchor: 'Anclajes',
  nail: 'Clavos',
  geosynthetic: 'Geosintéticos',
  pile: 'Pilotes',
  sheet_pile: 'Tablestacas',
};

/**
 * Mapeo del talud `doc` al muro de tipo `kind` (MB-E24.3). Cada dato de la tabla va con su estado; con al menos una fila
 * «Bloquea» no se arma documento (`patches` vacío).
 */
export function slopeToWall(doc: ModelDoc, kind: WallKind, options: SlopeToWallOptions = {}): BridgeResult {
  const spec = KIND_SPECS[kind];
  const rows: BridgeRow[] = [];
  const patches: BridgePatch[] = [];
  let kvConverted = false;
  let height: number | null = null;
  const lost: string[] = [];
  let heightLost: string | null = null;

  const add = (row: Omit<BridgeRow, 'note' | 'goTo'> & { note?: string; goTo?: string }): void => {
    rows.push({ ...row, note: row.note ?? null, goTo: row.goTo ?? null });
  };
  const put = (path: string, value: unknown, counted = true): void => {
    patches.push({ path, value, counted });
  };
  const block = (id: string, datum: string, slope: string, note: string, goTo: string): void => {
    add({ id, datum, slope, wall: '', status: 'block', note, goTo });
  };

  const materials = doc.materials ?? [];
  const regions = doc.regions ?? [];
  const firstRegion = regions.length > 0 ? '/regions/0/polygon/0' : '/regions';

  // MB-E31.9: un talud creado desde un muro (material rígido o su origen) no es un terreno: se abre el muro original.
  // MB-E33.1: el criterio es el de la revisión (`rigidMaterial.ts`): las propiedades del puente, o su id con su nombre. Un suelo que solo usa el id reservado no es un muro.
  // MB-E37.5: la fila nombra el material del muro que usa la región (el primero de la lista que cumple el predicado y tiene región); solo con `fromWall` y sin una región así, la constante.
  const usedWall = materials.find((m) => isRigidMaterial(m, doc.units, materials) && regions.some((r) => r.material === m.id));
  if (options.fromWall || usedWall !== undefined) {
    block('from-wall', 'Región del muro', `material «${usedWall === undefined ? RIGID_NAME : usedWall.name || usedWall.id}»`, FROM_WALL_TEXT, firstRegion);
    return { kind, rows, blockers: 1, patches: [], copied: 0, kvConverted: false, height: null, notCarried: [] };
  }
  // MB3-E9 E-2: el muro continuo anclado no se crea desde un talud; el mensaje dice cómo empezar uno.
  if (kind === 'anchored_wall') {
    add({ id: 'kind', datum: 'Tipo de muro', slope: '', wall: spec.phrase, status: 'block', note: NO_SLOPE_TO_ANCHORED });
    return { kind, rows, blockers: 1, patches: [], copied: 0, kvConverted: false, height: null, notCarried: [] };
  }

  // Unidades: el muro trabaja solo en SI; copiar las cifras de un talud en otras unidades las falsearía.
  if (isImperialUnits(doc.units)) {
    block('units', 'Unidades', String(doc.units), 'el muro usa unidades SI; convierta el talud en «Proyecto»', '/units');
  }

  const terrain = analyzeTerrain(regions);
  const dirNote = (t: Extract<Terrain, { ok: true }>): string => `${es(t.yHigh)} m − ${es(t.yLow)} m`;

  if (!terrain.ok) {
    block('height', 'Terreno', 'perfil del talud', terrain.reason, firstRegion);
  } else {
    height = terrain.height;
    if (spec.heightPath !== null) {
      add({
        id: 'height',
        datum: `Altura H (meseta alta ${es(terrain.yHigh)} m − meseta baja ${es(terrain.yLow)} m)`,
        slope: `${es(terrain.height)} m`,
        wall: `${spec.heightLabel} = ${es(terrain.height)} m`,
        status: 'copy',
      });
      put(spec.heightPath, terrain.height);
    } else {
      const hText = `H = ${es(terrain.height)} m`;
      add({
        id: 'height',
        datum: `Altura H (meseta alta ${es(terrain.yHigh)} m − meseta baja ${es(terrain.yLow)} m)`,
        slope: `${es(terrain.height)} m`,
        wall: '',
        status: 'skip',
        note: `No se traslada: el voladizo no tiene un campo de altura total; escriba la altura del vástago y el espesor de la base (${hText}; ${dirNote(terrain)})`,
      });
      heightLost = `la altura total (${hText}: escriba la altura del vástago y el espesor de la base)`;
    }
  }

  // Suelo ────────────────────────────────────────────────────────────────────────────────────────────────
  let retainedMaterial: Material | null = null;
  const usedMaterialIds = new Set<string>();
  // MB-E33.2: el par de resistencia que copia el puente es el que USA el análisis del talud (con `strength_state: "residual"`, el residual).
  const residualState = doc.analysis?.strength_state === 'residual';
  const soilRows = (target: SoilTarget, material: Material, index: number, which: 'retained' | 'below'): void => {
    const who = which === 'retained' ? 'retenido' : 'bajo el fondo';
    const name = `«${material.name}»`;
    const tag = `${target.label} · `;
    const pointer = (field: string): string => `/materials/${index}/${field}`;
    if ((material.model ?? 'mohr_coulomb') !== 'mohr_coulomb') {
      block(`${which}-model`, `Material ${who} ${name}`, `modelo ${material.model}`, 'el muro usa Mohr-Coulomb', pointer('name'));
      return;
    }
    add({ id: `${which}-gamma`, datum: `γ del suelo ${who} ${name}`, slope: `${es(material.unit_weight, 1)} kN/m³`, wall: `${tag}γ = ${es(material.unit_weight, 1)} kN/m³`, status: 'copy' });
    put(`${target.path}.unit_weight`, material.unit_weight);
    const peakPhi = material.friction_angle ?? 0;
    const peakC = material.cohesion ?? 0;
    let phi = peakPhi;
    let c = peakC;
    // MB-E33.2: con el estado residual el material tiene que traer la residual (el motor lo exige); si difiere del pico, hay una elección que el muro no hace por el ingeniero.
    let usesResidual = false;
    if (residualState) {
      const res = material.residual;
      if (res == null) {
        block(`${which}-residual`, `Resistencia residual del suelo ${who} ${name}`, 'sin dato', 'el análisis del talud usa la resistencia residual y este material no la define', pointer('residual'));
        return;
      }
      phi = res.friction_angle;
      c = res.cohesion;
      usesResidual = phi !== peakPhi || c !== peakC;
    }
    const resTag = usesResidual ? ' residual' : '';
    add({
      id: `${which}-phi`,
      datum: `φ′${resTag} del suelo ${who}`,
      slope: `${es(phi, 1)}°`,
      wall: `${tag}φ′ = ${es(phi, 1)}°`,
      status: usesResidual ? 'convert' : 'copy',
      ...(usesResidual ? { note: `se copió la resistencia residual (la del análisis del talud); la de pico es φ′ = ${es(peakPhi, 1)}°, c′ = ${es(peakC, 1)} kPa: elija en el muro cuál corresponde al diseño` } : {}),
    });
    put(`${target.path}.friction_angle`, phi);
    if (usesResidual) lost.push(PEAK_NAMED);
    if (target.cohesionZero && c > 1e-9) {
      block(`${which}-c`, `c′${resTag} del suelo ${who} ${name}`, `${es(c, 1)} kPa`, `el muro exige c′ = 0 (arena sin cohesión) y el suelo ${who} tiene c′${resTag} = ${es(c, 1)} kPa`, pointer(usesResidual ? 'residual' : 'cohesion'));
    } else {
      add({
        id: `${which}-c`,
        datum: `c′${resTag} del suelo ${who}`,
        slope: `${es(c, 1)} kPa`,
        wall: `${tag}c′ = ${es(target.cohesionZero ? 0 : c, 1)} kPa${target.cohesionZero ? ' (exigido)' : ''}`,
        status: usesResidual ? 'convert' : 'copy',
        ...(usesResidual ? { note: 'residual, como φ′' } : {}),
      });
      put(`${target.path}.cohesion`, target.cohesionZero ? 0 : c);
    }
    if (target.gammaSat && material.unit_weight_sat != null && material.unit_weight_sat > 0) {
      add({ id: `${which}-gsat`, datum: `γ_sat del suelo ${who}`, slope: `${es(material.unit_weight_sat, 1)} kN/m³`, wall: `${tag}γ_sat = ${es(material.unit_weight_sat, 1)} kN/m³`, status: 'copy' });
      put(`${target.path}.unit_weight_sat`, material.unit_weight_sat);
    }
    if (material.ru != null && material.ru > 0) {
      add({ id: `${which}-ru`, datum: `r_u del suelo ${who}`, slope: es(material.ru, 2), wall: '', status: 'skip', note: 'el muro no usa la relación de presión de poros' });
      lost.push('r_u');
    }
    // MB-E33.2: lo que el material trae y el muro no representa se nombra: ni la anisotropía, ni las juntas, ni la residual no usada, ni los campos de otros modelos se pierden en silencio.
    const aniso = material.anisotropy;
    if (aniso != null && aniso.length > 0) {
      add({
        id: `${which}-anisotropy`,
        datum: `Anisotropía de la resistencia del suelo ${who} ${name}`,
        slope: `${count(aniso.length, 'par', 'pares')} α–f`,
        wall: '',
        status: 'skip',
        note: 'el muro usa un solo par c′, φ′, igual en todas las direcciones: la modulación de la resistencia por la inclinación de la base no se copia',
      });
      lost.push('anisotropía');
    }
    const joints = material.joints;
    if (joints != null && joints.length > 0) {
      add({
        id: `${which}-joints`,
        datum: `Juntas del suelo ${who} ${name}`,
        slope: count(joints.length, 'familia de juntas', 'familias de juntas'),
        wall: '',
        status: 'skip',
        note: 'el muro no representa juntas: usa la resistencia del material sin el plano débil',
      });
      lost.push('juntas');
    }
    if (!residualState && material.residual != null) {
      add({
        id: `${which}-residual-unused`,
        datum: `Resistencia residual del suelo ${who} ${name}`,
        slope: `φ′ = ${es(material.residual.friction_angle, 1)}°, c′ = ${es(material.residual.cohesion, 1)} kPa`,
        wall: '',
        status: 'skip',
        note: 'el análisis del talud usa la resistencia de pico, que es la que se copió; la residual no se copia: si el diseño la exige, escríbala en el muro',
      });
      lost.push(RESIDUAL_UNUSED_NAMED);
    }
    const others = Object.entries(material)
      .filter(([key, value]) => !HANDLED_MATERIAL_FIELDS.has(key) && value != null)
      .map(([key]) => key);
    if (others.length > 0) {
      add({
        id: `${which}-other`,
        datum: `Otros datos del suelo ${who} ${name}`,
        slope: others.join(', '),
        wall: '',
        status: 'skip',
        note: 'el muro solo representa Mohr-Coulomb: estos campos son de otros modelos y no se copian',
      });
      lost.push('otros datos del material');
    }
  };

  if (terrain.ok) {
    // MB-E32.6: el suelo sale de la intersección exacta de las regiones con dos rectángulos, sin muestreo. H es la altura del muro.
    // Con la cara vertical, x_cara = xCrest = xToe; con una cara inclinada, el retenido arranca en el pie y cubre 2H detrás de la coronación.
    const H = terrain.height;
    const { dir } = terrain;
    const span = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
    const [rx0, rx1] = span(terrain.xToe, terrain.xCrest + dir * 2 * H);
    const retainedBox: Box = [rx0, terrain.yLow, rx1, terrain.yHigh];
    // MB-E33.3 (R-C-01): la zona bajo el fondo va de H delante del pie hasta el mismo extremo retenido que la zona retenida (2H detrás de la coronación);
    // con la cara vertical coincide con MB-E32.6, y con una cara inclinada ya no deja fuera un estrato bajo la coronación.
    const [bx0, bx1] = span(terrain.xToe - dir * H, terrain.xCrest + dir * 2 * H);
    // La tablestaca tiene un solo suelo a los dos lados y su ficha suele estar entre 1,2 H y 2 H: revisa 2H bajo el fondo; los demás tipos, H.
    const belowDepth = kind === 'cantilever_sheet_pile' ? 2 * H : H;
    const belowBox: Box = [bx0, terrain.yLow - belowDepth, bx1, terrain.yLow];
    const nameOf = (id: string): string => `«${materials.find((x) => x.id === id)?.name ?? id}»`;
    const namesOf = (zone: readonly ZoneMaterial[]): string => zone.map((z) => nameOf(z.id)).join(', ');
    const retainedZone = zoneMaterials(regions, retainedBox, H);
    const belowZone = spec.below !== null || kind === 'cantilever_sheet_pile' ? zoneMaterials(regions, belowBox, H) : [];

    if (retainedZone.length > 1) {
      block(
        'retained-strata',
        'Suelo retenido',
        `${retainedZone.length} materiales hasta ${es(2 * H)} m detrás de la cara: ${namesOf(retainedZone)}`,
        'el muro admite un solo estrato retenido',
        `/regions/${Math.min(...retainedZone.map((z) => z.region))}/material`,
      );
    } else if (retainedZone.length === 0) {
      block('retained-none', 'Suelo retenido', 'sin región', 'no hay suelo en el lado retenido, junto a la cara', '/regions');
    } else {
      const m = materials.find((x) => x.id === retainedZone[0]!.id);
      if (!m) block('retained-none', 'Suelo retenido', 'sin material', 'la región retenida no tiene un material que exista', `/regions/${retainedZone[0]!.region}/material`);
      else {
        retainedMaterial = m;
        usedMaterialIds.add(m.id);
        soilRows(spec.retained, m, materials.indexOf(m), 'retained');
      }
    }
    if (spec.below) {
      // MB-E32.6: el muro admite un solo estrato bajo el fondo; el rectángulo cubre H bajo el fondo, H hacia la excavación y 2H hacia el retenido.
      if (belowZone.length > 1) {
        const second = [...belowZone].sort((a, b) => a.region - b.region)[1]!;
        block('below-strata', 'Suelo bajo el fondo', `${belowZone.length} materiales hasta ${es(H)} m bajo el fondo: ${namesOf(belowZone)}`, 'el muro admite un solo estrato bajo el fondo', `/regions/${second.region}/material`);
      }
      const m = belowZone.length === 0 ? undefined : materials.find((x) => x.id === belowZone[0]!.id);
      if (belowZone.length === 0 || !m) {
        block('below-none', 'Suelo bajo el fondo', 'sin región', 'no hay suelo bajo el fondo de la excavación', belowZone.length === 0 ? '/regions' : `/regions/${belowZone[0]!.region}/material`);
      } else {
        usedMaterialIds.add(m.id);
        soilRows(spec.below, m, materials.indexOf(m), 'below');
      }
    } else if (kind === 'cantilever_sheet_pile') {
      // MB-E32.6 (R-3-03) y MB-E33.3 (R-C-04): la tablestaca tiene un solo suelo para los dos lados, así que también se revisa la zona bajo el fondo (2H),
      // y sin suelo bajo el fondo bloquea como los otros tipos, aunque el suelo retenido también bloquee.
      if (belowZone.length === 0) {
        block('below-none', 'Suelo bajo el fondo', 'sin región', 'no hay suelo bajo el fondo de la excavación', '/regions');
      }
      const all = new Map<string, ZoneMaterial>();
      for (const z of [...retainedZone, ...belowZone]) if (!all.has(z.id)) all.set(z.id, z);
      if (all.size > 1 && (retainedZone.length <= 1 || belowZone.length > 1)) {
        const zones = [...all.values()];
        block(
          'below-strata',
          'Suelo bajo el fondo',
          `${zones.length} materiales entre el retenido y hasta ${es(belowDepth)} m bajo el fondo: ${namesOf(zones)}`,
          'la tablestaca admite un solo suelo, el mismo a los dos lados',
          `/regions/${(belowZone.find((z) => z.id !== retainedZone[0]?.id) ?? zones[1]!).region}/material`,
        );
      }
    }
    const used = new Set(regions.map((r) => r.material));
    const extraIds = [...used].filter((id) => !usedMaterialIds.has(id));
    if (extraIds.length > 0) {
      // MB-E33.3 (R-C-07): la fila nombra los materiales, no solo los cuenta; la tablestaca dice qué suelo usa y hasta dónde se revisa.
      add({
        id: 'strata',
        datum: 'Otros materiales del talud',
        slope: `${count(extraIds.length, 'material', 'materiales')}: ${listText(extraIds.map(nameOf))}`,
        wall: '',
        status: 'skip',
        note:
          kind === 'cantilever_sheet_pile'
            ? 'la tablestaca usa un solo suelo a ambos lados; los estratos bajo el fondo más allá de 2H no se revisan'
            : spec.below
              ? 'el muro tiene un estrato retenido y uno bajo el fondo'
              : 'el muro tiene un solo estrato retenido',
      });
      lost.push('otros materiales');
    }
  }

  // Agua ─────────────────────────────────────────────────────────────────────────────────────────────────
  const piezo = doc.water?.piezometric_line ?? null;
  if (piezo && piezo.length > 0) {
    const slopeText = `línea de ${count(piezo.length, 'punto', 'puntos')}`;
    if (spec.waterPath === null) {
      block('water', 'Nivel freático', slopeText, `${spec.phrase} no admite agua; si el agua es real, use la tablestaca, que sí la admite, y revise aparte lo que esta no traslada`, '/water/piezometric_line');
    } else if (terrain.ok) {
      const level = retainedWaterLevel(piezo, terrain);
      if (level === null) {
        block('water', 'Nivel freático', slopeText, 'el muro exige un nivel freático horizontal del lado retenido', '/water/piezometric_line');
      } else {
        const depth = clean(terrain.yHigh - level);
        if (depth < -TERRAIN_TOLERANCE || depth > terrain.height + TERRAIN_TOLERANCE) {
          block('water', 'Nivel freático', `y = ${es(level)} m`, `el nivel queda a ${es(depth)} m de la coronación, fuera del rango del muro (0 a ${es(terrain.height)} m)`, '/water/piezometric_line');
        } else {
          const d = Math.max(0, depth);
          const gw = doc.water?.unit_weight;
          add({
            id: 'water',
            datum: 'Nivel freático',
            slope: `y = ${es(level)} m, horizontal`,
            wall: `Agua · profundidad = ${es(d)} m`,
            status: 'convert',
            note: `profundidad desde la coronación en la cara: ${es(terrain.yHigh)} m − ${es(level)} m`,
          });
          put(spec.waterPath, gw != null && gw > 0 ? { depth: d, unit_weight: gw } : { depth: d }, true);
          if (retainedMaterial && !(retainedMaterial.unit_weight_sat != null && retainedMaterial.unit_weight_sat > 0) && spec.retained.gammaSat) {
            add({
              id: 'gsat-missing',
              datum: `γ_sat del suelo retenido «${retainedMaterial.name}»`,
              slope: 'sin dato',
              wall: `${spec.retained.label} · γ_sat`,
              status: 'skip',
              note: 'el material del talud no tiene γ_sat; con agua el muro lo exige y queda por completar',
            });
          }
        }
      }
    }
  }

  // Sobrecarga ───────────────────────────────────────────────────────────────────────────────────────────
  const loads = doc.loads ?? [];
  if (loads.length > 0) {
    const udls = loads.filter((l) => l.type === 'udl');
    const lines = loads.length - udls.length;
    if (spec.surchargePath === null) {
      add({ id: 'surcharge', datum: 'Cargas del talud', slope: count(loads.length, 'carga', 'cargas'), wall: '', status: 'skip', note: `${spec.phrase} no tiene sobrecarga` });
      lost.push('cargas');
    } else if (terrain.ok) {
      const lo = Math.min(terrain.xFar, terrain.xCrest);
      const hi = Math.max(terrain.xFar, terrain.xCrest);
      const full = udls.filter((l) => l.type === 'udl' && l.x1 <= lo + TERRAIN_TOLERANCE && l.x2 >= hi - TERRAIN_TOLERANCE);
      const partial = udls.length - full.length;
      if (full.length > 0) {
        const q = clean(full.reduce((s, l) => s + (l.type === 'udl' ? l.q : 0), 0));
        add({
          id: 'surcharge',
          datum: 'Sobrecarga uniforme sobre la meseta alta',
          slope: `${es(q, 1)} kPa`,
          wall: `Sobrecarga q = ${es(q, 1)} kPa`,
          status: 'copy',
          ...(full.length > 1 ? { note: 'suma de las cargas uniformes que cubren toda la meseta' } : {}),
        });
        put(spec.surchargePath, q);
      }
      const NOT_UNIFORM = 'el muro admite solo sobrecarga uniforme en todo el terreno retenido';
      if (partial > 0) {
        add({ id: 'udl-partial', datum: 'Carga uniforme parcial', slope: count(partial, 'carga', 'cargas'), wall: '', status: 'skip', note: NOT_UNIFORM });
        lost.push('carga parcial');
      }
      if (lines > 0) {
        add({ id: 'line-load', datum: 'Carga lineal', slope: count(lines, 'carga', 'cargas'), wall: '', status: 'skip', note: NOT_UNIFORM });
        lost.push('carga lineal');
      }
    }
  }

  // Sismo ────────────────────────────────────────────────────────────────────────────────────────────────
  const seismic = doc.analysis?.seismic ?? null;
  const kh = seismic?.kh ?? 0;
  const kv = seismic?.kv ?? 0;
  if (seismic && (kh !== 0 || kv !== 0)) {
    if (spec.seismicPath === null) {
      add({ id: 'seismic', datum: 'Sismo pseudoestático', slope: `k_h = ${es(kh, 3)} · k_v = ${es(kv, 3)}`, wall: '', status: 'skip', note: `${spec.phrase} no tiene sismo` });
      lost.push('sismo');
    } else {
      add({ id: 'kh', datum: 'k_h', slope: es(kh, 3), wall: `Sismo · k_h = [${es(kh, 3)}]`, status: 'copy' });
      put(`${spec.seismicPath}.kh`, [kh]);
      const kvWall = kv === 0 ? 0 : clean(-kv);
      kvConverted = kv !== 0;
      add({
        id: 'kv',
        datum: 'k_v',
        slope: es(kv, 3),
        wall: `Sismo · k_v = ${es(kvWall, 3)}`,
        status: 'convert',
        note: 'talud: ↓ positivo hacia abajo → muro: ↑ positivo hacia arriba; k_v del muro = −k_v del talud',
      });
      put(`${spec.seismicPath}.kv`, kvWall, !kvConverted);
      if (kind === 'cantilever_retaining') put('seismic.methods', ['mononobe_okabe', 'seed_whitman'], false);
    }
  }

  // Lo que no se traslada ────────────────────────────────────────────────────────────────────────────────
  const reinforcements = doc.reinforcements ?? [];
  const byType = new Map<string, number>();
  for (const r of reinforcements) byType.set(r.type, (byType.get(r.type) ?? 0) + 1);
  for (const [type, n] of byType) {
    add({
      id: `reinforcement-${type}`,
      datum: REINFORCEMENT_LABELS[type] ?? type,
      slope: String(n),
      wall: '',
      status: 'skip',
      note: 'el muro dimensiona sus propios anclajes y pilas; los refuerzos del talud no se trasladan',
    });
    lost.push('refuerzos');
  }
  if (doc.analysis?.tension_crack) {
    add({ id: 'crack', datum: 'Grieta de tracción', slope: 'definida', wall: '', status: 'skip', note: 'el muro no revisa la estabilidad global' });
  }
  if (doc.analysis?.surface) {
    add({ id: 'surface', datum: 'Superficie de falla fija', slope: doc.analysis.surface.type === 'circle' ? 'círculo' : 'polilínea', wall: '', status: 'skip', note: 'el muro no revisa la estabilidad global' });
  }
  if (doc.analysis?.search) {
    add({ id: 'search', datum: 'Búsqueda de superficie crítica', slope: 'definida', wall: '', status: 'skip', note: 'el muro no revisa la estabilidad global' });
  }

  const blockers = rows.filter((r) => r.status === 'block').length;
  const final = blockers === 0 ? patches : [];
  return {
    kind,
    rows,
    blockers,
    patches: final,
    copied: final.filter((p) => p.counted).length,
    kvConverted: blockers === 0 && kvConverted,
    height,
    notCarried: blockers === 0 ? [...new Set(lost), ...(heightLost === null ? [] : [heightLost])] : [],
  };
}

/**
 * Cota del nivel freático del lado retenido si la línea es horizontal allí (con la tolerancia), o `null`: sin puntos del lado
 * retenido, o con una pendiente. El lado retenido es el que va de la coronación hacia la meseta alta.
 */
function retainedWaterLevel(line: readonly Point[], t: Extract<Terrain, { ok: true }>): number | null {
  const sorted = [...line].sort((a, b) => a[0] - b[0]);
  const ys: number[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const p = sorted[i]!;
    if (t.dir * (p[0] - t.xCrest) >= 0) ys.push(p[1]);
    const q = sorted[i + 1];
    // El tramo que cruza la coronación aporta el valor interpolado en ella.
    if (q && (p[0] - t.xCrest) * (q[0] - t.xCrest) < 0) ys.push(p[1] + ((t.xCrest - p[0]) * (q[1] - p[1])) / (q[0] - p[0]));
  }
  if (ys.length === 0) return null;
  return Math.max(...ys) - Math.min(...ys) <= TERRAIN_TOLERANCE ? ys[0]! : null;
}

/** Título del talud para el título del muro y el aviso: su título, o su id, o «sin título». */
export function slopeTitleOf(doc: Pick<ModelDoc, 'meta'>): string {
  const t = doc.meta?.title?.trim();
  if (t) return t;
  const id = doc.meta?.id?.trim();
  return id ? id : 'sin título';
}

/** La semilla del muro nuevo a partir de un mapeo sin bloqueos, o `null` si hay alguno. */
export function bridgeSeed(doc: ModelDoc, result: BridgeResult): BridgeSeed | null {
  if (result.blockers > 0) return null;
  return {
    kind: result.kind,
    patches: result.patches.map(({ path, value }) => ({ path, value })),
    slopeTitle: slopeTitleOf(doc),
    copied: result.copied,
    kvConverted: result.kvConverted,
    notCarried: result.notCarried,
  };
}
