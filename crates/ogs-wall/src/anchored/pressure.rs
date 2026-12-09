//! Pressure by component of `anchored_wall` (contract MB3 §3, `pressure`; D-MB3-1, D-MB3-2 and D-MB3-9).
//!
//! Three components, each a piecewise linear diagram (with steps), and their sum:
//!
//! - **earth:** the apparent envelope. `P_ap = 1,3·Σ P_R,i`, with `P_R,i = ∫ K_A,i·σ′v dz` over the part of stratum `i`
//!   inside `[0, H]` and `γ′ = γ_sat − γ_w` under the water table (GEC 4 §5.2.7, p. 60). It is distributed in the
//!   trapezoid of fig. 24 (p. 51) with `N` rows: `z_a = 2·z₁/3`, `z_b = H − 2·(H − z_N)/3` and
//!   `p_e = P_ap / (H − z₁/3 − (H − z_N)/3)`;
//! - **surcharge:** `K·q` of each stratum, with a step at each contact (`"ka"` and `"k0"`), or a number over the whole
//!   height. It is added apart from the envelope (GEC 4, p. 52);
//! - **water:** the net hydrostatic pressure without flow, `γ_w·[(z − z_w)⁺ − (z − z_e)⁺]`, constant under `z_e` down to
//!   the seal: the conservative upper limit (EM 1110-2-2504 §4-5a, p. 4-6; D-MB3-9).
//!
//! It is the `pressure_components` of `verification/wall/prototypes/mb3_proto.py` with `envelope = "fhwa_layered"`. The
//! functions of the 0.1 and 0.2 are not used, except `rankine_ka`.

use crate::anchored::diagram::Diagram;
use crate::model::{AnchoredDocument, AnchoredWater, SurchargeCoefficient, SurchargeRule};
use crate::pressure::rankine_ka;

/// Slack of the comparison of a depth with the top of a stratum, m (the same as the prototype).
const CONTACT: f64 = 1e-12;

/// A stratum with its data resolved. The last one has `bottom = ∞`.
#[derive(Debug, Clone, PartialEq)]
pub struct Stratum {
    /// Depth of the top, m.
    pub top: f64,
    /// Depth of the bottom (the top of the next one), m.
    pub bottom: f64,
    /// `γ`, kN/m³.
    pub gamma: f64,
    /// `γ_sat`, kN/m³ (the document's, or `γ` when it has none: then it is not used).
    pub gamma_sat: f64,
    /// `φ′`, degrees.
    pub phi: f64,
}

/// The coefficient of the surcharge (D-MB3-1).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Coefficient {
    /// `K_A` of Rankine of each stratum.
    Ka,
    /// `K₀` of Jaky of each stratum, `1 − sin φ′`.
    K0,
    /// A number, over the whole height.
    Number(f64),
}

/// The inputs of the pressure, resolved from the document.
#[derive(Debug, Clone, PartialEq)]
pub struct Model {
    /// `H`, m.
    pub height: f64,
    pub strata: Vec<Stratum>,
    /// `γ_w`, kN/m³.
    pub gamma_w: f64,
    /// `z_w`, m; `None` without water or with a water table at or below the seal.
    pub water_table: Option<f64>,
    /// `z_e`, m (the water level of the excavation); `None` exactly when `water_table` is.
    pub excavation_level: Option<f64>,
    /// `q`, kPa.
    pub surcharge: f64,
    pub coefficient: Coefficient,
    /// Depths of the anchor rows, m.
    pub rows: Vec<f64>,
}

