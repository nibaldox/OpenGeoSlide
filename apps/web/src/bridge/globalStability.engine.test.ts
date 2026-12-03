// Validación de la estabilidad global del puente muro → talud con el WASM real (MB-E27.5, MB-E31.4 a .6). Como `wall/results02.test.ts`: corre
// el motor en Node (src/wasm/*.wasm; sin los módulos generados, las pruebas se omiten).
//
// Lo que está verificado y lo que no (MB-E31.6, y es lo que dice la interfaz):
// - El motor de taludes está verificado en los casos de verificación de taludes.
// - La representación del muro como región rígida NO tiene un caso publicado que la valide para ningún tipo de muro.
// - GEO5, manual de ingeniería, cap. 8 (muro de gravedad), sobre su superficie publicada (que no cruza el muro): Bishop, Spencer y
//   Morgenstern-Price caen dentro de ±2 % de 1,82, 1,79 y 1,80; con búsqueda restringida, Bishop dentro de ±3 % de 1,82. El FS de GEO5 no
//   depende de la región rígida (idéntico con c′ = 0), así que no valida cómo la representa el puente. Los modelos son los de `fixtures/`.
// - GEO5, cap. 8, con la búsqueda poligonal (Spencer, 1,58): el motor da 1,457 con la búsqueda no circular que activa el botón (−7,8 %, fuera
//   de ±5 %): NO VALIDADO. No se ajustó la representación para forzarlo.
// - FHWA-IF-99-015, ap. A, ej. 1, por el puente: NO VALIDADO. La fuente publica FS = 2,5 y 2,6 («el mínimo tras cada anclaje») sin método,
//   programa ni superficie. Representación vigente (MB-E31.7): la franja rígida del berlinés llega solo hasta el fondo y las pilas bajo él
//   no se cuentan (el catálogo de perfiles no da el área del alma): el motor da 1,5633 / 1,5752 / 1,5834 (Bishop, Spencer, Morgenstern-Price;
//   −37,5 % / −37,0 % / −36,7 % frente a 2,5). Se fija como regresión (±0,5 %). Historia: con la franja continua bajo el fondo daba 2,027 /
//   2,047 / 2,054 (−18,9 %), que no era el lado seguro. Con la búsqueda no circular del botón (3 semillas): Spencer 1,1096 y
//   Morgenstern-Price 1,0970 (el mínimo), −56 % frente a 2,5; el de Spencer trae avisos del motor y el de Morgenstern-Price solo notas: la frase de los avisos va si cualquier método de la búsqueda trae alguno de los seis códigos de MB-E32.3 (nota o aviso).
// - GEO5, cap. 8, con la búsqueda no circular del botón: Spencer 1,457 y Morgenstern-Price 1,342, ambos solo con la nota
//   `non_circular_large_change`, que no es uno de los seis códigos de MB-E32.3: la frase de «El motor marcó esta búsqueda con avisos» no aplica.
// - Craig, ejemplo 6.4, por el puente: sin FS publicado; regresión (±0,5 %).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyCommand } from '../editor/state';
import { nonCircularCommands } from '../editor/app/nonCircular';
import type { ModelDoc } from '../editor/types';
import type { Circle, Model } from '../engine/types';
import { WALL_EXAMPLES } from '../wall/examples';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { analyzeWithWasm, slopeWasmBuilt } from './slopeWasm.testutil';
import { slopeStart } from '../editor/app/slopeStart';
import { ENGINE_FLAGGED_TEXT, GEO5_NON_CIRCULAR_MEASURED, GEO5_NON_CIRCULAR_MP_MEASURED, MODIFIED_MODEL_TEXT, type IdentifiedOrigin, fhwaLine, GEO5_POLYGONAL_FS, isRigidMaterial, NON_CIRCULAR_FIXED_TEXT, NON_CIRCULAR_FLAG_CODES, reviewText, reviewWall, searchMinima } from './wallReview';
import { RIGID_COHESION, RIGID_FRICTION, wallToSlope, type WallToSlopeSeed } from './wallToSlope';

