import { describe, expect, it } from 'vitest';
import { wallWasmBuilt } from '../realWasm';
import type { WallAnyReport, WallRetainingReport } from '../types';
import { hudInStage, stageFor } from './stage';
import { fsText } from '../format';
import { caseRows } from '../results02';
import { wallRunStatus } from './status';
import type { WallRun } from './types';
import { realReport } from './testReports';

// Chip de estado y geometría del lienzo (MB-P1U2): el texto del chip con su FS (de informes reales del motor), el tono
// (nunca «ok» junto a un FS) y el hueco de la figura con el HUD superpuesto.

const ok = (report: WallAnyReport): WallRun => ({ kind: 'ok', revision: 1, report, text: '{}' });

describe('chip de estado (sin el motor)', () => {
  // MB-E22.5: el mismo vocabulario que el talud («Listo para calcular», «Resultados desactualizados»).
  it('sin resultado, «Listo para calcular»; calculando y con error no cambian', () => {
    expect(wallRunStatus({ kind: 'idle' }, true)).toMatchObject({ text: 'Listo para calcular', tone: 'neutral' });
    expect(wallRunStatus({ kind: 'running', revision: 1 }, true)).toMatchObject({ text: 'Calculando…', tone: 'accent' });
    expect(wallRunStatus({ kind: 'error', revision: 1, fatal: false, view: { kind: 'text', message: 'x' } }, true)).toMatchObject({
      text: 'Error de cálculo',
      tone: 'danger',
    });
  });

  it('un resultado de otra versión dice «Resultados desactualizados» y tono de aviso, sin mirar el informe', () => {
    expect(wallRunStatus(ok({} as WallAnyReport), false)).toMatchObject({ text: 'Resultados desactualizados', tone: 'warn' });
  });

  it('ningún texto del chip usa ya «Sin calcular» ni «Cambios sin calcular»', () => {
    const texts = [
      wallRunStatus({ kind: 'idle' }, true),
      wallRunStatus({ kind: 'running', revision: 1 }, true),
      wallRunStatus({ kind: 'error', revision: 1, fatal: false, view: { kind: 'text', message: 'x' } }, true),
      wallRunStatus(ok({} as WallAnyReport), false),
    ].map((s) => s.text);
    expect(texts.join('|')).not.toMatch(/Sin calcular|Cambios sin calcular/);
  });
});

describe('chip de estado con datos que faltan (MB-E23.2)', () => {
  it('sin resultado y con faltantes: «Faltan N datos» con tono de aviso; uno solo, «Falta 1 dato»', () => {
    expect(wallRunStatus({ kind: 'idle' }, true, ['Identificador', 'Título'])).toMatchObject({ text: 'Faltan 2 datos', tone: 'warn' });
    expect(wallRunStatus({ kind: 'idle' }, true, ['Identificador'])).toMatchObject({ text: 'Falta 1 dato', tone: 'warn' });
    expect(wallRunStatus({ kind: 'idle' }, true, [])).toMatchObject({ text: 'Listo para calcular', tone: 'neutral' });
  });

  it('el title lista los rótulos; con más de seis, los seis primeros y «y N más»', () => {
    const six = ['A', 'B', 'C', 'D', 'E', 'F'];
    expect(wallRunStatus({ kind: 'idle' }, true, six).title).toBe('Datos que faltan: A, B, C, D, E, F');
    expect(wallRunStatus({ kind: 'idle' }, true, [...six, 'G', 'H', 'I']).title).toBe('Datos que faltan: A, B, C, D, E, F y 3 más');
  });

  it('un resultado de otra versión manda aunque falten datos; calculando y con error no cambian', () => {
    expect(wallRunStatus(ok({} as WallAnyReport), false, ['Título'])).toMatchObject({ text: 'Resultados desactualizados', tone: 'warn' });
    expect(wallRunStatus({ kind: 'running', revision: 1 }, true, ['Título'])).toMatchObject({ text: 'Calculando…', tone: 'accent' });
    expect(wallRunStatus({ kind: 'error', revision: 1, fatal: false, view: { kind: 'text', message: 'x' } }, true, ['Título'])).toMatchObject({
      text: 'Error de cálculo',
      tone: 'danger',
    });
  });
});

