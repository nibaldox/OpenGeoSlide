// Destino de una incidencia de Diagnósticos (R7-11): pestaña del panel lateral, elemento a seleccionar y campo donde
// poner el foco. Lógica pura. Una incidencia sin destino real no se muestra como botón.

import { engineSurfaceReason, isCrackNotReached } from '../../engine/errors';
import { MATERIAL_MODEL_MIN_VERSION, OGS_V08 } from '../../engine/materialModels';
import type { JointSpec, Material } from '../../engine/types';
import { selectionForPath } from '../panels/forms';
import { modelAdmitsAnisotropy, modelAdmitsJoints, modelAdmitsResidual } from '../state/validateLocal';
import { matchesTarget, type TargetSpec } from '../../onboarding/tour';
import type { Issue, ModelDoc, Selection } from '../types';

export type PanelTabId = 'geometry' | 'materials' | 'water' | 'surface' | 'search' | 'analysis' | 'loads' | 'reinforcements' | 'seismic' | 'project';

export interface IssueTarget {
  /** Pestaña del panel lateral que se abre (`null`: el destino es el lienzo). */
  tab: PanelTabId | null;
  selection: Selection;
  /** Valor de `data-path` del campo que recibe el foco; `null` = primer control de la pestaña (o el lienzo). */
  fieldPath: string | null;
  /**
   * Controles fuera del panel (la barra o el lienzo) que reciben el foco, el primero visible de la lista (B-03). Tiene
   * prioridad sobre `fieldPath`. `EditorApp` lo aplica con `findIssueFocus`.
   */
  focus?: TargetSpec[];
}

/** «Dibujar región»: el botón del estado vacío del lienzo y, si no se ve, la herramienta de la barra. */
const DRAW_REGION_FOCUS: TargetSpec[] = [
  { selector: '.ns-empty button', text: '^Dibujar región' },
  { selector: '[aria-label=\"Herramienta del lienzo\"] button', text: '^Dibujar región' },
];

/** Primer control visible que cumple `target.focus`, o `null` (entonces se usa `fieldPath`). */
export function findIssueFocus(target: IssueTarget, root: ParentNode = document): HTMLElement | null {
  for (const spec of target.focus ?? []) {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(spec.selector))) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && matchesTarget(spec, el.textContent ?? '')) return el;
    }
  }
  return null;
}

const ANALYSIS_FIELDS = new Set(['slices', 'tolerance', 'max_iterations', 'min_m_alpha', 'methods']);
const SEARCH_FIELDS = new Set(['n_entry', 'n_exit', 'n_radius', 'max_radius_factor', 'min_width', 'non_circular']);
const META_FIELDS = new Set(['id', 'title', 'notes']);
const MATERIAL_FIELDS = new Set([
  'name',
  'unit_weight',
  'unit_weight_sat',
  'cohesion',
  'friction_angle',
  'ru',
  'undrained_strength',
  'strength_datum',
  'strength_gradient',
  'strength_limit',
  'ucs',
  'gsi',
  'mi',
  'disturbance',
  'ratio',
  'exponent',
  'ocr',
  'pop',
]);
const SHANSEP_FLAT_FIELDS = new Set(['ratio', 'exponent', 'ocr', 'pop']);
/** Campos que la tarjeta muestra con cualquier modelo; los demás de `MATERIAL_FIELDS` son de la resistencia de los modelos anteriores a la v0.8. */
const MATERIAL_COMMON_FIELDS = new Set(['name', 'unit_weight', 'unit_weight_sat', 'ru']);

function index(seg: string | undefined): number | null {
  return seg !== undefined && /^\d+$/.test(seg) ? Number(seg) : null;
}

/**
 * La celda de la tabla de la línea de antes del desembalse (`/analysis/rapid_drawdown/piezometric_line_before/<punto>/<x|y>`) que corrige un puntero
 * `…/piezometric_line_before[/<punto>[/<0|1>]]`: el punto que nombra (o el primero, si no nombra ninguno o no está en la tabla) y su x (la y con `/1`).
 * Sin filas en la tabla (la línea falta), el selector del método, que es el control de la tarjeta; sin el bloque, la casilla.
 */
