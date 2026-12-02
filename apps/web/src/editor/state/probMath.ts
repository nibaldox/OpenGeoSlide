// Matemática de la validación local de `analysis.probabilistic` (v0.9, F9.2, PROPUESTA §2.3 y §3): `erfc` de fdlibm, Φ, la masa de una normal truncada,
// el siguiente flotante representable y Cholesky. Es la portación de `ref_prob.py` (`erfc_msun`, `_std_mass`, `cholesky`) y de `prob/sample.rs`;
// la web solo la usa para decidir si una truncación deja masa (E-14) y si la matriz de correlación es definida positiva (E-16), no para muestrear.
//
// `erfc`: portación de FreeBSD msun `s_erf.c` (fdlibm, Sun Microsystems 1993).
// «Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved. Developed at SunPro, a Sun Microsystems, Inc. business.
//  Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved.»
// Los 55 coeficientes llevan sus 64 bits en el comentario; `probMath.test.ts` comprueba que decimal y bits coinciden.

const ERX = 8.45062911510467529297e-01; // 0x3FEB0AC160000000
const EFX8 = 1.02703333676410069053e+00; // 0x3FF06EBA8214DB69
const PP0 = 1.28379167095512558561e-01; // 0x3FC06EBA8214DB68
const PP1 = -3.25042107247001499370e-01; // 0xBFD4CD7D691CB913
const PP2 = -2.84817495755985104766e-02; // 0xBF9D2A51DBD7194F
const PP3 = -5.77027029648944159157e-03; // 0xBF77A291236668E4
const PP4 = -2.37630166566501626084e-05; // 0xBEF8EAD6120016AC
const QQ1 = 3.97917223959155352819e-01; // 0x3FD97779CDDADC09
const QQ2 = 6.50222499887672944485e-02; // 0x3FB0A54C5536CEBA
const QQ3 = 5.08130628187576562776e-03; // 0x3F74D022C4D36B0F
const QQ4 = 1.32494738004321644526e-04; // 0x3F215DC9221C1A10
const QQ5 = -3.96022827877536812320e-06; // 0xBED09C4342A26120
const PA0 = -2.36211856075265944077e-03; // 0xBF6359B8BEF77538
const PA1 = 4.14856118683748331666e-01; // 0x3FDA8D00AD92B34D
const PA2 = -3.72207876035701323847e-01; // 0xBFD7D240FBB8C3F1
const PA3 = 3.18346619901161753674e-01; // 0x3FD45FCA805120E4
const PA4 = -1.10894694282396677476e-01; // 0xBFBC63983D3E28EC
const PA5 = 3.54783043256182359371e-02; // 0x3FA22A36599795EB
const PA6 = -2.16637559486879084300e-03; // 0xBF61BF380A96073F
const QA1 = 1.06420880400844228286e-01; // 0x3FBB3E6618EEE323
const QA2 = 5.40397917702171048937e-01; // 0x3FE14AF092EB6F33
const QA3 = 7.18286544141962662868e-02; // 0x3FB2635CD99FE9A7
const QA4 = 1.26171219808761642112e-01; // 0x3FC02660E763351F
const QA5 = 1.36370839120290507362e-02; // 0x3F8BEDC26B51DD1C
const QA6 = 1.19844998467991074170e-02; // 0x3F888B545735151D
const RA0 = -9.86494403484714822705e-03; // 0xBF843412600D6435
const RA1 = -6.93858572707181764372e-01; // 0xBFE63416E4BA7360
const RA2 = -1.05586262253232909814e+01; // 0xC0251E0441B0E726
const RA3 = -6.23753324503260060396e+01; // 0xC04F300AE4CBA38D
const RA4 = -1.62396669462573470355e+02; // 0xC0644CB184282266
const RA5 = -1.84605092906711035994e+02; // 0xC067135CEBCCABB2
const RA6 = -8.12874355063065934246e+01; // 0xC054526557E4D2F2
const RA7 = -9.81432934416914548592e+00; // 0xC023A0EFC69AC25C
const SA1 = 1.96512716674392571292e+01; // 0x4033A6B9BD707687
const SA2 = 1.37657754143519042600e+02; // 0x4061350C526AE721
const SA3 = 4.34565877475229228821e+02; // 0x407B290DD58A1A71
const SA4 = 6.45387271733267880336e+02; // 0x40842B1921EC2868
const SA5 = 4.29008140027567833386e+02; // 0x407AD02157700314
const SA6 = 1.08635005541779435134e+02; // 0x405B28A3EE48AE2C
const SA7 = 6.57024977031928170135e+00; // 0x401A47EF8E484A93
const SA8 = -6.04244152148580987438e-02; // 0xBFAEEFF2EE749A62
const RB0 = -9.86494292470009928597e-03; // 0xBF84341239E86F4A
const RB1 = -7.99283237680523006574e-01; // 0xBFE993BA70C285DE
const RB2 = -1.77579549177547519889e+01; // 0xC031C209555F995A
const RB3 = -1.60636384855821916062e+02; // 0xC064145D43C5ED98
const RB4 = -6.37566443368389627722e+02; // 0xC083EC881375F228
const RB5 = -1.02509513161107724954e+03; // 0xC09004616A2E5992
const RB6 = -4.83519191608651397019e+02; // 0xC07E384E9BDC383F
const SB1 = 3.03380607434824582924e+01; // 0x403E568B261D5190
const SB2 = 3.25792512996573918826e+02; // 0x40745CAE221B9F0A
const SB3 = 1.53672958608443695994e+03; // 0x409802EB189D5118
const SB4 = 3.19985821950859553908e+03; // 0x40A8FFB7688C246A
const SB5 = 2.55305040643316442583e+03; // 0x40A3F219CEDF3BE6
const SB6 = 4.74528541206955367215e+02; // 0x407DA874E79FE763
const SB7 = -2.24409524465858183362e+01; // 0xC03670E242712D62

