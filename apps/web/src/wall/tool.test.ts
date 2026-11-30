import { describe, expect, it } from 'vitest';
import { toolFromSearch } from './tool';

describe('toolFromSearch (MB-E1)', () => {
  it('?herramienta=muros abre la herramienta de muros', () => {
    expect(toolFromSearch('?herramienta=muros')).toBe('muros');
    expect(toolFromSearch('herramienta=muros')).toBe('muros');
  });

  it('?bench=1 sigue siendo la página de benchmark', () => {
    expect(toolFromSearch('?bench=1')).toBe('bench');
  });

  it('sin parámetros, o con otro valor, es el editor', () => {
    expect(toolFromSearch('')).toBe('editor');
    expect(toolFromSearch('?')).toBe('editor');
    expect(toolFromSearch('?herramienta=otra')).toBe('editor');
    expect(toolFromSearch('?herramienta=MUROS')).toBe('editor');
    expect(toolFromSearch('?bench=0')).toBe('editor');
  });

  it('si aparecen los dos parámetros, gana muros (decisión de W1)', () => {
    expect(toolFromSearch('?herramienta=muros&bench=1')).toBe('muros');
  });
});
