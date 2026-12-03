// MB-E33.9 (R-E-01): en el panel Materiales el material del muro se muestra solo para leer, con el texto del contrato asociado a cada campo
// (`aria-describedby`); los demás materiales siguen editables.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME } from '../../bridge/rigidMaterial';
import { UNIT_FACTORS } from '../state/units';
import type { Material } from '../../engine/types';
import type { ModelDoc } from '../types';
import { createFakeStore } from './fakeStore';
import { MaterialsPanel } from './MaterialsPanel';

const TEXT =
  'Este material representa el muro (región rígida del puente). Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';
const soil: Material = { id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32 };
const wall: Material = { id: RIGID_MATERIAL_ID, name: RIGID_NAME, model: 'mohr_coulomb', unit_weight: 23, cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION };

function html(materials: Material[], units = 'SI'): string {
  const doc = {
    format: 'opengeoslide', version: '0.3', meta: {}, units, materials,
    regions: materials.map((m, i) => ({ material: m.id, polygon: [[i * 10, 0], [i * 10, 10], [i * 10 + 10, 10], [i * 10 + 10, 0]] })),
    water: null, slope: { direction: 'auto' }, analysis: { methods: ['spencer'], slices: 50, surface: { type: 'circle', xc: 20, yc: 25, r: 20 } },
  } as unknown as ModelDoc;
  return renderToStaticMarkup(createElement(MaterialsPanel, { store: createFakeStore(doc) }));
}

/** El HTML de la tarjeta (`fieldset.ep-card`) cuyo `legend` dice «Material <id>». */
function card(markup: string, id: string): string {
  const cards = markup.split('<fieldset').slice(1).map((c) => c.split('</fieldset>')[0]!);
  const found = cards.find((c) => c.includes(`<legend>Material ${id}</legend>`));
  if (!found) throw new Error(`sin tarjeta de ${id}`);
  return found;
}
const inputs = (c: string): string[] => c.match(/<input\b[^>]*>/g) ?? [];

describe('MB-E33.9 · tarjeta del material del muro', () => {
  const markup = html([soil, wall]);
  const c = card(markup, RIGID_MATERIAL_ID);

  it('todos sus campos son de solo lectura (readOnly y aria-readonly), no disabled', () => {
    const all = inputs(c);
    expect(all.length).toBeGreaterThanOrEqual(4); // nombre, γ, c′ y φ′ como mínimo
    for (const i of all) {
      expect(i).toContain('readOnly=""');
      expect(i).toContain('aria-readonly="true"');
      expect(i).not.toContain('disabled');
    }
    expect(c).not.toContain('<select');
    expect(c).not.toContain('type="checkbox"');
  });

  it('muestra nombre, γ, c′ y φ′ del muro', () => {
    expect(c).toContain(`value="${RIGID_NAME}"`);
    expect(c).toContain('value="23"');
    expect(c).toContain('value="5000"');
    expect(c).toContain('value="45"');
    expect(c).toContain(RIGID_MATERIAL_ID);
  });

  it('el texto del contrato está visible y cada campo lo referencia con aria-describedby', () => {
    expect(c).toContain(TEXT);
    const noteId = /<p id="([^"]+)"[^>]*>Este material representa/.exec(c)?.[1];
    expect(noteId).toBeTruthy();
    for (const i of inputs(c)) expect((/aria-describedby="([^"]*)"/.exec(i)?.[1] ?? '').split(' ')).toContain(noteId);
  });

  it('sin botones de edición ni de descartar cambios', () => {
    expect(c).not.toContain('Descartar cambios');
    expect(c).not.toContain('material-pending');
  });
});

describe('MB-E33.9 · lo demás sigue editable', () => {
  const markup = html([soil, wall]);

  it('un suelo corriente conserva sus campos editables y no lleva el texto', () => {
    const c = card(markup, 'arena');
    expect(inputs(c).length).toBeGreaterThanOrEqual(4);
    for (const i of inputs(c)) expect(i).not.toContain('readOnly');
    expect(c).not.toContain(TEXT);
    expect(c).toContain('<select');
  });

  it('un suelo con el id reservado que no cumple el criterio sigue editable', () => {
    const natural: Material = { ...soil, id: RIGID_MATERIAL_ID, name: 'Arena natural', cohesion: 5, friction_angle: 35 };
    const c = card(html([natural]), RIGID_MATERIAL_ID);
    for (const i of inputs(c)) expect(i).not.toContain('readOnly');
    expect(c).not.toContain(TEXT);
  });

  it('«Material por región» sigue permitiendo asignar la región del muro a otro material', () => {
    const sel = markup.split('<label').find((l) => l.includes('Material de la región 2'))!;
    expect(sel).toContain('<select');
    expect(sel).not.toContain('disabled');
    expect(sel).toContain(`<option value="arena">`);
  });
});

describe('MB-E33.10.a · el criterio con unidades en el panel (R-P-02, R-P-04)', () => {
  it('en imperial, el muro convertido (otro id y nombre) se muestra protegido', () => {
    const converted: Material = { ...wall, id: 'pantalla', name: 'Pantalla', unit_weight: 150, cohesion: RIGID_COHESION * UNIT_FACTORS.stress };
    const c = card(html([converted], 'imperial'), 'pantalla');
    expect(c).toContain('data-protected="true"');
    expect(c).toContain(TEXT);
  });

  it('en imperial, un talud de roca con c′ = 5000 psf y φ′ = 45° es editable (no es el muro)', () => {
    const rock: Material = { id: 'roca-caliza', name: 'Caliza meteorizada', model: 'mohr_coulomb', unit_weight: 135, cohesion: 5000, friction_angle: 45 };
    const c = card(html([rock], 'imperial'), 'roca-caliza');
    expect(c).not.toContain('data-protected');
    expect(c).not.toContain(TEXT);
    for (const i of inputs(c)) expect(i).not.toContain('readOnly');
  });
});

