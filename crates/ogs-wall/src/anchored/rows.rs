//! Rows of anchors of `anchored_wall` (contract MB3 §3 and §B, MB3-E3): the free length, the bulb by stratum and the
//! strands of each row.
//!
//! It is `design_rows()` of `verification/wall/prototypes/mb3_proto.py`, with the same semantics:
//!
//! - **design load:** tributary load of A times `s / cos θ`;
//! - **free length:** the critical plane `α = 45° + φ′/2` (with the `φ′` of `anchors.plane_phi`, D-MB3-7), the normal
//!   margin `χ`, the minimum, and the cover of the centre of the bulb of the **first row only** (MB-15);
//! - **bulb:** `L_b,req = DL·FS / q_u` with a uniform transfer, or accumulating the transfer of each stratum along the
//!   anchor with `by_stratum` (a fixed point: the free length moves the start of the bulb); rounded up to the step and
//!   not below the minimum; with `start: "auto"` the free length reaches the first stratum that admits bond;
//! - **strands:** `⌈DL / (0,6·SMTS)⌉`.
//!
//! The scalar functions of the 0.1 (`margin_auto`, `crossing_length`, `unbonded`, `strands`) are reused as they are:
//! they give what the prototype gives.

use std::collections::BTreeSet;

use crate::anchors;
use crate::catalog::{self, Table6Density, Table6Soil};
use crate::error::WallError;
use crate::model::{
    AnchoredDocument, BondStart, Margin, PlanePhi, PlanePhiRule, ResolvedBond, TendonKind, Transfer,
};
use crate::num;
use crate::report::{self, Bulb, BulbSegment, RowReport, Warning, WarningCode};

use super::basal::dec;

pub use crate::report::{RowGoverns as Governs, RowReason};

/// Tolerance of the comparisons of lengths (MB-14 and MB-15; the prototype's `TOL`).
const TOL: f64 = 1e-9;
/// Slack of the comparison of a depth with the top of a stratum, m (as in `pressure`).
const CONTACT: f64 = 1e-12;
/// Inclination under which a row warns `anchor_inclination_below_practice`, degrees (MB3-E9 E-8: the practice is 10° to 45°).
const PRACTICE_INCLINATION_MIN: f64 = 10.0;
/// Passes of the loop of the free length (it only grows, so it ends long before).
const PASSES: usize = 50;

/// The rows of the design and the warnings that the design gives.
#[derive(Debug, Clone, PartialEq)]
pub struct Designed {
    pub rows: Vec<RowReport>,
    pub warnings: Vec<Warning>,
}

/// A stratum with the data that the bulb uses.
struct Layer {
    name: String,
    top: f64,
    /// The top of the next stratum; `∞` for the last one.
    bottom: f64,
    /// `bond_ultimate_transfer`, kN/m.
    transfer: Option<f64>,
    bond_allowed: bool,
}

/// Index of the stratum at depth `z`; at a contact, the one below.
fn stratum_at(layers: &[Layer], z: f64) -> usize {
    let mut index = 0;
    for (i, s) in layers.iter().enumerate() {
        if s.top <= z + CONTACT {
            index = i;
        }
    }
    index
}

fn layers(doc: &AnchoredDocument) -> Vec<Layer> {
    let strata = &doc.ground.strata;
    strata
        .iter()
        .enumerate()
        .map(|(i, s)| Layer {
            name: doc.stratum_name(i),
            top: s.top_depth,
            bottom: strata.get(i + 1).map_or(f64::INFINITY, |n| n.top_depth),
            transfer: s.bond_ultimate_transfer,
            bond_allowed: s.bond_allowed_value(),
        })
        .collect()
}

/// `φ′` of the critical plane (D-MB3-7): a number, `"toe"` (the stratum above the seal) or `"min"` (the smallest `φ′`
/// of the retained strata; the default). A stratum that starts at or under the seal is not retained.
fn plane_phi(doc: &AnchoredDocument) -> f64 {
    let h = doc.wall.height;
    let retained = || {
        doc.ground
            .strata
            .iter()
            .filter(move |s| s.top_depth < h)
            .map(|s| s.friction_angle)
    };
    match doc.anchors.plane_phi {
        Some(PlanePhi::Degrees(phi)) => phi,
        Some(PlanePhi::Rule(PlanePhiRule::Toe)) => retained().next_back().unwrap_or(f64::NAN),
        Some(PlanePhi::Rule(PlanePhiRule::Min)) | None => retained().fold(f64::INFINITY, f64::min),
    }
}

