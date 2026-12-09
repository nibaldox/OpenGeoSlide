import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../examples';
import { fieldLabelOf, labelledPaths, subsectionOf } from '../fieldLabels';
import { setAt, type Doc } from '../form';
import { skeletonOf, validateDocument } from '../form02';
import { fieldId } from '../formFields';
import { missingFields } from '../state/steps';
import { wallKind, WALL_KINDS, type WallKind } from '../types';
import { WallForm } from '../WallForm';
import { WallForm02 } from '../WallForm02';
import { groupByStep, MissingNotice } from './MissingNotice';

// anchored_wall: sus pasos, rótulos y formulario son del chunk diferido (`wall/anchored/`); el núcleo no los tiene (MB3-E-SEAM paso 2).
const CORE_KINDS = WALL_KINDS.filter((k) => k !== 'anchored_wall');

// Faltantes sin ambigüedad (P2-Y, punto 2): en el aviso, dentro de cada paso, los faltantes se agrupan por la subsección
// del formulario («Estrato 1: relleno…», «Estrato 2: cimentación…»), y ningún rótulo se repite dentro de un mismo grupo.

const examplesOf = (kind: WallKind): Doc[] => WALL_EXAMPLES.map((e) => JSON.parse(e.text) as Doc).filter((doc) => wallKind(doc) === kind);

/** Documentos con faltantes de todas las formas: el nuevo, y cada ejemplo sin un campo o sin todos los rotulados. */
function docsOf(kind: WallKind): Doc[] {
  const docs: Doc[] = [skeletonOf(kind)];
  for (const example of examplesOf(kind)) {
    let blank = example;
    for (const path of labelledPaths(kind)) {
      if (path.includes('.list')) continue;
      docs.push(setAt(example, path, undefined));
      blank = setAt(blank, path, undefined);
    }
    docs.push(blank);
  }
  return docs;
}

function renderStep(kind: WallKind, doc: Doc, step: string): string {
  const ctx = { doc, issues: validateDocument(doc), onSet: () => undefined };
  if (kind === 'soldier_pile_lagging') return renderToStaticMarkup(createElement(WallForm, { ctx, step }));
  return renderToStaticMarkup(createElement(WallForm02, { ctx, kind, step, onReplace: () => undefined }));
}

describe('faltantes agrupados por subsección del formulario', () => {
  for (const kind of CORE_KINDS) {
    it(`${kind}: dentro de cada grupo (paso y subsección) los rótulos son únicos`, () => {
      let groupsSeen = 0;
      for (const doc of docsOf(kind)) {
        for (const step of groupByStep(missingFields(kind, doc))) {
          expect(step.sections.flatMap((s) => s.items)).toEqual(step.items); // el reparto no pierde ni reordena
          for (const section of step.sections) {
            const labels = section.items.map((f) => f.label);
            expect(new Set(labels).size, `${kind} · ${step.stepLabel} · ${section.title ?? '(sin subsección)'}: ${labels.join(' | ')}`).toBe(labels.length);
            groupsSeen += 1;
          }
        }
      }
      expect(groupsSeen).toBeGreaterThan(0);
    });
  }

  it('sin agrupar, el voladizo y el berlinés repiten rótulos en un mismo paso (la prueba de arriba protege algo)', () => {
    for (const kind of ['cantilever_retaining', 'soldier_pile_lagging'] as const) {
      const steps = groupByStep(missingFields(kind, skeletonOf(kind)));
      const repeated = steps.some((s) => new Set(s.items.map((f) => f.label)).size < s.items.length);
      expect(repeated, kind).toBe(true);
    }
  });

  it('voladizo nuevo: «Relleno y cimentación» sale en dos subsecciones con los nombres del formulario', () => {
    const step = groupByStep(missingFields('cantilever_retaining', skeletonOf('cantilever_retaining'))).find((s) => s.step === 'relleno');
    expect(step?.sections.map((s) => [s.title, s.items.map((f) => f.path)])).toEqual([
      [null, ['ground.front_cover']], // el campo suelto va primero: no se lee como parte del «Estrato 2»
      [
        'Estrato 1: relleno, detrás del muro',
        ['ground.backfill.unit_weight', 'ground.backfill.friction_angle', 'ground.backfill.cohesion'],
      ],
      [
        'Estrato 2: cimentación, bajo la base',
        ['ground.foundation.unit_weight', 'ground.foundation.friction_angle', 'ground.foundation.cohesion'],
      ],
    ]);
  });

  it('el aviso pinta el título de la subsección y los rótulos con subíndice real, nunca con guion bajo', () => {
    for (const kind of CORE_KINDS) {
      const missing = missingFields(kind, skeletonOf(kind));
      const markup = renderToStaticMarkup(createElement(MissingNotice, { missing, onGoToFirst: () => undefined }));
      const text = markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      expect(text, kind).not.toMatch(/[\p{L}\p{N}]_[\p{L}\p{N}]/u);
      for (const field of missing) {
        if (field.section !== undefined) expect(markup).toContain(`<p class="wall-missing-sub">${field.section}</p>`);
      }
    }
    const craig = missingFields('cantilever_retaining', skeletonOf('cantilever_retaining'));
    const markup = renderToStaticMarkup(createElement(MissingNotice, { missing: craig, onGoToFirst: () => undefined }));
    expect(markup).toContain('Peso unitario del concreto γ<sub>c</sub>');
  });

  it('el título de la subsección es el que el formulario muestra sobre esos campos', () => {
    for (const kind of CORE_KINDS) {
      for (const field of missingFields(kind, skeletonOf(kind))) {
        const expected = subsectionOf(kind, field.path);
        expect(field.section ?? null).toBe(expected);
        if (expected === null || field.path === 'stability.theories') continue;
        const markup = renderStep(kind, skeletonOf(kind), field.step);
        expect(markup, `${kind} ${field.path}`).toContain(`<p class="wall-subhead">${expected}</p>`);
        expect(markup).toContain(`id="${fieldId(field.path)}"`);
        expect(fieldLabelOf(kind, field.path)).toBe(field.label);
      }
    }
  });
});
