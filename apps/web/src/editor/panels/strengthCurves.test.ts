// Curvas de resistencia que dibuja el panel (briefs/07_CONTRATOS_M1.md F8.2, F8.3, F8.4) y sus gráficos SVG con tabla de respaldo (F8.11).
// Las leyes se comparan con los valores de prueba del contrato (E18a §4): lo que el usuario ve es lo que el motor calcula.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Point } from '../../engine/types';
import { pairsToRows, unitLabels } from './forms';
import { AnisotropyChart, BartonBandisChart, CurveChart, formatChartNumber } from './StrengthChart';
import {
  BARTON_BANDIS_MAX_ANGLE,
  anisotropyChartData,
  bartonBandisAngle,
  bartonBandisChartData,
  bartonBandisChartStress,
  bartonBandisTau,
  curveChartData,
  curveTau,
  modifierFactor,
  niceTicks,
  numericPoints,
  sampleBartonBandis,
} from './strengthCurves';

const SI = unitLabels('SI');
const CURVE: Point[] = [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]];
const ANISOTROPY: Point[] = [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]];
const text = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

describe('Barton-Bandis (F8.2)', () => {
  it('reproduce los valores de prueba de Barton-Choubey del contrato (E18a §4): JRC 8, JCS 4000, φr 20', () => {
    const expected: Array<[number, number]> = [[30, 22.606219], [60, 41.377736], [90, 58.855187], [120, 75.518406], [150, 91.588242], [180, 107.19213]];
    for (const [sigma, tau] of expected) expect(Math.abs(bartonBandisTau(20, 8, 4000, sigma) - tau), `τ(${sigma})`).toBeLessThan(1e-5);
    expect(Math.abs(bartonBandisTau(20, 8, 4000, 754.81) - 364.79)).toBeLessThan(0.005);
  });

  it('sin resistencia a la tracción: τ = 0 con σ′n ≤ 0', () => {
    expect(bartonBandisTau(28, 8, 50000, 0)).toBe(0);
    expect(bartonBandisTau(28, 8, 50000, -10)).toBe(0);
  });

  it('con σ′n ≥ JCS el término de rugosidad se anula: τ = σ′n·tan φr', () => {
    expect(bartonBandisAngle(28, 8, 500, 500)).toBe(28);
    expect(bartonBandisAngle(28, 8, 500, 2000)).toBe(28);
    expect(bartonBandisTau(28, 8, 500, 2000)).toBeCloseTo(2000 * Math.tan((28 * Math.PI) / 180), 9);
  });

  it('el ángulo total tiene el tope de 70°', () => {
    expect(BARTON_BANDIS_MAX_ANGLE).toBe(70);
    expect(bartonBandisAngle(35, 20, 100000, 1)).toBe(70);
    expect(bartonBandisTau(35, 20, 100000, 1)).toBeCloseTo(Math.tan((70 * Math.PI) / 180), 9);
  });

  it('con JRC = 0 (estado «Residual») es una recta por el origen', () => {
    for (const sigma of [1, 50, 400]) expect(bartonBandisTau(26, 0, 40000, sigma)).toBeCloseTo(sigma * Math.tan((26 * Math.PI) / 180), 9);
  });

  it('el gráfico muestrea de 0 a JCS/20, con la residual de trazos', () => {
    expect(bartonBandisChartStress(50000)).toBe(2500);
    const data = bartonBandisChartData(28, 8, 50000);
    expect(data.xDomain).toEqual([0, 2500]);
    expect(data.solid[0]).toHaveLength(41);
    expect(data.solid[0]![0]).toEqual([0, 0]);
    expect(data.dashed[0]![1]![1]).toBeCloseTo(2500 * Math.tan((28 * Math.PI) / 180), 9);
    expect(data.markers).toEqual([]);
    // La de pico nunca queda por debajo de la residual.
    for (const [sigma, tau] of sampleBartonBandis(28, 8, 50000, 2500, 11)) expect(tau).toBeGreaterThanOrEqual(sigma * Math.tan((28 * Math.PI) / 180) - 1e-9);
  });
});

