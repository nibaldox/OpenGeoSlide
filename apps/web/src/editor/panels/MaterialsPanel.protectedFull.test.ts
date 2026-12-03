// MB-E33.10.f (R-P-05): la tarjeta del muro protegido muestra, de solo lectura, todo lo que el motor usa del material: las leyes con sus tablas
// (curva τ–σ′n, SHANSEP, Hoek-Brown, Barton-Bandis), la residual, la anisotropía y las juntas. Reutiliza los componentes de visualización de las leyes
// (`MaterialExtras` y `MaterialV08Blocks`) en modo de solo lectura: ningún campo editable, casilla, lista ni botón de agregar o quitar filas.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RIGID_MATERIAL_ID, RIGID_NAME } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import type { ModelDoc } from '../types';
import { createFakeStore } from './fakeStore';
import { MaterialsPanel } from './MaterialsPanel';

const TEXT =
  'Este material representa el muro (región rígida del puente). Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';
const soil: Material = { id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32 };
/** Un muro por id y nombre (criterio b) con el modelo y los campos que se pasen. */
const wall = (over: Partial<Material>): Material => ({ id: RIGID_MATERIAL_ID, name: RIGID_NAME, model: 'mohr_coulomb', unit_weight: 23, ...over }) as Material;

function html(materials: Material[], units = 'SI'): string {
  const doc = {
    format: 'opengeoslide', version: '0.8', meta: {}, units, materials,
    regions: materials.map((m, i) => ({ material: m.id, polygon: [[i * 10, 0], [i * 10, 10], [i * 10 + 10, 10], [i * 10 + 10, 0]] })),
    water: null, slope: { direction: 'auto' }, analysis: { methods: ['spencer'], slices: 50, surface: { type: 'circle', xc: 20, yc: 25, r: 20 } },
  } as unknown as ModelDoc;
  return renderToStaticMarkup(createElement(MaterialsPanel, { store: createFakeStore(doc) }));
}
function protectedCard(m: Material, units = 'SI'): string {
  const cards = html([soil, m], units).split('<fieldset').slice(1);
  // La tarjeta es el `fieldset` con `data-protected`; los bloques de las leyes son `fieldset` anidados dentro de ella: se toma hasta el `Quitar` del muro.
  const start = cards.findIndex((c) => c.includes('data-protected="true"'));
  if (start < 0) throw new Error('sin tarjeta protegida');
  return cards.slice(start).join('<fieldset').split('Quitar el material')[0]!;
}
const inputs = (c: string): string[] => c.match(/<input\b[^>]*>/g) ?? [];
const noteIdOf = (c: string): string | undefined => /<p id="([^"]+)"[^>]*data-testid="material-protected"/.exec(c)?.[1] ?? /<p id="([^"]+)"[^>]*>Este material representa/.exec(c)?.[1];

/** Todo campo es de solo lectura, con `aria-readonly`, sin `disabled`, y el texto del contrato lo describe. */
function expectAllReadOnly(c: string): void {
  const note = noteIdOf(c);
  expect(note).toBeTruthy();
  const all = inputs(c);
  expect(all.length).toBeGreaterThan(0);
  for (const i of all) {
    expect(i, i).toContain('readOnly=""');
    expect(i, i).toContain('aria-readonly="true"');
    expect(i, i).not.toContain('disabled');
    expect((/aria-describedby="([^"]*)"/.exec(i)?.[1] ?? '').split(' '), i).toContain(note);
  }
  expect(c).not.toContain('type="checkbox"');
  expect(c).not.toContain('<select');
  expect(c).not.toContain('<textarea');
}
/** Los únicos controles de la tarjeta de un material con filas son de lectura: ningún botón de agregar ni de quitar filas o familias. */
function expectNoEditControls(c: string): void {
  for (const b of c.match(/<button\b[^>]*>[^<]*/g) ?? []) expect(b, b).toMatch(/Quitar|Descartar/);
  expect(c).not.toContain('agregar una fila');
  expect(c).not.toContain('>Agregar<');
  expect(c).not.toContain('Agregar una familia');
  expect(c).not.toContain('quitar la fila');
  expect(c).not.toContain('quitar la familia');
}
const value = (c: string, v: string): boolean => c.includes(`value="${v}"`);

describe('MB-E33.10.f · tarjeta protegida con residual y anisotropía (P6 del revisor)', () => {
  const m = wall({ cohesion: 5000, friction_angle: 45, residual: { cohesion: 4000, friction_angle: 40 }, anisotropy: [[-30, 0.8], [0, 1], [30, 1.2]] });
  const c = protectedCard(m);

  it('muestra la residual (c y φ residuales) y la anisotropía (tabla α–f y gráfico), de solo lectura', () => {
    expect(c).toContain('data-testid="residual-block"');
    expect(c).toContain('data-testid="anisotropy-block"');
    for (const v of ['4000', '40', '-30', '0,8', '0', '1', '30', '1,2']) expect(value(c, v), v).toBe(true);
    expect(c).toContain('Anisotropía por inclinación de la base');
    expect(c).toContain('Resistencia residual');
    expectAllReadOnly(c);
    expectNoEditControls(c);
  });

  it('la tarjeta conserva lo de antes: identificador, texto del contrato, nombre, γ, c′ y φ′', () => {
    expect(c).toContain(TEXT);
    expect(value(c, RIGID_NAME)).toBe(true);
    expect(value(c, '5000') && value(c, '45') && value(c, '23')).toBe(true);
    expect(c).toContain('data-protected="true"');
  });
});

describe('MB-E33.10.f · juntas', () => {
  const m = wall({
    cohesion: 3500, friction_angle: 40,
    joints: [
      { dip: 60, dip_direction: 'right', a: 10, b: 30, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 28 } },
      { dip: 35, dip_direction: 'left', a: 5, b: 25, strength: { model: 'barton_bandis', phi_r: 30, jrc: 8, jcs: 50000 } },
    ],
  });
  const c = protectedCard(m);

  it('cada familia con su buzamiento, su sentido, su ventana y su ley, de solo lectura', () => {
    expect(c).toContain('data-testid="joints-block"');
    expect(c).toContain('data-testid="joint-0"');
    expect(c).toContain('data-testid="joint-1"');
    for (const v of ['60', '35', '10', '30', '5', '25', '2', '28', '8', '50000']) expect(value(c, v), v).toBe(true);
    expect(c).toContain('Buza hacia');
    expect(c).toMatch(/derecha/);
    expect(c).toMatch(/izquierda/);
    expectAllReadOnly(c);
    expectNoEditControls(c);
  });
});

describe('MB-E33.10.f · leyes de otros modelos (el muro por id y nombre puede tener cualquiera)', () => {
  it('curva τ–σ′n (shear_normal): la tabla y el gráfico', () => {
    const c = protectedCard(wall({ model: 'shear_normal', strength_curve: [[0, 0], [100, 80], [200, 150]] }));
    expect(c).toContain('data-testid="curve-block"');
    for (const v of ['0', '100', '80', '200', '150']) expect(value(c, v), v).toBe(true);
    expectAllReadOnly(c);
    expectNoEditControls(c);
  });

  it('Hoek-Brown: σci, GSI, mi y D, con mb, s y a', () => {
    const c = protectedCard(wall({ model: 'hoek_brown', ucs: 80000, gsi: 60, mi: 10, disturbance: 0.7 }));
    for (const v of ['80000', '60', '10', '0,7']) expect(value(c, v), v).toBe(true);
    expect(c).toMatch(/mb = /);
    expectAllReadOnly(c);
  });

  it('SHANSEP: S, el exponente y la fuente de OCR (OCR constante)', () => {
    const c = protectedCard(wall({ model: 'shansep', shansep: { ratio: 0.25, exponent: 0.8, ocr: 1.5 } }));
    expect(c).toContain('Fuente de OCR');
    for (const v of ['0,25', '0,8', '1,5']) expect(value(c, v), v).toBe(true);
    expectAllReadOnly(c);
  });

  it('SHANSEP con tabla de OCR por cota: las filas', () => {
    const c = protectedCard(wall({ model: 'shansep', shansep: { ratio: 0.25, ocr_by_elevation: [[0, 3], [5, 2], [10, 1.2]] } }));
    for (const v of ['0', '3', '5', '2', '10', '1,2']) expect(value(c, v), v).toBe(true);
    expectAllReadOnly(c);
    expectNoEditControls(c);
  });

  it('SHANSEP con POP', () => {
    const c = protectedCard(wall({ model: 'shansep', shansep: { ratio: 0.3, pop: 120 } }));
    expect(value(c, '120')).toBe(true);
    expectAllReadOnly(c);
  });

  it('Barton-Bandis: φr, JRC y JCS con el gráfico', () => {
    const c = protectedCard(wall({ model: 'barton_bandis', phi_r: 30, jrc: 8, jcs: 50000 }));
    for (const v of ['30', '8', '50000']) expect(value(c, v), v).toBe(true);
    expect(c).toContain('<svg');
    expectAllReadOnly(c);
  });

  it('no drenado con Su variable: Su, la cota de referencia, el gradiente y el límite', () => {
    const c = protectedCard(wall({ model: 'undrained', undrained_strength: 60, strength_datum: 0, strength_gradient: 2, strength_limit: 120 }));
    for (const v of ['60', '0', '2', '120']) expect(value(c, v), v).toBe(true);
    expectAllReadOnly(c);
  });
});

describe('MB-E33.10.f · lo que no cambia', () => {
  it('un muro de Mohr-Coulomb simple no agrega bloques de leyes', () => {
    const c = protectedCard(wall({ cohesion: 5000, friction_angle: 45 }));
    for (const id of ['residual-block', 'anisotropy-block', 'joints-block', 'curve-block']) expect(c).not.toContain(`data-testid="${id}"`);
    expectAllReadOnly(c);
  });

  it('un suelo corriente con residual y anisotropía sigue editable (con sus casillas y botones)', () => {
    const rich: Material = { ...soil, residual: { cohesion: 0, friction_angle: 25 }, anisotropy: [[-30, 0.8], [30, 1.2]] };
    const markup = html([rich]);
    expect(markup).toContain('type="checkbox"');
    expect(markup).toContain('agregar una fila');
    expect(markup).not.toContain('data-protected');
  });
});