type Report = Awaited<ReturnType<typeof analyzeWithWasm>>;
const fixture = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const within = (value: number, expected: number, tol: number): void => {
  expect(Math.abs(value - expected) / expected, `${value} frente a ${expected}`).toBeLessThanOrEqual(tol);
};
const fos = (r: Report, method: string): number => {
  const m = r.results.find((x) => x.method === method)!;
  expect(m.status, method).toBe('converged');
  return m.fos!;
};
/** La revisión con el resultado vigente y el origen sin descartar. */
const reviewOf = (origin: Parameters<typeof reviewWall>[0], materials: Model['materials'], report: Report) => reviewWall(origin, report, { materials, current: true, changed: false })!;
/** El modelo después de los comandos del botón «Buscar también superficies no circulares». */
function withNonCircular(model: Model): Model {
  let doc = model as unknown as ModelDoc;
  for (const cmd of nonCircularCommands(doc)) doc = applyCommand(doc, cmd)!;
  return doc as unknown as Model;
}

/** El motor corre una sola vez por modelo: la búsqueda 30 × 30 × 30 con tres métodos tarda unos 10 s en Node. */
const memo = <T,>(make: () => Promise<T>): (() => Promise<T>) => {
  let value: Promise<T> | undefined;
  return () => (value ??= make());
};
const SLOW = 180_000;

describe.skipIf(!slopeWasmBuilt)('GEO5, manual de ingeniería, cap. 8: talud con muro de gravedad', () => {
  const fija = JSON.parse(fixture('geo5_cap8_fija.ogs.json')) as Model;
  const restringida = JSON.parse(fixture('geo5_cap8_restringida.ogs.json')) as Model;
  const runFija = memo(() => analyzeWithWasm(fija));
  const runRestringida = memo(() => analyzeWithWasm(restringida));
  const runNonCircular = memo(() => analyzeWithWasm(withNonCircular(restringida)));

  it('la región rígida del fixture es el material del puente: mismo nombre, c′ y φ′', () => {
    for (const model of [fija, restringida]) {
      const rigid = model.materials.find((m) => m.id === 'muro-rigido')!;
      expect(isRigidMaterial(rigid, 'SI', model.materials)).toBe(true);
      expect(rigid.cohesion).toBe(RIGID_COHESION);
      expect(rigid.friction_angle).toBe(RIGID_FRICTION);
      expect(rigid.unit_weight).toBe(23); // el γ del muro de gravedad publicado (p. 71)
    }
  });

  it('el fixture cita la fuente y la página', () => {
    expect(fija.meta.notes).toContain('GEO5');
    expect(fija.meta.notes).toContain('cap. 8');
    expect(fija.meta.notes).toMatch(/p\. 73|pp\. 68 a 76/);
    expect(restringida.meta.notes).toBe(fija.meta.notes);
  });

  it('sobre la superficie publicada (17,61; 3,08; R 7,81): Bishop, Spencer y Morgenstern-Price dentro de ±2 % de 1,82, 1,79 y 1,80', async () => {
    const r = await runFija();
    // Medido: 1,8364 (+0,9 %), 1,8001 (+0,6 %) y 1,8066 (+0,4 %).
    within(fos(r, 'bishop'), 1.82, 0.02);
    within(fos(r, 'spencer'), 1.79, 0.02);
    within(fos(r, 'morgenstern_price'), 1.8, 0.02);
    const surface = r.results[0]!.surface as { xc: number; yc: number; r: number };
    expect([surface.xc, surface.yc, surface.r]).toEqual([17.61, 3.08, 7.81]);
  }, SLOW);

  it('con búsqueda restringida (entrada 19,5 a 40; salida 0 a 16,5): Bishop dentro de ±3 % de 1,82', async () => {
    const r = await runRestringida();
    // Medido: 1,7867 (−1,8 %).
    within(fos(r, 'bishop'), 1.82, 0.03);
  }, SLOW);

  it('la superficie crítica no cruza el muro: ninguna dovela en el rígido y pasa bajo su pie (la restringida, a 0,014 m)', async () => {
    for (const [model, run, foot] of [[fija, runFija, 0.148], [restringida, runRestringida, 0.014]] as const) {
      const r = await run();
      const rigid = model.regions.filter((x) => x.material === 'muro-rigido').map((x) => x.polygon);
      const origin = { regions: JSON.stringify(model.regions), rigid, foot: [16.8, -4.54] as [number, number], anchors: [] };
      const review = reviewOf(origin, model.materials, r);
      expect(review.status).toBe('under');
      expect(review.crossing).toEqual([]);
      expect(review.depth!).toBeCloseTo(foot, 2);
      const rigidIndex = model.materials.findIndex((m) => isRigidMaterial(m, 'SI', model.materials));
      expect(r.results.flatMap((m) => m.slices).some((s) => s.material === rigidIndex)).toBe(false);
    }
  }, SLOW);

  it('con la búsqueda no circular del botón (3 semillas, 33 vértices; Spencer y M-P): 1,457 y 1,342 frente a 1,58, fuera de ±5 %: NO VALIDADO (MB-E31.5)', async () => {
    const r = await runNonCircular();
    expect(r.results.map((m) => m.method)).toEqual(['spencer', 'morgenstern_price']); // Bishop no se admite con superficies no circulares
    const spencer = fos(r, 'spencer');
    const mp = fos(r, 'morgenstern_price');
    // Medido: Spencer 1,4566 (−7,8 % frente a 1,58) y M-P 1,3419 (−15,1 %); los círculos semilla, 1,751 y 1,756. Con X7a, 1,430 con otra búsqueda.
    within(spencer, GEO5_NON_CIRCULAR_MEASURED, 0.005);
    expect(Math.abs(spencer - GEO5_POLYGONAL_FS) / GEO5_POLYGONAL_FS, 'fuera de ±5 %: la línea de validación no puede decir «validado»').toBeGreaterThan(0.05);
    expect(mp).toBeLessThan(spencer);
    // MB-E32.4: la línea de GEO5 cita los dos métodos; sus cifras son las medidas aquí (±0,5 %).
    within(mp, GEO5_NON_CIRCULAR_MP_MEASURED, 0.005);
    expect(Math.abs(mp - GEO5_POLYGONAL_FS) / GEO5_POLYGONAL_FS, 'M-P también fuera de ±5 %').toBeGreaterThan(0.05);
    // Las superficies son polilíneas y no cruzan el muro (ninguna dovela en el rígido).
    expect(r.results.every((m) => 'points' in m.surface)).toBe(true);
    const rigid = restringida.regions.filter((x) => x.material === 'muro-rigido').map((x) => x.polygon);
    const origin = { regions: JSON.stringify(restringida.regions), rigid, foot: [16.8, -4.54] as [number, number], anchors: [] };
    expect(reviewOf(origin, restringida.materials, r).status).toBe('under');
    const minima = searchMinima(r);
    expect(minima.best).toMatchObject({ method: 'morgenstern_price', surface: 'non_circular' });
    within(minima.circular!.fos, 1.751, 0.005);
    // Medido: solo la nota `non_circular_large_change` en los dos métodos; ninguno con «aviso»: el bloque no agrega la frase de los avisos del motor.
    expect(r.results.flatMap((m) => m.warnings)).toEqual(['non_circular_large_change', 'non_circular_large_change']);
    expect(reviewText(reviewOf(origin, restringida.materials, r), origin, r, '').search).not.toContain(ENGINE_FLAGGED_TEXT);
  }, SLOW);
});

