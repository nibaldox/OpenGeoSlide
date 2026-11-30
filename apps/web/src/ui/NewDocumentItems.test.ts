// Bloque «Nuevo» del menú «Archivo», igual en el talud y en el muro (MB-E22.1): rótulo «Nuevo» (sección, no botón), «Talud vacío»
// con su nota, «Talud simple…» y «Muro», un disclosure con `aria-expanded` que despliega los cuatro tipos sin «Nuevo:».
// Prueba con el renderizador mínimo de `panels/hookHarness.ts` (estado y eventos reales, sin DOM).
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('../editor/panels/hookHarness')).hookOverrides }));

import { WALL_TYPE_TITLES } from '../appKind';
import { mount, type HostNode } from '../editor/panels/hookHarness';
import { WALL_KINDS } from '../wall/types';
import { NewDocumentItems } from './NewDocumentItems';

const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const buttons = (m: ReturnType<typeof mount>): HostNode[] => m.nodes.filter((n) => n.type === 'button');
const names = (m: ReturnType<typeof mount>): string[] => buttons(m).map((b) => textOf(b).trim());
const disclosure = (m: ReturnType<typeof mount>): HostNode => buttons(m).find((b) => textOf(b).trim() === 'Muro')!;
const typeButton = (m: ReturnType<typeof mount>, title: string): HostNode => buttons(m).find((b) => textOf(b).trim() === title)!;
const stop = { stopPropagation: () => undefined };

const handlers = () => {
  const calls: string[] = [];
  return {
    calls,
    props: {
      onEmptySlope: () => calls.push('empty'),
      onSimpleSlope: () => calls.push('simple'),
      onNewWall: (k: string) => calls.push(`wall:${k}`),
    },
  };
};

describe('NewDocumentItems: bloque «Nuevo» (MB-E22.1)', () => {
  it('orden y nombres: «Talud vacío», «Talud simple…», «Muro»; el rótulo «Nuevo» es de un grupo, no un botón', () => {
    const h = handlers();
    const m = mount(() => createElement(NewDocumentItems as never, h.props));
    expect(names(m)).toEqual(['Talud vacío', 'Talud simple…', 'Muro']);
    const group = m.nodes.find((n) => n.props.role === 'group' && typeof n.props['aria-labelledby'] === 'string');
    expect(group).toBeDefined();
    const label = m.nodes.find((n) => n.props.id === group!.props['aria-labelledby']);
    expect(label?.type).toBe('span');
    expect(textOf(label!).trim()).toBe('Nuevo');
  });

  it('«Talud vacío» tiene la nota «sin regiones, para dibujarlas» como descripción', () => {
    const h = handlers();
    const m = mount(() => createElement(NewDocumentItems as never, h.props));
    const empty = buttons(m)[0]!;
    const note = m.nodes.find((n) => n.props.id === empty.props['aria-describedby']);
    expect(note).toBeDefined();
    expect(textOf(note!).trim()).toBe('sin regiones, para dibujarlas');
  });

  it('plegado al principio: «Muro» dice aria-expanded=false y no hay tipos en el DOM', () => {
    const h = handlers();
    const m = mount(() => createElement(NewDocumentItems as never, h.props));
    expect(disclosure(m).props['aria-expanded']).toBe(false);
    expect(names(m)).not.toContain(WALL_TYPE_TITLES.cantilever_retaining);
  });

  it('«Muro» despliega los cuatro tipos en orden, con su título sin «Nuevo:»; el clic no se propaga', () => {
    const h = handlers();
    const m = mount(() => createElement(NewDocumentItems as never, h.props));
    let stopped = false;
    m.act(() =>
      disclosure(m).props.onClick({
        stopPropagation: () => {
          stopped = true;
        },
      }),
    );
    expect(disclosure(m).props['aria-expanded']).toBe(true);
    expect(names(m).slice(3)).toEqual(WALL_KINDS.map((k) => WALL_TYPE_TITLES[k]));
    expect(names(m).join('|')).not.toMatch(/Nuevo:/);
    expect(stopped).toBe(true);
  });

  it('los tipos van en un grupo «Tipo de muro» dentro del bloque', () => {
    const h = handlers();
    const m = mount(() => createElement(NewDocumentItems as never, h.props));
    m.act(() => disclosure(m).props.onClick(stop));
    const kinds = m.nodes.find((n) => n.props.role === 'group' && n.props['aria-label'] === 'Tipo de muro');
    expect(kinds).toBeDefined();
  });

  it('cada botón llama a su acción: talud vacío, talud simple y un tipo de muro con su clave', () => {
    const h = handlers();
    const m = mount(() => createElement(NewDocumentItems as never, h.props));
    m.act(() => typeButton(m, 'Talud vacío').props.onClick());
    m.act(() => typeButton(m, 'Talud simple…').props.onClick());
    m.act(() => disclosure(m).props.onClick(stop));
    m.act(() => typeButton(m, WALL_TYPE_TITLES.cantilever_retaining).props.onClick());
    expect(h.calls).toEqual(['empty', 'simple', 'wall:cantilever_retaining']);
  });

  it('«Muro» vuelve a plegar la lista con un segundo clic', () => {
    const h = handlers();
    const m = mount(() => createElement(NewDocumentItems as never, h.props));
    m.act(() => disclosure(m).props.onClick(stop));
    m.act(() => disclosure(m).props.onClick(stop));
    expect(disclosure(m).props['aria-expanded']).toBe(false);
    expect(names(m)).toEqual(['Talud vacío', 'Talud simple…', 'Muro']);
  });

  it('sin `onNewWall` (talud sin herramienta de muros), no hay «Muro»', () => {
    const m = mount(() => createElement(NewDocumentItems as never, { onEmptySlope: () => undefined, onSimpleSlope: () => undefined }));
    expect(names(m)).toEqual(['Talud vacío', 'Talud simple…']);
  });

  it('ningún nombre lleva dingbats ni flechas (A12)', () => {
    const h = handlers();
    const m = mount(() => createElement(NewDocumentItems as never, h.props));
    m.act(() => disclosure(m).props.onClick(stop));
    const all = names(m).join(' ');
    expect(all).not.toMatch(/[\u2190-\u21FF\u25A0-\u27BF\u2900-\u2BFF▸►]/);
  });
});
