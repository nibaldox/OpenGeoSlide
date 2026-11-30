// Resultados por pregunta (MB-WB, contrato §4): los cuatro bloques con sus ecuaciones, la tabla ordenable del barrido,
// la comparación con el óptimo y las hipótesis. Solo pinta; las filas y el orden salen de results.ts.

import { useMemo, useState, type ReactNode } from 'react';
import { loadRowsOf as loadRows, pressureRows, diagramRows, anchorRowsOf, anchorScalarRows, pileRows, sweepRowsOf, sortSweep, SWEEP_COLUMNS, SWEEP_VISIBLE, visibleSweepRows, optimumRows, rankRows, gapText, sensitivityRows, comparisonRows, comparisonText, assumptionRows, equationRefs, type SortDirection, type SweepKey } from './results';
import { NO_VALUE, type DesignRow, type ValueRow } from './format';
import { getAt, type Doc } from './form';
import { WallFigures } from './WallFigures';
import { Label, ScrollRegion, Sub } from './labels';
import { equationBody, methodName } from './methods';
import type { WallReport } from './types';

/** Primera letra en mayúscula: los mensajes del motor empiezan en minúscula. */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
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
      <h3 id={id}>{title}</h3>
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

function SweepTable({ report }: { report: WallReport }) {
  const opt = report.optimization;
  const [sortKey, setSortKey] = useState<SweepKey | null>(null);
  const [direction, setDirection] = useState<SortDirection>('asc');
  const [showAll, setShowAll] = useState(false);
  const rows = useMemo(() => (opt ? sweepRowsOf(opt) : []), [opt]);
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
      <ScrollRegion name="Tabla de alternativas del barrido">
        <table className="wall-table wall-sweep">
          <caption>Alternativas del barrido ({rows.length}; {opt?.feasible ?? 0} viables). Pulse un encabezado para ordenar.</caption>
          <thead>
            <tr>
              {SWEEP_COLUMNS.map((col) => {
                const active = col.key === sortKey;
                return (
                  <th key={col.key} scope="col" aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="wall-sort" onClick={() => choose(col.key)}>
                      {col.label}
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
            {shown.map((row) => (
              <tr key={row.index} data-feasible={row.feasible ? 'yes' : 'no'}>
                {SWEEP_COLUMNS.map((col) => (
                  <td key={col.key} className={typeof row.values[col.key] === 'number' ? 'num' : undefined}>
                    <Label text={row.texts[col.key]} />
                  </td>
                ))}
                <td>
                  <Label text={row.reasons} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      {ordered.length > SWEEP_VISIBLE ? (
        <p className="wall-meta">
          {showAll
            ? `Se muestran las ${ordered.length} alternativas.`
            : `Se muestran las primeras ${SWEEP_VISIBLE} del orden elegido; el CSV y el informe traen las ${ordered.length}.`}{' '}
          <button type="button" className="gs-btn" onClick={() => setShowAll((all) => !all)}>
            {showAll ? `Mostrar las primeras ${SWEEP_VISIBLE}` : `Mostrar las ${ordered.length}`}
          </button>
        </p>
      ) : null}
    </>
  );
}

function SweepBlock({ report, doc }: { report: WallReport; doc: Doc }) {
  const opt = report.optimization;
  const wallLength = (doc.wall as { length?: unknown } | undefined)?.length;
  const length = typeof wallLength === 'number' ? wallLength : undefined;
  if (!opt) {
    return (
      <Block id="wall-res-4" title="4) Barrido de alternativas" equations={[]}>
        <p className="wall-meta">El documento no trae «optimization»: no hay barrido. Añádalo en el formulario para ver la tabla.</p>
      </Block>
    );
  }
  return (
    <Block id="wall-res-4" title="4) Barrido de alternativas" equations={opt.equations}>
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
      {opt.optimum === null ? <p className="wall-error">Ninguna alternativa es viable: no hay óptimo.</p> : null}
      <SweepTable report={report} />
      <h4 className="wall-subhead">Comparación: diseño del documento frente al óptimo, por cada 100 m de muro</h4>
      <p className="wall-meta">{comparisonText(opt)}</p>
      <CompareTable report={report} length={length} />
      <ValueTable caption="Sensibilidad al redondeo del bulbo (MB-25)" rows={sensitivityRows(opt)} />
    </Block>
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

/** Todos los resultados: avisos, figuras (hueco de WA), los cuatro bloques y las hipótesis. */
export function Results({ report, doc }: { report: WallReport; doc: Doc }) {
  const anchors = anchorRowsOf(report, doc);
  const assumptions = assumptionRows(report.assumptions);
  return (
    <div className="wall-result">
      {report.warnings.length > 0 ? (
        <ul className="wall-warnings" aria-label="Avisos">
          {report.warnings.map((warning, index) => (
            <li key={index}>
              {warning.path ? (
                <>
                  <code>{warning.path}</code>{' '}
                </>
              ) : null}
              <Label text={capitalize(warning.message)} />
            </li>
          ))}
        </ul>
      ) : null}

      <WallFigures report={report} doc={doc} />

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

      <SweepBlock report={report} doc={doc} />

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
                  <td className="wall-source">{row.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </section>
    </div>
  );
}
