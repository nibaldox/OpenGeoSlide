// AG WEB-informe (F10.10): el contenido del informe con el agua de la v0.10: líneas con nombre, grillas, fuente de presión, Hu, B̄, relleno, envolvente R,
// `udl` con exceso, desembalse rápido y `pore_excess` por dovela. Un informe sin nada de eso no cambia (el resto de las pruebas de `report/` lo cubre).
import { describe, expect, it } from 'vitest';
import { buildReportContent, type ReportBlock, type ReportContent, type ReportSection } from './content';
import { agPlainLoadsDoc, agRapidInput, agWaterInput } from './agFixtures';
import { sampleInput } from './fixtures';
import { NO_FINAL_FOS_TEXT, SOIL_WEIGHT_TRUE_TEXT, stageLabel, stagesNote } from './rapidDrawdownReport';

const section = (c: ReportContent, id: ReportSection['id']): ReportSection | undefined => c.sections.find((s) => s.id === id);
const tables = (s: ReportSection | undefined): Extract<ReportBlock, { kind: 'table' }>[] => (s?.blocks ?? []).filter((b): b is Extract<ReportBlock, { kind: 'table' }> => b.kind === 'table');
const table = (s: ReportSection | undefined, title: string): Extract<ReportBlock, { kind: 'table' }> | undefined => tables(s).find((t) => t.title === title);
const kvRows = (s: ReportSection | undefined): [string, string][] => (s?.blocks ?? []).flatMap((b) => (b.kind === 'kv' ? b.rows : []));
const paragraphs = (s: ReportSection | undefined): string[] => (s?.blocks ?? []).flatMap((b) => (b.kind === 'paragraph' ? [b.text] : []));

describe('entrada del informe: líneas con nombre y grillas (F10.10)', () => {
  const content = buildReportContent(agWaterInput());
  const model = section(content, 'model');

  it('lista las líneas con nombre: id y número de puntos', () => {
    const t = table(model, 'Líneas piezométricas con nombre');
    expect(t?.header).toEqual(['Id', 'Puntos']);
    expect(t?.rows).toEqual([['nivel_alto', '3'], ['nivel_bajo', '2']]);
  });

  it('lista las grillas: id, cantidad, interpolación, outside y número de puntos', () => {
    const t = table(model, 'Grillas de presiones');
    expect(t?.header).toEqual(['Id', 'Cantidad', 'Interpolación', 'Fuera de la envolvente', 'Puntos']);
    expect(t?.rows).toEqual([
      ['g_tin', 'Altura total H (longitud)', 'tin', 'error (por defecto)', '5'],
      ['g_tps', 'Presión de poros p (tensión)', 'tps', 'extrapolate', '6'],
    ]);
  });

  it('un modelo sin líneas ni grillas no trae esas tablas', () => {
    const plain = section(buildReportContent(sampleInput()), 'model');
    expect(table(plain, 'Líneas piezométricas con nombre')).toBeUndefined();
    expect(table(plain, 'Grillas de presiones')).toBeUndefined();
  });
});

describe('entrada del informe: agua por material (F10.10, E20b §1)', () => {
  const materials = section(buildReportContent(agWaterInput()), 'materials');
  const t = table(materials, 'Agua por material');

  it('una fila por material con fuente, Hu, B̄, relleno y envolvente R', () => {
    expect(t?.header).toEqual(['Id', 'Fuente de presión', 'Hu', 'B̄', 'Su peso genera exceso (B̄)', 'Envolvente R del desembalse']);
    expect(t?.rows).toEqual([
      ['soil', 'Línea «nivel_alto»', 'auto (cos²α)', '0,85', 'No', '—'],
      ['relleno', 'Línea piezométrica por defecto', '0,6', '0 (por defecto)', 'Sí', '—'],
      ['seco', 'Seco (sin presión de poros)', '—', '0 (por defecto)', 'No', '—'],
      ['malla', 'Grilla «g_tps»', '—', '0,5', 'No', '—'],
      ['arcilla', 'Coeficiente ru = 0,3', '—', '0 (por defecto)', 'No', '—'],
      ['plano', 'Línea piezométrica por defecto', '1 (por defecto)', '0 (por defecto)', 'No', '—'],
    ]);
  });

  it('la envolvente R lleva c_R en la unidad de tensión y φ_R en grados', () => {
    const doc = agRapidInput();
    const rows = table(section(buildReportContent(doc), 'materials'), 'Agua por material')?.rows;
    expect(rows).toEqual([['dam', 'Línea piezométrica por defecto', '1 (por defecto)', '0 (por defecto)', 'No', 'c_R = 1200 kPa · φ_R = 16°']]);
    const imperial = agRapidInput();
    imperial.model.units = 'imperial';
    expect(table(section(buildReportContent(imperial), 'materials'), 'Agua por material')?.rows[0]?.[5]).toBe('c_R = 1200 psf · φ_R = 16°');
  });

  it('un modelo sin campos de agua de la v0.10 no trae la tabla', () => {
    expect(table(section(buildReportContent(sampleInput()), 'materials'), 'Agua por material')).toBeUndefined();
  });
});

