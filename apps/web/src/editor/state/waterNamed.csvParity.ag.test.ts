// WEB-integ · tarea 3: un solo criterio de CSV para las grillas de presión (F10.4 y F10.10).
//
// El lector de la web (`parsePoreGridCsv`, de `waterNamed.ts`) lee lo mismo que el de la CLI y el wheel (`crates/ogs-core/src/pore_grid_csv.rs`, T1) y que el
// importador general (`io/csv.ts`): separadores `,` `;` y tabulación (el del primer registro vale para todo el archivo), coma decimal solo con `;` o
// tabulación, BOM, tope de 2 MB, encabezado opcional que debe ser `x,y,v`, comentarios `#` y errores con la línea del archivo.
//
// La tabla es la de `crates/ogs-core/tests/pore_grid_csv.rs` (cada entrada se busca en esa fuente) más los casos de separador que ese archivo no cubre. Cada
// caso dice: los mismos puntos, o el error en la misma línea. Con una CLI que tenga `ogs pore-grid` (T1) en OGS_BIN, o en OGS_PORE_GRID_BIN, la CLI real
// dice lo mismo que la tabla.
//       OGS_PORE_GRID_BIN=<ogs con pore-grid> npx vitest run src/editor/state/waterNamed.csvParity.ag.test.ts
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CSV_MAX_BYTES } from '../../io/csv';
import { checkPoreGridPoints, MAX_PORE_GRID_CSV_BYTES, parsePoreGridCsv, parsePoreGridCsvBytes } from './waterNamed';

type P = [number, number, number];
/** `points`: el CSV es válido y da esos puntos. `line`: error de sintaxis en esa línea del archivo. `grid`: la sintaxis sirve y la grilla no (lo dice `checkPoreGridPoints`). */
type Expected = { points: P[] } | { line: number } | { grid: true } | { size: true } | { encoding: true };
interface Case {
  name: string;
  /** Texto del CSV; `rust` es el literal tal como está en `tests/pore_grid_csv.rs` (si lo hay) para comprobar que la entrada sigue ahí. */
  text: string;
  rust?: string;
  /** Los bytes del archivo cuando no son el UTF-8 de `text` (la codificación es parte del caso): `text` queda vacío. */
  bytes?: number[];
  expected: Expected;
}

const TRI: P[] = [[0, 0, 10], [10, 0, 12], [0, 10, 14]];
const TRIANGLE = '0,0,10\n10,0,12\n0,10,14\n';
/** UTF-16 de `text`, con el BOM (`le`: FF FE; `be`: FE FF) o sin él. */
const utf16 = (text: string, order: 'le' | 'be', bom: boolean): number[] => {
  const out: number[] = bom ? (order === 'le' ? [0xff, 0xfe] : [0xfe, 0xff]) : [];
  for (const unit of Array.from({ length: text.length }, (_, i) => text.charCodeAt(i))) out.push(...(order === 'le' ? [unit & 0xff, unit >> 8] : [unit >> 8, unit & 0xff]));
  return out;
};

