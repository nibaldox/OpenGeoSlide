import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../wall/examples';
import WallToSlopeDialog from './WallToSlopeDialog';

const s2 = (kh: unknown, kv: number): string => {
  const doc = JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'sintetico_s2_muro')!.text) as Record<string, Record<string, unknown>>;
  doc.seismic!.kh = kh;
  doc.seismic!.kv = kv;
  return JSON.stringify(doc);
};
const render = (text: string, report: unknown): string =>
  renderToStaticMarkup(createElement(WallToSlopeDialog, { text, report, onCancel: () => {}, onCreate: async () => true, onGoToField: () => {} }));
const options = (html: string): string[] => [...html.matchAll(/<option[^>]*>(.*?)<\/option>/g)].map((m) => m[1]!.replace(/<!-- -->/g, ''));

describe('WallToSlopeDialog · selector de k_h (MB-E32.5)', () => {
  it('kh = [0] con k_v = 0,08: «Estático» y «Solo vertical (kh = 0, kv = −0,080, en el talud)» (MB-E33.6: el signo es el del talud), este último elegido', () => {
    const html = render(s2([0], 0.08), { seismic: { kh_limit: 0.62, rows: [{ kh: 0, status: 'ok' }] } });
    expect(options(html)).toEqual(['Estático (kh = 0)', 'Solo vertical (kh = 0, kv = −0,080, en el talud)']);
    expect(html).toMatch(/<option value="vertical" selected=""/);
    expect(html).not.toContain('Sin sismo');
  });

  it('sin filas ni k_h,lím solo queda «Estático»', () => {
    const html = render(s2([0.1, 0.75], 0.05), {});
    expect(options(html)).toEqual(['Estático (kh = 0)']);
    expect(html).toContain('solo se ofrece el caso estático');
  });
});
