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
import { isImperialUnits } from './units';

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

// ───────── «Solo cambiar la etiqueta» de unidades (MB-E33.11.b; R-Q-02 y R-Q-03, manda sobre 10.e) ─────────

/** Con un sistema conocido: cambiar solo la etiqueta cambiaría la resistencia del muro (5000 kPa pasaría a leerse como 5000 psf) sin convertirla. */
const UNITS_CONVERT_TEXT = 'Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los valores».';
/** Con un sistema sin convención conocida (que el criterio cuenta como SI) no hay conversión: se fija «SI» primero, y desde ahí se convierte. */
const UNITS_SI_FIRST_TEXT = 'Cambie primero la etiqueta a «SI» (el muro ya cuenta en SI) y después use «Convertir los valores».';

/** El material del muro que ninguna región usa: no hay región que convertir, sino un material que quitar. */
function unitsUnusedText(name: string): string {
  return `El material «${name}» del muro sigue en la lista aunque ninguna región lo usa: quítelo en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».`;
}

/** Un material que pasaría a valer como el muro por el solo cambio de etiqueta (`created`). */
function unitsCreatesText(name: string): string {
  return `Cambiar solo la etiqueta haría que «${name}» valga c′ = 5000 kPa con φ′ = 45°, que está reservado al muro del puente: use «Convertir los valores».`;
}

/**
 * El texto de por qué «Solo cambiar la etiqueta» a `to` no se ofrece, o `null` si se ofrece. La decide el invariante (`protectionBreach`) sobre el
 * documento tal como quedaría con la etiqueta nueva y los mismos números (la misma función que usa el reductor), y además (MB-E33.11.d) se rechaza si
 * el cambio altera la cohesión en kPa de algún material del muro, aunque siga protegido por su id y su nombre: pasar entre SI (o un sistema sin
 * convención) e imperial. El texto dice qué hacer: convertir (sistema conocido), fijar «SI» primero (sistema sin convención), o quitar el material del
 * muro que ninguna región usa.
 */
export function unitsLabelRefusal(doc: Pick<ModelDoc, 'materials' | 'units' | 'regions'>, to: string): string | null {
  if ((doc.units ?? 'SI') === to) return null;
  const breach = protectionBreach(doc, { materials: doc.materials, units: to });
  const was = doc.materials ?? [];
  if (breach === 'created') {
    const m = was.find((x) => !isRigidMaterial(x, doc.units) && isRigidMaterial(x, to));
    return unitsCreatesText(m?.name ?? '');
  }
  // Los materiales del muro que el cambio desprotege o cuya resistencia en kPa cambiaría (la etiqueta imperial lee los mismos números como psf).
  const alters = isImperialUnits(doc.units) !== isImperialUnits(to);
  const lost = was.filter((m) => isRigidMaterial(m, doc.units) && (alters || !isRigidMaterial(m, to)));
  if (lost.length === 0) return null;
  const u = doc.units;
  if (u !== undefined && u !== null && u !== 'SI' && !isImperialUnits(u)) return UNITS_SI_FIRST_TEXT; // sin convención conocida
  const used = new Set((doc.regions ?? []).map((r) => r.material));
  const unused = lost.find((m) => !used.has(m.id));
  return unused !== undefined && !lost.some((m) => used.has(m.id)) ? unitsUnusedText(unused.name) : UNITS_CONVERT_TEXT;
}
