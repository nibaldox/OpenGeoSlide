"""X57 · AG-2 (desembalse rápido): biblioteca del prototipo en Python.

Contiene: el ejecutor del CLI del candidato, un resolvedor Bishop que replica `methods/bishop.rs` (mismo orden de
operaciones: el FS coincide con el del CLI sobre las mismas dovelas), y las etapas de desembalse (USACE 1970 y DWW
de 3 etapas, EM 1110-2-1902 apéndice G). No toca el repo: solo llama al binario ya compilado.
"""
import json
import math
import os
import subprocess
import tempfile

HOME = os.path.expanduser("~")
TMPDIR = os.environ.get("TMPDIR", os.path.join(HOME, ".hermes/profiles/open-geoslide/cache/scratch"))
OGS = os.path.join(HOME, "archivos/opengeoslide-wt/_coord-bin/cand-30805243/ogs")
REPO = os.path.join(HOME, "archivos/opengeoslide-wt/ag-int")

NO_DRIVING_FRACTION = 1e-6
FOS_MAX = 1e3
ADM_MARGIN = 1e-6
FOS_FLOOR = 1e-9
M_ALPHA_POLE = 1e-9


# --------------------------------------------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------------------------------------------
_work = tempfile.mkdtemp(prefix="x57_", dir=TMPDIR)
_counter = [0]


def ogs_analyze(model, keep=False):
    """Corre `ogs analyze` sobre un documento y devuelve el informe (dict). Lanza si el CLI falla."""
    _counter[0] += 1
    path = os.path.join(_work, f"m{_counter[0]}.ogs.json")
    with open(path, "w") as fh:
        json.dump(model, fh)
    p = subprocess.run([OGS, "analyze", path], capture_output=True, text=True, timeout=120)
    if not keep:
        try:
            os.remove(path)
        except OSError:
            pass
    if p.returncode != 0 and not p.stdout.strip():
        raise RuntimeError(f"ogs fallo: {p.stderr[:300]}")
    return json.loads(p.stdout)


def cli_slices(model, method="bishop"):
    """Dovelas (lista de dicts) del método pedido, y el resultado del CLI."""
    m = json.loads(json.dumps(model))
    m["analysis"]["methods"] = [method]
    rep = ogs_analyze(m)
    res = rep["results"][0]
    return res.get("slices") or [], res


# --------------------------------------------------------------------------------------------------------------
# Bishop (réplica de crates/ogs-core/src/methods/bishop.rs, sin refuerzos pasivos)
# --------------------------------------------------------------------------------------------------------------
def total_weight(s):
    return s["weight"] + s["weight_extra"]


def driving_term(s):
    return total_weight(s) * math.sin(s["alpha"]) + s["driving_extra"]


def is_inert(s):
    return s["weight"] == 0.0 and s["cohesion"] == 0.0 and s["tan_phi"] == 0.0


def m_alpha(s, fos):
    return math.cos(s["alpha"]) + math.sin(s["alpha"]) * s["tan_phi"] / fos


def start_fos(slices):
    num = 0.0
    den = 0.0
    for s in slices:
        if is_inert(s):
            continue
        sin, cos = math.sin(s["alpha"]), math.cos(s["alpha"])
        w = total_weight(s)
        num += s["cohesion"] * s["base_length"] + (w * cos - s["pore_pressure"] * s["base_length"]) * s["tan_phi"]
        den += w * sin + s["driving_extra"]
    try:
        f = num / den
    except ZeroDivisionError:
        return 1.0
    if math.isfinite(f) and f > 0.0:
        return max(f, 0.1)
    return 1.0


def lower_bound(slices, min_m):
    bound = 0.0
    for s in slices:
        if is_inert(s) or not s["alpha"] < 0.0:
            continue
        sin, cos = math.sin(s["alpha"]), math.cos(s["alpha"])
        if cos <= min_m:
            if s["tan_phi"] > 0.0:
                return None
            continue
        bound = max(bound, -sin * s["tan_phi"] / (cos - min_m))
    return bound


