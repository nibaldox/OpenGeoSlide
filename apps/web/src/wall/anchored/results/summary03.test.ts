// T2 · HUD, chip, CSV y contenido del informe de la 0.3 (E9 E-5): «N filas · T máx = … kN/m · M diseño = … kN·m/m», con `basal` «FS fondo = 1,44 (mín. 1,5)»; la 0.3 no tiene un FS global
// y no se inventa uno; el chip es `warn` con una fila no factible, `basal.ok` falso o levantamiento, y nunca `ok` junto a un FS.

import { describe, expect, it } from 'vitest';
import type { AnchoredReport } from '../types03';
import { BASAL_CASES_03, CASES_03, caseNamed } from './fixtures.testutil';
import { CONTENTS_03 } from './results03';
import { contents03, csv03, hud03, status03 } from './summary03';

const withRows = (r: AnchoredReport, n: number): AnchoredReport => ({ ...r, rows: r.rows.slice(0, n) });

describe('HUD', () => {
  it('«N filas · T máx = … kN/m · M diseño = … kN·m/m», con la carga tributaria mayor y el momento de diseño del informe', () => {
    const r = caseNamed('fhwa_ejemplo_1').report;
    const hud = hud03(r)!;
    expect(hud.title).toBe('Muro continuo anclado');
    expect(hud.compact).toBe('2 filas · T máx = 172,1 kN/m · M diseño = 75,7 kN·m/m');
    expect(hud.compactParts.map((p) => p.text)).toEqual(['2 filas', 'T máx = 172,1 kN/m', 'M diseño = 75,7 kN·m/m']);
    expect(hud.compactParts.every((p) => !p.optional)).toBe(true);
    expect(Math.max(...r.loads.tributary.anchors)).toBeCloseTo(172.1385, 3);
  });
  it('con basal agrega «FS fondo = 1,44 (mín. 1,5)»', () => {
    const hud = hud03(caseNamed('tres_filas_napa_basal').report)!;
    expect(hud.compact).toBe('3 filas · T máx = 157,8 kN/m · M diseño = 41,2 kN·m/m · FS fondo = 1,44 (mín. 1,5)');
    const terz = hud03(BASAL_CASES_03[0]!.report)!;
    expect(terz.compact).toMatch(/ · FS fondo = 2,78 \(mín\. 2,5\)$/);
  });
  it('una fila es «1 fila»', () => {
    expect(hud03(withRows(caseNamed('fhwa_ejemplo_1').report, 1))!.compactParts[0]!.text).toBe('1 fila');
  });
  it('sin levantamiento neto en el fondo (terzaghi, fs nulo) no hay FS y lo dice', () => {
    const r = BASAL_CASES_03[0]!.report;
    const hud = hud03({ ...r, basal: { ...r.basal!, fs: null, ok: true } })!;
    expect(hud.compact).toMatch(/ · FS fondo: sin levantamiento neto \(mín\. 2,5\)$/);
  });
  it('no hay FS global: sin basal el HUD no dice FS, y ninguna línea se llama «FS mín.» ni «FS global»', () => {
    for (const c of CASES_03) {
      const hud = hud03(c.report)!;
      const text = `${hud.compact} ${hud.lines.map((l) => `${l.label} ${l.value} ${l.detail ?? ''}`).join(' ')} ${hud.verdict ?? ''} ${hud.notes.join(' ')}`;
      expect(text, c.name).not.toMatch(/FS m[ií]n|FS global|factor de seguridad global/i);
      if (!c.report.basal) expect(text, c.name).not.toMatch(/\bFS\b/);
    }
  });
  it('las líneas del cuerpo: filas, T máx con su fila, M diseño y, con basal, el FS con su mínimo y su método', () => {
    const hud = hud03(caseNamed('tres_filas_napa_basal').report)!;
    const by = Object.fromEntries(hud.lines.map((l) => [l.label, l]));
    expect(by['Filas']).toMatchObject({ value: '3', detail: '3 factibles' });
    expect(by['T máx']).toMatchObject({ value: '157,8 kN/m', detail: 'fila 3, carga tributaria de diseño' });
    expect(by['M diseño']).toMatchObject({ value: '41,2 kN·m/m' });
    expect(by['FS fondo']).toMatchObject({ value: '1,44', detail: 'mín. 1,5 · Das y Chang' });
  });
  it('el veredicto cuenta filas, sin hablar de FS; los avisos son los del motor', () => {
    expect(hud03(caseNamed('fila_no_factible').report)!.verdict).toBe('2 filas no factibles');
    expect(hud03(caseNamed('fhwa_ejemplo_1').report)!.verdict).toBe('Todas las filas son factibles.');
    expect(hud03(caseNamed('fila_no_factible').report)!.warnings).toBe(caseNamed('fila_no_factible').report.warnings.length);
  });
  it('las notas avisan del levantamiento y del fondo bajo el mínimo (como aviso, no como error)', () => {
    expect(hud03(caseNamed('levantamiento').report)!.notes.join(' ')).toContain('levantamiento');
    expect(hud03(caseNamed('tres_filas_napa_basal').report)!.notes.join(' ')).toContain('bajo el mínimo');
    expect(hud03(caseNamed('fhwa_ejemplo_1').report)!.notes).toEqual([]);
  });
  it('un informe sin filas no da HUD', () => {
    expect(hud03({ ...caseNamed('fhwa_ejemplo_1').report, rows: [] })).toBeNull();
  });
});

