// Paleta del Lienzo de la 0.3 (MB3-E9 E-5): colores de los estratos y de las componentes de la presión. Solo tokens de `styles/tokens.css` (los dos temas salen de
// ellos): `palette03.test.ts` los evalúa en claro y en oscuro y exige ≥ 3:1 (WCAG 1.4.11) sobre el fondo del lienzo y sobre la banda de cada estrato.
//
// 8 colores cíclicos. El estrato `i + 8` repite el color del `i` con un rayado (`hatchOf`: 1 = «/», 2 = «\», alternando), así dos estratos del mismo color nunca se
// confunden; el rótulo (número y nombre del estrato) va siempre. Las componentes de la presión llevan color y además patrón (diagonal, puntos, ondas).

export const STRATUM_COLORS = 8;

export interface Paint {
  /** Trazo y relleno de lo que se identifica por su color (bulbo, muestra de la leyenda). */
  solid: string;
  /** Relleno suave de una banda o un área, del mismo color sobre el fondo del lienzo. */
  tint: string;
}

const mixOnBackground = (color: string, share: number): string => `color-mix(in srgb, ${color} ${share}%, var(--canvas-bg))`;

const STRATUM_SOLIDS: readonly string[] = [
  'var(--canvas-selected)',
  'var(--canvas-surface)',
  'var(--canvas-reinforcement)',
  'var(--canvas-load)',
  'var(--ui-warn-ink)',
  'var(--canvas-axis-text)',
  'var(--canvas-joint)',
  'color-mix(in srgb, var(--canvas-seismic) 50%, var(--ui-info-ink))',
];

/** Cuánto del color hay en la banda de un estrato (el resto es el fondo): lo bastante para verla y para que el texto (4,5:1) se lea encima. */
const BAND_SHARE = 18;

export function stratumPaint(index: number): Paint {
  const solid = STRATUM_SOLIDS[((index % STRATUM_COLORS) + STRATUM_COLORS) % STRATUM_COLORS]!;
  return { solid, tint: mixOnBackground(solid, BAND_SHARE) };
}

/** Rayado del estrato: 0 en la primera vuelta de colores, 1 en la segunda, 2 en la tercera, y así alternando. */
export function hatchOf(index: number): 0 | 1 | 2 {
  const cycle = Math.floor(index / STRATUM_COLORS);
  return cycle === 0 ? 0 : cycle % 2 === 1 ? 1 : 2;
}

export type ComponentId = 'earth' | 'surcharge' | 'water';
export type ComponentPattern = 'diagonal' | 'dots' | 'waves';

export const COMPONENT_PAINT: Readonly<Record<ComponentId, Paint & { pattern: ComponentPattern }>> = {
  earth: { solid: 'var(--canvas-seismic)', tint: mixOnBackground('var(--canvas-seismic)', 22), pattern: 'diagonal' },
  surcharge: { solid: 'var(--ui-info-ink)', tint: mixOnBackground('var(--ui-info-ink)', 22), pattern: 'dots' },
  water: { solid: 'var(--canvas-piezo)', tint: mixOnBackground('var(--canvas-piezo)', 22), pattern: 'waves' },
};
