// Motor de muros de la vista de casos: el módulo WASM generado (el mismo archivo que usa la página de muros) se pide con import()
// al elegir «Muros», así que ni abrir el editor ni los casos de talud piden el código de muros ni su WASM (MB-E28 punto 2).
// No pasa por `wall/wasm.ts`: importarlo desde aquí lo sacaría del chunk de muros y sumaría bytes a esa ruta (tope de MB-E28: 0 B).
// El módulo `ogs_wall_wasm.js` ya es un chunk propio; `default()` inicializa una sola vez aunque lo llamen los dos.

/** Lo que usan los casos del módulo generado por wasm-bindgen (`ogs_wall_wasm.js`). */
export interface WallGlue {
  default(input?: unknown): Promise<unknown>;
  wall_design_json(input: string): string;
  version(): string;
}

export const WALL_MISSING_TEXT = 'El diseño de muros necesita el motor WASM (apps/web/scripts/build-wasm.sh).';

const wallGlob = import.meta.glob('../wasm/ogs_wall_wasm.js') as Record<string, () => Promise<unknown>>;

let loaded: Promise<WallGlue> | null = null;

/** Carga e inicializa el motor, una sola vez por sesión de la página; si falla, la siguiente llamada lo intenta de nuevo. */
export function loadWallEngine(): Promise<WallGlue> {
  const [load] = Object.values(wallGlob);
  if (!load) return Promise.reject(new Error(WALL_MISSING_TEXT));
  loaded ??= (async () => {
    const glue = (await load()) as WallGlue;
    await glue.default();
    return glue;
  })().catch((error: unknown) => {
    loaded = null;
    throw error;
  });
  return loaded;
}

/** Corre el motor sobre el texto de un `.ogw.json` y devuelve el informe como objeto. Un texto del motor es un error del documento. */
export async function designDocument(documentText: string): Promise<unknown> {
  const glue = await loadWallEngine();
  return JSON.parse(glue.wall_design_json(documentText)) as unknown;
}
