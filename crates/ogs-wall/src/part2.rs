//! Reports of the types of format 0.2 (contract P2.6): the blocks of each type, the `assumptions` and the `warnings`,
//! assembled from the calculation modules (`retaining`, `seismic`, `sheet_pile`). The calculations are not here; this
//! module reads the document, resolves its options (P2.3 to P2.5) and checks that no number of the report is
//! infinite (§5).

use crate::earth::{coulomb_ka, coulomb_kp};
use crate::error::WallError;
use crate::model::{
    CoulombCohesion, DepthRule, EarthThrustDocument, KhSpec, PassiveDepth, RetainingDocument,
    Seismic, SeismicName, SheetPileDocument, SheetWater, Theory, WallType,
};
use crate::pressure::{rankine_ka, rankine_kp};
use crate::report::{
    Assumption, AssumptionKind, AssumptionValue, Coefficients, EarthThrustReport, GeometryReport,
    RetainingReport, SheetPileBlock, SheetPileReport, StabilityReport, Warning, WarningCode,
    WeightRow, es,
};
use crate::retaining::{self, Case, CaseId, Geometry, Options, Soil};
use crate::seismic::{self, SeismicMethod, SeismicRow, SeismicStatus, SeismicTable};
use crate::sheet_pile::{self, SheetPileInput};

/// P2.6: the structural limits of the types of format 0.2 (they differ from §5 because there is a seismic sweep).
const STRUCTURAL_0_2: &str = "no se revisan la capacidad de soporte ni la excentricidad, el diseño estructural ni la estabilidad global";

/// Sources of the equations of the 0.2 types: the technical ones, and the file of the derivations for the own ones.
const EQUATIONS: &str = "docs/empujes-y-muros.md";

/// Engine name in the reports (as in the first part).
fn engine() -> String {
    format!("ogs-wall {}", crate::VERSION)
}

/// A number with `decimals` decimals and the decimal comma (`0,46`).
fn fixed(v: f64, decimals: usize) -> String {
    format!("{v:.decimals$}").replace('.', ",")
}

/// One assumption of the report (P2.6): `id`, value, kind and source.
fn item(
    id: &str,
    value: AssumptionValue,
    kind: AssumptionKind,
    source: impl Into<String>,
) -> Assumption {
    Assumption {
        id: id.to_string(),
        value,
        kind,
        source: source.into(),
    }
}

/// The friction angle of an interface, from its ratio (`δ = r·φ′`) or its angle, and its kind and source.
fn friction_item(
    id: &str,
    ratio: Option<f64>,
    angle: Option<f64>,
    phi_deg: f64,
    what: &str,
) -> Assumption {
    match ratio {
        Some(r) => item(
            id,
            AssumptionValue::Number(r * phi_deg),
            AssumptionKind::Assumption,
            format!("hipótesis del documento: {what} = r·φ′ con r = {}", es(r)),
        ),
        None => item(
            id,
            AssumptionValue::Number(angle.unwrap_or(0.0)),
            AssumptionKind::Given,
            format!("dato del documento (interface.{id}), grados"),
        ),
    }
}

/// `δ` of an interface: the ratio times `φ′`, or the angle (validated: exactly one of them).
fn delta(ratio: Option<f64>, angle: Option<f64>, phi_deg: f64) -> f64 {
    match ratio {
        Some(r) => r * phi_deg,
        None => angle.unwrap_or(0.0),
    }
}

/// The `seismic_coefficients` assumption: `k_v` and the `k_h` of the document (a grid or a list).
fn seismic_item(seismic: &Seismic) -> Result<Assumption, WallError> {
    let kh = match &seismic.kh {
        KhSpec::Grid(grid) => format!(
            "k_h de {} a {} cada {}",
            fixed(grid.from, 3),
            fixed(grid.to, 3),
            fixed(grid.step, 3)
        ),
        KhSpec::List(list) => format!("k_h en una lista de {} valores", list.len()),
    };
    Ok(item(
        "seismic_coefficients",
        AssumptionValue::Text(format!("k_v = {}; {kh}", fixed(seismic.kv_value(), 3))),
        AssumptionKind::Given,
        format!(
            "dato del documento (seismic); Mononobe-Okabe (Kramer, 1996) y Seed y Whitman (1970), EM-4 a EM-6, {EQUATIONS}"
        ),
    ))
}

