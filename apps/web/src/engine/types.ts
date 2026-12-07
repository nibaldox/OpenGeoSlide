// Tipos fieles a briefs/00_CONTRATOS.md: §1 (modelo .ogs.json), §2 (caso de verificación)
// y §3 (AnalysisReport), con las enmiendas de briefs/01_CONTRATOS_FASE1.md (v0.2),
// briefs/02_CONTRATOS_FASE3.md (v0.3, F3.1-F3.7), briefs/03_CONTRATOS_REFUERZOS.md (v0.4, F4.1-F4.2 y F4.9),
// briefs/04_CONTRATOS_GRIETA_AGUA.md (v0.5, F5.1-F5.2) y briefs/05_CONTRATOS_FASE3B.md (v0.6, F6.1-F6.4 y F6.6) briefs/07_CONTRATOS_M1.md (v0.8, F8.1-F8.7 y F8.10) y briefs/09_CONTRATOS_M2.md con la enmienda E19a (v0.9, F9.1-F9.8).
// Los nombres son snake_case, igual que el JSON del motor.
// Los campos marcados como opcionales son los que tienen default en el motor (#[serde(default)]).

export type Point = [number, number];

/**
 * `undrained` exige version "0.3" (F3.2); `hoek_brown` y `shansep` exigen version "0.6" (F6.1-F6.3); `non_circular.global` exige "0.7" (F7.1);
 * `barton_bandis` y `shear_normal` exigen "0.8" (F8.2, F8.3). La lista con sus rótulos y versiones vive en `materialModels.ts`.
 */
export type MaterialModel = 'mohr_coulomb' | 'undrained' | 'hoek_brown' | 'shansep' | 'barton_bandis' | 'shear_normal';

export interface Meta {
  id?: string | null;
  title?: string | null;
  notes?: string | null;
}

/**
 * Parámetros del modelo `shansep` (v0.6, F6.3): `Su = ratio · σ′v · OCR^exponent`.
 * `exponent` vale 0,8 si se omite; debe existir exactamente uno de `ocr`, `pop` o `ocr_by_elevation`.
 */
export interface ShansepSpec {
  /** Cociente S, finito y > 0. */
  ratio: number;
  /** Exponente m, finito en [0, 1]; por defecto 0,8. */
  exponent?: number | null;
  /** Razón de sobreconsolidación constante (≥ 1). */
  ocr?: number | null;
  /** Presión de sobreconsolidación en la unidad de esfuerzo del modelo (≥ 0). */
  pop?: number | null;
  /** Tabla [[y, OCR], …] con al menos 2 filas, y estrictamente creciente y OCR ≥ 1. */
  ocr_by_elevation?: Point[] | null;
}

/**
 * Par `[x, y]` de una tabla del material (v0.8): `strength_curve` es `[σ′n, τ]` (F8.3) y `anisotropy` es `[α°, f]` (F8.4).
 * Es el mismo `Point`; el alias solo documenta el significado de las columnas.
 */
export type CurvePoint = Point;

/** Hacia dónde baja una junta en la sección (v0.8, F8.5): `right` baja hacia +x y `left` hacia −x. Obligatorio, también con dip 0 o 90. */
export type DipDirection = 'right' | 'left';

/** Ley de resistencia de una junta (v0.8, F8.5): `mohr_coulomb`, `barton_bandis` o `shear_normal`. */
export type JointModel = 'mohr_coulomb' | 'barton_bandis' | 'shear_normal';

/**
 * Residual de un material `mohr_coulomb` o de una junta `mohr_coulomb` (v0.8, F8.6): los dos campos son obligatorios, con c_r ≤ c y φ_r ≤ φ.
 * Con `analysis.strength_state = "residual"` el motor usa estos valores; con `"peak"` se guardan sin usarlos.
 */
export interface ResidualSpec {
  /** kPa (SI) o psf, ≥ 0 y ≤ la cohesión de pico. */
  cohesion: number;
  /** Grados, en el rango del par de pico y ≤ el ángulo de pico. */
  friction_angle: number;
}

/**
 * Resistencia de una junta (v0.8, F8.5), etiquetada por `model`. Sin campos de peso ni de agua: la junta solo cambia la resistencia
 * de la base. Cada ley admite solo sus campos: `mohr_coulomb` (`cohesion`, `friction_angle`, `residual?`), `barton_bandis` (`phi_r`, `jrc`,
 * `jcs`) y `shear_normal` (`strength_curve`). Todos son opcionales aquí; el motor exige los de cada ley.
 */
export interface JointStrength {
  model: JointModel;
  cohesion?: number | null;
  friction_angle?: number | null;
  phi_r?: number | null;
  jrc?: number | null;
  jcs?: number | null;
  strength_curve?: CurvePoint[] | null;
  residual?: ResidualSpec | null;
}

/**
 * Una familia de juntas de un material `mohr_coulomb` o `hoek_brown` (v0.8, F8.5). `dip` y `dip_direction` están en el marco del modelo:
 * no dependen del sentido de deslizamiento. La ventana A/B (grados, 0 ≤ a ≤ b ≤ 90) fija desde qué ángulo δ entre la junta y la base
 * la roca recupera su resistencia (δ ≤ a: la junta; δ ≥ b: la roca; en medio, interpolación lineal; a = b es un escalón).
 */
export interface JointSpec {
  /** Buzamiento aparente en la sección, en grados, en [0, 90]. */
  dip: number;
  dip_direction: DipDirection;
  /** Grados, 0 ≤ a ≤ b ≤ 90. */
  a: number;
  /** Grados, a ≤ b ≤ 90. */
  b: number;
  strength: JointStrength;
}

/** Estado de resistencia del análisis (v0.8, F8.6). Ausente es `peak`. */
export type StrengthState = 'peak' | 'residual';

