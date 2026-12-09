// MB3-E-T1 paso 2 · cada mensaje de error de `crates/ogs-wall/src/model.rs` que alcanza a un documento 0.3 (`read`, `impl AnchoredDocument`, `Basal`) está en
// `validate03.ts`, o es un dato que falta (que cuentan `missingFields` y el estado del paso). Si el motor agrega o cambia un mensaje, esta prueba lo dice
// sin necesidad del WASM. No tiene el WASM: lee el fuente de Rust.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (url: string): string => readFileSync(fileURLToPath(new URL(url, import.meta.url)), 'utf8');
const model = read('../../../../../../crates/ogs-wall/src/model.rs');
const local = read('./validate03.ts');

/** Los textos de mensaje entre comillas del fuente de Rust de las zonas de la 0.3 (sin comentarios). */
function messages(source: string): string[] {
  const out: string[] = [];
  for (const line of source.split('\n')) {
    const code = line.replace(/\/\/.*$/, '');
    for (const match of code.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
      const text = (match[1] ?? '').replace(/\\"/g, '"');
      // Mensajes: tienen una palabra del español de la validación; se descartan las rutas (`ground.strata[{i}]`), las claves y los nombres.
      if (/^(debe|solo|no |es |falta|el |la |se |versión|tipo|combinación|deben|campo)/.test(text)) out.push(text);
    }
  }
  return out;
}

const region = (from: string, to: string): string => {
  const start = model.indexOf(from);
  const end = model.indexOf(to, start);
  expect(start, from).toBeGreaterThan(0);
  expect(end, to).toBeGreaterThan(start);
  return model.slice(start, end);
};

// `read` (la raíz), la 0.3 de `validate_*` y el `basal`.
const tail = (from: string, length: number): string => model.slice(model.indexOf(from), model.indexOf(from) + length);
const SOURCES = [
  region('pub(crate) fn read(input: &str)', '/// An optional section'),
  region('fn non_blank(path: &str', 'fn grid_rule'),
  region('impl AnchoredDocument {', 'fn unbonded_rules'),
  tail('fn unbonded_rules', 700),
  region('pub(crate) fn from_value(raw: &Value)', 'impl AnchoredDocument {'),
];

/** Los mensajes que son datos que faltan: no los da `validateLocal03` (lo cuentan `missingFields` y el paso). */
const ABSENT = [/^es obligatorio/, /^falta/, /^el documento no coincide/];
/** Lo que no aplica a un documento 0.3 que ya es un `anchored_wall` (otro tipo o versión, o un texto de las otras versiones). */
const OTHER_KINDS = [/^tipo de muro no admitido/, /^el documento debe ser un objeto JSON/, /versión 0\.1/, /sin cohesión/, /^solo se admite 0/];

describe('los mensajes de model.rs de la 0.3 están en validateLocal03 (o son datos que faltan)', () => {
  const found = [...new Set(SOURCES.flatMap((region) => messages(region)))];

  it('hay una lista de mensajes con la que comparar', () => {
    expect(found.length).toBeGreaterThan(40);
  });

  it.each(found.map((text) => [text] as const))('%s', (text) => {
    if (ABSENT.some((re) => re.test(text)) || OTHER_KINDS.some((re) => re.test(text))) return;
    // Un mensaje con `{…}` (formato de Rust): se compara con el fragmento estático más largo.
    const fragment = text.split(/\{[^}]*\}/).reduce((a, b) => (b.length > a.length ? b : a), '');
    const escaped = fragment.replace(/"/g, '\\"');
    const inLocal = local.includes(fragment) || local.includes(escaped) || local.includes(fragment.replace(/"/g, '\\"'));
    expect(inLocal, `«${text}» falta en validate03.ts`).toBe(true);
  });
});
