// E18n · excepciones declaradas de la identidad del PDF (RM1-B-05 y RM1-B-03; 07_CONTRATOS_M1.md, E18n). Lo usan identity.f3b.mjs,
// identity.v07.mjs e identity.v08.mjs. Un PDF que difiere de la base solo se acepta como excepción si TODAS las diferencias de su texto
// (pdftotext -layout, página a página) son una de estas dos causas, y cada una existe de verdad en el contenido:
//  - RM1-B-05: una línea que es la cabecera de una tabla del informe (`header` unido por espacios) y que aparece como PRIMERA línea de una
//    página: la cabecera repetida de una tabla que pasa de página. Se informa con el título de la tabla.
//  - RM1-B-03: un pie («OpenGeoSlide · …») con «…», es decir, el título abreviado para que quepa. Se informa con el título del informe.
// Cualquier otra línea distinta, o un pie que cambia sin «…», hace que la diferencia siga siendo DIFERENTE. Requiere `pdftotext` (poppler).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const FOOTER = 'OpenGeoSlide ·';

/** Líneas normalizadas de cada página del PDF (sin vacías). */
export function pdfPages(buf) {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'e18n-'));
  try {
    const file = join(dir, 'doc.pdf');
    writeFileSync(file, buf);
    const text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return text.split('\f').map((p) => p.split('\n').map(norm).filter((l) => l !== ''));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Diferencias línea a línea (LCS): `del` son líneas solo de la base y `ins` las solo de la nueva. */
export function diffLines(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const del = [];
  const ins = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      i++;
      j++;
    } else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) {
      ins.push(b[j]);
      j++;
    } else {
      del.push(a[i]);
      i++;
    }
  }
  return { del, ins };
}

/** Títulos de las tablas del contenido por su cabecera normalizada (`header` unido por espacios, como en el PDF). */
function tableTitles(content) {
  const map = new Map();
  for (const section of content.sections ?? []) {
    for (const block of section.blocks ?? []) {
      if (block.kind !== 'table') continue;
      const key = norm(block.header.join(' '));
      if (!map.has(key)) map.set(key, block.title ?? block.header.join(' / '));
    }
  }
  return map;
}

/**
 * Causas E18n de la diferencia entre el PDF de la base (`basePdf`) y el nuevo (`nowPdf`), con el contenido del nuevo (`content`, el objeto de
 * `buildReportContent`). Devuelve la lista de causas «RM1-B-05: <tabla>» / «RM1-B-03: <título>» o `null` si alguna diferencia no es de ellas.
 */
export function e18nPdfCause(basePdf, nowPdf, content) {
  const base = pdfPages(basePdf);
  const now = pdfPages(nowPdf);
  const { del, ins } = diffLines(base.flat(), now.flat());
  if (del.length === 0 && ins.length === 0) return null;
  const titles = tableTitles(content);
  const tops = new Set(now.map((p) => p[0]).filter(Boolean));
  const causes = [];
  // Los pies de la base que cambian: cada uno debe reaparecer con «…» (B-03). Cualquier otra línea borrada no es una causa.
  if (del.some((l) => !l.startsWith(FOOTER))) return null;
  let footerInserts = 0;
  let tableInserts = [];
  for (const line of ins) {
    if (line.startsWith(FOOTER) && line.includes('…')) {
      footerInserts += 1;
      continue;
    }
    // Cabecera repetida: debe ser una cabecera de tabla del informe y estar al inicio de una página de la nueva versión.
    const title = titles.get(line);
    if (title !== undefined && tops.has(line)) {
      tableInserts.push(title);
      continue;
    }
    return null;
  }
  if (del.length !== footerInserts) return null; // cada pie cambiado tiene su versión abreviada
  if (footerInserts > 0) causes.push(`RM1-B-03: ${content.title}`);
  for (const title of new Set(tableInserts)) causes.push(`RM1-B-05: ${title}`);
  return causes.length > 0 ? causes : null;
}

/** Texto del resumen de excepciones: E17f §2 (figura) y E18n (PDF), solo de las que aparecieron. */
export function excepcionesResumen(total, e18n) {
  const partes = [];
  if (total - e18n > 0) partes.push('E17f §2, RCM-B-06');
  if (e18n > 0) partes.push('E18n, RM1-B-05 y RM1-B-03');
  return partes.join('; ');
}
