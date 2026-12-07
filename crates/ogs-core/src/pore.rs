//! Pore pressure of AG-1 (briefs/10_CONTRATOS_AG.md F10.2 to F10.6; sub-phase AG-1, format v0.10).
//!
//! What lives here:
//! - [`validate`]: the rules of the document for the fields of v0.10 (F10.2 to F10.5), called by
//!   `loads::validate_document` after the gate of version;
//! - [`PoreModel`]: the prepared form of those fields (`PreparedModel::pore`). It is `None` unless some field changes
//!   the physics: a document without v0.10 fields, or whose fields are all neutral (`hu: 1`, `bbar: 0`, a `bbar_fill`
//!   with no `B̄ > 0`, `excess_pore_pressure: false`, a `piezometric` whose line is the default one), takes the code of
//!   v0.9 bit for bit (F10.1);
//! - **AG-W1a** (this wave): the single function of `u` per material, [`material_pressure`] (F10.6), with the four sources
//!   of F10.2 (`ru`, the default line, an own line `piezometric: "<id>"`, `piezometric: "dry"`), `Hu` as a number or
//!   `"auto"` (F10.3) and the column `γsat` by piece (F10.2.5, [`column_stress`] and [`piece_level`]). Every consumer of the
//!   pressure reads it from here: the base of the slice and the contact through [`material_pressure`]; the faces of the
//!   interslice strength, the `σ′v` of the anchors and nails and the pile through [`point_water`], the same rule at a
//!   point. Without v0.10 fields it is, in the same arithmetic, what the slicer computed in v0.9. [`shift_named_line`] is the
//!   shift of a named line of the probabilistic analysis (F10.9), and [`PoreModel::line_vertices`] the nodes that every line
//!   adds to the slicing (F10.2.4);
//! - **AG-W1b-b**: the excess of pore pressure of `B̄` (F10.5, E20a §2): [`excess_pressure`] at the base of a slice and
//!   [`point_excess`] at a point (`Δu = B̄(material)·Δσv`, added to the initial `u` of any source, nothing where that `u` is ≤ 0),
//!   with [`face_load`], [`bbar_of`] and [`face_piece_force`] for the faces of E13k. There is no `guard_consumer` any more: the
//!   consumers read the excess;
//! - **AG-W1b-g** (F10.4): the query of a pressure grid. [`grid_pressure`] interpolates the declared quantity at the midpoint
//!   of the base and converts and clips it (`PoreGridModel::pressure`), with the rule of the default line (over it `u = 0`)
//!   and the policy `outside` (`error`: [`PoreFailure::Outside`], the surface is invalid with `pore_grid_outside`;
//!   `extrapolate`: the spline, counted for the note `pore_grid_extrapolated`); a numerical failure of the grid is
//!   [`PoreFailure::Invalid`], an `InvalidModel` that is not an `outside` and is never turned into zero. The consumers that
//!   read a point ([`point_water`]) get a [`PointWater::Grid`];
//!
//! # The rules (F10.2, F10.3, F10.4, F10.6)
//!
//! - **One source per material.** `ru`, the default line, an own line or `dry`; with no line `u = 0`. A material with `ru` and no
//!   v0.10 field keeps `ru` even if there is a default line (v0.9).
//! - **`u` from a line:** `u = γw·Hu·max(0, y_line(x_m) − y_m)` at the midpoint of the base, with the line of the material of the
//!   base. A line shorter than the model is extended in horizontal; a **named** line that was extended when the analysis read it
//!   gives the note [`PIEZOMETRIC_LINE_EXTENDED`] and its `id` goes to `extended_piezometrics` ([`surface_notes`]). The default
//!   line gives neither (a document of v0.9 keeps its report).
//! - **`Hu = "auto"`** is `cos²α` of the secant of the line between the edges of the slice, `1/(1 + s²)` for the slope `s`; outside
//!   the range of the line `s = 0`. At a point (faces, reinforcements) it is that of the stretch of the line that holds the
//!   abscissa.
//! - **A grid** (F10.4): `u` is the interpolation of its quantity at `(x_m, y_m)`, converted (`total_head`: `γw·(H − y)`;
//!   `pressure_head`: `γw·hp`; `pore_pressure`: `p`) and clipped at 0; with a default line, `u = 0` over it and the grid under
//!   it. Outside the hull: `error` (the surface is invalid) or `extrapolate` (`tps`, with the note).
//! - **Free water (A3):** only the default line makes ponded water (`water.rs` reads `PreparedModel::piezometric` and nothing
//!   else). A base under ponded water whose material takes its pressure from an own line, `dry` or a grid sets the note
//!   `pond_vs_material_line`, read on the final slices, with the material that the contact chose ([`surface_notes`]).
//! - **Column `γsat` by piece:** a piece weighs `γsat` under the line of **its own material** ([`piece_level`]).
//! - **D1 (E20a §1):** the pile takes `σ′v = (1 − ru)·(σ_soil + V)`, see `reinforcement::pressure_at`.
//! - **`B̄` (F10.5):** `Δu = B̄(material of the base)·Δσv`, with `Δσv` the weight of the `bbar_fill` pieces of the column over the
//!   width (the same `γ`/`γsat` as the weight of the slice) plus the `q` of the marked `udl` over the slice; **nothing where the
//!   initial `u` of the base is ≤ 0**, for the fill and the loads alike (E20a §2, not the rule of cSlope). `B̄ = 0` adds
//!   nothing: the term is skipped and the result is the one without the field, bit for bit.
//!
//! The signature of each hook carries everything that the physics of the prototype reads (`X56_lib.py`,
//! `proto_slices`): the prepared model (lines, `γw`, the grids), the slice with its edges, the material of the base, the
//! pieces of the column by material (the weight with `γsat` under the line of each piece, the weight of the fill of
//! `B̄`), the `udl` loads (the vertical load of `B̄`), the initial `u` (the zone rule of `B̄` reads it) and a channel
//! back for the notes and counts ([`PoreNotes`]).

use crate::OgsError;
use crate::geometry::{PreparedModel, line_y};
use crate::loads::Udl;
use crate::model::{HuSpec, Load, Model, PIEZOMETRIC_DRY, Point, PoreGridSpec, PoreOutside};
use crate::pore_grid::PoreGridModel;
use crate::slicer::Slice;

/// Informative note (F10.2.6): ponded water over a slice whose base material takes its pressure from something other
/// than the default line or `ru` (an own line, `dry` or a grid). In Slide2 a lined pond is legitimate.
pub const POND_VS_MATERIAL_LINE: &str = "pond_vs_material_line";
/// Informative note (E20r §3, F10.2.5): some material `piezometric: "dry"` declares a `unit_weight_sat` other than its
/// `unit_weight`. A dry material has no water level, so it weighs `γ` everywhere (in the static analysis and, E20r, in every
/// stage and with every method of a rapid drawdown) and the field is ignored. A note of the **document** (like
/// `water_unit_weight_default`, E15m-6): once per result, whatever the surface.
pub const DRY_UNIT_WEIGHT_SAT_IGNORED: &str = "dry_unit_weight_sat_ignored";

/// E20r §3: whether the document gives the note [`DRY_UNIT_WEIGHT_SAT_IGNORED`]: some dry material with `unit_weight_sat`
/// different from its `unit_weight` (equal, nothing is ignored). It reads the document, not the prepared model: with a
/// drawdown `drawdown::drop_pore_model` has already taken the field out of the materials.
pub(crate) fn dry_unit_weight_sat_ignored(model: &Model) -> bool {
    model.materials.iter().any(|m| {
        m.piezometric.as_deref() == Some(PIEZOMETRIC_DRY)
            && m.unit_weight_sat.is_some_and(|gs| gs != m.unit_weight)
    })
}

/// Informative note (F10.2.3, F10.8): a **named** line (`water.piezometrics`) was extended in horizontal because the analysis read
/// it at an abscissa outside its range; the report names it in `results[].extended_piezometrics`. The default line (v0.9) never
/// gives it, so the identity of v0.9 does not change.
pub const PIEZOMETRIC_LINE_EXTENDED: &str = "piezometric_line_extended";
/// Informative note (F10.4): queries of a `tps` grid with `outside: "extrapolate"` that fell outside the hull.
pub const PORE_GRID_EXTRAPOLATED: &str = "pore_grid_extrapolated";
/// Reason of an invalid surface (F10.4): the base of a slice is outside the convex hull of a grid with
/// `outside: "error"`. It follows the pattern of `tension_crack_not_reached`: `NoValidSurface: pore_grid_outside: …` on
/// a fixed surface, and a discarded candidate that the search counts.
pub const PORE_GRID_OUTSIDE: &str = "pore_grid_outside";

fn invalid(msg: impl Into<String>) -> OgsError {
    OgsError::InvalidModel(msg.into())
}

