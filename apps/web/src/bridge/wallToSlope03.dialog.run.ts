// Sesión del puente 0.3 del diálogo «Revisar la estabilidad global» (MB3-E9 E-6). Lleva el `EngineClient` PROPIO del diálogo (lo crea al abrirse la
// sesión y lo libera con `dispose()` al cerrar), un cálculo a la vez con su `AbortController`, y traduce el final en un `Outcome`: `done`, `cancelled` o `error`.
//
// Por qué un cliente propio (`anchoredWall.ts`, REQUISITO PARA MB3-E): `clientEvaluator` cancela con `EngineClient.cancel()`, que termina el worker. Con el
// cliente compartido del editor (`getEngineClient()`), «Cancelar» mataría el análisis que el editor tenga en curso. Aquí `cancel()` solo toca el cliente de
// la sesión, y después de `dispose()` la cancelación no vuelve a crear un worker (`EngineClient.cancel()` lo recrea; `dispose()`, no).
//
// El cliente entra por inyección (`createClient`): el diálogo pasa el que crea el worker real (`WallToSlopeDialog03.tsx`) y las pruebas, workers falsos.

import type { EngineClient } from '../engine/client';
import { bridgeAnchoredWall, type BridgeAnchoredWallResult } from './anchoredWall';
import { clientEvaluator, type AnalyzeClient, type RequiredShearProgress } from './requiredShear03';
import { isCancelled, type BridgeInput } from './wallToSlope03.dialog';

/** Lo que la sesión necesita del cliente del motor: `analyze`, `cancel` y `dispose` (un `EngineClient`). */
export type SessionClient = Pick<EngineClient, 'analyze' | 'cancel' | 'dispose'> & AnalyzeClient;

export type Outcome = { kind: 'done'; result: BridgeAnchoredWallResult } | { kind: 'cancelled' } | { kind: 'error'; error: unknown };

export class BridgeSession {
  private readonly client: SessionClient;
  private controller: AbortController | null = null;
  private disposed = false;

  /** `createClient` crea el `EngineClient` propio del diálogo (un worker nuevo): se llama una vez, al abrir. */
  constructor(createClient: () => SessionClient) {
    this.client = createClient();
  }

  /** Hay un cálculo en curso. */
  get running(): boolean {
    return this.controller !== null;
  }

  /** Calcula (el cortante requerido con el motor, o el talud con el cortante dado). Un cálculo en curso se cancela antes. Nunca rechaza: dice cómo terminó. */
  async run(input: BridgeInput, report: unknown, onProgress: (progress: RequiredShearProgress) => void): Promise<Outcome> {
    if (this.disposed) return { kind: 'cancelled' };
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    const { signal } = controller;
    const client = this.client;
    // cancelar un cálculo cierra su worker y crea otro; tras `dispose()` ya no hay nada que recrear
    const guarded: AnalyzeClient = {
      analyze: (modelJson) => client.analyze(modelJson),
      cancel: () => {
        if (!this.disposed) client.cancel();
      },
    };
    try {
      const result = await bridgeAnchoredWall(input.doc, report, {
        ...input.options,
        required_shear: input.required === null ? null : { ...input.required, evaluate: clientEvaluator(guarded, signal), signal, onProgress },
      });
      return signal.aborted ? { kind: 'cancelled' } : { kind: 'done', result };
    } catch (error) {
      return signal.aborted || isCancelled(error) ? { kind: 'cancelled' } : { kind: 'error', error };
    } finally {
      if (this.controller === controller) this.controller = null;
    }
  }

  /** «Cancelar»: detiene el cálculo en curso (termina el worker propio y crea otro) y deja la sesión usable. */
  cancel(): void {
    this.controller?.abort();
  }

  /** Cierre del diálogo: cancela lo que esté en curso y libera el worker. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.client.dispose();
    this.controller?.abort();
  }
}
