import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatNumber, fsText, FS_DECIMALS, NO_VALUE } from '../format';
import { slidingText, CASE_LABEL } from '../results02';
import { loadRealWallModule, wallWasmBuilt } from '../realWasm';
import type { WallAnyReport, WallEarthThrustReport, WallReport, WallRetainingCase, WallRetainingReport, WallSheetPileReport } from '../types';
import { caseFor, governingFs, hudOf, lowestFs, NO_CRITERION_TEXT, reachable, retainingExtremes, SEISMIC_NOT_FS_TEXT } from './runModel';
import { realReport } from './testReports';

// Lógica de las vistas del muro (MB-P1U2): FS mínimos, caso que sigue la figura, datos del HUD por tipo y el alcance del
// enlace «Ir al campo». Los datos del HUD salen de informes reales del motor sobre los ejemplos publicados (sin el WASM se
// omiten); los FS mínimos y el caso de la figura, de casos sintéticos con la forma del contrato.

const CASE = (id: WallRetainingCase['id'], sliding: number | null, withoutPassive: number, overturning: number): WallRetainingCase => ({
  id,
  active_h: 37.5,
  active_v: 0,
  surcharge_h: 0,
  surcharge_v: 0,
  passive_h: 12,
  passive_v: 0,
  normal: 60,
  fs_sliding: sliding,
  fs_sliding_without_passive: withoutPassive,
  resisting_moment: 300,
  overturning_moment: 120,
  fs_overturning: overturning,
  wedge_angle: id === 'coulomb_wedge_without_adhesion' ? 30 : null,
});

const CASES: WallRetainingCase[] = [
  CASE('rankine', 1.38, 1.38, 2.584),
  CASE('coulomb_corresponding_states', 1.6, 1.2, 3.1),
  CASE('coulomb_wedge_without_adhesion', null, 0.7, 1.4),
];

describe('FS mínimos y caso de la figura', () => {
  it('el FS mínimo al deslizamiento ignora los casos sin contacto; el de volcamiento es el menor de todos', () => {
    const ex = retainingExtremes(CASES);
    expect(ex.sliding).toEqual({ value: 1.38, caseId: 'rankine' });
    expect(ex.overturning).toEqual({ value: 1.4, caseId: 'coulomb_wedge_without_adhesion' });
  });

  it('el FS mínimo del muro es el menor de los dos extremos, con su tipo', () => {
    expect(governingFs(retainingExtremes(CASES))).toEqual({ value: 1.38, caseId: 'rankine', kind: 'sliding' });
    expect(governingFs(retainingExtremes([CASE('rankine', null, 0.5, 2)]))).toEqual({ value: 2, caseId: 'rankine', kind: 'overturning' });
    expect(governingFs(retainingExtremes([CASE('rankine', null, 0.5, Number.NaN)]))).toBeNull();
  });

  it('MB-E31.10: el menor de todas las columnas «(mín.)» incluye el deslizamiento sin pasivo, con su caso y su columna', () => {
    expect(lowestFs(CASES)).toEqual({ value: 0.7, caseId: 'coulomb_wedge_without_adhesion', kind: 'sliding_without_passive' });
    // Con el pasivo igual al de sin pasivo (empate), gana el deslizamiento; el HUD y la figura siguen `governingFs`.
    expect(lowestFs([CASE('rankine', 1.38, 1.38, 2.584)])).toEqual({ value: 1.38, caseId: 'rankine', kind: 'sliding' });
    expect(lowestFs([CASE('rankine', 2.1, 1.629, 3)])).toEqual({ value: 1.629, caseId: 'rankine', kind: 'sliding_without_passive' });
    expect(lowestFs([CASE('rankine', null, Number.NaN, 2)])).toEqual({ value: 2, caseId: 'rankine', kind: 'overturning' });
    expect(lowestFs([CASE('rankine', null, Number.NaN, Number.NaN)])).toBeNull();
    expect(governingFs(retainingExtremes(CASES))).toEqual({ value: 1.38, caseId: 'rankine', kind: 'sliding' });
  });

  it('sin elección, la figura sigue el caso del FS mínimo; con elección, el elegido; una elección que no existe cuenta como sin elección', () => {
    const r = { stability: { default_case: 'rankine', cases: CASES } } as unknown as WallRetainingReport;
    // El mínimo global es el deslizamiento sin pasivo de la cuña (0,7): el caso del chip (MB-E33.7); antes seguía el deslizamiento con pasivo (Rankine).
    expect(caseFor(r, null)?.id).toBe('coulomb_wedge_without_adhesion');
    expect(caseFor(r, 'coulomb_corresponding_states')?.id).toBe('coulomb_corresponding_states');
    expect(caseFor(r, 'no_existe')?.id).toBe('coulomb_wedge_without_adhesion');
  });
});