// -------------------------------------------------------------------------------------------------------- validation

/// The rules of the fields of v0.10 that need no geometry (F10.2 to F10.5), after the gate of version. The first error
/// found, in this order: the lines of `water.piezometrics`, the grids of `water.pore_grids`, and the materials, one by
/// one. `Ok` for a document without v0.10 fields.
pub fn validate(model: &Model) -> Result<(), OgsError> {
    let lines = model
        .water
        .as_ref()
        .and_then(|w| w.piezometrics.as_deref())
        .unwrap_or_default();
    let grids = model
        .water
        .as_ref()
        .and_then(|w| w.pore_grids.as_deref())
        .unwrap_or_default();
    for (i, line) in lines.iter().enumerate() {
        if line.id.is_empty() {
            return Err(invalid(format!("el id de la piezométrica {i} está vacío")));
        }
        if line.id == PIEZOMETRIC_DRY {
            return Err(invalid(format!(
                "el id de la piezométrica {i} no puede ser \"{PIEZOMETRIC_DRY}\": es la palabra reservada de «sin presión»"
            )));
        }
        if lines[..i].iter().any(|o| o.id == line.id) {
            return Err(invalid(format!(
                "el id de piezométrica '{}' está repetido",
                line.id
            )));
        }
        validate_line(&line.id, &line.line)?;
    }
    for (j, grid) in grids.iter().enumerate() {
        if grid.id.is_empty() {
            return Err(invalid(format!("el id de la grilla {j} está vacío")));
        }
        if grids[..j].iter().any(|o| o.id == grid.id) {
            return Err(invalid(format!(
                "el id de grilla '{}' está repetido",
                grid.id
            )));
        }
        validate_grid(grid)?;
    }
    for m in &model.materials {
        validate_material(model, m, lines, grids)?;
    }
    Ok(())
}

/// A named line has the rules of the default line (F10.2.2): at least 2 points, finite, `x` strictly increasing.
fn validate_line(id: &str, line: &[Point]) -> Result<(), OgsError> {
    if line.len() < 2 {
        return Err(invalid(format!(
            "la piezométrica '{id}' necesita al menos 2 puntos"
        )));
    }
    if line.iter().any(|p| !(p[0].is_finite() && p[1].is_finite())) {
        return Err(invalid(format!(
            "coordenadas no finitas en la piezométrica '{id}'"
        )));
    }
    if line.windows(2).any(|w| w[1][0] <= w[0][0]) {
        return Err(invalid(format!(
            "la piezométrica '{id}' debe tener x estrictamente creciente"
        )));
    }
    Ok(())
}

/// The rules of a grid (F10.4, E20d §1 y §4): `extrapolate` only with `tps`, at most 2000 points with `tps`, three or
/// more points, finite, no two with the same `(x, y)` (the sign of zero does not make two points different), not all on
/// one line, and a geometry inside the safe domain of the exact predicates. It is the **same function**
/// [`crate::pore_grid::check_points`] that [`PoreGridModel::build`] calls, so a grid the document accepts is a grid the
/// model builds: no grid accepted here can reach the construction with a rule the construction does not know.
fn validate_grid(grid: &PoreGridSpec) -> Result<(), OgsError> {
    crate::pore_grid::check_points(&grid.id, grid.interpolation, grid.outside(), &grid.points)
        .map(|_| ())
        .map_err(invalid)
}

/// F10.2 to F10.5 for one material: one source of pressure, existing ids, `hu` only with a line, `bbar` in `[0, 1]`.
fn validate_material(
    model: &Model,
    m: &crate::model::Material,
    lines: &[crate::model::PiezometricSpec],
    grids: &[PoreGridSpec],
) -> Result<(), OgsError> {
    let id = &m.id;
    if m.piezometric.is_some() && m.ru.is_some() {
        return Err(invalid(format!(
            "el material '{id}' tiene piezometric y ru: un material usa una sola fuente de presión"
        )));
    }
    if m.pore_grid.is_some() && m.ru.is_some() {
        return Err(invalid(format!(
            "el material '{id}' tiene pore_grid y ru: un material usa una sola fuente de presión"
        )));
    }
    if m.pore_grid.is_some() && m.piezometric.is_some() {
        return Err(invalid(format!(
            "el material '{id}' tiene pore_grid y piezometric: un material usa una sola fuente de presión"
        )));
    }
    if let Some(pid) = &m.piezometric
        && pid != PIEZOMETRIC_DRY
        && !lines.iter().any(|l| &l.id == pid)
    {
        return Err(invalid(format!(
            "el material '{id}' usa la piezométrica '{pid}', que no existe en water.piezometrics"
        )));
    }
    if let Some(gid) = &m.pore_grid
        && !grids.iter().any(|g| &g.id == gid)
    {
        return Err(invalid(format!(
            "el material '{id}' usa la grilla '{gid}', que no existe en water.pore_grids"
        )));
    }
    if let Some(hu) = m.hu {
        validate_hu(model, m, hu)?;
    }
    if let Some(b) = m.bbar {
        if !(b.is_finite() && (0.0..=1.0).contains(&b)) {
            return Err(invalid(format!(
                "el bbar del material '{id}' debe estar en [0, 1], no {b}"
            )));
        }
        if m.model == crate::model::MaterialModel::Undrained {
            return Err(invalid(format!(
                "el material '{id}' es undrained y no admite bbar (sus parámetros de agua no se usan)"
            )));
        }
    }
    Ok(())
}

/// F10.3: `hu` in `[0, 1]` (or `"auto"`), and only on a material with a line.
fn validate_hu(model: &Model, m: &crate::model::Material, hu: HuSpec) -> Result<(), OgsError> {
    let id = &m.id;
    if let HuSpec::Value(v) = hu
        && !(v.is_finite() && (0.0..=1.0).contains(&v))
    {
        return Err(invalid(format!(
            "el hu del material '{id}' debe estar en [0, 1] o ser \"auto\", no {v}"
        )));
    }
    if m.model == crate::model::MaterialModel::Undrained {
        return Err(invalid(format!(
            "el material '{id}' es undrained y no admite hu (sus parámetros de agua no se usan)"
        )));
    }
    let why = if m.ru.is_some() {
        Some("ru")
    } else if m.pore_grid.is_some() {
        Some("pore_grid")
    } else if m.piezometric.as_deref() == Some(PIEZOMETRIC_DRY) {
        Some("piezometric \"dry\"")
    } else {
        None
    };
    if let Some(why) = why {
        return Err(invalid(format!(
            "el material '{id}' tiene hu y {why}: hu solo se usa con una línea piezométrica"
        )));
    }
    let has_line = m.piezometric.is_some()
        || model
            .water
            .as_ref()
            .is_some_and(|w| w.piezometric_line.is_some());
    if !has_line {
        return Err(invalid(format!(
            "el material '{id}' tiene hu pero no tiene línea piezométrica (ni propia ni water.piezometric_line)"
        )));
    }
    Ok(())
}

// ------------------------------------------------------------------------------------------------------ prepared form

/// A line of `water.piezometrics`.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct NamedLine {
    pub(crate) id: String,
    pub(crate) line: Vec<Point>,
}

/// Where the initial pressure of a material comes from (F10.2.1).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PoreSource {
    /// What v0.9 does: `ru` if the material has it, else the default line, else nothing.
    Default,
    /// The own line `PoreModel::lines[i]`.
    Line(usize),
    /// `piezometric: "dry"`: no pressure.
    Dry,
    /// The grid `PoreModel::grids[j]`.
    Grid(usize),
}

/// What a material with some v0.10 field does (`None` in [`PoreModel::materials`]: the code of v0.9).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct MaterialPore {
    pub(crate) source: PoreSource,
    pub(crate) hu: HuSpec,
    pub(crate) bbar: f64,
    pub(crate) bbar_fill: bool,
}

/// The v0.10 fields of the document, prepared (F10.1): `None` in `PreparedModel::pore` when none of them changes the
/// physics. It is `Clone` (the probabilistic analysis clones the prepared model for each sample).
#[derive(Debug, Clone)]
#[allow(dead_code)]
pub(crate) struct PoreModel {
    /// `water.piezometrics`, in the order of the document.
    pub(crate) lines: Vec<NamedLine>,
    /// The grids that some material uses, built once (`None`: declared and unused).
    pub(crate) grids: Vec<Option<PoreGridModel>>,
    /// By material (the order of `Model.materials`); `None` is the rule of v0.9.
    pub(crate) materials: Vec<Option<MaterialPore>>,
    /// For each `udl` of the load case, in its order: whether it makes excess pore pressure.
    pub(crate) excess_udls: Vec<bool>,
    /// The `(x1, x2, q)` of the `udl` that make excess pore pressure, for the consumers that read the pressure at a point
    /// and have no load case at hand (the faces of E13k, the reinforcements): the loads are fixed by the document (no
    /// probabilistic variable moves them), so these are the very ones of `excess_udls`.
    pub(crate) marked_udls: Vec<Udl>,
    /// `B̄ > 0` somewhere and something that loads (a `bbar_fill` material or a marked `udl`): the excess is active.
    pub(crate) excess_active: bool,
    /// The weight of a column piece under `γsat` follows the line of its own material (F10.2.5) and not the default
    /// line: some material has `unit_weight_sat` and some other material takes its pressure from another place.
    pub(crate) gsat_by_piece: bool,
}

