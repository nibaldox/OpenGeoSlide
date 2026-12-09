import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Tone } from '../../editor/app/shellModel';
import fhwaReport from '../anchored/fixtures/fhwa_ejemplo_1.report.json';
import { status03 } from '../anchored/results/summary03';
import type { AnchoredReport } from '../anchored/types03';
import type { WallAnyReport } from '../types';
import { wallRunStatus } from './status';
import type { WallRun, WallRunStatus } from './types';

// MB3-E16 E16-1 (C4-H1): el chip pinta cada tono que emite. El tono de error es `nok`, del vocabulario compartido con el talud
// (`Tone` de `editor/app/shellModel.ts`); antes era `danger`, que no tenía regla CSS y se veía igual que `neutral`.

const CSS = readFileSync(fileURLToPath(new URL('../../styles/components.css', import.meta.url)), 'utf8');
const hasRule = (tone: string): boolean => new RegExp(`\\.gs-chip\\[data-tone=['"]${tone}['"]\\]\\s*\\{`).test(CSS);

const report = fhwaReport as unknown as AnchoredReport;
const infeasible = { ...report, rows: [{ ...report.rows[0]!, feasible: false }, ...report.rows.slice(1)] } as AnchoredReport;
const err: WallRun = { kind: 'error', revision: 1, fatal: false, view: { kind: 'text', message: 'x' } };
const ok: WallRun = { kind: 'ok', revision: 1, report: report as unknown as WallAnyReport, text: '{}' };

/** Todo lo que `wallRunStatus` y `mod.status` pueden emitir: cada tipo de ejecución × vigente o no × faltantes × incidencias. */
function emitted(): WallRunStatus[] {
  const out: WallRunStatus[] = [];
  const runs: WallRun[] = [{ kind: 'idle' }, { kind: 'running', revision: 1 }, err, ok];
  for (const run of runs) {
    for (const current of [true, false]) {
      for (const missing of [[], ['Título']]) {
        for (const issues of [[], ['wall.height']]) out.push(wallRunStatus(run, current, missing, issues));
      }
    }
  }
  for (const r of [report, infeasible]) out.push(status03(r));
  return out;
}

describe('el chip de estado del muro (MB3-E16 E16-1)', () => {
  it('el tono del chip es el `Tone` del talud, sin duplicar la unión', () => {
    expectTypeOf<WallRunStatus['tone']>().toEqualTypeOf<Tone>();
  });

  it('«Error de cálculo» y «N incidencias» van con `nok`', () => {
    expect(wallRunStatus(err, true)).toMatchObject({ text: 'Error de cálculo', tone: 'nok' });
    expect(wallRunStatus({ kind: 'idle' }, true, [], ['a', 'b'])).toMatchObject({ text: '2 incidencias', tone: 'nok' });
    expect(wallRunStatus({ kind: 'idle' }, true, [], ['a'])).toMatchObject({ text: '1 incidencia', tone: 'nok' });
  });

  it('cada tono que se emite, salvo `neutral`, tiene su regla `.gs-chip[data-tone=…]` en components.css', () => {
    const tones = [...new Set(emitted().map((s) => s.tone))].sort();
    const sinRegla = tones.filter((t) => t !== 'neutral' && !hasRule(t));
    expect(sinRegla).toEqual([]);
    expect(tones).toEqual(['accent', 'neutral', 'nok', 'warn']);
  });

  it('el CSS no pinta `neutral` (es el estilo base) y la sonda de la regla distingue una regla que no existe', () => {
    expect(hasRule('neutral')).toBe(false);
    expect(hasRule('danger')).toBe(false);
    expect(hasRule('nok')).toBe(true);
  });
});
