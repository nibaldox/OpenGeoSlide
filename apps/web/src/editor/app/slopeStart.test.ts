// MB-E22.2: con qué arranca el talud al llegar desde el muro. «Talud vacío» y «Talud simple…» arrancan con el modelo vacío
// (el segundo, con el diálogo abierto); un `.ogs.json` arranca con su texto; sin nada, el modelo inicial del editor.
import { describe, expect, it } from 'vitest';
import { slopeStart } from './slopeStart';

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
});
