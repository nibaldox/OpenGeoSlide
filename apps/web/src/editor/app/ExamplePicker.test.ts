// CM-WA: selector de ejemplos (ExamplePicker). Lógica pura con el catálogo real de `verification/cases` y el componente
// sobre el renderizador mínimo de `panels/hookHarness.ts` (estado y eventos de verdad, sin DOM).
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('../panels/hookHarness')).hookOverrides }));

import { loadBuiltinCases } from '../../cases';
import { WALL_EXAMPLE_GROUPS } from '../../wall/examples';
import { changeEvent, mount, type HostNode } from '../panels/hookHarness';
import {
  EXAMPLE_KINDS,
  EXAMPLE_SELECT_LABEL,
  ExamplePicker,
  FILTER_LABEL,
  FEATURED_EXAMPLES,
  M1_FEATURED_EXAMPLES,
  WALL_EXAMPLE_SELECT_LABEL,
  enterAction,
  exampleKind,
  featuredEntries,
  filterExamples,
  findWallExample,
  groupExamples,
  normalizeText,
  resultCountText,
} from './ExamplePicker';

const cases = loadBuiltinCases();
const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const featuredButtons = (m: ReturnType<typeof mount>): HostNode[] => m.nodes.filter((n) => n.type === 'button' && n.props.className === 'ex-feat');
const byId = (id: string) => cases.find((c) => c.caseData.id === id)!;

describe('catálogo y tipos', () => {
  it('cada caso cae en exactamente un grupo, en el orden de los tipos y sin grupos vacíos', () => {
    const groups = groupExamples(cases);
    const all = groups.flatMap((g) => g.entries.map((e) => e.key));
    expect(all).toHaveLength(cases.length);
    expect(new Set(all).size).toBe(cases.length);
    expect(groups.every((g) => g.entries.length > 0)).toBe(true);
    const order = EXAMPLE_KINDS.map((k) => k.id as string);
    const idx = groups.map((g) => order.indexOf(g.kind));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
    // Dentro de un grupo se conserva el orden del catálogo.
    for (const g of groups) expect(g.entries.map((e) => e.key)).toEqual(cases.filter((c) => g.entries.includes(c)).map((c) => c.key));
  });

  it('clasifica por el rasgo principal', () => {
    expect(exampleKind(byId('V001').caseData.model)).toBe('homogeneous');
    expect(exampleKind(byId('V003').caseData.model)).toBe('water');
    expect(exampleKind(byId('V002').caseData.model)).toBe('layered');
    expect(exampleKind(byId('V037').caseData.model)).toBe('reinforced');
    expect(exampleKind(byId('HAM1').caseData.model)).toBe('nonlinear');
    expect(exampleKind(byId('V001-nc').caseData.model)).toBe('noncircular');
    expect(exampleKind(byId('V048').caseData.model)).toBe('crack');
  });
});

describe('ejemplos destacados', () => {
  it('son de 6 a 8, existen en el catálogo, sin repetir, y cubren las clases pedidas', () => {
    expect(FEATURED_EXAMPLES.length).toBeGreaterThanOrEqual(6);
    expect(FEATURED_EXAMPLES.length).toBeLessThanOrEqual(8);
    const ids = FEATURED_EXAMPLES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Los de siempre existen todos; el de M1 (`M1_FEATURED_EXAMPLES`) es un ejemplo de demostración y va después (ver shellModel.v08.test.ts).
    const found = featuredEntries(cases).filter((f) => ids.includes(f.entry.caseData.id));
    expect(found.map((f) => f.entry.caseData.id)).toEqual(ids);
    const kinds = new Set(found.map((f) => exampleKind(f.entry.caseData.model)));
    for (const k of ['homogeneous', 'water', 'layered', 'reinforced', 'nonlinear', 'noncircular']) expect(kinds.has(k as never)).toBe(true);
    expect(found.every((f) => f.title.length > 0 && f.tag.length > 0)).toBe(true);
  });

  it('un id que no está en el catálogo no genera botón', () => {
    expect(featuredEntries(cases.filter((c) => c.caseData.id !== 'HAM1')).map((f) => f.entry.caseData.id)).not.toContain('HAM1');
  });
});

