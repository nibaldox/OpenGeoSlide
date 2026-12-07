// Paridad editor/motor (E12j, R5-10): el editor y `ogs-core` deben aceptar y rechazar los mismos documentos.
// La tabla vive en parityCases.ts. Con OGS_BIN apuntando a un binario `ogs` real, cada caso se ejecuta también
// contra el motor y su veredicto debe coincidir con el de la tabla.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FAKE_ENGINE_FAILURES, withFakeEngine } from './fakeEngine.testutil';
import { PARITY_CASES } from './parityCases';
import { validateLocal } from './validateLocal';

const OGS_BIN = process.env.OGS_BIN;
const haveEngine = OGS_BIN !== undefined && existsSync(OGS_BIN);

function engineVerdict(doc: unknown, bin: string = OGS_BIN as string): { verdict: 'accept' | 'reject'; message: string } {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-parity-'));
  try {
    const file = join(dir, 'm.ogs.json');
    writeFileSync(file, JSON.stringify(doc));
    const r = spawnSync(bin, ['analyze', file], { encoding: 'utf8' });
    const out = `${r.stderr}${r.stdout}`;
    const message = out.trim().split('\n')[0] ?? '';
    // Rechazo de la validación: InvalidModel, NoSurface o JSON no válido. Un NoValidSurface no es un rechazo.
    const reject = r.status !== 0 && /InvalidModel|NoSurface|Json|json/.test(out);
    return { verdict: reject ? 'reject' : 'accept', message };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// N-02: el veredicto no tolera un binario que no analiza (stub, `NoValidSurface`…): solo el código 0 es «aceptó» y `InvalidModel`/`NoSurface` el rechazo del modelo.
describe.skipIf(process.platform === 'win32')('paridad editor/motor (E12j): engineVerdict no tolera un binario que no analiza', () => {
  it.each(FAKE_ENGINE_FAILURES)('un binario que dice «%s» (código %i) es `crash`, no «aceptó»', (stderr, status) => {
    withFakeEngine(stderr, status, (bin) => expect(engineVerdict({}, bin).verdict).toBe('crash'));
  });
  it('el código 0 es «aceptó» y `InvalidModel` o `NoSurface` son un rechazo', () => {
    withFakeEngine('', 0, (bin) => expect(engineVerdict({}, bin).verdict).toBe('accept'));
    withFakeEngine('ogs: InvalidModel: algo del modelo', 2, (bin) => expect(engineVerdict({}, bin).verdict).toBe('reject'));
    withFakeEngine('ogs: NoSurface: no hay superficie', 2, (bin) => expect(engineVerdict({}, bin).verdict).toBe('reject'));
  });
});

describe('paridad editor/motor (E12j)', () => {
  it('la tabla cubre los 4 casos de R5-10 y los de E12c, sin nombres repetidos', () => {
    expect(PARITY_CASES.filter((c) => c.from === 'R5-10')).toHaveLength(4);
    expect(PARITY_CASES.filter((c) => c.from === 'E12c').length).toBeGreaterThanOrEqual(10);
    expect(new Set(PARITY_CASES.map((c) => c.name)).size).toBe(PARITY_CASES.length);
  });

  describe.each(PARITY_CASES)('$name', (c) => {
    it(`el editor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'} como el motor`, () => {
      const errors = validateLocal(c.doc).filter((i) => i.severity === 'error');
      expect(errors.length > 0 ? 'reject' : 'accept').toBe(c.verdict);
      if (c.codes) expect([...new Set(errors.map((i) => i.code))]).toEqual(c.codes);
    });

    it.skipIf(!haveEngine)('el motor real da el veredicto de la tabla', () => {
      const r = engineVerdict(c.doc);
      expect(r.verdict, r.message).toBe(c.verdict);
    });
  });
});
