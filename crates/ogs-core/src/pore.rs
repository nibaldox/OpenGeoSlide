//! Pore pressure of AG-1 (briefs/10_CONTRATOS_AG.md F10.2 to F10.6; sub-phase AG-1, format v0.10).
//!
//! What lives here:
//! - [`validate`]: the rules of the document for the fields of v0.10 (F10.2 to F10.5), called by
//!   `loads::validate_document` after the gate of version;
//! - [`PoreModel`]: the prepared form of those fields (`PreparedModel::pore`). It is `None` unless some field changes
//!   the physics: a document without v0.10 fields, or whose fields are all neutral (`hu: 1`, `bbar: 0`, a `bbar_fill`
//!   with no `B̄ > 0`, `excess_pore_pressure: false`, a `piezometric` whose line is the default one), takes the code of
//!   v0.9 bit for bit (F10.1);
//! - the hooks of wave 1 (**AG-W1a**, **AG-W1b**, **AG-W1c**): [`PoreNotes`], [`BaseQuery`], [`material_pressure`],
//!   [`initial_pressure`], [`excess_pressure`], [`column_stress`] and the guards of the consumers that still keep their
//!   own rule. They compute nothing new yet: each is a `todo!("AG-W1x")` that only a document with a v0.10 field can
//!   reach. [`material_pressure`] is the single function of `u` per material (F10.6): without v0.10 fields it is, in
//!   the same arithmetic, what the slicer computed in v0.9.
//!
//! The signature of each hook carries everything that the physics of the prototype reads (`X56_lib.py`,
//! `proto_slices`): the prepared model (lines, `γw`, the grids), the slice with its edges, the material of the base, the
//! pieces of the column by material (the weight with `γsat` under the line of each piece, the weight of the fill of
//! `B̄`), the `udl` loads (the vertical load of `B̄`), the initial `u` (the zone rule of `B̄` reads it) and a channel
//! back for the notes and counts ([`PoreNotes`]).

use crate::OgsError;
use crate::geometry::PreparedModel;
use crate::loads::Udl;
use crate::model::{HuSpec, Load, Model, PIEZOMETRIC_DRY, Point, PoreGridSpec};
use crate::pore_grid::PoreGridModel;

/// Informative note (F10.2.6): ponded water over a slice whose base material takes its pressure from something other
/// than the default line or `ru` (an own line, `dry` or a grid). In Slide2 a lined pond is legitimate.
pub const POND_VS_MATERIAL_LINE: &str = "pond_vs_material_line";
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
/// physics. It is `Clone` (the probabilistic analysis clones the prepared model for each sample). Some fields are read
/// only by the waves of the physics (W1a, W1b, W1c), which are still stubs.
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
        // A line that is not the default one adds nodes to the slicing (F10.2.4): the document is not neutral.
        let named_active = lines
            .iter()
            .any(|l| Some(l.line.as_slice()) != default_line);
        let any_bbar = model.materials.iter().any(|m| m.bbar() > 0.0);
        let marked_udls: Vec<bool> = model
            .loads
            .iter()
            .filter_map(|l| match l {
                Load::Udl(u) => Some(u.excess_pore_pressure()),
                Load::Line(_) => None,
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
                    Some(k) if Some(lines[k].line.as_slice()) == default_line => {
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
            excess_active,
            gsat_by_piece,
        }))
    }

    /// The abscissae of the vertices of the named lines, which are edges of a slice like those of the default line
    /// (F10.2.4: every vertex of every line, so that each line is straight inside each slice). Empty without named
    /// lines. **AG-W1a.**
    pub(crate) fn line_vertices(&self) -> Vec<f64> {
        if self.lines.is_empty() {
            return Vec::new();
        }
        todo!("AG-W1a")
    }

    /// The v0.10 fields of the material `material`, or `None` when it takes the code of v0.9.
    #[inline]
    pub(crate) fn of(&self, material: usize) -> Option<&MaterialPore> {
        self.materials.get(material).and_then(Option::as_ref)
    }

    /// Whether some field changes the initial pressure (an own line, `dry`, a grid or an `hu` other than 1), as opposed
    /// to only the excess of `B̄`. It tells the wave that owns a consumer that is still to be moved.
    pub(crate) fn changes_initial_pressure(&self) -> bool {
        !self.lines.is_empty()
            || self
                .materials
                .iter()
                .flatten()
                .any(|mp| mp.source != PoreSource::Default || mp.hu != HuSpec::Value(1.0))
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
    /// Names of the lines that were extended in horizontal to the edges of the model, `piezometric_line` or the `id`
    /// (F10.2.3): the note of the extension names the line.
    pub(crate) extended_lines: Vec<String>,
    /// Ponded water over a slice whose base takes its pressure from an own line, `dry` or a grid (F10.2.6).
    pub(crate) pond_vs_material_line: bool,
    /// Queries of a `tps` grid with `outside: "extrapolate"` outside the hull (F10.4).
    pub(crate) grid_extrapolated: usize,
    /// Queries of a grid with `outside: "error"` outside the hull: the surface is invalid (F10.4).
    pub(crate) grid_outside: usize,
}

