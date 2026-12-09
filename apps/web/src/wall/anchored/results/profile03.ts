// Perfil del Lienzo de la 0.3 (MB3-E9 E-5): el muro de 0 a H, los estratos como bandas, la napa (z_w y z_e) y cada fila de anclajes con su ángulo, su tramo
// libre y el bulbo por estrato (`bulb.segments`). Puro, sin DOM ni React. Ninguna longitud se recalcula: la punta, el fin del tramo libre y el cruce con el plano
// crítico son el punto del anclaje a `anchor_length`, `unbonded_length` y `crossing_length` del informe, y las pruebas comprueban que coinciden con `x_tip`,
// con `bulb.segments[].z0/z1` y con el plano.
//
// Convenciones (las de `wall/figures/geometry.ts`): `x` en m desde la cara del muro hacia el terreno retenido (la excavación queda en `x < 0`), `z` en m,
// positiva hacia abajo desde el coronamiento. El anclaje baja θ grados bajo la horizontal: `at(L) = (L·cos θ, z + L·sen θ)`. El plano crítico sale del pie
// `(0, H)` con el ángulo `45° + φ′/2` (con el `plane_phi` del informe) sobre la horizontal.

import type { AnchoredDocument, AnchoredReport, RowReason } from '../types03';

const DEG = Math.PI / 180;

/**
 * Regla de la caja del perfil (U-09): ancha y honda, como mucho, K·H más lo que alcanza el anclaje que cuenta más largo (y lo que ya pedían el plano crítico y el último estrato).
 * Un q_u diminuto (que el motor acepta) da bulbos no factibles de 10⁴ a 10¹¹ m: sin tope, la caja los seguía hasta el infinito. El anclaje que sale se dibuja hasta el borde
 * y lleva una marca «continúa» con su longitud (`RowFigure.continues`).
 * Cuentan los factibles y también (MB3-E14 C1-4) los no factibles de longitud total (libre más bulbo) ≤ L·H, con L = `BOX_LENGTH_FACTOR`: Caltrans 10-2 y USS p. 116 tienen
 * un solo anclaje, no factible por `bond_exceeds_max` y de 2,7·H y 2,4·H, y deben verse completos. Solo los más largos salen con «continúa».
 */
export const BOX_REACH_FACTOR = 2;
export const BOX_LENGTH_FACTOR = 4;

export interface XZ {
  x: number;
  z: number;
}

export interface Band {
  /** Posición en `ground.strata`, desde 0. */
  index: number;
  name: string;
  z0: number;
  z1: number;
}

export interface BulbPiece {
  stratum: string;
  index: number;
  from: XZ;
  to: XZ;
  /** m a lo largo del anclaje. */
  length: number;
  /** kN/m, o `null` si el documento no trae la transferencia del estrato. */
  qU: number | null;
  allowed: boolean;
}

export interface RowFigure {
  index: number;
  depth: number;
  inclination: number;
  origin: XZ;
  /** Fin del tramo libre (donde empieza el bulbo); si la caja lo corta, el borde. */
  freeEnd: XZ;
  /** La punta del anclaje, aunque caiga fuera de la caja (es la del informe). */
  tip: XZ;
  /** Hasta dónde se dibuja: la punta, o el punto en que el anclaje sale de la caja. */
  end: XZ;
  /** El anclaje sale de la caja: su longitud total (m), para la marca «continúa». `null` si cabe entero. */
  continues: { length: number } | null;
  /** Cruce con el plano crítico. */
  crossing: XZ;
  segments: BulbPiece[];
  feasible: boolean;
  reasons: RowReason[];
}

