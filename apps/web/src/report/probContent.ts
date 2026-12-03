// Sección «Análisis probabilístico» del informe PDF (M2-WB, F9.8): la configuración (variables con su distribución, media, desviación
// nominal y efectiva, límites y fuente; correlaciones; método, N, semilla y modo), las tablas de resultados por método, las causas de las
// muestras fallidas, las notas y avisos y los dos gráficos principales (histograma y CDF del FS). Lógica pura sobre el informe del motor:
// sin ella el informe no cambia (`buildReportContent` solo la agrega si el informe trae `probabilistic`).

import type { MethodKind, ProbabilisticReport, ReliabilityMethodOut, SensitivityVar } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import { isImperialUnits } from '../editor/state/units';
import { cdfModel, histogramModel, type CdfModel, type HistogramModel } from '../prob/charts';
import { boundsText, cdfOneReading, count, fixed, fixedNonZero, limitsText, percent, pofCountText, sig } from '../prob/format';
import {
  CORRELATION_ACHIEVED_NOTE,
  DIST_LABEL,
  MODE_LABEL,
  RELIABILITY_LABEL,
  describeProbWarnings,
  failureText,
  seenByText,
  surfaceText,
  taylorFailureText,
  targetLabel,
  targetUnit,
} from '../prob/texts';
import { METHOD_LABELS } from '../ui/methodLabels';
import { convergedFos } from '../analysis/runner';
import type { MethodReport } from '../engine/types';
import type { ReportBlock, ReportSection } from './content';

/** Gráficos de un método para el PDF: el histograma y la CDF con los mismos modelos de datos de la pantalla (`prob/charts.ts`). */
export interface ProbChartsBlock {
  kind: 'prob_charts';
  /** Nombre del método, para los títulos de los gráficos. */
  method: string;
  histogram: HistogramModel | null;
  cdf: CdfModel | null;
  /** Texto de la pareja de gráficos para quien no ve el papel (el pie): qué muestran y la lectura en FS = 1. */
  caption: string;
}

const label = (m: MethodKind): string => METHOD_LABELS[m] ?? m;

/** Celda de la PoF por conteo: «5 de 2000: 0,25 %» o, con conteo 0, «0 de 1000: < 0,3 %» (nunca «0 %»). */
function pofCell(m: ReliabilityMethodOut): string {
  if (!m.pof) return 'No aplica (Taylor)';
  const n = count(m.n_valid);
  return m.pof.count === 0
    ? `0 de ${n}: < ${percent(m.pof.upper_bound ?? (m.n_valid > 0 ? 3 / m.n_valid : NaN))}`
    : `${count(m.pof.count)} de ${n}: ${percent(m.pof.value)}`;
}

/** Celda de las cotas de la PoF con fallidas (E19b.1): «entre 0,79 % y 1,5 %»; «—» sin fallidas. */
function boundsCell(m: ReliabilityMethodOut): string {
  return m.pof?.bounds ? boundsText(m.pof.bounds) : '—';
}

