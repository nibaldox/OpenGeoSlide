// MB-E31.2 (B-01, B-11): con el resultado bloqueado por el muro, el chip, el HUD, el anuncio, la vista Informe y el PDF del talud lo dicen; sin
// origen, todo es lo de siempre. SSR más la lógica pura; el flujo completo, en `docs/mb/e2e/estabilidad_global.mjs`.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { reviewSection, reviewText, reviewWall, type ReviewContext } from '../../bridge/wallReview';
import { RIGID_NAME, type WallOrigin } from '../../bridge/wallToSlope';
import type { AnalysisReport, MethodReport, Point } from '../../engine/types';
import { buildReportContent } from '../../report/content';
import { sampleInput } from '../../report/fixtures';
import { buildReportPdfWith, type FontLoader } from '../../report/pdf';
import { decodeText } from '../../report/pdfText.testutil';
import { ResultSummary, pillLabel, pillParts } from './ResultSummary';
import { ReportView } from './shell/ReportView';
import { buildReportInput, type EngineRun } from './reportInput';
import { calcAnnouncement } from './resultSummary';
import { reportContents, runStatus, type RunStatusInput } from './shellModel';
import { buildRunStatusInput } from './shell/statusInput';

const strip = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const MATERIALS = [{ id: 'suelo', name: 'Suelo' }, { id: 'muro-rigido', name: RIGID_NAME }];
const ORIGIN: WallOrigin = { regions: '[]', rigid: [strip(-0.6, -2, 0, 10)], foot: [0, -2], anchors: [], seismic: { kh: 0.15, kv: -0.05 } };
const ctx: ReviewContext = { materials: MATERIALS, current: true, changed: false };

const result = (method: MethodReport['method'], fos: number, material: number): MethodReport =>
  ({ method, status: 'converged', fos, lambda: null, iterations: 5, warnings: ['reinforcement_outside_mass'], slices: [{ x_left: -10, x_right: 10, material }], surface: { xc: 3, yc: 11.5, r: 14 }, search: null }) as unknown as MethodReport;
/** Lo de B-01: la crítica cruza el muro (dovelas en el rígido) y el FS sale inflado: 7,828 / 7,876 / 7,774. */
const blockedReport: AnalysisReport = { engine: 'ogs-core 0.7.0', results: [result('bishop', 7.828, 1), result('spencer', 7.876, 1), result('morgenstern_price', 7.774, 1)] };
const okReport: AnalysisReport = { engine: 'ogs-core 0.7.0', results: [result('bishop', 2.027, 0), result('spencer', 2.047, 0), result('morgenstern_price', 2.054, 0)] };
const run = (report: AnalysisReport): EngineRun => ({ revision: 1, doc: { materials: MATERIALS, meta: { id: 'x', title: 'Estabilidad global de «FHWA-IF-99-015»' }, analysis: {} } as never, json: '', sha256: 'a'.repeat(64), report, elapsedMs: 5, checkedAt: '' });

const blocked = reviewWall(ORIGIN, blockedReport, ctx)!;
const clear = reviewWall(ORIGIN, okReport, ctx)!;
// El círculo de `result` es el mismo de `arcThroughBack` de `wallReview.test.ts` con r = 14: baja de y = −2,5 y no toca la franja.
const visibleText = (html: string): string => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const status = (over: Partial<RunStatusInput>): ReturnType<typeof runStatus> =>
  runStatus({ engineStatus: 'ready', busy: false, run: run(blockedReport), current: true, pendingDrafts: 0, hasRegions: true, localErrors: 0, methodsRequested: 3, message: null, messageKind: 'info', advisories: 5, ...over });

describe('el chip de la cabecera', () => {
  it('B-01: con el resultado bloqueado dice «Bloqueado: la superficie cruza el muro», en rojo y sin FS', () => {
    expect(blocked.status).toBe('blocked');
    const s = status({ wallBlocked: true });
    expect(s.text).toBe('Bloqueado: la superficie cruza el muro');
    expect(s.tone).toBe('nok');
    expect(s.text.length).toBeLessThanOrEqual(40);
    expect(s.text).not.toMatch(/\d,\d{3}/);
    expect(s.title).toContain('FS no válido para la estabilidad global');
  });

  it('antes de arreglar: sin la bandera el chip da el FS inflado (el comportamiento de la base)', () => {
    expect(status({ wallBlocked: false }).text).toMatch(/^Calculado · FS mín\. 7,774/);
  });

  it('con el resultado desactualizado o sin resultado manda lo de siempre', () => {
    expect(status({ wallBlocked: true, current: false }).text).toBe('Resultados desactualizados');
    expect(status({ wallBlocked: true, run: null }).text).toBe('Listo para calcular');
    expect(status({ wallBlocked: true, pendingDrafts: 1 }).text).toBe('Cambios sin aplicar');
  });

  it('buildRunStatusInput pasa la bandera solo si es verdadera', () => {
    const src = { engineStatus: 'ready' as const, busy: false, run: run(okReport), current: true, pendingDrafts: 0, regions: 1, localErrors: 0, methodsRequested: 3, message: null, messageKind: 'info' as const, engineErrorText: null, advisories: 0 };
    expect('wallBlocked' in buildRunStatusInput(src)).toBe(false);
    expect(buildRunStatusInput({ ...src, wallBlocked: true }).wallBlocked).toBe(true);
  });
});

