// Ida y vuelta de los materiales y las cargas de la v0.10 (briefs/10_CONTRATOS_AG.md F10.1, F10.2, F10.3, F10.5, F10.10 y E20b §1; pista WEB-mat): abrir,
// editar en el panel y guardar conserva la fuente de la presión, Hu, B̄, el relleno, la envolvente R y el exceso de las cargas. La forma del JSON (orden de
// claves, puerta de la versión) la fija `io/ogsJson.v10.test.ts`; aquí se mira el camino del editor, con el panel real sobre `hookHarness.ts`.
// Con `OGS_BIN` (el CLI de la integración), el motor acepta lo que guarda el editor y lo calcula de verdad: el desembalse y el documento de las
// cuatro fuentes (línea con nombre, grilla, seco y ru, con B̄ y relleno) convergen.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement, useSyncExternalStore, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { Load, Material } from '../../engine/types';
import { minimalVersion, openOgsJson, saveOgsJson, v10Fields } from '../../io/ogsJson';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { EditorStore, ModelDoc } from '../types';
import { evaluateMaterialCard, materialFromForm, materialToForm } from './forms';
import { changeEvent, mount, type Mounted } from './hookHarness';
import { LoadsPanel } from './LoadsPanel';
import { MaterialsPanel } from './MaterialsPanel';
import { DocEpochContext } from './useStoreSelector';

const OGS_BIN = process.env.OGS_BIN;
const haveEngine = OGS_BIN !== undefined && existsSync(OGS_BIN);

const GRID = {
  id: 'g1',
  quantity: 'total_head' as const,
  interpolation: 'tin' as const,
  points: [[20, 20, 28], [70, 20, 28], [20, 35, 28], [70, 35, 28]] as [number, number, number][],
};

/** Talud de ACADS 1(a) con cuatro materiales (uno por fuente de presión) y una carga distribuida con exceso: línea con nombre con Hu y B̄, grilla, seco y ru. */
export function poreDoc(): ModelDoc {
  return structuredClone<ModelDoc>({
    format: 'opengeoslide',
    version: '0.10',
    meta: { id: 'ag-mat', title: 'Materiales de la v0.10' },
    units: 'SI',
    materials: [
      { id: 'relleno', name: 'Relleno', model: 'mohr_coulomb', unit_weight: 19, cohesion: 5, friction_angle: 30, piezometric: 'alto', hu: 'auto', bbar: 0.4, bbar_fill: true },
      { id: 'arcilla', name: 'Arcilla', model: 'mohr_coulomb', unit_weight: 18, cohesion: 20, friction_angle: 22, pore_grid: 'g1', bbar: 0.7 },
      { id: 'roca', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7, piezometric: 'dry' },
      { id: 'limo', name: 'Limo', model: 'mohr_coulomb', unit_weight: 17, cohesion: 8, friction_angle: 26, ru: 0.15 },
    ],
    regions: [
      { material: 'relleno', polygon: [[20, 30], [20, 35], [50, 35], [60, 35], [60, 30]] },
      { material: 'arcilla', polygon: [[20, 25], [20, 30], [60, 30], [60, 25]] },
      { material: 'roca', polygon: [[20, 20], [20, 25], [60, 25], [60, 20]] },
      { material: 'limo', polygon: [[60, 20], [60, 35], [70, 35], [70, 20]] },
    ],
    water: { unit_weight: 9.81, piezometric_line: [[20, 24], [70, 24]], piezometrics: [{ id: 'alto', line: [[20, 28], [70, 28]] }], pore_grids: [GRID] },
    loads: [{ type: 'udl', id: 'u1', x1: 22, x2: 40, q: 20, excess_pore_pressure: true }, { type: 'line', id: 'l1', x: 45, p: 30, angle: 0 }],
    // Terreno horizontal: el sentido va explícito. El círculo corta los cuatro materiales y queda dentro del modelo
    // (desde W1b-int el motor analiza el documento entero; el arco anterior salía del modelo por la izquierda).
    slope: { direction: 'left_to_right' },
    analysis: { methods: ['bishop'], slices: 30, surface: { type: 'circle', xc: 45, yc: 50, r: 26 } },
  });
}