describe.skipIf(!wallWasmBuilt)('HUD por tipo (informes reales del motor)', () => {
  it('voladizo sin elección (Craig 6.4): los FS mínimos con su caso, a tres decimales, y el veredicto es neutral', async () => {
    const report = (await realReport('craig_ejemplo_6_4')) as WallRetainingReport;
    const hud = hudOf(report, null);
    expect(hud?.title).toBe('Muro en voladizo');
    expect(hud?.lines[0]).toEqual({ label: 'FS al deslizamiento (mínimo)', value: '1,380', detail: 'Caso: Rankine' });
    expect(hud?.lines[1]?.value).toBe('2,584');
    expect(hud?.verdict).toBe(NO_CRITERION_TEXT);
    expect(hud?.warnings).toBe(report.warnings.length);
  });

  it('voladizo con un caso elegido (S2): las cifras de ese caso y su FS sin pasivo', async () => {
    const report = (await realReport('sintetico_s2_muro')) as WallRetainingReport;
    const row = report.stability.cases[report.stability.cases.length - 1];
    const hud = hudOf(report, row.id);
    expect(hud?.lines[0]).toEqual({
      label: 'FS al deslizamiento',
      value: slidingText(row.fs_sliding),
      detail: `Caso: ${CASE_LABEL[row.id]} · sin pasivo ${fsText(row.fs_sliding_without_passive)}`,
    });
    expect(hud?.lines[1]).toEqual({ label: 'FS al volcamiento', value: fsText(row.fs_overturning), detail: `Caso: ${CASE_LABEL[row.id]}` });
    expect(hud?.notes.length).toBe(report.seismic ? 1 : 0);
  });

  it('voladizo sin contacto en ningún caso: el FS dice «—» y el detalle explica por qué', async () => {
    const report = (await realReport('craig_ejemplo_6_4')) as WallRetainingReport;
    for (const c of report.stability.cases) c.fs_sliding = null;
    const hud = hudOf(report, null);
    // El mínimo del chip pasa a ser el sin pasivo (MB-E32.11): va primero, y la línea del deslizamiento con pasivo sigue diciendo por qué no hay valor.
    expect(hud?.lines.find((l) => l.label === 'FS al deslizamiento (mínimo)')).toEqual({ label: 'FS al deslizamiento (mínimo)', value: NO_VALUE, detail: 'sin contacto en la base en ningún caso' });
  });

  it('con sismo, el voladizo dice que el sismo da ΔP_AE y no un FS', async () => {
    const report = (await realReport('sintetico_s2_muro')) as WallRetainingReport;
    if (report.seismic) expect(hudOf(report, null)?.notes).toEqual([SEISMIC_NOT_FS_TEXT]);
  });

  it('berlinés (FHWA 1): factibilidad, separación, carga de diseño, pila y FS del empotramiento a tres decimales', async () => {
    const report = (await realReport('fhwa_ejemplo_1')) as WallReport;
    const hud = hudOf(report, null);
    expect(hud?.title).toBe('Muro berlinés');
    expect(hud?.lines[0]?.value).toBe(report.design.feasible ? 'Factible' : 'No factible');
    expect(hud?.lines[1]?.value).toBe(`s ${formatNumber(report.design.spacing, 2)} m · θ ${formatNumber(report.design.inclination, 1)}°`);
    expect(hud?.lines[3]?.detail).toContain(`FS ${fsText(report.design.embedment_fs)}`);
    expect(hud?.notes).toEqual(['Óptimo del barrido: s 2,80 m, θ 15,0°.']);
  });

  it('tablestaca (Das): ficha adoptada y momento máximo', async () => {
    const report = (await realReport('das_tablestaca')) as WallSheetPileReport;
    const hud = hudOf(report, null);
    expect(hud?.title).toBe('Tablestaca en voladizo');
    expect(hud?.lines[0]?.value).toBe('5,40 m');
    expect(hud?.lines[1]?.value).toBe('209,6 kN·m/m');
  });

  it('empuje sísmico (Kramer 11.1): ΔP_AE con el mayor k_h con solución, y el empuje estático', async () => {
    const report = (await realReport('kramer_ejemplo_11_1')) as WallEarthThrustReport;
    const hud = hudOf(report, null);
    expect(hud?.title).toBe('Empuje sísmico');
    expect(hud?.lines[1]?.value).toBe('55,34 kN/m');
    expect(hud?.verdict).toBeNull();
    expect(hud?.notes[0]).toContain('no un factor de seguridad');
  });

  it('un informe de un tipo desconocido no tiene HUD', () => {
    expect(hudOf({ warnings: [] } as unknown as WallAnyReport, null)).toBeNull();
  });
});

