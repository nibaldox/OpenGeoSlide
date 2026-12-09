// Resumen de los datos de un caso de muro, leído del `.ogw.json` (tipo, geometría y suelo). Sin DOM. Los símbolos llevan «_»
// para el subíndice (se pintan con `Sub`). Un documento que no es de los cuatro tipos publicados da solo el tipo «sin tipo».
// Los rótulos son los del formulario del muro (MB-E30.2): los campos obligatorios, de `wall/fieldLabels.ts`; los pocos que el
// formulario escribe en línea están en `FORM_ONLY`, y `summary.test.ts` los compara con el formulario renderizado.

import { fieldLabelOf, subsectionTitle } from '../wall/fieldLabels';
import type { WallKind } from '../wall/types';

const TYPE_LABELS: Readonly<Record<string, string>> = {
  soldier_pile_lagging: 'Muro berlinés anclado',
  cantilever_retaining: 'Muro en voladizo',
  earth_thrust: 'Empuje sísmico',
  cantilever_sheet_pile: 'Tablestaca en voladizo',
  anchored_wall: 'Muro continuo anclado',
};

const numberFormat = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });
const n = (v: unknown): string => (typeof v === 'number' && Number.isFinite(v) ? numberFormat.format(v) : '—');
const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Rótulos del formulario que `fieldLabels.ts` no tiene (campos opcionales): el texto que el formulario escribe en cada uno. */
const FORM_ONLY: Readonly<Record<WallKind, Readonly<Record<string, string>>>> = {
  soldier_pile_lagging: { 'ground.surcharge': 'Sobrecarga uniforme q_s' },
  cantilever_retaining: { 'ground.surcharge': 'Sobrecarga uniforme q' },
  earth_thrust: { 'seismic.kv': 'Coeficiente vertical k_v' },
  cantilever_sheet_pile: { 'design.passive_factor_of_safety': 'Factor de seguridad del pasivo FS_p' },
  // Los rótulos del resumen de un caso 0.3. El formulario 0.3 es del chunk diferido de T1 y el resumen no lo importa (arrastraría la 0.3 a
  // este módulo): `summary.test.ts` compara los otros cuatro tipos con su formulario renderizado, y estos, con el documento.
  anchored_wall: {
    'wall.height': 'Altura del muro H',
    'wall.construction': 'Construcción',
    'ground.water': 'Agua',
    'ground.surcharge': 'Sobrecarga q',
    'anchors.rows': 'Filas de anclaje',
    'anchors.inclination': 'Inclinación θ',
    'anchors.spacing': 'Separación horizontal s',
    basal: 'Estabilidad de fondo',
  },
};

/** Rótulo de un campo, el del formulario del tipo. */
export const summaryLabel = (kind: WallKind, path: string): string => FORM_ONLY[kind][path] ?? fieldLabelOf(kind, path);

const SOIL = [
  ['unit_weight', ' kN/m³'],
  ['friction_angle', '°'],
  ['cohesion', ' kPa'],
] as const;

/** Rutas de campo que el resumen rotula, por tipo: las que `summary.test.ts` compara con el formulario. */
export const SUMMARY_PATHS: Readonly<Record<WallKind, readonly string[]>> = {
  soldier_pile_lagging: ['wall.height', 'anchors.rows[0].depth', 'anchors.rows[1].depth', 'anchors.inclination', 'anchors.spacing', ...SOIL.map(([k]) => `ground.retained.${k}`), 'ground.surcharge'],
  cantilever_retaining: ['wall.stem.height', 'wall.stem.thickness', 'wall.base.thickness', 'wall.base.toe', 'wall.base.heel', ...SOIL.map(([k]) => `ground.backfill.${k}`), 'ground.surcharge', 'wall.unit_weight'],
  earth_thrust: ['wall.height', ...SOIL.map(([k]) => `ground.backfill.${k}`), 'interface.wall_friction', 'seismic.kh.list', 'seismic.kv'],
  cantilever_sheet_pile: ['wall.retained_height', 'ground.water.depth', 'ground.soil.unit_weight', 'ground.soil.unit_weight_sat', 'ground.soil.friction_angle', 'design.passive_factor_of_safety'],
  anchored_wall: ['wall.height', 'wall.construction', 'ground.water', 'ground.surcharge', 'anchors.rows', 'anchors.inclination', 'anchors.spacing', 'basal'],
};

const CONSTRUCTION: Readonly<Record<string, string>> = { sheet_pile: 'tablestaca', secant_pile: 'pilotes secantes', diaphragm: 'muro pantalla' };
const BASAL_METHOD: Readonly<Record<string, string>> = { das_chang: 'Das-Chang', terzaghi: 'Terzaghi', bjerrum_eide: 'Bjerrum-Eide' };

export interface CaseSummary {
  /** Tipo de muro en español, o «Tipo de muro desconocido». */
  type: string;
  lines: string[];
}

