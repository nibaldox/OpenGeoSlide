//! Grid of alternatives, ranking, runner-up gap, near tie, comparison and sensitivity (contract §2.4 and §2.5;
//! MB-23 to MB-25). The alternative itself is `design::alternative`; this module sweeps the grid and ranks it.

use crate::design::{self, Inputs, Rules};
use crate::error::WallError;
use crate::model;
use crate::num;
use crate::report::{
    Alternative, Comparison, Gap, GridReport, ObjectiveReport, Optimization, Rank, Sensitivity,
};

/// MB-24: below this relative gap between the first two of the ranking, the near tie is reported.
const NEAR_TIE_GAP: f64 = 0.005;
/// MB-24: every viable alternative with `obj ≤ obj₁ · 1,005` is part of the near tie.
const NEAR_TIE_BAND: f64 = 1.005;
/// Length of the ranking (§4: at most three).
const RANKING_LEN: usize = 3;

/// The values of one axis of the grid (§2.5); the error carries the path of the axis.
fn axis(grid: &model::Grid, path: &str) -> Result<Vec<f64>, WallError> {
    num::grid(grid.from, grid.to, grid.step).map_err(|message| WallError::InvalidDocument {
        path: path.to_string(),
        message,
    })
}

/// Every alternative of the grid: `s` outside and `θ` inside, both increasing (§2.4).
fn sweep(inp: &Inputs, spacing: &[f64], inclination: &[f64], rules: Rules) -> Vec<Alternative> {
    let mut out = Vec::with_capacity(spacing.len() * inclination.len());
    for &s in spacing {
        for &theta in inclination {
            out.push(design::alternative(inp, s, theta, rules));
        }
    }
    out
}

/// The viable alternatives with their objective, in the order of MB-23: smaller objective, then smaller `s`, then
/// smaller `θ`.
fn ranked(alts: &[Alternative]) -> Vec<(f64, &Alternative)> {
    let mut viable: Vec<(f64, &Alternative)> = alts
        .iter()
        .filter_map(|a| {
            if a.feasible {
                a.objective.map(|o| (o, a))
            } else {
                None
            }
        })
        .collect();
    viable.sort_by(|(oa, a), (ob, b)| {
        oa.total_cmp(ob)
            .then(a.spacing.total_cmp(&b.spacing))
            .then(a.inclination.total_cmp(&b.inclination))
    });
    viable
}

fn rank(objective: f64, a: &Alternative) -> Rank {
    Rank {
        spacing: a.spacing,
        inclination: a.inclination,
        objective,
    }
}

/// `(s, θ)` of the first of a ranking, to compare two optima.
fn optimum_point(ranking: &[(f64, &Alternative)]) -> Option<(f64, f64)> {
    ranking.first().map(|(_, a)| (a.spacing, a.inclination))
}

/// The optimization of a document with `optimization` (§4): the sweep under `rules`, the ranking, the runner-up gap,
/// the near tie (MB-24), the comparison with the document's alternative and the sensitivity to the rounding of the
/// bond (MB-25).
pub(crate) fn optimize(
    inp: &Inputs,
    opt: &model::Optimization,
    design_alt: &Alternative,
    rules: Rules,
) -> Result<Optimization, WallError> {
    let spacing = axis(&opt.spacing, "optimization.spacing")?;
    let inclination = axis(&opt.inclination, "optimization.inclination")?;

    // MB-23: the sweep, the viable ones in order, the optimum and the first three.
    let alternatives = sweep(inp, &spacing, &inclination, rules);
    let feasible = alternatives.iter().filter(|a| a.feasible).count() as u32;
    let viable = ranked(&alternatives);
    let optimum = viable.first().map(|(_, a)| (*a).clone());
    let ranking: Vec<Rank> = viable
        .iter()
        .take(RANKING_LEN)
        .map(|(o, a)| rank(*o, a))
        .collect();

    // MB-24: gap between the first two, and the near tie when it is below 0,5 %.
    let runner_up_gap = match (viable.first(), viable.get(1)) {
        (Some((first, _)), Some((second, _))) => Some(Gap {
            absolute: second - first,
            relative: (second - first) / first,
        }),
        _ => None,
    };
    let mut near_tie = Vec::new();
    if let (Some(gap), Some((first, _))) = (&runner_up_gap, viable.first()) {
        if gap.relative < NEAR_TIE_GAP {
            for (o, a) in &viable {
                if *o <= first * NEAR_TIE_BAND {
                    near_tie.push(rank(*o, a));
                }
            }
        }
    }

    // §4: the document's alternative minus the optimum, `null` when either is infeasible.
    let comparison = match (
        design_alt.objective,
        optimum.as_ref().and_then(|a| a.objective),
    ) {
        (Some(design), Some(best)) => Some(Comparison {
            savings: design - best,
            savings_ratio: (design - best) / design,
        }),
        _ => None,
    };

    // MB-25: the same sweep with the bond unrounded (`L_b = max(L_b,mín; L_b,req)`).
    let unrounded_rules = Rules {
        round_bond: false,
        ..rules
    };
    let unrounded = sweep(inp, &spacing, &inclination, unrounded_rules);
    let unrounded_viable = ranked(&unrounded);
    let design_unrounded = design::alternative(inp, inp.s_doc, inp.theta_doc, unrounded_rules);
    let sensitivity = Sensitivity {
        rule: "bond_unrounded".to_string(),
        design_objective: design_unrounded.objective,
        feasible: unrounded.iter().filter(|a| a.feasible).count() as u32,
        ranking: unrounded_viable
            .iter()
            .take(RANKING_LEN)
            .map(|(o, a)| rank(*o, a))
            .collect(),
        optimum_changes: optimum_point(&viable) != optimum_point(&unrounded_viable),
    };

    Ok(Optimization {
        grid: GridReport {
            spacing,
            inclination,
        },
        objective: ObjectiveReport {
            embedment: rules.embedment,
            count: rules.count,
        },
        alternatives,
        feasible,
        optimum,
        ranking,
        runner_up_gap,
        near_tie,
        comparison,
        sensitivity,
        equations: vec![
            "MB-23".to_string(),
            "MB-24".to_string(),
            "MB-25".to_string(),
        ],
    })
}