function resultTables(prob: ProbabilisticReport, results: readonly MethodReport[], taylor: boolean, unitOf: (id: string) => string): ReportBlock[] {
  const rel = prob.reliability;
  if (!rel) return [];
  const ok = rel.results.filter((m) => m.status === 'converged' && m.fos);
  const blocks: ReportBlock[] = [];
  // E19b.1: la columna de las cotas solo existe si algún método las trae (con fallidas); sin ellas la tabla es la de siempre.
  const withBounds = rel.results.some((m) => m.pof?.bounds);
  blocks.push({
    kind: 'table',
    title: 'Confiabilidad por método',
    header: ['Método', 'Válidas / fallidas', 'PoF por conteo (FS < 1)', ...(withBounds ? ['Cotas de la PoF con las fallidas'] : []), 'IC 95 % de Wilson', 'β lognormal', 'PoF (β lognormal)', 'β normal', 'PoF (β normal)'],
    rows: rel.results.map((m) => [
      label(m.method),
      `${count(m.n_valid)} / ${count(m.n_failed)}`,
      m.status === 'converged' ? pofCell(m) : '—',
      ...(withBounds ? [boundsCell(m)] : []),
      m.pof ? `${percent(m.pof.ci_low)} a ${percent(m.pof.ci_high)}` : '—',
      m.beta?.lognormal == null ? '—' : fixed(m.beta.lognormal, 3),
      percent(m.beta?.pof_lognormal),
      m.beta?.normal == null ? '—' : fixed(m.beta.normal, 3),
      percent(m.beta?.pof_normal),
    ]),
    keepWholeChars: 18,
  });
  if (ok.length > 0) {
    blocks.push({
      kind: 'table',
      title: taylor ? 'Factor de seguridad en los valores del modelo y su desviación (Taylor)' : 'Factor de seguridad: estadísticos de las muestras válidas',
      header: taylor ? ['Método', 'FS determinista', 'FS en los valores del modelo', 'σ'] : ['Método', 'FS determinista', 'μ', 'σ', 'Mínimo', 'P5', 'P50', 'P95', 'Máximo'],
      rows: ok.map((m) => {
        const det = convergedFos(results.find((r) => r.method === m.method));
        const f = m.fos!;
        return taylor
          ? [label(m.method), fixed(det, 3), fixed(f.at_model_values ?? m.taylor?.fos_at_model_values, 3), fixedNonZero(f.sd, 4)]
          : [label(m.method), fixed(det, 3), fixed(f.mean, 3), fixedNonZero(f.sd, 4), fixed(f.min, 3), fixed(f.p5, 3), fixed(f.p50, 3), fixed(f.p95, 3), fixed(f.max, 3)];
      }),
      keepWholeChars: 18,
    });
  }
  const failures = rel.results.flatMap((m) => m.failures.map((f) => [label(m.method), failureText(f), count(f.count)]));
  if (failures.length > 0) blocks.push({ kind: 'table', title: 'Muestras fallidas por causa', header: ['Método', 'Causa', 'Cantidad'], rows: failures, keepWholeChars: 18 });
  // E19d.4 / E19c.5: cuál de las 2n + 1 evaluaciones de Taylor falló y por qué.
  const failedEvals = rel.results.flatMap((m) => (m.failed_evaluations ?? []).map((f) => [label(m.method), taylorFailureText(f)]));
  if (failedEvals.length > 0) blocks.push({ kind: 'table', title: 'Evaluaciones de Taylor que fallaron', header: ['Método', 'Evaluación y causa'], rows: failedEvals, keepWholeChars: 18 });
  const seen = rel.results.flatMap((m) => (m.failures_seen_by ?? []).map((v) => [label(m.method), seenByText(m.n_failed, v, label(v.method))]));
  if (seen.length > 0) blocks.push({ kind: 'table', title: 'Las muestras fallidas vistas con los otros métodos', header: ['Método con fallidas', 'Lectura'], rows: seen, keepWholeChars: 18 });
  // E19c.2: las variables con otra media o desviación que las que usa Taylor, con la media y σ de la distribución que se muestrea.
  const notAtMean = taylor
    ? rel.results.flatMap((m) =>
        (m.taylor?.not_at_mean ?? []).map((n) => {
          const u = (x: number): string => `${sig(x, 5)}${unitOf(n.variable) ? ` ${unitOf(n.variable)}` : ''}`;
          return [n.variable, u(n.value), u(n.sd), u(n.effective_mean), u(n.effective_sd)];
        }),
      )
    : [];
  if (notAtMean.length > 0) blocks.push({ kind: 'table', title: 'Variables de Taylor con otra media o desviación', header: ['Variable', 'Valor del modelo', 'σ nominal', 'Media de la distribución', 'σ de la distribución'], rows: notAtMean, keepWholeChars: 18 });
  const taylorRows = taylor ? rel.results.flatMap((m) => (m.taylor?.terms ?? []).map((t) => [label(m.method), t.variable, fixed(t.fos_plus, 4), fixed(t.fos_minus, 4), fixedNonZero(t.half_delta, 4)])) : [];
  if (taylorRows.length > 0) blocks.push({ kind: 'table', title: 'Términos de Taylor (FOSM)', header: ['Método', 'Variable', 'FS (valor + σ)', 'FS (valor − σ)', 'ΔF/2'], rows: taylorRows, keepWholeChars: 18 });
  return blocks;
}

