//! OpenGeoSlide core: 2D limit-equilibrium slope stability (contracts: `briefs/00_CONTRATOS.md`).
//!
//! What the crate does (formats v0.1 to v0.5):
//! - Reads the `.ogs.json` model (`model`, §1). Input is strict: an unknown field is an error, never
//!   ignored (`deny_unknown_fields`).
//! - `analyze` validates `format`, `version` and every `analysis` parameter before computing (§4.5).
//! - v0.2 (amendments E12a, E12b): `loads` (distributed and line loads) and `analysis.seismic` (pseudo-static `kh`,
//!   `kv`), validated in `loads` and applied by the slicer and both methods. A model without them gives the same
//!   result in v0.1 and in v0.2.
//! - v0.3 (amendments E13a-E13g): the `undrained` material (`strength`), the polyline surface (`surface`), the
//!   methods `morgenstern_price`, `janbu_simplified` and `janbu_corrected`, and `analysis.interslice`. The format,
//!   the version gate and the validations are complete. The fixed polyline (E13c) is fitted to the ground, sliced and
//!   solved here, and the methods of v0.3 (Morgenstern-Price and Janbu) are dispatched by `methods::solve_with`.
//! - v0.4 (amendments E14a-E14l): `reinforcements` (anchors, nails, geosynthetics, piles and sheet piles). The types,
//!   the version gate and the validation are in `model` and `reinforcement`; the forces (`reinforcement`, wave R1)
//!   are called only when the list is not empty, so a model without them goes through the code of v0.2.0.
//! - v0.5 (amendments E15a-E15h): `analysis.tension_crack` (a tension crack, dry or with water; `crack`) and the ponded
//!   water, which has no field and applies in every version (`water`). `crack::locate` and `crack::truncate` are
//!   called only when `analysis.tension_crack` exists; `water::apply_ponded` runs on every surface and adds nothing
//!   without water over the ground, so a model without them gives the output of v0.3.0 (E15e-1).
//! - Builds the ground geometry and resolves the sliding direction (`geometry`, §1 and amendment E1).
//! - Slices circular surfaces and fixed polylines (`slicer`, §4.1) and solves them with simplified Bishop and Spencer
//!   (`methods`, §4.2 and §4.3).
//! - Searches the critical circle with the circular entry/exit search (`search`, §4.4).
//! - Reports one `MethodReport` per method (`report`). `fos` is `None` when it is not finite; the
//!   status and the warnings explain why.
//!
//! Water over the ground: the ponded water enters with its weight and thrust (`water`); the note `water_above_ground`
//! stays as an informative note.

pub mod crack;
pub mod drawdown;
pub mod geometry;
mod global;
pub mod hoek_brown;
pub mod joints;
pub mod loads;
pub mod methods;
pub mod model;
pub mod noncircular;
pub mod nonlinear;
pub mod pore;
pub mod pore_grid;
pub mod pore_grid_csv;
pub mod prob;
pub mod reinforcement;
pub mod report;
pub mod rigid_wall;
pub mod search;
pub mod shansep;
pub mod slicer;
pub mod strength;
pub mod strength_loop;
pub mod surface;
pub mod water;

use geometry::{Ground, PreparedModel};
use loads::{LOAD_OUTSIDE_MASS, LoadCase};
use methods::{SolveOptions, SolveStatus, is_inert};
use model::{
    AnalysisSettings, FORMAT, IntersliceFunction, IntersliceSpec, MethodKind, Model, SearchSpec,
    SurfaceSpec,
};
use report::{AnalysisReport, CrackReport, MethodReport};
use search::{
    ElementEnd, MAX_AXIS_POINTS, MAX_GRID_CANDIDATES, SearchResult, effective_block_warnings,
    search_circular_reinforced,
};
use slicer::{Slice, SurfaceError, slice_surface_cracked};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use surface::{Surface, validate_polyline};

/// Crate version, as declared in `Cargo.toml`.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Limits of `analysis` (contract §4.5).
const MIN_SLICES: usize = 3;
const MAX_SLICES: usize = 2000;
const MAX_TOLERANCE: f64 = 0.01;
const MAX_ITERATIONS: usize = 100_000;
/// `max_radius_factor` must be strictly greater than this: below it the radius range is empty
/// (`R_min = L/2 · 1.0001` is `0.50005·L`).
const MIN_RADIUS_FACTOR_EXCLUSIVE: f64 = 0.51;

/// Errors produced by the engine.
///
/// `Display` is `"<Código>: <mensaje en español>"` (contract E6). The code is stable: the web and
/// Python classify errors by that prefix.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum OgsError {
    #[error("InvalidModel: {0}")]
    InvalidModel(String),
    #[error("NoSurface: no hay superficie definida; indique analysis.surface o analysis.search")]
    NoSurface,
    /// Carries the reason in Spanish (the slicer error, or the search outcome).
    #[error("NoValidSurface: {0}")]
    NoValidSurface(String),
    #[error("Json: el texto no es un JSON válido: {0}")]
    Json(String),
}

/// What an analysis needs once the document is valid and the geometry is built (F9, `PROPUESTA.md` §7.1): the prepared
/// model, the resolved seismic coefficients and loads, and the options of the solver. [`prepare`] builds it and
/// [`run_prepared`] runs the methods on it; `prob` clones it for each sample and patches the clone (`Clone`).
#[derive(Debug, Clone)]
pub struct Prepared {
    pub(crate) pm: PreparedModel,
    pub(crate) load_case: LoadCase,
    pub(crate) opts: SolveOptions,
}

/// Runs the analysis for every method listed in `model.analysis.methods`.
///
/// Input is validated first (`InvalidModel` with a Spanish message). Each method is resolved
/// separately; with `search`, the critical surface is searched per method. A method that fails on a
/// fixed surface is reported with its status (`Invalid`, `NotConverged`), not as an error.
///
/// With `analysis.probabilistic` (v0.9) the report also carries `probabilistic` (F9.7): the block is validated before
/// any search, and the deterministic report of the same prepared model gives the surface of each method.
pub fn analyze(model: &Model) -> Result<AnalysisReport, OgsError> {
    let prepared = prepare(model)?;
    if model.analysis.probabilistic.is_some() {
        // F9.1: `analysis.probabilistic` (E-02 to E-22), before any search.
        prob::validate(model)?;
    }
    let mut report = run_prepared(model, &prepared)?;
    if model.analysis.probabilistic.is_some() {
        report.probabilistic = Some(prob::run(model, &prepared, &report)?);
    }
    Ok(report)
}

/// Validates the document and builds everything that an analysis needs besides the methods: the geometry, the loads
/// and the options of the solver (the first half of `analyze`).
pub fn prepare(model: &Model) -> Result<Prepared, OgsError> {
    validate_document(model)?;
    let analysis = &model.analysis;
    if analysis.search.is_none() && analysis.surface.is_none() {
        return Err(OgsError::NoSurface);
    }
    let mut pm = PreparedModel::new(model)?;
    // E20b §1, E20c §3: with a drawdown every material takes its `u` from the line of the stage, and `piezometric:
    // "dry"` is applied by `drawdown` (`StageRule`). The pore model of v0.10 is not consulted: without this, the
    // consumers that still keep the rule of v0.9 behind a stub of wave 1 (the faces of E13k, the centroid, the ranking
    // of the global search…) stopped with `todo!("AG-W1a")` on a valid document with a dry material.
    // E20r: `drawdown::drop_pore_model` also stops the stages from reading the `unit_weight_sat` of a dry material.
    if model.analysis.rapid_drawdown.is_some() {
        drawdown::drop_pore_model(&mut pm);
    }
    let (x_min, x_max) = pm.x_range();
    loads::validate_range(model, x_min, x_max, pm.tol())?;
    // E13c: the separation of the `x` of a polyline needs the model width.
    if let Some(SurfaceSpec::Polyline { points }) = &analysis.surface {
        validate_polyline(points, Some(x_max - x_min))?;
    }
    let load_case = LoadCase::from_model(model);
    if let Some(spec) = &analysis.search {
        validate_search_ranges(spec, &pm)?;
    }
    let opts = SolveOptions {
        tolerance: analysis.tolerance,
        max_iterations: analysis.max_iterations,
        min_m_alpha: analysis.min_m_alpha,
        // E13f: the analysed surface is a polyline only when it is fixed and there is no search (`search` wins).
        circular: !(analysis.search.is_none()
            && matches!(analysis.surface, Some(SurfaceSpec::Polyline { .. }))),
    };
    Ok(Prepared {
        pm,
        load_case,
        opts,
    })
}