export interface Material {
  id: string;
  name: string;
  model: MaterialModel;
  /** kN/m³ (SI) o pcf (imperial). */
  unit_weight: number;
  unit_weight_sat?: number | null;
  /** kPa (SI) o psf. Obligatoria con `mohr_coulomb` y prohibida con los demás modelos (F3.2, F6.2, F6.3). */
  cohesion?: number | null;
  /** Grados. Obligatoria con `mohr_coulomb` y prohibida con los demás modelos (F3.2, F6.2, F6.3). */
  friction_angle?: number | null;
  ru?: number | null;
  /** Su en `strength_datum` (kPa o psf, ≥ 0). Obligatoria con `undrained`; prohibida con los demás modelos. Solo version "0.3" o superior. */
  undrained_strength?: number | null;
  /** Cota y de referencia de Su (no una profundidad). Va junto con `strength_gradient`. Solo version "0.3" o superior. */
  strength_datum?: number | null;
  /** Variación de Su por unidad de longitud en y (kPa/m o psf/ft, finito y de cualquier signo): Su = Su₀ + (datum − y)·gradient. Solo version "0.3" o superior. */
  strength_gradient?: number | null;
  /** Tope de Su (≥ 0); solo con `strength_gradient`. Solo version "0.3" o superior. */
  strength_limit?: number | null;
  /** Resistencia a compresión simple de la roca intacta σci (kPa o psf, > 0). Obligatoria con `hoek_brown` (v0.6, F6.2). */
  ucs?: number | null;
  /** Índice de resistencia geológica en [0, 100]. Obligatorio con `hoek_brown` (v0.6, F6.2). */
  gsi?: number | null;
  /** Constante mi de la roca intacta (> 0). Obligatoria con `hoek_brown` (v0.6, F6.2). */
  mi?: number | null;
  /** Factor de perturbación D en [0, 1], sin valor por defecto. Obligatorio con `hoek_brown` (v0.6, F6.2). */
  disturbance?: number | null;
  /** Parámetros SHANSEP. Obligatorio con `shansep` (v0.6, F6.3). */
  shansep?: ShansepSpec | null;
  /** Ángulo de fricción residual φr en grados, en (0, 70). Obligatorio con `barton_bandis`; prohibido con los demás modelos (v0.8, F8.2). Exige version "0.8". */
  phi_r?: number | null;
  /** Coeficiente de rugosidad de la junta JRC, en [0, 20]. Obligatorio con `barton_bandis` (v0.8, F8.2). Exige version "0.8". */
  jrc?: number | null;
  /** Resistencia a compresión de las paredes JCS (kPa o psf, > 0). Obligatoria con `barton_bandis` (v0.8, F8.2). Exige version "0.8". */
  jcs?: number | null;
  /** Curva τ–σ′n `[[σ′n, τ], …]` (kPa o psf): de 2 a 100 pares, σ′n ≥ 0 estrictamente creciente y τ ≥ 0. Obligatoria con `shear_normal` (v0.8, F8.3). Exige version "0.8". */
  strength_curve?: CurvePoint[] | null;
  /** Moduladora de c y φ según la inclinación α de la base, `[[α°, f], …]` (v0.8, F8.4): de 2 a 50 pares, α en [−90, 90] estrictamente creciente y f ≥ 0. Solo en `mohr_coulomb`, `undrained` y `shansep`. Exige version "0.8". */
  anisotropy?: CurvePoint[] | null;
  /** De 1 a 4 familias de juntas (v0.8, F8.5). Solo en `mohr_coulomb` y `hoek_brown`; no va junto con `anisotropy`. Exige version "0.8". */
  joints?: JointSpec[] | null;
  /** Resistencia residual de un material `mohr_coulomb` (v0.8, F8.6). Exige version "0.8". */
  residual?: ResidualSpec | null;
  /**
   * Rol estructural del material (v0.9, MB-E35.1): el único valor es `"rigid_wall"`, el muro rígido que crea el diseño de muros. No cambia la física: solo
   * el aviso `rigid_wall_crossed`, el bloqueo del FS y la protección del editor. `null` cuenta como ausente. Exige version "0.9".
   */
  role?: 'rigid_wall' | null;
  /**
   * Piezométrica del material (v0.10, F10.2): el `id` de una línea de `water.piezometrics`, o `"dry"` (sin presión). Ausente: la línea por defecto
   * (`water.piezometric_line`). No va con `ru` ni con `pore_grid`. `null` cuenta como ausente. Exige version "0.10".
   */
  piezometric?: string | null;
  /** Grilla de presiones del material (v0.10, F10.4): el `id` de una de `water.pore_grids`. No va con `ru` ni con `piezometric`. Exige version "0.10". */
  pore_grid?: string | null;
  /** Hu (v0.10, F10.3): un número en [0, 1] o `"auto"` (cos²α de la línea del material). Ausente es 1. Solo con una línea. Exige version "0.10". */
  hu?: HuSpec | null;
  /** B̄ del material en [0, 1] (v0.10, F10.5): exceso de presión por incremento de tensión vertical en su base. Ausente es 0. Exige version "0.10". */
  bbar?: number | null;
  /** El peso de este material genera exceso de presión (v0.10, F10.5; relleno de la segunda etapa). Ausente es `false`. Exige version "0.10". */
  bbar_fill?: boolean | null;
  /**
   * Envolvente R del desembalse rápido del material (v0.10, E20b §1), en tensiones totales: `c_r ≥ 0` y `0 ≤ phi_r < 90` (grados). Ausente: el material
   * drena libremente en todas las etapas. Solo en `mohr_coulomb`, y solo con `analysis.rapid_drawdown` de método `duncan_3_stage` o `usace_2_stage`.
   * `null` cuenta como ausente. Exige version "0.10".
   */
  drawdown?: DrawdownEnvelope | null;
}

/** `materials[i].hu` (v0.10, F10.3): un número en [0, 1] o la palabra `"auto"`. */
export type HuSpec = number | 'auto';

/** `materials[i].drawdown` (v0.10, E20b §1): la envolvente R del material en tensiones totales (CU). Ambos campos son obligatorios. */
export interface DrawdownEnvelope {
  /** Cohesión de la envolvente R, ≥ 0 (kPa o psf). */
  c_r: number;
  /** Ángulo de fricción de la envolvente R, en grados, en [0, 90). */
  phi_r: number;
}

/** `analysis.rapid_drawdown.method` (v0.10, E20b §1): `duncan_3_stage` (el que recomienda el USACE), `usace_2_stage` (envolvente de 1970) o `bbar`. */
export type RapidDrawdownMethod = 'duncan_3_stage' | 'usace_2_stage' | 'bbar';

/** `analysis.rapid_drawdown` (v0.10, E20b §1): el desembalse rápido. Ambos campos son obligatorios. Exige version "0.10". */
export interface RapidDrawdown {
  method: RapidDrawdownMethod;
  /**
   * La línea piezométrica **antes** del desembalse, con las reglas de la línea por defecto. En todo x debe quedar por encima o al nivel de
   * `water.piezometric_line` (la línea **después**, obligatoria con este bloque); la igualdad se permite.
   */
  piezometric_line_before: Point[];
}

export interface Region {
  material: string;
  polygon: Point[];
}

export interface Water {
  /** Por defecto 9.81. */
  unit_weight?: number;
  piezometric_line?: Point[] | null;
  /** Piezométricas con nombre, además de la línea por defecto (v0.10, F10.2). `null` cuenta como ausente. Exige version "0.10". */
  piezometrics?: PiezometricLine[] | null;
  /** Grillas de presiones (v0.10, F10.4). `null` cuenta como ausente. Exige version "0.10". */
  pore_grids?: PoreGrid[] | null;
}

/** Una piezométrica con nombre (v0.10, F10.2): `id` no vacío y distinto de `"dry"`; `line` con las reglas de la línea por defecto (≥ 2 puntos, x estrictamente creciente). */
export interface PiezometricLine {
  id: string;
  line: Point[];
}