describe('el HUD', () => {
  const html = (props: Record<string, unknown>): string => renderToStaticMarkup(createElement(ResultSummary, { current: true, busy: false, shownMethod: null, run: run(blockedReport), ...props } as never));

  it('B-01: dice «FS no válido para la estabilidad global» en lugar de la cifra, y cada método «FS no válido»', () => {
    const h = html({ wallBlocked: true });
    expect(h).toContain('data-wall-blocked="true"');
    expect(/data-testid="fs-min"[^>]*>([^<]*)</.exec(h)?.[1]).toBe('FS no válido para la estabilidad global');
    expect(visibleText(h)).not.toMatch(/7,\d{3}/);
    for (const m of ['bishop', 'spencer', 'morgenstern_price']) expect(new RegExp(`data-testid="fs-${m}"[^>]*>\\s*FS no válido`).test(h), m).toBe(true);
    expect(h).not.toContain('data-testid="fs-min-method"');
  });

  it('antes de arreglar: sin la bandera, el HUD da 7,774 (la base)', () => {
    const h = html({});
    expect(/data-testid="fs-min"[^>]*>([^<]*)</.exec(h)?.[1]).toBe('7,774');
    expect(h).not.toContain('data-wall-blocked');
  });

  it('la píldora plegada también: «FS no válido», sin cifra ni método, y el nombre accesible lo contiene', () => {
    const h = html({ wallBlocked: true, compact: true });
    const pill = /<button[^>]*class="rs-pill"[\s\S]*?<\/button>/.exec(h)?.[0] ?? '';
    expect(visibleText(pill)).toBe('FS no válido');
    expect(pill).toContain('aria-label="Mostrar resultado, FS no válido"');
    expect(pillLabel(pillParts('7,774', false, true, 'Morgenstern-Price', true))).toBe('Mostrar resultado, FS no válido');
  });

  it('desactualizado: la bandera no se aplica (el HUD ya dice «Desactualizado»)', () => {
    const h = html({ wallBlocked: true, current: false });
    expect(h).not.toContain('data-wall-blocked');
    expect(h).toContain('Desactualizado');
  });
});

describe('el anuncio vivo', () => {
  it('B-11: nombra el bloqueo, no da los FS inflados y conserva los conteos', () => {
    const a = calcAnnouncement(blockedReport, true);
    expect(a).toBe('Cálculo completado: Bloqueado: la superficie cruza el muro. FS no válido para la estabilidad global; 3 notas');
    expect(a).not.toMatch(/\d,\d{3}/);
  });
  it('sin bloqueo es el de siempre', () => {
    expect(calcAnnouncement(okReport)).toBe('Cálculo completado: Bishop FS 2,027; Spencer FS 2,047; M-P FS 2,054; 3 notas');
    expect(calcAnnouncement(okReport, false)).toBe(calcAnnouncement(okReport));
  });
});

describe('la vista Informe', () => {
  const title = 'Estabilidad global de «FHWA-IF-99-015»';
  const section = (review: NonNullable<ReturnType<typeof reviewWall>>, report: AnalysisReport) => reviewSection(review, reviewText(review, ORIGIN, report, title));
  const view = (wallReview: ReturnType<typeof section> | null): string =>
    renderToStaticMarkup(createElement(ReportView, { title, contents: reportContents(run(okReport), wallReview !== null), hasRun: true, reportBusy: false, reportDisabled: false, onReport: () => undefined, csvDisabled: false, onCsv: () => undefined, onEditTitle: () => undefined, wallReview }));

  it('B-01: con bloqueo lleva la sección «Revisión del muro» con el estado, el texto del bloque y «FS no válido» junto a cada método', () => {
    const h = view(section(blocked, blockedReport));
    const text = visibleText(h);
    expect(h).toContain('data-testid="report-wall-review"');
    expect(h).toContain('data-blocked="true"');
    expect(text).toContain('Revisión del muro Bloquea');
    expect(text).toContain('La superficie crítica cruza el muro: este FS no es el de estabilidad global.');
    for (const name of ['Bishop simplificado', 'Spencer', 'Morgenstern-Price']) expect(text).toContain(`${name}: FS no válido`);
    expect(text).toContain('kh = 0,150 y kv = −0,050');
    expect(h).not.toMatch(/_/); // ningún «_» visible (los ids de las vistas llevan «-»)
    expect(visibleText(h)).not.toContain('_');
  });

  it('sin bloqueo: dónde pasa, el k_h usado y la validación, sin «FS no válido»', () => {
    const text = visibleText(view(section(clear, okReport)));
    expect(text).toContain('Sin bloqueo');
    expect(text).toMatch(/La superficie crítica pasa bajo el pie del muro \(a \d,\d\d m\)\./);
    expect(text).toContain('kh = 0,150');
    expect(text).toContain('El motor de taludes está verificado en los casos de verificación de taludes.');
    expect(text).not.toContain('FS no válido');
  });

  it('la lista de contenido lleva «Revisión del muro» solo en un talud que viene de un muro, antes de los datos y los resultados', () => {
    expect(reportContents(run(okReport), true).map((c) => c.label).slice(0, 3)).toEqual(['Portada', 'Revisión del muro', 'Datos del modelo']);
    expect(reportContents(run(okReport)).map((c) => c.label)).not.toContain('Revisión del muro');
    expect(reportContents(run(okReport), false)).toEqual(reportContents(run(okReport)));
  });

  it('sin origen la vista es la de siempre', () => {
    expect(view(null)).not.toContain('report-wall-review');
  });
});