/// Runs every method of `model.analysis.methods` on a prepared model (the second half of `analyze`). `model` is the
/// one that `prepared` came from. It never fills `probabilistic`: that is `analyze`'s, after this.
pub fn run_prepared(model: &Model, prepared: &Prepared) -> Result<AnalysisReport, OgsError> {
    let results = model
        .analysis
        .methods
        .iter()
        .map(|&method| {
            analyze_method(
                model,
                &prepared.pm,
                &prepared.load_case,
                method,
                &prepared.opts,
            )
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(AnalysisReport {
        engine: format!("ogs-core {VERSION}"),
        results,
        probabilistic: None,
    })
}

pub(crate) fn invalid(msg: impl Into<String>) -> OgsError {
    OgsError::InvalidModel(msg.into())
}

/// What the evaluation of the candidates of a search can report besides a factor of safety, kept in a slot that the
/// parallel evaluations share. Both slots are chosen by a rule that does not depend on the order in which the evaluations
/// finish (F6.10, point 7), so the error of an analysis is the same with and without threads.
#[derive(Default)]
pub(crate) struct CandidateErrors {
    /// E16y: a non-finite SHANSEP strength; the lowest material index.
    shansep: Mutex<Option<shansep::ShansepError>>,
    /// E20l §2: a non-finite strength of a rapid drawdown; the lowest candidate ([`CandidateKey`]).
    non_finite: Mutex<Option<NonFiniteCandidate>>,
    /// F10.4, E20h: a pressure grid that could not be evaluated at the base of a candidate (`InvalidModel`, not an
    /// `outside`); the lowest candidate.
    grid_invalid: Mutex<Option<NonFiniteCandidate>>,
}

/// The two ways in which a pressure grid fails at a surface (F10.4): they are never confused.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum GridFailure {
    /// A base outside the hull of a grid with `outside: "error"`: the surface is invalid.
    Outside,
    /// The grid could not be evaluated: `InvalidModel`, which the analysis propagates.
    Invalid,
}

/// A candidate surface of a search whose strengths in a rapid drawdown are not finite (E20l §2): where it is, and why.
struct NonFiniteCandidate {
    key: CandidateKey,
    /// The surface in the words of the error (circle `xc`, `yc`, `r`; or its points).
    surface: String,
    /// The reason of [`drawdown::SurfaceError::NonFinite`]: the code, the stage, the slice and the field.
    reason: String,
}

/// The total order of the candidates of a search that picks which non-finite candidate is reported: circles before
/// polylines, then the parameters (`xc`, `yc`, `r`; the vertices) one after the other with [`f64::total_cmp`]. It is a
/// property of the surface, not of the time at which a thread evaluated it, so the same set of candidates (the search is
/// deterministic) always names the same one.
#[derive(Debug, Clone, PartialEq)]
struct CandidateKey(Vec<f64>);

impl CandidateKey {
    fn of(surface: &Surface) -> Self {
        Self(match surface {
            Surface::Circle(c) => vec![0.0, c.xc, c.yc, c.r],
            Surface::Polyline(p) => std::iter::once(1.0)
                .chain(p.points.iter().flatten().copied())
                .collect(),
        })
    }

    fn precedes(&self, other: &Self) -> bool {
        self.0
            .iter()
            .zip(&other.0)
            .map(|(a, b)| a.total_cmp(b))
            .find(|o| o.is_ne())
            .unwrap_or_else(|| self.0.len().cmp(&other.0.len()))
            .is_lt()
    }
}

/// How the error of a candidate names its surface (E20l §2).
fn describe_surface(surface: &Surface) -> String {
    match surface {
        Surface::Circle(c) => format!("círculo (xc = {}, yc = {}, r = {})", c.xc, c.yc, c.r),
        Surface::Polyline(p) => {
            let points: Vec<String> = p
                .points
                .iter()
                .map(|v| format!("[{}, {}]", v[0], v[1]))
                .collect();
            format!("polilínea [{}]", points.join(", "))
        }
    }
}

impl CandidateErrors {
    /// E16y: records a non-finite SHANSEP strength found while evaluating a candidate. It keeps the lowest material index.
    fn record_shansep(&self, material: shansep::ShansepError) {
        let mut guard = self
            .shansep
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *guard = Some(guard.map_or(material, |m| m.min(material)));
    }

    /// E20l §2: records a candidate whose strength in a rapid drawdown is not finite. It keeps the lowest candidate by
    /// [`CandidateKey`]; the surface is described only when it is kept.
    fn record_non_finite(&self, surface: &Surface, reason: String) {
        let key = CandidateKey::of(surface);
        let mut guard = self
            .non_finite
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if guard.as_ref().is_none_or(|kept| key.precedes(&kept.key)) {
            *guard = Some(NonFiniteCandidate {
                key,
                surface: describe_surface(surface),
                reason,
            });
        }
    }

    /// F10.4, E20h: records a pressure grid that could not be evaluated at the base of a candidate. It is a model error:
    /// the search aborts with it (`InvalidModel`), it does not discard the candidate like an `outside`. It keeps the lowest
    /// candidate by [`CandidateKey`].
    fn record_grid_invalid(&self, surface: &Surface, reason: String) {
        let key = CandidateKey::of(surface);
        let mut guard = self
            .grid_invalid
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if guard.as_ref().is_none_or(|kept| key.precedes(&kept.key)) {
            *guard = Some(NonFiniteCandidate {
                key,
                surface: describe_surface(surface),
                reason,
            });
        }
    }

    /// What a search or a sample does with the error of the surface of a candidate that is a failure of a pressure grid
    /// (F10.4): an `outside` is counted in `outside` (the candidate is discarded and the message of the search says how
    /// many), and a numerical failure is recorded, which aborts the search. Any other error is nothing to record.
    /// Returns the kind of the failure.
    fn record_surface_error(
        &self,
        error: SurfaceError,
        surface: &Surface,
        outside: Option<&AtomicUsize>,
    ) -> Option<GridFailure> {
        match error {
            SurfaceError::PoreGridOutside => {
                if let Some(count) = outside {
                    count.fetch_add(1, Ordering::Relaxed);
                }
                Some(GridFailure::Outside)
            }
            SurfaceError::PoreGridInvalid(reason) => {
                self.record_grid_invalid(surface, reason);
                Some(GridFailure::Invalid)
            }
            _ => None,
        }
    }

    /// The error of the search, if some candidate recorded one: SHANSEP first (E16y, as before), then the non-finite
    /// strength of a drawdown (E20l §2), which names the surface that could not be evaluated. A search never presents a
    /// critical surface when part of its domain could not be evaluated for these reasons: a candidate that is merely
    /// `invalid`, `not_converged` or impossible to cut is still discarded, and nothing here changes that.
    fn error(&self, model: &Model) -> Option<OgsError> {
        let shansep = *self
            .shansep
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(material) = shansep {
            return Some(shansep_invalid(model, material));
        }
        // F10.4: a grid that cannot be evaluated is a model error, with the message of the grid and the candidate.
        let grid = self
            .grid_invalid
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(c) = grid.as_ref() {
            return Some(OgsError::InvalidModel(format!(
                "{} Candidata de la búsqueda: {}",
                c.reason, c.surface
            )));
        }
        drop(grid);
        let guard = self
            .non_finite
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        guard.as_ref().map(|c| {
            OgsError::NoValidSurface(format!(
                "{} Candidata de la búsqueda: {}. La búsqueda se aborta: una resistencia no finita en una candidata \
                 impide afirmar que la crítica sea el mínimo del dominio (E20l §2)",
                c.reason, c.surface
            ))
        })
    }
}

pub(crate) fn shansep_invalid(model: &Model, error: shansep::ShansepError) -> OgsError {
    let id = &model.materials[error.material].id;
    match error.kind {
        shansep::ShansepErrorKind::VerticalStress => invalid(format!(
            "la tensión vertical efectiva en la base del material SHANSEP '{id}' no es finita (revise los pesos unitarios, el agua y las cargas)"
        )),
        shansep::ShansepErrorKind::Strength => invalid(format!(
            "la resistencia SHANSEP del material '{id}' no es finita (revise shansep.ocr, pop u ocr_by_elevation)"
        )),
    }
}

/// Name of a method, as written in the JSON.
pub(crate) fn method_name(method: MethodKind) -> &'static str {
    match method {
        MethodKind::Bishop => "bishop",
        MethodKind::Spencer => "spencer",
        MethodKind::MorgensternPrice => "morgenstern_price",
        MethodKind::JanbuSimplified => "janbu_simplified",
        MethodKind::JanbuCorrected => "janbu_corrected",
    }
}

/// `format`, `version` and `analysis` (contract §4.5). Runs before any geometry.
fn validate_document(model: &Model) -> Result<(), OgsError> {
    if model.format != FORMAT {
        return Err(invalid(format!(
            "format debe ser \"{FORMAT}\", no \"{}\"",
            model.format
        )));
    }
    // `version` (0.1, 0.2 or 0.3), the v0.2 fields `loads` and `analysis.seismic` (E12a) and the gate of the v0.3
    // fields (E13a).
    loads::validate_document(model)?;
    validate_analysis(&model.analysis)
}

fn validate_analysis(a: &AnalysisSettings) -> Result<(), OgsError> {
    if a.methods.is_empty() {
        return Err(invalid("analysis.methods está vacío"));
    }
    for (i, method) in a.methods.iter().enumerate() {
        if a.methods[..i].contains(method) {
            return Err(invalid(format!(
                "el método \"{}\" aparece repetido en analysis.methods",
                method_name(*method)
            )));
        }
    }
    if !(MIN_SLICES..=MAX_SLICES).contains(&a.slices) {
        return Err(invalid(format!(
            "analysis.slices debe estar en [{MIN_SLICES}, {MAX_SLICES}], no {}",
            a.slices
        )));
    }
    if !(a.tolerance.is_finite() && a.tolerance > 0.0 && a.tolerance <= MAX_TOLERANCE) {
        return Err(invalid(format!(
            "analysis.tolerance debe ser finita y estar en (0, {MAX_TOLERANCE}], no {}",
            a.tolerance
        )));
    }
    if !(1..=MAX_ITERATIONS).contains(&a.max_iterations) {
        return Err(invalid(format!(
            "analysis.max_iterations debe estar en [1, {MAX_ITERATIONS}], no {}",
            a.max_iterations
        )));
    }
    if !(a.min_m_alpha.is_finite() && a.min_m_alpha > 0.0 && a.min_m_alpha <= 1.0) {
        return Err(invalid(format!(
            "analysis.min_m_alpha debe ser finito y estar en (0, 1], no {}",
            a.min_m_alpha
        )));
    }
    match &a.surface {
        Some(SurfaceSpec::Circle(c))
            if !(c.xc.is_finite() && c.yc.is_finite() && c.r.is_finite() && c.r > 0.0) =>
        {
            return Err(invalid(
                "analysis.surface: xc, yc y r deben ser finitos, con r > 0",
            ));
        }
        // E13c: format of the polyline (the separation against the model width is checked once it is prepared).
        Some(SurfaceSpec::Polyline { points }) => {
            validate_polyline(points, None)?;
            // E13f: Bishop needs a circle, because with a polyline its FS depends on the moment axis. It only
            // matters when the polyline is the surface that is analysed, i.e. there is no search (`search` wins).
            if a.search.is_none() && a.methods.contains(&MethodKind::Bishop) {
                return Err(invalid(
                    "el método 'bishop' solo admite superficies circulares; \
                     use spencer, morgenstern_price o janbu",
                ));
            }
        }
        _ => {}
    }
    validate_interslice(a)?;
    if let Some(spec) = &a.search {
        validate_search_counts(spec)?;
    }
    Ok(())
}

/// `analysis.interslice` (E13d): only with `morgenstern_price`, and `points` only (and always) with `data_points`.
fn validate_interslice(a: &AnalysisSettings) -> Result<(), OgsError> {
    let Some(spec) = &a.interslice else {
        return Ok(());
    };
    if !a.methods.contains(&MethodKind::MorgensternPrice) {
        return Err(invalid(
            "analysis.interslice requiere el método \"morgenstern_price\" en analysis.methods",
        ));
    }
    match (spec.function, &spec.points) {
        (IntersliceFunction::DataPoints, None) => Err(invalid(
            "analysis.interslice: la función data_points requiere 'points'",
        )),
        (IntersliceFunction::DataPoints, Some(points)) => validate_interslice_points(points),
        (_, Some(_)) => Err(invalid(
            "analysis.interslice: 'points' solo se admite con la función data_points",
        )),
        (_, None) => Ok(()),
    }
}

