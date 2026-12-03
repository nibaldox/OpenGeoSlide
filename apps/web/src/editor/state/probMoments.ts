// La media y la desviación de la distribución que se muestrea (los momentos efectivos de F9.7 y E19c.3), con truncamiento: es la portación de
// `Variable::effective_moments` del motor (`crates/ogs-core/src/prob/sample.rs`) y de `ref_prob.Variable.effective_moments`, con las mismas fórmulas
// estables (R-N-02) para que el panel lea lo mismo que el motor devolverá en `probabilistic.variables[].effective_mean` y `effective_sd`:
// - `normal` y `lognormal` que pierden una masa menor que 1e-12: las nominales;
// - una ventana finita y angosta (`h ≤ 2` y `(|c| + 2s)·h ≤ 20`, con `c` y `h` el centro y el semiancho en el espacio normal estándar): Gauss-Legendre de
//   24 puntos de la densidad `exp(−c·t − t²/2)` centrada en la ventana;
// - una normal ancha: la fórmula cerrada `m₁ = (φ(α) − φ(β))/Z`; una lognormal ancha: con `s < 0,03` la serie de la varianza de `e^{sZ̃}` hasta el orden 6
//   sobre los momentos centrales de la normal truncada, y con `s ≥ 0,03` los momentos crudos `E[Xᵏ] = e^{kμ + k²s²/2}·(Φ(β − ks) − Φ(α − ks))/Z`;
// - `uniform`: `(a + b)/2` y `(b − a)/√12`; `triangular`: integrales polinomiales en coordenadas centradas en la ventana.
// `probMoments.test.ts` los compara con `moments_hp.json` (referencia independiente de alta precisión): media a 1e-9 y σ a 1e-6 relativos.

import type { ProbDist } from '../../engine/types';
import { stdMass } from './probMath';
import { truncationMass, type ProbParam } from './probabilistic';

/** Los 24 nodos y pesos de Gauss-Legendre de −1 a 1 (los mismos 48 valores que `GL_X` y `GL_W` del motor y `ref_prob._GL_X`, `_GL_W`). */
const GL_X: readonly number[] = [
  -0.9951872199970213, -0.9747285559713095, -0.9382745520027328, -0.8864155270044011, -0.820001985973903, -0.7401241915785544, -0.6480936519369755, -0.5454214713888396,
  -0.4337935076260451, -0.3150426796961634, -0.1911188674736163, -0.06405689286260563, 0.06405689286260563, 0.1911188674736163, 0.3150426796961634, 0.4337935076260451,
  0.5454214713888396, 0.6480936519369755, 0.7401241915785544, 0.820001985973903, 0.8864155270044011, 0.9382745520027328, 0.9747285559713095, 0.9951872199970213,
];
const GL_W: readonly number[] = [
  0.0123412297999872, 0.028531388628933663, 0.04427743881741981, 0.05929858491543678, 0.0733464814110803, 0.08619016153195327, 0.09761865210411388, 0.10744427011596563,
  0.1155056680537256, 0.12167047292780339, 0.1258374563468283, 0.12793819534675216, 0.12793819534675216, 0.1258374563468283, 0.12167047292780339, 0.1155056680537256,
  0.10744427011596563, 0.09761865210411388, 0.08619016153195327, 0.0733464814110803, 0.05929858491543678, 0.04427743881741981, 0.028531388628933663, 0.0123412297999872,
];
/** Semiancho máximo (en σ) de la ventana que se integra con Gauss-Legendre, y tope de `(|c| + 2s)·h`. */
const GL_H_NARROW = 2;
const GL_L_NARROW = 20;
/** De este `s` del logaritmo hacia abajo una lognormal ancha usa la serie (la fórmula cerrada se cancela como 1/s²). */
const LOGNORMAL_SERIES_S = 0.03;
/** Masa recortada por debajo de la cual la truncación no se nota: valen las nominales. */
const MASS_MIN = 1e-12;

const SQRT_2PI = Math.sqrt(2 * Math.PI);

/** Densidad normal estándar, 0 en ±∞ (y en NaN, como la referencia). */
function phi(z: number): number {
  return Number.isFinite(z) ? Math.exp(-0.5 * z * z) / SQRT_2PI : 0;
}

/** `x^k` por multiplicaciones sucesivas (no `Math.pow`: el motor da los mismos bits). */
function ipow(x: number, k: number): number {
  let r = 1;
  for (let i = 0; i < k; i += 1) r *= x;
  return r;
}

