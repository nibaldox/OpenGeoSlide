// MB3-E-T1 paso 3 · `missingFields03` frente al motor WASM: lo que el motor pide como dato que falta, `missingFields03` lo lista (y al revés: si lista algo, el
// motor rechaza el documento; si no lista nada, el motor lo acepta). Con el WASM de muros generado; sin él, se omite.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { setAt, type Doc } from '../../form';
import { loadRealWallModule, wallWasmBuilt } from '../../realWasm';
import type { WallModule } from '../../wasm';
import base from '../fixtures/tres_filas_napa_basal.ogw.json';
import { ABSENT, BY_STRATUM, TWO_PROFILES, clone, edited, type Edit } from './validate03.cases';
import { missingFields03 } from './missing03';
import { stepOfPath03 } from './steps03';
import { skeleton03 } from './skeleton03';

const DATA = fileURLToPath(new URL('../../../../../../crates/ogs-wall/tests/data/', import.meta.url));
const readJson = (file: string): unknown => JSON.parse(readFileSync(`${DATA}${file}`, 'utf8'));

let mod: WallModule | null = null;
beforeAll(async () => {
  mod = await loadRealWallModule();
});

function engineIssue(doc: unknown): { path: string; message: string } | null {
  try {
    (mod as WallModule).wall_design_json(JSON.stringify(doc));
    return null;
  } catch (error) {
    const match = /^InvalidDocument: ([^:]*): ([\s\S]*)$/.exec(String(error));
    return match ? { path: match[1] ?? '', message: match[2] ?? '' } : { path: '', message: String(error) };
  }
}

/**
 * Lo que el motor pide como dato que falta: una ruta exacta («es obligatorio…», «falta: …»), o, con un error de esquema, la sección y el campo
 * (`missing field \`method\`` en `wall`: el motor no dice en qué objeto de `wall` falta), o `null` si el error es otra cosa.
 */
