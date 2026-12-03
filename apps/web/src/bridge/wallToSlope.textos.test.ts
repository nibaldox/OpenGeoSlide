// MB-E33.6 (R-W-04, R-C-02, R-C-03): los textos del puente. Ningún texto del puente dice «conservador» ni «lado seguro» sobre las pilas del berlinés
// (la fila «Pilas del berlinés bajo el fondo», la fila «Pilas y entablado» y la representación que va al bloque «Revisión del muro» y al PDF): todos
// toman el texto de MB-E32.12. La fila «Extensión del modelo» dice 3H y 2H cuando el tipo no amplía el dominio, y 3(H + D) y 2(H + D) solo en la tablestaca.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../wall/examples';
import type { AnalysisReport } from '../engine/types';
import { embeddedText, PILES_TEXT, reviewSection, reviewText, type WallReviewResult } from './wallReview';
import { PILES_NOTE, wallToSlope, type WallToSlopeResult } from './wallToSlope';

const example = (file: string): Record<string, any> => JSON.parse(WALL_EXAMPLES.find((e) => e.file === file)!.text);
const fixture = (name: string): Record<string, any> => JSON.parse(readFileSync(new URL(`./fixtures/${name}.ogw.json`, import.meta.url), 'utf8'));
const FHWA_REPORT = {
  design: { embedment_adopted: 2.0, unbonded_length: [5.737210278641188, 4.5], bond_length: [9.0, 9.0], design_load: [436.09012570524084, 445.52724151906364], inclination: 15.0, spacing: 2.5 },
};
const S2_REPORT = {
  seismic: {
    kh_limit: 0.6407830910003054,
    rows: Array.from({ length: 15 }, (_, i) => ({ kh: Math.round(i * 5) / 100, status: i <= 12 ? 'ok' : 'no_solution' })),
  },
};
const row = (r: WallToSlopeResult, id: string) => r.rows.find((x) => x.id === id);
/** El berlinés de `bp_deep2` de la lente C: H = 5,5 m con D = 6,5 m (D/H = 1,18). */
const bpDeep2 = (): WallToSlopeResult => {
  const doc = example('fhwa_ejemplo_1');
  doc.wall.height = 5.5;
  return wallToSlope(doc, { design: { ...FHWA_REPORT.design, embedment_adopted: 6.5 } });
};

const FORBIDDEN = /conservador|lado seguro/i;

