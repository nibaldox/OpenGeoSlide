// Módulo diferido del muro continuo anclado (`wall.type === "anchored_wall"`, formato 0.3; MB3-E9 E-1): la ÚNICA entrada del chunk 0.3.
// Todo lo que la web hace con la 0.3 vive bajo `wall/anchored/` y `WallApp` lo pide con `import('./anchored/module')` solo cuando el documento es de este
// tipo; el núcleo (chunk principal de la ruta de muros) solo lleva `AnchoredModule` como tipo y la costura de carga (≤ +2 048 B, `carga_diferida.mjs`).
//
// ── Interfaz ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//
// `AnchoredModule` es lo que `WallApp` usa para todo lo de la 0.3 en lugar de las funciones síncronas de la 0.1 y la 0.2 (`skeletonOf`,
// `validateDocument`, `wallSteps`, `missingFields`, `stepOfPath`, `wallStepStates`, `WallForm02`, las vistas de `wall/views/` y `wallRunStatus`). Cada
// miembro dice la pista que lo implementa. Cada pista edita SOLO su carpeta o archivo y su stub exporta el objeto con el tipo de aquí (`AnchoredEditor`,
// `AnchoredResults`); `module.ts` los reúne y NINGUNA pista lo vuelve a tocar.
//
//   T1 · editor (`wall/anchored/editor/index.ts`, exporta `editor: AnchoredEditor`)
//     skeleton()                         documento nuevo («Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado»): el esqueleto que pide los datos.
//     steps                              los seis pasos de E9 E-3 (Muro · Suelo · Agua y sobrecarga · Anclajes · Sección · Fondo); `optional` en los dos últimos.
//     stepOfPath(path)                   paso que edita una ruta (`anchors.rows[1].depth`), o `null`: el «Ir al campo» y las incidencias lo usan.
//     validate(doc)                      `validateLocal03`: LISTA de incidencias con ruta (`Issue[]`); el motor sigue siendo la autoridad.
//     missingFields(doc)                 campos obligatorios que faltan, por paso y en el orden del formulario (alimenta «Faltan N datos» y el aviso del Lienzo); con `by_stratum`, el estrato que el bulbo cruza sin q_u («falta: la fila N usa by_stratum») depende de la geometría y no se anticipa: se detecta al calcular.
//     stepStates(doc, issues, drafts)    resumen y estado de cada paso (`Record<id, StepState>`); `issues` es la salida de `validate`, `drafts` las rutas con borrador.
//     Form                               formulario del paso activo (`{ ctx, onReplace, step }`), como `WallForm02`; `key={epoch}` lo remonta al cargar otro documento.
//
//   T2 · resultados (`wall/anchored/results/index.ts`, exporta `results: AnchoredResults`)
//     Canvas, Results                    las vistas «Lienzo» y «Resultados» (`WallViewProps` + `link`); todas las vistas quedan montadas, también sin cálculo.
//     contents                           lo que trae el informe, para la vista «Informe» (lista de `ReportView`).
//     hud(report)                        resumen del cálculo (el mismo `WallHud` de las demás vistas), o `null`. E9 E-5: «N filas · T máx · M diseño», con `basal` el FS de fondo.
//     status(report)                     chip de un cálculo vigente (`text`, `title`, `tone`): `warn` con una fila no factible, `basal.ok` falso o levantamiento; nunca `ok` junto a un FS.
//     csv                                `{ label, fileName(doc) }`: «Cargas por anclaje (CSV)» y `<slug>-cargas.csv`. Los bytes los da `wallEngine.alternativesCsv`.
//
//   T3 · diálogo del puente (`bridge/WallToSlopeDialog03.tsx`, export por omisión del componente)
//     Dialog                             `lazy(() => import('../../bridge/WallToSlopeDialog03'))`: su propio chunk, pedido solo al abrir «Revisar la estabilidad global»
//                                        con todas las filas factibles. Props: `AnchoredDialogProps`. El 0.9 (`WallToSlopeDialog`) no cambia.
//
// Lo que no depende de las pistas y ya hace `WallApp`: pedir este módulo con `import()` cuando `kind === 'anchored_wall'` (el panel Modelo dice «Cargando el muro continuo anclado…» con
// `role="status"` mientras llega), calcular con `wallEngine.design`, dejar «Informe PDF» deshabilitado con `pdfBlocked`, habilitar el CSV con su rótulo, habilitar «Revisar la
// estabilidad global…» con `feasible` y abrir `Dialog`. Las vistas reciben `link` (un `FieldLink` que ya usa `stepOfPath`). «Nuevo ▸ Muro ▸ Muro continuo anclado» nace con el
// esqueleto mínimo del núcleo (`skeletonOf`) y, cuando llega el módulo, con `skeleton()` y el aviso «Documento nuevo de tipo…» con los datos que cuenta `missingFields`.
//
// Reglas del chunk (las vigila `module.test.ts` y `carga_diferida.mjs`): fuera de `wall/anchored/` y de `bridge/WallToSlopeDialog03.tsx` solo se nombra este directorio con
// `import type` o con `import('./anchored/module')`; `types03.ts` es el único archivo que el núcleo importa (solo tipos). El diálogo y los tres módulos del puente 0.3
// (`wallToSlope03`, `requiredShear03`, `anchoredWall`) los importa solo `WallToSlopeDialog03`.
//
// Peso (MB3-E9 E-1): el núcleo de la ruta de muros (JS inicial con un berlinés) suma como mucho 2 048 B sobre 500 793 B; la costura ocupa ~1 975 B de ellos. Un módulo de `wall/` o de
// `ui/` que este chunk importa y que el núcleo ya trae (`form.ts`, `io.ts`, `formFields.tsx`, `labels.tsx`…) sale del chunk de `WallApp` a uno común y cuesta «pegamento» entre
// chunks en el núcleo: medido, `form`/`io`/`form02` con tres nombres usados (`parsePath`, `fileSlug`, `skeletonOf`) sumaron 316 B. Los stubs no importan nada del núcleo; las pistas lo hacen
// con criterio y miden con `carga_diferida.mjs` (el módulo que solo importa tipos del núcleo no cuesta nada).

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { StepState } from '../../editor/app/shellModel';
import type { FormContext } from '../formFields';
import type { Doc, Issue } from '../form';
import type { FieldLink } from '../labels';
import type { MissingField, WallStep } from '../state/steps';
import type { WallHud } from '../views/runModel';
import type { WallRunStatus, WallViewProps } from '../views/types';
import { editor } from './editor';
import { results } from './results';
import type { AnchoredReport } from './types03';

