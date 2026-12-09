// MB3-E13 U-05, U-06, U-07 y U-10 · «Ir al campo» llega a un control (o al elemento que lo contiene) y la cohesión fija comunica su error. Todo en Node, sobre el formulario pintado:
// `WallApp` enfoca `document.getElementById(fieldId(ruta))` y, si no existe, cae en el primer campo del paso. Aquí se comprueba que cada ruta con «Ir al campo» tiene su elemento.
//   U-05  `wall.beam` es una ruta del informe (la viga continua): se corrige en Anclajes, con la profundidad y la separación; las demás rutas del informe no son campos (`null`).
//   U-06  `anchors.rows[i]` y `ground.strata[i]` (avisos por fila o estrato): el elemento de la lista lleva su id y `tabIndex=-1`.
//   U-07  un campo oculto por su condición: su id existe (un destino que pasa el foco) y apunta al control que gobierna la condición; `wall.embedment.method` lleva el id de su ruta.
//   U-10  la cohesión fija lleva el error en `aria-describedby` y `aria-invalid`.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Doc, Issue } from '../../form';
import { fieldId, type FormContext } from '../../formFields';
import { editor } from './index';
import { stepOfPath03 } from './steps03';
import { DIAPHRAGM, TERZAGHI, edited, type Edit } from './validate03.cases';
import { validateLocal03 } from './validate03';

const noop = (): void => undefined;
const render = (step: string, doc: Doc, issues: Issue[] = validateLocal03(doc)): string => {
  const ctx: FormContext = { doc, issues, onSet: noop, onDraft: noop };
  return renderToStaticMarkup(createElement(editor.Form, { ctx, onReplace: noop, step }));
};
/** La etiqueta de apertura del elemento con ese id. */
const tagWithId = (html: string, id: string): string | undefined => new RegExp(`<[a-z0-9]+[^>]*\\bid="${id}"[^>]*>`).exec(html)?.[0];
const idsOf = (html: string): string[] => [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]!);

describe('U-05 · stepOfPath03 con las rutas del informe', () => {
  it('`wall.beam` (el aviso de levantamiento de la viga) va al paso Anclajes, donde se corrige con la profundidad y la separación', () => {
    expect(stepOfPath03('wall.beam')).toBe('anclajes');
    expect(editor.stepOfPath('wall.beam')).toBe('anclajes');
    expect(stepOfPath03('wall.beam.reactions')).toBe('anclajes');
  });

  it('las demás rutas del informe (`wall.moments`, `wall.section`, `wall.m_design`…) no son campos: sin paso', () => {
    for (const path of ['wall.moments', 'wall.moments.m1_cantilever', 'wall.section', 'wall.m_design', 'wall.shear_max', 'wall.section.profile']) expect(stepOfPath03(path), path).toBeNull();
  });

  it('los campos de `wall` siguen en el paso Muro', () => {
    for (const path of ['wall', 'wall.construction', 'wall.height', 'wall.profile_spacing', 'wall.embedment', 'wall.embedment.method', 'wall.embedment.depth', 'wall.shear_capacity']) expect(stepOfPath03(path), path).toBe('muro');
  });
});

describe('U-06 · los elementos de una lista llevan el id de su ruta', () => {
  it('cada estrato, cada fila y cada perfil del catálogo: `id` de la ruta del elemento y `tabIndex=-1` (se enfoca, no se tabula)', () => {
    const suelo = render('suelo', edited());
    for (const i of [0, 1]) {
      const tag = tagWithId(suelo, fieldId(`ground.strata[${i}]`));
      expect(tag, `ground.strata[${i}]`).toBeDefined();
      expect(tag).toContain('tabindex="-1"');
    }
    const anclajes = render('anclajes', edited());
    for (const i of [0, 1, 2]) expect(tagWithId(anclajes, fieldId(`anchors.rows[${i}]`)), `anchors.rows[${i}]`).toContain('tabindex="-1"');
    const seccion = render('seccion', edited(['structure.catalog', [{ id: 'A', section_modulus: 100, depth: 400, flange_width: 150 }]]));
    expect(tagWithId(seccion, fieldId('structure.catalog[0]'))).toContain('tabindex="-1"');
  });

  it('los ids del formulario no se repiten (los de los elementos no chocan con los de sus campos)', () => {
    for (const step of ['muro', 'suelo', 'agua', 'anclajes', 'seccion', 'fondo']) {
      const ids = idsOf(render(step, edited()));
      expect(new Set(ids).size, step).toBe(ids.length);
    }
  });

  it('todas las rutas de avisos por fila o por estrato del informe tienen su elemento', () => {
    const anclajes = render('anclajes', edited());
    const suelo = render('suelo', edited());
    for (const path of ['anchors.rows[0]', 'anchors.rows[2]']) expect(tagWithId(anclajes, fieldId(path)), path).toBeDefined();
    for (const path of ['ground.strata[0]', 'ground.strata[1]']) expect(tagWithId(suelo, fieldId(path)), path).toBeDefined();
  });
});