/// `q_u` of a uniform transfer, kN/m: the number, or the row of table 6 (the validation rejects any other).
fn uniform_transfer(transfer: &Transfer) -> f64 {
    match transfer {
        Transfer::Number(q) => *q,
        Transfer::Table(table) => Table6Soil::from_name(&table.soil)
            .zip(Table6Density::from_name(&table.density))
            .and_then(|(soil, density)| catalog::table6(soil, density))
            .map_or(f64::NAN, |row| row.transfer),
    }
}

/// The bulb `[l_start, l_end]` (m along the anchor) cut by strata: depth, length, transfer and whether it admits bond.
fn bulb_segments(
    layers: &[Layer],
    z_head: f64,
    theta_deg: f64,
    l_start: f64,
    l_end: f64,
) -> Vec<BulbSegment> {
    let sin = theta_deg.to_radians().sin();
    if sin <= 0.0 {
        // Horizontal: all the bulb is in the stratum of the head.
        let i = stratum_at(layers, z_head);
        let s = &layers[i];
        return vec![BulbSegment {
            stratum: s.name.clone(),
            index: i,
            z0: z_head,
            z1: z_head,
            length: l_end - l_start,
            q_u: s.transfer,
            bond_allowed: s.bond_allowed,
        }];
    }
    let (z0, z1) = (z_head + l_start * sin, z_head + l_end * sin);
    layers
        .iter()
        .enumerate()
        .filter_map(|(i, s)| {
            let (lo, hi) = (s.top.max(z0), s.bottom.min(z1));
            (hi - lo > 1e-12).then(|| BulbSegment {
                stratum: s.name.clone(),
                index: i,
                z0: lo,
                z1: hi,
                length: (hi - lo) / sin,
                q_u: s.transfer,
                bond_allowed: s.bond_allowed,
            })
        })
        .collect()
}

/// The bond length `L_b,req` that carries the load, and whether the strata can carry it.
struct Required {
    length: f64,
    enough: bool,
}

/// `L_b,req` of row `row` (head at `z_head`, inclination `theta_deg`) with the bulb starting at `l_start` (m along the
/// anchor) and the design load `dl`.
///
/// With a uniform transfer, `DL·FS / q_u`. With `by_stratum` the transfer of each stratum is accumulated along the anchor
/// from the start of the bulb: the bulb takes the whole length of a stratum while the load is not carried, and the part of
/// the last one that it needs. A stratum that the calculation reaches without `bond_ultimate_transfer` is an error of the
/// document (MB3-E3). If the last stratum has no adherence the load cannot be carried: the result is `enough: false` with
/// the length of the strata above it, so that the numbers stay finite.
fn bond_required(
    layers: &[Layer],
    bond: &ResolvedBond,
    row: usize,
    z_head: f64,
    theta_deg: f64,
    dl: f64,
    l_start: f64,
) -> Result<Required, WallError> {
    let need = dl * bond.factor_of_safety;
    if !bond.by_stratum {
        let transfer = bond
            .ultimate_transfer
            .as_ref()
            .map_or(f64::NAN, uniform_transfer);
        return Ok(Required {
            length: need / transfer,
            enough: true,
        });
    }
    let missing = |stratum: usize| WallError::InvalidDocument {
        path: format!("ground.strata[{stratum}].bond_ultimate_transfer"),
        message: format!("falta: la fila {} usa by_stratum", row + 1),
    };
    let sin = theta_deg.to_radians().sin();
    if sin <= 0.0 {
        // Horizontal: one stratum, the one of the head.
        let j = stratum_at(layers, z_head);
        let q = layers[j].transfer.ok_or_else(|| missing(j))?;
        return Ok(if q > 0.0 {
            Required {
                length: need / q,
                enough: true,
            }
        } else {
            Required {
                length: 0.0,
                enough: false,
            }
        });
    }
    let z = z_head + l_start * sin;
    let (mut done, mut total) = (0.0, 0.0);
    for (j, layer) in layers.iter().enumerate().skip(stratum_at(layers, z)) {
        let q = layer.transfer.ok_or_else(|| missing(j))?;
        if layer.bottom.is_infinite() {
            // The last stratum goes down to infinity: it carries what is left if it has any adherence.
            return Ok(if q > 0.0 {
                Required {
                    length: total + (need - done) / q,
                    enough: true,
                }
            } else {
                Required {
                    length: total,
                    enough: false,
                }
            });
        }
        let length = (layer.bottom - layer.top.max(z)) / sin;
        if q * length >= need - done {
            return Ok(if q > 0.0 {
                Required {
                    length: total + (need - done) / q,
                    enough: true,
                }
            } else {
                Required {
                    length: total,
                    enough: false,
                }
            });
        }
        done += q * length;
        total += length;
    }
    Ok(Required {
        length: total,
        enough: false,
    })
}

