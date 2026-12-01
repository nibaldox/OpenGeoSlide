// Catálogo de casos de muro: los JSON de `verification/wall/cases/` y el texto de cada `.ogw.json` que nombran. Vive en el
// módulo diferido de los casos de muro: no entra en la ruta de muros ni en la del talud hasta que se elige «Muros».
// La ruta es relativa a este archivo (src/wallCases/): ../../../../ es la raíz del repositorio.

import type { WallCase } from './types';

const caseFiles = import.meta.glob('../../../../verification/wall/cases/*.json', { eager: true, import: 'default' }) as Record<string, WallCase>;
const documentFiles = import.meta.glob('../wall/examples/*.ogw.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;

export interface WallCaseEntry {
  key: string;
  wallCase: WallCase;
  /** Texto del `.ogw.json` del caso, o null si el archivo no está entre los ejemplos de la web. */
  documentText: string | null;
}

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** El texto del documento que nombra `document` (ruta del repositorio), buscado por nombre de archivo entre los ejemplos. */
export function documentTextFor(document: string, files: Readonly<Record<string, string>> = documentFiles): string | null {
  const name = baseName(document);
  const found = Object.keys(files).find((p) => baseName(p) === name);
  return found === undefined ? null : (files[found] as string);
}

/** Los casos de muro en el orden de sus archivos (A, B, C, D). */
export function loadWallCases(): WallCaseEntry[] {
  return Object.entries(caseFiles)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, wallCase]) => ({ key: path, wallCase, documentText: documentTextFor(wallCase.document) }));
}