describe('U-07 · un campo oculto por su condición se lleva al control que la gobierna', () => {
  /** Documento con una incidencia en un campo que su condición oculta → paso, ruta oculta y control que gobierna la condición. */
  const HIDDEN: [string, Edit[], string, string, string][] = [
    ['wall.profile_spacing con muro pantalla', [...DIAPHRAGM, ['wall.profile_spacing', 3]], 'muro', 'wall.profile_spacing', 'wall.construction'],
    ['wall.embedment.depth con empotramiento «none»', [['wall.embedment', { method: 'none', depth: 3 }]], 'muro', 'wall.embedment.depth', 'wall.embedment.method'],
    ['basal.nc con das_chang', [['basal.nc', 7]], 'fondo', 'basal.nc', 'basal.method'],
    ['basal.length con terzaghi', [...TERZAGHI, ['basal.length', 30]], 'fondo', 'basal.length', 'basal.method'],
    ['anchors.tendon.strand_smts con barra', [['anchors.tendon', { type: 'bar', strand_smts: 260 }]], 'anclajes', 'anchors.tendon.strand_smts', 'anchors.tendon.type'],
    ['anchors.bond.ultimate_transfer con by_stratum', [['anchors.bond.by_stratum', true]], 'anclajes', 'anchors.bond.ultimate_transfer', 'anchors.bond.by_stratum'],
    ['ground.strata[0].bond_ultimate_transfer sin by_stratum', [['ground.strata[0].bond_ultimate_transfer', -1]], 'suelo', 'ground.strata[0].bond_ultimate_transfer', 'ground.strata[0]'],
    ['ground.strata[1].undrained_strength sin basal', [['basal', undefined], ['ground.strata[1].undrained_strength', -5]], 'suelo', 'ground.strata[1].undrained_strength', 'ground.strata[1]'],
  ];

  it.each(HIDDEN)('%s', (_name, edits, step, hidden, governor) => {
    const doc = edited(...edits);
    const issues = validateLocal03(doc);
    expect(issues.map((i) => i.path), 'el documento tiene una incidencia en el campo oculto').toContain(hidden);
    expect(stepOfPath03(hidden)).toBe(step);
    const html = render(step, doc, issues);
    const control = fieldId(hidden);
    const target = tagWithId(html, control);
    expect(target, `«Ir al campo ${hidden}»: hay un elemento con ${control}`).toBeDefined();
    expect(target, 'que pasa el foco al control que gobierna la condición').toContain(`data-goto-field="${fieldId(governor)}"`);
    expect(tagWithId(html, fieldId(governor)), `el control que gobierna (${governor}) existe`).toBeDefined();
    expect(new Set(idsOf(html)).size, 'sin ids repetidos').toBe(idsOf(html).length);
  });

  it('sin una incidencia en el campo oculto no se agrega ningún destino', () => {
    const html = render('muro', edited(...DIAPHRAGM), []);
    expect(tagWithId(html, fieldId('wall.profile_spacing'))).toBeUndefined();
    // el único destino permanente es el alias de `wall.embedment`
    expect(html.match(/data-goto-field/g)).toHaveLength(1);
  });

  it('el selector del método de empotramiento lleva el id de su ruta (`wall.embedment.method`) y `wall.embedment` pasa el foco a él', () => {
    const html = render('muro', edited());
    expect(tagWithId(html, fieldId('wall.embedment.method'))).toMatch(/^<select/);
    expect(tagWithId(html, fieldId('wall.embedment'))).toContain(`data-goto-field="${fieldId('wall.embedment.method')}"`);
    // y su rótulo apunta a él
    expect(html).toContain(`for="${fieldId('wall.embedment.method')}"`);
  });

  it('un error del selector de empotramiento (de `wall.embedment` o de `wall.embedment.method`) queda asociado al selector', () => {
    const issues: Issue[] = [
      { path: 'wall.embedment.method', message: 'la 0.3 admite "none" y "given" (el empotramiento no se verifica)' },
      { path: 'wall.embedment', message: 'debe ser un objeto' },
    ];
    const tag = tagWithId(render('muro', edited(), issues), fieldId('wall.embedment.method'))!;
    expect(tag).toContain('aria-invalid="true"');
    expect(tag).toContain(`${fieldId('wall.embedment.method')}-error-0`);
    expect(tag).toContain(`${fieldId('wall.embedment')}-error-0`);
  });

  it('una fila que usa el común: «Usar el común» lleva el id del campo oculto; con un valor propio, lo lleva el campo', () => {
    const common = render('anclajes', edited());
    const own = render('anclajes', edited(['anchors.rows[0].inclination', 20]));
    const mine = (html: string): string => tagWithId(html, fieldId('anchors.rows[0].inclination')) ?? '';
    // fila 0 sin θ propia
    const base = edited() as { anchors: { rows: Record<string, unknown>[] } };
    const usesCommon = base.anchors.rows[0]!.inclination === undefined;
    expect(usesCommon ? mine(common) : mine(own)).toMatch(usesCommon ? /type="radio"/ : /type="text"/);
    expect(mine(own)).toMatch(/type="text"/);
    expect(idsOf(own).filter((id) => id === fieldId('anchors.rows[0].inclination'))).toHaveLength(1);
  });
});

