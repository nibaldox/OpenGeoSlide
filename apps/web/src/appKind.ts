// Documento activo de la aplicación (MB-E20, modelo A fase 2): un talud (`EditorApp`) o un muro (`WallApp`), bajo la misma
// cabecera. Lógica pura, sin React ni DOM, para que `App` (la parte que siempre se descarga) no arrastre ni el editor ni el
// muro: solo importa tipos y las listas de tipos de muro de `wall/types`, que no tienen código de cálculo.

import type { WallToSlopeSeed } from './bridge/wallToSlope';
import { WALL_KINDS, type WallKind } from './wall/types';

export type AppKind = 'slope' | 'wall';

/** Subtítulo de la cabecera del talud (sin cambios desde la fase 0). */
export const SLOPE_SUBTITLE = 'Estabilidad de taludes 2D · equilibrio límite';
/** Subtítulo de la cabecera del muro antes de que `WallApp` diga su tipo. */
export const WALL_SUBTITLE = 'Diseño de muros';

/**
 * Títulos de los tipos de muro en la cabecera y en «Archivo ▸ Nuevo ▸ Muro». Son los mismos textos que `KIND_TITLES` de
 * `wall/form02.ts`: `App` no puede importar ese módulo sin que el talud descargue el código del muro. `appKind.test.ts`
 * comprueba que coinciden.
 */
export const WALL_TYPE_TITLES: Readonly<Record<WallKind, string>> = {
  soldier_pile_lagging: 'Muro berlinés anclado',
  cantilever_retaining: 'Muro en voladizo',
  earth_thrust: 'Empuje sísmico',
  cantilever_sheet_pile: 'Tablestaca en voladizo',
  anchored_wall: 'Muro continuo anclado',
};

// `WallInitial` se define una sola vez, en `wall/start.ts` (MB-E22.2): aquí solo se reexporta, sin código.
export type { WallInitial } from './wall/start';

/** Los dos modelos nuevos del talud que el muro pide: «Talud vacío» y «Talud simple…» (MB-E22.1). */
export type SlopeNew = 'empty' | 'simple';

/**
 * Lo que el muro pasa al talud (MB-E22.2): un `.ogs.json` abierto, o un modelo nuevo («Talud vacío», con el modelo vacío;
 * «Talud simple…», con el modelo vacío y el diálogo de talud simple abierto), o el talud que revisa la estabilidad global del
 * muro (MB-E27: `fromWall`, el modelo y su origen; solo datos, `import type`; MB-E32.4: con `wallText`, el texto del muro, para saber si es el
 * ejemplo canónico del catálogo). Nunca `null`: cada cambio dice qué abre.
 */
export type SlopeOpen = { text: string; fileName: string } | { newSlope: SlopeNew } | { fromWall: WallToSlopeSeed; wallText?: string };

/** El tipo que pide la URL: `?herramienta=muros` abre un muro; sin el parámetro, un talud (los enlaces viejos siguen valiendo). */
export function kindFromSearch(search: string): AppKind {
  return new URLSearchParams(search).get('herramienta') === 'muros' ? 'wall' : 'slope';
}

/** La query que refleja el tipo activo, con el resto de parámetros tal como venían (`''` si no queda ninguno). */
export function searchForKind(search: string, kind: AppKind): string {
  const params = new URLSearchParams(search);
  if (kind === 'wall') params.set('herramienta', 'muros');
  else params.delete('herramienta');
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** Subtítulo de la cabecera según el documento activo. `wallType`: `undefined` aún no informado, `null` tipo no admitido. */
export function headerSubtitle(kind: AppKind, wallType: WallKind | null | undefined): string {
  if (kind === 'slope') return SLOPE_SUBTITLE;
  if (wallType === undefined) return WALL_SUBTITLE;
  if (wallType === null) return `${WALL_SUBTITLE} · Tipo no admitido`;
  return `${WALL_SUBTITLE} · ${WALL_TYPE_TITLES[wallType]}`;
}

/**
 * ¿Es un `.ogw.json` (muro) el texto de un archivo abierto? Se detecta por `format` (`opengeoslide-wall`) y, sin `format`,
 * por `wall.type` con uno de los cuatro tipos. Cualquier otro texto (también el JSON no válido) sigue el camino del talud, que
 * da su propio mensaje.
 */
export function isWallDocumentText(text: string): boolean {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return false;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  const doc = raw as { format?: unknown; wall?: unknown };
  if (doc.format === 'opengeoslide-wall') return true;
  if (doc.format !== undefined) return false;
  const wall = doc.wall;
  if (typeof wall !== 'object' || wall === null || Array.isArray(wall)) return false;
  const type = (wall as { type?: unknown }).type;
  return typeof type === 'string' && (WALL_KINDS as readonly string[]).includes(type);
}
