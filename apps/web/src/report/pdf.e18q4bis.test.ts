// E18q §4 bis (coordinador): qué prueba la identidad y qué no. La identidad (E17f §2 y E18n) compara bytes con `previousRules`; un defecto en
// código común aparece en las dos salidas y da DIFERENTE (a). Cuando la regla nueva y la anterior eligen lo mismo, las salidas son iguales byte a
// byte (b). La figura de un método es la misma en sus operaciones de dibujo, la elija la regla nueva o la anterior (c).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { MethodReport } from '../engine/types';
import { buildReportContent } from './content';
import { m1Fixture, m1Report } from './m1Fixtures';
import { buildReportPdfWith, type FontLoader } from './pdf';
import type { ReportInput } from './types';

// Un gancho en la construcción de jsPDF: la prueba anota cada llamada de dibujo de la instancia (sin tocar el módulo).
const hook = vi.hoisted(() => ({ onDoc: null as null | ((d: Record<string, (...a: unknown[]) => unknown>) => void) }));
vi.mock('jspdf', async (importOriginal) => {
  const mod = await importOriginal<typeof import('jspdf')>();
  class Hooked extends mod.jsPDF {
    constructor(...args: ConstructorParameters<typeof mod.jsPDF>) {
      super(...args);
      hook.onDoc?.(this as unknown as Record<string, (...a: unknown[]) => unknown>);
    }
  }
  return { ...mod, jsPDF: Hooked };
});

const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));
const FIXED = '2026-11-29T12:00:00Z';
const RealDate = Date;

/** Reloj y azar fijos (como los guiones de identidad): jsPDF saca la fecha y el /ID de ellos. */
async function frozen<T>(fn: () => Promise<T>): Promise<T> {
  const t0 = new RealDate(FIXED).getTime();
  const realRandom = Math.random;
  let seed = 12345;
  globalThis.Date = class extends RealDate {
    constructor(value?: string | number | Date) {
      super(value ?? t0);
    }
    static override now(): number {
      return t0;
    }
  } as unknown as DateConstructor;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  try {
    return await fn();
  } finally {
    globalThis.Date = RealDate;
    Math.random = realRandom;
  }
}

async function pdfBytes(input: ReportInput, opts: { previousRules?: boolean; compress?: boolean } = {}): Promise<Uint8Array> {
  return frozen(async () => new Uint8Array(await (await buildReportPdfWith(input, { loadFont, ...opts })).arrayBuffer()));
}

type Op = [string, string];
const DRAW_OPS = ['text', 'line', 'lines', 'rect', 'circle', 'setDrawColor', 'setLineWidth', 'setFillColor', 'setFont', 'setFontSize', 'setTextColor', 'addPage'];

/** Registra las llamadas de dibujo de la instancia; `alter` puede cambiar los argumentos (la inyección de (a)). */
async function recordOps(
  input: ReportInput,
  opts: { previousRules?: boolean } = {},
  alter?: (name: string, args: unknown[]) => unknown[],
): Promise<{ ops: Op[]; bytes: Uint8Array }> {
  const ops: Op[] = [];
  hook.onDoc = (d) => {
    for (const name of DRAW_OPS) {
      const orig = d[name];
      if (typeof orig !== 'function') continue;
      d[name] = (...args: unknown[]) => {
        const a = alter ? alter(name, args) : args;
        ops.push([name, JSON.stringify(a)]);
        return orig.apply(d, a);
      };
    }
  };
  try {
    const bytes = await pdfBytes(input, opts);
    return { ops, bytes };
  } finally {
    hook.onDoc = null;
  }
}

const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Operaciones de la sección `title` (sus encabezados llevan el número: «3. Sección analizada»), hasta el de la sección siguiente. */
function sectionOps(ops: Op[], input: ReportInput, title: string): Op[] {
  const titles = buildReportContent(input).sections.map((s) => s.title);
  const next = titles[titles.indexOf(title) + 1];
  const headingText = (op: Op): string => {
    const first = (JSON.parse(op[1]) as unknown[])[0];
    return typeof first === 'string' ? first.replace(/^\d+\. /, '') : '';
  };
  const isHeading = (op: Op, t: string | undefined): boolean => op[0] === 'text' && t !== undefined && headingText(op) === t;
  const start = ops.findIndex((op) => isHeading(op, title));
  const end = ops.findIndex((op, i) => i > start && isHeading(op, next));
  if (start < 0 || end < 0) throw new Error(`no se encontró la sección «${title}» o «${next}»`);
  return ops.slice(start, end);
}

