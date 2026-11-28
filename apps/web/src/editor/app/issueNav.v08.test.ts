// M1-1 W-A fase B · Diagnósticos lleva el foco a los campos de la v0.8 (07_CONTRATOS_M1.md E18h §2): `issueNav.ts` conoce las rutas `phi_r`,
// `jrc`, `jcs`, `strength_curve`, `anisotropy`, `residual`, `joints` (con sus subrutas) y `/analysis/strength_state`, y las lleva al
// `data-path` del control del panel que edita ese dato.
//  - una prueba por ruta, con el destino exacto;
//  - cada destino existe en el panel real (`MaterialsPanel`, `AnalysisPanel`) montado con ese mismo modelo;
//  - cada rechazo de la tabla de paridad de la v0.8 (una regla del motor por caso) llega a un control que existe.
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('../panels/hookHarness')).hookOverrides }));

import type { JointSpec, Material, Point } from '../../engine/types';
import { AnalysisPanel } from '../panels/AnalysisPanel';
import { diagnosticsTargetFor } from '../panels/DiagnosticsPanel';
import { mount } from '../panels/hookHarness';
import { MaterialsPanel } from '../panels/MaterialsPanel';
import { createEditorStore } from '../state';
import { V08_PARITY_CASES } from '../state/parityCases.v08';
import { validateLocal } from '../state/validateLocal';
import type { ModelDoc } from '../types';
import { issueTarget, issueTargetFor, type IssueTarget } from './issueNav';
import { stepStates } from './shellModel';

const CURVE: Point[] = [[0, 0], [10, 8], [100, 55]];
const ANISOTROPY: Point[] = [[-90, 1], [10, 1], [25, 0.6], [90, 1]];
const J_MC: JointSpec = { dip: 35, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22 } };
const J_MC_RES: JointSpec = { dip: 70, dip_direction: 'right', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 3, friction_angle: 30, residual: { cohesion: 1, friction_angle: 24 } } };
const J_BB: JointSpec = { dip: 50, dip_direction: 'right', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } };
const J_CURVE: JointSpec = { dip: 12, dip_direction: 'left', a: 0, b: 8, strength: { model: 'shear_normal', strength_curve: CURVE } };

const MC: Material = { id: 'mc', name: 'Suelo', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 30 };
const BB: Material = { id: 'bb', name: 'Estrato', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 };
const SHEAR: Material = { id: 'sn', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, strength_curve: CURVE };
const UNDRAINED: Material = { id: 'un', name: 'Arcilla', model: 'undrained', unit_weight: 18, undrained_strength: 60 };
const HB: Material = { id: 'hb', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7 };

function doc(materials: Material[], analysis: Partial<ModelDoc['analysis']> = {}): ModelDoc {
  return {
    format: 'opengeoslide',
    version: '0.8',
    meta: {},
    units: 'SI',
    materials,
    regions: [{ material: materials[0]!.id, polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }],
    slope: { direction: 'auto' },
    analysis: { methods: ['spencer'], slices: 30, surface: { type: 'circle', xc: 26.17, yc: 59.59, r: 34.8 }, ...analysis },
  };
}

/** Los `data-path` del panel real («Materiales» o «Análisis») montado con el modelo. */
function panelPaths(d: ModelDoc, tab: IssueTarget['tab']): string[] {
  const store = createEditorStore(d);
  const m = mount(() => createElement((tab === 'analysis' ? AnalysisPanel : MaterialsPanel) as never, { store }));
  return m.nodes.map((n) => n.props['data-path']).filter((p): p is string => typeof p === 'string');
}

/** La ruta lleva a `fieldPath` en la pestaña «Materiales», con el material seleccionado, y ese control existe en el panel. */
function expectField(d: ModelDoc, path: string, fieldPath: string): void {
  const target = issueTarget(path, d);
  const k = Number(path.split('/')[2]);
  expect(target, path).toEqual({ tab: 'materials', selection: { kind: 'material', materialId: d.materials[k]!.id }, fieldPath });
  expect(panelPaths(d, 'materials'), `${path} → ${fieldPath}`).toContain(fieldPath);
}

