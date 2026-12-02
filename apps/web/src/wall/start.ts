// Documento con el que arranca la herramienta de muros (MB-E20.3): el texto de un `.ogw.json` o un documento nuevo del tipo
// pedido. Sin `initial`, como hasta ahora: el ejemplo por omisión. Puro: la página lo lee una vez, al montarse.

import { detectDocumentFormat, notWallNotice } from './documentFormat';
import type { BridgeSeed } from '../bridge/slopeToWall';
import { parseDocumentText, setAt, type Doc } from './form';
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

/**
 * Aviso de un muro creado desde un talud (MB-E26.1, que corrige MB-E24.4): «Muro creado desde el talud «X»: se copiaron N
 * datos y se invirtió el signo de k_v (en el muro, positivo hacia arriba). Complete los M datos que faltan.» Solo nombra la
 * conversión si la hubo. El texto lleva «k_v» con guion bajo: la aplicación lo pinta con subíndice (`SymbolText`).
 */
export function bridgeNoticeText(seed: Pick<BridgeSeed, 'slopeTitle' | 'copied' | 'kvConverted' | 'notCarried'>, missing: number): string {
  const copied = seed.copied === 1 ? 'se copió 1 dato' : `se copiaron ${seed.copied} datos`;
  const lost = seed.notCarried ?? [];
  // MB-E33.2: con algo nombrado el aviso no afirma que no falte nada: lo no trasladado es trabajo del ingeniero.
  const todo = missing === 0 ? (lost.length === 0 ? 'No falta ningún dato.' : 'Revise lo que no se trasladó.') : missing === 1 ? 'Complete el dato que falta.' : `Complete los ${missing} datos que faltan.`;
  // MB-E31.9: lo que el muro no recibió se nombra aquí, no solo en las filas grises de un diálogo que ya se cerró.
  const not = lost.length === 0 ? '' : ` ${lost.length === 1 ? 'No se trasladó' : 'No se trasladaron'}: ${lost.length === 1 ? lost[0] : `${lost.slice(0, -1).join(', ')} y ${lost[lost.length - 1]}`}.`;
  return `Muro creado desde el talud «${seed.slopeTitle}»: ${copied}${seed.kvConverted ? ' y se invirtió el signo de k_v (en el muro, positivo hacia arriba)' : ''}.${not} ${todo}`;
}

/** Con qué arranca el muro: un `.ogw.json` (su texto y su nombre, o `null` si viene de un ejemplo), un tipo nuevo o un talud (MB-E24). */
export type WallInitial = { text: string; fileName: string | null } | { newKind: WallKind } | { fromSlope: BridgeSeed };

export interface WallStart {
  doc: Doc;
  fileName: string | null;
  /** `false` solo para un documento nuevo: tiene trabajo sin guardar. */
  saved: boolean;
  /** Ejemplo que muestra el selector; `''` si el documento no es un ejemplo. */
  example: string;
  /** Aviso de arranque, o `null`. */
  notice: string | null;
  /** `true` si el aviso lleva símbolos con «_» (k_v) que se pintan con subíndice; el aviso de un archivo no (su nombre puede llevar «_»). */
  noticeSymbols?: boolean;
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
  if ('fromSlope' in initial) {
    // El esqueleto del tipo (MB-E23) con los datos que el puente mapeó; lo demás queda por completar. Sin guardar.
    const { fromSlope: seed } = initial;
    let doc = skeletonOf(seed.kind);
    for (const patch of seed.patches) doc = setAt(doc, patch.path, patch.value);
    doc = setAt(doc, 'meta.title', `Muro desde «${seed.slopeTitle}»`);
    return {
      doc,
      fileName: null,
      saved: false,
      example: '',
      notice: bridgeNoticeText(seed, missingFields(seed.kind, doc).length),
      noticeSymbols: true,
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
