// Binarios `ogs` falsos para fijar el clasificador de veredicto de las pruebas de paridad web/CLI (J-obs-4, N-01, N-02).
// Un clasificador solo cuenta «aceptó» con el código de salida 0; `InvalidModel` y `NoSurface` son el rechazo del modelo; todo lo demás es `crash`.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Un binario `sh` que escribe `stderr` y sale con `status`; se borra al volver `run`. */
export function withFakeEngine<T>(stderr: string, status: number, run: (bin: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-fake-engine-'));
  try {
    const bin = join(dir, 'ogs');
    const quoted = `'${stderr.replace(/'/g, `'\\''`)}'`;
    writeFileSync(bin, `#!/bin/sh\n${stderr === '' ? '' : `printf '%s\\n' ${quoted} >&2\n`}exit ${status}\n`, { mode: 0o755 });
    return run(bin);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Salidas de un motor que no analiza: ninguna es un «aceptó». `[texto de stderr, código de salida]`. */
export const FAKE_ENGINE_FAILURES: ReadonlyArray<readonly [string, number]> = [
  ["thread 'main' panicked at crates/ogs-core/src/pore.rs:1:1: not yet implemented: AG-W1a", 101],
  ['ogs: NoValidSurface: no hay superficie', 2],
  ['ogs: Algo: un error limpio cualquiera', 2],
];