impl PoreModel {
    /// The prepared fields of `model`, or `None` when they are all neutral or absent. `model` has passed
    /// [`validate`]. A grid that the validation accepts and that cannot be built is an `InvalidModel` that names it
    /// (E20d §5): the construction never panics.
    pub(crate) fn from_model(model: &Model) -> Result<Option<PoreModel>, OgsError> {
        let water = model.water.as_ref();
        let default_line = water.and_then(|w| w.piezometric_line.as_deref());
        let lines: Vec<NamedLine> = water
            .and_then(|w| w.piezometrics.as_deref())
            .unwrap_or_default()
            .iter()
            .map(|l| NamedLine {
                id: l.id.clone(),
                line: l.line.clone(),
            })
            .collect();
        let grid_specs = water
            .and_then(|w| w.pore_grids.as_deref())
            .unwrap_or_default();
        // F10.9: a probabilistic variable that moves a line (the default one or a named one) needs every material to
        // keep the line it names: a material on a line identical to the default one would otherwise follow the default
        // line when it moves, and not the named one. Then the identity with the default line is not used.
        let moves_lines = model
            .analysis
            .probabilistic
            .as_ref()
            .is_some_and(|p| p.variables.iter().any(|v| v.target.water.is_some()));
        // A line that is not the default one adds nodes to the slicing (F10.2.4): the document is not neutral.
        let named_active = lines
            .iter()
            .any(|l| moves_lines || Some(l.line.as_slice()) != default_line);
        let any_bbar = model.materials.iter().any(|m| m.bbar() > 0.0);
        let marked_udls: Vec<bool> = model
            .loads
            .iter()
            .filter_map(|l| match l {
                Load::Udl(u) => Some(u.excess_pore_pressure()),
                Load::Line(_) => None,
            })
            .collect();
        let point_udls: Vec<Udl> = model
            .loads
            .iter()
            .filter_map(|l| match l {
                Load::Udl(u) if u.excess_pore_pressure() => Some(Udl {
                    x1: u.x1,
                    x2: u.x2,
                    q: u.q,
                }),
                _ => None,
            })
            .collect();
        let loads_excess =
            model.materials.iter().any(|m| m.bbar_fill()) || marked_udls.contains(&true);
        let excess_active = any_bbar && loads_excess;

        let mut grids: Vec<Option<PoreGridModel>> = vec![None; grid_specs.len()];
        let mut materials = Vec::with_capacity(model.materials.len());
        for m in &model.materials {
            let source = match (&m.piezometric, &m.pore_grid) {
                (Some(p), _) if p == PIEZOMETRIC_DRY => PoreSource::Dry,
                (Some(p), _) => match lines.iter().position(|l| &l.id == p) {
                    Some(k) if !moves_lines && Some(lines[k].line.as_slice()) == default_line => {
                        PoreSource::Default
                    }
                    Some(k) => PoreSource::Line(k),
                    None => PoreSource::Default,
                },
                (None, Some(g)) => match grid_specs.iter().position(|s| &s.id == g) {
                    Some(k) => PoreSource::Grid(k),
                    None => PoreSource::Default,
                },
                (None, None) => PoreSource::Default,
            };
            let hu = m.hu();
            let neutral = source == PoreSource::Default
                && hu == HuSpec::Value(1.0)
                && !(excess_active && (m.bbar() > 0.0 || m.bbar_fill()));
            materials.push((!neutral).then_some(MaterialPore {
                source,
                hu,
                bbar: if excess_active { m.bbar() } else { 0.0 },
                bbar_fill: excess_active && m.bbar_fill(),
            }));
        }
        for mp in materials.iter().flatten() {
            if let PoreSource::Grid(k) = mp.source
                && grids[k].is_none()
            {
                // AG-W1c: the grid is built here, once per model; a failure is a model error, never a panic.
                grids[k] = Some(PoreGridModel::build(&grid_specs[k]).map_err(invalid)?);
            }
        }
        if !named_active && materials.iter().all(Option::is_none) {
            return Ok(None);
        }
        let own_source = materials
            .iter()
            .flatten()
            .any(|mp| mp.source != PoreSource::Default);
        let gsat_by_piece =
            own_source && model.materials.iter().any(|m| m.unit_weight_sat.is_some());
        Ok(Some(PoreModel {
            lines,
            grids,
            materials,
            excess_udls: marked_udls,
            marked_udls: point_udls,
            excess_active,
            gsat_by_piece,
        }))
    }

    /// The abscissae of the vertices of the named lines, which are edges of a slice like those of the default line
    /// (F10.2.4: every vertex of every line, so that each line is straight inside each slice). Empty without named
    /// lines; the vertices of the default line are already edges of the slicing.
    pub(crate) fn line_vertices(&self) -> Vec<f64> {
        self.lines
            .iter()
            .flat_map(|l| l.line.iter().map(|p| p[0]))
            .collect()
    }

    /// Whether some material takes its pressure from a grid (F10.4).
    pub(crate) fn has_grid(&self) -> bool {
        self.grids.iter().any(Option::is_some)
    }

    /// The v0.10 fields of the material `material`, or `None` when it takes the code of v0.9.
    #[inline]
    pub(crate) fn of(&self, material: usize) -> Option<&MaterialPore> {
        self.materials.get(material).and_then(Option::as_ref)
    }
}

// ---------------------------------------------------------------------------------------------------------- the hooks

/// The edges of a slice as the physics reads them (X56: `x_left`, `x_right`, `y_base_left`, `y_base_right`) and the
/// ground at its midpoint.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct SliceEdges {
    pub(crate) x_left: f64,
    pub(crate) x_right: f64,
    pub(crate) y_base_left: f64,
    pub(crate) y_base_right: f64,
    /// Ground elevation at `x_mid`.
    pub(crate) y_top_mid: f64,
}

#[allow(dead_code)] // `x_mid` and `width` are read by the hooks of wave 1
impl SliceEdges {
    /// `x` of the midpoint of the base.
    #[inline]
    pub(crate) fn x_mid(&self) -> f64 {
        0.5 * (self.x_left + self.x_right)
    }

    /// `y` of the midpoint of the base (the chord).
    #[inline]
    pub(crate) fn y_mid(&self) -> f64 {
        0.5 * (self.y_base_left + self.y_base_right)
    }

    /// Width of the slice.
    #[inline]
    pub(crate) fn width(&self) -> f64 {
        self.x_right - self.x_left
    }
}

/// The notes and counts that the physics gives back (F10.2.3, F10.2.6, F10.4, F10.8). The slicer makes one per slicing
/// and turns it into the codes of the notes of the surface ([`PoreNotes::codes`]).
#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct PoreNotes {
    /// Queries of a `tps` grid with `outside: "extrapolate"` outside the hull (F10.4).
    pub(crate) grid_extrapolated: usize,
    /// Queries of a grid with `outside: "error"` outside the hull: the surface is invalid (F10.4).
    pub(crate) grid_outside: usize,
}

impl PoreNotes {
    /// The informative notes of the surface, in a fixed order (F10.8).
    pub(crate) fn codes(&self) -> Vec<String> {
        let mut codes = Vec::new();
        if self.grid_extrapolated > 0 {
            codes.push(PORE_GRID_EXTRAPOLATED.to_string());
        }
        codes
    }
}

/// The query of the pressure at the base of one slice: everything that the physics reads (F10.6). The column, the loads
/// and the initial `u` are read by the excess of `B̄` ([`excess_pressure`]).
#[derive(Debug, Clone, Copy)]
#[allow(dead_code)]
pub(crate) struct BaseQuery<'a> {
    /// The prepared model: the default line, `γw`, the materials and the `pore` fields.
    pub(crate) pm: &'a PreparedModel,
    /// The slice with its edges.
    pub(crate) edges: SliceEdges,
    /// The material of the base.
    pub(crate) material: usize,
    /// The column of the model at `x_mid`: `(y_lo, y_hi, material)`, the pieces by material.
    pub(crate) column: &'a [(f64, f64, usize)],
    /// The `udl` loads of the load case (the vertical load of `B̄`).
    pub(crate) udls: &'a [Udl],
    /// The default line (`water.piezometric_line`) at `x_mid`, which the slicer has already evaluated.
    pub(crate) piezo: Option<f64>,
    /// `σv` of the column over the base midpoint (what `ru` multiplies): `Σ γ_k h_k`.
    pub(crate) sigma_v: f64,
    /// The initial `u` of the base (line, grid or `ru`) that the excess of `B̄` adds to and whose zone rule reads; `0` for
    /// the hooks that compute it.
    pub(crate) u_initial: f64,
}

