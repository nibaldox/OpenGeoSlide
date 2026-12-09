// MB3-E13 U-08 · los textos del motor se ven literales: sin `Sub` (que volvía subíndice todo `_xxx` y mutilaba «bond_exceeds_max») y con los identificadores en `<code>`.
// Lo que se prueba, en cada sitio donde la 0.3 muestra un mensaje del motor (incidencias del editor, avisos y errores de Resultados, error del Lienzo):
//   · ningún subíndice (ni la etiqueta `<sub>` ni los subíndices Unicode ₐ-ₜ, ᵢ-ᵪ, 𝒸…);
//   · el texto visible, sin las etiquetas, es el mensaje del motor carácter por carácter;
//   · las palabras con «_», las rutas y los valores entre comillas van en `<code>`.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Doc, Issue } from '../form';
import { fieldId, type FormContext } from '../formFields';
import type { WallErrorView } from '../format';
import { editor } from './editor';
import { edited } from './editor/validate03.cases';
import { EngineText, engineSegments } from './engineText';
import type { AnchoredViewProps } from './module';
import { Canvas03 } from './results/Canvas03';
import { CASES_03, caseNamed, type Case03 } from './results/fixtures.testutil';
import { Results03 } from './results/Results03';

const noop = (): void => undefined;
/** El texto visible de un HTML estático: sin etiquetas y con las entidades de React deshechas. */
export const visible = (html: string): string =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
/** Subíndices Unicode: las letras en subíndice (ₐ-ₜ, ᵢ-ᵪ) y las cursivas matemáticas que dejaba `Sub` en algunos navegadores (𝒸, 𝒹…). */
const UNICODE_SUBSCRIPT = /[\u2080-\u209c\u1d62-\u1d6a\u{1d49c}-\u{1d59f}]/u;

/** Mensajes reales del motor (informes y errores de `ogs wall`): con guiones bajos, rutas, comillas y acentos graves. */
const ENGINE_MESSAGES = [
  'la fila 1 no es viable: bond_exceeds_max',
  'debe ser "das_chang" o "terzaghi" o "bjerrum_eide"',
  'no corresponde con by_stratum: true',
  'el empotramiento dado (wall.embedment.depth = 3,00 m) no se verifica; el puente al talud lo usa tal cual',
  'el empotramiento del muro bajo el sello no se verifica (wall.embedment.method "none")',
  'Ns = σv/c_u = 4,41 supera 4 (GEC 4, ap. C, p. C-1): con arcilla blanda a media bajo el sello no se desarrolla pasivo',
  'el perfil W16x26 (S_x = 629,3 cm³) se eligió solo por el módulo resistente',
  'debe ser mayor que wall.height',
  'debe estar entre table_depth y height',
  'combinación no válida de la tabla 6 de FHWA: soil "silt_clay_low_plasticity" con density "dense"',
  'el documento no coincide con el esquema: missing field `allowable_ratio`',
  'el documento no coincide con el esquema: unknown field `__clave_desconocida__`, expected one of `id`, `title`, `notes`',
  'el documento no coincide con el esquema: invalid type: string "\\"3\\"", expected f64',
  'versión no admitida: "0.1"; este motor lee la 0.7, la 0.8 y la 0.9',
  'falta: la fila 2 usa by_stratum',
  'la viga continua de apoyos rígidos levanta en fila 2, sello: la reacción más negativa es -65,2 kN/m (anchors.rows[1])',
  'ground.strata[0].top_depth no puede ser negativa',
];

