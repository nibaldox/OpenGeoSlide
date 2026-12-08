// Tabla de paridad editor/motor del desembalse rápido (briefs/10_CONTRATOS_AG.md E20b §1, E20c §2-§3, E20i §1; `drawdown::validate` del motor).
// Un caso por regla: el modelo como JSON del motor, el veredicto y el mensaje exacto del primer error (el motor se detiene en el primero).
// La prueba `rapidDrawdown.parity.ag.test.ts` comprueba que el editor da el mismo veredicto y el mismo primer mensaje, que cada texto existe en
// `crates/ogs-core/src/drawdown.rs` y, con `OGS_BIN`, que el binario real dice lo mismo.

export type Json = Record<string, unknown>;

export interface RdParityCase {
  name: string;
  /** Regla de E20b/E20c/E20i que prueba. */
  rule: string;
  model: Json;
  verdict: 'accept' | 'reject';
  /** Primer mensaje del motor (sin el prefijo `ogs: InvalidModel: `). Solo en un rechazo. */
  message?: string;
}

const ENV = { c_r: 1200, phi_r: 16 };

/** Presa homogénea 10 → 2 con la envolvente R, Duncan de 3 etapas: válida. */
export function dam(edit: (m: Json) => void = () => {}): Json {
  const m: Json = {
    format: 'opengeoslide',
    version: '0.10',
    meta: { id: 'presa', title: 'Presa homogénea' },
    units: 'SI',
    materials: [{ id: 'dam', name: 'Dam', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, drawdown: { ...ENV } }],
    regions: [{ material: 'dam', polygon: [[0, 0], [0, 12], [30, 12], [50, 0]] }],
    water: { unit_weight: 9.81, piezometric_line: [[0, 2], [50, 2]] },
    slope: { direction: 'auto' },
    analysis: {
      methods: ['bishop', 'spencer'],
      slices: 25,
      surface: { type: 'circle', xc: 22, yc: 30, r: 22 },
      rapid_drawdown: { method: 'duncan_3_stage', piezometric_line_before: [[0, 10], [50, 10]] },
    },
  };
  edit(m);
  return m;
}

const mat = (m: Json, i = 0): Json => (m.materials as Json[])[i] as Json;
const analysis = (m: Json): Json => m.analysis as Json;
const rd = (m: Json): Json => analysis(m).rapid_drawdown as Json;
const water = (m: Json): Json => m.water as Json;

