// Tablas de «Resultados» del muro continuo anclado (MB3-E9 E-5). Puro, sin DOM ni React: de cada bloque del informe (`AnchoredReport`) y del documento con que se
// calculó, el modelo de las tablas con sus cifras ya escritas (coma decimal y unidades). `Results03.tsx` solo las pinta. Ningún valor se recalcula: es lo que
// trae el informe, y las pruebas lo comparan con él.
//
// Orden del contrato (E9 E-5): presiones por estrato y resultantes · cargas (tributarias, que son las de diseño, y el contraste de rótula) · filas con sus
// razones · viga y sección · `basal`, si lo hay · avisos con «Ir al campo» (los pinta el componente) · hipótesis.

import type { AnchoredDocument, AnchoredReport, BasalReport, RowReason, SectionReport } from '../types03';
import { profileGeometry } from './profile03';

const MINUS = '\u2212';
const DASH = '—';

/** Número con coma decimal y `decimals` cifras, con el signo menos tipográfico. Sin valor o no finito → «—». Lo que redondea a cero no lleva signo. */
export function dec(value: number | null | undefined, decimals: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return DASH;
  const text = value.toFixed(decimals);
  const zero = Number(text) === 0;
  return (zero ? text.replace('-', '') : text.replace('-', MINUS)).replace('.', ',');
}

/** Número sin ceros de más (hasta 3 cifras): 0 → «0», 1.5 → «1,5». */
const trimmed = (value: number): string => dec(value, 3).replace(/,?0+$/, '');

export type SectionId = 'pressures' | 'loads' | 'rows' | 'beam' | 'basal' | 'warnings' | 'assumptions';

export const SECTION_ORDER: readonly SectionId[] = ['pressures', 'loads', 'rows', 'beam', 'basal', 'warnings', 'assumptions'];

export const SECTION_TITLES: Readonly<Record<SectionId, string>> = {
  pressures: 'Presiones por estrato y resultantes',
  loads: 'Cargas por anclaje (tributarias y rótula)',
  rows: 'Filas de anclajes',
  beam: 'Viga y sección',
  basal: 'Estabilidad de fondo',
  warnings: 'Avisos del motor',
  assumptions: 'Hipótesis con su fuente',
};

/**
 * El nombre de la región con desplazamiento de una tabla ancha (`ScrollRegion`): distinto del título de su sección. La tabla principal de «Filas de anclajes» se llama como su
 * sección, y dos hitos con el mismo nombre dan `landmark-unique` en axe (MB3-E14 C1-9).
 */
export const regionName = (caption: string): string => `Tabla: ${caption}`;

/** Lo que trae el informe, para la vista «Informe» (el aviso de cuántos avisos hay lo suma esa vista). */
export const CONTENTS_03: readonly string[] = SECTION_ORDER.filter((id) => id !== 'warnings').map((id) => (id === 'basal' ? `${SECTION_TITLES[id]}, si la hay` : SECTION_TITLES[id]));

export interface TableModel {
  id: string;
  caption: string;
  head: string[];
  /** Una por columna: cifras (se alinean a la derecha). */
  numeric: boolean[];
  rows: string[][];
}

export interface SectionModel {
  id: SectionId;
  title: string;
  tables: TableModel[];
  /** Avisos de la sección que van a la vista y no se pueden perder (el levantamiento). */
  alerts: string[];
  notes: string[];
}

const table = (id: string, caption: string, head: string[], numeric: number[], rows: string[][]): TableModel => ({ id, caption, head, numeric: head.map((_, i) => numeric.includes(i)), rows });

/** Una cifra ya escrita: coma decimal (con el signo menos tipográfico) o un entero; «—» si no hay valor. La vista alinea a la derecha las celdas que la cumplen. */
export const NUMERIC_CELL = /^(—|\u2212?\d+(,\d+)?)$/;

/** Tabla «Magnitud · Valor · Unidad»: el valor es una cifra cuando trae unidad y puede ser texto («W16x26», «Temporal») cuando no. */
const valueTable = (id: string, caption: string, rows: string[][]): TableModel => table(id, caption, ['Magnitud', 'Valor', 'Unidad'], [], rows);

// ── Razones de una fila no factible ──────────────────────────────────────────────────────────────────────────────

export const ROW_REASONS: readonly RowReason[] = ['bond_exceeds_max', 'cover_below_min', 'bulb_without_allowed_stratum', 'bond_start_no_allowed_stratum', 'bond_capacity_insufficient'];