describe.skipIf(!slopeWasmBuilt || !wallWasmBuilt)('el puente muro → talud con el motor real', () => {
  const run = async (file: string) => {
    const wall = (await loadRealWallModule())!;
    const example = WALL_EXAMPLES.find((e) => e.file === file)!;
    const result = wallToSlope(JSON.parse(example.text), JSON.parse(wall.wall_design_json(example.text)));
    expect(result.blockers, result.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ')).toBe(0);
    // El origen lleva la identidad del muro como en la web: `slopeStart` con el texto del muro (MB-E32.4).
    const start = slopeStart({ fromWall: result.seed!, wallText: example.text });
    const seed: Omit<WallToSlopeSeed, 'origin'> & { origin: IdentifiedOrigin } = { ...result.seed!, origin: start.from === 'wall' ? start.origin : result.seed!.origin };
    const report = await analyzeWithWasm(seed.model);
    return { seed, report, review: reviewOf(seed.origin, seed.model.materials, report) };
  };
  const runs = new Map<string, ReturnType<typeof run>>();
  const once = (file: string) => {
    if (!runs.has(file)) runs.set(file, run(file));
    return runs.get(file)!;
  };

  it('FHWA, ej. 1 (no validado): regresión del FS dentro de ±0,5 %, los anclajes intervienen y la crítica no cruza el muro', async () => {
    const { seed, report, review } = await once('fhwa_ejemplo_1');
    // FS publicado: 2,5 y 2,6, el mínimo tras el anclaje superior y el inferior; FHWA-IF-99-015, ap. A, p. A-9 (PDF p. 215), sin método, programa
    // ni superficie. Representación vigente (MB-E31.7): franja rígida solo hasta el fondo, pilas bajo él sin contar. El motor da −37,5 % (Bishop),
    // −37,0 % (Spencer) y −36,7 % (Morgenstern-Price) contra 2,5: NO VALIDADO. Historia: con la franja continua bajo el fondo daba 2,027 / 2,047 /
    // 2,054, y X7a midió −11 a −14 % con otra representación (sin sobrecarga, con la arena densa desde 1 m sobre el fondo, franja de 0,3 m).
    // Estas cifras son del motor, no de la fuente.
    within(fos(report, 'bishop'), 1.5633, 0.005);
    within(fos(report, 'spencer'), 1.5752, 0.005);
    within(fos(report, 'morgenstern_price'), 1.5834, 0.005);
    expect(['under', 'embedded']).toContain(review.status);
    expect(review.crossing).toEqual([]);
    expect(review.depth!).toBeGreaterThan(0);
    const forces = report.results[0]!.reinforcement_forces ?? [];
    expect(forces.map((f) => [f.id, f.status])).toEqual([['A1', 'applied'], ['A2', 'applied']]);
    expect(report.results.every((r) => !r.warnings.includes('reinforcement_outside_mass'))).toBe(true);
    // Cada rasgo entró en el cálculo: las dovelas pasan por los dos suelos y nunca por la región rígida.
    const names = new Set(report.results[0]!.slices.map((s) => s.material));
    expect([...names].sort()).toEqual([0, 1]);
    // La línea de FHWA del bloque trae el FS del motor y su diferencia con 2,5, calculados por `fhwaLine` con la cifra mínima (Bishop).
    const text = reviewText(review, seed.origin, report, seed.model.meta.title ?? '');
    const minimum = fos(report, 'bishop');
    expect(text.validation[1]).toBe(fhwaLine(seed.origin.example, seed.model.meta.title ?? '', minimum));
    expect(seed.origin.example).toBe('fhwa_ejemplo_1');
    expect(text.validation[1]).toBe('FHWA-IF-99-015, ej. 1: el motor da 1,563 frente a 2,5 publicado (−37,5 %), sin validar: la fuente no da método ni superficie.');
  }, SLOW);

  it('FHWA con la búsqueda no circular del botón: Spencer 1,1096 (con avisos) y Morgenstern-Price 1,0970 (el mínimo, solo notas), sin cruzar el muro; el bloque lleva la frase de los avisos (MB-E31.5)', async () => {
    const { seed } = await once('fhwa_ejemplo_1');
    const report = await analyzeWithWasm(withNonCircular(seed.model));
    // Medido con el WASM sobre el talud que genera el puente (3 semillas): los círculos semilla son 1,5752 y 1,5834.
    within(fos(report, 'spencer'), 1.1096, 0.005);
    within(fos(report, 'morgenstern_price'), 1.097, 0.005);
    const review = reviewOf(seed.origin, seed.model.materials, report);
    expect(review.status).toBe('embedded'); // la crítica corta el tramo empotrado: no cruza el muro, pasa bajo la franja
    expect(review.crossing).toEqual([]);
    const minima = searchMinima(report);
    expect(minima.best).toMatchObject({ method: 'morgenstern_price', surface: 'non_circular' });
    within(minima.circular!.fos, 1.5752, 0.005);
    const text = reviewText(review, seed.origin, report, seed.model.meta.title ?? '');
    expect(text.search).toContain('FS mínimo de esta corrida: 1,097 (Morgenstern-Price, superficie no circular)');
    // Spencer trae avisos de severidad «aviso» (λ negativo con normal efectiva negativa: la rama de tracción) y Morgenstern-Price, que da el mínimo, solo notas:
    // la frase va cuando cualquier método de la búsqueda que dio el mínimo trae un aviso (decisión del coordinador): Spencer y M-P comparten el mecanismo.
    const warningsOf = (method: string) => report.results.find((r) => r.method === method)!.warnings;
    expect(warningsOf('spencer')).toEqual(expect.arrayContaining(['negative_lambda', 'negative_effective_normal_major']));
    expect(warningsOf('morgenstern_price')).not.toContain('negative_effective_normal_major');
    expect(text.search!.endsWith(ENGINE_FLAGGED_TEXT)).toBe(true);
  }, SLOW);

  it('MB-E33.5 (R-W-05): FHWA con la búsqueda no circular y luego 20 dovelas: sin el circular de antes, el texto nombra Spencer y dice que Bishop no se calculó; con el de antes, el circular es el de Bishop', async () => {
    const { seed, report: previous } = await once('fhwa_ejemplo_1'); // el círculo vigente antes del botón: Bishop, Spencer y M-P
    const model = withNonCircular(seed.model);
    const edited = { ...model, analysis: { ...model.analysis, slices: 20 } } as Model; // editar y recalcular: el previo ya no es de este modelo
    const report = await analyzeWithWasm(edited);
    const minima = searchMinima(report);
    expect(minima.circularFrom).toBe('seeds');
    expect(minima.circular!.method).not.toBe('bishop');
    const review = reviewOf(seed.origin, seed.model.materials, report);
    const text = reviewText(review, seed.origin, report, seed.model.meta.title ?? '');
    expect(text.search).toContain(`FS mínimo de esta corrida: `);
    expect(text.search).toContain('; Bishop no se calculó en esta corrida)');
    expect(text.search).not.toContain('de las dos búsquedas');
    // Con el previo del mismo modelo (justo después del botón): el circular es el de Bishop, el menor, y el texto dice «las dos búsquedas».
    const withPrevious = searchMinima(report, previous);
    expect(withPrevious.circularFrom).toBe('previous');
    expect(withPrevious.circular).toMatchObject({ method: 'bishop', surface: 'circular' });
    expect(reviewText(review, seed.origin, report, '', previous).search).toContain('FS mínimo de las dos búsquedas: ');
  }, SLOW);

  it('FHWA con la búsqueda no circular solo con Spencer: el mínimo es Spencer, con avisos del motor, y el bloque agrega la frase (MB-E31.5)', async () => {
    const { seed } = await once('fhwa_ejemplo_1');
    const model = { ...seed.model, analysis: { ...seed.model.analysis, methods: ['spencer'] } } as unknown as Model;
    const report = await analyzeWithWasm(withNonCircular(model));
    within(fos(report, 'spencer'), 1.1096, 0.005);
    // Los avisos que Diagnósticos clasifica «aviso»: negative_lambda (elevado por la rama de tracción) y negative_effective_normal_major.
    expect(report.results[0]!.warnings).toEqual(expect.arrayContaining(['negative_lambda', 'negative_effective_normal_major']));
    const review = reviewOf(seed.origin, seed.model.materials, report);
    expect(review.status).toBe('embedded');
    const text = reviewText(review, seed.origin, report, seed.model.meta.title ?? '');
    expect(text.search).toContain('FS mínimo de esta corrida: 1,110 (Spencer, superficie no circular)');
    expect(text.search!.endsWith(ENGINE_FLAGGED_TEXT)).toBe(true);
  }, SLOW);

  it('Craig, ejemplo 6.4: regresión del FS dentro de ±0,5 % y la crítica pasa bajo la losa', async () => {
    const { report, review, seed } = await once('craig_ejemplo_6_4');
    within(fos(report, 'bishop'), 1.5259, 0.005);
    within(fos(report, 'spencer'), 1.5278, 0.005);
    within(fos(report, 'morgenstern_price'), 1.5339, 0.005);
    expect(review.status).toBe('under');
    expect(review.crossing).toEqual([]);
    // Bajo la losa de la base: el pie es la esquina delantera de la losa (0,95; 0).
    expect(seed.origin.foot).toEqual([0.95, 0]);
    expect(review.depth!).toBeGreaterThan(0.5);
    const names = new Set(report.results[0]!.slices.map((s) => s.material));
    expect([...names].sort()).toEqual([0, 1]);
  }, SLOW);

  it('MB-E32.4 (R-1-04, R-2-03, R-3-10): FHWA con H = 9,8 m y con H = 6 m (mismo título) dice «Modelo modificado…» y no compara con 2,5; el canónico compara', async () => {
    const wall = (await loadRealWallModule())!;
    const fhwa = WALL_EXAMPLES.find((e) => e.file === 'fhwa_ejemplo_1')!;
    const variants: [string, string][] = [
      ['H = 9,8 m', JSON.stringify({ ...JSON.parse(fhwa.text), wall: { ...JSON.parse(fhwa.text).wall, height: 9.8 } })],
      ['H = 6 m', JSON.stringify({ ...JSON.parse(fhwa.text), wall: { ...JSON.parse(fhwa.text).wall, height: 6 }, anchors: { ...JSON.parse(fhwa.text).anchors, rows: [{ depth: 1.5 }, { depth: 3.8 }] } })],
    ];
    for (const [name, text] of variants) {
      const result = wallToSlope(JSON.parse(text), JSON.parse(wall.wall_design_json(text)));
      expect(result.blockers, `${name}: ${result.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ')}`).toBe(0);
      const start = slopeStart({ fromWall: result.seed!, wallText: text });
      if (start.from !== 'wall') throw new Error('no llegó del muro');
      expect(start.origin.example, name).toBeNull();
      const report = await analyzeWithWasm(result.seed!.model);
      const review = reviewOf(start.origin, result.seed!.model.materials, report);
      expect(result.seed!.model.meta.title, name).toContain('FHWA-IF-99-015'); // el título es el mismo: antes bastaba para comparar
      const lines = reviewText(review, start.origin, report, result.seed!.model.meta.title ?? '').validation;
      expect(lines, name).toContain(MODIFIED_MODEL_TEXT);
      expect(lines.join(' '), name).not.toContain('2,5 publicado');
    }
    // El canónico compara (y su FS sigue siendo el de la regresión de arriba).
    const { seed, report, review } = await once('fhwa_ejemplo_1');
    expect(reviewText(review, seed.origin, report, seed.model.meta.title ?? '').validation.join(' ')).toContain('frente a 2,5 publicado');
  }, SLOW);

  it('MB-E32.2 (R-1-03, R-2-02, R-3-09): al buscar también superficies no circulares se conserva el Bishop circular: Craig 1,526 y FHWA 1,563', async () => {
    for (const [file, bishop, seed] of [['craig_ejemplo_6_4', 1.5259, 1.5278], ['fhwa_ejemplo_1', 1.5633, 1.5752]] as const) {
      const { seed: wall, report } = await once(file);
      const nc = await analyzeWithWasm(withNonCircular(wall.model));
      expect(nc.results.map((m) => m.method), file).toEqual(['spencer', 'morgenstern_price']); // sin Bishop
      // Sin el resultado previo (MB-E31.5) el «circular» era el de las semillas de Spencer y M-P: más alto que el Bishop que ya se había calculado.
      const lost = searchMinima(nc).circular!;
      expect(lost.method, file).toBe('spencer');
      within(lost.fos, seed, 0.005);
      // Con él, el mínimo circular es el de Bishop, con su método.
      const kept = searchMinima(nc, report);
      expect(kept.circular!.method, file).toBe('bishop');
      within(kept.circular!.fos, bishop, 0.005);
      expect(kept.circular!.fos, file).toBeLessThan(lost.fos);
      expect(kept.best!.fos, file).toBeLessThanOrEqual(kept.circular!.fos);
      const review = reviewOf(wall.origin, wall.model.materials, nc);
      expect(reviewText(review, wall.origin, nc, wall.model.meta.title ?? '', report).search, file).toContain(`Circular ${bishop.toFixed(3).replace('.', ',')} (Bishop simplificado)`);
    }
  }, SLOW);

  it('MB-E32.3 (R-1-02, R-3-04): FHWA con 20, 30, 40, 50, 60 y 80 dovelas: la frase de los avisos sale cuando la búsqueda trae alguno de los seis códigos, en cualquier método; la línea fija, siempre', async () => {
    const { seed, report: circular } = await once('fhwa_ejemplo_1');
    const flagged: Record<number, string[]> = {};
    for (const slices of [20, 30, 40, 50, 60, 80]) {
      const base = withNonCircular(seed.model);
      const model = { ...base, analysis: { ...base.analysis, slices } } as unknown as Model;
      const report = await analyzeWithWasm(model);
      const codes = report.results.flatMap((r) => r.warnings).filter((c) => NON_CIRCULAR_FLAG_CODES.includes(c as never));
      flagged[slices] = [...new Set(codes)];
      const review = reviewOf(seed.origin, seed.model.materials, report);
      const text = reviewText(review, seed.origin, report, seed.model.meta.title ?? '', circular);
      // Sin bloqueo: el mínimo es no circular (Spencer o M-P bajo el círculo semilla de 1,575) y lleva siempre la línea fija.
      expect(review.status, `${slices}`).not.toBe('blocked');
      expect(searchMinima(report, circular).best!.surface, `${slices}`).toBe('non_circular');
      expect(text.searchNote, `${slices}`).toBe(NON_CIRCULAR_FIXED_TEXT);
      // La frase va si y solo si algún método de la búsqueda trae un código de la lista.
      expect(text.search!.includes(ENGINE_FLAGGED_TEXT), `${slices} dovelas: ${codes.join(', ') || 'sin códigos'}`).toBe(codes.length > 0);
    }
    // Medido: con 20, 30, 40, 50, 60 y 80 dovelas los dos métodos traen `negative_lambda` y `multiple_admissible_roots` (más `negative_effective_normal` en uno o en
    // los dos). Con 20, 30, 40, 60 y 80 todo eso es «nota» en Diagnósticos: con el criterio de MB-E31.5 (solo «aviso») la frase salía con 50 (y con 45 y 100),
    // por `negative_effective_normal_major`, y con las demás no.
    for (const slices of [20, 30, 40, 50, 60, 80]) expect(flagged[slices]!.length, `${slices}: ${JSON.stringify(flagged[slices])}`).toBeGreaterThan(0);
  }, 600_000);

  it('el voladizo con llave y sismo (S2) y la tablestaca con agua (Das) convergen con los tres métodos y ninguna crítica los cruza', async () => {
    for (const file of ['sintetico_s2_muro', 'das_tablestaca']) {
      const { report, review } = await once(file);
      expect(report.results.map((r) => r.status), file).toEqual(['converged', 'converged', 'converged']);
      expect(review.status, file).toBe('under');
      expect(review.depth!, file).toBeGreaterThan(0);
    }
  }, SLOW);

  it('A-04, Das: 10 mm dentro de la tablestaca inflan el FS (2,995 → 3,813) y la revisión bloquea por el material de la dovela, sin tolerancia', async () => {
    const { seed, report } = await once('das_tablestaca');
    const base = fos(report, 'bishop');
    const c = report.results.find((r) => r.method === 'bishop')!.surface as Circle;
    // El mismo círculo, como superficie fija, 9,9 mm más arriba: entra en la franja rígida.
    const model = { ...seed.model, analysis: { ...seed.model.analysis, methods: ['bishop'], search: undefined, surface: { type: 'circle', xc: c.xc, yc: c.yc + 0.0099, r: c.r } } } as unknown as Model;
    const shifted = await analyzeWithWasm(model);
    const inflated = fos(shifted, 'bishop');
    const review = reviewOf(seed.origin, seed.model.materials, shifted);
    const rigidIndex = seed.model.materials.findIndex((m) => isRigidMaterial(m, 'SI', seed.model.materials));
    expect(shifted.results[0]!.slices.some((s) => s.material === rigidIndex)).toBe(true);
    // Con el dominio de MB-E32.7 el FS base es 2,995 (antes 2,162) y 9,9 mm dentro de la tablestaca dan 3,813: +27 %.
    expect(inflated / base, `${inflated} frente a ${base}`).toBeGreaterThan(1.2);
    expect(review.status).toBe('blocked');
    expect(review.crossing).toEqual(['bishop']);
    // Con el resultado vigente y sin la dovela en el rígido, el mismo círculo 3 cm más abajo pasa bajo el pie.
    const lower = { ...model, analysis: { ...model.analysis, surface: { type: 'circle', xc: c.xc, yc: c.yc - 0.03, r: c.r } } } as unknown as Model;
    expect(reviewOf(seed.origin, seed.model.materials, await analyzeWithWasm(lower)).status).toBe('under');
  }, SLOW);
});