/// Why a query of a pressure grid gave no pressure (F10.4, AG-W1b): the two causes are kept apart on purpose, and neither
/// is ever turned into `u = 0`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum PoreFailure {
    /// The query fell outside the hull of a grid with `outside: "error"`: the surface is invalid ([`PORE_GRID_OUTSIDE`]).
    Outside,
    /// The grid could not be evaluated at the point (a spline that is not reliable there, a point outside the safe domain
    /// of the exact predicates): `InvalidModel` naming the grid, which the analysis propagates (E20h).
    Invalid(OgsError),
}

/// The pressure at a base: the total, and the part of it that is excess of `B̄` (`Slice::pore_excess`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct BasePressure {
    pub(crate) u: f64,
    pub(crate) excess: f64,
}

/// The single function of the pore pressure of a material (F10.6): the initial `u` of its source (F10.2) plus the
/// excess of `B̄` (F10.5), at the midpoint of the base. Every consumer is to call it.
///
/// Without v0.10 fields in the document, or for a material that has none of them, it is exactly what the slicer
/// computed in v0.9: `ru·σv`, or `γw·max(0, y_line − y)`, or `0`, with the same arithmetic, and `excess = 0`.
#[inline]
pub(crate) fn material_pressure(
    q: &BaseQuery,
    notes: &mut PoreNotes,
) -> Result<BasePressure, PoreFailure> {
    let pm = q.pm;
    let Some(mp) = pm.pore.as_ref().and_then(|p| p.of(q.material)) else {
        return Ok(BasePressure {
            u: legacy_pressure(q),
            excess: 0.0,
        });
    };
    let u0 = initial_pressure(q, mp, notes)?;
    if mp.bbar > 0.0 {
        let with_initial = BaseQuery {
            u_initial: u0,
            ..*q
        };
        let excess = excess_pressure(&with_initial, notes);
        // F10.5: nothing to add means the initial pressure itself, bit for bit (`u0 + 0.0` would turn a `-0.0` into `0.0`).
        if excess != 0.0 {
            return Ok(BasePressure {
                u: u0 + excess,
                excess,
            });
        }
    }
    Ok(BasePressure { u: u0, excess: 0.0 })
}

/// The pressure of the rule of v0.9 (F10.2.1): `ru·σv`, else the default line, else 0. Bit for bit what `slicer.rs`
/// computed inline.
#[inline]
fn legacy_pressure(q: &BaseQuery) -> f64 {
    let m = &q.pm.materials[q.material];
    if let Some(ru) = m.ru {
        ru * q.sigma_v
    } else if let Some(z) = q.piezo {
        q.pm.gamma_w * (z - q.edges.y_mid()).max(0.0)
    } else {
        0.0
    }
}

/// The initial `u` of a material with v0.10 fields: its line with `Hu`, `dry`, its grid, or the rule of v0.9 (F10.2,
/// F10.3, F10.4). `u = γw·Hu·max(0, y_line − y_m)` at the midpoint of the base, `Hu = cos²α` with `"auto"` (the secant of
/// the line between the edges of the slice; 1 outside its range); the line of the material is its own, or the default
/// one; a line shorter than the model is extended in horizontal. A grid gives `u = 0` over the default line and its own
/// interpolation under it ([`grid_pressure`]). **AG-W1a** (lines, `dry`, `Hu`) and **AG-W1b-g** (grids).
///
/// The notes of F10.2.3 and F10.2.6 (the extension of a line, ponded water over a base that takes its pressure from another
/// source) are not set here: the contact may still change the material of the base, so they are read on the final slices
/// ([`surface_notes`]). `notes` is for the counts of the grid (`pore_grid_extrapolated`, `pore_grid_outside`, W1b-g).
fn initial_pressure(
    q: &BaseQuery,
    mp: &MaterialPore,
    notes: &mut PoreNotes,
) -> Result<f64, PoreFailure> {
    let pm = q.pm;
    let line: &[Point] = match mp.source {
        PoreSource::Grid(k) => {
            let grid = pm
                .pore
                .as_ref()
                .and_then(|p| p.grids.get(k))
                .and_then(Option::as_ref)
                .expect("a grid source needs its grid, built by `PoreModel::from_model`");
            // F10.4: over the default line `u = 0`; under it the grid (the rule of Slide2 with a Water Table).
            let y_mid = q.edges.y_mid();
            if q.piezo.is_some_and(|z| z - y_mid <= 0.0) {
                return Ok(0.0);
            }
            return grid_pressure(pm.gamma_w, grid, q.edges.x_mid(), y_mid, notes);
        }
        PoreSource::Dry => return Ok(0.0),
        PoreSource::Default if mp.hu == HuSpec::Value(1.0) => return Ok(legacy_pressure(q)),
        PoreSource::Default => match pm.piezometric.as_deref() {
            Some(line) => line,
            // `hu` needs a line (the validator); without one the rule of v0.9 gives the pressure.
            None => return Ok(legacy_pressure(q)),
        },
        PoreSource::Line(k) => {
            let named = &pm
                .pore
                .as_ref()
                .expect("a line source needs the pore model")
                .lines[k];
            named.line.as_slice()
        }
    };
    let x_mid = q.edges.x_mid();
    let Some(z) = line_y(line, x_mid) else {
        return Ok(0.0);
    };
    let hu = match mp.hu {
        HuSpec::Value(v) => v,
        HuSpec::Auto => hu_auto(line, q.edges.x_left, q.edges.x_right),
    };
    Ok(pm.gamma_w * hu * (z - q.edges.y_mid()).max(0.0))
}

/// F10.2.3: whether a query at `x` is outside the range of `x` of `line`, where it reads the end of the line, extended in
/// horizontal.
#[inline]
fn is_extended(line: &[Point], x: f64) -> bool {
    line.first().is_some_and(|p| x < p[0]) || line.last().is_some_and(|p| x > p[0])
}

/// What the pore pressure tells in the report of a surface (F10.2.3, F10.8).
#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct SurfaceNotes {
    /// The `id` of every named line that was extended in horizontal when a base read it, in the order of the slices,
    /// without repeats.
    pub(crate) extended_lines: Vec<String>,
    /// Ponded water over the base of a soil slice whose final material takes its pressure from an own line, `dry` or a grid
    /// (F10.2.6).
    pub(crate) pond_vs_material_line: bool,
}

impl SurfaceNotes {
    /// The informative notes of the surface, in a fixed order (F10.8).
    pub(crate) fn codes(&self) -> Vec<String> {
        let mut codes = Vec::new();
        if self.pond_vs_material_line {
            codes.push(POND_VS_MATERIAL_LINE.to_string());
        }
        if !self.extended_lines.is_empty() {
            codes.push(PIEZOMETRIC_LINE_EXTENDED.to_string());
        }
        codes
    }
}

/// The failure of a grid as an `InvalidModel` that names it (E20h: it is never mistaken for `outside` nor turned into
/// zero). The grid already writes its message in Spanish and names itself.
fn grid_failure(error: OgsError) -> PoreFailure {
    PoreFailure::Invalid(error)
}

/// The pressure of a grid at `(x, y)` (F10.4): the declared quantity interpolated there, converted (`total_head`:
/// `γw·(H − y)`; `pressure_head`: `γw·hp`; `pore_pressure`: `p`) and clipped at 0 (no suction in v0.10), all of it by
/// [`PoreGridModel::pressure`]; here only what the document decides **outside the hull** (`outside`):
/// - `error`: the query is [`PoreFailure::Outside`], counted in [`PoreNotes::grid_outside`];
/// - `extrapolate` (`tps` only): the value of the spline, counted in [`PoreNotes::grid_extrapolated`], which makes the
///   note `pore_grid_extrapolated`.
///
/// A numerical failure of the grid is [`PoreFailure::Invalid`], never an `outside` and never a zero.
fn grid_pressure(
    gamma_w: f64,
    grid: &PoreGridModel,
    x: f64,
    y: f64,
    notes: &mut PoreNotes,
) -> Result<f64, PoreFailure> {
    let (u, inside) = grid.pressure(gamma_w, x, y).map_err(grid_failure)?;
    if inside {
        return Ok(u);
    }
    match grid.outside {
        PoreOutside::Error => {
            notes.grid_outside += 1;
            Err(PoreFailure::Outside)
        }
        PoreOutside::Extrapolate => {
            notes.grid_extrapolated += 1;
            Ok(u)
        }
    }
}

