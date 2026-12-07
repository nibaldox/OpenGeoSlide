// Tabla de paridad entre la validación local del editor y el motor para los 40 modelos inválidos de la revisión W (una regla rota por modelo, sobre dos bases
// válidas) que cubren las líneas con nombre, las grillas y las referencias de los materiales (F10.2 a F10.5, la compuerta de la 0.9, E20b §1 y E20c §2-3).
// PUL-1 · W-06: extiende `parity.ag.test.ts` (que fijaba «primer error = texto del motor» solo para materiales y cargas) a líneas y grillas.
//
// Cada caso lleva el mensaje exacto del motor (lo que sigue a «ogs: InvalidModel: »), que debe ser el PRIMER error local. Cinco los rechaza el analizador del JSON
// (serde) antes de la validación del motor y no tienen texto del motor: llevan `exception` con el motivo y solo se compara el veredicto. Solo para tests.

import type { ModelDoc } from '../types';

export interface W3ParityCase {
  name: string;
  rule: 'F10.2' | 'F10.3' | 'F10.4' | 'F10.5' | 'gate' | 'E20b' | 'E20c';
  doc: ModelDoc;
  /** Mensaje exacto del motor. */
  message?: string;
  /** El motivo por el que no hay mensaje del motor: lo rechaza el analizador del JSON (serde), no `validate`. */
  exception?: string;
}

type Json = Record<string, any>;

/** Base AG-1: líneas con nombre, una grilla, hu, B̄ y una carga con exceso; todo válido. */
function baseAg1(): Json {
  return {
    format: 'opengeoslide',
    version: '0.10',
    units: 'SI',
    materials: [
      { id: 'A', name: 'A', model: 'mohr_coulomb', unit_weight: 19, unit_weight_sat: 20, cohesion: 12, friction_angle: 30, piezometric: 'colgado', hu: 'auto', bbar: 0.6, bbar_fill: true },
      { id: 'B', name: 'B', model: 'mohr_coulomb', unit_weight: 18, cohesion: 20, friction_angle: 28, pore_grid: 'g1' },
      { id: 'C', name: 'C', model: 'mohr_coulomb', unit_weight: 18, cohesion: 20, friction_angle: 28, ru: 0.2 },
      { id: 'D', name: 'D', model: 'undrained', unit_weight: 16, undrained_strength: 40 },
    ],
    regions: [
      { material: 'A', polygon: [[0, 0], [40, 0], [40, 10], [0, 10]] },
      { material: 'B', polygon: [[40, 0], [100, 0], [100, 10], [40, 10]] },
      { material: 'C', polygon: [[0, -10], [100, -10], [100, 0], [0, 0]] },
      { material: 'D', polygon: [[0, 10], [100, 10], [100, 20], [0, 20]] },
    ],
    water: {
      unit_weight: 9.81,
      piezometric_line: [[0, 2], [100, 2]],
      piezometrics: [{ id: 'colgado', line: [[0, 5], [100, 5]] }],
      pore_grids: [{ id: 'g1', quantity: 'total_head', points: [[0, 0, 10], [10, 0, 12], [0, 10, 14]], interpolation: 'tin' }],
    },
    loads: [{ type: 'udl', id: 'q', x1: 20, x2: 40, q: 30, excess_pore_pressure: true }],
    slope: { direction: 'left_to_right' },
    analysis: { methods: ['bishop'], slices: 50, surface: { type: 'circle', xc: 50, yc: 30, r: 25 } },
  };
}

