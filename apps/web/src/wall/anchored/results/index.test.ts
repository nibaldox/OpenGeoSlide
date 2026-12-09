// T2 · el objeto `results` que `module.ts` reúne con el editor: reemplaza al stub y cumple `AnchoredResults` con las piezas de esta carpeta.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Canvas03 } from './Canvas03';
import { caseNamed } from './fixtures.testutil';
import { results } from './index';
import { Results03 } from './Results03';
import { contents03, csv03, hud03, status03 } from './summary03';

describe('results (AnchoredResults)', () => {
  it('trae los seis miembros de la interfaz, ya no el stub «en construcción»', () => {
    expect(results.Canvas).toBe(Canvas03);
    expect(results.Results).toBe(Results03);
    expect(results.contents).toBe(contents03);
    expect(results.hud).toBe(hud03);
    expect(results.status).toBe(status03);
    expect(results.csv).toBe(csv03);
    const c = caseNamed('fhwa_ejemplo_1');
    const props = {
      kind: 'anchored_wall' as const,
      doc: c.doc as never,
      run: { kind: 'ok' as const, revision: 1, report: c.report as never, text: c.text },
      current: true,
      selectedCase: null,
      onSelectCase: () => undefined,
      onGoToField: () => undefined,
      onViewChange: () => undefined,
      missingNotice: null,
      link: { reachable: () => true, go: () => undefined },
    };
    for (const view of [results.Canvas, results.Results]) expect(renderToStaticMarkup(createElement(view, props))).not.toContain('en construcción');
  });
  it('el CSV conserva el rótulo y el nombre del stub (E9 E-5)', () => {
    expect(results.csv.label).toBe('Cargas por anclaje (CSV)');
    expect(results.csv.fileName({ meta: { id: 'Muro 7' } })).toBe('muro-7-cargas.csv');
  });
});
