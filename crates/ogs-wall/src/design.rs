//! Design of the document (contract §2 and §4): the envelope and the loads, one alternative (MB-9 to MB-22) and, with
//! `optimization`, the sweep of `sweep.rs` (MB-23 to MB-25). The order of the alternative is the order of `Wall.design`
//! in the oracle (`verification/wall/oraculo.py`): loads, margin, free lengths, bond, cover, strands, embedment, moment
//! and profile, viability and totals.

use crate::anchors::{self, CoverError};
use crate::catalog::{self, Profile, Table6Density, Table6Soil};
use crate::error::WallError;
use crate::model::{CountRule, EmbedmentChoice, Margin, SoldierPileDocument, TendonKind, Transfer};
use crate::num;
use crate::pile;
use crate::pressure::{self, Envelope};
use crate::report::{
    Alternative, GovernsMoment, Loads, Optimization, Pressure, Rank, Reason, Report,
    UnbondedGoverns,
};
use crate::sweep;

/// Rules that change between the alternatives of one report (§2.4): the rounding of the bond (MB-14, or none in the
/// sensitivity of MB-25), the embedment of the objective (`minimum` or `adopted`) and the count of piles (`ceil` or
/// `linear`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Rules {
    pub round_bond: bool,
    pub embedment: EmbedmentChoice,
    pub count: CountRule,
}

/// The data of the document that does not depend on `s` or `θ`.
pub(crate) struct Inputs {
    pub h: f64,
    pub b: f64,
    pub clearance: f64,
    pub length: f64,
    pub z: [f64; 2],
    pub gamma1: f64,
    pub phi1: f64,
    pub gamma2: f64,
    pub phi2: f64,
    pub envelope: Envelope,
    /// Uniform surcharge `q` (kPa): it enters the active pressure below the excavation (MB-19 and MB-21, MB-E16 point 4).
    pub surcharge: f64,
    /// `T_H1`, `T_H2` (kN/m).
    pub th: [f64; 2],
    /// `R` (kN/m).
    pub reaction: f64,
    pub m1: f64,
    pub m23: f64,
    pub m_max: f64,
    pub governs: GovernsMoment,
    pub q_ult: f64,
    pub fs_bond: f64,
    pub bond_min: f64,
    pub bond_max: f64,
    pub bond_step: f64,
    pub unbonded_min: f64,
    pub margin: Margin,
    pub min_cover: f64,
    /// `SMTS` of the strands; `None` with a bar.
    pub smts: Option<f64>,
    pub fy: f64,
    pub ratio: f64,
    /// Profiles by increasing section modulus (MB-E7): a stable sort, so a tie keeps the order of the document.
    pub profiles: Vec<Profile>,
    pub fs_passive: f64,
    pub embedment_step: f64,
    pub with_active: bool,
    /// Spacing and inclination of the document's alternative.
    pub s_doc: f64,
    pub theta_doc: f64,
}

impl Inputs {
    /// The data of a validated document.
    pub(crate) fn new(doc: &SoldierPileDocument) -> Result<Self, WallError> {
        let (wall, ground, anchors, pile) = (&doc.wall, &doc.ground, &doc.anchors, &doc.pile);
        let (z1, z2) = (anchors.rows[0].depth, anchors.rows[1].depth);
        let envelope = Envelope::new(
            wall.height,
            z1,
            z2,
            ground.retained.unit_weight,
            ground.retained.friction_angle,
            ground.surcharge(),
        );
        let (t1, t2, reaction) = envelope.tributary();
        let (m1, m23) = envelope.moments();
        let mut profiles = pile.profiles();
        profiles.sort_by(|a, b| a.section_modulus.total_cmp(&b.section_modulus));
        let smts = match anchors.tendon.kind {
            TendonKind::Strand => anchors.tendon.strand_smts,
            TendonKind::Bar => None,
        };
        Ok(Self {
            h: wall.height,
            b: wall.shaft_diameter,
            clearance: pile.radial_clearance,
            length: wall.length,
            z: [z1, z2],
            gamma1: ground.retained.unit_weight,
            phi1: ground.retained.friction_angle,
            gamma2: ground.below_subgrade.unit_weight,
            phi2: ground.below_subgrade.friction_angle,
            envelope,
            surcharge: ground.surcharge(),
            th: [t1, t2],
            reaction,
            m1,
            m23,
            m_max: m1.max(m23),
            governs: if m1 > m23 {
                GovernsMoment::M1
            } else {
                GovernsMoment::M23
            },
            q_ult: transfer(&anchors.bond.ultimate_transfer)?,
            fs_bond: anchors.bond.factor_of_safety,
            bond_min: anchors.bond.min_length,
            bond_max: anchors.bond.max_length,
            bond_step: anchors.bond.length_step,
            unbonded_min: anchors.unbonded_min_length(),
            margin: anchors.unbonded_margin(),
            min_cover: anchors.min_cover,
            smts,
            fy: pile.steel_yield,
            ratio: pile.allowable_ratio,
            profiles,
            fs_passive: pile.embedment.factor_of_safety,
            embedment_step: pile.embedment.length_step,
            with_active: pile.embedment.active_pressure(),
            s_doc: anchors.spacing,
            theta_doc: anchors.inclination,
        })
    }
}

