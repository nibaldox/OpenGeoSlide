import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EngineError, EngineFatalError } from '../engine/engine';
import { createWallEngine, WALL_MISSING_TEXT, wallLoaderFor, type WallModule } from './wasm';
import fhwaText from './examples/fhwa_ejemplo_1.ogw.json?raw';

/**
 * Módulo falso. Cada llamada a wall_design_json ejecuta el siguiente comportamiento de la cola (por defecto devuelve
 * `informe:<entrada>`). `loads` cuenta las cargas del módulo; `inits`, las llamadas a default(); una recarga tras un
 * fallo fatal incrementa ambos.
 */
function fakeLoader(behaviors: ((input: string) => string)[] = []) {
  const state = { loads: 0, inits: 0, calls: 0 };
  const loader = async (): Promise<WallModule> => {
    state.loads += 1;
    return {
      default: async () => {
        state.inits += 1;
        return undefined;
      },
      version: () => '0.7.0',
      wall_design_json: (input: string) => {
        const behavior = behaviors[state.calls] ?? ((text: string) => `informe:${text}`);
        state.calls += 1;
        return behavior(input);
      },
      wall_alternatives_csv: (input: string) => `csv:${input}`,
    };
  };
  return { loader, state };
}

function trap(message = 'unreachable') {
  return () => {
    throw new WebAssembly.RuntimeError(message);
  };
}

describe('createWallEngine: inicialización y llamadas', () => {
  it('inicializa el módulo una sola vez, aunque se llame varias veces', async () => {
    const { loader, state } = fakeLoader();
    const engine = createWallEngine(loader);
    await expect(engine.version()).resolves.toBe('0.7.0');
    await expect(engine.design('a')).resolves.toBe('informe:a');
    await expect(engine.alternativesCsv('b')).resolves.toBe('csv:b');
    expect(state.loads).toBe(1);
    expect(state.inits).toBe(1);
  });
});

describe('createWallEngine: clasificación de fallos (criterio de engine/wasmEngine)', () => {
  it('un error del documento (texto) es EngineError con el mismo texto y no recarga el módulo', async () => {
    const { loader, state } = fakeLoader([
      () => {
        throw 'InvalidDocument: wall.height: debe ser mayor que 0';
      },
    ]);
    const engine = createWallEngine(loader);
    const failure = await engine.design('{}').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(EngineError);
    expect(failure).not.toBeInstanceOf(EngineFatalError);
    expect((failure as Error).message).toBe('InvalidDocument: wall.height: debe ser mayor que 0');
    await expect(engine.design('x')).resolves.toBe('informe:x');
    expect(state.loads).toBe(1);
  });

  it('un WebAssembly.RuntimeError (trap) es fatal y la siguiente llamada vuelve a cargar el módulo', async () => {
    const { loader, state } = fakeLoader([trap('unreachable')]);
    const engine = createWallEngine(loader);
    await expect(engine.design('x')).rejects.toBeInstanceOf(EngineFatalError);
    await expect(engine.design('x')).resolves.toBe('informe:x');
    expect(state.loads).toBe(2);
    expect(state.inits).toBe(2);
  });

  it('un valor lanzado que no es texto es fatal', async () => {
    const { loader } = fakeLoader([
      () => {
        throw { code: 7 };
      },
    ]);
    const engine = createWallEngine(loader);
    const failure = await engine.design('x').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(EngineFatalError);
    expect((failure as Error).message).toBe('[object Object]');
  });

  it('un fallo al inicializar el módulo se clasifica igual y la siguiente llamada reintenta', async () => {
    let attempts = 0;
    const engine = createWallEngine(async () => {
      attempts += 1;
      if (attempts === 1) throw new WebAssembly.RuntimeError('unreachable');
      return { default: async () => undefined, version: () => '0.7.0', wall_design_json: (s: string) => s, wall_alternatives_csv: (s: string) => s };
    });
    await expect(engine.version()).rejects.toBeInstanceOf(EngineFatalError);
    await expect(engine.version()).resolves.toBe('0.7.0');
    expect(attempts).toBe(2);
  });
});

describe('wallLoaderFor: sin el módulo generado', () => {
  it('rechaza con EngineError y el mensaje que indica cómo generarlo', async () => {
    const failure = await wallLoaderFor({})().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(EngineError);
    expect((failure as Error).message).toBe('El diseño de muros necesita el motor WASM (apps/web/scripts/build-wasm.sh).');
    expect((failure as Error).message).toBe(WALL_MISSING_TEXT);
  });

  it('createWallEngine propaga ese mensaje sin inventar un informe', async () => {
    const engine = createWallEngine(wallLoaderFor({}));
    const failure = await engine.design(fhwaText).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(EngineError);
    expect((failure as Error).message).toBe(WALL_MISSING_TEXT);
  });
});

// Con el WASM generado (build-wasm.sh), el motor real reproduce T_H1 de FHWA. Sin él, la prueba se omite.
const wasmDir = fileURLToPath(new URL('../wasm/', import.meta.url));
const wasmJs = `${wasmDir}ogs_wall_wasm.js`;
const wasmBytes = `${wasmDir}ogs_wall_wasm_bg.wasm`;
const built = existsSync(wasmJs) && existsSync(wasmBytes);

describe('motor de muros real (WASM generado)', () => {
  it.skipIf(!built)('carga ogs_wall_wasm y reproduce T_H1 de FHWA a 0,5 % de 168', async () => {
    const engine = createWallEngine(async () => {
      const mod = (await import(/* @vite-ignore */ wasmJs)) as WallModule;
      const bytes = readFileSync(wasmBytes);
      return { ...mod, default: () => mod.default({ module_or_path: bytes }) };
    });
    const report = JSON.parse(await engine.design(fhwaText)) as { loads: { th: number[] } };
    expect(Math.abs(report.loads.th[0] - 168) / 168).toBeLessThanOrEqual(0.005);
    await expect(engine.version()).resolves.toMatch(/^\d+\.\d+\.\d+$/);
  });
});
