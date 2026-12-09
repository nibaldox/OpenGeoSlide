// Resultados del muro berlinés (MB-WB, contrato §4), sin figuras (van en Lienzo) y sin el barrido (va en Alternativas):
// avisos, los bloques 1 a 3 y las hipótesis. La sección del barrido (óptimo marcado, filtro de factibles, comparación y
// sensibilidad) es `SweepSection`. Solo pinta; las filas y el orden salen de results.ts.

import { useMemo, useState, type ReactNode } from 'react';
import { loadRowsOf as loadRows, pressureRows, diagramRows, anchorRowsOf, anchorScalarRows, pileRows, sweepRowsOf, sortSweep, SWEEP_COLUMNS, SWEEP_VISIBLE, visibleSweepRows, optimumRows, rankRows, gapText, sensitivityRows, comparisonRows, comparisonText, assumptionRows, equationRefs, type SortDirection, type SweepKey, type SweepRow } from './results';
import { formatNumber, NO_VALUE, type DesignRow, type ValueRow } from './format';
import { getAt, type Doc } from './form';
import { Label, ScrollRegion, Sub, WarningList, type FieldLink } from './labels';
import { sourceSegments } from './identTokens';
import { equationBody, methodName } from './methods';
import type { WallOptimizationReport, WallReport } from './types';


/** Lo que el motor escribe antes de la justificación del documento en la fuente de una hipótesis (`report.rs`, `bond_transfer`). */
const USER_MARK = '; justificación del documento: ';

/**
 * La fuente de una hipótesis (MB3-E14 C1-1): texto del motor. Los identificadores van literales, en `<code>` (con `Sub` se volvían subíndices: `medium_dense` se veía «medium» y «dense» debajo);
 * los símbolos de una letra (`P_ap`, `K_A`, `FS_b`) conservan su subíndice, y ningún «_» queda a la vista fuera de `<code>`. Sin el formateador de la 0.3, que no va en el núcleo.
 * MB3-E16 E16-3: lo que sigue a la marca «; justificación del documento: » lo escribió el usuario y va literal, en `span.wall-user-text`, sin `Sub` ni `<code>`.
 */
export function SourceText({ text }: { text: string }) {
  const cut = text.indexOf(USER_MARK);
  const user = cut < 0 ? '' : text.slice(cut + USER_MARK.length);
  const engine = user === '' ? text : text.slice(0, cut + USER_MARK.length);
  const out: ReactNode[] = sourceSegments(engine).map((s, i) => (s.code ? <code key={i}>{s.text}</code> : <Sub key={i} text={s.text} />));
  if (user !== '') out.push(<span key="user" className="wall-user-text">{user}</span>);
  return <>{out}</>;
}

/** Símbolo con subíndices: lo que sigue a «_» (hasta el primer carácter que no es letra o cifra) va como subíndice. */
export function Sym({ text }: { text: string }) {
  const parts = text.split('_');
  return (
    <>
      {parts.map((part, i) => {
        if (i === 0) return <span key={i}>{part}</span>;
        const sub = /^[\p{L}\p{N}]+/u.exec(part)?.[0] ?? '';
        return (
          <span key={i}>
            <sub>{sub}</sub>
            {part.slice(sub.length)}
          </span>
        );
      })}
    </>
  );
}

function Equations({ ids }: { ids: readonly string[] }) {
  if (ids.length === 0) return null;
  return (
    <ul className="wall-eqs" aria-label="Ecuaciones de este bloque">
      {equationRefs(ids).map((eq) => (
        <li key={eq.id}>
          <span title={eq.id}>{methodName(eq.id)}</span>: <Sub text={equationBody(eq.id, eq.text)} />
        </li>
      ))}
    </ul>
  );
}

function Block({ id, title, equations, children }: { id: string; title: string; equations: readonly string[]; children: ReactNode }) {
  return (
    <section className="wall-block" aria-labelledby={id}>
      <h3 id={id}>
        <Sub text={title} />
      </h3>
      <Equations ids={equations} />
      {children}
    </section>
  );
}

