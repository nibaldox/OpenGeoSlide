import type { AnalysisSettings, Direction, Material, Meta, Model, Point, PoreGrid, Region,
              SearchSpec, SurfaceSpec, Load, Reinforcement } from '../engine/types';
import type { Viewport } from '../geometry/viewport';

/** Documento = Model v0.2 completo (el editor abre v0.1 y v0.2, y guarda siempre v0.2). Nunca lleva campos de UI (deny_unknown_fields). */
export type ModelDoc = Model;
export type Tool = 'select' | 'add_vertex' | 'draw_region' | 'split_region' | 'draw_reinforcement' | 'pan';

export type Selection =
  | { kind: 'none' }
  | { kind: 'vertex'; regionIndex: number; vertexIndex: number }
  | { kind: 'region'; regionIndex: number }
  | { kind: 'material'; materialId: string }
  | { kind: 'piezo_point'; index: number }
  /** Punto `index` de la piezométrica con nombre `id` (v0.10, F10.2). */
  | { kind: 'named_piezo_point'; id: string; index: number }
  /** Grilla de presiones `id` (v0.10, F10.4): se resaltan sus marcas en el lienzo. */
  | { kind: 'pore_grid'; id: string }
  | { kind: 'surface_circle' }
  /** Vértice `index` de la polilínea fija de falla (F3.3). */
  | { kind: 'surface_vertex'; index: number }
  | { kind: 'search_range'; which: 'entry' | 'exit' }
  | { kind: 'load'; index: number }
  /** Refuerzo `index` de `reinforcements` (v0.4). */
  | { kind: 'reinforcement'; index: number }
  /** Extremo `end` del refuerzo `index`: 1 es la cabeza (x1, y1) y 2 la punta (x2, y2) (v0.4). */
  | { kind: 'reinforcement_end'; index: number; end: 1 | 2 };

export interface EditorUi {
  tool: Tool;
  selection: Selection;
  viewport: Viewport | null;          // no se persiste
  snap: { vertex: boolean; axis: boolean; gridStep: number | null; radiusPx: number };
  /** Puntos del trazo en curso de «Dibujar región» o «Dividir región» (los publica el lienzo; 0 = sin trazo). No se persiste. */
  tracePoints: number;
}

/** Códigos de las incidencias locales del editor (prefijo `editor.`). */
export type EditorIssueCode =
  | 'editor.self_intersection'
  | 'editor.region_overlap'
  | 'editor.too_few_vertices'
  | 'editor.duplicate_vertex'
  | 'editor.missing_material'
  | 'editor.duplicate_material'
  | 'editor.out_of_range'
  | 'editor.piezo_order'
  | 'editor.load_range'
  | 'editor.degenerate_region'
  | 'editor.no_surface'
  | 'editor.water_unit_weight'
  | 'editor.water_unit_weight_default' // E15m-9: nota (no bloquea)
  | 'editor.reserved_material_id' // MB-E33.1: nota (no bloquea): un material usa el id reservado del muro rígido sin serlo
  // Refuerzos (v0.4, F4.2): uno por regla de validación.
  | 'editor.reinforcement_duplicate_id'
  | 'editor.reinforcement_empty_id'
  | 'editor.reinforcement_non_finite'
  | 'editor.reinforcement_zero_length'
  | 'editor.reinforcement_capacity'
  | 'editor.reinforcement_spacing'
  | 'editor.reinforcement_pullout'
  | 'editor.reinforcement_bonded_length'
  | 'editor.reinforcement_angle'
  | 'editor.reinforcement_sheet_pile_vertical'
  | 'editor.reinforcement_version'
  | 'editor.rapid_drawdown' // AG-2 (E20b §1): las reglas del desembalse rápido, con el texto del motor
  // Probabilidad (v0.9, F9.1): un código para los errores E-02 a E-22 (el texto es el del motor) y otro para la nota de variables sin fuente.
  | 'editor.probabilistic'
  | 'editor.variables_without_source'
  // Agua con nombre (v0.10, F10.2 y F10.4).
  | 'editor.piezometric_id'
  | 'editor.piezometric_line'
  | 'editor.pore_grid'
  | 'editor.water_source_missing';

/** `path` es un puntero JSON, p. ej. "/regions/0/polygon/2". */
export interface Issue {
  source: 'local' | 'engine';
  severity: 'error' | 'aviso' | 'nota';
  code: string;        // local: un EditorIssueCode ("editor.self_intersection"); motor: "InvalidModel" o código de aviso
  text: string;        // español, sin voseo
  path: string | null;
  /** Detalle técnico (código del analizador, posición…), aparte del texto: la UI lo muestra colapsado. */
  detail?: string;
}

export interface Diagnostics {
  status: 'idle' | 'checking' | 'ok' | 'error' | 'stale';
  issues: Issue[];
  revision: number;    // revisión de doc a la que corresponden
}

