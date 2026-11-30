import { describe, expect, it } from 'vitest';
import { isScrollable } from './scrollable';

describe('isScrollable: desborda en horizontal, o en vertical si tiene alto fijo', () => {
  it('una tabla más ancha que su contenedor desborda', () => {
    expect(isScrollable({ scrollWidth: 900, clientWidth: 600, scrollHeight: 120, clientHeight: 120 })).toBe(true);
  });
  it('una tabla que cabe no desborda (ni siquiera por 1 px)', () => {
    expect(isScrollable({ scrollWidth: 600, clientWidth: 600, scrollHeight: 120, clientHeight: 120 })).toBe(false);
    expect(isScrollable({ scrollWidth: 601, clientWidth: 600, scrollHeight: 120, clientHeight: 120 })).toBe(false);
  });
  it('un alto fijo con contenido más alto desborda en vertical', () => {
    expect(isScrollable({ scrollWidth: 300, clientWidth: 300, scrollHeight: 400, clientHeight: 200 })).toBe(true);
  });
});
