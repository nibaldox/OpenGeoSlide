//! The `anchored_wall` of format 0.3 (contract MB3, D-MB3-10): the pressure by component and the anchor loads.
//!
//! The module is its own: the calculation of the 0.1 and the 0.2 (`pressure`, `anchors`, `pile`, `design`, `sweep`,
//! `part2`, ...) is not used or changed (§0.3), because the generalized envelope moves `P_ap`, `T_H` and `DL` by 1 ULP.
//! Sub-block A gives the `pressure` and `loads` blocks; B adds `rows` (the free length, the bulb by stratum and the
//! strands of each row); C adds its own.
//!
//! - `basal` (sub-block D): the stability of the bottom of the excavation (MB3-E6);
//! - `beam` (sub-block C): the continuous beam and its profile of moment;
//! - `section` (sub-block C): the section of the wall from the moment of the beam;
//! - `diagram`: the piecewise linear diagram with steps;
//! - `pressure`: the three components (earth, surcharge, water) and their sum;
//! - `loads`: the loads of the anchors by tributary areas and by the hinge method;
//! - `rows`: the design of each row of anchors (B).

pub mod basal;
pub mod beam;
pub mod diagram;
pub mod loads;
pub mod pressure;
pub mod rows;
pub mod section;

use crate::error::WallError;
use crate::model::{
    AnchoredDocument, AnchoredWater, Construction, SurchargeCoefficient, SurchargeRule, Transfer,
    WallType,
};
use crate::report::{
    self, AnchoredLoads, AnchoredPressure, AnchoredReport, Assumption, AssumptionKind,
    AssumptionValue, BasalReport, HingeLoads, PressureComponents, PressureResultants, RowReport,
    TributaryLoads, Warning, WarningCode,
};
use diagram::Diagram;
use pressure::{Components, Model};
use section::Section;

/// The report of a validated `anchored_wall` document (`pressure`, `loads`, `rows` and `wall`).
pub fn run(doc: &AnchoredDocument) -> Result<AnchoredReport, WallError> {
    let model = Model::from_document(doc);
    let c = pressure::components(&model);
    let h = model.height;

    let tributary = loads::tributary(&c.total, h, &model.rows);
    let hinge = loads::hinge(&c.total, h, &model.rows);
    let mut supports = model.rows.clone();
    supports.push(h);

    let (wall, wall_warnings) = section::wall(doc, &model, &c, &hinge);

    let earth = c.earth.integral(0.0, h);
    let surcharge = c.surcharge.integral(0.0, h);
    let water = c.water.integral(0.0, h);
    let designed = rows::design(doc, &tributary.anchors, &hinge.anchors)?;
    // MB3-E6 D-2: the assumptions of `basal` go after the ones of A, and its warnings at the end of the order (A, rows,
    // closing, uplift, section and then `basal`).
    let mut assumptions = assumptions(doc);
    let mut warnings = [warnings(doc, designed.warnings), wall_warnings].concat();
    let mut basal_block = None;
    if let Some(mut bottom) = basal::compute(doc, &model)? {
        assumptions.append(&mut bottom.assumptions);
        warnings.append(&mut bottom.warnings);
        basal_block = Some(bottom.block);
    }
    let report = AnchoredReport {
        engine: format!("ogs-wall {}", crate::VERSION),
        document_version: doc.version.clone(),
        wall_type: WallType::AnchoredWall.name().to_string(),
        assumptions,
        pressure: pressure_block(&c, [earth, surcharge, water]),
        loads: AnchoredLoads {
            supports,
            total_resultant: c.total.integral(0.0, h),
            tributary: TributaryLoads {
                limits: tributary.limits,
                anchors: tributary.anchors,
                seal: tributary.seal,
            },
            hinge: HingeLoads {
                anchors: hinge.anchors,
                seal: hinge.seal,
            },
        },
        rows: designed.rows,
        wall,
        basal: basal_block,
        warnings,
    };
    ensure_finite(&report)?;
    Ok(report)
}