/** Qué es `v` en los puntos de una grilla (v0.10, F10.4): `total_head` y `pressure_head` son longitudes; `pore_pressure` es una tensión. */
export type PoreGridQuantity = 'total_head' | 'pressure_head' | 'pore_pressure';
/** Interpolación de una grilla (v0.10, F10.4): `tin` (Delaunay) o `tps` (thin plate spline, hasta 2000 puntos). */
export type PoreGridInterpolation = 'tin' | 'tps';
/** Qué hace una grilla fuera de la envolvente convexa de sus puntos (v0.10, F10.4): `error` (superficie inválida) o `extrapolate` (solo con `tps`). */
export type PoreGridOutside = 'error' | 'extrapolate';
/** Un punto `[x, y, v]` de una grilla de presiones. */
export type PoreGridPoint = [number, number, number];

/** Grilla de presiones como puntos dentro del documento (v0.10, F10.4). `interpolation` es obligatoria; `outside` es `error` si falta. */
export interface PoreGrid {
  id: string;
  quantity: PoreGridQuantity;
  /** Tres o más no colineales, sin dos con el mismo (x, y). */
  points: PoreGridPoint[];
  interpolation: PoreGridInterpolation;
  outside?: PoreGridOutside;
}

/** Hacia dónde se mueve la masa. */
export type Direction = 'auto' | 'left_to_right' | 'right_to_left';

export interface SlopeSettings {
  direction?: Direction;
}

/** `morgenstern_price`, `janbu_simplified` y `janbu_corrected` exigen version "0.3" (F3.4-F3.5). */
export type MethodKind = 'bishop' | 'spencer' | 'morgenstern_price' | 'janbu_simplified' | 'janbu_corrected';

export interface Circle {
  xc: number;
  yc: number;
  r: number;
}

export interface CircleSurfaceSpec extends Circle {
  type: 'circle';
}

/** Superficie polilínea fija (v0.3, F3.3): x estrictamente creciente, al menos 2 puntos. */
export interface PolylineSurfaceSpec {
  type: 'polyline';
  points: Point[];
}

export type SurfaceSpec = CircleSurfaceSpec | PolylineSurfaceSpec;

/** Función de fuerzas entre dovelas de Morgenstern-Price (v0.3, F3.4). */
export type IntersliceFunction = 'constant' | 'half_sine' | 'clipped_sine' | 'trapezoidal' | 'data_points';

/** `analysis.interslice` (v0.3, F3.4). `points` [[ξ, f], …] solo con `data_points` y obligatorio con ella. */
export interface IntersliceSpec {
  function: IntersliceFunction;
  points?: Point[];
}

/** Refinamiento no circular de la búsqueda circular (v0.6, F6.4). `{}` usa los valores por defecto (`seeds` = 3, `max_vertices` = 33). */
export interface NonCircularSpec {
  /** Número de semillas circulares a refinar, entero en [1, 10]; por defecto 3. */
  seeds?: number | null;
  /** Número máximo de vértices de la polilínea (9, 17 o 33); por defecto 33. */
  max_vertices?: number | null;
  /** Búsqueda global (v0.7, F7.1). Exige version "0.7". `{}` toma todos los valores por defecto; null cuenta como ausente. */
  global?: GlobalSpec | null;
}

/** Algoritmo de la búsqueda global (F7.1): `auto` elige `block` con contactos entre regiones y `annealing` si no (E17a). */
export type GlobalAlgorithm = 'auto' | 'block' | 'annealing';

/** Búsqueda global no circular (v0.7, F7.1). Todos los campos son opcionales; `{}` es válido. */
export interface GlobalSpec {
  /** Por defecto `"auto"`. */
  algorithm?: GlobalAlgorithm | null;
  /** Candidatos admisibles que se generan y evalúan, entero en [50, 2000]; por defecto 500. */
  generated?: number | null;
  /** Semilla del generador pseudoaleatorio, entero en [0, 2^53 − 1]; por defecto 0. */
  seed?: number | null;
  /** Pulido final; por defecto `true`. Solo corre si gana el generador. */
  polish?: boolean | null;
}

export interface SearchSpec {
  type: 'circular_entry_exit';
  /** Rango en x del punto de entrada (coronamiento). */
  entry?: [number, number] | null;
  /** Rango en x del punto de salida (pie). */
  exit?: [number, number] | null;
  n_entry?: number;
  n_exit?: number;
  n_radius?: number;
  max_radius_factor?: number;
  min_width?: number | null;
  refine?: boolean;
  /** Refinamiento no circular (v0.6, F6.4). Exige version "0.6". Un valor null cuenta como ausente. */
  non_circular?: NonCircularSpec | null;
}

/** Coeficientes sísmicos pseudoestáticos (v0.2). Ausente equivale a kh = kv = 0. */
export interface Seismic {
  /** En [0, 1). La fuerza kh·W actúa en el sentido del deslizamiento. */
  kh?: number;
  /** En (−1, 1). Con kv > 0, la fuerza kv·W actúa hacia abajo. */
  kv?: number;
}

/** Carga distribuida vertical sobre el terreno entre x1 y x2 (v0.2). */
export interface UdlLoad {
  type: 'udl';
  /** Si existe, no puede repetirse. */
  id?: string | null;
  /** x1 < x2, ambos dentro del rango x del modelo. */
  x1: number;
  x2: number;
  /** kPa (SI) o psf (imperial); q ≥ 0. */
  q: number;
  /** La carga genera exceso de presión de poros, B̄ del material de la base (v0.10, F10.5). Ausente es `false`. Solo en `udl`. Exige version "0.10". */
  excess_pore_pressure?: boolean | null;
}

/** Carga lineal aplicada en (x, y_top(x)) (v0.2). */
export interface LineLoad {
  type: 'line';
  /** Si existe, no puede repetirse. */
  id?: string | null;
  /** Dentro del rango x del modelo. */
  x: number;
  /** kN/m (SI) o lbf/ft (imperial); p ≥ 0. */
  p: number;
  /** Grados en [−90, 90], desde la vertical hacia abajo; positivo inclina la carga hacia +x del modelo. */
  angle: number;
}

/** Carga externa (v0.2), discriminada por `type`. */
export type Load = UdlLoad | LineLoad;

/** Refuerzo (v0.4, F4.2). `active` es una fuerza conocida; `passive` se moviliza con el deslizamiento (se divide por F). Obligatorio. */
export type ReinforcementApplication = 'active' | 'passive';

/** Dirección de la fuerza de `anchor`, `nail` y `geosynthetic` (F4.2). Obligatoria. */
export type TensionDirection = 'axial' | 'tangent' | 'bisector';

/** Dirección de la fuerza de `pile` y `sheet_pile` (F4.2). `angle` exige el campo `angle` y los otros dos lo prohíben. */
export type PileDirection = 'angle' | 'tangent' | 'perpendicular';

