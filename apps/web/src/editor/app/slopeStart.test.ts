// MB-E22.2: con qué arranca el talud al llegar desde el muro. «Talud vacío» y «Talud simple…» arrancan con el modelo vacío
// (el segundo, con el diálogo abierto); un `.ogs.json` arranca con su texto; sin nada, el modelo inicial del editor.
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../types';
import type { WallOrigin } from '../../bridge/wallToSlope';
import { WALL_EXAMPLES } from '../../wall/examples';
import { slopeStart, wallSlopeNotice } from './slopeStart';

describe('slopeStart (MB-E22.2: qué abre el talud al llegar)', () => {
  it('sin nada que llegue, el modelo inicial del editor', () => {
    expect(slopeStart(undefined)).toEqual({ from: 'initial' });
  });

  it('«Talud vacío» llega al modelo vacío, sin diálogo', () => {
    expect(slopeStart({ newSlope: 'empty' })).toEqual({ from: 'empty', simpleDialog: false });
  });

  it('«Talud simple…» llega al modelo vacío con el diálogo de talud simple abierto', () => {
    expect(slopeStart({ newSlope: 'simple' })).toEqual({ from: 'empty', simpleDialog: true });
  });

  it('un `.ogs.json` que llega del muro arranca con su texto y su nombre', () => {
    expect(slopeStart({ text: '{"format":"opengeoslide"}', fileName: 'acads1a.ogs.json' })).toEqual({
      from: 'file',
      text: '{"format":"opengeoslide"}',
      fileName: 'acads1a.ogs.json',
    });
  });

  it('«Revisar la estabilidad global…» llega con el talud armado, su origen y el aviso del contrato (MB-E27.3)', () => {
    const model = { format: 'opengeoslide', version: '0.3', meta: { id: 'estabilidad-global' }, materials: [], regions: [], analysis: {} } as unknown as ModelDoc;
    const origin: WallOrigin = { regions: '[]', rigid: [], foot: [0, 0], anchors: [] };
    expect(slopeStart({ fromWall: { kind: 'cantilever_retaining', model, origin, wallTitle: 'Craig' } })).toEqual({
      from: 'wall',
      model,
      origin,
      notice: 'Talud creado desde el muro «Craig» para revisar su estabilidad global: el muro es una región rígida y los anclajes, refuerzos. Pulse «Calcular».',
    });
  });

  it('MB-E32.4: con el texto del muro, el origen lleva el ejemplo del catálogo al que es igual (o null si no lo es)', () => {
    const model = { format: 'opengeoslide', version: '0.3', meta: { id: 'estabilidad-global' }, materials: [], regions: [], analysis: {} } as unknown as ModelDoc;
    const origin: WallOrigin = { regions: '[]', rigid: [], foot: [0, 0], anchors: [] };
    const fhwa = WALL_EXAMPLES.find((e) => e.file === 'fhwa_ejemplo_1')!;
    const start = (wallText: string) => slopeStart({ fromWall: { kind: 'soldier_pile_lagging', model, origin, wallTitle: 'FHWA' }, wallText });
    const canonical = start(fhwa.text);
    expect(canonical.from === 'wall' && canonical.origin).toEqual({ ...origin, example: 'fhwa_ejemplo_1' });
    const modified = start(fhwa.text.replace('"height": 10.0', '"height": 9.8'));
    expect(modified.from === 'wall' && modified.origin).toEqual({ ...origin, example: null });
  });

  it('el aviso lleva el título del muro tal cual, también con «_»', () => {
    expect(wallSlopeNotice('muro_1')).toContain('«muro_1»');
  });
});
