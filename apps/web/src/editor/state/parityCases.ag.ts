// Tabla de paridad entre la validación local del editor y el motor para las reglas de materiales y cargas de la v0.10
// (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5 y E20b §1, E20c §2-3; pista WEB-mat).
//
// Un caso por regla. Cada caso lleva el veredicto del motor (`ogs analyze`) y, si lo rechaza, su mensaje exacto (lo que sigue a «ogs: InvalidModel: »): el
// editor debe dar el mismo veredicto y ese mismo texto en su **primer** error, porque el motor se detiene en el primero.
// `parity.ag.test.ts` comprueba la tabla contra el editor siempre y contra el binario real con `OGS_BIN`. Solo para tests.

import type { Load, Material, Point } from '../../engine/types';
import type { ModelDoc } from '../types';

export interface AgParityCase {
  name: string;
  rule: 'F10.2' | 'F10.3' | 'F10.5' | 'E20b' | 'E20c' | 'orden';
  doc: ModelDoc;
  verdict: 'accept' | 'reject';
  /** Mensaje exacto del motor. Sin él, el rechazo es del analizador del JSON (un campo que no existe) y solo se compara el veredicto. */
  message?: string;
}

const MC: Material = { id: 'm', name: 'Material', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 30 };
const UNDRAINED: Material = { id: 'm', name: 'Arcilla', model: 'undrained', unit_weight: 18, undrained_strength: 60 };
const HB: Material = { id: 'm', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7 };
const AFTER: Point[] = [[20, 24], [70, 24]];
const BEFORE: Point[] = [[20, 30], [70, 30]];
const OWN_LINE = { id: 'alto', line: [[20, 28], [70, 28]] as Point[] };
const GRID = {
  id: 'g1',
  quantity: 'total_head' as const,
  interpolation: 'tin' as const,
  points: [[20, 20, 28], [70, 20, 28], [20, 35, 28], [70, 35, 28]] as [number, number, number][],
};

/** Talud de ACADS 1(a) (10 m, 2:1) con un círculo fijo y la línea por defecto; versión 0.10. */
function doc(material: Material | Material[], extra: Partial<ModelDoc> = {}, analysis: Partial<ModelDoc['analysis']> = {}): ModelDoc {
  const materials = Array.isArray(material) ? material : [material];
  return {
    format: 'opengeoslide',
    version: '0.10',
    meta: { id: 'paridad-ag', title: 'Paridad AG (materiales y cargas)' },
    units: 'SI',
    materials,
    regions: [{ material: materials[0]!.id, polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }],
    water: { unit_weight: 9.81, piezometric_line: AFTER },
    slope: { direction: 'auto' },
    analysis: { methods: ['bishop'], slices: 30, surface: { type: 'circle', xc: 26.17, yc: 59.59, r: 34.8 }, ...analysis },
    ...extra,
  };
}

const withWater = (water: NonNullable<ModelDoc['water']>): Partial<ModelDoc> => ({ water: { unit_weight: 9.81, piezometric_line: AFTER, ...water } });
const rapid = (method: 'duncan_3_stage' | 'usace_2_stage' | 'bbar'): Partial<ModelDoc['analysis']> => ({ rapid_drawdown: { method, piezometric_line_before: BEFORE } });
const udl = (extra: Partial<Load> = {}): Load => ({ type: 'udl', id: 'u1', x1: 50, x2: 65, q: 20, ...extra }) as Load;
const ONE_SOURCE = 'con analysis.rapid_drawdown todo material toma su u de la línea por defecto';

