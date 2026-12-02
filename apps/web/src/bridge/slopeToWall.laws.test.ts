// MB-E33.2 (R-W-02): el puente talud → muro copia el par de resistencia que USA el análisis del talud (con `strength_state: "residual"`, el
// residual) y nombra, en una fila «No se traslada» y en el aviso final, la anisotropía, las juntas y cualquier otra ley o modificador del material
// que el muro no representa. El modelo es el de la lente W de la revisión RMD (`residual.ogs.json`: corte de 7 m, γ = 18 kN/m³, φ′ de pico 35° y
// residual 10°) y su `leyes.mjs` (anisotropía y junta débil).
//
// La tabla `MATERIAL_FIELDS` recorre TODOS los campos de material del formato vigente (`schema/ogs-0.8.schema.json`, que refleja
// `crates/ogs-core/src/model.rs`): un campo nuevo del formato rompe la prueba hasta que alguien decide si se copia, se nombra o bloquea.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bridgeNoticeText } from '../wall/start';
import type { Material, Point } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import type { WallKind } from '../wall/types';
import { bridgeSeed, slopeToWall, type BridgeResult } from './slopeToWall';

const CUT: Point[] = [[0, -12], [0, 7], [22, 7], [22, 0], [44, 0], [44, -12]];
const arena = (extra: Record<string, unknown> = {}): Material => ({ id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 35, ...extra }) as Material;
const doc = (material: Material, analysis: Record<string, unknown> = {}): ModelDoc =>
  ({
    format: 'opengeoslide',
    version: '0.8',
    meta: { id: 'w-estrato', title: 'Suelo residual propio' },
    units: 'SI',
    materials: [material],
    regions: [{ material: material.id, polygon: CUT }],
    analysis: { methods: ['bishop'], ...analysis },
  }) as unknown as ModelDoc;

const KINDS: readonly WallKind[] = ['soldier_pile_lagging', 'cantilever_retaining', 'cantilever_sheet_pile'];
const patchOf = (r: BridgeResult): Record<string, unknown> => Object.fromEntries(r.patches.map((p) => [p.path, p.value]));
const row = (r: BridgeResult, id: string) => r.rows.find((x) => x.id === id);
const blockIds = (r: BridgeResult): string[] => r.rows.filter((x) => x.status === 'block').map((x) => x.id);

/** Dónde escribe cada tipo el φ′ del suelo retenido (y, si lo hay, del suelo bajo el fondo). */
const PHI_PATHS: Record<string, string[]> = {
  soldier_pile_lagging: ['ground.retained.friction_angle', 'ground.below_subgrade.friction_angle'],
  cantilever_retaining: ['ground.backfill.friction_angle', 'ground.foundation.friction_angle'],
  cantilever_sheet_pile: ['ground.soil.friction_angle'],
};

const RESIDUAL_ROW = 'se copió la resistencia residual (la del análisis del talud); la de pico es φ′ = 35,0°, c′ = 0,0 kPa: elija en el muro cuál corresponde al diseño';
const PEAK_NAMED = 'la resistencia de pico (se copió la residual)';
const RESIDUAL_UNUSED = 'la resistencia residual (el análisis usa la de pico)';