describe('Barton-Bandis (F8.2): phi_r, jrc y jcs', () => {
  const d = doc([MC, BB]);
  it.each(['phi_r', 'jrc', 'jcs'])('/materials/1/%s lleva a su campo', (f) => expectField(d, `/materials/1/${f}`, `/materials/1/${f}`));

  it('en un material que no es Barton-Bandis (campo que el modelo no admite), a la tarjeta del material: su nombre', () => {
    for (const f of ['phi_r', 'jrc', 'jcs']) expectField(d, `/materials/0/${f}`, '/materials/0/name');
  });

  it('un campo de resistencia de otro modelo en un material Barton-Bandis o de curva («no admite el campo») lleva a su nombre', () => {
    const both = doc([BB, SHEAR, MC]);
    for (const f of ['cohesion', 'friction_angle', 'undrained_strength', 'strength_gradient', 'ucs', 'gsi', 'mi', 'disturbance', 'shansep', 'shansep/ratio', 'shansep/ocr_by_elevation/0/1']) {
      expectField(both, `/materials/0/${f}`, '/materials/0/name');
      expectField(both, `/materials/1/${f}`, '/materials/1/name');
    }
    // Los campos comunes a todos los modelos siguen llevando a su control.
    for (const f of ['name', 'unit_weight', 'unit_weight_sat', 'ru']) {
      expectField(both, `/materials/0/${f}`, `/materials/0/${f}`);
      expectField(both, `/materials/1/${f}`, `/materials/1/${f}`);
    }
    // Y en Mohr-Coulomb, sus campos de siempre.
    expectField(both, '/materials/2/cohesion', '/materials/2/cohesion');
  });
});

describe('curva τ–σ′n (F8.3): strength_curve', () => {
  const d = doc([SHEAR, MC]);
  it('/materials/0/strength_curve/<fila> lleva a la celda σ′n de esa fila', () => expectField(d, '/materials/0/strength_curve/2', '/materials/0/strength_curve/2/0'));
  it('/materials/0/strength_curve/<fila>/<columna> lleva a esa celda', () => {
    expectField(d, '/materials/0/strength_curve/1/1', '/materials/0/strength_curve/1/1');
    expectField(d, '/materials/0/strength_curve/1/0', '/materials/0/strength_curve/1/0');
  });
  it('/materials/0/strength_curve (regla de toda la tabla) lleva a la primera celda', () => expectField(d, '/materials/0/strength_curve', '/materials/0/strength_curve/0/0'));
  it('una fila que no existe, a la primera celda', () => expectField(d, '/materials/0/strength_curve/99', '/materials/0/strength_curve/0/0'));
  it('una curva que falta (el modelo la exige): la tabla del panel trae filas por llenar, y el foco va a la primera', () => {
    const missing = doc([{ id: 'sn', name: 'Arcilla', model: 'shear_normal', unit_weight: 20 }]);
    expectField(missing, '/materials/0/strength_curve', '/materials/0/strength_curve/0/0');
  });
  it('en un modelo que no admite la curva, al nombre del material', () => expectField(d, '/materials/1/strength_curve', '/materials/1/name'));
});

describe('moduladora (F8.4): anisotropy', () => {
  const d = doc([{ ...MC, anisotropy: ANISOTROPY }, BB, { ...UNDRAINED, anisotropy: ANISOTROPY }]);
  it('/materials/0/anisotropy/<fila> lleva a la celda α de esa fila', () => expectField(d, '/materials/0/anisotropy/2', '/materials/0/anisotropy/2/0'));
  it('/materials/0/anisotropy/<fila>/1 lleva a la celda f', () => expectField(d, '/materials/0/anisotropy/3/1', '/materials/0/anisotropy/3/1'));
  it('/materials/0/anisotropy (regla de toda la tabla, o juntas y moduladora a la vez) lleva a la casilla', () => expectField(d, '/materials/0/anisotropy', '/materials/0/anisotropy'));
  it('una fila que no existe, a la casilla', () => expectField(d, '/materials/0/anisotropy/40', '/materials/0/anisotropy'));
  it('también en «No drenado»', () => expectField(d, '/materials/2/anisotropy/1', '/materials/2/anisotropy/1/0'));
  it('sin moduladora definida, a la casilla (sin marcar)', () => expectField(doc([MC]), '/materials/0/anisotropy/1', '/materials/0/anisotropy'));
  it('en un modelo que no la admite, al nombre del material', () => expectField(d, '/materials/1/anisotropy', '/materials/1/name'));
});