describe('engineSegments (el formateador)', () => {
  it('los tramos unidos son el mensaje del motor, carácter por carácter', () => {
    for (const message of ENGINE_MESSAGES) expect(engineSegments(message).map((s) => s.text).join(''), message).toBe(message);
  });

  it('pone en código las palabras con «_», las rutas con puntos o corchetes y los valores entre comillas o acentos graves', () => {
    const codes = (message: string): string[] => engineSegments(message).filter((s) => s.code).map((s) => s.text);
    expect(codes('la fila 1 no es viable: bond_exceeds_max')).toEqual(['bond_exceeds_max']);
    expect(codes('debe ser "das_chang" o "terzaghi" o "bjerrum_eide"')).toEqual(['"das_chang"', '"terzaghi"', '"bjerrum_eide"']);
    expect(codes('el empotramiento (wall.embedment.method "none") no se verifica')).toEqual(['wall.embedment.method', '"none"']);
    expect(codes('ground.strata[0].top_depth y anchors.rows[1] y rows[2]')).toEqual(['ground.strata[0].top_depth', 'anchors.rows[1]', 'rows[2]']);
    expect(codes('Ns = σv/c_u = 4,41 y S_x = 629,3 cm³')).toEqual(['c_u', 'S_x']);
    expect(codes('missing field `allowable_ratio`, expected `a` or `b`')).toEqual(['`allowable_ratio`', '`a`', '`b`']);
    expect(codes('invalid type: string "\\"3\\"", expected f64')).toEqual(['"\\"3\\""']);
  });

  it('«x» sin espacios es un valor entre comillas, como \"x\" (MB3-E14 C1-2); un «…» con espacios sigue siendo prosa', () => {
    const codes = (message: string): string[] => engineSegments(message).filter((s) => s.code).map((s) => s.text);
    const mismatch = 'el N del SPT (30) queda fuera del rango 11–30 de la densidad «medium_dense» de la tabla 6 (suelo «sand»)';
    expect(codes(mismatch)).toEqual(['«medium_dense»', '«sand»']);
    expect(engineSegments(mismatch).map((s) => s.text).join('')).toBe(mismatch);
    expect(codes('densidad «loose», «dense» y «stiff»; suelo «gravel»')).toEqual(['«loose»', '«dense»', '«stiff»', '«gravel»']);
    expect(codes('la tabla 6 (suelo \"sand\", densidad \"dense\")')).toEqual(['\"sand\"', '\"dense\"']);
    expect(codes('un valor «entre comillas con espacios» es prosa')).toEqual([]);
    expect(codes('«a b» y «c»')).toEqual(['«c»']);
    expect(codes('abre « sin cierre y x» sobrante')).toEqual([]);
  });

  it('el aviso `bond_density_mismatch` se ve entero, con los valores «…» en <code>', () => {
    const message = 'el N del SPT (30) queda fuera del rango 11–30 de la densidad «medium_dense» de la tabla 6 (suelo «sand»)';
    const html = renderToStaticMarkup(createElement(EngineText, { text: message }));
    expect(visible(html)).toBe(message);
    expect(html).toContain('<code>«medium_dense»</code>');
    expect(html).toContain('<code>«sand»</code>');
  });

  it('no toca lo que no es un identificador: cifras con coma o punto, páginas, abreviaturas y fin de frase', () => {
    for (const message of ['FS de fondo = 1,44 es menor que el mínimo 1,5 (GEC 4, p. 107)', 'este motor lee la 0.7 y la 0.8.', 'GEC 4, ap. C, p. C-1: con arcilla blanda.', 'se eligió el perfil W16x26 con 629,3 cm³ y 3,00 m.']) {
      expect(engineSegments(message).filter((s) => s.code).map((s) => s.text), message).toEqual([]);
    }
  });
});

// ── Dónde se muestran ───────────────────────────────────────────────────────────────────────────────────────────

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
const errorRun = (message: string, path = 'basal.method'): AnchoredViewProps['run'] => ({
  kind: 'error',
  revision: 1,
  fatal: false,
  view: { kind: 'document', code: 'InvalidDocument', path, message, raw: `InvalidDocument: ${path}: ${message}` } satisfies WallErrorView,
});
const renderView = (view: typeof Results03, props: AnchoredViewProps): string => renderToStaticMarkup(createElement(view, props));
/** Lo que el formulario muestra de las incidencias: el banner del paso y el mensaje bajo cada campo (el resto del formulario lleva rótulos propios con subíndices). */
const form = (step: string, doc: Doc, issues: Issue[]): string => {
  const ctx: FormContext = { doc, issues, onSet: noop, onDraft: noop };
  const html = renderToStaticMarkup(createElement(editor.Form, { ctx, onReplace: noop, step }));
  return [/<div class="wall-error"[^>]*>[^]*?<\/ul><\/div>/.exec(html)?.[0] ?? '', ...(html.match(/<p class="wall-issue"[^>]*>[^]*?<\/p>/g) ?? [])].join('\n');
};