/** `(E[t], Var[t], E1, V)` de la densidad `exp(−c·t − t²/2)` en `[−h, h]` con Gauss-Legendre de 24 puntos; `E1` y `V` son la media y la varianza de `expm1(s·t)`. */
function glTilted(c: number, h: number, s: number): [number, number, number, number] {
  const ts = GL_X.map((x) => h * x);
  const fs = GL_W.map((w, i) => w * Math.exp(-c * (ts[i] as number) - 0.5 * (ts[i] as number) ** 2));
  let m0 = 0;
  let m1 = 0;
  fs.forEach((f, i) => {
    m0 += f;
    m1 += f * (ts[i] as number);
  });
  const et = m1 / m0;
  let acc = 0;
  fs.forEach((f, i) => {
    const d = (ts[i] as number) - et;
    acc += f * d * d;
  });
  const vt = acc / m0;
  let e1 = 0;
  let vv = 0;
  if (s > 0) {
    const gs = ts.map((t) => Math.expm1(s * t));
    acc = 0;
    fs.forEach((f, i) => (acc += f * (gs[i] as number)));
    e1 = acc / m0;
    acc = 0;
    fs.forEach((f, i) => {
      const d = (gs[i] as number) - e1;
      acc += f * d * d;
    });
    vv = acc / m0;
  }
  return [et, vt, e1, vv];
}

/** Media y varianza de la normal estándar truncada a `[za, zb]` por la fórmula cerrada (una ventana ancha). */
function normalStdMoments(za: number, zb: number): [number, number] {
  const mass = stdMass(za, zb)[0];
  const pa = phi(za);
  const pb = phi(zb);
  const m1 = (pa - pb) / mass;
  const apa = Number.isFinite(za) ? za * pa : 0;
  const bpb = Number.isFinite(zb) ? zb * pb : 0;
  return [m1, 1 + (apa - bpb) / mass - m1 * m1];
}

/** `m₁` y los momentos centrales `M₂…M₆` (`mom[n]`, con `mom[0] = 1`) de la normal estándar truncada a `[za, zb]` (una ventana ancha). */
function normalCentralMoments(za: number, zb: number): [number, number[]] {
  const mass = stdMass(za, zb)[0];
  const pa = phi(za);
  const pb = phi(zb);
  const bnd = (n: number): number => (Number.isFinite(za) ? ipow(za, n - 1) * pa : 0) - (Number.isFinite(zb) ? ipow(zb, n - 1) * pb : 0);
  const mu = new Array<number>(7).fill(0);
  mu[0] = 1;
  mu[1] = bnd(1) / mass;
  for (let n = 2; n < 7; n += 1) mu[n] = (n - 1) * (mu[n - 2] as number) + bnd(n) / mass;
  const m1 = mu[1] as number;
  const mom = new Array<number>(7).fill(0);
  mom[0] = 1;
  for (let n = 2; n < 7; n += 1) {
    let acc = 0;
    let comb = 1;
    for (let k = 0; k <= n; k += 1) {
      acc += comb * ipow(-m1, k) * (mu[n - k] as number);
      comb = (comb * (n - k)) / (k + 1);
    }
    mom[n] = acc;
  }
  return [m1, mom];
}

/** Media y desviación de la triangular `(lo, mo, hi)` truncada a `[a0, b0]`, en coordenadas centradas en la ventana. */
function triCentral(a0: number, b0: number, lo: number, mo: number, hi: number): { mean: number; sd: number } {
  const xr = 0.5 * (a0 + b0);
  const pieces: [number, number, number, number][] = [];
  if (mo > lo) {
    const p = Math.max(a0, lo);
    const q = Math.min(b0, mo);
    if (q > p) {
      const k = 2 / ((hi - lo) * (mo - lo));
      pieces.push([p - xr, q - xr, k * (xr - lo), k]);
    }
  }
  if (hi > mo) {
    const p = Math.max(a0, mo);
    const q = Math.min(b0, hi);
    if (q > p) {
      const k = 2 / ((hi - lo) * (hi - mo));
      pieces.push([p - xr, q - xr, k * (hi - xr), -k]);
    }
  }
  let m0 = 0;
  let m1 = 0;
  let m2 = 0;
  for (const [p, q, a, b] of pieces) {
    const w = q - p;
    const mid = 0.5 * (p + q);
    const i0 = w;
    const i1 = w * mid;
    const i2 = w * (mid * mid + (w * w) / 12);
    const i3 = w * mid * (mid * mid + 0.25 * w * w);
    m0 += a * i0 + b * i1;
    m1 += a * i1 + b * i2;
    m2 += a * i2 + b * i3;
  }
  const meanC = m1 / m0;
  return { mean: xr + meanC, sd: Math.sqrt(Math.max(0, m2 / m0 - meanC * meanC)) };
}

