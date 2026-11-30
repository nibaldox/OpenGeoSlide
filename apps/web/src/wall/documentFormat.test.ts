import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import { SLOPE_FORMAT, WALL_FORMAT, detectDocumentFormat, notWallNotice, type NotWall } from './documentFormat';

const wallDoc = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ format: WALL_FORMAT, version: '0.2', meta: { id: 'm', title: 'Muro' }, wall: { type: 'cantilever_retaining' }, ...extra });

describe('detectDocumentFormat (MB-E20.2)', () => {
  it('un documento con format «opengeoslide-wall» es un muro, con su tipo o sin reconocer', () => {
    const detected = detectDocumentFormat(wallDoc());
    expect(detected.kind).toBe('wall');
    expect(detectDocumentFormat(JSON.stringify({ format: WALL_FORMAT, wall: { type: 'otro' } })).kind).toBe('wall');
  });

  it('sin format, un wall.type conocido hace un muro', () => {
    const text = JSON.stringify({ wall: { type: 'earth_thrust' }, meta: { id: 'k' } });
    expect(detectDocumentFormat(text)).toMatchObject({ kind: 'wall' });
  });

  it('sin format y con un wall.type que no existe, el formato es «(sin formato)»', () => {
    expect(detectDocumentFormat(JSON.stringify({ wall: { type: 'raro' } }))).toEqual({ kind: 'unknown', format: '(sin formato)' });
    expect(detectDocumentFormat(JSON.stringify({ meta: { id: 'x' } }))).toEqual({ kind: 'unknown', format: '(sin formato)' });
  });

  it('format «opengeoslide» es un talud (.ogs.json), también con el resto del documento', () => {
    const text = JSON.stringify({ format: SLOPE_FORMAT, version: '0.1', meta: { id: 'V047a' }, regions: [] });
    const detected = detectDocumentFormat(text);
    expect(detected.kind).toBe('slope');
    if (detected.kind === 'slope') expect(detected.doc.format).toBe(SLOPE_FORMAT);
  });

  it('otro formato es desconocido, y el mensaje lleva su nombre y los dos formatos que se admiten', () => {
    const detected = detectDocumentFormat(JSON.stringify({ format: 'otro-formato' }));
    expect(detected).toEqual({ kind: 'unknown', format: 'otro-formato' });
    const notice = notWallNotice('extraño.json', detected as NotWall);
    expect(notice).toContain('«extraño.json»');
    expect(notice).toContain('«otro-formato»');
    expect(notice).toContain(WALL_FORMAT);
    expect(notice).toContain(SLOPE_FORMAT);
  });

  it('un format que no es texto se nombra con su JSON', () => {
    expect(detectDocumentFormat(JSON.stringify({ format: 3 }))).toEqual({ kind: 'unknown', format: '3' });
  });

  it('un texto que no es JSON o no es un objeto es inválido, con su motivo', () => {
    const bad = detectDocumentFormat('{ no es json');
    expect(bad.kind).toBe('invalid');
    if (bad.kind === 'invalid') expect(bad.message).toMatch(/^el texto no es un JSON válido: /);
    expect(detectDocumentFormat('[1, 2]')).toEqual({ kind: 'invalid', message: 'el documento debe ser un objeto JSON' });
  });

  it('los siete ejemplos de muro son muros', () => {
    for (const entry of WALL_EXAMPLES) expect(detectDocumentFormat(entry.text).kind, entry.file).toBe('wall');
  });
});

describe('notWallNotice', () => {
  it('un talud va al editor de taludes, con su nombre si lo tiene', () => {
    const text = JSON.stringify({ format: SLOPE_FORMAT });
    const detected = detectDocumentFormat(text) as NotWall;
    expect(notWallNotice('acads1a.ogs.json', detected)).toBe(
      '«acads1a.ogs.json» es un talud (formato «opengeoslide»): ábralo en el editor de taludes.',
    );
    expect(notWallNotice(null, detected)).toBe('El documento es un talud (formato «opengeoslide»): ábralo en el editor de taludes.');
  });

  it('un JSON inválido dice por qué no se abrió, con el nombre del archivo', () => {
    const detected = detectDocumentFormat('{') as NotWall;
    expect(notWallNotice('roto.ogw.json', detected)).toMatch(/^No se pudo abrir «roto\.ogw\.json»: el texto no es un JSON válido: .+\.$/);
  });

  it('sin nombre de archivo, habla del documento', () => {
    const detected = detectDocumentFormat(JSON.stringify({ format: 'x' })) as NotWall;
    expect(notWallNotice(null, detected)).toMatch(/^No se pudo abrir el documento: el formato «x» no es de OpenGeoSlide/);
  });
});