export const AG_PARITY_CASES: AgParityCase[] = [
  // ── F10.2: una fuente por material ──
  { name: 'línea con nombre que existe', rule: 'F10.2', doc: doc({ ...MC, piezometric: 'alto' }, withWater({ piezometrics: [OWN_LINE] })), verdict: 'accept' },
  { name: 'seco (piezometric "dry")', rule: 'F10.2', doc: doc({ ...MC, piezometric: 'dry' }), verdict: 'accept' },
  { name: 'grilla que existe', rule: 'F10.2', doc: doc({ ...MC, pore_grid: 'g1' }, withWater({ pore_grids: [GRID] })), verdict: 'accept' },
  { name: 'ru con la línea por defecto (v0.9, sin campos nuevos)', rule: 'F10.2', doc: doc({ ...MC, ru: 0.2 }), verdict: 'accept' },
  {
    name: 'piezometric con ru',
    rule: 'F10.2',
    doc: doc({ ...MC, piezometric: 'alto', ru: 0.2 }, withWater({ piezometrics: [OWN_LINE] })),
    verdict: 'reject',
    message: "el material 'm' tiene piezometric y ru: un material usa una sola fuente de presión",
  },
  {
    name: 'pore_grid con ru',
    rule: 'F10.2',
    doc: doc({ ...MC, pore_grid: 'g1', ru: 0.2 }, withWater({ pore_grids: [GRID] })),
    verdict: 'reject',
    message: "el material 'm' tiene pore_grid y ru: un material usa una sola fuente de presión",
  },
  {
    name: 'pore_grid con piezometric',
    rule: 'F10.2',
    doc: doc({ ...MC, pore_grid: 'g1', piezometric: 'alto' }, withWater({ pore_grids: [GRID], piezometrics: [OWN_LINE] })),
    verdict: 'reject',
    message: "el material 'm' tiene pore_grid y piezometric: un material usa una sola fuente de presión",
  },
  {
    name: 'piezometric con un id que no existe',
    rule: 'F10.2',
    doc: doc({ ...MC, piezometric: 'fantasma' }, withWater({ piezometrics: [OWN_LINE] })),
    verdict: 'reject',
    message: "el material 'm' usa la piezométrica 'fantasma', que no existe en water.piezometrics",
  },
  {
    name: 'piezometric con id sin ninguna línea en el modelo',
    rule: 'F10.2',
    doc: doc({ ...MC, piezometric: 'alto' }),
    verdict: 'reject',
    message: "el material 'm' usa la piezométrica 'alto', que no existe en water.piezometrics",
  },
  {
    name: 'pore_grid con un id que no existe',
    rule: 'F10.2',
    doc: doc({ ...MC, pore_grid: 'fantasma' }, withWater({ pore_grids: [GRID] })),
    verdict: 'reject',
    message: "el material 'm' usa la grilla 'fantasma', que no existe en water.pore_grids",
  },

  // ── F10.3: Hu ──
  { name: 'hu 0,8 con la línea por defecto', rule: 'F10.3', doc: doc({ ...MC, hu: 0.8 }), verdict: 'accept' },
  { name: 'hu "auto"', rule: 'F10.3', doc: doc({ ...MC, hu: 'auto' }), verdict: 'accept' },
  { name: 'hu 1 y hu 0 (los extremos)', rule: 'F10.3', doc: doc([{ ...MC, hu: 1 }, { ...MC, id: 'n', hu: 0 }]), verdict: 'accept' },
  { name: 'hu con una línea con nombre', rule: 'F10.3', doc: doc({ ...MC, piezometric: 'alto', hu: 0.5 }, withWater({ piezometrics: [OWN_LINE] })), verdict: 'accept' },
  {
    name: 'hu mayor que 1',
    rule: 'F10.3',
    doc: doc({ ...MC, hu: 1.5 }),
    verdict: 'reject',
    message: "el hu del material 'm' debe estar en [0, 1] o ser \"auto\", no 1.5",
  },
  {
    name: 'hu negativo',
    rule: 'F10.3',
    doc: doc({ ...MC, hu: -0.1 }),
    verdict: 'reject',
    message: "el hu del material 'm' debe estar en [0, 1] o ser \"auto\", no -0.1",
  },
  {
    name: 'hu en un material no drenado',
    rule: 'F10.3',
    doc: doc({ ...UNDRAINED, hu: 0.5 }),
    verdict: 'reject',
    message: "el material 'm' es undrained y no admite hu (sus parámetros de agua no se usan)",
  },
  {
    name: 'hu con ru',
    rule: 'F10.3',
    doc: doc({ ...MC, hu: 0.5, ru: 0.1 }),
    verdict: 'reject',
    message: "el material 'm' tiene hu y ru: hu solo se usa con una línea piezométrica",
  },
  {
    name: 'hu con pore_grid',
    rule: 'F10.3',
    doc: doc({ ...MC, hu: 0.5, pore_grid: 'g1' }, withWater({ pore_grids: [GRID] })),
    verdict: 'reject',
    message: "el material 'm' tiene hu y pore_grid: hu solo se usa con una línea piezométrica",
  },
  {
    name: 'hu con piezometric "dry"',
    rule: 'F10.3',
    doc: doc({ ...MC, hu: 0.5, piezometric: 'dry' }),
    verdict: 'reject',
    message: "el material 'm' tiene hu y piezometric \"dry\": hu solo se usa con una línea piezométrica",
  },
  {
    name: 'hu sin ninguna línea',
    rule: 'F10.3',
    doc: doc({ ...MC, hu: 0.5 }, { water: { unit_weight: 9.81 } }),
    verdict: 'reject',
    message: "el material 'm' tiene hu pero no tiene línea piezométrica (ni propia ni water.piezometric_line)",
  },

  // ── F10.5: B̄ y el exceso ──
  { name: 'bbar 0,6', rule: 'F10.5', doc: doc({ ...MC, bbar: 0.6 }), verdict: 'accept' },
  { name: 'bbar 0 y bbar 1 (los extremos)', rule: 'F10.5', doc: doc([{ ...MC, bbar: 0 }, { ...MC, id: 'n', bbar: 1 }]), verdict: 'accept' },
  { name: 'bbar_fill con una udl que genera exceso', rule: 'F10.5', doc: doc([{ ...MC, bbar: 0.5 }, { ...MC, id: 'n', bbar_fill: true }], { loads: [udl({ excess_pore_pressure: true })] }), verdict: 'accept' },
  {
    name: 'bbar mayor que 1',
    rule: 'F10.5',
    doc: doc({ ...MC, bbar: 1.5 }),
    verdict: 'reject',
    message: "el bbar del material 'm' debe estar en [0, 1], no 1.5",
  },
  {
    name: 'bbar negativo',
    rule: 'F10.5',
    doc: doc({ ...MC, bbar: -0.2 }),
    verdict: 'reject',
    message: "el bbar del material 'm' debe estar en [0, 1], no -0.2",
  },
  {
    name: 'bbar en un material no drenado',
    rule: 'F10.5',
    doc: doc({ ...UNDRAINED, bbar: 0.5 }),
    verdict: 'reject',
    message: "el material 'm' es undrained y no admite bbar (sus parámetros de agua no se usan)",
  },
  {
    name: 'excess_pore_pressure en una carga lineal',
    rule: 'F10.5',
    doc: doc(MC, { loads: [{ type: 'line', id: 'l1', x: 55, p: 30, angle: 0, excess_pore_pressure: true } as unknown as Load] }),
    verdict: 'reject',
  },

  // ── E20b §1 y E20c §2-3: envolvente R del desembalse ──
  { name: 'drawdown con duncan_3_stage', rule: 'E20b', doc: doc({ ...MC, drawdown: { c_r: 25, phi_r: 16 } }, {}, rapid('duncan_3_stage')), verdict: 'accept' },
  { name: 'drawdown con usace_2_stage y c_r = 0', rule: 'E20b', doc: doc({ ...MC, drawdown: { c_r: 0, phi_r: 0 } }, {}, rapid('usace_2_stage')), verdict: 'accept' },
  { name: 'bbar con el método bbar', rule: 'E20b', doc: doc({ ...MC, bbar: 0.5 }, {}, rapid('bbar')), verdict: 'accept' },
  { name: 'piezometric "dry" en un material que drena, con desembalse', rule: 'E20b', doc: doc([{ ...MC, drawdown: { c_r: 25, phi_r: 16 } }, { ...MC, id: 'n', piezometric: 'dry' }], {}, rapid('duncan_3_stage')), verdict: 'accept' },
  {
    name: 'drawdown sin analysis.rapid_drawdown',
    rule: 'E20b',
    doc: doc({ ...MC, drawdown: { c_r: 25, phi_r: 16 } }),
    verdict: 'reject',
    message: 'materials[0].drawdown exige analysis.rapid_drawdown',
  },
  {
    name: 'drawdown en un material que no es mohr_coulomb',
    rule: 'E20b',
    doc: doc({ ...HB, drawdown: { c_r: 25, phi_r: 16 } }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: "materials[0].drawdown: solo un material mohr_coulomb admite drawdown, y el material 'm' es \"hoek_brown\"",
  },
  {
    name: 'drawdown con c_r negativo',
    rule: 'E20b',
    doc: doc({ ...MC, drawdown: { c_r: -1, phi_r: 16 } }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: "el c_r del material 'm' debe ser >= 0, no -1",
  },
  {
    name: 'drawdown con phi_r = 90',
    rule: 'E20b',
    doc: doc({ ...MC, drawdown: { c_r: 25, phi_r: 90 } }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: "el phi_r del material 'm' debe estar en [0, 90), no 90",
  },
  {
    name: 'drawdown con el método bbar',
    rule: 'E20b',
    doc: doc({ ...MC, drawdown: { c_r: 25, phi_r: 16 } }, {}, rapid('bbar')),
    verdict: 'reject',
    message: 'materials[0].drawdown no va con analysis.rapid_drawdown.method "bbar" (el método B̄ usa materials[].bbar)',
  },
  {
    name: 'bbar con duncan_3_stage',
    rule: 'E20b',
    doc: doc({ ...MC, bbar: 0.5 }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: 'materials[0].bbar no va con analysis.rapid_drawdown.method "duncan_3_stage" (la envolvente R va en materials[].drawdown)',
  },
  {
    name: 'bbar con usace_2_stage',
    rule: 'E20b',
    doc: doc({ ...MC, bbar: 0.5 }, {}, rapid('usace_2_stage')),
    verdict: 'reject',
    message: 'materials[0].bbar no va con analysis.rapid_drawdown.method "usace_2_stage" (la envolvente R va en materials[].drawdown)',
  },
  {
    name: 'una línea con nombre con desembalse',
    rule: 'E20b',
    doc: doc({ ...MC, piezometric: 'alto' }, withWater({ piezometrics: [OWN_LINE] }), rapid('duncan_3_stage')),
    verdict: 'reject',
    message: `${ONE_SOURCE}: materials[0].piezometric "alto" no se admite (solo "dry")`,
  },
  {
    name: 'una grilla con desembalse',
    rule: 'E20b',
    doc: doc({ ...MC, pore_grid: 'g1' }, withWater({ pore_grids: [GRID] }), rapid('duncan_3_stage')),
    verdict: 'reject',
    message: `${ONE_SOURCE}: materials[0].pore_grid no se admite`,
  },
  {
    name: 'ru con desembalse',
    rule: 'E20b',
    doc: doc({ ...MC, ru: 0.1 }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: `${ONE_SOURCE}: materials[0].ru no se admite`,
  },
  {
    name: 'hu con desembalse',
    rule: 'E20b',
    doc: doc({ ...MC, hu: 1 }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: `${ONE_SOURCE}: materials[0].hu no se admite`,
  },
  {
    name: 'water.piezometrics con desembalse',
    rule: 'E20b',
    doc: doc(MC, withWater({ piezometrics: [OWN_LINE] }), rapid('duncan_3_stage')),
    verdict: 'reject',
    message: `${ONE_SOURCE}: water.piezometrics no se admite (debe estar vacío o ausente)`,
  },
  {
    name: 'bbar_fill con desembalse (aunque su valor sea neutro)',
    rule: 'E20b',
    doc: doc({ ...MC, bbar_fill: false }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: 'materials[0].bbar_fill es incompatible con analysis.rapid_drawdown',
  },
  {
    name: 'excess_pore_pressure con desembalse',
    rule: 'E20b',
    doc: doc(MC, { loads: [udl({ excess_pore_pressure: true })] }, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: 'loads[0].excess_pore_pressure es incompatible con analysis.rapid_drawdown',
  },
  {
    name: 'drawdown con juntas',
    rule: 'E20c',
    doc: doc(
      { ...MC, drawdown: { c_r: 25, phi_r: 16 }, joints: [{ dip: 70, dip_direction: 'left', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30 } }] },
      {},
      rapid('duncan_3_stage'),
    ),
    verdict: 'reject',
    message: 'materials[0].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)',
  },
  {
    name: 'drawdown con anisotropía',
    rule: 'E20c',
    doc: doc({ ...MC, drawdown: { c_r: 25, phi_r: 16 }, anisotropy: [[-90, 1], [90, 1]] }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: 'materials[0].anisotropy no se admite en un material con drawdown (la resistencia no drenada de una etapa no lleva el modificador; E20c §2)',
  },
  {
    name: 'drawdown con piezometric "dry"',
    rule: 'E20c',
    doc: doc({ ...MC, drawdown: { c_r: 25, phi_r: 16 }, piezometric: 'dry' }, {}, rapid('duncan_3_stage')),
    verdict: 'reject',
    message: 'materials[0] con piezometric "dry" no admite drawdown (un material seco no tiene presión de agua retenida ni resistencia no drenada; E20c §3)',
  },
  {
    name: 'bbar con piezometric "dry" y el método bbar',
    rule: 'E20c',
    doc: doc({ ...MC, bbar: 0.5, piezometric: 'dry' }, {}, rapid('bbar')),
    verdict: 'reject',
    message: `${ONE_SOURCE}: materials[0] con piezometric "dry" no admite bbar (un material seco no tiene presión de agua retenida; E20c §3)`,
  },

  // ── orden: el motor dice primero la fuente y después el rango ──
  {
    name: 'orden: la fuente única va antes que el rango de hu',
    rule: 'orden',
    doc: doc({ ...MC, hu: 2, ru: 0.1, piezometric: 'alto' }, withWater({ piezometrics: [OWN_LINE] })),
    verdict: 'reject',
    message: "el material 'm' tiene piezometric y ru: un material usa una sola fuente de presión",
  },
  {
    name: 'orden: el rango de hu va antes que su exclusión de no drenado',
    rule: 'orden',
    doc: doc({ ...UNDRAINED, hu: 2 }),
    verdict: 'reject',
    message: "el hu del material 'm' debe estar en [0, 1] o ser \"auto\", no 2",
  },
];