function rapidDrawdownBeforeField(doc: ModelDoc, point: string | undefined, coordinate: string | undefined): string {
  const spec = doc.analysis?.rapid_drawdown;
  if (!spec) return '/analysis/rapid_drawdown';
  const rows = Array.isArray(spec.piezometric_line_before) ? spec.piezometric_line_before.length : 0;
  if (rows === 0) return '/analysis/rapid_drawdown/method';
  const k = index(point);
  return `/analysis/rapid_drawdown/piezometric_line_before/${k !== null && k < rows ? k : 0}/${coordinate === '1' ? 'y' : 'x'}`;
}

/** Un texto del motor o del editor que nombra la línea de antes del desembalse (`analysis.rapid_drawdown.piezometric_line_before …`). */
const NAMES_LINE_BEFORE = /piezometric_line_before/;

// ── Campos de la v0.8 (07_CONTRATOS_M1.md F8.2 a F8.6, E18h §2) ──
// Cada ruta de `validateLocal` lleva al control del panel que edita ese dato, por su `data-path` (`MaterialV08.tsx`, `PairTable.tsx`). El panel
// solo muestra los campos que el modelo del material (o la ley de la junta) admite, y los de una casilla solo cuando está marcada: si el
// control de la ruta no está a la vista, el destino es el control que lo hace aparecer (la casilla, la lista «Ley de la junta») o, para un
// campo que el modelo no admite, el de siempre (el nombre del material, en su tarjeta).

const JOINT_GEOMETRY_FIELDS = new Set(['dip', 'dip_direction', 'a', 'b']);
const RESIDUAL_FIELDS = new Set(['cohesion', 'friction_angle']);
const BARTON_BANDIS_FIELDS = new Set(['phi_r', 'jrc', 'jcs']);

/**
 * Celda `fila/columna` de una tabla de pares (`strength_curve`, `anisotropy`) para la ruta `…/<fila>[/<columna>]`: la fila culpable si existe
 * en el modelo y la columna 0 si la ruta no la trae. `null` si la ruta no nombra una fila que exista.
 */
function pairCell(rows: unknown, row: string | undefined, col: string | undefined): string | null {
  const r = index(row);
  if (r === null || !Array.isArray(rows) || r >= rows.length) return null;
  return `${r}/${index(col) === 1 ? 1 : 0}`;
}

/** Resto de la ruta de una familia de juntas (`<j>/dip`, `<j>/strength/jrc`, …) → el `data-path` relativo a `/materials/k/joints`. */
function jointField(joints: readonly JointSpec[], rest: readonly (string | undefined)[]): string {
  const [j, f, g, h, i] = rest;
  const jj = index(j);
  // Regla de la lista entera (de 1 a 4 familias) o una familia que no existe: la primera familia.
  if (jj === null || jj >= joints.length) return '/0/dip';
  const base = `/${jj}`;
  if (f === undefined) return `${base}/dip`;
  if (JOINT_GEOMETRY_FIELDS.has(f)) return `${base}/${f}`;
  if (f !== 'strength') return `${base}/dip`;
  const law = `${base}/strength/model`;
  const strength = joints[jj]?.strength;
  if (g === undefined || g === 'model' || !strength) return law;
  if (RESIDUAL_FIELDS.has(g)) return strength.model === 'mohr_coulomb' ? `${base}/strength/${g}` : law;
  if (BARTON_BANDIS_FIELDS.has(g)) return strength.model === 'barton_bandis' ? `${base}/strength/${g}` : law;
  if (g === 'residual') {
    if (strength.model !== 'mohr_coulomb') return law;
    // Los dos campos de la residual solo están a la vista con la casilla marcada (la residual definida); si no, la casilla.
    return h !== undefined && RESIDUAL_FIELDS.has(h) && strength.residual ? `${base}/strength/residual/${h}` : `${base}/strength/residual`;
  }
  if (g === 'strength_curve') {
    if (strength.model !== 'shear_normal') return law;
    return `${base}/strength/strength_curve/${pairCell(strength.strength_curve, h, i) ?? '0/0'}`;
  }
  return law;
}

/**
 * `data-path` del control del panel «Materiales» para un campo de la v0.8 del material `k`, o `null` si la ruta no es de la v0.8 o si el
 * modelo del material no muestra ese campo (entonces vale la regla general: el nombre del material).
 */
