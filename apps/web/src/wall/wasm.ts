// Motor del diseño de muros en el hilo principal (MB-E14, sin worker). Llama a ogs_wall_wasm (crates/ogs-wall-wasm).
// El diseño es rápido (0,4 ms con las 45 alternativas del caso S1), así que no justifica un worker.
//
// Fallos, con el mismo criterio que engine/wasmEngine.ts: un texto es un error del documento (`EngineError`, p. ej.
// `InvalidDocument: ruta: mensaje`); un trap (`WebAssembly.RuntimeError`) o un valor que no es texto es fatal
// (`EngineFatalError`) y la siguiente llamada vuelve a cargar el módulo. Sin el archivo generado no hay motor simulado:
// la llamada rechaza con `WALL_MISSING_TEXT`. Generar el archivo con apps/web/scripts/build-wasm.sh.

import { EngineError, EngineFatalError } from '../engine/engine';
import { isFatalWasmError } from '../engine/wasmEngine';

/** Forma del módulo generado por wasm-bindgen --target web (ogs_wall_wasm.js). */
export interface WallModule {
  default(input?: unknown): Promise<unknown>;
  wall_design_json(input: string): string;
  wall_alternatives_csv(input: string): string;
  version(): string;
}

export type WallLoader = () => Promise<WallModule>;

export interface WallEngine {
  /** Versión del crate ogs-wall (p. ej. «0.7.0»). Fuerza la carga del módulo. */
  version(): Promise<string>;
  /** Documento .ogw.json en, informe JSON en. Rechaza con EngineError o EngineFatalError. */
  design(json: string): Promise<string>;
  /** Documento .ogw.json en, tabla de alternativas CSV (RFC 4180, CRLF) en. */
  alternativesCsv(json: string): Promise<string>;
}

export const WALL_MISSING_TEXT = 'El diseño de muros necesita el motor WASM (apps/web/scripts/build-wasm.sh).';

// Ruta relativa a este archivo (src/wall/) hacia src/wasm/ogs_wall_wasm.js.
const wallGlob = import.meta.glob('../wasm/ogs_wall_wasm.js') as Record<string, () => Promise<unknown>>;

/** Cargador a partir de un mapa de módulos (el de import.meta.glob). Sin módulo, rechaza con EngineError. */
export function wallLoaderFor(modules: Record<string, () => Promise<unknown>>): WallLoader {
  return () => {
    const paths = Object.keys(modules);
    if (paths.length === 0) return Promise.reject(new EngineError(WALL_MISSING_TEXT));
    return modules[paths[0]]() as Promise<WallModule>;
  };
}

/** Cargador real: el módulo generado por build-wasm.sh. */
export const defaultWallLoader: WallLoader = wallLoaderFor(wallGlob);

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return String(error);
}

/** Clasifica un fallo como createWasmEngine: ya clasificado, tal cual; texto, EngineError; el resto, fatal. */
function classify(error: unknown): Error {
  if (error instanceof EngineError || error instanceof EngineFatalError) return error;
  if (isFatalWasmError(error)) return new EngineFatalError(errorText(error));
  return new EngineError(errorText(error));
}

/** Motor de muros sobre un cargador concreto (inyectable para las pruebas). Inicializa una sola vez. */
export function createWallEngine(loader: WallLoader): WallEngine {
  let initialized: Promise<WallModule> | null = null;

  async function module(): Promise<WallModule> {
    initialized ??= (async () => {
      const mod = await loader();
      await mod.default();
      return mod;
    })();
    try {
      return await initialized;
    } catch (error) {
      initialized = null;
      throw classify(error);
    }
  }

  async function call<T>(invoke: (mod: WallModule) => T): Promise<T> {
    const mod = await module();
    try {
      return invoke(mod);
    } catch (error) {
      if (isFatalWasmError(error)) {
        // Tras un trap la instancia no es fiable: la siguiente llamada vuelve a cargar el módulo.
        initialized = null;
      }
      throw classify(error);
    }
  }

  return {
    version: () => call((mod) => mod.version()),
    design: (json: string) => call((mod) => mod.wall_design_json(json)),
    alternativesCsv: (json: string) => call((mod) => mod.wall_alternatives_csv(json)),
  };
}

/** Motor de muros de la aplicación. */
export const wallEngine: WallEngine = createWallEngine(defaultWallLoader);