describe('enlace «Ir al campo»', () => {
  it('solo ofrece el enlace si un paso del tipo contiene la ruta', () => {
    expect(reachable('cantilever_retaining', 'wall.stem.height')).toBe(true);
    expect(reachable('cantilever_retaining', 'no.existe.campo')).toBe(false);
    expect(reachable('cantilever_retaining', '')).toBe(false);
    expect(reachable(null, 'wall.stem.height')).toBe(false);
  });
});

describe('formato del FS', () => {
  it('tres decimales y coma; sin valor, «—»', () => {
    expect(FS_DECIMALS).toBe(3);
    expect(fsText(1.38)).toBe('1,380');
    expect(fsText(2.584123)).toBe('2,584');
    expect(fsText(null)).toBe(NO_VALUE);
  });
});

describe.skipIf(!wallWasmBuilt)('HUD compacto (MB-P1U2): una línea con los datos del informe real', () => {
  it('el voladizo del ejemplo Craig: FS mínimos, caso y avisos en una línea', async () => {
    const hud = hudOf(await realReport('craig_ejemplo_6_4'), null);
    expect(hud?.compact).toBe('FS desliz. 1,380 · volc. 2,584 · Rankine · 1 aviso');
  });

  it('el berlinés del ejemplo FHWA: factibilidad, separación, θ y anclajes', async () => {
    const hud = hudOf(await realReport('fhwa_ejemplo_1'), null);
    expect(hud?.compact).toBe('Factible · s 2,50 m · θ 15,0° · 40 pilas · 80 anclajes · 2 avisos');
  });
});

describe.skipIf(!wallWasmBuilt)('HUD compacto: partes con prioridad (MB-P1U2, 390 px)', () => {
  it('la tablestaca de Das: lo esencial no opcional; el aviso va como opcional', async () => {
    const hud = hudOf(await realReport('das_tablestaca'), null);
    const required = hud?.compactParts.filter((p) => !p.optional).map((p) => p.text);
    expect(required?.[0]).toMatch(/^ficha 5,40 m$/);
    expect(required?.[1]).toMatch(/^M_máx 209,6 kN·m\/m$/);
    expect(hud?.compactParts.find((p) => p.text.endsWith('aviso'))?.optional).toBe(true);
  });
});

