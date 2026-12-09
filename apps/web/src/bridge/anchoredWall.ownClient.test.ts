// Riesgo de D2 para MB3-E (MB3-D3, paso 4): `clientEvaluator` cancela con `EngineClient.cancel()`, que termina el worker. Si el diálogo le pasara el cliente
// compartido del editor (`getEngineClient()`), «Cancelar» mataría el cálculo del editor. Por eso el diálogo crea su propio `EngineClient` y se lo inyecta. Estas
// pruebas fijan las dos mitades: `clientEvaluator` usa el cliente que recibe (y solo ese), y `anchoredWall.ts` lo documenta en su encabezado.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EngineClient, type PortEvent, type PortLike } from '../engine/client';
import type { Request } from '../engine/protocol';
import type { Model } from '../engine/types';
import { BridgeCancelledError, clientEvaluator } from './requiredShear03';

type Listener = (event: PortEvent) => void;

/** Un worker de prueba: guarda lo enviado, responde (o no) cada petición y anota si lo terminaron. */
function fakeWorker(reply: ((request: Request) => unknown) | null) {
  const sent: Request[] = [];
  const listeners: Listener[] = [];
  const port: PortLike & { terminated: boolean } = {
    terminated: false,
    postMessage(message) {
      sent.push(message);
      const answer = reply?.(message);
      if (answer !== undefined) queueMicrotask(() => listeners.forEach((l) => l({ data: answer })));
    },
    addEventListener(type, listener) {
      if (type === 'message') listeners.push(listener);
    },
    terminate() {
      port.terminated = true;
    },
  };
  return { port, sent };
}

const slope = { analysis: { methods: ['bishop'] } } as unknown as Model;
const answer = (request: Request): unknown => ({
  id: request.id,
  ok: true,
  result: JSON.stringify({ engine: 'ogs-core', results: [{ method: 'bishop', fos: 1.4, status: 'converged', iterations: 3, lambda: null, surface: { xc: 1, yc: 2, r: 3 }, slices: [], search: null, warnings: [] }] }),
  elapsed_ms: 1,
});

describe('clientEvaluator acepta un EngineClient inyectado (propio del diálogo)', () => {
  it('evalúa con el cliente que recibe: el talud llega a SU worker y no a otro', async () => {
    const own = fakeWorker(answer);
    const editor = fakeWorker(answer);
    const editorClient = new EngineClient(() => editor.port);
    const dialogClient = new EngineClient(() => own.port);
    const evaluate = clientEvaluator(dialogClient);
    const out = await evaluate(slope);
    expect(out).toEqual([{ method: 'bishop', fos: 1.4, status: 'converged' }]);
    expect(own.sent.map((r) => r.type)).toEqual(['analyze']);
    expect(own.sent[0]).toMatchObject({ payload: { modelJson: JSON.stringify(slope) } });
    expect(editor.sent).toEqual([]);
    editorClient.dispose();
    dialogClient.dispose();
  });

  it('cancelar termina el worker del cliente propio y deja intacto el del editor, con su cálculo pendiente', async () => {
    const editor = fakeWorker(null); // el editor está calculando y no ha respondido
    const editorClient = new EngineClient(() => editor.port);
    const editorPending = editorClient.analyze('{"editor":true}');
    const workers = [fakeWorker(null), fakeWorker(null)]; // el cliente propio recrea su worker al cancelar
    const dialogClient = new EngineClient(() => workers.shift()!.port);
    const first = (dialogClient as unknown as { port: PortLike & { terminated: boolean } }).port;
    const controller = new AbortController();
    const pending = clientEvaluator(dialogClient, controller.signal)(slope);
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(BridgeCancelledError);
    expect(first.terminated).toBe(true); // `EngineClient.cancel()` terminó el worker del diálogo...
    expect(editor.port.terminated).toBe(false); // ...y no el del editor
    // el cálculo del editor sigue pendiente: la cancelación del diálogo no lo rechazó
    let settled = false;
    void editorPending.then(() => (settled = true), () => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    editorClient.dispose();
    dialogClient.dispose();
    await expect(editorPending).rejects.toThrow('Cliente cerrado');
  });

  it('anchoredWall.ts documenta en su encabezado que el diálogo de MB3-E debe usar su propio EngineClient', () => {
    const text = readFileSync(new URL('./anchoredWall.ts', import.meta.url), 'utf8');
    const header = text.slice(0, text.indexOf('\nimport '));
    const start = header.indexOf('// REQUISITO PARA MB3-E');
    expect(start).toBeGreaterThanOrEqual(0);
    const lines = header.slice(start).split('\n');
    const end = lines.findIndex((line) => line === '//' || !line.startsWith('//')); // el párrafo termina en la primera línea `//` vacía
    const note = lines.slice(0, end).join('\n');
    expect(note).toMatch(/`EngineClient` propio/);
    expect(note).toMatch(/getEngineClient/);
    expect(note).toMatch(/cancel\(\)/);
    expect(note).toMatch(/termina/);
  });
});
