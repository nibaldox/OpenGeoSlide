// Documento con el que arranca la herramienta de muros (MB-E20.3): el texto de un `.ogw.json` o un documento nuevo del tipo
// pedido. Sin `initial`, como hasta ahora: el ejemplo por omisión. Puro: la página lo lee una vez, al montarse.

import { detectDocumentFormat, notWallNotice } from './documentFormat';
import { parseDocumentText, type Doc } from './form';
import { KIND_TITLES, skeletonOf } from './form02';
import { WALL_EXAMPLES } from './examples';
import { missingFields } from './state/steps';
import type { WallKind } from './types';

/**
 * Aviso de un documento nuevo del tipo (MB-E23.5), con los datos que faltan: «Documento nuevo de tipo «X». Complete los N
 * datos que faltan o abra un ejemplo desde «Archivo».» (con «el dato que falta» si es 1).
 */
export function newDocumentText(kind: WallKind, missing: number): string {
  const todo = missing === 1 ? 'Complete el dato que falta' : `Complete los ${missing} datos que faltan`;
  return `Documento nuevo de tipo «${KIND_TITLES[kind]}». ${todo} o abra un ejemplo desde «Archivo».`;
}

/** El aviso de un documento nuevo del tipo, con los datos que faltan de su esqueleto. */
export function newDocumentNotice(kind: WallKind): string {
  return newDocumentText(kind, missingFields(kind, skeletonOf(kind)).length);
}

/** Con qué arranca el muro: un `.ogw.json` (su texto y su nombre, o `null` si viene de un ejemplo) o un tipo nuevo. */
export type WallInitial = { text: string; fileName: string | null } | { newKind: WallKind };

export interface WallStart {
  doc: Doc;
  fileName: string | null;
  /** `false` solo para un documento nuevo: tiene trabajo sin guardar. */
  saved: boolean;
  /** Ejemplo que muestra el selector; `''` si el documento no es un ejemplo. */
  example: string;
  /** Aviso de arranque, o `null`. */
  notice: string | null;
}

function defaultStart(notice: string | null): WallStart {
  const first = WALL_EXAMPLES[0];
  const parsed = parseDocumentText(first.text);
  return { doc: parsed.ok ? parsed.doc : {}, fileName: null, saved: true, example: first.file, notice };
}

/** Documento de arranque. Un texto que no es de muro no se abre: arranca con el ejemplo por omisión y lo dice. */
export function wallStart(initial?: WallInitial): WallStart {
  if (initial === undefined) return defaultStart(null);
  if ('newKind' in initial) {
    return {
      doc: skeletonOf(initial.newKind),
      fileName: null,
      saved: false,
      example: '',
      notice: newDocumentNotice(initial.newKind),
    };
  }
  const detected = detectDocumentFormat(initial.text);
  if (detected.kind === 'wall') {
    // Un archivo abierto por nombre no es un ejemplo, aunque su texto coincida con uno (como «Abrir» hasta ahora).
    const example = initial.fileName === null ? (WALL_EXAMPLES.find((entry) => entry.text === initial.text)?.file ?? '') : '';
    return {
      doc: detected.doc,
      fileName: initial.fileName,
      saved: true,
      example,
      notice: initial.fileName === null ? null : `Documento abierto: ${initial.fileName}.`,
    };
  }
  return defaultStart(notWallNotice(initial.fileName, detected));
}