/** Modelo de arrancamiento, etiquetado por `model` (F4.2). Sin `pullout`, el elemento está totalmente anclado en ambos extremos. */
export type Pullout =
  | {
      model: 'bond';
      /** Fuerza por metro de elemento, ≥ 0. */
      strength: number;
      /** > 0 y ≤ L: la adherencia actúa solo en los últimos metros hacia la punta (extremo 2). Sin él, en todo el elemento. */
      bonded_length?: number | null;
    }
  | {
      model: 'interface';
      /** ≥ 0. */
      adhesion: number;
      /** Grados en [0, 90). */
      friction_angle: number;
      /** En (0, 1]. */
      coverage: number;
    }
  | {
      model: 'development';
      /** ≥ 0: la capacidad crece linealmente desde la cabeza hasta `tensile_capacity` en esta longitud. */
      length1: number;
      /** ≥ 0: igual, desde la punta. */
      length2: number;
    };

/** Campos comunes de todo refuerzo (v0.4). Cabeza (x1, y1) y punta (x2, y2): longitud L > 0. */
export interface ReinforcementBase {
  /** No vacío y único en `reinforcements`. */
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  application: ReinforcementApplication;
}

/** `anchor`, `nail` y `geosynthetic` (v0.4). Fuerzas por elemento; `spacing` las pasa a fuerza por metro de talud. */
export interface TensionReinforcement extends ReinforcementBase {
  type: 'anchor' | 'nail' | 'geosynthetic';
  /** ≥ 0. Tope de la barra o tira, por elemento. */
  tensile_capacity: number;
  /** ≥ 0, por defecto 0. Placa o anclaje en la cabeza. */
  end1_capacity?: number | null;
  /** ≥ 0, por defecto 0. Anclaje en la punta. */
  end2_capacity?: number | null;
  /** > 0, por defecto 1. Espaciamiento fuera del plano, centro a centro. */
  spacing?: number | null;
  direction: TensionDirection;
  pullout?: Pullout | null;
}

/**
 * Presión del suelo sobre un pilote (v0.5, E15i-1): la fuerza sale de Ito y Matsui (1975) en vez de ser un dato. `diameter` es una
 * longitud finita > 0; `location` dice dónde actúa la fuerza (E15i-5): `centroid`, a `L_m` sobre el cruce (por defecto en la web), o
 * `slip_surface`, en el cruce. Obligatorio. Sin otros campos.
 */
export interface LateralPressure {
  model: 'ito_matsui';
  diameter: number;
  location: 'centroid' | 'slip_surface';
}

/**
 * Tope de un pilote con presión del suelo (v0.5, E15i-1): `shear` es una fuerza por pilote y `moment`, un momento por pilote (fuerza por
 * longitud). Lleva uno o los dos, no puede ir vacío, y cada valor es finito y > 0.
 */
export interface PileCapacity {
  shear?: number | null;
  moment?: number | null;
}

/**
 * `pile` (v0.4): fuerza de corte constante por pilote, o (v0.5) la presión del suelo de Ito-Matsui. `force` y `lateral_pressure` se
 * excluyen: tiene que haber exactamente uno.
 */
export interface PileReinforcement extends ReinforcementBase {
  type: 'pile';
  /** ≥ 0, por pilote. Excluye a `lateral_pressure`. */
  force?: number | null;
  /** > 0, por defecto 1. Con `lateral_pressure` debe ser mayor que `diameter`. */
  spacing?: number | null;
  direction: PileDirection;
  /** Grados en (−90, 90) sobre la horizontal (0 es horizontal). Obligatorio solo con `direction: \"angle\"`; prohibido con las otras. */
  angle?: number | null;
  /** v0.5 (E15i-1): la fuerza sale de la presión del suelo de Ito-Matsui; el pilote debe ser vertical. Excluye a `force`. */
  lateral_pressure?: LateralPressure | null;
  /** v0.5 (E15i-1): tope por corte y por momento; solo junto con `lateral_pressure`. */
  capacity?: PileCapacity | null;
}

/** `sheet_pile` (v0.4): una fila continua de pilotes, vertical (x1 = x2). `force` es por metro de muro; no hay `spacing`. */
export interface SheetPileReinforcement extends ReinforcementBase {
  type: 'sheet_pile';
  /** ≥ 0, por metro de muro. */
  force: number;
  direction: PileDirection;
  /** Como en `pile`. */
  angle?: number | null;
}

/** Refuerzo (v0.4, F4.2), discriminado por `type`. Exige version "0.4". */
export type Reinforcement = TensionReinforcement | PileReinforcement | SheetPileReinforcement;

/** Profundidad de la grieta de tracción (v0.5, F5.2): un número finito > 0 en la unidad de longitud del modelo, o `"auto"` (G6). */
export type CrackDepth = number | 'auto';

/**
 * `analysis.tension_crack` (v0.5, F5.2). Exige version "0.5". Sin campo de posición: `x_c` sale de la superficie y de la
 * profundidad (G1). Sin otros campos (`deny_unknown_fields`).
 */
export interface TensionCrack {
  depth: CrackDepth;
  /** Fracción de la grieta llena de agua, en [0, 1]. **Obligatoria y sin valor por defecto**: 0 seca, 1 llena. */
  water_fill: number;
}

/** Distribución de una variable aleatoria (v0.9, F9.2). Beta, exponencial y gamma quedan fuera de la v0.9. */
export type ProbDist = 'normal' | 'lognormal' | 'uniform' | 'triangular';

/**
 * Parámetro de un material que admite variable aleatoria (v0.9, F9.0 y E19a.2): `unit_weight` en todo modelo; `cohesion`, `friction_angle` y `ru` solo en
 * `mohr_coulomb`; `undrained_strength` y `strength_gradient` en `undrained`; `ucs`, `gsi`, `mi` y `disturbance` en `hoek_brown`.
 */
export type ProbMaterialParam =
  | 'unit_weight'
  | 'cohesion'
  | 'friction_angle'
  | 'ru'
  | 'undrained_strength'
  | 'strength_gradient'
  | 'ucs'
  | 'gsi'
  | 'mi'
  | 'disturbance';

/** Campo al que apunta una variable: un parámetro de material, el desplazamiento vertical de la piezométrica o el `kh` del sismo. Una sola forma por variable (E-05). */
export type ProbTarget =
  | { material: string; param: ProbMaterialParam }
  | { water: 'piezometric_shift'; /** El `id` de la piezométrica que se desplaza (v0.10, F10.9). Ausente: la línea por defecto. Exige version "0.10". */ piezometric?: string | null }
  | { seismic: 'kh' };

/**
 * Variable aleatoria (v0.9, F9.2). Su media es el valor determinista del campo apuntado: no trae media propia.
 * `sd` en `normal` y `lognormal` (obligatoria, > 0); `min` y `max` en `uniform` y `triangular` (obligatorios) y, en `normal` y `lognormal`, el truncamiento
 * absoluto opcional. Todos en la unidad del campo apuntado (la unidad del modelo).
 */