/// The notes of the pore pressure of a surface, read on its **final** slices, that is, once the contact has chosen the
/// material of each base (`water::apply_ponded`), for the soil slices:
/// - F10.2.3: a named line is extended when the midpoint of the base of a slice whose material takes its pressure from it lies
///   outside its range. The default line, which a document of v0.9 also extends, is not named (F10.11), and a named line
///   identical to it is the default one (`PoreSource::Default`);
/// - F10.2.6: ponded water over a slice (the default line above the ground by more than the tolerance of the model, as
///   `water.rs` reads it, the only line that makes water, A3) whose material takes its pressure from an own line, `dry` or a
///   grid. With `ru`, or on the default line, there is no note.
///
/// A model without v0.10 fields (`PreparedModel::pore` is `None`), and the stages of a rapid drawdown, have no note.
pub(crate) fn surface_notes(pm: &PreparedModel, slices: &[Slice]) -> SurfaceNotes {
    let mut notes = SurfaceNotes::default();
    let Some(pore) = pm.pore.as_ref() else {
        return notes;
    };
    let tol = pm.tol();
    for s in slices.iter().filter(|s| !crate::methods::is_inert(s)) {
        let Some(mp) = pore.of(s.material) else {
            continue;
        };
        let x_mid = 0.5 * (s.x_left + s.x_right);
        if let PoreSource::Line(k) = mp.source {
            let named = &pore.lines[k];
            if is_extended(&named.line, x_mid) && !notes.extended_lines.contains(&named.id) {
                notes.extended_lines.push(named.id.clone());
            }
        }
        if mp.source != PoreSource::Default
            && pm
                .piezometric_y(x_mid)
                .is_some_and(|z| z - s.y_top_mid > tol)
        {
            notes.pond_vs_material_line = true;
        }
    }
    notes
}

/// `Hu = cos²α` of the secant of `line` between `x_left` and `x_right` (F10.3): with `s` the slope of the secant,
/// `cos²α = 1/(1 + s²)`. Outside the range of the line the two ends read the same value, so `s = 0` and `Hu = 1`.
#[inline]
fn hu_auto(line: &[Point], x_left: f64, x_right: f64) -> f64 {
    let (Some(y_left), Some(y_right)) = (line_y(line, x_left), line_y(line, x_right)) else {
        return 1.0;
    };
    let slope = (y_right - y_left) / (x_right - x_left);
    1.0 / (1.0 + slope * slope)
}

/// `Hu = cos²α` of the stretch of `line` that holds `x` (F10.3 at a point, for the consumers that have no slice): the
/// slope of the stretch to the right of a vertex, and `1` outside the range of the line, where it is extended flat.
#[inline]
fn hu_at(line: &[Point], x: f64) -> f64 {
    let i = line.partition_point(|p| p[0] <= x);
    if i == 0 || i == line.len() {
        return 1.0;
    }
    let (a, b) = (line[i - 1], line[i]);
    let slope = (b[1] - a[1]) / (b[0] - a[0]);
    1.0 / (1.0 + slope * slope)
}

/// What a material takes as pore pressure on the vertical line at `x`, for the consumers that read the pressure at a
/// point and not at the base of a slice (the faces of E13k, the `σ′v` of the reinforcements): F10.6.
#[derive(Debug, Clone, Copy)]
pub(crate) enum PointWater<'a> {
    /// No pressure: `piezometric: "dry"`, or no line at all.
    None,
    /// `u = ru·σv` (a material with `ru`: the rule of v0.9).
    Ru(f64),
    /// The hydrostatic pressure of a line at elevation `z`: `u(y) = γw·hu·max(0, z − y)`.
    Line { z: f64, hu: f64 },
    /// The pressure of a grid on the vertical line, `u(y)` by [`GridWater::u_at`] (F10.4).
    Grid(GridWater<'a>),
}

/// A pressure grid read on the vertical line at `x` (F10.4, AG-W1b-g): the consumers that need `u(y)` at a point, which
/// is not constant in `y` like the hydrostatic pressure of a line, ask the grid for each `y`.
///
/// A point consumer has no notes and no error channel of its own, so a query that cannot be answered (outside the hull
/// with `outside: "error"`, or a numerical failure of the grid) gives `NaN`, **never 0**: the consumers keep the `NaN`
/// (a non-finite strength is reported, or the surface is discarded) instead of turning it into a pressure.
#[derive(Debug, Clone, Copy)]
pub(crate) struct GridWater<'a> {
    grid: &'a PoreGridModel,
    gamma_w: f64,
    x: f64,
    /// The default line at `x`: over it `u = 0` (F10.4, the rule of Slide2 with a Water Table).
    line: Option<f64>,
}

thread_local! {
    /// The first query of a grid at a point that had no answer since the last [`clear_point_failure`], on this thread. A point
    /// consumer (an `interface` anchor or nail, the pile) has no error channel: it gets a `NaN` (E20d, E20h) and the caller of
    /// the consumer reads the cause here, to give the surface the reason `pore_grid_outside` (F10.4) or the error of the grid.
    /// It keeps with the failure the id of the grid that gave it, for the consumers that name the grid (K-03).
    static POINT_FAILURE: std::cell::RefCell<Option<(PoreFailure, String)>> = const { std::cell::RefCell::new(None) };
}

fn note_point_failure(failure: PoreFailure, grid_id: &str) {
    POINT_FAILURE.with(|cell| {
        cell.borrow_mut()
            .get_or_insert_with(|| (failure, grid_id.to_string()));
    });
}

/// The text of a failure of a point query of the grid `grid_id`, for the messages of the consumers (the pile).
pub(crate) fn point_failure_text(failure: &PoreFailure, grid_id: &str) -> String {
    match failure {
        PoreFailure::Outside => format!(
            "{PORE_GRID_OUTSIDE}: el punto queda fuera de la envolvente de la grilla '{grid_id}' (outside = error)"
        ),
        PoreFailure::Invalid(OgsError::InvalidModel(message)) => message.clone(),
        PoreFailure::Invalid(other) => other.to_string(),
    }
}

/// Forgets the failures of point queries (call it before running a consumer whose failures [`take_point_failure`] will read).
pub(crate) fn clear_point_failure() {
    POINT_FAILURE.with(|cell| *cell.borrow_mut() = None);
}

/// The first failure of a point query since [`clear_point_failure`], taken.
pub(crate) fn take_point_failure() -> Option<PoreFailure> {
    take_point_failure_named().map(|(failure, _)| failure)
}

/// [`take_point_failure`] with the id of the grid that gave the failure.
pub(crate) fn take_point_failure_named() -> Option<(PoreFailure, String)> {
    POINT_FAILURE.with(|cell| cell.borrow_mut().take())
}

/// Panels of the Simpson rule of [`GridWater::integral`]. The interpolation of a grid is piecewise linear in `y` on
/// a vertical line (a TIN, and the total head of a line grid), so the rule is exact on each panel without a kink.
const GRID_INTEGRAL_PANELS: usize = 32;

