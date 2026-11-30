// MB-P3P · botón «Informe PDF» de la vista Informe (MB-E25.2): habilitado solo con un resultado al día, como «Informe (JSON)».
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { WallAnyReport } from '../types';
import { WallReportView } from './ReportView';
import type { WallExports, WallJsonEditor, WallRun, WallViewProps } from './types';

const json: WallJsonEditor = { text: '{}', error: null, onChange: () => undefined };
const okRun: WallRun = { kind: 'ok', revision: 1, report: { warnings: [] } as unknown as WallAnyReport, text: '{}' };

function markup(run: WallRun, exports: Partial<WallExports> = {}): string {
  const props: WallViewProps & { exports: WallExports; json: WallJsonEditor } = {
    kind: 'cantilever_retaining',
    doc: { meta: { title: 'Muro de prueba' } },
    run,
    current: run.kind === 'ok',
    selectedCase: null,
    onSelectCase: () => undefined,
    onGoToField: () => undefined,
    onViewChange: () => undefined,
    missingNotice: null,
    exports: { blocked: null, onReportJson: () => undefined, onReportPdf: () => undefined, onAlternativesCsv: null, ...exports },
    json,
  };
  return renderToStaticMarkup(createElement(WallReportView, props));
}

/** El `<button>` cuyo texto visible empieza por `label`, con su marcado completo. */
function button(html: string, label: string): string | null {
  for (const m of html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)) {
    if (m[0].replace(/<[^>]+>/g, '').trim().startsWith(label)) return m[0];
  }
  return null;
}

describe('botón «Informe PDF» de la vista Informe', () => {
  it('con un resultado al día está habilitado, junto al informe JSON', () => {
    const html = markup(okRun);
    const pdf = button(html, 'Informe PDF');
    expect(pdf).not.toBeNull();
    expect(pdf).not.toContain('disabled');
    expect(button(html, 'Informe (JSON)')).not.toBeNull();
  });

  it('sin resultado está deshabilitado, igual que el JSON, y dice por qué', () => {
    const blocked = 'Pulse «Calcular» antes de exportar.';
    const html = markup({ kind: 'idle' }, { blocked });
    expect(button(html, 'Informe PDF')).toContain('disabled');
    expect(button(html, 'Informe (JSON)')).toContain('disabled');
    expect(html).toContain(blocked);
  });

  it('con un resultado desactualizado está deshabilitado y lo dice', () => {
    const blocked = 'Hay cambios sin calcular: pulse «Calcular» antes de exportar.';
    const html = markup(okRun, { blocked });
    expect(button(html, 'Informe PDF')).toContain('disabled');
    expect(html).toContain(blocked);
  });

  it('mientras se genera, el botón dice «Generando…» y no admite otro clic', () => {
    const pdf = button(markup(okRun, { reportPdfBusy: true }), 'Generando…');
    expect(pdf).not.toBeNull();
    expect(pdf).toContain('disabled');
  });

  it('sin la acción del PDF (pruebas de componentes) no se pinta el botón', () => {
    expect(button(markup(okRun, { onReportPdf: undefined }), 'Informe PDF')).toBeNull();
  });
});