describe('entrada del informe: cargas con exceso y desembalse (F10.10)', () => {
  it('la tabla de cargas agrega «Genera exceso (B̄)» solo si una udl lo genera', () => {
    const loads = table(section(buildReportContent(agWaterInput()), 'model'), 'Cargas');
    expect(loads?.header).toEqual(['Id', 'Tipo', 'Posición', 'Magnitud', 'Ángulo (°)', 'Genera exceso (B̄)']);
    expect(loads?.rows.map((r) => [r[0], r[5]])).toEqual([['q1', 'Sí'], ['q2', 'No'], ['p1', '—']]);
    const without = table(section(buildReportContent({ ...agWaterInput(), model: agPlainLoadsDoc() }), 'model'), 'Cargas');
    expect(without?.header).toEqual(['Id', 'Tipo', 'Posición', 'Magnitud', 'Ángulo (°)']);
  });

  it('`analysis.rapid_drawdown`: método y línea de antes', () => {
    const rows = kvRows(section(buildReportContent(agRapidInput()), 'model'));
    expect(rows).toContainEqual(['Desembalse rápido', 'Duncan, Wright y Wong (3 etapas)']);
    expect(rows).toContainEqual(['Línea piezométrica de antes', '3 puntos']);
    expect(kvRows(section(buildReportContent(sampleInput()), 'model')).some((r) => r[0] === 'Desembalse rápido')).toBe(false);
  });
});

describe('resultados: pore_excess por dovela (F10.8)', () => {
  const results = section(buildReportContent(agWaterInput()), 'results');

  it('una tabla por método convergido con una fila por dovela y la columna del exceso', () => {
    const input = agWaterInput();
    const t = table(results, 'Exceso de presión de poros por dovela (Bishop simplificado)');
    expect(t?.header).toEqual(['Dovela', 'x centro (m)', 'Material', 'u (kPa)', 'Δu de B̄ = pore_excess (kPa)', 'u inicial (kPa)']);
    const bishop = input.results[0]!;
    expect(t?.rows).toHaveLength(bishop.slices.length);
    // Primera dovela: Δu = 1,5; u = 11,5 → u inicial = 10. La tercera no trae pore_excess (el motor lo omite si vale 0): Δu = 0.
    expect(t?.rows[0]).toEqual(['1', '30,88', 'soil', '11,50', '1,50', '10,00']);
    expect(t?.rows[2]?.slice(3)).toEqual(['10,00', '0,00', '10,00']);
    expect(table(results, 'Exceso de presión de poros por dovela (Spencer)')).toBeDefined();
  });

  it('en imperial las columnas van en psf', () => {
    const input = agWaterInput();
    input.model.units = 'imperial';
    const t = tables(section(buildReportContent(input), 'results')).find((x) => x.title?.startsWith('Exceso de presión de poros'));
    expect(t?.header.slice(3)).toEqual(['u (psf)', 'Δu de B̄ = pore_excess (psf)', 'u inicial (psf)']);
    expect(t?.header[1]).toBe('x centro (ft)');
  });

  it('sin ninguna dovela con pore_excess no hay tabla (el informe real de hoy)', () => {
    const none = tables(section(buildReportContent(sampleInput()), 'results')).filter((x) => x.title?.startsWith('Exceso de presión de poros'));
    expect(none).toEqual([]);
  });

  it('un método sin convergir no aporta tabla aunque sus dovelas traigan pore_excess', () => {
    const input = agWaterInput();
    input.results = input.results.map((r) => (r.method === 'spencer' ? { ...r, status: 'not_converged' as const } : r));
    const titles = tables(section(buildReportContent(input), 'results')).map((x) => x.title);
    expect(titles).toContain('Exceso de presión de poros por dovela (Bishop simplificado)');
    expect(titles).not.toContain('Exceso de presión de poros por dovela (Spencer)');
  });
});

