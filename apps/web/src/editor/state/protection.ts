// Invariante de la protección del material del muro (MB-E33.10.c; R-P-01 a R-P-04). El reductor la comprueba con el documento de antes y el de
// después de cada acción (no mira qué acción fue): así cubre `units/convert` (redondeos de ida y vuelta), la importación y cualquier acción futura.
//
//   `lost`    un material que era protegido (criterio de `bridge/rigidMaterial.ts`, con las unidades de su documento) sigue con el mismo id y ya no lo es;
//   `copy`    se agregó un material que es copia de uno protegido (mismos campos salvo el id y el nombre) sin serlo: el muro seguiría en el modelo sin
//             protección ni bloqueo, que es lo que hacían «Dividir región» y la conversión a imperial (RMF, lente P);
//   `created` MB-E33.10.d: un material es protegido ahora y no lo era (no existía, o existía como suelo): solo el puente crea el muro, y un suelo
//             tecleado con c′ = 5000 kPa y φ′ = 45° (o con el id y el nombre reservados) quedaría atrapado en solo lectura.
// Quitar el material protegido (sin uso) o reasignar su región no rompe la invariante: el muro sale del modelo y el FS es el del otro material.

import { isRigidMaterial } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import type { ModelDoc } from '../types';
import { deepEqual } from './docUtils';

export type ProtectionBreach = 'lost' | 'copy' | 'created';

/** Lo que la invariante mira de un documento. */
export type ProtectionDoc = Pick<ModelDoc, 'materials' | 'units'>;

/** ¿El modelo tiene algún material protegido (el muro del puente)? */
export function hasProtectedMaterial(doc: ProtectionDoc): boolean {
  return (doc.materials ?? []).some((m) => isRigidMaterial(m, doc.units));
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
  const protectedBefore = was.filter((m) => isRigidMaterial(m, before.units));
  for (const p of protectedBefore) {
    const same = now.find((m) => m.id === p.id);
    if (same !== undefined && !isRigidMaterial(same, after.units)) return 'lost';
  }
  for (const m of now) {
    const old = wasById.get(m.id);
    if (isRigidMaterial(m, after.units)) {
      if (old === undefined || !isRigidMaterial(old, before.units)) return 'created';
    } else if (old === undefined && protectedBefore.some((p) => sameFields(p, m))) {
      return 'copy';
    }
  }
  return null;
}
