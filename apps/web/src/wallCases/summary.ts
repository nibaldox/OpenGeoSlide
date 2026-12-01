// Resumen de los datos de un caso de muro, leído del `.ogw.json` (tipo, geometría y suelo). Sin DOM. Los símbolos llevan «_»
// para el subíndice (se pintan con `Sub`). Un documento que no es de los cuatro tipos publicados da solo el tipo «sin tipo».

const TYPE_LABELS: Readonly<Record<string, string>> = {
  soldier_pile_lagging: 'Muro berlinés anclado',
  cantilever_retaining: 'Muro en voladizo',
  earth_thrust: 'Empuje sísmico',
  cantilever_sheet_pile: 'Tablestaca en voladizo',
};

const numberFormat = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });
const n = (v: unknown): string => (typeof v === 'number' && Number.isFinite(v) ? numberFormat.format(v) : '—');
const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export interface CaseSummary {
  /** Tipo de muro en español, o «Tipo de muro desconocido». */
  type: string;
  lines: string[];
}

function soil(label: string, s: Record<string, unknown>): string {
  return `${label}: γ = ${n(s.unit_weight)} kN/m³, φ′ = ${n(s.friction_angle)}°, c′ = ${n(s.cohesion)} kPa`;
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
  switch (wall.type) {
    case 'soldier_pile_lagging': {
      const anchors = obj(doc.anchors);
      const rows = Array.isArray(anchors.rows) ? anchors.rows.map((r) => n(obj(r).depth)) : [];
      lines.push(`Altura: ${n(wall.height)} m`);
      lines.push(`Anclajes: ${rows.length} filas, a ${rows.join(' y ')} m de profundidad`);
      lines.push(`Inclinación: ${n(anchors.inclination)}°; separación: ${n(anchors.spacing)} m`);
      lines.push(soil('Terreno retenido', obj(ground.retained)));
      lines.push(`Sobrecarga: ${n(ground.surcharge)} kPa`);
      break;
    }
    case 'cantilever_retaining': {
      const stem = obj(wall.stem);
      const base = obj(wall.base);
      lines.push(`Pantalla: altura ${n(stem.height)} m, espesor ${n(stem.thickness)} m`);
      lines.push(`Zapata: espesor ${n(base.thickness)} m, punta ${n(base.toe)} m, talón ${n(base.heel)} m`);
      lines.push(soil('Relleno', obj(ground.backfill)));
      lines.push(`Sobrecarga: ${n(ground.surcharge)} kPa; peso unitario del hormigón: ${n(wall.unit_weight)} kN/m³`);
      break;
    }
    case 'earth_thrust': {
      const seismic = obj(doc.seismic);
      lines.push(`Altura: ${n(wall.height)} m`);
      lines.push(soil('Relleno', obj(ground.backfill)));
      lines.push(`Fricción del muro: δ = ${n(obj(doc.interface).wall_friction)}°`);
      lines.push(`Sismo: k_h = ${Array.isArray(seismic.kh) ? seismic.kh.map(n).join('; ') : '—'}; k_v = ${n(seismic.kv)}`);
      break;
    }
    case 'cantilever_sheet_pile': {
      const water = obj(ground.water);
      const s = obj(ground.soil);
      lines.push(`Altura retenida: ${n(wall.retained_height)} m; nivel freático a ${n(water.depth)} m`);
      lines.push(`Suelo: γ = ${n(s.unit_weight)} kN/m³, γ_sat = ${n(s.unit_weight_sat)} kN/m³, φ′ = ${n(s.friction_angle)}°`);
      lines.push(`Factor de seguridad del pasivo: ${n(obj(doc.design).passive_factor_of_safety)}`);
      break;
    }
    default:
      break;
  }
  return { type, lines };
}
