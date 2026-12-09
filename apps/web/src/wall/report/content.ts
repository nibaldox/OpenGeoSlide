// Contenido del informe PDF del muro (MB-E25.3). Puro: convierte el informe ya calculado y el documento en secciones con
// tablas, listas y figuras (como datos), usando las mismas filas y textos que las vistas de Resultados. Ningún número se
// recalcula aquí; los FS salen con tres decimales (`fsText`). Sin jsPDF: se prueba en Node.
//
// Los símbolos llevan «_» para el subíndice (`P_Ah`, `L_f,geom`): el escritor los compone como subíndice compuesto y no deja
// ningún guion bajo en el papel. El texto del usuario (título, identificador) y los identificadores internos del motor no
// pasan por ahí: `plain` los limpia antes.

import { cantileverFigureInput, pressureFigureInput, sectionFigureInput, seismicFigureInput, sheetPileFigureInput } from '../figureInputs';
import { fieldLabelOf, labelledPaths, subsectionOf, subsectionTitle } from '../fieldLabels';
import { fileSlug } from '../io';
import { NO_VALUE, type DesignRow, type ValueRow } from '../format';
import { getAt, type Doc } from '../form';
import { ROOT_KEYS } from '../identTokens';
import { formatDecimal } from '../figures/draw';
import { equationBody, methodName, splitCode } from '../methods';
import { capitalizeFirst, typographicMinus } from '../text';
import {
  anchorRowsOf,
  anchorScalarRows,
  assumptionRows,
  comparisonRows,
  comparisonText,
  diagramRows,
  equationRefs,
  gapText,
  loadRowsOf,
  optimumRows,
  pileRows,
  pressureRows,
  sensitivityRows,
  sortSweep,
  sweepRowsOf,
  table6Cite,
} from '../results';
import {
  assumptionRows02,
  caseEquations,
  caseForceCells,
  CASE_FORCE_COLUMNS,
  CASE_LABEL,
  caseRows,
  coefficientRows,
  equationRefs02,
  geometryRows,
  seismicCells,
  seismicColumns,
  seismicKvNote,
  seismicStaticRows,
  sheetDiagramRows,
  sheetEmbedmentRows,
  sheetLengthRows,
  sheetMomentRows,
  sheetPressureRows,
  sheetResidualRows,
  weightTableRows,
  weightTotals,
} from '../results02';
import { reportKind, WALL_KINDS, type WallAnyReport, type WallEarthThrustReport, type WallKind, type WallReport, type WallRetainingReport, type WallSeismicMethod, type WallSeismicTable, type WallSheetPileReport } from '../types';
import type { WallBlock, WallFigureSpec, WallReportContent, WallReportInput, WallSection } from './types';

/** MB3-E9 E-2: el PDF del muro continuo anclado queda fuera de alcance. Es el mismo texto que `AnchoredModule.pdfBlocked` (el `title` del botón; `module.test.ts` los compara). */
export const ANCHORED_PDF_UNAVAILABLE = 'El informe PDF del muro continuo anclado aún no está disponible';

/** Advertencia del informe del muro, con el texto aprobado (MB-E25.3). No se cambia una palabra. */
export const WALL_DISCLAIMER =
  'Este informe resume un cálculo de diseño preliminar de un muro de contención hecho con ogs-wall. No reemplaza el criterio de un profesional responsable ni las verificaciones que este programa no hace: estabilidad global, capacidad de soporte, asentamientos y diseño estructural de los elementos. Revise los datos de entrada y los resultados antes de usarlos.';