def lacks_driving(slices):
    total_w = sum(s["weight"] for s in slices)
    driving = sum(driving_term(s) for s in slices)
    return (not (math.isfinite(total_w) and math.isfinite(driving))) or driving <= NO_DRIVING_FRACTION * total_w


def _rhs(slices, driving, fos):
    numerator = 0.0
    for s in slices:
        if is_inert(s):
            continue
        m = m_alpha(s, fos)
        if math.isnan(m) or m <= M_ALPHA_POLE:
            return None
        numerator += (s["cohesion"] * s["width"] + (total_weight(s) - s["pore_pressure"] * s["width"]) * s["tan_phi"]) / m
    return numerator / driving


def bishop(slices, tolerance=1e-5, max_iterations=500, min_m_alpha=0.2):
    """Bishop simplificado como el motor. Devuelve dict {fos, status, iterations, solves_iter}.

    `iterations` cuenta las iteraciones de punto fijo (más las de bisección) como `MethodResult.iterations`."""
    if lacks_driving(slices):
        return {"fos": float("nan"), "status": "invalid", "iterations": 0, "message": "no_driving"}
    driving = sum(driving_term(s) for s in slices)
    f_adm = lower_bound(slices, min_m_alpha)
    if f_adm is None:
        return {"fos": float("nan"), "status": "invalid", "iterations": 0, "message": "m_alpha"}
    lo = f_adm * (1.0 + ADM_MARGIN) if f_adm > 0.0 else FOS_FLOOR

    def inside(f):
        return math.isfinite(f) and lo <= f <= FOS_MAX

    iterations = 0
    start = start_fos(slices)
    fos = max(start, 1.05 * f_adm)
    root = None
    while inside(fos) and iterations < max_iterations // 2:
        nxt = _rhs(slices, driving, fos)
        if nxt is None:
            break
        iterations += 1
        if not inside(nxt):
            break
        delta = abs(nxt - fos) / fos
        fos = nxt
        if delta < tolerance:
            root = fos
            break
    if root is None:
        def h(f):
            g = _rhs(slices, driving, f)
            return None if g is None else f - g
        a, b = lo, FOS_MAX
        ha_, hb_ = h(a), h(b)
        if ha_ is None or hb_ is None or ha_ * hb_ > 0:
            return {"fos": float("nan"), "status": "invalid", "iterations": iterations, "message": "m_alpha"}
        ha = ha_
        while True:
            if iterations >= max_iterations:
                return {"fos": 0.5 * (a + b), "status": "not_converged", "iterations": iterations, "message": "max_iterations"}
            mid = 0.5 * (a + b)
            iterations += 1
            hm = h(mid)
            if hm is None:
                b = mid
            elif hm * ha > 0:
                a, ha = mid, hm
            else:
                b = mid
            if (b - a) <= tolerance * 0.5 * (a + b):
                break
        root = 0.5 * (a + b)
    if not all(is_inert(s) or m_alpha(s, root) >= min_m_alpha for s in slices):
        return {"fos": root, "status": "invalid", "iterations": iterations, "message": "m_alpha"}
    return {"fos": root, "status": "converged", "iterations": iterations}


def effective_normal(s, fos):
    """N' (E4e) con ΔX = 0: (W* − u·b − c·l·sin α / F) / m_α."""
    return (total_weight(s) - s["pore_pressure"] * s["width"] - s["cohesion"] * s["base_length"] * math.sin(s["alpha"]) / fos) / m_alpha(s, fos)


def with_strength(slices, cohesion=None, tan_phi=None, pore=None):
    """Copia de las dovelas con resistencia o u reemplazadas (listas por dovela; None = no cambia)."""
    out = []
    for i, s in enumerate(slices):
        t = dict(s)
        if cohesion is not None and cohesion[i] is not None:
            t["cohesion"] = cohesion[i]
        if tan_phi is not None and tan_phi[i] is not None:
            t["tan_phi"] = tan_phi[i]
        if pore is not None and pore[i] is not None:
            t["pore_pressure"] = pore[i]
        out.append(t)
    return out