function v08MaterialField(k: number, material: Material, rest: readonly (string | undefined)[]): string | null {
  const [c, d, e] = rest;
  const base = `/materials/${k}`;
  const model = material.model ?? 'mohr_coulomb';
  if (c === undefined) return null;
  if (BARTON_BANDIS_FIELDS.has(c)) return model === 'barton_bandis' ? `${base}/${c}` : null;
  if (c === 'strength_curve') {
    // La tabla de la curva siempre tiene filas en el panel (un material nuevo trae dos): la fila culpable o la primera celda.
    return model === 'shear_normal' ? `${base}/strength_curve/${pairCell(material.strength_curve, d, e) ?? '0/0'}` : null;
  }
  if (c === 'anisotropy') {
    if (!modelAdmitsAnisotropy(model)) return null;
    // Una regla de toda la tabla, o juntas y moduladora a la vez (F8.7): la casilla, que es donde se desactiva.
    const cell = pairCell(material.anisotropy, d, e);
    return cell === null ? `${base}/anisotropy` : `${base}/anisotropy/${cell}`;
  }
  if (c === 'residual') {
    if (!modelAdmitsResidual(model)) return null;
    // «falta la residual» (estado «Residual», F8.6) llega sin subcampo: la casilla «Definir la resistencia residual».
    return d !== undefined && RESIDUAL_FIELDS.has(d) && material.residual ? `${base}/residual/${d}` : `${base}/residual`;
  }
  if (c === 'joints') {
    if (!modelAdmitsJoints(model)) return null;
    const joints = Array.isArray(material.joints) ? material.joints : [];
    // Sin familias, el botón «Agregar una familia de juntas» (`data-path` de la lista).
    return joints.length === 0 ? `${base}/joints` : `${base}/joints${jointField(joints, rest.slice(1))}`;
  }
  return null;
}

/**
 * `data-path` del control del panel «Materiales» para un campo de la v0.10 del material `k` (F10.2, F10.3, F10.5, E20b §1), o `null` si la ruta no es de
 * la v0.10 o si el modelo del material no muestra ese campo (entonces vale la regla general: el nombre del material). La fuente de la presión
 * (`piezometric`, `pore_grid`) es un solo selector, con el `data-path` de `piezometric`.
 */
function v10MaterialField(k: number, material: Material, rest: readonly (string | undefined)[]): string | null {
  const [c, d] = rest;
  const base = `/materials/${k}`;
  if (c === 'piezometric' || c === 'pore_grid') return `${base}/piezometric`;
  if (c === 'hu' || c === 'bbar' || c === 'bbar_fill') return `${base}/${c}`;
  if (c === 'drawdown') {
    // La envolvente R solo se muestra en Mohr-Coulomb; sus dos campos, con la casilla marcada (si no, la casilla).
    if ((material.model ?? 'mohr_coulomb') !== 'mohr_coulomb') return null;
    return (d === 'c_r' || d === 'phi_r') && material.drawdown ? `${base}/drawdown/${d}` : `${base}/drawdown`;
  }
  return null;
}

const PROB_VARIABLE_FIELDS = new Set(['id', 'sd', 'min', 'max', 'dist', 'source']);

/**
 * `data-path` del campo de la sección «Probabilidad» al que lleva un puntero bajo `/analysis/probabilistic` (`rest` es lo que sigue): el de la variable,
 * la correlación, la confiabilidad o la sensibilidad nombradas, o la casilla del bloque si el punto no existe. Las variables y correlaciones sin índice
 * válido llevan a su botón «Agregar».
 */
function probabilisticField(rest: readonly string[], doc: ModelDoc): string {
  const base = '/analysis/probabilistic';
  const [c, d, e, f] = rest;
  const spec = doc.analysis?.probabilistic;
  if (c === 'variables') {
    const k = index(d);
    const v = k === null ? undefined : spec?.variables?.[k];
    if (k === null || !v) return `${base}/variables`;
    if (e !== undefined && PROB_VARIABLE_FIELDS.has(e)) return `${base}/variables/${k}/${e}`;
    // El campo apuntado: material y parámetro solo existen cuando apunta a un material; si no, el selector del tipo de campo.
    if (e === 'target') return `${base}/variables/${k}/target${f === 'material' || f === 'param' ? `/${f}` : ''}`;
    return `${base}/variables/${k}/id`;
  }
  if (c === 'correlations') {
    const k = index(d);
    if (k === null || !spec?.correlations?.[k]) return `${base}/correlations`;
    return `${base}/correlations/${k}/${e === 'a' || e === 'b' ? e : 'rho'}`;
  }
  if (c === 'reliability') return e === undefined && d === undefined ? `${base}/reliability` : `${base}/reliability${d !== undefined && ['method', 'samples', 'seed', 'mode', 'store_samples'].includes(d) ? `/${d}` : ''}`;
  if (c === 'sensitivity') return `${base}/sensitivity${d === 'points' || d === 'span_sd' ? `/${d}` : ''}`;
  return base;
}