/// The values of the sweep, from the document's seismic block (`k_h` expanded, `k_v`, and the methods asked for).
fn seismic_table(
    seismic: &Seismic,
    height: f64,
    gamma: f64,
    phi_deg: f64,
    delta_deg: f64,
) -> Result<SeismicTable, WallError> {
    let kh = seismic.kh_values()?;
    let mut table = seismic::sweep(height, gamma, phi_deg, delta_deg, &kh, seismic.kv_value());
    table.methods = seismic
        .methods
        .iter()
        .map(|method| match method {
            SeismicName::MononobeOkabe => SeismicMethod::MononobeOkabe,
            SeismicName::SeedWhitman => SeismicMethod::SeedWhitman,
        })
        .collect();
    Ok(table)
}

// --- Cantilever retaining wall (P2.3, P2.6) ------------------------------------------------------------------------------

/// The report of `cantilever_retaining`: the cases of the theories asked for and, with `seismic`, the sweep.
pub(crate) fn retaining(doc: &RetainingDocument) -> Result<RetainingReport, WallError> {
    let wall = &doc.wall;
    let ground = &doc.ground;
    let interface = &doc.interface;
    let phi1 = ground.backfill.friction_angle;
    let phi2 = ground.foundation.friction_angle;

    let key = wall.key.as_ref().map(|k| (k.depth, k.width, k.offset));
    let geometry = Geometry {
        stem_height: wall.stem.height,
        stem_thickness: wall.stem.thickness,
        base_thickness: wall.base.thickness,
        toe: wall.base.toe,
        heel: wall.base.heel,
        key,
        unit_weight: wall.unit_weight,
    };
    let backfill = Soil {
        unit_weight: ground.backfill.unit_weight,
        friction_angle: phi1,
        cohesion: ground.backfill.cohesion,
    };
    let foundation = Soil {
        unit_weight: ground.foundation.unit_weight,
        friction_angle: phi2,
        cohesion: ground.foundation.cohesion,
    };

    let delta_active = delta(interface.wall_friction_ratio, interface.wall_friction, phi1);
    let delta_base = delta(interface.base_friction_ratio, interface.base_friction, phi2);
    let base_adhesion = interface.base_adhesion.unwrap_or(0.0);
    let surcharge = ground.surcharge();

    // Passive depth and reduction, from `stability.passive` or their defaults (P2.5, MV-3).
    let (depth, reduction, cohesion_case) = match &doc.stability.passive {
        Some(passive) => (passive.depth, passive.reduction, passive.coulomb_cohesion),
        None => (PassiveDepth::default(), 1.0, CoulombCohesion::default()),
    };
    let passive_depth = doc.passive_depth();

    let options = Options {
        delta_active,
        delta_base,
        base_adhesion,
        surcharge,
        passive_depth,
        passive_reduction: reduction,
    };

    // MV-1: weights and arms; the sums are the totals of the report.
    let weights: Vec<WeightRow> = retaining::weights(&geometry, &backfill)
        .into_iter()
        .map(|(part, weight, arm)| WeightRow {
            part: part.to_string(),
            weight,
            arm,
            moment: weight * arm,
        })
        .collect();
    let total_weight: f64 = weights.iter().map(|row| row.weight).sum();
    let resisting_moment_of_weights: f64 = weights.iter().map(|row| row.moment).sum();

    let k_p2_coulomb = coulomb_kp(phi2, delta_base);
    let coefficients = Coefficients {
        ka_rankine: rankine_ka(phi1),
        kp_rankine: rankine_kp(phi2),
        ka_coulomb: coulomb_ka(phi1, delta_active),
        kp_coulomb: k_p2_coulomb,
        kph_coulomb: k_p2_coulomb * delta_base.to_radians().cos(),
        delta_active,
        delta_base,
        adhesion_corresponding_states: foundation.cohesion * delta_base.to_radians().tan()
            / phi2.to_radians().tan(),
    };

    // MV-2 to MV-6: the three cases, filtered by the theories asked for (`stability.cases`).
    let wants_rankine = doc.stability.theories.contains(&Theory::Rankine);
    let wants_coulomb = doc.stability.theories.contains(&Theory::Coulomb);
    let cases: Vec<Case> = retaining::cases(&geometry, &backfill, &foundation, &options)
        .into_iter()
        .filter(|case| match case.id {
            CaseId::Rankine => wants_rankine,
            _ => wants_coulomb,
        })
        .collect();
    let default_case = if wants_coulomb {
        match cohesion_case {
            CoulombCohesion::CorrespondingStates => "coulomb_corresponding_states",
            CoulombCohesion::WedgeWithoutAdhesion => "coulomb_wedge_without_adhesion",
        }
    } else {
        "rankine"
    };

    let height = geometry.height();
    let seismic = match &doc.seismic {
        Some(block) => Some(seismic_table(
            block,
            height,
            backfill.unit_weight,
            phi1,
            delta_active,
        )?),
        None => None,
    };

    let stability = StabilityReport {
        geometry: GeometryReport {
            b: geometry.base_width(),
            h: height,
            passive_depth,
        },
        weights,
        total_weight,
        resisting_moment_of_weights,
        coefficients,
        default_case: default_case.to_string(),
        cases,
    };

    let assumptions = retaining_assumptions(doc, passive_depth, depth, cohesion_case, reduction);
    let warnings = retaining_warnings(
        doc,
        delta_base,
        phi1,
        phi2,
        surcharge,
        &stability.cases,
        seismic.as_ref(),
    );
    let report = RetainingReport {
        engine: engine(),
        document_version: doc.version.clone(),
        wall_type: WallType::CantileverRetaining.name().to_string(),
        assumptions,
        stability,
        seismic,
        warnings,
    };
    ensure_finite_retaining(&report)?;
    Ok(report)
}

