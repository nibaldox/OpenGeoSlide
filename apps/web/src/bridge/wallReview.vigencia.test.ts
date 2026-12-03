// MB-E33.4 (R-W-03): la línea «FHWA … publicado» solo vale si el talud que se calculó es el que creó el puente. La firma del origen
// (MB-E31.3, MB-E32.10) mira lo que la revisión valida (regiones, material rígido, anclajes, sismo): cambiar φ′ del suelo retenido no la
// mueve, pero el FS ya no es el del ejemplo. Por eso el estado guarda además la firma del modelo (`modelSignature`).
import { describe, expect, it } from 'vitest';
import type { AnalysisReport, Circle, MethodReport, Point } from '../engine/types';
import { buildWallReview, MODIFIED_MODEL_TEXT, modelSignature, parseWallState, reviewSection, startWallState, type SignedDoc, type WallState } from './wallReview';
import { RIGID_NAME, type WallOrigin } from './wallToSlope';

const strip = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const BERLIN: WallOrigin & { example: string } = { regions: '[]', rigid: [strip(-0.6, -2, 0, 10)], foot: [0, -2], anchors: [], example: 'fhwa_ejemplo_1' };

type Doc = SignedDoc & {
  meta: { title: string };
  units?: string;
  version?: string;
  water?: unknown;
  loads?: unknown[];
  analysis: { seismic?: { kh?: number; kv?: number } | null; methods?: string[]; slices?: number; search?: unknown; tolerance?: number };
};
const doc = (): Doc => ({
  version: '0.3',
  meta: { title: 'Estabilidad global de «FHWA-IF-99-015, ap. A, ej. 1»' },
  units: 'SI',
  regions: [{ material: 'suelo-retenido', polygon: strip(-30, 0, -0.6, 10) }, { material: 'muro-rigido', polygon: strip(-0.6, -2, 0, 10) }],
  materials: [
    { id: 'suelo-retenido', name: 'Suelo retenido', model: 'mohr_coulomb', cohesion: 0, friction_angle: 33, unit_weight: 18 },
    { id: 'muro-rigido', name: RIGID_NAME, model: 'mohr_coulomb', cohesion: 5000, friction_angle: 45, unit_weight: 18 },
  ],
  water: null,
  loads: [{ type: 'udl', id: 'sobrecarga', x1: -30, x2: -0.6, q: 11 }],
  analysis: { methods: ['bishop', 'spencer', 'morgenstern_price'], slices: 50, tolerance: 1e-5, search: { type: 'circular_entry_exit', n_entry: 30 } },
});

const circle: Circle = { xc: 3, yc: 11.5, r: Math.hypot(-0.6 - 3, -2.2 - 11.5) };
const method = (fos: number): MethodReport => ({
  method: 'bishop',
  fos,
  status: 'converged',
  iterations: 5,
  lambda: null,
  surface: circle,
  slices: [{ x_left: -10, x_right: 10, material: 0 } as MethodReport['slices'][number]],
  search: null,
  warnings: [],
});
const report = (fos: number): AnalysisReport => ({ engine: 'ogs-core test', results: [method(fos)] });

/** Las líneas de validación que el bloque, el Informe y el PDF muestran para el talud `shown`, calculado con el estado `state`. */
const validationOf = (state: WallState | null, shown: Doc, fos = 1.563): string[] => {
  const view = buildWallReview(state, shown, { report: report(fos), doc: shown }, true)!;
  return view.text.validation;
};
const publishedLine = (lines: string[]): string | undefined => lines.find((l) => l.includes('2,5 publicado'));

