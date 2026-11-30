// Textos de la página que dependen del documento (MB-E16 puntos 11 y 12): los rótulos de Broms según
// `pile.embedment.active_pressure`, y el signo de k_v en la tabla sísmica. Sin WASM: informes sintéticos.

import { describe, expect, it } from 'vitest';
import { getAt, type Doc } from './form';
import { pileRows, SWEEP_VISIBLE, visibleSweepRows } from './results';
import { seismicStaticRows } from './results02';
import type { WallReport, WallSeismicTable } from './types';

const design = {
  pile_moment: 137,
  pile_reaction: 80,
  section_modulus_required: 600,
  profile: 'W16x26',
  profile_section_modulus: 629,
  profile_diagonal: 422.5,
  embedment_min: 1.39,
  embedment_min_without_active: 1.39,
  embedment_adopted: 1.5,
  embedment_fs: 1.75,
};
const report = { design } as unknown as WallReport;

const labelsOf = (rows: { symbol: string; label: string }[]) => rows.map((r) => r.label);

describe('rótulos de Broms en la tabla de pilas (MB-E16 punto 11)', () => {
  it('con active_pressure true: «con empuje activo (MB-19)» y «sin empuje activo (MB-20, referencia)»', () => {
    const labels = labelsOf(pileRows(report, true));
    expect(labels.some((l) => l.includes('con empuje activo (MB-19)'))).toBe(true);
    expect(labels.some((l) => l.includes('sin empuje activo (MB-20, referencia)'))).toBe(true);
    expect(labels.some((l) => l.includes('Broms sin empuje activo'))).toBe(false);
  });

  it('con active_pressure false: una sola fila «Empotramiento mínimo (Broms sin empuje activo, MB-20)» y ninguna «con empuje activo»', () => {
    const rows = pileRows(report, false);
    const labels = labelsOf(rows);
    expect(labels).toContain('Empotramiento mínimo (Broms sin empuje activo, MB-20)');
    expect(labels.some((l) => l.includes('con empuje activo'))).toBe(false);
    expect(labels.some((l) => l.includes('sin empuje activo (MB-20, referencia)'))).toBe(false);
    expect(rows.filter((r) => r.symbol.startsWith('D_mín'))).toHaveLength(1);
  });

  it('el valor de la fila sin empuje activo es el del informe (MB-20)', () => {
    const row = pileRows(report, false).find((r) => r.label.includes('Broms sin empuje activo'));
    expect(row?.value).toBe('1,390');
  });

  it('sin el campo, el documento tiene empuje activo (por omisión, D5): la página lo lee con !== false', () => {
    const doc: Doc = { pile: { embedment: { method: 'broms', factor_of_safety: 1.5, length_step: 0.5 } } };
    expect(getAt(doc, 'pile.embedment.active_pressure') !== false).toBe(true);
    const off: Doc = { pile: { embedment: { method: 'broms', active_pressure: false } } };
    expect(getAt(off, 'pile.embedment.active_pressure') !== false).toBe(false);
  });
});

describe('signo de k_v en la tabla sísmica (MB-E16 punto 12)', () => {
  it('la fila de k_v dice que es positivo hacia arriba y que reduce el peso efectivo', () => {
    const table: WallSeismicTable = { height: 4, delta: 15, kv: 0.075, static_thrust: 50, kh_limit: 0.4, rows: [], methods: [] };
    const kv = seismicStaticRows(table).find((r) => r.symbol === 'k_v');
    expect(kv?.label).toBe('Coeficiente vertical, positivo hacia arriba (reduce el peso efectivo)');
    expect(kv?.value).toBe('0,075');
  });
});

describe('tabla de alternativas con muchas filas (punto 15 de MB-E16)', () => {
  const rows = Array.from({ length: 450 }, (_, i) => i);

  it('se muestran las 200 primeras del orden elegido', () => {
    expect(SWEEP_VISIBLE).toBe(200);
    const shown = visibleSweepRows(rows, false);
    expect(shown).toHaveLength(200);
    expect(shown[0]).toBe(0);
    expect(shown[199]).toBe(199);
  });

  it('con «Mostrar las N», se muestran todas, y el orden no cambia', () => {
    const all = visibleSweepRows(rows, true);
    expect(all).toHaveLength(450);
    expect(all).toEqual(rows);
    expect(all).not.toBe(rows);
  });

  it('con 200 o menos filas, todas se muestran sin botón', () => {
    expect(visibleSweepRows(rows.slice(0, 45), false)).toHaveLength(45);
  });
});
