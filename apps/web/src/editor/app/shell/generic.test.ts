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

// Uso genérico (MB-E18 punto 2): otro tipo de documento con sus propios pasos, vistas y rótulos.

type WallStep = 'geo' | 'soil' | 'water' | 'seismic';
const WALL_ORDER: readonly WallStep[] = ['geo', 'soil', 'water', 'seismic'];
const WALL_LABELS: Record<WallStep, string> = { geo: 'Geometría', soil: 'Relleno y cimentación', water: 'Agua y sobrecarga', seismic: 'Sismo' };
const wallStates = (): Record<WallStep, StepState> => ({
  geo: { summary: '6,50 m · 0,40 m', status: 'done', errorCount: 0 },
  soil: { summary: '—', status: 'empty', errorCount: 0 },
  water: { summary: 'Opcional', status: 'optional', errorCount: 0 },
  seismic: { summary: 'Con avisos', status: 'warn', errorCount: 0 },
});

describe('StepList genérico (MB-E18 punto 2)', () => {
  const html = renderToStaticMarkup(
    createElement(StepList<WallStep>, {
      order: WALL_ORDER,
      states: wallStates(),
      active: 'soil',
      onSelect: noop,
      labels: WALL_LABELS,
      idPrefix: 'wa',
      ariaLabel: 'Pasos del muro',
      children: createElement('p', null, 'cuerpo del muro'),
    }),
  );
  it('tablist con el nombre propio y cuatro pestañas', () => {
    expect(html).toContain('role="tablist" aria-label="Pasos del muro" aria-orientation="vertical"');
    expect(html.match(/role="tab"/g)).toHaveLength(4);
  });
  it('ids con el prefijo: wa-tab-<id> y wa-tabpanel; ningún id ea-', () => {
    for (const id of WALL_ORDER) expect(html).toContain(`id="wa-tab-${id}"`);
    expect(html).toContain('id="wa-tabpanel" class="ua-panel" role="tabpanel" aria-labelledby="wa-tab-soil"');
    expect(html.match(/aria-controls="wa-tabpanel"/g)).toHaveLength(4);
    expect(html).not.toMatch(/id="ea-/); // las clases `ea-tab` son de estilo compartido; los `id` son los del prefijo
  });
  it('el panel cuelga del paso activo y el paso activo es el seleccionado', () => {
    expect(html).toMatch(/id="wa-tab-soil"[^>]*aria-selected="true"/);
    expect(html).toMatch(/id="wa-tab-geo"[^>]*aria-selected="false"/);
    expect(html).toMatch(/<div class="ua-step-row" role="presentation" data-active="true" style="order:2">/);
    expect(html).toContain('style="order:3"');
  });
  it('los rótulos son los del tipo (nombre accesible del botón)', () => {
    const names = [...html.matchAll(/<button[^>]*role="tab"[^>]*>(.*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, ''));
    expect(names).toEqual(['Geometría', 'Relleno y cimentación', 'Agua y sobrecarga', 'Sismo']);
    expect(html).toContain('>Con avisos<');
    expect(html).toContain('>Opcional<');
  });
  it('sin labels ni idPrefix, el tipo del editor sigue con sus valores por omisión', () => {
    const editor = renderToStaticMarkup(createElement(StepList, { order: STEP_ORDER, states: states(), active: 'geometry', onSelect: noop, children: null }));
    expect(editor).toContain('id="ea-tab-geometry"');
    expect(editor).toContain('aria-label="Paneles del modelo"');
    expect(editor).toContain('>Geometría<');
  });
});

describe('ViewTabs genérico (MB-E18 punto 2)', () => {
  type Vista = 'uno' | 'dos' | 'tres';
  const icon = (name: string) => (): ReturnType<typeof createElement> => createElement('svg', { 'data-icon': name });
  const views = [
    { id: 'uno' as const, tabId: 'wa-tab-uno', panelId: 'wa-panel-uno', label: 'Geometría', number: 1, icon: icon('planta') },
    { id: 'dos' as const, tabId: 'wa-tab-dos', panelId: 'wa-panel-dos', label: 'Resultados', number: 2, icon: icon('tabla') },
    { id: 'tres' as const, tabId: 'wa-tab-tres', panelId: 'wa-panel-tres', label: 'Informe', number: 3, icon: icon('pdf') },
  ];
  const html = renderToStaticMarkup(createElement(ViewTabs<Vista>, { view: 'dos', onChange: noop, views }));
  it('tres vistas propias con sus ids, paneles y números', () => {
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    expect(html).toMatch(/id="wa-tab-uno"[^>]*aria-controls="wa-panel-uno"/);
    expect(html).toMatch(/id="wa-tab-tres"[^>]*aria-controls="wa-panel-tres"/);
    expect(html).toMatch(/id="wa-tab-dos"[^>]*aria-selected="true"/);
    expect(html.match(/<span class="ua-view-n" aria-hidden="true">(\d)<\/span>/g)).toHaveLength(3);
  });
  it('cada pestaña lleva su ícono y el nombre accesible es su rótulo', () => {
    expect(html).toMatch(/<svg data-icon="planta"[\s\S]*?<span class="ua-view-label">Geometría<\/span>/);
    expect(html).toMatch(/<svg data-icon="tabla"[\s\S]*?<span class="ua-view-label">Resultados<\/span>/);
    expect(html).toMatch(/<svg data-icon="pdf"[\s\S]*?<span class="ua-view-label">Informe<\/span>/);
    expect(html).not.toContain('Casos de verificación');
  });
  it('sin views, las cuatro vistas del talud', () => {
    const editor = renderToStaticMarkup(createElement(ViewTabs, { view: 'canvas', onChange: noop }));
    expect(editor.match(/role="tab"/g)).toHaveLength(4);
    expect(editor).toContain('id="mode-edit"');
  });
});

describe('ActionFoot genérico (MB-E18 punto 2)', () => {
  const base = { check: { label: 'Calcular', disabled: false, title: 'Ctrl+Intro', onCheck: noop, variant: 'foot' as const }, stale: false, busy: false, onCancel: noop, engineFailed: false, onRestartEngine: noop, reportBusy: false, reportDisabled: false, onReport: noop, hidden: false };
  const own = { reportLabel: 'Informe', reportBusyLabel: 'Generando informe…', staleLabel: 'Hay cambios sin calcular el muro', ariaLabel: 'Cálculo del muro' };
  it('«Calcular», «Informe» y el aria-label propios', () => {
    const html = renderToStaticMarkup(createElement(ActionFoot, { ...base, ...own }));
    expect(html).toContain('aria-label="Cálculo del muro"');
    expect(html).toContain('<span>Calcular</span>');
    expect(html).toContain('<span>Informe</span>');
    expect(html).not.toContain('Informe PDF');
    expect(html).not.toContain('Cálculo e informe');
  });
  it('el aviso de resultado obsoleto y el de generación usan los rótulos propios', () => {
    const stale = renderToStaticMarkup(createElement(ActionFoot, { ...base, ...own, stale: true }));
    expect(stale).toContain('>Hay cambios sin calcular el muro<');
    const busy = renderToStaticMarkup(createElement(ActionFoot, { ...base, ...own, reportBusy: true }));
    expect(busy).toContain('<span>Generando informe…</span>');
    expect(busy).not.toContain('Generando…');
  });
});

describe('dependencias de los módulos genéricos (MB-E18 punto 2)', () => {
  it('ninguno de los tres importa el motor, el estado ni EditorApp en tiempo de ejecución', () => {
    for (const file of ['StepList.tsx', 'ViewTabs.tsx', 'ActionFoot.tsx']) {
      const src = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
      const runtime = [...src.matchAll(/^import (?!type )[^;]*from '([^']+)'/gm)].map((m) => m[1]!);
      for (const spec of runtime) expect(spec, `${file} → ${spec}`).not.toMatch(/EditorApp|state|engine|shellModel|issueNav|shortcuts/);
    }
  });
});
