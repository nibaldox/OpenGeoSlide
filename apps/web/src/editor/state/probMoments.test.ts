// M2-WC · E19d.6: la media y la σ de la distribución que se muestrea (los momentos efectivos de E19c.3), calculados en la web con las mismas fórmulas
// que el motor (`Variable::effective_moments` y `ref_prob.Variable.effective_moments`), contra la referencia independiente de alta precisión del motor
// (`crates/ogs-core/tests/data/m2/moments_hp.json`: cuadratura de scipy centrada en la ventana y racionales exactos). Criterio de E19c.3: la media a un
// relativo de 1e-9 (respecto de max(|media|, σ): una ventana centrada en 0 tiene media casi nula) y la σ a un relativo de 1e-6.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { effectiveMoments } from './probMoments';
import { lognormalParams, type ProbParam } from './probabilistic';

interface HpCase {
  name: string;
  param: string;
  dist: 'normal' | 'lognormal' | 'uniform' | 'triangular';
  value: string;
  sd?: string;
  min?: string | null;
  max?: string | null;
  mean: string;
  sd_eff: string;
}
interface HpFile {
  mean_rel: number;
  sd_rel: number;
  cases: HpCase[];
  lognormal_params: { value: string; sd: string; mu: string; s: string }[];
}
const hp = JSON.parse(readFileSync(new URL('../../../../../crates/ogs-core/tests/data/m2/moments_hp.json', import.meta.url), 'utf8')) as HpFile;

const view = new DataView(new ArrayBuffer(8));
function f64(hex: string): number {
  view.setBigUint64(0, BigInt(`0x${hex}`));
  return view.getFloat64(0);
}
const opt = (hex: string | null | undefined): number | null => (hex === null || hex === undefined ? null : f64(hex));

describe('momentos efectivos contra la referencia de alta precisión (E19c.3)', () => {
  it('la referencia trae los 1446 casos y el criterio del contrato', () => {
    expect(hp.cases).toHaveLength(1446);
    expect(hp.mean_rel).toBe(1e-9);
    expect(hp.sd_rel).toBe(1e-6);
  });

  it('todos los casos: media a 1e-9 y σ a 1e-6 (relativos), con el peor error de cada distribución', () => {
    const worst: Record<string, { mean: number; sd: number; name: string }> = {};
    const bad: string[] = [];
    for (const c of hp.cases) {
      const got = effectiveMoments(c.dist, c.param as ProbParam, f64(c.value), opt(c.sd), opt(c.min), opt(c.max));
      const mean = f64(c.mean);
      const sd = f64(c.sd_eff);
      if (got === null) {
        bad.push(`${c.name}: sin momentos`);
        continue;
      }
      const eMean = Math.abs(got.mean - mean) / Math.max(Math.abs(mean), sd);
      const eSd = Math.abs(got.sd - sd) / sd;
      const w = (worst[c.dist] ??= { mean: 0, sd: 0, name: '' });
      if (eMean > w.mean) w.mean = eMean;
      if (eSd > w.sd) {
        w.sd = eSd;
        w.name = c.name;
      }
      if (!(eMean <= hp.mean_rel) || !(eSd <= hp.sd_rel)) bad.push(`${c.name}: media ${eMean.toExponential(2)}, σ ${eSd.toExponential(2)}`);
    }
    expect(bad).toEqual([]);
    // Medido, no una cota holgada: la web usa las fórmulas del motor, así que el error es el del motor frente a la referencia (la serie de la lognormal
    // ancha de s pequeño es lo que más se aleja: ~5e-8 en la σ, dos órdenes bajo el 1e-6 del contrato).
    for (const w of Object.values(worst)) {
      expect(w.mean).toBeLessThan(1e-10); // medido: 1,8e-11 (Math.exp y Math.log de V8 frente a libm)
      expect(w.sd).toBeLessThan(1e-7);
    }
  });

  it('los parámetros del logaritmo de la referencia (q hasta 1e160) son los de lognormalParams', () => {
    for (const c of hp.lognormal_params) {
      const p = lognormalParams(f64(c.value), f64(c.sd));
      expect(p).not.toBeNull();
      expect(Math.abs(p!.s - f64(c.s)) / f64(c.s)).toBeLessThan(1e-12);
      expect(Math.abs(p!.mu - f64(c.mu)) / Math.max(1, Math.abs(f64(c.mu)))).toBeLessThan(1e-12);
    }
  });

  it('sin truncamiento la media y la σ son las nominales (normal, lognormal) o las de la distribución (uniforme, triangular)', () => {
    expect(effectiveMoments('normal', 'cohesion', 18, 1.8, null, null)).toEqual({ mean: 18, sd: 1.8 }); // el dominio c ≥ 0 recorta una masa de 1e-23
    // Con CV 20 % el dominio c ≥ 0 sí recorta (2,9e-7): la media y la σ efectivas ya no son las nominales, como las informa el motor.
    const cut = effectiveMoments('normal', 'cohesion', 18, 3.6, null, null)!;
    expect(cut.mean).toBeGreaterThan(18);
    expect(cut.mean).toBeCloseTo(18.0000053522, 9);
    expect(cut.sd).toBeLessThan(3.6);
    expect(effectiveMoments('lognormal', 'cohesion', 18, 3.6, null, null)).toEqual({ mean: 18, sd: 3.6 });
    const u = effectiveMoments('uniform', 'piezometric_shift', 0, null, -1.5, 1)!;
    expect(u.mean).toBeCloseTo(-0.25, 14);
    expect(u.sd).toBeCloseTo(2.5 / Math.sqrt(12), 14);
    const t = effectiveMoments('triangular', 'kh', 0.05, null, 0, 0.15)!;
    expect(t.mean).toBeCloseTo((0 + 0.05 + 0.15) / 3, 14);
    expect(t.sd).toBeCloseTo(Math.sqrt((0 + 0.0025 + 0.0225 - 0 - 0 - 0.0075) / 18), 12);
  });

  it('una variable que no se puede preparar no tiene momentos', () => {
    expect(effectiveMoments('lognormal', 'cohesion', -1, 1, null, null)).toBeNull();
    expect(effectiveMoments('normal', 'cohesion', 10, null, null, null)).toBeNull();
    expect(effectiveMoments('uniform', 'cohesion', 10, null, 5, null)).toBeNull();
    expect(effectiveMoments('lognormal', 'ru', 1e-10, 1e300, null, null)).toBeNull();
  });
});
