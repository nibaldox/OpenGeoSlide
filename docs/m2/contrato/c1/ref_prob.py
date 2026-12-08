"""Implementación de referencia del bloque M2 (probabilidad y sensibilidad), M2-C1.

Es una especificación ejecutable del contrato `briefs/09_CONTRATOS_M2.md` (F9.2 a F9.7) en Python y numpy, **sin scipy**
en el núcleo (scipy solo lo usan las sondas para comparar). Lo que aquí está escrito es lo que `crates/ogs-core/src/prob.rs`
(M2-E1 y M2-E2) debe reproducir. Los textos de error son los de `PROPUESTA.md` §6.

Orden del archivo: 1 generador de contador (SplitMix64) · 2 Φ⁻¹ (AS241) y Φ · 3 variables y marginales truncadas ·
4 cópula, Monte Carlo, LHS e Iman-Conover · 5 estadísticos, PoF, β · 6 validación · 7 aplicar una muestra y evaluar F con el
CLI · 8 Monte Carlo/LHS, Taylor y sensibilidad · 9 `probabilistic()`, el informe completo.

Uso rápido (con `env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python`):

    import ref_prob as rp
    report = rp.probabilistic(model_dict)        # model_dict con analysis.probabilistic; usa el CLI v0.7.0
"""
from __future__ import annotations

import copy
import decimal
import json
import math
import os
import struct
import subprocess
import tempfile
from dataclasses import dataclass, field

import numpy as np

# ======================================================================================================================
# 1. Generador de contador (F9.3)
# ======================================================================================================================
# SplitMix64 idéntico al de `crates/ogs-core/src/global.rs:12-26` (Steele, Lea y Flood 2014, «Fast splittable
# pseudorandom number generators», OOPSLA; sin estado compartido: el contador es la entrada).
MASK64 = (1 << 64) - 1
GAMMA = 0x9E3779B97F4A7C15  # global.rs:15 (`wrapping_add`)
MUL1 = 0xBF58476D1CE4E5B9  # global.rs:17
MUL2 = 0x94D049BB133111EB  # global.rs:18
TWO53 = 9007199254740992.0  # global.rs:25 (`as f64 / 9007199254740992.0`)


def _mix(z: int) -> int:
    """Finalizador de SplitMix64 (global.rs:16-19)."""
    z = ((z ^ (z >> 30)) * MUL1) & MASK64
    z = ((z ^ (z >> 27)) * MUL2) & MASK64
    return z ^ (z >> 31)


class SplitMix64:
    """Réplica línea por línea de `struct SplitMix64(u64)` de global.rs (`next`, `below`, `uniform`)."""

    def __init__(self, state: int):
        self.state = state & MASK64

    def next(self) -> int:  # global.rs:14-20
        self.state = (self.state + GAMMA) & MASK64
        return _mix(self.state)

    def below(self, n: int) -> int:  # global.rs:21-23 (con sesgo de módulo; el contrato NO lo usa, ver `_below`)
        return self.next() % n

    def uniform(self, a: float, b: float) -> float:  # global.rs:24-26 (puede dar 0; el contrato NO lo usa)
        return a + (b - a) * ((self.next() >> 11) / TWO53)


# Flujos del contrato: cada uso del generador tiene su número, de modo que ninguno comparte puntos con otro.
STREAM_NORMAL = 0  # ε_kj de Monte Carlo
STREAM_JITTER = 1  # v_kj de LHS (posición dentro del estrato)
STREAM_SHUFFLE = 2  # Fisher-Yates de LHS (el paso i de la permutación de la variable j)
MAX_J = (1 << 56) - 1  # j < 2^56 (en la práctica, el número de variables)


def stream_state(seed: int, j: int, stream: int) -> int:
    """Estado inicial del generador de (seed, j, flujo): dos pasos de SplitMix64 que reparten (seed, flujo, j) en 64 bits.

    key = SplitMix64(seed).next()                  # separa semillas vecinas
    s0  = SplitMix64(key ^ (flujo << 56 | j)).next()
    """
    if not (0 <= j <= MAX_J and 0 <= stream < 256 and 0 <= seed <= MASK64):
        raise ValueError("(seed, j, flujo) fuera de rango")
    key = SplitMix64(seed).next()
    return SplitMix64(key ^ ((stream << 56) | j)).next()


def counter_u64(seed: int, k: int, j: int, stream: int) -> int:
    """Mezcla fija de (seed, k, j, flujo) → u64. **La mezcla propuesta para F9.3.**

    La salida es la k-ésima (k = 0, 1, …) de `SplitMix64(stream_state(seed, j, flujo))`, con acceso directo: el estado de
    SplitMix64 es una secuencia de Weyl, `estado_k = s0 + k·γ`, y la salida es el finalizador del paso siguiente:

        out = SplitMix64((s0 + k·γ) mod 2^64).next()
    """
    if not 0 <= k <= MASK64:
        raise ValueError("k fuera de rango")
    s0 = stream_state(seed, j, stream)
    return SplitMix64((s0 + k * GAMMA) & MASK64).next()


def to_unit(x: int) -> float:
    """u64 → (0, 1) con 53 bits: `((x >> 11) | 1) / 2^53`. Numerador impar en [1, 2^53 − 1]: exacto en f64, nunca 0 ni 1,
    simétrico (u ↔ 1 − u) y compatible con el `>> 11` de global.rs:25."""
    return float(((x >> 11) | 1)) / TWO53


def u_of(seed: int, k: int, j: int, stream: int = STREAM_NORMAL) -> float:
    return to_unit(counter_u64(seed, k, j, stream))


def counter_u64_np(seed: int, k: np.ndarray, j: int, stream: int) -> np.ndarray:
    """Versión vectorizada de `counter_u64` para un vector de k (uint64). Idéntica bit a bit (lo prueba la sonda s01)."""
    s0 = np.uint64(stream_state(seed, j, stream))
    with np.errstate(over="ignore"):
        z = s0 + np.asarray(k, dtype=np.uint64) * np.uint64(GAMMA) + np.uint64(GAMMA)  # estado_k + γ
        z = (z ^ (z >> np.uint64(30))) * np.uint64(MUL1)
        z = (z ^ (z >> np.uint64(27))) * np.uint64(MUL2)
        return z ^ (z >> np.uint64(31))


def to_unit_np(x: np.ndarray) -> np.ndarray:
    return ((x >> np.uint64(11)) | np.uint64(1)).astype(np.float64) / TWO53


def u_np(seed: int, k: np.ndarray, j: int, stream: int = STREAM_NORMAL) -> np.ndarray:
    return to_unit_np(counter_u64_np(seed, k, j, stream))


def _below(x: int, n: int) -> int:
    """Entero en [0, n) sin sesgo de módulo: parte alta del producto de 128 bits (Lemire 2019, ACM TOMS 29(1))."""
    return (x * n) >> 64


def fisher_yates(n: int, seed: int, j: int) -> np.ndarray:
    """Permutación de 0..n−1 de la variable j (flujo STREAM_SHUFFLE): Durstenfeld (1964), de i = n−1 a 1, con
    r = below(u64(seed, i, j, SHUFFLE), i + 1) e intercambio de a[i] y a[r]. Independiente del orden de evaluación."""
    a = list(range(n))
    if n > 1:
        xs = counter_u64_np(seed, np.arange(1, n, dtype=np.uint64), j, STREAM_SHUFFLE)
        for i in range(n - 1, 0, -1):
            r = _below(int(xs[i - 1]), i + 1)
            a[i], a[r] = a[r], a[i]
    return np.array(a, dtype=np.int64)


# ======================================================================================================================
# 2. Φ⁻¹ (AS241, Wichura 1988) y Φ por erfc
# ======================================================================================================================
# Wichura, M. J. (1988), «Algorithm AS 241: The percentage points of the normal distribution», Applied Statistics
# 37(3), 477-484, rutina PPND16 (precisión de unos 1e-16). Coeficientes de la publicación (versión de R, `qnorm.c`).
_A = (3.3871328727963666080, 1.3314166789178437745e2, 1.9715909503065514427e3, 1.3731693765509461125e4,
      4.5921953931549871457e4, 6.7265770927008700853e4, 3.3430575583588128105e4, 2.5090809287301226727e3)
_B = (1.0, 4.2313330701600911252e1, 6.8718700749205790830e2, 5.3941960214247511077e3,
      2.1213794301586595867e4, 3.9307895800092710610e4, 2.8729085735721942674e4, 5.2264952788528545610e3)
_C = (1.42343711074968357734, 4.63033784615654529590, 5.76949722146069140550, 3.64784832476320460504,
      1.27045825245236838258, 2.41780725177450611770e-1, 2.27238449892691845833e-2, 7.74545014278341407640e-4)
_D = (1.0, 2.05319162663775882187, 1.67638483018380384940, 6.89767334985100004550e-1,
      1.48103976427480074590e-1, 1.51986665636164571966e-2, 5.47593808499534494600e-4, 1.05075007164441684324e-9)
_E = (6.65790464350110377720, 5.46378491116411436990, 1.78482653991729133580, 2.96560571828504891230e-1,
      2.65321895265761230930e-2, 1.24266094738807843860e-3, 2.71155556874348757815e-5, 2.01033439929228813265e-7)
_F = (1.0, 5.99832206555887937690e-1, 1.36929880922735805310e-1, 1.48753612908506148525e-2,
      7.86869131145613259100e-4, 1.84631831751005468180e-5, 1.42151175831644588870e-7, 2.04426310338993978564e-15)


def _horner(coef, r):
    acc = coef[7]
    for c in coef[6::-1]:
        acc = acc * r + c
    return acc


def ndtri(p) -> np.ndarray:
    """Φ⁻¹(p) para p en (0, 1), vectorizada (AS241 PPND16). p = 0 y p = 1 dan −∞ y +∞."""
    p = np.asarray(p, dtype=np.float64)
    q = p - 0.5
    out = np.empty_like(p)
    with np.errstate(divide="ignore", invalid="ignore"):
        central = np.abs(q) <= 0.425
        r = 0.180625 - q * q
        out_c = q * _horner(_A, r) / _horner(_B, r)
        tail = np.where(q < 0.0, p, 1.0 - p)
        s = np.sqrt(-np.log(tail))
        near = s <= 5.0
        s1 = s - 1.6
        out_n = _horner(_C, s1) / _horner(_D, s1)
        s2 = s - 5.0
        out_f = _horner(_E, s2) / _horner(_F, s2)
        out_t = np.where(near, out_n, out_f)
        out_t = np.where(q < 0.0, -out_t, out_t)
        out = np.where(central, out_c, out_t)
    out = np.where(p <= 0.0, -np.inf, out)
    out = np.where(p >= 1.0, np.inf, out)
    return out