/// The bond of a bulb that starts at `l_start`: `L_b,req` and the length `L_b` that is built (rounded up to the step, at
/// least the minimum).
fn bulb(
    layers: &[Layer],
    bond: &ResolvedBond,
    row: usize,
    z_head: f64,
    theta_deg: f64,
    dl: f64,
    l_start: f64,
) -> Result<(Required, f64), WallError> {
    let required = bond_required(layers, bond, row, z_head, theta_deg, dl, l_start)?;
    let lb = num::ceil_step(required.length, bond.length_step).max(bond.min_length);
    Ok((required, lb))
}

/// MB3-E5 (H-B-01): the smallest `L_f ≥ a` for which the centre of the bulb of row 1 is at `min_cover` or deeper, with
/// `c = (min_cover − z) / sin θ` and `g(L_f) = L_f + L_b(L_f) / 2` (the same arithmetic as `cover_min` of the prototype).
///
/// `g` grows with `L_f` (lowering the bulb by δ does not shorten `L_b` by more than δ), except for the jumps of the
/// rounding of `L_b`, of at most one step. If `L_b` does not change between `a` and the candidate `c − L_b(a)/2`, the
/// candidate is exact (always so with a uniform transfer: the same number as the 0.1). If it changes, the result is
/// bracketed between an `L_f` that does not reach and one that does, and bisected until the midpoint equals an end. If
/// `L_b` went down, the upper bound comes from the growing loop first.
fn cover_min(
    bulb_at: &impl Fn(f64) -> Result<(Required, f64), WallError>,
    a: f64,
    c: f64,
) -> Result<f64, WallError> {
    let lb_a = bulb_at(a)?.1;
    let x = c - lb_a / 2.0;
    if x <= a {
        return Ok(a);
    }
    let lb_x = bulb_at(x)?.1;
    if lb_x == lb_a {
        return Ok(x);
    }
    let (mut lo, mut hi) = (a, x);
    if x + lb_x / 2.0 < c {
        // The bulb went into a stronger stratum: `L_b` went down and `x` falls short.
        lo = x;
        for _ in 0..50 {
            let next = c - bulb_at(hi)?.1 / 2.0;
            if next <= hi {
                break;
            }
            hi = next;
        }
        if hi + bulb_at(hi)?.1 / 2.0 < c {
            // No bound that reaches: the loop of the caller goes on from here.
            return Ok(hi);
        }
    }
    for _ in 0..200 {
        let mid = 0.5 * (lo + hi);
        if mid <= lo || mid >= hi {
            break;
        }
        if mid + bulb_at(mid)?.1 / 2.0 >= c {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    Ok(hi)
}

/// The first stratum under `j` that admits bond.
fn next_allowed(layers: &[Layer], j: usize) -> Option<usize> {
    (j + 1..layers.len()).find(|&k| layers[k].bond_allowed)
}

fn reason_code(reason: RowReason) -> &'static str {
    match reason {
        RowReason::BondExceedsMax => "bond_exceeds_max",
        RowReason::CoverBelowMin => "cover_below_min",
        RowReason::BulbWithoutAllowedStratum => "bulb_without_allowed_stratum",
        RowReason::BondStartNoAllowedStratum => "bond_start_no_allowed_stratum",
        RowReason::BondCapacityInsufficient => "bond_capacity_insufficient",
    }
}

/// The rows of the design. `tributary` and `hinge` are the loads of the anchors of A (kN/m), one per row.
///
/// A row that cannot be built is not an error: it comes out with `feasible: false` and its `reasons` (MB3-E3). The only
/// error is a document with `by_stratum` and a stratum that the bulb needs and that has no transfer.
pub fn design(
    doc: &AnchoredDocument,
    tributary: &[f64],
    hinge: &[f64],
) -> Result<Designed, WallError> {
    let h = doc.wall.height;
    let layers = layers(doc);
    let phi = plane_phi(doc);
    let smts = match doc.anchors.tendon.kind {
        TendonKind::Strand => doc.anchors.tendon.strand_smts,
        TendonKind::Bar => None,
    };
    let mut rows = Vec::with_capacity(doc.anchors.rows.len());
    let mut warnings = Vec::new();
    for (i, row) in doc.anchors.rows.iter().enumerate() {
        let z = row.depth;
        let path = format!("anchors.rows[{i}]");
        // `validate` guarantees both values.
        let theta_deg = doc.row_inclination(i).unwrap_or(f64::NAN);
        let s = doc.row_spacing(i).unwrap_or(f64::NAN);
        let bond = doc.row_bond(i);
        let free = doc.row_unbonded(i);
        let theta = theta_deg.to_radians();
        let sin = theta.sin();

        let margin = match free.margin {
            Margin::Auto(_) => anchors::margin_auto(h),
            Margin::Meters(chi) => chi,
        };
        let dl = tributary[i] * s / theta.cos();
        let crossing = anchors::crossing_length(h, z, phi, theta_deg);
        let unbonded = anchors::unbonded(h, z, phi, theta_deg, margin, free.min_length);
        let mut governs = if unbonded.geometric >= free.min_length {
            Governs::Geometry
        } else {
            Governs::Minimum
        };

        // The free length only grows (the cover and `start: "auto"` only lengthen it), and the bond length depends on where
        // the bulb starts: repeat until neither moves it (with a uniform transfer the first pass is the last).
        let mut lf = unbonded.adopted;
        let mut cover_failed = false;
        let mut no_start_stratum = false;
        let bulb_at = |x: f64| bulb(&layers, &bond, i, z, theta_deg, dl, x);
        for _ in 0..PASSES {
            let mut next = lf;
            if i == 0 {
                // MB-15: the cover of the centre of the upper bulb (MB3-E5: the smallest `L_f` that reaches it).
                if theta_deg > 0.0 {
                    let cover = cover_min(&bulb_at, next, (doc.anchors.min_cover - z) / sin)?;
                    if cover > next {
                        next = cover;
                        governs = Governs::Cover;
                    }
                } else {
                    cover_failed = z < doc.anchors.min_cover - TOL;
                }
            }
            if bond.start == BondStart::Auto && theta_deg > 0.0 {
                // `start: "auto"`: the free length goes on to the first stratum that admits bond.
                let j = stratum_at(&layers, z + next * sin);
                if !layers[j].bond_allowed {
                    match next_allowed(&layers, j) {
                        None => no_start_stratum = true,
                        Some(k) => {
                            let extension = (layers[k].top - z) / sin;
                            if extension > next {
                                next = extension;
                                governs = Governs::BondStratum;
                            }
                        }
                    }
                }
            }
            if next <= lf + 1e-15 {
                break;
            }
            lf = next;
        }
        let (required, lb) = bulb_at(lf)?;
        let cover = if theta_deg > 0.0 {
            z + (lf + lb / 2.0) * sin
        } else {
            z
        };
        let segments = bulb_segments(&layers, z, theta_deg, lf, lf + lb);
        let weak: Vec<&BulbSegment> = segments.iter().filter(|g| !g.bond_allowed).collect();
        // `fold` from `0.0`: the empty `f64` sum is `-0.0` (H-B-02).
        let weak_length = weak.iter().fold(0.0, |sum, g| sum + g.length);
        let no_allowed = !segments.is_empty() && weak.len() == segments.len();
        // MB3-E12-3: the table of the row itself (not the common one: that warning is the first of all, once) goes first in
        // the group of the row, before `bond_in_weak_stratum`. It does not change the feasibility.
        if let Some(Transfer::Table(table)) = row
            .bond
            .as_ref()
            .and_then(|own| own.ultimate_transfer.as_ref())
        {
            warnings.extend(report::density_mismatch(
                table,
                &format!("{path}.bond.ultimate_transfer.spt_n"),
            ));
        }
        if !no_allowed && !weak.is_empty() {
            let names: BTreeSet<&str> = weak.iter().map(|g| g.stratum.as_str()).collect();
            warnings.push(Warning {
                code: WarningCode::BondInWeakStratum,
                message: format!(
                    "el bulbo pasa por {} ({weak_length:.2} m de {lb:.2} m)",
                    names.into_iter().collect::<Vec<_>>().join(", ")
                ),
                path: path.clone(),
            });
        }

        // The reasons, in a fixed order (MB3-E3).
        let mut reasons = Vec::new();
        if lb > bond.max_length + TOL {
            reasons.push(RowReason::BondExceedsMax);
        }
        if i == 0 && (cover < doc.anchors.min_cover - TOL || cover_failed) {
            reasons.push(RowReason::CoverBelowMin);
        }
        if no_allowed {
            reasons.push(RowReason::BulbWithoutAllowedStratum);
        }
        if no_start_stratum {
            reasons.push(RowReason::BondStartNoAllowedStratum);
        }
        if !required.enough {
            reasons.push(RowReason::BondCapacityInsufficient);
        }
        if !reasons.is_empty() {
            let codes: Vec<&str> = reasons.iter().map(|r| reason_code(*r)).collect();
            warnings.push(Warning {
                code: WarningCode::RowNotFeasible,
                message: format!("la fila {} no es viable: {}", i + 1, codes.join(", ")),
                path: path.clone(),
            });
        }
        // MB3-E9 E-8 (O-P1): after the warnings of the row; it does not change the feasibility.
        if theta_deg < PRACTICE_INCLINATION_MIN {
            warnings.push(Warning {
                code: WarningCode::AnchorInclinationBelowPractice,
                message: format!(
                    "fila {}: θ = {}° está por debajo de la práctica habitual (10° a 45°; GEC 4 recomienda 15° a 30° para la \
                     inyección): con un anclaje casi horizontal el recubrimiento exige tramos libres muy largos",
                    i + 1,
                    dec(theta_deg, 1)
                ),
                path: doc.row_inclination_path(i),
            });
        }
        rows.push(RowReport {
            depth: z,
            inclination: theta_deg,
            spacing: s,
            design_load: dl,
            vertical_load: dl * sin,
            design_load_hinge: hinge[i] * s / theta.cos(),
            crossing_length: crossing,
            unbonded_geometric: unbonded.geometric,
            unbonded_length: lf,
            unbonded_governs: governs,
            margin,
            bond_required: required.length,
            bond_length: lb,
            anchor_length: lf + lb,
            cover: (i == 0).then_some(cover),
            bulb_center_depth: cover,
            x_tip: (lf + lb) * theta.cos(),
            strands: smts.map(|smts| anchors::strands(dl, smts)),
            bulb: Bulb {
                z_start: z + lf * sin,
                z_end: z + (lf + lb) * sin,
                segments,
                weak_length,
                plane_phi: phi,
            },
            feasible: reasons.is_empty(),
            reasons,
        });
    }
    Ok(Designed { rows, warnings })
}

#[cfg(test)]
mod tests {
    //! `cover_min` on its own, with a bond length `L_b(x)` written by hand: the contract of MB3-E5 (the smallest `L_f ≥ a`
    //! with `L_f + L_b/2 ≥ c`) read on a single call, without the repetition of the caller that would hide a bound that
    //! does not reach.

    use super::*;

    /// A bulb whose `L_b` is `lb(x)`; the transfer is not read.
    fn bulb_of(lb: impl Fn(f64) -> f64) -> impl Fn(f64) -> Result<(Required, f64), WallError> {
        move |x| {
            let length = lb(x);
            Ok((
                Required {
                    length,
                    enough: true,
                },
                length,
            ))
        }
    }

    fn g(lb: &impl Fn(f64) -> f64, x: f64) -> f64 {
        x + lb(x) / 2.0
    }

    #[test]
    fn a_free_length_that_already_reaches_the_cover_stays() {
        let lb = |_: f64| 8.0;
        // c − L_b/2 = 6 ≤ a = 10.
        assert_eq!(cover_min(&bulb_of(lb), 10.0, 10.0).unwrap(), 10.0);
    }

    #[test]
    fn a_constant_bond_length_gives_the_exact_candidate() {
        let lb = |_: f64| 8.0;
        assert_eq!(cover_min(&bulb_of(lb), 2.0, 30.0).unwrap(), 30.0 - 4.0);
    }

    #[test]
    fn when_the_bond_length_goes_down_the_result_still_reaches_the_cover() {
        // The bulb goes into a stronger stratum at 30 m: L_b drops from 20 to 6 and the candidate 30 falls short.
        let lb = |x: f64| if x < 30.0 { 20.0 } else { 6.0 };
        let c = 40.0;
        let found = cover_min(&bulb_of(lb), 10.0, c).unwrap();
        assert!(g(&lb, found) >= c, "g = {} < {c}", g(&lb, found));
        assert!((found - 37.0).abs() < 1e-12, "{found}");
        // And it is the smallest: a hair less does not reach.
        assert!(g(&lb, found - 1e-9) < c);
    }

    #[test]
    fn when_the_bond_length_goes_up_the_result_is_bracketed_and_bisected() {
        // The bulb goes into a weaker stratum at 24 m: L_b grows from 8 to 16 (a weak stratum or a jump of the rounding).
        // The candidate 36 − 4 = 32 reaches the cover but is not the smallest: with L_b = 16 it is enough with 36 − 8 = 28.
        let lb = |x: f64| if x < 24.0 { 8.0 } else { 16.0 };
        let c = 36.0;
        let found = cover_min(&bulb_of(lb), 10.0, c).unwrap();
        assert!(g(&lb, found) >= c);
        assert!((found - 28.0).abs() < 1e-12, "{found}");
        assert!(g(&lb, found - 1e-9) < c);
    }

    #[test]
    fn the_bisection_runs_until_the_midpoint_equals_an_end() {
        // A jump of L_b at a position that is not a round number, with the cover just above `g` before it and below `g`
        // after it: the smallest L_f is the jump, and 3 steps of bisection would leave the end far from it.
        let jump = 17.123_456_789_012_345;
        let lb = move |x: f64| if x < jump { 4.0 } else { 7.0 };
        let c = jump + 3.0;
        let found = cover_min(&bulb_of(lb), 1.0, c).unwrap();
        assert!(g(&lb, found) >= c);
        assert!((found - jump).abs() < 1e-12, "{found} contra {jump}");
    }

    #[test]
    fn the_predicate_reads_the_rounded_bond_length() {
        // `Required.length` is the load over the transfer and `L_b` its rounding up to 1 m; the cover is asked of the rounded
        // one. L_b(x) = ⌈5 + 0,2·x⌉ is 9 from x = 15, so the smallest L_f is 20 − 9/2 = 15,5 (with the unrounded length it
        // would be 15,909).
        let req = |x: f64| 5.0 + 0.2 * x;
        let bulb = move |x: f64| {
            Ok((
                Required {
                    length: req(x),
                    enough: true,
                },
                req(x).ceil(),
            ))
        };
        let found = cover_min(&bulb, 1.0, 20.0).unwrap();
        assert!((found - 15.5).abs() < 1e-12, "{found}");
    }
}
