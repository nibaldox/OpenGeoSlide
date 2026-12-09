// Rótulos de los campos obligatorios del documento de muro (MB-E23, punto 1): una sola fuente para el formulario
// (WallForm.tsx, WallForm02.tsx) y para la lista de faltantes (`missingFields` en state/steps.ts). Puro: sin DOM.
// Solo están los campos que pueden faltar (obligatorios y condicionales); el resto de los rótulos vive en el formulario.
// Un campo sin rótulo aquí no puede aparecer en la lista: `fieldLabels.test.ts` lo verifica para los cuatro tipos.

import type { WallKind } from './types';

type Labels = Readonly<Record<string, string>>;

/** Muro berlinés anclado (`WallForm.tsx`). */
const BERLINES: Labels = {
  'meta.id': 'Identificador',
  'meta.title': 'Título',
  'ground.retained.unit_weight': 'Peso unitario γ',
  'ground.retained.friction_angle': 'Ángulo de fricción φ′',
  'ground.retained.cohesion': 'Cohesión c′',
  'ground.below_subgrade.unit_weight': 'Peso unitario γ',
  'ground.below_subgrade.friction_angle': 'Ángulo de fricción φ′',
  'ground.below_subgrade.cohesion': 'Cohesión c′',
  'wall.height': 'Altura de la excavación H',
  'wall.shaft_diameter': 'Diámetro de la perforación b',
  'wall.length': 'Longitud del muro L',
  'anchors.rows[0].depth': 'Profundidad de la fila 1, z₁',
  'anchors.rows[1].depth': 'Profundidad de la fila 2, z₂',
  'anchors.inclination': 'Inclinación θ bajo la horizontal',
  'anchors.spacing': 'Separación entre pilas s',
  'anchors.tendon.strand_smts': 'Carga de rotura especificada del torón SMTS',
  'anchors.bond.ultimate_transfer': 'Transferencia última q_u',
  'anchors.bond.factor_of_safety': 'Factor de seguridad del bulbo FS_b',
  'anchors.bond.min_length': 'Longitud mínima del bulbo',
  'anchors.bond.max_length': 'Longitud máxima del bulbo',
  'anchors.bond.length_step': 'Paso de redondeo del bulbo Δ_b',
  'anchors.min_cover': 'Recubrimiento mínimo del bulbo superior c_mín',
  'pile.steel_yield': 'Límite elástico del acero f_y',
  'pile.allowable_ratio': 'Fracción admisible en flexión r',
  'pile.radial_clearance': 'Holgura radial de la perforación',
  'pile.embedment.factor_of_safety': 'Factor de seguridad del pasivo FS_p',
  'pile.embedment.length_step': 'Paso de redondeo del empotramiento Δ_D',
  'optimization.spacing.from': 'Separación s: desde',
  'optimization.spacing.to': 'Separación s: hasta',
  'optimization.spacing.step': 'Separación s: paso',
  'optimization.inclination.from': 'Inclinación θ: desde',
  'optimization.inclination.to': 'Inclinación θ: hasta',
  'optimization.inclination.step': 'Inclinación θ: paso',
};

/** Muro en voladizo (`WallForm02.tsx`, `RetainingForm`). */
const VOLADIZO: Labels = {
  'meta.id': 'Identificador',
  'meta.title': 'Título',
  'wall.unit_weight': 'Peso unitario del concreto γ_c',
  'wall.stem.height': 'Altura del vástago h_v',
  'wall.stem.thickness': 'Espesor del vástago t',
  'wall.base.thickness': 'Espesor de la losa e',
  'wall.base.toe': 'Puntera',
  'wall.base.heel': 'Talón',
  'wall.key.depth': 'Profundidad de la llave',
  'wall.key.width': 'Ancho de la llave',
  'wall.key.offset': 'Distancia de la llave a la puntera',
  'ground.backfill.unit_weight': 'Peso unitario γ',
  'ground.backfill.friction_angle': 'Ángulo de fricción φ′',
  'ground.backfill.cohesion': 'Cohesión c′',
  'ground.foundation.unit_weight': 'Peso unitario γ',
  'ground.foundation.friction_angle': 'Ángulo de fricción φ′',
  'ground.foundation.cohesion': 'Cohesión c′',
  'ground.front_cover': 'Recubrimiento delante del muro',
  'interface.wall_friction_ratio': 'Razón δ_a/φ′',
  'interface.wall_friction': 'Ángulo δ_a',
  'interface.base_friction_ratio': 'Razón δ_b/φ′',
  'interface.base_friction': 'Ángulo δ_b',
  'seismic.kh.from': 'k_h: desde',
  'seismic.kh.to': 'k_h: hasta',
  'seismic.kh.step': 'k_h: paso',
  'seismic.kh.list': 'Valores de k_h (separados por «;»)',
  'stability.theories': 'Teorías de empuje',
};

