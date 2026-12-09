import { describe, expect, it } from 'vitest';
import { documentTextFor, loadWallCases } from './catalog';
import { validateWallCase } from './schema';
import type { WallCase } from './types';
import { formatCalculated, formatDifference } from './format';
import { plain } from './Sub';
import { summarizeDocument } from './summary';

const entries = loadWallCases();

describe('los casos publicados', () => {
  it('son los cuatro de MB-E28 y los seis de la 0.3 (MB3-E9 E-7), con 13, 6, 14, 7, 12, 2, 2, 1, 1 y 6 checks (64 en total)', () => {
    expect(entries.map((e) => e.wallCase.id)).toEqual([
      'muro-a-fhwa-ejemplo-1',
      'muro-b-kramer-11-1',
      'muro-c-das-tablestaca',
      'muro-d-craig-6-4',
      'muro-e-fhwa-ej1-03',
      'muro-f-das-9-5',
      'muro-g-nysdot',
      'muro-h-das-10-3',
      'muro-i-uss-p116',
      'muro-j-caltrans-10-2',
    ]);
    expect(entries.map((e) => e.wallCase.checks.length)).toEqual([13, 6, 14, 7, 12, 2, 2, 1, 1, 6]);
    expect(entries.reduce((n, e) => n + e.wallCase.checks.length, 0)).toBe(64);
  });

  it('los seis de la 0.3 apuntan a su documento mb3e_ y es anchored_wall 0.3', () => {
    for (const e of entries.slice(4)) {
      expect(e.wallCase.document).toMatch(/\/mb3e_[a-z0-9_]+\.ogw\.json$/);
      const doc = JSON.parse(e.documentText as string) as { version: string; wall: { type: string } };
      expect([doc.version, doc.wall.type]).toEqual(['0.3', 'anchored_wall']);
    }
  });

  it.each(entries.map((e) => [e.wallCase.id, e] as const))('%s valida contra el esquema', (_id, e) => {
    expect(validateWallCase(e.wallCase)).toEqual([]);
  });

  it.each(entries.map((e) => [e.wallCase.id, e] as const))('%s: su documento es uno de los ejemplos de la web', (_id, e) => {
    expect(e.documentText, e.wallCase.document).not.toBeNull();
    expect(JSON.parse(e.documentText as string).format).toBe('opengeoslide-wall');
  });

  it('las magnitudes no publicadas de Das son C13 a C15 (conflicto de fuentes)', () => {
    const das = entries.find((e) => e.wallCase.id === 'muro-c-das-tablestaca')?.wallCase;
    expect(das?.excluded.map((x) => x.id)).toEqual(['C13', 'C14', 'C15']);
    expect(das?.checks.map((c) => c.id)).not.toContain('C13');
  });

  it('un documento que no es un ejemplo no se encuentra', () => {
    expect(documentTextFor('apps/web/src/wall/examples/no_existe.ogw.json')).toBeNull();
  });
});

describe('validateWallCase', () => {
  const base = (): WallCase => JSON.parse(JSON.stringify(entries[3]?.wallCase)) as WallCase;
  const mut = (f: (c: Record<string, unknown> & WallCase) => void): string[] => {
    const c = base() as Record<string, unknown> & WallCase;
    f(c);
    return validateWallCase(c);
  };

  it('rechaza lo que no es un objeto', () => {
    expect(validateWallCase(null)).not.toEqual([]);
    expect(validateWallCase([])).not.toEqual([]);
  });
  it('pide todos los campos del caso y rechaza los desconocidos', () => {
    expect(mut((c) => delete (c as Partial<WallCase>).source)).toContain('caso: falta «source»');
    expect(mut((c) => (c.extra = 1))).toContain('caso: campo desconocido «extra»');
  });
  it('el documento sale de los ejemplos de la web', () => {
    expect(mut((c) => (c.document = 'otra/ruta.ogw.json')).join()).toContain('«document»');
  });
  it('un check pide ruta, publicado positivo y tolerancia entre 0 y 1', () => {
    expect(mut((c) => (c.checks[0] as unknown as Record<string, unknown>).path = 'a b').join()).toContain('«path»');
    expect(mut((c) => ((c.checks[0] as { published: number }).published = 0)).join()).toContain('«published»');
    expect(mut((c) => ((c.checks[0] as { tolerance: number }).tolerance = 2)).join()).toContain('«tolerance»');
    expect(mut((c) => delete (c.checks[0] as unknown as Record<string, unknown>).published_by).join()).toContain('falta «published_by»');
  });
  it('rechaza ids repetidos y un excluido que también es check', () => {
    expect(mut((c) => ((c.checks[1] as { id: string }).id = (c.checks[0] as { id: string }).id)).join()).toContain('repetido');
    expect(mut((c) => ((c.excluded[0] as { id: string }).id = (c.checks[0] as { id: string }).id)).join()).toContain('ya es un check');
  });
  it('la nota de las magnitudes no comparadas es opcional, de texto, y solo Das la trae (MB-E31.10)', () => {
    expect(entries.filter((e) => e.wallCase.excluded_note !== undefined).map((e) => e.wallCase.id)).toEqual(['muro-c-das-tablestaca']);
    expect(entries.find((e) => e.wallCase.id === 'muro-c-das-tablestaca')!.wallCase.excluded_note).toContain('no valida el diseño de la ficha');
    expect(mut((c) => ((c as unknown as Record<string, unknown>).excluded_note = '  ')).join()).toContain('«excluded_note» debe ser un texto no vacío');
    expect(mut((c) => ((c as unknown as Record<string, unknown>).nota = 'x')).join()).toContain('campo desconocido «nota»');
  });

  it('un caso sin checks no vale', () => {
    expect(mut((c) => (c.checks = [])).join()).toContain('«checks»');
  });
});

describe('formato y resumen', () => {
  it('lo calculado lleva cinco cifras significativas con coma decimal', () => {
    expect(formatCalculated(43.56846863630419)).toBe('43,568');
    expect(formatCalculated(0.0009972)).toBe('0,0009972');
    expect(formatCalculated(null)).toBe('—');
  });
  it('la diferencia lleva signo', () => {
    expect(formatDifference(0.0029302)).toBe('+0,29');
    expect(formatDifference(-0.00072)).toBe('-0,07');
    expect(formatDifference(0)).toBe('0');
    expect(formatDifference(null)).toBe('—');
  });
  it('plain quita el guion bajo del subíndice', () => {
    expect(plain('T_H1')).toBe('TH1');
    expect(plain('σ′_1')).toBe('σ′1');
    expect(plain('L_b,req (máx.)')).toBe('Lb,req (máx.)');
  });
  it('el resumen da el tipo en español y los datos de cada documento', () => {
    const tipos = entries.map((e) => summarizeDocument(e.documentText as string).type);
    expect(tipos).toEqual([
      'Muro berlinés anclado',
      'Empuje sísmico',
      'Tablestaca en voladizo',
      'Muro en voladizo',
      ...Array<string>(6).fill('Muro continuo anclado'),
    ]);
    const craig = summarizeDocument(entries[3]?.documentText as string);
    expect(craig.lines.join('|')).toContain('Sobrecarga uniforme q: 10 kPa');
    expect(summarizeDocument('no es json')).toEqual({ type: 'Tipo de muro desconocido', lines: [] });
  });
  it('ningún texto del resumen deja un «_» fuera de un símbolo de subíndice', () => {
    for (const e of entries) {
      const { lines } = summarizeDocument(e.documentText as string);
      for (const l of lines) expect(l.replace(/_[\p{L}\p{N}]+/gu, '')).not.toContain('_');
    }
  });
});