describe('MB-E33.2 · resistencia residual (R-W-02)', () => {
  const residual = doc(arena({ residual: { cohesion: 0, friction_angle: 10 } }), { strength_state: 'residual' });

  it('con strength_state «residual» el muro recibe φ′ = 10° (la del análisis), no el de pico, en los tres tipos', () => {
    for (const kind of KINDS) {
      const r = slopeToWall(residual, kind);
      expect(r.blockers, kind).toBe(0);
      for (const path of PHI_PATHS[kind]!) expect(patchOf(r)[path], `${kind} ${path}`).toBe(10);
    }
  });

  it('la fila dice qué se copió y cuál era la de pico, como «Se convierte»', () => {
    for (const kind of KINDS) {
      const r = slopeToWall(residual, kind);
      expect(row(r, 'retained-phi'), kind).toMatchObject({ status: 'convert', slope: '10,0°', note: RESIDUAL_ROW });
      expect(row(r, 'retained-c'), kind).toMatchObject({ status: 'convert', slope: '0,0 kPa' });
    }
  });

  it('el aviso final nombra la de pico y no dice «No falta ningún dato»', () => {
    const r = slopeToWall(residual, 'cantilever_sheet_pile');
    expect(r.notCarried).toContain(PEAK_NAMED);
    const seed = bridgeSeed(residual, r)!;
    const notice = bridgeNoticeText(seed, 0);
    expect(notice).toContain(PEAK_NAMED);
    expect(notice).not.toContain('No falta ningún dato');
  });

  it('sin strength_state (pico), copia el de pico y nombra la residual definida y no usada', () => {
    const peak = doc(arena({ residual: { cohesion: 0, friction_angle: 10 } }));
    for (const kind of KINDS) {
      const r = slopeToWall(peak, kind);
      expect(r.blockers, kind).toBe(0);
      for (const path of PHI_PATHS[kind]!) expect(patchOf(r)[path], `${kind} ${path}`).toBe(35);
      expect(row(r, 'retained-phi'), kind).toMatchObject({ status: 'copy', note: null });
      expect(row(r, 'retained-residual-unused'), kind).toMatchObject({ status: 'skip', slope: 'φ′ = 10,0°, c′ = 0,0 kPa' });
      expect(r.notCarried, kind).toContain(RESIDUAL_UNUSED);
    }
  });

  it('strength_state «peak» explícito es lo mismo que ausente', () => {
    const r = slopeToWall(doc(arena({ residual: { cohesion: 0, friction_angle: 10 } }), { strength_state: 'peak' }), 'cantilever_sheet_pile');
    expect(patchOf(r)['ground.soil.friction_angle']).toBe(35);
  });

  it('residual igual al pico: no hay nada que elegir y se copia como siempre', () => {
    const same = doc(arena({ residual: { cohesion: 0, friction_angle: 35 } }), { strength_state: 'residual' });
    const r = slopeToWall(same, 'cantilever_sheet_pile');
    expect(r.blockers).toBe(0);
    expect(patchOf(r)['ground.soil.friction_angle']).toBe(35);
    expect(row(r, 'retained-phi')).toMatchObject({ status: 'copy', note: null });
    expect(r.notCarried).not.toContain(PEAK_NAMED);
  });

  it('con estado residual y sin residual en el material, bloquea (el análisis del talud no puede correr) y lleva al campo', () => {
    const r = slopeToWall(doc(arena(), { strength_state: 'residual' }), 'cantilever_sheet_pile');
    expect(blockIds(r)).toContain('retained-residual');
    expect(row(r, 'retained-residual')).toMatchObject({ status: 'block', goTo: '/materials/0/residual' });
    expect(r.patches).toEqual([]);
  });

  it('un c′ residual > 0 bloquea donde el muro exige c′ = 0 y se copia donde no (la cimentación del voladizo)', () => {
    const withC = doc(arena({ residual: { cohesion: 4, friction_angle: 10 } }), { strength_state: 'residual' });
    expect(blockIds(slopeToWall(withC, 'cantilever_sheet_pile'))).toContain('retained-c');
    expect(blockIds(slopeToWall(withC, 'soldier_pile_lagging'))).toContain('retained-c');
    expect(row(slopeToWall(withC, 'cantilever_sheet_pile'), 'retained-c')!.note).toContain('c′ residual = 4,0 kPa');
    const cant = slopeToWall(withC, 'cantilever_retaining');
    expect(blockIds(cant)).toContain('retained-c'); // el relleno exige c′ = 0
    expect(cant.patches).toEqual([]); // bloqueado: sin documento
  });
});

