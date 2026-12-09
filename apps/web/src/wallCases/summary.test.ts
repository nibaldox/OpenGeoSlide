import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../wall/examples';
import { validateDocument } from '../wall/form02';
import { fieldId } from '../wall/formFields';
import { Sub as FormSub } from '../wall/labels';
import { wallSteps } from '../wall/state/steps';
import { WALL_KINDS, type WallKind } from '../wall/types';
import { WallForm } from '../wall/WallForm';
import { WallForm02 } from '../wall/WallForm02';
import type { Doc } from '../wall/form';
import { loadWallCases } from './catalog';
import { Sub } from './Sub';
import { SUMMARY_PATHS, summarizeDocument, summaryLabel } from './summary';

// anchored_wall: sus pasos, rótulos y formulario son del chunk diferido (`wall/anchored/`); el núcleo no los tiene (MB3-E-SEAM paso 2).
const CORE_KINDS = WALL_KINDS.filter((k) => k !== 'anchored_wall');

// MB-E30.2: el resumen de un caso usa los términos del formulario del muro («Altura del vástago h_v», no «Pantalla»). La
// prueba renderiza el formulario de cada tipo (como `wall/fieldLabels.test.ts`) y compara el rótulo de cada campo del resumen
// con el de la etiqueta del formulario, con los subíndices reales de cada lado.

const entries = loadWallCases();
const exampleOf = (kind: WallKind): Doc => JSON.parse((WALL_EXAMPLES.find((e) => (JSON.parse(e.text) as Doc).wall && ((JSON.parse(e.text) as Doc).wall as Doc).type === kind) as { text: string }).text) as Doc;

function renderStep(kind: WallKind, doc: Doc, step: string): string {
  const ctx = { doc, issues: validateDocument(doc), onSet: () => undefined };
  if (kind === 'soldier_pile_lagging') return renderToStaticMarkup(createElement(WallForm, { ctx, step }));
  return renderToStaticMarkup(createElement(WallForm02, { ctx, kind, step, onReplace: () => undefined }));
}

/** HTML de la etiqueta del campo en el formulario (sin su unidad), buscada en todos los pasos del tipo. */
function formLabelHtml(kind: WallKind, doc: Doc, path: string): string | null {
  for (const step of wallSteps(kind)) {
    const match = new RegExp(`<label[^>]*for="${fieldId(path)}"[^>]*>([\\s\\S]*?)</label>`).exec(renderStep(kind, doc, step.id));
    if (match) return (match[1] ?? '').replace(/<span[\s\S]*?<\/span>/g, '').trim();
  }
  return null;
}

describe('resumen de un caso de muro con los rótulos del formulario', () => {
  for (const kind of CORE_KINDS) {
    it(`${kind}: cada rótulo del resumen es el de la etiqueta del formulario`, () => {
      const doc = exampleOf(kind);
      for (const path of SUMMARY_PATHS[kind]) {
        const shown = formLabelHtml(kind, doc, path);
        expect(shown, `${kind} ${path}: el formulario no lo muestra`).not.toBeNull();
        expect(renderToStaticMarkup(createElement(Sub, { text: summaryLabel(kind, path) })), `${kind} ${path}`).toBe(shown);
        expect(renderToStaticMarkup(createElement(FormSub, { text: summaryLabel(kind, path) }))).toBe(shown);
      }
    });
  }

  it('cada línea del resumen empieza por un rótulo del formulario o por el título de su estrato', () => {
    for (const e of entries) {
      const { lines } = summarizeDocument(e.documentText as string);
      expect(lines.length).toBeGreaterThanOrEqual(5);
      const kind = (JSON.parse(e.documentText as string) as { wall: { type: WallKind } }).wall.type;
      const rotulos = SUMMARY_PATHS[kind].map((p) => summaryLabel(kind, p));
      for (const line of lines) expect(rotulos.some((r) => line.startsWith(r)) || /^(Estrato \d|Relleno)/.test(line), line).toBe(true);
    }
  });

  it('Craig dice «vástago», no «pantalla», y «concreto», como el formulario', () => {
    const craig = entries.find((e) => /craig/.test(e.wallCase.document));
    const texto = summarizeDocument(craig?.documentText as string).lines.join('\n');
    expect(texto).toContain('Altura del vástago h_v: 5 m');
    expect(texto).toContain('Espesor del vástago t: 0,3 m');
    expect(texto).toContain('Espesor de la losa e: 0,4 m');
    expect(texto).toContain('Puntera: 0,95 m');
    expect(texto).toContain('Talón: 1,75 m');
    expect(texto).toContain('Peso unitario del concreto γ_c: 23,5 kN/m³');
    expect(texto).not.toMatch(/pantalla|zapata|hormigón/i);
  });
});

describe('resumen de los documentos 0.3 (muro continuo anclado)', () => {
  const lines = (id: string): string[] => summarizeDocument(entries.find((e) => e.wallCase.id === id)?.documentText as string).lines;

  it('FHWA 0.3: altura, construcción, estrato, agua, sobrecarga, filas, inclinación y separación', () => {
    expect(lines('muro-e-fhwa-ej1-03')).toEqual([
      'Altura del muro H: 10 m',
      'Construcción: tablestaca',
      'Estrato 1 «arena»: γ = 18 kN/m³; φ′ = 33°; c′ = 0 kPa',
      'Agua: ninguna',
      'Sobrecarga q: 11 kPa (K_A)',
      'Filas de anclaje: 2,5 m; 6,25 m',
      'Inclinación θ: 15°',
      'Separación horizontal s: 2,5 m',
    ]);
  });

  it('Das 9.5: la napa y la excavación, con coma decimal', () => {
    expect(lines('muro-f-das-9-5')).toContain('Agua: napa a 3,05 m; excavación a 3,05 m');
  });

  it('los de fondo dicen el método, el ancho B y la condición; los demás no hablan de fondo', () => {
    expect(lines('muro-h-das-10-3')).toContain('Estabilidad de fondo: Das-Chang, B = 3 m, L = 20 m, temporal');
    expect(lines('muro-h-das-10-3')).toContain('Estrato 1 «arcilla»: γ = 17 kN/m³; φ′ = 25°; c′ = 0 kPa; c_u = 30 kPa');
    expect(lines('muro-i-uss-p116').join('|')).toContain('Estabilidad de fondo: Bjerrum-Eide, B = 15,24 m, N_c = 6, temporal');
    expect(lines('muro-j-caltrans-10-2').join('|')).toContain('Estabilidad de fondo: Terzaghi, B = 4,572 m, N_c = 7,6, temporal');
    expect(lines('muro-g-nysdot').join('|')).not.toContain('fondo');
  });

  it('un documento 0.3 sin los bloques opcionales no rompe el resumen', () => {
    const min = JSON.stringify({ wall: { type: 'anchored_wall' } });
    expect(summarizeDocument(min).type).toBe('Muro continuo anclado');
    expect(() => summarizeDocument(min)).not.toThrow();
  });
});