/// `q_u` in kN/m: the number, or the row of table 6 (§2.2). A combination outside the table is a document error.
fn transfer(transfer: &Transfer) -> Result<f64, WallError> {
    match transfer {
        Transfer::Number(kn_per_m) => Ok(*kn_per_m),
        Transfer::Table(table) => {
            let row = Table6Soil::from_name(&table.soil)
                .zip(Table6Density::from_name(&table.density))
                .and_then(|(soil, density)| catalog::table6(soil, density));
            row.map(|row| row.transfer)
                .ok_or_else(|| WallError::InvalidDocument {
                    path: "anchors.bond.ultimate_transfer".to_string(),
                    message: format!(
                        "combinación no válida de la tabla 6 de FHWA: soil \"{}\" con density \"{}\"",
                        table.soil, table.density
                    ),
                })
        }
    }
}

/// The rules of the document: its objective, or the default one (`minimum`, `ceil`) without `optimization`.
fn document_rules(doc: &SoldierPileDocument) -> Rules {
    let (embedment, count) = match &doc.optimization {
        Some(opt) => (opt.embedment_choice(), opt.count_rule()),
        None => (EmbedmentChoice::default(), CountRule::default()),
    };
    Rules {
        round_bond: true,
        embedment,
        count,
    }
}

/// One alternative with spacing `s` and inclination `θ` (MB-9 to MB-22, §2.4) under `rules`.
pub(crate) fn alternative(inp: &Inputs, s: f64, theta: f64, rules: Rules) -> Alternative {
    let rad = theta.to_radians();
    let n = match rules.count {
        CountRule::Ceil => num::ceil_count(inp.length / s),
        CountRule::Linear => inp.length / s,
    };

    // MB-9 and MB-12; MB-11 and MB-13.
    let design_load = inp.th.map(|t| t * s / rad.cos());
    let vertical_load = design_load.map(|dl| dl * rad.sin());
    let margin = match &inp.margin {
        Margin::Auto(_) => anchors::margin_auto(inp.h),
        Margin::Meters(chi) => *chi,
    };
    let free = inp
        .z
        .map(|z| anchors::unbonded(inp.h, z, inp.phi1, theta, margin, inp.unbonded_min));
    let crossing = inp
        .z
        .map(|z| anchors::crossing_length(inp.h, z, inp.phi1, theta));

    // MB-14, rounded as the sweep says or unrounded (MB-25).
    let step = rules.round_bond.then_some(inp.bond_step);
    let bond = [0, 1].map(|i| {
        anchors::bond(
            design_load[i],
            inp.fs_bond,
            inp.q_ult,
            inp.bond_min,
            inp.bond_max,
            step,
        )
    });

    // MB-15: the cover of the upper bulb corrects the free length of the first row only (MB-E4 for θ = 0).
    let (lf1, cover, cover_ok) = match anchors::cover_fix(
        inp.z[0],
        free[0].adopted,
        bond[0].adopted,
        theta,
        inp.min_cover,
    ) {
        Ok((lf1, cover)) => (lf1, cover, true),
        Err(CoverError::Unreachable { cover }) => (free[0].adopted, cover, false),
    };
    let unbonded_length = [lf1, free[1].adopted];
    let unbonded_governs = [
        if lf1 > free[0].adopted {
            UnbondedGoverns::Cover
        } else if inp.unbonded_min > free[0].geometric {
            UnbondedGoverns::Minimum
        } else {
            UnbondedGoverns::Geometry
        },
        if inp.unbonded_min > free[1].geometric {
            UnbondedGoverns::Minimum
        } else {
            UnbondedGoverns::Geometry
        },
    ];
    let anchor_length = [
        unbonded_length[0] + bond[0].adopted,
        unbonded_length[1] + bond[1].adopted,
    ];

    // MB-16.
    let strands = inp.smts.map(|smts| {
        [
            anchors::strands(design_load[0], smts),
            anchors::strands(design_load[1], smts),
        ]
    });

    // MB-19 to MB-21: the embedment of the document's variant, the one without active pressure, and the adopted one.
    let pile_reaction = inp.reaction * s;
    let embedment_min = pile::broms(
        pile_reaction,
        inp.b,
        inp.gamma1,
        inp.h,
        inp.surcharge,
        inp.gamma2,
        inp.phi2,
        inp.fs_passive,
        inp.with_active,
    );
    let embedment_min_without_active = pile::broms(
        pile_reaction,
        inp.b,
        inp.gamma1,
        inp.h,
        inp.surcharge,
        inp.gamma2,
        inp.phi2,
        inp.fs_passive,
        false,
    );
    let embedment_adopted = num::ceil_step(embedment_min, inp.embedment_step);
    let embedment_fs = pile::broms_fs(
        embedment_adopted,
        pile_reaction,
        inp.b,
        inp.gamma1,
        inp.h,
        inp.surcharge,
        inp.gamma2,
        inp.phi2,
        inp.with_active,
    );

    // MB-17 and MB-18.
    let pile_moment = inp.m_max * s;
    let section_modulus_required = pile::section_modulus_required(pile_moment, inp.fy, inp.ratio);
    let profile = pile::select_profile(
        section_modulus_required,
        inp.b,
        inp.clearance,
        &inp.profiles,
    );

    // §2.4: the reasons of infeasibility, in their order.
    let mut reasons = Vec::new();
    if bond.iter().any(|b| b.exceeds_max) {
        reasons.push(Reason::BondExceedsMax);
    }
    if !cover_ok {
        reasons.push(Reason::CoverBelowMin);
    }
    if profile.is_none() {
        reasons.push(Reason::NoProfile);
    }
    if s < 3.0 * inp.b - 1e-9 {
        reasons.push(Reason::SpacingBelow3b);
    }
    let feasible = reasons.is_empty();

    // MB-23 totals, `null` when the alternative is infeasible.
    let sum_l = anchor_length[0] + anchor_length[1];
    let drilled_anchors = feasible.then_some(n * sum_l);
    let drilled_piles = feasible.then_some(n * (inp.h + embedment_min));
    let drilled_total = feasible.then_some(n * (inp.h + embedment_min + sum_l));
    let drilled_total_adopted = feasible.then_some(n * (inp.h + embedment_adopted + sum_l));
    let objective = match rules.embedment {
        EmbedmentChoice::Minimum => drilled_total,
        EmbedmentChoice::Adopted => drilled_total_adopted,
    };

    Alternative {
        spacing: s,
        inclination: theta,
        piles: n,
        anchors: 2.0 * n,
        design_load,
        vertical_load,
        margin,
        crossing_length: crossing,
        unbonded_geometric: [free[0].geometric, free[1].geometric],
        unbonded_length,
        unbonded_governs,
        bond_required: [bond[0].required, bond[1].required],
        bond_length: [bond[0].adopted, bond[1].adopted],
        anchor_length,
        cover,
        strands,
        pile_reaction,
        embedment_min,
        embedment_min_without_active,
        embedment_adopted,
        embedment_fs,
        pile_moment,
        section_modulus_required,
        profile: profile.map(|p| p.id.clone()),
        profile_section_modulus: profile.map(|p| p.section_modulus),
        profile_diagonal: profile.map(Profile::diagonal),
        feasible,
        reasons,
        drilled_anchors,
        drilled_piles,
        drilled_total,
        drilled_total_adopted,
        objective,
        equations: (9..=22).map(|n| format!("MB-{n}")).collect(),
    }
}

