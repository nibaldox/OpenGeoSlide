// AG WEB-informe contra el MOTOR REAL (briefs/AG_WEB_informe.md, «Pruebas»): modelos de desembalse de las filas AG2 (solo lectura) pasan por el códec de la web,
// los analiza el binario `ogs` (OGS_BIN) y el informe, el PDF y los CSV se comparan con el JSON del CLI. Con el informe real de hoy no hay `pore_excess`
// (W1b-b en curso): no debe aparecer tabla ni columna. Y las filas de agua (líneas con nombre, grillas, B̄, udl con exceso) se leen como entrada.
//
//   OGS_BIN=<ogs de e6bec85b o posterior> npx vitest run src/report/content.engine.ag.test.ts
//
// Sin OGS_BIN las pruebas del CLI se omiten (patrón `skipIf` de las de paridad); con él deben correr: la prueba de cuenta falla si no corrieron todas.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import type { AnalysisReport } from '../engine/types';
import { buildReportInput, slicesCsv, resultsCsv, type EngineRun } from '../editor/app/reportInput';
import { openOgsJson, saveOgsJson } from '../io/ogsJson';
import { rapidDrawdownToCsv } from '../io/csv';
import { buildReportContent, type ReportBlock, type ReportSection } from './content';
import { buildReportPdfWith, type FontLoader } from './pdf';
import { decodeText } from './pdfText.testutil';
import { rapidDrawdownMethodLabel, stageLabel, statusLabel } from './rapidDrawdownReport';

const OGS_BIN = process.env.OGS_BIN;
const haveCli = OGS_BIN !== undefined && existsSync(OGS_BIN);
const ROOT = new URL('../../../../', import.meta.url);
const read = (rel: string): { model: unknown } => JSON.parse(readFileSync(fileURLToPath(new URL(rel, ROOT)), 'utf8')) as { model: unknown };
const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));

const ROWS = 'docs/ag/contrato/filas_ag2/';
const FIXTURES = [
  { name: 'USACE DWW El. 103 → 24, Bishop n = 12', file: `${ROWS}AG2_usace_dww_bishop_n12.json`, stages: 3 },
  { name: 'USACE 1970, Bishop n = 12', file: `${ROWS}AG2_usace_1970_bishop_n12.json`, stages: 2 },
  { name: 'B̄ #100', file: `${ROWS}AG2_bbar_100.json`, stages: 1 },
  { name: 'etapa 1 inestable con Kc acotado', file: `${ROWS}AG2_etapa1_inestable.json`, stages: 3 },
];

function viaWebCodec(model: unknown): { doc: ModelDoc; text: string } {
  const opened = openOgsJson(JSON.stringify(model));
  expect(opened.issues.filter((i) => i.severity === 'error'), 'el archivo debe abrirse en la web').toEqual([]);
  const doc = opened.doc as ModelDoc;
  return { doc, text: saveOgsJson(doc) };
}