impl GridWater<'_> {
    /// `u(y)` of the grid at `(x, y)`: `0` over the default line, the converted and clipped grid under it, and `NaN` when
    /// the grid gives no pressure there.
    pub(crate) fn u_at(&self, y: f64) -> f64 {
        if self.line.is_some_and(|z| z - y <= 0.0) {
            return 0.0;
        }
        match self.grid.pressure(self.gamma_w, self.x, y) {
            Ok((u, true)) => u,
            // An extrapolated spline is a pressure by declaration; a point consumer does not count it (it has no notes).
            Ok((u, false)) if self.grid.outside == PoreOutside::Extrapolate => u,
            // The `NaN` is the mechanism (never a zero); the cause is kept for the consumer that can say it (G-02).
            Ok((_, false)) => {
                note_point_failure(PoreFailure::Outside, &self.grid.id);
                f64::NAN
            }
            Err(error) => {
                note_point_failure(grid_failure(error), &self.grid.id);
                f64::NAN
            }
        }
    }

    /// `∫ u(y) dy` over `[lo, hi]`: the water force of a vertical face piece. Only the part under the default line counts
    /// (over it `u = 0`); the rule is Simpson over [`GRID_INTEGRAL_PANELS`] panels. `NaN` if a point gives no pressure.
    pub(crate) fn integral(&self, lo: f64, hi: f64) -> f64 {
        let hi = self.line.map_or(hi, |z| hi.min(z));
        if hi <= lo {
            return 0.0;
        }
        let h = (hi - lo) / GRID_INTEGRAL_PANELS as f64;
        let mut sum = 0.0;
        for i in 0..GRID_INTEGRAL_PANELS {
            let a = lo + i as f64 * h;
            let (ua, um, ub) = (self.u_at(a), self.u_at(a + 0.5 * h), self.u_at(a + h));
            sum += h / 6.0 * (ua + 4.0 * um + ub);
        }
        sum
    }

    /// The force of the excess of `B̄` on a piece `[lo, hi]` of a face over this grid, `∫ B̄·Δσv(y)·[u(y) > 0] dy` (F10.5, E20a
    /// §2): the same quantity as [`face_piece_force`] for a line, where the part of the piece with an initial pressure is not
    /// a stretch below a level but whatever the grid says. `base` is the `Δσv` at the top of the piece and `fill_gamma` the
    /// unit weight of the piece when its own weight makes excess (`Δσv` grows `γ` per unit of depth from `hi`).
    ///
    /// The piece is cut in [`GRID_INTEGRAL_PANELS`] panels of two halves; on a half whose ends are on the same side of zero the
    /// whole half counts or none does, and on a half that crosses zero the crossing is found by bisection, so the stretch with
    /// pressure is exact when `u` is piecewise linear with at most one crossing per half. `Δσv` is linear in `y`, so each part
    /// is integrated exactly. `NaN` if the grid gives no pressure at a point (never a silent zero).
    pub(crate) fn excess_force(
        &self,
        bbar: f64,
        base: f64,
        fill_gamma: Option<f64>,
        lo: f64,
        hi: f64,
    ) -> f64 {
        if hi <= lo || bbar <= 0.0 {
            return 0.0;
        }
        let load = |y: f64| bbar * (base + fill_gamma.map_or(0.0, |g| g * (hi - y)));
        // The integral of `Δσv` over `[a, b]` (linear: the trapezoid is exact).
        let part = |a: f64, b: f64| 0.5 * (b - a) * (load(a) + load(b));
        let halves = 2 * GRID_INTEGRAL_PANELS;
        let step = (hi - lo) / halves as f64;
        let mut sum = 0.0;
        let mut u_a = self.u_at(lo);
        for i in 0..halves {
            let (a, b) = (lo + i as f64 * step, lo + (i + 1) as f64 * step);
            let u_b = self.u_at(b);
            if u_a.is_nan() || u_b.is_nan() {
                return f64::NAN;
            }
            sum += match (u_a > 0.0, u_b > 0.0) {
                (true, true) => part(a, b),
                (false, false) => 0.0,
                (positive_a, _) => {
                    // One crossing: the bisection keeps the end with pressure on the side that has it.
                    let (mut with, mut without) = if positive_a { (a, b) } else { (b, a) };
                    for _ in 0..60 {
                        let m = 0.5 * (with + without);
                        if self.u_at(m) > 0.0 {
                            with = m;
                        } else {
                            without = m;
                        }
                    }
                    let cut = 0.5 * (with + without);
                    if positive_a {
                        part(a, cut)
                    } else {
                        part(cut, b)
                    }
                }
            };
            u_a = u_b;
        }
        sum
    }
}

/// The source of pressure of `material` on the vertical line at `x`, with its line read at `x` and its `Hu` read on the
/// stretch of the line that holds `x_side` (the abscissa just inside the slice: on a vertex of the line the stretch of the
/// slice is the one that counts). Without v0.10 fields it is the rule of v0.9: `ru`, else the default line, else nothing.
/// A grid is [`PointWater::Grid`] (F10.4).
pub(crate) fn point_water(
    pm: &PreparedModel,
    material: usize,
    x: f64,
    x_side: f64,
) -> PointWater<'_> {
    let legacy = || match pm.materials[material].ru {
        Some(ru) => PointWater::Ru(ru),
        None => match pm.piezometric_y(x) {
            Some(z) => PointWater::Line { z, hu: 1.0 },
            None => PointWater::None,
        },
    };
    let Some(pore) = pm.pore.as_ref() else {
        return legacy();
    };
    let Some(mp) = pore.of(material) else {
        return legacy();
    };
    let line_and_hu = |line: &[Point]| match line_y(line, x) {
        Some(z) => PointWater::Line {
            z,
            hu: match mp.hu {
                HuSpec::Value(v) => v,
                HuSpec::Auto => hu_at(line, x_side),
            },
        },
        None => PointWater::None,
    };
    match mp.source {
        PoreSource::Dry => PointWater::None,
        PoreSource::Grid(k) => match pore.grids.get(k).and_then(Option::as_ref) {
            Some(grid) => PointWater::Grid(GridWater {
                grid,
                gamma_w: pm.gamma_w,
                x,
                line: pm.piezometric_y(x),
            }),
            // `PoreModel::from_model` builds the grid of every material that uses it; without it there is no pressure to
            // read, which is not zero either.
            None => unreachable!("a grid source needs its grid, built by `PoreModel::from_model`"),
        },
        PoreSource::Line(k) => line_and_hu(&pore.lines[k].line),
        PoreSource::Default if mp.hu == HuSpec::Value(1.0) => legacy(),
        PoreSource::Default => match pm.piezometric.as_deref() {
            Some(line) => line_and_hu(line),
            None => legacy(),
        },
    }
}

/// The level under which a piece of the column of `material` weighs `γsat` (F10.2.5, rule «tramo»): the line of **its own
/// material** (a named line at `x`), the default one when it has none (`default_level`: `PreparedModel::
/// weight_piezometric_y`, so the line of the weight of a drawdown stays where it is), and none for `dry` (the piece weighs
/// `γ`). A material with a grid or with `ru` keeps the default line. Without a material that needs it
/// (`PoreModel::gsat_by_piece`) it is `default_level`, so the rule of v0.9 is the same code, bit for bit.
#[inline]
pub(crate) fn piece_level(
    pm: &PreparedModel,
    material: usize,
    x: f64,
    default_level: Option<f64>,
) -> Option<f64> {
    let Some(pore) = pm.pore.as_ref().filter(|p| p.gsat_by_piece) else {
        return default_level;
    };
    match pore.of(material).map(|mp| mp.source) {
        Some(PoreSource::Line(k)) => line_y(&pore.lines[k].line, x),
        Some(PoreSource::Dry) => None,
        _ => default_level,
    }
}

/// The weight per unit of width (`Σ γ h`, a stress) of the pieces of the column that belong to a material with `bbar_fill`,
/// between `y_lo` and `y_hi` (F10.5):
/// the same pieces and the same `γ`/`γsat` as [`column_stress`] (each piece weighs `γsat` under the line of its own
/// material, [`piece_level`]), restricted to the materials whose weight makes excess. `x` is where the column stands.
fn fill_weight(
    pm: &PreparedModel,
    pore: &PoreModel,
    column: &[(f64, f64, usize)],
    y_lo: f64,
    y_hi: f64,
    x: f64,
) -> f64 {
    let level = pm.weight_piezometric_y(x);
    let mut weight = 0.0;
    for &(lo, hi, mat) in column {
        if !pore.of(mat).is_some_and(|mp| mp.bbar_fill) {
            continue;
        }
        let lo_c = lo.max(y_lo);
        let hi_c = hi.min(y_hi);
        if hi_c <= lo_c {
            continue;
        }
        let m = &pm.materials[mat];
        weight += match (m.unit_weight_sat, piece_level(pm, mat, x, level)) {
            (Some(gs), Some(z)) => {
                let below = (hi_c.min(z) - lo_c).max(0.0);
                let above = (hi_c - lo_c) - below;
                gs * below + m.unit_weight * above
            }
            _ => m.unit_weight * (hi_c - lo_c),
        };
    }
    weight
}

/// The excess of pore pressure of `B̄` (F10.5): `Δu = B̄(material of the base)·Δσv`, with `Δσv` the weight of the pieces of
/// the column of the materials with `bbar_fill` (the same `γ`/`γsat` as the weight of the slice: `width·Σγh`) divided by
/// the width, which is `Σγh` of [`fill_weight`], plus the `q` of the marked `udl` that act on the slice (`q` times the
/// overlap of the `udl` with the slice, over the width: the vertical load). It reads the initial `u` of the query for the rule of zone (E20a §2): **no excess where it
/// is ≤ 0**, for the weight of the fill and for the loads alike. No earthquake, no ponded water, no line loads. A material
/// without `B̄`, a base without initial pressure or a slice without a source of excess give exactly `0`.
fn excess_pressure(q: &BaseQuery, _notes: &mut PoreNotes) -> f64 {
    let Some(pore) = q.pm.pore.as_ref() else {
        return 0.0;
    };
    let Some(mp) = pore.of(q.material) else {
        return 0.0;
    };
    // The zone rule reads the initial `u` of the base of the material (a line with its `Hu`, a grid or `ru`).
    if mp.bbar <= 0.0 || q.u_initial <= 0.0 {
        return 0.0;
    }
    let width = q.edges.width();
    let mut load = 0.0;
    for (udl, marked) in q.udls.iter().zip(&pore.excess_udls) {
        if !*marked {
            continue;
        }
        let overlap = q.edges.x_right.min(udl.x2) - q.edges.x_left.max(udl.x1);
        if overlap > 0.0 {
            load += udl.q * overlap;
        }
    }
    let fill = fill_weight(
        q.pm,
        pore,
        q.column,
        q.edges.y_mid(),
        q.edges.y_top_mid,
        q.edges.x_mid(),
    );
    if fill == 0.0 && load == 0.0 {
        return 0.0;
    }
    mp.bbar * (fill + load / width)
}