function notesBlock(prob: ProbabilisticReport): ReportBlock | null {
  const items = [
    ...describeProbWarnings(prob.warnings).map((w) => ({ severity: w.severity, label: 'General', text: w.text })),
    ...(prob.reliability?.results ?? []).flatMap((m) =>
      describeProbWarnings(m.message ? [m.message, ...m.warnings] : m.warnings, { bounds: m.pof?.bounds, notAtMean: m.taylor?.not_at_mean, beta: m.beta }).map((w) => ({ severity: w.severity, label: label(m.method), text: w.text })),
    ),
  ];
  return items.length > 0 ? { kind: 'list', items } : null;
}

/** El tornado con el rango evaluado de cada variable (E19d.7): su valor bajo y alto con la unidad del campo, para que el PDF se lea sin el JSON ni el CSV. */
function tornadoRows(variables: readonly SensitivityVar[], unitOf: (id: string) => string): string[][] {
  return variables.map((v) => {
    const unit = unitOf(v.variable);
    const lo = v.values[0];
    const hi = v.values[v.values.length - 1];
    const range = lo === undefined || hi === undefined ? '—' : `${sig(lo, 5)} a ${sig(hi, 5)}${unit ? ` ${unit}` : ''}`;
    return [v.variable, range, fixed(v.fos_at_low, 3), fixed(v.fos_at_high, 3), fixed(v.swing, 3)];
  });
}

/**
 * Nota de método al final de la sección (E19d.7): sobre qué superficie se calcula, el riesgo de la superficie fija y el alcance de Φ(−β). Sin
 * confiabilidad (solo sensibilidad) no hay PoF ni Φ(−β): la nota dice solo de qué superficie es el barrido.
 */
export function methodNote(rel: ProbabilisticReport['reliability']): string {
  if (!rel) return 'El barrido de sensibilidad se evalúa sobre la superficie fija del análisis determinista.';
  const surface = rel.mode === 'search_per_sample' ? 'buscada en cada muestra' : 'fija';
  return (
    `La PoF se calcula sobre la superficie ${surface}. Con superficie fija, si el mecanismo crítico cambia con las variables la PoF puede estar subestimada (véase limitaciones.md). ` +
    'Φ(−β) supone FS normal o lognormal y puede diferir de la PoF por conteo.'
  );
}

function chartsCaption(m: ReliabilityMethodOut, cdf: CdfModel | null): string {
  // E19d.2: con conteo 0 el pie no dice «0 %»: dice que ninguna muestra tuvo FS < 1 y la cota 3/N.
  if (cdf?.zero) return `${cdfOneReading(cdf.atOne, cdf.zero)}.`;
  const pof = m.pof ? pofCountText(m.pof, m.n_valid) : '';
  const atOne = cdf ? ` ${cdfOneReading(cdf.atOne, null)}${cdf.source === 'histogram' ? ' (acumulada en los bordes de las 30 clases)' : ''}.` : '';
  return `${pof}${pof ? '.' : ''}${atOne}`.trim();
}

