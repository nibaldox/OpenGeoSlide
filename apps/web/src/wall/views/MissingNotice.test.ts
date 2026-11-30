import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MissingField } from '../state/steps';
import { groupByStep, MissingNotice, missingHeadingText } from './MissingNotice';

// Aviso de «Calcular» con datos que faltan (MB-E23, punto 3): el encabezado, la lista agrupada por paso y el botón.

const field = (step: string, stepLabel: string, path: string, label: string): MissingField => ({ step, stepLabel, path, label });

const list: MissingField[] = [
  field('geometria', 'Geometría', 'meta.id', 'Identificador'),
  field('geometria', 'Geometría', 'wall.unit_weight', 'Peso unitario del concreto γ_c'),
  field('relleno', 'Relleno y cimentación', 'ground.foundation.unit_weight', 'Peso unitario γ'),
];

describe('aviso de datos que faltan', () => {
  it('el encabezado dice cuántos y en singular con uno', () => {
    expect(missingHeadingText(3)).toBe('Faltan 3 datos para calcular:');
    expect(missingHeadingText(1)).toBe('Falta 1 dato para calcular:');
  });

  it('agrupa por paso, en el orden de la lista', () => {
    const groups = groupByStep(list);
    expect(groups.map((g) => [g.step, g.items.map((i) => i.path)])).toEqual([
      ['geometria', ['meta.id', 'wall.unit_weight']],
      ['relleno', ['ground.foundation.unit_weight']],
    ]);
  });

  it('pinta el encabezado en región viva, los rótulos con su ruta y el botón «Ir al primer dato que falta»', () => {
    const markup = renderToStaticMarkup(createElement(MissingNotice, { missing: list, onGoToFirst: () => undefined }));
    expect(markup).toContain('role="status"');
    expect(markup).toContain('Faltan 3 datos para calcular:');
    expect(markup).toContain('Geometría');
    expect(markup).toContain('Relleno y cimentación');
    expect(markup).toContain('<code>meta.id</code>');
    expect(markup).toContain('Ir al primer dato que falta');
    expect(markup).not.toMatch(/missing field|unknown field|invalid type|expected/);
  });
});
