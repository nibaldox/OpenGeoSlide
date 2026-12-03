// MB-E35.2 y .7.a contra el motor real: el mismo modelo, el mismo n de m. Los modelos son los de `crates/ogs-core/tests/mb_e35_role.rs` (ACADS 1(a) sobre su círculo crítico,
// partido en x = 45 en un muro a la izquierda y un suelo a la derecha), y los conteos fijados son los que ese archivo mide del lado del motor (36 de 52; 37 de 53 con una
// segunda franja; la búsqueda, 36 de 52 en los tres métodos). Corren con el WASM de `src/wasm/` y, si se pasa `OGS_BIN`, también con el CLI (los dos son el mismo ogs-core).
import { describe, expect, it } from 'vitest';
import { openOgsJson } from '../io/ogsJson';
import { RIGID_WALL_CROSSED, rigidWallCrossedText, rigidWallCrossing } from './rigidWall';
import { describeResultWarnings } from './warnings';
import { haveRealEngine, realEngines, type RealEngine } from './realEngines.testutil';
import type { AnalysisReport, MethodReport } from './types';

type Json = Record<string, any>;
const THREE = ['bishop', 'spencer', 'morgenstern_price'];
const CIRCLE = { xc: 29.54334963719809, yc: 53.63784815923435, r: 28.641487934160704 };
const WALL: Json = { id: 'muro', name: 'Muro', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 };
const SOIL: Json = { id: 'soil', name: 'Soil', model: 'mohr_coulomb', unit_weight: 20, cohesion: 3, friction_angle: 19.6 };

const plain = (methods: string[]): Json => ({
  format: 'opengeoslide',
  version: '0.8',
  units: 'SI',
  materials: [{ ...SOIL }, { ...WALL }],
  regions: [
    { material: 'muro', polygon: [[20, 20], [20, 25], [30, 25], [45, 32.5], [45, 20]] },
    { material: 'soil', polygon: [[45, 20], [45, 32.5], [50, 35], [70, 35], [70, 20]] },
  ],
  slope: { direction: 'right_to_left' },
  analysis: { methods, slices: 50, surface: { type: 'circle', ...CIRCLE } },
});
const withRole = (doc: Json): Json => {
  const out = structuredClone(doc);
  out.version = '0.9';
  out.materials[1].role = 'rigid_wall';
  return out;
};
const searched = (methods: string[]): Json => {
  const doc = plain(methods);
  doc.materials[1] = { id: 'muro', name: 'Muro', model: 'mohr_coulomb', unit_weight: 20, cohesion: 3, friction_angle: 19.6 };
  delete doc.analysis.surface;
  doc.analysis.search = { type: 'circular_entry_exit', entry: null, exit: null, n_entry: 12, n_exit: 12, n_radius: 12, max_radius_factor: 5, min_width: null, refine: true };
  return doc;
};
const mirrored = (doc: Json): Json => {
  const out = structuredClone(doc);
  for (const region of out.regions) region.polygon = region.polygon.map(([x, y]: number[]) => [-x, y]).reverse();
  out.slope.direction = 'left_to_right';
  out.analysis.surface.xc = -out.analysis.surface.xc;
  return out;
};

async function report(engine: RealEngine, doc: Json): Promise<AnalysisReport> {
  const r = await engine.run(JSON.stringify(doc));
  if (!r.ok) throw new Error(r.error);
  return r.report;
}
/** n de m medidos con la geometría (el punto medio de cada base de suelo frente a la recta x = 45), no por `slices[].material`. */
const byGeometry = (r: MethodReport, wallOnTheLeft = true): [number, number] => {
  const bases = r.slices.filter((s) => s.weight > 0).map((s) => (s.x_left + s.x_right) / 2);
  return [bases.filter((x) => (wallOnTheLeft ? x < 45 : x > -45)).length, bases.length];
};
const materialsOf = (doc: Json) => doc.materials as { name: string; role?: unknown }[];