/// `data_points` (E13d): at least 2 points `[ξ, f]`, ξ strictly increasing from 0 to 1, `f ≥ 0`, `max f > 0`, all
/// finite.
fn validate_interslice_points(points: &[model::Point]) -> Result<(), OgsError> {
    if points.len() < 2 {
        return Err(invalid(format!(
            "analysis.interslice.points necesita al menos 2 puntos, no {}",
            points.len()
        )));
    }
    if points
        .iter()
        .any(|p| !(p[0].is_finite() && p[1].is_finite()))
    {
        return Err(invalid(
            "analysis.interslice.points tiene valores no finitos",
        ));
    }
    if points[0][0] != 0.0 {
        return Err(invalid("analysis.interslice.points debe empezar en ξ = 0"));
    }
    if points[points.len() - 1][0] != 1.0 {
        return Err(invalid("analysis.interslice.points debe terminar en ξ = 1"));
    }
    if points.windows(2).any(|w| w[1][0] <= w[0][0]) {
        return Err(invalid(
            "analysis.interslice.points debe tener ξ estrictamente creciente",
        ));
    }
    if points.iter().any(|p| p[1] < 0.0) {
        return Err(invalid("analysis.interslice.points debe tener f ≥ 0"));
    }
    if !points.iter().any(|p| p[1] > 0.0) {
        return Err(invalid("analysis.interslice.points debe tener algún f > 0"));
    }
    Ok(())
}

/// The search parameters that do not depend on the model geometry.
fn validate_search_counts(s: &SearchSpec) -> Result<(), OgsError> {
    for (name, n) in [
        ("n_entry", s.n_entry),
        ("n_exit", s.n_exit),
        ("n_radius", s.n_radius),
    ] {
        if !(1..=MAX_AXIS_POINTS).contains(&n) {
            return Err(invalid(format!(
                "search.{name} debe estar en [1, {MAX_AXIS_POINTS}], no {n}"
            )));
        }
    }
    // Each factor is at most MAX_AXIS_POINTS, so the product cannot overflow.
    let candidates = s.n_entry * s.n_exit * s.n_radius;
    if candidates > MAX_GRID_CANDIDATES {
        return Err(invalid(format!(
            "la grilla de búsqueda tendría {candidates} candidatos (máximo {MAX_GRID_CANDIDATES}); \
             reduzca n_entry, n_exit o n_radius"
        )));
    }
    if !(s.max_radius_factor.is_finite() && s.max_radius_factor > MIN_RADIUS_FACTOR_EXCLUSIVE) {
        return Err(invalid(format!(
            "search.max_radius_factor debe ser finito y mayor que {MIN_RADIUS_FACTOR_EXCLUSIVE}, no {}",
            s.max_radius_factor
        )));
    }
    if let Some(w) = s.min_width
        && !(w.is_finite() && w >= 0.0)
    {
        return Err(invalid(format!(
            "search.min_width debe ser finito y ≥ 0, no {w}"
        )));
    }
    Ok(())
}

/// The search ranges, checked against the model extent (needs the prepared model).
fn validate_search_ranges(s: &SearchSpec, pm: &PreparedModel) -> Result<(), OgsError> {
    let (x_min, x_max) = pm.x_range();
    let tol = pm.tol();
    for (name, range) in [("entry", s.entry), ("exit", s.exit)] {
        let Some([lo, hi]) = range else { continue };
        if !(lo.is_finite() && hi.is_finite()) {
            return Err(invalid(format!(
                "search.{name} tiene coordenadas no finitas"
            )));
        }
        if lo > hi {
            return Err(invalid(format!(
                "search.{name} = [{lo}, {hi}]: lo debe ser ≤ hi"
            )));
        }
        if lo < x_min - tol || hi > x_max + tol {
            return Err(invalid(format!(
                "search.{name} = [{lo}, {hi}] sale de la extensión del modelo [{x_min}, {x_max}]"
            )));
        }
    }
    Ok(())
}

/// Heads and tips of the reinforcements, with the unit vector that points away from the element (E14o-7).
fn reinforcement_ends(reinforcements: &[model::Reinforcement]) -> Vec<ElementEnd> {
    let mut ends = Vec::new();
    for r in reinforcements {
        let ([x1, y1], [x2, y2]) = r.ends();
        let len = (x2 - x1).hypot(y2 - y1);
        if !(len.is_finite() && len > 0.0) {
            continue;
        }
        let (ux, uy) = ((x2 - x1) / len, (y2 - y1) / len);
        ends.push(ElementEnd {
            x: x1,
            y: y1,
            ux: -ux,
            uy: -uy,
        });
        ends.push(ElementEnd {
            x: x2,
            y: y2,
            ux,
            uy,
        });
    }
    ends
}

fn is_global_tension(warnings: &[String]) -> bool {
    warnings
        .iter()
        .any(|w| w == "negative_lambda" || w == "negative_effective_normal_major")
}

/// The `fos` of a result only when it is a result: `Converged`, finite and positive (the rule of the search).
fn converged_fos_of(result: &methods::MethodResult) -> Option<f64> {
    (result.status == SolveStatus::Converged && result.fos.is_finite() && result.fos > 0.0)
        .then_some(result.fos)
}

/// The codes of the non-circular search of a report, in a fixed order (F6.7, F6.10 point 8, E16s, E16x, F7):
/// `non_circular_large_change` when the final factor is more than 15 % below the seed circle, `non_circular_not_refined`
/// when no polyline was admissible, `non_circular_global_no_candidates` when the global stage left no eligible candidate,
/// and `non_circular_global_tension_rejected` when it rejected candidates by global tension. `converged_fos` is the
/// final factor of the method ([`converged_fos_of`]). The path with a drawdown and the one without use the same rule
/// (E20c §6: the early return of the drawdown used to drop them).
fn non_circular_notes(
    search: Option<&search::SearchStats>,
    global_tension: bool,
    converged_fos: Option<f64>,
) -> impl Iterator<Item = &'static str> {
    let nc = search.and_then(|s| s.non_circular);
    let large_change = nc.is_some_and(|nc| {
        converged_fos
            .is_some_and(|fos| nc.seed_fos > 0.0 && (nc.seed_fos - fos) / nc.seed_fos > 0.15)
    });
    let not_refined = nc.is_some_and(|nc| nc.evaluated == 0);
    let no_candidates = nc.and_then(|nc| nc.global).is_some_and(|g| g.eligible == 0);
    [
        large_change.then_some(noncircular::NON_CIRCULAR_LARGE_CHANGE),
        not_refined.then_some(noncircular::NON_CIRCULAR_NOT_REFINED),
        no_candidates.then_some("non_circular_global_no_candidates"),
        global_tension.then_some("non_circular_global_tension_rejected"),
    ]
    .into_iter()
    .flatten()
}

