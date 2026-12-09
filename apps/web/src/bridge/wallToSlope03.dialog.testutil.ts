// Apoyo de pruebas del diálogo del puente 0.3 (MB3-E-T3): workers falsos para el `EngineClient` y un motor de taludes de mentira (FS = 1 + F / 400).
// No es código de la aplicación (el patrón `*.testutil.ts` lo excluyen las pruebas que recorren las fuentes).

import { EngineClient, type PortEvent, type PortLike } from '../engine/client';
import type { Request } from '../engine/protocol';
import { BridgeSession } from './wallToSlope03.dialog.run';

type Listener = (event: PortEvent) => void;

/** Un worker de prueba: `reply` contesta (o no: devuelve `undefined` y la respuesta queda retenida hasta `release`). */
export function fakeWorker(reply: ((request: Request, index: number) => unknown) | null) {
  const sent: Request[] = [];
  const listeners: Listener[] = [];
  const held: Request[] = [];
  const port: PortLike & { terminated: boolean } = {
    terminated: false,
    postMessage(message) {
      sent.push(message);
      const answer = reply?.(message, sent.length);
      if (answer !== undefined) queueMicrotask(() => listeners.forEach((l) => l({ data: answer })));
      else held.push(message);
    },
    addEventListener(type, listener) {
      if (type === 'message') listeners.push(listener);
    },
    terminate() {
      port.terminated = true;
    },
  };
  return { port, sent, held, deliver: (data: unknown) => listeners.forEach((l) => l({ data })) };
}

/** El motor de mentira: FS = 1 + F / 400 con F el cortante del muro del talud (el objetivo 1,3 da F = 120); Spencer un poco más alto que Bishop. */
export function answer(request: Request): unknown {
  if (request.type !== 'analyze') return { id: request.id, ok: true, result: '{}', elapsed_ms: 0 };
  const slope = JSON.parse((request.payload as { modelJson: string }).modelJson) as { analysis: { methods: string[] }; reinforcements: { force: number }[] };
  const fs = 1 + slope.reinforcements[0]!.force / 400;
  const results = slope.analysis.methods.map((method, i) => ({
    method,
    fos: fs + 0.01 * i,
    status: 'converged',
    iterations: 3,
    lambda: null,
    surface: { xc: 1, yc: 2, r: 3 },
    slices: [],
    search: null,
    warnings: [],
  }));
  return { id: request.id, ok: true, result: JSON.stringify({ engine: 'ogs-core', results }), elapsed_ms: 1 };
}


export const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export type FakeWorker = ReturnType<typeof fakeWorker>;

/** Workers falsos para el cliente propio del diálogo (`createClient`) y el worker del editor aparte (calculando, sin responder). */
export function engine(reply: ((request: Request, index: number) => unknown) | null = answer) {
  const editor = fakeWorker(null);
  const editorClient = new EngineClient(() => editor.port);
  const editorPending = editorClient.analyze('{"editor":true}');
  editorPending.catch(() => undefined); // dispose() al final de la prueba lo rechaza
  const workers: FakeWorker[] = [];
  const createClient = (): EngineClient =>
    new EngineClient(() => {
      const w = fakeWorker(reply);
      workers.push(w);
      return w.port;
    });
  return { editor, editorClient, editorPending, workers, createClient };
}

/** Lo mismo con una sesión del puente ya abierta sobre ese `createClient`. */
export function setup(reply: ((request: Request, index: number) => unknown) | null = answer) {
  const e = engine(reply);
  return { ...e, session: new BridgeSession(e.createClient) };
}

/** El cliente del editor sigue como estaba: su worker vivo, con su única petición pendiente. */
export async function expectEditorUntouched(s: Pick<ReturnType<typeof setup>, 'editor' | 'editorPending'>, expect: (v: unknown) => { toBe(x: unknown): void; toEqual(x: unknown): void }): Promise<void> {
  expect(s.editor.port.terminated).toBe(false);
  expect(s.editor.sent.map((r) => r.type)).toEqual(['analyze']);
  let settled = false;
  void s.editorPending.then(() => (settled = true), () => (settled = true));
  await Promise.resolve();
  expect(settled).toBe(false);
}
