// Tarjeta del desembalse rápido contra el MOTOR REAL (briefs/AG_WEB_rd.md, punto 3): un modelo de desembalse pasa por el códec de la web
// (`openOgsJson` → `saveOgsJson`), lo analiza el binario `ogs` (OGS_BIN) y, si está generado, el WASM que usa la web; la tarjeta se pinta con el
// informe del CLI y se compara, campo por campo, con su JSON. Fixtures: filas AG2 de docs/ag/contrato/filas_ag2/ y modelos de
// crates/ogs-core/tests/data/ag2_*, todos en solo lectura.
//
//   OGS_BIN=<ogs de e6bec85b o posterior> npx vitest run src/ui/RapidDrawdownResults.engine.ag.test.ts
//
// Sin OGS_BIN las pruebas del CLI se omiten (patrón `skipIf` de las de paridad); con él deben correr: la prueba de cuenta falla si no corrieron todas.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { analyzeWithWasm, slopeWasmBuilt } from '../bridge/slopeWasm.testutil';
import type { ModelDoc } from '../editor/types';
import { validateLocal } from '../editor/state/validateLocal';
import type { AnalysisReport, MethodReport } from '../engine/types';
import { openOgsJson, saveOgsJson } from '../io/ogsJson';
import { formatFs } from './formatFs';
import { RapidDrawdownTable } from './RapidDrawdownResults';
import { ResultsTable } from './ResultsTable';

const OGS_BIN = process.env.OGS_BIN;
const haveCli = OGS_BIN !== undefined && existsSync(OGS_BIN);
const ROOT = new URL('../../../../', import.meta.url);
const read = (rel: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(rel, ROOT)), 'utf8'));

interface Fixture {
  name: string;
  file: string;
  /** La fila AG2 lleva el modelo en `model` y el FS esperado en `expected`; un fixture de crates es el modelo. */
  row: boolean;
  /** Qué campo del informe de este fixture debe verse en la tarjeta (para que cada campo de `RapidDrawdownReport` quede cubierto por alguno). */
  covers: string;
  method: string;
}

const ROWS = 'docs/ag/contrato/filas_ag2/';
const DATA = 'crates/ogs-core/tests/data/';
const FIXTURES: Fixture[] = [
  { name: 'USACE DWW El. 103 → 24, Bishop n = 12', file: `${ROWS}AG2_usace_dww_bishop_n12.json`, row: true, covers: 'tres etapas y etapa 3 con dovelas drenadas', method: 'duncan_3_stage' },
  { name: 'USACE 1970, Bishop n = 12', file: `${ROWS}AG2_usace_1970_bishop_n12.json`, row: true, covers: 'dos etapas', method: 'usace_2_stage' },
  { name: 'B̄ #100', file: `${ROWS}AG2_bbar_100.json`, row: true, covers: 'una sola resolución', method: 'bbar' },
  { name: 'etapa 1 inestable con Kc acotado', file: `${ROWS}AG2_etapa1_inestable.json`, row: true, covers: 'kc_clamped y avisos', method: 'duncan_3_stage' },
  { name: 'USACE Morgenstern-Price n = 100', file: `${ROWS}AG2_usace_oraculo_mp_n100.json`, row: true, covers: 'otro método de análisis', method: 'duncan_3_stage' },
  { name: 'phi_r cerca de 90° con recurso de Kc', file: `${DATA}ag2_e20i/p02_phir_89_9999995_fallback.ogs.json`, row: false, covers: 'kc_fallback', method: 'duncan_3_stage' },
  { name: 'peso del suelo con la línea de antes activo', file: `${DATA}ag2_e20l/t01_dww_mixed_active.ogs.json`, row: false, covers: 'soil_weight_before_line = true', method: 'duncan_3_stage' },
  { name: 'etapa 2 inválida: sin FS final', file: `${DATA}ag2_e20i/p02_phir_89_9999995_cr100.ogs.json`, row: false, covers: 'fos_final y governing_stage nulos', method: 'duncan_3_stage' },
  { name: 'B̄ sin convergencia (máx. de iteraciones 1)', file: `${DATA}ag2_e20i/p01a_bbar_maxiter1.ogs.json`, row: false, covers: 'etapa no convergida', method: 'bbar' },
];

const modelOf = (f: Fixture): unknown => {
  const raw = read(f.file) as { model?: unknown };
  return f.row ? raw.model : raw;
};

