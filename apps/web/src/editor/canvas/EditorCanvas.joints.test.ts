// Lienzo SVG del editor con juntas (v0.8, F8.5) y bases gobernadas por una junta (F8.10): achurado por familia recortado a la región, flecha del rumbo,
// descripción accesible y trazo discontinuo de la superficie, sin depender del color. Informe armado a mano (`m1Fixtures`).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { hoekBrownFixture } from '../../report/f3bFixtures';
import { m1Fixture } from '../../report/m1Fixtures';
import { EditorCanvas } from './EditorCanvas';
import { createFakeStore } from './fakeStore';

const { model, report } = m1Fixture();
const res = report.results[0]!;

function render(withResult: boolean, doc = model): string {
  return renderToStaticMarkup(
    createElement(EditorCanvas, {
      store: createFakeStore(doc),
      ...(withResult ? { result: { surface: res.surface, slices: res.slices, strength: res.strength }, surfaceConverged: true } : {}),
    }),
  );
}

const layer = (html: string, name: string): string => {
  const start = html.indexOf(`data-layer="${name}"`);
  if (start < 0) return '';
  // La capa termina en el siguiente `data-layer` (o en el final del SVG).
  const next = html.indexOf('data-layer=', start + 10);
  return html.slice(start, next < 0 ? undefined : next);
};