/** Las dos primeras son las de `REASON_TEXT` de la 0.1 (`wall/format.ts`), con el mismo texto; ese mapa no trae las otras tres de la 0.3. */
const REASON_TEXT_03: Readonly<Record<RowReason, string>> = {
  bond_exceeds_max: 'el bulbo supera la longitud máxima',
  cover_below_min: 'el recubrimiento queda bajo el mínimo',
  bulb_without_allowed_stratum: 'el bulbo no cae en ningún estrato que admita adherencia',
  bond_start_no_allowed_stratum: 'el bulbo empieza en un estrato que no admite adherencia',
  bond_capacity_insufficient: 'con adherencia por estrato, el último estrato no alcanza la carga',
};

/** El texto de una razón; un código que no se conoce se muestra tal cual. */
export const reasonText = (code: RowReason): string => REASON_TEXT_03[code] ?? code;

const GOVERNS_TEXT: Readonly<Record<string, string>> = { geometry: 'geometría', minimum: 'mínimo', cover: 'recubrimiento', bond_stratum: 'estrato de adherencia' };

// ── Presiones ────────────────────────────────────────────────────────────────────────────────────────────────────

function pressures(report: AnchoredReport, doc: AnchoredDocument | null): SectionModel {
  const p = report.pressure;
  const height = report.loads.supports.at(-1) ?? 0;
  const bands = profileGeometry(report, doc).bands;
  const byStratum = table(
    'pressure-strata',
    'Presión por estrato',
    ['Estrato', 'Profundidad (m)', 'Ka (Rankine)', 'K de la sobrecarga', 'Resultante de Rankine (kN/m)'],
    [2, 3, 4],
    p.k_a_by_stratum.map((ka, i) => {
      const band = bands[i];
      const last = i === bands.length - 1;
      const name = band ? `${i + 1} · ${band.name}` : `Estrato ${i + 1}`;
      const depth = band ? `${dec(band.z0, 2)} a ${dec(last ? height : band.z1, 2)}` : DASH;
      return [name, depth, dec(ka, 3), dec(p.k_surcharge_by_stratum[i], 3), dec(p.rankine_resultant_by_stratum[i], 1)];
    }),
  );
  const values = valueTable('pressure-values', 'Resultantes y valores del diagrama', [
    ['Resultante de la tierra (envolvente aparente)', dec(p.resultants.earth, 1), 'kN/m'],
    ['Resultante de la sobrecarga', dec(p.resultants.surcharge, 1), 'kN/m'],
    ['Resultante del agua', dec(p.resultants.water, 1), 'kN/m'],
    ['Resultante total', dec(p.resultants.total, 1), 'kN/m'],
    ['Resultante de Rankine (sin el factor 1,3)', dec(p.rankine_resultant, 1), 'kN/m'],
    ['Presión máxima de la tierra', dec(p.pe, 1), 'kPa'],
    ['Presión de la sobrecarga (mayor K·q sobre el sello)', dec(p.ps, 1), 'kPa'],
    ['Quiebre superior', dec(p.breaks[0], 2), 'm'],
    ['Quiebre inferior', dec(p.breaks[1], 2), 'm'],
    ['Presión del agua bajo el sello', dec(p.water_below_subgrade, 1), 'kPa'],
  ]);
  return { id: 'pressures', title: SECTION_TITLES.pressures, tables: [byStratum, values], alerts: [], notes: [] };
}

// ── Cargas ───────────────────────────────────────────────────────────────────────────────────────────────────────

function loads(report: AnchoredReport): SectionModel {
  const { supports, tributary, hinge, total_resultant } = report.loads;
  const height = supports.at(-1) ?? 0;
  const label = (i: number): string => (i < supports.length - 1 ? `Fila ${i + 1}` : 'Sello');
  const rows = supports.map((z, i) => {
    const from = i === 0 ? 0 : (tributary.limits[i - 1] ?? z);
    const to = i < tributary.limits.length ? tributary.limits[i]! : height;
    const design = i < tributary.anchors.length ? tributary.anchors[i] : tributary.seal;
    const contrast = i < hinge.anchors.length ? hinge.anchors[i] : hinge.seal;
    return [label(i), dec(z, 2), dec(design, 1), dec(contrast, 1), `${dec(from, 2)} a ${dec(to, 2)}`];
  });
  rows.push(['Resultante total', DASH, dec(total_resultant, 1), DASH, DASH]);
  const t = table('loads', 'Cargas por anclaje', ['Apoyo', 'z (m)', 'Tributaria, de diseño (kN/m)', 'Rótula, contraste (kN/m)', 'Zona tributaria (m)'], [1, 2, 3], rows);
  return {
    id: 'loads',
    title: SECTION_TITLES.loads,
    tables: [t],
    alerts: [],
    notes: ['La carga de diseño es la tributaria. El método de la rótula es solo un contraste: no se usa para diseñar.'],
  };
}

