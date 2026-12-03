// Criterio único del material «muro rígido» (MB-E33.1; R-W-01, R-W-06 y R-C-06). Lo comparten la revisión del muro (`wallReview.ts`: ¿alguna
// base de la superficie crítica está en el muro?) y el puente talud → muro (`slopeToWall.ts`: ¿este talud ya es un muro?), y el diagnóstico
// del editor (`validateLocal.ts`: un suelo con el id reservado). Puro y sin imports: el editor no debe cargar el mapeo de ningún puente, así
// que las constantes del puente muro → talud se repiten aquí y una prueba (`rigidMaterial.test.ts`) las ata a `rows.ts` y `wallToSlope.ts`.
//
// Un material es el muro rígido si
//   (a) tiene las propiedades que escribe el puente: c′ = `RIGID_COHESION` kPa y φ′ = `RIGID_FRICTION` (MB-E33.10.a: la cohesión se lleva a kPa con
//       las unidades del documento y el factor de `editor/state/units.ts`, con tolerancia relativa `RIGID_COHESION_TOLERANCE`; φ′ exacto), o
//   (b) tiene `id = "muro-rigido"` y `name = RIGID_NAME`.
// En imperial el muro convertido (104 427,17 psf) se reconoce y un material con c′ = 5000 psf (una roca) no (R-P-02, R-P-04). Por eso `isRigidMaterial`
// y `usesReservedId` reciben las unidades del documento en todos sus usos.
// Un material con `id = "muro-rigido"` que no cumple (a) ni (b) NO es muro: no bloquea, y el diagnóstico lo dice (`reservedIdText`).
//
// Dos modos (MB-E35.3): el criterio de arriba es el **heredado**, para los archivos anteriores al rol. Si **algún** material del documento tiene `role` (formato 0.9), el muro es SOLO el
// material con `role: "rigid_wall"`: un suelo con c′ = 5000 kPa y φ′ = 45° o con el id reservado no es muro, no se protege, no bloquea y no recibe la nota de MB-E33.1. `isRigidMaterial`
// es el predicado único de la aplicación y recibe la lista de materiales del documento para decidir el modo; `isLegacyRigidMaterial` es el criterio heredado, sin modo.
//
// Protección (MB-E33.9, R-E-01): en el editor un material que cumple el criterio no se cambia (`material/upsert` lo rechaza y el panel
// Materiales lo muestra solo para leer). Sin esa protección, renombrar el muro y después cambiar φ′ desde el panel lo dejaba sin identificar.
//
// Garantía declarada (`docs/limitaciones.md`, MB-E35.5): el muro es el material con `role: "rigid_wall"`, que solo crea el diseño de muros; en la aplicación no hay forma de quitarlo ni de
// crear otro. Un archivo editado a mano decide el modo (MB-E37.4): si quita el rol de todos los materiales, vuelve al criterio heredado (propiedades, o id con nombre); si agrega el rol a otro
// material, solo los materiales con rol son el muro y los demás se calculan como suelo, aunque tengan las propiedades o el id y el nombre del muro heredado. Solo quien quita el rol y además
// cambia las propiedades y la identidad modela otro material.
//
// Solo importa de `editor/state/units.ts` el factor y la detección de la etiqueta imperial (ese módulo solo importa tipos): una sola fuente de las
// unidades, sin repetir el factor aquí.
import { isImperialUnits, UNIT_FACTORS } from '../editor/state/units';
import { hasRoleMode, isRigidWallRole } from '../engine/rigidWall';

/** El `id` del material de la región rígida que crea el puente muro → talud (reservado). */
export const RIGID_MATERIAL_ID = 'muro-rigido';
/** Su nombre. */
export const RIGID_NAME = 'Muro (región rígida)';
/** Sus propiedades: la cohesión (kPa) y la fricción (°) de la región rígida. */
export const RIGID_COHESION = 5000;
export const RIGID_FRICTION = 45;
/** Tolerancia relativa de la cohesión en kPa (la ida y vuelta SI ⇄ imperial deja ~1e-16: sobra margen, y un valor tecleado distinto no se confunde). */
export const RIGID_COHESION_TOLERANCE = 1e-9;

/** Lo que el criterio mira de un material. */
export interface RigidCandidate {
  id: string;
  name?: string | null;
  /** La ley de resistencia: el criterio (a) solo vale para Mohr-Coulomb (ausente o `mohr_coulomb`; MB-E33.11.e.5). */
  model?: string | null;
  cohesion?: number | null;
  friction_angle?: number | null;
  /** El rol del material (v0.9): `"rigid_wall"` es el muro (MB-E35). Ausente o `null` no es rol. */
  role?: unknown;
}

/** Las unidades del documento (`doc.units`): una etiqueta imperial (`imperial`, `Imperial`, `imp…`) o cualquier otra, que cuenta como SI. */
export type RigidUnits = string | null | undefined;

/** La cohesión en kPa desde las unidades del documento (psf en imperial): el mismo factor que `convertDocUnits`. */
function cohesionInKPa(cohesion: number, units: RigidUnits): number {
  return isImperialUnits(units) ? cohesion / UNIT_FACTORS.stress : cohesion;
}