fn pieces(d: &Diagram) -> Vec<[f64; 4]> {
    d.pieces().to_vec()
}

fn pressure_block(c: &Components, resultants: [f64; 3]) -> AnchoredPressure {
    let [earth, surcharge, water] = resultants;
    AnchoredPressure {
        k_a_by_stratum: c.k_a.clone(),
        k_surcharge_by_stratum: c.k_surcharge.clone(),
        rankine_resultant_by_stratum: c.rankine_by_stratum.clone(),
        rankine_resultant: c.rankine_resultant,
        apparent_resultant: c.apparent_resultant,
        pe: c.pe,
        ps: c.ps,
        breaks: c.breaks,
        rankine_diagram: pieces(&c.rankine_diagram),
        components: PressureComponents {
            earth: pieces(&c.earth),
            surcharge: pieces(&c.surcharge),
            water: pieces(&c.water),
        },
        total_diagram: pieces(&c.total),
        resultants: PressureResultants {
            earth,
            surcharge,
            water,
            total: earth + surcharge + water,
        },
        water_below_subgrade: c.water_below_subgrade,
    }
}

// --- Assumptions and warnings (MB3 §4) ---------------------------------------------------------------------------------

fn item(id: &str, value: AssumptionValue, kind: AssumptionKind, source: &str) -> Assumption {
    Assumption {
        id: id.to_string(),
        value,
        kind,
        source: source.to_string(),
    }
}

/// The assumptions of `q_u`: `bond_transfer` for the common bond, then `bond_transfer_row_{i+1}` for each row whose own bond
/// brings `ultimate_transfer`, `by_stratum` or `justification` (rules of E12-1 over the merged bond of the row), in the
/// order of the rows.
fn bond_assumptions(doc: &AnchoredDocument) -> Vec<Assumption> {
    let common = &doc.anchors.bond;
    let mut out = vec![report::bond_transfer(
        None,
        common.ultimate_transfer.as_ref(),
        common.by_stratum.unwrap_or(false),
        common.justification.as_deref(),
    )];
    for (i, row) in doc.anchors.rows.iter().enumerate() {
        let has_own_q_u = row.bond.as_ref().is_some_and(|own| {
            own.ultimate_transfer.is_some()
                || own.by_stratum.is_some()
                || own.justification.is_some()
        });
        if has_own_q_u {
            let (transfer, by_stratum, justification) = doc.row_q_u(i);
            out.push(report::bond_transfer(
                Some(i),
                transfer,
                by_stratum,
                justification,
            ));
        }
    }
    out
}