export function summarizeDocument(text: string): CaseSummary {
  let doc: Record<string, unknown>;
  try {
    doc = obj(JSON.parse(text));
  } catch {
    return { type: 'Tipo de muro desconocido', lines: [] };
  }
  const wall = obj(doc.wall);
  const ground = obj(doc.ground);
  const type = TYPE_LABELS[String(wall.type)] ?? 'Tipo de muro desconocido';
  const lines: string[] = [];
  const kind = wall.type as WallKind;
  /** «Rótulo del formulario: valor unidad». */
  const f = (path: string, value: string, unit = ''): string => `${summaryLabel(kind, path)}: ${value}${unit}`;
  /** Un estrato: el título de su subsección del formulario y sus tres valores con el rótulo del formulario. */
  const soil = (base: string, s: Record<string, unknown>): string =>
    `${subsectionTitle(kind, base)}: ${SOIL.map(([k, unit]) => `${fieldLabelOf(kind, `${base}.${k}`)} = ${n(s[k])}${unit}`).join('; ')}`;
  switch (wall.type) {
    case 'soldier_pile_lagging': {
      const anchors = obj(doc.anchors);
      const rows = Array.isArray(anchors.rows) ? anchors.rows : [];
      lines.push(f('wall.height', n(wall.height), ' m'));
      rows.forEach((r, i) => lines.push(f(`anchors.rows[${i}].depth`, n(obj(r).depth), ' m')));
      lines.push(f('anchors.inclination', n(anchors.inclination), '°'));
      lines.push(f('anchors.spacing', n(anchors.spacing), ' m'));
      lines.push(soil('ground.retained', obj(ground.retained)));
      lines.push(f('ground.surcharge', n(ground.surcharge), ' kPa'));
      break;
    }
    case 'cantilever_retaining': {
      const stem = obj(wall.stem);
      const base = obj(wall.base);
      lines.push(f('wall.stem.height', n(stem.height), ' m'));
      lines.push(f('wall.stem.thickness', n(stem.thickness), ' m'));
      lines.push(f('wall.base.thickness', n(base.thickness), ' m'));
      lines.push(f('wall.base.toe', n(base.toe), ' m'));
      lines.push(f('wall.base.heel', n(base.heel), ' m'));
      lines.push(soil('ground.backfill', obj(ground.backfill)));
      lines.push(f('ground.surcharge', n(ground.surcharge), ' kPa'));
      lines.push(f('wall.unit_weight', n(wall.unit_weight), ' kN/m³'));
      break;
    }
    case 'earth_thrust': {
      const seismic = obj(doc.seismic);
      lines.push(f('wall.height', n(wall.height), ' m'));
      lines.push(soil('ground.backfill', obj(ground.backfill)));
      lines.push(f('interface.wall_friction', n(obj(doc.interface).wall_friction), '°'));
      lines.push(f('seismic.kh.list', Array.isArray(seismic.kh) ? seismic.kh.map(n).join('; ') : '—'));
      lines.push(f('seismic.kv', n(seismic.kv)));
      break;
    }
    case 'cantilever_sheet_pile': {
      const water = obj(ground.water);
      const s = obj(ground.soil);
      lines.push(f('wall.retained_height', n(wall.retained_height), ' m'));
      lines.push(f('ground.water.depth', n(water.depth), ' m'));
      lines.push(f('ground.soil.unit_weight', n(s.unit_weight), ' kN/m³'));
      lines.push(f('ground.soil.unit_weight_sat', n(s.unit_weight_sat), ' kN/m³'));
      lines.push(f('ground.soil.friction_angle', n(s.friction_angle), '°'));
      lines.push(f('design.passive_factor_of_safety', n(obj(doc.design).passive_factor_of_safety)));
      break;
    }
    case 'anchored_wall': {
      const anchors = obj(doc.anchors);
      const water = ground.water;
      const surcharge = obj(ground.surcharge);
      const strata = Array.isArray(ground.strata) ? ground.strata : [];
      const rows = Array.isArray(anchors.rows) ? anchors.rows : [];
      const basal = obj(doc.basal);
      lines.push(f('wall.height', n(wall.height), ' m'));
      lines.push(f('wall.construction', CONSTRUCTION[String(wall.construction)] ?? '—'));
      strata.forEach((s, i) => {
        const st = obj(s);
        const parts = [`γ = ${n(st.unit_weight)} kN/m³`, `φ′ = ${n(st.friction_angle)}°`, `c′ = ${n(st.cohesion)} kPa`];
        if (typeof st.undrained_strength === 'number') parts.push(`c_u = ${n(st.undrained_strength)} kPa`);
        lines.push(`Estrato ${i + 1} «${String(st.name ?? '')}»: ${parts.join('; ')}`);
      });
      if (water === 'none') lines.push(f('ground.water', 'ninguna'));
      else if (typeof water === 'object' && water !== null) {
        const w = obj(water);
        lines.push(f('ground.water', `napa a ${n(w.table_depth)} m${typeof w.excavation_depth === 'number' ? `; excavación a ${n(w.excavation_depth)} m` : ''}`));
      }
      if (typeof surcharge.pressure === 'number' && surcharge.pressure > 0) {
        const k = surcharge.coefficient;
        lines.push(f('ground.surcharge', n(surcharge.pressure), ` kPa (${k === 'ka' ? 'K_A' : k === 'k0' ? 'K_0' : `K = ${n(k)}`})`));
      }
      if (rows.length > 0) lines.push(f('anchors.rows', rows.map((r) => `${n(obj(r).depth)} m`).join('; ')));
      if (typeof anchors.inclination === 'number') lines.push(f('anchors.inclination', n(anchors.inclination), '°'));
      if (typeof anchors.spacing === 'number') lines.push(f('anchors.spacing', n(anchors.spacing), ' m'));
      if (typeof basal.method === 'string') {
        const parts = [BASAL_METHOD[basal.method] ?? '—', `B = ${n(basal.width)} m`];
        if (typeof basal.length === 'number') parts.push(`L = ${n(basal.length)} m`);
        if (typeof basal.nc === 'number') parts.push(`N_c = ${n(basal.nc)}`);
        parts.push(basal.condition === 'permanent' ? 'permanente' : 'temporal');
        lines.push(f('basal', parts.join(', ')));
      }
      break;
    }
    default:
      break;
  }
  return { type, lines };
}