export const RD_PARITY_CASES: readonly RdParityCase[] = [
  { name: 'Duncan de 3 etapas con envolvente R', rule: 'E20b §1', model: dam(), verdict: 'accept' },
  {
    name: 'USACE de 2 etapas',
    rule: 'E20b §1',
    model: dam((m) => {
      rd(m).method = 'usace_2_stage';
    }),
    verdict: 'accept',
  },
  {
    name: 'B̄ con bbar en el material y sin envolvente',
    rule: 'E20b §1',
    model: dam((m) => {
      rd(m).method = 'bbar';
      delete mat(m).drawdown;
      mat(m).bbar = 0.5;
    }),
    verdict: 'accept',
  },
  {
    name: 'línea de antes igual a la de después (la igualdad se permite)',
    rule: 'E20b §1',
    model: dam((m) => {
      rd(m).piezometric_line_before = [[0, 2], [50, 2]];
    }),
    verdict: 'accept',
  },
  {
    name: 'las líneas se cruzan fuera del modelo: no se exige nada ahí',
    rule: 'E20b §1',
    model: dam((m) => {
      water(m).piezometric_line = [[0, 2], [60, 2]];
      rd(m).piezometric_line_before = [[0, 10], [50, 10], [60, -5]];
    }),
    verdict: 'accept',
  },
  {
    name: 'un material sin envolvente drena: material con piezometric "dry"',
    rule: 'E20b §1',
    model: dam((m) => {
      (m.materials as Json[]).push({ id: 'seca', name: 'Seca', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, piezometric: 'dry' });
      (m.regions as Json[]).push({ material: 'seca', polygon: [[0, 12], [0, 14], [28, 14], [30, 12]] });
    }),
    verdict: 'accept',
  },
  {
    name: 'drawdown sin analysis.rapid_drawdown',
    rule: 'E20b §1',
    model: dam((m) => {
      delete analysis(m).rapid_drawdown;
    }),
    verdict: 'reject',
    message: 'materials[0].drawdown exige analysis.rapid_drawdown',
  },
  {
    name: 'línea de antes con un solo punto',
    rule: 'E20b §1',
    model: dam((m) => {
      rd(m).piezometric_line_before = [[0, 10]];
    }),
    verdict: 'reject',
    message: 'analysis.rapid_drawdown.piezometric_line_before necesita al menos 2 puntos',
  },
  {
    name: 'línea de antes con x que no crece',
    rule: 'E20b §1',
    model: dam((m) => {
      rd(m).piezometric_line_before = [[0, 10], [20, 10], [20, 11]];
    }),
    verdict: 'reject',
    message: 'analysis.rapid_drawdown.piezometric_line_before debe tener x estrictamente creciente',
  },
  {
    name: 'sin la línea de después',
    rule: 'E20b §1',
    model: dam((m) => {
      delete water(m).piezometric_line;
    }),
    verdict: 'reject',
    message: 'con analysis.rapid_drawdown, water.piezometric_line es obligatoria (es la línea de después del desembalse)',
  },
  {
    name: 'línea de antes por debajo de la de después dentro del modelo',
    rule: 'E20b §1',
    model: dam((m) => {
      rd(m).piezometric_line_before = [[0, 10], [25, 1], [50, 10]];
    }),
    verdict: 'reject',
    message:
      'analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = 25 (1 < 2): la línea de antes debe quedar por encima o al nivel de la de después en todo x',
  },
  {
    name: 'drawdown en un material que no es mohr_coulomb',
    rule: 'E20b §1',
    model: dam((m) => {
      Object.assign(mat(m), { model: 'undrained', undrained_strength: 40 });
      delete mat(m).cohesion;
      delete mat(m).friction_angle;
    }),
    verdict: 'reject',
    message: 'materials[0].drawdown: solo un material mohr_coulomb admite drawdown, y el material \'dam\' es "undrained"',
  },
  {
    name: 'c_r negativo',
    rule: 'E20b §1',
    model: dam((m) => {
      mat(m).drawdown = { c_r: -1, phi_r: 16 };
    }),
    verdict: 'reject',
    message: 'el c_r del material \'dam\' debe ser >= 0, no -1',
  },
  {
    name: 'phi_r de 90°',
    rule: 'E20b §1',
    model: dam((m) => {
      mat(m).drawdown = { c_r: 1200, phi_r: 90 };
    }),
    verdict: 'reject',
    message: 'el phi_r del material \'dam\' debe estar en [0, 90), no 90',
  },
  {
    name: 'drawdown con joints en el mismo material',
    rule: 'E20c §2',
    model: dam((m) => {
      mat(m).joints = [{ dip: 30, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22 } }];
    }),
    verdict: 'reject',
    message: 'materials[0].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)',
  },
  {
    name: 'drawdown con piezometric "dry" en el mismo material',
    rule: 'E20c §3',
    model: dam((m) => {
      mat(m).piezometric = 'dry';
    }),
    verdict: 'reject',
    message: 'materials[0] con piezometric "dry" no admite drawdown (un material seco no tiene presión de agua retenida ni resistencia no drenada; E20c §3)',
  },
  {
    name: 'método bbar con drawdown en un material',
    rule: 'E20b §1',
    model: dam((m) => {
      rd(m).method = 'bbar';
    }),
    verdict: 'reject',
    message: 'materials[0].drawdown no va con analysis.rapid_drawdown.method "bbar" (el método B̄ usa materials[].bbar)',
  },
  {
    name: 'método duncan_3_stage con bbar en un material',
    rule: 'E20b §1',
    model: dam((m) => {
      mat(m).bbar = 0.3;
    }),
    verdict: 'reject',
    message: 'materials[0].bbar no va con analysis.rapid_drawdown.method "duncan_3_stage" (la envolvente R va en materials[].drawdown)',
  },
  {
    name: 'ru en un material',
    rule: 'E20b §1',
    model: dam((m) => {
      (m.materials as Json[]).push({ id: 'ru', name: 'Con ru', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, ru: 0.2 });
      (m.regions as Json[]).push({ material: 'ru', polygon: [[0, 12], [0, 14], [28, 14], [30, 12]] });
    }),
    verdict: 'reject',
    message: 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[1].ru no se admite',
  },
  {
    name: 'piezométrica con nombre en un material',
    rule: 'E20b §1',
    model: dam((m) => {
      water(m).piezometrics = [{ id: 'colgada', line: [[0, 4], [50, 4]] }];
      (m.materials as Json[]).push({ id: 'otro', name: 'Otro', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, piezometric: 'colgada' });
      (m.regions as Json[]).push({ material: 'otro', polygon: [[0, 12], [0, 14], [28, 14], [30, 12]] });
    }),
    verdict: 'reject',
    message: 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[1].piezometric "colgada" no se admite (solo "dry")',
  },
  {
    name: 'water.piezometrics no vacío',
    rule: 'E20b §1',
    model: dam((m) => {
      water(m).piezometrics = [{ id: 'colgada', line: [[0, 4], [50, 4]] }];
    }),
    verdict: 'reject',
    message: 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto: water.piezometrics no se admite (debe estar vacío o ausente)',
  },
  {
    name: 'sismo con kh distinto de 0',
    rule: 'E20b §1',
    model: dam((m) => {
      analysis(m).seismic = { kh: 0.1, kv: 0 };
    }),
    verdict: 'reject',
    message: 'analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown',
  },
  {
    name: 'sismo con kh y kv en 0 (no estorba)',
    rule: 'E20b §1',
    model: dam((m) => {
      analysis(m).seismic = { kh: 0, kv: 0 };
    }),
    verdict: 'accept',
  },
  {
    name: 'grieta de tracción',
    rule: 'E20b §1',
    model: dam((m) => {
      analysis(m).tension_crack = { depth: 2, water_fill: 1 };
    }),
    verdict: 'reject',
    message: 'analysis.tension_crack es incompatible con analysis.rapid_drawdown',
  },
  {
    name: 'refuerzos',
    rule: 'E20b §1',
    model: dam((m) => {
      m.reinforcements = [{ id: 'a1', type: 'anchor', x1: 44, y1: 12, x2: 30, y2: 8, application: 'active', tensile_capacity: 100, direction: 'axial' }];
    }),
    verdict: 'reject',
    message: 'reinforcements es incompatible con analysis.rapid_drawdown',
  },
  {
    name: 'método janbu_simplified',
    rule: 'E20b §1',
    model: dam((m) => {
      analysis(m).methods = ['spencer', 'janbu_simplified'];
    }),
    verdict: 'reject',
    message: 'analysis.methods: "janbu_simplified" no se admite con analysis.rapid_drawdown (solo bishop, spencer y morgenstern_price)',
  },
  {
    name: 'bbar_fill en un material',
    rule: 'E20b §1',
    model: dam((m) => {
      rd(m).method = 'bbar';
      delete mat(m).drawdown;
      mat(m).bbar_fill = true;
    }),
    verdict: 'reject',
    message: 'materials[0].bbar_fill es incompatible con analysis.rapid_drawdown',
  },
  // E20r: un material `piezometric: "dry"` admite `unit_weight_sat` con un desembalse (se ignora, pesa unit_weight y el motor avisa). Sigue sin admitir `bbar` (E20c §3).
  {
    name: 'material seco con unit_weight_sat distinto de unit_weight (Duncan de 3 etapas)',
    rule: 'E20r',
    model: dam((m) => {
      (m.materials as Json[]).push({ id: 'seca', name: 'Seca', model: 'mohr_coulomb', unit_weight: 20, unit_weight_sat: 22, cohesion: 5, friction_angle: 30, piezometric: 'dry' });
      (m.regions as Json[])[0] = { material: 'dam', polygon: [[10, 0], [10, 12], [30, 12], [50, 0]] };
      (m.regions as Json[]).push({ material: 'seca', polygon: [[0, 0], [0, 12], [10, 12], [10, 0]] });
    }),
    verdict: 'accept',
  },
  {
    name: 'material seco con unit_weight_sat igual a unit_weight',
    rule: 'E20r',
    model: dam((m) => {
      (m.materials as Json[]).push({ id: 'seca', name: 'Seca', model: 'mohr_coulomb', unit_weight: 20, unit_weight_sat: 20, cohesion: 5, friction_angle: 30, piezometric: 'dry' });
      (m.regions as Json[]).push({ material: 'seca', polygon: [[0, 12], [0, 14], [28, 14], [30, 12]] });
    }),
    verdict: 'accept',
  },
  {
    name: 'material seco con unit_weight_sat en el método bbar',
    rule: 'E20r',
    model: dam((m) => {
      rd(m).method = 'bbar';
      delete mat(m).drawdown;
      mat(m).bbar = 0.5;
      (m.materials as Json[]).push({ id: 'seca', name: 'Seca', model: 'mohr_coulomb', unit_weight: 20, unit_weight_sat: 22, cohesion: 5, friction_angle: 30, piezometric: 'dry' });
      (m.regions as Json[]).push({ material: 'seca', polygon: [[0, 12], [0, 14], [28, 14], [30, 12]] });
    }),
    verdict: 'accept',
  },
  {
    name: 'material seco con bbar sigue rechazado aunque lleve unit_weight_sat',
    rule: 'E20c §3 · E20r',
    model: dam((m) => {
      rd(m).method = 'bbar';
      delete mat(m).drawdown;
      mat(m).bbar = 0.5;
      (m.materials as Json[]).push({ id: 'seca', name: 'Seca', model: 'mohr_coulomb', unit_weight: 20, unit_weight_sat: 22, cohesion: 5, friction_angle: 30, piezometric: 'dry', bbar: 0.3 });
    }),
    verdict: 'reject',
    message: 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[1] con piezometric "dry" no admite bbar (un material seco no tiene presión de agua retenida; E20c §3)',
  },
];
