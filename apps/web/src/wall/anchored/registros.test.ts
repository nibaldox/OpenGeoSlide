// MB3-E-SEAM paso 2: `anchored_wall` en `WallKind` y en cada `Record<WallKind, …>` de la aplicación, con datos mínimos y sin valores inventados.
// `tsc` es la primera red (cada `Record` exige su entrada); esta prueba fija qué dice cada una y que ninguna toma el valor de otro tipo.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_TYPE_TITLES } from '../../appKind';
import type { ModelDoc } from '../../editor/types';
import { slopeToWall } from '../../bridge/slopeToWall';
import { SUMMARY_PATHS, summarizeDocument } from '../../wallCases/summary';
import { KIND_TITLES, skeletonOf } from '../form02';
import { WALL_EXAMPLE_GROUPS, WALL_EXAMPLES } from '../examples';
import { fieldLabelOf, labelledPaths } from '../fieldLabels';
import { ANCHORED_PDF_UNAVAILABLE, buildWallReportContent } from '../report/content';
import { missingFields, stepOfPath, wallSteps } from '../state/steps';
import { reportKind, wallKind, WALL_KINDS, type WallAnyReport } from '../types';
import { KIND_HUD_TITLE } from '../views/runModel';
import { WallReportView } from '../views/ReportView';
import type { WallExports, WallJsonEditor, WallRun, WallViewProps } from '../views/types';
import fhwaReport from './fixtures/fhwa_ejemplo_1.report.json';

const TITLE = 'Muro continuo anclado';

describe('anchored_wall en WallKind', () => {
  it('es el quinto tipo, después de los cuatro anteriores', () => {
    expect(WALL_KINDS).toEqual(['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile', 'anchored_wall']);
  });
  it('wallKind reconoce un documento 0.3 por wall.type, y no un nombre parecido', () => {
    expect(wallKind({ wall: { type: 'anchored_wall' } })).toBe('anchored_wall');
    expect(wallKind({ wall: { type: 'anchored_wall_x' } })).toBeNull();
  });
  it('reportKind no despacha el informe 0.3: lo despacha el módulo diferido', () => {
    expect(reportKind(fhwaReport)).toBeNull();
  });
});

describe('anchored_wall en los registros por tipo', () => {
  it('el título es «Muro continuo anclado» en la cabecera, la pestaña y el HUD', () => {
    expect(WALL_TYPE_TITLES.anchored_wall).toBe(TITLE);
    expect(KIND_TITLES.anchored_wall).toBe(TITLE);
    expect(KIND_HUD_TITLE.anchored_wall).toBe(TITLE);
  });

  it('los pasos, los faltantes y los rótulos son del módulo diferido: el núcleo no tiene ninguno para este tipo', () => {
    expect(wallSteps('anchored_wall')).toEqual([]);
    expect(missingFields('anchored_wall', skeletonOf('anchored_wall'))).toEqual([]);
    expect(stepOfPath('anchored_wall', 'anchors.rows[0].depth')).toBeNull();
    expect(labelledPaths('anchored_wall')).toEqual([]);
    expect(fieldLabelOf('anchored_wall', 'wall.height')).toBe('wall.height'); // sin rótulo, la ruta
  });

  it('el esqueleto mínimo del núcleo es un documento 0.3 de este tipo; el completo lo da el módulo', () => {
    const doc = skeletonOf('anchored_wall');
    expect(doc.version).toBe('0.3');
    expect(wallKind(doc)).toBe('anchored_wall');
    expect((doc.meta as { title: string }).title).toBe(TITLE);
  });

  it('el puente talud → muro bloquea con un mensaje y no traslada nada', () => {
    const result = slopeToWall({} as ModelDoc, 'anchored_wall');
    expect(result.blockers).toBe(1);
    expect(result.patches).toEqual([]);
    expect(result.rows[0]!.status).toBe('block');
    expect(result.rows[0]!.note).toMatch(/muro continuo anclado/i);
  });

  it('el PDF no existe todavía: el informe lo rechaza con un texto claro', () => {
    expect(ANCHORED_PDF_UNAVAILABLE).toBe('El informe PDF del muro continuo anclado aún no está disponible');
    expect(() => buildWallReportContent({ doc: {}, report: fhwaReport as unknown as WallAnyReport, generatedAt: '2026-12-08T00:00:00Z' })).toThrow(ANCHORED_PDF_UNAVAILABLE);
  });

  it('el grupo de ejemplos «Muro continuo anclado» es el último, con los seis casos publicados diferidos (sin texto en el núcleo); no cuenta entre los siete', () => {
    expect(WALL_EXAMPLE_GROUPS.map((g) => g.label)).toEqual(['Muro berlinés anclado', 'Muro en voladizo', 'Empuje sísmico', 'Tablestaca en voladizo', TITLE]);
    const group = WALL_EXAMPLE_GROUPS.at(-1)!.examples;
    expect(group).toHaveLength(6);
    expect(group.every((e) => typeof e.load === 'function' && !('text' in e))).toBe(true);
    expect(WALL_EXAMPLES).toHaveLength(7);
  });

  it('el resumen de un caso conoce el tipo y rotula solo las rutas de un documento 0.3 (T4, MB3-E9 E-7)', () => {
    expect(summarizeDocument(JSON.stringify({ wall: { type: 'anchored_wall' } })).type).toBe(TITLE);
    expect(SUMMARY_PATHS.anchored_wall).toEqual(['wall.height', 'wall.construction', 'ground.water', 'ground.surcharge', 'anchors.rows', 'anchors.inclination', 'anchors.spacing', 'basal']);
  });
});