const CASES: Case[] = [
  { name: 'puntos en el orden del archivo', text: '10,0,12\n0,0,10\n0,10,14\n', rust: '10,0,12\\n0,0,10\\n0,10,14\\n', expected: { points: [[10, 0, 12], [0, 0, 10], [0, 10, 14]] } },
  { name: 'encabezado x,y,v', text: `x,y,v\n${TRIANGLE}`, rust: '{header}\\n{TRIANGLE}', expected: { points: TRI } },
  { name: 'encabezado X,Y,V', text: `X,Y,V\n${TRIANGLE}`, rust: '"X,Y,V"', expected: { points: TRI } },
  { name: 'encabezado con espacios', text: ` x , y , v \n${TRIANGLE}`, rust: '" x , y , v "', expected: { points: TRI } },
  { name: 'encabezado que no es x,y,v', text: 'x,y,valor\n0,0,10\n10,0,12\n0,10,14\n', rust: 'x,y,valor\\n0,0,10\\n10,0,12\\n0,10,14\\n', expected: { line: 1 } },
  { name: 'una fila con algún número es dato, no encabezado', text: '0,0,abc\n10,0,12\n0,10,14\n', rust: '0,0,abc\\n10,0,12\\n0,10,14\\n', expected: { line: 1 } },
  { name: 'punto y coma con coma decimal', text: '0,5;0;10,25\n10;0;12\n0;10;14\n', rust: '0,5;0;10,25\\n10;0;12\\n0;10;14\\n', expected: { points: [[0.5, 0, 10.25], [10, 0, 12], [0, 10, 14]] } },
  { name: 'punto y coma con punto decimal', text: '0.5;0;10.25\n10;0;12\n0;10;14\n', rust: '0.5;0;10.25\\n10;0;12\\n0;10;14\\n', expected: { points: [[0.5, 0, 10.25], [10, 0, 12], [0, 10, 14]] } },
  { name: 'tabulación con coma decimal y encabezado', text: 'x\ty\tv\n0,5\t0\t10,25\n10\t0\t12\n0\t10\t14\n', rust: 'x\\ty\\tv\\n0,5\\t0\\t10,25\\n10\\t0\\t12\\n0\\t10\\t14\\n', expected: { points: [[0.5, 0, 10.25], [10, 0, 12], [0, 10, 14]] } },
  { name: 'la coma decimal no vale con separador coma (4 columnas)', text: '0,5,0,10\n10,0,12\n0,10,14\n', rust: '0,5,0,10\\n10,0,12\\n0,10,14\\n', expected: { line: 1 } },
  { name: 'BOM, CRLF, comentarios y líneas en blanco', text: '\uFEFF# grilla de prueba\r\n\r\nx,y,v\r\n0,0,10\r\n   \r\n# otra\r\n10,0,12\r\n0,10,14\r\n', rust: '\\u{feff}# grilla de prueba\\r\\n\\r\\nx,y,v\\r\\n0,0,10\\r\\n   \\r\\n# otra\\r\\n10,0,12\\r\\n0,10,14\\r\\n', expected: { points: TRI } },
  { name: 'el error cuenta comentarios y líneas vacías (línea 7)', text: '# c\n\nx,y,v\n0,0,10\n\n# d\n10,0\n0,10,14\n', rust: '# c\\n\\nx,y,v\\n0,0,10\\n\\n# d\\n10,0\\n0,10,14\\n', expected: { line: 7 } },
  { name: 'dos columnas (línea 2)', text: '0,0,10\n10,0\n0,10,14\n', rust: '0,0,10\\n10,0\\n0,10,14\\n', expected: { line: 2 } },
  { name: 'cuatro columnas (línea 3)', text: '0,0,10\n10,0,12\n0,10,14,99\n', rust: '0,0,10\\n10,0,12\\n0,10,14,99\\n', expected: { line: 3 } },
  { name: 'coma final = cuatro columnas (línea 1)', text: '0,0,10,\n10,0,12\n0,10,14\n', rust: '0,0,10,\\n10,0,12\\n0,10,14\\n', expected: { line: 1 } },
  { name: 'NaN en la línea 2', text: '0,0,10\nNaN,0,12\n0,10,14\n', rust: '0,0,10\\nNaN,0,12\\n0,10,14\\n', expected: { line: 2 } },
  { name: 'inf en la línea 2', text: '0,0,10\n10,inf,12\n0,10,14\n', rust: '0,0,10\\n10,inf,12\\n0,10,14\\n', expected: { line: 2 } },
  { name: '-Infinity en la línea 3', text: '0,0,10\n10,0,12\n0,10,-Infinity\n', rust: '0,0,10\\n10,0,12\\n0,10,-Infinity\\n', expected: { line: 3 } },
  { name: '1e999 en la línea 1', text: '0,0,1e999\n10,0,12\n0,10,14\n', rust: '0,0,1e999\\n10,0,12\\n0,10,14\\n', expected: { line: 1 } },
  { name: 'texto que no es número (línea 2)', text: '0,0,10\n10,0,1x2\n0,10,14\n', rust: '0,0,10\\n10,0,1x2\\n0,10,14\\n', expected: { line: 2 } },
  { name: 'duplicado (-0 y 0 son la misma coordenada)', text: '# c\n0,0,10\n10,0,12\n0,10,14\n0.0,-0.0,99\n', rust: '# c\\n0,0,10\\n10,0,12\\n0,10,14\\n0.0,-0.0,99\\n', expected: { grid: true } },
  { name: 'colineales', text: '0,0,1\n1,1,2\n2,2,3\n', rust: '0,0,1\\n1,1,2\\n2,2,3\\n', expected: { grid: true } },
  { name: 'dos puntos', text: '0,0,1\n1,1,2\n', rust: '0,0,1\\n1,1,2\\n', expected: { grid: true } },
  { name: 'solo el encabezado', text: 'x,y,v\n', rust: '"x,y,v\\n"', expected: { grid: true } },
  { name: 'archivo vacío', text: '', rust: 'tin("")', expected: { grid: true } },
  { name: 'más de 2 MB', text: `# ${'x'.repeat(MAX_PORE_GRID_CSV_BYTES)}\n${TRIANGLE}`, rust: 'MAX_CSV_BYTES', expected: { size: true } },
  // Lo que `tests/pore_grid_csv.rs` no cubre pero el lector de Rust hace: el separador es el del primer registro, `;` y la tabulación ganan a la coma.
  { name: 'coma decimal negativa con punto y coma', text: '-0,5;0;-10,25\n10;0;12\n0;10;14\n', expected: { points: [[-0.5, 0, -10.25], [10, 0, 12], [0, 10, 14]] } },
  { name: 'coma decimal con signo + y tabulación', text: '+1,5\t0\t3\n10\t0\t12\n0\t10\t14\n', expected: { points: [[1.5, 0, 3], [10, 0, 12], [0, 10, 14]] } },
  { name: 'el separador del primer registro vale para todo el archivo (línea 2)', text: '0;0;10\n10,0,12\n0,10,14\n', expected: { line: 2 } },
  { name: 'encabezado con coma y datos con punto y coma (línea 2)', text: 'x,y,v\n0;0;10\n10;0;12\n0;10;14\n', expected: { line: 2 } },
  { name: 'encabezado con punto y coma', text: 'x;y;v\n0;0;10\n10;0;12\n0;10;14\n', expected: { points: TRI } },
  { name: 'encabezado de cuatro columnas (línea 1)', text: 'x,y,v,w\n0,0,10,1\n10,0,12,1\n0,10,14,1\n', expected: { line: 1 } },
  { name: 'encabezado que llega tras un comentario (línea 2)', text: '# nivel\nx,y,h\n0,0,10\n10,0,12\n0,10,14\n', expected: { line: 2 } },
  { name: 'con punto y coma «1,000» es 1 (coma decimal, no separador de miles)', text: '1,000;0;5\n10;0;12\n0;10;14\n', expected: { points: [[1, 0, 5], [10, 0, 12], [0, 10, 14]] } },
  { name: 'una coma decimal con exponente no se lee (línea 1)', text: '+0,5e1;0;1E-1\n10;0;12\n0;10;14\n', expected: { line: 1 } },
  { name: 'exponente con punto decimal y signo', text: '+.5e1\t0\t1E-1\n10\t0\t12\n0\t10\t14\n', expected: { points: [[5, 0, 0.1], [10, 0, 12], [0, 10, 14]] } },
  // PUL-1 · W-01: un solo recorte. Rust recorta `White_Space` (incluye U+0085, no U+FEFF); `String.prototype.trim()` hace lo contrario. El BOM del inicio
  // del archivo se quita en las tres vías; uno en medio del archivo no es un espacio y es un error de su columna.
  { name: '27_bom_en_medio_inicio_linea', text: 'x,y,v\n0,0,10\n\uFEFF10,0,12\n0,10,14\n', rust: 'x,y,v\\n0,0,10\\n\\u{feff}10,0,12\\n0,10,14\\n', expected: { line: 3 } },
  { name: '28_bom_en_medio_dentro_celda', text: '0,0,10\n10,\uFEFF0,12\n0,10,14\n', rust: '0,0,10\\n10,\\u{feff}0,12\\n0,10,14\\n', expected: { line: 2 } },
  { name: '29_nel_u0085_en_celda', text: '0,0,10\n10,\u00850,12\n0,10,14\n', rust: '0,0,10\\n10,\\u{85}0,12\\n0,10,14\\n', expected: { points: TRI } },
  // PUL-1 · W-03: la codificación. Un archivo que no es UTF-8 es el mismo error en las tres vías (`InvalidCsv: el archivo no es UTF-8`); sin BOM, el UTF-16
  // es UTF-8 válido con NUL y falla en el encabezado (línea 1), como hasta ahora.
  { name: '26_utf16le_bom', text: '', bytes: utf16(TRIANGLE, 'le', true), expected: { encoding: true } },
  { name: '26b_utf16le_sin_bom', text: '', bytes: utf16(TRIANGLE, 'le', false), expected: { line: 1 } },
  { name: '26c_utf16be_bom', text: '', bytes: utf16(TRIANGLE, 'be', true), expected: { encoding: true } },
  { name: '41_latin1_en_comentario', text: '', bytes: [...Array.from('# ca', (c) => c.charCodeAt(0)), 0xf1, ...Array.from(`a\n${TRIANGLE}`, (c) => c.charCodeAt(0))], expected: { encoding: true } },
  { name: '42_utf8_valido_acento', text: `# caña\n${TRIANGLE}`, expected: { points: TRI } },
  // PUL-1 · W-02: un CR aislado no es un salto de línea (el wheel ya no lo traduce).
  { name: '37_solo_CR', text: 'x,y,v\r0,0,10\r10,0,12\r0,10,14\r', expected: { line: 1 } },
  { name: '53_CR_aislado_en_medio_cuenta_lineas', text: 'x,y,v\n0,0,10\n10,0,12\r0,10\n0,10,14\n', expected: { line: 3 } },
  { name: '54_CR_aislado_tras_encabezado', text: 'x,y,v\r# comentario\r0,0,10\r10,0\n0,10,14\n', expected: { line: 1 } },
];

