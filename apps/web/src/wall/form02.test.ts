import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import { getAt, issuesAt, setAt, type Doc, type Issue } from './form';
import {
  coulombCohesionOf,
  DEFAULTS02,
  effectiveSheet,
  frictionModeOf,
  khGridValues,
  khListText,
  khModeOf,
  kvOf,
  methodOn,
  parseKhList,
  passiveDepthOf,
  setFrictionMode,
  setKhMode,
  setMethod,
  setPassiveMode,
  setSeismicOn,
  setTheory,
  setWaterMode,
  KIND_TITLES,
  skeletonOf,
  theoryOn,
  validateDocument,
  validateLocal02,
  waterModeOf,
} from './form02';
import { parseDocumentText, validateLocal } from './form';
import { serializeWall } from './io';
import type { WallKind } from './types';

const example = (file: string): Doc => {
  const found = WALL_EXAMPLES.find((e) => e.file === file);
  return JSON.parse(found?.text ?? 'null') as Doc;
};
const craig = (): Doc => example('craig_ejemplo_6_4');
const s2 = (): Doc => example('sintetico_s2_muro');
const kramer = (): Doc => example('kramer_ejemplo_11_1');
const das = (): Doc => example('das_tablestaca');
const s3 = (): Doc => example('sintetico_s3_tablestaca');

const messageAt = (issues: Issue[], path: string): string | undefined => issuesAt(issues, path)[0]?.message;

describe('esqueletos de los cuatro tipos', () => {
  it.each<WallKind>(['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile'])(
    '%s: formato, unidades y versión del tipo; meta propia del tipo (MB-E23.3); sin datos inventados',
    (kind) => {
      const doc = skeletonOf(kind);
      expect(doc.format).toBe('opengeoslide-wall');
      expect(doc.units).toBe('SI');
      expect(doc.version).toBe(kind === 'soldier_pile_lagging' ? '0.1' : '0.2');
      expect(getAt(doc, 'wall.type')).toBe(kind);
      expect(doc.meta).toEqual({ id: 'muro-nuevo', title: KIND_TITLES[kind] });
    },
  );

  it('el esqueleto de un tipo nuevo no trae valores numéricos (quedan «obligatorio»)', () => {
    const doc = skeletonOf('cantilever_retaining');
    expect(getAt(doc, 'wall.stem.height')).toBeUndefined();
    expect(getAt(doc, 'stability.theories')).toEqual([]);
    expect(getAt(doc, 'ground.water')).toBe('none');
  });

  it('el empuje sísmico nace con el barrido inicial y los dos métodos', () => {
    const doc = skeletonOf('earth_thrust');
    expect(getAt(doc, 'seismic.kh')).toEqual({ from: 0, to: 0.5, step: 0.05 });
    expect(getAt(doc, 'seismic.methods')).toEqual(['mononobe_okabe', 'seed_whitman']);
  });

  it('el esqueleto de la Parte 1 se valida como la Parte 1', () => {
    const doc = skeletonOf('soldier_pile_lagging');
    expect(validateDocument(doc).some((i) => i.path === 'wall.type')).toBe(false);
  });
});

describe('validación local de los ejemplos 0.2', () => {
  it.each(['craig_ejemplo_6_4', 'sintetico_s2_muro', 'kramer_ejemplo_11_1', 'das_tablestaca', 'sintetico_s3_tablestaca'])(
    '%s no tiene errores locales',
    (file) => {
      expect(validateDocument(example(file))).toEqual([]);
    },
  );

  it('la Parte 1 sigue validándose con form.ts (sin errores en FHWA)', () => {
    expect(validateDocument(example('fhwa_ejemplo_1'))).toEqual(validateLocal(example('fhwa_ejemplo_1')));
  });
});