export interface EditorState {
  doc: ModelDoc;
  revision: number;                       // sube con cada cambio de doc (no de ui)
  /** Sube con cada `doc/load` y `doc/replace`: lo que el lienzo guarda aparte del documento (el trazo en curso) deja de valer. */
  docEpoch: number;
  ui: EditorUi;
  history: { past: ModelDoc[]; future: ModelDoc[] };  // máx. 200
  file: { name: string | null; savedRevision: number };
  diagnostics: Diagnostics;
  gesture: { label: string; before: ModelDoc } | null;
  /**
   * El último comando que el reductor rechazó por una regla que el usuario debe conocer (hoy: cambiar el material del muro, MB-E33.9). El documento no
   * cambia; `n` sube con cada rechazo para que un mismo texto se anuncie otra vez. No se persiste.
   */
  refusal?: { n: number; text: string };
  /**
   * Lo que el reductor aplicó y el usuario debe oír aunque no lo vea (hoy: la región del muro quedó con otro material, MB-E33.10.g). El documento sí
   * cambia; `n` sube con cada anuncio. Deshacer y rehacer no lo escriben de nuevo. No se persiste.
   */
  announcement?: { n: number; text: string };
}

export type EditorCommand =
  | { type: 'vertex/move'; regionIndex: number; vertexIndex: number; to: Point }
  | { type: 'vertex/insert'; regionIndex: number; afterIndex: number; at: Point }
  | { type: 'vertex/remove'; regionIndex: number; vertexIndex: number }
  | { type: 'region/add'; region: Region }
  | { type: 'region/remove'; regionIndex: number }
  | { type: 'region/setPolygon'; regionIndex: number; polygon: Point[] }   // reemplaza el contorno (dividir región); mínimo 3 puntos
  | { type: 'region/setMaterial'; regionIndex: number; materialId: string }
  | { type: 'material/upsert'; material: Material }
  | { type: 'material/remove'; materialId: string }   // falla si una región lo usa
  | { type: 'water/setUnitWeight'; value: number | undefined }
  | { type: 'piezo/set'; points: Point[] | null }
  // Agua con nombre (v0.10, WEB-agua, F10.2 y F10.4). Renombrar actualiza en cascada las referencias; borrar una fuente en uso es inválido.
  | { type: 'water/piezometric/add'; id: string; line: Point[] }
  | { type: 'water/piezometric/setLine'; id: string; line: Point[] }
  | { type: 'water/piezometric/rename'; id: string; to: string }
  | { type: 'water/piezometric/remove'; id: string }
  | { type: 'water/poreGrid/upsert'; index: number | null; grid: PoreGrid }   // index null = agregar
  | { type: 'water/poreGrid/remove'; id: string }
  | { type: 'surface/set'; surface: SurfaceSpec | null }
  | { type: 'search/set'; search: SearchSpec | null }
  | { type: 'analysis/patch'; patch: Partial<AnalysisSettings> }
  | { type: 'slope/setDirection'; direction: Direction }
  | { type: 'meta/patch'; patch: Partial<Meta> }
  | { type: 'units/set'; units: string }               // cambia solo la etiqueta del sistema de unidades; NO convierte ningún valor
  | { type: 'units/convert'; units: 'SI' | 'imperial' } // reescribe los valores al otro sistema (FS invariante): un solo paso deshacible
  | { type: 'seismic/set'; seismic: { kh: number; kv: number } | null }
  | { type: 'loads/set'; loads: Load[] }
  | { type: 'load/upsert'; index: number | null; load: Load }   // index null = agregar
  | { type: 'load/remove'; index: number }
  | { type: 'reinforcement/upsert'; index: number | null; reinforcement: Reinforcement }   // index null = agregar (v0.4)
  | { type: 'reinforcement/remove'; index: number }
  | { type: 'doc/replace'; doc: ModelDoc; fileName: string | null }  // deshacible (importación)
  | { type: 'doc/load'; doc: ModelDoc; fileName: string | null };    // Nuevo, Abrir, Ejemplos, Recuperar: reinicia el historial

export type UiAction =                 // no entra en historial
  | { type: 'ui/select'; selection: Selection }
  | { type: 'ui/tool'; tool: Tool }
  | { type: 'ui/viewport'; viewport: Viewport | null }
  | { type: 'ui/snap'; patch: Partial<EditorUi['snap']> }
  | { type: 'ui/trace'; points: number };

/** Fachada para canvas y paneles. Solo W1 la implementa. */
export interface EditorStore {
  getState(): EditorState;
  subscribe(listener: () => void): () => void;
  dispatch(action: EditorCommand | UiAction): void;
  undo(): void;
  redo(): void;
  beginGesture(label: string): void;   // un gesto = una entrada de historial
  endGesture(): void;
  cancelGesture(): void;
  setDiagnostics(d: Diagnostics): void;
}