describe('sección «Desembalse rápido» (E20b §7)', () => {
  const content = buildReportContent(agRapidInput());
  const rd = section(content, 'rapidDrawdown');

  it('va después de los resultados y solo existe con rapid_drawdown en algún método', () => {
    const ids = content.sections.map((s) => s.id);
    expect(ids.indexOf('rapidDrawdown')).toBe(ids.indexOf('results') + 1);
    expect(rd?.title).toBe('Desembalse rápido');
    expect(section(buildReportContent(sampleInput()), 'rapidDrawdown')).toBeUndefined();
  });

  it('una tabla por método con las etapas, sus textos son los de rapidDrawdownReport', () => {
    const t = table(rd, 'Bishop simplificado · Duncan, Wright y Wong (3 etapas)');
    expect(t?.header).toEqual(['Etapa', 'FS', 'Estado', 'Iteraciones', 'Gobierna']);
    expect(t?.rows).toEqual([
      [stageLabel('duncan_3_stage', 1), '1,981', 'Convergió', '5', ''],
      [stageLabel('duncan_3_stage', 2), '0,912', 'Convergió', '7', ''],
      [stageLabel('duncan_3_stage', 3), '1,043', 'Convergió', '6', 'Sí'],
    ]);
    expect(paragraphs(rd)).toContain(stagesNote('duncan_3_stage'));
  });

  it('el resumen: FS final, etapa que gobierna, conteos y peso del suelo', () => {
    const rows = kvRows(rd);
    // Cada método abre su resumen con su nombre: sin título de bloque, el resumen no sería atribuible a un método.
    expect(rows.filter((r) => r[0] === 'Método de análisis').map((r) => r[1])).toEqual(['Bishop simplificado', 'Spencer']);
    expect(rows).toContainEqual(['FS final', '1,043']);
    expect(rows).toContainEqual(['Etapa que gobierna', '3']);
    expect(rows).toContainEqual(['Dovelas devueltas a drenadas por la etapa 3', '4']);
    expect(rows).toContainEqual(['Dovelas con Kc acotado a [1, Kf]', '2']);
    expect(rows).toContainEqual(['Dovelas con el recurso τff = mín(τ₁, τ_Kf)', '1']);
    expect(rows).toContainEqual(['Dovelas con u recortada a 0 (B̄)', '0']);
    expect(rows).toContainEqual(['Peso del suelo con la línea de antes', 'Sí']);
    expect(paragraphs(rd).some((p) => p.includes(SOIL_WEIGHT_TRUE_TEXT))).toBe(true);
  });

  it('sin FS final: el texto del motor, el guion y sin peso del suelo cuando el informe no lo trae', () => {
    expect(paragraphs(rd)).toContain(NO_FINAL_FOS_TEXT);
    const spencer = table(rd, 'Spencer · Duncan, Wright y Wong (3 etapas)');
    expect(spencer?.rows).toEqual([
      [stageLabel('duncan_3_stage', 1), '2,010', 'Convergió', '4', ''],
      [stageLabel('duncan_3_stage', 2), '—', 'No convergió', '500', ''],
    ]);
    const all = kvRows(rd);
    expect(all).toContainEqual(['FS final', '—']);
    expect(all.filter((r) => r[0] === 'Peso del suelo con la línea de antes')).toHaveLength(1);
  });
});
