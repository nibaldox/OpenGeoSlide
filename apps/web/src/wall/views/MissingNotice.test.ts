import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MissingField } from '../state/steps';
import { groupByStep, MissingNotice, missingHeadingText } from './MissingNotice';

// Aviso de «Calcular» con datos que faltan (MB-E23, punto 3 y corrección de P2-F): el encabezado, la lista agrupada por
// paso (solo rótulos visibles; la ruta JSON en `title`) y el botón.

const field = (step: string, stepLabel: string, path: string, label: string): MissingField => ({ step, stepLabel, path, label });

const list: MissingField[] = [
  field('geometria', 'Geometría', 'meta.id', 'Identificador'),
  field('geometria', 'Geometría', 'wall.unit_weight', 'Peso unitario del concreto γ_c'),
  field('relleno', 'Relleno y cimentación', 'ground.foundation.unit_weight', 'Peso unitario γ'),
];

/** Texto visible: sin etiquetas ni atributos (lo que lee el usuario, no el `title`). */
const visible = (markup: string): string => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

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

  it('pinta el encabezado en región viva, los rótulos y el botón «Ir al primer dato que falta»', () => {
    const markup = renderToStaticMarkup(createElement(MissingNotice, { missing: list, onGoToFirst: () => undefined }));
    expect(markup).toContain('role="status"');
    expect(markup).toContain('Faltan 3 datos para calcular:');
    expect(markup).toContain('Geometría');
    expect(markup).toContain('Relleno y cimentación');
    expect(markup).toContain('Ir al primer dato que falta');
    expect(markup).not.toMatch(/missing field|unknown field|invalid type|expected/);
  });

  it('en el texto visible no aparece ninguna ruta JSON: solo los rótulos; la ruta va en el title del ítem', () => {
    const markup = renderToStaticMarkup(createElement(MissingNotice, { missing: list, onGoToFirst: () => undefined }));
    expect(visible(markup)).not.toMatch(/\b(wall|ground|meta|interface|seismic|stability|anchors|pile|optimization|design)\.[a-z_]/);
    expect(visible(markup)).toContain('Peso unitario del concreto γ');
    expect(markup).toContain('<li title="wall.unit_weight">');
    expect(markup).not.toContain('<code>');
  });

  it('los grupos van en columnas (dos en el HUD de 640 px) y el aviso no tiene región propia ni altura fija', () => {
    const markup = renderToStaticMarkup(createElement(MissingNotice, { missing: list, onGoToFirst: () => undefined }));
    expect(markup).toContain('class="wall-missing-groups"');
    expect(markup).not.toMatch(/role="region"/);
  });
});
