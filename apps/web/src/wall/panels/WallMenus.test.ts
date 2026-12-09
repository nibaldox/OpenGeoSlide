import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_TYPE_TITLES } from '../../appKind';
import { EARTH_THRUST_BLOCKED } from '../../bridge/wallToSlope';
import { exportBlockedReason } from './model';
import { WALL_KINDS } from '../types';
import type { WallExports } from '../views/types';
import { GLOBAL_EARTH_THRUST_TITLE, GLOBAL_NOT_FEASIBLE_TITLE, globalReviewTitle, WallMenus, type WallMenusProps } from './WallMenus';

const exports: WallExports = { blocked: null, onReportJson: () => undefined, onAlternativesCsv: null };
const props = (extra: Partial<WallMenusProps> = {}): WallMenusProps => ({
  example: '',
  saveBlocked: false,
  saveTitle: undefined,
  exports,
  onExportOpen: () => undefined,
  onNew: () => undefined,
  onNewSlope: () => undefined,
  onGlobal: () => undefined,
  globalBlocked: null,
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

describe('WallMenus: «Revisar la estabilidad global…» (MB-E27.1)', () => {
  it('va después del bloque «Nuevo» y antes de «Abrir», con su separador', () => {
    const out = html();
    const at = out.indexOf('Revisar la estabilidad global…');
    expect(at).toBeGreaterThan(out.indexOf('Talud simple…'));
    expect(at).toBeLessThan(out.indexOf('>Abrir<'));
    expect(out.slice(out.indexOf('>Muro'), at)).toContain('<hr');
    expect(out.slice(at, out.indexOf('>Abrir<'))).toContain('<hr');
  });

  it('con resultado al día está habilitado y sin `title`', () => {
    const out = html();
    expect(out).toMatch(/<button type="button">Revisar la estabilidad global…<\/button>/);
  });

  it('deshabilitado, su `title` dice por qué', () => {
    const out = html({ globalBlocked: 'Pulse «Calcular» antes de revisar la estabilidad global.' });
    expect(out).toMatch(/<button type="button" disabled="" title="Pulse «Calcular» antes de revisar la estabilidad global\.">Revisar la estabilidad global…<\/button>/);
  });

  it('globalReviewTitle: la misma regla que «Informe PDF» y, en el empuje sísmico, el motivo del contrato', () => {
    const sin = exportBlockedReason({ drafts: 0, jsonError: false, run: { kind: 'idle' }, current: false });
    expect(globalReviewTitle('cantilever_retaining', sin)).toBe('Pulse «Calcular» antes de revisar la estabilidad global.');
    expect(globalReviewTitle('soldier_pile_lagging', 'Hay cambios sin calcular: pulse «Calcular» antes de exportar.')).toBe('Hay cambios sin calcular: pulse «Calcular» antes de revisar la estabilidad global.');
    expect(globalReviewTitle('cantilever_sheet_pile', null)).toBeNull();
    expect(globalReviewTitle('earth_thrust', null)).toBe('El empuje sísmico no define un muro: no hay estabilidad global que revisar');
    expect(globalReviewTitle('earth_thrust', sin)).toBe(GLOBAL_EARTH_THRUST_TITLE);
    expect(GLOBAL_EARTH_THRUST_TITLE).toBe(EARTH_THRUST_BLOCKED);
  });

  it('B-07: con el informe del muro no factible se deshabilita, con el `title` del contrato', () => {
    expect(GLOBAL_NOT_FEASIBLE_TITLE).toBe('El muro no es factible: corríjalo antes de revisar su estabilidad global');
    expect(globalReviewTitle('soldier_pile_lagging', null, false)).toBe(GLOBAL_NOT_FEASIBLE_TITLE);
    expect(globalReviewTitle('soldier_pile_lagging', null, true)).toBeNull();
    expect(globalReviewTitle('soldier_pile_lagging', null, null)).toBeNull();
    expect(globalReviewTitle('soldier_pile_lagging', null)).toBeNull();
    // Sin resultado al día manda el motivo de siempre; el empuje sísmico, el suyo.
    expect(globalReviewTitle('soldier_pile_lagging', 'Pulse «Calcular» antes de exportar.', false)).toBe('Pulse «Calcular» antes de revisar la estabilidad global.');
    expect(globalReviewTitle('earth_thrust', null, false)).toBe(GLOBAL_EARTH_THRUST_TITLE);
    const out = html({ globalBlocked: GLOBAL_NOT_FEASIBLE_TITLE });
    expect(out).toContain(`disabled="" title="${GLOBAL_NOT_FEASIBLE_TITLE}">Revisar la estabilidad global…`);
  });
});

describe('WallMenus: los ejemplos de la 0.3 se cargan diferidos (MB3-E9 E-7)', () => {
  it('el selector lista el grupo «Muro continuo anclado» con los seis ejemplos publicados', () => {
    const page = html();
    expect(page).toContain('<optgroup label="Muro continuo anclado">');
    for (const file of ['mb3e_fhwa_ejemplo_1', 'mb3e_das_ejemplo_9_5', 'mb3e_nysdot_gdp11', 'mb3e_das_ejemplo_10_3', 'mb3e_uss_p116', 'mb3e_caltrans_ejemplo_10_2']) {
      expect(page).toContain(`value="${file}"`);
    }
  });

  it('mientras llega el ejemplo, el selector es aria-busy y lo dice con role="status"; si no, ninguno de los dos', () => {
    const busy = html({ exampleBusy: true });
    expect(busy).toMatch(/<select[^>]*id="wall-example"[^>]*aria-busy="true"/);
    expect(busy).toMatch(/<p[^>]*role="status"[^>]*>Cargando el ejemplo…<\/p>/);
    const idle = html();
    expect(idle).not.toContain('aria-busy');
    expect(idle).not.toContain('Cargando el ejemplo');
  });
});
