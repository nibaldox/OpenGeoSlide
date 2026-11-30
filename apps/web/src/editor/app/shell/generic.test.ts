// Armazón genérico (MB-E18 punto 2). Primero, el HTML que hoy producen StepList, ViewTabs y ActionFoot con las props que
// les pasa EditorApp, fijado como texto en `generic.golden.json`: el editor no debe cambiar ni un carácter. `useId` sale
// igual en cada renderizado con `renderToStaticMarkup` (`_R_0_`), así que no hace falta normalizarlo.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STEP_ORDER, type StepState, type StepStatus } from '../shellModel';
import type { PanelTabId } from '../issueNav';
import { ActionFoot, CollapsedActions, ExportHint } from './ActionFoot';
import { StepList } from './StepList';
import { ViewTabs } from './ViewTabs';
import type { ViewId } from './views';

const golden = JSON.parse(readFileSync(new URL('./generic.golden.json', import.meta.url), 'utf8')) as Record<string, string>;

const noop = (): void => undefined;
const STATUSES: readonly StepStatus[] = ['done', 'error', 'draft', 'warn', 'optional', 'empty'];

/** Los diez pasos con los seis estados repartidos y algún error local. */
function states(): Record<PanelTabId, StepState> {
  const out = {} as Record<PanelTabId, StepState>;
  STEP_ORDER.forEach((id, i) => {
    out[id] = { summary: `Resumen ${i}`, status: STATUSES[i % STATUSES.length]!, errorCount: i % 3 === 1 ? 1 : 0 };
  });
  return out;
}

const check = { label: 'Comprobar', disabled: false, title: 'Ctrl+Intro', onCheck: noop };
const footBase = { check: { ...check, variant: 'foot' as const }, stale: false, busy: false, onCancel: noop, engineFailed: false, onRestartEngine: noop, reportBusy: false, reportDisabled: false, onReport: noop, hidden: false };

/** Las mismas props que pasa `EditorApp` en cada caso; el nombre es la clave del golden. */
const rendered: Record<string, () => string> = {
  list1: () => renderToStaticMarkup(createElement(StepList, { order: STEP_ORDER, states: states(), active: 'materials', onSelect: noop, children: createElement('p', null, 'cuerpo del panel') })),
  list2: () => renderToStaticMarkup(createElement(StepList, { order: STEP_ORDER, states: states(), active: 'project', onSelect: noop, children: null })),
  views_canvas: () => renderToStaticMarkup(createElement(ViewTabs, { view: 'canvas' as ViewId, onChange: noop })),
  views_results: () => renderToStaticMarkup(createElement(ViewTabs, { view: 'results' as ViewId, onChange: noop })),
  views_cases: () => renderToStaticMarkup(createElement(ViewTabs, { view: 'cases' as ViewId, onChange: noop })),
  views_report: () => renderToStaticMarkup(createElement(ViewTabs, { view: 'report' as ViewId, onChange: noop })),
  foot0: () => renderToStaticMarkup(createElement(ActionFoot, footBase)),
  foot1: () =>
    renderToStaticMarkup(
      createElement(ActionFoot, {
        ...footBase,
        check: { ...footBase.check, disabled: true, title: 'Pendiente', describedBy: 'ea-pending-drafts' },
        stale: true,
        reportTitle: 'Bloqueado',
        reportDescribedBy: 'ea-export-hint',
        reportDisabled: true,
        exportHint: 'Pulse «Comprobar»',
      }),
    ),
  foot2: () => renderToStaticMarkup(createElement(ActionFoot, { ...footBase, busy: true, engineFailed: true, reportBusy: true, reportDisabled: true, hidden: true })),
  collapsed0: () => renderToStaticMarkup(createElement(CollapsedActions, { check, busy: false, onCancel: noop, engineFailed: false, onRestartEngine: noop })),
  collapsed1: () => renderToStaticMarkup(createElement(CollapsedActions, { check, busy: true, onCancel: noop, engineFailed: true, onRestartEngine: noop })),
  hint: () => renderToStaticMarkup(createElement(ExportHint, { text: 'Pulse «Comprobar»' })),
};

describe('armazón del editor: HTML idéntico al de antes (golden, MB-E18 punto 2)', () => {
  it('el golden cubre todos los casos', () => {
    expect(Object.keys(golden).sort()).toEqual(Object.keys(rendered).sort());
  });
  for (const name of Object.keys(rendered)) {
    it(`${name} sale carácter por carácter igual`, () => {
      expect(rendered[name]!()).toBe(golden[name]);
    });
  }
});