describe('filtro', () => {
  it('sin texto, todos; con texto, por id o título, sin distinguir mayúsculas ni acentos', () => {
    expect(filterExamples(cases, '')).toHaveLength(cases.length);
    expect(filterExamples(cases, '   ')).toHaveLength(cases.length);
    expect(filterExamples(cases, 'v001').map((c) => c.caseData.id)).toEqual(expect.arrayContaining(['V001', 'V001-nc']));
    expect(filterExamples(cases, 'TRACCION').map((c) => c.caseData.id)).toContain('V048');
    expect(filterExamples(cases, 'freático').map((c) => c.caseData.id)).toContain('V003');
    expect(filterExamples(cases, 'freatico').map((c) => c.caseData.id)).toContain('V003');
  });

  it('varias palabras: todas deben aparecer', () => {
    const r = filterExamples(cases, 'talud nivel freático');
    expect(r.length).toBeGreaterThan(0);
    expect(r.length).toBeLessThan(cases.length);
    expect(filterExamples(cases, 'V001 xyzzy')).toHaveLength(0);
  });

  it('normalizeText y el texto del conteo', () => {
    expect(normalizeText('Tracción ÁÉ')).toBe('traccion ae');
    // El total sale del catálogo real, que a su vez es el de verification/cases/INDEX.md: no hay un literal que fijar.
    const n = cases.length;
    expect(resultCountText(n, n)).toBe(`${n} ejemplos`);
    expect(resultCountText(3, n)).toBe(`3 de ${n} ejemplos`);
    expect(resultCountText(0, n)).toBe('Ningún ejemplo coincide con el filtro.');
  });

  it('Intro: abre el único resultado, pasa a la lista si hay varios y no hace nada sin resultados', () => {
    expect(enterAction([byId('V001')])).toEqual({ kind: 'open', key: byId('V001').key });
    expect(enterAction([byId('V001'), byId('V002')])).toEqual({ kind: 'list' });
    expect(enterAction([])).toEqual({ kind: 'none' });
  });
});

/** Evento de teclado con `preventDefault` y `stopPropagation` registrados. */
const kev = (key: string) => {
  const e = { key, ctrlKey: false, metaKey: false, defaultPrevented: false, stopped: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() { e.stopped = true; } };
  return e;
};

