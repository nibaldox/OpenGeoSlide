// MB3-E15 E15-2: el error de una versión anterior. El chip dice «Resultados desactualizados» (`warn`) y el Lienzo y los
// Resultados marcan el error como de una versión anterior; con el documento sin cambios sigue «Error de cálculo».
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Doc } from '../form';
import { WallCanvasView } from './CanvasView';
import { WallResultsView } from './ResultsView';
import { WallAlternativesView } from './AlternativesView';
import { wallRunStatus } from './status';
import type { WallRun, WallViewProps } from './types';

const error: WallRun = { kind: 'error', revision: 1, fatal: false, view: { kind: 'text', message: 'algo falló' } };
const EXAMPLE = (name: string): Doc => JSON.parse(readFileSync(new URL(`../examples/${name}.ogw.json`, import.meta.url), 'utf8')) as Doc;
const props = (current: boolean): WallViewProps => ({
  kind: 'soldier_pile_lagging',
  doc: EXAMPLE('fhwa_ejemplo_1'),
  run: error,
  current,
  selectedCase: null,
  onSelectCase: () => undefined,
  onGoToField: () => undefined,
  onViewChange: () => undefined,
  missingNotice: null,
});

describe('chip con un error de una versión anterior (E15-2)', () => {
  it('con el documento cambiado dice «Resultados desactualizados», tono warn y el título del contrato', () => {
    expect(wallRunStatus(error, false)).toEqual({
      text: 'Resultados desactualizados',
      tone: 'warn',
      title: 'El error es de una versión anterior: pulse «Calcular»',
    });
  });
  it('manda aunque falten datos; con el documento sin cambios sigue «Error de cálculo» (nok)', () => {
    expect(wallRunStatus(error, false, ['Título']).text).toBe('Resultados desactualizados');
    expect(wallRunStatus(error, true, ['Título'])).toMatchObject({ text: 'Error de cálculo', tone: 'nok' });
    expect(wallRunStatus(error, true)).toMatchObject({ text: 'Error de cálculo', tone: 'nok' });
  });
  it('calculando manda sobre todo (aunque el documento haya cambiado)', () => {
    expect(wallRunStatus({ kind: 'running', revision: 1 }, false).text).toBe('Calculando…');
  });
});

describe('Lienzo y Resultados con un error de una versión anterior (E15-2)', () => {
  it('el Resultados marca el error como de una versión anterior solo si el documento cambió', () => {
    const stale = renderToStaticMarkup(createElement(WallResultsView, props(false)));
    expect(stale).toContain('data-testid="wall-error"');
    expect(stale).toContain('data-testid="wall-error-stale"');
    expect(stale).toContain('versión anterior');
    expect(renderToStaticMarkup(createElement(WallResultsView, props(true)))).not.toContain('wall-error-stale');
  });
  it('el Lienzo marca el error como de una versión anterior solo si el documento cambió', () => {
    const stale = renderToStaticMarkup(createElement(WallCanvasView, props(false)));
    expect(stale).toContain('data-testid="rs-engine-error"');
    expect(stale).toContain('data-testid="rs-error-stale"');
    expect(stale).toContain('versión anterior');
    expect(renderToStaticMarkup(createElement(WallCanvasView, props(true)))).not.toContain('rs-error-stale');
  });
  it('Alternativas (que comparte la nota del error) también lo marca', () => {
    const p = { ...props(false), kind: 'soldier_pile_lagging' as const };
    const alt = (current: boolean) => renderToStaticMarkup(createElement(WallAlternativesView, { ...p, current, exports: {} as never }));
    expect(alt(false)).toContain('wall-error-stale');
    expect(alt(true)).not.toContain('wall-error-stale');
  });
});