/// The five assumptions of §4 and E12-1, with fixed texts (and the ones of the rows with their own `q_u`, E12-2). The
/// coefficient of the surcharge is the one of the document.
fn assumptions(doc: &AnchoredDocument) -> Vec<Assumption> {
    let surcharge = doc.ground.surcharge.as_ref().filter(|s| s.pressure > 0.0);
    let coefficient = match surcharge.and_then(|s| s.coefficient) {
        Some(SurchargeCoefficient::Rule(SurchargeRule::Ka)) => item(
            "surcharge_coefficient",
            AssumptionValue::Text("ka".to_string()),
            AssumptionKind::Given,
            "ground.surcharge.coefficient: K_A de Rankine de cada estrato, con escalón en cada contacto (D-MB3-1)",
        ),
        Some(SurchargeCoefficient::Rule(SurchargeRule::K0)) => item(
            "surcharge_coefficient",
            AssumptionValue::Text("k0".to_string()),
            AssumptionKind::Given,
            "ground.surcharge.coefficient: K₀ de Jaky, 1 − sen φ′, de cada estrato, con escalón en cada contacto (D-MB3-1)",
        ),
        Some(SurchargeCoefficient::Number(k)) => item(
            "surcharge_coefficient",
            AssumptionValue::Number(k),
            AssumptionKind::Given,
            "ground.surcharge.coefficient: el número del documento, en toda la altura (D-MB3-1)",
        ),
        None => item(
            "surcharge_coefficient",
            AssumptionValue::Text("no aplica: sin sobrecarga".to_string()),
            AssumptionKind::Given,
            "ground.surcharge.pressure es 0 o falta",
        ),
    };
    let mut out = vec![
        item(
            "apparent_envelope",
            AssumptionValue::Text(
                "P_ap = 1,3·ΣP_R,i; trapecio con z_a = 2·z₁/3 y z_b = H − 2·(H − z_N)/3"
                    .to_string(),
            ),
            AssumptionKind::Method,
            "FHWA-IF-99-015 (GEC 4) §5.2.7, p. 60, y fig. 24, p. 51: el empuje activo de cada estrato con plena resistencia y γ′ bajo la napa, multiplicado por 1,3 y repartido en el trapecio; la sobrecarga y el agua se suman aparte (p. 52) (D-MB3-2)",
        ),
        coefficient,
        item(
            "water_pressure",
            AssumptionValue::Text(
                "hidrostática sin flujo: u = γw·[(z − z_w)⁺ − (z − z_e)⁺], constante bajo z_e hasta el sello; límite superior conservador"
                    .to_string(),
            ),
            AssumptionKind::Assumption,
            "EM 1110-2-2504 (USACE, 1994) §4-5a, p. 4-6; con flujo, GEC 4 §5.2.9, pp. 62-63, da menos (D-MB3-9)",
        ),
        item(
            "cohesion",
            AssumptionValue::Number(0.0),
            AssumptionKind::Assumption,
            "c′ = 0 en todos los estratos: el método aparente es para suelos sin cohesión; las arcillas no drenadas entran en el bloque D (D-MB3-8)",
        ),
    ];
    // MB3-E12: the fifth one, `bond_transfer`, and then the ones of the rows (the ones of `basal` go after, in `run`).
    out.extend(bond_assumptions(doc));
    out
}

/// The warnings of §4, in the order of its table.
///
/// The warnings of the rows (sub-block B) go before the closing one.
fn warnings(doc: &AnchoredDocument, rows: Vec<Warning>) -> Vec<Warning> {
    // MB3-E8 D-1: the texts follow `wall.embedment.method` (`none` or `given`, since E7) and the presence of `basal`.
    let embedment = if doc.wall.embedment_method() == "given" {
        format!(
            "el empotramiento dado (wall.embedment.depth = {} m) no se verifica; el puente al talud lo usa tal cual",
            basal::dec(doc.wall.embedment_depth(), 2)
        )
    } else {
        "el empotramiento del muro bajo el sello no se verifica (wall.embedment.method \"none\")"
            .to_string()
    };
    let stability = if doc.basal.is_some() {
        "la envolvente aparente no vale si la superficie crítica de falla pasa bajo el sello de la excavación (GEC 4, p. 60); la estabilidad global no se verifica y el bloque basal cubre solo el levantamiento del fondo"
    } else {
        "la envolvente aparente no vale si la superficie crítica de falla pasa bajo el sello de la excavación (GEC 4, p. 60); la estabilidad global y la del fondo no se verifican"
    };
    let mut out = vec![
        Warning {
            code: WarningCode::EmbedmentNotChecked,
            message: embedment,
            path: "wall.embedment".to_string(),
        },
        Warning {
            code: WarningCode::StabilityBelowSubgradeNotChecked,
            message: stability.to_string(),
            path: String::new(),
        },
    ];
    if let AnchoredWater::Level(level) = &doc.ground.water {
        if level.table_depth >= doc.wall.height {
            out.push(Warning {
                code: WarningCode::WaterTableBelowSubgrade,
                message: "la napa está en el sello o bajo él (z_w ≥ H): no actúa agua sobre la altura excavada y excavation_depth no se usa".to_string(),
                path: "ground.water.table_depth".to_string(),
            });
        }
    }
    // MB3-E12-3: the common table (`anchors.bond.ultimate_transfer`) with an SPT count outside its range warns once, after
    // `water_table_below_subgrade` and before the warnings of the rows, if some row takes it (a row without a
    // `ultimate_transfer` of its own). The table of a row warns in the group of that row (`rows.rs`).
    let some_row_takes_the_common_q_u = doc.anchors.rows.iter().any(|row| {
        row.bond
            .as_ref()
            .and_then(|own| own.ultimate_transfer.as_ref())
            .is_none()
    });
    if let (Some(Transfer::Table(table)), true) = (
        doc.anchors.bond.ultimate_transfer.as_ref(),
        some_row_takes_the_common_q_u,
    ) {
        out.extend(report::density_mismatch(
            table,
            "anchors.bond.ultimate_transfer.spt_n",
        ));
    }
    out.extend(rows);
    // MB3-E5 (H-B-03): the generic warning always comes out, because it is the only mention of the stages, the buckling,
    // the deformations and the earthquake. With a section (`structure` on a secant pile or a sheet pile) it says what is
    // designed and what is not; without one, or on a diaphragm (which has no design), it keeps the text of MB3-E3.
    let has_section = doc.structure.is_some() && doc.wall.construction != Construction::Diaphragm;
    let message = if has_section {
        "se diseñan los anclajes, la viga continua y la sección por flexión, pero no se revisan el corte de la sección, las etapas constructivas, el pandeo, las deformaciones ni el sismo"
    } else {
        "se diseñan los anclajes y la viga continua, pero no se revisa la sección del muro (sin structure, o en una pantalla), ni las etapas constructivas, el pandeo, las deformaciones o el sismo"
    };
    out.push(Warning {
        code: WarningCode::StructuralChecksNotCovered,
        message: message.to_string(),
        path: String::new(),
    });
    out
}

