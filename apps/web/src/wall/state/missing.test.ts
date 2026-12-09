import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../examples';
import { setAt, type Doc } from '../form';
import { skeletonOf, validateDocument } from '../form02';
import { labelledPaths } from '../fieldLabels';
import { wallKind, WALL_KINDS, type WallKind } from '../types';
import { wallStepStates } from './stepStates';
import { missingFields, wallStepRules, wallSteps } from './steps';

// anchored_wall: sus pasos, rótulos y formulario son del chunk diferido (`wall/anchored/`); el núcleo no los tiene (MB3-E-SEAM paso 2).
const CORE_KINDS = WALL_KINDS.filter((k) => k !== 'anchored_wall');

// La lista de faltantes (MB-E23, punto 1) sale de las mismas reglas que los resúmenes de los pasos: para cada paso, lo que
// la lista dice que falta tiene que ser lo que el paso dice («Faltan N datos»). Se prueba con el documento nuevo de cada
// tipo, con cada ejemplo (que dan 0) y con cada ejemplo al que se le quita un campo con rótulo.

const examplesOf = (kind: WallKind): Doc[] =>
  WALL_EXAMPLES.map((e) => JSON.parse(e.text) as Doc).filter((doc) => wallKind(doc) === kind);

const drop = (doc: Doc, path: string): Doc => setAt(doc, path, undefined);

/** Documentos de prueba de un tipo: el nuevo, los ejemplos y cada ejemplo con un campo menos (solo rutas de documento). */
function variantsOf(kind: WallKind): Doc[] {
  const out: Doc[] = [skeletonOf(kind)];
  for (const example of examplesOf(kind)) {
    out.push(example);
    for (const path of labelledPaths(kind)) {
      if (path.includes('.list')) continue; // rótulo de la lista de k_h: no es una ruta del documento
      out.push(drop(example, path));
    }
  }
  return out;
}

/** Faltantes por paso, leídos del resumen que ve el usuario («Faltan N datos» o «Falta 1 dato»). */
function countsFromSummaries(kind: WallKind, doc: Doc): Record<string, number> {
  const states = wallStepStates(kind, doc, validateDocument(doc));
  return Object.fromEntries(
    wallSteps(kind).map((step) => {
      const summary = states[step.id]?.summary ?? '';
      // «Falta 1 dato» o «Faltan N datos»: el texto que ve el usuario en el paso.
      const match = /^Faltan (\d+) datos$/.exec(summary) ?? /^Falta (1) dato$/.exec(summary);
      return [step.id, match ? Number(match[1]) : 0];
    }),
  );
}

function countsFromList(kind: WallKind, doc: Doc): Record<string, number> {
  const counts = Object.fromEntries(wallSteps(kind).map((step) => [step.id, 0]));
  for (const field of missingFields(kind, doc)) counts[field.step] = (counts[field.step] ?? 0) + 1;
  return counts;
}

describe('lista de faltantes frente a las cuentas de los pasos', () => {
  for (const kind of CORE_KINDS) {
    it(`${kind}: por paso, la lista y el resumen dan lo mismo (documento nuevo, ejemplos y campos quitados)`, () => {
      const variants = variantsOf(kind);
      expect(variants.length).toBeGreaterThan(examplesOf(kind).length);
      let withMissing = 0;
      for (const doc of variants) {
        const fromList = countsFromList(kind, doc);
        expect(fromList).toEqual(countsFromSummaries(kind, doc));
        if (Object.values(fromList).some((n) => n > 0)) withMissing += 1;
      }
      expect(withMissing).toBeGreaterThan(0);
    });

    it(`${kind}: los ejemplos no tienen faltantes`, () => {
      for (const doc of examplesOf(kind)) expect(missingFields(kind, doc)).toEqual([]);
    });
  }
});

