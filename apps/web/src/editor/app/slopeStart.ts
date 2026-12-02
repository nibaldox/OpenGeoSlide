// Con qué arranca el talud al llegar desde el muro (MB-E22.2 y MB-E27). Lógica pura, sin React: la prueba `slopeStart.test.ts` la cubre
// en Node. «Talud vacío» y «Talud simple…» arrancan con el modelo vacío (el segundo abre además el diálogo de talud simple);
// un `.ogs.json` arranca con su texto; «Revisar la estabilidad global…» arranca con el talud armado a partir del muro, su origen en
// memoria (los polígonos rígidos, el pie y los anclajes) y su aviso; sin nada que llegue, el modelo inicial del editor.

import type { SlopeOpen } from '../../appKind';
import { publishedExampleOf, type IdentifiedOrigin } from '../../bridge/wallReview';
import type { ModelDoc } from '../types';

/** Aviso del talud creado desde un muro (MB-E27.3). */
export function wallSlopeNotice(wallTitle: string): string {
  return `Talud creado desde el muro «${wallTitle}» para revisar su estabilidad global: el muro es una región rígida y los anclajes, refuerzos. Pulse «Calcular».`;
}

export type SlopeStart =
  | { from: 'initial' }
  | { from: 'file'; text: string; fileName: string }
  | { from: 'empty'; simpleDialog: boolean }
  | { from: 'wall'; model: ModelDoc; origin: IdentifiedOrigin; notice: string };

export function slopeStart(open: SlopeOpen | undefined): SlopeStart {
  if (open === undefined) return { from: 'initial' };
  if ('newSlope' in open) return { from: 'empty', simpleDialog: open.newSlope === 'simple' };
  if ('fromWall' in open) {
    // MB-E32.4: con el texto del muro, el origen dice si es el ejemplo canónico del catálogo (la línea de FHWA compara solo con él).
    const origin: IdentifiedOrigin = open.wallText === undefined ? open.fromWall.origin : { ...open.fromWall.origin, example: publishedExampleOf(open.wallText) };
    return { from: 'wall', model: open.fromWall.model, origin, notice: wallSlopeNotice(open.fromWall.wallTitle) };
  }
  return { from: 'file', text: open.text, fileName: open.fileName };
}