describe('MB-E33.2 · anisotropía, juntas y otros modificadores (R-W-02)', () => {
  const ANISO = [[-90, 0.5], [90, 0.5]];
  const JOINT = [{ dip: 30, dip_direction: 'right', a: 20, b: 30, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 10 } }];

  it('la anisotropía va a una fila «No se traslada» y al aviso, en los tres tipos', () => {
    for (const kind of KINDS) {
      const r = slopeToWall(doc(arena({ anisotropy: ANISO })), kind);
      expect(r.blockers, kind).toBe(0);
      expect(row(r, 'retained-anisotropy'), kind).toMatchObject({ status: 'skip', slope: '2 pares α–f', wall: '' });
      expect(row(r, 'retained-anisotropy')!.note, kind).toContain('el muro usa un solo par c′, φ′');
      expect(r.notCarried, kind).toContain('anisotropía');
      expect(bridgeNoticeText(bridgeSeed(doc(arena({ anisotropy: ANISO })), r)!, 0), kind).toContain('anisotropía');
      expect(bridgeNoticeText(bridgeSeed(doc(arena({ anisotropy: ANISO })), r)!, 0), kind).not.toContain('No falta ningún dato');
    }
  });

  it('en la tablestaca el aviso dice exactamente qué no se trasladó', () => {
    const d = doc(arena({ anisotropy: ANISO }));
    expect(bridgeNoticeText(bridgeSeed(d, slopeToWall(d, 'cantilever_sheet_pile'))!, 0)).toBe(
      'Muro creado desde el talud «Suelo residual propio»: se copiaron 4 datos. No se trasladó: anisotropía. Revise lo que no se trasladó.',
    );
  });

  it('las juntas van a una fila «No se traslada» y al aviso', () => {
    for (const kind of KINDS) {
      const r = slopeToWall(doc(arena({ joints: JOINT })), kind);
      expect(r.blockers, kind).toBe(0);
      expect(row(r, 'retained-joints'), kind).toMatchObject({ status: 'skip', slope: '1 familia de juntas', wall: '' });
      expect(r.notCarried, kind).toContain('juntas');
    }
    const two = slopeToWall(doc(arena({ joints: [...JOINT, ...JOINT] })), 'cantilever_sheet_pile');
    expect(row(two, 'retained-joints')!.slope).toBe('2 familias de juntas');
  });

  it('con juntas y estado residual: copia el residual y nombra las juntas', () => {
    const d = doc(arena({ residual: { cohesion: 0, friction_angle: 10 }, joints: JOINT }), { strength_state: 'residual' });
    const r = slopeToWall(d, 'cantilever_sheet_pile');
    expect(patchOf(r)['ground.soil.friction_angle']).toBe(10);
    expect(r.notCarried).toEqual(expect.arrayContaining([PEAK_NAMED, 'juntas']));
  });

  it('los campos de otro modelo sobre un Mohr-Coulomb (el motor los rechaza) se nombran, no se pierden', () => {
    const r = slopeToWall(doc(arena({ ucs: 30000 })), 'cantilever_sheet_pile');
    expect(row(r, 'retained-other')).toMatchObject({ status: 'skip', slope: 'ucs' });
    expect(r.notCarried).toContain('otros datos del material');
  });

  it('un arreglo vacío o un null no son modificadores', () => {
    const r = slopeToWall(doc(arena({ anisotropy: null, joints: null, residual: null })), 'cantilever_sheet_pile');
    expect(r.rows.every((x) => x.status === 'copy')).toBe(true);
    expect(r.notCarried).toEqual([]);
  });

  it('un material sin modificadores no cambia el aviso: «No falta ningún dato» solo si nada se nombró', () => {
    const seed = { slopeTitle: 'X', copied: 4, kvConverted: false };
    expect(bridgeNoticeText(seed, 0)).toContain('No falta ningún dato.');
    expect(bridgeNoticeText({ ...seed, notCarried: ['juntas'] }, 0)).not.toContain('No falta ningún dato');
    expect(bridgeNoticeText({ ...seed, notCarried: ['juntas'] }, 0)).toContain('No se trasladó: juntas. Revise lo que no se trasladó.');
    expect(bridgeNoticeText({ ...seed, notCarried: ['juntas'] }, 2)).toContain('Complete los 2 datos que faltan.');
  });
});

