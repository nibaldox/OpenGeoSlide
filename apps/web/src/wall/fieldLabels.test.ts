import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import { setAt, type Doc } from './form';
import { skeletonOf, validateDocument } from './form02';
import { fieldId } from './formFields';
import { fieldLabelOf, labelledPaths } from './fieldLabels';
import { missingFields, wallSteps } from './state/steps';
import { wallKind, WALL_KINDS, type WallKind } from './types';
import { WallForm } from './WallForm';
import { WallForm02 } from './WallForm02';
import { Sub } from './labels';

// anchored_wall: sus pasos, rótulos y formulario son del chunk diferido (`wall/anchored/`); el núcleo no los tiene (MB3-E-SEAM paso 2).
const CORE_KINDS = WALL_KINDS.filter((k) => k !== 'anchored_wall');

// Una sola fuente de rótulos (MB-E23, punto 1): el formulario muestra en cada campo obligatorio el rótulo de
// `fieldLabelOf`, y la lista de faltantes lo mismo. Sin DOM: se renderiza el formulario con `renderToStaticMarkup`.

const examplesOf = (kind: WallKind): Doc[] =>
  WALL_EXAMPLES.map((e) => JSON.parse(e.text) as Doc).filter((doc) => wallKind(doc) === kind);

function renderStep(kind: WallKind, doc: Doc, step: string): string {
  const ctx = { doc, issues: validateDocument(doc), onSet: () => undefined };
  if (kind === 'soldier_pile_lagging') return renderToStaticMarkup(createElement(WallForm, { ctx, step }));
  return renderToStaticMarkup(createElement(WallForm02, { ctx, kind, step, onReplace: () => undefined }));
}

/** Rótulo con subíndices reales, como lo pinta el formulario (HTML): `γ_c` → «γ<sub>c</sub>». */
const subHtml = (text: string): string => renderToStaticMarkup(createElement(Sub, { text }));

/** HTML de la etiqueta de un campo del formulario (sin la unidad, que va en su `span`). */
function labelTextOf(markup: string, id: string): string | null {
  const match = new RegExp(`<label[^>]*for="${id}"[^>]*>([\\s\\S]*?)</label>`).exec(markup);
  if (!match) return null;
  return (match[1] ?? '').replace(/<span[\s\S]*?<\/span>/g, '').trim();
}

describe('rótulos de los campos obligatorios', () => {
  for (const kind of CORE_KINDS) {
    it(`${kind}: todo campo que puede faltar tiene rótulo (no se muestra la ruta)`, () => {
      for (const path of labelledPaths(kind)) {
        expect(fieldLabelOf(kind, path)).not.toBe(path);
        expect(fieldLabelOf(kind, path).trim()).not.toBe('');
      }
      const docs: Doc[] = [skeletonOf(kind), ...examplesOf(kind)];
      for (const example of examplesOf(kind)) {
        for (const path of labelledPaths(kind)) if (!path.includes('.list')) docs.push(setAt(example, path, undefined));
      }
      for (const doc of docs) {
        for (const field of missingFields(kind, doc)) {
          expect(field.label).not.toBe(field.path);
        }
      }
    });

    it(`${kind}: el formulario muestra el mismo rótulo que la lista en cada campo que falta`, () => {
      const docs: Doc[] = [skeletonOf(kind)];
      for (const example of examplesOf(kind)) {
        docs.push(setAt(example, 'stability.theories', undefined));
        for (const path of labelledPaths(kind)) if (!path.includes('.list')) docs.push(setAt(example, path, undefined));
      }
      let checked = 0;
      for (const doc of docs) {
        for (const field of missingFields(kind, doc)) {
          if (field.path === 'stability.theories') continue; // su rótulo es la leyenda del grupo, no un campo
          const markup = renderStep(kind, doc, field.step);
          const shown = labelTextOf(markup, fieldId(field.path));
          expect(shown, `${kind} ${field.path} en el paso ${field.step}`).toBe(subHtml(field.label));
          expect(shown).not.toMatch(/_/);
          checked += 1;
        }
      }
      expect(checked).toBeGreaterThan(0);
    });
  }

  it('la leyenda de las teorías es el rótulo de su grupo', () => {
    const doc = setAt(skeletonOf('cantilever_retaining'), 'stability.theories', []);
    expect(renderStep('cantilever_retaining', doc, 'teorias')).toContain(`<legend>${fieldLabelOf('cantilever_retaining', 'stability.theories')}</legend>`);
  });

  it('el orden de los pasos de la lista es el del tipo', () => {
    for (const kind of CORE_KINDS) {
      const order = wallSteps(kind).map((s) => s.id);
      const indexes = missingFields(kind, skeletonOf(kind)).map((f) => order.indexOf(f.step));
      expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
    }
  });
});
