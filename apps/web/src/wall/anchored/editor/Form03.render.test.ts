// MB3-E-T1 paso 4 · el formulario de los seis pasos, pintado (sin estado): qué campos salen y cuáles no según el documento (los condicionales de E9 E-3), las listas
// con sus botones nombrados, «usar el común | propio» en las filas, y la estructura accesible (ids únicos, cada control con su rótulo, errores asociados).

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Doc, Issue } from '../../form';
import { fieldId, type FormContext } from '../../formFields';
import { editor } from './index';
import { skeleton03 } from './skeleton03';
import { BY_STRATUM, DIAPHRAGM, edited } from './validate03.cases';

const noop = (): void => undefined;

function render(step: string, doc: Doc, issues: Issue[] = []): string {
  const ctx: FormContext = { doc, issues, onSet: noop, onDraft: noop };
  return renderToStaticMarkup(createElement(editor.Form, { ctx, onReplace: noop, step }));
}
const has = (html: string, path: string): boolean => html.includes(`id="${fieldId(path)}"`);
/** El texto visible; un subíndice se lee con su «_» (`z_e`). */
const text = (html: string): string => html.replace(/<sub>([^<]*)<\/sub>/g, '_$1').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
/** El texto visible sin las rutas (`<code>`) ni los subíndices: no debe llevar «_». */
const plain = (html: string): string => html.replace(/<code>[^<]*<\/code>/g, '').replace(/<[^>]*>/g, ' ');

describe('Muro', () => {
  it('construcción, altura y separación de perfiles (solo con pilotes secantes); el empotramiento dado pide su largo', () => {
    const html = render('muro', edited());
    for (const path of ['meta.id', 'meta.title', 'wall.construction', 'wall.height', 'wall.profile_spacing', 'wall.embedment', 'wall.embedment.depth', 'wall.shear_capacity']) expect(has(html, path), path).toBe(true);
    const diaphragm = render('muro', edited(...DIAPHRAGM));
    expect(has(diaphragm, 'wall.profile_spacing')).toBe(false);
    const none = render('muro', edited(['wall.embedment', { method: 'none' }]));
    expect(has(none, 'wall.embedment.depth')).toBe(false);
    expect(has(none, 'wall.embedment')).toBe(true);
  });

  it('la capacidad de corte dice que solo la usa el puente al talud', () => {
    expect(text(render('muro', edited()))).toContain('Solo la usa el puente al talud');
  });

  it('el esqueleto muestra «Sin valor» en la construcción y los obligatorios sin valor dicen «obligatorio»', () => {
    const html = render('muro', skeleton03());
    expect(html).toContain('Sin valor');
    expect(text(html)).toContain('obligatorio');
  });
});

