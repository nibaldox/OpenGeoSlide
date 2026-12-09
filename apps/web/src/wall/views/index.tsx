// Vistas del documento de muro (MB-E19, modelo A, fase 1, ola 2; P1-U2). Reexporta el contrato de `types.ts` y las piezas
// que `WallApp` usa: las definiciones de las pestañas, el chip de estado y las cuatro vistas.

export type { WallExports, WallJsonEditor, WallRun, WallRunStatus, WallViewDef, WallViewId, WallViewProps } from './types';
export { wallViews } from './viewDefs';
export { canCalculate, wallRunStatus } from './status';
export { WallCanvasView } from './CanvasView';
export { WallResultsView } from './ResultsView';
export { WallAlternativesView } from './AlternativesView';
export { WallReportView } from './ReportView';