export function ValueTable({ caption, rows }: { caption: string; rows: ValueRow[] }) {
  return (
    <ScrollRegion name={caption}>
      <table className="wall-table">
        <caption>
          <Label text={caption} />
        </caption>
        <thead>
          <tr>
            <th scope="col">Símbolo</th>
            <th scope="col">Magnitud</th>
            <th scope="col" className="num">Valor</th>
            <th scope="col">Unidad</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={`${row.symbol}-${i}`}>
              <td>
                <Sym text={row.symbol} />
              </td>
              <td>
                <Label text={row.label} />
              </td>
              <td className="num">
                <Label text={row.value} />
              </td>
              <td className="wall-unit">{row.unit || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** Magnitudes por fila: una columna por fila de anclajes. Nunca hay magnitudes de un solo valor en estas columnas. */
function PerRowTable({ caption, rows }: { caption: string; rows: DesignRow[] }) {
  return (
    <ScrollRegion name={caption}>
      <table className="wall-table">
        <caption>
          <Label text={caption} />
        </caption>
        <thead>
          <tr>
            <th scope="col">Magnitud</th>
            <th scope="col">Unidad</th>
            <th scope="col" className="num">Fila 1</th>
            <th scope="col" className="num">Fila 2</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.symbol}>
              <td>
                <Label text={row.label} /> <span className="wall-sym">(<Sym text={row.symbol} />)</span>
              </td>
              <td className="wall-unit">{row.unit || ''}</td>
              {row.values.map((value, index) => (
                <td key={index} className="num">
                  <Label text={value} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** ¿Es la fila del barrido el óptimo? Se compara la separación y la inclinación (la grilla es única). */
function isOptimumRow(row: SweepRow, opt: WallOptimizationReport): boolean {
  const best = opt.optimum;
  return best !== null && row.values.spacing === best.spacing && row.values.inclination === best.inclination;
}

/** Tabla del barrido: ordenable por columna, con el óptimo marcado y la opción de mostrar solo las viables. */
function SweepTable({ opt, rows, showAll, onShowAll, feasibleOnly, onFeasibleOnly, total }: {
  opt: WallOptimizationReport;
  rows: SweepRow[];
  showAll: boolean;
  onShowAll: () => void;
  feasibleOnly: boolean;
  onFeasibleOnly: (on: boolean) => void;
  total: number;
}) {
  const [sortKey, setSortKey] = useState<SweepKey | null>(null);
  const [direction, setDirection] = useState<SortDirection>('asc');
  const ordered = useMemo(() => sortSweep(rows, sortKey, direction), [rows, sortKey, direction]);
  const shown = visibleSweepRows(ordered, showAll);

  function choose(key: SweepKey) {
    if (key === sortKey) setDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setDirection('asc');
    }
  }

  return (
    <>
      <div className="wall-sweep-filter">
        <label className="wall-check">
          <input type="checkbox" checked={feasibleOnly} onChange={(event) => onFeasibleOnly(event.target.checked)} /> Solo factibles
        </label>
      </div>
      <ScrollRegion name="Tabla de alternativas del barrido">
        <table className="wall-table wall-sweep">
          <caption>
            Alternativas del barrido ({rows.length} de {total}; {opt.feasible} viables). Pulse un encabezado para ordenar.
          </caption>
          <thead>
            <tr>
              {SWEEP_COLUMNS.map((col) => {
                const active = col.key === sortKey;
                return (
                  <th key={col.key} scope="col" aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="wall-sort" onClick={() => choose(col.key)}>
                      <Sub text={col.label} />
                      {col.unit ? <span className="wall-unit"> ({col.unit})</span> : null}
                      <span aria-hidden="true" className="wall-sort-mark">
                        {active ? (direction === 'asc' ? ' ▲' : ' ▼') : ''}
                      </span>
                    </button>
                  </th>
                );
              })}
              <th scope="col">Motivo</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const optimum = isOptimumRow(row, opt);
              return (
                <tr key={row.index} data-feasible={row.feasible ? 'yes' : 'no'} data-optimum={optimum ? 'yes' : undefined}>
                  {SWEEP_COLUMNS.map((col) => (
                    <td key={col.key} className={typeof row.values[col.key] === 'number' ? 'num' : undefined}>
                      {col.key === 'feasible' && optimum ? <span className="gs-chip wall-tag">óptimo</span> : <Label text={row.texts[col.key]} />}
                    </td>
                  ))}
                  <td>
                    <Label text={row.reasons} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ScrollRegion>
      {ordered.length > SWEEP_VISIBLE ? (
        <p className="wall-meta">
          {showAll ? `Se muestran las ${ordered.length} alternativas.` : `Se muestran las primeras ${SWEEP_VISIBLE} del orden elegido; el CSV y el informe traen las ${ordered.length}.`}{' '}
          <button type="button" className="gs-btn" onClick={onShowAll}>
            {showAll ? `Mostrar las primeras ${SWEEP_VISIBLE}` : `Mostrar las ${ordered.length}`}
          </button>
        </p>
      ) : null}
    </>
  );
}

/**
 * Sección del barrido del muro berlinés (MB-24 a MB-25, vista «Alternativas»): resumen con el óptimo, tabla con el óptimo
 * marcado y el filtro de factibles, comparación con el documento por cada 100 m y sensibilidad al redondeo.
 */
export function SweepSection({ report, doc }: { report: WallReport; doc: Doc }) {
  const opt = report.optimization;
  const [showAll, setShowAll] = useState(false);
  const [feasibleOnly, setFeasibleOnly] = useState(false);
  const all = useMemo(() => (opt ? sweepRowsOf(opt) : []), [opt]);
  const rows = useMemo(() => (feasibleOnly ? all.filter((r) => r.feasible) : all), [all, feasibleOnly]);
  if (!opt) {
    return <p className="wall-meta">El documento no trae «optimization»: no hay barrido. Añádalo en el formulario para ver la tabla.</p>;
  }
  const wallLength = (doc.wall as { length?: unknown } | undefined)?.length;
  const length = typeof wallLength === 'number' ? wallLength : undefined;
  const best = opt.optimum;
  const summary = best
    ? `${all.length} alternativas · ${opt.feasible} factibles · óptimo: separación ${formatNumber(best.spacing, 2)} m, θ ${formatNumber(best.inclination, 1)}°, perforación total ${formatNumber(best.objective, 1)} m. Objetivo: perforación total mínima.`
    : `${all.length} alternativas · ninguna es viable: no hay óptimo.`;
  return (
    <section className="wall-block" aria-labelledby="wall-res-4" data-kind="soldier_pile_sweep">
      <h3 id="wall-res-4">Barrido de separación e inclinación</h3>
      <Equations ids={opt.equations} />
      <p className="wall-meta" data-testid="sweep-summary">
        {summary}
      </p>
      <div className="wall-two">
        <ValueTable caption="Óptimo (menor objetivo)" rows={optimumRows(opt)} />
        <div>
          <ScrollRegion name="Ranking de las alternativas">
            <table className="wall-table">
              <caption>Ranking (los tres primeros)</caption>
              <thead>
                <tr>
                  <th scope="col">Puesto</th>
                  <th scope="col">s (m)</th>
                  <th scope="col">θ (°)</th>
                  <th scope="col">Objetivo (m)</th>
                </tr>
              </thead>
              <tbody>
                {rankRows(opt.ranking).map((r) => (
                  <tr key={r.position}>
                    <td className="num">{r.position}</td>
                    <td className="num">{r.spacing}</td>
                    <td className="num">{r.inclination}</td>
                    <td className="num">{r.objective}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
          <p className="wall-meta">Brecha entre el primero y el segundo: {gapText(opt)}.</p>
          {report.warnings.some((w) => w.code === 'optimum_near_tie') ? (
            <p className="wall-meta">
              <Label text="Empate cercano (MB-24)" />: {opt.near_tie.length} alternativas a menos de 0,5 % del óptimo.
            </p>
          ) : null}
        </div>
      </div>
      {best === null ? <p className="wall-error">Ninguna alternativa es viable: no hay óptimo.</p> : null}
      <SweepTable opt={opt} rows={rows} showAll={showAll} onShowAll={() => setShowAll((all) => !all)} feasibleOnly={feasibleOnly} onFeasibleOnly={setFeasibleOnly} total={all.length} />
      <h4 className="wall-subhead">Comparación: diseño del documento frente al óptimo, por cada 100 m de muro</h4>
      <p className="wall-meta">{comparisonText(opt)}</p>
      <CompareTable report={report} length={length} />
      <ValueTable caption="Sensibilidad al redondeo del bulbo (MB-25)" rows={sensitivityRows(opt)} />
    </section>
  );
}

function CompareTable({ report, length }: { report: WallReport; length: number | undefined }) {
  const rows = comparisonRows(report, length);
  return (
    <ScrollRegion name="Diseño del documento y óptimo">
      <table className="wall-table wall-compare">
        <caption>Diseño del documento y óptimo</caption>
        <thead>
          <tr>
            <th scope="col">Magnitud</th>
            <th scope="col">Unidad</th>
            <th scope="col" className="num">Documento</th>
            <th scope="col" className="num">Óptimo</th>
            <th scope="col" className="num">Óptimo − documento</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.symbol}>
              <td>
                <Label text={row.label} /> <span className="wall-sym">(<Sym text={row.symbol} />)</span>
              </td>
              <td className="wall-unit">{row.unit || ''}</td>
              <td className="num">{row.design}</td>
              <td className="num">{row.optimum}</td>
              <td className="num">{row.difference}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** Resultados del muro berlinés, sin figuras ni barrido: avisos, bloques 1 a 3 y las hipótesis. */
export function Results({ report, doc, link, onOpenSweep }: { report: WallReport; doc: Doc; link?: FieldLink; onOpenSweep?: () => void }) {
  const anchors = anchorRowsOf(report, doc);
  const assumptions = assumptionRows(report.assumptions);
  return (
    <div className="wall-result">
      <WarningList items={report.warnings} link={link} />

      <Block id="wall-res-1" title="1) Presiones y cargas" equations={[...report.pressure.equations, ...report.loads.equations]}>
        <div className="wall-two">
          <ValueTable caption="Presiones aparentes" rows={pressureRows(report)} />
          <ValueTable caption="Cargas por metro de muro" rows={loadRows(report)} />
        </div>
        <ScrollRegion name="Diagrama aparente: vértices">
          <table className="wall-table">
            <caption>
              <Label text="Diagrama aparente (MB-4): vértices" />
            </caption>
            <thead>
              <tr>
                <th scope="col">Vértice</th>
                <th scope="col">z (m)</th>
                <th scope="col">p (kPa)</th>
              </tr>
            </thead>
            <tbody>
              {diagramRows(report).map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td className="num">{row.z}</td>
                  <td className="num">{row.p}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </Block>

      <Block id="wall-res-2" title="2) Anclajes, por fila" equations={report.design.equations.filter((id) => ['MB-9', 'MB-10', 'MB-11', 'MB-12', 'MB-13', 'MB-14', 'MB-15', 'MB-16'].includes(id))}>
        <PerRowTable caption="Anclajes por fila" rows={anchors} />
        <ValueTable caption="Magnitudes de los anclajes que no son por fila" rows={anchorScalarRows(report)} />
      </Block>

      <Block id="wall-res-3" title="3) Pilas" equations={report.design.equations.filter((id) => ['MB-17', 'MB-18', 'MB-19', 'MB-20', 'MB-21', 'MB-22'].includes(id))}>
        <ValueTable caption="Momento, módulo de sección, perfil y empotramiento" rows={pileRows(report, getAt(doc, 'pile.embedment.active_pressure') !== false)} />
      </Block>

      {report.optimization && onOpenSweep ? (
        <p className="wall-meta">
          El barrido de alternativas (óptimo, tabla y comparación) está en la vista «Alternativas».{' '}
          <button type="button" className="link-button" onClick={onOpenSweep}>
            Ver alternativas
          </button>
        </p>
      ) : null}

      <section className="wall-block" aria-labelledby="wall-hyp">
        <h3 id="wall-hyp">Hipótesis</h3>
        <ScrollRegion name="Supuestos del informe, con su fuente">
          <table className="wall-table">
            <caption>Supuestos del informe, con su fuente</caption>
            <thead>
              <tr>
                <th scope="col">Hipótesis</th>
                <th scope="col">Valor</th>
                <th scope="col">Tipo</th>
                <th scope="col">Fuente</th>
              </tr>
            </thead>
            <tbody>
              {assumptions.map((row) => (
                <tr key={row.id}>
                  <td>
                  <Sub text={row.label} />
                </td>
                  <td className="num">{row.value || NO_VALUE}</td>
                  <td>{row.kind}</td>
                  <td className="wall-source">
                    <SourceText text={row.source} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </section>
    </div>
  );
}