impl Model {
    /// The model of a validated document. A water table at or below `H` does not act on the excavated height (the
    /// document may still carry its `excavation_depth`, which is then not read).
    pub fn from_document(doc: &AnchoredDocument) -> Model {
        let h = doc.wall.height;
        let strata = &doc.ground.strata;
        let resolved = strata
            .iter()
            .enumerate()
            .map(|(i, s)| Stratum {
                top: s.top_depth,
                bottom: strata.get(i + 1).map_or(f64::INFINITY, |n| n.top_depth),
                gamma: s.unit_weight,
                gamma_sat: s.unit_weight_sat.unwrap_or(s.unit_weight),
                phi: s.friction_angle,
            })
            .collect();
        let (gamma_w, water_table, excavation_level) = match &doc.ground.water {
            AnchoredWater::Level(level) if level.table_depth < h => (
                level.unit_weight_value(),
                Some(level.table_depth),
                Some(level.excavation_depth.unwrap_or(h).min(h)),
            ),
            AnchoredWater::Level(level) => (level.unit_weight_value(), None, None),
            AnchoredWater::NoWater => (crate::model::GAMMA_W_DEFAULT, None, None),
        };
        let (surcharge, coefficient) = match &doc.ground.surcharge {
            Some(s) => (
                s.pressure,
                match s.coefficient {
                    Some(SurchargeCoefficient::Rule(SurchargeRule::K0)) => Coefficient::K0,
                    Some(SurchargeCoefficient::Number(k)) => Coefficient::Number(k),
                    // Without pressure the coefficient is free; it is not read.
                    Some(SurchargeCoefficient::Rule(SurchargeRule::Ka)) | None => Coefficient::Ka,
                },
            ),
            None => (0.0, Coefficient::Ka),
        };
        Model {
            height: h,
            strata: resolved,
            gamma_w,
            water_table,
            excavation_level,
            surcharge,
            coefficient,
            rows: doc.anchors.rows.iter().map(|r| r.depth).collect(),
        }
    }

    /// Index of the stratum at depth `z`; at a contact, the one below.
    fn stratum_at(&self, z: f64) -> usize {
        let mut index = 0;
        for (i, s) in self.strata.iter().enumerate() {
            if s.top <= z + CONTACT {
                index = i;
            }
        }
        index
    }
}

/// A piece of the effective vertical stress, linear in `z`: `(a, σ′(a), b, σ′(b), stratum)`.
struct Segment {
    a: f64,
    sa: f64,
    b: f64,
    sb: f64,
    stratum: usize,
}

/// The effective vertical stress by self-weight, piecewise linear in `[0, H]`, cut at the contacts and at the water
/// table.
fn effective_stress(m: &Model) -> Vec<Segment> {
    let h = m.height;
    let mut cuts = vec![0.0, h];
    cuts.extend(
        m.strata
            .iter()
            .map(|s| s.top)
            .filter(|t| *t > 0.0 && *t < h),
    );
    if let Some(zw) = m.water_table.filter(|zw| *zw > 0.0 && *zw < h) {
        cuts.push(zw);
    }
    cuts.sort_by(f64::total_cmp);
    cuts.dedup();
    let mut out = Vec::new();
    let mut acc = 0.0;
    for w in cuts.windows(2) {
        let (a, b) = (w[0], w[1]);
        let mid = 0.5 * (a + b);
        let i = m.stratum_at(mid);
        let s = &m.strata[i];
        let below = m.water_table.is_some_and(|zw| mid > zw);
        let g = if below {
            s.gamma_sat - m.gamma_w
        } else {
            s.gamma
        };
        out.push(Segment {
            a,
            sa: acc,
            b,
            sb: acc + g * (b - a),
            stratum: i,
        });
        acc += g * (b - a);
    }
    out
}

/// The effective vertical stress by self-weight at the seal (`z = H`), kPa: the end of the last piece of
/// `effective_stress`. The bottom stability (`basal`) starts from it.
pub(crate) fn effective_stress_at_seal(m: &Model) -> f64 {
    effective_stress(m).last().map_or(0.0, |s| s.sb)
}

/// `K` of the surcharge of a stratum.
fn surcharge_k(coefficient: Coefficient, phi: f64) -> f64 {
    match coefficient {
        Coefficient::Ka => rankine_ka(phi),
        Coefficient::K0 => 1.0 - phi.to_radians().sin(),
        Coefficient::Number(k) => k,
    }
}