describe('residual (F8.6): residual', () => {
  const d = doc([{ ...MC, residual: { cohesion: 4, friction_angle: 20 } }, MC, HB]);
  it.each(['cohesion', 'friction_angle'])('/materials/0/residual/%s lleva a su campo', (f) => expectField(d, `/materials/0/residual/${f}`, `/materials/0/residual/${f}`));
  it('/materials/0/residual lleva a la casilla «Definir la resistencia residual»', () => expectField(d, '/materials/0/residual', '/materials/0/residual'));
  it('sin residual definida («falta la residual» con el estado «Residual»), a la casilla', () => {
    expectField(d, '/materials/1/residual', '/materials/1/residual');
    expectField(d, '/materials/1/residual/cohesion', '/materials/1/residual');
  });
  it('en un modelo que no la admite, al nombre del material', () => expectField(d, '/materials/2/residual', '/materials/2/name'));
});

describe('juntas (F8.5): joints y sus subrutas', () => {
  const d = doc([{ ...MC, joints: [J_MC, J_MC_RES, J_BB, J_CURVE] }, MC, BB]);
  const j = (k: number, s: string): string => `/materials/0/joints/${k}/${s}`;

  it.each(['dip', 'dip_direction', 'a', 'b'])('/materials/0/joints/1/%s lleva a su campo', (f) => expectField(d, j(1, f), j(1, f)));
  it('/materials/0/joints/<j> (la familia) lleva a su buzamiento', () => expectField(d, '/materials/0/joints/2', j(2, 'dip')));
  it('/materials/0/joints (de 1 a 4 familias) lleva a la primera familia', () => expectField(d, '/materials/0/joints', j(0, 'dip')));
  it('una familia que no existe, a la primera', () => expectField(d, '/materials/0/joints/9/dip', j(0, 'dip')));
  it('un campo desconocido de la familia, a su buzamiento', () => expectField(d, j(3, 'otro'), j(3, 'dip')));
  it('sin familias, al botón «Agregar una familia de juntas»', () => {
    expectField(d, '/materials/1/joints', '/materials/1/joints');
    expectField(doc([{ ...MC, joints: [] }]), '/materials/0/joints', '/materials/0/joints');
  });
  it('en un modelo que no admite juntas, al nombre del material', () => expectField(d, '/materials/2/joints/0/dip', '/materials/2/name'));

  it('/strength y /strength/model llevan a la lista «Ley de la junta»', () => {
    expectField(d, j(0, 'strength'), j(0, 'strength/model'));
    expectField(d, j(0, 'strength/model'), j(0, 'strength/model'));
  });
  it.each(['cohesion', 'friction_angle'])('/strength/%s de una junta Mohr-Coulomb lleva a su campo', (f) => expectField(d, j(0, `strength/${f}`), j(0, `strength/${f}`)));
  it.each(['phi_r', 'jrc', 'jcs'])('/strength/%s de una junta Barton-Bandis lleva a su campo', (f) => expectField(d, j(2, `strength/${f}`), j(2, `strength/${f}`)));
  it('/strength/strength_curve de una junta de curva: la fila, la celda o la primera celda', () => {
    expectField(d, j(3, 'strength/strength_curve/1'), j(3, 'strength/strength_curve/1/0'));
    expectField(d, j(3, 'strength/strength_curve/2/1'), j(3, 'strength/strength_curve/2/1'));
    expectField(d, j(3, 'strength/strength_curve'), j(3, 'strength/strength_curve/0/0'));
  });
  it('/strength/residual de una junta Mohr-Coulomb: la casilla, o el campo si la residual está definida', () => {
    expectField(d, j(1, 'strength/residual'), j(1, 'strength/residual'));
    expectField(d, j(1, 'strength/residual/cohesion'), j(1, 'strength/residual/cohesion'));
    expectField(d, j(1, 'strength/residual/friction_angle'), j(1, 'strength/residual/friction_angle'));
    // Sin residual definida («falta la residual» con el estado «Residual»): la casilla de esa familia.
    expectField(d, j(0, 'strength/residual'), j(0, 'strength/residual'));
    expectField(d, j(0, 'strength/residual/cohesion'), j(0, 'strength/residual'));
  });
  it('un campo que la ley de la familia no admite lleva a la lista «Ley de la junta»', () => {
    expectField(d, j(0, 'strength/jrc'), j(0, 'strength/model'));
    expectField(d, j(0, 'strength/strength_curve/1'), j(0, 'strength/model'));
    expectField(d, j(2, 'strength/cohesion'), j(2, 'strength/model'));
    expectField(d, j(2, 'strength/residual'), j(2, 'strength/model'));
    expectField(d, j(3, 'strength/phi_r'), j(3, 'strength/model'));
  });
  it('las juntas de Hoek-Brown también', () => {
    const rock = doc([{ ...HB, joints: [J_BB] }]);
    expectField(rock, '/materials/0/joints/0/strength/jcs', '/materials/0/joints/0/strength/jcs');
  });
});