describe('curva τ–σ′n (F8.3)', () => {
  it('interpola linealmente entre puntos y pasa por ellos', () => {
    for (const [sigma, tau] of CURVE) expect(curveTau(CURVE, sigma)).toBeCloseTo(tau, 9);
    expect(curveTau(CURVE, 5.5)).toBeCloseTo(1.4 + ((5.5 - 1) / 9) * (8.8334 - 1.4), 9);
  });

  it('fuera de la tabla prolonga el primer o el último tramo', () => {
    expect(curveTau(CURVE, 2000)).toBeCloseTo(351.66 + (1000 * (351.66 - 55.735)) / 900, 9);
    const shifted: Point[] = [[10, 12], [100, 60]];
    expect(curveTau(shifted, 0)).toBeCloseTo(12 - (10 * 48) / 90, 9);
  });

  it('el valor se recorta a ≥ 0', () => {
    expect(curveTau([[10, 1], [20, 21]], 0)).toBe(0);
    expect(curveTau([[0, 10], [100, 0]], 300)).toBe(0);
  });

  it('los datos del gráfico: los tramos, los marcadores y las dos prolongaciones', () => {
    const data = curveChartData(CURVE);
    expect(data.solid).toEqual([CURVE]);
    expect(data.markers).toEqual(CURVE);
    expect(data.xDomain).toEqual([0, 1250]);
    expect(data.dashed).toHaveLength(1); // empieza en σ′n = 0: no hay prolongación a la izquierda
    expect(data.dashed[0]![1]![0]).toBe(1250);
    const shifted = curveChartData([[10, 12], [100, 60]]);
    expect(shifted.dashed).toHaveLength(2);
    expect(shifted.dashed[1]![0]![0]).toBe(0);
  });
});

describe('moduladora f(α) (F8.4)', () => {
  it('interpola entre filas y es constante fuera de los extremos', () => {
    expect(modifierFactor(ANISOTROPY, 10)).toBe(1);
    expect(modifierFactor(ANISOTROPY, 17.5)).toBeCloseTo(0.8, 12);
    expect(modifierFactor(ANISOTROPY, 30)).toBeCloseTo(0.6, 12);
    expect(modifierFactor(ANISOTROPY, 52.5)).toBeCloseTo(0.8, 12);
    const partial: Point[] = [[-30, 0.5], [30, 1.5]];
    expect(modifierFactor(partial, -80)).toBe(0.5);
    expect(modifierFactor(partial, 80)).toBe(1.5);
    expect(modifierFactor(partial, 0)).toBeCloseTo(1, 12);
  });

  it('el gráfico va de −90° a 90°, con el valor constante de trazos fuera de la tabla', () => {
    expect(anisotropyChartData(ANISOTROPY)).toMatchObject({ xDomain: [-90, 90], dashed: [], markers: ANISOTROPY });
    const partial = anisotropyChartData([[-30, 0.5], [30, 1.5]]);
    expect(partial.dashed).toEqual([
      [[-90, 0.5], [-30, 0.5]],
      [[30, 1.5], [90, 1.5]],
    ]);
  });
});

describe('utilidades del gráfico', () => {
  it('marcas redondas que cubren el intervalo', () => {
    expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(-90, 90, 5)).toEqual([-100, -50, 0, 50, 100]);
    expect(niceTicks(0, 0.6, 4)).toEqual([0, 0.2, 0.4, 0.6]);
    expect(niceTicks(0, 0, 4).length).toBeGreaterThan(1);
    expect(niceTicks(5, 5, 4).length).toBeGreaterThan(1);
    expect(niceTicks(Number.NaN, 1)).toEqual([0, 1]);
  });

  it('las filas de texto solo dan puntos si todas son números', () => {
    const parse = (s: string): number | null => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s));
    expect(numericPoints([{ x: '0', y: '1' }, { x: '2', y: '3' }], parse)).toEqual([[0, 1], [2, 3]]);
    expect(numericPoints([{ x: '0', y: '1' }, { x: '', y: '3' }], parse)).toBeNull();
  });

  it('los números del gráfico llevan coma decimal y 4 cifras significativas', () => {
    expect(formatChartNumber(351.66)).toBe('351,7');
    expect(formatChartNumber(0.6)).toBe('0,6');
    expect(formatChartNumber(50000)).toBe('50000');
  });
});