/** Nombre de cada tipo de muro en la portada. */
export const WALL_KIND_LABEL: Readonly<Record<WallKind, string>> = {
  soldier_pile_lagging: 'Muro berlinés anclado',
  cantilever_retaining: 'Muro en voladizo',
  earth_thrust: 'Empuje sísmico sobre un muro',
  cantilever_sheet_pile: 'Tablestaca en voladizo',
  anchored_wall: 'Muro continuo anclado',
};

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «30 de noviembre de 2026». Una fecha ilegible sale tal cual. */
export function formatDateEs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`;
}

/** Texto del usuario o identificador del motor sin «_»: el guion bajo del papel solo existe como subíndice. */
export function plain(text: string): string {
  return text.replace(/_/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

/** Aviso del motor como lo muestra la aplicación: sin los códigos del contrato y con la primera letra en mayúscula. */
export function warningText(message: string): string {
  return capitalizeFirst(splitCode(message).text);
}

const num = (value: number): string => String(Number(value.toFixed(4))).replace('.', ',');

// ── Datos del modelo ────────────────────────────────────────────────────────────────────────────────────────

const UNIT_RULES: readonly (readonly [RegExp, string])[] = [
  [/_ratio$/, ''],
  [/factor_of_safety$/, ''],
  [/seismic\.kh/, ''],
  [/inclination/, '°'],
  [/friction_angle$|wall_friction$|base_friction$/, '°'],
  [/unit_weight(_sat)?$/, 'kN/m³'],
  [/cohesion$|base_adhesion$|surcharge$/, 'kPa'],
  [/strand_smts$/, 'kN'],
  [/ultimate_transfer$/, 'kN/m'],
  [/steel_yield$/, 'MPa'],
  [/(height|diameter|length|thickness|toe|heel|depth|width|offset|spacing|front_cover|clearance|min_cover|length_step|increase)/, 'm'],
];

function unitOf(path: string): string {
  for (const [re, unit] of UNIT_RULES) if (re.test(path)) return unit;
  return '';
}

const THEORY: Record<string, string> = { rankine: 'Rankine', coulomb: 'Coulomb' };
const SEISMIC_METHOD: Record<string, string> = { mononobe_okabe: 'Mononobe-Okabe', seed_whitman: 'Seed y Whitman' };

/** Valor de un campo del documento en español, con su unidad. `null` si no hay nada que mostrar. */
function docValueText(path: string, value: unknown): string | null {
  if (typeof value === 'number') {
    const unit = unitOf(path);
    return unit === '' ? num(value) : `${num(value)} ${unit}`;
  }
  if (typeof value === 'string') return plain(value);
  if (path === 'anchors.bond.ultimate_transfer' && typeof value === 'object' && value !== null) {
    const t = value as { soil?: string; density?: string };
    return t.soil && t.density ? `tabla 6 de FHWA: ${plain(table6Cite(t.soil, t.density))}` : null;
  }
  if (Array.isArray(value)) {
    const items = value.map((v) => (typeof v === 'number' ? num(v) : THEORY[String(v)] ?? SEISMIC_METHOD[String(v)] ?? plain(String(v))));
    return items.join(path === 'seismic.kh' ? '; ' : ', ');
  }
  return null;
}

/** Datos extra que el formulario rotula pero que no son obligatorios, por tipo: ruta, rótulo. */
const EXTRA_FIELDS: Readonly<Record<WallKind, readonly (readonly [string, string])[]>> = {
  soldier_pile_lagging: [['ground.surcharge', 'Sobrecarga q_s']],
  cantilever_retaining: [
    ['ground.surcharge', 'Sobrecarga q'],
    ['interface.base_adhesion', 'Adhesión en la base c_a'],
    ['seismic.kv', 'Coeficiente vertical k_v (positivo hacia arriba)'],
    ['seismic.methods', 'Métodos sísmicos'],
  ],
  earth_thrust: [
    ['seismic.kv', 'Coeficiente vertical k_v (positivo hacia arriba)'],
    ['seismic.methods', 'Métodos sísmicos'],
  ],
  cantilever_sheet_pile: [
    ['design.passive_factor_of_safety', 'Factor de seguridad del pasivo FS_p'],
    ['design.embedment_increase', 'Incremento de la ficha'],
  ],
  anchored_wall: [],
};

/** «Datos del modelo»: los campos del formulario del tipo, agrupados por subsección, con unidades. */
function modelBlocks(kind: WallKind, doc: Doc): WallBlock[] {
  const groups = new Map<string, [string, string][]>();
  const add = (group: string, label: string, text: string): void => {
    const rows = groups.get(group) ?? [];
    rows.push([label, text]);
    groups.set(group, rows);
  };
  for (const path of labelledPaths(kind)) {
    if (path.startsWith('meta.')) continue;
    const text = docValueText(path, getAt(doc, path));
    if (text === null) continue;
    const sub = subsectionOf(kind, path);
    add(sub === null ? '' : subsectionTitle(kind, sub), fieldLabelOf(kind, path), text);
  }
  const kh = getAt(doc, 'seismic.kh');
  if (Array.isArray(kh)) add('', 'Valores de k_h', kh.map((v) => (typeof v === 'number' ? num(v) : String(v))).join('; '));
  for (const [path, label] of EXTRA_FIELDS[kind]) {
    const text = docValueText(path, getAt(doc, path));
    if (text !== null) add('', label, text);
  }
  const blocks: WallBlock[] = [];
  for (const [group, rows] of groups) {
    if (group !== '') blocks.push({ kind: 'paragraph', text: group, size: 10, bold: true });
    blocks.push({ kind: 'kv', rows });
  }
  return blocks;
}

// ── Tablas y ecuaciones ─────────────────────────────────────────────────────────────────────────────────────

function valueTable(rows: readonly ValueRow[], title?: string): WallBlock {
  return {
    kind: 'table',
    title,
    header: ['Símbolo', 'Magnitud', 'Unidad', 'Valor'],
    rows: rows.map((r) => [r.symbol, splitCode(r.label).text, r.unit === '' ? '—' : r.unit, r.value]),
    align: ['left', 'left', 'left', 'right'],
  };
}

function perRowTable(rows: readonly DesignRow[], title?: string): WallBlock {
  return {
    kind: 'table',
    title,
    header: ['Símbolo', 'Magnitud', 'Unidad', 'Fila 1', 'Fila 2'],
    rows: rows.map((r) => [r.symbol, splitCode(r.label).text, r.unit === '' ? '—' : r.unit, r.values[0] ?? NO_VALUE, r.values[1] ?? NO_VALUE]),
    align: ['left', 'left', 'left', 'right', 'right'],
  };
}

/** Funciones del motor con guion bajo en su nombre (`ceil_step`): en el papel van con palabras, no como subíndice. */
const FUNCTION_NAMES: readonly (readonly [RegExp, string])[] = [
  [/ceil_step/g, 'redondeo al paso'],
  [/ceil_count/g, 'redondeo del recuento'],
];

function equations(refs: readonly { id: string; text: string }[]): WallBlock[] {
  const words = (text: string): string => FUNCTION_NAMES.reduce((t, [re, to]) => t.replace(re, to), text);
  const items = refs.filter((r) => r.text !== '').map((r) => words(`${methodName(r.id)}: ${equationBody(r.id, r.text)}`));
  return items.length === 0 ? [] : [{ kind: 'bullets', title: 'Ecuaciones de este bloque', items }];
}

const paragraph = (text: string, size?: number): WallBlock => ({ kind: 'paragraph', text, size });

// ── Figuras (datos) ─────────────────────────────────────────────────────────────────────────────────────────

const WEIGHT_NAME = { stem: 'vástago', base: 'losa', key: 'llave', soil_over_heel: 'suelo sobre el talón' } as const;
const WEIGHT_NUMBER = { stem: '1', base: '2', key: '3', soil_over_heel: '4' } as const;

function retainingFigure(report: WallRetainingReport, doc: Doc): WallFigureSpec | null {
  const caseId = report.stability.default_case;
  const input = cantileverFigureInput(report, doc, caseId);
  if (!input) return null;
  const f = input.forces;
  const g = report.stability.geometry;
  const forces: { label: string; value: number }[] = [
    { label: 'P_Ah', value: f.activeH },
    ...(f.activeV !== 0 ? [{ label: 'P_Av', value: f.activeV }] : []),
    ...(input.surcharge > 0 ? [{ label: 'P_qh', value: f.surchargeH }] : []),
    ...(input.surcharge > 0 && f.surchargeV !== 0 ? [{ label: 'P_qv', value: f.surchargeV }] : []),
    ...(g.passive_depth > 0 ? [{ label: 'P_Ph', value: f.passiveH }] : []),
    ...(g.passive_depth > 0 && f.passiveV !== 0 ? [{ label: 'P_Pv', value: f.passiveV }] : []),
    { label: 'N', value: f.normal },
  ];
  const legend = [
    `Fuerzas del caso, kN/m: ${forces.map((it) => `${it.label} ${it.label === 'N' && it.value <= 0 ? 'sin contacto' : formatDecimal(it.value, 1)}`).join(' · ')}`,
    ...report.stability.weights.map((w) => {
      return `W${WEIGHT_NUMBER[w.part]} ${WEIGHT_NAME[w.part]} = ${formatDecimal(w.weight, 2)} kN/m, brazo ${formatDecimal(w.arm, 2)} m`;
    }),
    `Dimensiones: B = ${formatDecimal(g.b, 2)} m, H = ${formatDecimal(g.h, 2)} m${input.frontCover > 0 ? `, recubrimiento ${formatDecimal(input.frontCover, 2)} m` : ''}, D_p = ${formatDecimal(g.passive_depth, 2)} m`,
    ...(g.passive_depth > 0 ? ['Pasivo en el frente, a D_p desde la superficie'] : []),
  ];
  return { type: 'retaining', input, caseName: CASE_LABEL[caseId], legend };
}

function berlinFigure(report: WallReport, doc: Doc): WallFigureSpec | null {
  const section = sectionFigureInput(report, doc);
  const pressure = pressureFigureInput(report, doc);
  if (!section || !pressure) return null;
  const legend = [
    'Muro (pilas), de 0 a H + D',
    `Plano crítico, α = ${formatDecimal(section.criticalAngle, 1)}°`,
    `Paralela al plano a χ = ${formatDecimal(section.margin, 2)} m`,
    'Tramo libre L_f (desde la cara del muro) y bulbo L_b (anclaje activo)',
    'Cruce del anclaje con el plano crítico',
    'T_H1 + T_H2 + R = área del diagrama aparente de presiones',
  ];
  return { type: 'berlin', section, pressure, legend };
}

function sheetFigure(report: WallSheetPileReport, doc: Doc): WallFigureSpec | null {
  const input = sheetPileFigureInput(report, doc);
  if (!input) return null;
  const legend = [
    'Tablestaca, de 0 a la punta (H + D)',
    'Presión neta, kPa (positiva hacia la excavación)',
    ...(input.waterDepth !== null ? [`Nivel del agua a ambos lados, L_1 = ${formatDecimal(input.waterDepth, 2)} m`] : []),
    `Profundidad del momento máximo, z = ${formatDecimal(input.maxMomentDepth, 2)} m`,
  ];
  return { type: 'sheetPile', input: { ...input, diagram: input.diagram }, legend };
}

function seismicFigure(table: WallSeismicTable): WallFigureSpec {
  const input = seismicFigureInput(table);
  const hasNoSolution = table.rows.some((r) => r.status === 'no_solution');
  const legend = [
    'Mononobe-Okabe, magnitud (trazo continuo azul)',
    'Mononobe-Okabe, componente horizontal (trazo discontinuo azul)',
    'Seed y Whitman (trazo verde): ΔP_AE = ¾·k_h·½γH²',
    'Límite k_h,lím = tan φ′·(1 − k_v) (trazo rojo discontinuo)',
    ...(hasNoSolution ? ['Fila sin solución (Mononobe-Okabe): marca roja en el eje, sin puntos'] : []),
  ];
  return { type: 'seismic', input, legend };
}

// ── Barrido sísmico ─────────────────────────────────────────────────────────────────────────────────────────

function seismicEquationIds(methods: readonly WallSeismicMethod[]): string[] {
  return [...(methods.includes('mononobe_okabe') ? ['EM-4'] : []), 'EM-5', ...(methods.includes('seed_whitman') ? ['EM-6'] : [])];
}

function seismicBlocks(table: WallSeismicTable): WallBlock[] {
  const columns = seismicColumns(table.methods);
  const note = seismicKvNote(table.kv);
  return [
    ...equations(equationRefs02(seismicEquationIds(table.methods))),
    valueTable(seismicStaticRows(table), 'Magnitudes del barrido que no son por fila'),
    {
      kind: 'table',
      title: 'Barrido sísmico por k_h',
      header: columns.map((c) => (c.key === 'status' ? 'Solución' : c.label)),
      rows: table.rows.map((row) => seismicCells(row, columns).map((cell, j) => (columns[j]?.key === 'status' ? (cell === 'con solución' ? 'sí' : 'no') : cell))),
      align: columns.map((c) => (c.key === 'status' ? 'left' : 'right')),
    },
    paragraph('El barrido sísmico informa empujes (ΔP_AE) y momentos, no un factor de seguridad sísmico.', 9),
    ...(note ? [paragraph(note, 9)] : []),
    { kind: 'figure', figure: seismicFigure(table) },
  ];
}

// ── Secciones por tipo ──────────────────────────────────────────────────────────────────────────────────────

const section = (id: string, title: string, blocks: WallBlock[]): WallSection => ({ id, title, blocks });

function retainingSections(report: WallRetainingReport, doc: Doc): WallSection[] {
  const s = report.stability;
  const coulomb = s.cases.some((c) => c.id !== 'rankine');
  const fig = retainingFigure(report, doc);
  const rows = caseRows(s.cases, s.default_case);
  const mark = (value: string, min: boolean): string => (min ? `${value} (mín.)` : value);
  const out: WallSection[] = [];
  if (fig) out.push(section('figure', 'Sección analizada', [{ kind: 'figure', figure: fig }]));
  out.push(
    section('geometry', 'Geometría y pesos', [
      ...equations(equationRefs02(['MV-1'])),
      valueTable(geometryRows(s), 'Geometría del muro'),
      {
        kind: 'table',
        title: 'Pesos y momentos por metro de muro',
        header: ['Parte', 'Peso W (kN/m)', 'Brazo x (m)', 'Momento M_W (kN·m/m)'],
        rows: weightTableRows(s).map((r) => [r.part, r.weight, r.arm, r.moment]),
        align: ['left', 'right', 'right', 'right'],
      },
      valueTable(weightTotals(s), 'Totales'),
    ]),
    section('coefficients', 'Coeficientes de empuje y roce', [...equations(equationRefs02(coulomb ? ['EM-1', 'EM-2', 'EM-3'] : ['EM-1'])), valueTable(coefficientRows(s.coefficients))]),
    section('cases', 'Casos de equilibrio y FS', [
      ...equations(equationRefs02(caseEquations(s.cases))),
      {
        kind: 'table',
        title: 'Casos del informe, con sus FS',
        header: ['Caso', 'FS al deslizamiento', 'FS al deslizamiento sin pasivo', 'FS al volcamiento'],
        rows: rows.map((r) => [
          `${r.label}${r.isDefault ? ' (por omisión)' : ''}`,
          mark(r.sliding, r.minSliding),
          mark(r.slidingWithoutPassive, r.minSlidingWithout),
          mark(r.overturning, r.minOverturning),
        ]),
        align: ['left', 'right', 'right', 'right'],
      },
      paragraph('Cada columna de FS marca con «(mín.)» el caso de menor valor. Los factores de seguridad llevan tres decimales.', 9),
    ]),
    section('forces', 'Fuerzas por caso', [
      {
        kind: 'table',
        title: 'Fuerzas y momentos de cada caso (kN/m; momentos en kN·m/m)',
        header: ['Caso', ...CASE_FORCE_COLUMNS.map((c) => `${c.symbol} (${c.unit})`)],
        rows: s.cases.map((c) => [CASE_LABEL[c.id], ...caseForceCells(c)]),
        align: ['left', ...CASE_FORCE_COLUMNS.map((): 'right' => 'right')],
      },
    ]),
  );
  if (report.seismic) out.push(section('seismic', 'Sismo: barrido de k_h', seismicBlocks(report.seismic)));
  return out;
}

function berlinSections(report: WallReport, doc: Doc): WallSection[] {
  const fig = berlinFigure(report, doc);
  const opt = report.optimization;
  const out: WallSection[] = [];
  if (fig) out.push(section('figure', 'Sección analizada', [{ kind: 'figure', figure: fig }]));
  const design = report.design;
  const diagram = diagramRows(report);
  out.push(
    section('pressures', 'Presiones y cargas', [
      ...equations(equationRefs([...report.pressure.equations, ...report.loads.equations])),
      valueTable(pressureRows(report), 'Presiones aparentes'),
      valueTable(loadRowsOf(report), 'Cargas por metro de muro'),
      {
        kind: 'table',
        title: 'Diagrama aparente: vértices',
        header: ['Vértice', 'z (m)', 'p (kPa)'],
        rows: diagram.map((r) => [r.name, r.z, r.p]),
        align: ['left', 'right', 'right'],
      },
    ]),
    section('anchors', 'Anclajes por fila', [
      ...equations(equationRefs(design.equations.filter((id) => ['MB-9', 'MB-10', 'MB-11', 'MB-12', 'MB-13', 'MB-14', 'MB-15', 'MB-16'].includes(id)))),
      perRowTable(anchorRowsOf(report, doc), 'Anclajes por fila'),
      valueTable(anchorScalarRows(report), 'Magnitudes de los anclajes que no son por fila'),
    ]),
    section('piles', 'Pilas y empotramiento', [
      ...equations(equationRefs(design.equations.filter((id) => ['MB-17', 'MB-18', 'MB-19', 'MB-20', 'MB-21', 'MB-22'].includes(id)))),
      valueTable(pileRows(report, getAt(doc, 'pile.embedment.active_pressure') !== false), 'Momento, módulo de sección, perfil y empotramiento'),
    ]),
  );
  out.push(section('alternatives', 'Alternativas del barrido', alternativeBlocks(report, doc, opt)));
  return out;
}

const TOP_ALTERNATIVES = 10;

function alternativeBlocks(report: WallReport, doc: Doc, opt: WallReport['optimization']): WallBlock[] {
  if (!opt) return [paragraph('El documento no define un barrido de separación e inclinación: no hay alternativas que comparar.')];
  const rows = sweepRowsOf(opt);
  const total = opt.alternatives.length;
  // El `ranking` del motor trae solo las primeras; las 10 mejores se ordenan aquí por el mismo objetivo (menor primero, empates en el orden del barrido).
  const top = sortSweep(rows, 'objective', 'asc')
    .filter((r) => r.feasible)
    .slice(0, TOP_ALTERNATIVES);
  const bestRows = top.map((r, i) => {
    const t = r.texts;
    return [String(i + 1), t.spacing, t.inclination, t.piles, t.dl1, t.dl2, t.lb1, t.lb2, t.profile, t.objective];
  });
  const length = getAt(doc, 'wall.length');
  const blocks: WallBlock[] = [
    paragraph(`El barrido evaluó ${total} alternativas y ${opt.feasible} son viables. Se muestran las ${Math.min(TOP_ALTERNATIVES, top.length)} mejores por el objetivo de perforación; la tabla completa de las ${total} alternativas está en «Alternativas (CSV)».`),
  ];
  if (bestRows.length > 0) {
    blocks.push({
      kind: 'table',
      title: `Las ${bestRows.length} mejores alternativas viables`,
      header: ['Pos.', 's (m)', 'θ (°)', 'N pilas', 'DL_1 (kN)', 'DL_2 (kN)', 'L_b1 (m)', 'L_b2 (m)', 'Perfil', 'Objetivo (m)'],
      rows: bestRows,
      align: ['right', 'right', 'right', 'right', 'right', 'right', 'right', 'right', 'left', 'right'],
    });
  }
  blocks.push(valueTable(optimumRows(opt), 'Alternativa óptima del barrido'));
  blocks.push(paragraph(`Brecha entre la primera y la segunda alternativa: ${gapText(opt)}.`, 9));
  blocks.push({
    kind: 'table',
    title: 'Alternativa elegida (la del documento) frente al óptimo, por cada 100 m de muro',
    header: ['Símbolo', 'Magnitud', 'Unidad', 'Documento', 'Óptimo', 'Óptimo − documento'],
    rows: comparisonRows(report, typeof length === 'number' ? length : undefined).map((r) => [r.symbol, splitCode(r.label).text, r.unit === '' ? '—' : r.unit, r.design, r.optimum, r.difference]),
    align: ['left', 'left', 'left', 'right', 'right', 'right'],
  });
  blocks.push(paragraph(`Comparación: ${comparisonText(opt)}.`, 9));
  blocks.push(valueTable(sensitivityRows(opt), 'Sensibilidad al redondeo del bulbo'));
  return blocks;
}

function sheetSections(report: WallSheetPileReport, doc: Doc): WallSection[] {
  const b = report.sheet_pile;
  const fig = sheetFigure(report, doc);
  const out: WallSection[] = [];
  if (fig) out.push(section('figure', 'Sección analizada', [{ kind: 'figure', figure: fig }]));
  out.push(
    section('pressures', 'Presiones', [...equations(equationRefs02(['TV-1', 'TV-2'])), valueTable(sheetPressureRows(b), 'Coeficientes y presiones efectivas')]),
    section('embedment', 'Empotramiento y largo', [
      ...equations(equationRefs02(['TV-3', 'TV-4', 'TV-5', 'TV-6'])),
      valueTable(sheetEmbedmentRows(b), 'Presión nula, empuje y cuártica'),
      valueTable(sheetLengthRows(b), 'Ficha y largo'),
    ]),
    section('moment', 'Momento máximo y residuos', [
      ...equations(equationRefs02(['TV-7', 'TV-8', 'TV-9'])),
      valueTable(sheetMomentRows(b), 'Momento máximo'),
      valueTable(sheetResidualRows(b), 'Residuos de la presión neta (deben ser ≈ 0)'),
    ]),
    section('net', 'Presión neta', [
      {
        kind: 'table',
        title: 'Presión neta, seis puntos',
        header: ['Punto', 'z (m)', 'p (kPa)'],
        rows: sheetDiagramRows(b).map((r) => [r.name, r.z, r.p]),
        align: ['left', 'right', 'right'],
      },
    ]),
  );
  return out;
}

function thrustSections(report: WallEarthThrustReport): WallSection[] {
  return [section('seismic', 'Barrido sísmico por k_h', seismicBlocks(report.seismic))];
}

// ── Cierre común ────────────────────────────────────────────────────────────────────────────────────────────

function warningsSection(report: WallAnyReport): WallSection {
  const items = report.warnings.map((w) => warningText(w.message));
  return section('warnings', 'Avisos', [
    items.length === 0 ? paragraph('El motor no emitió avisos para este cálculo.') : { kind: 'bullets', title: `Avisos del motor (${items.length})`, items },
  ]);
}

function assumptionsSection(kind: WallKind, report: WallAnyReport): WallSection {
  const rows = kind === 'soldier_pile_lagging' ? assumptionRows(report.assumptions) : assumptionRows02(report.assumptions);
  return section('assumptions', 'Hipótesis', [
    {
      kind: 'table',
      title: 'Hipótesis del cálculo, con su fuente',
      header: ['Hipótesis', 'Valor', 'Tipo', 'Fuente'],
      rows: rows.map((r) => [plainLabel(r.label), plainLabel(r.value), r.kind, cleanSource(r.source)]),
      keepWholeChars: 24,
    },
  ]);
}

/** Etiqueta o valor del motor sin identificadores con «_»: los conocidos ya vienen traducidos; el resto pierde el guion bajo. */
function plainLabel(text: string): string {
  return /_[\p{L}\p{N}]/u.test(text) && /[a-z]{2,}_[a-z]{2,}/.test(text) ? plain(text) : text;
}

const ROOTS = ROOT_KEYS.join('|');
const PATH_TOKEN = new RegExp(`\\b(?:${ROOTS})(?:\\.[a-z0-9_]+|\\[\\d*\\])+`, 'g');
const ROOT_ONLY = new RegExp(`\\(\\s*(?:${ROOTS})\\s*\\)`, 'g');

/** Fuente de una hipótesis sin las rutas de campo del documento (`interface.base_adhesion`): llevan «_» y no son para el lector. Si la ruta era el sujeto de la frase («ground.surcharge.coefficient: K_A de…») no deja un «:», «;» o «,» colgando: ni al principio ni al final, ni repetido, ni después de «(» (MB3-E17 E17-2). Los índices vacíos (`ground.strata[].x_y`) cuentan (MB3-E18-2). Tampoco queda un espacio después de «(» (MB3-E19-4). Las claves raíz son las de `ROOT_KEYS` (`identTokens.ts`). */
export function cleanSource(source: string): string {
  return source
    .replace(PATH_TOKEN, '')
    .replace(ROOT_ONLY, '')
    .replace(/\(\s*[;,]?\s*\)/g, '')
    .replace(/\(\s*[:;,]\s*/g, '(')
    .replace(/\(\s+/g, '(')
    .replace(/\s+([,;.)])/g, '$1')
    .replace(/([:;,])(?:\s*[:;,])+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s:;,]+|[\s:;,]+$/g, '');
}

function referencesSection(input: WallReportInput): WallSection {
  return section('references', 'Referencias', [
    input.source
      ? { kind: 'bullets', title: 'Fuente del ejemplo', items: [input.source] }
      : paragraph('El documento no es un ejemplo publicado: no tiene una referencia de origen. Las fuentes de cada hipótesis están en la sección «Hipótesis».'),
  ]);
}

function versionSection(input: WallReportInput): WallSection {
  const doc = input.doc;
  return section('engine', 'Versión y advertencia', [
    {
      kind: 'kv',
      rows: [
        ['Programa', 'OpenGeoSlide'],
        ['Motor de cálculo', plain(input.report.engine)],
        ['Formato del documento', `opengeoslide-wall ${typeof doc.version === 'string' ? doc.version : input.report.document_version}`],
        ['Versión del informe del motor', input.report.document_version],
        ['Fecha', formatDateEs(input.generatedAt)],
      ],
    },
    { kind: 'paragraph', text: WALL_DISCLAIMER },
  ]);
}

function metaOf(doc: Doc, key: 'id' | 'title'): string {
  const value = getAt(doc, `meta.${key}`);
  return typeof value === 'string' ? value : '';
}

/** `<meta.id>-informe.pdf` con el mismo nombre limpio que el informe JSON. */
export function wallReportPdfName(doc: Doc): string {
  return `${fileSlug(metaOf(doc, 'id'))}-informe.pdf`;
}

/** Un bloque con el signo menos tipográfico en cada texto (MB-E26.5). Las figuras solo cambian su leyenda: sus números van como datos. */
function withMinus(block: WallBlock): WallBlock {
  const t = typographicMinus;
  switch (block.kind) {
    case 'kv':
      return { ...block, rows: block.rows.map(([k, v]): [string, string] => [t(k), t(v)]) };
    case 'table':
      return { ...block, header: block.header.map(t), rows: block.rows.map((row) => row.map(t)), ...(block.title !== undefined ? { title: t(block.title) } : {}) };
    case 'paragraph':
      return { ...block, text: t(block.text) };
    case 'bullets':
      return { ...block, title: t(block.title), items: block.items.map(t) };
    case 'figure':
      return { ...block, figure: { ...block.figure, legend: block.figure.legend.map(t) } };
  }
}

/** El contenido del informe de cualquiera de los cuatro tipos. */
export function buildWallReportContent(input: WallReportInput): WallReportContent {
  const { doc, report } = input;
  // MB3-E9 E-2: el PDF de la 0.3 queda fuera de alcance; la página lo deshabilita con este mismo texto.
  if ((report as { wall_type?: unknown }).wall_type === 'anchored_wall') throw new Error(ANCHORED_PDF_UNAVAILABLE);
  const kind = reportKind(report);
  if (kind === null || !(WALL_KINDS as readonly string[]).includes(kind)) throw new Error('El informe no es de un muro conocido.');
  const title = plain(metaOf(doc, 'title')) || 'Informe sin título';
  const kindLabel = WALL_KIND_LABEL[kind];

  const specific: WallSection[] =
    kind === 'cantilever_retaining'
      ? retainingSections(report as WallRetainingReport, doc)
      : kind === 'soldier_pile_lagging'
        ? berlinSections(report as WallReport, doc)
        : kind === 'cantilever_sheet_pile'
          ? sheetSections(report as WallSheetPileReport, doc)
          : thrustSections(report as WallEarthThrustReport);

  const model = section('model', 'Datos del modelo', modelBlocks(kind, doc));
  // La figura va justo después de los datos; el barrido sísmico del empuje no tiene figura de muro (su gráfico va en su sección).
  const figure = specific.find((s) => s.id === 'figure');
  const rest = specific.filter((s) => s.id !== 'figure');
  const sections: WallSection[] = [
    model,
    ...(figure ? [figure] : []),
    ...rest,
    warningsSection(report),
    assumptionsSection(kind, report),
    referencesSection(input),
    versionSection(input),
  ];

  return {
    kind,
    title,
    kindLabel,
    fileName: wallReportPdfName(doc),
    cover: [
      ['Tipo de muro', kindLabel],
      ['Fecha', formatDateEs(input.generatedAt)],
      ['Motor de cálculo', plain(report.engine)],
      ['Identificador', plain(metaOf(doc, 'id')) || '—'],
    ],
    // Un negativo se escribe con el signo menos tipográfico (U+2212) en todo el informe: las tablas, las listas y las leyendas.
    sections: sections.map((sec) => ({ ...sec, title: typographicMinus(sec.title), blocks: sec.blocks.map(withMinus) })),
  };
}
