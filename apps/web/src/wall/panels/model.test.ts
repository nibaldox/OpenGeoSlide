import { describe, expect, it } from 'vitest';
import {
  activeStepOf,
  activeViewOf,
  docLabelText,
  draftNoticeText,
  draftsInStep,
  exportBlockedReason,
  exportHintVisible,
  fileStatusText,
  resultIsCurrent,
  resultIsStale,
  sideCollapsedNow,
  unplacedIssues,
} from './model';
import type { WallRun } from '../views/types';

/** Ruta de un campo de catálogo con borrador (`pile.catalog[i].depth`): su paso es «Pilas». */
const DRAFT_KEY_EXAMPLE = 'pile.catalog[0].depth';

const NONE: WallRun = { kind: 'idle' };
const OK: WallRun = { kind: 'ok', revision: 3, report: {} as never, text: '{}' };
const CLEAN = { drafts: 0, jsonError: false };

describe('resultIsCurrent', () => {
  it('sin cálculo nunca vale', () => {
    expect(resultIsCurrent(NONE, 3, CLEAN)).toBe(false);
  });
  it('vale solo con la misma revisión, sin borradores ni JSON inválido', () => {
    expect(resultIsCurrent(OK, 3, CLEAN)).toBe(true);
    expect(resultIsCurrent(OK, 4, CLEAN)).toBe(false);
    expect(resultIsCurrent(OK, 3, { drafts: 1, jsonError: false })).toBe(false);
    expect(resultIsCurrent(OK, 3, { drafts: 0, jsonError: true })).toBe(false);
  });
  it('un cálculo en curso no es «actual» como resultado', () => {
    expect(resultIsCurrent({ kind: 'running', revision: 3 }, 3, CLEAN)).toBe(true);
  });
});

describe('resultIsStale', () => {
  it('solo un resultado que ya no corresponde al documento', () => {
    expect(resultIsStale(OK, false)).toBe(true);
    expect(resultIsStale(OK, true)).toBe(false);
    expect(resultIsStale(NONE, false)).toBe(false);
  });
});

describe('exportBlockedReason', () => {
  it('libre con un resultado actual y sin bloqueos', () => {
    expect(exportBlockedReason({ ...CLEAN, run: OK, current: true })).toBeNull();
  });
  it('los borradores y el JSON inválido bloquean antes que nada', () => {
    expect(exportBlockedReason({ drafts: 2, jsonError: false, run: OK, current: true })).toMatch(/texto no válido/);
    expect(exportBlockedReason({ drafts: 0, jsonError: true, run: OK, current: true })).toMatch(/JSON/);
  });
  it('sin resultado del documento actual, pide calcular (con el motivo)', () => {
    expect(exportBlockedReason({ ...CLEAN, run: NONE, current: false })).toBe('Pulse «Calcular» antes de exportar.');
    expect(exportBlockedReason({ ...CLEAN, run: OK, current: false })).toMatch(/cambios sin calcular/);
    expect(exportBlockedReason({ ...CLEAN, run: { kind: 'error', revision: 3, fatal: false, view: { kind: 'text', message: 'x' } }, current: false })).toMatch(
      /falló/,
    );
  });
});

describe('exportHintVisible', () => {
  it('se ve con bloqueo y (obsoleto o intento); sin bloqueo, nunca', () => {
    expect(exportHintVisible({ blocked: 'x', stale: true, attempted: false })).toBe(true);
    expect(exportHintVisible({ blocked: 'x', stale: false, attempted: true })).toBe(true);
    expect(exportHintVisible({ blocked: 'x', stale: false, attempted: false })).toBe(false);
    expect(exportHintVisible({ blocked: null, stale: true, attempted: true })).toBe(false);
  });
});

describe('textos de la barra de estado y del documento', () => {
  it('fileStatusText: archivo, borradores y cálculo', () => {
    expect(fileStatusText({ dirty: false, drafts: 0, busy: false })).toBe('· archivo sin cambios');
    expect(fileStatusText({ dirty: true, drafts: 1, busy: true })).toBe('· archivo con cambios sin guardar · borrador sin aplicar · calculando…');
    expect(fileStatusText({ dirty: false, drafts: 3, busy: false })).toBe('· archivo sin cambios · 3 borradores sin aplicar');
  });
  it('docLabelText: el título del ejemplo o del archivo, y si hay cambios', () => {
    expect(docLabelText({ fileName: null, title: 'FHWA', example: true, dirty: false })).toBe('Ejemplo: FHWA · sin cambios');
    expect(docLabelText({ fileName: 'a.ogw.json', title: 'FHWA', example: false, dirty: true })).toBe('FHWA (a.ogw.json) · con cambios sin guardar');
    expect(docLabelText({ fileName: null, title: '', example: false, dirty: false })).toBe('Sin título · sin cambios');
  });
  it('draftNoticeText: nada sin borradores', () => {
    expect(draftNoticeText([])).toBeNull();
    expect(draftNoticeText([{ key: 'k', label: 'Perfil 1, depth', text: '1,2,3' }])).toContain('Perfil 1, depth');
  });
});

describe('pasos y vistas activos', () => {
  it('activeStepOf: el pedido si existe en el tipo; si no, el primero; sin tipo, ninguno', () => {
    expect(activeStepOf('cantilever_retaining', 'relleno')).toBe('relleno');
    expect(activeStepOf('cantilever_retaining', 'anclajes')).toBe('geometria');
    expect(activeStepOf('soldier_pile_lagging', '')).toBe('terreno');
    expect(activeStepOf(null, 'terreno')).toBe('');
  });
  it('activeViewOf: «Alternativas» cae en el lienzo si el tipo no la tiene', () => {
    expect(activeViewOf(['canvas', 'results', 'report'], 'alternatives')).toBe('canvas');
    expect(activeViewOf(['canvas', 'results', 'alternatives', 'report'], 'alternatives')).toBe('alternatives');
  });
  it('draftsInStep cuenta solo los borradores de ese paso', () => {
    expect(draftsInStep('soldier_pile_lagging', [DRAFT_KEY_EXAMPLE, 'wall.height'], 'pilas')).toBe(1);
    expect(draftsInStep('soldier_pile_lagging', [DRAFT_KEY_EXAMPLE], 'terreno')).toBe(0);
  });
  it('unplacedIssues: las rutas sin paso (p. ej. format) se avisan aparte', () => {
    const issues = [
      { path: 'wall.height', message: 'a' },
      { path: 'format', message: 'b' },
    ];
    expect(unplacedIssues('soldier_pile_lagging', issues)).toEqual([{ path: 'format', message: 'b' }]);
  });
  it('sideCollapsedNow: la barra se pliega solo desde 761 px', () => {
    expect(sideCollapsedNow(true, true)).toBe(true);
    expect(sideCollapsedNow(true, false)).toBe(false);
    expect(sideCollapsedNow(false, true)).toBe(false);
  });
});
