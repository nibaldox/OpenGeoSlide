// «Archivo ▸ Nuevo ▸ Muro ▸» (MB-E20 punto 2): el botón despliega los cuatro tipos sin cerrar el menú, y cada tipo llama a
// `onNew` con su clave. Prueba con el renderizador mínimo de `panels/hookHarness.ts` (estado y eventos reales, sin DOM).
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('../panels/hookHarness')).hookOverrides }));

import { WALL_TYPE_TITLES } from '../../appKind';
import { WALL_KINDS } from '../../wall/types';
import { mount, type HostNode } from '../panels/hookHarness';
import { NewWallMenu } from './NewWallMenu';

const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const buttons = (m: ReturnType<typeof mount>): HostNode[] => m.nodes.filter((n) => n.type === 'button');
const disclosure = (m: ReturnType<typeof mount>): HostNode => buttons(m).find((b) => textOf(b).trim().startsWith('Muro'))!;
const typeButton = (m: ReturnType<typeof mount>, title: string): HostNode => buttons(m).find((b) => textOf(b).trim() === title)!;

describe('NewWallMenu', () => {
  it('plegado al principio: el botón «Muro» dice aria-expanded=false y no hay tipos en el DOM', () => {
    const m = mount(() => createElement(NewWallMenu as never, { onNew: () => undefined }));
    expect(disclosure(m).props['aria-expanded']).toBe(false);
    expect(buttons(m).map((b) => textOf(b).trim())).toEqual(['Muro']);
  });

  it('«Muro» despliega los cuatro tipos en orden, con su nombre de la cabecera; el clic no se propaga (el menú sigue abierto)', () => {
    const m = mount(() => createElement(NewWallMenu as never, { onNew: () => undefined }));
    let stopped = false;
    m.act(() =>
      disclosure(m).props.onClick({
        stopPropagation: () => {
          stopped = true;
        },
      }),
    );
    expect(disclosure(m).props['aria-expanded']).toBe(true);
    expect(buttons(m).slice(1).map((b) => textOf(b).trim())).toEqual(WALL_KINDS.map((k) => WALL_TYPE_TITLES[k]));
    expect(stopped).toBe(true);
  });

  it('un tipo llama a onNew con su clave; el botón «Muro» vuelve a plegar la lista', () => {
    const picked: string[] = [];
    const m = mount(() => createElement(NewWallMenu as never, { onNew: (k: string) => picked.push(k) }));
    m.act(() => disclosure(m).props.onClick({ stopPropagation: () => undefined }));
    m.act(() => typeButton(m, WALL_TYPE_TITLES.cantilever_retaining).props.onClick());
    expect(picked).toEqual(['cantilever_retaining']);
    m.act(() => disclosure(m).props.onClick({ stopPropagation: () => undefined }));
    expect(buttons(m)).toHaveLength(1);
  });
});
