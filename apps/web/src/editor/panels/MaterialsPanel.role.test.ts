// MB-E35.3 (punto 4 del brief): en un documento con rol, la tarjeta del material con rol es de solo lectura y dice que es el muro rígido y que lo crea el diseño de muros; un suelo de
// 5000/45 o con el id reservado es una tarjeta editable. Sin rol, la tarjeta del criterio heredado (MB-E33.9) no cambia.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME, RIGID_PROTECTED_TEXT, RIGID_ROLE_PROTECTED_TEXT } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import type { ModelDoc } from '../types';
import { createFakeStore } from './fakeStore';
import { MaterialsPanel } from './MaterialsPanel';

const soil: Material = { id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32 };
const rock: Material = { id: 'roca', name: 'Roca', model: 'mohr_coulomb', unit_weight: 24, cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION };
const reserved: Material = { id: RIGID_MATERIAL_ID, name: RIGID_NAME, model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 28 };
const concrete: Material = { id: 'concreto', name: 'Concreto', role: 'rigid_wall', model: 'mohr_coulomb', unit_weight: 24, cohesion: 3500, friction_angle: 40 };

function html(materials: Material[]): string {
  const doc = {
    format: 'opengeoslide', version: '0.9', meta: {}, units: 'SI', materials,
    regions: materials.map((m, i) => ({ material: m.id, polygon: [[i * 10, 0], [i * 10, 10], [i * 10 + 10, 10], [i * 10 + 10, 0]] })),
    water: null, slope: { direction: 'auto' }, analysis: { methods: ['spencer'], slices: 50, surface: { type: 'circle', xc: 20, yc: 25, r: 20 } },
  } as unknown as ModelDoc;
  return renderToStaticMarkup(createElement(MaterialsPanel, { store: createFakeStore(doc) }));
}
function card(markup: string, id: string): string {
  const found = markup.split('<fieldset').slice(1).map((c) => c.split('</fieldset>')[0]!).find((c) => c.includes(`<legend>Material ${id}</legend>`));
  if (!found) throw new Error(`sin tarjeta de ${id}`);
  return found;
}
const inputs = (c: string): string[] => c.match(/<input\b[^>]*>/g) ?? [];

describe('MB-E35.3 · la tarjeta con rol', () => {
  const markup = html([soil, rock, reserved, concrete]);

  it('el material con rol es de solo lectura y su tarjeta dice que es el muro rígido y que lo crea el diseño de muros', () => {
    const c = card(markup, 'concreto');
    expect(c).toContain('data-protected="true"');
    expect(c).toContain('data-testid="material-protected"');
    expect(c).toContain(RIGID_ROLE_PROTECTED_TEXT.replace(/&/g, '&amp;'));
    expect(c).not.toContain('región rígida del puente');
    for (const i of inputs(c)) {
      expect(i).toContain('readOnly=""');
      expect(i).toContain('aria-readonly="true"');
    }
    expect(c).toContain('value="3500"');
  });

  it('un suelo de 5000/45 y un suelo con el id y el nombre reservados son tarjetas editables, sin el texto del muro', () => {
    for (const id of ['roca', RIGID_MATERIAL_ID]) {
      const c = card(markup, id);
      expect(c, id).not.toContain('data-protected');
      expect(c, id).not.toContain('material-protected');
      expect(inputs(c).some((i) => !i.includes('readOnly')), id).toBe(true);
    }
  });
});

describe('MB-E35.3 · sin rol, la tarjeta heredada no cambia', () => {
  const markup = html([soil, rock]);
  it('la roca de 5000/45 sigue protegida con el texto de MB-E33.9', () => {
    const c = card(markup, 'roca');
    expect(c).toContain('data-protected="true"');
    expect(c).toContain(RIGID_PROTECTED_TEXT.replace(/&/g, '&amp;'));
  });
});