// ── Todos los campos de material del formato vigente ──────────────────────────────────────────────────────

type Outcome = 'copia' | 'nombra' | 'bloquea';
/** Qué hace el puente con cada campo de `materials[]` del formato vigente (ogs-0.8). */
const MATERIAL_FIELDS: Record<string, { outcome: Outcome; owner?: string; value?: unknown; why: string }> = {
  id: { outcome: 'nombra', why: 'une las regiones con el material; sale en los nombres de las filas y de los bloqueos' },
  name: { outcome: 'nombra', why: 'sale entre «» en las filas, los bloqueos y «Otros materiales del talud»' },
  model: { outcome: 'bloquea', why: 'el muro usa solo Mohr-Coulomb: cualquier otro modelo bloquea (retained-model / below-model)' },
  unit_weight: { outcome: 'copia', why: 'γ del suelo' },
  unit_weight_sat: { outcome: 'copia', why: 'γ_sat, solo en la tablestaca; sin agua los otros tipos no lo usan (el agua bloquea o no hay)' },
  cohesion: { outcome: 'copia', why: 'c′ (o el residual con strength_state «residual»)' },
  friction_angle: { outcome: 'copia', why: 'φ′ (o el residual con strength_state «residual»)' },
  ru: { outcome: 'nombra', why: 'el muro no usa la relación de presión de poros (fila «No se traslada» y aviso)' },
  undrained_strength: { outcome: 'bloquea', owner: 'undrained', value: 50, why: 'modelo no drenado' },
  strength_datum: { outcome: 'bloquea', owner: 'undrained', value: 10, why: 'modelo no drenado' },
  strength_gradient: { outcome: 'bloquea', owner: 'undrained', value: 1, why: 'modelo no drenado' },
  strength_limit: { outcome: 'bloquea', owner: 'undrained', value: 100, why: 'modelo no drenado' },
  ucs: { outcome: 'bloquea', owner: 'hoek_brown', value: 30000, why: 'Hoek-Brown' },
  gsi: { outcome: 'bloquea', owner: 'hoek_brown', value: 50, why: 'Hoek-Brown' },
  mi: { outcome: 'bloquea', owner: 'hoek_brown', value: 10, why: 'Hoek-Brown' },
  disturbance: { outcome: 'bloquea', owner: 'hoek_brown', value: 0, why: 'Hoek-Brown' },
  shansep: { outcome: 'bloquea', owner: 'shansep', value: { ratio: 0.25, ocr: 1 }, why: 'SHANSEP' },
  phi_r: { outcome: 'bloquea', owner: 'barton_bandis', value: 30, why: 'Barton-Bandis' },
  jrc: { outcome: 'bloquea', owner: 'barton_bandis', value: 8, why: 'Barton-Bandis' },
  jcs: { outcome: 'bloquea', owner: 'barton_bandis', value: 5000, why: 'Barton-Bandis' },
  strength_curve: { outcome: 'bloquea', owner: 'shear_normal', value: [[0, 0], [100, 60]], why: 'curva τ–σ′n' },
  anisotropy: { outcome: 'nombra', value: [[-90, 0.5], [90, 0.5]], why: 'modulación de la resistencia por la inclinación de la base: el muro no la representa' },
  joints: { outcome: 'nombra', value: [{ dip: 30, dip_direction: 'right', a: 20, b: 30, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 10 } }], why: 'juntas: el muro no las representa' },
  residual: { outcome: 'copia', value: { cohesion: 0, friction_angle: 10 }, why: 'se copia con strength_state «residual»; sin él se nombra como no usada' },
};