// ── Filas ────────────────────────────────────────────────────────────────────────────────────────────────────────

function rows(report: AnchoredReport): SectionModel {
  const main = table(
    'rows',
    'Filas de anclajes',
    ['Fila', 'z (m)', 'θ (°)', 's (m)', 'T de diseño (kN)', 'T vertical (kN)', 'T rótula (kN)', 'Tramo libre (m)', 'Lo fija', 'Margen (m)', 'Bulbo requerido (m)', 'Bulbo (m)', 'Largo total (m)', 'Recubrimiento (m)', 'Torones', 'Estado'],
    [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14],
    report.rows.map((r, i) => [
      `Fila ${i + 1}`,
      dec(r.depth, 2),
      dec(r.inclination, 1),
      dec(r.spacing, 2),
      dec(r.design_load, 1),
      dec(r.vertical_load, 1),
      dec(r.design_load_hinge, 1),
      dec(r.unbonded_length, 2),
      GOVERNS_TEXT[r.unbonded_governs] ?? r.unbonded_governs,
      dec(r.margin, 2),
      dec(r.bond_required, 2),
      dec(r.bond_length, 2),
      dec(r.anchor_length, 2),
      dec(r.cover, 2),
      r.strands === null ? DASH : dec(r.strands, 0),
      r.feasible ? 'Factible' : `No factible: ${r.reasons.map(reasonText).join('; ')}`,
    ]),
  );
  const bulb = table(
    'bulb',
    'Bulbo por estrato',
    ['Fila', 'Estrato', 'De z (m)', 'A z (m)', 'Largo (m)', 'Transferencia última (kN/m)', 'Adherencia'],
    [0, 2, 3, 4, 5],
    report.rows.flatMap((r, i) => r.bulb.segments.map((s) => [String(i + 1), `${s.index + 1} · ${s.stratum}`, dec(s.z0, 2), dec(s.z1, 2), dec(s.length, 2), dec(s.q_u, 1), s.bond_allowed ? 'Sí' : 'No'])),
  );
  const notes = report.rows.flatMap((r, i) => (r.bulb.weak_length > 0 ? [`Fila ${i + 1}: ${dec(r.bulb.weak_length, 2)} m de bulbo en estratos sin adherencia.`] : []));
  const alerts = report.rows.flatMap((r, i) => (r.feasible ? [] : [`La fila ${i + 1} no es factible: ${r.reasons.map(reasonText).join('; ')}.`]));
  return { id: 'rows', title: SECTION_TITLES.rows, tables: [main, bulb], alerts, notes };
}

// ── Viga y sección ───────────────────────────────────────────────────────────────────────────────────────────────

/** El aviso del levantamiento: la reacción más negativa y el apoyo donde está. `null` sin levantamiento. */
export function upliftText(report: AnchoredReport): string | null {
  const beam = report.wall.beam;
  if (!beam.uplift) return null;
  const min = Math.min(...beam.reactions);
  const at = beam.reactions.indexOf(min);
  const where = at < beam.reactions.length - 1 ? `la fila ${at + 1}` : 'el sello';
  return `Hay levantamiento en la viga continua: la reacción más negativa es ${dec(min, 1)} kN/m, en ${where}. Las cargas de diseño de los anclajes siguen siendo las tributarias.`;
}

function sectionRows(section: SectionReport): string[][] {
  if ('profile' in section) {
    const p = section.profile;
    return [
      ['Momento de diseño por perfil', dec(section.m_design_profile, 1), 'kN·m'],
      ['Módulo resistente requerido', dec(section.section_modulus_required, 1), 'cm³'],
      ...(p === null
        ? [['Perfil elegido', 'Ningún perfil del catálogo alcanza', '']]
        : [
            ['Perfil elegido', p.id, ''],
            ['Módulo resistente del perfil', dec(p.section_modulus, 1), 'cm³'],
            ['Peralte del perfil', dec(p.depth, 1), 'mm'],
            ['Ancho del ala del perfil', dec(p.flange_width, 1), 'mm'],
          ]),
    ];
  }
  if ('m_design' in section) return [['Momento de diseño', dec(section.m_design, 1), 'kN·m/m'], ['Cortante máximo', dec(section.shear_max, 1), 'kN/m']];
  return [['Módulo resistente requerido', dec(section.section_modulus_required, 1), 'cm³/m']];
}