describe('estado de resistencia (F8.6): /analysis/strength_state', () => {
  const d = doc([MC], { strength_state: 'residual' });

  it('lleva al grupo «Estado de resistencia» del panel «Análisis»', () => {
    expect(issueTarget('/analysis/strength_state', d)).toEqual({ tab: 'analysis', selection: { kind: 'none' }, fieldPath: '/analysis/strength_state' });
    expect(panelPaths(d, 'analysis')).toContain('/analysis/strength_state');
  });

  it('los demás campos de «Análisis» siguen igual', () => {
    expect(issueTarget('/analysis/slices', d)).toMatchObject({ tab: 'analysis', fieldPath: '/analysis/slices' });
    expect(issueTarget('/analysis/tension_crack', d)).toMatchObject({ tab: 'analysis', fieldPath: '/analysis/tension_crack' });
  });
});

describe('lo que no es de la v0.8 no cambia', () => {
  const d = doc([{ ...MC, joints: [J_MC] }, UNDRAINED]);
  it('los campos de siempre y un campo desconocido', () => {
    expect(issueTarget('/materials/0/cohesion', d)).toMatchObject({ tab: 'materials', fieldPath: '/materials/0/cohesion' });
    expect(issueTarget('/materials/1/undrained_strength', d)).toMatchObject({ tab: 'materials', fieldPath: '/materials/1/undrained_strength' });
    expect(issueTarget('/materials/0/otro', d)).toMatchObject({ tab: 'materials', fieldPath: '/materials/0/name' });
    expect(issueTarget('/materials/0', d)).toMatchObject({ tab: 'materials', fieldPath: '/materials/0/name' });
  });
  it('un material que no existe sigue sin destino', () => {
    expect(issueTarget('/materials/7/joints/0/dip', d)).toBeNull();
    expect(issueTarget('/materials/7/jrc', d)).toBeNull();
  });
});

describe('de la incidencia al control: las reglas del motor de la tabla de paridad de la v0.8', () => {
  // Cada rechazo de la tabla cuyo primer error local trae ruta: su destino existe en el panel montado con ese mismo modelo.
  const rejected = V08_PARITY_CASES.filter((c) => c.verdict === 'reject')
    .map((c) => ({ name: c.name, doc: c.doc, issue: validateLocal(c.doc).find((i) => i.severity === 'error') }))
    .filter((c): c is { name: string; doc: ModelDoc; issue: NonNullable<typeof c.issue> } => typeof c.issue?.path === 'string' && /^\/(materials\/\d+\/|analysis\/strength_state)/.test(c.issue.path));

  it('la tabla cubre las siete clases de ruta de la v0.8', () => {
    const kinds = new Set(rejected.map((c) => (c.issue.path!.startsWith('/analysis') ? 'strength_state' : c.issue.path!.split('/')[3])));
    for (const k of ['phi_r', 'jrc', 'jcs', 'strength_curve', 'anisotropy', 'residual', 'joints', 'strength_state']) expect(kinds.has(k), k).toBe(true);
    expect(rejected.length).toBeGreaterThan(60);
  });

  it.each(rejected)('$name', ({ doc: d, issue }) => {
    const target = issueTargetFor(issue, d)!;
    expect(target, issue.path!).not.toBeNull();
    expect(target.tab).toBe(issue.path!.startsWith('/analysis') ? 'analysis' : 'materials');
    expect(target.fieldPath, issue.path!).not.toBeNull();
    // Es el mismo destino que usa el panel de Diagnósticos para su botón.
    expect(diagnosticsTargetFor(issue, d)).toEqual(target);
    expect(panelPaths(d, target.tab), `${issue.path} → ${target.fieldPath}`).toContain(target.fieldPath);
  });

  it('el paso de la incidencia es el del destino: «Materiales» para la residual que falta, «Análisis» para el estado', () => {
    const missing = doc([MC], { strength_state: 'residual' });
    const issues = validateLocal(missing).filter((i) => i.severity === 'error');
    expect(issues.map((i) => i.path)).toEqual(['/materials/0/residual']);
    const steps = stepStates(missing, issues, []);
    expect(steps.materials.status).toBe('error');
    expect(steps.analysis.status).not.toBe('error');
  });
});