// MB-E32.11 (R-3-12): el HUD del voladizo muestra el mismo mínimo que el chip (MB-E31.10), con su modo. Muros `chip_*` de la revisión RMC.
describe.skipIf(!wallWasmBuilt)('HUD del voladizo frente al chip: el mismo mínimo (MB-E32.11)', () => {
  const reportOf = async (name: string): Promise<WallRetainingReport> => {
    const wall = (await loadRealWallModule())!;
    const text = readFileSync(new URL(`../../bridge/fixtures/rmc_${name}.ogw.json`, import.meta.url), 'utf8');
    return JSON.parse(wall.wall_design_json(text)) as WallRetainingReport;
  };

  it('chip_A: el mínimo es el deslizamiento sin pasivo (1,293) y el HUD lo muestra con su modo y su caso, antes de los demás', async () => {
    const report = await reportOf('chip_A_no_passive_min');
    const low = lowestFs(report.stability.cases)!;
    expect(low).toMatchObject({ kind: 'sliding_without_passive', caseId: 'rankine' });
    const hud = hudOf(report, null)!;
    expect(hud.lines[0]).toEqual({ label: 'FS al deslizamiento sin pasivo (mínimo)', value: '1,293', detail: 'Caso: Rankine · es el FS mínimo del muro, el del chip' });
    // Las otras dos líneas siguen: con pasivo 2,491 y volcamiento 3,450.
    expect(hud.lines.slice(1).map((l) => [l.label, l.value])).toEqual([['FS al deslizamiento (mínimo)', '2,491'], ['FS al volcamiento (mínimo)', '3,450']]);
    expect(hud.compactParts[0]).toEqual({ text: 'FS mín. 1,293 sin pasivo', optional: false });
    expect(hud.compact).toContain('FS mín. 1,293 sin pasivo · FS desliz. 2,491 · volc. 3,450');
  });

  it('chip_C: el mínimo también es el deslizamiento sin pasivo (2,801), con 4,858 al deslizamiento y 4,798 al volcamiento', async () => {
    const hud = hudOf(await reportOf('chip_C_uplift_or_low_rho'), null)!;
    expect(hud.lines[0]).toMatchObject({ label: 'FS al deslizamiento sin pasivo (mínimo)', value: '2,801' });
    expect(hud.compactParts[0]!.text).toBe('FS mín. 2,801 sin pasivo');
  });

  it('chip_B (volcamiento) y chip_D (empate con el sin pasivo): el HUD ya muestra el mínimo del chip y no agrega nada', async () => {
    const b = hudOf(await reportOf('chip_B_overturning_min'), null)!;
    expect(b.lines.map((l) => l.label)).toEqual(['FS al deslizamiento (mínimo)', 'FS al volcamiento (mínimo)']);
    expect(b.lines[1]!.value).toBe('0,635');
    const d = hudOf(await reportOf('chip_D_zero_passive_tie'), null)!;
    expect(d.lines.map((l) => l.label)).toEqual(['FS al deslizamiento (mínimo)', 'FS al volcamiento (mínimo)']);
    expect(d.lines[0]!.value).toBe('1,492');
  });

  it('en los cuatro, la cifra del chip está en el HUD (en alguna línea y en la línea compacta)', async () => {
    for (const name of ['chip_A_no_passive_min', 'chip_B_overturning_min', 'chip_C_uplift_or_low_rho', 'chip_D_zero_passive_tie']) {
      const report = await reportOf(name);
      const chip = fsText(lowestFs(report.stability.cases)!.value);
      const hud = hudOf(report, null)!;
      expect(hud.lines.map((l) => l.value), name).toContain(chip);
      expect(hud.compact, name).toContain(chip);
    }
  });

  it('con un caso elegido el HUD sigue siendo el de ese caso (sin la línea del mínimo)', async () => {
    const report = await reportOf('chip_A_no_passive_min');
    const hud = hudOf(report, 'coulomb_corresponding_states')!;
    expect(hud.lines.map((l) => l.label)).toEqual(['FS al deslizamiento', 'FS al volcamiento']);
  });
});