describe('MB-E33.2 · todos los campos de material del formato vigente (ogs-0.8)', () => {
  const schema = JSON.parse(readFileSync(new URL('../../../../schema/ogs-0.8.schema.json', import.meta.url), 'utf8')) as { $defs: { material: { properties: Record<string, unknown> } } };
  const fields = Object.keys(schema.$defs.material.properties);

  it('la tabla cubre exactamente los campos del esquema (un campo nuevo exige decidir si se copia, se nombra o bloquea)', () => {
    expect(Object.keys(MATERIAL_FIELDS).sort()).toEqual([...fields].sort());
  });

  it('cada campo hace lo que la tabla dice', () => {
    const base = arena();
    for (const field of fields) {
      const spec = MATERIAL_FIELDS[field]!;
      if (spec.owner !== undefined) {
        // Un campo propio de otro modelo: con ese modelo, bloquea.
        const owned = { id: 'arena', name: 'Arena', model: spec.owner, unit_weight: 18, [field]: spec.value } as unknown as Material;
        for (const kind of KINDS) {
          const r = slopeToWall(doc(owned), kind);
          expect(blockIds(r), `${field} ${kind}`).toContain('retained-model');
          expect(r.patches, `${field} ${kind}`).toEqual([]);
        }
        continue;
      }
      if (field === 'model') {
        const other = slopeToWall(doc({ ...base, model: 'undrained' } as unknown as Material), 'cantilever_sheet_pile');
        expect(blockIds(other)).toContain('retained-model');
        continue;
      }
      if (field === 'id' || field === 'name') {
        const r = slopeToWall(doc({ ...base, [field]: 'arena-fina' }), 'cantilever_sheet_pile');
        expect(r.blockers, field).toBe(0);
        expect(r.copied, field).toBe(4);
        continue;
      }
      if (field === 'unit_weight' || field === 'cohesion' || field === 'friction_angle') {
        const r = slopeToWall(doc({ ...base, [field]: field === 'cohesion' ? 0 : field === 'unit_weight' ? 19 : 31 }), 'cantilever_sheet_pile');
        expect(r.patches.length, field).toBeGreaterThan(0);
        continue;
      }
      if (field === 'unit_weight_sat') {
        const water = { piezometric_line: [[0, 3], [44, 3]] as Point[] };
        const withWater = { ...doc({ ...base, unit_weight_sat: 20 }), water } as ModelDoc;
        expect(patchOf(slopeToWall(withWater, 'cantilever_sheet_pile'))['ground.soil.unit_weight_sat']).toBe(20);
        continue;
      }
      if (field === 'ru') {
        const r = slopeToWall(doc({ ...base, ru: 0.2 }), 'cantilever_sheet_pile');
        expect(row(r, 'retained-ru')).toMatchObject({ status: 'skip' });
        expect(r.notCarried).toContain('r_u');
        continue;
      }
      if (field === 'anisotropy' || field === 'joints') {
        const r = slopeToWall(doc({ ...base, [field]: spec.value } as Material), 'cantilever_sheet_pile');
        expect(row(r, `retained-${field}`), field).toMatchObject({ status: 'skip' });
        expect(r.notCarried.length, field).toBeGreaterThan(0);
        continue;
      }
      if (field === 'residual') {
        const asPeak = slopeToWall(doc({ ...base, residual: spec.value } as Material), 'cantilever_sheet_pile');
        expect(row(asPeak, 'retained-residual-unused')).toMatchObject({ status: 'skip' });
        const asResidual = slopeToWall(doc({ ...base, residual: spec.value } as Material, { strength_state: 'residual' }), 'cantilever_sheet_pile');
        expect(patchOf(asResidual)['ground.soil.friction_angle']).toBe(10);
        continue;
      }
      throw new Error(`campo sin comprobación: ${field}`);
    }
  });
});