describe('validación local: muro en voladizo (mensajes y rutas del motor)', () => {
  const cases: [string, (d: Doc) => Doc, string, string][] = [
    ['altura del vástago cero', (d) => setAt(d, 'wall.stem.height', 0), 'wall.stem.height', 'debe ser mayor que 0'],
    ['talón negativo', (d) => setAt(d, 'wall.base.heel', -1), 'wall.base.heel', 'debe ser mayor o igual que 0'],
    ['llave fuera de la losa', (d) => setAt(d, 'wall.key', { depth: 0.5, width: 1.5, offset: 2 }), 'wall.key', 'la llave debe quedar bajo la losa (offset + width ≤ B)'],
    ['cohesión del relleno 5', (d) => setAt(d, 'ground.backfill.cohesion', 5), 'ground.backfill.cohesion', 'solo se admite 0 en el relleno (arena sin cohesión)'],
    ['φ′ de la cimentación 55', (d) => setAt(d, 'ground.foundation.friction_angle', 55), 'ground.foundation.friction_angle', 'debe estar entre 0 y 50 grados, sin incluirlos'],
    ['sobrecarga negativa', (d) => setAt(d, 'ground.surcharge', -1), 'ground.surcharge', 'debe ser mayor o igual que 0'],
    ['agua de la cimentación', (d) => setAt(d, 'ground.water', 'water_table'), 'ground.water', 'solo se admite "none"'],
    ['razón de roce 1,5', (d) => setAt(d, 'interface.wall_friction_ratio', 1.5), 'interface.wall_friction_ratio', 'debe estar entre 0 y 1'],
    ['ángulo de roce de la base mayor que φ′₂', (d) => setAt(setAt(d, 'interface.base_friction_ratio', undefined), 'interface.base_friction', 40), 'interface.base_friction', 'debe estar entre 0 y 30 grados'],
    ['teorías repetidas', (d) => setAt(d, 'stability.theories', ['rankine', 'rankine']), 'stability.theories', 'indique una o dos teorías distintas'],
    ['profundidad del pasivo negativa', (d) => setAt(d, 'stability.passive.depth', -0.2), 'stability.passive.depth', 'debe ser mayor o igual que 0'],
    ['reducción del pasivo 1,2', (d) => setAt(d, 'stability.passive.reduction', 1.2), 'stability.passive.reduction', 'debe ser mayor que 0 y como máximo 1'],
    ['k_h con from > to', (d) => setAt(d, 'seismic.kh', { from: 0.7, to: 0, step: 0.05 }), 'seismic.kh', 'from debe ser menor o igual que to'],
    ['k_h con paso cero', (d) => setAt(d, 'seismic.kh.step', 0), 'seismic.kh', 'step debe ser mayor que 0'],
    ['k_h con paso que no divide', (d) => setAt(d, 'seismic.kh.step', 0.3), 'seismic.kh', 'to − from debe ser múltiplo de step'],
    ['k_h de lista vacía', (d) => setAt(d, 'seismic.kh', []), 'seismic.kh', 'no puede estar vacío'],
    ['k_h de lista con negativo', (d) => setAt(d, 'seismic.kh', [0.1, -0.2]), 'seismic.kh[1]', 'debe ser mayor o igual que 0'],
    ['k_v de 1', (d) => setAt(d, 'seismic.kv', 1), 'seismic.kv', 'debe estar entre −1 y 1, sin incluirlos'],
    ['sin métodos', (d) => setAt(d, 'seismic.methods', []), 'seismic.methods', 'indique uno o dos métodos distintos'],
    ['métodos repetidos', (d) => setAt(d, 'seismic.methods', ['seed_whitman', 'seed_whitman']), 'seismic.methods', 'indique uno o dos métodos distintos'],
  ];

  it.each(cases)('%s', (_name, mutate, path, message) => {
    const doc = mutate(s2());
    expect(messageAt(validateLocal02(doc, 'cantilever_retaining'), path)).toBe(message);
  });

  it('la versión 0.1 con un tipo nuevo se avisa con el texto del motor', () => {
    expect(messageAt(validateLocal02({ ...craig(), version: '0.1' }, 'cantilever_retaining'), 'version')).toBe(
      'el tipo "cantilever_retaining" pide "version": "0.2"',
    );
  });
});