pub(crate) fn analyze_method(
    model: &Model,
    pm: &PreparedModel,
    load_case: &LoadCase,
    method: MethodKind,
    opts: &SolveOptions,
) -> Result<MethodReport, OgsError> {
    let analysis = &model.analysis;
    let n = analysis.slices;

    // E15i-3: the profile of pressure of each pile with `lateral_pressure`, once per analysis (it does not depend on
    // the surface); empty, and free, without such a pile.
    let pile_profiles = reinforcement::PileProfiles::try_with_step(
        &model.reinforcements,
        pm,
        reinforcement::pressure_step(model.units.as_deref()),
    )?;
    // 1. Choose the surface: search (if present) takes precedence over a fixed surface.
    let mut global_tension_note = false;
    let (surface, search) = match (&analysis.search, &analysis.surface) {
        (Some(spec), _) => {
            // E14o-7: with reinforcements the search also tries circles through their heads and tips.
            let ends = reinforcement_ends(&model.reinforcements);
            // E15l-7: how many evaluated candidates were discarded because they do not get to the crack.
            let not_reached = AtomicUsize::new(0);
            // F10.4: how many candidates were discarded because their base leaves the hull of a pressure grid.
            let pore_outside = AtomicUsize::new(0);
            let errors = CandidateErrors::default();
            // E20b §7 (AG-2): with `analysis.rapid_drawdown` every candidate runs all its stages in `drawdown::run_surface`
            // and the search minimizes the **final** factor of safety; a candidate whose stage 1 does not converge has no
            // factor of safety and is discarded, like any candidate that cannot be cut, and a SHANSEP error is recorded as
            // below. Without the field the evaluator is the one of today.
            let evaluate_static = |candidate: &model::Circle| -> Option<(f64, u32)> {
                // E14d.4: the crossings of the reinforcements are computed for each candidate. E15d (G9): a candidate
                // that does not get to the crack is discarded.
                let surface = Surface::Circle(*candidate);
                let plan = match &analysis.tension_crack {
                    // A candidate that cannot be sliced is discarded below, with or without a crack.
                    Some(tc) => match crack::locate(tc, pm, &surface, load_case) {
                        Ok(plan) => Some(plan),
                        Err(crack::CrackError::NoGround) => None,
                        Err(crack::CrackError::NotReached) => {
                            not_reached.fetch_add(1, Ordering::Relaxed);
                            return None;
                        }
                    },
                    None => None,
                };
                let case;
                let mut crossings = 0;
                let load_case = if model.reinforcements.is_empty() && plan.is_none() {
                    load_case
                } else {
                    let mut nodes = if model.reinforcements.is_empty() {
                        Vec::new()
                    } else {
                        reinforcement::crossing_nodes_with(
                            &model.reinforcements,
                            pm,
                            &surface,
                            &pile_profiles,
                        )
                    };
                    crossings = (nodes.len() / 2) as u32;
                    if let Some(plan) = &plan {
                        nodes.extend_from_slice(&plan.breaks);
                    }
                    case = load_case.with_extra_breaks(nodes);
                    &case
                };
                let crack_x = plan
                    .as_ref()
                    .filter(|plan| !plan.breaks.is_empty())
                    .map(|plan| plan.x_c);
                // F10.4: a base outside the hull of a grid discards the candidate and is counted; a numerical failure of the
                // grid is recorded and aborts the search.
                let mut slices = match slice_surface_cracked(pm, &surface, n, load_case, crack_x) {
                    Ok(sliced) => sliced.slices,
                    Err(e) => {
                        errors.record_surface_error(e, &surface, Some(&pore_outside));
                        return None;
                    }
                };
                if let Some(plan) = &plan {
                    crack::truncate(plan, pm, &surface, &mut slices);
                }
                if let Err(e) =
                    water::apply_ponded(pm, &surface, &mut slices, load_case.kv, &load_case.udls)
                {
                    errors.record_surface_error(e, &surface, Some(&pore_outside));
                    return None;
                }
                if let Err(material) = shansep::apply(pm, load_case.kv, &mut slices) {
                    errors.record_shansep(material);
                    return None;
                }
                if !model.reinforcements.is_empty() {
                    pore::clear_point_failure();
                    reinforcement::apply_to_slices_with(
                        &model.reinforcements,
                        pm,
                        &surface,
                        &mut slices,
                        &pile_profiles,
                    );
                    // G-02: a point of a reinforcement without an answer of the grid is the reason of the surface, as a base is.
                    if let Some(failure) = pore::take_point_failure() {
                        errors.record_surface_error(
                            SurfaceError::from_pore(failure),
                            &surface,
                            Some(&pore_outside),
                        );
                        return None;
                    }
                }
                let (res, _strength) = strength_loop::solve(
                    pm,
                    &mut slices,
                    method,
                    opts,
                    analysis.interslice.as_ref(),
                );
                let valid =
                    res.status == SolveStatus::Converged && res.fos.is_finite() && res.fos > 0.0;
                valid.then_some((res.fos, crossings))
            };
            let result = if let Some(rd) = &analysis.rapid_drawdown {
                let envelopes = drawdown::envelopes(model);
                search_circular_reinforced(pm, spec, &ends, |candidate| {
                    let surface = Surface::Circle(*candidate);
                    let outcome = drawdown::run_surface(&drawdown::SurfaceRequest {
                        model,
                        pm,
                        spec: rd,
                        envelopes: &envelopes,
                        surface: &surface,
                        n,
                        load_case,
                        method,
                        opts,
                        interslice: analysis.interslice.as_ref(),
                    });
                    match outcome {
                        Ok(outcome) => {
                            let res = outcome.result;
                            let valid = res.status == SolveStatus::Converged
                                && res.fos.is_finite()
                                && res.fos > 0.0;
                            valid.then_some((res.fos, 0_u32))
                        }
                        Err(drawdown::SurfaceError::Shansep(error)) => {
                            errors.record_shansep(error);
                            None
                        }
                        // E20l §2: a strength that is not finite is not a discard: the search aborts, naming this surface.
                        Err(drawdown::SurfaceError::NonFinite(reason)) => {
                            errors.record_non_finite(&surface, reason);
                            None
                        }
                        Err(drawdown::SurfaceError::NoValidSurface(_)) => None,
                    }
                })
            } else {
                search_circular_reinforced(pm, spec, &ends, evaluate_static)
            };
            if let Some(error) = errors.error(model) {
                return Err(error);
            }
            let SearchResult {
                best,
                mut stats,
                seeds,
                has_direction_pairs,
                widest_pair,
                min_width,
            } = result;
            let (circle, _fos) = best.ok_or_else(|| {
                // E15l-7: with k > 0 candidates discarded by the crack, the message says so; with k = 0 it is the usual one.
                // F10.4: the candidates that left the hull of a pressure grid with `outside: "error"` say so too.
                OgsError::NoValidSurface(search_failure_message(&SearchFailure {
                    method: method_name(method),
                    evaluated: stats.evaluated,
                    valid: stats.valid,
                    not_reached: not_reached.load(Ordering::Relaxed),
                    outside: pore_outside.load(Ordering::Relaxed),
                    sliding: match pm.sliding {
                        geometry::Sliding::LeftToRight => "left_to_right",
                        geometry::Sliding::RightToLeft => "right_to_left",
                    },
                    min_width: match spec.min_width {
                        Some(w) => MinWidth::Document(w),
                        None => MinWidth::Default(min_width),
                    },
                    has_direction_pairs,
                    widest_pair,
                }))
            })?;
            if let Some(nc_spec) = &spec.non_circular {
                // F6.6 hook 3: refine the critical circle into a polyline (`noncircular::refine`, M-NC; F6.4 and F6.10).
                let (mut polyline, mut nc_stats) =
                    noncircular::refine(pm, method, spec, nc_spec, seeds.clone(), |surface| {
                        let polyline_opts = SolveOptions {
                            circular: false,
                            ..*opts
                        };
                        evaluate_surface(
                            model,
                            pm,
                            load_case,
                            &pile_profiles,
                            method,
                            (&polyline_opts, &errors),
                            surface,
                        )
                    });
                if let Some(global_spec) = &nc_spec.global {
                    let baseline = match &polyline {
                        Surface::Circle(_) => nc_stats.seed_fos,
                        Surface::Polyline(_) => nc_stats.polyline_fos.unwrap_or(nc_stats.seed_fos),
                    };
                    let polyline_opts = SolveOptions {
                        circular: false,
                        ..*opts
                    };
                    let (winner, global_stats, tension) =
                        global::run(model, pm, spec, global_spec, &seeds, baseline, |surface| {
                            let result = evaluate_surface_result(
                                model,
                                pm,
                                load_case,
                                &pile_profiles,
                                method,
                                (&polyline_opts, &errors),
                                surface,
                            )?;
                            let tension = is_global_tension(&result.warnings);
                            Some((result.fos, tension))
                        });
                    if let Some(winner) = winner {
                        polyline = winner;
                    }
                    nc_stats.global = Some(global_stats);
                    global_tension_note = tension;
                }
                if let Some(error) = errors.error(model) {
                    return Err(error);
                }
                stats.non_circular = Some(nc_stats);
                (polyline, Some(stats))
            } else {
                (Surface::Circle(circle), Some(stats))
            }
        }
        (None, Some(spec)) => (Surface::from_spec(spec), None),
        (None, None) => return Err(OgsError::NoSurface),
    };
    // E13c: a fixed polyline is fitted to the ground (extended or trimmed at each end) and the report carries the
    // fitted one. If it cannot be fitted, the method is `Invalid` with the reason, like any method on a fixed surface
    // that fails, and the report keeps the polyline as it was written, with no slices.
    let declared = surface;
    let surface = match declared.fit_to_ground(pm) {
        Ok(fitted) => fitted,
        Err(reason) => {
            return Ok(MethodReport {
                method,
                fos: None,
                status: SolveStatus::Invalid,
                iterations: 0,
                lambda: None,
                surface: declared.to_report(),
                slices: Vec::new(),
                search,
                warnings: std::iter::once(reason.to_string())
                    // E15n-3: the note of the model (declarative, as in the main path) is not lost on the early return.
                    .chain(
                        uses_default_water_unit_weight(model)
                            .then(|| model::WATER_UNIT_WEIGHT_DEFAULT.to_string()),
                    )
                    // E20r §3: the note of the document too.
                    .chain(
                        pore::dry_unit_weight_sat_ignored(model)
                            .then(|| pore::DRY_UNIT_WEIGHT_SAT_IGNORED.to_string()),
                    )
                    .chain(
                        model
                            .reinforcements
                            .iter()
                            .any(model::Reinforcement::is_pile)
                            .then(|| reinforcement::STRUCTURAL_CHECKS_NOT_COVERED.to_string()),
                    )
                    .chain(
                        reinforcement::ito_matsui_out_of_range(&model.reinforcements)
                            .then(|| reinforcement::ITO_MATSUI_SPACING_RANGE.to_string()),
                    )
                    .collect(),
                correction_factor: None,
                interslice: interslice_report(analysis, method),
                reinforcement_forces: Vec::new(),
                tension_crack: None,
                strength: None,
                // E20b §7: with a drawdown the block is always there; no stage ran on a surface that cannot be fitted.
                rapid_drawdown: analysis.rapid_drawdown.as_ref().map(|spec| {
                    report::RapidDrawdownReport {
                        method: spec.method,
                        stages: Vec::new(),
                        fos_final: None,
                        governing_stage: None,
                        drained_slices: 0,
                        kc_clamped: 0,
                        kc_fallback: 0,
                        u_clipped: 0,
                        soil_weight_before_line: false,
                    }
                }),
                extended_piezometrics: Vec::new(),
                pore_grid_extrapolated_count: 0,
            });
        }
    };

    // E20b §7 (AG-2): with `analysis.rapid_drawdown` every surface runs its stages in `drawdown::run_surface` and the
    // report comes from that; without the field nothing below changes, and the new code is not called.
    if let Some(spec) = &analysis.rapid_drawdown {
        let envelopes = drawdown::envelopes(model);
        let outcome = drawdown::run_surface(&drawdown::SurfaceRequest {
            model,
            pm,
            spec,
            envelopes: &envelopes,
            surface: &surface,
            n,
            load_case,
            method,
            opts,
            interslice: analysis.interslice.as_ref(),
        })
        .map_err(|e| e.into_ogs(model))?;
        return Ok(drawdown_report(
            model,
            analysis,
            method,
            &surface,
            SearchNotes {
                stats: search,
                global_tension: global_tension_note,
            },
            outcome,
        ));
    }

    // 2. Slice the chosen surface and solve it. A method that fails (`Invalid`, `NotConverged`) is
    //    reported through its status; only a surface that cannot be sliced is an error.
    // E15d (G1): the position of the crack on the fitted surface. A surface that does not get to it has no mass: the
    // analysis fails with the stable reason (the search discards such candidates instead, G9).
    let crack_plan = match &analysis.tension_crack {
        Some(tc) => match crack::locate(tc, pm, &surface, load_case) {
            Ok(plan) => Some(plan),
            // No sliding range: the slicing below gives the usual reason.
            Err(crack::CrackError::NoGround) => None,
            Err(crack::CrackError::NotReached) => {
                return Err(OgsError::NoValidSurface(format!(
                    "{}: la superficie no alcanza la profundidad de la grieta de tracción",
                    crack::TENSION_CRACK_NOT_REACHED
                )));
            }
        },
        None => None,
    };
    let reinforced_case;
    let slicing_case = if model.reinforcements.is_empty() && crack_plan.is_none() {
        load_case
    } else {
        let mut nodes = if model.reinforcements.is_empty() {
            Vec::new()
        } else {
            reinforcement::crossing_nodes_with(&model.reinforcements, pm, &surface, &pile_profiles)
        };
        if let Some(plan) = &crack_plan {
            nodes.extend_from_slice(&plan.breaks);
        }
        reinforced_case = load_case.with_extra_breaks(nodes);
        &reinforced_case
    };
    let sliced = slice_surface_cracked(
        pm,
        &surface,
        n,
        slicing_case,
        crack_plan
            .as_ref()
            .filter(|plan| !plan.breaks.is_empty())
            .map(|plan| plan.x_c),
    )
    .map_err(|e| surface_error(e, &surface))?;
    let mut slices = sliced.slices;
    // E15d (G2, G3): the slices on the crest side of the crack go, and the water of the crack acts on the face.
    let crack_report: Option<CrackReport> = crack_plan
        .as_ref()
        .map(|plan| crack::truncate(plan, pm, &surface, &mut slices));
    // E15c: the weight and the thrust of the ponded water (zero terms without water over the ground).
    let ponded = water::apply_ponded(pm, &surface, &mut slices, load_case.kv, &load_case.udls)
        .map_err(|e| surface_error(e, &surface))?;
    let shansep_out = shansep::apply(pm, load_case.kv, &mut slices)
        .map_err(|material| shansep_invalid(model, material))?;
    // F10.2.3, F10.8: the notes of the pore pressure, read on the final slices (the contact has chosen each material).
    let pore_notes = pore::surface_notes(pm, &slices);
    // E14d: the forces of the reinforcements on the final surface (reported only for a converged method, E14i).
    pore::clear_point_failure();
    let (mut reinforcement_forces, active_compressed) = if model.reinforcements.is_empty() {
        (Vec::new(), false)
    } else {
        reinforcement::apply_with_state_using(
            &model.reinforcements,
            pm,
            &surface,
            &mut slices,
            &pile_profiles,
        )
    };
    // G-02: a point of a reinforcement without an answer of the grid is the reason of the surface (`pore_grid_outside`), or the
    // error of the grid, as a base is; the `NaN` of the point stays the mechanism and is never a zero.
    if let Some(failure) = pore::take_point_failure() {
        return Err(surface_error(SurfaceError::from_pore(failure), &surface));
    }
    // E14d.3, E14e, E14h: the notes come from the forces of the final surface (also for a method that did not
    // converge), before they are cleared below.
    let reinforcement_notes = if model.reinforcements.is_empty() {
        Vec::new()
    } else {
        reinforcement::notes_with(
            &model.reinforcements,
            &reinforcement_forces,
            active_compressed,
        )
    };
    // E13l-7: a mass that was truncated is reported over the range that was analysed.
    // Only the notes of the truncation say so: the notes of the pore pressure (`pond_vs_material_line`,
    // `pore_grid_extrapolated`) are informative and do not trim the surface of the report.
    let truncated = sliced
        .notes
        .iter()
        .any(|n| n == slicer::TRUNCATED_MASS || n == slicer::TRUNCATED_DRIVING_MASS)
        || crack_report.is_some();
    let final_opts = SolveOptions {
        circular: !surface.is_polyline(),
        ..*opts
    };
    let (mut result, mut strength) = strength_loop::solve(
        pm,
        &mut slices,
        method,
        &final_opts,
        analysis.interslice.as_ref(),
    );
    if !shansep_out.slices.is_empty() {
        strength.slices.extend(shansep_out.slices);
        strength.slices.sort_by_key(report::SliceStrength::index);
    }
    if result.status != SolveStatus::Converged {
        reinforcement_forces.clear();
    }
    // E13k: a converged Spencer or Morgenstern-Price whose interslice shear exceeds the strength of the faces.
    if let Some(code) =
        interslice_shear_code(pm, method, analysis.interslice.as_ref(), &slices, &result)
    {
        result.warnings.push(code.to_string());
    }

    // 3. Warnings (stable codes, contract E6). Water over the ground inside the sliding mass is ignored in v0.1.
    //    The list is the water note, then the slicing notes (E10a: `truncated_mass`), then the reason of the
    //    status (E8d), then the notes of the state, without duplicates and in a fixed order.
    let mut warnings: Vec<String> = Vec::new();
    // E15l-5: also when the ponded terms applied to the surface are not zero (the vertical face of E4 included, where
    // the ground at the face is the crest and the line is under it).
    if ponded || water_over_ground(pm, &slices) {
        warnings.push("water_above_ground".to_string());
    }
    // E15m-6: imperial units, water in use (a piezometric line, or water in the crack) and no `water.unit_weight`.
    if uses_default_water_unit_weight(model) {
        warnings.push(model::WATER_UNIT_WEIGHT_DEFAULT.to_string());
    }
    // E20r §3: a dry material with a `unit_weight_sat` other than its `unit_weight` (it weighs `γ`; informative).
    if pore::dry_unit_weight_sat_ignored(model) {
        warnings.push(pore::DRY_UNIT_WEIGHT_SAT_IGNORED.to_string());
    }
    // E12b: a declared load that acts on no soil slice of the reported surface (informative note).
    if load_case.unused(&slices, pm.x_max - pm.x_min) {
        warnings.push(LOAD_OUTSIDE_MASS.to_string());
    }
    // E14: the notes of the reinforcements (informative).
    warnings.extend(reinforcement_notes.iter().map(|code| code.to_string()));
    // MB-E35: a soil base in a material with `role: "rigid_wall"` (informative; the physics does not change).
    if rigid_wall::crossing(model, &slices).is_some() {
        warnings.push(rigid_wall::RIGID_WALL_CROSSED.to_string());
    }
    // E11d′: on a searched surface, the effective soil ends are checked against `min_width` and the ranges (advisory).
    let effective: Vec<String> = match &analysis.search {
        Some(spec) => effective_block_warnings(pm, spec, &slices)
            .into_iter()
            .map(str::to_string)
            .collect(),
        None => Vec::new(),
    };
    // F6.7 and F6.10 (point 8, E16s), E16x and F7: the codes of the non-circular search, the same ones with a drawdown
    // (`drawdown_report`, E20c §6).
    let converged_fos = converged_fos_of(&result);
    for code in sliced
        .notes
        .into_iter()
        .chain(pore_notes.codes())
        .chain(effective)
        .chain(result.message)
        .chain(result.warnings)
        .chain(
            shansep_out
                .nonpositive_stress
                .then(|| shansep::SHANSEP_NONPOSITIVE_STRESS.to_string()),
        )
        .chain(
            non_circular_notes(search.as_ref(), global_tension_note, converged_fos)
                .map(str::to_string),
        )
    {
        if !warnings.contains(&code) {
            warnings.push(code);
        }
    }

    Ok(MethodReport {
        method,
        fos: result.fos.is_finite().then_some(result.fos),
        status: result.status,
        iterations: result.iterations,
        lambda: result.lambda,
        surface: match (truncated, slices.first(), slices.last()) {
            (true, Some(_), Some(_)) => {
                let x0 = slices
                    .iter()
                    .map(|s| s.x_left)
                    .fold(f64::INFINITY, f64::min);
                let x1 = slices
                    .iter()
                    .map(|s| s.x_right)
                    .fold(f64::NEG_INFINITY, f64::max);
                surface.to_report_within(x0, x1)
            }
            _ => surface.to_report(),
        },
        slices,
        search,
        warnings,
        correction_factor: result.correction_factor,
        interslice: interslice_report(analysis, method),
        reinforcement_forces,
        tension_crack: crack_report,
        strength: (!strength.is_empty()).then_some(strength),
        rapid_drawdown: None,
        extended_piezometrics: pore_notes.extended_lines,
        pore_grid_extrapolated_count: sliced.pore_grid_extrapolated,
    })
}

