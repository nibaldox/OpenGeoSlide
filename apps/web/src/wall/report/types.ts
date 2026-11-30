// Tipos del informe PDF del muro (MB-E25). El contenido (`content.ts`) es puro y se prueba en Node sin jsPDF; el dibujo
// (`pdf.ts`, `figures.ts`) lo lleva al papel. El PDF usa el informe ya calculado: no llama al motor.

import type { Doc } from '../form';
import type { PressureDiagramInput, SectionInput } from '../figures/geometry';
import type { RetainingFigureInput } from '../figures/retaining';
import type { SheetPileFigureInput } from '../figures/sheetPile';
import type { SeismicChartInput } from '../figures/seismic';
import type { WallAnyReport, WallKind } from '../types';

/** Lo que pide el informe: el documento con el que se calculó, el informe del motor y la fecha. */
export interface WallReportInput {
  /** El documento calculado (`JSON.parse(run.text)` en la página). */
  doc: Doc;
  /** El informe del motor, tal cual: no se vuelve a calcular. */
  report: WallAnyReport;
  /** Fecha y hora de generación (ISO). */
  generatedAt: string;
  /** Fuente técnica del ejemplo publicado, si el documento es uno; `undefined` si no. */
  source?: string;
}

/** Una figura por dibujar, con los números ya armados por `figureInputs.ts`. */
export type WallFigureSpec =
  | { type: 'retaining'; input: RetainingFigureInput; caseName: string; legend: string[] }
  | { type: 'berlin'; section: SectionInput; pressure: PressureDiagramInput; legend: string[] }
  | { type: 'sheetPile'; input: SheetPileFigureInput; legend: string[] }
  | { type: 'seismic'; input: SeismicChartInput; legend: string[] };

export type WallBlock =
  | { kind: 'kv'; rows: [string, string][] }
  | { kind: 'table'; header: string[]; rows: string[][]; title?: string; align?: ('left' | 'right')[]; keepWholeChars?: number }
  | { kind: 'paragraph'; text: string; size?: number; bold?: boolean }
  | { kind: 'bullets'; title: string; items: string[] }
  | { kind: 'figure'; figure: WallFigureSpec };

export interface WallSection {
  id: string;
  title: string;
  blocks: WallBlock[];
}

export interface WallReportContent {
  kind: WallKind;
  /** Título del documento (`meta.title`), sin «_». */
  title: string;
  /** Nombre del tipo de muro. */
  kindLabel: string;
  /** `<meta.id>-informe.pdf`. */
  fileName: string;
  /** La portada: pares rótulo-valor. */
  cover: [string, string][];
  sections: WallSection[];
}