const RUST_TESTS = fileURLToPath(new URL('../../../../../crates/ogs-core/tests/pore_grid_csv.rs', import.meta.url));
const RUST_CSV = fileURLToPath(new URL('../../../../../crates/ogs-core/src/pore_grid_csv.rs', import.meta.url));
const haveRust = existsSync(RUST_TESTS) && existsSync(RUST_CSV);

const lineOf = (errors: readonly string[]): number | null => {
  const m = /^Línea (\d+)/.exec(errors[0] ?? '');
  return m ? Number(m[1]) : null;
};

/** Lo que dice la web de un caso, en la misma forma que `Expected`. */
function webSays(c: Case): Expected {
  const r = c.bytes ? parsePoreGridCsvBytes(Uint8Array.from(c.bytes)) : parsePoreGridCsv(c.text);
  if (!r.ok) {
    if (/2 MB/.test(r.errors[0] ?? '')) return { size: true };
    if (/UTF-8/.test(r.errors[0] ?? '')) return { encoding: true };
    const line = lineOf(r.errors);
    return line === null ? { grid: true } : { line };
  }
  return checkPoreGridPoints('g1', r.points, 'tin', undefined).errors.length > 0 ? { grid: true } : { points: r.points as P[] };
}

describe('CSV de grillas: la web lee lo mismo que la CLI y el wheel', () => {
  it('los nombres de la tabla no se repiten', () => {
    expect(new Set(CASES.map((c) => c.name)).size).toBe(CASES.length);
  });

  it('el tope es el de io/csv.ts y el de pore_grid_csv.rs: 2 MB', () => {
    expect(MAX_PORE_GRID_CSV_BYTES).toBe(CSV_MAX_BYTES);
    expect(MAX_PORE_GRID_CSV_BYTES).toBe(2 * 1024 * 1024);
    if (haveRust) expect(readFileSync(RUST_CSV, 'utf8')).toContain('pub const MAX_CSV_BYTES: usize = 2 * 1024 * 1024;');
  });

  it.skipIf(!haveRust)('cada entrada tomada de tests/pore_grid_csv.rs sigue en esa fuente', () => {
    const source = readFileSync(RUST_TESTS, 'utf8');
    for (const c of CASES) if (c.rust !== undefined) expect(source, c.name).toContain(c.rust);
  });

  describe.each(CASES)('$name', (c) => {
    it('la web da los mismos puntos o el error en la misma línea', () => {
      const got = webSays(c);
      if ('points' in c.expected) expect(got).toEqual(c.expected);
      else if ('line' in c.expected) expect(got).toEqual(c.expected);
      else if ('size' in c.expected) expect(got).toEqual(c.expected);
      else if ('encoding' in c.expected) expect(got).toEqual(c.expected);
      else expect('grid' in got, JSON.stringify(got)).toBe(true);
    });
  });

  it('los números sin coma decimal ni separador de miles: la web no inventa puntos', () => {
    const r = parsePoreGridCsv('0,0,10\n10,0,12\n0,10,14\n');
    expect(r.ok && r.points).toEqual(TRI);
  });
});

