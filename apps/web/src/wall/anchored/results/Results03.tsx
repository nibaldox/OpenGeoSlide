// Vista «Resultados» del muro continuo anclado (MB3-E9 E-5): las tablas del informe en el orden del contrato (`results03.ts` las arma y se prueban en Node), el levantamiento y las filas
// que no se pueden construir como avisos visibles, los avisos del motor con «Ir al campo» y las hipótesis con su fuente. Solo pinta.

import { useMemo, type ReactNode } from 'react';
import { PathLink, ScrollRegion, Sub } from '../../labels';
import { STALE_ERROR_TEXT } from '../../views/runModel';
import { ViewBody } from '../../views/ViewBody';
import { wallErrorTitle, type WallErrorView } from '../../format';
import { EngineText } from '../engineText';
import type { AnchoredViewProps } from '../module';
import type { AnchoredReport } from '../types03';
import './figures03.css';
import { docOf } from './profile03';
import { NUMERIC_CELL, SECTION_ORDER, SECTION_TITLES, regionName, resultsModel, type SectionModel, type TableModel } from './results03';

/** Una celda: texto con subíndices si trae símbolos propios («z_w»). La fuente de las hipótesis es texto del motor (MB3-E14 C1-1): va literal, con `EngineText`. */
const cell = (text: string): ReactNode => (text.includes('_') ? <Sub text={text} /> : text);

const SOURCE_COLUMN = 3;

function Table({ t }: { t: TableModel }) {
  return (
    <ScrollRegion name={regionName(t.caption)}>
      <table className="wall-table" data-testid={`wa03-table-${t.id}`}>
        <caption>{t.caption}</caption>
        <thead>
          <tr>
            {t.head.map((h, i) => (
              <th key={i} scope="col" className={t.numeric[i] ? 'num' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((row, r) => (
            <tr key={r}>
              {row.map((c, i) => (
                <td key={i} className={NUMERIC_CELL.test(c) && i > 0 ? 'num' : undefined} data-status={c.startsWith('No factible') || c.startsWith('Por debajo del mínimo') ? 'no' : undefined}>
                  {t.id === 'assumptions' && i === SOURCE_COLUMN ? <EngineText text={c} /> : cell(c)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function Block({ section, children }: { section: SectionModel | { id: string; title: string; alerts: string[]; notes: string[]; tables: TableModel[] }; children?: ReactNode }) {
  const id = `wa03-${section.id}`;
  return (
    <section className="wall-block" aria-labelledby={id} data-testid={`wa03-section-${section.id}`}>
      <h3 id={id}>{section.title}</h3>
      {section.alerts.map((a) => (
        <p key={a} className="wa03-alert" role="status" data-testid="wa03-alert">
          {a}
        </p>
      ))}
      {section.notes.map((n) => (
        <p key={n} className="wall-note">
          {n}
        </p>
      ))}
      {section.tables.map((t) => (
        <Table key={t.id} t={t} />
      ))}
      {children}
    </section>
  );
}

/** Los avisos del motor (MB3-E13 U-08): el texto tal cual lo escribe el motor, sin `Sub` ni mayúscula añadida, con sus identificadores en `<code>` y «Ir al campo» si la ruta se alcanza. */
function EngineWarnings({ items, link }: { items: AnchoredReport['warnings']; link: AnchoredViewProps['link'] }) {
  return (
    <ul className="wall-warnings" aria-label="Avisos del motor">
      {items.map((w, index) => (
        <li key={index}>
          {w.path ? (
            <>
              <PathLink path={w.path} link={link} />{' '}
            </>
          ) : null}
          <EngineText text={w.message} />
        </li>
      ))}
    </ul>
  );
}

/** Un error del motor o del documento, con «Ir al campo» si su ruta se alcanza. */
function ErrorNote({ view, link, stale }: { view: WallErrorView; link: AnchoredViewProps['link']; stale: boolean }) {
  return (
    <div className="banner banner-error" role="alert" data-testid="wall-error" title={wallErrorTitle(view)}>
      {view.kind === 'document' && view.path ? (
        <>
          <PathLink path={view.path} link={link} />
          {': '}
        </>
      ) : null}
      <EngineText text={view.message} />
      {stale ? (
        <p className="small" data-testid="wall-error-stale">
          {STALE_ERROR_TEXT}
        </p>
      ) : null}
    </div>
  );
}

export function Results03({ run, current, link }: AnchoredViewProps) {
  const text = run.kind === 'ok' ? run.text : '';
  const report = run.kind === 'ok' ? (run.report as unknown as AnchoredReport) : null;
  const sections = useMemo(() => (report === null ? [] : resultsModel(report, docOf(text))), [report, text]);
  if (run.kind === 'running') return <ViewBody name="Resultados" testId="wall-results"><p className="muted wall-view-note">Calculando…</p></ViewBody>;
  if (run.kind === 'error') return <ViewBody name="Resultados" testId="wall-results"><ErrorNote view={run.view} link={link} stale={!current} /></ViewBody>;
  if (report === null) return <ViewBody name="Resultados" testId="wall-results"><p className="muted wall-view-note">Sin resultados. Pulse «Calcular» para ver las tablas del documento.</p></ViewBody>;
  return (
    <ViewBody name="Resultados" testId="wall-results">
      <div className="wa03-results">
        {!current ? (
          <p className="banner" role="status" data-testid="wall-results-stale">
            Desactualizado: estas tablas son de una versión anterior del documento. Pulse «Calcular».
          </p>
        ) : null}
        {SECTION_ORDER.map((id) => {
          if (id === 'warnings') {
            return (
              <Block key={id} section={{ id, title: SECTION_TITLES[id], alerts: [], notes: [], tables: [] }}>
                {report.warnings.length === 0 ? <p className="muted small">El motor no emitió avisos.</p> : <EngineWarnings items={report.warnings} link={link} />}
              </Block>
            );
          }
          const section = sections.find((s) => s.id === id);
          return section ? <Block key={id} section={section} /> : null;
        })}
      </div>
    </ViewBody>
  );
}