describe('vista Informe de anchored_wall', () => {
  const json: WallJsonEditor = { text: '{}', error: null, onChange: () => undefined };
  const run: WallRun = { kind: 'ok', revision: 1, report: fhwaReport as unknown as WallAnyReport, text: '{}' };
  function markup(exports: Partial<WallExports> = {}, contents?: readonly string[]): string {
    const props: WallViewProps & { exports: WallExports; json: WallJsonEditor; contents?: readonly string[] } = {
      kind: 'anchored_wall',
      doc: { meta: { title: 'Muro de prueba' } },
      run,
      current: true,
      selectedCase: null,
      onSelectCase: () => undefined,
      onGoToField: () => undefined,
      onViewChange: () => undefined,
      missingNotice: null,
      exports: { blocked: null, onReportJson: () => undefined, onReportPdf: () => undefined, onAlternativesCsv: null, ...exports },
      json,
      ...(contents !== undefined ? { contents } : {}),
    };
    return renderToStaticMarkup(createElement(WallReportView, props));
  }
  const button = (html: string, label: string): string | null =>
    [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]).find((b) => b.replace(/<[^>]+>/g, '').trim().startsWith(label)) ?? null;

  it('«Informe PDF» queda deshabilitado con el title de E9 E-2, aunque el resultado esté al día', () => {
    const pdf = button(markup({ reportPdfBlocked: ANCHORED_PDF_UNAVAILABLE }), 'Informe PDF');
    expect(pdf).toContain('disabled');
    expect(pdf).toContain(`title="${ANCHORED_PDF_UNAVAILABLE}"`);
  });

  it('el contenido del informe sale de lo que da el módulo (sin él, solo los avisos del motor)', () => {
    expect(markup({}, ['Presiones apiladas', 'Filas de anclajes'])).toContain('Presiones apiladas');
    expect(markup()).not.toContain('Presiones apiladas');
  });

  it('el botón del CSV lleva el rótulo del módulo', () => {
    const html = markup({ onAlternativesCsv: () => undefined, alternativesLabel: 'Cargas por anclaje (CSV)' });
    expect(button(html, 'Cargas por anclaje (CSV)')).not.toBeNull();
    expect(button(html, 'Alternativas (CSV)')).toBeNull();
  });
});