/// What the search leaves for the report (E20c §6): its counters, when the surface was searched, and whether the global
/// stage rejected candidates by global tension (`non_circular_global_tension_rejected`).
struct SearchNotes {
    stats: Option<search::SearchStats>,
    global_tension: bool,
}

/// The report of a method on a surface with a rapid drawdown (E20b §7), from the outcome of `drawdown::run_surface`: the
/// factor of safety is the final one and the slices are those of the governing stage; the block `rapid_drawdown` carries the
/// stages and the counts; the notes are the codes of the surface (the model, the slicing, the warnings of E20b §7), then
/// the ones of the solver and the default unit weight of water, without duplicates; the strength report is the one of the
/// governing stage, with its passes (E13k is checked on its slices, as in `analyze_method`). The crack, the reinforcements
/// and the forces of the report do not exist with a drawdown (they are incompatible, E20b §1).
fn drawdown_report(
    model: &Model,
    analysis: &AnalysisSettings,
    method: MethodKind,
    surface: &Surface,
    search: SearchNotes,
    outcome: drawdown::SurfaceOutcome,
) -> MethodReport {
    let SearchNotes {
        stats: search,
        global_tension: global_tension_note,
    } = search;
    let drawdown::SurfaceOutcome {
        mut result,
        slices,
        report,
        notes,
        strength,
        truncated,
        stage_pm,
    } = outcome;
    // E13k on the stage that governs (E20i §2): the faces are read with the context that cut the slices and solved the
    // forces of that stage — its line, its line of the weight and its rule of `u` —, not with the model of the document.
    if let Some(code) = interslice_shear_code(
        &stage_pm,
        method,
        analysis.interslice.as_ref(),
        &slices,
        &result,
    ) {
        result.warnings.push(code.to_string());
    }
    // E20c §6: the codes of the non-circular search, as in `analyze_method` without a drawdown.
    let converged_fos = converged_fos_of(&result);
    let mut warnings: Vec<String> = Vec::new();
    for code in notes
        .into_iter()
        .chain(
            uses_default_water_unit_weight(model)
                .then(|| model::WATER_UNIT_WEIGHT_DEFAULT.to_string()),
        )
        // E20r §3: as in `analyze_method` without a drawdown, right after the note of `γw`.
        .chain(
            pore::dry_unit_weight_sat_ignored(model)
                .then(|| pore::DRY_UNIT_WEIGHT_SAT_IGNORED.to_string()),
        )
        .chain(
            non_circular_notes(search.as_ref(), global_tension_note, converged_fos)
                .map(str::to_string),
        )
    {
        if !warnings.contains(&code) {
            warnings.push(code);
        }
    }
    for code in result.warnings.iter().chain(result.message.iter()) {
        if !warnings.contains(code) {
            warnings.push(code.clone());
        }
    }
    MethodReport {
        method,
        // E20j §1: `fos` is the final factor of safety, the one of the block `rapid_drawdown`: `null` unless the stage that
        // governs converged. A solver may keep a finite last iterate (Bishop keeps the midpoint of its bisection when it does
        // not converge, and its root when the stage is invalid): it stays labeled in `rapid_drawdown.stages[]`, not here.
        fos: report.fos_final,
        status: result.status,
        iterations: result.iterations,
        lambda: result.lambda,
        surface: match (truncated, slices.first(), slices.last()) {
            (true, Some(_), Some(_)) => {
                let x0 = slices
                    .iter()
                    .map(|s| s.x_left)
                    .fold(f64::INFINITY, f64::min);
                let x1 = slices
                    .iter()
                    .map(|s| s.x_right)
                    .fold(f64::NEG_INFINITY, f64::max);
                surface.to_report_within(x0, x1)
            }
            _ => surface.to_report(),
        },
        slices,
        search,
        warnings,
        correction_factor: None,
        interslice: interslice_report(analysis, method),
        reinforcement_forces: Vec::new(),
        tension_crack: None,
        // E20c §6: the whole strength report of the governing stage, with its passes (F8.10).
        strength: (!strength.is_empty()).then_some(strength),
        rapid_drawdown: Some(report),
        // E20b §1: a drawdown has no named lines, so none is extended.
        extended_piezometrics: Vec::new(),
        pore_grid_extrapolated_count: 0,
    }
}