// --- Finite numbers (§5) -------------------------------------------------------------------------------------------------

/// Collects the first non-finite number of the report, by its path. Serde writes a non-finite number as `null`, so the
/// check reads the values before they are serialized (as in the other types).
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

    fn diagram(&mut self, path: &str, pieces: &[[f64; 4]]) {
        for (i, piece) in pieces.iter().enumerate() {
            self.all(&format!("{path}[{i}]"), piece);
        }
    }
}

/// The numbers of one row (`rows[i]`), by their path.
fn rows_finite(f: &mut Finite, at: &str, row: &RowReport) {
    let numbers = [
        ("depth", row.depth),
        ("inclination", row.inclination),
        ("spacing", row.spacing),
        ("design_load", row.design_load),
        ("vertical_load", row.vertical_load),
        ("design_load_hinge", row.design_load_hinge),
        ("crossing_length", row.crossing_length),
        ("unbonded_geometric", row.unbonded_geometric),
        ("unbonded_length", row.unbonded_length),
        ("margin", row.margin),
        ("bond_required", row.bond_required),
        ("bond_length", row.bond_length),
        ("anchor_length", row.anchor_length),
        ("bulb_center_depth", row.bulb_center_depth),
        ("x_tip", row.x_tip),
        ("bulb.z_start", row.bulb.z_start),
        ("bulb.z_end", row.bulb.z_end),
        ("bulb.weak_length", row.bulb.weak_length),
        ("bulb.plane_phi", row.bulb.plane_phi),
    ];
    for (name, value) in numbers {
        f.one(&format!("{at}.{name}"), value);
    }
    if let Some(cover) = row.cover {
        f.one(&format!("{at}.cover"), cover);
    }
    for (k, seg) in row.bulb.segments.iter().enumerate() {
        let at = format!("{at}.bulb.segments[{k}]");
        f.all(&at, &[seg.z0, seg.z1, seg.length]);
        if let Some(q) = seg.q_u {
            f.one(&format!("{at}.q_u"), q);
        }
    }
}

/// The numbers of the `basal` block. `fs` is `null` on purpose when there is no uplift load.
fn basal_finite(f: &mut Finite, b: &BasalReport) {
    f.all(
        "basal",
        &[
            b.fs.unwrap_or(0.0),
            b.ns,
            b.ns_with_surcharge,
            b.sigma_v,
            b.surcharge,
            b.c_base,
            b.shear_resultant,
            b.mechanism_depth,
        ],
    );
    if !b.terms.all_finite() {
        f.one("basal.terms", f64::NAN);
    }
}