describe.skipIf(!haveRealEngine)('MB-E35.2 con el motor real: el aviso y el n de m', () => {
  for (const engine of realEngines()) {
    describe(engine.label, () => {
      it('Bishop, Spencer y M-P: el código, y el mismo «36 de 52 bases» del motor (también medido con la geometría)', async () => {
        const doc = withRole(plain(THREE));
        const rep = await report(engine, doc);
        expect(rep.results.map((r) => r.method)).toEqual(THREE);
        for (const r of rep.results) {
          expect(r.warnings, r.method).toContain(RIGID_WALL_CROSSED);
          const c = rigidWallCrossing(materialsOf(doc), r.slices)!;
          expect({ material: c.material, name: c.name, crossed: c.crossed, total: c.total }, r.method).toEqual({ material: 1, name: 'Muro', crossed: 36, total: 52 });
          expect(byGeometry(r), r.method).toEqual([36, 52]);
          const text = describeResultWarnings(r, materialsOf(doc)).find((w) => w.code === RIGID_WALL_CROSSED)!.text;
          expect(text, r.method).toBe(
            'La superficie pasa por el muro rígido «Muro» (36 de 52 bases): el FS de este método no vale para la estabilidad global; revise el modelo en el diseño de muros.',
          );
        }
      }, 60_000);

      it('el código aparece si y solo si la regla de la web da un cruce (el mismo modelo, con rol, sin rol y con el muro fuera de alcance)', async () => {
        const out = plain(THREE);
        out.regions = [
          { material: 'muro', polygon: [[60, 20], [60, 35], [70, 35], [70, 20]] },
          { material: 'soil', polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [60, 35], [60, 20]] },
        ];
        for (const doc of [withRole(plain(THREE)), plain(THREE), withRole(out)]) {
          for (const r of (await report(engine, doc)).results) {
            expect(r.warnings.includes(RIGID_WALL_CROSSED), `${r.method} role=${String(doc.materials[1].role)}`).toBe(rigidWallCrossing(materialsOf(doc), r.slices) !== null);
          }
        }
        const far = (await report(engine, withRole(out))).results[0]!;
        expect(far.warnings).not.toContain(RIGID_WALL_CROSSED);
      }, 60_000);

      it('el rol no cambia la física: sin la nota, el informe es el del modelo sin rol', async () => {
        const a = await report(engine, withRole(plain(THREE)));
        const b = await report(engine, plain(THREE));
        for (const [k, r] of a.results.entries()) {
          const o = b.results[k]!;
          expect({ ...r, warnings: r.warnings.filter((w) => w !== RIGID_WALL_CROSSED) }).toEqual(o);
        }
      }, 60_000);

      it('dos materiales con rol: el nombre es el primero de la lista que la superficie cruza y {n} suma los dos (37 de 53)', async () => {
        const doc = withRole(plain(THREE));
        doc.materials.push({ id: 'muro2', name: 'Muro 2', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45, role: 'rigid_wall' });
        doc.regions = [
          { material: 'muro', polygon: [[38, 20], [38, 29], [45, 32.5], [45, 20]] },
          { material: 'muro2', polygon: [[20, 20], [20, 25], [30, 25], [38, 29], [38, 20]] },
          { material: 'soil', polygon: [[45, 20], [45, 32.5], [50, 35], [70, 35], [70, 20]] },
        ];
        for (const r of (await report(engine, doc)).results) {
          const c = rigidWallCrossing(materialsOf(doc), r.slices)!;
          expect(c, r.method).toMatchObject({ material: 1, name: 'Muro', crossed: 37, total: 53 });
          expect(byGeometry(r), r.method).toEqual([37, 53]);
        }
        // Un rol en un material sin cruce (índice 0) no es el nombrado: el del cruce es `materials[2]`.
        const unused = withRole(plain(THREE));
        unused.materials.unshift({ id: 'otro', name: 'Otro muro', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45, role: 'rigid_wall' });
        const first = (await report(engine, unused)).results[0]!;
        expect(rigidWallCrossing(materialsOf(unused), first.slices)).toMatchObject({ material: 2, name: 'Muro', crossed: 36, total: 52 });
      }, 60_000);

      it('el espejo tiene los mismos conteos y el mismo texto', async () => {
        const doc = mirrored(withRole(plain(THREE)));
        for (const r of (await report(engine, doc)).results) {
          expect(r.warnings, r.method).toContain(RIGID_WALL_CROSSED);
          expect(byGeometry(r, false), r.method).toEqual([36, 52]);
          expect(rigidWallCrossing(materialsOf(doc), r.slices), r.method).toMatchObject({ crossed: 36, total: 52 });
        }
      }, 60_000);

      it('el resultado de una búsqueda también lleva el aviso, con los conteos de la superficie que gana (36 de 52 en los tres métodos)', async () => {
        const doc = withRole(searched(THREE));
        for (const r of (await report(engine, doc)).results) {
          expect(r.search, r.method).toBeTruthy();
          expect(r.warnings, r.method).toContain(RIGID_WALL_CROSSED);
          const c = rigidWallCrossing(materialsOf(doc), r.slices)!;
          expect([c.crossed, c.total], r.method).toEqual([36, 52]);
          expect(describeResultWarnings(r, materialsOf(doc)).find((w) => w.code === RIGID_WALL_CROSSED)!.text).toBe(rigidWallCrossedText({ name: 'Muro', crossed: 36, total: 52 }));
        }
      }, 240_000);

      it('los rechazos al abrir son los del motor, palabra por palabra', async () => {
        const cases: [string, Json, string][] = [
          ['versión anterior', { ...withRole(plain(['bishop'])), version: '0.8' }, 'materials[1].role requiere version "0.9"'],
          ['otro valor', (() => { const d = withRole(plain(['bishop'])); d.materials[1].role = 'otro'; return d; })(), 'materials[1].role debe ser "rigid_wall"'],
          ['un valor que no es texto', (() => { const d = withRole(plain(['bishop'])); d.materials[1].role = 5; return d; })(), 'materials[1].role debe ser "rigid_wall"'],
        ];
        for (const [label, doc, text] of cases) {
          const r = await engine.run(JSON.stringify(doc));
          expect(r.ok, label).toBe(false);
          expect(r.ok ? '' : r.error, label).toContain(text);
          expect(openOgsJson(JSON.stringify(doc)).issues.filter((i) => i.severity === 'error')[0]?.text, label).toBe(text);
        }
      });

      it('`role: null` el motor lo lee como ausente (sin nota, sin error) y la web también', async () => {
        const doc = withRole(plain(['bishop']));
        doc.materials[1].role = null;
        const r = (await report(engine, doc)).results[0]!;
        expect(r.warnings).not.toContain(RIGID_WALL_CROSSED);
        const opened = openOgsJson(JSON.stringify(doc));
        expect(opened.issues.filter((i) => i.severity === 'error')).toEqual([]);
        expect(opened.doc?.materials[1]).not.toHaveProperty('role');
      });
    });
  }
});