/// The assumptions of a cantilever wall, in the order of P2.6 (the seismic one only with `seismic`).
fn retaining_assumptions(
    doc: &RetainingDocument,
    passive_depth: f64,
    depth: PassiveDepth,
    cohesion_case: CoulombCohesion,
    reduction: f64,
) -> Vec<Assumption> {
    let interface = &doc.interface;
    let ground = &doc.ground;
    let theories: Vec<&str> = doc
        .stability
        .theories
        .iter()
        .map(|t| match t {
            Theory::Rankine => "rankine",
            Theory::Coulomb => "coulomb",
        })
        .collect();
    let mut sources = Vec::new();
    if doc.stability.theories.contains(&Theory::Rankine) {
        sources.push(format!("Rankine (1857), EM-1, {EQUATIONS}"));
    }
    if doc.stability.theories.contains(&Theory::Coulomb) {
        sources.push(format!("Coulomb (1776), EM-2, {EQUATIONS}"));
    }

    let (passive_kind, passive_source) = match depth {
        PassiveDepth::Rule(DepthRule::ToKeyBottom) => (
            AssumptionKind::Method,
            format!("MV-3, {EQUATIONS}: recubrimiento + profundidad de la llave"),
        ),
        PassiveDepth::Rule(DepthRule::ToBaseBottom) => (
            AssumptionKind::Method,
            format!("MV-3, {EQUATIONS}: recubrimiento"),
        ),
        PassiveDepth::Meters(_) => (
            AssumptionKind::Given,
            "dato del documento (stability.passive.depth), MV-3".to_string(),
        ),
    };
    let cohesion_name = match cohesion_case {
        CoulombCohesion::CorrespondingStates => "corresponding_states",
        CoulombCohesion::WedgeWithoutAdhesion => "wedge_without_adhesion",
    };

    let mut out = vec![
        item(
            "earth_pressure",
            AssumptionValue::Text(theories.join(", ")),
            AssumptionKind::Method,
            sources.join("; "),
        ),
        friction_item(
            "wall_friction",
            interface.wall_friction_ratio,
            interface.wall_friction,
            ground.backfill.friction_angle,
            "δ_a",
        ),
        friction_item(
            "base_friction",
            interface.base_friction_ratio,
            interface.base_friction,
            ground.foundation.friction_angle,
            "δ_b",
        ),
    ];
    out.push(match interface.base_adhesion {
        Some(adhesion) => item(
            "base_adhesion",
            AssumptionValue::Number(adhesion),
            AssumptionKind::Given,
            "dato del documento (interface.base_adhesion), kPa",
        ),
        None => item(
            "base_adhesion",
            AssumptionValue::Number(0.0),
            AssumptionKind::Assumption,
            "hipótesis: sin adhesión en la base (interface.base_adhesion omitido)",
        ),
    });
    out.push(item(
        "surcharge",
        AssumptionValue::Number(ground.surcharge()),
        AssumptionKind::Given,
        "dato del documento (ground.surcharge); sin el peso sobre el talón; Craig, ej. 6.4",
    ));
    out.push(item(
        "passive_depth",
        AssumptionValue::Number(passive_depth),
        passive_kind,
        passive_source,
    ));
    out.push(item(
        "passive_reduction",
        AssumptionValue::Number(reduction),
        AssumptionKind::Given,
        "dato del documento (stability.passive.reduction; 1 si se omite), MV-5",
    ));
    out.push(item(
        "coulomb_passive_cohesion",
        AssumptionValue::Text(cohesion_name.to_string()),
        AssumptionKind::Method,
        format!("MV-4a y MV-4b, {EQUATIONS}; caso por omisión (D10), el informe trae los dos"),
    ));
    if let Some(seismic) = &doc.seismic {
        if let Ok(entry) = seismic_item(seismic) {
            out.push(entry);
        }
    }
    out
}

