// MB3-E-T1 paso 1: los seis pasos de E9 E-3, `stepOfPath` y el esqueleto del documento nuevo (E9 E-2). Puro, sin DOM.

import { describe, expect, it } from 'vitest';
import { editor } from './index';
import { skeleton03 } from './skeleton03';
import { STEPS03, stepOfPath03 } from './steps03';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

describe('los seis pasos (E9 E-3)', () => {
  it('son Muro · Suelo · Agua y sobrecarga · Anclajes · Sección · Fondo, y los dos últimos son opcionales', () => {
    expect(STEPS03.map((s) => s.label)).toEqual(['Muro', 'Suelo', 'Agua y sobrecarga', 'Anclajes', 'Sección', 'Fondo']);
    expect(STEPS03.map((s) => s.optional)).toEqual([false, false, false, false, true, true]);
    expect(new Set(STEPS03.map((s) => s.id)).size).toBe(6);
    expect(editor.steps).toBe(STEPS03);
  });
});

describe('stepOfPath03: las rutas de los avisos y errores del motor llevan a su paso (mapa §2)', () => {
  const CASES: [string, string | null][] = [
    ['meta.id', 'muro'],
    ['meta.title', 'muro'],
    ['wall.height', 'muro'],
    ['wall.construction', 'muro'],
    ['wall.profile_spacing', 'muro'],
    ['wall.embedment', 'muro'],
    ['wall.embedment.depth', 'muro'],
    ['wall.shear_capacity', 'muro'],
    ['ground', 'suelo'], // MB3-E14 C1-5: la raíz (un error de esquema del bloque) va al primer paso del suelo
    ['ground.strata', 'suelo'],
    ['ground.strata[0].top_depth', 'suelo'],
    ['ground.strata[3].unit_weight_sat', 'suelo'],
    ['ground.strata[2].undrained_strength', 'suelo'],
    ['ground.strata[1].bond_ultimate_transfer', 'suelo'],
    ['ground.water', 'agua'],
    ['ground.water.excavation_depth', 'agua'],
    ['ground.surcharge', 'agua'],
    ['ground.surcharge.coefficient', 'agua'],
    ['anchors.rows', 'anclajes'],
    ['anchors.rows[1].depth', 'anclajes'],
    ['anchors.rows[0].bond.ultimate_transfer', 'anclajes'],
    ['anchors.rows[2].unbonded.margin', 'anclajes'],
    ['anchors.bond.ultimate_transfer.spt_n', 'anclajes'],
    ['anchors.rows[0].bond.ultimate_transfer.spt_n', 'anclajes'], // MB3-E12-3: el aviso `bond_density_mismatch` de la fila
    ['anchors.rows[2].bond.justification', 'anclajes'],
    ['anchors.tendon.strand_smts', 'anclajes'],
    ['anchors.min_cover', 'anclajes'],
    ['structure.steel_yield', 'seccion'],
    ['structure.catalog', 'seccion'],
    ['structure.catalog[1].section_modulus', 'seccion'],
    ['basal', 'fondo'],
    ['basal.nc', 'fondo'],
    ['basal.firm_depth', 'fondo'],
    // Sin paso: el avisador las muestra sin «Ir al campo».
    ['', null],
    ['format', null],
    ['version', null],
    ['units', null],
    ['wall.type', null],
    ['optimization', null],
    ['groundwater', null],
    ['ground.strataX', null],
  ];
  it.each(CASES)('%s → %s', (path, step) => {
    expect(stepOfPath03(path)).toBe(step);
    expect(editor.stepOfPath(path)).toBe(step);
  });

  it('el reparto es por segmentos: `ground.strata[4]` y `ground.strata` van al mismo paso', () => {
    expect(stepOfPath03('ground.strata[4]')).toBe(stepOfPath03('ground.strata'));
  });
});

describe('skeleton03: el documento nuevo que pide los datos (E9 E-2)', () => {
  const doc = skeleton03();

  it('es un documento 0.3 del tipo, y editor.skeleton lo da', () => {
    expect(doc).toMatchObject({ format: 'opengeoslide-wall', version: '0.3', units: 'SI', wall: { type: 'anchored_wall' } });
    expect(editor.skeleton()).toEqual(doc);
  });

  it('lleva lo mínimo con forma: un estrato, una fila y el empotramiento «none»', () => {
    const ground = doc.ground as { strata: unknown[]; water: unknown };
    expect(ground.strata).toHaveLength(1);
    expect((doc.anchors as { rows: unknown[] }).rows).toHaveLength(1);
    expect((doc.wall as { embedment: unknown }).embedment).toEqual({ method: 'none' });
    expect(ground.water).toBe('none');
  });

  it('no inventa valores técnicos: lo único numérico es el 0 del techo del primer estrato (el contrato lo fija)', () => {
    const numbers: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (typeof node === 'number') numbers.push(`${path}=${node}`);
      else if (Array.isArray(node)) node.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (isObj(node)) for (const [k, v] of Object.entries(node)) walk(v, path === '' ? k : `${path}.${k}`);
    };
    walk(doc, '');
    expect(numbers).toEqual(['ground.strata[0].top_depth=0']);
  });

  it('los obligatorios sin valor quedan sin escribir (construcción, altura, tipo de elemento de anclaje…)', () => {
    expect((doc.wall as Record<string, unknown>).construction).toBeUndefined();
    expect((doc.wall as Record<string, unknown>).height).toBeUndefined();
    expect((doc.anchors as { tendon: Record<string, unknown> }).tendon.type).toBeUndefined();
  });

  it('cada llamada devuelve un documento nuevo (sin compartir objetos)', () => {
    const a = skeleton03();
    const b = skeleton03();
    expect(a).not.toBe(b);
    expect(a.ground).not.toBe(b.ground);
  });
});