describe('Suelo', () => {
  it('una lista de estratos con título, y botones Subir, Bajar y Quitar que nombran al estrato', () => {
    const html = render('suelo', edited());
    expect(html.match(/class="wall-item03"/g)).toHaveLength(2);
    expect(text(html)).toContain('Estrato 1: relleno');
    expect(text(html)).toContain('Estrato 2: arena');
    for (const name of ['Subir el estrato 2', 'Bajar el estrato 1', 'Quitar el estrato 2']) expect(html, name).toContain(`aria-label="${name}"`);
    expect(text(html)).toContain('Agregar un estrato');
  });

  it('no se sube el primero, no se baja el último, y con un solo estrato no se quita', () => {
    const two = render('suelo', edited());
    expect(two).toMatch(/id="wl-ground-strata-i0-up"[^>]*disabled/);
    expect(two).toMatch(/id="wl-ground-strata-i1-down"[^>]*disabled/);
    expect(two).not.toMatch(/id="wl-ground-strata-i0-remove"[^>]*disabled/);
    const one = render('suelo', skeleton03());
    expect(one).toMatch(/id="wl-ground-strata-i0-remove"[^>]*disabled/);
  });

  it('c′ = 0 va fijo, de solo lectura y con su pista', () => {
    const html = render('suelo', edited());
    expect(html).toMatch(/id="wf-ground-strata-0-cohesion"[^>]*readOnly=""[^>]*value="0"|id="wf-ground-strata-0-cohesion"[^>]*value="0"[^>]*readonly/i);
    expect(text(html)).toContain('Fija en 0');
  });

  it('las columnas de adherencia por estrato solo con by_stratum', () => {
    expect(has(render('suelo', edited()), 'ground.strata[0].bond_ultimate_transfer')).toBe(false);
    const by = render('suelo', edited(...BY_STRATUM));
    expect(has(by, 'ground.strata[0].bond_ultimate_transfer')).toBe(true);
    expect(has(by, 'ground.strata[1].bond_allowed')).toBe(true);
    // También con la adherencia por estrato de una sola fila.
    expect(has(render('suelo', edited(['anchors.rows[1].bond', { by_stratum: true }], ['anchors.bond.ultimate_transfer', undefined], ['ground.strata[0].bond_ultimate_transfer', 9])), 'ground.strata[1].bond_ultimate_transfer')).toBe(true);
  });

  it('c_u por estrato solo si hay revisión de fondo', () => {
    expect(has(render('suelo', edited()), 'ground.strata[1].undrained_strength')).toBe(true);
    expect(has(render('suelo', edited(['basal', undefined])), 'ground.strata[1].undrained_strength')).toBe(false);
  });

  it('γ_sat es obligatorio donde la napa cruza el estrato', () => {
    const html = render('suelo', edited(['ground.strata[1].unit_weight_sat', undefined]));
    expect(html).toMatch(/id="wf-ground-strata-1-unit_weight_sat-error-0"|id="wf-ground-strata-1-unit-weight-sat-error-0"/);
    const free = render('suelo', edited(['ground.strata[0].unit_weight_sat', undefined]));
    expect(free).not.toMatch(/id="wf-ground-strata-0-unit-weight-sat-error-0"/);
  });
});

describe('Agua y sobrecarga', () => {
  it('con napa: z_w, z_e (por omisión H) y γ_w; sin napa, ninguno', () => {
    const html = render('agua', edited());
    for (const path of ['ground.water', 'ground.water.table_depth', 'ground.water.excavation_depth', 'ground.water.unit_weight']) expect(has(html, path), path).toBe(true);
    const none = render('agua', edited(['ground.water', 'none']));
    expect(has(none, 'ground.water.table_depth')).toBe(false);
    expect(text(render('agua', edited(['ground.water.excavation_depth', undefined])))).toContain('por omisión z_e = H = 10 m');
  });

  it('la sobrecarga pide su coeficiente: ka, k0 o un número', () => {
    const html = render('agua', edited());
    expect(has(html, 'ground.surcharge.pressure')).toBe(true);
    expect(html).toContain('value="ka"');
    expect(html).toContain('value="k0"');
    expect(html).toContain('value="number"');
    const number = render('agua', edited(['ground.surcharge.coefficient', 0.5]));
    expect(has(number, 'ground.surcharge.coefficient')).toBe(true);
    const none = render('agua', edited(['ground.surcharge', undefined]));
    expect(has(none, 'ground.surcharge.pressure')).toBe(false);
  });
});

