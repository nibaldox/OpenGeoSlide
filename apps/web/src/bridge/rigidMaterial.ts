// Criterio único del material «muro rígido» (MB-E33.1; R-W-01, R-W-06 y R-C-06). Lo comparten la revisión del muro (`wallReview.ts`: ¿alguna
// base de la superficie crítica está en el muro?) y el puente talud → muro (`slopeToWall.ts`: ¿este talud ya es un muro?), y el diagnóstico
// del editor (`validateLocal.ts`: un suelo con el id reservado). Puro y sin imports: el editor no debe cargar el mapeo de ningún puente, así
// que las constantes del puente muro → talud se repiten aquí y una prueba (`rigidMaterial.test.ts`) las ata a `rows.ts` y `wallToSlope.ts`.
//
// Un material es el muro rígido si
//   (a) tiene exactamente las propiedades que escribe el puente (c′ = `RIGID_COHESION` y φ′ = `RIGID_FRICTION`, comparación exacta), o
//   (b) tiene `id = "muro-rigido"` y `name = RIGID_NAME`.
// Un material con `id = "muro-rigido"` que no cumple (a) ni (b) NO es muro: no bloquea, y el diagnóstico lo dice (`reservedIdText`).
//
// Garantía declarada (MB-E33.1, `docs/limitaciones.md`): la protección cubre los documentos del puente editados en la aplicación y los
// archivos editados a mano que conservan el id con el nombre, o las propiedades; quien cambia a la vez las propiedades y la identidad del
// material modela otro material, y la aplicación no puede saber que era el muro.

/** El `id` del material de la región rígida que crea el puente muro → talud (reservado). */
export const RIGID_MATERIAL_ID = 'muro-rigido';
/** Su nombre. */
export const RIGID_NAME = 'Muro (región rígida)';
/** Sus propiedades: la cohesión (kPa) y la fricción (°) de la región rígida. */
export const RIGID_COHESION = 5000;
export const RIGID_FRICTION = 45;

/** Lo que el criterio mira de un material. */
export interface RigidCandidate {
  id: string;
  name?: string | null;
  cohesion?: number | null;
  friction_angle?: number | null;
}

/** (a) Las propiedades exactas del puente. */
function hasRigidProperties(m: RigidCandidate): boolean {
  return m.cohesion === RIGID_COHESION && m.friction_angle === RIGID_FRICTION;
}

/** El material del muro rígido: (a) por sus propiedades o (b) por su id y su nombre. */
export function isRigidMaterial(m: RigidCandidate): boolean {
  return hasRigidProperties(m) || (m.id === RIGID_MATERIAL_ID && m.name === RIGID_NAME);
}

/** El material usa el id reservado sin ser el muro (R-W-06): un suelo que se llamó `muro-rigido`, o el muro con la identidad y las propiedades editadas. */
export function usesReservedId(m: RigidCandidate): boolean {
  return m.id === RIGID_MATERIAL_ID && !isRigidMaterial(m);
}

/** El texto del diagnóstico (MB-E33.1). */
export function reservedIdText(name: string): string {
  return `El material «${name}» usa el identificador reservado «${RIGID_MATERIAL_ID}» pero no tiene las propiedades de la región rígida del puente; no se trata como muro.`;
}

/** Una nota por cada material de la lista que usa el id reservado sin ser el muro: su índice (para «Ir al campo») y el texto. */
export function reservedIdNotes(materials: readonly RigidCandidate[]): { index: number; text: string }[] {
  return materials.flatMap((m, index) => (usesReservedId(m) ? [{ index, text: reservedIdText(m.name ?? m.id) }] : []));
}