/// Pressure part of the report (MB-1 to MB-5).
fn pressure_report(inp: &Inputs) -> Pressure {
    let env = &inp.envelope;
    let (za, zb) = env.breaks();
    let apparent = pressure::apparent_resultant(inp.gamma1, inp.phi1, inp.h);
    let rankine = pressure::rankine_resultant(inp.gamma1, inp.phi1, inp.h);
    Pressure {
        ka_retained: pressure::rankine_ka(inp.phi1),
        ka_below: pressure::rankine_ka(inp.phi2),
        kp_below: pressure::rankine_kp(inp.phi2),
        rankine_resultant: rankine,
        apparent_resultant: apparent,
        apparent_to_rankine: apparent / rankine,
        pe: env.pe,
        ps: env.ps,
        breaks: [za, zb],
        diagram: [
            [0.0, env.ps],
            [za, env.pe + env.ps],
            [zb, env.pe + env.ps],
            [inp.h, env.ps],
        ],
        equations: (1..=5).map(|n| format!("MB-{n}")).collect(),
    }
}

/// Loads part of the report (MB-6 to MB-8).
fn loads_report(inp: &Inputs) -> Loads {
    Loads {
        th: inp.th,
        reaction: inp.reaction,
        m1: inp.m1,
        m23: inp.m23,
        m_max: inp.m_max,
        governs: inp.governs,
        equations: (6..=8).map(|n| format!("MB-{n}")).collect(),
    }
}

