// El aviso `rigid_wall_crossed` (MB-E35.2 y .7.a): la regla que calcula nombre, {n} y {m} desde `slices[]`, el texto del contrato, el código en la lista y el catálogo.
// El contraste con el motor real está en `rigidWall.engine.test.ts`.
import { describe, expect, it } from 'vitest';
import { ENGINE_WARNING_CODES, describeResultWarnings, describeWarning, warningContext, warningPath } from './warnings';
import { RIGID_WALL_CROSSED, hasRole, hasRoleMode, isRigidWallRole, rigidWallCrossedText, rigidWallCrossing, type CrossingSlice } from './rigidWall';
import type { MethodReport } from './types';

const soil = (material: number): CrossingSlice => ({ weight: 100, cohesion: 3, tan_phi: 0.36, material });
const air = (material: number): CrossingSlice => ({ weight: 0, cohesion: 0, tan_phi: 0, material });
const WALL = { name: 'Muro', role: 'rigid_wall' };
const GROUND = { name: 'Suelo' };

describe('MB-E35.7.a: rigidWallCrossing (la regla de ogs_core::rigid_wall::crossing)', () => {
  it('sin rol en ningún material no hay cruce, aunque las bases caigan en un material de 5000/45', () => {
    expect(rigidWallCrossing([GROUND, { name: 'Muro' }], [soil(0), soil(1)])).toBeNull();
    expect(rigidWallCrossing([], [soil(0)])).toBeNull();
  });

  it('cuenta {n} (bases de suelo en materiales con rol) de {m} (bases de suelo del método) y nombra el material', () => {
    const c = rigidWallCrossing([GROUND, WALL], [soil(0), soil(1), soil(1), soil(0), soil(1)]);
    expect(c).toEqual({ material: 1, name: 'Muro', crossed: 3, total: 5 });
  });

  it('una base inerte (peso, cohesión y tan φ en cero) no cuenta ni en {n} ni en {m}', () => {
    const c = rigidWallCrossing([GROUND, WALL], [air(1), soil(1), air(0), soil(0)]);
    expect(c).toEqual({ material: 1, name: 'Muro', crossed: 1, total: 2 });
  });

  it('una base con peso cero pero con resistencia sigue siendo de suelo (solo las tres en cero son aire)', () => {
    const resistant: CrossingSlice = { weight: 0, cohesion: 5, tan_phi: 0, material: 1 };
    expect(rigidWallCrossing([GROUND, WALL], [resistant, soil(0)])).toEqual({ material: 1, name: 'Muro', crossed: 1, total: 2 });
  });

  it('solo hay aviso si una base de suelo cae en el muro: un rol sin cruce no avisa', () => {
    expect(rigidWallCrossing([GROUND, WALL], [soil(0), soil(0)])).toBeNull();
    expect(rigidWallCrossing([GROUND, WALL], [air(1), soil(0)])).toBeNull();
    expect(rigidWallCrossing([GROUND, WALL], [])).toBeNull();
  });

  it('con varios materiales con rol, el nombre es el primero DE LA LISTA que la superficie cruza y {n} suma todos', () => {
    const list = [GROUND, { name: 'Muro 2', role: 'rigid_wall' }, { name: 'Muro 1', role: 'rigid_wall' }];
    // La superficie cruza primero (en el espacio) el material 2 y después el 1: el nombre es el del índice menor.
    const c = rigidWallCrossing(list, [soil(0), soil(2), soil(2), soil(1)]);
    expect(c).toEqual({ material: 1, name: 'Muro 2', crossed: 3, total: 4 });
    // Un rol en un material que la superficie no toca no es el nombrado.
    expect(rigidWallCrossing([{ name: 'Otro', role: 'rigid_wall' }, GROUND, WALL], [soil(1), soil(2)])).toMatchObject({ material: 2, name: 'Muro', crossed: 1, total: 2 });
  });

  it('un índice de material que no existe no cuenta como muro', () => {
    expect(rigidWallCrossing([GROUND, WALL], [soil(7), soil(0)])).toBeNull();
  });

  it('los ayudantes: rol ausente o null no es rol; solo «rigid_wall» es el muro', () => {
    expect(hasRole({})).toBe(false);
    expect(hasRole({ role: null })).toBe(false);
    expect(hasRole({ role: 'rigid_wall' })).toBe(true);
    expect(isRigidWallRole({ role: 'rigid_wall' })).toBe(true);
    expect(isRigidWallRole({ role: 'otro' })).toBe(false);
    expect(hasRoleMode([{}, { role: null }])).toBe(false);
    expect(hasRoleMode([{}, { role: 'rigid_wall' }])).toBe(true);
    expect(hasRoleMode(undefined)).toBe(false);
  });
});

describe('MB-E35.2: el texto al usuario', () => {
  it('es exactamente el del contrato, con el nombre, {n} y {m}', () => {
    expect(rigidWallCrossedText({ name: 'Muro', crossed: 36, total: 52 })).toBe(
      'La superficie pasa por el muro rígido «Muro» (36 de 52 bases): el FS de este método no vale para la estabilidad global; revise el modelo en el diseño de muros.',
    );
  });
});

describe('MB-E35.2: el código en la lista y en el catálogo de avisos', () => {
  const report = (warnings: string[], slices: CrossingSlice[]): Pick<MethodReport, 'method' | 'surface' | 'warnings' | 'tension_crack'> & { slices: CrossingSlice[] } =>
    ({ method: 'bishop', surface: { xc: 0, yc: 0, r: 1 }, warnings, tension_crack: null, slices }) as never;

  it('rigid_wall_crossed está en ENGINE_WARNING_CODES y es una nota (informativa), con ruta a los materiales', () => {
    expect(ENGINE_WARNING_CODES).toContain(RIGID_WALL_CROSSED);
    expect(describeWarning(RIGID_WALL_CROSSED).severity).toBe('nota');
    expect(warningPath(RIGID_WALL_CROSSED)).toBe('/materials');
  });

  it('el aviso de un resultado lleva el nombre y {n} de {m} calculados desde sus bases y los materiales', () => {
    const r = report(['truncated_mass', RIGID_WALL_CROSSED], [soil(0), soil(1), soil(1), air(1)]);
    const text = describeResultWarnings(r, [GROUND, WALL]).find((w) => w.code === RIGID_WALL_CROSSED)!.text;
    expect(text).toBe(rigidWallCrossedText({ name: 'Muro', crossed: 2, total: 3 }));
  });

  it('warningContext guarda el cruce solo si el resultado trae el código y se pasan los materiales', () => {
    const r = report([RIGID_WALL_CROSSED], [soil(1)]);
    expect(warningContext(r, [GROUND, WALL]).rigidWall).toEqual({ material: 1, name: 'Muro', crossed: 1, total: 1 });
    expect(warningContext(r).rigidWall).toBeUndefined();
    expect(warningContext(report([], [soil(1)]), [GROUND, WALL]).rigidWall).toBeUndefined();
  });

  it('sin los materiales el aviso no inventa nombre ni cifras', () => {
    const text = describeResultWarnings(report([RIGID_WALL_CROSSED], [soil(1)])).find((w) => w.code === RIGID_WALL_CROSSED)!.text;
    expect(text).not.toMatch(/«|\d/);
    expect(text).toContain('no vale para la estabilidad global');
  });
});
