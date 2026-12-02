// Casos de verificación de muros (MB-E28): la forma de cada JSON de `verification/wall/cases/` y de lo que sale de evaluarlo.
// Sin importar nada de `wall/`: la vista de casos no arrastra la página de muros a su módulo (X6 §3.4).

/** Una magnitud publicada con la ruta de su valor en el informe JSON de `ogs wall`. */
export interface WallCaseCheck {
  id: string;
  /** Rótulo con la notación de subíndices de la app (`T_H1`, `σ′_1`). */
  label: string;
  /** Unidad del informe; vacía en una magnitud adimensional. */
  unit: string;
  /** Ruta al valor: puntos, `[n]` para una posición y `[clave=valor]` para el elemento con ese campo (ver `readPath`). */
  path: string;
  published: number;
  /** Tolerancia relativa del oráculo (no de la fuente). */
  tolerance: number;
  published_by: string;
  note?: string;
}

/** Una magnitud que el caso no publica, con el motivo. */
export interface WallCaseExcluded {
  id: string;
  label: string;
  unit: string;
  published?: number;
  reason: string;
}

export interface WallCase {
  id: string;
  title: string;
  /** Ruta, desde la raíz del repositorio, del `.ogw.json` de `apps/web/src/wall/examples/` (sin duplicarlo). */
  document: string;
  source: string;
  source_note: string;
  checks: WallCaseCheck[];
  excluded: WallCaseExcluded[];
  /** Nota bajo «Magnitudes publicadas que no se comparan» (MB-E31.10), p. ej. que en Das «Cumple» no valida la ficha. Opcional. */
  excluded_note?: string;
}

/** Resultado de una comprobación: lo calculado, la diferencia relativa con signo y el estado. */
export interface WallCheckOutcome {
  check: WallCaseCheck;
  calculated: number | null;
  /** (calculado − publicado) / publicado, o null si no hay valor. */
  diffRel: number | null;
  ok: boolean;
  /** Por qué no hay valor, si no lo hay. */
  message?: string;
}