_SQRT2 = math.sqrt(2.0)
# ---- 2b. erfc propio: portación de FreeBSD msun `s_erf.c` (fdlibm, Sun Microsystems 1993) ---------------------------------------
# «Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved. Developed at SunPro, a Sun Microsystems, Inc. business.
#  Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved.»
# Fuente: https://www.netlib.org/fdlibm/s_erf.c y su portación a Rust en el crate `libm` (src/math/erf.rs, que `libm::erfc` expone).
# Error < 1 ulp. Los 55 coeficientes están copiados con los 64 bits de cada uno en el comentario; la sonda s02 verifica que decimal
# y bits coinciden. Aritmética pura de f64 más `exp`: es lo que el motor debe llevar (Rust `std` no trae erfc).
ERX = 8.45062911510467529297e-01  # 0x3FEB0AC160000000
EFX8 = 1.02703333676410069053e+00  # 0x3FF06EBA8214DB69
PP0 = 1.28379167095512558561e-01  # 0x3FC06EBA8214DB68
PP1 = -3.25042107247001499370e-01  # 0xBFD4CD7D691CB913
PP2 = -2.84817495755985104766e-02  # 0xBF9D2A51DBD7194F
PP3 = -5.77027029648944159157e-03  # 0xBF77A291236668E4
PP4 = -2.37630166566501626084e-05  # 0xBEF8EAD6120016AC
QQ1 = 3.97917223959155352819e-01  # 0x3FD97779CDDADC09
QQ2 = 6.50222499887672944485e-02  # 0x3FB0A54C5536CEBA
QQ3 = 5.08130628187576562776e-03  # 0x3F74D022C4D36B0F
QQ4 = 1.32494738004321644526e-04  # 0x3F215DC9221C1A10
QQ5 = -3.96022827877536812320e-06  # 0xBED09C4342A26120
PA0 = -2.36211856075265944077e-03  # 0xBF6359B8BEF77538
PA1 = 4.14856118683748331666e-01  # 0x3FDA8D00AD92B34D
PA2 = -3.72207876035701323847e-01  # 0xBFD7D240FBB8C3F1
PA3 = 3.18346619901161753674e-01  # 0x3FD45FCA805120E4
PA4 = -1.10894694282396677476e-01  # 0xBFBC63983D3E28EC
PA5 = 3.54783043256182359371e-02  # 0x3FA22A36599795EB
PA6 = -2.16637559486879084300e-03  # 0xBF61BF380A96073F
QA1 = 1.06420880400844228286e-01  # 0x3FBB3E6618EEE323
QA2 = 5.40397917702171048937e-01  # 0x3FE14AF092EB6F33
QA3 = 7.18286544141962662868e-02  # 0x3FB2635CD99FE9A7
QA4 = 1.26171219808761642112e-01  # 0x3FC02660E763351F
QA5 = 1.36370839120290507362e-02  # 0x3F8BEDC26B51DD1C
QA6 = 1.19844998467991074170e-02  # 0x3F888B545735151D
RA0 = -9.86494403484714822705e-03  # 0xBF843412600D6435
RA1 = -6.93858572707181764372e-01  # 0xBFE63416E4BA7360
RA2 = -1.05586262253232909814e+01  # 0xC0251E0441B0E726
RA3 = -6.23753324503260060396e+01  # 0xC04F300AE4CBA38D
RA4 = -1.62396669462573470355e+02  # 0xC0644CB184282266
RA5 = -1.84605092906711035994e+02  # 0xC067135CEBCCABB2
RA6 = -8.12874355063065934246e+01  # 0xC054526557E4D2F2
RA7 = -9.81432934416914548592e+00  # 0xC023A0EFC69AC25C
SA1 = 1.96512716674392571292e+01  # 0x4033A6B9BD707687
SA2 = 1.37657754143519042600e+02  # 0x4061350C526AE721
SA3 = 4.34565877475229228821e+02  # 0x407B290DD58A1A71
SA4 = 6.45387271733267880336e+02  # 0x40842B1921EC2868
SA5 = 4.29008140027567833386e+02  # 0x407AD02157700314
SA6 = 1.08635005541779435134e+02  # 0x405B28A3EE48AE2C
SA7 = 6.57024977031928170135e+00  # 0x401A47EF8E484A93
SA8 = -6.04244152148580987438e-02  # 0xBFAEEFF2EE749A62
RB0 = -9.86494292470009928597e-03  # 0xBF84341239E86F4A
RB1 = -7.99283237680523006574e-01  # 0xBFE993BA70C285DE
RB2 = -1.77579549177547519889e+01  # 0xC031C209555F995A
RB3 = -1.60636384855821916062e+02  # 0xC064145D43C5ED98
RB4 = -6.37566443368389627722e+02  # 0xC083EC881375F228
RB5 = -1.02509513161107724954e+03  # 0xC09004616A2E5992
RB6 = -4.83519191608651397019e+02  # 0xC07E384E9BDC383F
SB1 = 3.03380607434824582924e+01  # 0x403E568B261D5190
SB2 = 3.25792512996573918826e+02  # 0x40745CAE221B9F0A
SB3 = 1.53672958608443695994e+03  # 0x409802EB189D5118
SB4 = 3.19985821950859553908e+03  # 0x40A8FFB7688C246A
SB5 = 2.55305040643316442583e+03  # 0x40A3F219CEDF3BE6
SB6 = 4.74528541206955367215e+02  # 0x407DA874E79FE763
SB7 = -2.24409524465858183362e+01  # 0xC03670E242712D62


def _hi_word(x: float) -> int:
    return (struct.unpack(">Q", struct.pack(">d", x))[0] >> 32) & 0xFFFFFFFF


def _erfc1(x: float) -> float:  # |x| en [0,84375; 1,25)
    s = abs(x) - 1.0
    p = PA0 + s * (PA1 + s * (PA2 + s * (PA3 + s * (PA4 + s * (PA5 + s * PA6)))))
    q = 1.0 + s * (QA1 + s * (QA2 + s * (QA3 + s * (QA4 + s * (QA5 + s * QA6)))))
    return 1.0 - ERX - p / q


def _erfc2(ix: int, x: float) -> float:  # |x| en [0,84375; 28)
    if ix < 0x3FF40000:  # |x| < 1,25
        return _erfc1(x)
    x = abs(x)
    s = 1.0 / (x * x)
    if ix < 0x4006DB6D:  # |x| < 1/0,35
        r = RA0 + s * (RA1 + s * (RA2 + s * (RA3 + s * (RA4 + s * (RA5 + s * (RA6 + s * RA7))))))
        big_s = 1.0 + s * (SA1 + s * (SA2 + s * (SA3 + s * (SA4 + s * (SA5 + s * (SA6 + s * (SA7 + s * SA8)))))))
    else:
        r = RB0 + s * (RB1 + s * (RB2 + s * (RB3 + s * (RB4 + s * (RB5 + s * RB6)))))
        big_s = 1.0 + s * (SB1 + s * (SB2 + s * (SB3 + s * (SB4 + s * (SB5 + s * (SB6 + s * SB7))))))
    z = struct.unpack(">d", struct.pack(">Q", struct.unpack(">Q", struct.pack(">d", x))[0] & 0xFFFFFFFF00000000))[0]  # x con la parte baja en 0
    return math.exp(-z * z - 0.5625) * math.exp((z - x) * (z + x) + r / big_s) / x


def erfc_msun(x: float) -> float:
    """erfc(x) de fdlibm. Es el `erfc propio` de PROPUESTA §2.4."""
    ix = _hi_word(x)
    sign = ix >> 31
    ix &= 0x7FFFFFFF
    if ix >= 0x7FF00000:  # NaN, ±∞
        return 2.0 * sign + 1.0 / x if x == x else x
    if ix < 0x3FEB0000:  # |x| < 0,84375
        if ix < 0x3C700000:  # |x| < 2^-56
            return 1.0 - x
        z = x * x
        r = PP0 + z * (PP1 + z * (PP2 + z * (PP3 + z * PP4)))
        s = 1.0 + z * (QQ1 + z * (QQ2 + z * (QQ3 + z * (QQ4 + z * QQ5))))
        y = r / s
        if sign != 0 or ix < 0x3FD00000:  # x < 1/4
            return 1.0 - (x + x * y)
        return 0.5 - (x - 0.5 + x * y)
    if ix < 0x403C0000:  # |x| < 28
        return 2.0 - _erfc2(ix, x) if sign != 0 else _erfc2(ix, x)
    tiny = 2.2250738585072014e-308  # 2^-1022
    return 2.0 - tiny if sign != 0 else tiny * tiny


_erfc_vec = np.frompyfunc(erfc_msun, 1, 1)


def ndtr(x) -> np.ndarray:
    """Φ(x) = ½·erfc(−x/√2), vectorizada, con el erfc propio de fdlibm (`erfc_msun`)."""
    x = np.asarray(x, dtype=np.float64)
    return 0.5 * _erfc_vec(-x / _SQRT2).astype(np.float64)


def ndtr_s(x: float) -> float:
    if x == math.inf:
        return 1.0
    if x == -math.inf:
        return 0.0
    return 0.5 * erfc_msun(-x / _SQRT2)


def ndtri_s(p: float) -> float:
    return float(ndtri(np.array([p]))[0])


# ======================================================================================================================
# 3. Variables y marginales truncadas por la CDF (F9.2)
# ======================================================================================================================
INF = math.inf
P_MIN = math.nextafter(0.0, 1.0)  # 5e-324
ONE_MINUS = math.nextafter(1.0, 0.0)  # 1 − 2^-53
U_MIN = 1.0 / TWO53  # mínimo de to_unit
U_MAX = (TWO53 - 1.0) / TWO53  # máximo de to_unit
MASS_MIN = 1e-12  # F9.2: si F(b) − F(a) < 1e-12, InvalidModel

# F9.2.1: (inferior, superior, inferior_abierto, superior_abierto, texto). GSI: ver PROPUESTA §1 nota 1 (el contrato dice
# [5, 100]; el motor acepta [0, 100], strength.rs:636).
DOMAINS = {
    "unit_weight": (0.0, INF, True, False, "(0, ∞)"),  # strength.rs:760
    "cohesion": (0.0, INF, False, False, "[0, ∞)"),  # strength.rs:552
    "undrained_strength": (0.0, INF, False, False, "[0, ∞)"),  # strength.rs:578
    "friction_angle": (0.0, 89.0, False, False, "[0, 89]"),  # strength.rs:559 admite [0, 90)
    "ru": (0.0, 1.0, False, True, "[0, 1)"),  # strength.rs:778
    "strength_gradient": (-INF, INF, False, False, "(-∞, ∞)"),  # E19a.2: sin restricción de signo (strength.rs:585: solo finito)
    "ucs": (0.0, INF, True, False, "(0, ∞)"),  # strength.rs:629
    "gsi": (0.0, 100.0, False, False, "[0, 100]"),  # strength.rs:636
    "mi": (0.0, INF, True, False, "(0, ∞)"),  # strength.rs:643
    "disturbance": (0.0, 1.0, False, False, "[0, 1]"),  # strength.rs:650
    "kh": (0.0, 1.0, False, True, "[0, 1)"),  # loads.rs:859
    "piezometric_shift": (-INF, INF, False, False, "(-∞, ∞)"),  # sin dominio propio
}

# E19a.2: diez parámetros (el texto de E-07 los lista en este orden); `strength_gradient` es de `undrained`.
MATERIAL_PARAMS = ("unit_weight", "cohesion", "friction_angle", "ru", "undrained_strength", "strength_gradient", "ucs", "gsi", "mi",
                   "disturbance")
# §1.1 de la propuesta: parámetros por `model`
PARAMS_BY_MODEL = {
    "mohr_coulomb": ("unit_weight", "cohesion", "friction_angle", "ru"),
    "undrained": ("unit_weight", "undrained_strength", "strength_gradient"),
    "hoek_brown": ("unit_weight", "ucs", "gsi", "mi", "disturbance"),
    "shansep": ("unit_weight",),
    "barton_bandis": ("unit_weight",),
    "shear_normal": ("unit_weight",),
}


class InvalidModel(Exception):
    """`InvalidModel: <mensaje>` del motor (el prefijo lo pone `__str__`)."""

    def __init__(self, msg: str):
        super().__init__(msg)
        self.msg = msg

    def __str__(self) -> str:
        return f"InvalidModel: {self.msg}"