/** (a) Las propiedades del puente, en SI: c′ en kPa con tolerancia relativa y φ′ exacto, y solo en Mohr-Coulomb (R-R-05: otra ley con c′ y φ′ sobrantes no es el muro). */
function hasRigidProperties(m: RigidCandidate, units: RigidUnits): boolean {
  if (m.model !== undefined && m.model !== null && m.model !== 'mohr_coulomb') return false;
  const c = m.cohesion;
  if (typeof c !== 'number' || !Number.isFinite(c) || m.friction_angle !== RIGID_FRICTION) return false;
  return Math.abs(cohesionInKPa(c, units) - RIGID_COHESION) <= RIGID_COHESION_TOLERANCE * RIGID_COHESION;
}

/** El criterio heredado (MB-E33.1), sin modo: (a) por sus propiedades (con las unidades del documento) o (b) por su id y su nombre. Es el de los archivos anteriores al rol. */
export function isLegacyRigidMaterial(m: RigidCandidate, units: RigidUnits): boolean {
  return hasRigidProperties(m, units) || (m.id === RIGID_MATERIAL_ID && m.name === RIGID_NAME);
}

/**
 * El predicado único del muro rígido, en dos modos (MB-E35.3). `materials` es la lista de materiales del documento al que pertenece `m`: si algún material tiene `role`, el muro es solo el
 * que tiene `role: "rigid_wall"`; si ninguno lo tiene, el criterio heredado (`isLegacyRigidMaterial`) con las unidades del documento. Todos los llamadores usan este predicado.
 */
export function isRigidMaterial(m: RigidCandidate, units: RigidUnits, materials: readonly RigidCandidate[]): boolean {
  return hasRoleMode(materials) ? isRigidWallRole(m) : isLegacyRigidMaterial(m, units);
}

/** El material usa el id reservado sin ser el muro (R-W-06): un suelo que se llamó `muro-rigido`, o el muro con la identidad y las propiedades editadas. Solo en el modo heredado: con rol, un suelo es un suelo. */
export function usesReservedId(m: RigidCandidate, units: RigidUnits, materials: readonly RigidCandidate[]): boolean {
  return !hasRoleMode(materials) && m.id === RIGID_MATERIAL_ID && !isLegacyRigidMaterial(m, units);
}

/** El texto que acompaña al material protegido en el panel y en el aviso de un cambio rechazado (MB-E33.9). */
export const RIGID_PROTECTED_TEXT =
  'Este material representa el muro (región rígida del puente). Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';

/** MB-E35.3: la tarjeta del material con rol y el rechazo de cambiar sus cifras: es el muro rígido, lo crea el diseño de muros y no se edita aquí. */
export const RIGID_ROLE_PROTECTED_TEXT =
  'Este material es el muro rígido: lo crea el diseño de muros y no se edita aquí. Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';

/** MB-E35.3: el rechazo de toda acción que quite el rol, cree un material con rol, se lo agregue a otro material o duplique el material con rol. */
export const RIGID_ROLE_REFUSAL_TEXT = 'El rol de muro rígido solo lo crea el diseño de muros.';

/**
 * El texto del rechazo al crear el criterio a mano o volver protegido un material (MB-E33.10.d): solo el puente crea el muro. Un archivo abierto con un
 * material natural que cumple el criterio sigue tratándose como muro (límite documentado en `docs/limitaciones.md`).
 */
export const RIGID_RESERVED_TEXT = `c′ = ${RIGID_COHESION} kPa con φ′ = ${RIGID_FRICTION}° (o el id «${RIGID_MATERIAL_ID}» con el nombre «${RIGID_NAME}») está reservado al muro que crea el puente; use otro valor.`;

/** «A», «B» y «C»: los nombres entre comillas angulares, con «y» antes del último. */
function quotedList(names: readonly string[]): string {
  const quoted = names.map((n) => `«${n}»`);
  return quoted.length <= 1 ? (quoted[0] ?? '') : `${quoted.slice(0, -1).join(', ')} y ${quoted[quoted.length - 1]!}`;
}

/**
 * MB-E37.2: el rechazo de quitar el último material con rol (sin uso) cuando otro material pasaría entonces a cumplir el criterio heredado (c′ = 5000 kPa con φ′ = 45°, o el id y el
 * nombre reservados) y se leería como el muro (MB-E33.10.d). Nombra la causa: el muro que se quita y el suelo (o los suelos) que quedarían atrapados, singular y plural.
 */
export function lastRoleText(wall: string | readonly string[], soils: readonly string[]): string {
  const walls = typeof wall === 'string' ? [wall] : wall;
  const [verb, quit] = soils.length === 1 ? ['se leería', 'ese material'] : ['se leerían', 'esos materiales'];
  return `Sin ${quotedList(walls)} el modelo ya no tendría un material con rol, y ${quotedList(soils)} (c′ = ${RIGID_COHESION} kPa con φ′ = ${RIGID_FRICTION}°, o el id y el nombre reservados) ${verb} como el muro: cambie antes ${quit}.`;
}

/** El texto del diagnóstico (MB-E33.1). */
export function reservedIdText(name: string): string {
  return `El material «${name}» usa el identificador reservado «${RIGID_MATERIAL_ID}» pero no tiene las propiedades de la región rígida del puente; no se trata como muro.`;
}

/** Una nota por cada material de la lista que usa el id reservado sin ser el muro: su índice (para «Ir al campo») y el texto. */
export function reservedIdNotes(materials: readonly RigidCandidate[], units: RigidUnits): { index: number; text: string }[] {
  return materials.flatMap((m, index) => (usesReservedId(m, units, materials) ? [{ index, text: reservedIdText(m.name ?? m.id) }] : []));
}