describe('validación local: empuje sísmico y tablestaca', () => {
  it('empuje sísmico: altura cero, roce mayor que φ′ y lista de k_h', () => {
    expect(messageAt(validateLocal02(setAt(kramer(), 'wall.height', 0), 'earth_thrust'), 'wall.height')).toBe('debe ser mayor que 0');
    expect(messageAt(validateLocal02(setAt(kramer(), 'interface.wall_friction', 40), 'earth_thrust'), 'interface.wall_friction')).toBe(
      'debe estar entre 0 y 34 grados',
    );
    expect(messageAt(validateLocal02(setAt(kramer(), 'seismic.kh', []), 'earth_thrust'), 'seismic.kh')).toBe('no puede estar vacío');
  });

  const sheet: [string, (d: Doc) => Doc, string, string][] = [
    ['altura retenida cero', (d) => setAt(d, 'wall.retained_height', 0), 'wall.retained_height', 'debe ser mayor que 0'],
    ['γ_sat no mayor que γ_w', (d) => setAt(d, 'ground.soil.unit_weight_sat', 9), 'ground.soil.unit_weight_sat', 'debe ser mayor que γ_w = 9,81 kN/m³'],
    ['nivel por debajo de la altura', (d) => setAt(d, 'ground.water.depth', 6), 'ground.water.depth', 'debe estar entre 0 y retained_height'],
    ['γ_w cero', (d) => setAt(d, 'ground.water.unit_weight', 0), 'ground.water.unit_weight', 'debe ser mayor que 0'],
    ['φ′ de 55', (d) => setAt(d, 'ground.soil.friction_angle', 55), 'ground.soil.friction_angle', 'debe estar entre 0 y 50 grados, sin incluirlos'],
    ['cohesión 2', (d) => setAt(d, 'ground.soil.cohesion', 2), 'ground.soil.cohesion', 'solo se admite 0 en el relleno (arena sin cohesión)'],
    ['FS del pasivo 0,5', (d) => setAt(d, 'design.passive_factor_of_safety', 0.5), 'design.passive_factor_of_safety', 'debe ser mayor o igual que 1'],
    ['incremento negativo', (d) => setAt(d, 'design.embedment_increase', -0.1), 'design.embedment_increase', 'debe ser mayor o igual que 0'],
  ];
  it.each(sheet)('tablestaca: %s', (_name, mutate, path, message) => {
    expect(messageAt(validateLocal02(mutate(das()), 'cantilever_sheet_pile'), path)).toBe(message);
  });

  it('la tablestaca sin agua no pide γ_sat ni nivel', () => {
    expect(validateLocal02(setWaterMode(s3(), 'none'), 'cantilever_sheet_pile').filter((i) => i.path.startsWith('ground.water'))).toEqual([]);
  });
});

describe('roce: un conmutador por par, nunca los dos', () => {
  it('lee el modo del documento (razón por omisión)', () => {
    expect(frictionModeOf(craig(), 'wall')).toBe('ratio');
    const angled = setAt(craig(), 'interface', { wall_friction: 27 });
    expect(frictionModeOf(angled, 'wall')).toBe('angle');
    expect(frictionModeOf(angled, 'base')).toBe('ratio');
  });

  it('pasar a ángulo convierte la razón con φ′ (0,75·36 = 27) y quita la razón', () => {
    const next = setFrictionMode(craig(), 'wall', 'angle');
    expect(getAt(next, 'interface.wall_friction')).toBe(27);
    expect(getAt(next, 'interface.wall_friction_ratio')).toBeUndefined();
    expect(frictionModeOf(next, 'wall')).toBe('angle');
  });

  it('volver a razón convierte el ángulo y nunca quedan las dos claves', () => {
    const angled = setFrictionMode(craig(), 'wall', 'angle');
    const back = setFrictionMode(angled, 'wall', 'ratio');
    expect(getAt(back, 'interface.wall_friction_ratio')).toBe(0.75);
    expect(getAt(back, 'interface.wall_friction')).toBeUndefined();
    expect(Object.keys(getAt(back, 'interface') as Doc).filter((k) => k.startsWith('wall_friction'))).toEqual(['wall_friction_ratio']);
  });

  it('el par de la base cambia con φ′₂ (la cimentación), no con φ′₁', () => {
    const next = setFrictionMode(s2(), 'base', 'angle');
    // razón 2/3 de S2 por φ′₂ = 30°: 20°
    expect(getAt(next, 'interface.base_friction')).toBe(20);
    expect(getAt(next, 'interface.base_friction_ratio')).toBeUndefined();
  });

  it('sin φ′ ni valor, el cambio de modo deja el campo vacío', () => {
    const bare = setAt(skeletonOf('cantilever_retaining'), 'interface', {});
    expect(getAt(setFrictionMode(bare, 'wall', 'angle'), 'interface.wall_friction')).toBeUndefined();
  });
});

