// Resultados de los tres tipos de la versión 0.2 (MB-WD, contrato P2.6): muro en voladizo, empuje sísmico y tablestaca.
// Sin figuras (van en Lienzo): la tabla de casos del voladizo tiene una fila por caso y se elige con un clic (el HUD y la
// figura siguen el caso elegido; «Caso mínimo» vuelve al FS más bajo). Pinta; las filas y las ecuaciones salen de results02.ts.

import type { ReactNode } from 'react';
import { NO_VALUE, type ValueRow } from './format';
import { SourceText, Sym, ValueTable } from './Results';
import { WarningList, Label, ScrollRegion, Sub, type FieldLink } from './labels';
import { equationBody, methodName } from './methods';
import {
  assumptionRows02,
  CASE_FORCE_COLUMNS,
  CASE_LABEL,
  caseEquations,
  caseForceCells,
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
  type CaseRow,
} from './results02';
import type {
  WallAssumption,
  WallCaseId,
  WallEarthThrustReport,
  WallRetainingCase,
  WallRetainingReport,
  WallSeismicMethod,
  WallSeismicTable,
  WallSheetPileReport,
} from './types';

function Equations({ ids }: { ids: readonly string[] }) {
  const refs = equationRefs02(ids).filter((eq) => eq.text !== '');
  if (refs.length === 0) return null;
  return (
    <ul className="wall-eqs" aria-label="Ecuaciones de este bloque">
      {refs.map((eq) => (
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

function HypothesisTable({ assumptions }: { assumptions: readonly WallAssumption[] }) {
  const rows = assumptionRows02(assumptions);
  return (
    <section className="wall-block" aria-labelledby="wall-hyp02">
      <h3 id="wall-hyp02">Hipótesis</h3>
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
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Sub text={row.label} />
                </td>
                <td className="num">
                  <Label text={row.value || NO_VALUE} />
                </td>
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
  );
}

function seismicEquations(methods: readonly WallSeismicMethod[]): string[] {
  return [
    ...(methods.includes('mononobe_okabe') ? ['EM-4'] : []),
    'EM-5',
    ...(methods.includes('seed_whitman') ? ['EM-6'] : []),
  ];
}

function SeismicSweep({ table }: { table: WallSeismicTable }) {
  const columns = seismicColumns(table.methods);
  const note = seismicKvNote(table.kv);
  return (
    <>
      <ValueTable caption="Magnitudes del barrido que no son por fila" rows={seismicStaticRows(table)} />
      <ScrollRegion name="Barrido sísmico por k_h">
        <table className="wall-table wall-seismic">
          <caption>
            <Sub text="Barrido sísmico por k_h (sin solución de Mononobe-Okabe: φ < ψ)" />
          </caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className={column.key === 'status' ? undefined : 'num'}>
                  <Sub text={column.label} />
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
      </ScrollRegion>
      <p className="wall-meta">
        <Sub text="El barrido sísmico informa empujes (ΔP_AE) y momentos, no un factor de seguridad sísmico." />
      </p>
      {note ? (
        <p className="wall-meta wall-note">
          <Sym text={note} />
        </p>
      ) : null}
    </>
  );
}

function WeightTable({ rows }: { rows: ReturnType<typeof weightTableRows> }) {
  return (
    <ScrollRegion name="Pesos y momentos por metro de muro">
      <table className="wall-table">
        <caption>
          <Label text="Pesos y momentos por metro de muro (MV-1)" />
        </caption>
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
    </ScrollRegion>
  );
}

function DiagramTable({ rows }: { rows: { name: string; z: string; p: string }[] }) {
  return (
    <ScrollRegion name="Presión neta, seis puntos">
      <table className="wall-table">
        <caption>
          <Label text="Presión neta, seis puntos (TV-9; presión positiva hacia la excavación)" />
        </caption>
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
    </ScrollRegion>
  );
}

// ── Por tipo ────────────────────────────────────────────────────────────────────────────────────────────────

/** Una fila de la tabla de casos: el nombre del caso es el botón que lo elige (`aria-pressed`). */
function CaseTableRow({ row, selected, onSelect }: { row: CaseRow; selected: boolean; onSelect: (id: WallCaseId) => void }) {
  return (
    <tr data-case={row.id} data-selected={selected ? 'yes' : undefined}>
      <td>
        <button type="button" className="wall-case-pick" aria-pressed={selected} onClick={() => onSelect(row.id)}>
          {row.label}
        </button>{' '}
        {row.isDefault ? <span className="wall-meta">(por omisión)</span> : null}
        {row.minSliding ? <span className="gs-chip wall-tag">mín. desliz.</span> : null}
        {row.minOverturning ? <span className="gs-chip wall-tag">mín. volc.</span> : null}
        {row.minSlidingWithout ? <span className="gs-chip wall-tag">mín. sin pasivo</span> : null}
      </td>
      <td className="num">{row.sliding}</td>
      <td className="num">{row.slidingWithoutPassive}</td>
      <td className="num">{row.overturning}</td>
    </tr>
  );
}

/** Tabla de casos: una fila por caso, en el orden del informe, con sus FS y las marcas de mínimo. */
function CaseTable({ cases, defaultCase, selected, onSelect }: { cases: readonly WallRetainingCase[]; defaultCase: WallCaseId; selected: string | null; onSelect: (id: WallCaseId) => void }) {
  const rows = caseRows(cases, defaultCase);
  return (
    <ScrollRegion name="Casos del informe, con sus FS">
      <table className="wall-table wall-cases">
        <caption>Casos del informe, en su orden. Pulse un caso para verlo en el HUD y en la figura.</caption>
        <thead>
          <tr>
            <th scope="col">Caso</th>
            <th scope="col" className="num">
              FS al deslizamiento
            </th>
            <th scope="col" className="num">
              Sin pasivo
            </th>
            <th scope="col" className="num">
              FS al volcamiento
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <CaseTableRow key={row.id} row={row} selected={selected === row.id} onSelect={onSelect} />
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** Fuerzas y momentos de cada caso (una fila por caso). */
function ForceTable({ cases }: { cases: readonly WallRetainingCase[] }) {
  return (
    <ScrollRegion name="Fuerzas de cada caso">
      <table className="wall-table">
        <caption>
          <Label text="Fuerzas y momentos de cada caso (kN/m; momentos en kN·m/m)" />
        </caption>
        <thead>
          <tr>
            <th scope="col">Caso</th>
            {CASE_FORCE_COLUMNS.map((col) => (
              <th key={col.key} scope="col" className="num">
                <Sym text={col.symbol} /> <span className="wall-unit">({col.unit})</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => (
            <tr key={c.id}>
              <td>{CASE_LABEL[c.id]}</td>
              {caseForceCells(c).map((value, i) => (
                <td key={i} className="num">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** Resultados del muro en voladizo: geometría, coeficientes, casos (con selección), fuerzas, sismo e hipótesis. */
export function RetainingResults({ report, selectedCase, onSelectCase, link }: { report: WallRetainingReport; selectedCase: string | null; onSelectCase: (id: string | null) => void; link?: FieldLink }) {
  const s = report.stability;
  const coulomb = s.cases.some((c) => c.id !== 'rankine');
  return (
    <div className="wall-result" data-kind="cantilever_retaining">
      <WarningList items={report.warnings} link={link} />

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

      <Block id="wall-r-3" title="3) Casos de equilibrio y FS estáticos" equations={caseEquations(s.cases)}>
        <div className="wall-case-bar">
          <button type="button" className="gs-btn" disabled={selectedCase === null} onClick={() => onSelectCase(null)}>
            Caso mínimo
          </button>
          <span className="wall-meta">
            {selectedCase === null ? 'Se muestra el caso con el FS más bajo.' : 'Se muestra el caso elegido. «Caso mínimo» vuelve al FS más bajo.'}
          </span>
        </div>
        <CaseTable cases={s.cases} defaultCase={s.default_case} selected={selectedCase} onSelect={onSelectCase} />
        <p className="wall-meta">
          FS estáticos: «mín.» marca, en cada FS, el caso con el menor valor (sin contacto no cuenta). El caso por omisión va marcado.
        </p>
      </Block>

      <Block id="wall-r-4" title="4) Fuerzas por caso" equations={[]}>
        <ForceTable cases={s.cases} />
      </Block>

      {report.seismic ? (
        <Block id="wall-r-5" title="5) Sismo: barrido de k_h" equations={seismicEquations(report.seismic.methods)}>
          <SeismicSweep table={report.seismic} />
        </Block>
      ) : null}

      <HypothesisTable assumptions={report.assumptions} />
    </div>
  );
}

/** Resultados del empuje sísmico: el barrido de k_h y las hipótesis. */
export function ThrustResults({ report, link }: { report: WallEarthThrustReport; link?: FieldLink }) {
  return (
    <div className="wall-result" data-kind="earth_thrust">
      <WarningList items={report.warnings} link={link} />
      <Block id="wall-e-1" title="1) Empuje sísmico: barrido de k_h" equations={seismicEquations(report.seismic.methods)}>
        <SeismicSweep table={report.seismic} />
      </Block>
      <HypothesisTable assumptions={report.assumptions} />
    </div>
  );
}

/** Resultados de la tablestaca: presiones, empotramiento, momento, presión neta y las hipótesis. */
export function SheetResults({ report, link }: { report: WallSheetPileReport; link?: FieldLink }) {
  const b = report.sheet_pile;
  return (
    <div className="wall-result" data-kind="cantilever_sheet_pile">
      <WarningList items={report.warnings} link={link} />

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