export interface ProbVariable {
  id: string;
  target: ProbTarget;
  dist: ProbDist;
  /** normal y lognormal: obligatoria (> 0). uniform y triangular: no va. */
  sd?: number | null;
  /** uniform y triangular: obligatorios. normal y lognormal: truncamiento absoluto opcional. */
  min?: number | null;
  max?: number | null;
  source?: string | null;
}

/** Correlación de puntajes normales entre dos variables (cópula gaussiana, F9.4); `rho` en (−1, 1). */
export interface ProbCorrelation {
  a: string;
  b: string;
  rho: number;
}

export type ReliabilityMethod = 'monte_carlo' | 'latin_hypercube' | 'taylor';
export type ProbMode = 'fixed_surface' | 'search_per_sample';

/** Confiabilidad (v0.9, F9.4). `samples`, `seed`, `store_samples` y `mode` "search_per_sample" no van con `taylor` (E-17, E-18). */
export interface ReliabilitySpec {
  method: ReliabilityMethod;
  /** [10, 100000]; por omisión 1000. No va con `taylor`. */
  samples?: number | null;
  /** [0, 2^53 − 1]; por omisión 0. No va con `taylor`. */
  seed?: number | null;
  mode?: ProbMode | null;
  store_samples?: boolean | null;
}

/** Sensibilidad de una variable a la vez (v0.9, F9.6): `points` impar en [3, 101] (11 por omisión) y `span_sd` en (0, 5] (2 por omisión). */
export interface SensitivitySpec {
  points?: number | null;
  span_sd?: number | null;
}

/** `analysis.probabilistic` (v0.9, F9.1). Exige version \"0.9\"; con `reliability`, `sensitivity` o ambos (E-03). */
export interface ProbabilisticSpec {
  variables: ProbVariable[];
  correlations?: ProbCorrelation[];
  reliability?: ReliabilitySpec | null;
  sensitivity?: SensitivitySpec | null;
}

export interface AnalysisSettings {
  /** Por defecto ["bishop"]. */
  methods?: MethodKind[];
  /** Por defecto 50. */
  slices?: number;
  tolerance?: number;
  max_iterations?: number;
  min_m_alpha?: number;
  surface?: SurfaceSpec | null;
  search?: SearchSpec | null;
  /** Solo con version "0.2" o superior. */
  seismic?: Seismic | null;
  /** Solo con version "0.3", y solo con `morgenstern_price` en `methods`. Por defecto `half_sine`. */
  interslice?: IntersliceSpec | null;
  /** Solo con version "0.5" (F5.1, F5.2). Un valor null cuenta como ausente. */
  tension_crack?: TensionCrack | null;
  /** `"peak"` (por defecto) o `"residual"` (v0.8, F8.6). Un `null` cuenta como ausente. Exige version "0.8". */
  strength_state?: StrengthState | null;
  /** Variables aleatorias, confiabilidad y sensibilidad (v0.9, F9.1). Un `null` cuenta como ausente. Exige version "0.9". */
  probabilistic?: ProbabilisticSpec | null;
  /** Desembalse rápido (v0.10, E20b §1). Un `null` cuenta como ausente. Exige version "0.10"; con él, `water.piezometric_line` es la línea de después y es obligatoria. */
  rapid_drawdown?: RapidDrawdown | null;
}

export interface Model {
  format: string;
  version: '0.1' | '0.2' | '0.3' | '0.4' | '0.5' | '0.6' | '0.7' | '0.8' | '0.9' | '0.10';
  meta: Meta;
  units?: string;
  materials: Material[];
  regions: Region[];
  water?: Water | null;
  /** Solo con version "0.2". Va después de `water` y antes de `slope`. */
  loads?: Load[];
  /** Solo con version "0.4" (F4.1). Va después de `loads` y antes de `slope`. */
  reinforcements?: Reinforcement[];
  slope?: SlopeSettings;
  analysis: AnalysisSettings;
}

// §2: caso de verificación

export type CheckKind = 'fixed' | 'search';

export interface VerificationCheck {
  method: MethodKind;
  kind: CheckKind;
  published: number;
  published_by?: string;
  /** Relativa: |FS − published| / published ≤ tolerance. */
  tolerance: number;
  options?: { slices?: number };
}

export interface VerificationCase {
  id: string;
  title: string;
  model: Model;
  checks: VerificationCheck[];
  source?: {
    reference?: string;
    derived_from?: string;
    notes?: string[];
  };
}

// §3: AnalysisReport

export type SolveStatus = 'converged' | 'not_converged' | 'invalid';

/** Estadísticas del refinamiento no circular (v0.6, F6.6). */
export interface NonCircularStats {
  seeds: number;
  evaluated: number;
  /** FS del mejor círculo antes de refinar. */
  seed_fos: number;
  /** FS de la mejor polilínea refinada; el motor lo omite si ninguna fue admisible (E16p). */
  polyline_fos?: number;
  /** Estadísticas de la búsqueda global (v0.7, F7.2); el motor lo omite sin `non_circular.global`. */
  global?: GlobalStats;
}

/** Estadísticas de la etapa global (v0.7, F7.2). */
export interface GlobalStats {
  /** El algoritmo que corrió: `block` o `annealing`; nunca `auto`. */
  algorithm: 'block' | 'annealing';
  /** Candidatos admisibles generados y evaluados. */
  generated: number;
  /** Intentos geométricos, incluidos los no admisibles. */
  attempts: number;
  /** Candidatos con solución convergida. */
  converged: number;
  /** Convergidos que pasan la guarda de tracción (F7.4). */
  eligible: number;
  /** Candidatos de la generación que rechazó la guarda; la nota de tracción cubre toda la etapa global (E17e §6). */
  tension_rejected: number;
  /** Polilíneas que llegan al refinamiento completo de 1500 evaluaciones: 0 o 1 (E17e §7). */
  refined: number;
  /** Evaluaciones de toda la etapa global: generación, refinamiento y pulido. */
  evaluated: number;
  /** Evaluaciones del pulido (0 si no corrió). */
  polish_evaluated: number;
  /** Mejor FS elegible de la etapa global, después de refinar y pulir; null si no hubo ninguno. */
  global_fos?: number | null;
  /** Quién dio la superficie crítica. */
  winner: 'global' | 'refinement';
}

export interface SearchStats {
  evaluated: number;
  valid: number;
  /** Estadísticas del refinamiento no circular (v0.6, F6.6); el motor lo omite sin `non_circular`. */
  non_circular?: NonCircularStats;
}

