// Resultados de los tres tipos de la versión 0.2 (MB-WD, contrato P2.6): muro en voladizo, empuje sísmico y tablestaca.
// Pinta; las filas, las columnas y las ecuaciones salen de results02.ts. Cada tipo lleva su hueco de figuras
// (`section[data-figures]`, vacío hasta que la tarea de las figuras de la Parte 2 lo monte) y los avisos y las
// hipótesis del informe. El CSV lo exporta la página (WallPage) con el motor.

import type { ReactNode } from 'react';
import { NO_VALUE, type ValueRow } from './format';
import { Sym, ValueTable } from './Results';
import {
  assumptionRows02,
  caseEquations,
  caseGrid,
  coefficientRows,
  equationRefs02,
  geometryRows,
  seismicCells,
  seismicColumns,
  seismicStaticRows,
  sheetDiagramRows,
  sheetEmbedmentRows,
  sheetLengthRows,
  sheetMomentRows,
  sheetPressureRows,
  sheetResidualRows,
  weightTableRows,
  weightTotals,
  type CaseGrid,
} from './results02';
import type {
  WallAssumption,
  WallEarthThrustReport,
  WallRetainingReport,
  WallSeismicMethod,
  WallSeismicTable,
  WallSheetPileReport,
  WallWarning,
} from './types';

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Equations({ ids }: { ids: readonly string[] }) {
  const refs = equationRefs02(ids).filter((eq) => eq.text !== '');
  if (refs.length === 0) return null;
  return (
    <ul className="wall-eqs" aria-label="Ecuaciones de este bloque">
      {refs.map((eq) => (
        <li key={eq.id}>
          <code>{eq.id}</code> {eq.text}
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

function Warnings({ warnings }: { warnings: readonly WallWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="wall-warnings" aria-label="Avisos">
      {warnings.map((warning, index) => (
        <li key={index}>
          {warning.path ? (
            <>
              <code>{warning.path}</code>{' '}
            </>
          ) : null}
          {capitalize(warning.message)}
        </li>
      ))}
    </ul>
  );
}

/** Hueco de las figuras a escala de un tipo: vacío hasta que su tarea lo monte (el CSS lo oculta si no tiene hijos). */
function FigureHole({ kind }: { kind: string }) {
  return <section data-figures data-kind={kind} className="wall-figures" aria-label="Figuras a escala" />;
}

function HypothesisTable({ assumptions }: { assumptions: readonly WallAssumption[] }) {
  const rows = assumptionRows02(assumptions);
  return (
    <section className="wall-block" aria-labelledby="wall-hyp02">
      <h3 id="wall-hyp02">Hipótesis</h3>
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
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.label}</td>
              <td className="num">{row.value || NO_VALUE}</td>
              <td>{row.kind}</td>
              <td className="wall-source">{row.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function CaseTable({ grid }: { grid: CaseGrid }) {
  return (
    <table className="wall-table">
      <caption>Casos del informe, en su orden (el caso por omisión va marcado)</caption>
      <thead>
        <tr>
          <th scope="col">Magnitud</th>
          <th scope="col">Unidad</th>
          {grid.columns.map((column) => (
            <th key={column.id} scope="col" className="num">
              {column.label}
              {column.isDefault ? <span className="wall-meta"> (por omisión)</span> : null}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {grid.rows.map((row) => (
          <tr key={row.symbol}>
            <td>
              {row.label} <span className="wall-sym">(<Sym text={row.symbol} />)</span>
            </td>
            <td className="wall-unit">{row.unit}</td>
            {row.values.map((value, index) => (
              <td key={index} className="num">
                {value}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Ecuaciones del barrido sísmico según los métodos del documento (EM-4 y EM-6 solo si se piden). */
function seismicEquations(methods: readonly WallSeismicMethod[]): string[] {
  return [
    ...(methods.includes('mononobe_okabe') ? ['EM-4'] : []),
    'EM-5',
    ...(methods.includes('seed_whitman') ? ['EM-6'] : []),
  ];
}

function SeismicSweep({ table }: { table: WallSeismicTable }) {
  const columns = seismicColumns(table.methods);
  return (
    <>
      <ValueTable caption="Magnitudes del barrido que no son por fila" rows={seismicStaticRows(table)} />
      <table className="wall-table wall-seismic">
        <caption>Barrido sísmico por k_h (sin solución de Mononobe-Okabe: φ &lt; ψ)</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={column.key === 'status' ? undefined : 'num'}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              {seismicCells(row, columns).map((cell, j) => (
                <td key={j} className={columns[j]?.key === 'status' ? undefined : 'num'}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function WeightTable({ rows }: { rows: ReturnType<typeof weightTableRows> }) {
  return (
    <table className="wall-table">
      <caption>Pesos y momentos por metro de muro (MV-1)</caption>
      <thead>
        <tr>
          <th scope="col">Parte</th>
          <th scope="col" className="num">
            W (kN/m)
          </th>
          <th scope="col" className="num">
            Brazo desde O (m)
          </th>
          <th scope="col" className="num">
            M (kN·m/m)
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.part}>
            <td>{row.part}</td>
            <td className="num">{row.weight}</td>
            <td className="num">{row.arm}</td>
            <td className="num">{row.moment}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DiagramTable({ rows }: { rows: { name: string; z: string; p: string }[] }) {
  return (
    <table className="wall-table">
      <caption>Presión neta, seis puntos (TV-9; presión positiva hacia la excavación)</caption>
      <thead>
        <tr>
          <th scope="col">Punto</th>
          <th scope="col" className="num">
            z (m)
          </th>
          <th scope="col" className="num">
            p (kPa)
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            <td>{row.name}</td>
            <td className="num">{row.z}</td>
            <td className="num">{row.p}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ── Por tipo ────────────────────────────────────────────────────────────────────────────────────────────────

export function RetainingResults({ report }: { report: WallRetainingReport }) {
  const s = report.stability;
  const grid = caseGrid(s.cases, s.default_case);
  const coulomb = s.cases.some((c) => c.id !== 'rankine');
  return (
    <div className="wall-result" data-kind="cantilever_retaining">
      <Warnings warnings={report.warnings} />
      <FigureHole kind="cantilever_retaining" />

      <Block id="wall-r-1" title="1) Geometría y pesos" equations={['MV-1']}>
        <div className="wall-two">
          <ValueTable caption="Geometría del muro" rows={geometryRows(s)} />
          <ValueTable caption="Totales de los pesos" rows={weightTotals(s)} />
        </div>
        <WeightTable rows={weightTableRows(s)} />
      </Block>

      <Block id="wall-r-2" title="2) Coeficientes de empuje y roce" equations={coulomb ? ['EM-1', 'EM-2', 'EM-3'] : ['EM-1']}>
        <ValueTable caption="Coeficientes, roces y adhesión" rows={coefficientRows(s.coefficients)} />
      </Block>

      <Block id="wall-r-3" title="3) Casos de equilibrio" equations={caseEquations(s.cases)}>
        <CaseTable grid={grid} />
      </Block>

      {report.seismic ? (
        <Block id="wall-r-4" title="4) Sismo: barrido de k_h" equations={seismicEquations(report.seismic.methods)}>
          <SeismicSweep table={report.seismic} />
        </Block>
      ) : null}

      <HypothesisTable assumptions={report.assumptions} />
    </div>
  );
}

export function ThrustResults({ report }: { report: WallEarthThrustReport }) {
  return (
    <div className="wall-result" data-kind="earth_thrust">
      <Warnings warnings={report.warnings} />
      <FigureHole kind="earth_thrust" />

      <Block id="wall-e-1" title="1) Empuje sísmico: barrido de k_h" equations={seismicEquations(report.seismic.methods)}>
        <SeismicSweep table={report.seismic} />
      </Block>

      <HypothesisTable assumptions={report.assumptions} />
    </div>
  );
}

export function SheetResults({ report }: { report: WallSheetPileReport }) {
  const b = report.sheet_pile;
  return (
    <div className="wall-result" data-kind="cantilever_sheet_pile">
      <Warnings warnings={report.warnings} />
      <FigureHole kind="cantilever_sheet_pile" />

      <Block id="wall-s-1" title="1) Presiones" equations={['TV-1', 'TV-2']}>
        <ValueTable caption="Coeficientes y presiones efectivas" rows={sheetPressureRows(b)} />
      </Block>

      <Block id="wall-s-2" title="2) Empotramiento y largo" equations={['TV-3', 'TV-4', 'TV-5', 'TV-6']}>
        <div className="wall-two">
          <ValueTable caption="Presión nula, empuje y cuártica" rows={sheetEmbedmentRows(b)} />
          <ValueTable caption="Ficha y largo" rows={sheetLengthRows(b)} />
        </div>
      </Block>

      <Block id="wall-s-3" title="3) Momento máximo y residuos" equations={['TV-7', 'TV-8', 'TV-9']}>
        <div className="wall-two">
          <ValueTable caption="Momento máximo" rows={sheetMomentRows(b)} />
          <ValueTable caption="Residuos de la presión neta (deben ser ≈ 0)" rows={sheetResidualRows(b) as ValueRow[]} />
        </div>
      </Block>

      <Block id="wall-s-4" title="4) Presión neta" equations={[]}>
        <DiagramTable rows={sheetDiagramRows(b)} />
      </Block>

      <HypothesisTable assumptions={report.assumptions} />
    </div>
  );
}

/** Resultados de un informe de la versión 0.2: el componente de su tipo (`kind` lo dice el informe). */
export function Results02({ report }: { report: WallRetainingReport | WallEarthThrustReport | WallSheetPileReport }) {
  if (report.wall_type === 'cantilever_retaining') return <RetainingResults report={report} />;
  if (report.wall_type === 'earth_thrust') return <ThrustResults report={report} />;
  return <SheetResults report={report} />;
}