def _fmt(x: float) -> str:
    """Número como lo escribe `format!("{x}")` de Rust: los dígitos más cortos que lo recuperan, sin exponente (`1e-7` →
    `0.0000001`, `1e308` → un 1 con 308 ceros) y sin `.0` en los enteros (`30.0` → `30`)."""
    if isinstance(x, float) and math.isfinite(x):
        text = format(decimal.Decimal(repr(x)), "f")
        return text.rstrip("0").rstrip(".") if "." in text else text
    return repr(x)


LOGNORMAL_Q_BIG = 1e8  # de este q = sd/media en adelante, ln(1 + q²) se calcula como 2·ln q + ln1p(1/q²) (E19c.6)


def _lognormal_params(mean: float, sd: float) -> tuple[float, float] | None:
    """`(μ, s)` del logaritmo de una lognormal de media y desviación dadas: `s² = ln(1 + q²)` con `q = sd/media` y
    `μ = ln(media) − s²/2`. `q²` desborda desde `q = 1,3e154` y daba `s = ∞` y muestras de 0 para una distribución positiva
    (R-N-05, E19c.6): con `q` grande, `ln(1 + q²)` es `2·ln q + ln1p(1/q²)`. `None` si algún parámetro no es finito (solo
    puede ser `q = sd/media` desbordado: la distribución no se puede representar), que la validación convierte en E-12b."""
    q = sd / mean
    if not math.isfinite(q):
        return None
    if q > LOGNORMAL_Q_BIG:
        s2 = 2.0 * math.log(q) + math.log1p(1.0 / (q * q))  # q·q = ∞ da 1/∞ = 0
    else:
        s2 = math.log1p(q * q)
    s = math.sqrt(s2)
    mu = math.log(mean) - 0.5 * s2
    return (mu, s) if all(map(math.isfinite, (s2, s, mu))) else None


@dataclass
class Variable:
    """Una variable ya validada: la distribución con su valor del modelo y los límites efectivos [a, b]."""

    id: str
    index: int
    target: dict
    param: str  # clave de DOMAINS
    dist: str
    value: float  # valor del modelo = media (normal, lognormal), moda (triangular)
    sd_in: float | None  # sd de la entrada (normal, lognormal)
    min_in: float | None
    max_in: float | None
    source: str | None
    a: float = -INF  # límites efectivos tras intersectar [min, max] con el dominio
    b: float = INF
    # derivados
    sd: float = 0.0  # normal, lognormal: sd_in; uniform, triangular: la de la distribución sin truncar
    mu_ln: float = 0.0
    sig_ln: float = 0.0
    za: float = -INF  # extremos en el espacio normal estándar (normal y lognormal)
    zb: float = INF
    mass: float = 1.0  # F(b) − F(a)
    lost: float = 0.0  # 1 − mass (masa recortada)

    # ---- construcción -------------------------------------------------------------------------------------------
    def prepare(self) -> None:
        lo, hi, lo_open, hi_open, _ = DOMAINS[self.param]
        dom_a = math.nextafter(lo, INF) if (lo_open and lo > -INF) else lo
        dom_b = math.nextafter(hi, -INF) if (hi_open and hi < INF) else hi
        a = dom_a if self.min_in is None else max(self.min_in, dom_a)
        b = dom_b if self.max_in is None else min(self.max_in, dom_b)
        self.a, self.b = a, b
        m = self.value
        if self.dist == "normal":
            self.sd = self.sd_in
            self.za = (a - m) / self.sd if a > -INF else -INF
            self.zb = (b - m) / self.sd if b < INF else INF
            self.mass, self.lost = _std_mass(self.za, self.zb)
        elif self.dist == "lognormal":
            self.sd = self.sd_in
            # E-12b rechaza el par si no es finito, así que el respaldo no se usa en una variable validada
            self.mu_ln, self.sig_ln = _lognormal_params(m, self.sd) or (math.nan, math.nan)
            self.za = (math.log(a) - self.mu_ln) / self.sig_ln if a > 0.0 else -INF
            self.zb = (math.log(b) - self.mu_ln) / self.sig_ln if b < INF else INF
            self.mass, self.lost = _std_mass(self.za, self.zb)
        elif self.dist == "uniform":
            lo_, hi_ = self.min_in, self.max_in
            self.sd = (hi_ - lo_) / math.sqrt(12.0)
            self.mass = (min(b, hi_) - max(a, lo_)) / (hi_ - lo_)
            self.lost = 1.0 - self.mass
        else:  # triangular: min, moda = value, max
            lo_, hi_, mo = self.min_in, self.max_in, self.value
            ca, cb = lo_ - mo, hi_ - mo  # E19e.1: centrada en la moda (sin restar cuadrados grandes)
            self.sd = math.sqrt((ca * ca + cb * cb - ca * cb) / 18.0)
            self.mass = _tri_cdf(b, lo_, mo, hi_) - _tri_cdf(a, lo_, mo, hi_)
            self.lost = 1.0 - self.mass

    # ---- F⁻¹ restringida ----------------------------------------------------------------------------------------
    def ppf(self, u: np.ndarray) -> np.ndarray:
        """x = F⁻¹(F(a) + u·(F(b) − F(a))), con u en (0, 1). Sin rechazo ni recorte de masa."""
        u = np.clip(np.asarray(u, dtype=np.float64), U_MIN, U_MAX)
        a, b = self.a, self.b
        if self.dist in ("normal", "lognormal"):
            z = _trunc_std_normal(u, self.za, self.zb)
            x = self.value + self.sd * z if self.dist == "normal" else np.exp(self.mu_ln + self.sig_ln * z)
        elif self.dist == "uniform":
            lo_, hi_ = self.min_in, self.max_in
            a0, b0 = max(a, lo_), min(b, hi_)
            x = a0 + u * (b0 - a0)
        else:
            lo_, hi_, mo = self.min_in, self.max_in, self.value
            fa, fb = _tri_cdf(a, lo_, mo, hi_), _tri_cdf(b, lo_, mo, hi_)
            p = np.clip(fa + u * (fb - fa), 0.0, 1.0)
            x = _tri_ppf(p, lo_, mo, hi_)
        return np.minimum(np.maximum(x, a), b)

    # ---- media y desviación de la distribución truncada (F9.7, E19c.3) ------------------------------------------
    def effective_moments(self) -> tuple[float, float]:
        """Media y desviación de la marginal truncada, con fórmulas estables (E19c.3, R-N-02). Una ventana angosta no se puede
        calcular como `E[x²] − E[x]²`: cada marginal usa coordenadas centradas en la ventana.

        - normal y lognormal sin masa recortada (< 1e-12): los nominales (evita el ruido de 1e-14 de la fórmula cerrada);
        - ventana finita y angosta (`h ≤ 2` y `(|c| + 2s)·h ≤ 20`, con `c` y `h` el centro y el semiancho en el espacio normal
          estándar y `s = 0` para la normal): Gauss-Legendre de 24 puntos de la densidad centrada `exp(−c·t − t²/2)` en
          `[−h, h]`, la media como `(a + b)/2 + σ·E[t]` y la varianza como suma de cuadrados de desviaciones (la lognormal, con
          `expm1(s·t)` en vez de `e^{s·t}`: `X = √(ab)·e^{s·t}`);
        - normal ancha: la fórmula cerrada `m₁ = (φ(α) − φ(β))/Z`, `var = 1 + (αφ(α) − βφ(β))/Z − m₁²`, que ahí no cancela;
        - lognormal ancha con `s < 0,03`: la serie de la varianza de `e^{sZ̃}` hasta el orden 6 con los momentos centrales de la
          normal truncada (la cerrada cancela como `1/s²`); con `s ≥ 0,03`, la cerrada `E[Xᵏ] = e^{kμ + k²s²/2}·ΔΦ(·−ks)/Z`;
        - uniforme: `(a + b)/2` y `(b − a)/√12`; triangular: integrales polinómicas en coordenadas centradas en la ventana.
        """
        if self.dist in ("normal", "lognormal") and self.lost < MASS_MIN:
            return self.value, self.sd  # sin masa recortada: los nominales
        if self.dist == "normal":
            a, b, sd = self.a, self.b, self.sd
            za, zb = self.za, self.zb
            if math.isfinite(za) and math.isfinite(zb):
                h = (b - a) / (2.0 * sd)
                c = 0.5 * (za + zb)
                if h <= GL_H_NARROW and abs(c) * h <= GL_L_NARROW:
                    et, vt, _, _ = _gl_tilted(c, h, 0.0)
                    return 0.5 * (a + b) + sd * et, sd * math.sqrt(vt)
            m1, var = _normal_std_moments(za, zb)
            return self.value + sd * m1, sd * math.sqrt(max(var, 0.0))
        if self.dist == "lognormal":
            a, b, s, mu = self.a, self.b, self.sig_ln, self.mu_ln
            za, zb = self.za, self.zb
            if math.isfinite(za) and math.isfinite(zb) and s > 0.0:
                h = math.log1p((b - a) / a) / (2.0 * s)
                c = 0.5 * (za + zb)
                if h <= GL_H_NARROW and (abs(c) + 2.0 * s) * h <= GL_L_NARROW:
                    _, _, e1, vv = _gl_tilted(c, h, s)
                    xc = math.sqrt(a) * math.sqrt(b)  # e^{μ + s·c}: el centro geométrico de la ventana
                    return xc * (1.0 + e1), xc * math.sqrt(vv)
            if s < LOGNORMAL_SERIES_S:
                m1, mom = _normal_central_moments(za, zb)
                s2, s3 = s * s, s * s * s
                s4, s5, s6 = s3 * s, s3 * s * s, s3 * s3
                g = 1.0 + s2 * mom[2] / 2.0 + s3 * mom[3] / 6.0 + s4 * mom[4] / 24.0 + s5 * mom[5] / 120.0 + s6 * mom[6] / 720.0
                c2 = mom[2]
                c3 = mom[3]
                c4 = 7.0 * mom[4] / 12.0 - mom[2] * mom[2] / 4.0
                c5 = mom[5] / 4.0 - mom[2] * mom[3] / 6.0
                c6 = 31.0 * mom[6] / 360.0 - mom[2] * mom[4] / 24.0 - mom[3] * mom[3] / 36.0
                var_y = s2 * (c2 + s * (c3 + s * (c4 + s * (c5 + s * c6))))
                scale = math.exp(mu + s * m1)  # e^{μ + s·m₁}
                return scale * g, scale * math.sqrt(max(var_y, 0.0))
            z = self.mass
            def mk(k):
                num = _std_mass(za - k * s, zb - k * s)[0]
                return math.exp(k * mu + 0.5 * k * k * s * s) * num / z
            m1, m2 = mk(1), mk(2)
            return m1, math.sqrt(max(m2 - m1 * m1, 0.0))
        if self.dist == "uniform":
            a0, b0 = max(self.a, self.min_in), min(self.b, self.max_in)
            return 0.5 * (a0 + b0), (b0 - a0) / math.sqrt(12.0)
        lo_, hi_, mo = self.min_in, self.max_in, self.value
        return _tri_central(max(self.a, lo_), min(self.b, hi_), lo_, mo, hi_)