describe('Anclajes', () => {
  it('lo común, el elemento, el bulbo, el tramo libre y las filas', () => {
    const html = render('anclajes', edited());
    for (const path of ['anchors.inclination', 'anchors.spacing', 'anchors.min_cover', 'anchors.plane_phi', 'anchors.tendon.type', 'anchors.tendon.strand_smts', 'anchors.bond.ultimate_transfer', 'anchors.bond.factor_of_safety', 'anchors.unbonded.min_length']) expect(has(html, path), path).toBe(true);
    expect(html.match(/class="wall-item03"/g)).toHaveLength(3);
    expect(text(html)).toContain('Fila 3');
  });

  it('el torón pide su SMTS y la barra no; con by_stratum no hay q_u común', () => {
    expect(has(render('anclajes', edited(['anchors.tendon', { type: 'bar' }])), 'anchors.tendon.strand_smts')).toBe(false);
    expect(has(render('anclajes', edited(...BY_STRATUM)), 'anchors.bond.ultimate_transfer')).toBe(false);
    expect(has(render('anclajes', edited(...BY_STRATUM)), 'anchors.bond.by_stratum')).toBe(true);
  });

  it('en cada fila, cada campo opcional dice «Usar el común» o «Propio»; la fila 2 trae θ y s propios', () => {
    const html = render('anclajes', edited());
    expect(text(html)).toContain('Usar el común (15°)');
    expect(text(html)).toContain('Usar el común (2,5 m)');
    // Fila 2: θ y s propios con su campo; las filas 1 y 3 usan el común y no pintan el campo.
    expect(has(html, 'anchors.rows[1].inclination')).toBe(true);
    expect(has(html, 'anchors.rows[1].spacing')).toBe(true);
    // (el id de un campo oculto lo lleva su «Usar el común», para que «Ir al campo» llegue: U-07)
    const inputWith = (path: string): string => new RegExp(`<input[^>]*\\bid="${fieldId(path)}"[^>]*>`).exec(html)?.[0] ?? '';
    expect(inputWith('anchors.rows[0].inclination')).toContain('type="radio"');
    expect(inputWith('anchors.rows[2].spacing')).toContain('type="radio"');
    expect(inputWith('anchors.rows[1].inclination')).toContain('type="text"');
    expect(html.match(/type="radio"/g)?.length).toBeGreaterThan(30);
  });

  it('un bulbo propio de una fila abre su detalle y muestra sus campos', () => {
    const html = render('anclajes', edited(['anchors.rows[1].bond', { min_length: 6 }]));
    expect(has(html, 'anchors.rows[1].bond.min_length')).toBe(true);
    expect(html).toMatch(/<details class="wall-details03 wall-span" open="">/);
  });
});

describe('Sección', () => {
  it('sin sección y con pilotes secantes: «Agregar la sección»; con la sección: «Quitar la sección»', () => {
    expect(text(render('seccion', edited(['structure', undefined])))).toContain('Agregar la sección');
    const html = render('seccion', edited());
    expect(text(html)).toContain('Quitar la sección');
    for (const path of ['structure.steel_yield', 'structure.allowable_ratio', 'structure.catalog']) expect(has(html, path), path).toBe(true);
  });

  it('con muro pantalla o tablestaca el paso explica por qué no aplica y no ofrece agregarla', () => {
    for (const construction of ['diaphragm', 'sheet_pile']) {
      const html = render('seccion', edited(['wall.construction', construction], ['wall.profile_spacing', undefined], ['structure', undefined]));
      expect(text(html)).toContain('solo se revisa en un muro de pilotes secantes');
      expect(text(html)).not.toContain('Agregar la sección');
    }
  });

  it('el catálogo propio es una lista de perfiles', () => {
    const html = render('seccion', edited(['structure.catalog', [{ id: 'A', section_modulus: 100, depth: 400, flange_width: 150 }, { id: 'B' }]]));
    expect(html.match(/class="wall-item03"/g)).toHaveLength(2);
    expect(text(html)).toContain('Perfil 1: A');
    expect(has(html, 'structure.catalog[1].section_modulus')).toBe(true);
    expect(text(html)).toContain('Agregar un perfil');
  });
});

describe('Fondo', () => {
  it('sin revisión de fondo: «Agregar la revisión de fondo»', () => {
    expect(text(render('fondo', edited(['basal', undefined])))).toContain('Agregar la revisión de fondo');
  });

  it('L solo con Das y Chang; Nc solo con Terzaghi y Bjerrum y Eide', () => {
    const das = render('fondo', edited());
    expect(has(das, 'basal.length')).toBe(true);
    expect(has(das, 'basal.nc')).toBe(false);
    const terzaghi = render('fondo', edited(['basal.method', 'terzaghi'], ['basal.length', undefined], ['basal.nc', 7]));
    expect(has(terzaghi, 'basal.nc')).toBe(true);
    expect(has(terzaghi, 'basal.length')).toBe(false);
    expect(text(das)).toContain('Quitar la revisión de fondo');
  });

  it('dice qué estratos le faltan de c_u (paso Suelo)', () => {
    expect(text(render('fondo', edited(['ground.strata[1].undrained_strength', undefined])))).toContain('Falta la resistencia no drenada c_u en el estrato 2');
  });
});

