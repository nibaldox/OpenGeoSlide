//! Anchor loads of `anchored_wall` (contract MB3 §3, `loads`; D-MB3-5).
//!
//! Two ways to share the pressure among the supports (the rows and the seal), both from GEC 4 §5.3.3, fig. 34:
//!
//! - **tributary areas:** each row takes the pressure between the midpoints with the neighbouring supports; the seal
//!   takes what is left under the last midpoint. These are the horizontal **design loads** (D-MB3-5);
//! - **hinge method:** hinges at the seal and at every row but the first; each span between hinges is solved as simply
//!   supported. It is reported as a contrast.
//!
//! Both are the `tributary` and `hinge` of `verification/wall/prototypes/mb3_proto.py`. Loads are in kN per metre of wall.

use crate::anchored::diagram::Diagram;

/// The loads by tributary areas.
#[derive(Debug, Clone, PartialEq)]
pub struct Tributary {
    /// The midpoints between consecutive supports `[z₁, …, z_N, H]`, m: the limits of the areas.
    pub limits: Vec<f64>,
    /// The load of each row, kN/m.
    pub anchors: Vec<f64>,
    /// The load of the seal, kN/m.
    pub seal: f64,
}

/// The loads by the hinge method.
#[derive(Debug, Clone, PartialEq)]
pub struct Hinge {
    /// The load of each row, kN/m.
    pub anchors: Vec<f64>,
    /// The reaction of the seal, kN/m.
    pub seal: f64,
}

/// The loads by tributary areas of the pressure `p` on a wall of height `h` with rows at `rows` (increasing).
pub fn tributary(p: &Diagram, h: f64, rows: &[f64]) -> Tributary {
    let limits: Vec<f64> = rows
        .iter()
        .enumerate()
        .map(|(i, z)| 0.5 * (z + rows.get(i + 1).copied().unwrap_or(h)))
        .collect();
    let mut cuts = vec![0.0];
    cuts.extend(&limits);
    let anchors = cuts.windows(2).map(|w| p.integral(w[0], w[1])).collect();
    let seal = p.integral(limits[limits.len() - 1], h);
    Tributary {
        limits,
        anchors,
        seal,
    }
}

/// The loads by the hinge method (GEC 4 §5.3.3, fig. 34).
///
/// `T₁` comes from `ΣM = 0` about the second row (about the seal, with one row); the rest of that span goes to the second
/// row; each span between rows is solved as simply supported, and the last one ends at the seal.
pub fn hinge(p: &Diagram, h: f64, rows: &[f64]) -> Hinge {
    let n = rows.len();
    let mut supports = rows.to_vec();
    supports.push(h);
    let mut t = vec![0.0; n];
    if n == 1 {
        t[0] = p.moment_about(0.0, h, h) / (h - rows[0]);
        return Hinge {
            seal: p.integral(0.0, h) - t[0],
            anchors: t,
        };
    }
    t[0] = p.moment_about(0.0, rows[1], rows[1]) / (rows[1] - rows[0]);
    t[1] += p.integral(0.0, rows[1]) - t[0];
    for k in 1..n {
        // The span `[z_k, z_{k+1}]`; the last one ends at the seal.
        let (a, b) = (supports[k], supports[k + 1]);
        // The reaction of the span at its upper support (the row `k`).
        let lower = p.moment_about(a, b, b) / (b - a);
        t[k] += lower;
        let upper = p.integral(a, b) - lower;
        if k + 1 < n {
            t[k + 1] += upper;
        } else {
            return Hinge {
                anchors: t,
                seal: upper,
            };
        }
    }
    unreachable!("the last span of the loop always ends at the seal")
}
