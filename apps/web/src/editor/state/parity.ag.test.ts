// Paridad editor/motor de los materiales y las cargas de la v0.10 (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5, E20b §1, E20c §2-3; pista WEB-mat).
//
// La tabla vive en parityCases.ag.ts: un caso por regla, con el veredicto del motor y su mensaje exacto. Aquí se comprueba:
//  1. siempre: el editor da ese veredicto y, si rechaza, su PRIMER error lleva el texto del motor (el motor se detiene en el primero);
//  2. siempre: cada texto existe en el código fuente del motor (`pore.rs` y `drawdown.rs`), para que un cambio de redacción allí no pase inadvertido;
//  3. con `OGS_BIN` apuntando a un `ogs` que conozca la 0.10 (el de la integración): el binario da el mismo veredicto y el mismo mensaje. Un caso válido
//     se analiza hasta el final: ningún stub `todo!("AG-W…")` queda en el motor, así que un pánico de ese tipo es `crash` y no «aceptó» (J-obs-4).
//       OGS_BIN=<ogs de la integración> npx vitest run src/editor/state/parity.ag.test.ts

import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AG_PARITY_CASES } from './parityCases.ag';
import { W3_PARITY_CASES, W3_VALID_BASES } from './parityCases.w3.ag';
import { validateLocal } from './validateLocal';

const OGS_BIN = process.env.OGS_BIN;
const haveEngine = OGS_BIN !== undefined && existsSync(OGS_BIN);

interface EngineVerdict {
  verdict: 'accept' | 'reject' | 'crash';
  message: string;
  out: string;
}