function absentPath(issue: { path: string; message: string }): { exact?: string; section?: string; field?: string } | null {
  // Una clave de la raíz que falta (`format`, `wall`…): el motor la dice sin ruta; no es un campo del formulario.
  if (issue.path.startsWith('el documento no coincide')) return null;
  // `falta: la fila N usa by_stratum` (q_u de un estrato que el bulbo alcanza) sale al calcular: depende de la geometría del bulbo y no se anticipa.
  if (/^falta: la fila \d+ usa by_stratum$/.test(issue.message)) return null;
  const schema = /missing field `([^`]+)`/.exec(issue.message);
  if (schema) return { section: issue.path, field: schema[1] };
  return /^(es obligatorio|falta:)/.test(issue.message) ? { exact: issue.path } : null;
}

/** El campo común que arregla el dato que falta de todas las filas (`anchors.rows[2].inclination` → `anchors.inclination`). */
const common = (path: string): string => path.replace(/^anchors\.rows\[\d+\]\.(inclination|spacing)$/, 'anchors.$1');

function covers(listed: readonly string[], absent: { exact?: string; section?: string; field?: string }): boolean {
  if (absent.exact !== undefined) return listed.includes(absent.exact) || listed.includes(common(absent.exact));
  const prefix = absent.section === '' ? '' : `${absent.section}.`;
  return listed.some((path) => path.startsWith(prefix) && (path.endsWith(`.${absent.field}`) || path.includes(`.${absent.field}.`) || path === `${prefix}${absent.field}`));
}

describe.skipIf(!wallWasmBuilt)('missingFields03 frente al motor WASM', () => {
  it.each(ABSENT.map((x) => [`${x.point} · ${x.name}`, x] as const))('dato que falta · %s: lo lista, en su paso', (_name, x) => {
    const doc = edited(...x.edits);
    expect(engineIssue(doc)?.path).toBe(x.path);
    const listed = missingFields03(doc);
    expect(covers(listed.map((m) => m.path), { exact: x.path }), `${x.path} en ${JSON.stringify(listed.map((m) => m.path))}`).toBe(true);
    for (const m of listed) expect(m.step, m.path).toBe(stepOfPath03(m.path));
  });

  it('un documento que el motor acepta no tiene faltantes (los publicados y los fixtures)', () => {
    const docs: [string, Doc][] = ['mb3a_base', 'mb3a_das_ejemplo_9_5', 'mb3a_fhwa_ejemplo_1', 'mb3a_nysdot_gdp11', 'mb3b_s1', 'mb3bf_bs140'].map((f) => [f, readJson(`${f}.ogw.json`) as Doc]);
    for (const file of ['mb3_proto_fixture.json', 'mb3_proto_fixture_basal.json', 'mb3_proto_fixture_rows.json', 'mb3_proto_fixture_wall.json']) {
      for (const c of (readJson(file) as { cases: { id: string; input: Doc }[] }).cases) docs.push([`${file} ${c.id}`, c.input]);
    }
    docs.push(['base', clone(base) as Doc]);
    for (const [name, doc] of docs) {
      expect(engineIssue(doc), name).toBeNull();
      expect(missingFields03(doc).map((m) => m.path), name).toEqual([]);
    }
    expect(docs.length).toBeGreaterThan(300);
  });

  it('quitar cada campo de un objeto del documento: si el motor lo pide, missingFields03 lo lista; si el motor lo acepta, no lista nada', () => {
    const stats = { runs: 0, accepted: 0, absent: 0, other: 0 };
    const keys = (node: unknown, path: string, out: string[]): string[] => {
      if (Array.isArray(node)) node.forEach((x, i) => keys(x, `${path}[${i}]`, out));
      else if (node !== null && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) {
          const child = path === '' ? k : `${path}.${k}`;
          out.push(child);
          keys(v, child, out);
        }
      }
      return out;
    };
    const docs: Doc[] = [clone(base) as Doc, ...['mb3a_base', 'mb3a_fhwa_ejemplo_1', 'mb3b_s1', 'mb3bf_bs140'].map((f) => readJson(`${f}.ogw.json`) as Doc), edited(...BY_STRATUM)];
    for (const doc of docs) {
      for (const path of keys(doc, '', [])) {
        const mutant = setAt(doc, path, undefined);
        const engine = engineIssue(mutant);
        const listed = missingFields03(mutant).map((m) => m.path);
        stats.runs += 1;
        if (engine === null) {
          stats.accepted += 1;
          expect(listed, `quitar ${path}`).toEqual([]);
        } else {
          const absent = absentPath(engine);
          if (absent !== null) {
            stats.absent += 1;
            expect(covers(listed, absent), `quitar ${path}: el motor pide ${JSON.stringify(absent)}; se lista ${JSON.stringify(listed)}`).toBe(true);
          } else stats.other += 1;
        }
      }
    }
    console.info(`faltantes por campo quitado: ${stats.runs} documentos (${stats.accepted} aceptados, ${stats.absent} con un dato que falta, ${stats.other} con otra regla)`);
    expect(stats.absent).toBeGreaterThan(30);
  });

  // MB3-E13 U-03 (lente U): `structure.catalog[i].id` no lleva `non_blank` en el motor, que acepta «» y «  »; un id en blanco no es un dato que falta (un id ausente sí).
  it('un id de perfil en blanco no falta: el motor lo acepta y missingFields03 no lista nada; un id ausente sí falta', () => {
    const withCatalog = (...more: Edit[]): Doc => edited(['structure.catalog', clone(TWO_PROFILES)], ...more);
    expect(engineIssue(withCatalog())).toBeNull();
    for (let i = 0; i < TWO_PROFILES.length; i += 1) {
      for (const blank of ['', '  ']) {
        const doc = withCatalog([`structure.catalog[${i}].id`, blank]);
        expect(engineIssue(doc), `catalog[${i}].id = «${blank}»`).toBeNull();
        expect(missingFields03(doc).map((m) => m.path), `catalog[${i}].id = «${blank}»`).toEqual([]);
      }
      const absent = withCatalog([`structure.catalog[${i}].id`, undefined]);
      expect(engineIssue(absent)).not.toBeNull();
      expect(missingFields03(absent).map((m) => m.path)).toEqual([`structure.catalog[${i}].id`]);
    }
  });

  // MB3-E13 U-04: con `by_stratum`, el estrato que el bulbo cruza sin q_u depende de la geometría y sale al calcular; `missingFields03` no lo anticipa y `module.ts` lo dice.
  it('«falta: la fila N usa by_stratum» sale al calcular, no de missingFields03, y el comentario de module.ts lo dice', () => {
    const doc = edited(...BY_STRATUM, ['ground.strata[0].bond_ultimate_transfer', undefined]);
    const engine = engineIssue(doc);
    expect(engine?.message).toMatch(/^falta: la fila \d+ usa by_stratum$/);
    expect(missingFields03(doc).map((m) => m.path)).not.toContain(engine?.path);
    const comment = readFileSync(new URL('../module.ts', import.meta.url), 'utf8');
    expect(comment).toMatch(/missingFields\(doc\)[^\n]*by_stratum[^\n]*al calcular/);
  });

  it('el esqueleto lo rechaza el motor por un dato que falta, y missingFields03 lo lista', () => {
    const doc = skeleton03();
    const engine = engineIssue(doc);
    expect(engine).not.toBeNull();
    const absent = absentPath(engine as { path: string; message: string });
    expect(absent).not.toBeNull();
    expect(covers(missingFields03(doc).map((m) => m.path), absent as { exact: string })).toBe(true);
  });
});
