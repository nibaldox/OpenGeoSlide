// Contrato de las vistas del documento de muro (MB-E19, modelo A, fase 1, ola 2). Lo escribe el coordinador: P1-U1 monta
// estas vistas en `WallApp` y P1-U2 las implementa en `src/wall/views/`. Cambiar una firma de este archivo es una enmienda.

import type { ComponentType } from 'react';
import type { Tone } from '../../editor/app/shellModel';
import type { IconProps } from '../../ui/icons';
import type { WallErrorView } from '../format';
import type { Doc } from '../form';
import type { MissingField } from '../state/steps';
import type { WallAnyReport, WallKind } from '../types';

/** Vistas del documento de muro: «Alternativas» solo existe para el muro berlinés (`soldier_pile_lagging`). */
export type WallViewId = 'canvas' | 'results' | 'alternatives' | 'report';

/** Definición de una pestaña del tablist «Vistas» (la misma forma que `ViewTabDef<V>` del armazón genérico). */
export interface WallViewDef {
  id: WallViewId;
  /** `wa-view-<id>`. */
  tabId: string;
  /** `wa-view-<id>-panel`. */
  panelId: string;
  /** «Lienzo», «Resultados», «Alternativas», «Informe»: nombre accesible de la pestaña y título (h2) de la vista. */
  label: string;
  /** 1…n, en el orden de la lista. */
  number: number;
  icon: ComponentType<IconProps>;
}

/** Último cálculo del documento. `revision` es la del store cuando se lanzó (P1-W): vale si coincide con la actual. */
export type WallRun =
  | { kind: 'idle' }
  | { kind: 'running'; revision: number }
  | { kind: 'ok'; revision: number; report: WallAnyReport; text: string }
  | { kind: 'error'; revision: number; fatal: boolean; view: WallErrorView };

/** Props comunes de las cuatro vistas. */
export interface WallViewProps {
  kind: WallKind;
  doc: Doc;
  run: WallRun;
  /** El resultado de `run` corresponde al documento actual y no hay campos con borrador inválido. */
  current: boolean;
  /** Caso elegido en la tabla de casos (voladizo); `null` = el caso con el FS mínimo. El HUD y la figura lo siguen. */
  selectedCase: string | null;
  onSelectCase: (caseId: string | null) => void;
  /** Llevar al campo de una ruta JSON (un error o un aviso con ruta): `WallApp` elige el paso con `stepOfPath` y enfoca el campo. */
  onGoToField: (path: string) => void;
  /** Cambiar de vista (enlaces «Ver en Resultados» del HUD, por ejemplo). */
  onViewChange: (view: WallViewId) => void;
  /**
   * Aviso de «Calcular» con datos que faltan (MB-E23.3): la lista de los que faltan, si el usuario ya pulsó «Calcular» con
   * ellos; `null` si no hay que mostrarlo. El Lienzo lo pone en su área de mensajes.
   */
  missingNotice: readonly MissingField[] | null;
}

/** Exportaciones que ofrece `WallApp` (las mismas que el menú «Exportar»); `blocked` = por qué no se puede, o `null`. */
export interface WallExports {
  blocked: string | null;
  onReportJson: () => void;
  /** Informe PDF (MB-E25): el módulo, jsPDF y las fuentes se cargan al pulsar. Ausente donde no hay PDF (pruebas de componentes). */
  onReportPdf?: () => void;
  /** Se está generando el PDF: el botón lo dice y no admite otro clic. */
  reportPdfBusy?: boolean;
  /** Alternativas del berlinés en CSV (o las cargas por anclaje de la 0.3); `null` si el tipo no tiene tabla. */
  onAlternativesCsv: (() => void) | null;
  /** Rótulo del botón del CSV si no es «Alternativas (CSV)» (el de la 0.3 sale de `AnchoredModule.csv`). */
  alternativesLabel?: string;
  /** Por qué «Informe PDF» no existe para este tipo (siempre deshabilitado, con este `title`), o `null`/ausente si existe. */
  reportPdfBlocked?: string | null;
}

/** Editor JSON del documento, que pasa a la vista «Informe» (sección «Documento .ogw.json»). */
export interface WallJsonEditor {
  text: string;
  /** Mensaje de error del texto, o `null`. */
  error: string | null;
  onChange: (text: string) => void;
}

/** Chip de estado de la cabecera (`span.gs-chip.ua-chip[data-tone]`, `data-testid="run-status"`). */
export interface WallRunStatus {
  /** Una línea corta: «Listo para calcular», «Calculando…», «Calculado · FS mín. 1,380», «Resultados desactualizados», «Error de cálculo». */
  text: string;
  /** Tono del chip; nunca `ok` junto a un FS (regla del armazón). */
  tone: Tone;
  /** Texto completo para `title`. */
  title: string;
}