impl PoreNotes {
    /// The informative notes of the surface, in a fixed order (F10.8).
    pub(crate) fn codes(&self) -> Vec<String> {
        let mut codes = Vec::new();
        if self.pond_vs_material_line {
            codes.push(POND_VS_MATERIAL_LINE.to_string());
        }
        if self.grid_extrapolated > 0 {
            codes.push(PORE_GRID_EXTRAPOLATED.to_string());
        }
        codes
    }
}

/// The query of the pressure at the base of one slice: everything that the physics reads (F10.6). The column, the loads
/// and the initial `u` are read by the hooks of wave 1, which are still stubs.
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

/// A grid query that fell outside the hull with `outside: "error"` (F10.4): the surface is invalid
/// ([`PORE_GRID_OUTSIDE`]).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct PoreGridOutside;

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
) -> Result<BasePressure, PoreGridOutside> {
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
        return Ok(BasePressure {
            u: u0 + excess,
            excess,
        });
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
/// one; a line shorter than the model is extended in horizontal and the note names it. A grid gives `u = 0` over the
/// default line and its own interpolation under it. **AG-W1a** (lines, `dry`, `Hu`) and **AG-W1c** (grids).
fn initial_pressure(
    q: &BaseQuery,
    mp: &MaterialPore,
    notes: &mut PoreNotes,
) -> Result<f64, PoreGridOutside> {
    let _ = notes;
    match mp.source {
        PoreSource::Grid(_) => {
            // The grid is built (and its stub reached) in `PoreModel::from_model`; the query itself is W1c too.
            todo!("AG-W1c")
        }
        PoreSource::Line(_) | PoreSource::Dry => todo!("AG-W1a"),
        PoreSource::Default if mp.hu != HuSpec::Value(1.0) => todo!("AG-W1a"),
        PoreSource::Default => Ok(legacy_pressure(q)),
    }
}

/// The excess of pore pressure of `B̄` (F10.5): `Δu = B̄(material of the base)·Δσv`, with `Δσv` the weight of the pieces of
/// the column of the materials with `bbar_fill` (the same `γ`/`γsat` as the weight of the slice) divided by the width,
/// plus the `q` of the marked `udl` that act on the slice. It reads the initial `u` of the query for the rule of zone
/// (no excess where it is ≤ 0, for the user to confirm in E20a). No earthquake, no ponded water, no line loads.
/// **AG-W1b.**
fn excess_pressure(q: &BaseQuery, notes: &mut PoreNotes) -> f64 {
    let _ = (q, notes);
    todo!("AG-W1b")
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
        todo!("AG-W1a")
    }
    crate::slicer::column_stress(pm, column, edges.y_mid(), edges.y_top_mid, piezo)
}

/// The consumers of the pore pressure that still keep their own rule of v0.9 (the pressure at the contact of two
/// materials, the face of the interslice strength, the centroid of the weight, the vertical stress of the reinforcements
/// and of the ranking of the global search). With a v0.10 field that changes the pressure they would read the wrong `u`
/// without a sound, so they stop here until the wave that owns them calls [`material_pressure`] instead (F10.6).
/// Without v0.10 fields it does nothing. **AG-W1a** (the pressure from lines, `Hu`, `γsat`) or **AG-W1b** (only `B̄`).
#[inline]
pub(crate) fn guard_consumer(pm: &PreparedModel, consumer: &'static str) {
    let Some(pore) = pm.pore.as_ref() else {
        return;
    };
    let _ = consumer;
    if pore.changes_initial_pressure() {
        todo!("AG-W1a")
    }
    todo!("AG-W1b")
}

/// The shift of the line `piezometric` of a probabilistic variable (F10.9): moves the named line and not the default
/// one. **AG-W1a.**
pub(crate) fn shift_named_line(pm: &mut PreparedModel, line_id: &str, dy: f64) {
    let _ = (pm, line_id, dy);
    todo!("AG-W1a")
}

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
        let (u, notes) = pressure(&pm, 1, 35.0, 37.0, 8.0);
        close(u, GW * (14.0 - 8.0));
        assert_eq!(notes.extended_lines, vec!["own".to_string()]);
        // Inside its range, no note.
        let (_, notes) = pressure(&pm, 1, 5.0, 7.0, 1.0);
        assert!(notes.extended_lines.is_empty());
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
}