# --------------------------------------------------------------------------------------------------------------
# Desembalse rápido: EM 1110-2-1902 (2003), apéndice G (G-1 a G-19)
# --------------------------------------------------------------------------------------------------------------
def kc1_envelope(c_r, phi_r_deg, phi_deg):
    """G-5 y G-6: intercepto d y pendiente ψ (grados) de la envolvente τff vs σ'fc de Kc = 1."""
    pr, p = math.radians(phi_r_deg), math.radians(phi_deg)
    d = c_r * math.cos(pr) * math.cos(p) / (1.0 - math.sin(pr))
    psi = math.degrees(math.atan(math.sin(pr) * math.cos(p) / (1.0 - math.sin(pr))))
    return d, psi


def tau_ff(sfc, tfc, c, phi_deg, c_r, phi_r_deg, kc_clamp=True, nonneg=True):
    """τff de la dovela (G-9 a G-12). Devuelve (tau, info) con info = {kc, kf, flags}.

    kc_clamp=True : Kc se acota a [1, Kf] (cSlope; aviso `kc_clamped`).  False: G-11 literal, sin acotar.
    nonneg=True   : σ'fc negativa se toma 0 en G-9 y G-10 (cSlope, xslope).  False: literal.
    Fallback (σ'3c ≤ 0 o Kf no finito): min(τ(Kc=1), τ(Kc=Kf)) con aviso `kc_fallback` (cSlope, xslope)."""
    phi = math.radians(phi_deg)
    d, psi = kc1_envelope(c_r, phi_r_deg, phi_deg)
    sn = max(0.0, sfc) if nonneg else sfc
    t1 = d + sn * math.tan(math.radians(psi))          # G-9
    tkf = c + sn * math.tan(phi)                        # G-10
    sphi, cphi = math.sin(phi), math.cos(phi)
    s1 = sfc + tfc * (sphi + 1.0) / cphi                # numerador de G-11
    s3 = sfc + tfc * (sphi - 1.0) / cphi                # denominador de G-11
    cc = c * cphi
    flags = []
    if c == 0.0:
        kf = (1.0 + sphi) / (1.0 - sphi)                # G-7
    elif sfc > cc:
        kf = (sfc + cc) * (1.0 + sphi) / ((sfc - cc) * (1.0 - sphi))   # G-8
    else:
        kf = float("inf")
    if not (s3 > 0.0) or not math.isfinite(kf):
        flags.append("kc_fallback")
        return min(t1, tkf), {"kc": None, "kf": kf if math.isfinite(kf) else None, "flags": flags, "t1": t1, "tkf": tkf}
    kc = s1 / s3
    if kc_clamp:
        kc2 = min(max(kc, 1.0), kf)
        if kc2 != kc:
            flags.append("kc_clamped_low" if kc < 1.0 else "kc_clamped_kf")
        kc = kc2
    elif kc < 1.0 or kc > kf:
        flags.append("kc_out_of_range")
    tau = ((kf - kc) * t1 + (kc - 1.0) * tkf) / (kf - 1.0)   # G-12
    return tau, {"kc": kc, "kf": kf, "flags": flags, "t1": t1, "tkf": tkf}


def composite_s2(sc, c, phi_deg, c_r, phi_r_deg):
    """G-18 y G-19: resistencia de la etapa 2 del método de 1970 con la envolvente compuesta (σ'c de la etapa 1)."""
    tS, tR = math.tan(math.radians(phi_deg)), math.tan(math.radians(phi_r_deg))
    if tS == tR:
        return min(c, c_r) + sc * tS, None
    sig_i = (c_r - c) / (tS - tR)                        # G-18
    if sc < sig_i:
        return c + sc * tS, sig_i
    return c_r + sc * tR, sig_i