/** Destino navegable de `path` (puntero JSON) o `null` si no hay ninguno. */
export function issueTarget(path: string | null, doc: ModelDoc): IssueTarget | null {
  if (path === null || path === '') return null;
  const seg = path.split('/').slice(1);
  const [a, b, c, d, e] = seg;
  const selection = selectionForPath(path, doc);

  if (a === 'regions') {
    // Colección sin índice (`/regions`: modelo sin regiones): Geometría, con el foco en «Dibujar región».
    if (b === undefined) return { tab: 'geometry', selection, fieldPath: null, focus: DRAW_REGION_FOCUS };
    const k = index(b);
    if (k === null || k >= doc.regions.length) return null;
    if (c === 'material') return { tab: 'materials', selection, fieldPath: `/regions/${k}/material` };
    // Contorno, vértice o solape: la pestaña «Geometría» muestra la región con sus incidencias y la tabla de vértices.
    const v = c === 'polygon' ? index(d) : null;
    const vertex = v !== null && v < (doc.regions[k]?.polygon.length ?? 0) ? v : 0;
    return { tab: 'geometry', selection, fieldPath: `/regions/${k}/polygon/${vertex}/x` };
  }
  if (a === 'materials') {
    const k = index(b);
    if (k === null || k >= doc.materials.length) return null;
    const material = doc.materials[k]!;
    const v08 = v08MaterialField(k, material, seg.slice(2));
    if (v08 !== null) return { tab: 'materials', selection, fieldPath: v08 };
    const v10 = v10MaterialField(k, material, seg.slice(2));
    if (v10 !== null) return { tab: 'materials', selection, fieldPath: v10 };
    // Barton-Bandis y la curva τ–σ′n (los modelos de la v0.8) no muestran ningún campo de resistencia de los modelos anteriores, que el
    // motor rechaza con «no admite el campo» (F8.2, F8.3): el destino es la tarjeta del material, por su nombre.
    const v08Model = MATERIAL_MODEL_MIN_VERSION[material.model ?? 'mohr_coulomb'] === OGS_V08;
    if (v08Model && !(c !== undefined && MATERIAL_COMMON_FIELDS.has(c))) return { tab: 'materials', selection, fieldPath: `/materials/${k}/name` };
    if (c === 'shansep') {
      if (d !== undefined && SHANSEP_FLAT_FIELDS.has(d)) return { tab: 'materials', selection, fieldPath: `/materials/${k}/${d}` };
      if (d === 'ocr_by_elevation') {
        const rows = doc.materials[k]?.shansep?.ocr_by_elevation;
        if (Array.isArray(rows) && rows.length > 0) {
          const r = index(seg[4]);
          const row = r !== null && r < rows.length ? r : 0;
          const col = index(seg[5]) === 1 ? 1 : 0;
          return { tab: 'materials', selection, fieldPath: `/materials/${k}/shansep/ocr_by_elevation/${row}/${col}` };
        }
      }
      return { tab: 'materials', selection, fieldPath: `/materials/${k}/shansep` };
    }
    const field = c !== undefined && MATERIAL_FIELDS.has(c) ? c : 'name';
    return { tab: 'materials', selection, fieldPath: `/materials/${k}/${field}` };
  }
  // Datos del proyecto: título, id y descripción (`meta`) y sistema de unidades (`units`) viven en la pestaña «Proyecto».
  if (a === 'meta') return { tab: 'project', selection, fieldPath: `/meta/${b !== undefined && META_FIELDS.has(b) ? b : 'title'}` };
  if (a === 'units') return { tab: 'project', selection, fieldPath: '/units' };
  if (a === 'water') {
    if (b === 'unit_weight') return { tab: 'water', selection, fieldPath: '/water/unit_weight' };
    if (b === 'piezometric_line') {
      const k = index(c);
      const n = doc.water?.piezometric_line?.length ?? 0;
      if (k !== null && k < n) return { tab: 'water', selection, fieldPath: `/water/piezometric_line/${k}/x` };
      return { tab: 'water', selection, fieldPath: null };
    }
    // v0.10 (WEB-avisos): `/water` (el aviso de agua embalsada sobre una base con otra fuente) lleva a la pestaña, sin un control en particular.
    if (b === undefined) return { tab: 'water', selection, fieldPath: null };
    // v0.10 (WEB-agua): la línea con nombre y la grilla de presiones, con los `data-path` de sus controles en el panel de agua.
    if (b === 'piezometrics') {
      const k = index(c);
      const line = k === null ? undefined : doc.water?.piezometrics?.[k];
      if (k === null || !line) return null;
      if (d === 'line') {
        const j = index(e);
        const point = j !== null && j < line.line.length ? j : 0;
        return { tab: 'water', selection, fieldPath: `/water/piezometrics/${k}/line/${point}/x` };
      }
      return { tab: 'water', selection, fieldPath: `/water/piezometrics/${k}/id` };
    }
    if (b === 'pore_grids') {
      const k = index(c);
      // v0.10 (WEB-avisos): `/water/pore_grids` sin índice (los avisos de grilla): la política «outside» de la primera grilla, o la pestaña sin grillas.
      if (k === null && c === undefined) {
        return (doc.water?.pore_grids?.length ?? 0) > 0
          ? { tab: 'water', selection: selectionForPath('/water/pore_grids/0', doc), fieldPath: '/water/pore_grids/0/outside' }
          : { tab: 'water', selection, fieldPath: null };
      }
      const grid = k === null ? undefined : doc.water?.pore_grids?.[k];
      if (k === null || !grid) return null;
      if (d === 'quantity' || d === 'interpolation' || d === 'outside') return { tab: 'water', selection, fieldPath: `/water/pore_grids/${k}/${d}` };
      // La tabla de puntos solo se edita en el panel hasta 50 puntos; con más, el destino es el id de la grilla.
      if (d === 'points' && grid.points.length <= 50) {
        const j = index(e);
        return { tab: 'water', selection, fieldPath: `/water/pore_grids/${k}/points/${j !== null && j < grid.points.length ? j : 0}/${seg[5] === 'y' || seg[5] === 'v' ? seg[5] : 'x'}` };
      }
      return { tab: 'water', selection, fieldPath: `/water/pore_grids/${k}/id` };
    }
    return null;
  }
  if (a === 'loads') {
    const k = index(b);
    if (k === null) return { tab: 'loads', selection, fieldPath: null };
    if (k >= (doc.loads?.length ?? 0)) return null;
    return { tab: 'loads', selection, fieldPath: `/loads/${k}/${c ?? 'x'}` };
  }
  if (a === 'reinforcements') {
    // Sin índice (`/reinforcements`): la pestaña. Los campos de `pullout` (`/reinforcements/k/pullout/strength`) son controles planos
    // en el panel (`/reinforcements/k/strength`); el propio `pullout` es la lista del modelo de arrancamiento.
    const k = index(b);
    if (k === null) return { tab: 'reinforcements', selection, fieldPath: null };
    if (k >= (doc.reinforcements?.length ?? 0)) return null;
    // E15i-1: `lateral_pressure/diameter` y `/location` son controles planos (`diameter`, `location`); `capacity/shear` y `/moment`, también; el resto de
    // `lateral_pressure` (model, o la exclusión con `force`) lleva al selector «Origen de la fuerza», y `capacity` entera, al campo del corte.
    let field = c ?? 'id';
    if (c === 'pullout' && d !== undefined) field = d;
    else if (c === 'lateral_pressure') field = d === 'diameter' || d === 'location' ? d : 'lateral_pressure';
    else if (c === 'capacity') field = d === 'moment' ? 'moment' : 'shear';
    return { tab: 'reinforcements', selection, fieldPath: `/reinforcements/${k}/${field}` };
  }
  if (a === 'analysis') {
    if (b === undefined) return { tab: 'surface', selection, fieldPath: null };
    if (ANALYSIS_FIELDS.has(b)) return { tab: 'analysis', selection, fieldPath: `/analysis/${b}` };
    // F8.6: «Estado de resistencia: Pico / Residual» vive en «Análisis» (el `data-path` está en la primera opción del grupo).
    if (b === 'strength_state') return { tab: 'analysis', selection, fieldPath: '/analysis/strength_state' };
    // v0.10 (WEB-avisos): el desembalse rápido vive en «Análisis» (`RapidDrawdownPanel`): con el bloque activo, el primer método; sin él, la casilla.
    // PUL-1 (W-08): la línea de antes tiene su tabla en la misma tarjeta (`RapidDrawdownPanel`, un `data-path` por celda): un puntero que la nombra lleva a su celda.
    if (b === 'rapid_drawdown') {
      if (c === 'piezometric_line_before') return { tab: 'analysis', selection, fieldPath: rapidDrawdownBeforeField(doc, d, e) };
      return { tab: 'analysis', selection, fieldPath: doc.analysis?.rapid_drawdown ? '/analysis/rapid_drawdown/method' : '/analysis/rapid_drawdown' };
    }
    // F9.8: el bloque probabilístico vive en «Análisis» (sección «Probabilidad»); cada campo tiene su `data-path`.
    if (b === 'probabilistic') return { tab: 'analysis', selection, fieldPath: probabilisticField(seg.slice(2), doc) };
    // F5.7: la grieta de tracción vive en «Análisis»; cualquier subcampo desconocido lleva a la casilla.
    if (b === 'tension_crack') return { tab: 'analysis', selection, fieldPath: c === 'depth' || c === 'water_fill' ? `/analysis/tension_crack/${c}` : '/analysis/tension_crack' };
    if (b === 'surface') return { tab: 'surface', selection, fieldPath: c === 'r' || c === 'xc' || c === 'yc' ? `/analysis/surface/${c}` : '/analysis/surface/xc' };
    if (b === 'seismic') return { tab: 'seismic', selection, fieldPath: `/analysis/seismic/${c === 'kv' ? 'kv' : 'kh'}` };
    if (b === 'search') {
      if (c === 'entry' || c === 'exit') return { tab: 'search', selection, fieldPath: `/analysis/search/${c}/${d === 'hi' ? 'hi' : 'lo'}` };
      if (c === 'non_circular') {
        // F7.5: cuatro niveles, `/analysis/search/non_circular/global/<campo>`; un campo desconocido lleva a la casilla de la búsqueda global.
        const sub =
          d === 'seeds' || d === 'max_vertices'
            ? `/${d}`
            : d === 'global'
              ? e === 'algorithm' || e === 'generated' || e === 'seed' || e === 'polish'
                ? `/global/${e}`
                : '/global'
              : '';
        return { tab: 'search', selection, fieldPath: `/analysis/search/non_circular${sub}` };
      }
      if (c !== undefined && SEARCH_FIELDS.has(c)) return { tab: 'search', selection, fieldPath: `/analysis/search/${c}` };
      return { tab: 'search', selection, fieldPath: null };
    }
  }
  return null;
}

