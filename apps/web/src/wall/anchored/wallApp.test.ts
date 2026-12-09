// MB3-E-SEAM paso 4: la costura de la 0.3 en `WallApp`. Sin DOM (vitest en Node): `renderToStaticMarkup` pinta el primer render, que es el del módulo diferido aún sin cargar
// (los efectos no corren); lo que pasa con el módulo ya cargado lo recorre `docs/mb/e2e/costura03.mjs` en Chrome. Aquí: el estado de carga accesible, que un 0.3 ya no es «Tipo no admitido»,
// que el berlinés y la 0.2 no cambian, y la lógica pura que la costura necesita del núcleo (`panels/model.ts`, `start.ts`).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../examples';
import { activeStepOf, draftsInStep, unplacedIssues } from '../panels/model';
import { globalReviewTitle, GLOBAL_NOT_FEASIBLE_TITLE } from '../panels/WallMenus';
import { newDocumentText, wallStart } from '../start';
import { WallApp } from '../WallApp';

const dataDir = fileURLToPath(new URL('../../../../../crates/ogs-wall/tests/data/', import.meta.url));
const FHWA03 = readFileSync(`${dataDir}mb3a_fhwa_ejemplo_1.ogw.json`, 'utf8');
const html = (text: string): string => renderToStaticMarkup(createElement(WallApp, { initial: { text, fileName: 'muro.ogw.json' }, onSwitchToSlope: () => undefined }));

describe('WallApp con un documento 0.3', () => {
  const page = html(FHWA03);
  it('ya no es «Tipo no admitido»', () => {
    expect(page).not.toContain('Tipo no admitido');
  });
  it('mientras llega el módulo diferido lo dice, con role="status", en el panel Modelo', () => {
    expect(page).toMatch(/<p[^>]*role="status"[^>]*>Cargando el muro continuo anclado…<\/p>/);
  });
  it('no pinta los pasos ni el formulario del berlinés o de la 0.2 (son del módulo)', () => {
    expect(page).not.toContain('wa-tab-');
    expect(page).not.toContain('Altura de la excavación');
  });
  it('las tres vistas siguen existiendo (Lienzo, Resultados e Informe), sin «Alternativas»', () => {
    for (const id of ['canvas', 'results', 'report']) expect(page).toContain(`id="wa-view-${id}"`);
    expect(page).not.toContain('id="wa-view-alternatives"');
  });
  it('«Informe PDF» del pie está deshabilitado (sin cálculo aún; con el módulo, su title es el de E9 E-2: lo recorre costura03.mjs)', () => {
    const pdf = [...page.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]).find((b) => /ua-report-btn/.test(b));
    expect(pdf).toContain('disabled');
  });
});

describe('WallApp con el berlinés y la 0.2 no cambia', () => {
  it.each(WALL_EXAMPLES.map((e) => [e.file, e.text] as const))('%s: sin el estado de carga de la 0.3 y con sus pasos', (_name, text) => {
    const page = html(text);
    expect(page).not.toContain('Cargando el muro continuo anclado');
    expect(page).toContain('id="wa-tab-');
    expect(page).not.toContain('Tipo no admitido');
  });
});

describe('arranque con «Nuevo ▸ Muro ▸ Muro continuo anclado»', () => {
  it('nace con el esqueleto mínimo del núcleo y pide el completo al módulo; sin aviso hasta tenerlo', () => {
    const start = wallStart({ newKind: 'anchored_wall' });
    expect((start.doc.wall as { type: string }).type).toBe('anchored_wall');
    expect(start.moduleSkeleton).toBe(true);
    expect(start.saved).toBe(false);
    expect(start.notice).toBeNull();
  });
  it('los demás tipos no piden nada al módulo', () => {
    for (const newKind of ['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile'] as const) {
      const start = wallStart({ newKind });
      expect(start.moduleSkeleton, newKind).toBeUndefined();
      expect(start.notice, newKind).toContain('Documento nuevo de tipo');
    }
  });
  it('el aviso del documento nuevo usa el título del tipo y los datos que faltan que cuenta el módulo', () => {
    expect(newDocumentText('anchored_wall', 7)).toBe('Documento nuevo de tipo «Muro continuo anclado». Complete los 7 datos que faltan o abra un ejemplo desde «Archivo».');
  });
});

describe('panels/model: los pasos pueden venir del módulo', () => {
  const ids = ['muro', 'suelo'];
  const stepOf = (path: string): string | null => (path.startsWith('wall') ? 'muro' : path.startsWith('ground') ? 'suelo' : null);
  it('activeStepOf con ids propios: el pedido si existe, si no el primero', () => {
    expect(activeStepOf('anchored_wall', 'suelo', ids)).toBe('suelo');
    expect(activeStepOf('anchored_wall', 'otro', ids)).toBe('muro');
    expect(activeStepOf('anchored_wall', 'muro', [])).toBe('');
  });
  it('unplacedIssues y draftsInStep con el stepOfPath del módulo', () => {
    const issues = [{ path: 'wall.height', message: 'a' }, { path: 'zzz', message: 'b' }];
    expect(unplacedIssues('anchored_wall', issues, stepOf).map((i) => i.path)).toEqual(['zzz']);
    expect(draftsInStep('anchored_wall', ['wall.height', 'ground.strata[0].unit_weight', 'zzz'], 'suelo', stepOf)).toBe(1);
  });
  it('sin stepOf propio, el núcleo sigue igual', () => {
    expect(activeStepOf('soldier_pile_lagging', 'zzz')).toBe('terreno');
    expect(unplacedIssues('soldier_pile_lagging', [{ path: 'anchors.rows[0].depth', message: 'x' }])).toEqual([]);
  });
});

describe('«Revisar la estabilidad global» con un 0.3', () => {
  it('se habilita con todas las filas factibles y, si no, queda con el title de «no factible»', () => {
    expect(globalReviewTitle('anchored_wall', null, true)).toBeNull();
    expect(globalReviewTitle('anchored_wall', null, false)).toBe(GLOBAL_NOT_FEASIBLE_TITLE);
    expect(globalReviewTitle('anchored_wall', 'Pulse «Calcular» antes de exportar.', null)).toContain('revisar la estabilidad global');
  });
});
