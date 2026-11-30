//! Pressures and tributary loads (contract MB-1 to MB-9).
//!
//! `rankine_ka` and `rankine_kp` are complete (amendment MB-E2): the validation and Part 2 use them. The rest of
//! the module is a sketch of the frozen signatures; the M2 package fills it in.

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
    pub fn new(h: f64, z1: f64, z2: f64, gamma: f64, phi_deg: f64, surcharge: f64) -> Self {
        let _ = (h, z1, z2, gamma, phi_deg, surcharge);
        todo!("MB-M2")
    }

    /// `(z_a, z_b)`.
    pub fn breaks(&self) -> (f64, f64) {
        todo!("MB-M2")
    }

    /// MB-4 plus MB-5.
    pub fn pressure(&self, z: f64) -> f64 {
        let _ = z;
        todo!("MB-M2")
    }

    /// Exact integral of `p` between `a` and `b`.
    pub fn resultant(&self, a: f64, b: f64) -> f64 {
        let _ = (a, b);
        todo!("MB-M2")
    }

    /// `(T_H1, T_H2, R)`, MB-6.
    pub fn tributary(&self) -> (f64, f64, f64) {
        todo!("MB-M2")
    }

    /// `(M₁, M₂₃)`, MB-7 and MB-8.
    pub fn moments(&self) -> (f64, f64) {
        todo!("MB-M2")
    }
}

/// Apparent resultant `P_ap = 0,65·K_A·γ·H²` (MB-2).
pub fn apparent_resultant(gamma: f64, phi_deg: f64, h: f64) -> f64 {
    let _ = (gamma, phi_deg, h);
    todo!("MB-M2")
}

/// Rankine resultant `P_R = 0,5·K_A·γ·H²` (MB-2).
pub fn rankine_resultant(gamma: f64, phi_deg: f64, h: f64) -> f64 {
    let _ = (gamma, phi_deg, h);
    todo!("MB-M2")
}