/** Empuje sísmico (`WallForm02.tsx`, `EarthThrustForm`). */
const EMPUJE: Labels = {
  'meta.id': 'Identificador',
  'meta.title': 'Título',
  'wall.height': 'Altura del muro H',
  'ground.backfill.unit_weight': 'Peso unitario γ',
  'ground.backfill.friction_angle': 'Ángulo de fricción φ′',
  'ground.backfill.cohesion': 'Cohesión c′',
  'interface.wall_friction': 'Roce muro–relleno δ',
  'seismic.kh.from': 'k_h: desde',
  'seismic.kh.to': 'k_h: hasta',
  'seismic.kh.step': 'k_h: paso',
  'seismic.kh.list': 'Valores de k_h (separados por «;»)',
};

/** Tablestaca en voladizo (`WallForm02.tsx`, `SheetPileForm`). */
const TABLESTACA: Labels = {
  'meta.id': 'Identificador',
  'meta.title': 'Título',
  'wall.retained_height': 'Altura retenida H',
  'ground.soil.unit_weight': 'Peso unitario γ (sobre el nivel del agua)',
  'ground.soil.unit_weight_sat': 'Peso unitario saturado γ_sat',
  'ground.soil.friction_angle': 'Ángulo de fricción φ′',
  'ground.soil.cohesion': 'Cohesión c′',
  'ground.water.depth': 'Profundidad del nivel bajo el coronamiento',
};

const LABELS: Record<WallKind, Labels> = {
  soldier_pile_lagging: BERLINES,
  cantilever_retaining: VOLADIZO,
  earth_thrust: EMPUJE,
  cantilever_sheet_pile: TABLESTACA,
  anchored_wall: {}, // los rótulos de la 0.3 viven en el chunk diferido
};

/**
 * Rótulo de un campo del formulario de un tipo, tal como lo muestra el formulario. Sin rótulo, devuelve la ruta (el
 * formulario y la lista de faltantes no deberían llegar a ese caso: lo prueba `fieldLabels.test.ts`).
 */
export function fieldLabelOf(kind: WallKind, path: string): string {
  return LABELS[kind][path] ?? path;
}

/** Rutas con rótulo de un tipo (las que puede listar la lista de faltantes). */
export function labelledPaths(kind: WallKind): readonly string[] {
  return Object.keys(LABELS[kind]);
}

/**
 * Subsecciones del formulario con título propio dentro de un paso (el `<p className="wall-subhead">` de los estratos):
 * prefijo de ruta → título. El formulario pinta este título y la lista de faltantes agrupa por él, así un «Peso unitario γ»
 * del relleno no se confunde con el de la cimentación. Solo están las que el formulario titula.
 */
const SUBSECTIONS: Record<WallKind, readonly (readonly [prefix: string, title: string])[]> = {
  soldier_pile_lagging: [
    ['ground.retained', 'Estrato 1: retenido, sobre el fondo'],
    ['ground.below_subgrade', 'Estrato 2: bajo el fondo de la excavación'],
  ],
  cantilever_retaining: [
    ['ground.backfill', 'Estrato 1: relleno, detrás del muro'],
    ['ground.foundation', 'Estrato 2: cimentación, bajo la base'],
  ],
  earth_thrust: [['ground.backfill', 'Relleno']],
  cantilever_sheet_pile: [],
  anchored_wall: [],
};

/** Título de la subsección del formulario que contiene `path` (o que tiene ese prefijo), o `null` si el campo no está en una. */
export function subsectionOf(kind: WallKind, path: string): string | null {
  for (const [prefix, title] of SUBSECTIONS[kind]) {
    if (path === prefix || path.startsWith(`${prefix}.`)) return title;
  }
  return null;
}

/** Título de la subsección con ese prefijo de ruta, tal como la titula el formulario (el prefijo si el tipo no la tiene). */
export function subsectionTitle(kind: WallKind, prefix: string): string {
  return subsectionOf(kind, prefix) ?? prefix;
}