/** Dovela. Ver contratos §3 para el significado de cada campo. */
export interface Slice {
  x_left: number;
  x_right: number;
  y_base_left: number;
  y_base_right: number;
  y_top_mid: number;
  width: number;
  /** Radianes; positivo cuando la base sube hacia el coronamiento. */
  alpha: number;
  base_length: number;
  /** W por metro de ancho (fuera del plano). */
  weight: number;
  cohesion: number;
  tan_phi: number;
  pore_pressure: number;
  /** Índice en Model.materials. */
  material: number;
  // Campos de E12b (v0.2): cargas y sismo resueltos por el motor. Todos son 0 en una dovela aérea y en un modelo sin kh, kv ni cargas.
  /** Fuerza vertical añadida al peso del suelo, hacia abajo: kv·W + Q + V. La fuerza vertical de la dovela es W* = weight + weight_extra. */
  weight_extra: number;
  /** Fuerza horizontal en el sentido del deslizamiento: H = kh·W + H^P. */
  h_force: number;
  /** Momento de H respecto del punto medio de la base (Spencer y M-P). */
  h_moment_base: number;
  /** Aporte de H al momento motor respecto del centro del círculo, dividido por el radio (Bishop). */
  driving_extra: number;
  /** Ordenada ȳ del centroide del suelo de la dovela, ponderado por peso. Solo se calcula con kh > 0; en otro caso es 0. */
  y_centroid: number;
  /** Exceso de presión de poros de B̄ que `pore_pressure` ya incluye (v0.10, F10.5, F10.8). El motor lo omite cuando vale 0. */
  pore_excess?: number;
  /** Resistencia no drenada de la dovela en el desembalse rápido (v0.10, E20b §7). Solo en las dovelas de materiales con `drawdown`; el motor lo omite sin desembalse. */
  drawdown?: SliceDrawdown;
  // Campos de E14g (v0.4): fuerzas de los refuerzos pasivos, antes de dividir por F. El motor los omite cuando valen 0.
  /** Fuerza vertical pasiva, hacia abajo, antes de dividir por F. */
  passive_v?: number;
  /** Fuerza horizontal pasiva en el sentido del deslizamiento, antes de dividir por F. */
  passive_h?: number;
  /** Momento de `passive_h` respecto del punto medio de la base, antes de dividir por F. */
  passive_h_moment_base?: number;
  /** Aporte de `passive_h` al momento motor respecto del centro, dividido por el radio y antes de dividir por F. */
  passive_driving_extra?: number;
}

/** Superficie de un informe con polilínea (F3.7): la polilínea ajustada, ya prolongada o recortada al terreno. */
export interface PolylineReportSurface {
  points: Point[];
}

/** `surface` del informe, untagged: `{xc, yc, r}` para un círculo o `{points}` para una polilínea. */
export type ReportSurface = Circle | PolylineReportSurface;

/** Qué gobierna la fuerza de un pilote con presión del suelo (E15i-4): `soil` (la presión), `shear` (el corte) o `bending` (el momento). */
export type PileGoverns = 'soil' | 'shear' | 'bending';

/** Estado de un cruce de un refuerzo con la superficie final (F4.9). */
export type ReinforcementForceStatus = 'applied' | 'outside_mass' | 'compression_ignored' | 'no_capacity';

/**
 * Fuerza de un refuerzo en un cruce con la superficie final, por metro de talud (v0.4, F4.9). `fx` y `fy` son la fuerza
 * aplicada; en un pasivo es la disponible, antes de dividir por F («pasiva: se moviliza dividida por F»).
 */
export interface ReinforcementForce {
  id: string;
  /** Orden del cruce a lo largo del elemento desde la cabeza (0, 1…). */
  crossing: number;
  x: number;
  y: number;
  /** Distancia a la cabeza a lo largo del elemento. */
  station: number;
  /** T(s_c) por metro, o la fuerza del pilote por metro. */
  available: number;
  fx: number;
  fy: number;
  application: ReinforcementApplication;
  status: ReinforcementForceStatus;
  /**
   * Solo en un pilote con `lateral_pressure` (v0.5, E15i-7; se omite en uno con `force`): la fuerza del suelo por metro de talud,
   * **antes del tope** de `capacity`.
   */
  soil_force?: number;
  /** Quién fija `available` en un pilote con `lateral_pressure`: el suelo, el corte o la flexión (E15i-4). */
  governs?: PileGoverns;
  /** Brazo `L_m` de la resultante sobre el cruce, en la unidad de longitud del modelo (E15i-5). */
  arm?: number;
}

/**
 * La grieta de tracción de una superficie truncada (v0.5, F5.2): `x` es `x_c` (G1), `depth` la profundidad usada (la
 * fija, o la automática en `x_c`, G6) y `water_force` es `Pw = ½·γw·hw²`, `hw = depth·water_fill` (G3), por metro de
 * talud; 0 con la grieta seca.
 */
export interface CrackReport {
  x: number;
  depth: number;
  water_force: number;
  /**
   * Altura de la cara cortada `ground(x_c) − base(x_c)`, en la unidad de longitud del modelo (E15m-15). Opcional: el motor la omite cuando
   * coincide con `depth`. Con `depth = 0` y `face_height > 0` la masa se cortó sin grieta de tracción (p. ej., bajo una sobrecarga).
   */
  face_height?: number;
}

/**
 * Estado de esfuerzo en la base de una dovela con una ley no lineal o con moduladora (v0.6, F6.6; v0.8, F8.10). Una entrada por dovela:
 * si una junta gobierna la base, va solo la entrada `joint`, aunque la matriz sea Hoek-Brown.
 */
export type SliceStrength =
  | {
      /** Índice en `MethodReport.slices`. */
      index: number;
      law: 'hoek_brown';
      normal_stress: number;
    }
  | {
      /** Índice en `MethodReport.slices`. */
      index: number;
      law: 'shansep';
      vertical_stress: number;
      ocr: number;
      /** Factor de la moduladora `anisotropy` (v0.8, F8.10); el motor lo omite sin moduladora. */
      factor?: number;
    }
  | {
      /** Índice en `MethodReport.slices`. */
      index: number;
      /** Dovela de Barton-Bandis o de curva τ–σ′n en la última pasada del lazo (v0.8, F8.10). */
      law: 'barton_bandis' | 'shear_normal';
      normal_stress: number;
    }
  | {
      /** Índice en `MethodReport.slices`. */
      index: number;
      /** Dovela cuya base gobierna una junta, t < 1 (v0.8, F8.10). */
      law: 'joint';
      /** Índice de la familia en `joints` del material de la dovela. */
      joint: number;
      /** Peso t de la roca, en [0, 1). */
      rock_fraction: number;
      /** Solo si la dovela pasó por el lazo. */
      normal_stress?: number;
    }
  | {
      /** Índice en `MethodReport.slices`. */
      index: number;
      /** Dovela Mohr-Coulomb o no drenada con moduladora (v0.8, F8.10). */
      law: 'anisotropy';
      factor: number;
    };