// MB-E33.7 (R-C-05): cuando el mínimo del chip está en un caso distinto del que da el deslizamiento con pasivo (Rankine sin pasivo o volcamiento
// frente a Coulomb con pasivo), el rótulo de caso del HUD compacto y la figura por omisión son los del caso del mínimo global (`lowestFs`).
// Muros `nopass_rankine_vs_slide_coulomb` y `overt_rankine_vs_slide_coulomb` de la lente C de la revisión RMD.
describe.skipIf(!wallWasmBuilt)('HUD compacto y figura por omisión con el caso del mínimo del chip (MB-E33.7)', () => {
  const reportOf = async (name: string): Promise<WallRetainingReport> => {
    const wall = (await loadRealWallModule())!;
    const text = readFileSync(new URL(`./fixtures/rmd_${name}.ogw.json`, import.meta.url), 'utf8');
    return JSON.parse(wall.wall_design_json(text)) as WallRetainingReport;
  };

  it('nopass_rankine_vs_slide_coulomb: el chip es Rankine sin pasivo (1,361); el HUD compacto rotula Rankine y la figura dibuja Rankine, no Coulomb (1,395)', async () => {
    const report = await reportOf('nopass_rankine_vs_slide_coulomb');
    const low = lowestFs(report.stability.cases)!;
    expect(low).toMatchObject({ kind: 'sliding_without_passive', caseId: 'rankine' });
    expect(fsText(low.value)).toBe('1,361');
    // El deslizamiento con pasivo mínimo está en otro caso (la premisa de la lente C).
    expect(retainingExtremes(report.stability.cases).sliding).toMatchObject({ caseId: 'coulomb_corresponding_states' });
    const hud = hudOf(report, null)!;
    expect(hud.compactParts[0]).toEqual({ text: 'FS mín. 1,361 sin pasivo', optional: false });
    expect(hud.compactParts.map((p) => p.text)).toContain(CASE_LABEL.rankine);
    expect(hud.compact).not.toContain(CASE_LABEL.coulomb_corresponding_states);
    expect(caseFor(report, null)?.id).toBe('rankine');
  });

  it('overt_rankine_vs_slide_coulomb: el chip es el volcamiento de Rankine (0,947); el rótulo y la figura son los de Rankine', async () => {
    const report = await reportOf('overt_rankine_vs_slide_coulomb');
    const low = lowestFs(report.stability.cases)!;
    expect(low).toMatchObject({ kind: 'overturning', caseId: 'rankine' });
    expect(fsText(low.value)).toBe('0,947');
    expect(retainingExtremes(report.stability.cases).sliding).toMatchObject({ caseId: 'coulomb_corresponding_states' });
    const hud = hudOf(report, null)!;
    expect(hud.compact).toContain('volc. 0,947');
    expect(hud.compactParts.map((p) => p.text)).toContain(CASE_LABEL.rankine);
    expect(hud.compact).not.toContain(CASE_LABEL.coulomb_corresponding_states);
    expect(caseFor(report, null)?.id).toBe('rankine');
  });

  it('con un caso elegido en la tabla, el rótulo y la figura son los del elegido, como antes', async () => {
    const report = await reportOf('nopass_rankine_vs_slide_coulomb');
    expect(caseFor(report, 'coulomb_corresponding_states')?.id).toBe('coulomb_corresponding_states');
    expect(hudOf(report, 'coulomb_corresponding_states')!.compactParts.map((p) => p.text)).toContain(CASE_LABEL.coulomb_corresponding_states);
  });

  it('cuando el mínimo y el deslizamiento con pasivo están en el mismo caso, nada cambia (Craig 6.4: Rankine)', async () => {
    const report = (await realReport('craig_ejemplo_6_4')) as WallRetainingReport;
    expect(caseFor(report, null)?.id).toBe(lowestFs(report.stability.cases)!.caseId);
    expect(hudOf(report, null)!.compactParts.map((p) => p.text)).toContain(CASE_LABEL[lowestFs(report.stability.cases)!.caseId]);
  });
});

describe('caso por omisión y rótulo del HUD sin motor (MB-E33.7)', () => {
  it('con casos sintéticos: el caso del mínimo global manda sobre el del deslizamiento con pasivo; sin ningún FS numérico, el caso por omisión del informe', () => {
    // CASES: el mínimo global es el deslizamiento sin pasivo de la cuña (0,7); el deslizamiento con pasivo mínimo es Rankine (1,38).
    const r = { stability: { default_case: 'coulomb_corresponding_states', cases: CASES } } as unknown as WallRetainingReport;
    expect(lowestFs(CASES)).toMatchObject({ caseId: 'coulomb_wedge_without_adhesion', kind: 'sliding_without_passive' });
    expect(caseFor(r, null)?.id).toBe('coulomb_wedge_without_adhesion');
    const none = [CASE('rankine', null, Number.NaN, Number.NaN)];
    expect(caseFor({ stability: { default_case: 'rankine', cases: none } } as unknown as WallRetainingReport, null)?.id).toBe('rankine');
  });
});