/** Los coeficientes con sus 64 bits (para la prueba de bits). */
export const ERFC_CONSTANTS: readonly (readonly [string, number, string])[] = [
  ['ERX', ERX, '0x3FEB0AC160000000'],
  ['EFX8', EFX8, '0x3FF06EBA8214DB69'],
  ['PP0', PP0, '0x3FC06EBA8214DB68'],
  ['PP1', PP1, '0xBFD4CD7D691CB913'],
  ['PP2', PP2, '0xBF9D2A51DBD7194F'],
  ['PP3', PP3, '0xBF77A291236668E4'],
  ['PP4', PP4, '0xBEF8EAD6120016AC'],
  ['QQ1', QQ1, '0x3FD97779CDDADC09'],
  ['QQ2', QQ2, '0x3FB0A54C5536CEBA'],
  ['QQ3', QQ3, '0x3F74D022C4D36B0F'],
  ['QQ4', QQ4, '0x3F215DC9221C1A10'],
  ['QQ5', QQ5, '0xBED09C4342A26120'],
  ['PA0', PA0, '0xBF6359B8BEF77538'],
  ['PA1', PA1, '0x3FDA8D00AD92B34D'],
  ['PA2', PA2, '0xBFD7D240FBB8C3F1'],
  ['PA3', PA3, '0x3FD45FCA805120E4'],
  ['PA4', PA4, '0xBFBC63983D3E28EC'],
  ['PA5', PA5, '0x3FA22A36599795EB'],
  ['PA6', PA6, '0xBF61BF380A96073F'],
  ['QA1', QA1, '0x3FBB3E6618EEE323'],
  ['QA2', QA2, '0x3FE14AF092EB6F33'],
  ['QA3', QA3, '0x3FB2635CD99FE9A7'],
  ['QA4', QA4, '0x3FC02660E763351F'],
  ['QA5', QA5, '0x3F8BEDC26B51DD1C'],
  ['QA6', QA6, '0x3F888B545735151D'],
  ['RA0', RA0, '0xBF843412600D6435'],
  ['RA1', RA1, '0xBFE63416E4BA7360'],
  ['RA2', RA2, '0xC0251E0441B0E726'],
  ['RA3', RA3, '0xC04F300AE4CBA38D'],
  ['RA4', RA4, '0xC0644CB184282266'],
  ['RA5', RA5, '0xC067135CEBCCABB2'],
  ['RA6', RA6, '0xC054526557E4D2F2'],
  ['RA7', RA7, '0xC023A0EFC69AC25C'],
  ['SA1', SA1, '0x4033A6B9BD707687'],
  ['SA2', SA2, '0x4061350C526AE721'],
  ['SA3', SA3, '0x407B290DD58A1A71'],
  ['SA4', SA4, '0x40842B1921EC2868'],
  ['SA5', SA5, '0x407AD02157700314'],
  ['SA6', SA6, '0x405B28A3EE48AE2C'],
  ['SA7', SA7, '0x401A47EF8E484A93'],
  ['SA8', SA8, '0xBFAEEFF2EE749A62'],
  ['RB0', RB0, '0xBF84341239E86F4A'],
  ['RB1', RB1, '0xBFE993BA70C285DE'],
  ['RB2', RB2, '0xC031C209555F995A'],
  ['RB3', RB3, '0xC064145D43C5ED98'],
  ['RB4', RB4, '0xC083EC881375F228'],
  ['RB5', RB5, '0xC09004616A2E5992'],
  ['RB6', RB6, '0xC07E384E9BDC383F'],
  ['SB1', SB1, '0x403E568B261D5190'],
  ['SB2', SB2, '0x40745CAE221B9F0A'],
  ['SB3', SB3, '0x409802EB189D5118'],
  ['SB4', SB4, '0x40A8FFB7688C246A'],
  ['SB5', SB5, '0x40A3F219CEDF3BE6'],
  ['SB6', SB6, '0x407DA874E79FE763'],
  ['SB7', SB7, '0xC03670E242712D62'],
];