function beam(report: AnchoredReport): SectionModel {
  const { beam: b, moments: m } = report.wall;
  const supports = report.loads.supports;
  const reactions = table(
    'beam-supports',
    'Reacciones de la viga continua',
    ['Apoyo', 'z (m)', 'Reacción (kN/m)', 'Momento en el apoyo (kN·m/m)'],
    [1, 2, 3],
    supports.map((z, i) => [i < supports.length - 1 ? `Fila ${i + 1}` : 'Sello', dec(z, 2), dec(b.reactions[i], 1), dec(b.m_support[i], 1)]),
  );
  const moments = valueTable('beam-moments', 'Momentos y cortante', [
    ['Momento máximo de la viga', dec(b.m_max, 1), 'kN·m/m'],
    ['Profundidad del momento máximo', dec(b.z_m_max, 2), 'm'],
    ['Momento del voladizo', dec(m.m1_cantilever, 1), 'kN·m/m'],
    ['Envolvente pl²/10', dec(m.pl2_10_envelope, 1), 'kN·m/m'],
    ['Momento máximo con rótula (contraste)', dec(m.m_max_hinge, 1), 'kN·m/m'],
    ['Profundidad del momento con rótula', dec(m.z_m_max_hinge, 2), 'm'],
    ['Momento de diseño', dec(report.wall.m_design, 1), 'kN·m/m'],
    ...(report.wall.m_design_profile === null ? [] : [['Momento de diseño por perfil', dec(report.wall.m_design_profile, 1), 'kN·m']]),
    ['Suma de reacciones', dec(b.sum_reactions, 1), 'kN/m'],
    ['Cortante máximo', dec(report.wall.shear_max, 1), 'kN/m'],
  ]);
  const tables = [reactions, moments];
  if (report.wall.section !== null) tables.push(valueTable('section', 'Sección', sectionRows(report.wall.section)));
  const uplift = upliftText(report);
  return { id: 'beam', title: SECTION_TITLES.beam, tables, alerts: uplift === null ? [] : [uplift], notes: [] };
}

// ── Fondo ────────────────────────────────────────────────────────────────────────────────────────────────────────

const METHOD_TEXT: Readonly<Record<string, string>> = { das_chang: 'Das y Chang', terzaghi: 'Terzaghi', bjerrum_eide: 'Bjerrum y Eide' };

type Term = [key: keyof BasalReport['terms'], label: string, unit: string, decimals: number];
const TERMS: Readonly<Record<string, readonly Term[]>> = {
  das_chang: [
    ['b_prime', 'B′', 'm', 2],
    ['b_double_prime', 'B″', 'm', 2],
    ['shape_factor', 'Factor de forma', '', 2],
    ['bearing', 'Término de capacidad', 'kPa', 1],
    ['shear', 'Término de corte (S/B′)', 'kPa', 1],
    ['numerator', 'Numerador', 'kPa', 1],
    ['denominator', 'Denominador', 'kPa', 1],
  ],
  terzaghi: [
    ['block_width', 'Ancho del bloque', 'm', 2],
    ['weight', 'Peso del bloque', 'kN/m', 1],
    ['surcharge_load', 'Carga de la sobrecarga', 'kN/m', 1],
    ['shear_resistance', 'Resistencia al corte (S)', 'kN/m', 1],
    ['driving', 'Acción', 'kN/m', 1],
    ['resisting', 'Resistencia', 'kN/m', 1],
    ['nc', 'Nc', '', 2],
  ],
  bjerrum_eide: [
    ['resisting', 'Resistencia', 'kPa', 1],
    ['denominator', 'Denominador', 'kPa', 1],
    ['nc', 'Nc', '', 2],
  ],
};

function basalResult(b: BasalReport): string {
  if (b.fs === null) return 'Sin levantamiento neto: no hay FS';
  return b.ok ? 'Cumple el mínimo' : 'Por debajo del mínimo (aviso, no es un error del documento)';
}

