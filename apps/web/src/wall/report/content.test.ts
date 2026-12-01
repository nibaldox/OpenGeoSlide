// MB-P3P · contenido del informe PDF del muro (MB-E25.3): puro, sin jsPDF. Los cuatro tipos con el informe real del motor.
import { describe, expect, it } from 'vitest';
import { wallWasmBuilt } from '../realWasm';
import { buildWallReportContent, cleanSource, formatDateEs, plain, warningText, wallReportPdfName, WALL_DISCLAIMER, WALL_KIND_LABEL } from './content';
import { EXAMPLE_BY_KIND, exampleInput } from './pdfFixtures.testutil';
import type { WallBlock, WallReportContent } from './types';

const titles = (c: WallReportContent): string[] => c.sections.map((s) => s.title);
const COMMON_END = ['Avisos', 'Hipótesis', 'Referencias', 'Versión y advertencia'];

function allText(c: WallReportContent): string[] {
  const out: string[] = [c.title, ...c.cover.flat()];
  const walk = (b: WallBlock): void => {
    if (b.kind === 'kv') out.push(...b.rows.flat());
    else if (b.kind === 'table') out.push(...(b.title ? [b.title] : []), ...b.header, ...b.rows.flat());
    else if (b.kind === 'paragraph') out.push(b.text);
    else if (b.kind === 'bullets') out.push(b.title, ...b.items);
    else out.push(...b.figure.legend);
  };
  for (const s of c.sections) {
    out.push(s.title);
    s.blocks.forEach(walk);
  }
  return out;
}

describe('utilidades del contenido', () => {
  it('la advertencia es exactamente la del contrato MB-E25', () => {
    expect(WALL_DISCLAIMER).toBe(
      'Este informe resume un cálculo de diseño preliminar de un muro de contención hecho con ogs-wall. No reemplaza el criterio de un profesional responsable ni las verificaciones que este programa no hace: estabilidad global, capacidad de soporte, asentamientos y diseño estructural de los elementos. Revise los datos de entrada y los resultados antes de usarlos.',
    );
  });

  it('plain quita el guion bajo del texto del usuario y de los identificadores', () => {
    expect(plain('muro_pk12__norte')).toBe('muro pk12 norte');
    expect(plain('sin guion')).toBe('sin guion');
  });

  it('formatDateEs escribe la fecha en español; una fecha ilegible sale tal cual', () => {
    expect(formatDateEs('2026-11-30T12:00:00Z')).toBe('30 de noviembre de 2026');
    expect(formatDateEs('2026-01-05T12:00:00Z')).toBe('5 de enero de 2026');
    expect(formatDateEs('ayer')).toBe('ayer');
  });

  it('un aviso sale como en la aplicación: sin códigos del contrato y con mayúscula inicial', () => {
    expect(warningText('el barrido (MV-4a) no tiene solución')).toBe('El barrido no tiene solución');
  });

  it('warningText pone mayúscula a una palabra y deja los símbolos como están (MB-E26.3)', () => {
    expect(warningText('el muro no cumple')).toBe('El muro no cumple');
    expect(warningText('k_h = 0,550 supera el límite')).toBe('k_h = 0,550 supera el límite');
    expect(warningText('φ′ fuera de rango')).toBe('φ′ fuera de rango');
    expect(warningText('δ_b mayor que φ′')).toBe('δ_b mayor que φ′');
    expect(warningText('q = 10 kPa')).toBe('q = 10 kPa');
  });

  it('cleanSource quita las rutas de campo del documento y deja el resto de la fuente', () => {
    expect(cleanSource('dato del documento (interface.base_adhesion), kPa')).toBe('dato del documento, kPa');
    expect(cleanSource('dato del documento (ground.surcharge); sin el peso sobre el talón')).toBe('dato del documento; sin el peso sobre el talón');
    expect(cleanSource('dato del documento (stability.passive.reduction; 1 si se omite), MV-5')).toBe('dato del documento (1 si se omite), MV-5');
    expect(cleanSource('dato del documento (seismic); Mononobe-Okabe (Kramer, 1996)')).toBe('dato del documento; Mononobe-Okabe (Kramer, 1996)');
    expect(cleanSource('FHWA-IF-99-015 §5.2.4')).toBe('FHWA-IF-99-015 §5.2.4');
  });

  it('el nombre del archivo es <meta.id>-informe.pdf', () => {
    expect(wallReportPdfName({ meta: { id: 'Muro Berlinés 1' } })).toBe('muro-berlines-1-informe.pdf');
    expect(wallReportPdfName({})).toBe('muro-informe.pdf');
  });
});