# Gauss-Legendre de 24 puntos (nodos de la raíz de P₂₄ y pesos 2/((1−x²)P₂₄′(x)²), con mpmath a 50 dígitos), de −1 a 1 en orden
# creciente. Los mismos 48 valores están en `sample.rs` (`GL_X`, `GL_W`); `m2_sample.rs` compara la suma de los pesos y las
# identidades exactas de cada polinomio hasta el grado 47.
_GL_X = (
    -0.9951872199970213, -0.9747285559713095, -0.9382745520027328, -0.8864155270044011, -0.820001985973903,
    -0.7401241915785544, -0.6480936519369755, -0.5454214713888396, -0.4337935076260451, -0.3150426796961634,
    -0.1911188674736163, -0.06405689286260563, 0.06405689286260563, 0.1911188674736163, 0.3150426796961634,
    0.4337935076260451, 0.5454214713888396, 0.6480936519369755, 0.7401241915785544, 0.820001985973903,
    0.8864155270044011, 0.9382745520027328, 0.9747285559713095, 0.9951872199970213,
)
_GL_W = (
    0.0123412297999872, 0.028531388628933663, 0.04427743881741981, 0.05929858491543678, 0.0733464814110803,
    0.08619016153195327, 0.09761865210411388, 0.10744427011596563, 0.1155056680537256, 0.12167047292780339,
    0.1258374563468283, 0.12793819534675216, 0.12793819534675216, 0.1258374563468283, 0.12167047292780339,
    0.1155056680537256, 0.10744427011596563, 0.09761865210411388, 0.08619016153195327, 0.0733464814110803,
    0.05929858491543678, 0.04427743881741981, 0.028531388628933663, 0.0123412297999872,
)
GL_H_NARROW = 2.0  # semiancho máximo (en σ) de la ventana que se integra con Gauss-Legendre
GL_L_NARROW = 20.0  # tope de (|c| + 2s)·h: con 24 puntos el error medido es < 1e-15 hasta 20 y 1e-12 en 30
LOGNORMAL_SERIES_S = 0.03  # σ del logaritmo bajo el cual la lognormal ancha usa la serie (la cerrada cancela como 1/s²)


def _gl_tilted(c: float, h: float, s: float) -> tuple[float, float, float, float]:
    """Densidad `w(t) ∝ exp(−c·t − t²/2)` en `[−h, h]` con Gauss-Legendre de 24 puntos. Devuelve `(E[t], Var[t], E1, V)` con
    `E1 = E[expm1(s·t)]` y `V = Var[expm1(s·t)]` (ceros con `s = 0`). Sumas secuenciales; las varianzas son sumas de cuadrados de
    desviaciones de la media, no `E[x²] − E[x]²`, y `expm1` evita perder `s·t` contra 1."""
    ts = [h * x for x in _GL_X]
    fs = [w * math.exp(-c * t - 0.5 * t * t) for w, t in zip(_GL_W, ts)]
    m0 = 0.0
    m1 = 0.0
    for f, t in zip(fs, ts):
        m0 += f
        m1 += f * t
    et = m1 / m0
    acc = 0.0
    for f, t in zip(fs, ts):
        d = t - et
        acc += f * d * d
    vt = acc / m0
    e1 = 0.0
    vv = 0.0
    if s > 0.0:
        gs = [math.expm1(s * t) for t in ts]
        acc = 0.0
        for f, g in zip(fs, gs):
            acc += f * g
        e1 = acc / m0
        acc = 0.0
        for f, g in zip(fs, gs):
            d = g - e1
            acc += f * d * d
        vv = acc / m0
    return et, vt, e1, vv


def _ipow(x: float, k: int) -> float:
    """`x**k` por multiplicaciones sucesivas (no por `pow` de la biblioteca: las dos implementaciones dan los mismos bits)."""
    r = 1.0
    for _ in range(k):
        r *= x
    return r


def _normal_std_moments(za: float, zb: float) -> tuple[float, float]:
    """Media y varianza de la normal estándar truncada a `[za, zb]` por la fórmula cerrada (ventana ancha)."""
    mass = _std_mass(za, zb)[0]
    pa, pb = _phi(za), _phi(zb)
    m1 = (pa - pb) / mass
    apa = za * pa if math.isfinite(za) else 0.0
    bpb = zb * pb if math.isfinite(zb) else 0.0
    return m1, 1.0 + (apa - bpb) / mass - m1 * m1


def _normal_central_moments(za: float, zb: float) -> tuple[float, list[float]]:
    """`m₁` y los momentos centrales `M₂…M₆` de la normal estándar truncada a `[za, zb]` (ventana ancha), de los momentos crudos
    por la recurrencia `μₙ = (n − 1)·μₙ₋₂ + (α^{n−1}φ(α) − β^{n−1}φ(β))/Z` y la expansión binomial `Mₙ = Σ C(n,k)(−m₁)ᵏ μₙ₋ₖ`.
    La cancelación crece como `α^{2n}·ε`, pero el término `n` pesa `sⁿ` en la serie de la lognormal."""
    mass = _std_mass(za, zb)[0]
    pa, pb = _phi(za), _phi(zb)

    def bnd(n: int) -> float:
        ta = _ipow(za, n - 1) * pa if math.isfinite(za) else 0.0
        tb = _ipow(zb, n - 1) * pb if math.isfinite(zb) else 0.0
        return ta - tb

    mu = [1.0, bnd(1) / mass]
    for n in range(2, 7):
        mu.append((n - 1) * mu[n - 2] + bnd(n) / mass)
    m1 = mu[1]
    mom = [1.0, 0.0]
    for n in range(2, 7):
        acc = 0.0
        for k in range(n + 1):
            acc += math.comb(n, k) * _ipow(-m1, k) * mu[n - k]
        mom.append(acc)
    return m1, mom


def _tri_central(a0: float, b0: float, lo: float, mo: float, hi: float) -> tuple[float, float]:
    """Media y desviación de la triangular `(lo, mo, hi)` truncada a `[a0, b0]`, en coordenadas centradas en la ventana
    (`ξ = x − (a0 + b0)/2`): en cada lado de la moda la densidad es `A + B·ξ` y los momentos de orden 0 a 2 salen de integrales
    de potencias de `ξ` sobre `[p, q]` escritas con el punto medio y el ancho (`w·mid`, `w·(mid² + w²/12)`, …), sin restar números
    del orden de `x` entre sí."""
    xr = 0.5 * (a0 + b0)
    pieces = []
    if mo > lo:  # tramo creciente: f = 2(x − lo)/((hi − lo)(mo − lo))
        p, q = max(a0, lo), min(b0, mo)
        if q > p:
            k = 2.0 / ((hi - lo) * (mo - lo))
            pieces.append((p - xr, q - xr, k * (xr - lo), k))
    if hi > mo:  # tramo decreciente: f = 2(hi − x)/((hi − lo)(hi − mo))
        p, q = max(a0, mo), min(b0, hi)
        if q > p:
            k = 2.0 / ((hi - lo) * (hi - mo))
            pieces.append((p - xr, q - xr, k * (hi - xr), -k))
    m0 = 0.0
    m1 = 0.0
    m2 = 0.0
    for p, q, a_, b_ in pieces:
        w = q - p
        mid = 0.5 * (p + q)
        i0 = w
        i1 = w * mid
        i2 = w * (mid * mid + w * w / 12.0)
        i3 = w * mid * (mid * mid + 0.25 * w * w)
        m0 += a_ * i0 + b_ * i1
        m1 += a_ * i1 + b_ * i2
        m2 += a_ * i2 + b_ * i3
    mean_c = m1 / m0
    var = m2 / m0 - mean_c * mean_c
    return xr + mean_c, math.sqrt(max(var, 0.0))


def _phi(z: float) -> float:
    """Densidad normal estándar (0 en ±∞)."""
    return 0.0 if not math.isfinite(z) else math.exp(-0.5 * z * z) / math.sqrt(2.0 * math.pi)


def _std_mass(za: float, zb: float) -> tuple[float, float]:
    """(Φ(zb) − Φ(za), 1 − eso), calculados en la cola que conserva la precisión (por simetría si za ≥ 0)."""
    if za >= 0.0:
        mass = ndtr_s(-za) - ndtr_s(-zb)
        return mass, 1.0 - mass
    mass = ndtr_s(zb) - ndtr_s(za)
    lost = ndtr_s(za) + ndtr_s(-zb) if zb > 0.0 else 1.0 - mass
    return mass, lost


def _trunc_std_normal(u: np.ndarray, za: float, zb: float) -> np.ndarray:
    """z = Φ⁻¹(Φ(za) + u·(Φ(zb) − Φ(za))). Si el intervalo está en la cola superior (za ≥ 0) se refleja, para no perder
    la masa pequeña contra 1 (cancelación): z = −Φ⁻¹(Φ(−zb) + (1 − u)·(Φ(−za) − Φ(−zb)))."""
    if za >= 0.0:
        pa, pb = ndtr_s(-zb), ndtr_s(-za)
        p = pa + (1.0 - u) * (pb - pa)
        return -ndtri(np.clip(p, P_MIN, ONE_MINUS))
    pa, pb = ndtr_s(za), ndtr_s(zb)
    p = pa + u * (pb - pa)
    return ndtri(np.clip(p, P_MIN, ONE_MINUS))


def _tri_cdf(x: float, lo: float, mo: float, hi: float) -> float:
    if x <= lo:
        return 0.0
    if x >= hi:
        return 1.0
    if x <= mo:
        return (x - lo) ** 2 / ((hi - lo) * (mo - lo))
    return 1.0 - (hi - x) ** 2 / ((hi - lo) * (hi - mo))


def _tri_ppf(p: np.ndarray, lo: float, mo: float, hi: float) -> np.ndarray:
    pc = (mo - lo) / (hi - lo)
    left = lo + np.sqrt(np.maximum(p * (hi - lo) * (mo - lo), 0.0))
    right = hi - np.sqrt(np.maximum((1.0 - p) * (hi - lo) * (hi - mo), 0.0))
    return np.where(p <= pc, left, right)


def _int_xp_lin(p: int, c0: float, c1: float, x0: float, x1: float) -> float:
    """∫ x^p (c0 + c1·x) dx entre x0 y x1."""
    def prim(x):
        return c0 * x ** (p + 1) / (p + 1) + c1 * x ** (p + 2) / (p + 2)
    return prim(x1) - prim(x0)


def _tri_moment(p: int, a: float, b: float, lo: float, mo: float, hi: float) -> float:
    """∫ x^p f(x) dx sobre [a, b] de la triangular (lo, mo, hi) (sin dividir por la masa)."""
    tot = 0.0
    if mo > lo:  # tramo creciente: f = 2(x − lo)/((hi − lo)(mo − lo))
        x0, x1 = max(a, lo), min(b, mo)
        if x1 > x0:
            k = 2.0 / ((hi - lo) * (mo - lo))
            tot += k * _int_xp_lin(p, -lo, 1.0, x0, x1)
    if hi > mo:  # tramo decreciente: f = 2(hi − x)/((hi − lo)(hi − mo))
        x0, x1 = max(a, mo), min(b, hi)
        if x1 > x0:
            k = 2.0 / ((hi - lo) * (hi - mo))
            tot += k * _int_xp_lin(p, hi, -1.0, x0, x1)
    return tot


# ======================================================================================================================
# 4. Cópula gaussiana, Monte Carlo, LHS e Iman-Conover (F9.4)
# ======================================================================================================================
def correlation_matrix(vars_: list[Variable], pairs: list[dict]) -> np.ndarray:
    n = len(vars_)
    idx = {v.id: v.index for v in vars_}
    R = np.eye(n)
    for p in pairs:
        i, j = idx[p["a"]], idx[p["b"]]
        R[i, j] = R[j, i] = float(p["rho"])
    return R