/// Slices and solves a candidate surface with the fixed-surface steps (crack, water, reinforcements, SHANSEP and the
/// Hoek-Brown loop). Returns `Some(FS)` only for a valid, converged surface. This is the polyline evaluator of the
/// non-circular search (F6.6 hook 3).
fn evaluate_surface(
    model: &Model,
    pm: &PreparedModel,
    load_case: &LoadCase,
    pile_profiles: &reinforcement::PileProfiles,
    method: MethodKind,
    (opts, errors): (&SolveOptions, &CandidateErrors),
    surface: &Surface,
) -> Option<f64> {
    evaluate_surface_result(
        model,
        pm,
        load_case,
        pile_profiles,
        method,
        (opts, errors),
        surface,
    )
    .map(|result| result.fos)
}

/// Why a surface evaluation gave no valid factor of safety (F9.4, `PROPUESTA.md` §7.1): the cause of a failed sample of
/// the probabilistic analysis. `evaluate_surface_result` drops it; `prob` counts it.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum SampleFailure {
    /// The surface cannot be sliced (it misses the ground, leaves the model, has no material under the base…).
    NoSlices,
    /// A base of the surface is outside the hull of a pressure grid with `outside: "error"` (F10.4).
    PoreGridOutside,
    /// A pressure grid could not be evaluated at the surface (F10.4); the error itself is recorded in the slot.
    PoreGridInvalid,
    /// The surface does not get to the tension crack (E15d): there is no sliding mass.
    CrackNotReached,
    /// A SHANSEP strength that is not finite (E16y); the error itself is recorded in the slot.
    Shansep,
    /// A strength of a rapid drawdown that is not finite (E20j §2, E20l §2); the error itself is recorded in the slot.
    DrawdownNonFinite,
    /// The solver did not give an admissible answer: its status (`NotConverged` or `Invalid`) and its reason
    /// (`MethodResult.message`, the stable code of E8d), when it has one.
    Solver {
        status: SolveStatus,
        message: Option<String>,
    },
    /// `Converged`, but the factor of safety is not finite.
    NonFinite,
    /// `Converged`, but the factor of safety is not positive.
    NonPositive,
}

/// Slices and solves `surface` with the steps of the fixed-surface analysis and keeps the cause when it fails. `Ok` only
/// for a valid result: `Converged`, with a finite `FS > 0` (the rule of the search).
pub(crate) fn evaluate_surface_raw(
    model: &Model,
    pm: &PreparedModel,
    load_case: &LoadCase,
    pile_profiles: &reinforcement::PileProfiles,
    method: MethodKind,
    (opts, errors): (&SolveOptions, &CandidateErrors),
    surface: &Surface,
) -> Result<methods::MethodResult, SampleFailure> {
    let analysis = &model.analysis;
    let n = analysis.slices;
    // E20b §7 (AG-2): with `analysis.rapid_drawdown` the surface runs its stages in `drawdown::run_surface` (wave 2) and the
    // search minimizes the final factor of safety; without the field the path is the one of today, and the new code is not called.
    let res = if let Some(spec) = &analysis.rapid_drawdown {
        let envelopes = drawdown::envelopes(model);
        // A surface that cannot be cut is `NoSlices`, as in the slicing below; a SHANSEP strength that is not finite is
        // recorded and reported as in the path without a drawdown.
        match drawdown::run_surface(&drawdown::SurfaceRequest {
            model,
            pm,
            spec,
            envelopes: &envelopes,
            surface,
            n,
            load_case,
            method,
            opts,
            interslice: analysis.interslice.as_ref(),
        }) {
            Ok(outcome) => outcome.result,
            Err(drawdown::SurfaceError::Shansep(error)) => {
                errors.record_shansep(error);
                return Err(SampleFailure::Shansep);
            }
            // E20l §2: a strength that is not finite aborts the search that evaluates this surface; the cause is
            // recorded with the surface, and the sample is a failure with its own cause.
            Err(drawdown::SurfaceError::NonFinite(reason)) => {
                errors.record_non_finite(surface, reason);
                return Err(SampleFailure::DrawdownNonFinite);
            }
            Err(drawdown::SurfaceError::NoValidSurface(_)) => return Err(SampleFailure::NoSlices),
        }
    } else {
        let plan = match &analysis.tension_crack {
            Some(tc) => match crack::locate(tc, pm, surface, load_case) {
                Ok(plan) => Some(plan),
                Err(crack::CrackError::NoGround) => None,
                Err(crack::CrackError::NotReached) => return Err(SampleFailure::CrackNotReached),
            },
            None => None,
        };
        let mut nodes = if model.reinforcements.is_empty() {
            Vec::new()
        } else {
            reinforcement::crossing_nodes_with(&model.reinforcements, pm, surface, pile_profiles)
        };
        if let Some(plan) = &plan {
            nodes.extend_from_slice(&plan.breaks);
        }
        let case;
        let slicing_case = if model.reinforcements.is_empty() && plan.is_none() {
            load_case
        } else {
            case = load_case.with_extra_breaks(nodes);
            &case
        };
        let crack_x = plan
            .as_ref()
            .filter(|plan| !plan.breaks.is_empty())
            .map(|plan| plan.x_c);
        let mut slices = slice_surface_cracked(pm, surface, n, slicing_case, crack_x)
            .map_err(|e| sample_failure_of(e, surface, errors))?
            .slices;
        if let Some(plan) = &plan {
            crack::truncate(plan, pm, surface, &mut slices);
        }
        water::apply_ponded(pm, surface, &mut slices, load_case.kv, &load_case.udls)
            .map_err(|e| sample_failure_of(e, surface, errors))?;
        if let Err(material) = shansep::apply(pm, load_case.kv, &mut slices) {
            errors.record_shansep(material);
            return Err(SampleFailure::Shansep);
        }
        if !model.reinforcements.is_empty() {
            pore::clear_point_failure();
            reinforcement::apply_to_slices_with(
                &model.reinforcements,
                pm,
                surface,
                &mut slices,
                pile_profiles,
            );
            // G-02: the reason of a point of a reinforcement without an answer of the grid (the M2 sample is counted as a base).
            if let Some(failure) = pore::take_point_failure() {
                return Err(sample_failure_of(
                    SurfaceError::from_pore(failure),
                    surface,
                    errors,
                ));
            }
        }
        let (res, _strength) =
            strength_loop::solve(pm, &mut slices, method, opts, analysis.interslice.as_ref());
        res
    };
    if res.status != SolveStatus::Converged {
        return Err(SampleFailure::Solver {
            status: res.status,
            message: res.message,
        });
    }
    if !res.fos.is_finite() {
        return Err(SampleFailure::NonFinite);
    }
    if res.fos <= 0.0 {
        return Err(SampleFailure::NonPositive);
    }
    Ok(res)
}

/// The cause of a sample whose surface could not be sliced (F10.4): a pressure grid that gives no pressure keeps its own
/// cause (the error of a numerical failure goes to the slot, like SHANSEP) and any other reason is `NoSlices`.
fn sample_failure_of(
    error: SurfaceError,
    surface: &Surface,
    errors: &CandidateErrors,
) -> SampleFailure {
    match errors.record_surface_error(error, surface, None) {
        Some(GridFailure::Outside) => SampleFailure::PoreGridOutside,
        Some(GridFailure::Invalid) => SampleFailure::PoreGridInvalid,
        None => SampleFailure::NoSlices,
    }
}

/// `Some(result)` only for a valid, converged surface (the cause of a failure is dropped, see [`evaluate_surface_raw`]).
pub(crate) fn evaluate_surface_result(
    model: &Model,
    pm: &PreparedModel,
    load_case: &LoadCase,
    pile_profiles: &reinforcement::PileProfiles,
    method: MethodKind,
    (opts, errors): (&SolveOptions, &CandidateErrors),
    surface: &Surface,
) -> Option<methods::MethodResult> {
    evaluate_surface_raw(
        model,
        pm,
        load_case,
        pile_profiles,
        method,
        (opts, errors),
        surface,
    )
    .ok()
}

/// E15m-6: the model is imperial, uses water and takes the default `γw` (no `water.unit_weight`). The water is in use
/// with a piezometric line (under the ground or over it, the default one or one of `water.piezometrics`) or with
/// `tension_crack.water_fill > 0`.
fn uses_default_water_unit_weight(model: &Model) -> bool {
    if !model::is_imperial_units(model.units.as_deref()) {
        return false;
    }
    let water = model.water.as_ref();
    if water.is_some_and(|w| w.unit_weight.is_some()) {
        return false;
    }
    // F10.2: a line of `water.piezometrics` is water in use too (the pressure of the materials that name it takes `γw`).
    water.is_some_and(|w| {
        w.piezometric_line.is_some() || w.piezometrics.as_ref().is_some_and(|l| !l.is_empty())
    }) || model
        .analysis
        .tension_crack
        .is_some_and(|tc| tc.water_fill > 0.0)
}

/// The code of E13k that the result of `method` on `slices` carries, read with `pm` (the prepared model of the stage that
/// cut the slices): the warning `interslice_shear_exceeds_strength` when `r_v` is above the limit (see
/// `methods::interslice_shear_ratio`), the note `interslice_shear_not_evaluated` when a face crosses a material whose
/// strength in that stage has no supported definition (E20i §2), and `None` when the diagnostic applies and passes, for the
/// other methods (Janbu has `X = 0`, Bishop has no interslice forces) and for a result that did not converge. The factor of
/// safety is never changed to fix a warning.
pub(crate) fn interslice_shear_code(
    pm: &PreparedModel,
    method: MethodKind,
    spec: Option<&IntersliceSpec>,
    slices: &[Slice],
    result: &methods::MethodResult,
) -> Option<&'static str> {
    let applies = matches!(method, MethodKind::Spencer | MethodKind::MorgensternPrice);
    let lambda = result.lambda.filter(|_| applies)?;
    if !(result.status == SolveStatus::Converged && result.fos.is_finite() && result.fos > 0.0) {
        return None;
    }
    match methods::shear_ratio_of(pm, method, spec, slices, result.fos, lambda) {
        None => Some(methods::INTERSLICE_SHEAR_NOT_EVALUATED),
        Some(ratio) if ratio > methods::INTERSLICE_SHEAR_LIMIT => {
            Some(methods::INTERSLICE_SHEAR_MESSAGE)
        }
        Some(_) => None,
    }
}

