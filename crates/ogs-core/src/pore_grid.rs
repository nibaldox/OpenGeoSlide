//! Pressure grids (F10.4, AG-1): the interpolation of the points `[x, y, v]` of a `water.pore_grids` entry.
//!
//! A pure module: it reads a [`PoreGridSpec`] and answers the pressure at a point, and knows nothing of slices or
//! materials. AG-0 freezes its API with stubs; **AG-W1c** writes the body:
//!
//! - `tin`: Delaunay triangulation of the points **sorted by `(x, y)`** (the canonical order makes the result
//!   independent of the order of the input, also with cocircular points), robust orientation and in-circle predicates,
//!   linear interpolation in the triangle;
//! - `tps`: global thin plate spline, kernel `r²·ln r` plus a polynomial of degree 1, smoothing 0, identical to
//!   `scipy.interpolate.RBFInterpolator(kernel="thin_plate_spline", degree=1, smoothing=0)`; the dense system is solved
//!   once per model (LU with partial pivoting), up to [`crate::model::MAX_TPS_POINTS`] points;
//! - the conversion by `quantity` (`total_head`: `γw·(H − y)`; `pressure_head`: `γw·hp`; `pore_pressure`: `p`) and the
//!   clip `u < 0 → 0` (no suction in v0.10).
//!
//! The rules of the points (three or more, not collinear, finite, no two with the same `(x, y)`) are checked by
//! [`crate::pore::validate`] before this module sees them.

use crate::model::{PoreGridSpec, PoreInterpolation, PoreOutside, PoreQuantity};

/// The value of a grid at a point, and where the point was.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct GridValue {
    /// The interpolated quantity `v`, in the unit of [`PoreGridModel::quantity`] (not converted, not clipped).
    pub value: f64,
    /// `false` when the point is outside the convex hull of the points of the grid (the `outside` policy applies).
    pub inside_hull: bool,
}

/// A pressure grid ready to be queried. Built once per model, `Clone` because the prepared model is cloned for each
/// sample of the probabilistic analysis. The fields that the interpolation needs (triangulation, spline weights) are
/// added by W1c.
#[derive(Debug, Clone)]
pub struct PoreGridModel {
    /// The `id` of the grid in `water.pore_grids`.
    pub id: String,
    /// What `v` is.
    pub quantity: PoreQuantity,
    /// How the points are interpolated.
    pub interpolation: PoreInterpolation,
    /// What to do outside the convex hull.
    pub outside: PoreOutside,
}

impl PoreGridModel {
    /// Builds the triangulation (`tin`) or solves the system of the spline (`tps`) for `spec`, which has passed
    /// [`crate::pore::validate`]. `Err` carries a Spanish reason (a singular system, for example). **AG-W1c.**
    pub fn build(spec: &PoreGridSpec) -> Result<Self, String> {
        let _ = spec;
        todo!("AG-W1c")
    }

    /// The interpolated quantity at `(x, y)` and whether the point is inside the convex hull. A point outside the hull
    /// gets a value only with `tps` (the spline is evaluated); with `tin` the value is `NaN`. **AG-W1c.**
    pub fn interpolate(&self, x: f64, y: f64) -> GridValue {
        let _ = (x, y);
        todo!("AG-W1c")
    }

    /// The pore pressure `u` at `(x, y)` for the unit weight of the water `gamma_w`: the interpolated quantity
    /// converted by [`PoreGridModel::quantity`] and clipped at 0 (F10.4). Also says whether the point was inside the hull.
    /// **AG-W1c.**
    pub fn pressure(&self, gamma_w: f64, x: f64, y: f64) -> (f64, bool) {
        let _ = (gamma_w, x, y);
        todo!("AG-W1c")
    }
}
