// R15B-09: paridad de validateLocal con la CLI para non_circular cuando se omite analysis.methods (por defecto incluye bishop).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { VerificationCase } from '../../engine/types';
import { engineModel } from '../../io/ogsJson';
import { FAKE_ENGINE_FAILURES, withFakeEngine } from './fakeEngine.testutil';
import { validateLocal } from './validateLocal';

const OGS_BIN = process.env.OGS_BIN;
const haveEngine = OGS_BIN !== undefined && existsSync(OGS_BIN);
const v001Path = resolve(fileURLToPath(new URL('../../../../../verification/cases/V001-nc.json', import.meta.url)));

function loadV001Model() {
  const c = JSON.parse(readFileSync(v001Path, 'utf8')) as VerificationCase;
  return structuredClone(c.model);
}

function cliVerdict(doc: unknown, bin: string = OGS_BIN as string): { reject: boolean; verdict: 'accept' | 'reject' | 'crash'; output: string } {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-r15b09-'));
  try {
    const file = join(dir, 'm.ogs.json');
    writeFileSync(file, JSON.stringify(doc));
    const r = spawnSync(bin, ['analyze', file], { encoding: 'utf8' });
    const output = `${r.stderr}${r.stdout}`.trim();
    // Solo el código 0 es «aceptó»; el rechazo del modelo es `InvalidModel` o `NoSurface` en la primera línea; todo lo demás es `crash` (N-02).
    const verdict = r.status === 0 ? 'accept' : /^ogs: (InvalidModel|NoSurface): /.test(output) ? 'reject' : 'crash';
    return { reject: verdict === 'reject', verdict, output };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// N-02: el veredicto no tolera un binario que no analiza (stub, `NoValidSurface`…): solo el código 0 es «aceptó» y `InvalidModel`/`NoSurface` el rechazo del modelo.
describe.skipIf(process.platform === 'win32')('R15B-09: cliVerdict no tolera un binario que no analiza', () => {
  it.each(FAKE_ENGINE_FAILURES)('un binario que dice «%s» (código %i) es `crash`, no «aceptó»', (stderr, status) => {
    withFakeEngine(stderr, status, (bin) => expect(cliVerdict({}, bin).verdict).toBe('crash'));
  });
  it('el código 0 es «aceptó» y `InvalidModel` o `NoSurface` son un rechazo', () => {
    withFakeEngine('', 0, (bin) => expect(cliVerdict({}, bin).verdict).toBe('accept'));
    withFakeEngine('ogs: InvalidModel: algo del modelo', 2, (bin) => expect(cliVerdict({}, bin).verdict).toBe('reject'));
    withFakeEngine('ogs: NoSurface: no hay superficie', 2, (bin) => expect(cliVerdict({}, bin).verdict).toBe('reject'));
  });
});

describe('R15B-09: non_circular con analysis.methods omitido', () => {
  it('validateLocal rechaza non_circular cuando falta analysis.methods (por defecto bishop) y acepta con spencer', () => {
    const withoutMethods = loadV001Model();
    delete withoutMethods.analysis.methods;
    const errs = validateLocal(withoutMethods).filter((i) => i.severity === 'error');
    expect(errs.some((e) => e.path === '/analysis/methods' && e.text.includes('non_circular'))).toBe(true);

    const withSpencer = loadV001Model();
    withSpencer.analysis.methods = ['spencer'];
    expect(validateLocal(withSpencer).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it.skipIf(!haveEngine)('coincide con la CLI de ogs-core al rechazar sin methods y aceptar con spencer', () => {
    const withoutMethods = loadV001Model();
    delete withoutMethods.analysis.methods;
    const localRejects = validateLocal(withoutMethods).some((i) => i.severity === 'error');
    const cliNoMethods = cliVerdict(engineModel(withoutMethods));
    expect(cliNoMethods.verdict, cliNoMethods.output).toBe('reject');
    expect(localRejects).toBe(cliNoMethods.reject);

    const withSpencer = loadV001Model();
    withSpencer.analysis.methods = ['spencer'];
    const localAccepts = !validateLocal(withSpencer).some((i) => i.severity === 'error');
    const cliSpencer = cliVerdict(engineModel(withSpencer));
    expect(cliSpencer.verdict, cliSpencer.output).toBe('accept');
    expect(localAccepts).toBe(!cliSpencer.reject);
  });
});