describe('EditorCanvas: juntas como achurado (F8.5)', () => {
  const html = render(false);

  it('define un <pattern> por cada familia de cada material con juntas, con la pendiente del buzamiento y el trazo de la familia', () => {
    const defs = html.slice(html.indexOf('<defs>'), html.indexOf('</defs>'));
    const patterns = [...defs.matchAll(/<pattern [^>]*>/g)].map((m) => m[0]);
    // roca: 3 familias (35° a la derecha, 55° y 70° a la izquierda); macizo: 1 (30° a la izquierda).
    expect(patterns).toHaveLength(4);
    // β = −dip (right) o +dip (left); el SVG gira en sentido horario: rotate(−β).
    expect(patterns.filter((p) => p.includes('patternTransform="rotate(35)"'))).toHaveLength(1);
    expect(patterns.filter((p) => p.includes('patternTransform="rotate(-55)"'))).toHaveLength(1);
    expect(patterns.filter((p) => p.includes('patternTransform="rotate(-70)"'))).toHaveLength(1);
    expect(patterns.filter((p) => p.includes('patternTransform="rotate(-30)"'))).toHaveLength(1);
    for (const p of patterns) expect(p).toContain('patternUnits="userSpaceOnUse"');
    // El trazo de cada familia: la 1.ª continua, la 2.ª discontinua, la 3.ª punteada (en el macizo, la 1.ª otra vez, continua).
    const lines = [...defs.matchAll(/<pattern[^>]*>(<line [^>]*>)/g)].map((m) => m[1]!);
    expect(lines.filter((l) => !l.includes('stroke-dasharray'))).toHaveLength(2);
    expect(lines.filter((l) => l.includes('stroke-dasharray="6 4"'))).toHaveLength(1);
    expect(lines.filter((l) => l.includes('stroke-dasharray="1.5 3.5"'))).toHaveLength(1);
    for (const l of lines) expect(l).toContain('stroke="var(--canvas-joint)"');
  });

  it('el achurado es un polígono con el mismo contorno que su región: queda recortado a ella', () => {
    const jointLayer = layer(html, 'joints');
    const hatch = [...jointLayer.matchAll(/<polygon [^>]*data-joint-hatch="(\d)"[^>]*points="([^"]+)"[^>]*fill="url\(#([^)]+)\)"/g)];
    // Región de la roca (índice 4): 3 familias; región del macizo (índice 5): 1.
    expect(hatch).toHaveLength(4);
    const regionPoints = (ri: number): string => new RegExp(`<polygon[^>]*data-region="${ri}"[^>]*points="([^"]+)"`).exec(html)![1]!;
    expect(hatch.slice(0, 3).every((m) => m[2] === regionPoints(4))).toBe(true);
    expect(hatch[3]![2]).toBe(regionPoints(5));
    // Cada polígono llama a un <pattern> que existe.
    for (const m of hatch) expect(html).toContain(`<pattern id="${m[3]}"`);
  });

  it('va después de las regiones y antes del agua y del resultado, y solo en las regiones de los materiales con juntas', () => {
    expect(html.indexOf('data-layer="joints"')).toBeGreaterThan(html.indexOf('data-layer="regions"'));
    expect(layer(html, 'joints')).not.toContain('data-joint-region="0"');
    expect(layer(html, 'joints')).toContain('data-joint-region="4"');
    expect(layer(html, 'joints')).toContain('data-joint-region="5"');
  });

  it('la capa es decorativa: aria-hidden, sin eventos, sin foco', () => {
    const open = html.slice(html.indexOf('data-layer="joints"') - 5, html.indexOf('data-layer="joints"') + 80);
    expect(open).toContain('aria-hidden="true"');
    expect(open).toContain('pointer-events="none"');
    const jointLayer = layer(html, 'joints');
    expect(jointLayer).not.toMatch(/tabindex|onclick|role=|aria-label|data-handle/i);
  });

  it('dibuja una flecha del rumbo por familia, con el color del token y halo, dentro de la capa aria-hidden', () => {
    const jointLayer = layer(html, 'joints');
    const arrows = [...jointLayer.matchAll(/data-joint-arrow="(\d)"/g)].map((m) => m[1]);
    expect(arrows).toEqual(['0', '1', '2', '0']);
    expect(jointLayer).toContain('stroke="var(--canvas-joint)"');
    expect(jointLayer).toContain('stroke="var(--canvas-halo)"');
  });

  it('la descripción accesible del lienzo lista las familias y se enlaza con aria-describedby', () => {
    const id = /aria-describedby="([^"]+) ([^"]+)"/.exec(html)!;
    expect(id).not.toBeNull();
    const para = new RegExp(`<p id="${id[2]}"[^>]*class="visually-hidden"[^>]*>([^<]+)</p>`).exec(html)!;
    expect(para[1]).toContain('El material Roca con juntas tiene 3 familias de juntas');
    expect(para[1]).toContain('Familia 1: buzamiento 35° hacia la derecha');
    expect(para[1]).toContain('Familia 3: buzamiento 70° hacia la izquierda');
    expect(para[1]).toContain('El material Macizo tiene 1 familia de juntas');
  });

  it('solo usa tokens del tema: sin colores literales', () => {
    expect(html).not.toMatch(/(#[0-9a-fA-F]{3,8}\b|rgba?\()/);
  });
});

describe('EditorCanvas: bases gobernadas por una junta (F8.10)', () => {
  const html = render(true);

  it('marca la base de las dovelas con `joint` y t < 1 (2 y 3) con un trazo discontinuo y una marca; la 0, 1, 4 y 5 no', () => {
    const marks = [...html.matchAll(/data-governed-base="(\d)" data-rock-fraction="([^"]+)"/g)].map((m) => [m[1], m[2]]);
    expect(marks).toEqual([['2', '0.25'], ['3', '0']]);
    const result = layer(html, 'result');
    // Los huecos: un `stroke-dasharray` del color del halo sobre cada base gobernada (no depende del color de la superficie).
    expect(result.match(/stroke="var\(--canvas-halo\)" stroke-width="3.6" stroke-dasharray="4 4"/g)).toHaveLength(2);
    // La marca: una línea con el color de la superficie crítica y su halo.
    expect(result.match(/stroke-width="2.2" stroke-linecap="round"/g)).toHaveLength(2);
  });

  it('las marcas van dentro de la capa del resultado (aria-hidden, sin eventos) y encima de la superficie crítica', () => {
    const result = layer(html, 'result');
    expect(result.indexOf('data-governed-base')).toBeGreaterThan(result.indexOf('data-critical-surface'));
    expect(html.slice(html.indexOf('data-layer="result"') - 5, html.indexOf('data-layer="result"') + 80)).toContain('aria-hidden="true"');
  });

  it('sin `strength` en el resultado, no hay marcas', () => {
    const plain = renderToStaticMarkup(createElement(EditorCanvas, { store: createFakeStore(model), result: { surface: res.surface, slices: res.slices }, surfaceConverged: true }));
    expect(plain).not.toContain('data-governed-base');
    expect(plain).toContain('data-critical-surface');
  });
});

describe('EditorCanvas sin juntas: igual que siempre', () => {
  it('un modelo sin juntas no agrega la capa, los patrones ni la descripción', () => {
    const { model: hb, report: r } = hoekBrownFixture();
    const html = renderToStaticMarkup(createElement(EditorCanvas, { store: createFakeStore(hb), result: { surface: r.results[0]!.surface, slices: r.results[0]!.slices, strength: r.results[0]!.strength }, surfaceConverged: true }));
    expect(html).not.toContain('data-layer="joints"');
    expect(html).not.toContain('<pattern');
    expect(html).not.toContain('data-governed-base');
    expect(html).not.toContain('data-testid="joints-description"');
    expect(html).toMatch(/aria-describedby="[^ "]+"/);
  });
});
