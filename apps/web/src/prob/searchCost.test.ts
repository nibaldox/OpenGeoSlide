// M2-WB: tope, estimación y aviso de costo de «Búsqueda en cada muestra».
import { describe, expect, it } from 'vitest';
import type { Model } from '../engine/types';
import { SEARCH_PER_SAMPLE_CAP, capMessage, costNotice, deterministicJson, durationText, estimateMs, guardSearchPerSample, searchPerSampleSamples, type SearchGuardDeps } from './searchCost';

const doc = (reliability: unknown): Pick<Model, 'analysis'> =>
  ({ analysis: { methods: ['bishop'], probabilistic: { variables: [], reliability } } }) as unknown as Pick<Model, 'analysis'>;

describe('search_per_sample en la web', () => {
  it('detecta el modo solo con Monte Carlo o LHS', () => {
    expect(searchPerSampleSamples(doc({ method: 'monte_carlo', samples: 150, mode: 'search_per_sample' }))).toBe(150);
    expect(searchPerSampleSamples(doc({ method: 'latin_hypercube', mode: 'search_per_sample' }))).toBe(1000);
    expect(searchPerSampleSamples(doc({ method: 'monte_carlo', samples: 150, mode: 'fixed_surface' }))).toBeNull();
    expect(searchPerSampleSamples(doc({ method: 'monte_carlo', samples: 150 }))).toBeNull();
    expect(searchPerSampleSamples(doc({ method: 'taylor' }))).toBeNull();
    expect(searchPerSampleSamples({ analysis: { methods: ['bishop'] } } as unknown as Pick<Model, 'analysis'>)).toBeNull();
  });

  it('el tope es 200: 200 pasa y 201 se bloquea con un mensaje que nombra el tope y la salida', () => {
    expect(SEARCH_PER_SAMPLE_CAP).toBe(200);
    expect(capMessage(200)).toBe('');
    const m = capMessage(201);
    expect(m).toContain('máximo 200 muestras');
    expect(m).toContain('201');
    expect(m).toContain('«Superficie fija»');
  });

  it('el análisis determinista es el mismo documento sin el bloque probabilístico', () => {
    const json = JSON.stringify({ version: '0.9', analysis: { methods: ['bishop'], search: { type: 'x' }, probabilistic: { variables: [] } } });
    expect(JSON.parse(deterministicJson(json))).toEqual({ version: '0.9', analysis: { methods: ['bishop'], search: { type: 'x' } } });
  });

  it('la estimación es el tiempo determinista por N y se dice en español', () => {
    expect(estimateMs(120, 200)).toBe(24000);
    expect(durationText(400)).toBe('menos de 1 s');
    expect(durationText(24000)).toBe('unos 24 s');
    expect(durationText(200000)).toBe('unos 3 min 20 s');
    expect(durationText(240000)).toBe('unos 4 min');
    expect(durationText(7_500_000)).toBe('unos 2 h 5 min');
    const n = costNotice(120, 200);
    expect(n.message).toContain('200 muestras');
    expect(n.message).toContain('unos 24 s');
    expect(n.message).toContain('Cancelar cálculo');
  });
});

describe('guardia antes de calcular', () => {
  const base = (over: Partial<SearchGuardDeps> = {}): { deps: SearchGuardDeps; log: string[] } => {
    const log: string[] = [];
    const deps: SearchGuardDeps = {
      json: JSON.stringify({ analysis: { methods: ['bishop'], probabilistic: { variables: [] } } }),
      samples: 150,
      analyze: async (json) => {
        log.push(`analyze:${json.includes('probabilistic') ? 'con bloque' : 'sin bloque'}`);
        return { elapsed_ms: 200 };
      },
      confirm: async (o) => {
        log.push(`confirm:${o.title}|${o.message}`);
        return true;
      },
      warn: (t) => log.push(`warn:${t}`),
      ...over,
    };
    return { deps, log };
  };

  it('sobre el tope avisa y no mide ni pregunta', async () => {
    const { deps, log } = base({ samples: 201 });
    expect(await guardSearchPerSample(deps)).toBe('stop');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^warn:«Búsqueda en cada muestra» admite como máximo 200/);
  });

  it('mide una búsqueda determinista (sin el bloque), muestra la estimación y sigue si se confirma', async () => {
    const { deps, log } = base();
    expect(await guardSearchPerSample(deps)).toBe('go');
    expect(log[0]).toBe('analyze:sin bloque');
    expect(log[1]).toContain('150 muestras');
    expect(log[1]).toContain('unos 30 s'); // 200 ms × 150
  });

  it('si el usuario cancela el aviso, no se calcula', async () => {
    expect(await guardSearchPerSample(base({ confirm: async () => false }).deps)).toBe('stop');
  });

  it('E19d.9 (R-U-06): un modelo con errores locales va directo al cálculo normal: ni tope, ni medición, ni aviso de costo', async () => {
    const { deps, log } = base({ localErrors: true, samples: 250 });
    expect(await guardSearchPerSample(deps)).toBe('go');
    expect(log).toEqual([]);
  });

  it('E19d.9 (R-U-06): avisa cuándo empieza y cuándo termina la medición (el botón «Calcular» se deshabilita y aparece «Cancelar cálculo» entre medio)', async () => {
    const { deps, log } = base({ onMeasuring: (on) => log.push(`midiendo:${on}`) });
    expect(await guardSearchPerSample(deps)).toBe('go');
    expect(log[0]).toBe('midiendo:true');
    expect(log[1]).toBe('analyze:sin bloque');
    expect(log[2]).toBe('midiendo:false'); // antes del diálogo: el diálogo es modal y la medición ya terminó
    expect(log[3]).toMatch(/^confirm:/);
    // También si la medición falla o se cancela.
    const { deps: d2, log: l2 } = base({ onMeasuring: (on) => l2.push(`midiendo:${on}`), analyze: async () => { throw Object.assign(new Error('x'), { name: 'EngineCancelledError' }); } });
    expect(await guardSearchPerSample(d2)).toBe('stop');
    expect(l2).toEqual(['midiendo:true', 'midiendo:false']);
  });

  it('si la medición falla sigue (el cálculo normal informa el error); si se canceló, se detiene', async () => {
    expect(await guardSearchPerSample(base({ analyze: async () => { throw new Error('modelo inválido'); } }).deps)).toBe('go');
    const cancelled = Object.assign(new Error('Cálculo cancelado.'), { name: 'EngineCancelledError' });
    expect(await guardSearchPerSample(base({ analyze: async () => { throw cancelled; } }).deps)).toBe('stop');
  });
});