describe('chip', () => {
  const tone = (name: string) => status03(caseNamed(name).report);
  it('sin nada que avisar es «Calculado», con el tono neutro de un cálculo vigente', () => {
    expect(tone('fhwa_ejemplo_1')).toMatchObject({ text: 'Calculado', tone: 'neutral' });
    expect(tone('fhwa_ejemplo_1').title).toBe('Calculado: 2 filas factibles, sin levantamiento');
  });
  it('una fila no factible, el fondo bajo el mínimo o el levantamiento dan tono `warn` con su causa', () => {
    const noBasal = (r: AnchoredReport): AnchoredReport => ({ ...r, basal: undefined });
    expect(status03(noBasal(caseNamed('fila_no_factible').report))).toMatchObject({ text: 'Calculado · 2 filas no factibles', tone: 'warn' });
    expect(tone('tres_filas_napa_basal')).toMatchObject({ text: 'Calculado · FS de fondo bajo el mínimo', tone: 'warn' });
    expect(status03(noBasal(caseNamed('levantamiento').report))).toMatchObject({ text: 'Calculado · levantamiento en la viga', tone: 'warn' });
  });
  it('los fixtures con varias causas (fila no factible o levantamiento, y el fondo bajo el mínimo) dicen la primera y «y 1 más»', () => {
    expect(tone('fila_no_factible').text).toBe('Calculado · 2 filas no factibles y 1 más');
    expect(tone('levantamiento').text).toBe('Calculado · FS de fondo bajo el mínimo y 1 más');
  });
  it('con varias causas dice la primera y cuántas más; el `title` las dice todas', () => {
    const r = caseNamed('fila_no_factible').report;
    const s = status03({ ...r, wall: { ...r.wall, beam: { ...r.wall.beam, uplift: true } }, basal: undefined });
    expect(s.text).toBe('Calculado · 2 filas no factibles y 1 más');
    expect(s.title).toBe('Calculado: 2 filas no factibles; levantamiento en la viga');
    expect(s.tone).toBe('warn');
  });
  it('una fila no factible es «1 fila no factible»', () => {
    const r = caseNamed('fila_no_factible').report;
    expect(status03({ ...r, rows: [r.rows[0]!], basal: undefined }).text).toBe('Calculado · 1 fila no factible');
  });
  it('nunca `ok`, y el chip no trae un FS (ni con fondo)', () => {
    for (const c of [...CASES_03, ...BASAL_CASES_03]) {
      const s = status03(c.report);
      expect(['neutral', 'warn'], c.name).toContain(s.tone);
      expect(`${s.text} ${s.title}`, c.name).not.toMatch(/FS\s*=?\s*\d/);
    }
  });
});

describe('CSV y contenido', () => {
  it('«Cargas por anclaje (CSV)» y <slug>-cargas.csv, como en el stub', () => {
    expect(csv03.label).toBe('Cargas por anclaje (CSV)');
    expect(csv03.fileName({ meta: { id: 'Muro Anclado Nº 1' } })).toBe('muro-anclado-n-1-cargas.csv');
    expect(csv03.fileName({ meta: { id: 'mb3a-fhwa-ejemplo-1' } })).toBe('mb3a-fhwa-ejemplo-1-cargas.csv');
    expect(csv03.fileName({})).toBe('muro-cargas.csv');
    expect(csv03.fileName({ meta: 'x' })).toBe('muro-cargas.csv');
  });
  it('el contenido es el de los bloques de Resultados', () => {
    expect(contents03).toBe(CONTENTS_03);
    expect(contents03[0]).toBe('Presiones por estrato y resultantes');
  });
});