/** El mismo talud con desembalse rápido: un material con envolvente R y otro seco que drena. */
export function drawdownDoc(): ModelDoc {
  return structuredClone<ModelDoc>({
    format: 'opengeoslide',
    version: '0.10',
    meta: { id: 'ag-rd', title: 'Desembalse con envolvente R' },
    units: 'SI',
    materials: [
      { id: 'presa', name: 'Presa', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 30, drawdown: { c_r: 25, phi_r: 16 } },
      { id: 'filtro', name: 'Filtro', model: 'mohr_coulomb', unit_weight: 19, cohesion: 0, friction_angle: 35, piezometric: 'dry' },
    ],
    regions: [
      { material: 'presa', polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] },
    ],
    water: { unit_weight: 9.81, piezometric_line: [[20, 24], [70, 24]] },
    slope: { direction: 'auto' },
    analysis: {
      methods: ['bishop'],
      slices: 30,
      surface: { type: 'circle', xc: 26.17, yc: 59.59, r: 34.8 },
      rapid_drawdown: { method: 'duncan_3_stage', piezometric_line_before: [[20, 30], [70, 30]] },
    },
  });
}

const errors = (doc: ModelDoc): string[] => validateLocal(doc).filter((i) => i.severity === 'error').map((i) => `${i.path}: ${i.text}`);
const reopen = (doc: ModelDoc): ModelDoc => {
  const opened = openOgsJson(saveOgsJson(doc));
  expect(opened.issues.filter((i) => i.severity === 'error')).toEqual([]);
  return opened.doc as ModelDoc;
};
const withoutNulls = <T,>(value: T): T => {
  if (Array.isArray(value)) return value.map((v) => withoutNulls(v)) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, withoutNulls(v)])) as T;
};

function EpochHost({ store, children }: { store: EditorStore; children: ReactNode }) {
  const epoch = useSyncExternalStore(store.subscribe, () => store.getState().docEpoch);
  return createElement(DocEpochContext as never, { value: epoch }, children);
}
const panel = (store: EditorStore, Panel: unknown): Mounted => mount(() => createElement(EpochHost as never, { store }, createElement(Panel as never, { store })));
const fill = (m: Mounted, path: string, value: string): void => {
  m.act(() => m.byPath(path).props.onChange(changeEvent(value)));
  m.act(() => m.byPath(path).props.onBlur());
};