/** La sección «Avisos del motor» de Resultados: lo que el motor escribió. La tabla de hipótesis lleva fórmulas con subíndices propios (P_ap, z_w): no es un mensaje. */
const warningsOf = (html: string): string => /<section[^>]*wa03-section-warnings[^>]*>[^]*?<\/section>/.exec(html)?.[0] ?? '';

function expectLiteral(html: string, message: string, ...identifiers: string[]): void {
  expect(html, 'sin subíndices (etiqueta)').not.toContain('<sub');
  expect(visible(html), 'sin subíndices (Unicode)').not.toMatch(UNICODE_SUBSCRIPT);
  expect(visible(html), 'el mensaje del motor, carácter por carácter').toContain(message);
  for (const id of identifiers) expect(html, `«${id}» en <code>`).toMatch(new RegExp(`<code>${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/"/g, '&quot;')}</code>`));
}

describe('Resultados: avisos y errores del motor', () => {
  it('«la fila 1 no es viable: bond_exceeds_max» se ve entero, con la razón en <code>, en cada fila no factible', () => {
    const c = caseNamed('fila_no_factible');
    const html = warningsOf(renderView(Results03, base(c)));
    const warnings = c.report.warnings.filter((w) => w.code === 'row_not_feasible');
    expect(warnings.length).toBeGreaterThan(0);
    for (const w of warnings) expectLiteral(html, w.message, 'bond_exceeds_max');
    // La sección de avisos lleva el texto del motor sin cambiarle ni la inicial.
    expect(visible(html)).toContain('la fila 1 no es viable: bond_exceeds_max');
  });

  it('todos los avisos de los informes reales se ven como los escribe el motor, sin subíndices', () => {
    let seen = 0;
    for (const c of CASES_03) {
      const html = warningsOf(renderView(Results03, base(c)));
      expect(html, c.name).not.toContain('<sub');
      expect(visible(html), c.name).not.toMatch(UNICODE_SUBSCRIPT);
      for (const w of c.report.warnings) {
        seen += 1;
        expect(visible(html), `${c.name}: ${w.code}`).toContain(w.message);
      }
    }
    expect(seen).toBeGreaterThan(15);
  });

  it('las razones de una fila no factible de la tabla y del aviso de la sección siguen en texto propio; solo el aviso del motor trae el código', () => {
    const html = renderView(Results03, base(caseNamed('fila_no_factible')));
    const beforeWarnings = html.split('data-testid="wa03-section-warnings"')[0]!;
    expect(visible(beforeWarnings)).toContain('No factible: el bulbo supera la longitud máxima');
    expect(visible(beforeWarnings)).not.toMatch(/bond_exceeds_max/);
  });

  it('un error del motor o del documento va literal, con la ruta como «Ir al campo» y los identificadores en <code>', () => {
    const message = 'debe ser "das_chang" o "terzaghi" o "bjerrum_eide"';
    const html = renderView(Results03, { ...base(caseNamed('fhwa_ejemplo_1')), run: errorRun(message) });
    expectLiteral(html, message, '"das_chang"', '"terzaghi"', '"bjerrum_eide"');
    const by = 'no corresponde con by_stratum: true';
    expectLiteral(renderView(Results03, { ...base(caseNamed('fhwa_ejemplo_1')), run: errorRun(by, 'anchors.rows[0].bond.ultimate_transfer') }), by, 'by_stratum');
  });
});

describe('Lienzo: el error del motor', () => {
  it('se ve literal y con sus identificadores en <code>', () => {
    const message = 'no corresponde con by_stratum: true';
    const html = renderView(Canvas03, { ...base(caseNamed('fhwa_ejemplo_1')), run: errorRun(message, 'anchors.rows[0].bond.ultimate_transfer') });
    expectLiteral(html, message, 'by_stratum');
    const text: AnchoredViewProps['run'] = { kind: 'error', revision: 1, fatal: false, view: { kind: 'text', message: 'ogs wall: la fila 1 no es viable: bond_exceeds_max' } };
    expectLiteral(renderView(Canvas03, { ...base(caseNamed('fhwa_ejemplo_1')), run: text }), 'ogs wall: la fila 1 no es viable: bond_exceeds_max', 'bond_exceeds_max');
  });
});

