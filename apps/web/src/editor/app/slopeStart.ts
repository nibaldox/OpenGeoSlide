// Con qué arranca el talud al llegar desde el muro (MB-E22.2). Lógica pura, sin React: la prueba `slopeStart.test.ts` la cubre
// en Node. «Talud vacío» y «Talud simple…» arrancan con el modelo vacío (el segundo abre además el diálogo de talud simple);
// un `.ogs.json` arranca con su texto; sin nada que llegue, el modelo inicial del editor.

import type { SlopeOpen } from '../../appKind';

export type SlopeStart =
  | { from: 'initial' }
  | { from: 'file'; text: string; fileName: string }
  | { from: 'empty'; simpleDialog: boolean };

export function slopeStart(open: SlopeOpen | undefined): SlopeStart {
  if (open === undefined) return { from: 'initial' };
  if ('newSlope' in open) return { from: 'empty', simpleDialog: open.newSlope === 'simple' };
  return { from: 'file', text: open.text, fileName: open.fileName };
}
