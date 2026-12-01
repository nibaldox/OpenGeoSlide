// MB-E26.4: un paso al que solo le faltan datos usa el estado de faltante, no el de error (MB-E23). El rojo es para un valor
// inválido. Cubre el esqueleto de cada tipo, el muro creado desde un talud y los casos que siguen siendo errores.
import { describe, expect, it } from 'vitest';
import type { Material, Point } from '../../engine/types';
import type { ModelDoc } from '../../editor/types';
import { bridgeSeed, slopeToWall } from '../../bridge/slopeToWall';
import { setAt, type Doc } from '../form';
import { skeletonOf, validateDocument } from '../form02';
import { wallStart } from '../start';
import { WALL_KINDS, type WallKind } from '../types';
import { missingFields } from './steps';
import { wallStepStates } from './stepStates';
import { isMissingIssue, withoutMissingIssues } from './invalid';

const errors = (kind: WallKind, doc: Doc): string[] =>
  Object.entries(wallStepStates(kind, doc, validateDocument(doc)))
    .filter(([, s]) => s.status === 'error')
    .map(([id]) => id);

const sand: Material = { id: 'sand', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32 };
const CUT: Point[] = [[0, -10], [0, 6], [20, 6], [20, 0], [40, 0], [40, -10]];
const slope = {
  format: 'opengeoslide',
  version: '0.2',
  meta: { id: 'corte', title: 'Corte de 6 m' },
  units: 'SI',
  materials: [sand],
  regions: [{ material: 'sand', polygon: CUT }],
  analysis: { methods: ['bishop'], seismic: { kh: 0.15, kv: 0.05 } },
} as unknown as ModelDoc;

describe('el faltante no es un error (MB-E26.4)', () => {
  it.each(WALL_KINDS)('%s: el esqueleto del tipo no deja ningún paso en error', (kind) => {
    const doc = skeletonOf(kind);
    expect(missingFields(kind, doc).length).toBeGreaterThan(0);
    expect(errors(kind, doc)).toEqual([]);
  });

  it.each(WALL_KINDS)('%s: el muro creado desde un talud no deja ningún paso en error', (kind) => {
    const result = slopeToWall(slope, kind);
    const seed = bridgeSeed(slope, result);
    expect(seed, `el corte de prueba no debe bloquear ${kind}`).not.toBeNull();
    const start = wallStart({ fromSlope: seed! });
    expect(errors(kind, start.doc)).toEqual([]);
  });

  it('causa: el esqueleto del voladizo da incidencias de ausencia (interface sin razón ni ángulo, teorías vacías)', () => {
    const doc = skeletonOf('cantilever_retaining');
    const issues = validateDocument(doc);
    expect(issues.map((i) => i.path)).toEqual(['interface', 'interface', 'stability.theories']);
    expect(issues.every((i) => isMissingIssue(doc, i))).toBe(true);
    expect(withoutMissingIssues(doc, issues)).toEqual([]);
  });

  it('el berlinés sin SMTS del torón: la ausencia no es un error', () => {
    const doc = skeletonOf('soldier_pile_lagging');
    const issues = validateDocument(doc);
    expect(issues.map((i) => i.path)).toEqual(['anchors.tendon.strand_smts']);
    expect(withoutMissingIssues(doc, issues)).toEqual([]);
  });

  describe('un valor inválido sigue en rojo', () => {
    const voladizo = (): Doc => skeletonOf('cantilever_retaining');

    it('razón y ángulo del roce a la vez', () => {
      let doc = setAt(voladizo(), 'interface.wall_friction_ratio', 0.5);
      doc = setAt(doc, 'interface.wall_friction', 10);
      expect(validateDocument(doc).some((i) => i.path === 'interface')).toBe(true);
      expect(errors('cantilever_retaining', doc)).toContain('interfaz');
    });

    it('un par completo no oculta el error del otro: el de la base con razón y ángulo, el del muro sin nada', () => {
      let doc = setAt(voladizo(), 'interface.base_friction_ratio', 0.5);
      doc = setAt(doc, 'interface.base_friction', 10);
      const rest = withoutMissingIssues(doc, validateDocument(doc));
      expect(rest.map((i) => i.message)).toEqual(['indique exactamente uno de base_friction_ratio y base_friction']);
    });

    it('razón fuera de [0, 1], teorías repetidas o más de dos, y torón con barra', () => {
      expect(errors('cantilever_retaining', setAt(voladizo(), 'interface.wall_friction_ratio', 1.5))).toContain('interfaz');
      expect(errors('cantilever_retaining', setAt(voladizo(), 'stability.theories', ['rankine', 'rankine']))).toContain('teorias');
      expect(errors('cantilever_retaining', setAt(voladizo(), 'stability.theories', ['rankine', 'coulomb', 'rankine']))).toContain('teorias');
      let berlines = skeletonOf('soldier_pile_lagging');
      berlines = setAt(berlines, 'anchors.tendon.type', 'bar');
      berlines = setAt(berlines, 'anchors.tendon.strand_smts', 100);
      expect(errors('soldier_pile_lagging', berlines)).toContain('anclajes');
    });
  });
});