/// Runs the design of a validated soldier-pile document: the alternative of the document and, with `optimization`,
/// the sweep. Every number of the report must be finite (§5).
pub fn run(doc: &crate::model::SoldierPileDocument) -> Result<Report, WallError> {
    let inp = Inputs::new(doc)?;
    let rules = document_rules(doc);
    let design = alternative(&inp, inp.s_doc, inp.theta_doc, rules);
    let optimization = match &doc.optimization {
        Some(opt) => Some(sweep::optimize(&inp, opt, &design, rules)?),
        None => None,
    };
    let mut report = Report {
        engine: format!("ogs-wall {}", crate::VERSION),
        document_version: doc.version.clone(),
        wall_type: "soldier_pile_lagging".to_string(),
        assumptions: crate::report::assumptions(doc),
        pressure: pressure_report(&inp),
        loads: loads_report(&inp),
        design,
        optimization,
        warnings: Vec::new(),
    };
    report.warnings = crate::report::warnings(doc, &report);
    ensure_finite(&report)?;
    Ok(report)
}

/// Collects the first non-finite number of the report, by its path (§5). Serde writes a non-finite number as `null`,
/// so the check reads the values before they are serialized.
#[derive(Default)]
struct Finite {
    first: Option<String>,
}

impl Finite {
    fn all(&mut self, path: &str, values: &[f64]) {
        if self.first.is_none() && values.iter().any(|v| !v.is_finite()) {
            self.first = Some(path.to_string());
        }
    }

    fn one(&mut self, path: &str, value: f64) {
        self.all(path, &[value]);
    }

    fn maybe(&mut self, path: &str, value: Option<f64>) {
        if let Some(value) = value {
            self.one(path, value);
        }
    }
}