function engineVerdict(doc: unknown, bin: string = OGS_BIN as string): EngineVerdict {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-parity-ag-'));
  try {
    const file = join(dir, 'm.ogs.json');
    // El documento tal cual, sin pasar por `saveOgsJson`: el guardado del editor descarta un campo que una carga lineal no tiene.
    writeFileSync(file, JSON.stringify(doc));
    const r = spawnSync(bin, ['analyze', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const out = `${r.stderr}${r.stdout}`;
    const first = out.trim().split('\n')[0] ?? '';
    if (r.status === 0) return { verdict: 'accept', message: '', out };
    const invalid = /^ogs: (InvalidModel|NoSurface): (.*)$/.exec(first);
    if (invalid) return { verdict: 'reject', message: invalid[2] ?? '', out };
    // Ningún stub `todo!("AG-W…")` queda en el motor (J-obs-4) y ningún caso de la tabla termina en otro error limpio (`NoValidSurface`, `Json`…, N-01):
    // todo lo que no es el código 0 ni el rechazo del modelo es `crash` y falla la prueba.
    return { verdict: 'crash', message: first, out };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('paridad editor/motor de la v0.10: el veredicto del motor no tolera stubs (J-obs-4)', () => {
  // Un «motor» que se detiene en un stub de AG como los de AG-0 (`todo!("AG-W1a")`, código de salida 101).
  const fakeEngine = (stderr: string, status: number): { dir: string; bin: string } => {
    const dir = mkdtempSync(join(tmpdir(), 'ogs-fake-engine-'));
    const bin = join(dir, 'ogs');
    writeFileSync(bin, `#!/bin/sh\necho "${stderr}" >&2\nexit ${status}\n`);
    chmodSync(bin, 0o755);
    return { dir, bin };
  };
  it.each(['AG-W1a', 'AG-W1b', 'AG-W1c', 'AG-W2'])('un pánico de %s es un `crash`, no «aceptó»', (stub) => {
    const { dir, bin } = fakeEngine(`thread 'main' panicked at crates/ogs-core/src/pore.rs:1:1: not yet implemented: ${stub}`, 101);
    try {
      expect(engineVerdict({}, bin).verdict).toBe('crash');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  // N-01: un error limpio del motor que no es el rechazo del modelo (`InvalidModel`, `NoSurface`) tampoco es «aceptó»: la tabla no tiene ningún caso que termine en otro error.
  it.each([
    ['ogs: NoValidSurface: no hay superficie', 2],
    ['ogs: Json: expected value at line 1 column 1', 2],
    ['ogs: Algo: un error limpio cualquiera', 2],
  ])('un error limpio «%s» es un `crash`, no «aceptó»', (stderr, status) => {
    const { dir, bin } = fakeEngine(stderr, status);
    try {
      expect(engineVerdict({}, bin).verdict).toBe('crash');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('un error limpio del motor sigue siendo un rechazo, y un análisis completo un «aceptó»', () => {
    const rejecting = fakeEngine('ogs: InvalidModel: el bbar del material debe estar en [0, 1]', 2);
    const accepting = fakeEngine('', 0);
    try {
      expect(engineVerdict({}, rejecting.bin)).toMatchObject({ verdict: 'reject', message: 'el bbar del material debe estar en [0, 1]' });
      expect(engineVerdict({}, accepting.bin).verdict).toBe('accept');
    } finally {
      rmSync(rejecting.dir, { recursive: true, force: true });
      rmSync(accepting.dir, { recursive: true, force: true });
    }
  });
});

const firstError = (doc: Parameters<typeof validateLocal>[0]): string | undefined => validateLocal(doc).find((i) => i.severity === 'error')?.text;

describe('paridad editor/motor de la v0.10 (materiales y cargas): la tabla', () => {
  it('no repite nombres y cubre cada sección del contrato', () => {
    expect(new Set(AG_PARITY_CASES.map((c) => c.name)).size).toBe(AG_PARITY_CASES.length);
    for (const rule of ['F10.2', 'F10.3', 'F10.5', 'E20b', 'E20c', 'orden'] as const) {
      const cases = AG_PARITY_CASES.filter((c) => c.rule === rule);
      expect(cases.some((c) => c.verdict === 'reject'), `${rule}: algún rechazo`).toBe(true);
      if (rule !== 'orden' && rule !== 'E20c') expect(cases.some((c) => c.verdict === 'accept'), `${rule}: algún caso válido`).toBe(true);
    }
  });

  it('todo rechazo lleva el mensaje del motor, salvo el que rechaza el analizador del JSON', () => {
    expect(AG_PARITY_CASES.filter((c) => c.verdict === 'reject' && c.message === undefined).map((c) => c.name)).toEqual(['excess_pore_pressure en una carga lineal']);
    for (const c of AG_PARITY_CASES) if (c.verdict === 'accept') expect(c.message, c.name).toBeUndefined();
  });
});

describe('paridad editor/motor de la v0.10 (materiales y cargas): el editor', () => {
  describe.each(AG_PARITY_CASES)('$rule · $name', (c) => {
    it(`el editor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'} como el motor`, () => {
      const errors = validateLocal(c.doc).filter((i) => i.severity === 'error');
      expect(errors.length > 0 ? 'reject' : 'accept', errors.map((e) => e.text).join(' | ')).toBe(c.verdict);
    });
    if (c.message !== undefined) {
      it('el primer error del editor es el mensaje del motor', () => {
        expect(firstError(c.doc)).toBe(c.message);
      });
    }
  });
});

/** Las cadenas literales de un archivo Rust como expresiones regulares: cada `{…}` de un `format!` es un comodín y el resto es texto exacto. */
function rustMessagePatterns(source: string): RegExp[] {
  const out: RegExp[] = [];
  for (const m of source.matchAll(/"((?:[^"\\]|\\[\s\S])*)"/g)) {
    const text = (m[1] ?? '').replace(/\\\n\s*/g, '').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    const fixed = text.replace(/\{[^{}]*\}/g, '');
    if (fixed.length < 16) continue;
    const pattern = text
      .split(/\{[^{}]*\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.+');
    out.push(new RegExp(`^${pattern}$`));
  }
  return out;
}

describe('paridad editor/motor de la v0.10 (materiales y cargas): los textos están en el código fuente del motor', () => {
  const sources = ['pore.rs', 'drawdown.rs'].map((f) => fileURLToPath(new URL(`../../../../../crates/ogs-core/src/${f}`, import.meta.url)));
  const haveSource = sources.every((f) => existsSync(f));
  const patterns = haveSource ? sources.flatMap((f) => rustMessagePatterns(readFileSync(f, 'utf8'))) : [];
  const inSource = (message: string): boolean => patterns.some((p) => p.test(message));

  it.skipIf(!haveSource)('cada mensaje de la tabla sale de un `format!` de pore.rs o drawdown.rs', () => {
    expect(patterns.length).toBeGreaterThan(30);
    const missing = AG_PARITY_CASES.filter((c) => c.message !== undefined && !inSource(c.message)).map((c) => `${c.name}: ${c.message}`);
    expect(missing).toEqual([]);
  });

  it.skipIf(!haveSource)('la búsqueda no acepta un texto que el motor no tiene', () => {
    expect(inSource("el bbar del material 'm' debe estar en [0, 1], no 1.5")).toBe(true);
    expect(inSource("el bbar del material 'm' debe estar en [0, 2], no 1.5")).toBe(false);
    expect(inSource('materials[0].drawdown exige analysis.rapid_drawdown')).toBe(true);
    expect(inSource('materials[0].drawdown requiere analysis.rapid_drawdown')).toBe(false);
  });
});

describe.skipIf(!haveEngine)(`paridad editor/motor de la v0.10 (materiales y cargas): motor real (OGS_BIN, ${OGS_BIN})`, () => {
  describe.each(AG_PARITY_CASES)('$rule · $name', (c) => {
    it(`el motor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'}${c.message ? ' con el mismo mensaje' : ''}`, () => {
      const r = engineVerdict(c.doc);
      expect(r.verdict, r.out.slice(0, 400)).toBe(c.verdict);
      if (c.message !== undefined) expect(r.message).toBe(c.message);
    });
  });
});

// ── PUL-1 · W-06: líneas con nombre, grillas y referencias de los materiales ─────────────────────────────────────────────────────────────────────────────
// Los 40 inválidos de la revisión W (`parityCases.w3.ag.ts`). El primer error del editor es el texto del motor (que se detiene en el primero), también el de los
// ids y las reglas de las líneas y de las grillas, y el orden es el del motor: líneas y grillas antes que los materiales.

describe('paridad editor/motor de la v0.10 (líneas, grillas y referencias): la tabla', () => {
  it('son 40 inválidos con nombres únicos; cinco los rechaza el analizador del JSON y llevan su motivo', () => {
    expect(W3_PARITY_CASES).toHaveLength(40);
    expect(new Set(W3_PARITY_CASES.map((c) => c.name)).size).toBe(40);
    expect(W3_PARITY_CASES.filter((c) => c.exception !== undefined).map((c) => c.name)).toEqual([
      '11_hu_texto',
      '21_excess_en_carga_line',
      '26_rd_sin_method',
      '27_rd_method_desconocido',
      '35_rd_sin_linea_antes',
    ]);
    for (const c of W3_PARITY_CASES) expect((c.message === undefined) !== (c.exception === undefined), c.name).toBe(true);
  });
});

describe('paridad editor/motor de la v0.10 (líneas, grillas y referencias): el editor', () => {
  it.each(W3_VALID_BASES)('las bases válidas no tienen errores locales: $name', ({ doc }) => {
    expect(validateLocal(doc).filter((i) => i.severity === 'error').map((i) => i.text)).toEqual([]);
  });

  describe.each(W3_PARITY_CASES)('$rule · $name', (c) => {
    it('el editor rechaza como el motor', () => {
      expect(validateLocal(c.doc).some((i) => i.severity === 'error')).toBe(true);
    });
    if (c.message !== undefined) {
      it('el primer error del editor es el mensaje del motor', () => {
        expect(firstError(c.doc)).toBe(c.message);
      });
    }
  });

  it('una referencia rota de un material es un solo error del motor, con la pista en el detalle (W-07)', () => {
    for (const name of ['04_pz_inexistente', '05_grid_inexistente']) {
      const c = W3_PARITY_CASES.find((x) => x.name === name)!;
      const issues = validateLocal(c.doc).filter((i) => i.severity === 'error');
      expect(issues.map((i) => i.code), name).toEqual(['editor.out_of_range']);
      expect(issues[0]!.text).toBe(c.message);
      expect(issues[0]!.detail, name).toMatch(/panel de agua/);
    }
  });

  it('con el id «dry» en una línea, el id reservado va antes que la referencia rota del material (W-06 c)', () => {
    const c = W3_PARITY_CASES.find((x) => x.name === '06_pz_id_dry')!;
    expect(validateLocal(c.doc).filter((i) => i.severity === 'error').map((i) => i.code)).toEqual(['editor.piezometric_id', 'editor.out_of_range']);
  });
});

describe('paridad editor/motor de la v0.10 (líneas, grillas y referencias): los textos están en el código fuente del motor', () => {
  const sources = ['pore.rs', 'drawdown.rs', 'pore_grid.rs', 'loads.rs'].map((f) => fileURLToPath(new URL(`../../../../../crates/ogs-core/src/${f}`, import.meta.url)));
  const haveSource = sources.every((f) => existsSync(f));
  it.skipIf(!haveSource)('cada mensaje de la tabla sale de un `format!` del motor', () => {
    const patterns = sources.flatMap((f) => rustMessagePatterns(readFileSync(f, 'utf8')));
    const missing = W3_PARITY_CASES.filter((c) => c.message !== undefined && !patterns.some((p) => p.test(c.message as string))).map((c) => `${c.name}: ${c.message}`);
    expect(missing).toEqual([]);
  });
});

describe.skipIf(!haveEngine)(`paridad editor/motor de la v0.10 (líneas, grillas y referencias): motor real (OGS_BIN, ${OGS_BIN})`, () => {
  it.each(W3_VALID_BASES)('el motor acepta la base $name', ({ doc }) => {
    const r = engineVerdict(doc);
    expect(r.verdict, r.out.slice(0, 400)).toBe('accept');
  });

  describe.each(W3_PARITY_CASES)('$rule · $name', (c) => {
    it(`el motor rechaza${c.message !== undefined ? ' con el mismo mensaje' : ' (el analizador del JSON)'}`, () => {
      const r = engineVerdict(c.doc);
      expect(r.verdict, r.out.slice(0, 400)).toBe('reject');
      if (c.message !== undefined) expect(r.message).toBe(c.message);
      else expect(r.message).toMatch(/^el documento no coincide con el esquema/);
    });
  });
});
