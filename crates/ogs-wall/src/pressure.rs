//! Apparent pressure diagram of sand for two anchor rows (FHWA-IF-99-015, fig. 24b and fig. 34; contract MB §2.1).
//!
//! `rankine_ka` and `rankine_kp` are complete (amendment MB-E2). The rest of the module is the M2 package: the
//! apparent envelope (MB-2 to MB-5), the tributary loads (MB-6) and the moments (MB-7 and MB-8).

/// Rankine active coefficient (MB-1): `K_A = tan²(45° − φ′/2)`, with `φ` in degrees.
pub fn rankine_ka(phi_deg: f64) -> f64 {
    (45.0 - phi_deg / 2.0).to_radians().tan().powi(2)
}

/// Rankine passive coefficient (MB-1): `K_P = tan²(45° + φ′/2)`, with `φ` in degrees.
pub fn rankine_kp(phi_deg: f64) -> f64 {
    (45.0 + phi_deg / 2.0).to_radians().tan().powi(2)
}

/// Pressure envelope of the retained soil (MB-2 to MB-5).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Envelope {
    pub h: f64,
    pub z1: f64,
    pub z2: f64,
    pub pe: f64,
    pub ps: f64,
}

impl Envelope {
    /// Envelope for excavation height `h`, anchor depths `z1` and `z2`, soil `gamma` (kN/m³) and `phi_deg`, and
    /// uniform surcharge `surcharge` (kPa).
    pub fn new(h: f64, z1: f64, z2: f64, gamma: f64, phi_deg: f64, surcharge: f64) -> Self {
        let (h1, h3) = (z1, h - z2);
        let total = apparent_resultant(gamma, phi_deg, h);
        Self {
            h,
            z1,
            z2,
            pe: total / (h - h1 / 3.0 - h3 / 3.0),
            ps: rankine_ka(phi_deg) * surcharge,
        }
    }

    /// `(z_a, z_b)`: the ends of the constant part of the earth diagram (MB-4).
    pub fn breaks(&self) -> (f64, f64) {
        let za = 2.0 * self.z1 / 3.0;
        let zb = self.h - 2.0 * (self.h - self.z2) / 3.0;
        (za, zb)
    }

    /// Pressure at depth `z` (kPa): the earth diagram of MB-4 plus the surcharge of MB-5.
    pub fn pressure(&self, z: f64) -> f64 {
        let (za, zb) = self.breaks();
        let earth = if z < za {
            self.pe * z / za
        } else if z <= zb {
            self.pe
        } else {
            self.pe * (self.h - z) / (self.h - zb)
        };
        earth + self.ps
    }

    /// Exact integral of the pressure between `a` and `b` (kN/m). The diagram is linear between its breaks, so the
    /// trapezoids between `a`, `b` and the breaks that fall inside them are exact.
    pub fn resultant(&self, a: f64, b: f64) -> f64 {
        let (za, zb) = self.breaks();
        let mut xs = vec![a, b];
        xs.extend([za, zb].into_iter().filter(|q| *q > a && *q < b));
        xs.sort_by(f64::total_cmp);
        xs.windows(2)
            .map(|w| 0.5 * (self.pressure(w[0]) + self.pressure(w[1])) * (w[1] - w[0]))
            .sum()
    }

    /// `(T_H1, T_H2, R)` per metre of wall (MB-6), kN/m.
    pub fn tributary(&self) -> (f64, f64, f64) {
        let m1 = (self.z1 + self.z2) / 2.0;
        let m2 = (self.z2 + self.h) / 2.0;
        (
            self.resultant(0.0, m1),
            self.resultant(m1, m2),
            self.resultant(m2, self.h),
        )
    }

    /// `(M₁, M₂₃)` per metre of wall, kN·m/m (MB-7 and MB-8).
    pub fn moments(&self) -> (f64, f64) {
        let (h1, h2, h3) = (self.z1, self.z2 - self.z1, self.h - self.z2);
        let span = h2.max(h3);
        (
            13.0 / 54.0 * self.pe * h1 * h1 + 0.5 * self.ps * h1 * h1,
            (self.pe + self.ps) * span * span / 10.0,
        )
    }
}

/// Apparent resultant `P_ap = 0,65·K_A·γ·H²` (MB-2), kN/m.
pub fn apparent_resultant(gamma: f64, phi_deg: f64, h: f64) -> f64 {
    0.65 * rankine_ka(phi_deg) * gamma * h * h
}

/// Rankine resultant `P_R = 0,5·K_A·γ·H²` (MB-2), kN/m.
pub fn rankine_resultant(gamma: f64, phi_deg: f64, h: f64) -> f64 {
    0.5 * rankine_ka(phi_deg) * gamma * h * h
}