/// The report block `pressure` (before it is written as JSON).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Components {
    /// `K_A` of each stratum.
    pub k_a: Vec<f64>,
    /// `K` of the surcharge of each stratum.
    pub k_surcharge: Vec<f64>,
    /// `P_R,i`, kN/m.
    pub rankine_by_stratum: Vec<f64>,
    /// `Σ P_R,i`, kN/m.
    pub rankine_resultant: f64,
    /// `P_ap = 1,3·Σ P_R,i`, kN/m.
    pub apparent_resultant: f64,
    /// `p_e`, kPa.
    pub pe: f64,
    /// The largest `K·q` among the strata above the seal, kPa.
    pub ps: f64,
    /// `[z_a, z_b]`, m.
    pub breaks: [f64; 2],
    /// `K_A,i·σ′v` by pieces, without the 1,3.
    pub rankine_diagram: Diagram,
    pub earth: Diagram,
    pub surcharge: Diagram,
    pub water: Diagram,
    pub total: Diagram,
    /// The net ordinate of the water under the seal, `γ_w·(z_e − z_w)`, or 0 without water.
    pub water_below_subgrade: f64,
}

/// The pressure by component.
pub fn components(m: &Model) -> Components {
    let h = m.height;
    let segments = effective_stress(m);
    let k_a: Vec<f64> = m.strata.iter().map(|s| rankine_ka(s.phi)).collect();

    // `P_R,i`: the integral of `K_A,i·σ′v` over the part of each stratum inside `[0, H]`.
    let mut rankine_by_stratum = vec![0.0; m.strata.len()];
    for s in &segments {
        rankine_by_stratum[s.stratum] += k_a[s.stratum] * 0.5 * (s.sa + s.sb) * (s.b - s.a);
    }
    let rankine_resultant: f64 = rankine_by_stratum.iter().sum();
    let apparent_resultant = 1.3 * rankine_resultant;

    // The trapezoid of fig. 24 with N rows.
    let upper = m.rows[0];
    let lower = h - m.rows[m.rows.len() - 1];
    let pe = apparent_resultant / (h - upper / 3.0 - lower / 3.0);
    let (za, zb) = (2.0 * upper / 3.0, h - 2.0 * lower / 3.0);
    let earth = Diagram::new([[0.0, 0.0, za, pe], [za, pe, zb, pe], [zb, pe, h, 0.0]]);

    // The surcharge, with a step at each contact.
    let k_surcharge: Vec<f64> = m
        .strata
        .iter()
        .map(|s| surcharge_k(m.coefficient, s.phi))
        .collect();
    let kq: Vec<f64> = k_surcharge.iter().map(|k| k * m.surcharge).collect();
    let surcharge = Diagram::new(
        m.strata
            .iter()
            .zip(&kq)
            .filter(|(s, _)| s.top < h)
            .map(|(s, q)| [s.top, *q, s.bottom.min(h), *q]),
    );
    let ps = m
        .strata
        .iter()
        .zip(&kq)
        .filter(|(s, _)| s.top < h)
        .map(|(_, q)| *q)
        .fold(0.0, f64::max);

    // The net water, constant under the level of the excavation.
    let (water, water_below_subgrade) = match (m.water_table, m.excavation_level) {
        (Some(zw), Some(ze)) => {
            let net = m.gamma_w * (ze - zw);
            let mut pieces = vec![[zw, 0.0, ze, net]];
            if ze < h {
                pieces.push([ze, net, h, net]);
            }
            (Diagram::new(pieces), net)
        }
        _ => (Diagram::default(), 0.0),
    };

    let rankine_diagram = Diagram::new(segments.iter().map(|s| {
        let k = k_a[s.stratum];
        [s.a, k * s.sa, s.b, k * s.sb]
    }));
    let total = Diagram::total(&[&earth, &surcharge, &water]);
    Components {
        k_a,
        k_surcharge,
        rankine_by_stratum,
        rankine_resultant,
        apparent_resultant,
        pe,
        ps,
        breaks: [za, zb],
        rankine_diagram,
        earth,
        surcharge,
        water,
        total,
        water_below_subgrade,
    }
}