describe('forma de la lista', () => {
  it('todo paso obligatorio cuenta sus campos aunque su bloque falte: el documento nuevo los tiene todos activos', () => {
    for (const kind of CORE_KINDS) {
      for (const rule of wallStepRules(kind)) {
        if (!rule.optional) expect(rule.counted(skeletonOf(kind))).toBe(true);
      }
    }
    // Sin el bloque del empuje (interfaz) y sin las teorías, sus campos obligatorios se cuentan igual.
    const thrust = drop(examplesOf('earth_thrust')[0]!, 'interface');
    expect(missingFields('earth_thrust', thrust).map((f) => [f.step, f.path])).toContainEqual(['interfaz', 'interface.wall_friction']);
    const bare = drop(examplesOf('cantilever_retaining')[0]!, 'stability');
    expect(missingFields('cantilever_retaining', bare).map((f) => [f.step, f.path])).toContainEqual(['teorias', 'stability.theories']);
  });

  it('sale en el orden de los pasos y, dentro de cada paso, en el del formulario', () => {
    const doc = skeletonOf('cantilever_retaining');
    const list = missingFields('cantilever_retaining', doc);
    expect(list[0]).toEqual({ step: 'geometria', stepLabel: 'Geometría', path: 'wall.unit_weight', label: 'Peso unitario del concreto γ_c' });
    const stepOrder = wallSteps('cantilever_retaining').map((s) => s.id);
    const steps = list.map((f) => stepOrder.indexOf(f.step));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(list.map((f) => f.path).slice(0, 4)).toEqual(['wall.unit_weight', 'wall.stem.height', 'wall.stem.thickness', 'wall.base.thickness']);
  });

  it('un documento nuevo de muro en voladizo pide 16 datos: identificador y título ya vienen (MB-E23.3)', () => {
    const list = missingFields('cantilever_retaining', skeletonOf('cantilever_retaining'));
    expect(list.filter((f) => f.step === 'geometria').map((f) => f.path)).toEqual([
      'wall.unit_weight',
      'wall.stem.height',
      'wall.stem.thickness',
      'wall.base.thickness',
      'wall.base.toe',
      'wall.base.heel',
    ]);
    expect(list).toHaveLength(16);
  });

  it('con llave, la profundidad, el ancho y la distancia a la puntera también son obligatorios (en la geometría)', () => {
    const doc = setAt(JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'sintetico_s2_muro')!.text) as Doc, 'wall.key.width', undefined);
    expect(missingFields('cantilever_retaining', doc).map((f) => [f.step, f.path])).toEqual([['geometria', 'wall.key.width']]);
  });

  it('la tablestaca con nivel freático pide γ_sat; el torón del berlinés pide la carga SMTS, y la barra no', () => {
    const level = JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'das_tablestaca')!.text) as Doc;
    expect(missingFields('cantilever_sheet_pile', drop(level, 'ground.soil.unit_weight_sat')).map((f) => f.path)).toEqual([
      'ground.soil.unit_weight_sat',
    ]);
    const berlin = JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'fhwa_ejemplo_1')!.text) as Doc;
    expect(missingFields('soldier_pile_lagging', drop(berlin, 'anchors.tendon.strand_smts')).map((f) => f.path)).toEqual([
      'anchors.tendon.strand_smts',
    ]);
    const bar = setAt(berlin, 'anchors.tendon.type', 'bar');
    expect(missingFields('soldier_pile_lagging', drop(bar, 'anchors.tendon.strand_smts'))).toEqual([]);
  });

  it('la teoría es obligatoria: sin ninguna, el paso «Teorías» la pide (y el motor la rechazaría)', () => {
    const doc = setAt(skeletonOf('cantilever_retaining'), 'stability.theories', []);
    expect(missingFields('cantilever_retaining', doc).filter((f) => f.step === 'teorias')).toEqual([
      { step: 'teorias', stepLabel: 'Teorías', path: 'stability.theories', label: 'Teorías de empuje' },
    ]);
  });

  it('en el voladizo, el roce que falta es el del modo del documento: sin ángulo ni razón, la razón (por omisión)', () => {
    const base = JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'craig_ejemplo_6_4')!.text) as Doc;
    const byDefault = drop(base, 'interface.wall_friction_ratio');
    expect(missingFields('cantilever_retaining', byDefault)).toEqual([
      { step: 'interfaz', stepLabel: 'Interfaz y pasivo', path: 'interface.wall_friction_ratio', label: 'Razón δ_a/φ′' },
    ]);
    const angleMode = setAt(drop(base, 'interface.wall_friction_ratio'), 'interface.wall_friction', 20);
    expect(missingFields('cantilever_retaining', angleMode)).toEqual([]);
  });
});