/** Selector CSS del campo con `data-path` = `fieldPath` (los punteros solo llevan letras, cifras, `_` y `/`; se escapa por si acaso). */
export function fieldSelector(fieldPath: string): string {
  return `[data-path="${fieldPath.replace(/["\\]/g, '\\$&')}"]`;
}

/** El primer índice de `list` que cumple `test`, o `null`. */
const firstIndex = <T>(list: readonly T[] | null | undefined, test: (item: T) => boolean): number | null => {
  const k = (list ?? []).findIndex(test);
  return k >= 0 ? k : null;
};

/**
 * Destino de un aviso o un motivo del bloque AG (F10.8, E20b, E20j) que depende del elemento del modelo: el puntero del catálogo apunta a la colección
 * (`/water/pore_grids`, `/analysis/rapid_drawdown`) y aquí se elige el elemento que lo corrige, el primero que cumple lo que el aviso dice. Sin ese elemento
 * devuelve el destino de la colección, y con un código que no es del bloque, `null` (manda el puntero). Un motivo de «sin superficie válida» se reconoce por su texto.
 */
function agElementTarget(issue: Pick<Issue, 'path' | 'code'> & { text?: string }, doc: ModelDoc): IssueTarget | null {
  const reason = issue.code === 'NoValidSurface' && typeof issue.text === 'string' ? engineSurfaceReason(issue.text) : null;
  const key = reason ?? issue.code;
  const grids = doc.water?.pore_grids;
  const drawdown = (): IssueTarget | null => issueTarget('/analysis/rapid_drawdown', doc);
  switch (key) {
    case 'pond_vs_material_line': {
      // «revise la piezométrica de ese material»: la fuente de presión del primer material que no usa la línea por defecto (su línea, «seco» o una grilla).
      const k = firstIndex(doc.materials, (m) => m.piezometric != null || m.pore_grid != null);
      return k !== null ? issueTarget(`/materials/${k}/piezometric`, doc) : issueTarget('/water', doc);
    }
    case 'pore_grid_extrapolated': {
      // «agregue puntos en el borde»: la tabla de puntos de la primera grilla que extrapola (o de la primera).
      const k = firstIndex(grids, (g) => g.outside === 'extrapolate') ?? (grids && grids.length > 0 ? 0 : null);
      return k !== null ? issueTarget(`/water/pore_grids/${k}/points`, doc) : issueTarget('/water', doc);
    }
    case 'pore_grid_outside': {
      // La política «error» (la que falta es «error», F10.4) es la que invalida la superficie: su selector.
      const k = firstIndex(grids, (g) => g.outside === undefined || g.outside === 'error');
      return k !== null ? issueTarget(`/water/pore_grids/${k}/outside`, doc) : issueTarget('/water', doc);
    }
    case 'rapid_drawdown_kc_clamped':
    case 'rapid_drawdown_kc_fallback':
    case 'rapid_drawdown_non_finite_strength': {
      // «revise la envolvente R (c_r, φ_r) del material»: c_r de la primera envolvente.
      const k = firstIndex(doc.materials, (m) => m.drawdown != null);
      return k !== null ? issueTarget(`/materials/${k}/drawdown/c_r`, doc) : drawdown();
    }
    case 'rapid_drawdown_u_clipped': {
      const k = firstIndex(doc.materials, (m) => m.bbar != null);
      return k !== null ? issueTarget(`/materials/${k}/bbar`, doc) : drawdown();
    }
    case 'rapid_drawdown_stage1_unstable':
    case 'rapid_drawdown_no_undrained':
    case 'interslice_shear_not_evaluated':
      return drawdown();
    default:
      return null;
  }
}