describe('componente', () => {
  const find = (m: ReturnType<typeof mount>, pred: (n: HostNode) => boolean): HostNode[] => m.nodes.filter(pred);
  const select = (m: ReturnType<typeof mount>) => m.byLabel(EXAMPLE_SELECT_LABEL);
  const filter = (m: ReturnType<typeof mount>) => m.nodes.find((n) => n.type === 'input')!;
  const options = (n: HostNode): HostNode[] => {
    const out: HostNode[] = [];
    const walk = (x: HostNode | string): void => {
      if (typeof x === 'string') return;
      if (x.type === 'option') out.push(x);
      x.children.forEach(walk);
    };
    walk(n);
    return out;
  };

  it('conserva el nombre accesible del control, con todos los casos una sola vez (más la opción vacía) y agrupados', () => {
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: () => undefined }));
    const sel = select(m);
    expect(sel.type).toBe('select');
    expect(options(sel)).toHaveLength(cases.length + 1);
    const groups = find(m, (n) => n.type === 'optgroup');
    expect(groups.length).toBeGreaterThan(3);
    expect(groups[0]!.props.label).toMatch(/^Con refuerzos o pilotes \(\d+\)$/);
    expect(m.text()).toContain('Ejemplos destacados');
    // Un botón por destacado presente en el catálogo: los de siempre y el de M1, que es un ejemplo de demostración (E18h §1).
    expect(find(m, (n) => n.type === 'button')).toHaveLength(featuredEntries(cases).length);
    expect(featuredEntries(cases)).toHaveLength(FEATURED_EXAMPLES.length + M1_FEATURED_EXAMPLES.length);
    expect(m.text()).toContain(`${cases.length} ejemplos`);
  });

  it('el campo de filtro tiene etiqueta, está enlazado a la lista y al conteo (región viva)', () => {
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: () => undefined }));
    const input = filter(m);
    const label = m.nodes.find((n) => n.type === 'label')!;
    expect(label.props.htmlFor).toBe(input.props.id);
    // RCM-B-11: el filtro tiene su propia etiqueta; «Todos los ejemplos, por tipo» queda como encabezado del bloque, no como etiqueta.
    expect(FILTER_LABEL).toBe('Filtrar ejemplos por id o título');
    expect(textOf(label)).toBe(FILTER_LABEL);
    const heading = m.nodes.find((n) => n.props.className === 'ex-heading' && textOf(n).includes('Todos los ejemplos, por tipo'))!;
    expect(heading.type).not.toBe('label');
    const all = m.nodes.find((n) => n.props.className === 'ex-all')!;
    expect(all.props['aria-labelledby']).toBe(heading.props.id);
    expect(m.nodes.filter((n) => n.type === 'label')).toHaveLength(1);
    expect(input.props.role).toBe('searchbox');
    expect(input.props['aria-controls']).toBe(select(m).props.id);
    const count = m.nodes.find((n) => n.props['data-testid'] === 'example-count')!;
    expect(count.props.role).toBe('status');
    expect(count.props['aria-live']).toBe('polite');
    expect(input.props['aria-describedby']).toContain(count.props.id);
  });

  // RCM-B-02 (WCAG 2.5.3, «Etiqueta en el nombre»): el nombre accesible de un botón destacado es su texto visible. Sin `aria-label`
  // ni contenido oculto, el nombre calculado del navegador (el contenido del botón) contiene lo que se ve.
  it('los botones destacados no sobrescriben su nombre: el texto visible es el nombre accesible', () => {
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: () => undefined }));
    const buttons = featuredButtons(m);
    const featured = featuredEntries(cases);
    expect(buttons).toHaveLength(featured.length);
    for (const [i, b] of buttons.entries()) {
      const f = featured[i]!;
      expect(b.props['aria-label'], f.entry.caseData.id).toBeUndefined();
      expect(b.props['aria-labelledby'], f.entry.caseData.id).toBeUndefined();
      const spans = b.children.filter((c): c is HostNode => typeof c !== 'string');
      expect(spans.some((sp) => sp.props['aria-hidden'] !== undefined), f.entry.caseData.id).toBe(false);
      // El nombre calculado: el contenido, con una sola separación entre etiqueta y título.
      const name = b.children.map(textOf).join('').replace(/\s+/g, ' ').trim();
      expect(name).toBe(`${f.tag} ${f.entry.caseData.id} · ${f.title}`);
    }
  });

  it('al escribir, filtra la lista, actualiza el conteo y oculta los destacados', () => {
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: () => undefined }));
    m.act(() => filter(m).props.onChange(changeEvent('freático')));
    const expected = filterExamples(cases, 'freático');
    expect(options(select(m))).toHaveLength(expected.length + 1);
    expect(m.text()).toContain(`${expected.length} de ${cases.length} ejemplos`);
    expect(m.text()).not.toContain('Ejemplos destacados');
    m.act(() => filter(m).props.onChange(changeEvent('zzzz')));
    expect(m.text()).toContain('Ningún ejemplo coincide con el filtro.');
    expect(select(m).props.disabled).toBe(true);
  });

  it('un botón destacado y la lista llaman a onOpen con la clave del caso y borran el filtro', () => {
    const opened: string[] = [];
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: (k: string) => void opened.push(k) }));
    m.act(() => featuredButtons(m).find((b) => textOf(b).includes('V003'))!.props.onClick());
    expect(opened).toEqual([byId('V003').key]);
    m.act(() => filter(m).props.onChange(changeEvent('V002')));
    m.act(() => select(m).props.onChange(changeEvent(byId('V002').key)));
    expect(opened).toEqual([byId('V003').key, byId('V002').key]);
    expect(filter(m).props.value).toBe('');
    m.act(() => select(m).props.onChange(changeEvent(''))); // la opción vacía no abre nada
    expect(opened).toHaveLength(2);
  });

  it('teclado en el filtro: Intro abre el único resultado; las flechas no llegan al menú; Esc borra el texto', () => {
    const opened: string[] = [];
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: (k: string) => void opened.push(k) }));
    const only = cases.find((c) => filterExamples(cases, c.caseData.id).length === 1)!;
    m.act(() => filter(m).props.onChange(changeEvent(only.caseData.id)));
    const enter = kev('Enter');
    m.act(() => filter(m).props.onKeyDown(enter));
    expect(opened).toEqual([only.key]);
    expect(enter.defaultPrevented).toBe(true);
    expect(enter.stopped).toBe(true);

    m.act(() => filter(m).props.onChange(changeEvent('talud')));
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      const e = kev(key);
      m.act(() => filter(m).props.onKeyDown(e));
      expect(e.stopped, key).toBe(true);
    }
    const esc = kev('Escape');
    m.act(() => filter(m).props.onKeyDown(esc));
    expect(filter(m).props.value).toBe('');
    expect(esc.stopped).toBe(true);
    // Con el campo vacío, Esc no se detiene: cierra el menú como siempre.
    const esc2 = kev('Escape');
    m.act(() => filter(m).props.onKeyDown(esc2));
    expect(esc2.stopped).toBe(false);
  });
});