fn alternative_finite(f: &mut Finite, path: &str, a: &Alternative) {
    let p = |name: &str| format!("{path}.{name}");
    f.one(&p("spacing"), a.spacing);
    f.one(&p("inclination"), a.inclination);
    f.one(&p("piles"), a.piles);
    f.one(&p("anchors"), a.anchors);
    f.all(&p("design_load"), &a.design_load);
    f.all(&p("vertical_load"), &a.vertical_load);
    f.one(&p("margin"), a.margin);
    f.all(&p("crossing_length"), &a.crossing_length);
    f.all(&p("unbonded_geometric"), &a.unbonded_geometric);
    f.all(&p("unbonded_length"), &a.unbonded_length);
    f.all(&p("bond_required"), &a.bond_required);
    f.all(&p("bond_length"), &a.bond_length);
    f.all(&p("anchor_length"), &a.anchor_length);
    f.one(&p("cover"), a.cover);
    f.one(&p("pile_reaction"), a.pile_reaction);
    f.one(&p("embedment_min"), a.embedment_min);
    f.one(
        &p("embedment_min_without_active"),
        a.embedment_min_without_active,
    );
    f.one(&p("embedment_adopted"), a.embedment_adopted);
    f.one(&p("embedment_fs"), a.embedment_fs);
    f.one(&p("pile_moment"), a.pile_moment);
    f.one(&p("section_modulus_required"), a.section_modulus_required);
    f.maybe(&p("profile_section_modulus"), a.profile_section_modulus);
    f.maybe(&p("profile_diagonal"), a.profile_diagonal);
    f.maybe(&p("drilled_anchors"), a.drilled_anchors);
    f.maybe(&p("drilled_piles"), a.drilled_piles);
    f.maybe(&p("drilled_total"), a.drilled_total);
    f.maybe(&p("drilled_total_adopted"), a.drilled_total_adopted);
    f.maybe(&p("objective"), a.objective);
}

fn rank_finite(f: &mut Finite, path: &str, r: &Rank) {
    f.one(&format!("{path}.spacing"), r.spacing);
    f.one(&format!("{path}.inclination"), r.inclination);
    f.one(&format!("{path}.objective"), r.objective);
}

fn ensure_finite(report: &Report) -> Result<(), WallError> {
    let mut f = Finite::default();
    let p = &report.pressure;
    f.one("pressure.ka_retained", p.ka_retained);
    f.one("pressure.ka_below", p.ka_below);
    f.one("pressure.kp_below", p.kp_below);
    f.one("pressure.rankine_resultant", p.rankine_resultant);
    f.one("pressure.apparent_resultant", p.apparent_resultant);
    f.one("pressure.apparent_to_rankine", p.apparent_to_rankine);
    f.one("pressure.pe", p.pe);
    f.one("pressure.ps", p.ps);
    f.all("pressure.breaks", &p.breaks);
    for (i, point) in p.diagram.iter().enumerate() {
        f.all(&format!("pressure.diagram[{i}]"), point);
    }
    let l = &report.loads;
    f.all("loads.th", &l.th);
    f.one("loads.reaction", l.reaction);
    f.one("loads.m1", l.m1);
    f.one("loads.m23", l.m23);
    f.one("loads.m_max", l.m_max);
    alternative_finite(&mut f, "design", &report.design);
    if let Some(opt) = &report.optimization {
        check_optimization(&mut f, opt);
    }
    match f.first {
        Some(path) => Err(WallError::InvalidDocument {
            path,
            message: "resultado no finito; revise los datos del documento".to_string(),
        }),
        None => Ok(()),
    }
}

fn check_optimization(f: &mut Finite, opt: &Optimization) {
    f.all("optimization.grid.spacing", &opt.grid.spacing);
    f.all("optimization.grid.inclination", &opt.grid.inclination);
    for (i, a) in opt.alternatives.iter().enumerate() {
        alternative_finite(f, &format!("optimization.alternatives[{i}]"), a);
    }
    if let Some(a) = &opt.optimum {
        alternative_finite(f, "optimization.optimum", a);
    }
    for (i, r) in opt.ranking.iter().enumerate() {
        rank_finite(f, &format!("optimization.ranking[{i}]"), r);
    }
    if let Some(gap) = &opt.runner_up_gap {
        f.one("optimization.runner_up_gap.absolute", gap.absolute);
        f.one("optimization.runner_up_gap.relative", gap.relative);
    }
    for (i, r) in opt.near_tie.iter().enumerate() {
        rank_finite(f, &format!("optimization.near_tie[{i}]"), r);
    }
    if let Some(c) = &opt.comparison {
        f.one("optimization.comparison.savings", c.savings);
        f.one("optimization.comparison.savings_ratio", c.savings_ratio);
    }
    let sens = &opt.sensitivity;
    f.maybe(
        "optimization.sensitivity.design_objective",
        sens.design_objective,
    );
    for (i, r) in sens.ranking.iter().enumerate() {
        rank_finite(f, &format!("optimization.sensitivity.ranking[{i}]"), r);
    }
}