function runCli(text: string): AnalysisReport {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-rd-report-'));
  try {
    const file = join(dir, 'm.ogs.json');
    writeFileSync(file, text);
    const r = spawnSync(OGS_BIN as string, ['analyze', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    expect(r.status, `${r.stderr}`.slice(0, 300)).toBe(0);
    return JSON.parse(r.stdout) as AnalysisReport;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const runOf = (doc: ModelDoc, text: string, report: AnalysisReport): EngineRun => ({ revision: 1, doc, json: text, sha256: 'c'.repeat(64), report, elapsedMs: 1, checkedAt: '2026-12-07T12:00:00Z' });
type Table = Extract<ReportBlock, { kind: 'table' }>;
const sectionOf = (blocks: ReportSection[], id: ReportSection['id']): ReportSection | undefined => blocks.find((s) => s.id === id);
const tablesOf = (s: ReportSection | undefined): Table[] => (s?.blocks ?? []).filter((b): b is Table => b.kind === 'table');

describe.skipIf(!haveCli)('informe, PDF y CSV del desembalse contra el CLI real (OGS_BIN)', () => {
  const ran: string[] = [];
  describe.each(FIXTURES)('$name', (f) => {
    it('la sección, el CSV y el PDF dicen lo que dice el JSON del CLI', async () => {
      const { doc, text } = viaWebCodec(read(f.file).model);
      const report = runCli(text);
      const run = runOf(doc, text, report);
      const input = buildReportInput(run);
      const content = buildReportContent(input);
      const rdSection = sectionOf(content.sections, 'rapidDrawdown');
      expect(rdSection, 'la sección «Desembalse rápido»').toBeDefined();

      // Una tabla de etapas por método, con una fila por etapa del motor.
      const stageTables = tablesOf(rdSection);
      expect(stageTables).toHaveLength(report.results.length);
      report.results.forEach((r, i) => {
        const rd = r.rapid_drawdown!;
        expect(rd.stages).toHaveLength(f.stages);
        const t = stageTables[i]!;
        expect(t.title).toContain(rapidDrawdownMethodLabel(rd.method));
        expect(t.rows).toHaveLength(rd.stages.length);
        rd.stages.forEach((s, j) => {
          expect(t.rows[j]![0]).toBe(stageLabel(rd.method, s.stage));
          expect(t.rows[j]![2]).toBe(statusLabel(s.status));
          expect(t.rows[j]![3]).toBe(String(s.iterations));
          expect(t.rows[j]![4]).toBe(rd.governing_stage === s.stage ? 'Sí' : '');
        });
      });

      // El CSV del desembalse: una fila por etapa, con los mismos números que el JSON.
      const csvLines = rapidDrawdownToCsv(report.results, { units: doc.units }).split('\r\n').filter((l) => l !== '');
      expect(csvLines).toHaveLength(1 + report.results.reduce((n, r) => n + r.rapid_drawdown!.stages.length, 0));
      const first = report.results[0]!.rapid_drawdown!;
      expect(csvLines[1]!.split(',').slice(0, 3)).toEqual([report.results[0]!.method, first.method, '1']);
      if (first.fos_final !== null) expect(csvLines[1]).toContain(`,${first.fos_final},`);

      // Sin pore_excess en el informe real de hoy: ni tabla ni columna.
      expect(report.results.every((r) => r.slices.every((s) => s.pore_excess === undefined))).toBe(true);
      expect(tablesOf(sectionOf(content.sections, 'results')).filter((t) => t.title?.startsWith('Exceso de presión de poros'))).toEqual([]);
      expect(slicesCsv(run).split('\r\n')[0]).not.toContain('exceso_poros');
      expect(resultsCsv(report, doc.units)).toContain('desembalse_metodo');

      // El PDF dibuja la sección y las filas de entrada, sin glifos perdidos.
      const blob = await buildReportPdfWith(input, { loadFont, compress: false });
      const pdf = decodeText(Buffer.from(await blob.arrayBuffer()).toString('latin1'));
      for (const needle of ['Desembalse rápido', rapidDrawdownMethodLabel(first.method), 'Línea piezométrica de antes']) expect(pdf, needle).toContain(needle);
      expect(pdf).not.toContain('\ufffd');
      expect(pdf).not.toContain('NaN');
      ran.push(f.name);
    });
  });

  it('corrieron todos los fixtures', () => {
    expect(ran).toEqual(FIXTURES.map((f) => f.name));
  });
});

describe('filas de agua de la v0.10 (solo lectura) como entrada del informe', () => {
  const dir = fileURLToPath(new URL('docs/ag/contrato/filas/', ROOT));
  const withWater = readdirSync(dir)
    .filter((n) => n.endsWith('.json') && n !== 'INDEX.json')
    .map((n) => ({ n, row: JSON.parse(readFileSync(join(dir, n), 'utf8')) as { model?: ModelDoc & Record<string, unknown> } }))
    .filter(({ row }) => row.model?.version === '0.10' && JSON.stringify(row.model).match(/"(piezometrics|pore_grids|bbar|bbar_fill|excess_pore_pressure|hu)"/));

  it('hay filas con líneas, grillas, B̄ y udl con exceso', () => {
    const all = JSON.stringify(withWater.map((w) => w.row.model));
    for (const k of ['piezometrics', 'pore_grids', 'bbar', 'excess_pore_pressure']) expect(all, k).toContain(`"${k}"`);
  });

  it('cada una produce las tablas de entrada que su modelo pide, con un renglón por id', () => {
    let checked = 0;
    for (const { n, row } of withWater) {
      const opened = openOgsJson(JSON.stringify(row.model));
      const doc = opened.doc as ModelDoc;
      const content = buildReportContent({ generatedAt: '2026-12-07T12:00:00Z', engineName: 'ogs-core', model: doc, modelSha256: 'd'.repeat(64), results: [], warnings: [], checks: [], disclaimer: '' });
      const model = sectionOf(content.sections, 'model');
      const lines = doc.water?.piezometrics ?? [];
      const grids = doc.water?.pore_grids ?? [];
      const lt = tablesOf(model).find((t) => t.title === 'Líneas piezométricas con nombre');
      const gt = tablesOf(model).find((t) => t.title === 'Grillas de presiones');
      expect(lt?.rows.map((r) => r[0]) ?? [], n).toEqual(lines.map((l) => l.id));
      expect(gt?.rows.map((r) => [r[0], r[4]]) ?? [], n).toEqual(grids.map((g) => [g.id, String(g.points.length)]));
      const needsMaterials = doc.materials.some((m) => m.piezometric != null || m.pore_grid != null || m.hu != null || m.bbar != null || m.bbar_fill != null || m.drawdown != null);
      expect(tablesOf(sectionOf(content.sections, 'materials')).some((t) => t.title === 'Agua por material'), n).toBe(needsMaterials);
      checked += 1;
    }
    expect(checked).toBe(withWater.length);
    expect(checked).toBeGreaterThan(0);
  });
});
