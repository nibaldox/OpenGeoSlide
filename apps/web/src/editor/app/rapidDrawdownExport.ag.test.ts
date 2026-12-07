// AG WEB-csv (briefs/AG_WEB_csv.md): botón «Exportar CSV del desembalse» del menú Exportar del editor.
// Precedente: «Exportar fuerzas de refuerzos (CSV)» (aparece solo si el cálculo trae el bloque; mismas condiciones de `canExport`).
// El editor no se monta en vitest (entorno node): la lógica de la descarga vive en `rapidDrawdownDownload` (reportInput.ts), que se prueba aquí,
// y la prueba de fuentes comprueba que EditorApp la usa con el patrón de los otros botones.
//
//   OGS_BIN=<ogs de ag-integracion> npx vitest run src/editor/app/rapidDrawdownExport.ag.test.ts
//
// Sin OGS_BIN las pruebas del CLI se omiten (patrón `skipIf` de las de paridad).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../types';
import type { AnalysisReport } from '../../engine/types';
import { openOgsJson, saveOgsJson } from '../../io/ogsJson';
import { parse } from 'papaparse';
import { rapidDrawdownToCsv } from '../../io/csv';
import { baseFileName, exportAvailability, hasRapidDrawdown, rapidDrawdownCsv, rapidDrawdownDownload, type EngineRun } from './reportInput';

const OGS_BIN = process.env.OGS_BIN;
const haveCli = OGS_BIN !== undefined && existsSync(OGS_BIN);
const ROOT = new URL('../../../../../', import.meta.url);
const read = (rel: string): { model: Record<string, unknown> } => JSON.parse(readFileSync(fileURLToPath(new URL(rel, ROOT)), 'utf8')) as { model: Record<string, unknown> };

function viaWebCodec(model: unknown): { doc: ModelDoc; text: string } {
  const opened = openOgsJson(JSON.stringify(model));
  expect(opened.issues.filter((i) => i.severity === 'error'), 'el archivo debe abrirse en la web').toEqual([]);
  const doc = opened.doc as ModelDoc;
  return { doc, text: saveOgsJson(doc) };
}

