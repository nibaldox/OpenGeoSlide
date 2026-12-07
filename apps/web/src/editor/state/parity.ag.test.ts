// Paridad editor/motor de los materiales y las cargas de la v0.10 (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5, E20b §1, E20c §2-3; pista WEB-mat).
//
// La tabla vive en parityCases.ag.ts: un caso por regla, con el veredicto del motor y su mensaje exacto. Aquí se comprueba:
//  1. siempre: el editor da ese veredicto y, si rechaza, su PRIMER error lleva el texto del motor (el motor se detiene en el primero);
//  2. siempre: cada texto existe en el código fuente del motor (`pore.rs` y `drawdown.rs`), para que un cambio de redacción allí no pase inadvertido;
//  3. con `OGS_BIN` apuntando a un `ogs` que conozca la 0.10 (el de la integración): el binario da el mismo veredicto y el mismo mensaje. Un caso válido
//     pasa la validación y después llega a la física de W1a, que todavía es `todo!("AG-W1a")`: ese pánico cuenta como «aceptó».
//       OGS_BIN=<ogs de la integración> npx vitest run src/editor/state/parity.ag.test.ts

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AG_PARITY_CASES } from './parityCases.ag';
import { validateLocal } from './validateLocal';

const OGS_BIN = process.env.OGS_BIN;
const haveEngine = OGS_BIN !== undefined && existsSync(OGS_BIN);

interface EngineVerdict {
  verdict: 'accept' | 'reject' | 'crash';
  message: string;
  out: string;
}

function engineVerdict(doc: unknown): EngineVerdict {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-parity-ag-'));
  try {
    const file = join(dir, 'm.ogs.json');
    // El documento tal cual, sin pasar por `saveOgsJson`: el guardado del editor descarta un campo que una carga lineal no tiene.
    writeFileSync(file, JSON.stringify(doc));
    const r = spawnSync(OGS_BIN as string, ['analyze', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const out = `${r.stderr}${r.stdout}`;
    const first = out.trim().split('\n')[0] ?? '';
    if (r.status === 0) return { verdict: 'accept', message: '', out };
    const invalid = /^ogs: (InvalidModel|NoSurface): (.*)$/.exec(first);
    if (invalid) return { verdict: 'reject', message: invalid[2] ?? '', out };
    // La validación pasó y la física de W1a aún no existe: `not yet implemented: AG-W1a` (o 1b, 1c).
    if (/not yet implemented: AG-W/.test(out)) return { verdict: 'accept', message: '', out };
    if (/^ogs: [A-Za-z]+: /.test(first)) return { verdict: 'accept', message: first, out };
    return { verdict: 'crash', message: first, out };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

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