/// The warnings of a cantilever wall (P2.6), in their order: the structural limits, the Coulomb passive with wall
/// friction, the cases without base contact (MB-E16 point 1), the sweep without solution, the sweep near its limit,
/// the sweep's new notices (MB-E16 point 5) and the surcharge out of the sweep.
fn retaining_warnings(
    doc: &RetainingDocument,
    delta_base: f64,
    phi1: f64,
    phi2: f64,
    surcharge: f64,
    cases: &[Case],
    seismic: Option<&SeismicTable>,
) -> Vec<Warning> {
    let mut out = vec![Warning {
        code: WarningCode::StructuralChecksNotCovered,
        message: STRUCTURAL_0_2.to_string(),
        path: String::new(),
    }];
    if doc.stability.theories.contains(&Theory::Coulomb) && delta_base > phi2 / 3.0 {
        out.push(Warning {
            code: WarningCode::CoulombPassiveWithWallFriction,
            message: format!(
                "el pasivo de Coulomb se usa con δ_b = {} ° > φ′₂/3 = {} °: con roce grande la curva de Coulomb sobrestima el pasivo",
                fixed(delta_base, 2),
                fixed(phi2 / 3.0, 2)
            ),
            path: "stability.theories".to_string(),
        });
    }
    for (i, case) in cases.iter().enumerate() {
        if case.fs_sliding.is_none() {
            out.push(Warning {
                code: WarningCode::BaseContactLost,
                message: format!(
                    "N = {} kN/m ≤ 0: no hay contacto en compresión bajo la base; la fricción de la base supone contacto y fs_sliding no se calcula (null)",
                    fixed(case.normal, 2)
                ),
                path: format!("stability.cases.{i}"),
            });
        }
    }
    if let Some(table) = seismic {
        push_seismic_warnings(&mut out, table, phi1);
    }
    if doc.seismic.is_some() && surcharge > 0.0 {
        out.push(Warning {
            code: WarningCode::SurchargeNotInSeismic,
            message: format!(
                "la sobrecarga de {} kPa no entra en el barrido sísmico: el barrido usa solo el relleno",
                es(surcharge)
            ),
            path: "ground.surcharge".to_string(),
        });
    }
    out
}

