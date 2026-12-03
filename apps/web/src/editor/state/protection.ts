// Invariante de la protección del material del muro (MB-E33.10.c; R-P-01 a R-P-04). El reductor la comprueba con el documento de antes y el de
// después de cada acción (no mira qué acción fue): así cubre `units/convert` (redondeos de ida y vuelta), la importación y cualquier acción futura.
//
//   `lost`    un material que era protegido (criterio de `bridge/rigidMaterial.ts`, con las unidades de su documento) sigue con el mismo id y ya no lo es;
//   `copy`    se agregó un material que es copia de uno protegido (mismos campos salvo el id y el nombre) sin serlo: el muro seguiría en el modelo sin
//             protección ni bloqueo, que es lo que hacían «Dividir región» y la conversión a imperial (RMF, lente P). Es el caso del modo heredado: en el modo con rol `copy` no se alcanza
//             desde la interfaz, porque ninguna acción clona el material con rol (`keepsWall` de «Dividir región» deja el mismo material en las dos partes) y un suelo nuevo de 5000/45 es válido
//             (MB-E35.3: no es una copia del muro, que ya no se reconoce por sus cifras);
//   `role`    MB-E35.3: el rol `rigid_wall` no se quita, no se cambia, no se crea y no se agrega a otro material (panel, paleta, pegado, importación que agrega, copia del material con rol).
//             Se mira antes que las demás: con el rol, la protección ya no depende de las cifras ni del id.
//   `created` MB-E33.10.d: un material es protegido ahora y no lo era (no existía, o existía como suelo): solo el puente crea el muro, y un suelo
//             tecleado con c′ = 5000 kPa y φ′ = 45° (o con el id y el nombre reservados) quedaría atrapado en solo lectura.
//             Con rol, un suelo de 5000/45 es válido (MB-E35.3); si se quita el último material con rol, ese suelo pasa a cumplir el criterio heredado y la invariante lo
//             sigue rechazando (`lastRoleCause`, MB-E37.2: el reductor nombra la causa).
// Quitar el material protegido (sin uso) o reasignar su región no rompe la invariante: el muro sale del modelo y el FS es el del otro material.

import { isRigidMaterial } from '../../bridge/rigidMaterial';
import { hasRole, hasRoleMode } from '../../engine/rigidWall';
import type { Material } from '../../engine/types';
import type { ModelDoc } from '../types';
import { deepEqual } from './docUtils';
import { isImperialUnits, isUnknownUnitsLabel } from './units';

export type ProtectionBreach = 'lost' | 'copy' | 'created' | 'role';

/** Lo que la invariante mira de un documento. */
export type ProtectionDoc = Pick<ModelDoc, 'materials' | 'units'>;

/** ¿El modelo tiene algún material protegido (el muro del puente)? */
export function hasProtectedMaterial(doc: ProtectionDoc): boolean {
  const list = doc.materials ?? [];
  return list.some((m) => isRigidMaterial(m, doc.units, list));
}

/** Mismos campos salvo el id y el nombre. */
function sameFields(a: Material, b: Material): boolean {
  return deepEqual({ ...a, id: '', name: '' }, { ...b, id: '', name: '' });
}

/** La primera violación de la invariante entre `before` y `after`, o `null` si se cumple. */
export function protectionBreach(before: ProtectionDoc, after: ProtectionDoc): ProtectionBreach | null {
  const was = before.materials ?? [];
  const now = after.materials ?? [];
  const wasById = new Map(was.map((m) => [m.id, m]));
  // MB-E35.3: el rol de cada material es el mismo antes y después (un `null` o la ausencia son lo mismo): nadie lo quita, lo cambia, lo crea en un material nuevo ni se lo agrega a otro.
  for (const m of now) {
    if ((wasById.get(m.id)?.role ?? null) !== (m.role ?? null)) return 'role';
  }
  const protectedBefore = was.filter((m) => isRigidMaterial(m, before.units, was));
  for (const p of protectedBefore) {
    const same = now.find((m) => m.id === p.id);
    if (same !== undefined && !isRigidMaterial(same, after.units, now)) return 'lost';
  }
  for (const m of now) {
    const old = wasById.get(m.id);
    if (isRigidMaterial(m, after.units, now)) {
      if (old === undefined || !isRigidMaterial(old, before.units, was)) return 'created';
    } else if (old === undefined && protectedBefore.some((p) => sameFields(p, m))) {
      return 'copy';
    }
  }
  return null;
}

/** MB-E37.2: lo que quitar el último material con rol dejaría atrapado: los muros que salen y los suelos que, sin rol, se leerían como el muro. */
export interface LastRoleCause {
  walls: string[];
  soils: string[];
}

/**
 * MB-E37.2 (R-S-02): ¿el cambio de `before` a `after` quita el último material con rol y otro material, que ya estaba en el documento, pasa entonces a cumplir el criterio heredado
 * (5000/45 en SI, o el id y el nombre reservados)? Es la causa del caso `created` que el reductor rechaza con un texto propio en lugar del genérico. `null` en cualquier otro caso
 * (un material nuevo con 5000/45, un archivo sin rol, un documento que conserva otro material con rol).
 */