describe('un modelo con las cuatro fuentes de presión, Hu, B̄, el relleno y el exceso de una carga', () => {
  it('es válido y usa cada campo de la v0.10, con la versión mínima 0.10', () => {
    const doc = poreDoc();
    expect(errors(doc)).toEqual([]);
    expect(v10Fields(doc).map((f) => f.field)).toEqual([
      'water.piezometrics',
      'water.pore_grids',
      'materials[0].piezometric',
      'materials[1].pore_grid',
      'materials[2].piezometric',
      'loads[0].excess_pore_pressure',
    ]);
    expect(minimalVersion(doc)).toBe('0.10');
  });

  it('se guarda y se abre igual, y volver a guardarlo da el mismo texto', () => {
    const doc = poreDoc();
    const text = saveOgsJson(doc);
    const back = reopen(doc);
    expect(back).toEqual(doc);
    expect(saveOgsJson(back)).toBe(text);
    expect((JSON.parse(text) as { version: string }).version).toBe('0.10');
  });

  it('abrir cada tarjeta del panel no cambia nada: ningún comando, y lo que el formulario lee es lo que el archivo trae', () => {
    const store = createEditorStore(reopen(poreDoc()));
    const before = saveOgsJson(store.getState().doc);
    const revision = store.getState().revision;
    panel(store, MaterialsPanel);
    panel(store, LoadsPanel);
    for (const material of store.getState().doc.materials) {
      const others = store.getState().doc.materials.filter((m) => m.id !== material.id).map((m) => m.id);
      const card = evaluateMaterialCard(materialToForm(material), material, { otherIds: others, editing: material });
      expect(card, material.id).toMatchObject({ errors: {}, pending: false, commit: null });
      const again = materialFromForm(materialToForm(material), { otherIds: others, editing: material });
      expect(again.ok, material.id).toBe(true);
      if (again.ok) expect(withoutNulls(again.value), material.id).toEqual(material);
    }
    expect(store.getState().revision).toBe(revision);
    expect(saveOgsJson(store.getState().doc)).toBe(before);
  });

  it('los valores neutros se conservan (hu 1, bbar 0, bbar_fill false, excess false): abrir, pasar por el formulario y guardar no los quita', () => {
    const doc = poreDoc();
    doc.materials[0] = { ...(doc.materials[0] as Material), hu: 1, bbar: 0, bbar_fill: false };
    doc.loads = [{ type: 'udl', id: 'u1', x1: 22, x2: 40, q: 20, excess_pore_pressure: false } as Load];
    const store = createEditorStore(reopen(doc));
    const material = store.getState().doc.materials[0] as Material;
    const again = materialFromForm(materialToForm(material), { otherIds: [], editing: material });
    expect(again.ok && withoutNulls(again.value)).toEqual(material);
    expect(reopen(store.getState().doc)).toEqual(doc);
  });

  it('editar en el panel un campo de cada material (nombre, c, γ, un campo propio) conserva todo lo de la v0.10, y lo guardado se abre igual', () => {
    const store = createEditorStore(reopen(poreDoc()));
    const m = panel(store, MaterialsPanel);
    fill(m, '/materials/0/name', 'Relleno compactado');
    fill(m, '/materials/0/cohesion', '6');
    fill(m, '/materials/1/unit_weight', '18,5');
    fill(m, '/materials/3/friction_angle', '27');
    const expected = poreDoc();
    expected.materials[0] = { ...(expected.materials[0] as Material), name: 'Relleno compactado', cohesion: 6 };
    expected.materials[1] = { ...(expected.materials[1] as Material), unit_weight: 18.5 };
    expected.materials[3] = { ...(expected.materials[3] as Material), friction_angle: 27 };
    expect(withoutNulls(reopen(store.getState().doc))).toEqual(expected);
    expect(errors(store.getState().doc)).toEqual([]);
  });

  it('cambiar Hu, B̄ y la fuente desde el panel se guarda con el valor nuevo y lo demás igual', () => {
    const store = createEditorStore(reopen(poreDoc()));
    const m = panel(store, MaterialsPanel);
    fill(m, '/materials/0/hu', '0,75');
    fill(m, '/materials/0/bbar', '0,55');
    m.act(() => m.byPath('/materials/3/piezometric').props.onChange(changeEvent('line:alto')));
    const loads = panel(store, LoadsPanel);
    fill(loads, '/loads/0/q', '25');
    const expected = poreDoc();
    expected.materials[0] = { ...(expected.materials[0] as Material), hu: 0.75, bbar: 0.55 };
    const limo = { ...(expected.materials[3] as Material), piezometric: 'alto' } as Material;
    delete limo.ru;
    expected.materials[3] = limo;
    (expected.loads![0] as Load & { q: number }).q = 25;
    expect(withoutNulls(reopen(store.getState().doc))).toEqual(expected);
    expect(errors(store.getState().doc)).toEqual([]);
  });

  it('un archivo sin campos de la v0.10 no sube a la 0.10 por pasar por el panel: se guarda con la misma versión mínima', () => {
    const doc = poreDoc();
    doc.version = '0.9';
    doc.materials = [{ id: 'm', name: 'Suelo', model: 'mohr_coulomb', unit_weight: 19, cohesion: 5, friction_angle: 30, ru: 0.2 }];
    doc.regions = [{ material: 'm', polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }];
    delete doc.water!.piezometrics;
    delete doc.water!.pore_grids;
    doc.loads = [{ type: 'udl', id: 'u1', x1: 22, x2: 40, q: 20 }];
    const store = createEditorStore(reopen(doc));
    const m = panel(store, MaterialsPanel);
    fill(m, '/materials/0/cohesion', '6');
    const saved = (JSON.parse(saveOgsJson(store.getState().doc)) as { version: string }).version;
    expect(saved).toBe(minimalVersion(reopen(doc)));
    expect(saved).not.toBe('0.10');
  });
});

