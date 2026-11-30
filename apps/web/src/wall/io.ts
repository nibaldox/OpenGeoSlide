// Abrir y guardar `.ogw.json` (MB-WB). Puro: el texto entra y sale; la página hace de `File` y de descarga.
//
// Sin pérdida: abrir y guardar un documento da el mismo objeto JSON, con los campos opcionales presentes o ausentes
// como venían (`optimization`, `unbonded`, `active_pressure`…) y los campos desconocidos sin tocar.

import { parseDocumentText, type Doc, type ParseResult } from './form';

/** Lee el texto de un `.ogw.json` (contenido de un `File`). Exige un objeto JSON; no valida el esquema (eso es del motor). */
export function openWallText(text: string): ParseResult {
  return parseDocumentText(text);
}

/** El texto que se guarda: JSON con sangría de 2 espacios y fin de línea final. */
export function serializeWall(doc: Doc): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/** Nombre sin acentos ni espacios para un archivo: minúsculas, `a-z0-9` y guiones. `muro` si no queda nada. */
export function fileSlug(text: unknown): string {
  const base = typeof text === 'string' ? text : '';
  const slug = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'muro';
}

function metaId(doc: Doc): unknown {
  const meta = doc.meta;
  return typeof meta === 'object' && meta !== null && !Array.isArray(meta) ? (meta as Doc).id : undefined;
}

/** Nombre por omisión de «Guardar»: `meta.id` como slug, con la extensión `.ogw.json`. */
export function wallFileName(doc: Doc): string {
  return `${fileSlug(metaId(doc))}.ogw.json`;
}

/** Nombre por omisión de «Exportar CSV»: el mismo slug con `-alternativas.csv`. */
export function alternativesFileName(doc: Doc): string {
  return `${fileSlug(metaId(doc))}-alternativas.csv`;
}

/** Nombre por omisión de «Exportar informe (JSON)»: el mismo slug con `-informe.json`. */
export function reportFileName(doc: Doc): string {
  return `${fileSlug(metaId(doc))}-informe.json`;
}

/** El texto del informe exportado (MB-E16 punto 14): `{ document, report }`, el documento calculado y el informe del motor. */
export function serializeReport(document: Doc, report: unknown): string {
  return `${JSON.stringify({ document, report }, null, 2)}\n`;
}
