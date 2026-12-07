// AG WEB-informe (F10.8, F10.10): el CSV de dovelas con `pore_excess` y el CSV del desembalse rápido. Las columnas nuevas existen solo si el informe las trae:
// sin `pore_excess` ni `rapid_drawdown` los CSV son los de siempre, byte a byte.
import { describe, expect, it } from 'vitest';
import { agRapidInput, agWaterInput } from '../report/agFixtures';
import { sampleInput } from '../report/fixtures';
import { rapidDrawdownToCsv, resultsToCsv, slicesToCsv } from './csv';

const LEGACY_SLICES =
  'metodo,estado,dovela,x_izq_m,x_der_m,y_base_izq_m,y_base_der_m,y_sup_m,ancho_m,alfa_rad,long_base_m,peso_kn_m,cohesion_kpa,tan_phi,presion_poros_kpa,material,unidades';

function parse(csv: string): { header: string[]; rows: Record<string, string>[] } {
  const [head, ...lines] = csv.split('\r\n');
  const header = head!.split(',');
  return { header, rows: lines.filter((l) => l !== '').map((l) => Object.fromEntries(l.split(',').map((v, i) => [header[i]!, v]))) };
}

describe('CSV de dovelas: exceso_poros', () => {
  const input = agWaterInput();

  it('agrega la columna al final cuando alguna dovela trae pore_excess', () => {
    const { header, rows } = parse(slicesToCsv(input.results, { units: 'SI', materials: input.model.materials }));
    expect(header.join(',')).toBe(`${LEGACY_SLICES},exceso_poros_kpa`);
    // Las dovelas que el motor omite (pore_excess = 0) salen con 0, no vacías: la columna es de todo el CSV.
    expect(rows[0]!.exceso_poros_kpa).toBe('1.5');
    expect(rows[1]!.exceso_poros_kpa).toBe('3');
    expect(rows[2]!.exceso_poros_kpa).toBe('0');
    expect(rows[0]!.presion_poros_kpa).toBe('11.5');
  });

  it('en imperial la unidad de la cabecera es psf', () => {
    const header = slicesToCsv(input.results, { units: 'imperial' }).split('\r\n')[0]!.split(',');
    expect(header.slice(-2)).toEqual(['unidades', 'exceso_poros_psf']);
    expect(header).toContain('presion_poros_psf');
  });

  it('sin pore_excess el CSV es el de siempre: misma cabecera y filas del mismo ancho', () => {
    const csv = slicesToCsv(sampleInput().results, { units: 'SI' });
    const lines = csv.split('\r\n').filter((l) => l !== '');
    expect(lines[0]).toBe(LEGACY_SLICES);
    for (const l of lines) expect(l.split(',')).toHaveLength(17);
  });

  it('un método sin convergir no cuenta para decidir la columna (sus dovelas no se exportan)', () => {
    const failed = input.results.map((r) => ({ ...r, status: 'not_converged' as const }));
    expect(slicesToCsv(failed, { units: 'SI' }).split('\r\n')[0]).toBe(LEGACY_SLICES);
  });
});

describe('CSV de resultados con desembalse', () => {
  const input = agRapidInput();

  it('agrega el método del desembalse y la etapa que gobierna solo con rapid_drawdown', () => {
    const { header, rows } = parse(resultsToCsv(input.results, { units: 'SI' }));
    expect(header.slice(-2)).toEqual(['desembalse_metodo', 'desembalse_etapa_gobierna']);
    expect(rows.map((r) => [r.metodo, r.desembalse_metodo, r.desembalse_etapa_gobierna])).toEqual([
      ['bishop', 'duncan_3_stage', '3'],
      ['spencer', 'duncan_3_stage', ''],
    ]);
    expect(resultsToCsv(sampleInput().results, { units: 'SI' })).not.toContain('desembalse');
  });
});

describe('CSV del desembalse rápido: una fila por etapa de cada método', () => {
  const input = agRapidInput();
  const { header, rows } = parse(rapidDrawdownToCsv(input.results, { units: 'SI' }));

  it('cabecera con los valores del formato, como los demás CSV de resultados', () => {
    expect(header).toEqual([
      'metodo', 'metodo_desembalse', 'etapa', 'estado', 'fs', 'iteraciones', 'gobierna', 'fs_final', 'etapa_gobierna',
      'dovelas_drenadas', 'kc_acotado', 'kc_recurso', 'u_recortada', 'peso_linea_antes', 'unidades',
    ]);
  });

  it('las tres etapas de Bishop y las dos de Spencer (la 2 sin convergir y sin FS)', () => {
    expect(rows).toHaveLength(5);
    expect(rows.slice(0, 3).map((r) => [r.etapa, r.estado, r.fs, r.iteraciones, r.gobierna])).toEqual([
      ['1', 'converged', '1.9812', '5', 'no'],
      ['2', 'converged', '0.9123', '7', 'no'],
      ['3', 'converged', '1.0431', '6', 'si'],
    ]);
    expect(rows[0]).toMatchObject({ metodo: 'bishop', metodo_desembalse: 'duncan_3_stage', fs_final: '1.0431', etapa_gobierna: '3', dovelas_drenadas: '4', kc_acotado: '2', kc_recurso: '1', u_recortada: '0', peso_linea_antes: 'si', unidades: 'SI' });
    expect(rows[4]).toMatchObject({ metodo: 'spencer', etapa: '2', estado: 'not_converged', fs: '', iteraciones: '500', gobierna: 'no', fs_final: '', etapa_gobierna: '', peso_linea_antes: '' });
  });

  it('sin desembalse no hay filas: solo la cabecera', () => {
    expect(rapidDrawdownToCsv(sampleInput().results, { units: 'SI' }).trim().split('\r\n')).toHaveLength(1);
  });

  it('la columna unidades repite el sistema en cada fila (imperial)', () => {
    expect(parse(rapidDrawdownToCsv(input.results, { units: 'imperial' })).rows.every((r) => r.unidades === 'imperial')).toBe(true);
  });
});