const buf = new DataView(new ArrayBuffer(8));
function hiWord(x: number): number {
  buf.setFloat64(0, x);
  return buf.getUint32(0);
}
function loZero(x: number): number {
  buf.setFloat64(0, x);
  buf.setUint32(4, 0);
  return buf.getFloat64(0);
}

function erfc1(x: number): number {
  const s = Math.abs(x) - 1;
  const p = PA0 + s * (PA1 + s * (PA2 + s * (PA3 + s * (PA4 + s * (PA5 + s * PA6)))));
  const q = 1 + s * (QA1 + s * (QA2 + s * (QA3 + s * (QA4 + s * (QA5 + s * QA6)))));
  return 1 - ERX - p / q;
}

function erfc2(ix: number, xin: number): number {
  if (ix < 0x3ff40000) return erfc1(xin);
  const x = Math.abs(xin);
  const s = 1 / (x * x);
  let r: number;
  let bigS: number;
  if (ix < 0x4006db6d) {
    r = RA0 + s * (RA1 + s * (RA2 + s * (RA3 + s * (RA4 + s * (RA5 + s * (RA6 + s * RA7))))));
    bigS = 1 + s * (SA1 + s * (SA2 + s * (SA3 + s * (SA4 + s * (SA5 + s * (SA6 + s * (SA7 + s * SA8)))))));
  } else {
    r = RB0 + s * (RB1 + s * (RB2 + s * (RB3 + s * (RB4 + s * (RB5 + s * RB6)))));
    bigS = 1 + s * (SB1 + s * (SB2 + s * (SB3 + s * (SB4 + s * (SB5 + s * (SB6 + s * SB7))))));
  }
  const z = loZero(x);
  return (Math.exp(-z * z - 0.5625) * Math.exp((z - x) * (z + x) + r / bigS)) / x;
}

/** erfc(x) de fdlibm, error < 1 ulp. */
export function erfc(x: number): number {
  if (Number.isNaN(x)) return x;
  let ix = hiWord(x);
  const sign = ix >>> 31;
  ix &= 0x7fffffff;
  if (ix >= 0x7ff00000) return 2 * sign + 1 / x;
  if (ix < 0x3feb0000) {
    if (ix < 0x3c700000) return 1 - x;
    const z = x * x;
    const r = PP0 + z * (PP1 + z * (PP2 + z * (PP3 + z * PP4)));
    const s = 1 + z * (QQ1 + z * (QQ2 + z * (QQ3 + z * (QQ4 + z * QQ5))));
    const y = r / s;
    if (sign !== 0 || ix < 0x3fd00000) return 1 - (x + x * y);
    return 0.5 - (x - 0.5 + x * y);
  }
  if (ix < 0x403c0000) return sign !== 0 ? 2 - erfc2(ix, x) : erfc2(ix, x);
  const tiny = 2.2250738585072014e-308;
  return sign !== 0 ? 2 - tiny : tiny * tiny;
}

/** Φ(x) = ½·erfc(−x/√2). */
export function ndtr(x: number): number {
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  return 0.5 * erfc(-x / Math.SQRT2);
}

/** `(Φ(zb) − Φ(za), 1 − eso)`, calculados en la cola que conserva la precisión (por simetría si za ≥ 0). */
export function stdMass(za: number, zb: number): readonly [number, number] {
  if (za >= 0) {
    const mass = ndtr(-za) - ndtr(-zb);
    return [mass, 1 - mass];
  }
  const mass = ndtr(zb) - ndtr(za);
  const lost = zb > 0 ? ndtr(za) + ndtr(-zb) : 1 - mass;
  return [mass, lost];
}

const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);

/** El siguiente flotante representable hacia +∞ (`nextafter(x, +∞)`). */
export function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}

/** El siguiente flotante representable hacia −∞ (`nextafter(x, −∞)`). */
export function nextDown(x: number): number {
  return -nextUp(-x);
}

/** CDF de la triangular `(lo, mo, hi)`. */
export function triCdf(x: number, lo: number, mo: number, hi: number): number {
  if (x <= lo) return 0;
  if (x >= hi) return 1;
  if (x <= mo) return (x - lo) ** 2 / ((hi - lo) * (mo - lo));
  return 1 - (hi - x) ** 2 / ((hi - lo) * (hi - mo));
}

/**
 * Cholesky–Banachiewicz con suma secuencial (`ref_prob.cholesky`). `null` si la matriz no es definida positiva. `r` es la matriz completa
 * (simétrica, diagonal 1).
 */
export function cholesky(r: readonly (readonly number[])[]): number[][] | null {
  const n = r.length;
  const l: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let s = 0;
      for (let k = 0; k < j; k += 1) s += l[i]![k]! * l[j]![k]!;
      if (i === j) {
        const d = r[i]![i]! - s;
        if (!(d > 0)) return null;
        l[i]![i] = Math.sqrt(d);
      } else {
        l[i]![j] = (r[i]![j]! - s) / l[j]![j]!;
      }
    }
  }
  return l;
}