export function lastRoleCause(before: ProtectionDoc, after: ProtectionDoc): LastRoleCause | null {
  const was = before.materials ?? [];
  const now = after.materials ?? [];
  if (!hasRoleMode(was) || hasRoleMode(now)) return null;
  const wasById = new Map(was.map((m) => [m.id, m]));
  const walls = was.filter((m) => hasRole(m) && !now.some((x) => x.id === m.id)).map((m) => m.name || m.id);
  const trapped = now.filter((m) => {
    const old = wasById.get(m.id);
    return isRigidMaterial(m, after.units, now) && !(old !== undefined && isRigidMaterial(old, before.units, was));
  });
  if (walls.length === 0 || trapped.length === 0 || trapped.some((m) => !wasById.has(m.id))) return null;
  return { walls, soils: trapped.map((m) => m.name || m.id) };
}

// ───────── «Solo cambiar la etiqueta» de unidades (MB-E33.11.b; R-Q-02 y R-Q-03, manda sobre 10.e) ─────────

/** Con un sistema conocido: cambiar solo la etiqueta cambiaría la resistencia del muro (5000 kPa pasaría a leerse como 5000 psf) sin convertirla. */
const UNITS_CONVERT_TEXT = 'Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los valores».';
/** Con un sistema sin convención conocida (que el criterio cuenta como SI) no hay conversión: se fija «SI» primero, y desde ahí se convierte. */
const UNITS_SI_FIRST_TEXT = 'Cambie primero la etiqueta a «SI» (el muro ya cuenta en SI) y después use «Convertir los valores».';

/** Los materiales del muro que ninguna región usa: no hay región que convertir, sino materiales que quitar (singular o plural, MB-E33.11.e.4). */
function unitsUnusedText(names: readonly string[]): string {
  const quoted = names.map((n) => `«${n}»`);
  const list = quoted.length === 1 ? quoted[0]! : `${quoted.slice(0, -1).join(', ')} y ${quoted[quoted.length - 1]!}`;
  const [subject, verb, quit] = names.length === 1 ? ['El material', 'sigue', 'ninguna región lo usa: quítelo'] : ['Los materiales', 'siguen', 'ninguna región los usa: quítelos'];
  return `${subject} ${list} del muro ${verb} en la lista aunque ${quit} en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».`;
}

/** Un material que pasaría a valer como el muro por el solo cambio de etiqueta (`created`); con un sistema sin convención no hay conversión (MB-E33.11.e.1). */
function unitsCreatesText(name: string, noConvention: boolean): string {
  const base = `Cambiar solo la etiqueta haría que «${name}» valga c′ = 5000 kPa con φ′ = 45°, que está reservado al muro del puente`;
  return noConvention ? `${base}; con un sistema sin convención no se pueden convertir los valores: cambie ese material en Materiales.` : `${base}: use «Convertir los valores».`;
}

/**
 * El texto de por qué «Solo cambiar la etiqueta» a `to` no se ofrece, o `null` si se ofrece. La decide el invariante (`protectionBreach`) sobre el
 * documento tal como quedaría con la etiqueta nueva y los mismos números (la misma función que usa el reductor), y además (MB-E33.11.d) se rechaza si
 * el cambio altera la cohesión en kPa de algún material del muro, aunque siga protegido por su id y su nombre: pasar entre SI (o un sistema sin
 * convención) e imperial. El texto dice qué hacer: convertir (sistema conocido), fijar «SI» primero (sistema sin convención), o quitar el material del
 * muro que ninguna región usa.
 */
export function unitsLabelRefusal(doc: Pick<ModelDoc, 'materials' | 'units' | 'regions'>, to: string): string | null {
  const noConvention = isUnknownUnitsLabel(doc.units);
  if ((isUnknownUnitsLabel(doc.units) || isImperialUnits(doc.units) ? doc.units : 'SI') === to) return null; // la misma etiqueta no es un cambio (vacío cuenta como SI)
  const breach = protectionBreach(doc, { materials: doc.materials, units: to });
  const was = doc.materials ?? [];
  if (breach === 'created') {
    const m = was.find((x) => !isRigidMaterial(x, doc.units, was) && isRigidMaterial(x, to, was));
    return unitsCreatesText(m?.name ?? '', noConvention);
  }
  // Los materiales del muro que el cambio desprotege o cuya resistencia en kPa cambiaría (la etiqueta imperial lee los mismos números como psf).
  const alters = isImperialUnits(doc.units) !== isImperialUnits(to);
  const lost = was.filter((m) => isRigidMaterial(m, doc.units, was) && (alters || !isRigidMaterial(m, to, was)));
  if (lost.length === 0) return null;
  if (noConvention) return UNITS_SI_FIRST_TEXT; // sin convención conocida
  const used = new Set((doc.regions ?? []).map((r) => r.material));
  return lost.every((m) => !used.has(m.id)) ? unitsUnusedText(lost.map((m) => m.name)) : UNITS_CONVERT_TEXT;
}
