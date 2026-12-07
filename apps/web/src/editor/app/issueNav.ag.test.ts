// Los Diagnósticos llevan el foco al control de los campos de la v0.10 de un material (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5, E20b §1; pista
// WEB-mat): cada ruta de `validateLocal.v10mat.ts` apunta a un `data-path` que existe en el panel «Materiales» real.
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('../panels/hookHarness')).hookOverrides }));

import type { Material } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import { mount } from '../panels/hookHarness';
import { LoadsPanel } from '../panels/LoadsPanel';
import { MaterialsPanel } from '../panels/MaterialsPanel';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { ModelDoc } from '../types';
import { issueTarget } from './issueNav';

function docWith(first: Partial<Material>, extra: Partial<ModelDoc> = {}): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  d.version = '0.10';
  const base: Material = first.model && first.model !== 'mohr_coulomb' ? { id: 'm1', name: 'Arcilla', model: first.model, unit_weight: 18 } : (d.materials[0] as Material);
  d.materials = [{ ...base, ...first }, d.materials[1] as Material];
  return { ...d, ...extra };
}

const panelPaths = (d: ModelDoc): string[] => {
  const store = createEditorStore(d);
  return mount(() => createElement(MaterialsPanel as never, { store })).nodes.map((n) => n.props['data-path']).filter((p): p is string => typeof p === 'string');
};

function expectField(d: ModelDoc, path: string, fieldPath: string): void {
  const target = issueTarget(path, d);
  expect(target, path).toEqual({ tab: 'materials', selection: { kind: 'material', materialId: d.materials[Number(path.split('/')[2])]!.id }, fieldPath });
  expect(panelPaths(d), `${path} → ${fieldPath}`).toContain(fieldPath);
}

describe('rutas de la v0.10 → control del panel «Materiales»', () => {
  const d = docWith({ piezometric: 'dry', hu: 0.5, bbar: 0.4, bbar_fill: true });

  it('la fuente de la presión (piezometric y pore_grid) es un solo selector', () => {
    expectField(d, '/materials/0/piezometric', '/materials/0/piezometric');
    expectField(docWith({ pore_grid: 'g' }), '/materials/0/pore_grid', '/materials/0/piezometric');
  });

  it('Hu, B̄ y «su peso genera exceso»', () => {
    for (const f of ['hu', 'bbar', 'bbar_fill']) expectField(d, `/materials/0/${f}`, `/materials/0/${f}`);
  });

  it('ru, con ru en el material, lleva a su campo (que sigue en la tarjeta)', () => {
    expectField(docWith({ ru: 0.2, piezometric: 'dry' }), '/materials/0/ru', '/materials/0/ru');
  });

  it('la envolvente R: la casilla, y sus dos campos cuando está marcada', () => {
    const withEnv = docWith({ drawdown: { c_r: 1, phi_r: 2 } }, { analysis: { methods: ['bishop'], rapid_drawdown: { method: 'duncan_3_stage', piezometric_line_before: [[0, 9], [60, 9]] } } });
    expectField(withEnv, '/materials/0/drawdown', '/materials/0/drawdown');
    expectField(withEnv, '/materials/0/drawdown/c_r', '/materials/0/drawdown/c_r');
    expectField(withEnv, '/materials/0/drawdown/phi_r', '/materials/0/drawdown/phi_r');
    // En un material que no es Mohr-Coulomb el panel no muestra la envolvente: a la tarjeta, por su nombre.
    const hb = docWith({ model: 'hoek_brown', ucs: 30000, gsi: 50, mi: 10, disturbance: 0.7, drawdown: { c_r: 1, phi_r: 2 } });
    expectField(hb, '/materials/0/drawdown', '/materials/0/name');
  });

  it('cada ruta de cada incidencia que da `validateLocal` para un material con todos los campos existe en el panel', () => {
    const bad = docWith(
      { piezometric: 'x', pore_grid: 'y', hu: 9, bbar: 9, bbar_fill: true, drawdown: { c_r: -1, phi_r: 99 } },
      { analysis: { methods: ['bishop'], rapid_drawdown: { method: 'bbar', piezometric_line_before: [[0, 9], [60, 9]] } } },
    );
    const paths = validateLocal(bad).filter((i) => i.severity === 'error' && i.path !== null && i.path.startsWith('/materials/0/')).map((i) => i.path as string);
    expect(paths.length).toBeGreaterThan(4);
    for (const p of paths) {
      const target = issueTarget(p, bad);
      expect(target?.tab, p).toBe('materials');
      expect(panelPaths(bad), p).toContain(target!.fieldPath);
    }
  });
});

describe('ruta del exceso de una carga → casilla del panel «Cargas»', () => {
  it('/loads/k/excess_pore_pressure lleva a la casilla de la carga distribuida k, que existe en el panel', () => {
    const d = docWith({}, { loads: [{ type: 'udl', id: 'u1', x1: 5, x2: 10, q: 10, excess_pore_pressure: true }] });
    const target = issueTarget('/loads/0/excess_pore_pressure', d);
    expect(target).toMatchObject({ tab: 'loads', fieldPath: '/loads/0/excess_pore_pressure' });
    const store = createEditorStore(d);
    const paths = mount(() => createElement(LoadsPanel as never, { store })).nodes.map((n) => n.props['data-path']);
    expect(paths).toContain('/loads/0/excess_pore_pressure');
  });
});
