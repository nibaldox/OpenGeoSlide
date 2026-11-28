// Paridad editor/motor de las reglas de la v0.8 (briefs/07_CONTRATOS_M1.md F8.1 a F8.7 y E18b; brief M1-1 W-A, punto 7).
//
// La tabla vive en parityCases.v08.ts: un caso por regla, con el veredicto del motor y su mensaje exacto. Aquí se comprueba:
//  1. siempre: el editor da ese veredicto y, si rechaza, su PRIMER error lleva el texto del motor (el motor se detiene en el primero);
//  2. siempre: cada texto existe en el código fuente del motor (`crates/ogs-core/src/loads.rs`), para que un cambio de redacción allí no pase
//     inadvertido mientras no se corra el binario;
//  3. con `OGS_V08_ENGINE` definido y `OGS_BIN` apuntando a un `ogs` que conozca la 0.8: el binario da el mismo veredicto y el mismo mensaje.
//     El motor de referencia (v0.6.0) rechaza la versión "0.8" entera, por eso esta parte no corre solo con `OGS_BIN`:
//       OGS_V08_ENGINE=1 OGS_BIN=<ogs con la 0.8> pnpm test

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { V08_PARITY_CASES } from './parityCases.v08';
import { validateLocal } from './validateLocal';

const OGS_BIN = process.env.OGS_BIN;
const haveV08Engine = process.env.OGS_V08_ENGINE !== undefined && OGS_BIN !== undefined && existsSync(OGS_BIN);

interface EngineVerdict {
  /** `crash`: el proceso terminó sin un error del motor (un pánico, una señal). No es ni aceptar ni rechazar. */
  verdict: 'accept' | 'reject' | 'crash';
  /** Mensaje del rechazo sin el prefijo «ogs: InvalidModel: ». */
  message: string;
  out: string;
}

function engineVerdict(doc: unknown): EngineVerdict {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-parity-v08-'));
  try {
    const file = join(dir, 'm.ogs.json');
    writeFileSync(file, JSON.stringify(doc));
    const r = spawnSync(OGS_BIN as string, ['analyze', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const out = `${r.stderr}${r.stdout}`;
    const first = out.trim().split('\n')[0] ?? '';
    if (r.status === 0) return { verdict: 'accept', message: '', out };
    const invalid = /^ogs: (InvalidModel|NoSurface): (.*)$/.exec(first);
    if (invalid) return { verdict: 'reject', message: invalid[2] ?? '', out };
    // Otro error del motor con su código (NoValidSurface, por ejemplo): la validación pasó.
    if (/^ogs: [A-Za-z]+: /.test(first)) return { verdict: 'accept', message: first, out };
    return { verdict: 'crash', message: first, out };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const firstError = (doc: Parameters<typeof validateLocal>[0]): string | undefined => validateLocal(doc).find((i) => i.severity === 'error')?.text;

describe('paridad editor/motor de la v0.8: la tabla', () => {
  it('no repite nombres y cubre cada sección del contrato', () => {
    expect(new Set(V08_PARITY_CASES.map((c) => c.name)).size).toBe(V08_PARITY_CASES.length);
    for (const rule of ['F8.1', 'F8.2', 'F8.3', 'F8.4', 'F8.5', 'F8.6', 'F8.7', 'E18b', 'orden'] as const) {
      const cases = V08_PARITY_CASES.filter((c) => c.rule === rule);
      expect(cases.some((c) => c.verdict === 'reject'), `${rule}: algún rechazo`).toBe(true);
      if (rule !== 'orden') expect(cases.some((c) => c.verdict === 'accept'), `${rule}: algún caso válido`).toBe(true);
    }
  });

  it('todo rechazo lleva el mensaje del motor, salvo los que rechaza el analizador del JSON', () => {
    const withoutMessage = V08_PARITY_CASES.filter((c) => c.verdict === 'reject' && c.message === undefined).map((c) => c.name);
    expect(withoutMessage).toEqual(['familia sin dip_direction', 'familia con dip_direction desconocido', 'junta con una ley que no existe', 'estado de resistencia que no existe']);
    for (const c of V08_PARITY_CASES) if (c.verdict === 'accept') expect(c.message, c.name).toBeUndefined();
  });
});

describe('paridad editor/motor de la v0.8: el editor', () => {
  describe.each(V08_PARITY_CASES)('$rule · $name', (c) => {
    it(`el editor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'} como el motor`, () => {
      const errors = validateLocal(c.doc).filter((i) => i.severity === 'error');
      expect(errors.length > 0 ? 'reject' : 'accept', errors.map((e) => e.text).join(' | ')).toBe(c.verdict);
    });

    // Solo los casos con mensaje tienen algo que comparar (un caso válido, o uno que rechaza el analizador del JSON, no lo lleva). No se
    // registra una prueba omitida para los demás: un omitido de este archivo significa siempre «falta el motor de la 0.8».
    if (c.message !== undefined) {
      it('el primer error del editor es el mensaje del motor', () => {
        expect(firstError(c.doc)).toBe(c.message);
      });
    }
  });
});

/**
 * Las cadenas literales de un archivo Rust como expresiones regulares: cada `{…}` de un `format!` es un comodín y el resto es texto exacto.
 * Solo las que tienen al menos 16 caracteres fijos: una cadena como `"{}: {}"` o `"materials[{i}].{name}"` aceptaría casi cualquier mensaje.
 */
function rustMessagePatterns(source: string): RegExp[] {
  const out: RegExp[] = [];
  for (const m of source.matchAll(/"((?:[^"\\]|\\[\s\S])*)"/g)) {
    // `\` al final de línea une la cadena con la línea siguiente; `\"` es una comilla.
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

describe('paridad editor/motor de la v0.8: los textos están en el código fuente del motor', () => {
  const loads = fileURLToPath(new URL('../../../../../crates/ogs-core/src/loads.rs', import.meta.url));
  const haveSource = existsSync(loads);
  const patterns = haveSource ? rustMessagePatterns(readFileSync(loads, 'utf8')) : [];
  const inSource = (message: string): boolean => patterns.some((p) => p.test(message));

  it.skipIf(!haveSource)('cada mensaje de la tabla sale de un `format!` de loads.rs', () => {
    expect(patterns.length).toBeGreaterThan(50);
    const missing = V08_PARITY_CASES.filter((c) => c.message !== undefined && !inSource(c.message)).map((c) => `${c.name}: ${c.message}`);
    expect(missing).toEqual([]);
  });

  it.skipIf(!haveSource)('la búsqueda no acepta un texto que el motor no tiene', () => {
    expect(inSource("el JRC del material 'm' debe estar en [0, 20]")).toBe(true);
    expect(inSource("el JRC del material 'm' debe estar en [0, 25]")).toBe(false);
    expect(inSource("la anisotropy del material 'm' debe tener beta estrictamente creciente")).toBe(false);
    expect(inSource('materials[0].residual es opcional con analysis.strength_state "residual"')).toBe(false);
  });
});

describe.skipIf(!haveV08Engine)(`paridad editor/motor de la v0.8: motor real (OGS_V08_ENGINE, ${OGS_BIN})`, () => {
  describe.each(V08_PARITY_CASES)('$rule · $name', (c) => {
    it(`el motor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'}${c.message ? ' con el mismo mensaje' : ''}`, () => {
      const r = engineVerdict(c.doc);
      expect(r.verdict, r.out.slice(0, 400)).toBe(c.verdict);
      if (c.message !== undefined) expect(r.message).toBe(c.message);
    });
  });
});