/// The sweep warnings shared by the walls and the earth thrust (P2.6): Mononobe-Okabe without solution, `k_h` above 80 %
/// of `k_h,lím` with a solution, and the two notices of the resultant of MB-E16 point 5.
fn push_seismic_warnings(out: &mut Vec<Warning>, table: &SeismicTable, phi_deg: f64) {
    let no_solution: Vec<&SeismicRow> = table
        .rows
        .iter()
        .filter(|row| row.status == SeismicStatus::NoSolution)
        .collect();
    if let Some(first) = no_solution.first() {
        out.push(Warning {
            code: WarningCode::MononobeOkabeNoSolution,
            message: format!(
                "Mononobe-Okabe no tiene solución en {} de {} filas; la primera es k_h = {} (φ′ = {} ° < ψ = {} °)",
                no_solution.len(),
                table.rows.len(),
                fixed(first.kh, 3),
                fixed(phi_deg, 2),
                fixed(first.psi.unwrap_or(f64::NAN), 2)
            ),
            path: "seismic.kh".to_string(),
        });
    }
    let limit = 0.8 * table.kh_limit;
    if let Some(row) = table
        .rows
        .iter()
        .find(|row| row.status == SeismicStatus::Ok && row.kh > limit)
    {
        out.push(Warning {
            code: WarningCode::SeismicNearLimit,
            message: format!(
                "k_h = {} supera el 80 % de k_h,lím = {}: el empuje queda cerca del límite de Mononobe-Okabe",
                fixed(row.kh, 3),
                fixed(table.kh_limit, 3)
            ),
            path: "seismic.kh".to_string(),
        });
    }
    // MB-E16 point 5: with ΔP_AE < 0 Kramer's convention puts −k_v·P_A at 0,6·H, so the resultant goes under H/3; and a
    // resultant outside (0, H] is reported as null. One notice each, with the path of the first row it touches.
    let negative: Vec<(usize, &SeismicRow)> = table
        .rows
        .iter()
        .enumerate()
        .filter(|(_, row)| {
            row.status == SeismicStatus::Ok && row.delta_pae.is_some_and(|d| d < 0.0)
        })
        .collect();
    if let Some((index, first)) = negative.first() {
        out.push(Warning {
            code: WarningCode::KramerResultantConvention,
            message: format!(
                "ΔP_AE < 0 en {} fila(s) con solución (la primera, k_h = {}): con ΔP_AE negativo la convención de Kramer (EM-5) aplica ΔP_AE a 0,6·H, y la resultante queda bajo H/3",
                negative.len(),
                fixed(first.kh, 3)
            ),
            path: format!("seismic.rows.{index}"),
        });
    }
    let outside: Vec<(usize, &SeismicRow)> = table
        .rows
        .iter()
        .enumerate()
        .filter(|(_, row)| row.status == SeismicStatus::Ok && row.resultant_height.is_none())
        .collect();
    if let Some((index, first)) = outside.first() {
        out.push(Warning {
            code: WarningCode::SeismicResultantOutsideWall,
            message: format!(
                "la resultante de ΔP_AE queda fuera de la altura del muro (0, {} m] en {} fila(s) con solución (la primera, k_h = {}): resultant_height y overturning_moment van null",
                fixed(table.height, 3),
                outside.len(),
                fixed(first.kh, 3)
            ),
            path: format!("seismic.rows.{index}"),
        });
    }
}

// --- Earth thrust (P2.6) --------------------------------------------------------------------------------------------------

/// The report of `earth_thrust`: the seismic sweep of the backfill against a vertical wall.
pub(crate) fn earth_thrust(doc: &EarthThrustDocument) -> Result<EarthThrustReport, WallError> {
    let phi = doc.ground.backfill.friction_angle;
    let gamma = doc.ground.backfill.unit_weight;
    let delta_deg = doc.interface.wall_friction;
    let height = doc.wall.height;
    let seismic = seismic_table(&doc.seismic, height, gamma, phi, delta_deg)?;

    let mut assumptions = vec![item(
        "wall_friction",
        AssumptionValue::Number(delta_deg),
        AssumptionKind::Given,
        "dato del documento (interface.wall_friction), grados",
    )];
    assumptions.push(seismic_item(&doc.seismic)?);

    let mut warnings = vec![Warning {
        code: WarningCode::StructuralChecksNotCovered,
        message: STRUCTURAL_0_2.to_string(),
        path: String::new(),
    }];
    push_seismic_warnings(&mut warnings, &seismic, phi);

    let report = EarthThrustReport {
        engine: engine(),
        document_version: doc.version.clone(),
        wall_type: WallType::EarthThrust.name().to_string(),
        assumptions,
        seismic,
        warnings,
    };
    ensure_finite_earth(&report)?;
    Ok(report)
}

// --- Sheet pile (P2.4, P2.6) ----------------------------------------------------------------------------------------------

