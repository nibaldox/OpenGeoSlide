// CSV de dovelas con las entradas nuevas de F8.10 (`joint`, `barton_bandis`, `shear_normal`, `anisotropy`, `factor` de SHANSEP): las columnas `familia`,
// `fraccion_roca`, `sigma_n_<unidad>` y `factor` solo aparecen si el informe las trae. Informe armado a mano (`m1Fixtures`).
import { describe, expect, it } from 'vitest';
import { hoekBrownFixture, shansepFixture } from '../report/f3bFixtures';
import { m1Fixture } from '../report/m1Fixtures';
import { resultsToCsv, slicesToCsv } from './csv';

const LEGACY_PREFIX =
  'metodo,estado,dovela,x_izq_m,x_der_m,y_base_izq_m,y_base_der_m,y_sup_m,ancho_m,alfa_rad,long_base_m,peso_kn_m,cohesion_kpa,tan_phi,presion_poros_kpa,material,unidades';

/** Filas de un CSV simple (sin comillas: las del informe armado no las necesitan) como objetos por cabecera. */
function parse(csv: string): { header: string[]; rows: Record<string, string>[] } {
  const [head, ...lines] = csv.split('\r\n');
  const header = head!.split(',');
  return { header, rows: lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [header[i]!, v]))) };
}

describe('CSV por dovela con las capacidades de M1', () => {
  const { model, report } = m1Fixture();
  const csv = slicesToCsv([report.results[0]!], { units: 'SI', materials: model.materials });
  const { header, rows } = parse(csv);

  it('agrega ley, normal_stress (por la dovela de Hoek-Brown) y las cuatro columnas nuevas, en ese orden', () => {
    expect(header.join(',')).toBe(`${LEGACY_PREFIX},ley,normal_stress_kpa,familia,fraccion_roca,sigma_n_kpa,factor`);
    expect(rows).toHaveLength(6);
  });

  it('cada dovela lleva la ley de su entrada; las de la junta, la familia (desde 1) y la fracción de roca', () => {
    expect(rows.map((r) => r.ley)).toEqual(['barton_bandis', 'shear_normal', 'joint', 'joint', 'anisotropy', 'hoek_brown']);
    expect(rows[2]).toMatchObject({ dovela: '3', familia: '1', fraccion_roca: '0.25', sigma_n_kpa: '55.1', factor: '' });
    // La familia 2 de índice 2 (la tercera) con t = 0 y sin lazo: sin σ′n.
    expect(rows[3]).toMatchObject({ dovela: '4', familia: '3', fraccion_roca: '0', sigma_n_kpa: '', factor: '' });
  });

  it('σ′n sale de toda ley que lo informe (Barton-Bandis, curva, junta con lazo y Hoek-Brown); la moduladora trae su factor', () => {
    expect(rows.map((r) => r.sigma_n_kpa)).toEqual(['31.2', '88.4', '55.1', '', '', '12.4']);
    expect(rows[4]).toMatchObject({ ley: 'anisotropy', factor: '0.6', familia: '', fraccion_roca: '', sigma_n_kpa: '' });
    // Hoek-Brown conserva su columna de siempre.
    expect(rows[5]!.normal_stress_kpa).toBe('12.4');
    expect(rows[0]!.normal_stress_kpa).toBe('');
  });

  it('todas las filas tienen el mismo ancho que la cabecera', () => {
    for (const line of csv.split('\r\n')) expect(line.split(',')).toHaveLength(header.length);
  });

  it('en imperial, σ′n va en psf', () => {
    expect(slicesToCsv([report.results[0]!], { units: 'imperial', materials: model.materials }).split('\r\n')[0]).toContain(',sigma_n_psf,factor');
  });

  it('con dos métodos, ambos aportan sus filas con las mismas columnas', () => {
    const both = parse(slicesToCsv(report.results, { units: 'SI', materials: model.materials }));
    expect(both.rows).toHaveLength(12);
    expect(both.rows.filter((r) => r.metodo === 'spencer')).toHaveLength(6);
  });

  it('el factor de la moduladora en SHANSEP también activa las columnas', () => {
    const sh = shansepFixture();
    const r = sh.report.results[0]!;
    const withFactor = { ...r, strength: { slices: r.strength!.slices.map((s) => (s.law === 'shansep' ? { ...s, factor: 0.9 } : s)) } };
    const parsed = parse(slicesToCsv([withFactor], { units: 'SI', materials: sh.model.materials }));
    expect(parsed.header.slice(-6)).toEqual(['vertical_stress_kpa', 'ocr', 'familia', 'fraccion_roca', 'sigma_n_kpa', 'factor']);
    expect(parsed.rows.every((row) => row.factor === '0.9' && row.familia === '')).toBe(true);
  });
});

describe('CSV de resultados con el lazo no lineal', () => {
  it('con Barton-Bandis, curva o juntas la columna de pasadas se llama `pasadas_lazo`', () => {
    const header = resultsToCsv(m1Fixture().report.results, { units: 'SI' }).split('\r\n')[0]!;
    expect(header.endsWith(',pasadas_lazo')).toBe(true);
    expect(header).not.toContain('pasadas_hb');
  });

  it('con solo Hoek-Brown sigue `pasadas_hb`', () => {
    expect(resultsToCsv(hoekBrownFixture().report.results, { units: 'SI' }).split('\r\n')[0]!.endsWith(',pasadas_hb')).toBe(true);
  });
});

describe('CSV de un modelo sin campos v0.8: el de la v0.6.0', () => {
  it('Hoek-Brown: sin `familia`, `fraccion_roca`, `sigma_n` ni `factor`', () => {
    const { model, report } = hoekBrownFixture();
    const header = slicesToCsv([report.results[0]!], { units: 'SI', materials: model.materials }).split('\r\n')[0]!;
    expect(header).toBe(`${LEGACY_PREFIX},ley,normal_stress_kpa`);
  });

  it('SHANSEP sin moduladora: sin columnas de v0.8', () => {
    const { model, report } = shansepFixture();
    const header = slicesToCsv(report.results, { units: 'SI', materials: model.materials }).split('\r\n')[0]!;
    expect(header).toBe(`${LEGACY_PREFIX},ley,vertical_stress_kpa,ocr`);
  });

  it('informe sin `strength`: ni siquiera `ley`', () => {
    const { model, report } = m1Fixture();
    const plain = report.results.map((r) => ({ ...r, strength: undefined }));
    const header = slicesToCsv(plain, { units: 'SI', materials: model.materials }).split('\r\n')[0]!;
    expect(header).toBe(LEGACY_PREFIX);
  });
});