function runCli(text: string): AnalysisReport {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-rd-csv-'));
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

const parseCsv = (text: string): { rows: Record<string, string>[] } => ({ rows: parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data });
const runOf = (doc: ModelDoc, text: string, report: AnalysisReport): EngineRun => ({ revision: 1, doc, json: text, sha256: 'c'.repeat(64), report, elapsedMs: 1, checkedAt: '2026-12-07T12:00:00Z' });

// Informes sintéticos mínimos: solo importan `results[].rapid_drawdown`.
const stage = (n: number, fos: number): Record<string, unknown> => ({ stage: n, status: 'converged', fos, iterations: 5 });
const rd = (_method: string): Record<string, unknown> => ({ method: 'duncan_3_stage', fos_final: 1.04, governing_stage: 3, drained_slices: 4, kc_clamped: 0, kc_fallback: 0, u_clipped: 0, soil_weight_before_line: true, stages: [stage(1, 1.98), stage(2, 0.91), stage(3, 1.04)] });
const synthRun = (withRd: boolean): Pick<EngineRun, 'report' | 'doc'> =>
  ({
    doc: { units: 'SI', meta: { id: 'talud-x' } },
    report: { results: [{ method: 'bishop', status: 'converged', slices: [], ...(withRd ? { rapid_drawdown: rd('bishop') } : {}) }] },
  }) as never;

describe('rapidDrawdownDownload: qué se descarga (sin motor)', () => {
  it('con desembalse: texto exacto de rapidDrawdownCsv(run), nombre «<base>-desembalse.csv» y text/csv;charset=utf-8', () => {
    const run = synthRun(true);
    const d = rapidDrawdownDownload(run, 'Mi talud.ogs.json');
    expect(d).not.toBeNull();
    expect(d!.text).toBe(rapidDrawdownCsv(run));
    expect(d!.fileName).toBe(`${baseFileName('Mi talud.ogs.json', run.doc)}-desembalse.csv`);
    expect(d!.fileName).toBe('Mi_talud-desembalse.csv');
    expect(d!.mime).toBe('text/csv;charset=utf-8');
  });

  it('sin archivo abierto el nombre sale del id del modelo', () => {
    expect(rapidDrawdownDownload(synthRun(true), null)!.fileName).toBe('talud-x-desembalse.csv');
  });

  it('sin rapid_drawdown en ningún método no hay descarga (null), no un CSV de solo cabecera', () => {
    expect(hasRapidDrawdown(synthRun(false).report.results)).toBe(false);
    expect(rapidDrawdownDownload(synthRun(false), 'm.ogs.json')).toBeNull();
  });

  it('hasRapidDrawdown es verdadero si basta un método del informe lo trae', () => {
    const results = [{ method: 'bishop' }, { method: 'spencer', rapid_drawdown: rd('spencer') }] as never;
    expect(hasRapidDrawdown(results)).toBe(true);
  });
});

describe('EditorApp: el botón del menú Exportar (fuentes)', () => {
  const src = readFileSync(new URL('../EditorApp.tsx', import.meta.url), 'utf8');
  const menu = src.slice(src.indexOf('<DropdownMenu label="Exportar">'));
  const menuBody = menu.slice(0, menu.indexOf('</DropdownMenu>'));

  it('importa hasRapidDrawdown y rapidDrawdownDownload de reportInput', () => {
    const imp = src.split('\n').find((l) => l.startsWith('import {') && l.includes("from './app/reportInput'")) ?? '';
    expect(imp).toContain('hasRapidDrawdown');
    expect(imp).toContain('rapidDrawdownDownload');
  });

  it('el botón «Exportar CSV del desembalse» solo se pinta si el cálculo trae desembalse, con las condiciones y la accesibilidad de los otros', () => {
    expect(menuBody).toMatch(/engine\.run && hasRapidDrawdown\(engine\.run\.report\.results\) \? \(\s*<button type="button" onClick=\{exportDrawdown\} disabled=\{!canExport\} title=\{exportBlockedTitle\} aria-describedby=\{exportDescribedBy\}>\s*Exportar CSV del desembalse\s*<\/button>\s*\) : null/);
  });

  it('va después del de fuerzas de refuerzos y antes de los probabilistas (junto a las otras exportaciones CSV)', () => {
    const at = (s: string): number => menuBody.indexOf(s);
    expect(at('Exportar CSV del desembalse')).toBeGreaterThan(at('Exportar fuerzas de refuerzos (CSV)'));
    expect(at('Exportar CSV del desembalse')).toBeLessThan(at('Exportar sensibilidad (CSV)'));
  });

  it('el manejador sale sin borradores, sin cálculo vigente o sin desembalse, y descarga con downloadText', () => {
    const at = src.indexOf('const exportDrawdown = (): void => {');
    expect(at).toBeGreaterThan(0);
    const body = src.slice(at, src.indexOf('};', at));
    expect(body).toContain('hasDrafts || !engine.run || !engine.current');
    expect(body).toContain('rapidDrawdownDownload(engine.run, fileName)');
    expect(body).toContain('downloadText(d.text, d.fileName, d.mime)');
  });
});

describe.skipIf(!haveCli)('CSV del desembalse contra el CLI real (OGS_BIN)', () => {
  const ROWS = 'docs/ag/contrato/filas_ag2/';
  const FIXTURES = [
    { name: 'USACE DWW El. 103 → 24, Bishop n = 12', file: `${ROWS}AG2_usace_dww_bishop_n12.json`, stages: 3 },
    { name: 'USACE 1970, Bishop n = 12', file: `${ROWS}AG2_usace_1970_bishop_n12.json`, stages: 2 },
    { name: 'etapa 1 inestable con Kc acotado', file: `${ROWS}AG2_etapa1_inestable.json`, stages: 3 },
  ];
  const ran: string[] = [];

  describe.each(FIXTURES)('$name', (f) => {
    it('una fila por etapa y por método; el contenido es exactamente rapidDrawdownCsv(run) y el nombre el esperado', () => {
      const { doc, text } = viaWebCodec(read(f.file).model);
      const report = runCli(text);
      const run = runOf(doc, text, report);
      expect(hasRapidDrawdown(report.results)).toBe(true);
      expect(exportAvailability(run, true).canExport).toBe(true);

      const d = rapidDrawdownDownload(run, `${f.file.split('/').pop()}`);
      expect(d).not.toBeNull();
      expect(d!.text).toBe(rapidDrawdownCsv(run));
      expect(d!.text).toBe(rapidDrawdownToCsv(report.results, { units: doc.units }));
      expect(d!.fileName).toBe(`${f.file.split('/').pop()!.replace(/\.json$/, '')}-desembalse.csv`);
      expect(d!.mime).toBe('text/csv;charset=utf-8');

      const { rows } = parseCsv(d!.text);
      const expected = report.results.reduce((n, r) => n + (r.rapid_drawdown?.stages.length ?? 0), 0);
      expect(expected).toBe(f.stages * report.results.length);
      expect(rows).toHaveLength(expected);
      let i = 0;
      for (const r of report.results) {
        for (const s of r.rapid_drawdown!.stages) {
          const row = rows[i++]!;
          expect(row.metodo).toBe(r.method);
          expect(row.etapa).toBe(String(s.stage));
          expect(row.estado).toBe(s.status);
        }
      }
      ran.push(f.name);
    });
  });

  it('con dos métodos (Bishop y Spencer) hay una fila por etapa de cada método', () => {
    const model = structuredClone(read(`${ROWS}AG2_usace_dww_bishop_n12.json`).model) as { analysis: { methods: string[] } };
    model.analysis.methods = ['bishop', 'spencer'];
    const { doc, text } = viaWebCodec(model);
    const report = runCli(text);
    const run = runOf(doc, text, report);
    expect(report.results.map((r) => r.method)).toEqual(['bishop', 'spencer']);
    const { rows } = parseCsv(rapidDrawdownCsv(run));
    const per = report.results.map((r) => r.rapid_drawdown!.stages.length);
    expect(rows).toHaveLength(per[0]! + per[1]!);
    expect(rows.slice(0, per[0]!).every((r) => r.metodo === 'bishop')).toBe(true);
    expect(rows.slice(per[0]!).every((r) => r.metodo === 'spencer')).toBe(true);
    ran.push('dos métodos');
  });

  it('un modelo sin desembalse (ACADS 1(a)) no ofrece el CSV', () => {
    const { doc, text } = viaWebCodec(JSON.parse(readFileSync(fileURLToPath(new URL('examples/acads1a.ogs.json', ROOT)), 'utf8')));
    const report = runCli(text);
    const run = runOf(doc, text, report);
    expect(hasRapidDrawdown(report.results)).toBe(false);
    expect(rapidDrawdownDownload(run, 'acads1a.ogs.json')).toBeNull();
    ran.push('sin desembalse');
  });

  it('corrieron todas las del CLI', () => {
    expect(ran.sort()).toEqual([...FIXTURES.map((f) => f.name), 'dos métodos', 'sin desembalse'].sort());
  });
});