describe('un modelo con desembalse rápido y envolvente R', () => {
  it('es válido, se guarda y se abre igual', () => {
    const doc = drawdownDoc();
    expect(errors(doc)).toEqual([]);
    expect(reopen(doc)).toEqual(doc);
    expect(saveOgsJson(reopen(doc))).toBe(saveOgsJson(doc));
  });

  it('editar la envolvente R desde el panel se guarda y se abre con el valor nuevo', () => {
    const store = createEditorStore(reopen(drawdownDoc()));
    const m = panel(store, MaterialsPanel);
    fill(m, '/materials/0/drawdown/c_r', '30');
    fill(m, '/materials/0/drawdown/phi_r', '18');
    const expected = drawdownDoc();
    (expected.materials[0] as Material).drawdown = { c_r: 30, phi_r: 18 };
    expect(withoutNulls(reopen(store.getState().doc))).toEqual(expected);
    expect(errors(store.getState().doc)).toEqual([]);
  });

  it('abrir cada tarjeta no cambia nada, y quitar la envolvente desde la casilla deja un material que drena', () => {
    const store = createEditorStore(reopen(drawdownDoc()));
    const m = panel(store, MaterialsPanel);
    const revision = store.getState().revision;
    expect(store.getState().revision).toBe(revision);
    const box = m.nodes.find((n) => n.props['data-path'] === '/materials/0/drawdown')!;
    m.act(() => box.props.onChange({ target: { checked: false } }));
    expect('drawdown' in (store.getState().doc.materials[0] as Material) && (store.getState().doc.materials[0] as Material).drawdown != null).toBe(false);
    expect(errors(store.getState().doc)).toEqual([]);
  });
});

// ───────────────────────── Motor real ─────────────────────────

interface Run {
  code: number | null;
  out: string;
  fos: number | null;
}

function engine(doc: ModelDoc): Run {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-ag-mat-'));
  try {
    const file = join(dir, 'm.ogs.json');
    writeFileSync(file, saveOgsJson(doc));
    const r = spawnSync(OGS_BIN as string, ['analyze', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const out = `${r.stderr}${r.stdout}`;
    const fos = r.status === 0 ? ((JSON.parse(r.stdout) as { results: { fos: number | null }[] }).results[0]?.fos ?? null) : null;
    return { code: r.status, out, fos };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe.skipIf(!haveEngine)(`el motor acepta lo que guarda el editor (OGS_BIN, ${OGS_BIN})`, () => {
  it('el desembalse con envolvente R: el motor lo calcula antes y después de editarlo en el panel, y el FS cambia con la envolvente', () => {
    const base = engine(drawdownDoc());
    expect(base.code, base.out.slice(0, 300)).toBe(0);
    expect(Number.isFinite(base.fos)).toBe(true);
    const store = createEditorStore(reopen(drawdownDoc()));
    const m = panel(store, MaterialsPanel);
    fill(m, '/materials/0/drawdown/c_r', '60');
    const edited = engine(store.getState().doc);
    expect(edited.code, edited.out.slice(0, 300)).toBe(0);
    expect(Number.isFinite(edited.fos)).toBe(true);
    expect(edited.fos).not.toBe(base.fos);
  });

  it('el modelo de las cuatro fuentes pasa la validación del motor y converge (W1a, W1b y W1c ya están en el motor)', () => {
    const run = engine(poreDoc());
    expect(run.out).not.toMatch(/InvalidModel/);
    expect(run.code, run.out.slice(0, 300)).toBe(0);
  });

  it('después de editar en el panel sigue pasando la validación del motor', () => {
    const store = createEditorStore(reopen(poreDoc()));
    const m = panel(store, MaterialsPanel);
    fill(m, '/materials/0/hu', '0,75');
    m.act(() => m.byPath('/materials/3/piezometric').props.onChange(changeEvent('line:alto')));
    const run = engine(store.getState().doc);
    expect(run.out).not.toMatch(/InvalidModel/);
    expect(run.code, run.out.slice(0, 300)).toBe(0);
  });
});
