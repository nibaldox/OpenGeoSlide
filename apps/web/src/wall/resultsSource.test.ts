// MB3-E14 (C1-1, C2-H1) · la fuente de las hipótesis es texto del motor: se ve tal cual, sin `Sub` (que volvía subíndice todo `_xxx` y mutilaba `medium_dense`).
// El berlinés (`Results.tsx`) no trae el formateador de la 0.3 al núcleo de la ruta: pone en <code> los identificadores literales y deja los símbolos de una letra con su subíndice
// (con «texto plano» a secas, la barrida de «_» visibles de `muros.mjs` falla con P_ap, K_A y FS_b); los rótulos de la primera columna conservan sus subíndices.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import type { Doc } from './form';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import { cleanSource } from './report/content';
import { Results } from './Results';
import type { WallReport } from './types';

const SOURCE = 'dato del documento por estrato (ground.strata[].bond_ultimate_transfer); tabla 6, suelo "sand_and_gravel", densidad "medium_dense"';
const visible = (html: string): string => html.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
const UNICODE_SUBSCRIPT = /[\u2080-\u209c\u1d62-\u1d6a\u{1d49c}-\u{1d59f}]/u;

let doc: Doc;
let report: WallReport;
beforeAll(async () => {
  const mod = await loadRealWallModule();
  if (!mod) return;
  doc = JSON.parse(WALL_EXAMPLES[1].text) as Doc;
  report = JSON.parse(mod.wall_design_json(WALL_EXAMPLES[1].text)) as WallReport;
});

describe.skipIf(!wallWasmBuilt)('berlinés: «Hipótesis» con la fuente literal', () => {
  it('la fuente del motor no pasa por Sub; el rótulo de la primera columna conserva sus subíndices', () => {
    const first = report.assumptions[0]!;
    const patched: WallReport = { ...report, assumptions: [{ ...first, source: SOURCE }, ...report.assumptions.slice(1)] };
    const html = renderToStaticMarkup(createElement(Results, { report: patched, doc }));
    const cells = [...html.matchAll(/<td class="wall-source">([^]*?)<\/td>/g)].map((m) => m[1]!);
    expect(cells.length).toBe(report.assumptions.length);
    expect(cells[0]).not.toContain('<sub');
    expect(visible(cells[0]!)).toBe(SOURCE);
    expect(visible(cells[0]!)).not.toMatch(UNICODE_SUBSCRIPT);
    // la primera columna sigue con sus subíndices propios
    const labels = [...html.matchAll(/<tr><td>([^]*?)<\/td><td class="num">/g)].map((m) => m[1]!);
    expect(labels.some((l) => l.includes('<sub'))).toBe(true);
  });
});

describe.skipIf(!wallWasmBuilt)('berlinés: los símbolos de la fuente siguen con subíndice y ningún «_» queda a la vista fuera de <code>', () => {
  const MIXED = 'FHWA-IF-99-015 §5.2.4 (P_ap = 0,65·K_A·γ·H², FS_b y r·f_y); dato del documento (interface.base_adhesion), «sand_and_gravel»';
  const html = (): string => {
    const first = report.assumptions[0]!;
    const patched: WallReport = { ...report, assumptions: [{ ...first, source: MIXED }, ...report.assumptions.slice(1)] };
    return renderToStaticMarkup(createElement(Results, { report: patched, doc }));
  };
  const cell = (): string => /<td class="wall-source">([^]*?)<\/td>/.exec(html())![1]!;

  it('los símbolos (P_ap, K_A, FS_b, f_y) van con <sub>, como antes', () => {
    expect(cell()).toContain('P<sub>ap</sub> = 0,65·K<sub>A</sub>·γ·H²');
    expect(cell()).toContain('FS<sub>b</sub>');
    expect(cell()).toContain('f<sub>y</sub>');
  });

  it('los identificadores del motor (interface.base_adhesion, sand_and_gravel) van literales en <code>', () => {
    expect(cell()).toContain('<code>interface.base_adhesion</code>');
    expect(cell()).toContain('<code>sand_and_gravel</code>');
    expect(visible(cell())).toBe('FHWA-IF-99-015 §5.2.4 (Pap = 0,65·KA·γ·H², FSb y r·fy); dato del documento (interface.base_adhesion), «sand_and_gravel»');
    const outsideCode = cell().replace(/<code>[^]*?<\/code>/g, '').replace(/<[^>]*>/g, '');
    expect(outsideCode).not.toMatch(/\p{L}_\p{L}/u);
  });
});

describe('PDF: la fuente de las hipótesis', () => {
  it('cleanSource no mutila los identificadores con «_» que no son rutas de campo', () => {
    expect(cleanSource('tabla 6, suelo "sand_and_gravel", densidad "medium_dense"')).toBe('tabla 6, suelo "sand_and_gravel", densidad "medium_dense"');
  });
});
