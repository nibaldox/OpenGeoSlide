// MB-E20 (fase 2): el documento activo. Lógica pura de `appKind.ts`: el tipo que pide la URL, la query que lo refleja, el
// subtítulo de la cabecera, la detección de un `.ogw.json` y la coincidencia de los títulos con los del muro.
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLE_GROUPS } from './wall/examples';
import { KIND_TITLES } from './wall/form02';
import { WALL_KINDS } from './wall/types';
import {
  SLOPE_SUBTITLE,
  WALL_SUBTITLE,
  WALL_TYPE_TITLES,
  headerSubtitle,
  isWallDocumentText,
  kindFromSearch,
  searchForKind,
} from './appKind';

describe('kindFromSearch (la URL dice qué documento se abre)', () => {
  it('?herramienta=muros abre un muro, con o sin «?», y con otros parámetros', () => {
    expect(kindFromSearch('?herramienta=muros')).toBe('wall');
    expect(kindFromSearch('herramienta=muros')).toBe('wall');
    expect(kindFromSearch('?herramienta=muros&bench=1')).toBe('wall');
  });
  it('sin el parámetro, o con otro valor, abre un talud (los enlaces viejos siguen valiendo)', () => {
    expect(kindFromSearch('')).toBe('slope');
    expect(kindFromSearch('?')).toBe('slope');
    expect(kindFromSearch('?herramienta=otra')).toBe('slope');
    expect(kindFromSearch('?herramienta=MUROS')).toBe('slope');
  });
});

describe('searchForKind (la query que refleja el tipo activo)', () => {
  it('con un muro activo pone herramienta=muros; con un talud la quita; el resto de parámetros no se toca', () => {
    expect(searchForKind('', 'wall')).toBe('?herramienta=muros');
    expect(searchForKind('?herramienta=muros', 'slope')).toBe('');
    expect(searchForKind('?x=1&herramienta=muros', 'slope')).toBe('?x=1');
    expect(searchForKind('?x=1', 'wall')).toBe('?x=1&herramienta=muros');
    expect(searchForKind('?herramienta=muros', 'wall')).toBe('?herramienta=muros');
  });
  it('lo que se escribe y se lee sale igual: kindFromSearch(searchForKind(s, k)) === k', () => {
    for (const kind of ['slope', 'wall'] as const) {
      for (const s of ['', '?x=1', '?herramienta=muros', '?x=1&herramienta=muros']) {
        expect(kindFromSearch(searchForKind(s, kind))).toBe(kind);
      }
    }
  });
});

describe('subtítulo de la cabecera por documento', () => {
  it('el talud conserva su subtítulo de siempre', () => {
    expect(headerSubtitle('slope', undefined)).toBe(SLOPE_SUBTITLE);
    expect(headerSubtitle('slope', 'cantilever_retaining')).toBe('Estabilidad de taludes 2D · equilibrio límite');
  });
  it('el muro dice su tipo; sin tipo informado, solo «Diseño de muros»; un tipo no admitido se dice', () => {
    expect(headerSubtitle('wall', undefined)).toBe(WALL_SUBTITLE);
    expect(headerSubtitle('wall', 'cantilever_retaining')).toBe('Diseño de muros · Muro en voladizo');
    expect(headerSubtitle('wall', null)).toBe('Diseño de muros · Tipo no admitido');
    expect(headerSubtitle('wall', 'anchored_wall')).toBe('Diseño de muros · Muro continuo anclado'); // MB3-E-SEAM: la 0.3 ya es un tipo admitido
  });
  it('los títulos de la cabecera son los de la pestaña del muro (KIND_TITLES de wall/form02)', () => {
    for (const k of WALL_KINDS) expect(WALL_TYPE_TITLES[k]).toBe(KIND_TITLES[k]);
  });
});

describe('isWallDocumentText (qué se abre con «Abrir» desde el talud)', () => {
  const wall = (extra: Record<string, unknown>) => JSON.stringify({ units: 'SI', meta: { id: 'x' }, ...extra });

  it('un documento con format opengeoslide-wall es un muro, sea cual sea su versión o tipo', () => {
    expect(isWallDocumentText(wall({ format: 'opengeoslide-wall', version: '0.2', wall: { type: 'earth_thrust' } }))).toBe(true);
    expect(isWallDocumentText(wall({ format: 'opengeoslide-wall' }))).toBe(true);
  });
  it('sin format, lo decide wall.type con uno de los cuatro tipos', () => {
    for (const type of WALL_KINDS) expect(isWallDocumentText(wall({ wall: { type } }))).toBe(true);
    expect(isWallDocumentText(wall({ version: '0.3', wall: { type: 'anchored_wall' } }))).toBe(true);
    expect(isWallDocumentText(wall({ wall: { type: 'otro' } }))).toBe(false);
    expect(isWallDocumentText(wall({ wall: 'x' }))).toBe(false);
    expect(isWallDocumentText(wall({}))).toBe(false);
  });
  it('un talud (format opengeoslide) no es un muro, aunque tenga una clave wall', () => {
    expect(isWallDocumentText(wall({ format: 'opengeoslide', wall: { type: 'cantilever_retaining' } }))).toBe(false);
    expect(isWallDocumentText(JSON.stringify({ format: 'opengeoslide', version: '0.8', analysis: {} }))).toBe(false);
  });
  it('un texto que no es un objeto JSON no es un muro (el talud da su propio mensaje)', () => {
    expect(isWallDocumentText('')).toBe(false);
    expect(isWallDocumentText('{ no es json')).toBe(false);
    expect(isWallDocumentText('[]')).toBe(false);
    expect(isWallDocumentText('"texto"')).toBe(false);
    expect(isWallDocumentText('null')).toBe(false);
  });
  it('admite la marca de orden de bytes (BOM) como openOgsJson', () => {
    expect(isWallDocumentText('\uFEFF' + wall({ format: 'opengeoslide-wall' }))).toBe(true);
  });
  it('todos los ejemplos de muro publicados se reconocen como muro (los de la 0.3 llegan con load())', async () => {
    const examples = WALL_EXAMPLE_GROUPS.flatMap((g) => g.examples);
    expect(examples.length).toBeGreaterThan(0);
    for (const ex of examples) expect(isWallDocumentText(ex.load ? await ex.load() : ex.text)).toBe(true);
  });
});
