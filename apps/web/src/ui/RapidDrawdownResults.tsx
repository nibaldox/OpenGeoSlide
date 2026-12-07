import type { AnalysisReport } from '../engine/types';
import {
  NO_FINAL_FOS_TEXT,
  SOIL_WEIGHT_DECISION_NOTE,
  isGoverning,
  rapidDrawdownMethodLabel,
  rapidDrawdownRecords,
  soilWeightText,
  stageLabel,
  stagesNote,
  statusLabel,
} from '../report/rapidDrawdownReport';
import { formatFs } from './formatFs';
import { METHOD_LABELS } from './methodLabels';
import './rapidDrawdown.css';

/**
 * Desembalse rápido de cada método (E20b §7): una tarjeta con las etapas (FS, estado, iteraciones y cuál gobierna), el FS final y los conteos de
 * dovelas (`drained_slices`, `kc_clamped`, `kc_fallback`, `u_clipped`) y, si el informe lo trae, el peso del suelo con la línea de antes (E20m §6).
 * Va bajo la tabla de resultados. Sin `rapid_drawdown` en los resultados (el motor lo omite sin `analysis.rapid_drawdown`) no pinta nada. Los
 * avisos del desembalse salen en la lista de avisos de la tabla, como los demás.
 */
export function RapidDrawdownTable({ report }: { report: AnalysisReport }) {
  const records = rapidDrawdownRecords(report.results);
  if (records.length === 0) return null;
  return (
    <section className="rf rd-results" aria-label="Desembalse rápido" data-testid="rapid-drawdown-results">
      {records.map(({ method, report: rd }) => {
        const soil = soilWeightText(rd);
        const counts: [string, number][] = [
          ['Dovelas devueltas a drenadas por la etapa 3', rd.drained_slices],
          ['Dovelas con Kc acotado a [1, Kf]', rd.kc_clamped],
          ['Dovelas con el recurso τff = mín(τ₁, τ_Kf)', rd.kc_fallback],
          ['Dovelas con u recortada a 0 (B̄)', rd.u_clipped],
        ];
        return (
          <div key={method} className="rd-card" data-testid={`rapid-drawdown-card-${method}`}>
            <table className="rf-table">
              <caption>
                Desembalse rápido · {METHOD_LABELS[method]} · {rapidDrawdownMethodLabel(rd.method)}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Etapa</th>
                  <th scope="col">FS</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Iteraciones</th>
                </tr>
              </thead>
              <tbody>
                {rd.stages.map((s) => {
                  const governing = isGoverning(rd, s);
                  return (
                    <tr key={s.stage} data-stage={s.stage} data-governing={governing ? 'true' : undefined} className={s.status !== 'converged' ? 'row-warn' : undefined}>
                      <th scope="row">
                        <span className="visually-hidden">Etapa {s.stage}: </span>
                        {stageLabel(rd.method, s.stage)}
                        {governing ? (
                          <>
                            {' '}
                            <strong className="rd-governing">(Gobierna)</strong>
                          </>
                        ) : null}
                      </th>
                      <td className="num">{formatFs(s.fos)}</td>
                      <td>{statusLabel(s.status)}</td>
                      <td className="num">{s.iterations}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="rf-note small muted">{stagesNote(rd.method)}</p>
            <dl className="rd-summary">
              <div>
                <dt>FS final</dt>
                <dd className="num">{formatFs(rd.fos_final)}</dd>
              </div>
              <div>
                <dt>Etapa que gobierna</dt>
                <dd className="num">{rd.governing_stage ?? '—'}</dd>
              </div>
              {counts.map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className="num">{n}</dd>
                </div>
              ))}
              {soil ? (
                <div>
                  <dt>Peso del suelo con la línea de antes</dt>
                  <dd>{soil.value}</dd>
                </div>
              ) : null}
            </dl>
            {rd.fos_final === null ? (
              <p className="ep-note small" role="status">
                {NO_FINAL_FOS_TEXT}
              </p>
            ) : null}
            {soil ? (
              <p className="rf-note small muted" data-testid="rapid-drawdown-soil-weight">
                {soil.explanation} {SOIL_WEIGHT_DECISION_NOTE}
              </p>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