function basal(b: BasalReport): SectionModel {
  const summary = valueTable('basal-summary', 'Estabilidad de fondo', [
    ['Método', METHOD_TEXT[b.method] ?? b.method, ''],
    ['Condición', b.condition === 'permanent' ? 'Permanente' : 'Temporal', ''],
    ['FS de fondo', dec(b.fs, 2), ''],
    ['FS mínimo', dec(b.fs_min, 1), ''],
    ['Resultado', basalResult(b), ''],
    ['Ns = σv/cu', dec(b.ns, 2), ''],
    ['Ns con la sobrecarga = (σv + q)/cu', dec(b.ns_with_surcharge, 2), ''],
    ['Tensión vertical σv', dec(b.sigma_v, 1), 'kPa'],
    ['Sobrecarga q', dec(b.surcharge, 1), 'kPa'],
    ['Resistencia no drenada media cu', dec(b.c_base, 1), 'kPa'],
    ['Resultante de corte S', dec(b.shear_resultant, 1), 'kN/m'],
    ['Profundidad del mecanismo', dec(b.mechanism_depth, 2), 'm'],
    ['Estrato firme (T = profundidad firme − H)', dec(b.firm.t, 2), b.firm.t === null ? '' : b.firm.governs ? 'm, limita el mecanismo' : 'm'],
  ]);
  const terms = (TERMS[b.method] ?? []).filter(([key]) => b.terms[key] !== undefined).map(([key, label, unit, decimals]) => [label, dec(b.terms[key], decimals), unit]);
  return { id: 'basal', title: SECTION_TITLES.basal, tables: terms.length === 0 ? [summary] : [summary, valueTable('basal-terms', `Términos del FS (${METHOD_TEXT[b.method] ?? b.method})`, terms)], alerts: [], notes: [] };
}

// ── Hipótesis ────────────────────────────────────────────────────────────────────────────────────────────────────

export const ASSUMPTION_KIND_TEXT: Readonly<Record<string, string>> = { given: 'Dato del documento', assumption: 'Hipótesis', method: 'Método', reference: 'Referencia' };

const ASSUMPTION_LABEL: Readonly<Record<string, string>> = {
  apparent_envelope: 'Envolvente aparente de presiones',
  surcharge_coefficient: 'K de la sobrecarga',
  water_pressure: 'Presión del agua',
  cohesion: 'Cohesión c′',
  bond_transfer: 'Transferencia del bulbo (kN/m)', // MB3-E12-1: el rótulo de la 0.1; el valor es el q_u, «por estrato» o la fila de la tabla 6
  basal_method: 'Método de fondo',
  basal_sigma_v: 'Tensión vertical σv del fondo',
  basal_c_u: 'Resistencia no drenada cu',
  basal_surcharge: 'Sobrecarga del fondo',
  basal_minimum_fs: 'FS mínimo de fondo',
};

const VALUE_TEXT: Readonly<Record<string, string>> = { ...METHOD_TEXT, ka: 'Ka (Rankine)', k0: 'K0 (reposo)' };

/** `bond_transfer_row_{i}` (MB3-E12-2): el rótulo de `bond_transfer` con la fila (la 1-based del identificador, como el informe la escribe). */
const BOND_ROW_ID = /^bond_transfer_row_(\d+)$/;

const assumptionLabel = (id: string): string => {
  const row = BOND_ROW_ID.exec(id);
  return ASSUMPTION_LABEL[id] ?? (row ? `${ASSUMPTION_LABEL.bond_transfer}, fila ${row[1]}` : humanId(id));
};

const humanId = (id: string): string => {
  const text = id.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function assumptions(report: AnchoredReport): SectionModel {
  const t = table(
    'assumptions',
    'Hipótesis',
    ['Hipótesis', 'Valor', 'Tipo', 'Fuente'],
    [],
    report.assumptions.map((a) => [assumptionLabel(a.id), typeof a.value === 'number' ? trimmed(a.value) : (VALUE_TEXT[a.value] ?? a.value), ASSUMPTION_KIND_TEXT[a.kind] ?? a.kind, a.source]),
  );
  return { id: 'assumptions', title: SECTION_TITLES.assumptions, tables: [t], alerts: [], notes: [] };
}

/** Las secciones de «Resultados» con tablas, en el orden del contrato (sin los avisos, que pinta el componente con sus enlaces). */
export function resultsModel(report: AnchoredReport, doc: AnchoredDocument | null): SectionModel[] {
  return [pressures(report, doc), loads(report), rows(report), beam(report), ...(report.basal ? [basal(report.basal)] : []), assumptions(report)];
}
