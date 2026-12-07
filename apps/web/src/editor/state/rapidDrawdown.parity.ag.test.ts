// Paridad editor/motor del desembalse rápido (E20b §1, E20c, E20i; `drawdown::validate`): la tabla vive en parityCases.rapidDrawdown.ts.
//  1. siempre: el editor da el veredicto del motor y, si rechaza, su PRIMER error lleva el texto del motor;
//  2. siempre: cada texto existe en el código fuente del motor (`crates/ogs-core/src/drawdown.rs`), para que un cambio de redacción allí no pase
//     inadvertido mientras no se corra el binario;
//  3. con `OGS_BIN` apuntando a un `ogs` que conozca el desembalse (e6bec85b o posterior): el binario da el mismo veredicto y el mismo mensaje.
//       OGS_BIN=<ogs> npx vitest run src/editor/state/rapidDrawdown.parity.ag.test.ts
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openOgsJson } from '../../io/ogsJson';
import type { ModelDoc } from '../types';
import { RD_PARITY_CASES } from './parityCases.rapidDrawdown';
import { validateLocal } from './validateLocal';

const OGS_BIN = process.env.OGS_BIN;
const haveEngine = OGS_BIN !== undefined && existsSync(OGS_BIN);
const ENGINE_SOURCE = readFileSync(fileURLToPath(new URL('../../../../../crates/ogs-core/src/drawdown.rs', import.meta.url)), 'utf8');

function engineVerdict(model: unknown, bin: string = OGS_BIN as string): { verdict: 'accept' | 'reject' | 'crash'; message: string; out: string } {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-parity-rd-'));
  try {
    const file = join(dir, 'm.ogs.json');
    writeFileSync(file, JSON.stringify(model));
    const r = spawnSync(bin, ['analyze', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const out = `${r.stderr}${r.stdout}`;
    const first = out.trim().split('\n')[0] ?? '';
    if (r.status === 0) return { verdict: 'accept', message: '', out };
    const invalid = /^ogs: (InvalidModel|NoSurface): (.*)$/.exec(first);
    if (invalid) return { verdict: 'reject', message: invalid[2] ?? '', out };
    // Todo lo que no es el código 0 ni el rechazo del modelo (un stub, `NoValidSurface`, `Json`…; N-01) es `crash`: ningún caso de la tabla lo espera.
    return { verdict: 'crash', message: first, out };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// N-01 / J-obs-4: el veredicto no tolera un binario que no analiza. Solo el código 0 es «aceptó»; `InvalidModel` y `NoSurface` son rechazos del modelo; todo lo demás
// (un pánico de stub, `NoValidSurface`, `Json`…) es `crash` y hace fallar la prueba, también la de un caso válido.
describe.skipIf(process.platform === 'win32')('paridad editor/motor del desembalse rápido: engineVerdict no tolera un binario que no analiza', () => {
  const withFake = (stderr: string, status: number, run: (bin: string) => void): void => {
    const dir = mkdtempSync(join(tmpdir(), 'ogs-fake-rd-'));
    try {
      const bin = join(dir, 'ogs');
      writeFileSync(bin, `#!/bin/sh\necho "${stderr}" >&2\nexit ${status}\n`, { mode: 0o755 });
      run(bin);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  it.each([
    ["thread 'main' panicked at crates/ogs-core/src/pore.rs:1:1: not yet implemented: AG-W1a", 101],
    ['ogs: NoValidSurface: no hay superficie', 2],
    ['ogs: Json: expected value at line 1 column 1', 2],
    ['ogs: Algo: un error limpio cualquiera', 2],
  ])('un binario que dice «%s» es `crash`, no «aceptó»', (stderr, status) => {
    withFake(stderr, status, (bin) => expect(engineVerdict({}, bin).verdict).toBe('crash'));
  });
  it('el código 0 es «aceptó» y `InvalidModel` o `NoSurface` son un rechazo con su texto', () => {
    withFake('', 0, (bin) => expect(engineVerdict({}, bin).verdict).toBe('accept'));
    withFake('ogs: InvalidModel: el bbar del material debe estar en [0, 1]', 2, (bin) =>
      expect(engineVerdict({}, bin)).toMatchObject({ verdict: 'reject', message: 'el bbar del material debe estar en [0, 1]' }),
    );
    withFake('ogs: NoSurface: no hay superficie', 2, (bin) => expect(engineVerdict({}, bin).verdict).toBe('reject'));
  });
});

/** El modelo como documento del editor, sin pasar por los errores de apertura (la validación local es lo que se prueba). */
const docOf = (model: unknown): ModelDoc => openOgsJson(JSON.stringify(model)).doc as ModelDoc;
const errorsOf = (doc: ModelDoc): string[] => validateLocal(doc).filter((i) => i.severity === 'error').map((i) => i.text);

/** Un texto del motor con sus partes variables (`{}` de Rust) a un lado: lo que queda entre llaves no se busca en la fuente. */
const fixedPart = (message: string): string => message.split(/\d+(?:\.\d+)?|'dam'|"[a-z_]+"/)[0] ?? message;

describe('paridad editor/motor del desembalse rápido: la tabla', () => {
  it('no repite nombres y cubre aceptación y rechazo', () => {
    expect(new Set(RD_PARITY_CASES.map((c) => c.name)).size).toBe(RD_PARITY_CASES.length);
    expect(RD_PARITY_CASES.filter((c) => c.verdict === 'accept').length).toBeGreaterThanOrEqual(5);
    expect(RD_PARITY_CASES.filter((c) => c.verdict === 'reject').length).toBeGreaterThanOrEqual(20);
    for (const c of RD_PARITY_CASES) expect(c.verdict === 'reject', c.name).toBe(c.message !== undefined);
  });

  it('el texto fijo de cada rechazo existe en drawdown.rs', () => {
    for (const c of RD_PARITY_CASES) {
      if (c.message === undefined) continue;
      // La fuente parte los literales largos en líneas con `\` y los interpola con `{}`: se compara el primer tramo sin variables.
      const head = fixedPart(c.message).slice(0, 40);
      expect(ENGINE_SOURCE.replace(/\\"/g, '"').replace(/\\\n\s*/g, ''), c.name).toContain(head);
    }
  });
});

describe('paridad editor/motor del desembalse rápido: el editor', () => {
  describe.each(RD_PARITY_CASES)('$rule · $name', (c) => {
    it(`el editor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'} como el motor`, () => {
      const errors = errorsOf(docOf(c.model));
      expect(errors.length > 0 ? 'reject' : 'accept', errors.join(' | ')).toBe(c.verdict);
    });
    if (c.message !== undefined) {
      it('el primer error del editor es el mensaje del motor', () => {
        expect(errorsOf(docOf(c.model))[0]).toBe(c.message);
      });
    }
  });
});

describe.skipIf(!haveEngine)('paridad editor/motor del desembalse rápido: el binario OGS_BIN', () => {
  describe.each(RD_PARITY_CASES)('$rule · $name', (c) => {
    it(`el motor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'} y dice lo que dice la tabla`, () => {
      const r = engineVerdict(c.model);
      expect(r.verdict, r.out.slice(0, 300)).toBe(c.verdict);
      if (c.message !== undefined) expect(r.message).toBe(c.message);
    });
  });
});