/** Base del desembalse rápido (Duncan, 3 etapas) con la envolvente R en el material A; todo válido. */
function baseRd(): Json {
  return {
    format: 'opengeoslide',
    version: '0.10',
    units: 'SI',
    materials: [
      { id: 'A', name: 'A', model: 'mohr_coulomb', unit_weight: 19, cohesion: 10, friction_angle: 30, drawdown: { c_r: 12, phi_r: 16 } },
      { id: 'B', name: 'B', model: 'mohr_coulomb', unit_weight: 20, cohesion: 50, friction_angle: 32 },
    ],
    regions: [
      { material: 'A', polygon: [[0, 0], [100, 0], [100, 10], [0, 10]] },
      { material: 'B', polygon: [[0, -10], [100, -10], [100, 0], [0, 0]] },
    ],
    water: { unit_weight: 9.81, piezometric_line: [[0, 2], [100, 2]] },
    slope: { direction: 'left_to_right' },
    analysis: {
      methods: ['bishop'],
      slices: 50,
      surface: { type: 'circle', xc: 50, yc: 30, r: 25 },
      rapid_drawdown: { method: 'duncan_3_stage', piezometric_line_before: [[0, 8], [100, 8]] },
    },
  };
}

const setm = (d: Json, i: number, fields: Json): void => {
  Object.assign(d.materials[i], fields);
};

function make(base: 'ag1' | 'rd', mutate: (d: Json) => void): ModelDoc {
  const d = base === 'ag1' ? baseAg1() : baseRd();
  mutate(d);
  return d as unknown as ModelDoc;
}

/** Las dos bases, válidas: el editor no las rechaza (el motor acepta la del desembalse y la AG-1 llega a la física de W1a). */
export const W3_VALID_BASES: { name: string; doc: ModelDoc }[] = [
  { name: '00_base_ag1_valido', doc: make('ag1', () => {}) },
  { name: '00b_base_rd_valido', doc: make('rd', () => {}) },
];