describe.skipIf(!wallWasmBuilt)('chip de estado (informes reales del motor)', () => {
  it('voladizo vigente (Craig 6.4): «Calculado · FS mín. 1,380», tono neutral, y el título dice de dónde sale', async () => {
    const status = wallRunStatus(ok(await realReport('craig_ejemplo_6_4')), true);
    expect(status.text).toBe('Calculado · FS mín. 1,380 · deslizamiento');
    expect(status.tone).toBe('neutral');
    expect(status.title).toContain('1,380');
    expect(status.title).toContain('deslizamiento');
  });

  it('MB-E31.10: el voladizo con sismo (S2) dice el menor de las tres columnas «(mín.)», con cuál es', async () => {
    const report = (await realReport('sintetico_s2_muro')) as WallRetainingReport;
    const rows = caseRows(report.stability.cases, report.stability.default_case);
    const picks: [number, string][] = [];
    report.stability.cases.forEach((c, i) => {
      if (rows[i]!.minSliding) picks.push([c.fs_sliding!, 'deslizamiento']);
      if (rows[i]!.minSlidingWithout) picks.push([c.fs_sliding_without_passive, 'deslizamiento sin pasivo']);
      if (rows[i]!.minOverturning) picks.push([c.fs_overturning, 'volcamiento']);
    });
    expect(picks).toHaveLength(3);
    const [value, column] = picks.reduce((a, b) => (b[0] < a[0] ? b : a));
    expect(wallRunStatus(ok(report), true).text).toBe(`Calculado · FS mín. ${fsText(value)} · ${column}`);
    expect(wallRunStatus(ok(report), true).title).toContain('menor de las columnas «(mín.)»');
  });

  it('el FS mínimo es el menor de los dos: si no hay FS al deslizamiento, el del volcamiento (2,584 en Craig)', async () => {
    const report = (await realReport('craig_ejemplo_6_4')) as WallRetainingReport;
    for (const c of report.stability.cases) {
      c.fs_sliding = null;
      c.fs_sliding_without_passive = 99;
    }
    const status = wallRunStatus(ok(report), true);
    expect(status.text).toBe('Calculado · FS mín. 2,584 · volcamiento');
    expect(status.title).toContain('volcamiento');
  });

  it('berlinés (FHWA 1): factible o no factible, sin FS; tablestaca: «Calculado»', async () => {
    const berlin = await realReport('fhwa_ejemplo_1');
    expect(wallRunStatus(ok(berlin), true).text).toBe(`Calculado · ${(berlin as { design: { feasible: boolean } }).design.feasible ? 'factible' : 'no factible'}`);
    expect(wallRunStatus(ok(await realReport('das_tablestaca')), true).text).toBe('Calculado');
  });
});

describe('hueco de la figura con el HUD', () => {
  const card = { width: 1048, height: 600 };
  const hud = { left: 16, top: 16, right: 346, bottom: 260 };

  it('sin HUD (o sin caja válida), la figura ocupa toda la tarjeta', () => {
    expect(stageFor(card, null)).toEqual({ left: 0, top: 0, width: 1048, height: 600 });
    expect(stageFor(card, { left: 10, top: 10, right: 10, bottom: 20 })).toEqual({ left: 0, top: 0, width: 1048, height: 600 });
  });

  it('en una tarjeta ancha, el hueco va a la derecha del HUD, a toda la altura', () => {
    expect(stageFor(card, hud)).toEqual({ left: 358, top: 0, width: 690, height: 600 });
  });

  it('en una tarjeta estrecha, el hueco va debajo del HUD, a todo el ancho', () => {
    expect(stageFor({ width: 500, height: 800 }, hud)).toEqual({ left: 0, top: 272, width: 500, height: 528 });
  });

  it('si el HUD no deja sitio en ningún lado, la figura usa la tarjeta entera (y el HUD será un obstáculo)', () => {
    expect(stageFor({ width: 340, height: 270 }, hud)).toEqual({ left: 0, top: 0, width: 340, height: 270 });
  });

  it('el HUD en coordenadas del hueco, recortado; sin solape, ninguno', () => {
    const stage = stageFor(card, hud);
    expect(hudInStage(hud, stage)).toBeNull();
    expect(hudInStage(hud, { left: 0, top: 0, width: 1048, height: 600 })).toEqual({ x0: 16, y0: 16, x1: 346, y1: 260 });
    expect(hudInStage({ left: 300, top: 100, right: 500, bottom: 200 }, { left: 0, top: 0, width: 400, height: 150 })).toEqual({
      x0: 300,
      y0: 100,
      x1: 400,
      y1: 150,
    });
  });
});
