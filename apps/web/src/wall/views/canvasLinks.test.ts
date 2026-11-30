// MB-P2E (punto 3): el HUD del muro tiene un solo enlace de resultados. La línea de avisos (con el conteo del motor) es
// texto: la vista Resultados del muro no tiene una sección de avisos con ancla enfocable, así que no hay a dónde llevarla.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { wallWasmBuilt } from '../realWasm';
import { realReport } from './testReports';
import { WallCanvasView } from './CanvasView';
import type { WallViewProps } from './types';
import type { Doc } from '../form';
import type { WallAnyReport } from '../types';

const EXAMPLE = (name: string): Doc => JSON.parse(readFileSync(new URL(`../examples/${name}.ogw.json`, import.meta.url), 'utf8')) as Doc;

describe.skipIf(!wallWasmBuilt)('HUD del muro: un solo enlace de resultados (MB-P2E, punto 3)', () => {
  it('con avisos del motor, la línea de avisos no lleva enlace y solo queda «Ver tabla de resultados»', async () => {
    const report = (await realReport('fhwa_ejemplo_1')) as WallAnyReport;
    expect(report.warnings.length).toBeGreaterThan(0);
    const props: WallViewProps = {
      kind: 'soldier_pile_lagging',
      doc: EXAMPLE('fhwa_ejemplo_1'),
      run: { kind: 'ok', revision: 1, report, text: '{}' },
      current: true,
      selectedCase: null,
      onSelectCase: () => undefined,
      onGoToField: () => undefined,
      onViewChange: () => undefined,
      missingNotice: null,
    };
    const html = renderToStaticMarkup(createElement(WallCanvasView, props));
    expect(html.split('Ver tabla de resultados').length - 1).toBe(1);
    expect(html).not.toContain('Ver en Resultados');
    expect(html).not.toContain('rs-advisories-link');
    const avisos = /<p class="rs-advisories small"[^>]*>([\s\S]*?)<\/p>/.exec(html);
    expect(avisos).not.toBeNull();
    expect(avisos?.[1]).toMatch(/\d+ avisos? del motor/);
    expect(avisos?.[1]).not.toContain('<button');
  });
});