class BishopSolver:
    """Bishop simplificado (réplica del motor). `solve` y las fuerzas N', S por dovela de la solución."""
    name = "bishop"

    def __init__(self, tolerance=1e-5, max_iterations=500, min_m_alpha=0.2):
        self.tol, self.maxit, self.minm = tolerance, max_iterations, min_m_alpha

    def solve(self, sl):
        return bishop(sl, self.tol, self.maxit, self.minm)

    def forces(self, sl, res):
        f = res["fos"]
        nprime = [effective_normal(s, f) for s in sl]
        shear = [s["cohesion"] * s["base_length"] + n * s["tan_phi"] for s, n in zip(sl, nprime)]
        return nprime, [x / f for x in shear]


class MSwedishSolver:
    """Método sueco modificado (USACE 1970): equilibrio de fuerzas con fuerzas laterales totales de inclinación
    constante θ (grados sobre la horizontal, paralela al talud medio). Deriva de G-16: por dovela
    ΔZ = [(B cos α − sin α) W* + A − H (cos α + B sin α)] / [cos(α−θ) + B sin(α−θ)], con A = (c − u tan φ) l / F,
    B = tan φ / F, H la fuerza horizontal en el sentido del deslizamiento; F cierra ΣΔZ = 0 (fuerza nula en la última dovela)."""
    name = "modified_swedish"

    def __init__(self, theta_deg, tolerance=1e-10):
        self.theta = math.radians(theta_deg)
        self.tol = tolerance

    def _terms(self, s, f):
        a, th = s["alpha"], self.theta
        A = (s["cohesion"] - s["pore_pressure"] * s["tan_phi"]) * s["base_length"] / f
        B = s["tan_phi"] / f
        D = math.cos(a) + B * math.sin(a)
        K = B * math.cos(a) - math.sin(a)
        W = total_weight(s)
        num = K * W + A - s["h_force"] * D
        den = math.cos(a - th) + B * math.sin(a - th)
        return A, B, D, num, den

    def resid(self, sl, f):
        tot = 0.0
        for s in sl:
            _, _, _, num, den = self._terms(s, f)
            if den <= 1e-9:
                return None
            tot += num / den
        return tot

    def solve(self, sl):
        hi = 50.0
        rh = self.resid(sl, hi)
        if rh is None or rh >= 0:
            return {"fos": float("nan"), "status": "invalid", "iterations": 0, "message": "no_bracket_hi"}
        f = hi
        lo = None
        while f > 0.05:
            f /= 1.02
            r = self.resid(sl, f)
            if r is None:
                break
            if r > 0:
                lo = f
                break
        if lo is None:
            return {"fos": float("nan"), "status": "invalid", "iterations": 0, "message": "no_bracket_lo"}
        a, b = lo, f * 1.02
        n = 0
        while (b - a) > self.tol * 0.5 * (a + b) and n < 200:
            m = 0.5 * (a + b)
            r = self.resid(sl, m)
            n += 1
            if r is None or r < 0:
                b = m
            else:
                a = m
        return {"fos": 0.5 * (a + b), "status": "converged", "iterations": n}

    def forces(self, sl, res):
        f = res["fos"]
        th = self.theta
        # propagación desde la dovela de la cresta (derecha) hacia el pie: ΔZ_i = Z_R − Z_L
        nprime, shear = [], []
        for s in sl:
            A, B, D, num, den = self._terms(s, f)
            dz = num / den
            n_tot = (total_weight(s) + dz * math.sin(th) - A * math.sin(s["alpha"])) / D      # G-16 (N total)
            nprime.append(n_tot - s["pore_pressure"] * s["base_length"])
            shear.append(A + n_tot * B)
        return nprime, shear


