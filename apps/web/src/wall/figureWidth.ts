// Ancho de las figuras de la página de muros (MB-WD): el del contenedor, acotado a un intervalo legible. Puro: el `.tsx`
// mide el contenedor con ResizeObserver y le pasa el número. Las figuras se escalan con CSS (`.fig-svg`, 100 %) si el
// contenedor es más estrecho que el mínimo.

/** Ancho por omisión antes de medir el contenedor. */
export const FIGURE_DEFAULT_WIDTH_PX = 560;
/** Ancho mínimo que se pide a la figura (px CSS). */
export const FIGURE_MIN_WIDTH_PX = 280;
/** Ancho máximo: por encima, una sección a escala se lee peor que a 760 px. */
export const FIGURE_MAX_WIDTH_PX = 760;

/** Ancho que se pide a una figura para un contenedor de `containerPx` (px CSS, entero, dentro del intervalo). */
export function figureWidthPx(containerPx: number | null | undefined): number {
  if (containerPx === null || containerPx === undefined || !Number.isFinite(containerPx) || containerPx <= 0) {
    return FIGURE_DEFAULT_WIDTH_PX;
  }
  return Math.min(FIGURE_MAX_WIDTH_PX, Math.max(FIGURE_MIN_WIDTH_PX, Math.floor(containerPx)));
}
