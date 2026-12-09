// Vista «Informe» (MB-E19 punto 6, MB-P1U2): título, contenido del informe, exportaciones (las mismas que el menú
// «Exportar», bloqueadas con su pista) y el editor JSON del documento («Documento .ogw.json»).

import { Sub } from '../labels';
import { getAt } from '../form';
import { IconDoc, IconPdf } from '../../ui/icons';
import { KIND_HUD_TITLE } from './runModel';
import { ViewBody } from './ViewBody';
import type { WallKind } from '../types';
import type { WallExports, WallJsonEditor, WallViewProps } from './types';

/** Lo que trae el informe de cada tipo, en el orden en que la vista «Resultados» lo muestra. */
const CONTENTS: Readonly<Record<WallKind, readonly string[]>> = {
  soldier_pile_lagging: ['Presiones y cargas', 'Anclajes por fila', 'Pilas y empotramiento', 'Barrido de alternativas', 'Hipótesis con su fuente'],
  cantilever_retaining: ['Geometría y pesos', 'Coeficientes de empuje y roce', 'Casos de equilibrio y FS', 'Fuerzas por caso', 'Sismo: barrido de k_h, si lo hay', 'Hipótesis con su fuente'],
  earth_thrust: ['Barrido sísmico por k_h', 'Hipótesis con su fuente'],
  cantilever_sheet_pile: ['Presiones', 'Empotramiento y largo', 'Momento máximo y residuos', 'Presión neta', 'Hipótesis con su fuente'],
  // El de la 0.3 lo da el módulo diferido (`AnchoredModule.contents`) por la prop `contents`.
  anchored_wall: [],
};

export function WallReportView(props: WallViewProps & { exports: WallExports; json: WallJsonEditor; contents?: readonly string[] }) {
  const { kind, doc, run, exports: ex, json, contents } = props;
  const title = getAt(doc, 'meta.title');
  const ready = run.kind === 'ok';
  const warnings = run.kind === 'ok' ? run.report.warnings.length : 0;
  const hint = ex.blocked;
  const pdfHint = ex.reportPdfBlocked ?? hint;
  return (
    <ViewBody name="Informe" testId="wall-report">
      <section className="gs-card ua-card wall-report-card" aria-labelledby="wall-report-title">
        <h3 id="wall-report-title">{typeof title === 'string' && title !== '' ? title : 'Informe sin título'}</h3>
        <p className="muted small">{KIND_HUD_TITLE[kind]}</p>
        <h4 className="wall-subhead">Contenido</h4>
        <ul className="wall-report-contents">
          {(contents ?? CONTENTS[kind]).map((item) => (
            <li key={item}>
              <Sub text={item} />
            </li>
          ))}
          {ready ? <li>Avisos del motor: {warnings}</li> : null}
        </ul>
        {ready ? null : <p className="muted small">El contenido se llena con el cálculo: pulse «Calcular».</p>}
        <div className="wall-report-actions">
          {ex.onReportPdf ? (
            <button
              type="button"
              className="gs-btn wall-report-pdf"
              disabled={pdfHint !== null || !ready || ex.reportPdfBusy === true}
              title={pdfHint ?? undefined}
              aria-describedby={hint !== null ? 'wall-export-hint' : undefined}
              onClick={ex.onReportPdf}
            >
              <IconPdf size={16} /> {ex.reportPdfBusy ? 'Generando…' : 'Informe PDF'}
            </button>
          ) : null}
          <button
            type="button"
            className="gs-btn"
            disabled={hint !== null || !ready}
            title={hint ?? undefined}
            aria-describedby={hint !== null ? 'wall-export-hint' : undefined}
            onClick={ex.onReportJson}
          >
            <IconDoc size={16} /> Informe (JSON)
          </button>
          {ex.onAlternativesCsv ? (
            <button type="button" className="gs-btn" disabled={hint !== null} title={hint ?? undefined} aria-describedby={hint !== null ? 'wall-export-hint' : undefined} onClick={ex.onAlternativesCsv}>
              {ex.alternativesLabel ?? 'Alternativas (CSV)'}
            </button>
          ) : null}
        </div>
        {hint !== null ? (
          <p id="wall-export-hint" className="wall-export-hint small">
            {hint}
          </p>
        ) : null}
      </section>

      <section className="gs-card ua-card wall-json-card" aria-labelledby="wall-json-title">
        <h3 id="wall-json-title">Documento .ogw.json</h3>
        <label htmlFor="wall-json-text" className="wall-meta">
          Texto del documento. Un JSON válido se aplica al escribir; uno inválido no cambia el documento.
        </label>
        <textarea
          id="wall-json-text"
          className="wall-json"
          value={json.text}
          onChange={(event) => json.onChange(event.target.value)}
          spellCheck={false}
          rows={22}
          aria-invalid={json.error !== null}
          aria-describedby={json.error !== null ? 'wall-json-error' : undefined}
        />
        {json.error !== null ? (
          <p id="wall-json-error" className="wall-error" role="alert">
            {json.error}
          </p>
        ) : null}
      </section>
    </ViewBody>
  );
}
