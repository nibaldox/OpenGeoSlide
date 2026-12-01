// MB-E26.5: todos los campos numéricos del formulario usan la misma familia tipográfica. Los de `inputmode="decimal"` ya van
// en mono (`styles/fonts.css`); el de la lista de k_h («0,15; 0,3») no lo lleva (el teclado decimal no tiene «;») y se pintaba
// en la letra de la interfaz junto a k_v, que sí. Sin DOM: se renderiza con `renderToStaticMarkup`.

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../examples';
import { parseDocumentText, type Doc } from '../form';
import { wallSteps } from '../state/steps';
import { wallKind, type WallKind } from '../types';
import { WallForm } from '../WallForm';
import { WallForm02 } from '../WallForm02';

const css = readFileSync(new URL('../wall.css', import.meta.url), 'utf8');

function renderStep(kind: WallKind, doc: Doc, step: string): string {
  const ctx = { doc, issues: [], onSet: () => undefined };
  if (kind === 'soldier_pile_lagging') return renderToStaticMarkup(createElement(WallForm, { ctx, step }));
  return renderToStaticMarkup(createElement(WallForm02, { ctx, kind, step, onReplace: () => undefined }));
}

const attr = (tag: string, name: string): string | null => new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag)?.[1] ?? null;

describe('campos numéricos con la misma familia tipográfica (MB-E26.5)', () => {
  it('un campo con un número o una lista de números es de `inputmode` numérico o lleva `wall-input-num`', () => {
    const offenders: string[] = [];
    let checked = 0;
    for (const example of WALL_EXAMPLES) {
      const parsed = parseDocumentText(example.text);
      if (!parsed.ok) continue;
      const kind = wallKind(parsed.doc) as WallKind;
      for (const step of wallSteps(kind)) {
        for (const tag of renderStep(kind, parsed.doc, step.id).match(/<input\b[^>]*>/g) ?? []) {
          const value = attr(tag, 'value');
          if (attr(tag, 'type') !== 'text' || value === null || !/^[-−]?\d[\d.,; −-]*$/.test(value)) continue;
          checked += 1;
          const numeric = /^(decimal|numeric)$/.test(attr(tag, 'inputmode') ?? '');
          const marked = (attr(tag, 'class') ?? '').split(/\s+/).includes('wall-input-num');
          if (!numeric && !marked) offenders.push(`${example.file}/${step.id}: ${attr(tag, 'id')}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
    expect(offenders).toEqual([]);
  });

  it('`wall-input-num` es la familia mono de la interfaz, como `inputmode="decimal"`', () => {
    const rule = /\.wall-input-num\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('font-family: var(--ui-font-mono)');
    expect(rule).toContain('tabular-nums');
  });
});
