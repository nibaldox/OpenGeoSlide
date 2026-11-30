import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import { KIND_TITLES } from './form02';
import { newDocumentText, wallStart } from './start';
import { wallKind } from './types';

const craig = WALL_EXAMPLES.find((e) => e.file === 'craig_ejemplo_6_4')!;

describe('wallStart (MB-E20.3)', () => {
  it('sin initial, arranca con el ejemplo por omisión (como hasta ahora)', () => {
    const start = wallStart(undefined);
    expect(start.example).toBe(WALL_EXAMPLES[0].file);
    expect(start.fileName).toBeNull();
    expect(start.saved).toBe(true);
    expect(start.notice).toBeNull();
    expect(wallKind(start.doc)).toBe('soldier_pile_lagging');
  });

  it('un .ogw.json abierto arranca con su documento, saved, su nombre y su aviso', () => {
    const start = wallStart({ text: craig.text, fileName: 'mi-muro.ogw.json' });
    expect(wallKind(start.doc)).toBe('cantilever_retaining');
    expect(start.saved).toBe(true);
    expect(start.fileName).toBe('mi-muro.ogw.json');
    expect(start.example).toBe('');
    expect(start.notice).toBe('Documento abierto: mi-muro.ogw.json.');
  });

  it('un texto que es un ejemplo publicado (sin nombre) muestra ese ejemplo en el selector', () => {
    const start = wallStart({ text: craig.text, fileName: null });
    expect(start.example).toBe('craig_ejemplo_6_4');
    expect(start.fileName).toBeNull();
    expect(start.notice).toBeNull();
  });

  it('el mismo texto abierto como archivo no es un ejemplo: el selector queda en «nuevo o editado»', () => {
    expect(wallStart({ text: craig.text, fileName: 'craig.ogw.json' }).example).toBe('');
  });

  it('un documento nuevo del tipo pedido no tiene nombre, no está guardado y lo dice', () => {
    const start = wallStart({ newKind: 'cantilever_sheet_pile' });
    expect(wallKind(start.doc)).toBe('cantilever_sheet_pile');
    expect(start.saved).toBe(false);
    expect(start.fileName).toBeNull();
    expect(start.example).toBe('');
    expect(start.notice).toBe(`Documento nuevo de tipo «${KIND_TITLES.cantilever_sheet_pile}». Complete los 4 datos que faltan o abra un ejemplo desde «Archivo».`);
  });

  it('un documento nuevo nace con meta propia del tipo, sin el identificador del ejemplo (MB-E23.3)', () => {
    for (const kind of ['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile'] as const) {
      expect(wallStart({ newKind: kind }).doc.meta).toEqual({ id: 'muro-nuevo', title: KIND_TITLES[kind] });
    }
  });

  it('el aviso de un documento nuevo dice el tipo y los datos que faltan, con «el dato» si es uno (MB-E23.5)', () => {
    expect(newDocumentText('cantilever_retaining', 16)).toBe(
      'Documento nuevo de tipo «Muro en voladizo». Complete los 16 datos que faltan o abra un ejemplo desde «Archivo».',
    );
    expect(newDocumentText('cantilever_sheet_pile', 1)).toBe(
      'Documento nuevo de tipo «Tablestaca en voladizo». Complete el dato que falta o abra un ejemplo desde «Archivo».',
    );
  });

  it('un texto que no es de muro no se abre: arranca con el ejemplo y dice por qué', () => {
    const start = wallStart({ text: '{"format":"opengeoslide","meta":{"id":"V047a"}}', fileName: 'acads.ogs.json' });
    expect(start.example).toBe(WALL_EXAMPLES[0].file);
    expect(start.saved).toBe(true);
    expect(start.notice).toBe('«acads.ogs.json» es un talud (formato «opengeoslide»): ábralo en el editor de taludes.');
  });

  it('un JSON inválido arranca con el ejemplo y dice que no se abrió', () => {
    const start = wallStart({ text: '{', fileName: null });
    expect(start.example).toBe(WALL_EXAMPLES[0].file);
    expect(start.notice).toMatch(/^No se pudo abrir el documento: el texto no es un JSON válido: /);
  });
});