export const W3_PARITY_CASES: W3ParityCase[] = [
  { name: '01_pz_con_ru', rule: 'F10.2', doc: make('ag1', (d) => { setm(d, 0, { ru: 0.2 }); }), message: `el material 'A' tiene piezometric y ru: un material usa una sola fuente de presión` },
  { name: '02_grid_con_ru', rule: 'F10.2', doc: make('ag1', (d) => { setm(d, 1, { ru: 0.2 }); }), message: `el material 'B' tiene pore_grid y ru: un material usa una sola fuente de presión` },
  { name: '03_grid_con_pz', rule: 'F10.2', doc: make('ag1', (d) => { setm(d, 1, { piezometric: 'colgado' }); }), message: `el material 'B' tiene pore_grid y piezometric: un material usa una sola fuente de presión` },
  { name: '04_pz_inexistente', rule: 'F10.2', doc: make('ag1', (d) => { setm(d, 0, { piezometric: 'nada' }); }), message: `el material 'A' usa la piezométrica 'nada', que no existe en water.piezometrics` },
  { name: '05_grid_inexistente', rule: 'F10.2', doc: make('ag1', (d) => { setm(d, 1, { pore_grid: 'nada' }); }), message: `el material 'B' usa la grilla 'nada', que no existe en water.pore_grids` },
  { name: '06_pz_id_dry', rule: 'F10.2', doc: make('ag1', (d) => { d.water.piezometrics[0].id = 'dry'; }), message: 'el id de la piezométrica 0 no puede ser "dry": es la palabra reservada de «sin presión»' },
  { name: '07_pz_id_repetido', rule: 'F10.2', doc: make('ag1', (d) => { d.water.piezometrics.push({ id: 'colgado', line: [[0, 6], [100, 6]] }); }), message: `el id de piezométrica 'colgado' está repetido` },
  { name: '08_pz_linea_1_punto', rule: 'F10.2', doc: make('ag1', (d) => { d.water.piezometrics[0].line = [[0, 5]]; }), message: `la piezométrica 'colgado' necesita al menos 2 puntos` },
  { name: '09_pz_linea_x_no_creciente', rule: 'F10.2', doc: make('ag1', (d) => { d.water.piezometrics[0].line = [[0, 5], [100, 5], [50, 7]]; }), message: `la piezométrica 'colgado' debe tener x estrictamente creciente` },
  { name: '10_hu_1_2', rule: 'F10.3', doc: make('ag1', (d) => { setm(d, 0, { hu: 1.2 }); }), message: `el hu del material 'A' debe estar en [0, 1] o ser "auto", no 1.2` },
  { name: '11_hu_texto', rule: 'F10.3', doc: make('ag1', (d) => { setm(d, 0, { hu: 'alto' }); }), exception: '`hu` como texto que no es «auto»: el analizador del JSON lo rechaza antes de validar (serde); el editor lo dice con el rango de hu' },
  { name: '12_hu_auto_con_ru', rule: 'F10.3', doc: make('ag1', (d) => { setm(d, 2, { hu: 'auto' }); }), message: `el material 'C' tiene hu y ru: hu solo se usa con una línea piezométrica` },
  { name: '13_hu_undrained', rule: 'F10.3', doc: make('ag1', (d) => { setm(d, 3, { hu: 0.5 }); }), message: `el material 'D' es undrained y no admite hu (sus parámetros de agua no se usan)` },
  { name: '14_hu_sin_linea', rule: 'F10.3', doc: make('ag1', (d) => { delete d.water.piezometric_line; delete d.materials[0].piezometric; }), message: `el material 'A' tiene hu pero no tiene línea piezométrica (ni propia ni water.piezometric_line)` },
  { name: '15_hu_con_dry', rule: 'F10.3', doc: make('ag1', (d) => { setm(d, 0, { piezometric: 'dry' }); }), message: `el material 'A' tiene hu y piezometric "dry": hu solo se usa con una línea piezométrica` },
  { name: '16_grid_tin_extrapolate', rule: 'F10.4', doc: make('ag1', (d) => { d.water.pore_grids[0].outside = 'extrapolate'; }), message: `la grilla 'g1': TIN no extrapola: usa tps o agrega puntos en el borde` },
  { name: '17_grid_2_puntos', rule: 'F10.4', doc: make('ag1', (d) => { d.water.pore_grids[0].points = [[0, 0, 10], [10, 0, 12]]; }), message: `la grilla 'g1' necesita al menos 3 puntos no colineales, no 2` },
  { name: '18_grid_colineales', rule: 'F10.4', doc: make('ag1', (d) => { d.water.pore_grids[0].points = [[0, 0, 1], [1, 1, 2], [2, 2, 3]]; }), message: `la grilla 'g1' tiene todos sus puntos sobre una recta: necesita al menos 3 no colineales` },
  { name: '19_bbar_1_5', rule: 'F10.5', doc: make('ag1', (d) => { setm(d, 0, { bbar: 1.5 }); }), message: `el bbar del material 'A' debe estar en [0, 1], no 1.5` },
  { name: '20_bbar_undrained', rule: 'F10.5', doc: make('ag1', (d) => { setm(d, 3, { bbar: 0.3 }); }), message: `el material 'D' es undrained y no admite bbar (sus parámetros de agua no se usan)` },
  { name: '21_excess_en_carga_line', rule: 'F10.5', doc: make('ag1', (d) => { d.loads.push({ type: 'line', id: 'p', x: 60, p: 10, angle: 0, excess_pore_pressure: true }); }), exception: '`excess_pore_pressure` en una carga `line`: el campo no existe en ella y el analizador del JSON lo rechaza' },
  { name: '22_version_0_9_con_hu', rule: 'gate', doc: make('ag1', (d) => { d.version = '0.9'; }), message: 'water.piezometrics requiere version "0.10"' },
  { name: '23_drawdown_sin_rd', rule: 'E20b', doc: make('rd', (d) => { delete d.analysis.rapid_drawdown; }), message: 'materials[0].drawdown exige analysis.rapid_drawdown' },
  { name: '24_rd_sin_linea_despues', rule: 'E20b', doc: make('rd', (d) => { delete d.water.piezometric_line; }), message: 'con analysis.rapid_drawdown, water.piezometric_line es obligatoria (es la línea de después del desembalse)' },
  { name: '25_rd_antes_debajo_de_despues', rule: 'E20b', doc: make('rd', (d) => { d.analysis.rapid_drawdown.piezometric_line_before = [[0, 1], [100, 1]]; }), message: 'analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = 0 (1 < 2): la línea de antes debe quedar por encima o al nivel de la de después en todo x' },
  { name: '26_rd_sin_method', rule: 'E20b', doc: make('rd', (d) => { delete d.analysis.rapid_drawdown.method; }), exception: '`analysis.rapid_drawdown.method` ausente: obligatorio para el analizador del JSON' },
  { name: '27_rd_method_desconocido', rule: 'E20b', doc: make('rd', (d) => { d.analysis.rapid_drawdown.method = 'terzaghi'; }), exception: '`analysis.rapid_drawdown.method` desconocido: variante que el analizador del JSON no conoce' },
  { name: '28_rd_bbar_con_drawdown', rule: 'E20b', doc: make('rd', (d) => { d.analysis.rapid_drawdown.method = 'bbar'; }), message: 'materials[0].drawdown no va con analysis.rapid_drawdown.method "bbar" (el método B̄ usa materials[].bbar)' },
  { name: '29_rd_duncan_con_bbar', rule: 'E20b', doc: make('rd', (d) => { setm(d, 0, { bbar: 0.5 }); }), message: 'materials[0].bbar no va con analysis.rapid_drawdown.method "duncan_3_stage" (la envolvente R va en materials[].drawdown)' },
  { name: '30_rd_con_hu', rule: 'E20b', doc: make('rd', (d) => { setm(d, 0, { hu: 0.5 }); }), message: 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[0].hu no se admite' },
  { name: '31_rd_con_piezometrics', rule: 'E20b', doc: make('rd', (d) => { d.water.piezometrics = [{ id: 'x', line: [[0, 5], [100, 5]] }]; }), message: 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto: water.piezometrics no se admite (debe estar vacío o ausente)' },
  { name: '32_rd_con_bbar_fill', rule: 'E20b', doc: make('rd', (d) => { setm(d, 1, { bbar_fill: true }); }), message: 'materials[1].bbar_fill es incompatible con analysis.rapid_drawdown' },
  { name: '33_rd_metodo_janbu', rule: 'E20b', doc: make('rd', (d) => { d.analysis.methods = ['janbu_simplified']; }), message: 'analysis.methods: "janbu_simplified" no se admite con analysis.rapid_drawdown (solo bishop, spencer y morgenstern_price)' },
  { name: '34_rd_con_seismo', rule: 'E20b', doc: make('rd', (d) => { d.analysis.seismic = { kh: 0.1, kv: 0 }; }), message: 'analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown' },
  { name: '35_rd_sin_linea_antes', rule: 'E20b', doc: make('rd', (d) => { delete d.analysis.rapid_drawdown.piezometric_line_before; }), exception: '`analysis.rapid_drawdown.piezometric_line_before` ausente: obligatoria para el analizador del JSON' },
  { name: '36_rd_drawdown_con_joints', rule: 'E20c', doc: make('rd', (d) => { setm(d, 0, { joints: [{ dip: 10, dip_direction: 'left', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 5, friction_angle: 20 } }] }); }), message: 'materials[0].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)' },
  { name: '37_rd_drawdown_dry', rule: 'E20c', doc: make('rd', (d) => { setm(d, 0, { piezometric: 'dry' }); }), message: 'materials[0] con piezometric "dry" no admite drawdown (un material seco no tiene presión de agua retenida ni resistencia no drenada; E20c §3)' },
  { name: '38_rd_drawdown_phi_r_95', rule: 'E20c', doc: make('rd', (d) => { d.materials[0].drawdown.phi_r = 95; }), message: `el phi_r del material 'A' debe estar en [0, 90), no 95` },
  { name: '39_rd_drawdown_c_r_neg', rule: 'E20c', doc: make('rd', (d) => { d.materials[0].drawdown.c_r = -1; }), message: `el c_r del material 'A' debe ser >= 0, no -1` },
  { name: '40_rd_drawdown_en_undrained', rule: 'E20c', doc: make('rd', (d) => { setm(d, 0, { model: 'undrained', undrained_strength: 40 }); delete d.materials[0].cohesion; delete d.materials[0].friction_angle; }), message: `materials[0].drawdown: solo un material mohr_coulomb admite drawdown, y el material 'A' es "undrained"` },
];