describe('U-10 · la cohesión fija comunica su error', () => {
  const issues: Issue[] = [{ path: 'ground.strata[0].cohesion', message: 'la 0.3 solo admite cohesion = 0' }];
  const doc = edited(['ground.strata[0].cohesion', 5]);

  it('con cohesión distinta de 0, el campo tiene aria-invalid y su aria-describedby incluye el error y la pista', () => {
    const html = render('suelo', doc, issues);
    const tag = tagWithId(html, fieldId('ground.strata[0].cohesion'))!;
    expect(tag).toContain('aria-invalid="true"');
    const described = /aria-describedby="([^"]+)"/.exec(tag)![1]!.split(' ');
    expect(described).toContain(`${fieldId('ground.strata[0].cohesion')}-error-0`);
    expect(described).toContain(`${fieldId('ground.strata[0].cohesion')}-hint`);
    for (const id of described) expect(idsOf(html), id).toContain(id);
  });

  it('sin incidencia, solo la pista y sin aria-invalid', () => {
    const tag = tagWithId(render('suelo', edited(), []), fieldId('ground.strata[0].cohesion'))!;
    expect(tag).not.toContain('aria-invalid');
    expect(tag).toContain(`aria-describedby="${fieldId('ground.strata[0].cohesion')}-hint"`);
  });
});

// ── MB3-E14 C1-5 ─────────────────────────────────────────────────────────────────────────────────────────────────────