/** Props del formulario de un paso (las de `WallForm02` menos `kind`). */
export interface AnchoredFormProps {
  ctx: FormContext;
  /** Reemplaza el documento entero (una lista que cambia de forma: agregar o quitar un estrato o una fila); `key` junta las ediciones seguidas. */
  onReplace: (doc: Doc, key?: string) => void;
  /** Id del paso activo (uno de `AnchoredModule.steps`). */
  step: string;
}

/** Props de las vistas «Lienzo» y «Resultados»: las comunes de las vistas del muro y el enlace «Ir al campo» ya resuelto con `stepOfPath`. */
export interface AnchoredViewProps extends WallViewProps {
  link: FieldLink;
}

/** T1: el editor. */
export interface AnchoredEditor {
  skeleton(): Doc;
  readonly steps: readonly WallStep[];
  stepOfPath(path: string): string | null;
  validate(doc: Doc): Issue[];
  missingFields(doc: Doc): MissingField[];
  stepStates(doc: Doc, issues: readonly Issue[], draftKeys: readonly string[]): Record<string, StepState>;
  Form: ComponentType<AnchoredFormProps>;
}

/** T2: las vistas de resultados, el HUD, el chip y el CSV. */
export interface AnchoredResults {
  Canvas: ComponentType<AnchoredViewProps>;
  Results: ComponentType<AnchoredViewProps>;
  /** Lo que trae el informe, en el orden de «Resultados». */
  readonly contents: readonly string[];
  hud(report: AnchoredReport): WallHud | null;
  /** Chip de un cálculo vigente (con un resultado de otra versión, `WallApp` dice «Resultados desactualizados»). */
  status(report: AnchoredReport): Pick<WallRunStatus, 'text' | 'title' | 'tone'>;
  readonly csv: { readonly label: string; fileName(doc: Doc): string };
}

/** T3: lo que recibe el diálogo «Revisar la estabilidad global» de la 0.3. */
export interface AnchoredDialogProps {
  /** El documento 0.3 con el que se calculó el informe (`run.text`). */
  text: string;
  report: AnchoredReport;
  /** Cierra el diálogo (también si hay un cálculo en curso: lo cancela y libera su worker). */
  onCancel: () => void;
  /** «Abrir el talud» (`{ text, fileName: '<slug>-estabilidad-global.ogs.json' }`): resuelve a `false` si no se abrió (no se confirmó descartar el muro). */
  onOpenSlope: (open: { text: string; fileName: string }) => Promise<boolean>;
  /** «Ir al campo» del muro (ruta del documento): cierra el diálogo y lleva al campo. */
  onGoToField: (path: string) => void;
}

/** Todo lo que `WallApp` pide al chunk de la 0.3. Lo que no es de una pista (`Dialog`, `pdfBlocked`, `feasible`, `mark`) lo pone este archivo. */
export interface AnchoredModule extends AnchoredEditor, AnchoredResults {
  /** T3, cargado por `lazy`: el diálogo del puente. */
  Dialog: LazyExoticComponent<ComponentType<AnchoredDialogProps>>;
  /** `title` de «Informe PDF», que con la 0.3 queda siempre deshabilitado (MB3-E9 E-2). Es el mismo texto con que `report/content.ts` rechaza el informe. */
  readonly pdfBlocked: string;
  /** Todas las filas son factibles (lo que habilita «Revisar la estabilidad global»); `false` con un informe que no es de la 0.3. */
  feasible(report: AnchoredReport): boolean;
  /** Marca exclusiva de este chunk: `docs/mb/e2e/carga_diferida.mjs` lo reconoce por ella (no la use otro archivo). */
  readonly mark: string;
}

export const anchoredModule: AnchoredModule = {
  ...editor,
  ...results,
  Dialog: lazy(() => import('../../bridge/WallToSlopeDialog03')),
  pdfBlocked: 'El informe PDF del muro continuo anclado aún no está disponible',
  feasible: (report) => report.rows?.every((row) => row.feasible) ?? false,
  mark: 'ogs-wall-anchored-0.3',
};