describe('profundidad del pasivo, Coulomb, teorías y métodos', () => {
  it('S2: la regla por omisión y su valor efectivo (0,5 + 0,4 de la llave)', () => {
    expect(passiveDepthOf(s2())).toEqual({ mode: 'to_key_bottom', value: 0.9, isDefault: false });
  });

  it('sin el campo: la regla por omisión (to_key_bottom) se muestra sin escribirse', () => {
    const doc = craig();
    const depth = passiveDepthOf(doc);
    expect(depth.isDefault).toBe(true);
    expect(depth.mode).toBe(DEFAULTS02.passiveDepth);
    expect(getAt(doc, 'stability.passive')).toBeUndefined();
  });

  it('cambiar a un número le da el valor efectivo actual (no cambia el cálculo)', () => {
    const next = setPassiveMode(s2(), 'meters');
    expect(getAt(next, 'stability.passive.depth')).toBe(0.9);
    expect(passiveDepthOf(next).mode).toBe('meters');
  });

  it('la variante de Coulomb: la del documento, o la de omisión', () => {
    expect(coulombCohesionOf(s2())).toBe('corresponding_states');
    expect(coulombCohesionOf(setAt(s2(), 'stability.passive.coulomb_cohesion', 'wedge_without_adhesion'))).toBe('wedge_without_adhesion');
    expect(coulombCohesionOf(craig())).toBe('corresponding_states');
  });

  it('activar Coulomb deja Rankine primero, como en el documento', () => {
    const both = setTheory(craig(), 'coulomb', true);
    expect(getAt(both, 'stability.theories')).toEqual(['rankine', 'coulomb']);
    expect(getAt(setTheory(both, 'rankine', false), 'stability.theories')).toEqual(['coulomb']);
    expect(theoryOn(craig(), 'coulomb')).toBe(false);
  });

  it('quitar la única teoría deja la lista vacía: es un dato que falta, no un error (lo dice el aviso de faltantes, MB-E26.4)', () => {
    const none = setTheory(craig(), 'rankine', false);
    expect(getAt(none, 'stability.theories')).toEqual([]);
    expect(messageAt(validateLocal02(none, 'cantilever_retaining'), 'stability.theories')).toBeUndefined();
  });

  it('los métodos sísmicos siguen el orden de Mononobe-Okabe y Seed y Whitman', () => {
    const one = setMethod(kramer(), 'mononobe_okabe', false);
    expect(getAt(one, 'seismic.methods')).toEqual(['seed_whitman']);
    expect(methodOn(one, 'mononobe_okabe')).toBe(false);
    expect(getAt(setMethod(one, 'mononobe_okabe', true), 'seismic.methods')).toEqual(['mononobe_okabe', 'seed_whitman']);
  });
});

describe('k_h: grilla o lista, con coma decimal', () => {
  it('la grilla de 0 a 0,7 cada 0,05 tiene 15 valores, con 0,15 exacto', () => {
    const values = khGridValues(0, 0.7, 0.05);
    expect(values).toHaveLength(15);
    expect(values?.[3]).toBe(0.15);
    expect(values?.[14]).toBe(0.7);
  });

  it('una grilla no válida no da valores', () => {
    expect(khGridValues(0.7, 0, 0.05)).toBeNull();
  });

  it('la lista se escribe con «;» y coma decimal, y se lee al revés', () => {
    expect(khListText([0.1, 0.25, 0])).toBe('0,1; 0,25; 0');
    expect(parseKhList('0,1; 0,25; 0')).toEqual([0.1, 0.25, 0]);
    expect(parseKhList(' 0.1 ;0,2 ')).toEqual([0.1, 0.2]);
  });

  it('una lista con texto, vacía o negativa no se lee', () => {
    expect(parseKhList('0,1; abc')).toBeNull();
    expect(parseKhList('')).toBeNull();
    expect(parseKhList(' ; ')).toBeNull();
    expect(parseKhList('-0,1')).toBeNull();
  });

  it('grilla → lista → grilla conserva los extremos y el paso', () => {
    const asList = setKhMode(s2(), 'list');
    expect(khModeOf(asList)).toBe('list');
    expect(getAt(asList, 'seismic.kh')).toHaveLength(15);
    const back = setKhMode(asList, 'grid');
    expect(getAt(back, 'seismic.kh')).toEqual({ from: 0, to: 0.7, step: 0.05 });
  });

  it('la lista de una sola cifra pasa a grilla con primero y último iguales, sin paso (el formulario lo marca)', () => {
    const one = setAt(s2(), 'seismic.kh', [0.2]);
    expect(getAt(setKhMode(one, 'grid'), 'seismic.kh')).toEqual({ from: 0.2, to: 0.2 });
  });

  it('k_v por omisión 0, y sin sismo se puede quitar el bloque', () => {
    expect(kvOf(craig())).toBe(0);
    expect(kvOf(s2())).toBe(0.05);
    expect(setSeismicOn(craig(), false)).toEqual(craig());
    expect(getAt(setSeismicOn(craig(), true), 'seismic.methods')).toEqual(['mononobe_okabe', 'seed_whitman']);
  });
});