/// `r_v` of E13k for the result of `report` on `model`: the ratio of the interslice shear to the shear that the
/// vertical faces can mobilize (Chen and Morgenstern 1983). The warning `interslice_shear_exceeds_strength` is raised
/// when it is above 3. `None` unless the method is Spencer or Morgenstern-Price and the result converged, and when the
/// diagnostic is not evaluated because a face crosses a material with `drawdown` in stage 2 or 3 (the note
/// `interslice_shear_not_evaluated`, E20i §2). It re-reads the slices of the report, so it is the value of the report, not
/// a new analysis: with a rapid drawdown the faces are read with the context of the stage that governs the report, and the
/// line of the weight of that context is the one that the analysis used, read from
/// `rapid_drawdown.soil_weight_before_line` (E20m §6).
pub fn interslice_shear_ratio(
    model: &Model,
    report: &MethodReport,
) -> Result<Option<f64>, OgsError> {
    let (Some(fos), Some(lambda)) = (report.fos, report.lambda) else {
        return Ok(None);
    };
    if report.status != SolveStatus::Converged
        || !matches!(
            report.method,
            MethodKind::Spencer | MethodKind::MorgensternPrice
        )
    {
        return Ok(None);
    }
    let pm = faces_context(model, report)?;
    Ok(methods::shear_ratio_of(
        &pm,
        report.method,
        model.analysis.interslice.as_ref(),
        &report.slices,
        fos,
        lambda,
    ))
}

/// The prepared model with which the faces of the slices of `report` are read (E20i §2, E20m §6): the one of the document
/// and, with a rapid drawdown, the context of the stage that governs the report — its line, its line of the weight and its
/// rule of `u` —, the same that the report used to raise the warning or not. The decision on the line of the weight is the one
/// of the analysis, carried by `rapid_drawdown.soil_weight_before_line`; it is **not** taken again on `report.slices`, whose
/// partition may not refine the one on which the analysis decided (the slicer drops a node within `min_width` of a cut).
pub(crate) fn faces_context(
    model: &Model,
    report: &MethodReport,
) -> Result<PreparedModel, OgsError> {
    let mut pm = PreparedModel::new(model)?;
    // As in `prepare`: with a drawdown the pore model of v0.10 is not consulted (E20c §3).
    if let Some(spec) = &model.analysis.rapid_drawdown {
        drawdown::drop_pore_model(&mut pm);
        let block = report.rapid_drawdown.as_ref();
        let stage = block.and_then(|rd| rd.governing_stage).unwrap_or(1);
        let soil_weight_before_line = block.is_some_and(|rd| rd.soil_weight_before_line);
        pm = drawdown::stage_prepared(&pm, model, spec, stage, soil_weight_before_line);
    }
    Ok(pm)
}

/// The interslice function reported by `morgenstern_price`: the declared one, or `half_sine` by default (E13d).
fn interslice_report(analysis: &AnalysisSettings, method: MethodKind) -> Option<IntersliceSpec> {
    (method == MethodKind::MorgensternPrice).then(|| {
        analysis.interslice.clone().unwrap_or(IntersliceSpec {
            function: IntersliceFunction::HalfSine,
            points: None,
        })
    })
}

/// True when the piezometric line is above the ground at the ends or the midpoint of a soil slice,
/// by more than the model tolerance (`1e-9 · scale`, contract §4.5). Air slices are excluded.
pub(crate) fn water_over_ground(pm: &PreparedModel, slices: &[Slice]) -> bool {
    let tol = pm.tol();
    slices.iter().filter(|s| !is_inert(s)).any(|s| {
        let x_mid = 0.5 * (s.x_left + s.x_right);
        [s.x_left, x_mid, s.x_right].into_iter().any(|x| {
            match (pm.piezometric_y(x), pm.top_at(x)) {
                (Some(water), Some(ground)) => water > ground + tol,
                _ => false,
            }
        })
    })
}

/// The error of the analysis of a fixed surface that cannot be sliced (F10.4): a pressure grid that cannot be evaluated is
/// an `InvalidModel` that keeps the message of the grid (it is not an invalid surface), and any other cause is
/// `NoValidSurface` with its reason in Spanish ([`surface_reason`]).
pub(crate) fn surface_error(e: SurfaceError, surface: &Surface) -> OgsError {
    match e {
        SurfaceError::PoreGridInvalid(reason) => OgsError::InvalidModel(reason),
        other => OgsError::NoValidSurface(surface_reason(other, surface)),
    }
}

/// Spanish reason for a surface that cannot be sliced.
pub(crate) fn surface_reason(e: SurfaceError, surface: &Surface) -> String {
    if surface.is_polyline() {
        return match e {
            SurfaceError::NoIntersection => "la polilínea no corta el terreno".to_string(),
            SurfaceError::UpperArc | SurfaceError::AboveGround => {
                "la polilínea sale sobre el terreno entre la entrada y la salida".to_string()
            }
            SurfaceError::OutsideModel => "la polilínea sale del modelo".to_string(),
            SurfaceError::TooFewSlices => "número de dovelas insuficiente".to_string(),
            SurfaceError::NoMaterial => "alguna dovela de la base no tiene material".to_string(),
            SurfaceError::PoreGridOutside => pore_grid_outside_reason(),
            SurfaceError::PoreGridInvalid(reason) => reason,
        };
    }
    match e {
        SurfaceError::NoIntersection => "el círculo no corta el terreno".to_string(),
        SurfaceError::UpperArc => {
            "un cruce necesario cae en la mitad superior del círculo".to_string()
        }
        SurfaceError::AboveGround => {
            "el arco de deslizamiento sale sobre el terreno entre la entrada y la salida"
                .to_string()
        }
        SurfaceError::OutsideModel => "el arco de deslizamiento sale del modelo".to_string(),
        SurfaceError::TooFewSlices => "número de dovelas insuficiente".to_string(),
        SurfaceError::NoMaterial => "alguna dovela de la base no tiene material".to_string(),
        SurfaceError::PoreGridOutside => pore_grid_outside_reason(),
        SurfaceError::PoreGridInvalid(reason) => reason,
    }
}

/// The counts of a circular search that found no converged surface, for [`search_failure_message`].
struct SearchFailure {
    method: &'static str,
    evaluated: usize,
    valid: usize,
    /// The candidates that did not reach the tension crack (E15l-7).
    not_reached: usize,
    /// The candidates that left the hull of a pressure grid with `outside: "error"` (F10.4).
    outside: usize,
    /// The sliding direction of the slope (`left_to_right` or `right_to_left`), for the message of a search without candidates.
    sliding: &'static str,
    /// The `min_width` that the search applied (a candidate narrower than it is not built): the one of the document or the default.
    min_width: MinWidth,
    /// Whether the ranges `entry`/`exit` have pairs of points in the sliding direction (PUL-4, O-2.1): with `true`, the only
    /// reason of a search with nothing evaluated is `min_width`, the one of the document or the default (PUL-5, P-01).
    has_direction_pairs: bool,
    /// Without pairs in the direction, the width of the widest pair of the ranges with ground at both points in either direction,
    /// if there is one (PUL-5, P-04): the `min_width` of the document is named with the ranges only if it also discards that one.
    widest_pair: Option<f64>,
}

/// The `min_width` of a search and where it comes from (PUL-5, P-01).
#[derive(Clone, Copy)]
enum MinWidth {
    /// The one that the document fixed in `search.min_width`.
    Document(f64),
    /// The default of the search, a fraction of the width of the model, when the document fixes none.
    Default(f64),
}

/// A width of the model with the noise of the product by the fraction (`0.30000000000000004`) rounded away.
fn round_width(w: f64) -> f64 {
    if !w.is_finite() || w == 0.0 {
        return w;
    }
    let scale = 10f64.powi(11 - w.abs().log10().floor() as i32);
    (w * scale).round() / scale
}

/// The message of a search without a valid surface. The words of the counts agree in number (K-04): «1 evaluada», «1 queda fuera»,
/// «1 no alcanza»; with 0 or several it is the plural.
fn search_failure_message(f: &SearchFailure) -> String {
    let plural = |n: usize, one: &'static str, many: &'static str| if n == 1 { one } else { many };
    let mut detail = String::new();
    if f.not_reached > 0 {
        detail.push_str(&format!(
            "; {} {} la grieta de tracción, {}",
            f.not_reached,
            plural(f.not_reached, "no alcanza", "no alcanzan"),
            crack::TENSION_CRACK_NOT_REACHED
        ));
    }
    if f.outside > 0 {
        detail.push_str(&format!(
            "; {} {} fuera de la envolvente de una grilla de presiones, {}",
            f.outside,
            plural(f.outside, "queda", "quedan"),
            pore::PORE_GRID_OUTSIDE
        ));
    }
    // With nothing evaluated the message says why (lens H): the ranges `entry`/`exit` give no candidate for the direction of the
    // slope (for instance, inverted), or `min_width` is wider than every candidate that they give (PUL-4, O-2.1: then it names
    // only `min_width`; PUL-5, P-01: also when it is the default of the search, saying so). With both at fault it names both,
    // the ranges first. With candidates evaluated nothing changes.
    let ranges = if f.evaluated == 0 {
        match f.min_width {
            MinWidth::Document(w) if f.has_direction_pairs => {
                format!(": ninguna candidata alcanza min_width ({w}); reduzca min_width")
            }
            // PUL-5, P-01: the pairs exist and every one is narrower than the default of the search, so the default is the cause.
            MinWidth::Default(w) if f.has_direction_pairs => format!(
                ": ninguna candidata alcanza el ancho mínimo por omisión ({} = {} % del ancho del modelo); fije search.min_width menor",
                round_width(w),
                round_width(search::DEFAULT_MIN_WIDTH_FRACTION * 100.0)
            ),
            min_width => {
                // PUL-5, P-04: the `min_width` of the document is named after the ranges only if it hinders too: there are pairs in the
                // ranges (with ground at both points, in either direction), `min_width` is above 0 and the widest pair is narrower than
                // it. A `min_width` that some pair reaches, or 0, discarded nothing, and with no pair at all there is nothing for it to
                // discard. The default of the search is not named here.
                let min_width = match min_width {
                    MinWidth::Document(w) if w > 0.0 && f.widest_pair.is_some_and(|p| p < w) => {
                        format!(" y min_width ({w})")
                    }
                    _ => String::new(),
                };
                format!(
                    ": los rangos entry/exit no generan ninguna candidata para el sentido {}; revise entry y exit (por ejemplo, invertidos){min_width}",
                    f.sliding
                )
            }
        }
    } else {
        String::new()
    };
    format!(
        "la búsqueda con {} no encontró ninguna superficie convergida ({} {}, {} {}{detail}){ranges}",
        f.method,
        f.evaluated,
        plural(f.evaluated, "evaluada", "evaluadas"),
        f.valid,
        plural(f.valid, "válida", "válidas")
    )
}

/// The reason of a surface whose base leaves the hull of a pressure grid with `outside: "error"` (F10.4), with the
/// stable code first, like `tension_crack_not_reached`.
fn pore_grid_outside_reason() -> String {
    format!(
        "{}: la base de una dovela, o un punto de un refuerzo que la superficie usa, queda fuera de la envolvente de la grilla de presiones (outside = error)",
        pore::PORE_GRID_OUTSIDE
    )
}