/** La sección del informe, o `null` si el informe del motor no trae `probabilistic`. */
export function probabilisticSection(prob: ProbabilisticReport, model: ModelDoc, results: readonly MethodReport[]): ReportSection {
  const length = isImperialUnits(model.units) ? 'ft' : 'm';
  const unitOf = (id: string): string => {
    const v = prob.variables.find((x) => x.id === id);
    return v ? targetUnit(v.target, length) : '';
  };
  const names = new Map(model.materials.map((m) => [m.id, m.name]));
  const sources = new Map((model.analysis.probabilistic?.variables ?? []).map((v) => [v.id, v.source?.trim() ?? '']));
  const rel = prob.reliability;
  const taylor = rel?.method === 'taylor';
  const kv: [string, string][] = [];
  if (rel) {
    kv.push(['Método de confiabilidad', RELIABILITY_LABEL[rel.method]]);
    if (rel.mode) kv.push(['Modo de análisis', MODE_LABEL[rel.mode]]);
    if (rel.samples !== undefined) kv.push(['Muestras (N)', count(rel.samples)]);
    if (rel.seed !== undefined) kv.push(['Semilla', String(rel.seed)]);
    if (model.analysis.probabilistic?.reliability?.store_samples) kv.push(['Muestras guardadas', 'Sí (en el CSV de muestras)']);
  } else {
    kv.push(['Método de confiabilidad', 'No se pidió (solo sensibilidad)']);
  }
  if (prob.sensitivity) kv.push(['Sensibilidad', `${prob.sensitivity.points} puntos por variable, ±${sig(prob.sensitivity.span_sd, 3)} desviaciones`]);

  const blocks: ReportBlock[] = [{ kind: 'kv', rows: kv }];
  blocks.push({
    kind: 'table',
    title: 'Variables aleatorias',
    header: ['Variable', 'Campo', 'Distribución', 'Valor del modelo', 'Desv. nominal', 'Media de la distribución', 'Desv. de la distribución', 'Límites', 'Fuente'],
    rows: prob.variables.map((v) => {
      const unit = targetUnit(v.target, length);
      const u = (n: number): string => `${sig(n, 5)}${unit ? ` ${unit}` : ''}`;
      return [v.id, targetLabel(v.target, (id) => names.get(id)), DIST_LABEL[v.dist], u(v.value), u(v.sd), u(v.effective_mean), u(v.effective_sd), limitsText(v.lower, v.upper, v.truncated), sources.get(v.id) || 'sin fuente'];
    }),
    keepWholeChars: 18,
  });
  const pairs = prob.correlation
    .flatMap((row, i) => row.map((rho, j) => ({ i, j, rho })))
    .filter((c) => c.i < c.j && c.rho !== 0)
    .map((c) => [prob.variables[c.i]?.id ?? '', prob.variables[c.j]?.id ?? '', fixed(c.rho, 3)]);
  if (pairs.length > 0) blocks.push({ kind: 'table', title: 'Correlaciones (puntajes normales, cópula gaussiana)', header: ['Variable A', 'Variable B', 'ρ'], rows: pairs, keepWholeChars: 18 });

  const achieved = rel?.correlation_achieved;
  if (achieved && pairs.length > 0) {
    const idx = prob.correlation.flatMap((row, i) => row.map((rho, j) => ({ i, j, rho }))).filter((c) => c.i < c.j && c.rho !== 0);
    blocks.push({
      kind: 'table',
      title: 'Correlación lograda por las muestras',
      header: ['Par', 'ρ declarado (puntajes normales)', 'Pearson logrado', 'Spearman logrado'],
      rows: idx.map((c) => [`${prob.variables[c.i]?.id} ~ ${prob.variables[c.j]?.id}`, fixed(c.rho, 3), fixed(achieved.pearson[c.i]?.[c.j], 3), fixed(achieved.spearman[c.i]?.[c.j], 3)]),
      keepWholeChars: 18,
    });
    blocks.push({ kind: 'paragraph', text: CORRELATION_ACHIEVED_NOTE });
  }

  blocks.push(...resultTables(prob, results, taylor, unitOf));
  const notes = notesBlock(prob);
  if (notes) blocks.push(notes);

  for (const m of rel?.results ?? []) {
    if (m.status !== 'converged') continue;
    const cdf = cdfModel(m);
    const histogram = m.histogram ? histogramModel(m.histogram) : null;
    if (!histogram && !cdf) continue;
    blocks.push({ kind: 'prob_charts', method: label(m.method), histogram, cdf, caption: chartsCaption(m, cdf) });
  }
  for (const s of prob.sensitivity?.results ?? []) {
    blocks.push({
      kind: 'table',
      title: `Sensibilidad (tornado): ${label(s.method)}, ${surfaceText(s.surface, length)}`,
      header: ['Variable', 'Rango evaluado', 'FS en el extremo bajo', 'FS en el extremo alto', 'Oscilación'],
      rows: tornadoRows(s.variables, unitOf),
      keepWholeChars: 18,
    });
  }
  blocks.push({ kind: 'paragraph', text: methodNote(rel) });
  return { id: 'probabilistic', title: 'Análisis probabilístico', blocks };
}