/// The report of `cantilever_sheet_pile`: TV-1 to TV-9 and the embedment with its increment (D13).
pub(crate) fn sheet_pile(doc: &SheetPileDocument) -> Result<SheetPileReport, WallError> {
    let soil = &doc.ground.soil;
    let retained = doc.wall.retained_height;
    let gamma = soil.unit_weight;
    // With water: L₁ = depth, L₂ = H − L₁, γ′ = γ_sat − γ_w (validated: γ_sat exists with water). Without it:
    // L₁ = H, L₂ = 0 and γ′ = γ (P2.4).
    let (l1, l2, gamma_submerged, water_text, water_source) = match &doc.ground.water {
        SheetWater::NoWater => (
            retained,
            0.0,
            gamma,
            "sin agua".to_string(),
            "dato del documento (ground.water)",
        ),
        SheetWater::Level(level) => {
            let gamma_w = level.unit_weight_value();
            let sat = soil.unit_weight_sat.unwrap_or(gamma);
            (
                level.depth,
                retained - level.depth,
                sat - gamma_w,
                format!(
                    "nivel {} m; γ_w {} kN/m³",
                    fixed(level.depth, 3),
                    fixed(gamma_w, 2)
                ),
                "dato del documento (ground.water)",
            )
        }
    };
    let fs = doc.design.passive_factor_of_safety.unwrap_or(1.0);
    let increase = doc.design.embedment_increase.unwrap_or(0.0);
    let result = sheet_pile::solve(&SheetPileInput {
        l1,
        l2,
        gamma,
        gamma_submerged,
        phi_deg: soil.friction_angle,
        fs_passive: fs,
    });
    // MB-E16 point 3: an equilibrium that does not close (TV-9) or a geometry out of order is an error, not a result.
    sheet_pile::check(&result).map_err(|message| WallError::InvalidDocument {
        path: "design.passive_factor_of_safety".to_string(),
        message,
    })?;
    let embedment_adopted = result.embedment * (1.0 + increase);
    let block = SheetPileBlock {
        ka: result.ka,
        kp_design: result.kp_design,
        gamma_submerged: result.gamma_submerged,
        l1: result.l1,
        l2: result.l2,
        sigma1: result.sigma1,
        sigma2: result.sigma2,
        l3: result.l3,
        p: result.p,
        zbar: result.zbar,
        sigma5: result.sigma5,
        a1: result.a1,
        a2: result.a2,
        a3: result.a3,
        a4: result.a4,
        l4: result.l4,
        embedment: result.embedment,
        sigma3: result.sigma3,
        sigma4: result.sigma4,
        l5: result.l5,
        z_prime: result.z_prime,
        max_moment: result.max_moment,
        max_moment_depth: result.max_moment_depth,
        embedment_adopted,
        total_length: retained + embedment_adopted,
        diagram: result.diagram,
        residuals: result.residuals,
    };

    let assumptions = vec![
        item(
            "earth_pressure",
            AssumptionValue::Text("rankine".to_string()),
            AssumptionKind::Method,
            format!("Rankine (1857), TV-1, {EQUATIONS}"),
        ),
        item(
            "water",
            AssumptionValue::Text(water_text),
            AssumptionKind::Given,
            water_source,
        ),
        item(
            "passive_factor_of_safety",
            AssumptionValue::Number(fs),
            AssumptionKind::Given,
            "dato del documento (design.passive_factor_of_safety; 1 si se omite)",
        ),
        item(
            "embedment_increase",
            AssumptionValue::Number(increase),
            AssumptionKind::Given,
            "dato del documento (design.embedment_increase; 0 si se omite)",
        ),
        item(
            "method",
            AssumptionValue::Text("Das: tablestaca en voladizo en suelo granular".to_string()),
            AssumptionKind::Method,
            format!(
                "Das, Principles of Foundation Engineering, tablestaca en voladizo en suelo granular; TV-1 a TV-9, {EQUATIONS}"
            ),
        ),
    ];

    let warnings = vec![Warning {
        code: WarningCode::StructuralChecksNotCovered,
        message: STRUCTURAL_0_2.to_string(),
        path: String::new(),
    }];
    let report = SheetPileReport {
        engine: engine(),
        document_version: doc.version.clone(),
        wall_type: WallType::CantileverSheetPile.name().to_string(),
        assumptions,
        sheet_pile: block,
        warnings,
    };
    ensure_finite_sheet(&report)?;
    Ok(report)
}

// --- Finite numbers (§5) ----------------------------------------------------------------------------------------------------

/// Collects the first non-finite number of a report, by its path. Serde writes a non-finite number as `null`, so the
/// check reads the values before they are serialized (as in the first part).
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

    fn finish(self) -> Result<(), WallError> {
        match self.first {
            Some(path) => Err(WallError::InvalidDocument {
                path,
                message: "resultado no finito; revise los datos del documento".to_string(),
            }),
            None => Ok(()),
        }
    }
}