describe('el PDF del talud', () => {
  const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../../public/fonts/${file}`, import.meta.url)));
  const input = (review: ReturnType<typeof reviewSection> | null) => ({ ...sampleInput(), ...(review ? { wallReview: review } : {}) });
  const title = 'Estabilidad global de «FHWA»';
  const secBlocked = reviewSection(blocked, reviewText(blocked, ORIGIN, blockedReport, title));
  const secClear = reviewSection(clear, reviewText(clear, ORIGIN, okReport, title));

  it('con bloqueo: la sección «Revisión del muro» va antes de los datos y de los resultados, con «FS no válido» por método', () => {
    const content = buildReportContent(input(secBlocked));
    expect(content.sections.map((s) => s.id).slice(0, 5)).toEqual(['cover', 'wallReview', 'model', 'materials', 'section']);
    expect(content.sections.findIndex((s) => s.id === 'wallReview')).toBeLessThan(content.sections.findIndex((s) => s.id === 'results'));
    const review = content.sections[1]!;
    expect(review.title).toBe('Revisión del muro');
    expect(review.blocks[0]).toEqual({ kind: 'kv', rows: [['Estado', 'Bloquea']] });
    expect(review.blocks.some((b) => b.kind === 'table' && b.rows.length === 3 && b.rows.every((r) => r[1] === 'FS no válido'))).toBe(true);
    const results = content.sections.find((s) => s.id === 'results')!;
    expect(results.blocks[0]).toMatchObject({ kind: 'paragraph' });
    expect((results.blocks[0] as { text: string }).text).toContain('FS no válido para la estabilidad global');
  });

  it('el texto del PDF dice el bloqueo y no lleva «_»', async () => {
    const blob = await buildReportPdfWith(input(secBlocked), { loadFont, compress: false });
    const text = decodeText(Buffer.from(await blob.arrayBuffer()).toString('latin1'));
    const flat = text.replace(/\s/g, '');
    expect(flat).toContain('Revisióndelmuro'); // el título de la sección
    expect(flat).toContain('Lasuperficiecríticacruzaelmuro:esteFSnoeseldeestabilidadglobal.');
    expect(flat).toContain('FSnoválido');
    // El resto del informe tiene sus propios «_» (m_α); la sección nueva no.
    const review = text.slice(text.indexOf('Revisión del muro'), text.indexOf('Datos del modelo'));
    expect(review.length).toBeGreaterThan(500);
    expect(review).not.toContain('_');
  }, 30_000);

  it('sin bloqueo: dónde pasa, qué kh se usó y la línea de validación', () => {
    const content = buildReportContent(input(secClear));
    const paragraphs = content.sections[1]!.blocks.filter((b) => b.kind === 'paragraph').map((b) => (b as { text: string }).text);
    expect(content.sections[1]!.blocks[0]).toEqual({ kind: 'kv', rows: [['Estado', 'Sin bloqueo']] });
    expect(paragraphs[0]).toMatch(/^La superficie crítica pasa bajo el pie del muro \(a \d,\d\d m\)\.$/);
    expect(paragraphs.join(' ')).toContain('Sismo pseudoestático: kh = 0,150 y kv = −0,050');
    expect(paragraphs.join(' ')).toContain('El motor de taludes está verificado en los casos de verificación de taludes.');
    expect(content.sections.find((s) => s.id === 'results')!.blocks[0]).toMatchObject({ kind: 'table' }); // sin el párrafo de «no válido»
  });

  it('buildReportInput solo lleva la sección cuando se le pasa; sin ella la entrada no tiene la clave (la prueba dorada sigue igual)', () => {
    const r = run(okReport);
    expect('wallReview' in buildReportInput(r)).toBe(false);
    expect('wallReview' in buildReportInput(r, new Date(), null)).toBe(false);
    expect(buildReportInput(r, new Date(), secBlocked).wallReview).toEqual(secBlocked);
  });
});