describe('gráficos SVG con tabla de respaldo (F8.11)', () => {
  const svgParts = (html: string) => ({
    svg: /<svg[^>]*>/.exec(html)?.[0] ?? '',
    title: /<title id="([^"]+)">([^<]*)<\/title>/.exec(html),
    desc: /<desc id="([^"]+)">([^<]*)<\/desc>/.exec(html),
  });

  it('la curva: imagen con nombre y descripción, sin depender del color, y la tabla con cada fila y las prolongaciones', () => {
    const html = renderToStaticMarkup(createElement(CurveChart, { rows: pairsToRows(CURVE), units: SI, scope: 'Material arcilla' }));
    const { svg, title, desc } = svgParts(html);
    expect(svg).toContain('role="img"');
    expect(svg).toContain(`aria-labelledby="${title![1]} ${desc![1]}"`);
    expect(title![2]).toBe('Material arcilla: gráfico de la curva τ–σ′n');
    expect(desc![2]).toContain('Curva τ–σ′n de 5 puntos');
    // Línea continua, línea de trazos y un marcador por punto: no depende del color.
    expect(html.match(/class="ep-chart-line"/g)).toHaveLength(1);
    expect(html.match(/class="ep-chart-ext"/g)).toHaveLength(1);
    expect(html.match(/class="ep-chart-dot"/g)).toHaveLength(5);
    expect(html).toContain('<figcaption>');
    expect(html).toContain('<summary>Ver los valores del gráfico en una tabla</summary>');
    expect(html).toContain('<caption class="visually-hidden">Material arcilla: valores del gráfico de la curva τ–σ′n</caption>');
    expect(html.match(/<th scope="col">/g)).toHaveLength(3);
    expect(html.match(/<tr>/g)).toHaveLength(1 + 5 + 1);
    // 351,66 + 250·(351,66 − 55,735)/900 = 433,86: el último tramo, un 25 % más allá.
    expect(text(html)).toContain('1250 433,9 prolongación del último tramo');
    expect(text(html)).toContain('σ′n (kPa)');
  });

  it('la curva incompleta o inválida no se dibuja: un aviso', () => {
    for (const rows of [[{ x: '0', y: '0' }, { x: '', y: '' }], [{ x: '0', y: '0' }, { x: '0', y: '5' }], [{ x: '0', y: '0' }]]) {
      const html = renderToStaticMarkup(createElement(CurveChart, { rows, units: SI, scope: 'Material a' }));
      expect(html).not.toContain('<svg');
      expect(text(html)).toBe('El gráfico de la curva τ–σ′n se dibuja cuando sus valores son válidos.');
    }
  });

  it('la moduladora: explica el signo de α en su descripción', () => {
    const html = renderToStaticMarkup(createElement(AnisotropyChart, { rows: pairsToRows(ANISOTROPY), scope: 'Material lutita' }));
    expect(svgParts(html).title![2]).toBe('Material lutita: gráfico del factor de anisotropía f(α)');
    expect(svgParts(html).desc![2]).toContain('con f entre 0,6 y 1');
    expect(svgParts(html).desc![2]).toContain('α es positiva donde la base baja en el sentido del deslizamiento (el escarpe) y negativa al pie');
    expect(html.match(/class="ep-chart-dot"/g)).toHaveLength(6);
    expect(renderToStaticMarkup(createElement(AnisotropyChart, { rows: [{ x: '-90', y: '1' }, { x: '95', y: '1' }], scope: 'x' }))).not.toContain('<svg');
  });

  it('Barton-Bandis: pico y residual, con seis filas en la tabla; fuera de rango, un aviso', () => {
    const html = renderToStaticMarkup(createElement(BartonBandisChart, { phiR: '28', jrc: '8', jcs: '50000', units: SI, scope: 'Material estrato' }));
    expect(svgParts(html).desc![2]).toContain('Línea continua: resistencia de pico');
    expect(svgParts(html).desc![2]).toContain('Línea de trazos: estado «Residual» (JRC = 0)');
    expect(html.match(/<tr>/g)).toHaveLength(7);
    expect(text(html)).toContain('τ de pico (kPa)');
    for (const bad of [{ phiR: '70', jrc: '8', jcs: '50000' }, { phiR: '28', jrc: '21', jcs: '50000' }, { phiR: '28', jrc: '8', jcs: '0' }, { phiR: '', jrc: '8', jcs: '50000' }]) {
      expect(renderToStaticMarkup(createElement(BartonBandisChart, { ...bad, units: SI, scope: 'x' }))).not.toContain('<svg');
    }
  });

  it('en imperial las unidades del gráfico son psf', () => {
    const html = renderToStaticMarkup(createElement(CurveChart, { rows: pairsToRows(CURVE), units: unitLabels('imperial'), scope: 'x' }));
    expect(text(html)).toContain('σ′n (psf)');
    expect(text(html)).not.toContain('kPa');
  });
});
