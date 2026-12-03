// M2-WB: la sección «Análisis probabilístico» del informe PDF, los CSV de sensibilidad y de muestras y la identidad sin el bloque, con el informe
// real del motor WASM (src/wasm del bloque M2) y los modelos de docs/m2/e2e/fixtures. `W2_PDF_OUT=<carpeta>` deja los PDF para mirarlos a ojo (pdftoppm).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildReportInput } from '../editor/app/reportInput';
import { parseCsv } from '../io/csv';
import { hasSamples, hasSensitivity, samplesCsv, sensitivityCsv } from '../prob/csv';
import { analyzeFixture, probEngineBuilt, type Analyzed } from '../prob/fixtures.testutil';
import { withProbSection } from '../prob/reportContents';
import { buildReportContent, type ReportBlock } from './content';
import { probabilisticSection } from './probContent';
import { buildReportPdfWith, type FontLoader } from './pdf';
import { decodeText } from './pdfText.testutil';

const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));
const NOW = new Date('2026-12-02T12:00:00.000Z');

// E19d.4: el PDF de un método sin estadísticos también dice sus fallidas y, en Taylor, cuál evaluación falló (informe a mano, sin motor).
describe('E19d.4: sección del PDF con un Taylor fallido', () => {
  it('la tabla de causas y la de evaluaciones fallidas, con el sentido y la variable', () => {
    const doc = { units: 'SI', materials: [], analysis: { probabilistic: { variables: [] } } } as unknown as import('../editor/types').ModelDoc;
    const prob = {
      variables: [], correlation: [], warnings: [],
      reliability: {
        method: 'taylor',
        results: [{
          method: 'bishop', surface: { xc: 0, yc: 10, r: 12 }, status: 'not_converged', message: 'taylor_evaluation_failed', n_valid: 5, n_failed: 2,
          failures: [{ status: 'not_converged', reason: 'no_lambda_root', count: 2 }],
          failed_evaluations: [{ variable: 'phi', direction: 'plus', cause: 'not_converged: no_lambda_root' }, { direction: 'model_values', cause: 'invalid: no_valid_surface' }],
          warnings: [],
        }],
      },
    } as unknown as import('../engine/types').ProbabilisticReport;
    const blocks = probabilisticSection(prob, doc, []).blocks.filter((b): b is Extract<ReportBlock, { kind: 'table' }> => b.kind === 'table');
    expect(blocks.find((b) => b.title === 'Muestras fallidas por causa')!.rows[0]![2]).toBe('2');
    const evals = blocks.find((b) => b.title === 'Evaluaciones de Taylor que fallaron')!.rows;
    expect(evals).toHaveLength(2);
    expect(evals[0]![1]).toMatch(/^phi, un paso arriba: No convergió: .*no_lambda_root/);
    expect(evals[1]![1]).toMatch(/^En los valores del modelo: No válida: .*no_valid_surface/);
  });
});