/** Modelo pequeño: un material (ninguna tabla de materiales pasa de página) y título corto (el pie sin abreviar). */
function pequeno(input: ReportInput, results = input.results): ReportInput {
  const mat = input.model.materials[0]!;
  return {
    ...input,
    results,
    model: {
      ...input.model,
      meta: { ...input.model.meta, title: 'Talud corto' },
      materials: [mat],
      regions: input.model.regions.filter((r) => r.material === mat.id),
    },
  };
}

/** Los resultados de `m1Report` con los FS dados y en el orden dado (la regla anterior elige el primero convergido; la nueva, el de menor FS). */
function conFs(fos: Record<string, number>, order: string[]): MethodReport[] {
  const base = m1Report().results;
  return order.map((m) => {
    const r = base.find((x) => x.method === m) as MethodReport;
    // `spencer` con otra superficie: así la figura de cada método se distingue en las operaciones de dibujo (control de (c)).
    return { ...r, method: m, fos: fos[m] as number, surface: m === 'spencer' ? { ...r.surface, r: 30 } : r.surface } as unknown as MethodReport;
  });
}

// Calentamiento: la primera construcción carga jsPDF y las fuentes (consume azar distinto); se descarta.
await pdfBytes(pequeno(m1Fixture().input));

describe('E18q §4 bis (a): un defecto inyectado en código común da DIFERENTE', () => {
  it('desplazar una línea en la primitiva que usan las dos reglas cambia la salida por defecto y la de previousRules', async () => {
    const input = pequeno(m1Fixture().input);
    const clean = await pdfBytes(input, { compress: false });
    // La inyección: cada `line` se desplaza 0,3 mm en y1 (la primitiva de las tablas y de la figura, común a las dos reglas).
    const shift = (name: string, args: unknown[]) => (name === 'line' ? [args[0], (args[1] as number) + 0.3, args[2], args[3]] : args);
    const defecto = await recordOps(input, {}, shift);
    const defectoPrev = await recordOps(input, { previousRules: true }, shift);
    expect(defecto.ops.some((o) => o[0] === 'line')).toBe(true);
    expect(bytesEqual(clean, defecto.bytes)).toBe(false);
    // Lo que compara la identidad: la salida con previousRules contra la base (la limpia). Con el defecto no es igual: DIFERENTE.
    expect(bytesEqual(clean, defectoPrev.bytes)).toBe(false);
  });
});

describe('E18q §4 bis (b): cuando las dos reglas eligen lo mismo, las salidas son iguales byte a byte', () => {
  it('el método que rige es el primero que converge, sin tracción, con un informe sin tablas que pasen de página y título corto: default === previousRules', async () => {
    const input = pequeno(m1Fixture().input);
    expect(input.model.analysis.tension_crack ?? null).toBeNull();
    // Las dos reglas eligen `bishop` (FS 1.412, primero y de menor FS): la figura es la misma.
    expect(input.results[0]!.method).toBe('bishop');
    for (const compress of [false, true]) {
      const dflt = await pdfBytes(input, { compress });
      const prev = await pdfBytes(input, { compress, previousRules: true });
      expect(bytesEqual(dflt, prev), `compress=${compress}`).toBe(true);
    }
  });
});

describe('E18q §4 bis (c): la figura de un método es la misma, elija la regla nueva o la anterior', () => {
  // `bishop` (FS 1.6) es elegido solo por la regla anterior en [bishop 1.6, spencer 1.4] (previousRules) y solo por la nueva en
  // [spencer 1.8, bishop 1.6] (por defecto): sus operaciones de dibujo de la sección de la figura deben ser iguales.
  it('las operaciones de la figura de `bishop` son las mismas con la regla anterior (solo) y con la nueva (solo)', async () => {
    const antes = pequeno(m1Fixture().input, conFs({ bishop: 1.6, spencer: 1.4 }, ['bishop', 'spencer']));
    const nueva = pequeno(m1Fixture().input, conFs({ bishop: 1.6, spencer: 1.8 }, ['spencer', 'bishop']));
    const titulo = 'Sección analizada';
    const figAnterior = sectionOps((await recordOps(antes, { previousRules: true })).ops, antes, titulo);
    const figNueva = sectionOps((await recordOps(nueva)).ops, nueva, titulo);
    expect(figAnterior.length).toBeGreaterThan(20);
    expect(figAnterior).toEqual(figNueva);
    // Control: con la regla nueva `antes` dibuja `spencer` (otra superficie): sus operaciones no son las de `bishop`.
    const figSpencer = sectionOps((await recordOps(antes)).ops, antes, titulo);
    expect(figSpencer).not.toEqual(figAnterior);
  });
});