describe.skipIf(!wallWasmBuilt)('contenido de los cuatro tipos (informe real del motor)', () => {
  it('voladizo (Craig 6.4): secciones del tipo, casos con FS a tres decimales y el cierre común', async () => {
    const c = buildWallReportContent(await exampleInput(EXAMPLE_BY_KIND.cantilever_retaining));
    expect(c.kind).toBe('cantilever_retaining');
    expect(c.kindLabel).toBe(WALL_KIND_LABEL.cantilever_retaining);
    expect(c.fileName).toBe('craig-6-4-informe.pdf');
    expect(titles(c)).toEqual(['Datos del modelo', 'Sección analizada', 'Geometría y pesos', 'Coeficientes de empuje y roce', 'Casos de equilibrio y FS', 'Fuerzas por caso', ...COMMON_END]);
    const cases = c.sections.find((s) => s.id === 'cases')?.blocks.find((b) => b.kind === 'table');
    expect(cases?.kind === 'table' && cases.rows[0]?.join('|')).toBe('Rankine (por omisión)|1,380 (mín.)|1,380 (mín.)|2,584 (mín.)');
  });

  it('voladizo con sismo (S2): tres casos, un mínimo por columna y la sección de sismo', async () => {
    const c = buildWallReportContent(await exampleInput('sintetico_s2_muro'));
    expect(titles(c)).toContain('Sismo: barrido de k_h');
    const table = c.sections.find((s) => s.id === 'cases')?.blocks.find((b) => b.kind === 'table');
    if (table?.kind !== 'table') throw new Error('sin tabla de casos');
    expect(table.rows).toHaveLength(3);
    for (let col = 1; col <= 3; col += 1) expect(table.rows.filter((r) => (r[col] as string).includes('(mín.)'))).toHaveLength(1);
    // Las columnas de FS llevan tres decimales siempre.
    for (const row of table.rows) for (const cell of row.slice(1)) expect(cell).toMatch(/^\d+,\d{3}( \(mín\.\))?$/);
  });

  it('berlinés (FHWA 1): secciones del tipo, las 10 mejores alternativas y la nota del total', async () => {
    const c = buildWallReportContent(await exampleInput(EXAMPLE_BY_KIND.soldier_pile_lagging));
    expect(titles(c)).toEqual(['Datos del modelo', 'Sección analizada', 'Presiones y cargas', 'Anclajes por fila', 'Pilas y empotramiento', 'Alternativas del barrido', ...COMMON_END]);
    const alt = c.sections.find((s) => s.id === 'alternatives');
    const note = alt?.blocks[0];
    expect(note?.kind === 'paragraph' && note.text).toContain('evaluó 45 alternativas y 25 son viables');
    expect(note?.kind === 'paragraph' && note.text).toContain('10 mejores');
    const best = alt?.blocks.find((b) => b.kind === 'table');
    if (best?.kind !== 'table') throw new Error('sin tabla de alternativas');
    expect(best.rows).toHaveLength(10);
    // La primera es el óptimo del motor: s = 2,80 m y θ = 15,0°; el objetivo no baja al avanzar.
    expect(best.rows[0]?.slice(0, 3)).toEqual(['1', '2,80', '15,0']);
    const objectives = best.rows.map((r) => Number((r[9] as string).replace(',', '.')));
    expect([...objectives].sort((a, b) => a - b)).toEqual(objectives);
  });

  it('tablestaca (Das) y empuje sísmico (Kramer): secciones del tipo', async () => {
    const das = buildWallReportContent(await exampleInput(EXAMPLE_BY_KIND.cantilever_sheet_pile));
    expect(titles(das)).toEqual(['Datos del modelo', 'Sección analizada', 'Presiones', 'Empotramiento y largo', 'Momento máximo y residuos', 'Presión neta', ...COMMON_END]);
    const kramer = buildWallReportContent(await exampleInput(EXAMPLE_BY_KIND.earth_thrust));
    expect(titles(kramer)).toEqual(['Datos del modelo', 'Barrido sísmico por k_h', ...COMMON_END]);
    expect(kramer.sections[1]?.blocks.some((b) => b.kind === 'figure')).toBe(true);
  });

  it('ningún texto lleva rutas de campo del documento ni identificadores del motor', async () => {
    for (const name of [...Object.values(EXAMPLE_BY_KIND), 'sintetico_s1', 'sintetico_s2_muro', 'sintetico_s3_tablestaca']) {
      const c = buildWallReportContent(await exampleInput(name));
      for (const text of allText(c)) {
        // Un «_» solo puede abrir un subíndice: `P_Ah`, `L_f,geom`; nunca queda un identificador como `base_contact_lost` o `ground.surcharge`.
        expect(text, `${name}: ${text}`).not.toMatch(/[a-z]{2,}_[a-z]{2,}/);
        expect(text, `${name}: ${text}`).not.toMatch(/\b(?:meta|wall|ground|interface|stability|seismic|design|anchors|pile|optimization)\.[a-z]/);
      }
    }
  });

  it('un número negativo lleva el signo menos tipográfico (U+2212), no el guion (MB-E26.5)', async () => {
    let negatives = 0;
    for (const name of [...Object.values(EXAMPLE_BY_KIND), 'sintetico_s1', 'sintetico_s2_muro', 'sintetico_s3_tablestaca']) {
      const c = buildWallReportContent(await exampleInput(name));
      for (const text of allText(c)) {
        expect(text, `${name}: ${text}`).not.toMatch(/(^|[\s([;=:])-\d/);
        negatives += (text.match(/(^|[\s([;=:])−\d/g) ?? []).length;
      }
    }
    // Hay negativos de verdad en los ejemplos (p. ej. ΔP_AE con k_h = 0 y k_v ≠ 0): la prueba no pasa en vacío.
    expect(negatives).toBeGreaterThan(0);
  });

  it('el documento de ejemplo lleva su fuente en «Referencias»; sin ella, lo dice', async () => {
    const withSource = buildWallReportContent(await exampleInput(EXAMPLE_BY_KIND.cantilever_retaining, 'Craig, R. F., Soil Mechanics, 7.ª ed., ejemplo 6.4 (a).'));
    const refs = withSource.sections.find((s) => s.id === 'references')?.blocks[0];
    expect(refs?.kind === 'bullets' && refs.items).toEqual(['Craig, R. F., Soil Mechanics, 7.ª ed., ejemplo 6.4 (a).']);
    const without = buildWallReportContent(await exampleInput(EXAMPLE_BY_KIND.cantilever_retaining));
    const none = without.sections.find((s) => s.id === 'references')?.blocks[0];
    expect(none?.kind === 'paragraph' && none.text).toContain('no es un ejemplo publicado');
  });

  it('los avisos son los del motor, con el texto de la aplicación', async () => {
    const input = await exampleInput('sintetico_s2_muro');
    const c = buildWallReportContent(input);
    const warnings = c.sections.find((s) => s.id === 'warnings')?.blocks[0];
    if (warnings?.kind !== 'bullets') throw new Error('sin lista de avisos');
    expect(warnings.items).toEqual(input.report.warnings.map((w) => warningText(w.message)));
    expect(warnings.items.length).toBeGreaterThan(1);
  });
});