describe('C1-5 · «Ir al campo» de `basal` y `structure`: al primer control del bloque, nunca a «Quitar»', () => {
  const buttonWithText = (html: string, text: string): string => new RegExp(`<button[^>]*>\\s*${text}\\s*</button>`).exec(html)?.[0] ?? '';

  it('`basal` con el bloque presente pasa el foco al selector del método; «Quitar la revisión de fondo» ya no lleva el id de la ruta', () => {
    const html = render('fondo', edited());
    const proxy = tagWithId(html, fieldId('basal'));
    expect(proxy, 'hay un destino para `basal`').toBeDefined();
    expect(proxy).not.toMatch(/^<button/);
    expect(proxy).toContain(`data-goto-field="${fieldId('basal.method')}"`);
    expect(tagWithId(html, fieldId('basal.method'))).toMatch(/^<select/);
    expect(buttonWithText(html, 'Quitar la revisión de fondo')).not.toContain('id=');
    expect(new Set(idsOf(html)).size).toBe(idsOf(html).length);
  });

  it('sin el bloque `basal`, el primer control es «Agregar la revisión de fondo» y lleva el id', () => {
    const html = render('fondo', edited(['basal', undefined]));
    expect(tagWithId(html, fieldId('basal'))).toMatch(/^<button/);
  });

  it('`structure` con la sección presente y `structure.catalog` oculto van al primer control (el límite elástico), no a «Quitar la sección»', () => {
    const html = render('seccion', edited(...DIAPHRAGM, ['structure', { steel_yield: 355, allowable_ratio: 0.6 }]), [{ path: 'structure.catalog', message: 'x' }]);
    const first = fieldId('structure.steel_yield');
    expect(tagWithId(html, first)).toMatch(/^<input/);
    for (const path of ['structure', 'structure.catalog']) {
      const proxy = tagWithId(html, fieldId(path));
      expect(proxy, path).toBeDefined();
      expect(proxy, path).not.toMatch(/^<button/);
      expect(proxy, path).toContain(`data-goto-field="${first}"`);
    }
    expect(buttonWithText(html, 'Quitar la sección')).not.toContain('id=');
    expect(new Set(idsOf(html)).size).toBe(idsOf(html).length);
  });
});

describe('C1-5 · `ultimate_transfer` con la tabla 6 va al selector del modo, que lleva el id de la ruta padre', () => {
  const TABLE = { table: 'fhwa_table_6', soil: 'sand', density: 'dense' };

  it('común con tabla 6: el selector del modo lleva el id de `anchors.bond.ultimate_transfer`', () => {
    const html = render('anclajes', edited(['anchors.bond.ultimate_transfer', TABLE]));
    expect(tagWithId(html, fieldId('anchors.bond.ultimate_transfer'))).toMatch(/^<select/);
    expect(html).toContain(`for="${fieldId('anchors.bond.ultimate_transfer')}"`);
    expect(idsOf(html).filter((id) => id === fieldId('anchors.bond.ultimate_transfer'))).toHaveLength(1);
  });

  it('común con un número: el id de la ruta sigue en el campo numérico y el selector conserva `-mode`', () => {
    const html = render('anclajes', edited());
    expect(tagWithId(html, fieldId('anchors.bond.ultimate_transfer'))).toMatch(/^<input/);
    expect(tagWithId(html, `${fieldId('anchors.bond.ultimate_transfer')}-mode`)).toMatch(/^<select/);
  });

  it('de fila con tabla 6 propia: el selector del modo lleva el id de `anchors.rows[1].bond.ultimate_transfer`', () => {
    const html = render('anclajes', edited(['anchors.rows[1].bond', { ultimate_transfer: TABLE }]));
    const path = 'anchors.rows[1].bond.ultimate_transfer';
    expect(tagWithId(html, fieldId(path))).toMatch(/^<select/);
    expect(idsOf(html).filter((id) => id === fieldId(path))).toHaveLength(1);
  });
});

describe('C1-5 · las rutas raíz (`wall`, `meta`, `ground`, `anchors`) van al encabezado del paso, con `tabIndex=-1`', () => {
  it.each([
    ['wall', 'muro'],
    ['meta', 'muro'],
    ['ground', 'suelo'],
    ['anchors', 'anclajes'],
  ])('%s → paso %s', (path, step) => {
    expect(stepOfPath03(path)).toBe(step);
    expect(editor.stepOfPath(path)).toBe(step);
    const html = render(step, edited());
    const heading = tagWithId(html, fieldId(path));
    expect(heading, `hay un encabezado con ${fieldId(path)}`).toMatch(/^<h3/);
    expect(heading).toContain('tabindex="-1"');
    expect(idsOf(html).filter((id) => id === fieldId(path))).toHaveLength(1);
    // el encabezado nombra su sección
    expect(html).toContain(`aria-labelledby="${fieldId(path)}"`);
    expect(new Set(idsOf(html)).size).toBe(idsOf(html).length);
  });

  it('los demás pasos no cambian: `ground.water` y `ground.surcharge` siguen en Agua, `ground.strata` en Suelo', () => {
    expect(stepOfPath03('ground.water')).toBe('agua');
    expect(stepOfPath03('ground.surcharge')).toBe('agua');
    expect(stepOfPath03('ground.strata[0].top_depth')).toBe('suelo');
  });
});
