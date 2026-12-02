// «Buscar también superficies no circulares» (MB-E31.5, A-03, C-06): activa en el mismo modelo la búsqueda no circular del editor y quita Bishop.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openOgsJson } from '../../io/ogsJson';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { ModelDoc } from '../types';
import { NON_CIRCULAR_MAX_VERTICES, NON_CIRCULAR_SEEDS, canSearchNonCircular, nonCircularCommands } from './nonCircular';

const read = (name: string): ModelDoc => {
  const opened = openOgsJson(readFileSync(new URL(`../../bridge/fixtures/${name}`, import.meta.url), 'utf8'));
  return opened.doc!;
};
const withSearch = read('geo5_cap8_restringida.ogs.json'); // búsqueda circular con Bishop, Spencer y M-P (versión 0.5)
const fixed = read('geo5_cap8_fija.ogs.json'); // superficie fija: sin búsqueda

describe('nonCircularCommands', () => {
  it('se ofrece con una búsqueda circular y no con una superficie fija ni con la no circular ya activa', () => {
    expect(canSearchNonCircular(withSearch)).toBe(true);
    expect(canSearchNonCircular(fixed)).toBe(false);
    expect(nonCircularCommands(fixed)).toEqual([]);
    const store = createEditorStore(withSearch);
    for (const c of nonCircularCommands(withSearch)) store.dispatch(c);
    expect(canSearchNonCircular(store.getState().doc)).toBe(false);
    expect(nonCircularCommands(store.getState().doc)).toEqual([]);
  });

  it('activa non_circular con las semillas y los vértices por omisión, sube la versión a 0.6 y quita Bishop; el modelo queda sin errores locales', () => {
    const store = createEditorStore(withSearch);
    store.beginGesture('Búsqueda no circular');
    for (const c of nonCircularCommands(withSearch)) store.dispatch(c);
    store.endGesture();
    const doc = store.getState().doc;
    expect(doc.analysis.search?.non_circular).toEqual({ seeds: NON_CIRCULAR_SEEDS, max_vertices: NON_CIRCULAR_MAX_VERTICES });
    expect(doc.analysis.search).toMatchObject({ entry: [19.5, 40], exit: [0, 16.5], n_entry: 30 }); // las ventanas del puente no cambian
    expect(doc.analysis.methods).toEqual(['spencer', 'morgenstern_price']);
    expect(Number(doc.version)).toBeGreaterThanOrEqual(0.6);
    expect(validateLocal(doc).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('con Bishop como único método queda Spencer; sin Bishop los métodos no cambian', () => {
    const only = { ...withSearch, analysis: { ...withSearch.analysis, methods: ['bishop' as const] } };
    expect(nonCircularCommands(only)).toContainEqual({ type: 'analysis/patch', patch: { methods: ['spencer'] } });
    const noBishop = { ...withSearch, analysis: { ...withSearch.analysis, methods: ['morgenstern_price' as const] } };
    expect(nonCircularCommands(noBishop)).toHaveLength(1);
  });

  it('es un solo paso del historial: un Ctrl+Z repone la búsqueda circular y los tres métodos', () => {
    const store = createEditorStore(withSearch);
    const before = store.getState().history.past.length;
    store.beginGesture('Búsqueda no circular');
    for (const c of nonCircularCommands(withSearch)) store.dispatch(c);
    store.endGesture();
    expect(store.getState().history.past.length).toBe(before + 1);
    store.undo();
    expect(store.getState().doc.analysis.search?.non_circular).toBeUndefined();
    expect(store.getState().doc.analysis.methods).toEqual(['bishop', 'spencer', 'morgenstern_price']);
  });
});