fn seismic_finite(f: &mut Finite, path: &str, table: &SeismicTable) {
    f.one(&format!("{path}.height"), table.height);
    f.one(&format!("{path}.delta"), table.delta);
    f.one(&format!("{path}.kv"), table.kv);
    f.one(&format!("{path}.static_thrust"), table.static_thrust);
    f.one(&format!("{path}.kh_limit"), table.kh_limit);
    for (i, row) in table.rows.iter().enumerate() {
        let p = format!("{path}.rows[{i}]");
        f.one(&format!("{p}.kh"), row.kh);
        f.maybe(&format!("{p}.psi"), row.psi);
        f.maybe(&format!("{p}.kae"), row.kae);
        f.maybe(&format!("{p}.pae"), row.pae);
        f.maybe(&format!("{p}.delta_pae"), row.delta_pae);
        f.maybe(
            &format!("{p}.delta_pae_horizontal"),
            row.delta_pae_horizontal,
        );
        f.one(
            &format!("{p}.delta_pae_seed_whitman"),
            row.delta_pae_seed_whitman,
        );
        f.maybe(&format!("{p}.resultant_height"), row.resultant_height);
        f.maybe(&format!("{p}.overturning_moment"), row.overturning_moment);
    }
}

fn ensure_finite_retaining(report: &RetainingReport) -> Result<(), WallError> {
    let mut f = Finite::default();
    let s = &report.stability;
    f.one("geometry.b", s.geometry.b);
    f.one("geometry.h", s.geometry.h);
    f.one("geometry.passive_depth", s.geometry.passive_depth);
    for (i, row) in s.weights.iter().enumerate() {
        f.all(&format!("weights[{i}]"), &[row.weight, row.arm, row.moment]);
    }
    f.one("total_weight", s.total_weight);
    f.one("resisting_moment_of_weights", s.resisting_moment_of_weights);
    let c = &s.coefficients;
    f.all(
        "coefficients",
        &[
            c.ka_rankine,
            c.kp_rankine,
            c.ka_coulomb,
            c.kp_coulomb,
            c.kph_coulomb,
            c.delta_active,
            c.delta_base,
            c.adhesion_corresponding_states,
        ],
    );
    for (i, case) in s.cases.iter().enumerate() {
        let p = format!("stability.cases[{i}]");
        f.all(
            &p,
            &[
                case.active_h,
                case.active_v,
                case.surcharge_h,
                case.surcharge_v,
                case.passive_h,
                case.passive_v,
                case.normal,
                case.fs_sliding_without_passive,
                case.resisting_moment,
                case.overturning_moment,
                case.fs_overturning,
            ],
        );
        f.maybe(&format!("{p}.fs_sliding"), case.fs_sliding);
        f.maybe(&format!("{p}.wedge_angle"), case.wedge_angle);
    }
    if let Some(table) = &report.seismic {
        seismic_finite(&mut f, "seismic", table);
    }
    f.finish()
}

fn ensure_finite_earth(report: &EarthThrustReport) -> Result<(), WallError> {
    let mut f = Finite::default();
    seismic_finite(&mut f, "seismic", &report.seismic);
    f.finish()
}

fn ensure_finite_sheet(report: &SheetPileReport) -> Result<(), WallError> {
    let mut f = Finite::default();
    let b = &report.sheet_pile;
    let scalars = [
        ("ka", b.ka),
        ("kp_design", b.kp_design),
        ("gamma_submerged", b.gamma_submerged),
        ("l1", b.l1),
        ("l2", b.l2),
        ("sigma1", b.sigma1),
        ("sigma2", b.sigma2),
        ("l3", b.l3),
        ("p", b.p),
        ("zbar", b.zbar),
        ("sigma5", b.sigma5),
        ("a1", b.a1),
        ("a2", b.a2),
        ("a3", b.a3),
        ("a4", b.a4),
        ("l4", b.l4),
        ("embedment", b.embedment),
        ("sigma3", b.sigma3),
        ("sigma4", b.sigma4),
        ("l5", b.l5),
        ("z_prime", b.z_prime),
        ("max_moment", b.max_moment),
        ("max_moment_depth", b.max_moment_depth),
        ("embedment_adopted", b.embedment_adopted),
        ("total_length", b.total_length),
        ("residuals.force", b.residuals.force),
        ("residuals.moment_at_toe", b.residuals.moment_at_toe),
        (
            "residuals.shear_at_max_moment",
            b.residuals.shear_at_max_moment,
        ),
        (
            "residuals.max_moment_integrated",
            b.residuals.max_moment_integrated,
        ),
    ];
    for (name, value) in scalars {
        f.one(&format!("sheet_pile.{name}"), value);
    }
    for (i, point) in b.diagram.iter().enumerate() {
        f.all(&format!("sheet_pile.diagram[{i}]"), point);
    }
    f.finish()
}