describe('la comparación con el ejemplo publicado se ata a las entradas del talud que creó el puente (MB-E33.4)', () => {
  const state = (): WallState => startWallState(BERLIN, doc());

  it('el talud tal como lo creó el puente compara con FHWA', () => {
    const lines = validationOf(state(), doc());
    expect(publishedLine(lines)).toContain('FHWA-IF-99-015, ej. 1: el motor da 1,563 frente a 2,5 publicado');
    expect(lines).not.toContain(MODIFIED_MODEL_TEXT);
  });

  it('R-W-03: φ′ del suelo retenido de 33° a 25° (el origen sigue vigente): «Modelo modificado», sin la cifra publicada, en el bloque, el Informe y el PDF', () => {
    const edited = doc();
    edited.materials = [{ ...edited.materials[0]!, friction_angle: 25 }, edited.materials[1]!];
    const s = state();
    const view = buildWallReview(s, edited, { report: report(1.221), doc: edited }, true)!;
    expect(view.review.originState).toBe('current'); // la revisión del muro sigue valiendo: solo la comparación se pierde
    expect(view.text.validation).toContain(MODIFIED_MODEL_TEXT);
    expect(publishedLine(view.text.validation)).toBeUndefined();
    const section = reviewSection(view.review, view.text);
    expect(section.paragraphs).toContain(MODIFIED_MODEL_TEXT);
    expect(section.paragraphs.join(' ')).not.toContain('2,5 publicado');
    expect(section.paragraphs.join(' ')).not.toContain('−51,1 %');
  });

  it('cualquier entrada del talud que cambie el FS invalida la comparación: γ, c′, otro material, regiones, sobrecarga, agua, unidades', () => {
    const changes: Record<string, (d: Doc) => void> = {
      'γ del retenido': (d) => { d.materials = [{ ...d.materials[0]!, unit_weight: 19 }, d.materials[1]!]; },
      'c′ del retenido': (d) => { d.materials = [{ ...d.materials[0]!, cohesion: 2 }, d.materials[1]!]; },
      'un material nuevo': (d) => { d.materials = [...d.materials, { id: 'arcilla', name: 'Arcilla', model: 'mohr_coulomb', cohesion: 10, friction_angle: 20, unit_weight: 17 }]; },
      'un vértice del retenido': (d) => { d.regions = [{ material: 'suelo-retenido', polygon: strip(-31, 0, -0.6, 10) }, d.regions[1]!]; },
      'la sobrecarga': (d) => { d.loads = [{ type: 'udl', id: 'sobrecarga', x1: -30, x2: -0.6, q: 12 }]; },
      'el agua': (d) => { d.water = { unit_weight: 9.81, piezometric_line: [[-30, 5], [10, 5]] }; },
      'las unidades': (d) => { d.units = 'imperial'; },
      'el sismo (también descarta el origen)': (d) => { d.analysis.seismic = { kh: 0.1, kv: 0 }; },
    };
    for (const [name, change] of Object.entries(changes)) {
      const d = doc();
      change(d);
      const lines = validationOf(state(), d);
      expect(publishedLine(lines), name).toBeUndefined();
    }
  });

  it('cambiar solo el título sigue comparando (también con otro texto); el título con FHWA y otro talud dice «Modelo modificado»', () => {
    const renamed = doc();
    renamed.meta = { title: 'Mi muro favorito' };
    expect(publishedLine(validationOf(state(), renamed))).toBeDefined();
    const changedSoil = doc();
    changedSoil.materials = [{ ...changedSoil.materials[0]!, friction_angle: 25 }, changedSoil.materials[1]!];
    changedSoil.meta = { title: 'Mi muro favorito' };
    expect(validationOf(state(), changedSoil)).not.toContain(MODIFIED_MODEL_TEXT); // sin «FHWA» en el título no hay nada que decir
    expect(publishedLine(validationOf(state(), changedSoil))).toBeUndefined();
  });

  it('la discretización y la búsqueda no son entradas del problema: dovelas, métodos, tolerancia y el botón no circular siguen comparando (decisión de MB-E33.4)', () => {
    for (const change of [
      (d: Doc) => { d.analysis.slices = 20; },
      (d: Doc) => { d.analysis.tolerance = 1e-6; },
      (d: Doc) => { d.analysis.methods = ['spencer', 'morgenstern_price']; d.analysis.search = { type: 'circular_entry_exit', n_entry: 30, non_circular: { seeds: 3, max_vertices: 33 } }; d.version = '0.6'; },
    ]) {
      const d = doc();
      change(d);
      expect(publishedLine(validationOf(state(), d))).toBeDefined();
    }
  });

  it('el estado que guarda el borrador conserva la firma del modelo; un estado sin ella (borrador anterior) no compara', () => {
    const s = state();
    const back = parseWallState(JSON.parse(JSON.stringify(s)))!;
    expect(back.model).toBe(s.model);
    expect(publishedLine(validationOf(back, doc()))).toBeDefined();
    const legacy = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
    delete legacy.model;
    const old = parseWallState(legacy)!;
    expect(old).not.toBeNull();
    expect(publishedLine(validationOf(old, doc()))).toBeUndefined();
    expect(parseWallState({ ...JSON.parse(JSON.stringify(s)), model: 3 })).toBeNull();
  });

  it('modelSignature: independiente del orden de las claves, de los nulos y de la clave `meta`', () => {
    const d = doc();
    const shuffled = JSON.parse(JSON.stringify({ analysis: d.analysis, loads: d.loads, water: null, materials: d.materials.map((m) => ({ ...m, ru: null })), regions: d.regions, units: 'SI', meta: { title: 'otro' } }));
    expect(modelSignature(shuffled)).toBe(modelSignature(d));
  });
});
