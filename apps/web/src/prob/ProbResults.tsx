// Resultados probabilísticos (M2-WB, F9.8): una tarjeta por método con la PoF por conteo, los índices β, el FS (μ, σ, percentiles), las
// muestras válidas y fallidas y las notas del motor; el histograma y la CDF del FS; y la sensibilidad con su tornado.
// Vive en la vista «Resultados» (`ResultsView`) bajo la tabla de métodos. Solo se monta si el informe trae `probabilistic`.

import type { ReactNode } from 'react';
import type { AnalysisReport, CorrelationAchieved, MethodKind, ProbVariableOut, ProbabilisticReport, ReliabilityMethodOut, SensitivityMethodOut, TaylorNotAtMean } from '../engine/types';
import { METHOD_LABELS } from '../ui/methodLabels';
import type { ModelDoc } from '../editor/types';
import { isImperialUnits } from '../editor/state/units';
import { convergedFos } from '../analysis/runner';
import { CdfFigure, HistogramFigure, SensitivityFigure, TornadoFigure } from './ProbCharts';
import { boundsText, count, fixed, fixedNonZero, limitsText, pofCountText, percent, raw, trimmedNonZero, wilsonText } from './format';
import {
  CORRELATION_ACHIEVED_NOTE,
  DIST_LABEL,
  WILSON_LHS_NOTE,
  MODE_LABEL,
  RELIABILITY_LABEL,
  describeProbWarnings,
  failureText,
  seenByText,
  surfaceText,
  taylorFailureText,
  targetLabel,
  targetUnit,
  type ProbWarningContext,
} from './texts';
import './prob.css';

function lengthOf(units: string | undefined | null): 'm' | 'ft' {
  return isImperialUnits(units) ? 'ft' : 'm';
}