// ── La CLI real ──────────────────────────────────────────────────────────────────────────────────────────────────────
function portableBin(): string | undefined {
  for (const bin of [process.env.OGS_PORE_GRID_BIN, process.env.OGS_BIN]) {
    if (bin === undefined || !existsSync(bin)) continue;
    const r = spawnSync(bin, ['pore-grid'], { encoding: 'utf8' });
    if (/pore-grid: falta/.test(`${r.stderr}${r.stdout}`)) return bin;
  }
  return undefined;
}
const BIN = portableBin();

describe.skipIf(BIN === undefined)(`CSV de grillas: la CLI real (${BIN}) dice lo mismo que la web`, () => {
  describe.each(CASES)('$name', (c) => {
    it('mismos puntos, o el error en la misma línea', () => {
      const dir = mkdtempSync(join(tmpdir(), 'ogs-pore-grid-'));
      try {
        const file = join(dir, 'g.csv');
        writeFileSync(file, c.bytes ? Uint8Array.from(c.bytes) : c.text);
        const r = spawnSync(BIN as string, ['pore-grid', file, '--id', 'g1', '--quantity', 'total_head', '--interpolation', 'tin'], { encoding: 'utf8', maxBuffer: 1 << 28 });
        const web = webSays(c);
        if (r.status === 0) {
          const spec = JSON.parse(r.stdout) as { points: P[] };
          expect(web, 'la CLI acepta y la web no').toEqual({ points: spec.points });
          return;
        }
        const err = r.stderr.trim();
        const m = /^ogs: InvalidCsv: línea (\d+):/.exec(err);
        if (m) expect(web).toEqual({ line: Number(m[1]) });
        else if (/^ogs: InvalidCsv: .*2 MB/.test(err)) expect(web).toEqual({ size: true });
        else if (err === 'ogs: InvalidCsv: el archivo no es UTF-8') expect(web).toEqual({ encoding: true });
        else {
          expect(err, 'la CLI rechaza la grilla').toMatch(/^ogs: InvalidModel: /);
          expect('grid' in web, `la web dice ${JSON.stringify(web)}`).toBe(true);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