/** Informe de resistencia por método (v0.6, F6.6; v0.8, F8.10); el motor lo omite sin leyes no lineales, `shansep`, juntas ni moduladora. */
export interface StrengthReport {
  /** Número de pasadas del lazo de resistencia no lineal de ese método; el motor lo omite si el lazo no corrió. */
  passes?: number;
  /** Solo las dovelas con ley no lineal, `shansep`, junta o moduladora, en orden de índice. */
  slices: SliceStrength[];
}

// v0.10 (E20b §7): salida del desembalse rápido. Solo existe si el documento trae `analysis.rapid_drawdown`.

/** Una etapa del desembalse rápido: `stage` es 1, 2 o 3; `fos` es `null` cuando no es finito. */
export interface RapidDrawdownStage {
  stage: number;
  fos: number | null;
  status: SolveStatus;
  iterations: number;
}

/**
 * Resistencia no drenada de una dovela de un material con `drawdown` (E20b §7): `sigma_c` y `tau_c` son de la etapa 1; `kc` es `null` cuando se aplicó el
 * recurso de G-11/G-8 (el aviso `rapid_drawdown_kc_fallback`); `drained` dice si la etapa 3 devolvió la dovela a drenada.
 */
export interface SliceDrawdown {
  sigma_c: number;
  tau_c: number;
  kc: number | null;
  tau_ff: number;
  drained: boolean;
}

/** `results[].rapid_drawdown`: el desembalse rápido de un método (E20b §7). El FS del método es `fos_final` y `slices[]` son de la etapa que gobierna. */
export interface RapidDrawdownReport {
  method: RapidDrawdownMethod;
  /** Todas las etapas que corrieron, en orden. */
  stages: RapidDrawdownStage[];
  /** El FS final: F₃ cuando corrió la etapa 3, si no F₂; `null` cuando la etapa que gobierna no convergió o su FS no es finito (E20c §5). */
  fos_final: number | null;
  /** La etapa que gobierna el FS final; `null` cuando esa etapa no convergió (la 1 incluida, E20c §5). El estado de cada etapa queda en `stages`. */
  governing_stage: number | null;
  /** Dovelas de materiales con `drawdown` que la etapa 3 pasó a drenadas. */
  drained_slices: number;
  /** Dovelas cuyo Kc se acotó a [1, Kf] (el aviso `rapid_drawdown_kc_clamped`). */
  kc_clamped: number;
  /** Dovelas que tomaron el recurso τff = mín(τ₁, τ_Kf) (el aviso `rapid_drawdown_kc_fallback`). */
  kc_fallback: number;
  /** Dovelas del desembalse con B̄ cuya u se recortó a u ≥ 0 (el aviso `rapid_drawdown_u_clipped`, E20b §6). */
  u_clipped: number;
  /**
   * E20m §6: `true` si el análisis decide pesar con la línea de antes el suelo de las etapas posteriores a la primera
   * (y de la resolución de B̄); `false` si la regla de peso de E20g §3 queda inerte. Es la decisión tomada antes de
   * resolver esas etapas: si la etapa 1 de Duncan o de 1970 no converge, el campo informa igualmente esa decisión,
   * aunque no se haya resuelto ninguna etapa posterior (lo dicen `stages[]` y `governing_stage`). La decide el análisis
   * una vez por superficie. Ausente en informes de motores anteriores.
   */
  soil_weight_before_line?: boolean;
}

export interface MethodReport {
  method: MethodKind;
  /** null cuando el FS no es finito (E4f); `status` y los avisos explican el motivo. */
  fos: number | null;
  status: SolveStatus;
  iterations: number;
  lambda: number | null;
  surface: ReportSurface;
  slices: Slice[];
  search: SearchStats | null;
  warnings: string[];
  /** F₀·f₀ = fos / correction_factor. Solo existe con `janbu_corrected` (F3.5). */
  correction_factor?: number;
  /** Función de fuerzas entre dovelas usada. Solo existe con `morgenstern_price` (F3.7). */
  interslice?: IntersliceSpec;
  /** Fuerzas de los refuerzos en la superficie final (v0.4, F4.9); el motor lo omite si está vacío. Solo en métodos convergidos. */
  reinforcement_forces?: ReinforcementForce[];
  /** La grieta de tracción que truncó la superficie (v0.5, F5.2); el motor lo omite sin grieta. */
  tension_crack?: CrackReport;
  /** Estado de resistencia en las dovelas `hoek_brown` y `shansep` (v0.6, F6.6); el motor lo omite si no hay ninguna. */
  strength?: StrengthReport;
  /** Desembalse rápido de este método (v0.10, E20b §7); el motor lo omite sin `analysis.rapid_drawdown`. */
  rapid_drawdown?: RapidDrawdownReport;
  /** Ids de las piezométricas con nombre (`water.piezometrics`) que el motor prolongó en horizontal al consultarlas (v0.10, F10.2.3, F10.8); lo omite si no hay ninguna. */
  extended_piezometrics?: string[];
  /** Las bases que la spline de una grilla `tps` con `outside: "extrapolate"` respondió desde fuera de su envolvente (v0.10, F10.4, F10.8); el motor lo omite si vale 0. */
  pore_grid_extrapolated_count?: number;
}

// v0.9 (F9.7): salida probabilística. Solo existe si el documento trae `analysis.probabilistic`.

/** Variable aleatoria en la salida: el eco de la entrada con su media y desviación nominales y las efectivas tras truncar. */
export interface ProbVariableOut {
  id: string;
  target: ProbTarget;
  dist: ProbDist;
  /** Valor del modelo (la media nominal). */
  value: number;
  /** Desviación nominal. */
  sd: number;
  lower?: number;
  upper?: number;
  effective_mean: number;
  effective_sd: number;
  truncated: boolean;
}

/** Muestras fallidas con la misma causa (estado y razón del motor). */
export interface FailureCount {
  status: SolveStatus;
  reason: string;
  count: number;
}

/**
 * Estadísticos del FS sobre las muestras válidas, en orden de índice (percentiles tipo 7). Monte Carlo y LHS traen `mean`; Taylor no
 * tiene media: trae `at_model_values`, el FS en los valores del modelo (el centro del método de Duncan 2000, E19c.2). Nunca los dos.
 */
export interface FosStats {
  /** Solo Monte Carlo y LHS. */
  mean?: number;
  /** Solo Taylor (E19c.2): F(valores del modelo). Es la media de la distribución solo donde esta es simétrica y sin truncar. */
  at_model_values?: number;
  sd: number;
  min?: number;
  max?: number;
  p5?: number;
  p50?: number;
  p95?: number;
}