/// JSON in, JSON out: parses a `.ogs.json` document, analyzes it and returns the pretty-printed report.
///
/// Malformed JSON is a `Json` error. Well-formed JSON that does not fit the model (unknown field,
/// missing field, wrong type or value) is an `InvalidModel` error.
pub fn analyze_json(input: &str) -> Result<String, String> {
    let model: Model = serde_json::from_str(input).map_err(|e| json_error(&e).to_string())?;
    let report = analyze(&model).map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&report).map_err(|e| e.to_string())
}

fn json_error(e: &serde_json::Error) -> OgsError {
    match e.classify() {
        serde_json::error::Category::Data => {
            invalid(format!("el documento no coincide con el esquema: {e}"))
        }
        _ => OgsError::Json(e.to_string()),
    }
}

#[cfg(test)]
mod e20m_property_tests;

/// AG-W1b-g: the query of the pressure grids by the single function of `u` (F10.4).
#[cfg(test)]
mod pore_w1b_g_tests;

/// PUL-2 (K-04): the words of the counts of the message of a search agree in number.
#[cfg(test)]
mod search_failure_tests;

#[cfg(test)]
mod global_guard_tests {
    use super::*;

    #[test]
    fn v051_negative_lambda_is_rejected_without_rejecting_minor_notes() {
        let model = include_str!("../../../verification/global/models/V051-negative-lambda.json");
        let output: serde_json::Value =
            serde_json::from_str(&analyze_json(model).unwrap()).unwrap();
        let warnings: Vec<String> =
            serde_json::from_value(output["results"][0]["warnings"].clone()).unwrap();
        assert!(warnings.iter().any(|w| w == "negative_lambda"));
        assert!(is_global_tension(&warnings));
        assert!(is_global_tension(&[
            "negative_effective_normal_major".into()
        ]));
        assert!(!is_global_tension(&[
            "negative_effective_normal".into(),
            "multiple_admissible_roots".into()
        ]));
    }
}

/// E20l §2: the error of a search with a non-finite strength names the lowest candidate, whatever the order of the
/// evaluations; the polylines of the non-circular refinement are recorded the same way.
#[cfg(test)]
mod e20l_search_error_tests {
    use super::*;
    use crate::model::Circle;

    const CIRCULAR: &str = include_str!("../tests/data/ag2_e20l/t02_circular_search.ogs.json");

    fn circle(xc: f64, yc: f64, r: f64) -> Surface {
        Surface::Circle(Circle { xc, yc, r })
    }

    fn model_of(text: &str) -> Model {
        serde_json::from_str(text).expect("a model")
    }

    fn message(error: Option<OgsError>) -> String {
        match error {
            Some(OgsError::NoValidSurface(msg)) => msg,
            other => panic!("se esperaba NoValidSurface, no {other:?}"),
        }
    }

    /// Four candidates of different kinds, in every order and from several threads: the same error, the one of the lowest
    /// by `(xc, yc, r)` (circles before polylines).
    #[test]
    fn e20l_the_reported_candidate_does_not_depend_on_the_order_of_the_evaluations() {
        let model = model_of(CIRCULAR);
        let candidates = [
            (circle(1.0, 2.0, 3.0), "reason-a"),
            (circle(1.0, 2.0, 4.0), "reason-b"),
            (circle(-0.5, 9.0, 9.0), "reason-c"),
            (
                Surface::Polyline(surface::Polyline::declared(vec![[0.0, 1.0], [2.0, 3.0]])),
                "reason-d",
            ),
        ];
        let mut orders = Vec::new();
        let mut order: Vec<usize> = (0..candidates.len()).collect();
        // Heap's algorithm, iterative.
        let mut counters = vec![0_usize; order.len()];
        orders.push(order.clone());
        let mut i = 0;
        while i < order.len() {
            if counters[i] < i {
                order.swap(if i % 2 == 0 { 0 } else { counters[i] }, i);
                orders.push(order.clone());
                counters[i] += 1;
                i = 0;
            } else {
                counters[i] = 0;
                i += 1;
            }
        }
        assert_eq!(orders.len(), 24);
        let mut messages = std::collections::BTreeSet::new();
        for order in orders {
            let errors = CandidateErrors::default();
            for k in order {
                let (surface, reason) = &candidates[k];
                errors.record_non_finite(surface, (*reason).to_string());
            }
            messages.insert(message(errors.error(&model)));
        }
        assert_eq!(messages.len(), 1, "{messages:?}");
        let msg = messages.into_iter().next().unwrap();
        assert!(msg.contains("reason-c"), "{msg}");
        assert!(msg.contains("círculo (xc = -0.5, yc = 9, r = 9)"), "{msg}");
        // The same from threads.
        let errors = CandidateErrors::default();
        std::thread::scope(|scope| {
            for t in 0..4 {
                let (errors, candidates) = (&errors, &candidates);
                scope.spawn(move || {
                    for round in 0..50 {
                        let (surface, reason) = &candidates[(t + round) % candidates.len()];
                        errors.record_non_finite(surface, (*reason).to_string());
                    }
                });
            }
        });
        assert_eq!(message(errors.error(&model)), msg);
        // A polyline only wins when no circle was recorded.
        let errors = CandidateErrors::default();
        errors.record_non_finite(&candidates[3].0, "reason-d".to_string());
        assert!(message(errors.error(&model)).contains("polilínea [[0, 1], [2, 3]]"));
        // SHANSEP is reported first, as before E20l.
        let errors = CandidateErrors::default();
        errors.record_non_finite(&candidates[0].0, "reason-a".to_string());
        errors.record_shansep(shansep::ShansepError {
            material: 0,
            kind: shansep::ShansepErrorKind::Strength,
        });
        assert!(matches!(
            errors.error(&model),
            Some(OgsError::InvalidModel(_))
        ));
    }

    /// Every candidate that the search evaluates, with whether its strengths were not finite, collected by an evaluator that
    /// is the one of the search. The error of the analysis names the lowest of those by `(xc, yc, r)`: a property of the set of
    /// candidates, which the search fixes by itself, not of the threads.
    fn lowest_non_finite_candidate(model: &Model) -> (usize, usize, Circle) {
        let prepared = prepare(model).expect("prepared");
        let spec = model.analysis.search.as_ref().expect("a search");
        let rd = model.analysis.rapid_drawdown.as_ref().expect("a drawdown");
        let envelopes = drawdown::envelopes(model);
        let seen = Mutex::new(Vec::new());
        let _ = search_circular_reinforced(&prepared.pm, spec, &[], |candidate| {
            let surface = Surface::Circle(*candidate);
            let outcome = drawdown::run_surface(&drawdown::SurfaceRequest {
                model,
                pm: &prepared.pm,
                spec: rd,
                envelopes: &envelopes,
                surface: &surface,
                n: model.analysis.slices,
                load_case: &prepared.load_case,
                method: model.analysis.methods[0],
                opts: &prepared.opts,
                interslice: None,
            });
            seen.lock().unwrap().push((
                *candidate,
                matches!(outcome, Err(drawdown::SurfaceError::NonFinite(_))),
            ));
            match outcome {
                Ok(o) if o.result.status == SolveStatus::Converged && o.result.fos > 0.0 => {
                    Some((o.result.fos, 0))
                }
                _ => None,
            }
        });
        let seen = seen.into_inner().unwrap();
        let bad: Vec<Circle> = seen
            .iter()
            .filter(|(_, bad)| *bad)
            .map(|(c, _)| *c)
            .collect();
        let lowest = bad
            .iter()
            .copied()
            .reduce(|a, b| {
                if CandidateKey::of(&Surface::Circle(b))
                    .precedes(&CandidateKey::of(&Surface::Circle(a)))
                {
                    b
                } else {
                    a
                }
            })
            .expect("some candidate is not finite");
        (seen.len(), bad.len(), lowest)
    }

    /// The circular search of the review: the candidate that the error names is the lowest of all the non-finite ones that
    /// the search evaluated, with and without the pattern refinement that evaluates more.
    #[test]
    fn e20l_the_error_of_the_search_names_the_lowest_non_finite_candidate() {
        for refine in [false, true] {
            let mut doc: serde_json::Value = serde_json::from_str(CIRCULAR).unwrap();
            doc["analysis"]["search"]["refine"] = serde_json::json!(refine);
            let model: Model = serde_json::from_value(doc).unwrap();
            let (evaluated, bad, lowest) = lowest_non_finite_candidate(&model);
            assert!(bad >= 100 && bad < evaluated, "{bad} of {evaluated}");
            let msg = match analyze(&model) {
                Err(OgsError::NoValidSurface(msg)) => msg,
                other => panic!("se esperaba el error de resistencia no finita: {other:?}"),
            };
            let named = describe_surface(&Surface::Circle(lowest));
            assert!(
                msg.contains(&named),
                "refine = {refine}: «{named}» no está en «{msg}»"
            );
        }
    }

    /// The evaluator of a fixed surface (the polyline of the non-circular refinement and of the global stage) records the
    /// same error: a polyline over the sensitive layer is a failed evaluation with its cause and its points.
    #[test]
    fn e20l_a_non_finite_polyline_is_recorded_by_the_evaluator_of_the_refinement() {
        let model = model_of(CIRCULAR);
        let prepared = prepare(&model).expect("prepared");
        let polyline = Surface::Polyline(surface::Polyline::declared(vec![
            [20.0, 12.0],
            [30.0, 12.2],
            [40.0, 12.6],
            [52.0, 19.0],
            [60.0, 25.0],
        ]));
        let polyline = polyline
            .fit_to_ground(&prepared.pm)
            .expect("fitted to the ground");
        let errors = CandidateErrors::default();
        let profiles = reinforcement::PileProfiles::try_with_step(&[], &prepared.pm, 1.0).unwrap();
        let opts = SolveOptions {
            circular: false,
            ..prepared.opts
        };
        // Bishop only admits circles (E13f): the polylines of the refinement are solved with Spencer.
        let method = MethodKind::Spencer;
        let result = evaluate_surface_raw(
            &model,
            &prepared.pm,
            &prepared.load_case,
            &profiles,
            method,
            (&opts, &errors),
            &polyline,
        );
        assert!(
            matches!(result, Err(SampleFailure::DrawdownNonFinite)),
            "{:?}",
            result.map(|r| r.fos)
        );
        let msg = message(errors.error(&model));
        assert!(msg.contains(drawdown::NON_FINITE_STRENGTH), "{msg}");
        assert!(msg.contains("polilínea ["), "{msg}");
        // `evaluate_surface_result`, the one of the global stage, leaves the record too.
        let errors = CandidateErrors::default();
        assert!(
            evaluate_surface_result(
                &model,
                &prepared.pm,
                &prepared.load_case,
                &profiles,
                method,
                (&opts, &errors),
                &polyline,
            )
            .is_none()
        );
        assert!(errors.error(&model).is_some());
    }
}