function Notes({ codes, label, ctx }: { codes: readonly string[]; label: string; ctx?: ProbWarningContext }) {
  const items = describeProbWarnings(codes, ctx);
  const notes = items.filter((w) => w.severity === 'nota');
  const avisos = items.filter((w) => w.severity === 'aviso');
  return (
    <>
      {notes.length > 0 && (
        <ul className="notes" aria-label={`Notas: ${label}`} data-testid="prob-notes">
          {notes.map((w) => (
            <li key={w.code} data-code={w.code}>
              <span className="note-tag">Nota:</span> {w.text}
            </li>
          ))}
        </ul>
      )}
      {avisos.length > 0 && (
        <ul className="warnings" aria-label={`Avisos: ${label}`} data-testid="prob-warnings">
          {avisos.map((w) => (
            <li key={w.code} data-code={w.code}>
              <strong>Aviso:</strong> {w.text}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Fila de la lista de cifras: el valor visible (con coma) y el valor completo en `data-value` para quien lo lea con una herramienta. */
function Row({ label, testId, value, children, wide = false }: { label: string; testId: string; value?: number | null; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'pr-row pr-row-wide' : 'pr-row'}>
      <dt>{label}</dt>
      <dd data-testid={testId} data-value={value === undefined ? undefined : raw(value)}>
        {children}
      </dd>
    </div>
  );
}

function VariablesTable({
  variables,
  length,
  materialName,
  sources,
}: {
  variables: readonly ProbVariableOut[];
  length: 'm' | 'ft';
  materialName: (id: string) => string | undefined;
  /** `source` de cada variable (es entrada: la salida del motor no la repite). */
  sources: ReadonlyMap<string, string>;
}) {
  return (
    <div className="results pr-table-wrap" tabIndex={0} role="region" aria-label="Variables aleatorias del análisis">
      <table data-testid="prob-variables">
        <caption className="visually-hidden">Variables aleatorias: distribución, valor del modelo y desviación nominal, media y desviación de la distribución que se muestrea, truncamiento y fuente</caption>
        <thead>
          <tr>
            <th scope="col">Variable</th>
            <th scope="col">Campo</th>
            <th scope="col">Distribución</th>
            <th scope="col">Valor del modelo</th>
            <th scope="col">Desviación nominal</th>
            <th scope="col">Media de la distribución</th>
            <th scope="col">Desviación de la distribución</th>
            <th scope="col">Límites</th>
            <th scope="col">Fuente</th>
          </tr>
        </thead>
        <tbody>
          {variables.map((v) => {
            const unit = targetUnit(v.target, length);
            const u = unit ? ` ${unit}` : '';
            const limits = limitsText(v.lower, v.upper, v.truncated);
            return (
              <tr key={v.id} data-variable={v.id} data-truncated={v.truncated ? 'true' : 'false'}>
                <th scope="row">{v.id}</th>
                <td>{targetLabel(v.target, materialName)}</td>
                <td>{DIST_LABEL[v.dist]}</td>
                <td className="num">{`${fixed(v.value, 4)}${u}`}</td>
                <td className="num">{`${fixedNonZero(v.sd, 4)}${u}`}</td>
                <td className="num">{`${fixed(v.effective_mean, 4)}${u}`}</td>
                <td className="num">{`${fixedNonZero(v.effective_sd, 4)}${u}`}</td>
                <td className="num">{limits}</td>
                <td>{sources.get(v.id) ?? 'sin fuente'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Las muestras (o evaluaciones de Taylor) válidas y fallidas, con las causas, lo que dan los otros métodos en las fallidas y, en Taylor,
 * cuál de las 2n + 1 evaluaciones falló. Se muestran también sin estadísticos (E19d.4): con `prob_no_valid_samples` o
 * `taylor_evaluation_failed` son justo lo que el ingeniero necesita para diagnosticar.
 */
function CountRows({ method: m, label, taylorOnly }: { method: ReliabilityMethodOut; label: string; taylorOnly: boolean }) {
  return (
    <>
      <Row label={taylorOnly ? 'Evaluaciones válidas (2n + 1)' : 'Muestras válidas'} testId="n-valid" value={m.n_valid}>
        {count(m.n_valid)}
      </Row>
      <Row label={taylorOnly ? 'Evaluaciones fallidas' : 'Muestras fallidas'} testId="n-failed" value={m.n_failed}>
        {count(m.n_failed)}
        {m.failures_seen_by && m.failures_seen_by.length > 0 && (
          <ul className="pr-failures pr-seen" aria-label={`Qué dan los otros métodos en las muestras fallidas de ${label}`} data-testid="prob-seen-by">
            {m.failures_seen_by.map((s) => (
              <li key={s.method} data-method={s.method} data-converged={s.n_converged} data-below-one={s.n_below_one}>
                {seenByText(m.n_failed, s, METHOD_LABELS[s.method] ?? s.method)}
              </li>
            ))}
          </ul>
        )}
        {m.failures.length > 0 && (
          <ul className="pr-failures" aria-label={`Causas de las muestras fallidas: ${label}`} data-testid="prob-failures">
            {m.failures.map((f) => (
              <li key={`${f.status}:${f.reason}`} data-count={f.count}>
                {count(f.count)} · {failureText(f)}
              </li>
            ))}
          </ul>
        )}
        {m.failed_evaluations && m.failed_evaluations.length > 0 && (
          <ul className="pr-failures" aria-label={`Evaluaciones de Taylor que fallaron: ${label}`} data-testid="prob-failed-evaluations">
            {m.failed_evaluations.map((f, i) => (
              <li key={i} data-variable={f.variable ?? ''} data-direction={f.direction}>
                {taylorFailureText(f)}
              </li>
            ))}
          </ul>
        )}
      </Row>
    </>
  );
}

/** Las variables de Taylor cuya distribución muestreada tiene otra media o desviación (E19c.2): lo que acompaña al aviso `taylor_not_at_mean`. */
function NotAtMeanList({ items, unitOf, label }: { items: readonly TaylorNotAtMean[]; unitOf: (id: string) => string; label: string }) {
  return (
    <ul className="pr-failures pr-not-at-mean" aria-label={`Variables con otra media o desviación que las de Taylor: ${label}`} data-testid="prob-not-at-mean">
      {items.map((n) => {
        const u = unitOf(n.variable);
        const x = (v: number): string => `${trimmedNonZero(v)}${u ? ` ${u}` : ''}`;
        return (
          <li key={n.variable} data-variable={n.variable} data-effective-mean={raw(n.effective_mean)} data-effective-sd={raw(n.effective_sd)}>
            {`${n.variable}: valor del modelo ${x(n.value)}, σ nominal ${x(n.sd)}; distribución con media ${x(n.effective_mean)} y σ ${x(n.effective_sd)}`}
          </li>
        );
      })}
    </ul>
  );
}

interface CardProps {
  method: ReliabilityMethodOut;
  fosDeterministic: number | null;
  length: 'm' | 'ft';
  taylorOnly: boolean;
  unitOf: (id: string) => string;
  /** El método de confiabilidad es el hipercubo latino (E19c.7: Wilson es ahí una aproximación). */
  latin: boolean;
}

function MethodCard({ method: m, fosDeterministic, length, taylorOnly, unitOf, latin }: CardProps) {
  const label = METHOD_LABELS[m.method as MethodKind] ?? m.method;
  const noStats = m.status !== 'converged' || !m.fos;
  return (
    <article className="pr-card" aria-labelledby={`pr-card-${m.method}`} data-testid="prob-card" data-method={m.method} data-status={m.status}>
      <h3 id={`pr-card-${m.method}`}>{label}</h3>
      <p className="small muted" data-testid="prob-surface">
        {surfaceText(m.surface, length)}
      </p>
      {noStats ? (
        <>
          {/* E19d.4: sin estadísticos igual van las válidas, las fallidas y sus causas: son lo que explica el estado. */}
          <dl className="pr-kv">
            <CountRows method={m} label={label} taylorOnly={taylorOnly} />
          </dl>
          <Notes codes={m.message ? [m.message, ...m.warnings] : m.warnings} label={label} />
        </>
      ) : (
        <>
          <dl className="pr-kv">
            {!taylorOnly && m.pof ? (
              <Row label="PoF por conteo (FS < 1)" testId="pof-count" value={m.pof.value} wide>
                <span className="pr-main" data-zero={m.pof.count === 0 ? 'true' : 'false'}>
                  {pofCountText(m.pof, m.n_valid)}
                </span>
                <span className="small muted pr-ci" data-testid="pof-ci" data-low={raw(m.pof.ci_low)} data-high={raw(m.pof.ci_high)}>
                  {wilsonText(m.pof)}
                </span>
                {latin ? (
                  <span className="small muted pr-ci" data-testid="pof-wilson-lhs">
                    {WILSON_LHS_NOTE}
                  </span>
                ) : null}
                {m.pof.bounds ? (
                  <span className="small pr-ci" data-testid="pof-bounds" data-low={raw(m.pof.bounds.low)} data-high={raw(m.pof.bounds.high)}>
                    Cotas con las {count(m.n_failed)} fallidas (como seguras / como fallas): {boundsText(m.pof.bounds)}
                  </span>
                ) : null}
              </Row>
            ) : (
              <Row label="PoF por conteo (FS < 1)" testId="pof-count">
                <span className="muted">No se calcula con Taylor: solo β y Φ(−β)</span>
              </Row>
            )}
            <Row label="β lognormal" testId="beta-lognormal" value={m.beta?.lognormal ?? null}>
              {m.beta?.lognormal === null || m.beta?.lognormal === undefined ? '—' : fixed(m.beta.lognormal, 3)}
            </Row>
            <Row label="PoF (β lognormal)" testId="pof-lognormal" value={m.beta?.pof_lognormal ?? null}>
              {percent(m.beta?.pof_lognormal)}
            </Row>
            <Row label="β normal" testId="beta-normal" value={m.beta?.normal ?? null}>
              {m.beta?.normal === null || m.beta?.normal === undefined ? '—' : fixed(m.beta.normal, 3)}
            </Row>
            <Row label="PoF (β normal)" testId="pof-normal" value={m.beta?.pof_normal ?? null}>
              {percent(m.beta?.pof_normal)}
            </Row>
            {fosDeterministic !== null && (
              <Row label="FS determinista (en los valores del modelo)" testId="fos-det" value={fosDeterministic}>
                {fixed(fosDeterministic, 3)}
              </Row>
            )}
            {taylorOnly ? (
              // E19c.2: Taylor no tiene media; el centro del método de Duncan (2000) es el FS en los valores del modelo.
              <Row label="FS en los valores del modelo" testId="fos-at-model" value={m.fos?.at_model_values ?? m.taylor?.fos_at_model_values}>
                {fixed(m.fos?.at_model_values ?? m.taylor?.fos_at_model_values, 3)}
              </Row>
            ) : (
              <Row label="μ del FS" testId="fos-mean" value={m.fos?.mean}>
                {fixed(m.fos?.mean, 3)}
              </Row>
            )}
            <Row label="σ del FS" testId="fos-sd" value={m.fos?.sd}>
              {fixedNonZero(m.fos?.sd, 4)}
            </Row>
            {!taylorOnly && (
              <>
                <Row label="Percentil 5 del FS" testId="fos-p5" value={m.fos?.p5}>
                  {fixed(m.fos?.p5, 3)}
                </Row>
                <Row label="Percentil 50 del FS" testId="fos-p50" value={m.fos?.p50}>
                  {fixed(m.fos?.p50, 3)}
                </Row>
                <Row label="Percentil 95 del FS" testId="fos-p95" value={m.fos?.p95}>
                  {fixed(m.fos?.p95, 3)}
                </Row>
              </>
            )}
            <CountRows method={m} label={label} taylorOnly={taylorOnly} />
          </dl>
          <Notes codes={m.warnings} label={label} ctx={{ bounds: m.pof?.bounds, notAtMean: m.taylor?.not_at_mean, beta: m.beta }} />
          {m.taylor?.not_at_mean && m.taylor.not_at_mean.length > 0 ? <NotAtMeanList items={m.taylor.not_at_mean} unitOf={unitOf} label={label} /> : null}
          {m.taylor ? (
            <div className="results pr-table-wrap" tabIndex={0} role="region" aria-label={`Términos de Taylor: ${label}`}>
              <table data-testid="prob-taylor">
                <caption className="visually-hidden">{label}: términos de Taylor (FOSM, método de Duncan 2000), FS con cada variable un paso arriba y un paso abajo desde su valor del modelo</caption>
                <thead>
                  <tr>
                    <th scope="col">Variable</th>
                    <th scope="col">FS (valor + σ)</th>
                    <th scope="col">FS (valor − σ)</th>
                    <th scope="col">ΔF/2</th>
                  </tr>
                </thead>
                <tbody>
                  {m.taylor.terms.map((t) => (
                    <tr key={t.variable}>
                      <th scope="row">{t.variable}</th>
                      <td className="num">{fixed(t.fos_plus, 4)}</td>
                      <td className="num">{fixed(t.fos_minus, 4)}</td>
                      <td className="num">{fixedNonZero(t.half_delta, 4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {!taylorOnly && (
            <div className="pr-figures">
              <HistogramFigure method={m} label={label} />
              <CdfFigure method={m} label={label} />
            </div>
          )}
        </>
      )}
    </article>
  );
}

/**
 * E19c.4: las correlaciones que tienen las muestras físicas (Pearson y Spearman) junto a la ρ declarada, que es la de los puntajes normales de la
 * cópula. Plegada: es un detalle para quien compara la entrada con lo logrado.
 */
function CorrelationAchievedDetails({ prob, achieved }: { prob: ProbabilisticReport; achieved: CorrelationAchieved }) {
  const pairs = prob.correlation.flatMap((row, i) => row.map((rho, j) => ({ i, j, rho }))).filter((c) => c.i < c.j && c.rho !== 0);
  if (pairs.length === 0) return null;
  return (
    <details className="pr-details" data-testid="prob-correlation-achieved">
      <summary>Correlación lograda por las muestras ({pairs.length} {pairs.length === 1 ? 'par' : 'pares'})</summary>
      <div className="results pr-table-wrap" tabIndex={0} role="region" aria-label="Correlación declarada y lograda por las muestras">
        <table data-testid="prob-correlation-achieved-table">
          <caption className="visually-hidden">Correlación lograda por las muestras: ρ declarado (puntajes normales), Pearson y Spearman de los valores</caption>
          <thead>
            <tr>
              <th scope="col">Par</th>
              <th scope="col">ρ declarado (puntajes normales)</th>
              <th scope="col">Pearson logrado</th>
              <th scope="col">Spearman logrado</th>
            </tr>
          </thead>
          <tbody>
            {pairs.map((c) => {
              const pearson = achieved.pearson[c.i]?.[c.j];
              const spearman = achieved.spearman[c.i]?.[c.j];
              return (
                <tr key={`${c.i}-${c.j}`}>
                  <th scope="row">{`${prob.variables[c.i]?.id} ~ ${prob.variables[c.j]?.id}`}</th>
                  <td className="num">{fixed(c.rho, 3)}</td>
                  <td className="num" data-testid={`ca-pearson-${c.i}-${c.j}`} data-value={raw(pearson)}>
                    {fixed(pearson, 3)}
                  </td>
                  <td className="num" data-testid={`ca-spearman-${c.i}-${c.j}`} data-value={raw(spearman)}>
                    {fixed(spearman, 3)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted">{CORRELATION_ACHIEVED_NOTE}</p>
    </details>
  );
}

function SensitivitySection({ s, report, unitOf, length }: { s: SensitivityMethodOut; report: AnalysisReport; unitOf: (id: string) => string; length: 'm' | 'ft' }) {
  const label = METHOD_LABELS[s.method] ?? s.method;
  const det = report.results.find((r) => r.method === s.method);
  const base = convergedFos(det) ?? 1;
  return (
    <section className="pr-card" aria-labelledby={`pr-sens-${s.method}`} data-testid="prob-sensitivity-card" data-method={s.method}>
      <h3 id={`pr-sens-${s.method}`}>Sensibilidad: {label}</h3>
      <p className="small muted">{surfaceText(s.surface, length)}</p>
      <div className="pr-figures">
        <SensitivityFigure variables={s.variables} label={label} unitOf={unitOf} />
        <TornadoFigure variables={s.variables} label={label} baseFos={base} />
      </div>
    </section>
  );
}

export function ProbResults({
  report,
  prob,
  model,
  current = true,
}: {
  report: AnalysisReport;
  prob: ProbabilisticReport;
  /** Documento calculado: nombres de los materiales, fuentes de las variables y unidades. */
  model: ModelDoc;
  current?: boolean;
}) {
  const length = lengthOf(model.units);
  const names = new Map(model.materials.map((m) => [m.id, m.name]));
  const sources = new Map<string, string>();
  for (const v of model.analysis.probabilistic?.variables ?? []) if (v.source?.trim()) sources.set(v.id, v.source.trim());
  const rel = prob.reliability;
  const taylorOnly = rel?.method === 'taylor';
  const unitOf = (id: string): string => {
    const v = prob.variables.find((x) => x.id === id);
    return v ? targetUnit(v.target, length) : '';
  };
  const globalCodes = prob.warnings;
  const off = prob.correlation.flatMap((row, i) => row.map((rho, j) => ({ i, j, rho }))).filter((c) => c.i < c.j && c.rho !== 0);
  return (
    <section className="gs-card ua-card pr-root" aria-labelledby="pr-title" data-testid="prob-results" data-state={current ? 'current' : 'stale'}>
      <h2 id="pr-title">Análisis probabilístico{current ? '' : ' (desactualizado)'}</h2>
      {rel ? (
        <p className="small muted" data-testid="prob-config">
          {RELIABILITY_LABEL[rel.method]}
          {rel.mode ? ` · ${MODE_LABEL[rel.mode]}` : ''}
          {rel.samples !== undefined ? ` · ${count(rel.samples)} muestras` : ''}
          {rel.seed !== undefined ? ` · semilla ${rel.seed}` : ''}
        </p>
      ) : (
        <p className="small muted" data-testid="prob-config">
          Solo sensibilidad (sin confiabilidad)
        </p>
      )}
      <Notes codes={globalCodes} label="análisis probabilístico" />
      <details className="pr-details" open>
        <summary>Variables aleatorias ({prob.variables.length})</summary>
        <VariablesTable variables={prob.variables} length={length} materialName={(id) => names.get(id)} sources={sources} />
        {off.length > 0 && (
          <p className="small muted" data-testid="prob-correlations">
            Correlaciones (puntajes normales):{' '}
            {off.map((c) => `${prob.variables[c.i]?.id} ~ ${prob.variables[c.j]?.id} = ${fixed(c.rho, 2)}`).join('; ')}
          </p>
        )}
      </details>
      {rel?.correlation_achieved ? <CorrelationAchievedDetails prob={prob} achieved={rel.correlation_achieved} /> : null}
      {rel?.results.map((m) => {
        const det = report.results.find((r) => r.method === m.method);
        return <MethodCard key={m.method} method={m} fosDeterministic={convergedFos(det)} length={length} taylorOnly={taylorOnly} unitOf={unitOf} latin={rel?.method === 'latin_hypercube'} />;
      })}
      {prob.sensitivity?.results.map((s) => (
        <SensitivitySection key={s.method} s={s} report={report} unitOf={unitOf} length={length} />
      ))}
    </section>
  );
}