def rapid_drawdown(sl_before, sl_after, env, method="dww", kc_clamp=True, nonneg=True, stage3=True, sd_clip=True,
                   solvers=None):
    """Desembalse rápido sobre dos juegos de dovelas con la misma partición (misma geometría, agua distinta).

    sl_before : dovelas con el nivel inicial (u, peso y empuje del agua embalsada previos)
    sl_after  : dovelas con el nivel final
    env       : lista por índice de material: None (drena libre) o (cR, φR) (no drenado)
    method    : 'dww' (3 etapas) o 'ace1970' (2 etapas, envolvente compuesta)
    solvers   : (etapa1, etapa2, etapa3) objetos con `solve` y `forces` (por omisión Bishop)
    Devuelve dict con fos1, fos2, fos3, fos (final), stage3_active y las magnitudes por dovela."""
    if solvers is None:
        b = BishopSolver()
        solvers = (b, b, b)
    sv1, sv2, sv3 = solvers
    n = len(sl_before)
    assert n == len(sl_after), "las dos etapas deben tener la misma partición"
    for a, b in zip(sl_before, sl_after):
        assert abs(a["x_left"] - b["x_left"]) < 1e-9 * max(1.0, abs(a["x_left"])) and abs(a["x_right"] - b["x_right"]) < 1e-9 * max(1.0, abs(a["x_right"])), "partición distinta"
    r1 = sv1.solve(sl_before)
    out = {"stage1": r1, "fos1": r1["fos"], "solves": 1, "slices": [], "flags": []}
    if r1["status"] != "converged":
        out.update(fos=float("nan"), status="stage1_" + r1["status"])
        return out
    f1 = r1["fos"]
    np1, sh1 = sv1.forces(sl_before, r1)
    sc = [np1[i] / s["base_length"] for i, s in enumerate(sl_before)]           # σ'c = N'/Δℓ  (G-1/G-21)
    tc = [sh1[i] / s["base_length"] for i, s in enumerate(sl_before)]           # τc = S/Δℓ    (G-2/G-23)
    coh2, tan2, pore2, tau, infos = [], [], [], [], []
    for i, s in enumerate(sl_after):
        e = env[s["material"]]
        if e is None:
            coh2.append(None); tan2.append(None); pore2.append(None); tau.append(None); infos.append(None)
            continue
        c_r, phi_r = e
        phi = math.degrees(math.atan(s["tan_phi"]))
        if method == "ace1970":
            t, sig_i = composite_s2(sc[i], s["cohesion"], phi, c_r, phi_r)
            info = {"sigma_i": sig_i, "flags": []}
        else:
            t, info = tau_ff(sc[i], tc[i], s["cohesion"], phi, c_r, phi_r, kc_clamp, nonneg)
        tau.append(t); infos.append(info)
        coh2.append(t); tan2.append(0.0); pore2.append(0.0)
        for f in info["flags"]:
            out["flags"].append((i, f))
    st2 = with_strength(sl_after, coh2, tan2, pore2)
    r2 = sv2.solve(st2)
    out.update(stage2=r2, fos2=r2["fos"], solves=2, sigma_c=sc, tau_c=tc, tau_ff=tau, info=infos, strengths2=(coh2, tan2, pore2))
    if r2["status"] != "converged" or method == "ace1970" or not stage3:
        out.update(fos=r2["fos"], status=r2["status"], stage3_active=False, fos3=None)
        return out
    np2, _ = sv2.forces(st2, r2)
    sd, drained = [], []
    coh3, tan3, pore3 = [], [], []
    for i, s in enumerate(sl_after):
        if tau[i] is None:
            sd.append(None); drained.append(False); coh3.append(None); tan3.append(None); pore3.append(None)
            continue
        ntot = np2[i]                                     # u = 0 en la etapa 2: N' = N total (G-13)
        sig_d = ntot / s["base_length"] - s["pore_pressure"]     # G-14 con u del nivel final
        sdv = s["cohesion"] + (max(0.0, sig_d) if sd_clip else sig_d) * s["tan_phi"]      # G-15
        sd.append((sig_d, sdv))
        dr = sdv < tau[i]
        drained.append(dr)
        coh3.append(s["cohesion"] if dr else None); tan3.append(s["tan_phi"] if dr else None); pore3.append(s["pore_pressure"] if dr else None)
    out.update(sd=sd, drained=drained)
    if not any(drained):
        out.update(fos=r2["fos"], status=r2["status"], stage3_active=False, fos3=None)
        return out
    st3 = with_strength(st2, coh3, tan3, pore3)
    r3 = sv3.solve(st3)
    out.update(stage3=r3, fos3=r3["fos"], fos=r3["fos"], status=r3["status"], stage3_active=True, solves=3)
    return out