describe('agua de la tablestaca', () => {
  it('con nivel o sin él: el modo sale del documento', () => {
    expect(waterModeOf(das())).toBe('level');
    expect(waterModeOf(s3())).toBe('level');
    expect(waterModeOf(setWaterMode(s3(), 'none'))).toBe('none');
    expect(getAt(setWaterMode(s3(), 'none'), 'ground.water')).toBe('none');
  });

  it('un nivel nuevo queda vacío («obligatorio») y el peso del agua se muestra por omisión', () => {
    const level = setWaterMode(setWaterMode(s3(), 'none'), 'level');
    expect(getAt(level, 'ground.water')).toEqual({});
    expect(effectiveSheet(level).waterUnitWeight).toBe(9.81);
    expect(effectiveSheet(level).waterUnitIsDefault).toBe(true);
  });

  it('efectivos de la tablestaca: FS 1 y aumento 0 por omisión', () => {
    const eff = effectiveSheet(craig());
    expect(eff.fs).toBe(1);
    expect(eff.fsIsDefault).toBe(true);
    expect(eff.increase).toBe(0);
  });
});

describe('lectura y escritura sin pérdida (los ejemplos 0.2 se guardan igual)', () => {
  it.each(['craig_ejemplo_6_4', 'sintetico_s2_muro', 'kramer_ejemplo_11_1', 'das_tablestaca', 'sintetico_s3_tablestaca'])(
    '%s: abrir y guardar da el mismo objeto JSON',
    (file) => {
      const text = WALL_EXAMPLES.find((e) => e.file === file)?.text ?? '';
      const parsed = parseDocumentText(text);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(JSON.parse(serializeWall(parsed.doc))).toEqual(JSON.parse(text));
    },
  );
});

describe('números en el campo: coma decimal sin ruido de coma flotante', () => {
  it('17.265600000000003 (JSON de Kramer) se muestra como 17,2656; los enteros sin coma', async () => {
    const { showDecimal } = await import('./formFields');
    expect(showDecimal(17.265600000000003)).toBe('17,2656');
    expect(showDecimal(5)).toBe('5');
    expect(showDecimal(0.05)).toBe('0,05');
    expect(showDecimal(undefined)).toBe('');
    expect(showDecimal(Number.NaN)).toBe('');
  });
});

describe('un dato que falta no es un error de la validación local (MB-E26.4)', () => {
  it('sin ningún roce del muro no hay incidencia; con la razón y el ángulo a la vez, sí', () => {
    const none = setAt(setAt(craig(), 'interface.wall_friction_ratio', undefined), 'interface.wall_friction', undefined);
    expect(validateLocal02(none, 'cantilever_retaining').filter((i) => i.path === 'interface')).toEqual([]);
    const both = setAt(craig(), 'interface.wall_friction', 10);
    expect(messageAt(validateLocal02(both, 'cantilever_retaining'), 'interface')).toBe('indique exactamente uno de wall_friction_ratio y wall_friction');
  });

  it('teorías vacías y γ_sat con agua sin el dato: sin incidencia; teorías repetidas y γ_sat bajo γ_w: con ella', () => {
    expect(validateLocal02(setAt(craig(), 'stability.theories', []), 'cantilever_retaining').filter((i) => i.path === 'stability.theories')).toEqual([]);
    expect(validateLocal02(setAt(craig(), 'stability.theories', ['rankine', 'rankine']), 'cantilever_retaining').some((i) => i.path === 'stability.theories')).toBe(true);
    const das = JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'das_tablestaca')?.text ?? 'null') as Doc;
    expect(validateLocal02(setAt(das, 'ground.soil.unit_weight_sat', undefined), 'cantilever_sheet_pile').filter((i) => i.path === 'ground.soil.unit_weight_sat')).toEqual([]);
    expect(validateLocal02(setAt(das, 'ground.soil.unit_weight_sat', 9), 'cantilever_sheet_pile').some((i) => i.path === 'ground.soil.unit_weight_sat')).toBe(true);
  });
});