/** PoF por conteo (F < 1, estricto) con su intervalo de Wilson al 95 %; con conteo 0, `upper_bound` = 3/n (regla de tres). */
export interface PofOut {
  count: number;
  value: number;
  ci_low: number;
  ci_high: number;
  upper_bound?: number;
  /**
   * E19b.1: solo con muestras fallidas. La PoF con las fallidas como seguras (`low` = #(F < 1)/N) y como fallas (`high` = (#(F < 1) + fallidas)/N), con N las
   * muestras pedidas. La PoF primaria (`value`) no cambia.
   */
  bounds?: PofBounds;
}

/** Cotas de la PoF con muestras fallidas (E19b.1). */
export interface PofBounds {
  low: number;
  high: number;
}

/** Lo que otro método da en las muestras que fallaron en este (E19b.2): de las fallidas, cuántas convergen en `method` y en cuántas de ellas da F < 1. */
export interface FailureSeenBy {
  method: MethodKind;
  n_converged: number;
  n_below_one: number;
}

/** Índices de confiabilidad y su Φ(−β); nulos cuando no existen (σ = 0, μ ≤ 0 en el lognormal). */
export interface BetaOut {
  normal: number | null;
  lognormal: number | null;
  pof_normal: number | null;
  pof_lognormal: number | null;
}

export interface HistogramOut {
  min: number;
  max: number;
  /** 30 clases entre el mínimo y el máximo. */
  counts: number[];
}

export interface TaylorTerm {
  variable: string;
  fos_plus: number;
  fos_minus: number;
  step_plus: number;
  step_minus: number;
  half_delta: number;
}

export interface TaylorOut {
  /** F(valores del modelo): el mismo número que `fos.at_model_values` (E19c.2; antes `fos_mean`). */
  fos_at_model_values: number;
  sd: number;
  terms: TaylorTerm[];
  /** Solo con el aviso `taylor_not_at_mean` (E19c.2): las variables cuya distribución muestreada tiene otra media o desviación que las que usa Taylor. */
  not_at_mean?: TaylorNotAtMean[];
}

/**
 * Avisos de Taylor que no traen datos propios además de `beta` (E19e.2): `taylor_distribution_sensitive` sale cuando `max(pof_normal,
 * pof_lognormal) ≥ 1e-3` y las dos difieren en más de 10 % de la mayor; su texto cita las dos PoF de `beta`.
 */
export type TaylorWarningCode = 'taylor_not_at_mean' | 'taylor_distribution_sensitive';

/** Una variable de `taylor_not_at_mean`: `|effective_mean − value| > 0,05·effective_sd` o `effective_sd < 0,9·sd` (E19c.2). */
export interface TaylorNotAtMean {
  variable: string;
  /** El valor del modelo, donde Taylor evalúa, y la desviación nominal que usa. */
  value: number;
  sd: number;
  /** La media y la desviación de la distribución que se muestrea (truncada o asimétrica). */
  effective_mean: number;
  effective_sd: number;
}

/** Cuál de las 2n + 1 evaluaciones de Taylor falló (E19c.5): la de los valores del modelo, o la de una variable movida hacia arriba o hacia abajo. */
export type TaylorDirection = 'model_values' | 'plus' | 'minus';

/** Una evaluación de Taylor que no dio un FS válido (E19c.5). */
export interface TaylorFailure {
  /** La variable que se movió; ausente en la evaluación en los valores del modelo. */
  variable?: string;
  direction: TaylorDirection;
  /** «<estado>: <razón>» del motor, como en `samples.failure`. */
  cause: string;
}

/** Muestras (solo con `store_samples`): los valores de cada variable y el FS de cada muestra; las fallidas llevan su causa. */
export interface SamplesOut {
  variables: string[];
  values: number[][];
  fos: (number | null)[];
  failure: (string | null)[];
}

/**
 * Las razones con que un método de confiabilidad queda en `NotConverged`: `prob_no_valid_samples` (menos de 2 muestras válidas, MC y LHS,
 * F9.4) y `taylor_evaluation_failed` (alguna de las 2n + 1 evaluaciones de Taylor no dio un FS válido, E19c.5).
 */
export type ReliabilityStatusMessage = 'prob_no_valid_samples' | 'taylor_evaluation_failed';

export interface ReliabilityMethodOut {
  method: MethodKind;
  surface: ReportSurface;
  status: SolveStatus;
  /** Solo con `status` `not_converged`: ver {@link ReliabilityStatusMessage}. */
  message?: ReliabilityStatusMessage | string;
  n_valid: number;
  n_failed: number;
  failures: FailureCount[];
  /** E19b.2: solo con fallidas y más de un método: qué dan los otros métodos en las muestras que fallaron en este. */
  failures_seen_by?: FailureSeenBy[];
  /** E19c.5: solo Taylor con una evaluación fallida (`message` = `taylor_evaluation_failed`): cuáles de las 2n + 1 fallaron, con su causa. */
  failed_evaluations?: TaylorFailure[];
  fos?: FosStats;
  pof?: PofOut;
  beta?: BetaOut;
  histogram?: HistogramOut;
  taylor?: TaylorOut;
  samples?: SamplesOut;
  warnings: string[];
}

/**
 * Las correlaciones que tienen las muestras físicas (E19c.4), matrices n × n en el orden de `variables`, diagonal 1: Pearson de los
 * valores y Spearman (Pearson de los rangos, con el rango promedio en un empate). Una variable constante en la muestra vale 0 con las
 * demás. El `rho` de la entrada es la correlación de los puntajes normales de la cópula, no la de los valores: con truncamiento o una
 * marginal asimétrica difieren (ρ = −0,9 con c y φ truncadas da Pearson −0,84).
 */
export interface CorrelationAchieved {
  pearson: number[][];
  spearman: number[][];
}

export interface ReliabilityOut {
  method: ReliabilityMethod;
  mode?: ProbMode;
  samples?: number;
  seed?: number;
  /** E19c.4: solo Monte Carlo y LHS con `correlations` declaradas; sobre todas las muestras (válidas o no). */
  correlation_achieved?: CorrelationAchieved;
  results: ReliabilityMethodOut[];
}

export interface SensitivityVar {
  variable: string;
  values: number[];
  fos: (number | null)[];
  failure: (string | null)[];
  fos_at_low: number | null;
  fos_at_high: number | null;
  swing: number | null;
}

export interface SensitivityMethodOut {
  method: MethodKind;
  surface: ReportSurface;
  variables: SensitivityVar[];
}

export interface SensitivityOut {
  points: number;
  span_sd: number;
  results: SensitivityMethodOut[];
}

export interface ProbabilisticReport {
  variables: ProbVariableOut[];
  correlation: number[][];
  warnings: string[];
  reliability?: ReliabilityOut;
  sensitivity?: SensitivityOut;
}

export interface AnalysisReport {
  /** "ogs-core <version>" en el motor real; "mock" en el simulado. */
  engine: string;
  results: MethodReport[];
  /** Solo si el documento trae `analysis.probabilistic` (v0.9, F9.7). */
  probabilistic?: ProbabilisticReport;
}