/// The excess of pore pressure of `B̄` at a point `(x, y)` of the material `material` (F10.5, F10.6), for the consumers
/// that read the pressure at a point and not at the base of a slice (the `σ′v` of anchors, nails and the pile): the same
/// rule as [`excess_pressure`] with `Δσv` the weight of the fill above `y` up to `top` plus the `q` of the marked `udl`
/// whose span holds `x`. `u_initial` is the pressure of the source at the point (the zone rule: nothing where it is ≤ 0).
/// `0` when the document has no active excess, or the material has no `B̄`.
pub(crate) fn point_excess(
    pm: &PreparedModel,
    material: usize,
    x: f64,
    y: f64,
    u_initial: f64,
    column: &[(f64, f64, usize)],
    top: f64,
) -> f64 {
    let Some(pore) = pm.pore.as_ref().filter(|p| p.excess_active) else {
        return 0.0;
    };
    let Some(mp) = pore.of(material) else {
        return 0.0;
    };
    if mp.bbar <= 0.0 || u_initial <= 0.0 {
        return 0.0;
    }
    let load: f64 = pore
        .marked_udls
        .iter()
        .filter(|u| u.x1 <= x && x <= u.x2)
        .map(|u| u.q)
        .sum();
    mp.bbar * (fill_weight(pm, pore, column, y, top, x) + load)
}

/// What the interslice face of E13k needs of the excess of `B̄` (F10.6), at the abscissa `x` just inside the face: the
/// `q` of the marked `udl` that hold `x`. `None` when the document has no active excess (the face is then the one of
/// today, bit for bit).
pub(crate) fn face_load(pm: &PreparedModel, x: f64) -> Option<f64> {
    let pore = pm.pore.as_ref().filter(|p| p.excess_active)?;
    Some(
        pore.marked_udls
            .iter()
            .filter(|u| u.x1 <= x && x <= u.x2)
            .map(|u| u.q)
            .sum(),
    )
}

/// `B̄` of `material` (`0` without the field, or with no active excess) and whether its weight makes excess.
#[inline]
pub(crate) fn bbar_of(pm: &PreparedModel, material: usize) -> (f64, bool) {
    pm.pore
        .as_ref()
        .and_then(|p| p.of(material))
        .map_or((0.0, false), |mp| (mp.bbar, mp.bbar_fill))
}

/// The force of the excess of `B̄` on a piece of a face, `∫ Δu dy` (the integral of `B̄·Δσv(y)` over the part of the piece
/// where the initial pressure is positive, `[p_lo, zone_hi]`): `base` is the `Δσv` at the top of the piece (the load and
/// the weight of the fill above it) and `fill_gamma` the unit weight of the piece when its own weight makes excess (then
/// `Δσv` grows `γ` per unit of depth inside the piece, from `p_hi`).
pub(crate) fn face_piece_force(
    bbar: f64,
    base: f64,
    fill_gamma: Option<f64>,
    p_lo: f64,
    p_hi: f64,
    zone_hi: f64,
) -> f64 {
    let hi = p_hi.min(zone_hi);
    if hi <= p_lo || bbar <= 0.0 {
        return 0.0;
    }
    let own = fill_gamma.map_or(0.0, |g| {
        0.5 * g * ((p_hi - p_lo).powi(2) - (p_hi - hi).powi(2))
    });
    bbar * (base * (hi - p_lo) + own)
}

/// `Σ γ_k h_k` of the column between the base and the ground of a slice (the `σv` of `ru`, and the weight of the slice
/// divided by its width), with the rule of the pieces of F10.2.5: each piece of a material with `unit_weight_sat`
/// weighs `γsat` under the line **of its own material** (the default one if it has none; `dry`: `γ`; a grid: the default
/// line, and without it `γ`) and `γ` over it. `piezo` is the level under which `γsat` applies: the slicer passes
/// `PreparedModel::weight_piezometric_y`, the line of the weight (E20g §1), not the line of the stage. Without v0.10
/// fields it is `slicer::column_stress` with the default line, the same arithmetic. **AG-W1a.**
#[inline]
pub(crate) fn column_stress(
    pm: &PreparedModel,
    edges: SliceEdges,
    column: &[(f64, f64, usize)],
    piezo: Option<f64>,
) -> f64 {
    if pm.pore.as_ref().is_some_and(|p| p.gsat_by_piece) {
        let x = edges.x_mid();
        let (y_base, y_top) = (edges.y_mid(), edges.y_top_mid);
        let mut col = 0.0;
        for &(lo, hi, mat) in column {
            let lo_c = lo.max(y_base);
            let hi_c = hi.min(y_top);
            if hi_c <= lo_c {
                continue;
            }
            let m = &pm.materials[mat];
            col += match (m.unit_weight_sat, piece_level(pm, mat, x, piezo)) {
                (Some(gs), Some(z)) => {
                    let below = (hi_c.min(z) - lo_c).max(0.0);
                    let above = (hi_c - lo_c) - below;
                    gs * below + m.unit_weight * above
                }
                _ => m.unit_weight * (hi_c - lo_c),
            };
        }
        return col;
    }
    crate::slicer::column_stress(pm, column, edges.y_mid(), edges.y_top_mid, piezo)
}

/// The shift of the line `piezometric` of a probabilistic variable (F10.9): moves the named line and not the default
/// one, in `y`, so that the pressure (`u`) and the column of `γsat` of the materials that name it follow. A name that is
/// not a line of the model (the validator rejects it) moves nothing.
pub(crate) fn shift_named_line(pm: &mut PreparedModel, line_id: &str, dy: f64) {
    let Some(pore) = pm.pore.as_mut() else {
        return;
    };
    if let Some(named) = pore.lines.iter_mut().find(|l| l.id == line_id) {
        for point in named.line.iter_mut() {
            point[1] += dy;
        }
    }
}

#[cfg(test)]
mod bbar_tests;

#[cfg(test)]
mod tests {
    //! The single function of `u` (F10.6) and the hooks of AG-W1a, on a prepared model without a slicer: each test
    //! builds the query of one base by hand and compares with the definition of F10.2 and F10.3.

    use super::*;
    use crate::geometry::PreparedModel;
    use serde_json::{Value, json};

    const GW: f64 = 10.0;

    /// A 40 × 20 box of three materials in horizontal layers (`a` over `b` over `c`), `γw = 10`.
    fn doc(edit: impl FnOnce(&mut Value)) -> Value {
        let mut doc = json!({
            "format": "opengeoslide", "version": "0.10", "units": "SI",
            "materials": [
                {"id": "a", "name": "A", "model": "mohr_coulomb", "unit_weight": 18.0, "unit_weight_sat": 20.0,
                 "cohesion": 5.0, "friction_angle": 30.0},
                {"id": "b", "name": "B", "model": "mohr_coulomb", "unit_weight": 20.0, "unit_weight_sat": 22.0,
                 "cohesion": 5.0, "friction_angle": 30.0},
                {"id": "c", "name": "C", "model": "mohr_coulomb", "unit_weight": 22.0, "cohesion": 5.0,
                 "friction_angle": 30.0}
            ],
            "regions": [
                {"material": "a", "polygon": [[0,14],[40,14],[40,20],[0,20]]},
                {"material": "b", "polygon": [[0,7],[40,7],[40,14],[0,14]]},
                {"material": "c", "polygon": [[0,0],[40,0],[40,7],[0,7]]}
            ],
            "water": {"unit_weight": GW, "piezometric_line": [[0, 10.0], [40, 10.0]],
                      "piezometrics": [{"id": "own", "line": [[0, 4.0], [10, 4.0], [20, 14.0], [30, 14.0]]}]},
            "slope": {"direction": "right_to_left"},
            "analysis": {"methods": ["bishop"], "slices": 10,
                         "surface": {"type": "circle", "xc": 20.0, "yc": 30.0, "r": 28.0}}
        });
        edit(&mut doc);
        doc
    }

    fn prepared(doc: &Value) -> PreparedModel {
        let model: Model = serde_json::from_value(doc.clone()).unwrap();
        validate(&model).unwrap();
        PreparedModel::new(&model).unwrap()
    }

