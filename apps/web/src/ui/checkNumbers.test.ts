// M1 W3 (B-04, RM1-B-04): precisión adaptativa en la tabla de comprobación. RocPlane R0: publicado 0,8184254, error 1,36·10⁻⁶ % y
// tolerancia 0,0001 %. Los valores que hoy se ven distintos de cero se ven igual que antes.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { VerificationCheck } from '../engine/types';
import { CheckTable, type CheckRow } from './CheckTable';
import { formatCheckPercent, formatPublished } from './checkNumbers';

describe('B-04: cifras de la tabla de comprobación', () => {
  it('RocPlane R0: el publicado con todos sus decimales, el error en notación y la tolerancia sin ceros de más', () => {
    expect(formatPublished(0.8184254)).toBe('0,8184254');
    expect(formatCheckPercent(1.36e-8 * 100)).toBe('1,36·10⁻⁶');
    expect(formatCheckPercent(1e-6 * 100)).toBe('0,0001'); // 1e-6·100 = 0,00009999999999999999 en coma flotante
  });

  it('un valor no nulo nunca se muestra como 0', () => {
    for (const v of [0.004, 0.0004, 0.00004, 1e-9, -0.004, 3.2e-7]) {
      expect(formatCheckPercent(v), String(v)).not.toBe('0');
      expect(formatCheckPercent(v), String(v)).not.toMatch(/^-?0(,0+)?$/);
    }
    expect(formatCheckPercent(0)).toBe('0');
  });

  it('los valores que hoy se ven distintos de cero conservan su salida (dos decimales, como formatNumber(x, 2))', () => {
    const es = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });
    for (const v of [0.01, 0.0123, 0.5, 1, 2, 2.5, 12.345, 0.0051, 0.999, 100]) {
      expect(formatCheckPercent(v), String(v)).toBe(es.format(v));
    }
    expect(formatCheckPercent(2)).toBe('2'); // la tolerancia del 2 %
    expect(formatCheckPercent(0.01)).toBe('0,01');
  });

  it('valores pequeños con dos cifras significativas (0,0001 a 0,005)', () => {
    expect(formatCheckPercent(0.0042)).toBe('0,0042');
    expect(formatCheckPercent(0.00012)).toBe('0,00012');
  });

  it('los nulos y los no finitos son «—»; el publicado sin decimales se queda en su forma corta', () => {
    expect(formatCheckPercent(null)).toBe('—');
    expect(formatCheckPercent(Number.NaN)).toBe('—');
    expect(formatPublished(null)).toBe('—');
    expect(formatPublished(1)).toBe('1');
  });
});

describe('B-04: la tabla muestra el publicado, el error y la tolerancia de RocPlane R0', () => {
  const check: VerificationCheck = {
    method: 'spencer',
    kind: 'fixed',
    published: 0.8184254,
    published_by: 'RocPlane Verification Manual §1.1, sin grieta (Hoek)',
    tolerance: 1e-6,
  } as VerificationCheck;
  const row: CheckRow = { check, fos: 0.81842541, errorRel: 1.36e-8, ok: true };
  const html = renderToStaticMarkup(createElement(CheckTable, { rows: [row] }));

  it('muestra 0,8184254, 1,36·10⁻⁶ y 0,0001 en sus celdas', () => {
    expect(html).toContain('0,8184254');
    expect(html).toContain('1,36·10⁻⁶');
    expect(html).toContain('<td class="num">0,0001</td>');
    expect(html).toContain('>Cumple<');
  });
});