/** Lo que la web escribe al motor: el modelo abierto con el códec de la web y guardado de nuevo. */
function viaWebCodec(model: unknown): { doc: ModelDoc; text: string } {
  const opened = openOgsJson(JSON.stringify(model));
  expect(opened.issues.filter((i) => i.severity === 'error'), 'el archivo debe abrirse en la web').toEqual([]);
  const doc = opened.doc as ModelDoc;
  return { doc, text: saveOgsJson(doc) };
}

function runCli(text: string): AnalysisReport {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-rd-card-'));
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

const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
const int = (n: number): string => new Intl.NumberFormat('es').format(n);
const STATUS: Record<string, string> = { converged: 'Convergió', not_converged: 'No convergió', invalid: 'No válida' };

/** Compara la tarjeta de un método con su `rapid_drawdown` del JSON del motor: todos los campos de `RapidDrawdownReport`. */
function expectCardMatches(r: MethodReport): void {
  const rd = r.rapid_drawdown!;
  expect(rd, `${r.method}: el motor debe informar rapid_drawdown`).toBeDefined();
  const html = renderToStaticMarkup(createElement(RapidDrawdownTable, { report: { engine: 'x', results: [r] } }));
  const card = html.split('data-testid="rapid-drawdown-card-').slice(1).join('');
  expect(card.length, 'la tarjeta debe existir').toBeGreaterThan(0);
  // etapas: una fila por etapa del informe, con su FS, estado e iteraciones, y la que gobierna marcada.
  const rows = card.split('<tr').filter((x) => x.includes('data-stage='));
  expect(rows).toHaveLength(rd.stages.length);
  rd.stages.forEach((s, i) => {
    const t = text(rows[i]!);
    expect(t, `etapa ${s.stage}`).toContain(rd.method === 'bbar' ? 'Única resolución' : `Etapa ${s.stage}`);
    expect(t).toContain(formatFs(s.fos));
    expect(t).toContain(STATUS[s.status]);
    expect(t).toContain(` ${s.iterations}`);
    expect(rows[i]!.includes('data-governing="true"'), `gobierna ${s.stage}`).toBe(rd.governing_stage === s.stage);
  });
  const t = text(card);
  expect(t).toContain(`FS final ${formatFs(rd.fos_final)}`);
  expect(t).toContain(`Etapa que gobierna ${rd.governing_stage ?? '—'}`);
  expect(t).toContain(`Dovelas devueltas a drenadas por la etapa 3 ${int(rd.drained_slices)}`);
  expect(t).toContain(`Dovelas con Kc acotado a [1, Kf] ${int(rd.kc_clamped)}`);
  expect(t).toContain(`Dovelas con el recurso τff = mín(τ₁, τ_Kf) ${int(rd.kc_fallback)}`);
  expect(t).toContain(`Dovelas con u recortada a 0 (B̄) ${int(rd.u_clipped)}`);
  if (typeof rd.soil_weight_before_line === 'boolean') expect(t).toContain(`Peso del suelo con la línea de antes ${rd.soil_weight_before_line ? 'Sí' : 'No'}`);
  else expect(t).not.toContain('Peso del suelo con la línea de antes');
  // El FS del método es el FS final (E20j §1): la tarjeta y la tabla principal dicen lo mismo.
  expect(rd.fos_final).toBe(r.fos);
  const main = renderToStaticMarkup(createElement(ResultsTable, { report: { engine: 'x', results: [r] }, elapsedMs: 1, shownMethod: null, onShowMethod: () => {}, lengthUnit: 'ft' }));
  expect(main).toContain('data-testid="rapid-drawdown-results"');
  // Los avisos del motor salen en la lista de avisos de la tabla.
  for (const code of r.warnings.filter((w) => w.startsWith('rapid_drawdown_') && w !== 'rapid_drawdown_no_undrained')) expect(text(main), code).toContain('desembalse');
}

describe('fixtures del desembalse (solo lectura)', () => {
  it('existen y cada uno es un modelo de desembalse v0.10', () => {
    for (const f of FIXTURES) {
      const m = modelOf(f) as { version: string; analysis: { rapid_drawdown?: { method: string } } };
      expect(m.version, f.name).toBe('0.10');
      expect(m.analysis.rapid_drawdown?.method, f.name).toBe(f.method);
    }
  });

  it('el editor acepta (sin errores) cada modelo que el motor acepta', () => {
    for (const f of FIXTURES) {
      const { doc } = viaWebCodec(modelOf(f));
      expect(validateLocal(doc).filter((i) => i.severity === 'error').map((i) => i.text), f.name).toEqual([]);
    }
  });
});

describe.skipIf(!haveCli)('tarjeta del desembalse contra el CLI real (OGS_BIN)', () => {
  const ran: string[] = [];
  describe.each(FIXTURES)('$name', (f) => {
    it(`la tarjeta dice lo que dice el JSON del CLI (${f.covers})`, () => {
      const { text: saved } = viaWebCodec(modelOf(f));
      const report = runCli(saved);
      expect(report.results.length).toBeGreaterThan(0);
      for (const r of report.results) expectCardMatches(r);
      ran.push(f.name);
    });
  });

  it('cada campo de RapidDrawdownReport quedó cubierto por algún fixture real', () => {
    const reports = FIXTURES.map((f) => runCli(viaWebCodec(modelOf(f)).text).results[0]!.rapid_drawdown!);
    expect(reports.some((r) => r.stages.length === 3)).toBe(true);
    expect(reports.some((r) => r.stages.length === 2)).toBe(true);
    expect(reports.some((r) => r.method === 'bbar')).toBe(true);
    expect(reports.some((r) => r.drained_slices > 0)).toBe(true);
    expect(reports.some((r) => r.kc_clamped > 0)).toBe(true);
    expect(reports.some((r) => r.kc_fallback > 0)).toBe(true);
    expect(reports.some((r) => r.soil_weight_before_line === true)).toBe(true);
    expect(reports.some((r) => r.soil_weight_before_line === false)).toBe(true);
    expect(reports.some((r) => r.fos_final === null && r.governing_stage === null)).toBe(true);
    expect(reports.some((r) => r.stages.some((s) => s.status === 'not_converged'))).toBe(true);
    // `u_clipped` es 0 en todos los fixtures reales (ningún modelo de AG2 recorta la u): su conteo se comprueba arriba, con el valor del motor.
    expect(reports.every((r) => r.u_clipped === 0)).toBe(true);
  });

  it('las filas AG2 de prototipo y publicado dan el FS esperado en la tarjeta (criterio de la fila, solo lectura)', () => {
    for (const f of FIXTURES.filter((x) => x.row)) {
      const row = read(f.file) as { gate: string; expected?: { fos?: number; rel_tol?: number } };
      if (row.expected?.fos === undefined || row.expected.rel_tol === undefined) continue;
      if (!['prototype', 'published'].includes(row.gate)) continue;
      const r = runCli(viaWebCodec(modelOf(f)).text).results[0]!;
      const fos = r.rapid_drawdown!.fos_final as number;
      expect(Math.abs(fos - row.expected.fos) / Math.abs(row.expected.fos), f.name).toBeLessThanOrEqual(row.expected.rel_tol);
    }
  });

  it('corrieron todos los fixtures', () => {
    expect(ran).toEqual(FIXTURES.map((f) => f.name));
  });
});

describe.skipIf(!haveCli || !slopeWasmBuilt)('el WASM de la web da lo mismo que el CLI en el desembalse', () => {
  describe.each(FIXTURES)('$name', (f) => {
    it('mismos campos de rapid_drawdown y la misma tarjeta', async () => {
      const { text: saved } = viaWebCodec(modelOf(f));
      const cli = runCli(saved);
      const wasm = await analyzeWithWasm(saved);
      expect(wasm.results.map((r) => r.method)).toEqual(cli.results.map((r) => r.method));
      cli.results.forEach((c, i) => {
        const w = wasm.results[i]!;
        const a = c.rapid_drawdown!;
        const b = w.rapid_drawdown!;
        expect(b, 'el WASM informa rapid_drawdown').toBeDefined();
        expect(b.method).toBe(a.method);
        expect(b.stages.map((s) => [s.stage, s.status, s.iterations])).toEqual(a.stages.map((s) => [s.stage, s.status, s.iterations]));
        for (const k of ['drained_slices', 'kc_clamped', 'kc_fallback', 'u_clipped', 'governing_stage', 'soil_weight_before_line'] as const) expect(b[k], k).toEqual(a[k]);
        if (a.fos_final === null) expect(b.fos_final).toBeNull();
        else expect(Math.abs((b.fos_final as number) - a.fos_final)).toBeLessThanOrEqual(1e-9 * Math.abs(a.fos_final));
        expectCardMatches(w);
      });
    });
  });
});