def cholesky(R: np.ndarray) -> np.ndarray | None:
    """Cholesky–Banachiewicz con suma secuencial. None si la matriz no es definida positiva."""
    n = R.shape[0]
    L = np.zeros((n, n))
    for i in range(n):
        for j in range(i + 1):
            s = 0.0
            for k in range(j):
                s += L[i, k] * L[j, k]
            if i == j:
                d = R[i, i] - s
                if not d > 0.0:
                    return None
                L[i, i] = math.sqrt(d)
            else:
                L[i, j] = (R[i, j] - s) / L[j, j]
    return L


def _lower_solve_rows(L: np.ndarray, S: np.ndarray) -> np.ndarray:
    """Para cada fila s de S resuelve L·w = s (sustitución hacia delante, suma secuencial). Devuelve W (misma forma)."""
    n = L.shape[0]
    W = np.empty_like(S)
    for i in range(n):
        acc = S[:, i].copy()
        for j in range(i):
            acc = acc - L[i, j] * W[:, j]
        W[:, i] = acc / L[i, i]
    return W


def _lower_mul_rows(L: np.ndarray, W: np.ndarray) -> np.ndarray:
    """Para cada fila w de W calcula L·w (suma secuencial en j creciente)."""
    n = L.shape[0]
    Z = np.empty_like(W)
    for i in range(n):
        acc = np.zeros(W.shape[0])
        for j in range(i + 1):
            acc = acc + L[i, j] * W[:, j]
        Z[:, i] = acc
    return Z


@dataclass
class Draw:
    """Una muestra de N filas: puntajes normales Z, uniformes U (de cada marginal) y valores X."""

    Z: np.ndarray
    U: np.ndarray
    X: np.ndarray


def draw_mc(vars_: list[Variable], R: np.ndarray, N: int, seed: int, k0: int = 0) -> Draw:
    """Monte Carlo con cópula gaussiana (F9.4): z = L·ε, ε_kj = Φ⁻¹(u(seed, k, j, NORMAL)), u = Φ(z), x por F⁻¹ truncada.
    Las filas k0..k0+N−1: cada fila depende solo de (seed, k, j), no de N."""
    n = len(vars_)
    L = cholesky(R)
    if L is None:
        raise InvalidModel("la matriz de correlación no es definida positiva")
    ks = np.arange(k0, k0 + N, dtype=np.uint64)
    eps = np.empty((N, n))
    for j in range(n):
        eps[:, j] = ndtri(u_np(seed, ks, j, STREAM_NORMAL))
    Z = _lower_mul_rows(L, eps)
    U = ndtr(Z)
    X = np.empty_like(U)
    for j, v in enumerate(vars_):
        X[:, j] = v.ppf(U[:, j])
    return Draw(Z, U, X)


def draw_lhs(vars_: list[Variable], R: np.ndarray, N: int, seed: int) -> Draw:
    """LHS (McKay, Beckman y Conover 1979) con jitter dentro del estrato e Iman-Conover (1982) sobre los puntajes de van der
    Waerden: u_kj = (σ_j(k) + v_kj)/N con v_kj = u(seed, k, j, JITTER), σ_j = π_j (Fisher-Yates) y, con correlación,
    σ_j = rango de la columna j de T = S·Q⁻ᵀ·Pᵀ (S: puntajes de π; Q Qᵀ = corr(S); P Pᵀ = R)."""
    n = len(vars_)
    perm = np.empty((N, n), dtype=np.int64)
    for j in range(n):
        perm[:, j] = fisher_yates(N, seed, j)
    sub = [j for j in range(n) if any(R[j, i] != 0.0 for i in range(n) if i != j)]
    if sub:
        if N <= len(sub) + 1:
            raise InvalidModel(
                f"latin_hypercube con correlaciones necesita más muestras que variables correlacionadas "
                f"({len(sub)} variables, samples = {N})")
        S = ndtri((perm[:, sub].astype(np.float64) + 1.0) / (N + 1.0))  # puntajes de van der Waerden de π_j(k)
        Cs = np.corrcoef(S, rowvar=False).reshape(len(sub), len(sub))
        Q = cholesky(Cs)
        P = cholesky(R[np.ix_(sub, sub)])
        if Q is None or P is None:
            raise InvalidModel(
                f"latin_hypercube con correlaciones necesita más muestras que variables correlacionadas "
                f"({len(sub)} variables, samples = {N})")
        T = _lower_mul_rows(P, _lower_solve_rows(Q, S))
        for c, j in enumerate(sub):
            order = np.argsort(T[:, c], kind="stable")
            ranks = np.empty(N, dtype=np.int64)
            ranks[order] = np.arange(N)
            perm[:, j] = ranks
    ks = np.arange(N, dtype=np.uint64)
    U = np.empty((N, n))
    for j in range(n):
        v = u_np(seed, ks, j, STREAM_JITTER)
        U[:, j] = np.clip((perm[:, j] + v) / N, U_MIN, U_MAX)
    Z = ndtri(U)
    X = np.empty_like(U)
    for j, var in enumerate(vars_):
        X[:, j] = var.ppf(U[:, j])
    return Draw(Z, U, X)


def pearson(x: np.ndarray, y: np.ndarray) -> float:
    xm, ym = x - x.mean(), y - y.mean()
    return float((xm * ym).sum() / math.sqrt((xm * xm).sum() * (ym * ym).sum()))


def _seq(x: np.ndarray) -> float:
    """Suma secuencial en orden de índice (`np.cumsum` acumula uno a uno; `np.sum` es por pares y no lo es)."""
    return float(np.cumsum(x)[-1]) if len(x) else 0.0


def pearson_matrix(X: np.ndarray) -> np.ndarray:
    """Matriz de correlación de Pearson de las columnas de X (N × n) con sumas secuenciales en orden de muestra y solo `+ − × ÷ √`
    (E19c.4): el motor da los mismos bits. Diagonal 1; si una columna es constante (varianza 0, la correlación no está definida) el
    par vale 0, para que todo número del informe sea finito."""
    m, n = X.shape
    mean = np.array([_seq(X[:, j]) / m for j in range(n)])
    D = X - mean
    cov = np.zeros((n, n))
    for a in range(n):
        for b in range(a, n):
            cov[a, b] = cov[b, a] = _seq(D[:, a] * D[:, b])
    R = np.eye(n)
    for a in range(n):
        for b in range(a + 1, n):
            va, vb = cov[a, a], cov[b, b]
            v = min(1.0, max(-1.0, cov[a, b] / (math.sqrt(va) * math.sqrt(vb)))) if (va > 0.0 and vb > 0.0) else 0.0
            R[a, b] = R[b, a] = v
    return R


def average_ranks(x: np.ndarray) -> np.ndarray:
    """Rangos (1 a N) de x con el rango promedio en un empate (E19c.4): orden por valor y, entre iguales, por posición (estable); un
    grupo de iguales en las posiciones ordenadas i..j toma (i + j)/2 + 1."""
    order = np.argsort(x, kind="stable")
    xs = x[order]
    ranks = np.empty(len(x))
    i = 0
    while i < len(x):
        j = i
        while j + 1 < len(x) and xs[j + 1] == xs[i]:
            j += 1
        ranks[order[i:j + 1]] = (i + j) / 2.0 + 1.0
        i = j + 1
    return ranks


def spearman_matrix(X: np.ndarray) -> np.ndarray:
    """Correlación de Spearman: Pearson de los rangos de cada columna, con rangos promedio en los empates."""
    return pearson_matrix(np.column_stack([average_ranks(X[:, j]) for j in range(X.shape[1])]))


def achieved_correlation(X: np.ndarray) -> dict:
    """`correlation_achieved` (E19c.4): las correlaciones de Pearson y de Spearman que tienen las muestras físicas X (N × n, válidas o
    no). El `rho` pedido es el de los puntajes normales de la cópula; con truncamiento o una marginal asimétrica los valores
    tienen otro (ρ = −0,9 con c y φ truncadas da Pearson −0,84)."""
    return {"pearson": pearson_matrix(X).tolist(), "spearman": spearman_matrix(X).tolist()}


# ======================================================================================================================
# 5. Estadísticos, PoF, β (F9.4)
# ======================================================================================================================
Z95 = 1.959963984540054  # Φ⁻¹(0,975)


def seq_sum(x: np.ndarray) -> float:
    """Suma secuencial en orden de índice (np.cumsum es una acumulación estricta; np.sum es por pares y no lo es)."""
    return float(np.cumsum(x)[-1]) if len(x) else 0.0


def mean_sd(F: np.ndarray) -> tuple[float, float]:
    """μ y σ (n − 1) de dos pasadas, ambas secuenciales."""
    n = len(F)
    mu = seq_sum(F) / n
    d = F - mu
    return mu, math.sqrt(seq_sum(d * d) / (n - 1))


def percentile7(sorted_x: np.ndarray, p: float) -> float:
    """Percentil tipo 7 de Hyndman y Fan (1996), Am. Statistician 50(4), 361-365: h = (n − 1)·p; interpolación lineal."""
    n = len(sorted_x)
    h = (n - 1) * p
    lo = int(math.floor(h))
    hi = min(lo + 1, n - 1)
    return float(sorted_x[lo] + (h - lo) * (sorted_x[hi] - sorted_x[lo]))


def histogram30(F: np.ndarray) -> tuple[float, float, list[int]]:
    """30 clases entre mínimo y máximo: clase = min(29, floor(30·(x − min)/(max − min))). Con max = min, todo en la clase 0."""
    lo, hi = float(F.min()), float(F.max())
    counts = [0] * 30
    if hi > lo:
        idx = np.minimum(np.floor(30.0 * (F - lo) / (hi - lo)).astype(np.int64), 29)
        for i in idx:
            counts[int(i)] += 1
    else:
        counts[0] = len(F)
    return lo, hi, counts


def wilson(k: int, n: int, z: float = Z95) -> tuple[float, float]:
    """Intervalo de Wilson (1927), JASA 22(158), 209-212; Brown, Cai y DasGupta (2001), Stat. Sci. 16(2), 101-133."""
    p = k / n
    den = 1.0 + z * z / n
    centre = (p + z * z / (2.0 * n)) / den
    half = z * math.sqrt(p * (1.0 - p) / n + z * z / (4.0 * n * n)) / den
    lo = 0.0 if k == 0 else max(0.0, centre - half)  # en k = 0 el límite inferior es exactamente 0
    hi = 1.0 if k == n else min(1.0, centre + half)
    return lo, hi


def beta_normal(mu: float, sd: float) -> float | None:
    return (mu - 1.0) / sd if sd > 0.0 else None


def beta_lognormal(mu: float, sd: float) -> float | None:
    """ln(μ/√(1+V²))/√ln(1+V²), V = σ/μ. Nulo si μ ≤ 0 (o σ = 0)."""
    if not (mu > 0.0 and sd > 0.0):
        return None
    v2 = (sd / mu) ** 2
    s2 = math.log1p(v2)
    return (math.log(mu) - 0.5 * math.log1p(v2)) / math.sqrt(s2)


def pof_from_beta(b: float | None) -> float | None:
    return None if b is None else ndtr_s(-b)


def se_pof(p: float, n: int) -> float:
    return math.sqrt(p * (1.0 - p) / n)


def _moments(F: np.ndarray) -> tuple[float, float, float, float]:
    """(μ, σ, asimetría γ, curtosis κ no exceso) muestrales, para el método delta."""
    mu, sd = mean_sd(F)
    d = (F - mu) / sd
    return mu, sd, float((d ** 3).mean()), float((d ** 4).mean())


