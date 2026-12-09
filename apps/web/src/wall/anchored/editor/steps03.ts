// Los seis pasos del editor del muro continuo anclado (MB3-E9 E-3) y el paso al que pertenece cada ruta del documento (mapa §2).
// Puro. No importa nada del núcleo: cada nombre que el chunk 0.3 toma de `wall/` cuesta pegamento en la ruta de muros.

import type { WallStep } from '../../state/steps';

/** Muro · Suelo · Agua y sobrecarga · Anclajes · Sección · Fondo, con las rutas que edita cada uno. Sección y Fondo son opcionales. */
export const STEPS03: readonly WallStep[] = [
  { id: 'muro', label: 'Muro', paths: ['meta', 'wall'], optional: false },
  { id: 'suelo', label: 'Suelo', paths: ['ground.strata'], optional: false },
  { id: 'agua', label: 'Agua y sobrecarga', paths: ['ground.water', 'ground.surcharge'], optional: false },
  { id: 'anclajes', label: 'Anclajes', paths: ['anchors'], optional: false },
  { id: 'seccion', label: 'Sección', paths: ['structure'], optional: true },
  { id: 'fondo', label: 'Fondo', paths: ['basal'], optional: true },
];

/** Segmentos de una ruta: `anchors.rows[1].depth` → `anchors`, `rows`, `1`, `depth`. */
export const segments03 = (path: string): string[] => path.split(/[.[\]]+/).filter(Boolean);

/** Rutas del documento que ningún campo del formulario edita (`wall.type` lo fija el tipo del documento). */
const NO_STEP = ['wall.type'];

/** Lo que `wall` guarda en el documento (los campos del paso Muro); el resto de `wall.*` es del informe del motor (`wall.beam`, `wall.moments`, `wall.section`…). */
const WALL_FIELDS = ['type', 'construction', 'height', 'profile_spacing', 'embedment', 'shear_capacity'];

/**
 * El paso que cubre la ruta (el prefijo más largo gana, por segmentos: `ground.strata` no cubre `ground.strataX`), o `null`:
 * la ruta vacía, `format`, `version`, `units`, `wall.type` y `optimization` no tienen paso.
 */
export function stepOfPath03(path: string): string | null {
  if (NO_STEP.includes(path)) return null;
  const segs = segments03(path);
  // Una ruta del informe (U-05): `wall.beam` es la viga continua, que el aviso de levantamiento manda corregir con la profundidad y la separación de las filas (Anclajes);
  // las demás (`wall.moments`, `wall.section`…) no son campos.
  if (segs[0] === 'wall' && segs[1] !== undefined && !WALL_FIELDS.includes(segs[1])) return segs[1] === 'beam' ? 'anclajes' : null;
  // La raíz `ground` (un error de esquema del bloque entero) va al primer paso del suelo; `ground.water` y `ground.surcharge` siguen en Agua (MB3-E14 C1-5).
  if (segs.length === 1 && segs[0] === 'ground') return 'suelo';
  let best: { id: string; length: number } | null = null;
  for (const step of STEPS03) {
    for (const prefix of step.paths) {
      const p = prefix.split('.');
      if (p.length <= segs.length && p.every((seg, i) => seg === segs[i]) && (best === null || p.length > best.length)) best = { id: step.id, length: p.length };
    }
  }
  return best?.id ?? null;
}
