// T2 · paleta de estratos y de componentes del Lienzo (E9 E-5): hasta 8 colores cíclicos más un rayado, con contraste ≥ 3:1 en claro y en oscuro.
// Los colores salen de `tokens.css` (nunca literales: `no-hardcoded-colors`); la prueba los evalúa con la mezcla `color-mix(in srgb)` que usa el CSS.
//
// Contraste (WCAG 2.1): objetos gráficos 3:1 (1.4.11) y texto 4,5:1 (1.4.3). `contrast` es la fórmula de `styles/tokens.contrast.test.ts` (ese archivo es una prueba:
// importarlo registraría sus cientos de pruebas dentro de esta; aquí se copia y se ata con dos pares de referencia).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMPONENT_PAINT, STRATUM_COLORS, hatchOf, stratumPaint, type Paint } from './palette03';

type Rgb = [number, number, number];
type Theme = 'light' | 'dark';

const css = readFileSync(new URL('../../../styles/tokens.css', import.meta.url), 'utf8');
const block = css.slice(css.indexOf('@supports (color: light-dark'));
const tokens: Record<string, { light: string; dark: string }> = {};
for (const m of block.matchAll(/(--[a-z0-9-]+):\s*light-dark\(\s*((?:rgb\([^)]*\)|#[0-9a-fA-F]+))\s*,\s*((?:rgb\([^)]*\)|#[0-9a-fA-F]+))\s*\)\s*;/g)) tokens[m[1]!] = { light: m[2]!, dark: m[3]! };

const hex = (v: string): Rgb => {
  const h = v.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
};
const lum = ([r, g, b]: Rgb): number => {
  const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: Rgb, b: Rgb): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

/** Argumentos de una llamada CSS separados por comas de primer nivel (las de `var(…)` y `color-mix(…)` anidados no cuentan). */
function splitArgs(inner: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < inner.length; i += 1) {
    if (inner[i] === '(') depth += 1;
    else if (inner[i] === ')') depth -= 1;
    else if (inner[i] === ',' && depth === 0) {
      out.push(inner.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(inner.slice(from).trim());
  return out;
}

/** Evalúa `var(--x)` y `color-mix(in srgb, A p%, B)` (anidados) en el tema; solo lo que usan las paletas. */
function evalColor(expr: string, theme: Theme): Rgb {
  const e = expr.trim();
  const v = /^var\((--[a-z0-9-]+)\)$/.exec(e);
  if (v) {
    const t = tokens[v[1]!];
    if (!t) throw new Error(`token inexistente ${v[1]}`);
    return hex(t[theme]);
  }
  const call = /^color-mix\((.*)\)$/.exec(e);
  if (!call) throw new Error(`color no reconocido: ${expr}`);
  const [space, first, second] = splitArgs(call[1]!);
  if (space !== 'in srgb' || first === undefined || second === undefined) throw new Error(`color-mix no reconocido: ${expr}`);
  const share = /^(.*)\s+(\d+(?:\.\d+)?)%$/.exec(first);
  if (!share) throw new Error(`color-mix sin porcentaje: ${expr}`);
  const a = evalColor(share[1]!, theme);
  const b = evalColor(second, theme);
  const p = Number(share[2]) / 100;
  return [0, 1, 2].map((i) => a[i]! * p + b[i]! * (1 - p)) as Rgb;
}

const THEMES: Theme[] = ['light', 'dark'];
const bg = (t: Theme): Rgb => evalColor('var(--canvas-bg)', t);
const ink = (t: Theme): Rgb => evalColor('var(--ui-ink)', t);

describe('contraste: la fórmula es la del repositorio', () => {
  it('negro sobre blanco 21:1, y el texto principal del tema sobre su fondo cumple el 4,5:1 que fija tokens.contrast.test.ts', () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 9);
    for (const t of THEMES) expect(contrast(ink(t), bg(t))).toBeGreaterThan(4.5);
  });
});

describe('paleta de estratos', () => {
  it('hay 8 colores cíclicos: el estrato i y el i + 8 tienen el mismo color, y el segundo y los siguientes llevan rayado', () => {
    expect(STRATUM_COLORS).toBe(8);
    for (let i = 0; i < 8; i += 1) {
      const first = stratumPaint(i);
      const second = stratumPaint(i + 8);
      expect(second.solid).toBe(first.solid);
      expect(second.tint).toBe(first.tint);
      expect(hatchOf(i)).toBe(0);
      expect(hatchOf(i + 8)).toBe(1);
      expect(hatchOf(i + 16)).toBe(2);
      expect(hatchOf(i + 24)).toBe(1);
    }
  });

  it.each(THEMES)('en %s, cada color tiene ≥ 3:1 sobre el fondo del lienzo y sobre su propia banda, y el texto ≥ 4,5:1 sobre la banda', (theme) => {
    for (let i = 0; i < STRATUM_COLORS; i += 1) {
      const p = stratumPaint(i);
      const solid = evalColor(p.solid, theme);
      const tint = evalColor(p.tint, theme);
      expect(contrast(solid, bg(theme)), `color ${i} / fondo`).toBeGreaterThanOrEqual(3);
      expect(contrast(solid, tint), `color ${i} / banda`).toBeGreaterThanOrEqual(3);
      expect(contrast(ink(theme), tint), `texto / banda ${i}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(THEMES)('en %s, los 8 colores se distinguen entre sí (distancia RGB ≥ 45)', (theme) => {
    const cols = Array.from({ length: STRATUM_COLORS }, (_, i) => evalColor(stratumPaint(i).solid, theme));
    for (let i = 0; i < cols.length; i += 1) {
      for (let j = i + 1; j < cols.length; j += 1) {
        const d = Math.hypot(cols[i]![0] - cols[j]![0], cols[i]![1] - cols[j]![1], cols[i]![2] - cols[j]![2]);
        expect(d, `${i} y ${j}`).toBeGreaterThanOrEqual(45);
      }
    }
  });

  it('solo usa tokens (var(--…)) y mezclas con tokens: ningún color literal', () => {
    for (let i = 0; i < STRATUM_COLORS; i += 1) {
      const p = stratumPaint(i);
      for (const v of [p.solid, p.tint]) expect(v).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
    }
  });
});

describe('componentes de la presión: tierra, sobrecarga y agua', () => {
  it('cada una tiene su color y su patrón (no solo color), y los tres patrones son distintos', () => {
    const ids = ['earth', 'surcharge', 'water'] as const;
    const patterns = ids.map((id) => COMPONENT_PAINT[id].pattern);
    expect(new Set(patterns).size).toBe(3);
    for (const id of ids) {
      const paint: Paint & { pattern: string } = COMPONENT_PAINT[id];
      expect(paint.solid).toMatch(/^var\(--[a-z-]+\)$/);
    }
  });
  it.each(THEMES)('en %s, el trazo de cada componente tiene ≥ 3:1 sobre el fondo y sobre su relleno', (theme) => {
    for (const id of ['earth', 'surcharge', 'water'] as const) {
      const p = COMPONENT_PAINT[id];
      expect(contrast(evalColor(p.solid, theme), bg(theme)), id).toBeGreaterThanOrEqual(3);
      expect(contrast(evalColor(p.solid, theme), evalColor(p.tint, theme)), id).toBeGreaterThanOrEqual(3);
    }
  });
  it.each(THEMES)('en %s, los tres colores de las componentes se distinguen (distancia RGB ≥ 45)', (theme) => {
    const cols = (['earth', 'surcharge', 'water'] as const).map((id) => evalColor(COMPONENT_PAINT[id].solid, theme));
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) {
      expect(Math.hypot(cols[i]![0] - cols[j]![0], cols[i]![1] - cols[j]![1], cols[i]![2] - cols[j]![2])).toBeGreaterThanOrEqual(45);
    }
  });
});
