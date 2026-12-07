// PUL-1 · W-08: un puntero, o un aviso por su texto, que nombra `piezometric_line_before` lleva a la tabla de la línea de antes del desembalse rápido
// (`RapidDrawdownPanel`, un `data-path` por celda) y no al selector del método, que está en la misma tarjeta pero no es lo que hay que corregir.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../types';
import { newDoc } from './docTemplates';
import { issueTarget, issueTargetFor } from './issueNav';

const BEFORE = '/analysis/rapid_drawdown/piezometric_line_before';
const METHOD = '/analysis/rapid_drawdown/method';

/** `line`: los puntos de la línea de antes, o `null` si el campo falta; `withBlock`: si el modelo tiene `analysis.rapid_drawdown`. */
function doc(line: [number, number][] | null = [[0, 9], [30, 9], [60, 9]], withBlock = true): ModelDoc {
  const base = newDoc();
  const analysis = { ...base.analysis } as ModelDoc['analysis'];
  if (withBlock) analysis.rapid_drawdown = { method: 'duncan_3_stage', ...(line === null ? {} : { piezometric_line_before: line }) } as NonNullable<ModelDoc['analysis']['rapid_drawdown']>;
  return { ...base, version: '0.10', water: { unit_weight: 9.81, piezometric_line: [[0, 1], [60, 1]] }, analysis } as ModelDoc;
}

describe('el puntero de la línea de antes del desembalse', () => {
  it('sin punto, o con uno fuera de la tabla: la primera celda de la tabla', () => {
    expect(issueTarget(BEFORE, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/0/x` });
    expect(issueTarget(`${BEFORE}/9`, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/0/x` });
  });

  it('con el punto: su celda (x por omisión; el segundo elemento del punto es la y)', () => {
    expect(issueTarget(`${BEFORE}/2`, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/2/x` });
    expect(issueTarget(`${BEFORE}/1/0`, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/1/x` });
    expect(issueTarget(`${BEFORE}/1/1`, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/1/y` });
  });

  it('sin filas en la tabla (la línea falta) lleva al método, y sin el bloque, a la casilla', () => {
    expect(issueTarget(BEFORE, doc(null))).toMatchObject({ tab: 'analysis', fieldPath: METHOD });
    expect(issueTarget(BEFORE, doc([]))).toMatchObject({ tab: 'analysis', fieldPath: METHOD });
    expect(issueTarget(BEFORE, doc(null, false))).toMatchObject({ tab: 'analysis', fieldPath: '/analysis/rapid_drawdown' });
  });

  it('el resto del bloque sigue llevando al método', () => {
    expect(issueTarget('/analysis/rapid_drawdown', doc())).toMatchObject({ tab: 'analysis', fieldPath: METHOD });
    expect(issueTarget('/analysis/rapid_drawdown/method', doc())).toMatchObject({ tab: 'analysis', fieldPath: METHOD });
  });

  it('el `data-path` existe en el panel', () => {
    const source = readFileSync(fileURLToPath(new URL('../panels/RapidDrawdownPanel.tsx', import.meta.url)), 'utf8');
    expect(source).toContain('path={`/analysis/rapid_drawdown/piezometric_line_before/${i}/${axis}`}');
  });
});

describe('issueTargetFor: una incidencia que nombra la línea de antes', () => {
  const BELOW = 'analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = 30 (9 < 12): la línea de antes debe quedar por encima o al nivel de la de después';

  it('la incidencia local por puntero (editor.rapid_drawdown)', () => {
    expect(issueTargetFor({ code: 'editor.rapid_drawdown', path: BEFORE }, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/0/x` });
    expect(issueTargetFor({ code: 'editor.rapid_drawdown', path: `${BEFORE}/1` }, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/1/x` });
  });

  it('un aviso del motor sin puntero, por su texto', () => {
    expect(issueTargetFor({ code: 'InvalidModel', path: null, text: BELOW }, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/0/x` });
  });

  it('un puntero de colección (/analysis/rapid_drawdown) con el texto que nombra la línea de antes', () => {
    expect(issueTargetFor({ code: 'editor.rapid_drawdown', path: '/analysis/rapid_drawdown', text: BELOW }, doc())).toMatchObject({ tab: 'analysis', fieldPath: `${BEFORE}/0/x` });
  });

  it('un texto que no la nombra sigue llevando al método', () => {
    expect(issueTargetFor({ code: 'editor.rapid_drawdown', path: '/analysis/rapid_drawdown', text: 'analysis.rapid_drawdown.method es obligatorio' }, doc())).toMatchObject({ fieldPath: METHOD });
  });

  it('un puntero específico de otro campo manda sobre el texto', () => {
    expect(issueTargetFor({ code: 'editor.rapid_drawdown', path: METHOD, text: BELOW }, doc())).toMatchObject({ fieldPath: METHOD });
  });
});
