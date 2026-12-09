// T2 · las vistas «Lienzo» y «Resultados» de la 0.3 (E9 E-5), pintadas a HTML estático (sin jsdom). El layout medido en el navegador (ResizeObserver) no corre aquí: las figuras se
// pintan con el hueco que se les da, y el e2e (`docs/mb/e2e/anclado_resultados.mjs`) mide el Lienzo en Chrome.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { WallErrorView } from '../../format';
import type { AnchoredViewProps } from '../module';
import type { AnchoredReport } from '../types03';
import { Canvas03, CanvasFigures03 } from './Canvas03';
import { CASES_03, caseNamed, type Case03 } from './fixtures.testutil';
import { layout03 } from './layout03';
import { docOf, profileGeometry } from './profile03';
import { Results03 } from './Results03';
import { SECTION_ORDER, SECTION_TITLES } from './results03';
import { hud03 } from './summary03';

const noop = () => undefined;
const base = (c: Case03): AnchoredViewProps => ({
  kind: 'anchored_wall',
  doc: c.doc as unknown as AnchoredViewProps['doc'],
  run: { kind: 'ok', revision: 1, report: c.report as never, text: c.text },
  current: true,
  selectedCase: null,
  onSelectCase: noop,
  onGoToField: noop,
  onViewChange: noop,
  missingNotice: null,
  link: { reachable: (path) => path !== '', go: noop },
});
const render = (view: typeof Results03, props: AnchoredViewProps): string => renderToStaticMarkup(createElement(view, props));
const textOf = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const tags = (html: string, re: RegExp): string[] => html.match(re) ?? [];
const fhwa = caseNamed('fhwa_ejemplo_1');
const tres = caseNamed('tres_filas_napa_basal');
const errView: WallErrorView = { kind: 'document', code: 'InvalidDocument', path: 'anchors.rows[0].depth', message: 'debe ser mayor que 0', raw: 'InvalidDocument: anchors.rows[0].depth: debe ser mayor que 0' };