describe('las incidencias del paso salen arriba, con su ruta, y asociadas al campo', () => {
  it('«Revise este paso» lista solo las del paso; el campo lleva aria-invalid y aria-describedby', () => {
    const issues: Issue[] = [
      { path: 'wall.height', message: 'debe ser mayor que 0' },
      { path: 'ground.strata[0].unit_weight', message: 'debe ser mayor que 0' },
    ];
    const html = render('muro', edited(['wall.height', 0]), issues);
    expect(text(html)).toContain('Revise este paso');
    expect(html).toContain('<code>wall.height</code>');
    expect(html).toContain('aria-label="Ir al campo wall.height"');
    expect(html).not.toContain('<code>ground.strata[0].unit_weight</code>');
    expect(html).toMatch(/id="wf-wall-height"[^>]*aria-invalid="true"[^>]*aria-describedby="wf-wall-height-error-0"|id="wf-wall-height"[^>]*aria-describedby="wf-wall-height-error-0"[^>]*aria-invalid="true"/);
    expect(html).toContain('id="wf-wall-height-error-0"');
  });
});

describe('estructura accesible de todos los pasos', () => {
  const DOCS: [string, Doc][] = [
    ['completo', edited()],
    ['esqueleto', skeleton03()],
    ['by_stratum, barra y catálogo propio', edited(...BY_STRATUM, ['anchors.tendon', { type: 'bar' }], ['structure.catalog', [{ id: 'A' }]], ['anchors.rows[1].bond', { by_stratum: false, ultimate_transfer: { table: 'fhwa_table_6', soil: 'sand', density: 'loose' } }])],
    ['muro pantalla y napa bajo H', edited(...DIAPHRAGM, ['ground.water.table_depth', 12], ['ground.surcharge.coefficient', 0.4])],
  ];
  const cases: [string, string, Doc][] = DOCS.flatMap(([name, doc]) => editor.steps.map((s): [string, string, Doc] => [name, s.id, doc]));

  it.each(cases)('%s · %s: ids únicos, cada control con su rótulo, cada aria-describedby existe y no hay «_» visibles', (_name, step, doc) => {
    const issues: Issue[] = [{ path: 'wall.height', message: 'x' }, { path: 'anchors.rows[0].depth', message: 'x' }, { path: 'ground.strata[0].unit_weight', message: 'x' }, { path: 'structure.steel_yield', message: 'x' }, { path: 'basal.width', message: 'x' }, { path: 'ground.surcharge.coefficient', message: 'x' }];
    const html = render(step, doc, issues);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1] as string);
    expect(new Set(ids).size, `ids repetidos: ${ids.filter((x, i) => ids.indexOf(x) !== i).join(', ')}`).toBe(ids.length);
    for (const control of html.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
      const tag = control[0];
      const id = /\bid="([^"]+)"/.exec(tag)?.[1];
      const labelled = (id !== undefined && html.includes(`for="${id}"`)) || /aria-label=/.test(tag) || /type="radio"|type="checkbox"/.test(tag);
      expect(labelled, `sin rótulo: ${tag}`).toBe(true);
    }
    for (const described of html.matchAll(/aria-describedby="([^"]+)"/g)) for (const id of (described[1] as string).split(' ')) expect(ids, `aria-describedby → ${id}`).toContain(id);
    for (const labelled of html.matchAll(/aria-labelledby="([^"]+)"/g)) expect(ids).toContain(labelled[1]);
    for (const label of html.matchAll(/\bfor="([^"]+)"/g)) expect(ids, `label for → ${label[1]}`).toContain(label[1]);
    expect(plain(html)).not.toContain('_');
  });
});
