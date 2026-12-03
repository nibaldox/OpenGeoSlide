"""s14 · Momentos efectivos estables (E19c.3, R-N-02): `ref_prob.Variable.effective_moments` contra la referencia independiente
`crates/ogs-core/tests/data/m2/moments_hp.json` (cuadratura de scipy centrada en la ventana y racionales exactos; la genera
`gen_moments_hp.py`, sin código del producto), en las cuatro marginales, ventanas de ancho relativo 1e-2 a 1e-7, colas hasta
|z| = 30 y soportes que recorta el dominio. Criterio de E19c.3: media a 1e-9 relativo (a `max(|media|, sd)`: una ventana centrada
en 0 tiene media casi 0) y σ a 1e-6 relativo. Se imprime también, para las ventanas de la revisión RM2 (lente N), lo que daba la
fórmula de E19a (copiada aquí tal cual: `E[x²] − E[x]²`) frente a la nueva y a la exacta."""
import json
import math
import os
import struct

from common import REPO, rp

PATH = os.path.join(REPO, "crates", "ogs-core", "tests", "data", "m2", "moments_hp.json")
MEAN_REL, SD_REL = 1e-9, 1e-6


def f64(h):
    return None if h is None else struct.unpack(">d", bytes.fromhex(h))[0]


TARGETS = {"piezometric_shift": {"water": "piezometric_shift"}, "kh": {"seismic": "kh"}}


def variable_of(c):
    param = c["param"]
    v = rp.Variable(id="v", index=0, target=TARGETS.get(param, {"material": "m", "param": param}), param=param,
                    dist=c["dist"], value=f64(c["value"]), sd_in=f64(c["sd"]), min_in=f64(c["min"]), max_in=f64(c["max"]),
                    source=None)
    v.prepare()
    return v


def old_effective_moments(v):
    """La fórmula de E19a (antes de E19c.3), tal cual estaba en ref_prob.py."""
    if v.dist in ("normal", "lognormal") and v.lost < 1e-12:
        return v.value, v.sd
    if v.dist == "normal":
        al, be, z = v.za, v.zb, v.mass
        pa, pb = rp._phi(al), rp._phi(be)
        m1 = (pa - pb) / z
        apa = al * pa if math.isfinite(al) else 0.0
        bpb = be * pb if math.isfinite(be) else 0.0
        var = 1.0 + (apa - bpb) / z - m1 * m1
        return v.value + v.sd * m1, v.sd * math.sqrt(max(var, 0.0))
    if v.dist == "lognormal":
        s, mu, z = v.sig_ln, v.mu_ln, v.mass

        def mk(k):
            num = rp._std_mass(v.za - k * s, v.zb - k * s)[0]
            return math.exp(k * mu + 0.5 * k * k * s * s) * num / z

        m1, m2 = mk(1), mk(2)
        return m1, math.sqrt(max(m2 - m1 * m1, 0.0))
    if v.dist == "uniform":
        a0, b0 = max(v.a, v.min_in), min(v.b, v.max_in)
        return 0.5 * (a0 + b0), (b0 - a0) / math.sqrt(12.0)
    lo_, hi_, mo = v.min_in, v.max_in, v.value
    a0, b0 = max(v.a, lo_), min(v.b, hi_)
    m0 = rp._tri_moment(0, a0, b0, lo_, mo, hi_)
    m1 = rp._tri_moment(1, a0, b0, lo_, mo, hi_) / m0
    m2 = rp._tri_moment(2, a0, b0, lo_, mo, hi_) / m0
    return m1, math.sqrt(max(m2 - m1 * m1, 0.0))


def errors(em, es, want_m, want_s):
    return abs(em - want_m) / max(abs(want_m), want_s), abs(es - want_s) / want_s


with open(PATH) as fh:
    data = json.load(fh)
cases = data["cases"]
print(f"== {len(cases)} ventanas contra la referencia independiente (moments_hp.json) ==")
worst = {}
bad_new = bad_old = 0
for c in cases:
    v = variable_of(c)
    want_m, want_s = f64(c["mean"]), f64(c["sd_eff"])
    em, es = errors(*v.effective_moments(), want_m, want_s)
    om, os_ = errors(*old_effective_moments(v), want_m, want_s)
    w = worst.setdefault(c["dist"], [0.0, 0.0, 0.0, 0.0, 0])
    w[0], w[1] = max(w[0], em), max(w[1], es)
    w[2], w[3] = max(w[2], om if math.isfinite(om) else 1e300), max(w[3], os_ if math.isfinite(os_) else 1e300)
    w[4] += 1
    bad_new += not (em <= MEAN_REL and es <= SD_REL)
    bad_old += not (om <= MEAN_REL and os_ <= SD_REL)
print(f"   {'marginal':<11} {'ventanas':>8}   {'peor error de la media':>24}   {'peor error de σ':>20}")
print(f"   {'':<11} {'':>8}   {'E19a':>11} {'E19c':>12}   {'E19a':>9} {'E19c':>10}")
for dist in ("normal", "lognormal", "uniform", "triangular"):
    w = worst[dist]
    print(f"   {dist:<11} {w[4]:>8}   {w[2]:>11.1e} {w[0]:>12.1e}   {w[3]:>9.1e} {w[1]:>10.1e}")
print(f"   fuera de la tolerancia (media {MEAN_REL:g}, σ {SD_REL:g}): E19a {bad_old} de {len(cases)}; E19c {bad_new} de {len(cases)}")
assert bad_new == 0

print()
print("== Las ventanas de la revisión (lente N): media y σ efectivas, E19a → E19c, y la exacta ==")
print(f"   {'caso':<42} {'σ E19a':>12} {'σ E19c':>12} {'σ exacta':>12}   {'media E19c':>12}")
lens = [c for c in cases if "lens" in c["name"]] + [c for c in cases if c["name"].startswith("uniform [49.99999")
                                                     or c["name"].startswith("triangular (49.99999")
                                                     or c["name"].startswith("triangular (0.0, 50.0, 55.0")
                                                     or c["name"].startswith("uniform [0.0, 55.0")]
for c in lens:
    v = variable_of(c)
    em, es = v.effective_moments()
    om, os_ = old_effective_moments(v)
    print(f"   {c['name']:<42} {os_:>12.6g} {es:>12.6g} {f64(c['sd_eff']):>12.6g}   {em:>12.8g}")