describe('Resultados', () => {
  it('con un cálculo vigente pinta las secciones en el orden del contrato, cada una con su título', () => {
    const html = render(Results03, base(tres));
    const headings = tags(html, /<h3 [^>]*>[^]*?<\/h3>/g).map((h) => textOf(h).trim());
    expect(headings).toEqual(SECTION_ORDER.map((id) => SECTION_TITLES[id]));
    expect(html).toContain('data-testid="wall-results"');
  });
  it('sin basal no hay sección de fondo', () => {
    const headings = tags(render(Results03, base(fhwa)), /<h3 [^>]*>[^]*?<\/h3>/g).map((h) => textOf(h).trim());
    expect(headings).toEqual(SECTION_ORDER.filter((id) => id !== 'basal').map((id) => SECTION_TITLES[id]));
  });
  it('cada tabla tiene su título (caption), su encabezado y sus cifras con coma, alineadas a la derecha', () => {
    const html = render(Results03, base(tres));
    const captions = tags(html, /<caption>[^]*?<\/caption>/g).map((c) => textOf(c).trim());
    expect(captions).toEqual(expect.arrayContaining(['Presión por estrato', 'Cargas por anclaje', 'Filas de anclajes', 'Bulbo por estrato', 'Reacciones de la viga continua', 'Estabilidad de fondo', 'Hipótesis']));
    expect(new Set(captions).size).toBe(captions.length);
    expect(html).toContain('<td class="num">1,44</td>');
    expect(html).toContain('Tributaria, de diseño (kN/m)</th>');
    // Los avisos y las hipótesis son texto del motor («la 0.3», «§5.2.7»): las cifras con punto se buscan en las secciones de tablas.
    expect(textOf(html.split('data-testid="wa03-section-warnings"')[0]!)).not.toMatch(/\d\.\d/);
  });
  it('la carga de diseño y el contraste de rótula van rotulados', () => {
    const text = textOf(render(Results03, base(tres)));
    expect(text).toContain('La carga de diseño es la tributaria');
    expect(text).toContain('Rótula, contraste');
  });
  it('las razones de una fila no factible van en texto y como aviso de la sección', () => {
    const html = render(Results03, base(caseNamed('fila_no_factible')));
    expect(textOf(html)).toContain('No factible: el bulbo supera la longitud máxima');
    expect(tags(html, /<p [^>]*data-testid="wa03-alert"[^>]*>[^]*?<\/p>/g).map((p) => textOf(p).trim())).toContain('La fila 1 no es factible: el bulbo supera la longitud máxima.');
    // El código de la razón no está en las tablas ni en los avisos propios; solo el aviso del motor lo trae, tal cual (engineText.test.ts).
    expect(textOf(html.split('data-testid="wa03-section-warnings"')[0]!)).not.toMatch(/bond_exceeds_max/);
  });
  it('el levantamiento es un aviso visible (role=status) en la viga; sin levantamiento no hay', () => {
    const lev = render(Results03, base(caseNamed('levantamiento')));
    const alerts = tags(lev, /<p [^>]*data-testid="wa03-alert"[^>]*>[^]*?<\/p>/g);
    expect(alerts.some((a) => a.includes('role="status"') && textOf(a).includes('Hay levantamiento en la viga continua'))).toBe(true);
    expect(render(Results03, base(fhwa))).not.toContain('Hay levantamiento');
  });
  it('los avisos del motor llevan «Ir al campo» si el campo se alcanza, y solo la ruta si no', () => {
    const html = render(Results03, base(tres));
    expect(html).toContain('aria-label="Ir al campo wall.embedment"');
    expect(html).toContain('aria-label="Ir al campo basal"');
    const unreachable = render(Results03, { ...base(tres), link: { reachable: () => false, go: noop } });
    expect(unreachable).not.toContain('Ir al campo');
    expect(unreachable).toContain('<code>wall.embedment</code>');
  });
  it('las hipótesis con su fuente llevan fórmulas con subíndices (sin «_» a la vista); los avisos del motor van literales, con sus «_»', () => {
    const html = render(Results03, base(tres));
    expect(textOf(html)).toContain('Envolvente aparente de presiones');
    expect(html).toContain('<sub>w</sub>');
    const [beforeWarnings = '', fromWarnings = ''] = html.split('data-testid="wa03-section-warnings"');
    expect(textOf(beforeWarnings)).not.toMatch(/_/);
    expect(textOf(fromWarnings.split('data-testid="wa03-section-assumptions"')[0]!)).toMatch(/σv\/\s*c_u\s*= 4,41/);
  });
  it('un resultado de otra versión del documento se marca como desactualizado', () => {
    expect(render(Results03, { ...base(tres), current: false })).toContain('data-testid="wall-results-stale"');
    expect(render(Results03, base(tres))).not.toContain('wall-results-stale');
  });
  it('sin cálculo, calculando o con error, lo dice (con «Ir al campo» en el error)', () => {
    expect(textOf(render(Results03, { ...base(tres), run: { kind: 'idle' } }))).toContain('Sin resultados. Pulse «Calcular»');
    expect(textOf(render(Results03, { ...base(tres), run: { kind: 'running', revision: 1 } }))).toContain('Calculando…');
    const err = render(Results03, { ...base(tres), run: { kind: 'error', revision: 1, fatal: false, view: errView } });
    expect(err).toContain('data-testid="wall-error"');
    expect(err).toContain('aria-label="Ir al campo anchors.rows[0].depth"');
    expect(textOf(err)).toContain('debe ser mayor que 0');
  });
  it('un error de una versión anterior se marca como tal; con el documento sin cambios, no (MB3-E15 E15-2)', () => {
    const run = { kind: 'error', revision: 1, fatal: false, view: errView } as const;
    expect(render(Results03, { ...base(tres), run, current: false })).toContain('data-testid="wall-error-stale"');
    expect(render(Results03, { ...base(tres), run, current: true })).not.toContain('wall-error-stale');
  });
  it('las tablas anchas son regiones con nombre cuando desbordan (ScrollRegion), y los ids de las secciones son únicos', () => {
    const html = render(Results03, base(tres));
    const ids = tags(html, /<h3 id="([^"]+)"/g).map((h) => /id="([^"]+)"/.exec(h)![1]!);
    expect(new Set(ids).size).toBe(ids.length);
    expect(tags(html, /<section [^>]*aria-labelledby="[^"]+"/g).length).toBe(ids.length);
  });
});

describe('Lienzo', () => {
  it('con un cálculo vigente: la tarjeta, el HUD compacto con la línea del contrato y las dos figuras', () => {
    const html = render(Canvas03, base(tres));
    expect(html).toContain('data-testid="wall-canvas"');
    expect(html).toContain('data-kind="anchored_wall"');
    expect(html).toContain('data-testid="result-summary"');
    expect(textOf(tags(html, /<button [^>]*data-testid="wall-hud-pill"[^>]*>[^]*?<\/button>/g)[0]!)).toContain(hud03(tres.report)!.compact.split(' · ')[0]!);
    expect(tags(html, /<svg [^>]*role="img"/g).length).toBe(2);
    expect(html).toContain('data-testid="wa03-legend"');
    expect(html).toContain('data-testid="wa03-pressure-legend"');
  });
  it('el cuerpo del HUD dice las líneas, el veredicto sin FS global y los avisos del motor', () => {
    const html = render(Canvas03, base(tres));
    expect(textOf(html)).toContain('FS fondo');
    expect(textOf(html)).toContain('1,44');
    expect(textOf(html)).toContain('mín. 1,5 · Das y Chang');
    expect(textOf(html)).toContain('Todas las filas son factibles.');
    expect(textOf(html)).toContain('avisos del motor');
    expect(textOf(html)).not.toMatch(/FS m[ií]n|FS global/);
    expect(html).toContain('Ver tabla de resultados');
  });
  it('sin cálculo: lo dice en el HUD y en el hueco, sin figuras', () => {
    const html = render(Canvas03, { ...base(tres), run: { kind: 'idle' } });
    expect(textOf(html)).toContain('Sin resultados. Pulse «Calcular»');
    expect(textOf(html)).toContain('La figura a escala sale del cálculo');
    expect(html).not.toContain('role="img"');
  });
  it('con error del motor: el error con su «Ir al campo»', () => {
    const html = render(Canvas03, { ...base(tres), run: { kind: 'error', revision: 1, fatal: false, view: errView } });
    expect(html).toContain('data-testid="rs-engine-error"');
    expect(html).toContain('aria-label="Ir al campo anchors.rows[0].depth"');
  });
  it('un error de una versión anterior se marca como tal; con el documento sin cambios, no (MB3-E15 E15-2)', () => {
    const run = { kind: 'error', revision: 1, fatal: false, view: errView } as const;
    expect(render(Canvas03, { ...base(tres), run, current: false })).toContain('data-testid="rs-error-stale"');
    expect(render(Canvas03, { ...base(tres), run, current: true })).not.toContain('rs-error-stale');
  });
  it('datos que faltan: el aviso del «Calcular» ocupa el área de mensajes', () => {
    const missing = [{ path: 'wall.height', label: 'Altura H', step: 'wall', stepLabel: 'Muro', section: null }];
    const html = render(Canvas03, { ...base(tres), run: { kind: 'idle' }, missingNotice: missing as never });
    expect(html).toContain('data-testid="wall-missing"');
  });
  it('un resultado de otra versión se pinta atenuado y con su nota', () => {
    const html = render(Canvas03, { ...base(tres), current: false });
    expect(html).toContain('data-state="stale"');
    expect(html).toContain('data-testid="rs-stale-note"');
  });
});

describe('las dos figuras del Lienzo según el hueco', () => {
  const figures = (c: Case03, w: number, h: number): string => {
    const geometry = profileGeometry(c.report, docOf(c.text));
    const layout = layout03({ stageWidth: w, stageHeight: h, box: geometry.box });
    return renderToStaticMarkup(createElement(CanvasFigures03, { report: c.report as AnchoredReport, geometry, layout }));
  };
  it('lado a lado, el perfil primero y las presiones después, cada una en su hueco con su ancho', () => {
    const html = figures(tres, 1100, 640);
    const order = [...html.matchAll(/wa03-(profile|pressure)"/g)].map((m) => m[1]);
    expect(order).toEqual(['profile', 'pressure']);
    expect(tags(html, /<div [^>]*data-testid="wall-fig-slot"/g).length).toBe(2);
  });
  it('cada figura va dentro de un límite de errores y con su nombre', () => {
    const html = figures(fhwa, 366, 480);
    expect(html).toContain('role="img"');
    expect(tags(html, /<svg [^>]*role="img"/g).length).toBe(2);
  });
  it.each(CASES_03.map((c) => [c.name, c] as const))('%s: las dos figuras se pintan en 1100×640 y en 366×480 sin excepciones', (_n, c) => {
    for (const [w, h] of [[1100, 640], [366, 480], [900, 560]] as const) expect(tags(figures(c, w, h), /<svg [^>]*role="img"/g).length).toBe(2);
  });
});
