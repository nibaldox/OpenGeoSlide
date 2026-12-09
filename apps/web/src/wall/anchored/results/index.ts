// T2 · resultados del muro continuo anclado (MB3-E9 E-5): el Lienzo (perfil con bulbos por estrato y presiones apiladas), las tablas de Resultados, el HUD, el chip y el CSV. Reemplaza el stub de
// la costura MB3-E-SEAM y sigue exportando `results: AnchoredResults` (`../module.ts` documenta cada miembro). Todo vive en esta carpeta; lo que importa del núcleo (`labels`, `ViewBody`,
// `MissingNotice`, `FigureBoundary`, `scrollable`, `geometry`) ya viaja en el chunk principal de la ruta de muros y se mide con `carga_diferida.mjs` (ver el informe de la pista).

import type { AnchoredResults } from '../module';
import { Canvas03 } from './Canvas03';
import { Results03 } from './Results03';
import { contents03, csv03, hud03, status03 } from './summary03';

export const results: AnchoredResults = {
  Canvas: Canvas03,
  Results: Results03,
  contents: contents03,
  hud: hud03,
  status: status03,
  csv: csv03,
};