export interface ProfileGeometry {
  /** H, m. */
  height: number;
  bands: Band[];
  /** `null` sin napa. `excavation` es z_e (H por omisión). */
  water: { table: number; excavation: number } | null;
  plane: { from: XZ; to: XZ; /** Grados sobre la horizontal. */ angle: number } | null;
  rows: RowFigure[];
  /** Caja que contiene todo lo que se dibuja (m). */
  box: { x0: number; x1: number; z0: number; z1: number };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** El documento 0.3 con que se calculó el informe (`run.text`), o `null` si el texto no es un documento de ese tipo. */
export function docOf(text: string): AnchoredDocument | null {
  try {
    const doc: unknown = JSON.parse(text);
    if (!isObj(doc) || !isObj(doc.wall) || doc.wall.type !== 'anchored_wall' || !isObj(doc.ground) || !Array.isArray(doc.ground.strata) || !isObj(doc.anchors) || !Array.isArray(doc.anchors.rows)) return null;
    return doc as unknown as AnchoredDocument;
  } catch {
    return null;
  }
}

/** La banda que contiene `z` (la última si `z` pasa del fondo de la caja). */
export function bandAt(bands: readonly Band[], z: number): Band {
  return bands.find((b) => z >= b.z0 && z < b.z1) ?? (z < 0 ? bands[0]! : bands[bands.length - 1]!);
}

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

export function profileGeometry(report: AnchoredReport, doc: AnchoredDocument | null): ProfileGeometry {
  const height = num(doc?.wall.height) ?? report.loads.supports.at(-1) ?? 0;
  const margin = 0.05 * height;
  const strata = doc?.ground.strata ?? [];
  const alpha = (report.rows[0]?.bulb.plane_phi ?? 0) / 2 + 45;
  const lastTop = strata.length > 0 ? Math.max(0, strata[strata.length - 1]!.top_depth) : 0;
  const x0 = -Math.max(1.5, 0.3 * height);
  // Los extremos de cada anclaje, sin acotar; la caja se acota después con la regla de arriba.
  const at = (r: AnchoredReport['rows'][number], length: number): XZ => ({ x: length * Math.cos(r.inclination * DEG), z: r.depth + length * Math.sin(r.inclination * DEG) });
  const planeX = report.rows.length === 0 ? 0 : height / Math.tan(alpha * DEG);
  const counted = report.rows.filter((r) => r.feasible || r.anchor_length <= BOX_LENGTH_FACTOR * height).map((r) => at(r, r.anchor_length));
  const reachX = Math.max(0, ...counted.map((p) => p.x));
  const reachZ = Math.max(height, lastTop, ...counted.map((p) => p.z));
  const allTips = report.rows.map((r) => at(r, r.anchor_length));
  const x1 = Math.min(Math.max(0, planeX, ...allTips.map((p) => p.x)), reachX + BOX_REACH_FACTOR * height) + margin;
  const z1 = Math.min(Math.max(height, lastTop, ...allTips.map((p) => p.z)), reachZ + BOX_REACH_FACTOR * height) + margin;
  const rows: RowFigure[] = report.rows.map((r, index) => {
    const theta = r.inclination * DEG;
    // Hasta dónde llega el anclaje dentro de la caja (m a lo largo): el borde derecho o el inferior, el que toque primero.
    const reach = Math.min(Math.cos(theta) > 1e-12 ? x1 / Math.cos(theta) : Infinity, Math.sin(theta) > 1e-12 ? (z1 - r.depth) / Math.sin(theta) : Infinity);
    const shown = Math.min(r.anchor_length, Math.max(0, reach));
    const outside = r.anchor_length > shown;
    let start = r.unbonded_length;
    const segments: BulbPiece[] = [];
    for (const s of r.bulb.segments) {
      const [from, to] = [start, start + s.length];
      start = to;
      if (from >= shown && outside) continue;
      segments.push({ stratum: s.stratum, index: s.index, from: at(r, from), to: at(r, Math.min(to, shown)), length: Math.min(to, shown) - from, qU: s.q_u, allowed: s.bond_allowed });
    }
    return {
      index,
      depth: r.depth,
      inclination: r.inclination,
      origin: { x: 0, z: r.depth },
      freeEnd: at(r, Math.min(r.unbonded_length, shown)),
      tip: at(r, r.anchor_length),
      end: at(r, shown),
      continues: outside ? { length: r.anchor_length } : null,
      crossing: at(r, r.crossing_length),
      segments,
      feasible: r.feasible,
      reasons: r.reasons,
    };
  });
  const plane = rows.length === 0 ? null : { from: { x: 0, z: height }, to: { x: height / Math.tan(alpha * DEG), z: 0 }, angle: alpha };
  const waterDoc = doc?.ground.water;
  const water = typeof waterDoc === 'object' && waterDoc !== null ? { table: waterDoc.table_depth, excavation: waterDoc.excavation_depth ?? height } : null;

  const bands: Band[] = strata.map((s, index) => ({
    index,
    name: s.name ?? `estrato ${index + 1}`,
    z0: index === 0 ? 0 : s.top_depth,
    z1: index + 1 < strata.length ? strata[index + 1]!.top_depth : z1,
  }));
  return { height, bands, water, plane, rows, box: { x0, x1, z0: 0, z1 } };
}