def se_beta_normal(F: np.ndarray) -> float:
    """SE de β_N = (μ − 1)/σ por el método delta: Var ≈ (1 + β²(κ − 1)/4 − β·γ)/n (PROPUESTA §4)."""
    mu, sd, g, k = _moments(F)
    b = (mu - 1.0) / sd
    return math.sqrt(max(1.0 + b * b * (k - 1.0) / 4.0 - b * g, 0.0) / len(F))


def se_beta_lognormal(F: np.ndarray) -> float:
    """SE de β_LN por el método delta con el gradiente analítico respecto de (μ, σ) y la covarianza
    n·Σ = [[σ², γσ²/2], [γσ²/2, σ²(κ − 1)/4]] de (μ̂, σ̂)."""
    mu, sd, g, k = _moments(F)
    v = sd / mu
    s2 = math.log1p(v * v)
    dbs = -0.5 * math.log(mu) * s2 ** -1.5 - 0.25 * s2 ** -0.5  # ∂β/∂s2 con μ fija
    ds_dmu = -2.0 * v * v / (mu * (1.0 + v * v))
    ds_dsd = 2.0 * v / (mu * (1.0 + v * v))
    gm = 1.0 / (mu * math.sqrt(s2)) + dbs * ds_dmu
    gs = dbs * ds_dsd
    var = gm * gm * sd * sd + gs * gs * sd * sd * (k - 1.0) / 4.0 + 2.0 * gm * gs * g * sd * sd / 2.0
    return math.sqrt(max(var, 0.0) / len(F))


# ======================================================================================================================
# 6. Validación (F9.1, F9.2, F9.4, F9.6): los textos son los de PROPUESTA §6
# ======================================================================================================================
def _mat_index(model: dict, mid: str) -> int | None:
    for i, m in enumerate(model["materials"]):
        if m["id"] == mid:
            return i
    return None


def model_value(model: dict, target: dict) -> float | None:
    """El valor determinista del campo apuntado (F9.2): la media. None si el campo no existe y el formato no da omisión."""
    if "material" in target:
        m = model["materials"][_mat_index(model, target["material"])]
        p = target["param"]
        if p in ("cohesion", "friction_angle") and m["model"] == "mohr_coulomb" \
                and model.get("analysis", {}).get("strength_state") == "residual" and m.get("residual"):
            return float(m["residual"][p])  # bajo `residual`, el par que el análisis usa (strength.rs:789-795)
        v = m.get(p)
        if v is None:
            return 0.0 if p == "ru" else None
        return float(v)
    if "water" in target:
        return 0.0
    seis = model.get("analysis", {}).get("seismic")
    return float(seis["kh"]) if seis and seis.get("kh") is not None else 0.0


def target_key(t: dict) -> tuple:
    if "material" in t:
        return ("material", t["material"], t.get("param"))
    return ("water", t["water"]) if "water" in t else ("seismic", t.get("seismic"))


# Los espacios de `char::is_whitespace` de Rust (la propiedad Unicode White_Space): `str.strip()` de Python quita además U+001C a U+001F, y
# `trim()` de JavaScript quita U+FEFF y no U+0085, así que el motor, la referencia y la web comparten esta lista (E19d.8).
_RUST_WHITESPACE = "\t\n\x0b\x0c\r \x85\xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000"


def _rust_trim(text: str) -> str:
    """`str::trim()` de Rust: sin los espacios Unicode (White_Space) del inicio y del final."""
    return text.strip(_RUST_WHITESPACE)


def validate_probabilistic(model: dict) -> list[Variable]:
    """Valida `analysis.probabilistic` en el orden de PROPUESTA §6 y devuelve las variables listas (con `prepare()` hecho).
    Lanza `InvalidModel` con el primer error."""
    an = model.get("analysis", {})
    spec = an.get("probabilistic")
    if spec is None:
        raise InvalidModel("el modelo no trae analysis.probabilistic")
    if model.get("version") != "0.9":
        raise InvalidModel('analysis.probabilistic requiere version "0.9"')  # E-01
    vs = spec.get("variables") or []
    if not vs:
        raise InvalidModel("analysis.probabilistic.variables está vacío")  # E-02
    if spec.get("reliability") is None and spec.get("sensitivity") is None:
        raise InvalidModel("analysis.probabilistic requiere reliability, sensitivity o ambos")  # E-03
    out: list[Variable] = []
    seen: dict[tuple, str] = {}
    for i, v in enumerate(vs):
        vid = v.get("id", "")
        if vid == "" or _rust_trim(vid) != vid:  # E-04 (E19d.8): vacío o con espacios al inicio o al final
            raise InvalidModel(f"el id de la variable {i} está vacío o tiene espacios al inicio o al final")
        if any(o.id == vid for o in out):
            raise InvalidModel(f"id de variable duplicado: '{vid}'")  # E-04b
        t = v.get("target") or {}
        forms = [k for k in ("material", "water", "seismic") if t.get(k) is not None]
        if len(forms) != 1 or (forms[0] == "material") != (t.get("param") is not None):
            raise InvalidModel(
                f"la variable '{vid}' debe tener exactamente un target: {{material, param}}, {{water}} o {{seismic}}")  # E-05
        if forms[0] == "material":
            mi = _mat_index(model, t["material"])
            if mi is None:
                raise InvalidModel(f"la variable '{vid}' usa el material '{t['material']}', que no existe")  # E-06
            mat = model["materials"][mi]
            p = t["param"]
            if p not in MATERIAL_PARAMS:
                raise InvalidModel(
                    f"el parámetro '{p}' de la variable '{vid}' no admite variables aleatorias en la versión 0.9 "
                    f"(admite: {', '.join(MATERIAL_PARAMS)})")  # E-07
            if p not in PARAMS_BY_MODEL.get(mat["model"], ()):
                raise InvalidModel(
                    f"la variable '{vid}': el material '{mat['id']}' con model \"{mat['model']}\" no admite el parámetro '{p}'")  # E-08
            param = p
        elif forms[0] == "water":
            if t["water"] != "piezometric_shift":
                raise InvalidModel(f"la variable '{vid}': el target water solo admite \"piezometric_shift\"")  # E-09
            if not (model.get("water") or {}).get("piezometric_line"):
                raise InvalidModel(
                    f"la variable '{vid}': water.piezometric_shift requiere water.piezometric_line")  # E-09b
            param = "piezometric_shift"
        else:
            if t["seismic"] != "kh":
                raise InvalidModel(f"la variable '{vid}': el target seismic solo admite \"kh\"")  # E-09
            param = "kh"
        key = target_key(t)
        if key in seen:
            raise InvalidModel(f"las variables '{seen[key]}' y '{vid}' apuntan al mismo campo")  # E-10
        seen[key] = vid
        d = v.get("dist")
        sd, mn, mx = v.get("sd"), v.get("min"), v.get("max")
        if d in ("normal", "lognormal"):
            if sd is None:
                raise InvalidModel(f"la variable '{vid}' con dist \"{d}\" requiere el campo 'sd'")  # E-11
            if not (isinstance(sd, (int, float)) and math.isfinite(sd) and sd > 0.0):
                raise InvalidModel(f"la variable '{vid}': sd debe ser finita y > 0, no {_fmt(sd)}")  # E-11b
        elif d in ("uniform", "triangular"):
            if sd is not None:
                raise InvalidModel(f"la variable '{vid}' con dist \"{d}\" no admite el campo 'sd'")  # E-11
            for f, val in (("min", mn), ("max", mx)):
                if val is None:
                    raise InvalidModel(f"la variable '{vid}' con dist \"{d}\" requiere el campo '{f}'")  # E-11
        else:
            raise InvalidModel(f"la variable '{vid}' tiene una dist desconocida: \"{d}\"")
        for val in (mn, mx):
            if val is not None and not math.isfinite(val):
                raise InvalidModel(f"la variable '{vid}': min y max deben ser finitos")  # E-11c
        if mn is not None and mx is not None and not mn < mx:
            raise InvalidModel(f"la variable '{vid}': min debe ser menor que max ({_fmt(mn)} y {_fmt(mx)})")  # E-11c
        val = model_value(model, t)
        if val is None:  # no debería ocurrir tras E-08
            raise InvalidModel(f"la variable '{vid}': el campo apuntado no tiene valor en el modelo")
        if d == "lognormal" and not val > 0.0:
            raise InvalidModel(f"la variable '{vid}' es lognormal: el valor del modelo ({_fmt(val)}) debe ser > 0")  # E-12
        if d == "lognormal" and _lognormal_params(val, sd) is None:  # E-12b (E19c.6)
            raise InvalidModel(f"la variable '{vid}' es lognormal: la desviación ({_fmt(sd)}) es demasiado grande para la media "
                               f"({_fmt(val)})")
        lo, hi, lo_open, hi_open, text = DOMAINS[param]
        if (val < lo or (lo_open and val == lo)) or (val > hi or (hi_open and val == hi)):
            raise InvalidModel(
                f"la variable '{vid}': el valor del modelo ({_fmt(val)}) está fuera del dominio de {param}: {text}")  # E-13
        if (mn is not None and val < mn) or (mx is not None and val > mx):
            raise InvalidModel(
                f"la variable '{vid}': el valor del modelo ({_fmt(val)}) está fuera de [min, max] = "
                f"[{_fmt(mn) if mn is not None else '-∞'}, {_fmt(mx) if mx is not None else '∞'}]")  # E-13
        var = Variable(id=vid, index=i, target=t, param=param, dist=d, value=val, sd_in=sd, min_in=mn, max_in=mx,
                       source=v.get("source"))
        out.append(var)
    for var in out:
        var.prepare()
        if not var.mass >= MASS_MIN:
            raise InvalidModel(
                f"la truncación de la variable '{var.id}' deja una probabilidad nula (F(max) − F(min) < 1e-12)")  # E-14
    ids = [v.id for v in out]
    pairs = spec.get("correlations") or []
    seen_pairs: set = set()
    for i, p in enumerate(pairs):
        for side in ("a", "b"):
            if p[side] not in ids:
                raise InvalidModel(f"la correlación {i} nombra la variable '{p[side]}', que no existe")  # E-15
        if p["a"] == p["b"]:
            raise InvalidModel(f"la correlación {i} une la variable '{p['a']}' consigo misma")
        rho = p["rho"]
        if not (isinstance(rho, (int, float)) and math.isfinite(rho) and -1.0 < rho < 1.0):
            raise InvalidModel(f"la correlación {i} debe tener rho finito en (-1, 1), no {_fmt(rho)}")
        pk = frozenset((p["a"], p["b"]))
        if pk in seen_pairs:
            raise InvalidModel(
                f"el par ('{p['a']}', '{p['b']}') está repetido en analysis.probabilistic.correlations")
        seen_pairs.add(pk)
    if pairs:
        R = correlation_matrix(out, pairs)
        if cholesky(R) is None:
            lst = ", ".join(f"{p['a']}~{p['b']} = {_fmt(p['rho'])}" for p in pairs)
            raise InvalidModel(f"la matriz de correlación no es definida positiva (pares: {lst})")  # E-16
    rel = spec.get("reliability")
    if rel is not None:
        meth = rel.get("method")
        if meth == "taylor":
            for f in ("samples", "seed", "store_samples"):
                if rel.get(f) is not None:
                    raise InvalidModel(
                        f'analysis.probabilistic.reliability.{f} no se admite con method "taylor"')  # E-18
        n = rel.get("samples")
        if n is not None and not 10 <= n <= 100000:
            raise InvalidModel(f"analysis.probabilistic.reliability.samples debe estar en [10, 100000], no {n}")  # E-18b
        s = rel.get("seed")
        if s is not None and not 0 <= s <= 9007199254740991:
            raise InvalidModel(
                f"analysis.probabilistic.reliability.seed debe estar en [0, 9007199254740991], no {s}")  # E-19
        mode = rel.get("mode")
        if mode == "search_per_sample":
            if meth == "taylor":
                raise InvalidModel(
                    'analysis.probabilistic.reliability.mode "search_per_sample" no se admite con method "taylor"')  # E-17
            if an.get("search") is None:
                raise InvalidModel(
                    'analysis.probabilistic.reliability.mode "search_per_sample" requiere analysis.search')  # E-17
        if meth == "latin_hypercube" and pairs:
            nsub = len({x for p in pairs for x in (p["a"], p["b"])})
            if (n or 1000) <= nsub + 1:
                raise InvalidModel(
                    f"latin_hypercube con correlaciones necesita más muestras que variables correlacionadas "
                    f"({nsub} variables, samples = {n or 1000})")  # E-22
    sens = spec.get("sensitivity")
    if sens is not None:
        pts, span = sens.get("points"), sens.get("span_sd")
        if pts is not None and not (3 <= pts <= 101 and pts % 2 == 1):
            raise InvalidModel(f"analysis.probabilistic.sensitivity.points debe ser impar y estar en [3, 101], no {pts}")  # E-20
        if span is not None and not (math.isfinite(span) and 0.0 < span <= 5.0):
            raise InvalidModel(
                f"analysis.probabilistic.sensitivity.span_sd debe ser finito y estar en (0, 5], no {_fmt(span)}")
    return out