/**
 * Media y desviación de la distribución que se muestrea (con el truncamiento de `[min, max]` y del dominio del parámetro): `normal` y `lognormal`
 * piden `sd`; `uniform` y `triangular`, `min` y `max` (la moda es `value`). `null` si la variable no se puede preparar (le falta un campo, o el valor
 * del modelo no es válido): son los casos que la validación ya rechaza.
 */
export function effectiveMoments(dist: ProbDist, param: ProbParam, value: number, sd: number | null, min: number | null, max: number | null): { mean: number; sd: number } | null {
  if (!Number.isFinite(value)) return null;
  if (dist === 'normal' || dist === 'lognormal') {
    if (sd === null || !(sd > 0) || !Number.isFinite(sd) || (dist === 'lognormal' && !(value > 0))) return null;
  } else if (min === null || max === null || !(min < max)) return null;
  const v = truncationMass(dist, param, value, sd, min, max);
  if (dist === 'lognormal' && !(Number.isFinite(v.muLn) && Number.isFinite(v.sigLn))) return null;
  const { a, b, za, zb } = v;

  if (dist === 'uniform') {
    const a0 = Math.max(a, min as number);
    const b0 = Math.min(b, max as number);
    return b0 > a0 ? { mean: 0.5 * (a0 + b0), sd: (b0 - a0) / Math.sqrt(12) } : null;
  }
  if (dist === 'triangular') {
    const a0 = Math.max(a, min as number);
    const b0 = Math.min(b, max as number);
    return b0 > a0 ? triCentral(a0, b0, min as number, value, max as number) : null;
  }
  const s0 = sd as number;
  if (v.lost < MASS_MIN) return { mean: value, sd: s0 };
  if (!(v.mass > 0)) return null;

  if (dist === 'normal') {
    if (Number.isFinite(za) && Number.isFinite(zb)) {
      const h = (b - a) / (2 * s0);
      const c = 0.5 * (za + zb);
      if (h <= GL_H_NARROW && Math.abs(c) * h <= GL_L_NARROW) {
        const [et, vt] = glTilted(c, h, 0);
        return { mean: 0.5 * (a + b) + s0 * et, sd: s0 * Math.sqrt(vt) };
      }
    }
    const [m1, variance] = normalStdMoments(za, zb);
    return { mean: value + s0 * m1, sd: s0 * Math.sqrt(Math.max(0, variance)) };
  }

  // lognormal
  const s = v.sigLn;
  const mu = v.muLn;
  if (Number.isFinite(za) && Number.isFinite(zb) && s > 0) {
    const h = Math.log1p((b - a) / a) / (2 * s);
    const c = 0.5 * (za + zb);
    if (h <= GL_H_NARROW && (Math.abs(c) + 2 * s) * h <= GL_L_NARROW) {
      const [, , e1, vv] = glTilted(c, h, s);
      const xc = Math.sqrt(a) * Math.sqrt(b);
      return { mean: xc * (1 + e1), sd: xc * Math.sqrt(vv) };
    }
  }
  if (s < LOGNORMAL_SERIES_S) {
    const [m1, mom] = normalCentralMoments(za, zb);
    const m = mom as [number, number, number, number, number, number, number];
    const s2 = s * s;
    const s3 = s * s * s;
    const s4 = s3 * s;
    const s5 = s3 * s * s;
    const s6 = s3 * s3;
    const g = 1 + (s2 * m[2]) / 2 + (s3 * m[3]) / 6 + (s4 * m[4]) / 24 + (s5 * m[5]) / 120 + (s6 * m[6]) / 720;
    const c2 = m[2];
    const c3 = m[3];
    const c4 = (7 * m[4]) / 12 - (m[2] * m[2]) / 4;
    const c5 = m[5] / 4 - (m[2] * m[3]) / 6;
    const c6 = (31 * m[6]) / 360 - (m[2] * m[4]) / 24 - (m[3] * m[3]) / 36;
    const varY = s2 * (c2 + s * (c3 + s * (c4 + s * (c5 + s * c6))));
    const scale = Math.exp(mu + s * m1);
    return { mean: scale * g, sd: scale * Math.sqrt(Math.max(0, varY)) };
  }
  const moment = (k: number): number => (Math.exp(k * mu + 0.5 * k * k * s * s) * stdMass(za - k * s, zb - k * s)[0]) / v.mass;
  const m1 = moment(1);
  const m2 = moment(2);
  return { mean: m1, sd: Math.sqrt(Math.max(0, m2 - m1 * m1)) };
}
