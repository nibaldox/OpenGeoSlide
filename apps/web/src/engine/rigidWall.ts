// Rol explícito del muro rígido (MB-E35, formato 0.9): el valor de `materials[i].role` y las preguntas que la web le hace a una lista de materiales. Módulo puro y sin
// imports de la aplicación: lo leen el formato (`io/ogsJson.ts`), el motor simulado, los avisos y el criterio del muro (`bridge/rigidMaterial.ts`).

/** El único valor de `materials[i].role` (MB-E35.1). */
export const RIGID_WALL_ROLE = 'rigid_wall';

/** Lo que estas funciones miran de un material. */
export interface RoleCandidate {
  role?: unknown;
}

/** El material tiene un `role` (un `null` o la ausencia no cuentan: como cualquier `Option` del formato, y como `m.role.is_some()` del motor). */
export function hasRole(m: RoleCandidate): boolean {
  return m.role !== undefined && m.role !== null;
}

/** El material es el muro rígido por su rol explícito. */
export function isRigidWallRole(m: RoleCandidate): boolean {
  return m.role === RIGID_WALL_ROLE;
}

/**
 * ¿El documento está en el modo del rol? Sí si **algún** material tiene `role` (MB-E35.3): entonces el muro es solo el material con `role: "rigid_wall"`. Sin ningún rol, el
 * criterio heredado por propiedades o por identidad sigue como estaba.
 */
export function hasRoleMode(materials: readonly RoleCandidate[] | null | undefined): boolean {
  return (materials ?? []).some(hasRole);
}

// ───────── El aviso `rigid_wall_crossed` (MB-E35.2 y .7.a) ─────────

/** El código del aviso informativo del motor: el informe lleva solo el código; el texto, el nombre, {n} y {m} los calcula cada interfaz desde `slices[]`. */
export const RIGID_WALL_CROSSED = 'rigid_wall_crossed';

/** Lo que la regla mira de un material: su nombre y su rol. */
export interface RoleMaterial extends RoleCandidate {
  name: string;
}

/** Lo que la regla mira de una base del informe (`results[k].slices[]`). */
export interface CrossingSlice {
  weight: number;
  cohesion: number;
  tan_phi: number;
  /** Índice en `materials`. */
  material: number;
}

/** Lo que encontró un método cuya superficie pasa por el muro rígido. */
export interface RigidWallCrossing {
  /** Índice en `materials` del primer material **de la lista** con rol que la superficie cruza (no el primero en el espacio). */
  material: number;
  /** Su nombre. */
  name: string;
  /** {n}: bases de suelo en materiales con rol (todas, no solo las del nombrado). */
  crossed: number;
  /** {m}: bases de suelo del método. */
  total: number;
}

/**
 * Base inerte (aire): `weight == 0 && cohesion == 0 && tan_phi == 0` (`is_inert` de `ogs-core`). Es el único predicado de la web: lo usan el aviso `rigid_wall_crossed` (aquí) y el bloqueo
 * del FS (`bridge/wallReview.ts`, MB-E37.1). Una dovela aérea toma el `material` de la región que tiene debajo (`slicer.rs`), así que su índice no dice que la superficie cruce ese material.
 */
export function isInertSlice(s: Pick<CrossingSlice, 'weight' | 'cohesion' | 'tan_phi'>): boolean {
  return s.weight === 0 && s.cohesion === 0 && s.tan_phi === 0;
}

/**
 * El cruce del muro rígido por las bases de un método, con la misma regla que `ogs_core::rigid_wall::crossing` (MB-E35.7.a): una base es de suelo si no es inerte; es del muro
 * si su `material` es el índice de un material con `role: "rigid_wall"`; {n} cuenta las bases de suelo en todos los materiales con rol, {m} las de suelo del método y el nombre es el
 * del primer material de la lista con rol que la superficie cruza. `null` si ningún material tiene rol (siempre, en un modelo sin rol) o ninguna base de suelo cae en un muro.
 */
export function rigidWallCrossing(materials: readonly RoleMaterial[], slices: readonly CrossingSlice[]): RigidWallCrossing | null {
  if (!hasRoleMode(materials)) return null;
  let total = 0;
  let crossed = 0;
  let first: number | null = null;
  for (const slice of slices) {
    if (isInertSlice(slice)) continue;
    total += 1;
    const material = materials[slice.material];
    if (material !== undefined && isRigidWallRole(material)) {
      crossed += 1;
      first = first === null ? slice.material : Math.min(first, slice.material);
    }
  }
  return first === null ? null : { material: first, name: materials[first]!.name, crossed, total };
}

/** El texto del aviso (MB-E35.2). */
export function rigidWallCrossedText(c: Pick<RigidWallCrossing, 'name' | 'crossed' | 'total'>): string {
  return `La superficie pasa por el muro rígido «${c.name}» (${c.crossed} de ${c.total} bases): el FS de este método no vale para la estabilidad global; revise el modelo en el diseño de muros.`;
}

/** Sin el modelo (los materiales) no hay nombre ni conteos: el mismo aviso sin ellos. Solo lo ve quien pide los avisos de un resultado sin su documento. */
export const RIGID_WALL_CROSSED_GENERIC_TEXT =
  'La superficie pasa por el muro rígido: el FS de este método no vale para la estabilidad global; revise el modelo en el diseño de muros.';