describe('Editor: incidencias de validación', () => {
  const doc = edited();
  const methodMessage = 'debe ser "das_chang" o "terzaghi" o "bjerrum_eide"';
  const issues: Issue[] = [
    { path: 'basal.method', message: methodMessage },
    { path: 'anchors.rows[1].bond.ultimate_transfer', message: 'no corresponde con by_stratum: true' },
  ];

  it('bajo el campo y en el banner del paso, el mensaje va literal con sus identificadores en <code>', () => {
    const fondo = form('fondo', doc, issues);
    expectLiteral(fondo, methodMessage, '"das_chang"', '"terzaghi"', '"bjerrum_eide"');
    // dos veces: el banner del paso y el mensaje bajo el campo
    expect(fondo.split('<code>&quot;das_chang&quot;</code>').length - 1).toBe(2);
    expect(fondo).toContain(`id="${fieldId('basal.method')}-error-0"`);
    expectLiteral(form('anclajes', doc, issues), 'no corresponde con by_stratum: true', 'by_stratum');
  });

  it('los rótulos propios con símbolos (c_u en el aviso de «Falta la resistencia no drenada») siguen con subíndices: Sub queda para lo propio', () => {
    const lacking = edited(['ground.strata[1].undrained_strength', undefined]);
    const html = renderToStaticMarkup(createElement(editor.Form, { ctx: { doc: lacking, issues: [], onSet: noop, onDraft: noop }, onReplace: noop, step: 'fondo' }));
    expect(html).toContain('Falta la resistencia no drenada c<sub>u</sub> en el estrato');
  });
});

describe('Resultados: la fuente de las hipótesis (MB3-E14 C1-1)', () => {
  const sourceWith = (c: Case03, source: string): Case03 => ({ ...c, report: { ...c.report, assumptions: c.report.assumptions.map((a) => (a.id === 'bond_transfer' ? { ...a, source } : a)) } });
  const hypotheses = (html: string): string => /<section[^>]*wa03-section-assumptions[^>]*>[^]*?<\/section>/.exec(html)?.[0] ?? '';
  const tableSource = 'dato del FHWA (tabla 6, suelo "sand_and_gravel", densidad "medium_dense")';

  it('«by_stratum» de un documento por estrato: la fuente del informe real se ve entera, con la ruta en <code>', () => {
    const c = caseNamed('nueve_estratos_por_estrato');
    const source = c.report.assumptions.find((a) => a.id === 'bond_transfer')!.source;
    expect(source).toContain('bond_ultimate_transfer');
    const html = hypotheses(renderView(Results03, base(c)));
    expect(visible(html)).toContain(source);
    expect(html).toContain('<code>ground.strata[].bond_ultimate_transfer</code>');
    expect(html).not.toContain('<sub>ultimate</sub>');
    expect(visible(/<td>[^<]*dato del documento por estrato[^]*?<\/td>/.exec(html)![0]), 'sin subíndices en la fuente').not.toMatch(UNICODE_SUBSCRIPT);
  });

  it('«medium_dense» y «sand_and_gravel» de la tabla 6 se ven literales', () => {
    const html = hypotheses(renderView(Results03, base(sourceWith(caseNamed('nueve_estratos_por_estrato'), tableSource))));
    expect(visible(html)).toContain(tableSource);
    expect(html).toContain('<code>&quot;medium_dense&quot;</code>');
    expect(html).toContain('<code>&quot;sand_and_gravel&quot;</code>');
    expect(html).not.toContain('<sub>dense</sub>');
  });

  it('la primera columna conserva sus subíndices propios (P_ap, K_A, z_w)', () => {
    const c = caseNamed('nueve_estratos_por_estrato');
    const html = hypotheses(renderView(Results03, base(c)));
    const firstColumn = [...html.matchAll(/<tr><td[^>]*>([^]*?)<\/td>/g)].map((m) => m[1]!);
    expect(firstColumn.length).toBeGreaterThan(3);
    expect(firstColumn.join('')).not.toContain('<code>');
    expect(html).toContain('<sub>');
  });
});