# ======================================================================================================================
# 7. Aplicar una muestra y evaluar F con el CLI en superficie fija
# ======================================================================================================================
OGS_CLI = os.path.expanduser("~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs")
CLI_VERSION = "0.8"  # el CLI v0.7.0 no lee "0.9": el modelo de cada muestra se escribe con la versión del formato que sí lee


class InvalidSample(Exception):
    """La muestra produce un material inválido (E19a.3): es una muestra fallida, no un error del documento. `cause` es la
    causa con la forma «estado: razón» de `failures` (aquí estado `invalid`)."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.cause = f"invalid: {reason}"


def apply_sample(model: dict, vars_: list[Variable], values) -> dict:
    """F9.2: copia el modelo y reemplaza el campo de cada variable. Material: el valor del campo (el CLI vuelve a resolver
    tan φ, mb, s, a por la misma ruta que el análisis determinista); `piezometric_shift`: suma a toda y de la línea; `kh`:
    `analysis.seismic.kh`. Quita `analysis.probabilistic` y sube la versión a la que lee el CLI.

    E19a.3 (γ y γsat): si el material declara `unit_weight_sat`, una variable sobre `unit_weight` desplaza `unit_weight_sat` en
    la misma cantidad (`x − γ`, la convención de cSlope); si el desplazado queda ≤ 0 lanza `InvalidSample("invalid_unit_weight_sat")`
    (la muestra es fallida)."""
    m = copy.deepcopy(model)
    m["version"] = CLI_VERSION
    m["analysis"].pop("probabilistic", None)
    residual = m["analysis"].get("strength_state") == "residual"
    for var, x in zip(vars_, values):
        x = float(x)
        t = var.target
        if "material" in t:
            mat = m["materials"][_mat_index(m, t["material"])]
            if var.param in ("cohesion", "friction_angle") and residual and mat.get("residual"):
                mat["residual"][var.param] = x
            else:
                if var.param == "unit_weight" and mat.get("unit_weight_sat") is not None:
                    sat = mat["unit_weight_sat"] + (x - mat["unit_weight"])  # desplazamiento = muestra − valor del modelo
                    if not sat > 0.0:
                        raise InvalidSample("invalid_unit_weight_sat")
                    mat["unit_weight_sat"] = sat
                mat[var.param] = x
        elif "water" in t:
            m["water"]["piezometric_line"] = [[px, py + x] for px, py in m["water"]["piezometric_line"]]
        else:
            seis = m["analysis"].get("seismic") or {}
            m["analysis"]["seismic"] = {"kh": x, "kv": seis.get("kv", 0.0)}
    return m


# E19b.4: el CLI serializa la razón del estado (`MethodResult.message`) dentro de `warnings`, después de las notas que la
# preceden (`lib.rs`: nota del agua, γw por omisión, carga fuera de la masa, notas de refuerzos, notas del rebanado E10a y
# avisos de la masa efectiva de una búsqueda) y antes de los avisos del estado. La causa de una fallida es el primer aviso
# que no es una de esas notas; `warnings[0]` era `truncated_mass` en el rajo (X51).
PRE_MESSAGE_NOTES = frozenset({
    "water_above_ground", "water_unit_weight_default", "load_outside_mass",
    "reinforcement_outside_mass", "reinforcement_compression_ignored", "structural_checks_not_covered",
    "reinforcement_active_compression", "truncated_mass", "truncated_driving_mass",
    "effective_width_below_min", "effective_ends_outside_range",
    # HA5 (E20r, lente Q, Q-1): la nota de documento de un material seco con unit_weight_sat, como en
    # `prob/run.rs::NOTES_BEFORE_THE_REASON`.
    "dry_unit_weight_sat_ignored",
})


def status_reason(warnings: list[str]) -> str:
    """La razón del estado de un método que no convergió: el primer aviso que no es una nota anterior a ella; vacía si no hay."""
    return next((w for w in warnings if w not in PRE_MESSAGE_NOTES), "")


class CliEvaluator:
    """Evalúa F = FS de un método sobre una superficie fija, llamando a `ogs analyze` (v0.7.0)."""

    def __init__(self, exe: str = OGS_CLI):
        self.exe = exe
        self.calls = 0
        d = os.environ.get("TMPDIR") or tempfile.gettempdir()
        self._fd, self._path = tempfile.mkstemp(suffix=".ogs.json", dir=d)
        os.close(self._fd)

    def close(self) -> None:
        try:
            os.remove(self._path)
        except OSError:
            pass

    def __del__(self):
        self.close()

    def run(self, model: dict) -> dict:
        with open(self._path, "w") as f:
            json.dump(model, f)
        self.calls += 1
        p = subprocess.run([self.exe, "analyze", self._path], capture_output=True, text=True, timeout=120)
        if p.returncode != 0:
            raise RuntimeError(p.stderr.strip() or p.stdout.strip())
        return json.loads(p.stdout)

    def deterministic(self, model: dict) -> dict:
        m = copy.deepcopy(model)
        m["version"] = CLI_VERSION
        m["analysis"].pop("probabilistic", None)
        return self.run(m)

    def fos_sample(self, model: dict, vars_: list[Variable], values, method: str,
                   surface: dict | None) -> tuple[float | None, str | None]:
        """`fos` de la muestra `values`: una muestra con material inválido (E19a.3) es fallida con su causa."""
        try:
            m = apply_sample(model, vars_, values)
        except InvalidSample as e:
            return None, e.cause
        return self.fos(m, method, surface)

    def fos(self, model: dict, method: str, surface: dict | None) -> tuple[float | None, str | None]:
        """(F, None) si la muestra es válida (Converged, finito, > 0); (None, causa) si no: causa = «estado: razón».
        `surface = None` es el modo `search_per_sample`: se conserva `analysis.search` y cada muestra repite la búsqueda."""
        m = copy.deepcopy(model)
        a = m["analysis"]
        a["methods"] = [method]
        if surface is not None:
            a.pop("search", None)
            a["surface"] = {"type": "polyline", "points": surface["points"]} if "points" in surface else \
                {"type": "circle", "xc": surface["xc"], "yc": surface["yc"], "r": surface["r"]}
        try:
            res = self.run(m)["results"][0]
        except RuntimeError as e:
            return None, "invalid: no_valid_surface"
        f = res["fos"]
        if res["status"] != "converged":
            return None, f"{res['status']}: {status_reason(res['warnings'])}".rstrip(": ")
        if f is None or not math.isfinite(f):
            return None, "converged: non_finite_fos"
        if not f > 0.0:
            return None, "converged: non_positive_fos"
        return float(f), None


# ======================================================================================================================
# 8. Monte Carlo y LHS, Taylor y sensibilidad
# ======================================================================================================================
def fixed_surfaces(model: dict, ev: CliEvaluator) -> list[tuple[str, dict, dict]]:
    """F9.4 `fixed_surface`: la superficie del informe determinista de cada método (la crítica de la búsqueda, calculada una
    vez con el modelo en la media; o `analysis.surface`). Devuelve (método, superficie del informe, informe del método)."""
    rep = ev.deterministic(model)
    return [(r["method"], r["surface"], r) for r in rep["results"]]


def run_samples(model, vars_, X, method, surface, ev):
    """F de cada fila de X sobre la superficie fija. Devuelve (F con NaN en las fallidas, causas)."""
    F = np.full(len(X), np.nan)
    why: list[str | None] = [None] * len(X)
    for k in range(len(X)):
        f, cause = ev.fos_sample(model, vars_, X[k], method, surface)
        if f is None:
            why[k] = cause
        else:
            F[k] = f
    return F, why


def _failures(causes: dict) -> list[dict]:
    """Fallidas por causa, «estado: razón» → {status, reason, count}, ordenadas por (estado, razón)."""
    out = []
    for c, n in sorted(causes.items()):
        st, _, why = c.partition(": ")
        out.append({"status": st, "reason": why, "count": n})
    return out


def reliability_stats(F: np.ndarray, why: list, X: np.ndarray, vars_, store: bool) -> dict:
    """Estadísticos, PoF y β de las muestras válidas (en orden de índice) y notas/avisos (F9.4, F9.7)."""
    N = len(F)
    ok = ~np.isnan(F)
    Fv = F[ok]
    nv, nf = int(ok.sum()), int((~ok).sum())
    causes: dict[str, int] = {}
    for w in why:
        if w:
            causes[w] = causes.get(w, 0) + 1
    out: dict = {"n_valid": nv, "n_failed": nf,
                 "failures": _failures(causes), "warnings": []}
    if nf > 0.01 * N:
        out["warnings"].append("probabilistic_failed_samples")
    if nv < 2:
        out["status"], out["message"] = "not_converged", "prob_no_valid_samples"
    else:
        out["status"] = "converged"
        mu, sd = mean_sd(Fv)
        if Fv.min() == Fv.max():  # FS constante (todos idénticos): σ = 0 exacto, β nulo con nota (PROPUESTA §9, decisión 12)
            sd = 0.0
            out["warnings"].append("prob_constant_fos")
        s = np.sort(Fv)
        out["fos"] = {"mean": mu, "sd": sd, "min": float(s[0]), "max": float(s[-1]),
                      "p5": percentile7(s, 0.05), "p50": percentile7(s, 0.50), "p95": percentile7(s, 0.95)}
        k = int((Fv < 1.0).sum())
        lo, hi = wilson(k, nv)
        pof = {"count": k, "value": k / nv, "ci_low": lo, "ci_high": hi}
        if k == 0:
            pof["upper_bound"] = 3.0 / nv  # regla de tres
            out["warnings"].append("pof_zero_count")
        elif k < 10:
            out["warnings"].append("pof_few_failures")
        if nf > 0:
            # E19b.1 y E19b.3: con fallidas, la PoF entre contarlas como seguras y como fallas, sobre las N pedidas; aviso
            # cuando contarlas como fallas podría al menos duplicarla (o pof = 0).
            high = (k + nf) / N
            pof["bounds"] = {"low": k / N, "high": high}
            if k == 0 or high >= 2.0 * pof["value"]:
                out["warnings"].append("pof_failed_sensitive")
        out["pof"] = pof
        bn, bl = beta_normal(mu, sd), beta_lognormal(mu, sd)
        out["beta"] = {"normal": bn, "lognormal": bl, "pof_normal": pof_from_beta(bn), "pof_lognormal": pof_from_beta(bl)}
        h0, h1, cnt = histogram30(Fv)
        out["histogram"] = {"min": h0, "max": h1, "counts": cnt}
    if store:
        out["samples"] = {"variables": [v.id for v in vars_], "values": X.tolist(),
                          "fos": [None if np.isnan(f) else float(f) for f in F], "failure": why}
    return out


def failures_seen_by(this: int, names: list[str], Fs: list[np.ndarray]) -> list[dict]:
    """E19b.2: de las muestras fallidas del método `this`, por cada otro método, cuántas convergieron en él y en cuántas dio
    F < 1. Vacío sin fallidas o con un solo método."""
    failed = np.isnan(Fs[this])
    out = []
    if not failed.any():
        return out
    for j, name in enumerate(names):
        if j == this:
            continue
        seen = Fs[j][failed]
        seen = seen[~np.isnan(seen)]
        out.append({"method": name, "n_converged": int(seen.size), "n_below_one": int((seen < 1.0).sum())})
    return out


TAYLOR_MEAN_SHIFT = 0.05  # taylor_not_at_mean: la media efectiva se aparta del valor del modelo más de esta fracción de σ efectiva…
TAYLOR_SD_RATIO = 0.9  # …o σ efectiva es menor que esta fracción de la nominal
TAYLOR_SENSITIVE_MIN_POF = 1e-3  # taylor_distribution_sensitive (E19e.2): la mayor de Φ(−β_N), Φ(−β_LN) es al menos esto…
TAYLOR_SENSITIVE_REL_DIFF = 0.10  # …y difieren en más de esta fracción de la mayor


def taylor_not_at_mean(vars_: list[Variable]) -> list[dict]:
    """E19c.2: las variables cuya distribución muestreada tiene otra media o desviación que las que usa Taylor (truncamiento o
    marginal asimétrica): `|media_ef − valor| > 0,05·σ_ef` o `σ_ef < 0,9·σ_nominal`, con la media y σ efectivas."""
    out = []
    for v in vars_:
        em, es = v.effective_moments()
        if abs(em - v.value) > TAYLOR_MEAN_SHIFT * es or es < TAYLOR_SD_RATIO * v.sd:
            out.append({"variable": v.id, "value": v.value, "sd": v.sd, "effective_mean": em, "effective_sd": es})
    return out


def taylor(model, vars_, R, method, surface, ev) -> dict:
    """FOSM de Duncan (2000), evaluado en los valores del modelo (E19c.2): 2n + 1 evaluaciones sobre la superficie fija.
    ΔFᵢ/2 = σᵢ·(F⁺ − F⁻)/(h⁺ + h⁻) con los pasos h recortados al dominio (con h = σ es (F(μ+σ) − F(μ−σ))/2);
    σ_F² = Σᵢⱼ ρᵢⱼ·(ΔFᵢ/2)(ΔFⱼ/2); el centro es F(valores del modelo), `fos.at_model_values` (no es una media: solo lo es donde las
    distribuciones son simétricas y sin truncar). Con alguna evaluación fallida: `taylor_evaluation_failed` (E19c.5), con la causa,
    el recuento y cuál evaluación falló."""
    n = len(vars_)
    mean = np.array([v.value for v in vars_])
    evals = 1
    f0, c0 = ev.fos_sample(model, vars_, mean, method, surface)
    terms = []
    failed: dict[str, int] = {}
    failed_evals: list[dict] = []
    if f0 is None:
        failed[c0] = failed.get(c0, 0) + 1
        failed_evals.append({"direction": "model_values", "cause": c0})
    half = np.zeros(n)
    for i, v in enumerate(vars_):
        hp = min(v.sd, v.b - v.value)
        hm = min(v.sd, v.value - v.a)
        res = []
        for direction, sgn, h in (("plus", +1, hp), ("minus", -1, hm)):
            x = mean.copy()
            x[i] = v.value + sgn * h
            if h == 0.0:
                f, c = f0, c0  # el valor del modelo en el borde del dominio: ese lado es F(valores), no una evaluación propia
            else:
                evals += 1
                f, c = ev.fos_sample(model, vars_, x, method, surface)
                if f is None:
                    failed[c] = failed.get(c, 0) + 1
                    failed_evals.append({"variable": v.id, "direction": direction, "cause": c})
            res.append(f)
        fp, fm = res
        if fp is not None and fm is not None and hp + hm > 0.0:
            half[i] = v.sd * (fp - fm) / (hp + hm)
        terms.append({"variable": v.id, "fos_plus": fp, "fos_minus": fm, "step_plus": hp, "step_minus": hm,
                      "half_delta": float(half[i])})
    out = {"n_valid": evals - sum(failed.values()), "n_failed": sum(failed.values()),
           "failures": _failures(failed), "warnings": []}
    if failed:
        out["status"], out["message"] = "not_converged", "taylor_evaluation_failed"
        out["failed_evaluations"] = failed_evals
        return out
    var_f = 0.0
    for i in range(n):
        for j in range(n):
            var_f += R[i, j] * half[i] * half[j]
    sd_f = math.sqrt(max(var_f, 0.0))
    not_at_mean = taylor_not_at_mean(vars_)
    if not_at_mean:
        out["warnings"].append("taylor_not_at_mean")
    if sd_f == 0.0:
        out["warnings"].append("prob_constant_fos")
    bn, bl = beta_normal(f0, sd_f), beta_lognormal(f0, sd_f)
    pn, pl = pof_from_beta(bn), pof_from_beta(bl)
    if pn is not None and pl is not None:  # E19e.2: la forma supuesta de la distribución del FS domina el resultado
        big = max(pn, pl)
        if big >= TAYLOR_SENSITIVE_MIN_POF and abs(pn - pl) / big > TAYLOR_SENSITIVE_REL_DIFF:
            out["warnings"].append("taylor_distribution_sensitive")
    out.update({"status": "converged", "fos": {"at_model_values": f0, "sd": sd_f},
                "beta": {"normal": bn, "lognormal": bl, "pof_normal": pof_from_beta(bn), "pof_lognormal": pof_from_beta(bl)},
                "taylor": {"fos_at_model_values": f0, "sd": sd_f, "terms": terms,
                           **({"not_at_mean": not_at_mean} if not_at_mean else {})}})
    return out


def sensitivity(model, vars_, method, surface, ev, points: int, span_sd: float) -> list[dict]:
    """F9.6: barrido de `points` valores equiespaciados entre máx(a, μ − span·σ) y mín(b, μ + span·σ) (uniform y triangular:
    entre min y max), con las demás variables en la media. Ordenado por swing descendente."""
    mean = np.array([v.value for v in vars_])
    res = []
    for i, v in enumerate(vars_):
        if v.dist in ("uniform", "triangular"):
            lo, hi = max(v.a, v.min_in), min(v.b, v.max_in)
        else:
            lo, hi = max(v.a, v.value - span_sd * v.sd), min(v.b, v.value + span_sd * v.sd)
        vals = [lo + (hi - lo) * t / (points - 1) for t in range(points)]
        vals[-1] = hi
        fos: list = []
        why: list = []
        for x in vals:
            xs = mean.copy()
            xs[i] = x
            f, c = ev.fos_sample(model, vars_, xs, method, surface)
            fos.append(f)
            why.append(c)
        fl, fh = fos[0], fos[-1]
        res.append({"variable": v.id, "values": vals, "fos": fos, "failure": why, "fos_at_low": fl, "fos_at_high": fh,
                    "swing": None if fl is None or fh is None else abs(fh - fl)})
    res.sort(key=lambda r: (r["swing"] is None, -(r["swing"] or 0.0)))  # estable: empates en orden de entrada
    return res


# ======================================================================================================================
# 9. El informe completo (F9.7)
# ======================================================================================================================
def variable_out(v: Variable) -> dict:
    em, es = v.effective_moments()
    d = {"id": v.id, "target": v.target, "dist": v.dist, "value": v.value, "sd": v.sd,
         "effective_mean": em, "effective_sd": es, "truncated": bool(v.lost >= 1e-6)}
    if math.isfinite(v.a):
        d["lower"] = v.a
    if math.isfinite(v.b):
        d["upper"] = v.b
    return d


def probabilistic(model: dict, ev: CliEvaluator | None = None, vars_: list[Variable] | None = None) -> dict:
    """`AnalysisReport.probabilistic` de F9.7 con la forma de PROPUESTA §5.2. `model` con analysis.probabilistic y version 0.9."""
    vars_ = vars_ or validate_probabilistic(model)
    spec = model["analysis"]["probabilistic"]
    pairs = spec.get("correlations") or []
    R = correlation_matrix(vars_, pairs)
    own = ev is None
    ev = ev or CliEvaluator()
    try:
        warnings = []
        if any(v.source is None and "material" in v.target for v in vars_):
            warnings.append("variables_without_source")
        if any(v.lost >= 1e-6 for v in vars_):
            warnings.append("prob_truncated_variables")
        rep: dict = {"variables": [variable_out(v) for v in vars_], "correlation": R.tolist(), "warnings": warnings}
        surfaces = fixed_surfaces(model, ev)
        rel = spec.get("reliability")
        if rel is not None:
            meth, mode = rel["method"], rel.get("mode") or "fixed_surface"
            N, seed, store = rel.get("samples") or 1000, rel.get("seed") or 0, bool(rel.get("store_samples"))
            ro: dict = {"method": meth}
            if meth != "taylor":
                ro.update({"mode": mode, "samples": N, "seed": seed})
                draw = (draw_mc if meth == "monte_carlo" else draw_lhs)(vars_, R, N, seed)
            if meth != "taylor" and pairs:
                ro["correlation_achieved"] = achieved_correlation(draw.X)  # E19c.4: sobre todas las muestras físicas
            ro["results"] = []
            Fs: list[np.ndarray] = []
            for name, surf, _ in surfaces:
                if meth == "taylor":
                    r = taylor(model, vars_, R, name, surf, ev)
                else:
                    # `search_per_sample`: la superficie de cada muestra es la de su propia búsqueda (surface=None al CLI)
                    F, why = run_samples(model, vars_, draw.X, name, None if mode == "search_per_sample" else surf, ev)
                    r = reliability_stats(F, why, draw.X, vars_, store)
                    Fs.append(F)
                ro["results"].append({"method": name, "surface": surf, **r})
            if meth != "taylor":
                # E19b.2: lo que ven los otros métodos en las fallidas de cada uno (solo con fallidas y más de un método)
                names = [name for name, _, _ in surfaces]
                for i, res in enumerate(ro["results"]):
                    seen = failures_seen_by(i, names, Fs)
                    if seen:
                        res["failures_seen_by"] = seen
            rep["reliability"] = ro
        sens = spec.get("sensitivity")
        if sens is not None:
            pts, span = sens.get("points") or 11, sens.get("span_sd") or 2.0
            rep["sensitivity"] = {"points": pts, "span_sd": span, "results": [
                {"method": name, "surface": surf, "variables": sensitivity(model, vars_, name, surf, ev, pts, span)}
                for name, surf, _ in surfaces]}
        return rep
    finally:
        if own:
            ev.close()