fn ensure_finite(report: &AnchoredReport) -> Result<(), WallError> {
    let mut f = Finite::default();
    let p = &report.pressure;
    f.all("pressure.k_a_by_stratum", &p.k_a_by_stratum);
    f.all("pressure.k_surcharge_by_stratum", &p.k_surcharge_by_stratum);
    f.all(
        "pressure.rankine_resultant_by_stratum",
        &p.rankine_resultant_by_stratum,
    );
    f.one("pressure.rankine_resultant", p.rankine_resultant);
    f.one("pressure.apparent_resultant", p.apparent_resultant);
    f.one("pressure.pe", p.pe);
    f.one("pressure.ps", p.ps);
    f.all("pressure.breaks", &p.breaks);
    f.diagram("pressure.rankine_diagram", &p.rankine_diagram);
    f.diagram("pressure.components.earth", &p.components.earth);
    f.diagram("pressure.components.surcharge", &p.components.surcharge);
    f.diagram("pressure.components.water", &p.components.water);
    f.diagram("pressure.total_diagram", &p.total_diagram);
    f.one("pressure.resultants.earth", p.resultants.earth);
    f.one("pressure.resultants.surcharge", p.resultants.surcharge);
    f.one("pressure.resultants.water", p.resultants.water);
    f.one("pressure.resultants.total", p.resultants.total);
    f.one("pressure.water_below_subgrade", p.water_below_subgrade);
    let l = &report.loads;
    f.all("loads.supports", &l.supports);
    f.one("loads.total_resultant", l.total_resultant);
    f.all("loads.tributary.limits", &l.tributary.limits);
    f.all("loads.tributary.anchors", &l.tributary.anchors);
    f.one("loads.tributary.seal", l.tributary.seal);
    f.all("loads.hinge.anchors", &l.hinge.anchors);
    f.one("loads.hinge.seal", l.hinge.seal);
    for (i, row) in report.rows.iter().enumerate() {
        rows_finite(&mut f, &format!("rows[{i}]"), row);
    }
    let w = &report.wall;
    f.all("wall.beam.reactions", &w.beam.reactions);
    f.one("wall.beam.m_max", w.beam.m_max);
    f.one("wall.beam.z_m_max", w.beam.z_m_max);
    f.all("wall.beam.m_support", &w.beam.m_support);
    f.one("wall.beam.sum_reactions", w.beam.sum_reactions);
    f.one("wall.beam.shear_max", w.beam.shear_max);
    f.one("wall.moments.m1_cantilever", w.moments.m1_cantilever);
    f.one("wall.moments.pl2_10_envelope", w.moments.pl2_10_envelope);
    f.one("wall.moments.m_max_hinge", w.moments.m_max_hinge);
    f.one("wall.moments.z_m_max_hinge", w.moments.z_m_max_hinge);
    f.one("wall.moments.m_max_beam", w.moments.m_max_beam);
    f.one("wall.m_design", w.m_design);
    f.one("wall.shear_max", w.shear_max);
    if let Some(b) = &report.basal {
        basal_finite(&mut f, b);
    }
    if let Some(v) = w.m_design_profile {
        f.one("wall.m_design_profile", v);
    }
    match &w.section {
        Some(Section::Secant(s)) => {
            f.one("wall.section.m_design_profile", s.m_design_profile);
            f.one(
                "wall.section.section_modulus_required",
                s.section_modulus_required,
            );
        }
        Some(Section::Sheet(s)) => f.one(
            "wall.section.section_modulus_required",
            s.section_modulus_required,
        ),
        Some(Section::Diaphragm(s)) => {
            f.one("wall.section.m_design", s.m_design);
            f.one("wall.section.shear_max", s.shear_max);
        }
        None => {}
    }
    match f.first {
        Some(path) => Err(WallError::InvalidDocument {
            path,
            message: "resultado no finito; revise los datos del documento".to_string(),
        }),
        None => Ok(()),
    }
}
