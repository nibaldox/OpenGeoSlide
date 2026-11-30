import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { KIND_TITLES } from '../form02';
import { WALL_KINDS } from '../types';
import type { WallExports } from '../views/types';
import { WallMenus, type WallMenusProps } from './WallMenus';

const exports: WallExports = { blocked: null, onReportJson: () => undefined, onAlternativesCsv: null };
const props = (extra: Partial<WallMenusProps> = {}): WallMenusProps => ({
  example: '',
  saveBlocked: false,
  saveTitle: undefined,
  exports,
  onExportOpen: () => undefined,
  onNew: () => undefined,
  onOpen: () => undefined,
  onSave: () => undefined,
  onPickExample: () => undefined,
  ...extra,
});

describe('WallMenus: «Archivo ▸ Nuevo» (MB-E20.2)', () => {
  it('lista los cuatro tipos de muro', () => {
    const html = renderToStaticMarkup(createElement(WallMenus, props()));
    for (const kind of WALL_KINDS) expect(html).toContain(`Nuevo: ${KIND_TITLES[kind]}`);
    expect(html.match(/Nuevo: /g)?.length).toBe(WALL_KINDS.length);
  });

  it('sin manejador de cambio a talud, no ofrece «Nuevo: Talud»', () => {
    expect(renderToStaticMarkup(createElement(WallMenus, props()))).not.toContain('Nuevo: Talud');
  });

  it('con manejador, «Nuevo: Talud» va después de los tipos de muro', () => {
    const html = renderToStaticMarkup(createElement(WallMenus, props({ onNewSlope: () => undefined })));
    expect(html).toContain('Nuevo: Talud');
    expect(html.indexOf('Nuevo: Talud')).toBeGreaterThan(html.indexOf('Nuevo: Muro en voladizo'));
    expect(html.match(/Nuevo: /g)?.length).toBe(WALL_KINDS.length + 1);
  });
});
