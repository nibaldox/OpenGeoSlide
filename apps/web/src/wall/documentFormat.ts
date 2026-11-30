// Detección del formato de un documento que se abre en el armazón (MB-E20.2): `.ogw.json` (muro) o `.ogs.json` (talud).
// Puro: sin React, sin DOM y sin el motor, para que lo usen el muro y el editor.
//
// - `format: "opengeoslide-wall"` es un muro; `format: "opengeoslide"`, un talud.
// - Sin `format`, un `wall.type` conocido hace un muro. Cualquier otro caso sin formato, o con otro formato, es
//   desconocido, y el mensaje lo nombra.

import { parseDocumentText, type Doc } from './form';
import { wallKind } from './types';

/** `format` de un documento de muro (`.ogw.json`). */
export const WALL_FORMAT = 'opengeoslide-wall';
/** `format` de un documento de talud (`.ogs.json`). */
export const SLOPE_FORMAT = 'opengeoslide';

export type DetectedDocument =
  | { kind: 'wall'; doc: Doc }
  | { kind: 'slope'; doc: Doc }
  | { kind: 'unknown'; format: string }
  | { kind: 'invalid'; message: string };

/** Qué documento es el texto: el JSON se lee una vez y se decide por `format` (o, sin él, por `wall.type`). */
export function detectDocumentFormat(text: string): DetectedDocument {
  const parsed = parseDocumentText(text);
  if (!parsed.ok) return { kind: 'invalid', message: parsed.message };
  const { doc } = parsed;
  if (doc.format === WALL_FORMAT) return { kind: 'wall', doc };
  if (doc.format === SLOPE_FORMAT) return { kind: 'slope', doc };
  if (doc.format === undefined) {
    return wallKind(doc) !== null ? { kind: 'wall', doc } : { kind: 'unknown', format: '(sin formato)' };
  }
  return { kind: 'unknown', format: typeof doc.format === 'string' ? doc.format : JSON.stringify(doc.format) };
}

/** Documentos que no son de muro: el talud, el formato desconocido y el JSON inválido. */
export type NotWall = Exclude<DetectedDocument, { kind: 'wall' }>;

/** Motivo para «No se pudo abrir»: el formato desconocido por su nombre, o el error del JSON. */
function problemOf(detected: Exclude<NotWall, { kind: 'slope' }>): string {
  if (detected.kind === 'invalid') return detected.message;
  return `el formato «${detected.format}» no es de OpenGeoSlide (se admiten «${WALL_FORMAT}» para muros y «${SLOPE_FORMAT}» para taludes)`;
}

/**
 * Aviso para un documento que no es de muro al abrirlo o al arrancar con él. Con un talud, dice que va al editor de
 * taludes; con un formato desconocido o un JSON inválido, dice por qué no se abrió. `name` es `null` sin nombre de archivo.
 */
export function notWallNotice(name: string | null, detected: NotWall): string {
  if (detected.kind === 'slope') {
    return name === null
      ? `El documento es un talud (formato «${SLOPE_FORMAT}»): ábralo en el editor de taludes.`
      : `«${name}» es un talud (formato «${SLOPE_FORMAT}»): ábralo en el editor de taludes.`;
  }
  return `No se pudo abrir ${name === null ? 'el documento' : `«${name}»`}: ${problemOf(detected)}.`;
}