    /// The pressure at the base of the slice `[xl, xr]` whose midpoint of the base is at `y`, for `material`.
    fn pressure(pm: &PreparedModel, material: usize, xl: f64, xr: f64, y: f64) -> (f64, PoreNotes) {
        let column = [(0.0, 20.0, material)];
        let edges = SliceEdges {
            x_left: xl,
            x_right: xr,
            y_base_left: y,
            y_base_right: y,
            y_top_mid: 20.0,
        };
        let sigma_v = 100.0;
        let mut notes = PoreNotes::default();
        let q = BaseQuery {
            pm,
            edges,
            material,
            column: &column,
            udls: &[],
            piezo: pm.piezometric_y(0.5 * (xl + xr)),
            sigma_v,
            u_initial: 0.0,
        };
        let base = material_pressure(&q, &mut notes).unwrap();
        assert_eq!(base.excess, 0.0);
        (base.u, notes)
    }

    fn close(a: f64, b: f64) {
        assert!(
            (a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1.0),
            "{a} against {b}"
        );
    }

    #[test]
    fn the_four_sources_of_f10_2_1() {
        let pm = prepared(&doc(|d| {
            d["materials"][1]["piezometric"] = json!("own");
            d["materials"][2]["piezometric"] = json!("dry");
            d["materials"][0]["ru"] = json!(0.3);
        }));
        // `ru`: `ru·σv`, whatever the lines are.
        close(pressure(&pm, 0, 10.0, 12.0, 5.0).0, 0.3 * 100.0);
        // An own line: `γw·max(0, y_line(x_m) − y_m)` with the line of the material (`own` at x = 11: 4 + 0.1·1·10 = 5).
        close(pressure(&pm, 1, 10.0, 12.0, 3.0).0, GW * (5.0 - 3.0));
        // Over its line: 0.
        close(pressure(&pm, 1, 10.0, 12.0, 6.0).0, 0.0);
        // `dry`: 0.
        close(pressure(&pm, 2, 10.0, 12.0, 1.0).0, 0.0);
        // The default line for a material with no field: tested with another document, where the material has none.
        let pm = prepared(&doc(|d| {
            d["materials"][1]["piezometric"] = json!("own");
        }));
        close(pressure(&pm, 0, 10.0, 12.0, 6.0).0, GW * (10.0 - 6.0));
        close(pressure(&pm, 2, 10.0, 12.0, 6.0).0, GW * (10.0 - 6.0));
    }

    #[test]
    fn a_constant_hu_scales_the_pressure_of_any_line() {
        let pm = prepared(&doc(|d| {
            d["materials"][0]["hu"] = json!(0.5);
            d["materials"][1]["piezometric"] = json!("own");
            d["materials"][1]["hu"] = json!(0.25);
        }));
        close(pressure(&pm, 0, 10.0, 12.0, 6.0).0, 0.5 * GW * (10.0 - 6.0));
        close(pressure(&pm, 1, 10.0, 12.0, 3.0).0, 0.25 * GW * (5.0 - 3.0));
    }

    #[test]
    fn hu_auto_is_cos_squared_of_the_secant_inside_the_range_and_one_outside() {
        let pm = prepared(&doc(|d| {
            d["materials"][1]["piezometric"] = json!("own");
            d["materials"][1]["hu"] = json!("auto");
        }));
        // On the sloped stretch of `own` (10, 4) → (20, 14): slope 1, cos² = 1/2.
        close(pressure(&pm, 1, 12.0, 14.0, 3.0).0, 0.5 * GW * (7.0 - 3.0));
        // On its flat stretch (0 → 10) the factor is 1.
        close(pressure(&pm, 1, 2.0, 4.0, 1.0).0, GW * (4.0 - 1.0));
        // Beyond the end of the line (x = 30) the line is extended in horizontal: α = 0.
        close(pressure(&pm, 1, 33.0, 35.0, 6.0).0, GW * (14.0 - 6.0));
    }

    #[test]
    fn hu_auto_on_the_default_line_reads_the_slope_of_that_line() {
        let pm = prepared(&doc(|d| {
            d["water"]["piezometric_line"] = json!([[0, 4.0], [40, 24.0]]);
            d["materials"][0]["hu"] = json!("auto");
        }));
        // slope 0.5: cos² = 1/(1 + 0.25) = 0.8; the line at x = 11 is 9.5.
        close(pressure(&pm, 0, 10.0, 12.0, 6.0).0, 0.8 * GW * (9.5 - 6.0));
    }

    #[test]
    fn a_line_shorter_than_the_model_is_extended_and_the_note_names_it() {
        let pm = prepared(&doc(|d| {
            d["materials"][1]["piezometric"] = json!("own");
        }));
        // `own` ends at x = 30: the base at x = 36 sees the last value, 14.
        close(pressure(&pm, 1, 35.0, 37.0, 8.0).0, GW * (14.0 - 8.0));
        let slice = |xl: f64, xr: f64| Slice {
            x_left: xl,
            x_right: xr,
            y_base_left: 8.0,
            y_base_right: 8.0,
            y_top_mid: 20.0,
            weight: 1.0,
            material: 1,
            ..crate::slicer::ZERO_SLICE
        };
        let notes = surface_notes(&pm, &[slice(35.0, 37.0)]);
        assert_eq!(notes.extended_lines, vec!["own".to_string()]);
        assert_eq!(notes.codes(), vec![PIEZOMETRIC_LINE_EXTENDED.to_string()]);
        // Inside its range, no note; the same on the other side (x < 0 is outside the model, `own` starts at 0).
        assert!(
            surface_notes(&pm, &[slice(5.0, 7.0)])
                .extended_lines
                .is_empty()
        );
        // The default line, extended or not, is never named.
        let pm = prepared(&doc(|d| {
            d["water"]["piezometric_line"] = json!([[10, 10.0], [20, 10.0]]);
            d["materials"][1]["piezometric"] = json!("own");
        }));
        let on_default = Slice {
            material: 0,
            ..slice(35.0, 37.0)
        };
        assert!(surface_notes(&pm, &[on_default]).extended_lines.is_empty());
    }

    #[test]
    fn the_vertices_of_the_named_lines_are_nodes() {
        let pm = prepared(&doc(|d| {
            d["materials"][1]["piezometric"] = json!("own");
        }));
        let mut xs = pm.pore.as_ref().unwrap().line_vertices();
        xs.sort_by(f64::total_cmp);
        assert_eq!(xs, vec![0.0, 10.0, 20.0, 30.0]);
    }

    #[test]
    fn shift_named_line_moves_that_line_and_not_the_default_one() {
        let mut pm = prepared(&doc(|d| {
            d["materials"][1]["piezometric"] = json!("own");
        }));
        let before = pressure(&pm, 1, 10.0, 12.0, 3.0).0;
        shift_named_line(&mut pm, "own", 1.5);
        close(pressure(&pm, 1, 10.0, 12.0, 3.0).0, before + GW * 1.5);
        assert_eq!(
            pm.piezometric.as_ref().unwrap()[0][1],
            10.0,
            "the default line stays"
        );
        close(pressure(&pm, 0, 10.0, 12.0, 6.0).0, GW * (10.0 - 6.0));
    }

    /// F10.2.5: the level under which a piece weighs `γsat` is the line of its own material; `dry` has none; a grid and `ru`
    /// keep the default line (the weight line of the stage when there is one); with no material that needs it, it is the
    /// default level.
    #[test]
    fn the_level_of_gsat_of_a_piece_follows_the_line_of_its_material() {
        let pm = prepared(&doc(|d| {
            d["water"]["pore_grids"] = json!([{"id": "g", "quantity": "total_head", "interpolation": "tin",
                "points": [[0, 0, 9.0], [40, 0, 9.0], [0, 20, 9.0], [40, 20, 9.0]]}]);
            d["materials"][0]["piezometric"] = json!("own");
            d["materials"][1]["piezometric"] = json!("dry");
            d["materials"][2]["pore_grid"] = json!("g");
        }));
        // `own` at x = 15 is 9 (4 + 10·0.5·... the stretch (10, 4) → (20, 14)).
        assert_eq!(piece_level(&pm, 0, 15.0, Some(10.0)), Some(9.0));
        assert_eq!(piece_level(&pm, 1, 15.0, Some(10.0)), None);
        assert_eq!(piece_level(&pm, 2, 15.0, Some(10.0)), Some(10.0));
        assert_eq!(piece_level(&pm, 2, 15.0, None), None);
        // A material with `ru` keeps the default line.
        let pm = prepared(&doc(|d| {
            d["materials"][0]["piezometric"] = json!("own");
            d["materials"][1]["ru"] = json!(0.2);
        }));
        assert_eq!(piece_level(&pm, 1, 15.0, Some(10.0)), Some(10.0));
        // With only the default line there is no rule of pieces: the default level, whatever the material.
        let pm = prepared(&doc(|_| {}));
        assert_eq!(piece_level(&pm, 0, 15.0, Some(10.0)), Some(10.0));
    }
}
