import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_TYPE_TITLES } from '../../appKind';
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
  onNewSlope: () => undefined,
  onOpen: () => undefined,
  onSave: () => undefined,
  onPickExample: () => undefined,
  ...extra,
});
const html = (extra: Partial<WallMenusProps> = {}) => renderToStaticMarkup(createElement(WallMenus, props(extra)));

describe('WallMenus: «Archivo» con el bloque «Nuevo» del talud (MB-E22.1, .3)', () => {
  it('el bloque «Nuevo» es el del talud: «Talud vacío», «Talud simple…» y «Muro», plegado', () => {
    const out = html();
    expect(out.indexOf('Talud vacío')).toBeGreaterThan(-1);
    expect(out.indexOf('Talud simple…')).toBeGreaterThan(out.indexOf('Talud vacío'));
    expect(out.indexOf('>Muro')).toBeGreaterThan(out.indexOf('Talud simple…'));
    expect(out).toMatch(/aria-expanded="false"[^>]*>Muro/);
  });

  it('no queda ningún «Nuevo: …» (ni el de los tipos ni el de «Nuevo: Talud»)', () => {
    expect(html()).not.toContain('Nuevo: ');
    for (const kind of WALL_KINDS) expect(html()).not.toContain(`Nuevo: ${WALL_TYPE_TITLES[kind]}`);
  });

  it('«Abrir» y «Guardar» tienen los mismos nombres que en el talud (sin puntos suspensivos)', () => {
    const out = html();
    expect(out).toMatch(/>Abrir</);
    expect(out).toMatch(/>Guardar</);
    expect(out).not.toContain('Abrir…');
  });

  it('el ejemplo publicado sigue en su selector con el id de los guiones', () => {
    expect(html()).toContain('id="wall-example"');
  });
});