describe.skipIf(!probEngineBuilt)('informe y CSV probabilísticos con el motor real', () => {
  let mc: Analyzed;
  let zero: Analyzed;
  let taylor: Analyzed;
  let lhs: Analyzed;
  let rajo: Analyzed;
  let none: Analyzed;
  let search: Analyzed;
  // El WASM calcula en un solo hilo: ~15 s los seis modelos en una máquina libre; 180 s es holgura para la carga de otros escritores.
  beforeAll(async () => {
    [mc, zero, taylor, lhs, rajo, none, search] = await Promise.all(['v101_mc', 'v101_pof0', 'v101_taylor', 'v101_lhs_store', 'rajo_hb', 'v101_sin_bloque', 'v101_search30'].map(analyzeFixture));
  }, 180_000);

  const tables = (a: Analyzed): Extract<ReportBlock, { kind: 'table' }>[] =>
    buildReportContent(buildReportInput(a.run, NOW)).sections.find((s) => s.id === 'probabilistic')!.blocks.filter((b): b is Extract<ReportBlock, { kind: 'table' }> => b.kind === 'table');
  const pdfText = async (a: Analyzed, out?: string): Promise<{ text: string; pdf: Buffer }> => {
    const blob = await buildReportPdfWith(buildReportInput(a.run, NOW), { loadFont, compress: false });
    const pdf = Buffer.from(await blob.arrayBuffer());
    if (process.env.W2_PDF_OUT && out) writeFileSync(join(process.env.W2_PDF_OUT, `${out}.pdf`), pdf);
    return { text: decodeText(pdf.toString('latin1')), pdf };
  };

  it('el contenido lleva la sección después de los resultados y solo si hay bloque', () => {
    const ids = buildReportContent(buildReportInput(mc.run, NOW)).sections.map((s) => s.id);
    expect(ids.indexOf('probabilistic')).toBe(ids.indexOf('results') + 1);
    expect(buildReportContent(buildReportInput(none.run, NOW)).sections.map((s) => s.id)).not.toContain('probabilistic');
  });

  it('configuración: variables con distribución, valor del modelo, desviación nominal, media y desviación de la distribución, límites y fuente; correlación; método, N y semilla', () => {
    const section = buildReportContent(buildReportInput(rajo.run, NOW)).sections.find((s) => s.id === 'probabilistic')!;
    const kv = section.blocks.find((b) => b.kind === 'kv') as Extract<ReportBlock, { kind: 'kv' }>;
    expect(kv.rows).toEqual(expect.arrayContaining([['Método de confiabilidad', 'Monte Carlo'], ['Muestras (N)', '300'], ['Semilla', '0']]));
    const vars = tables(rajo).find((t) => t.title === 'Variables aleatorias')!;
    expect(vars.header).toEqual(['Variable', 'Campo', 'Distribución', 'Valor del modelo', 'Desv. nominal', 'Media de la distribución', 'Desv. de la distribución', 'Límites', 'Fuente']);
    const kh = vars.rows.find((r) => r[0] === 'kh')!;
    expect(kh[2]).toBe('Triangular');
    expect(kh[7]).toBe('[0; 0,03]');
    expect(kh[8]).toBe('sonda s11');
    expect(tables(rajo).find((t) => t.title?.startsWith('Correlaciones'))!.rows).toEqual([['gsi', 'mi', '0,400']]);
  });

  it('tabla de resultados: cifras del CLI de este árbol (conteo con Wilson, β y Φ(−β), μ, σ, percentiles)', () => {
    const t = tables(mc);
    const rel = t.find((x) => x.title === 'Confiabilidad por método')!;
    expect(rel.rows[0]).toEqual(['Bishop simplificado', '2000 / 0', '5 de 2000: 0,25 %', '0,107 % a 0,584 %', '2,919', '0,176 %', '2,569', '0,51 %']);
    const stats = t.find((x) => x.title?.startsWith('Factor de seguridad: estadísticos'))!;
    expect(stats.rows[0]!.slice(0, 4)).toEqual(['Bishop simplificado', '1,334', '1,337', '0,1312']);
    expect(stats.rows[0]!.slice(5)).toEqual(['1,143', '1,327', '1,572', '1,803']);
  });

  it('con conteo 0 la celda dice «< 3/N» y nunca «0 %»', () => {
    const rel = tables(zero).find((x) => x.title === 'Confiabilidad por método')!;
    expect(rel.rows[0]![2]).toBe('0 de 1000: < 0,3 %');
  });

  it('E19b: con fallidas la tabla trae la columna de cotas y la tabla de lo que ven los otros métodos; sin ellas, la tabla es la de siempre', () => {
    const rel = tables(rajo).find((x) => x.title === 'Confiabilidad por método')!;
    expect(rel.header).toContain('Cotas de la PoF con las fallidas');
    expect(rel.rows[1]![3]).toBe('entre 0 % y 69,3 %');
    expect(rel.rows[0]![3]).toBe('—');
    const seen = tables(rajo).find((x) => x.title === 'Las muestras fallidas vistas con los otros métodos')!;
    expect(seen.rows).toEqual([['Spencer', 'De las 208 fallidas, 208 convergen con Bishop simplificado y 126 dan FS < 1']]);
    expect(tables(mc).find((x) => x.title === 'Confiabilidad por método')!.header).not.toContain('Cotas de la PoF con las fallidas');
    expect(tables(mc).find((x) => x.title === 'Las muestras fallidas vistas con los otros métodos')).toBeUndefined();
  });

  it('E19d.7: el tornado del PDF trae el rango evaluado de cada variable, con su unidad', () => {
    const t = tables(mc).find((x) => x.title?.startsWith('Sensibilidad (tornado)'))!;
    expect(t.header).toEqual(['Variable', 'Rango evaluado', 'FS en el extremo bajo', 'FS en el extremo alto', 'Oscilación']);
    const c = t.rows.find((r) => r[0] === 'c')!;
    expect(c[1]).toBe('10,8 a 25,2 kPa');
    expect(t.rows.find((r) => r[0] === 'phi')![1]).toMatch(/ a .* °$/);
    expect(t.rows.find((r) => r[0] === 'gamma')![1]).toMatch(/ kN\/m³$/);
  });

  it('E19d.7: la sección termina con la nota de método (superficie fija o buscada; Φ(−β) frente a la PoF por conteo)', () => {
    const last = (a: Analyzed): ReportBlock => {
      const blocks = buildReportContent(buildReportInput(a.run, NOW)).sections.find((s) => s.id === 'probabilistic')!.blocks;
      return blocks[blocks.length - 1]!;
    };
    const fixed = last(mc) as Extract<ReportBlock, { kind: 'paragraph' }>;
    expect(fixed.kind).toBe('paragraph');
    expect(fixed.text).toBe(
      'La PoF se calcula sobre la superficie fija. Con superficie fija, si el mecanismo crítico cambia con las variables la PoF puede estar subestimada (véase limitaciones.md). ' +
        'Φ(−β) supone FS normal o lognormal y puede diferir de la PoF por conteo.',
    );
    expect((last(taylor) as Extract<ReportBlock, { kind: 'paragraph' }>).text).toMatch(/^La PoF se calcula sobre la superficie fija\./);
    expect((last(search) as Extract<ReportBlock, { kind: 'paragraph' }>).text).toMatch(/^La PoF se calcula sobre la superficie buscada en cada muestra\. Con superficie fija,/);
  });

  it('Taylor: sin PoF por conteo, con los términos y β', () => {
    const t = tables(taylor);
    expect(t.find((x) => x.title === 'Confiabilidad por método')!.rows[0]![2]).toBe('No aplica (Taylor)');
    expect(t.find((x) => x.title === 'Términos de Taylor (FOSM)')!.rows).toHaveLength(3);
  });

  it('fallidas por causa y notas con el método que las emitió', () => {
    expect(tables(rajo).find((x) => x.title === 'Muestras fallidas por causa')!.rows[0]![2]).toBe('208');
    const list = buildReportContent(buildReportInput(rajo.run, NOW)).sections.find((s) => s.id === 'probabilistic')!.blocks.find((b) => b.kind === 'list') as Extract<ReportBlock, { kind: 'list' }>;
    expect(list.items.some((i) => i.label === 'Spencer' && i.severity === 'aviso' && /Más del 1 %/.test(i.text))).toBe(true);
  });

  it('el PDF de V101 trae la sección, las tablas y los dos gráficos (pdftotext-equivalente)', async () => {
    const { text, pdf } = await pdfText(mc, 'v101_mc');
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    for (const s of ['Análisis probabilístico', 'Variables aleatorias', 'Confiabilidad por método', '5 de 2000: 0,25 %', 'histograma y distribución acumulada del FS', 'FS = 1', 'P(FS < 1) = 0,25 %', 'Sensibilidad (tornado): Bishop simplificado']) {
      expect(text, s).toContain(s);
    }
  }, 60_000);

  it('el PDF con conteo 0 no escribe «PoF = 0 %»; el de Taylor no tiene gráficos de muestras', async () => {
    const z = await pdfText(zero, 'v101_pof0');
    expect(z.text).toContain('0 de 1000: < 0,3 %');
    expect(z.text).not.toMatch(/PoF = 0 %/);
    expect(z.text).toContain('En las 1000 muestras ninguna tuvo FS < 1 (cota 3/1000 = 0,3 %)');
    expect(z.text).toContain('P(FS < 1) < 3/1000 = 0,3 %');
    expect(z.text).not.toMatch(/= 0 %|vale 0 %/);
    const t = await pdfText(taylor, 'v101_taylor');
    expect(t.text).toContain('No aplica (Taylor)');
    expect(t.text).not.toContain('histograma y distribución acumulada');
    await pdfText(rajo, 'rajo_hb');
  }, 120_000);

  it('identidad: sin el bloque no hay clave `probabilistic` en la entrada, ni sección, ni cambia un byte del PDF respecto de dos corridas', async () => {
    const input = buildReportInput(none.run, NOW);
    expect('probabilistic' in input).toBe(false);
    const a = await buildReportPdfWith(input, { loadFont, compress: false });
    const b = await buildReportPdfWith(buildReportInput(none.run, NOW), { loadFont, compress: false });
    const norm = (x: Buffer): string => x.toString('latin1').replace(/\/CreationDate \(D:[^)]+\)/g, '').replace(/\/ID \[[^\]]*\]/g, '');
    expect(norm(Buffer.from(await a.arrayBuffer()))).toBe(norm(Buffer.from(await b.arrayBuffer())));
    expect(decodeText(Buffer.from(await a.arrayBuffer()).toString('latin1'))).not.toContain('Análisis probabilístico');
  }, 60_000);

  it('la vista Informe agrega «Análisis probabilístico» a su lista solo con el bloque', () => {
    const base = [{ label: 'Portada', included: true }, { label: 'Factor de seguridad por método', included: true }, { label: 'Avisos y notas', included: true }];
    expect(withProbSection(base, mc.report).map((i) => i.label)).toEqual(['Portada', 'Factor de seguridad por método', 'Análisis probabilístico', 'Avisos y notas']);
    expect(withProbSection(base, none.report)).toEqual(base);
    expect(withProbSection(base, null)).toEqual(base);
  });

  it('CSV de sensibilidad: una fila por método, variable y punto; se lee con papaparse sin opciones', () => {
    expect(hasSensitivity(mc.report.probabilistic)).toBe(true);
    const text = sensitivityCsv(mc.report.probabilistic!, 'SI');
    expect(text.includes('\r\n')).toBe(true);
    const parsed = parseCsv(text);
    expect(parsed.ok).toBe(true);
    expect(parsed.rows).toHaveLength(3 * 11);
    expect(Object.keys(parsed.rows[0]!)).toEqual(['metodo', 'variable', 'punto', 'valor', 'fs', 'causa', 'fs_extremo_bajo', 'fs_extremo_alto', 'oscilacion', 'unidades']);
    const c = parsed.rows.filter((r) => r.variable === 'c');
    expect(Number(c[0]!.valor)).toBeCloseTo(10.8, 9);
    expect(Number(c[0]!.fs)).toBeCloseTo(1.0499404926946536, 9);
    expect(Number(c[0]!.oscilacion)).toBeCloseTo(0.5693, 3);
    expect(c[0]!.unidades).toBe('SI');
  });

  it('CSV de sensibilidad con un método que no converge en un punto: fs vacío y la causa del motor', () => {
    const text = sensitivityCsv(rajo.report.probabilistic!, 'SI');
    const rows = parseCsv(text).rows.filter((r) => r.metodo === 'spencer' && r.variable === 'gamma');
    expect(rows[0]!.fs).toBe('');
    expect(rows[0]!.causa).not.toBe('');
  });

  it('CSV de muestras (store_samples): una fila por muestra con las variables, el FS por método y la causa de las fallidas', () => {
    expect(hasSamples(mc.report.probabilistic)).toBe(false);
    expect(hasSamples(lhs.report.probabilistic)).toBe(true);
    const parsed = parseCsv(samplesCsv(lhs.report.probabilistic!, 'SI'));
    expect(parsed.ok).toBe(true);
    expect(parsed.rows).toHaveLength(200);
    expect(Object.keys(parsed.rows[0]!)).toEqual(['muestra', 'c', 'phi', 'gamma', 'fs_bishop', 'estado_bishop', 'causa_bishop', 'unidades']);
    const s = lhs.report.probabilistic!.reliability!.results[0]!.samples!;
    expect(Number(parsed.rows[0]!.c)).toBe(s.values[0]![0]);
    expect(Number(parsed.rows[199]!.fs_bishop)).toBe(s.fos[199]);
    expect(parsed.rows.every((r) => r.estado_bishop === 'valida')).toBe(true);
  });
});
