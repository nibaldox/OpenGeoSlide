// Cada campo editable del formulario aparece en exactamente un paso (MB-E19 punto 3): para los siete ejemplos, los pasos de
// su tipo reparten los controles de campo sin repetir ninguno, y cada control queda en el paso dueño de su ruta. El `id` de
// un control es el de su ruta (`fieldId`), así que su dueño es el paso cuyo prefijo de ruta (el más largo) lo cubre: el mismo
// criterio que `stepOfPath`, aplicado a los `id` del DOM. Sin DOM: se renderiza con `renderToStaticMarkup`.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../examples';
import { parseDocumentText, type Doc, type Issue } from '../form';
import { validateDocument } from '../form02';
import { fieldId } from '../formFields';
import { wallStepRules, wallSteps } from '../state/steps';
import { wallKind, WALL_KINDS, type WallKind } from '../types';
import { WallForm } from '../WallForm';
import { WallForm02 } from '../WallForm02';

// anchored_wall: sus pasos, rótulos y formulario son del chunk diferido (`wall/anchored/`); el núcleo no los tiene (MB3-E-SEAM paso 2).
const CORE_KINDS = WALL_KINDS.filter((k) => k !== 'anchored_wall');

/** `id` de los controles de campo (`wf-<ruta>`); los encabezados de sección (`wf-sec-…`) no son campos. */
const ids = (markup: string): string[] => [...markup.matchAll(/<(?:input|select|textarea)[^>]* id="(wf-(?!sec-)[^"]+)"/g)].map((m) => m[1]!);

/** Pasos dueños de un control: los de la ruta más larga (`fieldId`) que es prefijo de su `id`. */
function ownersOf(kind: WallKind, id: string): string[] {
  let best: string[] = [];
  let bestLength = -1;
  for (const rule of wallStepRules(kind)) {
    for (const path of rule.paths) {
      const slug = fieldId(path);
      if (id !== slug && !id.startsWith(`${slug}-`)) continue;
      if (slug.length > bestLength) {
        best = [rule.id];
        bestLength = slug.length;
      } else if (slug.length === bestLength) best.push(rule.id);
    }
  }
  return best;
}

function examplesOf(kind: WallKind): Doc[] {
  return WALL_EXAMPLES.map((e) => parseDocumentText(e.text))
    .filter((p): p is { ok: true; doc: Doc } => p.ok)
    .map((p) => p.doc)
    .filter((doc) => wallKind(doc) === kind);
}

function renderStep(kind: WallKind, doc: Doc, issues: Issue[], step: string): string {
  const ctx = { doc, issues, onSet: () => undefined };
  if (kind === 'soldier_pile_lagging') return renderToStaticMarkup(createElement(WallForm, { ctx, step }));
  return renderToStaticMarkup(createElement(WallForm02, { ctx, kind, step, onReplace: () => undefined }));
}

describe('cada campo editable aparece en un solo paso (siete ejemplos)', () => {
  for (const kind of CORE_KINDS) {
    it(`${kind}: los pasos reparten los campos sin repetir ninguno`, () => {
      const steps = wallSteps(kind).map((s) => s.id);
      const docs = examplesOf(kind);
      expect(docs.length).toBeGreaterThan(0);
      for (const doc of docs) {
        const issues = validateDocument(doc);
        const seen = new Map<string, string>();
        for (const step of steps) {
          const rendered = ids(renderStep(kind, doc, issues, step));
          expect(rendered.length, `paso «${step}» sin campos`).toBeGreaterThan(0);
          for (const id of rendered) {
            const previous = seen.get(id);
            expect(previous, `campo ${id} aparece en «${previous}» y en «${step}»`).toBeUndefined();
            seen.set(id, step);
            expect(ownersOf(kind, id), `campo ${id} no es de su paso «${step}»`).toEqual([step]);
          }
        }
      }
    });
  }
});
