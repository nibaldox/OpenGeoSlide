// Motor de muros de la vista de casos: se importa con import() al elegir «Muros», así que ni abrir el editor ni los casos de
// talud piden el código de muros ni su WASM (MB-E28 punto 2). Una sola carga por sesión de la página.

import type { WallEngine } from '../wall/wasm';

let loaded: Promise<WallEngine> | null = null;

export function loadWallEngine(): Promise<WallEngine> {
  loaded ??= import('../wall/wasm').then((m) => m.wallEngine);
  return loaded;
}

/** Corre el motor sobre el texto de un `.ogw.json` y devuelve el informe como objeto. Rechaza con el error del motor. */
export async function designDocument(documentText: string): Promise<unknown> {
  const engine = await loadWallEngine();
  return JSON.parse(await engine.design(documentText)) as unknown;
}
