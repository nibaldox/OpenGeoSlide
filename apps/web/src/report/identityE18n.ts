// E18q §4 bis: la identidad cubre lo que no cambió; lo nuevo (la figura con la regla anterior, el encabezado repetido y el pie) se cubre con sus pruebas.
// E18o §2 · excepción E18n de la identidad del PDF (RM1-B-05 y RM1-B-03), para los guiones de identidad y sus pruebas. Solo Node: lo carga
// `ssrLoadModule` en los guiones y lo importa `identityE18n.test.ts`; la aplicación no lo usa.
//
// Un PDF que difiere de la base es excepción E18n solo si el PDF del árbol actual dibujado con `previousRules` (las reglas anteriores:
// sin repetir encabezados y sin abreviar el pie) es igual, byte a byte, al de la base. El texto (`pdftotext -layout`) queda solo para
// nombrar la causa: «RM1-B-05: <tabla>» si alguna línea distinta es la cabecera repetida de una tabla al inicio de página, y
// «RM1-B-03: <título>» si cambia un pie por su versión con «…». Requiere `pdftotext` (poppler) para el nombre; sin él, la causa queda genérica.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** La parte del contenido del informe que usa la decisión (el de `buildReportContent`). */
export interface ContentLike {
  title: string;
  sections: { blocks: { kind: string; header?: string[]; title?: string }[] }[];
}

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
/** Causa sin nombre: lo que se dice cuando el texto (`pdftotext`) no está disponible (E18q §5). */
const GENERIC_CAUSE = 'RM1-B-05/B-03 (causa sin nombre en el texto)';
const FOOTER = 'OpenGeoSlide ·';

/** Igualdad byte a byte. */
export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Líneas normalizadas de cada página del PDF (sin vacías). Requiere `pdftotext`. */
export function pdfPages(bytes: Uint8Array): string[][] {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'e18n-'));
  try {
    const file = join(dir, 'doc.pdf');
    writeFileSync(file, bytes);
    const text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return text.split('\f').map((p) => p.split('\n').map(norm).filter((l) => l !== ''));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Diferencias línea a línea (LCS): `del` son líneas solo de la base y `ins` las solo de la nueva. */
export function diffLines(a: string[], b: string[]): { del: string[]; ins: string[] } {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  }
  const del: string[] = [];
  const ins: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      i++;
      j++;
    } else if (j < m && (i === n || dp[i]![j + 1]! >= dp[i + 1]![j]!)) {
      ins.push(b[j]!);
      j++;
    } else {
      del.push(a[i]!);
      i++;
    }
  }
  return { del, ins };
}

/** Títulos de las tablas del contenido por su cabecera normalizada (`header` unido por espacios, como en el PDF). */
function tableTitles(content: ContentLike): Map<string, string> {
  const map = new Map<string, string>();
  for (const section of content.sections) {
    for (const block of section.blocks) {
      if (block.kind !== 'table' || !block.header) continue;
      const key = norm(block.header.join(' '));
      if (!map.has(key)) map.set(key, block.title ?? block.header.join(' / '));
    }
  }
  return map;
}

/**
 * Nombre de la causa según el texto: «RM1-B-05: <tabla>» y/o «RM1-B-03: <título>»; `null` si alguna línea distinta no es de ellas.
 * Solo nombra: la excepción la decide `e18nDecision` por bytes.
 */
export function e18nCauseNames(basePdf: Uint8Array, nowPdf: Uint8Array, content: ContentLike): string[] | null {
  const base = pdfPages(basePdf);
  const now = pdfPages(nowPdf);
  const { del, ins } = diffLines(base.flat(), now.flat());
  if (del.length === 0 && ins.length === 0) return null;
  const titles = tableTitles(content);
  const tops = new Set(now.map((p) => p[0]).filter((l): l is string => l !== undefined));
  const tableCauses = new Set<string>();
  let footerInserts = 0;
  if (del.some((l) => !l.startsWith(FOOTER))) return null;
  for (const line of ins) {
    if (line.startsWith(FOOTER) && line.includes('…')) {
      footerInserts += 1;
      continue;
    }
    const title = titles.get(line);
    if (title !== undefined && tops.has(line)) {
      tableCauses.add(`RM1-B-05: ${title}`);
      continue;
    }
    return null;
  }
  if (del.length !== footerInserts) return null;
  const causes: string[] = [];
  if (footerInserts > 0) causes.push(`RM1-B-03: ${content.title}`);
  causes.push(...tableCauses);
  return causes.length > 0 ? causes : null;
}

/**
 * Decisión de la excepción E18n para un par de PDF (uncompressed o comprimido). `basePdf` es el de la v0.6.0; `nowPdf` el del árbol actual
 * con las reglas de hoy; `nowPreviousPdf` el del mismo árbol con `previousRules`. Excepción solo si `nowPreviousPdf` es igual a `basePdf`
 * (E18o §2) y el texto nombra la causa. Devuelve las causas, o `null` (la línea sale DIFERENTE): sin causa nombrable en el texto (p. ej., cambia
 * solo la figura, o solo un gráfico) no es E18n, de modo que una pasada que pinta un trazo no entra por aquí (E18q §4).
 * E18q §5 (RM1C2-04): sin `pdftotext` no hay texto que nombre la causa; se captura el error después de comparar los bytes y se devuelve la causa
 * genérica, porque la igualdad de bytes ya decide la excepción.
 */
export function e18nDecision(basePdf: Uint8Array, nowPdf: Uint8Array, nowPreviousPdf: Uint8Array, content: ContentLike): string[] | null {
  if (!bytesEqual(basePdf, nowPreviousPdf)) return null;
  try {
    return e18nCauseNames(basePdf, nowPdf, content);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [GENERIC_CAUSE];
    throw err;
  }
}

/** Texto del resumen de excepciones: E17f §2 (figura) y E18n (PDF), solo de las que aparecieron. */
export function excepcionesResumen(total: number, e18n: number): string {
  const partes: string[] = [];
  if (total - e18n > 0) partes.push('E17f §2, RCM-B-06');
  if (e18n > 0) partes.push('E18n, RM1-B-05 y RM1-B-03');
  return partes.join('; ');
}
