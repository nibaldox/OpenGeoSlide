// MB-E37.3 (R-S-03): «Ir al campo» del aviso `rigid_wall_crossed` en Diagnósticos lleva a la tarjeta del material con rol que nombra el aviso (`/materials/{i}/role`, que `issueNav` ya
// resuelve), como pide MB-E35.2, y no a `/materials` (que abría el primer material de la lista, que puede ser un suelo). Con dos materiales con rol, es el primero de la lista que la
// superficie cruza (el mismo del texto del aviso).
import { describe, expect, it } from 'vitest';
import { RIGID_WALL_CROSSED } from '../../engine/rigidWall';
import type { AnalysisReport, MethodReport } from '../../engine/types';
import { baseDoc, mat } from '../state/testFixtures';
import type { ModelDoc } from '../types';
import { issuesFromReport } from './diagnostics';
import { issueTarget } from './issueNav';

type Slice = MethodReport['slices'][number];
const soil = (material: number, x: number): Slice => ({ x_left: x, x_right: x + 1, material, weight: 120, cohesion: 5, tan_phi: 0.5 }) as Slice;

const MATERIALS = [mat('suelo'), mat('muro-a', { name: 'Muro A', role: 'rigid_wall' }), mat('muro-b', { name: 'Muro B', role: 'rigid_wall' })];
const report = (slices: Slice[]): AnalysisReport => ({
  engine: 'ogs-core test',
  results: [{ method: 'bishop', fos: 2, status: 'converged', iterations: 4, lambda: null, surface: { xc: 0, yc: 10, r: 8 }, slices, search: null, warnings: [RIGID_WALL_CROSSED] }],
});
const crossed = (slices: Slice[], materials = MATERIALS) => issuesFromReport(report(slices), materials).filter((i) => i.code === RIGID_WALL_CROSSED);

describe('MB-E37.3 · el path del aviso del muro', () => {
  it('con dos materiales con rol, apunta al primero de la lista que la superficie cruza', () => {
    const both = crossed([soil(0, 0), soil(2, 1), soil(1, 2)]);
    expect(both).toHaveLength(1);
    expect(both[0]!.path).toBe('/materials/1/role');
    expect(both[0]!.text).toContain('«Muro A»');
    const onlySecond = crossed([soil(0, 0), soil(2, 1)]);
    expect(onlySecond[0]!.path).toBe('/materials/2/role');
    expect(onlySecond[0]!.text).toContain('«Muro B»');
  });

  it('con un solo material con rol que no es el primero de la lista, no va al primer material', () => {
    const one = crossed([soil(0, 0), soil(1, 1)], [mat('suelo'), mat('muro', { name: 'Muro', role: 'rigid_wall' })]);
    expect(one[0]!.path).toBe('/materials/1/role');
  });

  it('sin los materiales no hay a qué tarjeta ir: conserva `/materials`', () => {
    const issues = issuesFromReport(report([soil(0, 0), soil(1, 1)]), undefined).filter((i) => i.code === RIGID_WALL_CROSSED);
    expect(issues[0]!.path).toBe('/materials');
  });

  it('los demás avisos conservan su path', () => {
    const r = report([soil(0, 0)]);
    r.results[0]!.warnings = ['joint_step'];
    expect(issuesFromReport(r, MATERIALS)[0]!.path).toBe('/materials');
  });

  it('el path lo resuelve issueNav a la tarjeta del material con rol, por su nombre', () => {
    const doc: ModelDoc = { ...baseDoc(), version: '0.9', materials: MATERIALS };
    const path = crossed([soil(0, 0), soil(2, 1)])[0]!.path;
    expect(issueTarget(path!, doc)).toMatchObject({ tab: 'materials', fieldPath: '/materials/2/name' });
  });
});