describe('el texto de las pilas del berlinés es el de MB-E32.12 en el bloque, el diálogo y el PDF (MB-E33.6, R-W-04, R-C-02)', () => {
  const cases: [string, WallToSlopeResult][] = [
    ['FHWA', wallToSlope(example('fhwa_ejemplo_1'), FHWA_REPORT)],
    ['bp_deep2', bpDeep2()],
  ];

  it('PILES_NOTE del diálogo, la nota de «Pilas y entablado» y la representación (bloque y PDF) toman el texto de MB-E32.12', () => {
    for (const [name, r] of cases) {
      const seed = r.seed!;
      expect(seed, name).not.toBeNull();
      for (const [where, text] of [
        ['fila piles', row(r, 'piles')!.note ?? ''],
        ['fila body', row(r, 'body')!.note ?? ''],
        ['representación', seed.origin.representation ?? ''],
      ] as const) {
        expect(text, `${name} ${where}`).toContain(PILES_TEXT);
        expect(text, `${name} ${where}`).not.toMatch(FORBIDDEN);
      }
    }
    expect(PILES_NOTE).toContain(PILES_TEXT);
    expect(PILES_TEXT).toBe('Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.');
  });

  it('ninguna fila de la tabla ni el texto del documento creado dicen «conservador» o «lado seguro» de las pilas (el de k_h del sismo es otra cosa)', () => {
    for (const [name, r] of cases) {
      for (const x of r.rows.filter((y) => y.id !== 'kh')) expect(`${x.datum} ${x.wall} ${x.slope} ${x.note ?? ''}`, `${name} ${x.id}`).not.toMatch(FORBIDDEN);
      expect(r.seed!.model.meta.notes ?? '', name).not.toMatch(FORBIDDEN);
    }
  });

  it('en el bloque, el Informe y el PDF el texto de las pilas va una sola vez cuando la crítica corta el tramo empotrado', () => {
    const origin = cases[0]![1].seed!.origin;
    const review: WallReviewResult = { status: 'embedded', originState: 'current', crossing: [], depth: 0.24, embedded: { depth: 0.24, tip: 2 }, outsideMass: false, methods: ['bishop'] };
    const report = { engine: 't', results: [] } as AnalysisReport;
    const text = reviewText(review, origin, report, 'x');
    expect(text.status).toBe(embeddedText({ depth: 0.24, tip: 2 }));
    const all = reviewSection(review, text).paragraphs;
    expect(all.filter((p) => p.includes('no se modelan (no se cuenta su resistencia)'))).toHaveLength(1);
    expect(text.details[0]).toContain('Representación: franja rígida solo desde la coronación hasta el fondo; la superficie puede pasar entre las pilas.');
    expect(all.join(' ')).not.toMatch(FORBIDDEN);
    // Con la crítica bajo el pie (sin tramo empotrado), la representación sí lleva el texto.
    const under: WallReviewResult = { ...review, status: 'under', embedded: null };
    expect(reviewText(under, origin, report, 'x').details.join(' ')).toContain(PILES_TEXT);
  });

  it('la tablestaca y el voladizo no hablan de pilas bajo el fondo', () => {
    const sheet = wallToSlope(fixture('rmc_m8_sheet_d1_5'), { sheet_pile: { embedment_adopted: 9.309 } });
    expect(row(sheet, 'piles')).toBeUndefined();
    expect(sheet.seed!.origin.representation).not.toMatch(FORBIDDEN);
    expect(sheet.seed!.origin.representation).not.toContain('no se modelan');
  });
});

describe('la fila «Extensión del modelo» dice lo que el tipo hace (MB-E33.6, R-C-03)', () => {
  const extent = (r: WallToSlopeResult): string => row(r, 'extent')!.note ?? '';

  it('el berlinés (FHWA y bp_deep2) y el voladizo (S2) no amplían el dominio con D: 3H y 2H, sin (H + D)', () => {
    const s2 = wallToSlope(example('sintetico_s2_muro'), S2_REPORT);
    for (const [name, r] of [['FHWA', wallToSlope(example('fhwa_ejemplo_1'), FHWA_REPORT)], ['bp_deep2', bpDeep2()], ['S2', s2]] as const) {
      expect(extent(r), name).toContain('hasta el mayor de 3H');
      expect(extent(r), name).toContain('hasta el mayor de 2H y 10 m');
      expect(extent(r), name).not.toContain('(H + D)');
      expect(extent(r), name).not.toMatch(/\bD\b/); // ni «D es el empotramiento»: este tipo no lo usa en el dominio
    }
  });

  it('la tablestaca (m8_sheet_d1_5) sí: 3(H + D) y 2(H + D), y D es el empotramiento bajo el fondo', () => {
    const sheet = wallToSlope(fixture('rmc_m8_sheet_d1_5'), { sheet_pile: { embedment_adopted: 9.309 } });
    expect(extent(sheet)).toContain('hasta el mayor de 3(H + D)');
    expect(extent(sheet)).toContain('hasta el mayor de 2(H + D) y 10 m');
    expect(extent(sheet)).toContain('D es el empotramiento bajo el fondo');
  });

  it('las cotas de la fila son las del documento: berlinés −30,60 a 20,00 m; tablestaca −45,93 a 30,62 m', () => {
    const f = wallToSlope(example('fhwa_ejemplo_1'), FHWA_REPORT);
    expect(row(f, 'extent')!.slope).toContain('x de −30,60 a 20,00 m');
    const sheet = wallToSlope(fixture('rmc_m8_sheet_d1_5'), { sheet_pile: { embedment_adopted: 9.309 } });
    expect(row(sheet, 'extent')!.slope).toContain('x de −45,93 a 30,62 m');
  });
});