/**
 * Destino de una incidencia completa. Manda el puntero (`issueTarget`); sin puntero, algunos códigos tienen destino propio:
 * - un texto que nombra `piezometric_line_before` (W-08): la tabla de la línea de antes del desembalse;
 * - `NoValidSurface` por la grieta (`tension_crack_not_reached`, E15l-16): el control de la grieta, `/analysis/tension_crack`;
 * - `NoValidSurface` (error del motor) y `engine.invalid` (método sin superficie válida): la búsqueda, si el modelo busca,
 *   o la superficie fija en otro caso;
 * - `NoSurface`: el panel de superficie (el modelo no define ninguna).
 */
export function issueTargetFor(issue: Pick<Issue, 'path' | 'code'> & { text?: string }, doc: ModelDoc): IssueTarget | null {
  const byElement = agElementTarget(issue, doc);
  if (byElement) return byElement;
  // PUL-1 (W-08): un aviso que nombra la línea de antes del desembalse sin un puntero propio (sin puntero, o el de la colección) lleva a su tabla, no al método.
  if (typeof issue.text === 'string' && NAMES_LINE_BEFORE.test(issue.text) && (issue.path === null || issue.path === '' || issue.path === '/analysis/rapid_drawdown')) {
    const field = rapidDrawdownBeforeField(doc, undefined, undefined);
    if (field !== '/analysis/rapid_drawdown') return issueTarget(field, doc);
  }
  const byPath = issueTarget(issue.path, doc);
  if (byPath) return byPath;
  if (issue.path !== null && issue.path !== '') return null;
  switch (issue.code) {
    case 'NoValidSurface':
    case 'engine.invalid':
      // E15l-16: si la causa es la grieta de tracción, el control es la grieta y no la superficie ni la búsqueda.
      if (issue.code === 'NoValidSurface' && typeof issue.text === 'string' && isCrackNotReached(issue.text)) return issueTarget('/analysis/tension_crack', doc);
      return doc.analysis?.search ? issueTarget('/analysis/search', doc) : issueTarget('/analysis/surface', doc);
    case 'NoSurface':
      return issueTarget('/analysis', doc);
    default:
      return null;
  }
}