describe('ejemplos de muro (MB-E20 punto 2)', () => {
  const wallGroups = WALL_EXAMPLE_GROUPS;
  const wallSelect = (m: ReturnType<typeof mount>) => m.byLabel(WALL_EXAMPLE_SELECT_LABEL);

  it('sin grupos de muro, el menú no tiene selector de muros (el de siempre)', () => {
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: () => undefined }));
    expect(m.nodes.filter((n) => n.type === 'select')).toHaveLength(1);
    expect(() => m.byLabel(WALL_EXAMPLE_SELECT_LABEL)).toThrow();
  });

  it('con grupos de muro, un selector propio con sus grupos (por tipo) y todos los ejemplos, sin mezclarse con los casos', () => {
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: () => undefined, wallGroups, onOpenWall: () => undefined }));
    const sel = wallSelect(m);
    expect(sel.type).toBe('select');
    const all = wallGroups.flatMap((g) => g.examples);
    const labels = (n: HostNode): string[] => {
      const out: string[] = [];
      const walk = (x: HostNode | string): void => {
        if (typeof x === 'string') return;
        if (x.type === 'option' && x.props.value !== '') out.push(String(x.props.value));
        x.children.forEach(walk);
      };
      walk(n);
      return out;
    };
    expect(labels(sel)).toEqual(all.map((e) => e.file));
    expect(m.text()).toContain('Ejemplos de muro');
    // El selector de casos sigue con sus casos y no lista ningún ejemplo de muro.
    expect(labels(m.byLabel(EXAMPLE_SELECT_LABEL))).not.toContain('fhwa_ejemplo_1');
  });

  it('elegir un ejemplo de muro llama a onOpenWall con ese ejemplo; la opción vacía no hace nada', () => {
    const picked: string[] = [];
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: () => undefined, wallGroups, onOpenWall: (ex: { file: string }) => picked.push(ex.file) }));
    m.act(() => wallSelect(m).props.onChange(changeEvent('sintetico_s1')));
    m.act(() => wallSelect(m).props.onChange(changeEvent('')));
    m.act(() => wallSelect(m).props.onChange(changeEvent('no_existe')));
    expect(picked).toEqual(['sintetico_s1']);
  });

  it('findWallExample encuentra un ejemplo por su nombre de archivo y no inventa ninguno', () => {
    expect(findWallExample(wallGroups, 'kramer_ejemplo_11_1')?.title).toBe('Kramer (1996), ejemplo 11.1');
    expect(findWallExample(wallGroups, '')).toBeUndefined();
    expect(findWallExample(wallGroups, 'no_existe')).toBeUndefined();
  });

  it('con la 0.3 diferida: el selector lista el grupo «Muro continuo anclado» y onOpenWall recibe un ejemplo con load y sin texto', () => {
    const picked: Array<{ file: string; load?: unknown; text?: unknown }> = [];
    const m = mount(() => createElement(ExamplePicker as never, { cases, onOpen: () => undefined, wallGroups, onOpenWall: (ex: { file: string }) => picked.push(ex) }));
    expect(m.nodes.some((n) => n.type === 'optgroup' && n.props.label === 'Muro continuo anclado')).toBe(true);
    m.act(() => wallSelect(m).props.onChange(changeEvent('mb3e_das_ejemplo_10_3')));
    expect(picked.map((p) => p.file)).toEqual(['mb3e_das_ejemplo_10_3']);
    expect(typeof picked[0]?.load).toBe('function');
    expect(picked[0]?.text).toBeUndefined();
  });
});

