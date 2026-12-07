//! Pressure grids (F10.4, AG-1): the interpolation of the points `[x, y, v]` of a `water.pore_grids` entry.
//!
//! A pure module: it reads a [`PoreGridSpec`] and answers the pressure at a point, and knows nothing of slices or
//! materials. AG-0 froze its API with stubs; **AG-W1c** writes the body:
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
//! [`crate::pore::validate`] before this module sees them; [`PoreGridModel::build`] repeats them through
//! [`check_points`], the single function both callers share, so that a grid the document accepts is a grid the model
//! builds.
//!
//! **What is left for the other waves.** This module does not decide what a query outside the hull means: the caller
//! reads [`GridValue::inside_hull`] and applies `outside` (`error` → the surface is invalid with `pore_grid_outside`;
//! `extrapolate` → the note `pore_grid_extrapolated` counts it). It is **AG-W1b** that connects the grid to the slicer
//! (the base of a slice, the contacts, the faces) through `pore::initial_pressure`, and **AG-W1a** that moves the
//! consumers of F10.6 to the single function. `build` is called once per model by `PoreModel::from_model`.
//!
//! **Numerics (E20d).** The predicates are exact (Shewchuk's adaptive scheme: a floating-point filter and, when the
//! filter cannot decide, expansion arithmetic), so the triangulation is the same for every platform and for cocircular
//! points. Three rules make that exactness hold for the coordinates a model can carry:
//!
//! 1. **Canonical order without the sign of zero.** `-0.0` and `+0.0` are one coordinate: the points are sorted and
//!    compared with the zero normalized, so the duplicate check and the monotone chain see the same neighbours.
//! 2. **Normalization by a power of two.** The coordinates are scaled by `2^-e` (exact, no rounding) so that the
//!    largest one lies in `[0.5, 1)`. The predicates only use differences, so the scale does not change any sign, and
//!    it keeps every product of the in-circle determinant inside the range of `f64`. The same uniform scale is applied
//!    to the spline: the thin plate spline is invariant under a similarity, so the interpolant is the same function.
//! 3. **A safe domain with an explicit refusal.** Below [`exact::MIN_DIFF`] a difference makes the exact arithmetic
//!    inexact (the error term of `two_product` falls under the normal range), so a grid outside the domain is
//!    rejected with a descriptive error that names the grid instead of being triangulated with wrong signs. A query
//!    whose predicates or interpolation cannot be decided returns `InvalidModel`, distinct from an outside query.
//!
//! **Values (E20e, E20f, E20h).** The linear interpolation of `tin` is a convex combination by construction: it is
//! anchored at the minimum of the three values, exact on every isoline, and a result outside the range by more than
//! the rounding budget of the computation is an error, never a clipped value ([`convex_range`]). The spline of `tps`
//! carries an **estimate of its forward error at every query** ([`tps_solve`]): the values are centered and scaled,
//! the system is solved by LU with partial pivoting, corrected twice with residuals computed exactly from a kernel
//! assembled to double-double accuracy, and what remains is estimated by a third correction, by the rounding of the
//! evaluation (per term) and by the quantization of the result. It is an estimate, not a proof: two of its terms
//! rely on Hager–Higham's estimate of `‖M⁻¹‖`, which is why they are kept at the floor of the computation and the
//! estimate is checked at the nodes, where the answer is known. Above [`TPS_TOLERANCE`] of the data range the spline
//! is refused, at the nodes when the model is built and at the query otherwise.

use crate::model::{MAX_TPS_POINTS, PoreGridSpec, PoreInterpolation, PoreOutside, PoreQuantity};

/// The value of a grid at a point, and where the point was.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct GridValue {
    /// The interpolated quantity `v`, in the unit of [`PoreGridModel::quantity`] (not converted, not clipped).
    pub value: f64,
    /// `false` when the point is outside the convex hull of the points of the grid (the `outside` policy applies).
    pub inside_hull: bool,
}

/// What the interpolation needs, built once per model by [`PoreGridModel::build`].
#[derive(Debug, Clone)]
enum Kernel {
    /// The Delaunay triangulation of the points, counter-clockwise, as indices into the canonical order.
    Tin { triangles: Vec<[usize; 3]> },
    /// The thin plate spline, with the data of its error estimate. See [`tps_solve`].
    Tps(Box<Spline>),
}

/// A pressure grid ready to be queried. Built once per model, `Clone` because the prepared model is cloned for each
/// sample of the probabilistic analysis.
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
    /// The points `[x, y, v]` in the canonical order: sorted by `(x, y)`, with `-0.0` written as `0.0`.
    points: Vec<[f64; 3]>,
    /// The coordinates of `points` scaled by `scale` (the domain of the predicates and of the spline).
    xy: Vec<[f64; 2]>,
    /// The power of two that brings the largest coordinate into `[0.5, 1)`.
    scale: f64,
    /// The convex hull of the points, counter-clockwise, as indices into `points`.
    hull: Vec<usize>,
    /// The triangulation (`tin`) or the weights of the spline (`tps`).
    kernel: Kernel,
}

/// The rules of the points of a grid (F10.4, E20d §1 y §4), shared by [`PoreGridModel::build`] and
/// [`crate::pore::validate`]: `extrapolate` only with `tps`, at most 2000 points with `tps`, three or more points,
/// finite, no two with the same `(x, y)` (the sign of zero does not make two points different), not all on one line,
/// and a geometry inside the safe domain of the exact predicates. It answers the points in the **canonical order**
/// (sorted by `(x, y)`, `-0.0` written as `0.0`); `Err` carries the Spanish reason, which names the grid.
pub fn check_points(
    id: &str,
    interpolation: PoreInterpolation,
    outside: PoreOutside,
    points: &[[f64; 3]],
) -> Result<Vec<[f64; 3]>, String> {
    if outside == PoreOutside::Extrapolate && interpolation == PoreInterpolation::Tin {
        return Err(format!(
            "la grilla '{id}': TIN no extrapola: usa tps o agrega puntos en el borde"
        ));
    }
    let n = points.len();
    if interpolation == PoreInterpolation::Tps && n > MAX_TPS_POINTS {
        return Err(format!(
            "la grilla '{id}' tiene {n} puntos y tps admite hasta {MAX_TPS_POINTS}: usa tin o reduce los puntos"
        ));
    }
    if n < 3 {
        return Err(format!(
            "la grilla '{id}' necesita al menos 3 puntos no colineales, no {n}"
        ));
    }
    if points
        .iter()
        .any(|p| !(p[0].is_finite() && p[1].is_finite() && p[2].is_finite()))
    {
        return Err(format!("la grilla '{id}' tiene valores no finitos"));
    }
    // The canonical order: the result does not depend on the order of the input (F10.4), and `-0.0` is the same
    // coordinate as `+0.0` (E20d §1), so the duplicate check sees the two neighbours of a repeated point.
    let mut points: Vec<[f64; 3]> = points
        .iter()
        .map(|p| [zero(p[0]), zero(p[1]), p[2]])
        .collect();
    points.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
    for w in points.windows(2) {
        if w[0][0] == w[1][0] && w[0][1] == w[1][1] {
            return Err(format!(
                "la grilla '{id}' tiene dos puntos con el mismo (x, y): ({}, {})",
                w[0][0], w[0][1]
            ));
        }
    }
    // The geometry: a normalization that is exact, a safe domain and a turn (E20d §4).
    let xy = normalize(&points).map_err(|why| format!("la grilla '{id}': {why}"))?;
    if !has_a_turn(&xy)
        .ok_or_else(|| format!("la grilla '{id}': predicado fuera del dominio numérico seguro"))?
    {
        return Err(format!(
            "la grilla '{id}' tiene todos sus puntos sobre una recta: necesita al menos 3 no colineales"
        ));
    }
    Ok(points)
}

impl PoreGridModel {
    /// Builds the triangulation (`tin`) or solves the system of the spline (`tps`) for `spec`, which has passed
    /// [`crate::pore::validate`]. `Err` carries a Spanish reason (a singular system, for example). **AG-W1c.**
    pub fn build(spec: &PoreGridSpec) -> Result<Self, String> {
        let id = spec.id.clone();
        let outside = spec.outside();
        let points = check_points(&id, spec.interpolation, outside, &spec.points)?;
        let xy = normalize(&points).map_err(|why| format!("la grilla '{id}': {why}"))?;
        let scale = scale_of(&xy, &points);
        let hull = convex_hull(&xy).ok_or_else(|| {
            format!("la grilla '{id}': predicado fuera del dominio numérico seguro")
        })?;
        let kernel = match spec.interpolation {
            PoreInterpolation::Tin => Kernel::Tin {
                triangles: triangulate(&xy, &hull)
                    .map_err(|why| format!("la grilla '{id}': {why}"))?,
            },
            PoreInterpolation::Tps => tps_solve(&xy, &points, &id)?,
        };
        let model = Self {
            id,
            quantity: spec.quantity,
            interpolation: spec.interpolation,
            outside,
            points,
            xy,
            scale,
            hull,
            kernel,
        };
        model.tps_check_nodes()?;
        Ok(model)
    }

    /// The spline must reproduce every node to [`TPS_TOLERANCE`] of the data range, and its error estimate must
    /// say so: the nodes are where the answer is known, so a grid whose estimate is wrong there is refused when the
    /// model is built, with the node named.
    fn tps_check_nodes(&self) -> Result<(), String> {
        let Kernel::Tps(spline) = &self.kernel else {
            return Ok(());
        };
        let tolerance = TPS_TOLERANCE * spline.scaled_range * spline.value_scale;
        for p in &self.points {
            let g = self.interpolate(p[0], p[1]).map_err(|e| {
                format!(
                    "la grilla '{}': el sistema de la spline está mal condicionado: en su nodo ({}, {}) {e}",
                    self.id, p[0], p[1]
                )
            })?;
            if (g.value - p[2]).abs() > tolerance {
                return Err(format!(
                    "la grilla '{}': el sistema de la spline está mal condicionado: su nodo ({}, {}) da {} en vez de {}",
                    self.id, p[0], p[1], g.value, p[2]
                ));
            }
        }
        Ok(())
    }

    /// Query the grid. Numerical failures are model errors, distinct from a point outside the hull.
    pub fn interpolate(&self, x: f64, y: f64) -> Result<GridValue, crate::OgsError> {
        let failure = || {
            crate::OgsError::InvalidModel(format!(
                "la grilla '{}': la consulta ({x}, {y}) está fuera del dominio numérico seguro",
                self.id
            ))
        };
        if !(x.is_finite() && y.is_finite()) {
            return Err(failure());
        }
        let q = [x * self.scale, y * self.scale];
        if !q[0].is_finite()
            || !q[1].is_finite()
            || (x != 0.0 && q[0].abs() < f64::MIN_POSITIVE)
            || (y != 0.0 && q[1].abs() < f64::MIN_POSITIVE)
        {
            return Err(failure());
        }
        let result = match &self.kernel {
            Kernel::Tin { triangles } => match self.locate(triangles, q).ok_or_else(failure)? {
                Some(t) => GridValue {
                    value: self.linear(triangles[t], q),
                    inside_hull: true,
                },
                None => {
                    return Ok(GridValue {
                        value: f64::NAN,
                        inside_hull: false,
                    });
                }
            },
            Kernel::Tps(spline) => {
                let Some((scaled, bound)) = spline.bound(q) else {
                    return Err(failure());
                };
                let value = spline.value_shift + spline.value_scale * scaled;
                if !(value.is_finite() && bound.is_finite()) {
                    return Err(failure());
                }
                let tolerance = spline.tolerance();
                if bound > tolerance {
                    return Err(crate::OgsError::InvalidModel(format!(
                        "la grilla '{}': la spline no es numéricamente fiable en ({x}, {y}): la cota estimada de su error {:.3e} supera {TPS_TOLERANCE:e} veces el rango de los datos ({:.3e}); usa tin o revisa los puntos casi duplicados o casi colineales",
                        self.id,
                        bound * spline.value_scale,
                        tolerance * spline.value_scale
                    )));
                }
                GridValue {
                    value,
                    inside_hull: self.inside_hull(q).ok_or_else(failure)?,
                }
            }
        };
        if !result.value.is_finite() {
            return Err(failure());
        }
        Ok(result)
    }

    /// Convert the interpolated quantity to pore pressure, preserving numerical errors.
    pub fn pressure(&self, gamma_w: f64, x: f64, y: f64) -> Result<(f64, bool), crate::OgsError> {
        let g = self.interpolate(x, y)?;
        if !g.inside_hull && self.interpolation == PoreInterpolation::Tin {
            return Ok((f64::NAN, false));
        }
        let raw = match self.quantity {
            PoreQuantity::TotalHead => gamma_w * (g.value - y),
            PoreQuantity::PressureHead => gamma_w * g.value,
            PoreQuantity::PorePressure => g.value,
        };
        if !raw.is_finite() {
            return Err(crate::OgsError::InvalidModel(format!(
                "la grilla '{}': la conversión de presión no es finita",
                self.id
            )));
        }
        Ok((if raw <= 0.0 { 0.0 } else { raw }, g.inside_hull))
    }

    /// Returns None when a predicate is undecidable, not when the point is outside.
    fn locate(&self, triangles: &[[usize; 3]], q: [f64; 2]) -> Option<Option<usize>> {
        for (t, tri) in triangles.iter().enumerate() {
            let (a, b, c) = (self.xy[tri[0]], self.xy[tri[1]], self.xy[tri[2]]);
            let inside = exact::try_orient2d(a, b, q)? >= 0
                && exact::try_orient2d(b, c, q)? >= 0
                && exact::try_orient2d(c, a, q)? >= 0;
            if inside {
                return Some(Some(t));
            }
        }
        Some(None)
    }

    /// The linear interpolation in the triangle `tri` (counter-clockwise), with the barycentric coordinates of `q`
    /// evaluated with the same exact arithmetic as the predicates (E20d §3). A query that coincides with a vertex gives
    /// its `v` bit for bit; a constant field gives its value bit for bit; the result is a convex combination of the
    /// three values, so it never leaves `[min, max]` (E20e §1). A query whose determinants cannot be evaluated, or
    /// whose value falls outside the range by more than the rounding budget of the computation, gives `NaN`, never a
    /// wrong pressure.
    ///
    /// **The convex form (E20f §1).** The combination is anchored at the minimum: `min + Σ wᵢ·(vᵢ − min)`. Every
    /// factor is non-negative (the weights are checked, `vᵢ − min ≥ 0` because rounding is monotone), so the sum is
    /// non-negative and the result is never below `min`; on an edge whose two vertices carry the minimum (an isoline,
    /// the common case of a grid read along a piezometric surface) the weight of the third vertex is exactly zero
    /// and the result is `min` bit for bit. The old form `(Σ wᵢ·(vᵢ/M))·M` divided by the magnitude and rounded
    /// `(1/49)·49` to `1 − ulp`, and the strict range check turned that ordinary rounding into `InvalidModel`.
    fn linear(&self, tri: [usize; 3], q: [f64; 2]) -> f64 {
        let (pa, pb, pc) = (
            self.points[tri[0]],
            self.points[tri[1]],
            self.points[tri[2]],
        );
        let (a, b, c) = (self.xy[tri[0]], self.xy[tri[1]], self.xy[tri[2]]);
        if a == q {
            return pa[2];
        }
        if b == q {
            return pb[2];
        }
        if c == q {
            return pc[2];
        }
        let (Some(det), Some(da), Some(db), Some(dc)) = (
            exact::orient2d_value(a, b, c),
            exact::orient2d_value(q, b, c),
            exact::orient2d_value(a, q, c),
            exact::orient2d_value(a, b, q),
        ) else {
            return f64::NAN;
        };
        if !det.is_finite() || det <= 0.0 {
            return f64::NAN;
        }
        let weights = [da / det, db / det, dc / det];
        let sum: f64 = weights.iter().sum();
        if weights.iter().any(|w| !w.is_finite() || *w < 0.0)
            || !sum.is_finite()
            || (sum - 1.0).abs() > 1e-12
        {
            return f64::NAN;
        }
        // On an edge exactly one weight is zero (the determinants are exact); when its two vertices carry the same
        // value (an isoline), that value, bit for bit, whether it is the minimum or the maximum of the triangle.
        if weights[0] == 0.0 && pb[2] == pc[2] {
            return pb[2];
        }
        if weights[1] == 0.0 && pa[2] == pc[2] {
            return pa[2];
        }
        if weights[2] == 0.0 && pa[2] == pb[2] {
            return pa[2];
        }
        let (min, max) = (pa[2].min(pb[2]).min(pc[2]), pa[2].max(pb[2]).max(pc[2]));
        if min == max {
            return pa[2];
        }
        let magnitude = min.abs().max(max.abs());
        if magnitude == 0.0 {
            return 0.0;
        }
        let (va, vb, vc) = (pa[2], pb[2], pc[2]);
        let value = if (max - min).is_finite() {
            min + (weights[0] * (va - min) + weights[1] * (vb - min) + weights[2] * (vc - min))
        } else {
            // The range overflows `f64` (from a huge negative value to a huge positive one): every factor stays in
            // `[-1, 1]` and the range check below has no anchor, only the budget.
            (weights[0] * (va / magnitude)
                + weights[1] * (vb / magnitude)
                + weights[2] * (vc / magnitude))
                * magnitude
        };
        convex_range(value, min, max)
    }

    /// Whether `q` is inside the convex hull, or None when a predicate cannot be decided.
    fn inside_hull(&self, q: [f64; 2]) -> Option<bool> {
        let h = self.hull.len();
        for i in 0..h {
            let (a, b) = (self.xy[self.hull[i]], self.xy[self.hull[(i + 1) % h]]);
            if exact::try_orient2d(a, b, q)? < 0 {
                return Some(false);
            }
        }
        Some(true)
    }
}

/// The rounding budget of the linear combination, as a multiple of [`f64::EPSILON`] and of the largest value `M` of
/// the triangle (ε is the unit roundoff, `2^-53`, half of `f64::EPSILON`): the three exact determinants are rounded to
/// `f64` (each component of their expansions is non-overlapping, so the relative error of `approx` is below `8ε`), the
/// three divisions add `ε/2`, so `Σ|wᵢ − λᵢ| < 27ε` and the weights move the exact combination `V ∈ [min, max]` by at
/// most `27ε·span ≤ 54ε·M`; the products and sums of the combination add `4ε·M`, the final rounding `ε/2·M`. The
/// budget `64·f64::EPSILON·M = 128ε·M` is twice that bound, and no more.
const CONVEX_BUDGET: f64 = 64.0;

/// The end of [`PoreGridModel::linear`]: the exact interpolation is a convex combination of the three values, so it
/// lies in `[min, max]`. A computed value outside the range by less than the rounding budget is that combination
/// with its ordinary rounding, and the nearest end of the range is within the budget of the exact value: it is
/// returned. A value outside by more is not a rounding but an error: `NaN` (E20e §1, E20f §1). Nothing is clipped
/// silently beyond what the budget proves.
fn convex_range(value: f64, min: f64, max: f64) -> f64 {
    let budget = CONVEX_BUDGET * f64::EPSILON * min.abs().max(max.abs());
    if !value.is_finite() || value < min - budget || value > max + budget {
        f64::NAN
    } else if value < min {
        min
    } else if value > max {
        max
    } else {
        value
    }
}

// ------------------------------------------------------------------------------------------------- the geometry

/// `-0.0` written as `+0.0`: the two are the same coordinate (E20d §1).
fn zero(v: f64) -> f64 {
    if v == 0.0 { 0.0 } else { v }
}

/// The coordinates of `points` scaled by the power of two that brings the largest one into `[0.5, 1)`, when that
/// scaling is exact and the differences stay inside the safe domain of the exact predicates (E20d §4).
fn normalize(points: &[[f64; 3]]) -> Result<Vec<[f64; 2]>, String> {
    let mag = points
        .iter()
        .fold(0.0_f64, |m, p| m.max(p[0].abs()).max(p[1].abs()));
    if !(mag > 0.0 && mag.is_finite()) {
        return Err("las coordenadas están fuera del dominio numérico seguro".to_string());
    }
    let mut scale = 1.0_f64;
    let mut m = mag;
    while m >= 1.0 {
        m *= 0.5;
        scale *= 0.5;
    }
    while m < 0.5 {
        m *= 2.0;
        scale *= 2.0;
        if !scale.is_finite() {
            return Err(format!(
                "las coordenadas están fuera del dominio numérico seguro (magnitud {mag:e})"
            ));
        }
    }
    let mut xy = Vec::with_capacity(points.len());
    for p in points {
        let q = [p[0] * scale, p[1] * scale];
        for v in q {
            // A power of two scales exactly, unless the result leaves the normal range.
            if v != 0.0 && !(v.abs() >= f64::MIN_POSITIVE && v.is_finite()) {
                return Err(format!(
                    "las coordenadas están fuera del dominio numérico seguro (magnitud {mag:e})"
                ));
            }
        }
        xy.push(q);
    }
    // The smallest difference between two coordinates of the grid, per axis: the products of the exact arithmetic
    // stay in the normal range only above it.
    let mut smallest = f64::INFINITY;
    for axis in 0..2 {
        let mut values: Vec<f64> = xy.iter().map(|p| p[axis]).collect();
        values.sort_by(f64::total_cmp);
        for w in values.windows(2) {
            let d = (w[1] - w[0]).abs();
            if d > 0.0 && d < smallest {
                smallest = d;
            }
        }
    }
    if smallest < exact::MIN_DIFF {
        return Err(format!(
            "las coordenadas están fuera del dominio numérico seguro: la menor diferencia entre dos puntos es {smallest:e} y las operaciones exactas requieren al menos {:e}",
            exact::MIN_DIFF
        ));
    }
    Ok(xy)
}

/// The power of two that `normalize` applied: the ratio between the normalized and the original coordinates.
fn scale_of(xy: &[[f64; 2]], points: &[[f64; 3]]) -> f64 {
    for (q, p) in xy.iter().zip(points) {
        if p[0] != 0.0 {
            return q[0] / p[0];
        }
        if p[1] != 0.0 {
            return q[1] / p[1];
        }
    }
    1.0
}

/// True when the points (sorted by `x`) do not all lie on one line. The two extremes of the sorted order span the
/// line, so one pass with the exact predicate decides it.
fn has_a_turn(xy: &[[f64; 2]]) -> Option<bool> {
    let (first, last) = (xy[0], xy[xy.len() - 1]);
    for p in xy {
        if exact::try_orient2d(first, last, *p)? != 0 {
            return Some(true);
        }
    }
    Some(false)
}

/// The convex hull of the points sorted by `(x, y)`, counter-clockwise, with only the extreme vertices (Andrew's
/// monotone chain with exact predicates).
fn convex_hull(xy: &[[f64; 2]]) -> Option<Vec<usize>> {
    let n = xy.len();
    let mut lower: Vec<usize> = Vec::with_capacity(n);
    for i in 0..n {
        while lower.len() >= 2 {
            if exact::try_orient2d(
                xy[lower[lower.len() - 2]],
                xy[lower[lower.len() - 1]],
                xy[i],
            )? > 0
            {
                break;
            }
            lower.pop();
        }
        lower.push(i);
    }
    let mut upper: Vec<usize> = Vec::with_capacity(n);
    for i in (0..n).rev() {
        while upper.len() >= 2 {
            if exact::try_orient2d(
                xy[upper[upper.len() - 2]],
                xy[upper[upper.len() - 1]],
                xy[i],
            )? > 0
            {
                break;
            }
            upper.pop();
        }
        upper.push(i);
    }
    lower.pop();
    upper.pop();
    lower.extend(upper);
    Some(lower)
}

/// No neighbor across an edge.
const NONE: usize = usize::MAX;

/// A triangulation of the points as a mesh with adjacency: triangle `t` has the vertices `tri[t]` counter-clockwise,
/// and `adj[t][i]` is the triangle across the edge opposite to the vertex `tri[t][i]`.
struct Mesh {
    tri: Vec<[usize; 3]>,
    adj: Vec<[usize; 3]>,
}

impl Mesh {
    /// The index `i` of the directed edge `u → w` in the triangle `t`, or [`NONE`].
    fn edge(&self, t: usize, u: usize, w: usize) -> usize {
        for i in 0..3 {
            if self.tri[t][(i + 1) % 3] == u && self.tri[t][(i + 2) % 3] == w {
                return i;
            }
        }
        NONE
    }

    /// The triangle across the directed edge `u → w` of `t`.
    fn across(&self, t: usize, u: usize, w: usize) -> usize {
        let i = self.edge(t, u, w);
        if i == NONE { NONE } else { self.adj[t][i] }
    }

    /// Sets the neighbor across the directed edge `u → w` of `t` to `nb`, and the back pointer in `nb`.
    fn link(&mut self, t: usize, u: usize, w: usize, nb: usize) {
        let i = self.edge(t, u, w);
        if i == NONE {
            return;
        }
        self.adj[t][i] = nb;
        if nb != NONE {
            let j = self.edge(nb, w, u);
            if j != NONE {
                self.adj[nb][j] = t;
            }
        }
    }

    /// Adds a triangle, without neighbors.
    fn push(&mut self, tri: [usize; 3]) -> usize {
        self.tri.push(tri);
        self.adj.push([NONE; 3]);
        self.tri.len() - 1
    }

    /// Flips the edge opposite to the vertex `i` of `t` (Lawson's flip) and returns the two triangles.
    fn flip(&mut self, t: usize, i: usize) -> (usize, usize) {
        let tri = self.tri[t];
        let (a, u, w) = (tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]);
        let nb = self.adj[t][i];
        let b = self.tri[nb]
            .iter()
            .copied()
            .find(|&v| v != u && v != w)
            .unwrap_or(NONE);
        // The four edges of the quadrilateral `a → u → b → w → a` that the flip does not touch.
        let (n_ub, n_bw) = (self.across(nb, u, b), self.across(nb, b, w));
        let (n_au, n_wa) = (self.across(t, a, u), self.across(t, w, a));
        self.tri[t] = [a, u, b];
        self.tri[nb] = [b, w, a];
        self.adj[t] = [NONE; 3];
        self.adj[nb] = [NONE; 3];
        self.link(t, u, b, n_ub);
        self.link(t, b, a, nb);
        self.link(t, a, u, n_au);
        self.link(nb, w, a, n_wa);
        self.link(nb, a, b, t);
        self.link(nb, b, w, n_bw);
        (t, nb)
    }

    /// Lawson's flips from the triangles of `stack` until no edge is against the Delaunay condition. `budget` is the
    /// number of flips the whole construction may still spend (E20d §2).
    fn lawson(
        &mut self,
        xy: &[[f64; 2]],
        mut stack: Vec<usize>,
        budget: &mut usize,
    ) -> Result<(), String> {
        while let Some(t) = stack.pop() {
            for i in 0..3 {
                let nb = self.adj[t][i];
                if nb == NONE {
                    continue;
                }
                let tri = self.tri[t];
                let (u, w) = (tri[(i + 1) % 3], tri[(i + 2) % 3]);
                let Some(&b) = self.tri[nb].iter().find(|&&v| v != u && v != w) else {
                    continue;
                };
                let (pa, pb, pc) = (xy[tri[0]], xy[tri[1]], xy[tri[2]]);
                let Some(inside) = exact::try_incircle(pa, pb, pc, xy[b]) else {
                    return Err(
                        "las coordenadas están fuera del dominio numérico seguro de los predicados"
                            .to_string(),
                    );
                };
                if inside > 0 {
                    let (t1, t2) = self.flip(t, i);
                    stack.push(t1);
                    stack.push(t2);
                    *budget = budget.saturating_sub(1);
                    if *budget == 0 {
                        return Err(
                            "la triangulación no converge: el número de flips supera el límite"
                                .to_string(),
                        );
                    }
                    break;
                }
            }
        }
        Ok(())
    }

    /// Inserts the point `p` (an index into `xy`) in the mesh and restores the Delaunay condition.
    fn insert(&mut self, xy: &[[f64; 2]], p: usize, budget: &mut usize) -> Result<(), String> {
        let q = xy[p];
        let undecidable =
            "las coordenadas están fuera del dominio numérico seguro de los predicados".to_string();
        let mut found: Option<(usize, usize, bool)> = None;
        for (t, tri) in self.tri.iter().enumerate() {
            let mut zeros = 0;
            let mut zero = 0;
            let mut inside = true;
            for k in 0..3 {
                let s = exact::try_orient2d(xy[tri[(k + 1) % 3]], xy[tri[(k + 2) % 3]], q)
                    .ok_or_else(|| undecidable.clone())?;
                if s < 0 {
                    inside = false;
                    break;
                }
                if s == 0 {
                    zeros += 1;
                    zero = k;
                }
            }
            if !inside {
                continue;
            }
            if zeros >= 2 {
                return Err(format!(
                    "el punto ({}, {}) coincide con un vértice de la triangulación",
                    q[0], q[1]
                ));
            }
            found = Some((t, zero, zeros == 1));
            break;
        }
        let stack = match found {
            Some((t, k, true)) => self.split_edge(t, k, p),
            Some((t, _, false)) => self.split_triangle(t, p),
            None => self.insert_outside(xy, p)?,
        };
        self.lawson(xy, stack, budget)
    }

    /// Connects a point outside the current hull to the boundary edges it sees, as the incremental construction of the
    /// convex hull does. The visible edges (`q` strictly to the right of `u → w`, the interior being to the left) form
    /// one chain of the boundary cycle.
    fn insert_outside(&mut self, xy: &[[f64; 2]], p: usize) -> Result<Vec<usize>, String> {
        let q = xy[p];
        let undecidable =
            "las coordenadas están fuera del dominio numérico seguro de los predicados".to_string();
        let mut next: Vec<Option<(usize, usize)>> = vec![None; xy.len()];
        for (t, tri) in self.tri.iter().enumerate() {
            for i in 0..3 {
                if self.adj[t][i] != NONE {
                    continue;
                }
                let (u, w) = (tri[(i + 1) % 3], tri[(i + 2) % 3]);
                let s = exact::try_orient2d(xy[u], xy[w], q).ok_or_else(|| undecidable.clone())?;
                if s < 0 {
                    next[u] = Some((w, t));
                }
            }
        }
        // The chain starts at the visible edge whose start is not the end of another visible edge.
        let start = (0..xy.len())
            .filter(|&u| next[u].is_some())
            .find(|&u| !next.iter().flatten().any(|&(w, _)| w == u))
            .ok_or_else(|| {
                format!(
                    "el punto ({}, {}) cae fuera de la triangulación y no ve ninguna arista",
                    q[0], q[1]
                )
            })?;
        let mut chain: Vec<(usize, usize, usize)> = Vec::new();
        let mut u = start;
        while let Some((w, t)) = next[u] {
            chain.push((u, w, t));
            u = w;
            if chain.len() > xy.len() {
                return Err("las aristas visibles no forman una cadena simple".to_string());
            }
        }
        if chain.len() != next.iter().flatten().count() {
            return Err("las aristas visibles no forman una cadena simple".to_string());
        }
        let created: Vec<usize> = chain
            .iter()
            .map(|&(u, w, _)| self.push([w, u, p]))
            .collect();
        for (k, &(u, w, t)) in chain.iter().enumerate() {
            self.link(t, u, w, created[k]);
            if k + 1 < chain.len() {
                self.link(created[k], p, w, created[k + 1]);
            }
        }
        Ok(created)
    }

    /// Splits the triangle `t` in three with the point `p` inside it.
    fn split_triangle(&mut self, t: usize, p: usize) -> Vec<usize> {
        let [v0, v1, v2] = self.tri[t];
        let (n01, n12, n20) = (
            self.across(t, v0, v1),
            self.across(t, v1, v2),
            self.across(t, v2, v0),
        );
        let (b, c) = (self.push([v1, v2, p]), self.push([v2, v0, p]));
        self.tri[t] = [v0, v1, p];
        self.adj[t] = [NONE; 3];
        self.link(t, v0, v1, n01);
        self.link(t, v1, p, b);
        self.link(t, p, v0, c);
        self.link(b, v1, v2, n12);
        self.link(b, v2, p, c);
        self.link(b, p, v1, t);
        self.link(c, v2, v0, n20);
        self.link(c, v0, p, t);
        self.link(c, p, v2, b);
        vec![t, b, c]
    }

    /// Splits the edge opposite to the vertex `k` of `t`, which holds the point `p`, with the triangle across it.
    fn split_edge(&mut self, t: usize, k: usize, p: usize) -> Vec<usize> {
        let tri = self.tri[t];
        let (a, u, w) = (tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]);
        let nb = self.across(t, u, w);
        let (n_au, n_wa) = (self.across(t, a, u), self.across(t, w, a));
        let t2 = self.push([a, p, w]);
        self.tri[t] = [a, u, p];
        self.adj[t] = [NONE; 3];
        if nb == NONE {
            // An edge of the hull: two triangles, no neighbor across the new edges.
            self.link(t, a, u, n_au);
            self.link(t, u, p, NONE);
            self.link(t, p, a, t2);
            self.link(t2, a, p, t);
            self.link(t2, p, w, NONE);
            self.link(t2, w, a, n_wa);
            return vec![t, t2];
        }
        let b = self.tri[nb]
            .iter()
            .copied()
            .find(|&v| v != u && v != w)
            .unwrap_or(NONE);
        let (n_bw, n_ub) = (self.across(nb, b, w), self.across(nb, u, b));
        let t4 = self.push([b, p, u]);
        self.tri[nb] = [b, w, p];
        self.adj[nb] = [NONE; 3];
        self.link(t, a, u, n_au);
        self.link(t, u, p, t4);
        self.link(t, p, a, t2);
        self.link(t2, a, p, t);
        self.link(t2, p, w, nb);
        self.link(t2, w, a, n_wa);
        self.link(nb, b, w, n_bw);
        self.link(nb, w, p, t2);
        self.link(nb, p, b, t4);
        self.link(t4, b, p, nb);
        self.link(t4, p, u, t);
        self.link(t4, u, b, n_ub);
        vec![t, t2, nb, t4]
    }

    /// Whether every edge of the mesh satisfies the Delaunay condition (the guard that proves the invariant of the
    /// mesh that is returned).
    fn is_delaunay(&self, xy: &[[f64; 2]]) -> Result<bool, String> {
        for (t, tri) in self.tri.iter().enumerate() {
            for i in 0..3 {
                let nb = self.adj[t][i];
                if nb == NONE {
                    continue;
                }
                let (u, w) = (tri[(i + 1) % 3], tri[(i + 2) % 3]);
                let Some(&b) = self.tri[nb].iter().find(|&&v| v != u && v != w) else {
                    continue;
                };
                let inside = exact::try_incircle(xy[tri[0]], xy[tri[1]], xy[tri[2]], xy[b])
                    .ok_or_else(|| {
                        "las coordenadas están fuera del dominio numérico seguro de los predicados"
                            .to_string()
                    })?;
                if inside > 0 {
                    return Ok(false);
                }
            }
        }
        Ok(true)
    }
}

/// The Delaunay triangulation of the points (sorted by `(x, y)`), counter-clockwise, with the exact predicates.
fn triangulate(xy: &[[f64; 2]], hull: &[usize]) -> Result<Vec<[usize; 3]>, String> {
    Ok(build_mesh(xy, hull)?.tri)
}

/// The mesh of the Delaunay triangulation, with its adjacency (the tests read it).
///
/// The construction is the incremental one (E20d §2): a first triangle of three extreme vertices of the hull and the
/// other points in the canonical order, each one inserted inside a triangle, on an edge, or outside the current hull.
/// Every flip of an insertion is across an edge opposite to the inserted point and raises its degree by one, so an
/// insertion spends at most `n − 4` flips and the whole build at most `n·(n − 4)`: the guard below cannot be reached by
/// a valid grid, and it only protects against a defect of the mesh.
fn build_mesh(xy: &[[f64; 2]], hull: &[usize]) -> Result<Mesh, String> {
    let n = xy.len();
    let mut mesh = Mesh {
        tri: Vec::with_capacity(2 * n),
        adj: Vec::with_capacity(2 * n),
    };
    // Three extreme vertices of the hull are never collinear.
    let (v0, v1, v2) = (hull[0], hull[1], hull[2]);
    let s = exact::try_orient2d(xy[v0], xy[v1], xy[v2]).ok_or_else(|| {
        "las coordenadas están fuera del dominio numérico seguro de los predicados".to_string()
    })?;
    let first = if s > 0 { [v0, v1, v2] } else { [v0, v2, v1] };
    mesh.push(first);
    let mut inserted = vec![false; n];
    for v in first {
        inserted[v] = true;
    }
    let mut budget = n * (n + 1) + 1024;
    for (p, was_inserted) in inserted.iter().enumerate() {
        if !was_inserted {
            mesh.insert(xy, p, &mut budget)?;
        }
    }
    // The invariant holds after every insertion; the sweep is the guard that proves it in the mesh that is returned.
    if !mesh.is_delaunay(xy)? {
        return Err("la triangulación no es de Delaunay".to_string());
    }
    Ok(mesh)
}

// ------------------------------------------------------------------------------------------------------ the spline

/// The precision promised by the spline, relative to the range of the data ([`tps_solve`]).
const TPS_TOLERANCE: f64 = 1e-09;

/// `2^-53`, the unit roundoff of `f64`.
const EPS: f64 = 1.110_223_024_625_156_5e-16;

/// The perturbation `E` between the matrix that is solved and the exact kernel matrix, in absolute and relative
/// terms: the bounds of the double-double kernel ([`dd::kernel`]) derived from the per-operation bounds of its
/// algorithms (a few `2^-105` each, over some sixty operations, with the `2^-400`..`8` range of the normalized
/// domain for the `k·ln 2` term) and the `4e-32` truncation of the series of the logarithm, with a margin of about
/// three. [`tps_solve`] carries this perturbation into the error estimate as `‖E·x‖`.
const DD_FLOOR_ABS: f64 = 4e-30;
const DD_FLOOR_REL: f64 = 2e-31;

/// The kernel of the thin plate spline, `r²·ln r`, with `0` at `r = 0` (as `scipy.interpolate`), and the pieces
/// that its rounding needs ([`Spline::bound`]): `r` and `ln r`.
fn kernel_tps_parts(a: [f64; 2], b: [f64; 2]) -> (f64, f64, f64) {
    let (dx, dy) = (a[0] - b[0], a[1] - b[1]);
    let r = (dx * dx + dy * dy).sqrt();
    if r == 0.0 {
        (0.0, 0.0, 0.0)
    } else {
        let lnr = r.ln();
        (r * r * lnr, r, lnr)
    }
}

/// The kernel in `f64`, the value with which the system is assembled and evaluated.
fn kernel_tps(a: [f64; 2], b: [f64; 2]) -> f64 {
    kernel_tps_parts(a, b).0
}

/// The absolute error bound of the `f64` kernel ([`kernel_tps_parts`]) at `(r, ln r, φ)`, with `u = r²`:
/// `δu ≤ 2.5ε·u` (two products, one sum, the rounding of the differences), `δr ≤ ε·r`, `δ ln r ≤ 2ε·|ln r| + ε`
/// (one ulp and `δr/r`), the gradient `r(2 ln r + 1)` with the coordinate rounding `δq ≤ 2ε`, and the roundings of
/// the products: `δφ ≤ ε·(u(5.5|ln r| + 1) + |φ| + 2r(2|ln r| + 1))`, doubled here. The term in `u` is the one the
/// old bound `8ε·|φ|` lacked: near `r = 1` the kernel is zero but its error is not.
fn kernel_rounding_bound(r: f64, lnr: f64, phi: f64) -> f64 {
    let u = r * r;
    EPS * (2.0 * u * (5.5 * lnr.abs() + 1.0) + 2.0 * phi.abs() + 4.0 * r * (2.0 * lnr.abs() + 1.0))
}

/// The index of the pair `(i, j)` with `i ≤ j` in the upper triangle of `n × n`, row by row.
fn tri(i: usize, j: usize, n: usize) -> usize {
    let (i, j) = if i <= j { (i, j) } else { (j, i) };
    i * n - i * (i.saturating_sub(1)) / 2 + (j - i)
}

/// The spacing of `f64` at `|x|`: the distance from `x` to the next representable number away from zero (twice the
/// quantization of a result of magnitude `|x|`). It is returned whole because half of it is not representable in
/// the subnormal range, where the question matters.
fn spacing(x: f64) -> f64 {
    let a = x.abs();
    if a == 0.0 {
        0.0
    } else {
        f64::from_bits(a.to_bits() + 1) - a
    }
}

/// The smallest power of two that is not below `x` (`x > 0`, finite), or `2^1023` when that overflows.
fn pow2_at_least(x: f64) -> f64 {
    let (m, k) = if x < f64::MIN_POSITIVE {
        (x * (1u64 << 52) as f64, -52)
    } else {
        (x, 0)
    };
    let bits = m.to_bits();
    let e = ((bits >> 52) & 0x7ff) as i32 - 1023 + k;
    let e = if bits & ((1u64 << 52) - 1) == 0 {
        e
    } else {
        e + 1
    };
    if e >= 1024 {
        // No power of two reaches `x` (only `f64::MAX` is above `2^1023`): the largest one.
        f64::from_bits(((1023 + 1023) as u64) << 52)
    } else if e >= -1022 {
        f64::from_bits(((e + 1023) as u64) << 52)
    } else {
        f64::from_bits(1u64 << (e + 1074) as u64)
    }
}

/// A compensated (Neumaier) sum: the error stays below `2mε²·Σ|terms|` for `m` terms (the low part is itself an
/// `f64` sum of the rounding errors, each of them below `ε` of its term) instead of `mε·Σ|terms|`.
struct Compensated {
    sum: f64,
    low: f64,
}

impl Compensated {
    fn new() -> Self {
        Compensated { sum: 0.0, low: 0.0 }
    }

    fn add(&mut self, t: f64) {
        let s = self.sum + t;
        if self.sum.abs() >= t.abs() {
            self.low += (self.sum - s) + t;
        } else {
            self.low += (t - s) + self.sum;
        }
        self.sum = s;
    }

    /// Adds `a·b` with its exact product.
    fn add_product(&mut self, a: f64, b: f64) {
        let (p, e) = exact::two_product(a, b);
        self.add(p);
        if e != 0.0 {
            self.add(e);
        }
    }

    fn value(&self) -> f64 {
        self.sum + self.low
    }

    /// The sum as a double-double, not rounded to one `f64`.
    fn as_dd(&self) -> dd::Dd {
        dd::Dd::new(self.sum, self.low)
    }
}

/// `A·v` for the system of the spline, to second order, as the compensated sum of every row `(sum, low)`: the `f64`
/// kernel by exact products, the low parts of the kernel and of the polynomial entries by products whose rounding is
/// `ε²` of the term. The pair is what a residual needs: `(b − sum) − low` keeps the whole residual (Sterbenz makes
/// `b − sum` exact when they are close), whereas `b − (sum + low)` would round `A·v` to one `f64` first and lose
/// everything below its ulp. `xy` are the coordinates of the polynomial domain, `low` the low parts of the kernel
/// (upper triangle), `hats` the polynomial entries as double-double, `n` the number of points.
fn tps_apply_exact(
    xy: &[[f64; 2]],
    low: &[f64],
    hats: &[[dd::Dd; 2]],
    v: &[f64],
    n: usize,
) -> Vec<(f64, f64)> {
    let mut out = vec![(0.0_f64, 0.0_f64); n + 3];
    for i in 0..n {
        let mut acc = Compensated::new();
        for j in 0..n {
            acc.add_product(kernel_tps(xy[i], xy[j]), v[j]);
            let lo = low[tri(i, j, n)];
            if lo != 0.0 && v[j] != 0.0 {
                acc.add(lo * v[j]);
            }
        }
        acc.add(v[n]);
        for k in 0..2 {
            let h = hats[i][k];
            acc.add_product(h.hi(), v[n + 1 + k]);
            if h.lo() != 0.0 && v[n + 1 + k] != 0.0 {
                acc.add(h.lo() * v[n + 1 + k]);
            }
        }
        out[i] = (acc.sum, acc.low);
    }
    for k in 0..3 {
        let mut acc = Compensated::new();
        for i in 0..n {
            let h = if k == 0 { dd::Dd::ONE } else { hats[i][k - 1] };
            acc.add_product(h.hi(), v[i]);
            if h.lo() != 0.0 && v[i] != 0.0 {
                acc.add(h.lo() * v[i]);
            }
        }
        out[n + k] = (acc.sum, acc.low);
    }
    out
}

/// The thin plate spline, with the data of its error estimate ([`tps_solve`]).
#[derive(Debug, Clone)]
struct Spline {
    /// The weights `w₀..wₙ₋₁`, then the constant and the two slopes, as double-double numbers (`weights +
    /// weights_lo`), for the values centered and scaled by `value_shift` and `value_scale`.
    weights: Vec<f64>,
    weights_lo: Vec<f64>,
    /// `LU⁻¹·r₂`, where `r₂` is the exact residual of the weights: the estimate of what the refinement left.
    remainder: Vec<f64>,
    /// `‖remainder‖∞`.
    remainder_norm: f64,
    /// The estimate `g` of `‖I − LU⁻¹M‖∞`, the error of the factorization as a solver of `M`; it must be below
    /// `1/2`, and `g/(1 − g)` is what the remainder's own error can add.
    solver_error: f64,
    /// The Hager–Higham estimate of `‖M⁻¹‖₁`: a lower bound up to the accuracy of the factorization.
    inverse_norm: f64,
    /// `‖E·x‖∞`, the perturbation of the double-double floor applied to the weights.
    floor_norm: f64,
    /// The values are centered and scaled: `ṽ = (v − value_shift)/value_scale`, with `value_scale` a power of two
    /// not below the range, so that the data span `scaled_range ∈ (1/2, 1]` and nothing that is compared with the
    /// tolerance depends on the origin or the units of the values.
    value_shift: f64,
    value_scale: f64,
    /// The range of the data in those units; `0` for constant data, whose spline is the constant, exactly.
    scaled_range: f64,
    /// The polynomial domain, as SciPy builds it, in the normalized coordinates of the model.
    shift: [f64; 2],
    scale: [f64; 2],
    origin: [f64; 2],
    factor: f64,
    /// The normalized coordinates of the points in the spline domain, and the low parts of their differences with
    /// the origin (the differences are exact; the `f64` ones are their high parts).
    xy: Vec<[f64; 2]>,
    xy_lo: Vec<[f64; 2]>,
    /// The nodes that are evaluated in double-double when the `f64` evaluation cannot resolve a query to the
    /// tolerance: those whose weights carry all but a small part of `Σ|wᵢ|`, by descending weight, chosen at the
    /// build so that the `f64` rounding of the others stays below a quarter of the tolerance ([`tps_solve`]).
    big: Vec<usize>,
    is_big: Vec<bool>,
}

impl Spline {
    /// The tolerance in the units of the centered and scaled values.
    fn tolerance(&self) -> f64 {
        TPS_TOLERANCE * self.scaled_range
    }

    /// The spline `Σ wᵢ·φ(|pᵢ − q|) + w_n + w_{n+1}·x̂ + w_{n+2}·ŷ` at `q` (in the normalized coordinates of the
    /// model), in the centered and scaled values, with the **estimate** of its error against the exact spline of the
    /// exact bits ([`tps_solve`]). `None` when a term is not finite.
    ///
    /// The estimate has one computed term and four bounded ones:
    ///
    /// 1. `|a(q)ᵀ·remainder|`: the dot product of the query row with the last correction. The remainder is the
    ///    solution of the exact residual of the stored weights, so this is the spline's own error to second order.
    /// 2. `‖a(q)‖₁·‖remainder‖∞·g/(1 − g)`: the remainder is itself solved by the factorization; with `‖G‖ = g`,
    ///    `‖M⁻¹r₂ − remainder‖∞ ≤ g·‖M⁻¹r₂‖∞ ≤ g·‖remainder‖∞/(1 − g)`.
    /// 3. `‖a(q)‖₁·‖M⁻¹‖₁·‖E·x‖∞`: the exact matrix differs from the double-double one by `E`, and the error of
    ///    the solution that comes from it is `M⁻¹E x*`.
    /// 4. `Σ|wᵢ|·δφᵢ + 2mε²·Σ|terms|`: the rounding of the evaluation, term by term. `δφᵢ` is the absolute error
    ///    bound of the `f64` kernel, derived below; the sum is compensated.
    /// 5. The quantization of the result: half the spacing of `f64` at the value, since the exact spline is not
    ///    representable beyond it.
    ///
    /// **What is computed and what is estimated.** Terms 1 and 5 are computed (to `ε²`); term 4 is a rounding bound
    /// that holds for every grid under the `f64` model and a logarithm accurate to one ulp. Terms 2 and 3 multiply
    /// quantities at the floor of the computation (the remainder is at most `κ̂ε²‖x‖`, the perturbation is `E`) by
    /// the two estimates `g` and `‖M⁻¹‖₁`: the estimate is an estimate because Hager–Higham can underestimate
    /// `‖M⁻¹‖₁` (by less than two on every spline matrix measured, by more on adversarial ones), and because the
    /// bound of `g` uses that estimate. The decision is insensitive to that accuracy wherever those floor terms are
    /// far below the tolerance, which is the case of every ordinary grid; near the refusal frontier the estimate can
    /// be wrong by the factor of the underestimate. The nodes are where the answer is known: the estimate is checked
    /// there when the model is built ([`PoreGridModel::tps_check_nodes`]).
    ///
    /// **The error bound of the `f64` kernel** is [`kernel_rounding_bound`], derived from the rounding of every
    /// operation and validated against the double-double kernel in the tests. When the `f64` evaluation cannot
    /// resolve a query to the tolerance (weights of `1e8` with `ε` of rounding each, a kernel near zero), the nodes
    /// that carry the weights are evaluated in double-double ([`Spline::big`]) and their rounding is then its floor.
    fn bound(&self, q: [f64; 2]) -> Option<(f64, f64)> {
        let n = self.xy.len();
        if self.scaled_range == 0.0 {
            return Some((0.0, 0.0));
        }
        // The query in the spline domain, with its exact difference from the origin.
        let (qx, qxl) = exact::two_sum(q[0], -self.origin[0]);
        let (qy, qyl) = exact::two_sum(q[1], -self.origin[1]);
        let qdd = [
            dd::Dd(qx * self.factor, qxl * self.factor),
            dd::Dd(qy * self.factor, qyl * self.factor),
        ];
        let q = [qdd[0].hi(), qdd[1].hi()];
        let hats = [
            dd::domain_coordinate(qdd[0], self.shift[0], self.scale[0]),
            dd::domain_coordinate(qdd[1], self.shift[1], self.scale[1]),
        ];
        // The nodes of `big` are summed apart, so that their `f64` contribution can be replaced by the
        // double-double one without recomputing it.
        let (mut value, mut value_big) = (Compensated::new(), Compensated::new());
        let mut lead = Compensated::new();
        let mut terms = 0.0_f64;
        let mut norm_a = 1.0 + hats[0].hi().abs() + hats[1].hi().abs();
        let mut rounding_rest = 0.0_f64;
        let mut lead_rounding = 0.0_f64;
        for i in 0..n {
            let (phi, r, lnr) = kernel_tps_parts(self.xy[i], q);
            let w = self.weights[i];
            let (wl, d) = (self.weights_lo[i], self.remainder[i]);
            let target = if self.is_big[i] {
                &mut value_big
            } else {
                &mut value
            };
            target.add_product(w, phi);
            if wl != 0.0 {
                target.add(wl * phi);
            }
            lead.add_product(d, phi);
            let dphi = kernel_rounding_bound(r, lnr, phi);
            let wa = w.abs() + wl.abs();
            terms += wa * phi.abs();
            norm_a += phi.abs();
            if !self.is_big[i] {
                rounding_rest += wa * dphi;
            }
            lead_rounding += d.abs() * dphi;
        }
        for k in 0..3 {
            let h = match k {
                0 => dd::Dd::ONE,
                k => hats[k - 1],
            };
            let w = self.weights[n + k];
            let (wl, d) = (self.weights_lo[n + k], self.remainder[n + k]);
            value.add_product(w, h.hi());
            if h.lo() != 0.0 && w != 0.0 {
                value.add(w * h.lo());
            }
            if wl != 0.0 {
                value.add(wl * h.hi());
            }
            lead.add_product(d, h.hi());
            if h.lo() != 0.0 && d != 0.0 {
                lead.add(d * h.lo());
            }
            let wa = w.abs() + wl.abs();
            terms += wa * h.hi().abs();
            lead_rounding += d.abs() * h.hi().abs();
        }
        // The two partial sums stay in double-double until the result: the polynomial and the small nodes can be
        // ~1e8 against a result of order one that the nodes of `big` cancel, and rounding that partial sum to one
        // `f64` lost `½·ulp` of it, which no term of the bound carried (E20k §3).
        let value_rest = value.as_dd();
        let sum_dd = dd::add(value_rest, value_big.as_dd());
        let (mut value, lead) = (sum_dd.hi() + sum_dd.lo(), lead.value());
        let m = (n + 3) as f64;
        let sum_rounding = 2.0 * m * EPS * EPS * terms;
        let g = self.solver_error;
        let solve_error =
            norm_a * (self.remainder_norm * g / (1.0 - g) + self.inverse_norm * self.floor_norm);
        let mut rounding =
            self.f64_rounding_big(q) + rounding_rest + sum_rounding + spacing(value) * 0.5;
        let mut bound = lead.abs() + lead_rounding + solve_error + rounding;
        if bound + quantization_of(self, value) > self.tolerance() && !self.big.is_empty() {
            // The `f64` evaluation cannot resolve this query to the tolerance (weights of `1e8` with `ε` of
            // rounding each, a kernel near zero): the nodes that carry the weights are evaluated in double-double
            // and the `f64` sum is corrected by the difference; the rounding of the kernel is then its floor for
            // those nodes and the bound above for the others. Only the queries that need it.
            let (exact, floor) = self.dd_terms(&self.big, qdd);
            // Added in double-double and rounded once: the rounding of the result, which the bound carries.
            let corrected_dd = dd::add(exact, value_rest);
            let corrected = corrected_dd.hi() + corrected_dd.lo();
            rounding = floor + rounding_rest + sum_rounding + spacing(corrected) * 0.5;
            let corrected_bound = lead.abs() + lead_rounding + solve_error + rounding;
            if corrected_bound + quantization_of(self, corrected) <= self.tolerance() {
                value = corrected;
                bound = corrected_bound;
            } else if self.big.len() < n {
                // Still above: the whole sum in double-double.
                let all: Vec<usize> = (0..n).collect();
                let (exact, floor) = self.dd_terms(&all, qdd);
                let mut acc = exact;
                for (k, h) in [dd::Dd::ONE, hats[0], hats[1]].iter().enumerate() {
                    acc = dd::add(
                        acc,
                        dd::mul(dd::Dd(self.weights[n + k], self.weights_lo[n + k]), *h),
                    );
                }
                value = acc.hi() + acc.lo();
                rounding = floor + m * 1.0e-31 * terms + sum_rounding + spacing(value) * 0.5;
                bound = lead.abs() + lead_rounding + solve_error + rounding;
            }
        }
        let bound = bound + quantization_of(self, value);
        Some((value, bound))
    }

    /// The `f64` rounding bound of the nodes of [`Spline::big`] at `q` (they are left out of the per-query sum of
    /// the others, so that it can be kept when they move to double-double).
    fn f64_rounding_big(&self, q: [f64; 2]) -> f64 {
        self.big
            .iter()
            .map(|&i| {
                let (phi, r, lnr) = kernel_tps_parts(self.xy[i], q);
                kernel_rounding_bound(r, lnr, phi)
                    * (self.weights[i].abs() + self.weights_lo[i].abs())
            })
            .sum()
    }

    /// `Σ wᵢ·φ(|pᵢ − q|)` over `indices` in double-double from the exact coordinates, with the bound of its
    /// rounding: the floor of the kernel per term ([`DD_FLOOR_ABS`], [`DD_FLOOR_REL`]).
    fn dd_terms(&self, indices: &[usize], qdd: [dd::Dd; 2]) -> (dd::Dd, f64) {
        let point = |i: usize| {
            [
                dd::Dd(self.xy[i][0], self.xy_lo[i][0]),
                dd::Dd(self.xy[i][1], self.xy_lo[i][1]),
            ]
        };
        let mut acc = dd::Dd::ZERO;
        let mut floor = 0.0_f64;
        for &i in indices {
            let phi = dd::kernel(point(i), qdd);
            acc = dd::add(
                acc,
                dd::mul(dd::Dd(self.weights[i], self.weights_lo[i]), phi),
            );
            let phi_abs = phi.hi().abs() + phi.lo().abs();
            floor += (self.weights[i].abs() + self.weights_lo[i].abs())
                * (DD_FLOOR_ABS + DD_FLOOR_REL * phi_abs);
        }
        (acc, floor)
    }
}

/// The quantization of the result `value_shift + value_scale·value` in the scaled units: the scale is a power of
/// two, so only the sum can round, and only when the spline is not zero.
fn quantization_of(s: &Spline, value: f64) -> f64 {
    if value == 0.0 {
        0.0
    } else {
        spacing(s.value_shift + s.value_scale * value) / (2.0 * s.value_scale)
    }
}

/// The system of the thin plate spline, as `scipy.interpolate.RBFInterpolator` builds it: the kernel matrix with the
/// polynomial of degree 1 in the shifted and scaled domain, `smoothing = 0`. **A small residual does not bound the
/// forward error** (E20e §3, E20f §2, E20h), so the solution comes with an estimate of it at every query
/// ([`Spline::bound`]), and the spline is refused where the estimate exceeds [`TPS_TOLERANCE`] of the data range:
/// at the nodes when the model is built ([`PoreGridModel::tps_check_nodes`]), at the query otherwise. Never a value.
///
/// **The values are centered and scaled** by `value_shift = (min + max)/2` and `value_scale`, a power of two not
/// below the range. The spline is affine in the values (a constant is in the polynomial space), so this changes
/// nothing in exact arithmetic, and it removes the origin and the units of the values from everything that is
/// compared with the tolerance: the old bound carried `8ε·|w_n| ≈ 8ε·1000` for a head of `1000 ± 0.0005 m`, more
/// than `1e-9` of its range, and refused a well-conditioned plane. The quantization of the result is part of the
/// estimate: a range of `1e-6` at a level of `1000` cannot be resolved to `1e-9` of the range by an `f64`, and the
/// grid is refused when it is built, with that reason.
///
/// **The solve.** The matrix is assembled twice (1), factored by LU with partial pivoting, and corrected twice with
/// exact residuals (2); the estimates `g` and `‖M⁻¹‖₁` and the perturbation `E` close the estimate (3):
///
/// 1. The `f64` kernel gives the matrix that the factorization solves; the same kernel to double-double accuracy
///    ([`dd::kernel`], from the exact differences of the coordinates) gives the low parts that are kept. **A pair
///    of distinct points at `r = 1` has an `f64` kernel of exactly zero** (`ln 1 = 0`) and a low part of `1e-16`:
///    the low part is kept for every pair but the diagonal, never tested against the high part.
/// 2. `x₀ = LU⁻¹b`; `r₀ = b − M·x₀` is computed exactly from both matrices ([`tps_apply_exact`]) and kept in
///    double-double (`(rhs − sum) − low`, never rounded to one `f64` before the next use: the second residual is
///    `r₁ = r₀ − M·d₀` of the double-double `r₀`, which is where the floor of the first one would be lost).
///    `d₀ = LU⁻¹r₀`, `x₁ = x₀ ⊕ d₀`, `r₁`, `d₁`, `x₂ = x₁ ⊕ d₁`, `r₂`, and the remainder `d₂ = LU⁻¹r₂`. The
///    model is refused when the first correction is comparable to the solution, or when the second does not
///    contract, which contradicts `g < 1/2`.
/// 3. `g = μ̂·5γₘ·‖|L|‖∞·‖|U|‖∞` bounds `‖I − LU⁻¹M‖∞` with `μ̂ = ‖M⁻¹‖₁` estimated and the standard bound of
///    the factorization and the solves (`|ΔM| ≤ 5γₘ|L||U|`, `γₘ = mε/(1 − mε)`), the norms measured from the
///    factors; it is pessimistic by the `m` of `γₘ` on large grids, which the tests measure;
///    `‖M⁻¹‖₁` is Hager–Higham's estimate ([`estimate_inverse_norm_1`]), which never exceeds the norm up to the
///    accuracy of the factorization and is a lower bound otherwise. The model is refused when the estimate fails
///    (infinite), when `κ̂ε > 1/2`, or when `g ≥ 1/2`.
///
/// **What this is not.** It is not a proof for every matrix: Hager–Higham can underestimate `‖M⁻¹‖₁`, and `g` is
/// only as good as that estimate. The terms that depend on them are at the floor of the computation, so the
/// decision is insensitive to the underestimate wherever those terms are far below the tolerance, and the nodes
/// check the estimate where the answer is known; the evidence that the estimate holds where it is used is the
/// comparison with the exact spline at 100 digits of every grid in the tests.
fn tps_solve(xy: &[[f64; 2]], points: &[[f64; 3]], id: &str) -> Result<Kernel, String> {
    // Translate first, then uniformly scale by a power of two so that the kernel matrix reflects the grid span rather
    // than its distance from the origin. The differences with the origin are exact (kept as double-double).
    let origin = xy[0];
    let mut span = xy.iter().fold(0.0_f64, |v, p| {
        v.max((p[0] - origin[0]).abs())
            .max((p[1] - origin[1]).abs())
    });
    let mut factor = 1.0_f64;
    while span < 0.5 {
        span *= 2.0;
        factor *= 2.0;
    }
    while span >= 1.0 {
        span *= 0.5;
        factor *= 0.5;
    }
    let (xy, xy_lo): (Vec<[f64; 2]>, Vec<[f64; 2]>) = xy
        .iter()
        .map(|p| {
            let (dx, ex) = exact::two_sum(p[0], -origin[0]);
            let (dy, ey) = exact::two_sum(p[1], -origin[1]);
            ([dx * factor, dy * factor], [ex * factor, ey * factor])
        })
        .unzip();
    let xy = xy.as_slice();
    let n = xy.len();
    let m = n + 3;
    let (shift, scale) = tps_domain(xy);
    // The polynomial block from the exact differences with the origin (`xy + xy_lo`), as the query computes it
    // ([`Spline::bound`]): dropping `xy_lo` here perturbed the block of the system the weights solve, and the
    // spline then differed from the exact one by that perturbation times the distance of the query (E20k §2).
    let hats: Vec<[dd::Dd; 2]> = xy
        .iter()
        .zip(&xy_lo)
        .map(|(p, lo)| {
            let hat = |k: usize| dd::domain_coordinate(dd::Dd(p[k], lo[k]), shift[k], scale[k]);
            [hat(0), hat(1)]
        })
        .collect();
    // The values, centered and scaled.
    let (vmin, vmax) = points
        .iter()
        .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), p| {
            (lo.min(p[2]), hi.max(p[2]))
        });
    let range = vmax - vmin;
    if !range.is_finite() {
        return Err(format!(
            "la grilla '{id}': el rango de los valores de la spline ({vmin:e} a {vmax:e}) desborda f64"
        ));
    }
    // The halves are added, not the sum halved: `vmin + vmax` overflows for data near `±f64::MAX` that is finite
    // and has a finite range, and the grid was then refused as a singular system (E20k §3).
    let value_shift = 0.5 * vmin + 0.5 * vmax;
    let value_scale = if range > 0.0 {
        pow2_at_least(range)
    } else if vmin != 0.0 {
        pow2_at_least(vmin.abs())
    } else {
        1.0
    };
    let scaled_range = range / value_scale;
    if range == 0.0 {
        // Constant data: the spline is the constant, exactly, and nothing has to be solved.
        return Ok(Kernel::Tps(Box::new(Spline {
            weights: vec![0.0; m],
            weights_lo: vec![0.0; m],
            remainder: vec![0.0; m],
            remainder_norm: 0.0,
            solver_error: 0.0,
            inverse_norm: 0.0,
            floor_norm: 0.0,
            value_shift: vmin,
            value_scale,
            scaled_range: 0.0,
            shift,
            scale,
            origin,
            factor,
            xy: xy.to_vec(),
            xy_lo,
            big: Vec::new(),
            is_big: vec![false; n],
        })));
    }
    let tolerance = TPS_TOLERANCE * scaled_range;
    let spacing_data = spacing(vmax.abs().max(vmin.abs()));
    if spacing_data / (2.0 * value_scale) > tolerance {
        return Err(format!(
            "la grilla '{id}': la precisión de {TPS_TOLERANCE:e} veces el rango de los valores ({range:e}) está por debajo de la resolución de f64 en el nivel de los valores (espaciado {spacing_data:e}): cambia de unidades o usa tin"
        ));
    }
    // The matrix in f64 (what the factorization solves) and the low parts of the kernel (what the residual needs).
    let mut a = vec![0.0_f64; m * m];
    let mut low = vec![0.0_f64; n * (n + 1) / 2];
    let point = |i: usize| [dd::Dd(xy[i][0], xy_lo[i][0]), dd::Dd(xy[i][1], xy_lo[i][1])];
    for i in 0..n {
        for j in i..n {
            let hi = kernel_tps(xy[i], xy[j]);
            a[i * m + j] = hi;
            a[j * m + i] = hi;
            low[tri(i, j, n)] = if i == j {
                0.0
            } else {
                dd::kernel(point(i), point(j)).minus_f64(hi)
            };
        }
        a[i * m + n] = 1.0;
        a[n * m + i] = 1.0;
        for k in 0..2 {
            let h = hats[i][k].hi();
            a[i * m + n + 1 + k] = h;
            a[(n + 1 + k) * m + i] = h;
        }
    }
    let norm_a = (0..m)
        .map(|j| (0..m).map(|i| a[i * m + j].abs()).sum::<f64>())
        .fold(0.0_f64, f64::max);
    // The centered and scaled values, as double-double numbers `(hi, lo)`. `v − value_shift` is not an `f64` in
    // general (a pressure of `0.1` against a center of `50`), and its rounding is a perturbation of the right-hand
    // side that no residual sees, because the residual is taken against the rounded vector: with nearly collinear
    // data the polynomial domain amplifies it by `|q/dy|` in the extrapolation (E20k §1). The difference is
    // The difference is exact (`two_sum`), and the scale is a power of two, so the division is also exact unless one
    // part falls in the subnormal range, where it loses bits (finite extreme data, e.g. a node at `1e-320` next to
    // values near `1e308`); the D01 review found no accepted value outside the tolerance because of this.
    let (rhs, rhs_lo): (Vec<f64>, Vec<f64>) = points
        .iter()
        .map(|p| {
            let (hi, lo) = exact::two_sum(p[2], -value_shift);
            (hi / value_scale, lo / value_scale)
        })
        .chain([(0.0, 0.0); 3])
        .unzip();
    let undetermined = |why: &str| {
        format!("la grilla '{id}': el sistema de la spline está mal condicionado ({why})")
    };
    let piv = lu_factor(&mut a, m).map_err(|why| format!("la grilla '{id}': {why}"))?;
    let solve = |b: &[f64]| -> Result<Vec<f64>, String> {
        let mut x = b.to_vec();
        lu_solve_factored(&a, &piv, &mut x, m).map_err(|why| format!("la grilla '{id}': {why}"))?;
        Ok(x)
    };
    let norm_inf = |v: &[f64]| v.iter().fold(0.0_f64, |s, t| s.max(t.abs()));
    let finite = |v: &[f64]| v.iter().all(|t| t.is_finite());
    let x0 = solve(&rhs)?;
    if !finite(&x0) {
        return Err(undetermined("la solución no es finita"));
    }
    // The residuals as double-double numbers `(hi, lo)`, never rounded to one `f64` before their next use; the
    // factorization solves with them as one `f64` (`hi + lo`): when the high part is zero the low part is the whole
    // residual, and it is what the correction has to remove.
    let as_f64 = |r: &[(f64, f64)]| r.iter().map(|v| v.0 + v.1).collect::<Vec<_>>();
    let ax = tps_apply_exact(xy, &low, &hats, &x0, n);
    let r0: Vec<(f64, f64)> = (0..m)
        .map(|i| {
            let (s, e) = exact::two_sum(rhs[i], -ax[i].0);
            (s, (e + rhs_lo[i]) - ax[i].1)
        })
        .collect();
    if !finite(&as_f64(&r0)) {
        return Err(undetermined("el residuo del sistema no es finito"));
    }
    let d0 = solve(&as_f64(&r0))?;
    let (norm_x0, norm_d0) = (norm_inf(&x0), norm_inf(&d0));
    if !finite(&d0) || norm_d0 > 0.5 * norm_x0 {
        return Err(undetermined(&format!(
            "la corrección de la solución es comparable a ella: {norm_d0:e} frente a {norm_x0:e}"
        )));
    }
    let (x1, x1_lo) = add_dd(&x0, &d0);
    let ad0 = tps_apply_exact(xy, &low, &hats, &d0, n);
    let r1: Vec<(f64, f64)> = (0..m)
        .map(|i| {
            let (s, e) = exact::two_sum(r0[i].0, -ad0[i].0);
            (s, e + r0[i].1 - ad0[i].1)
        })
        .collect();
    let d1 = solve(&as_f64(&r1))?;
    let norm_d1 = norm_inf(&d1);
    // With exact residuals the second correction contracts by `‖G‖` (plus the floor `κ̂ε²`): a correction that does
    // not shrink contradicts `g < 1/2` below and no estimate can be trusted.
    if !finite(&d1) || norm_d1 > 0.5 * norm_d0 {
        return Err(undetermined(&format!(
            "el refinamiento no converge: {norm_d1:e} tras una corrección de {norm_d0:e}"
        )));
    }
    let (weights, weights_lo) = add_dd_lo(&x1, &x1_lo, &d1);
    let ad1 = tps_apply_exact(xy, &low, &hats, &d1, n);
    let r2: Vec<(f64, f64)> = (0..m)
        .map(|i| {
            let (s, e) = exact::two_sum(r1[i].0, -ad1[i].0);
            (s, e + r1[i].1 - ad1[i].1)
        })
        .collect();
    let remainder = solve(&as_f64(&r2))?;
    let remainder_norm = norm_inf(&remainder);
    if !finite(&remainder) {
        return Err(undetermined("el residuo del sistema no es finito"));
    }
    // The condition number: a failure to estimate it is a refusal, never a condition of zero.
    let inverse_norm = estimate_inverse_norm_1(&a, &piv, m);
    let kappa = norm_a * inverse_norm;
    let contraction = kappa * EPS;
    if !(contraction.is_finite() && contraction <= 0.5) {
        return Err(undetermined(&format!(
            "número de condición estimado κ₁ ≈ {kappa:.3e} con {n} puntos"
        )));
    }
    // `‖I − LU⁻¹M‖∞ ≤ ‖M⁻¹‖∞·‖ΔM‖∞` with `|ΔM| ≤ 5γₘ|L||U|` (the factorization and the two triangular solves) and
    // the norms of `|L|` and `|U|` measured from the factors.
    let norm_l = (0..m)
        .map(|i| (0..i).map(|j| a[i * m + j].abs()).sum::<f64>() + 1.0)
        .fold(0.0_f64, f64::max);
    let norm_u = (0..m)
        .map(|i| (i..m).map(|j| a[i * m + j].abs()).sum::<f64>())
        .fold(0.0_f64, f64::max);
    let gamma_m = m as f64 * EPS / (1.0 - m as f64 * EPS);
    let rigorous = inverse_norm * 5.0 * gamma_m * norm_l * norm_u;
    // The rigorous bound carries `γₘ = mε`, the worst case of `m` stages of elimination adding up: beyond a thousand
    // points it exceeds `1/2` for `κ > 1e9` on grids that the refinement resolves to `1e-13` of the range. When it
    // does, the contraction that the refinement was observed to make, `‖d₁‖∞/‖d₀‖∞`, is the estimate of `‖G‖`
    // instead: it is the usual practice (`κ̂ε`, measured on this system) and not a proof, since `G` can act
    // otherwise in other directions. A correction already at the rounding floor of the solve (`8ε·‖x₀‖`) says
    // that the solve is accurate to `8ε`, and that is the estimate used then.
    let observed = if norm_d0 > 8.0 * EPS * norm_x0 {
        norm_d1 / norm_d0
    } else {
        8.0 * EPS
    };
    let solver_error = if rigorous < 0.5 { rigorous } else { observed };
    if !(solver_error.is_finite() && solver_error < 0.5) {
        return Err(undetermined(&format!(
            "la factorización no resuelve el sistema con precisión suficiente (‖I − LU⁻¹M‖: cota {rigorous:.3e}, contracción observada {observed:.3e})"
        )));
    }
    // The nodes whose weights carry the evaluation error: by descending `|w|`, until the `f64` rounding of the
    // others (`δφ ≤ 40ε` for `r ≤ 1`, from [`kernel_rounding_bound`]) is below a quarter of the tolerance.
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&i, &j| {
        (weights[j].abs() + weights_lo[j].abs())
            .partial_cmp(&(weights[i].abs() + weights_lo[i].abs()))
            .unwrap()
    });
    let budget = tolerance / (4.0 * 40.0 * EPS);
    let mut rest: f64 = order
        .iter()
        .map(|&i| weights[i].abs() + weights_lo[i].abs())
        .sum();
    let mut big = Vec::new();
    while rest > budget && big.len() < n {
        let i = order[big.len()];
        rest -= weights[i].abs() + weights_lo[i].abs();
        big.push(i);
    }
    let mut is_big = vec![false; n];
    for &i in &big {
        is_big[i] = true;
    }
    let floor_norm = floor_norm_of(xy, &weights);
    Ok(Kernel::Tps(Box::new(Spline {
        weights,
        weights_lo,
        remainder,
        remainder_norm,
        solver_error,
        inverse_norm,
        floor_norm,
        value_shift,
        value_scale,
        scaled_range,
        shift,
        scale,
        origin,
        factor,
        xy: xy.to_vec(),
        xy_lo,
        big,
        is_big,
    })))
}

/// The perturbation of the double-double floor applied to the weights: `‖E·x‖∞`, with `E` on the kernel block,
/// `|Eᵢⱼ| ≤ DD_FLOOR_ABS + DD_FLOOR_REL·|Mᵢⱼ|` and `M` the kernel matrix **as assembled** (before the factorization:
/// the array that holds `M` holds `L` and `U` afterwards, with permuted rows, and an earlier version read those, E20k
/// §3). It is recomputed from the coordinates, with the symmetry, instead of keeping a copy of the matrix.
fn floor_norm_of(xy: &[[f64; 2]], weights: &[f64]) -> f64 {
    let n = xy.len();
    let mut rows = vec![0.0_f64; n];
    for i in 0..n {
        rows[i] += DD_FLOOR_ABS * weights[i].abs();
        for j in i + 1..n {
            let e = DD_FLOOR_ABS + DD_FLOOR_REL * kernel_tps(xy[i], xy[j]).abs();
            rows[i] += e * weights[j].abs();
            rows[j] += e * weights[i].abs();
        }
    }
    rows.into_iter().fold(0.0_f64, f64::max)
}

/// `a + b` of two `f64` vectors as double-double (`hi`, `lo`): the sums are exact.
fn add_dd(a: &[f64], b: &[f64]) -> (Vec<f64>, Vec<f64>) {
    a.iter().zip(b).map(|(x, y)| exact::two_sum(*x, *y)).unzip()
}

/// `(a + a_lo) + b` as double-double: the sum of the high parts is exact and the low parts are added to its error
/// (rounded, which is `ε²` of the result).
fn add_dd_lo(a: &[f64], a_lo: &[f64], b: &[f64]) -> (Vec<f64>, Vec<f64>) {
    a.iter()
        .zip(a_lo)
        .zip(b)
        .map(|((x, xl), y)| {
            let (s, e) = exact::two_sum(*x, *y);
            (s, e + xl)
        })
        .unzip()
}

/// The shift and the scale of the polynomial domain of the spline, as SciPy builds them from the coordinates.
fn tps_domain(xy: &[[f64; 2]]) -> ([f64; 2], [f64; 2]) {
    let mut mins = [f64::INFINITY; 2];
    let mut maxs = [f64::NEG_INFINITY; 2];
    for p in xy {
        for k in 0..2 {
            mins[k] = mins[k].min(p[k]);
            maxs[k] = maxs[k].max(p[k]);
        }
    }
    let shift = [(maxs[0] + mins[0]) / 2.0, (maxs[1] + mins[1]) / 2.0];
    let mut scale = [(maxs[0] - mins[0]) / 2.0, (maxs[1] - mins[1]) / 2.0];
    for s in &mut scale {
        if *s == 0.0 {
            *s = 1.0;
        }
    }
    (shift, scale)
}

/// LU factorization with partial pivoting, in place: `a` (row-major `n × n`) becomes `L` (unit lower) below the
/// diagonal and `U` on and above it. Returns the pivot of every step: the row exchanged with row `k`. `Err` when a
/// pivot is zero or not finite (a singular matrix).
fn lu_factor(a: &mut [f64], n: usize) -> Result<Vec<usize>, &'static str> {
    let mut piv = vec![0_usize; n];
    for k in 0..n {
        let mut pivot_row = k;
        let mut best = a[k * n + k].abs();
        for i in k + 1..n {
            let v = a[i * n + k].abs();
            if v > best {
                best = v;
                pivot_row = i;
            }
        }
        if !best.is_finite() || best <= 0.0 {
            return Err("el sistema de la spline es singular");
        }
        piv[k] = pivot_row;
        if pivot_row != k {
            for j in 0..n {
                a.swap(k * n + j, pivot_row * n + j);
            }
        }
        let pivot = a[k * n + k];
        for i in k + 1..n {
            let f = a[i * n + k] / pivot;
            a[i * n + k] = f;
            if f != 0.0 {
                for j in k + 1..n {
                    a[i * n + j] -= f * a[k * n + j];
                }
            }
        }
    }
    Ok(piv)
}

/// Solves `A·x = b` in place with the factorization of [`lu_factor`] (`P·A = L·U`): every pivot is applied to `b`
/// first, in order (`P·b`), then `L` (the multipliers are the ones of the final permutation), then `U`.
fn lu_solve_factored(
    a: &[f64],
    piv: &[usize],
    b: &mut [f64],
    n: usize,
) -> Result<(), &'static str> {
    for (k, &p) in piv.iter().enumerate() {
        if p != k {
            b.swap(k, p);
        }
    }
    for k in 0..n {
        for i in k + 1..n {
            let f = a[i * n + k];
            if f != 0.0 {
                b[i] -= f * b[k];
            }
        }
    }
    for k in (0..n).rev() {
        let mut s = b[k];
        for j in k + 1..n {
            s -= a[k * n + j] * b[j];
        }
        let d = a[k * n + k];
        if d == 0.0 || !d.is_finite() {
            return Err("el sistema de la spline es singular");
        }
        b[k] = s / d;
    }
    if b.iter().any(|v| !v.is_finite()) {
        return Err("el sistema de la spline es singular");
    }
    Ok(())
}

/// Solves `Aᵀ·x = b` in place with the factorization: `A = Pᵀ·L·U`, so `Aᵀ = Uᵀ·Lᵀ·P`; `Uᵀ` is lower (forward),
/// `Lᵀ` is upper and unit (backward), and `P` is undone by applying the pivots in reverse.
fn lu_solve_transposed(a: &[f64], piv: &[usize], b: &mut [f64], n: usize) {
    for k in 0..n {
        let mut s = b[k];
        for j in 0..k {
            s -= a[j * n + k] * b[j];
        }
        b[k] = s / a[k * n + k];
    }
    for k in (0..n).rev() {
        let mut s = b[k];
        for j in k + 1..n {
            s -= a[j * n + k] * b[j];
        }
        b[k] = s;
    }
    for (k, &p) in piv.iter().enumerate().rev() {
        if p != k {
            b.swap(k, p);
        }
    }
}

/// Hager–Higham's estimate of `‖A⁻¹‖₁` with the factorization (Higham, *ASNA*, algorithm 15.4; the estimator of
/// LAPACK's `dgecon`). Every iterate is `‖A⁻¹x‖₁` for a unit `x`, so the result never exceeds the true norm up to
/// the accuracy of the factorization; it can be below it, by less than a factor of two on the spline matrices of the
/// tests and by more on adversarial ones. The alternating vector of the second stage is the safeguard against that
/// (as in LAPACK's `dlacon`, it runs once however the iterates ended), not a proof. **A solve that fails or is not
/// finite gives `f64::INFINITY`**: a failure to estimate is never a condition of zero.
fn estimate_inverse_norm_1(a: &[f64], piv: &[usize], n: usize) -> f64 {
    let solve = |x: Vec<f64>, transposed: bool| -> Option<Vec<f64>> {
        let mut z = x;
        if transposed {
            lu_solve_transposed(a, piv, &mut z, n);
        } else {
            lu_solve_factored(a, piv, &mut z, n).ok()?;
        }
        z.iter().all(|v| v.is_finite()).then_some(z)
    };
    let norm1 = |z: &[f64]| z.iter().map(|v| v.abs()).sum::<f64>();
    let argmax = |z: &[f64]| {
        z.iter()
            .enumerate()
            .fold((0_usize, 0.0_f64), |best, (i, v)| {
                if v.abs() > best.1 { (i, v.abs()) } else { best }
            })
            .0
    };
    let signs = |z: &[f64]| -> Vec<f64> {
        z.iter()
            .map(|v| if *v >= 0.0 { 1.0 } else { -1.0 })
            .collect()
    };
    let mut x = vec![1.0 / n as f64; n];
    let mut est = 0.0_f64;
    let mut j_old = 0_usize;
    let mut converged = false;
    for k in 0..6 {
        let Some(z) = solve(x.clone(), false) else {
            return f64::INFINITY;
        };
        let e = norm1(&z);
        if !e.is_finite() {
            return f64::INFINITY;
        }
        if e <= est {
            converged = true;
            break;
        }
        est = e;
        let Some(z) = solve(signs(&z), true) else {
            return f64::INFINITY;
        };
        let j = argmax(&z);
        if k > 0 && j == j_old {
            converged = true;
            break;
        }
        j_old = j;
        x = vec![0.0; n];
        x[j] = 1.0;
    }
    let _ = converged;
    if n > 1 {
        // The alternating vector `(−1)ⁱ⁺¹·(1 + (i − 1)/(n − 1))`, then the same three steps once. It runs whether
        // or not the iterates converged: a cycle of the iterates (`j == j_old`) is not evidence that the largest
        // column was found (on a block matrix with a near-null mode in its last coordinates the cycle is trivial
        // and misses it by `1/ε`).
        // Of unit 1-norm, so that every iterate stays a lower bound of the norm.
        let alternating: Vec<f64> = (0..n)
            .map(|i| {
                let v = 1.0 + i as f64 / (n as f64 - 1.0);
                if i % 2 == 0 { v } else { -v }
            })
            .collect();
        let norm = alternating.iter().map(|v| v.abs()).sum::<f64>();
        x = alternating.iter().map(|v| v / norm).collect();
        let Some(z) = solve(x, false) else {
            return f64::INFINITY;
        };
        let e = norm1(&z);
        if !e.is_finite() {
            return f64::INFINITY;
        }
        if e > est {
            est = e;
            let Some(z) = solve(signs(&z), true) else {
                return f64::INFINITY;
            };
            let mut e_j = vec![0.0; n];
            e_j[argmax(&z)] = 1.0;
            let Some(z) = solve(e_j, false) else {
                return f64::INFINITY;
            };
            let e = norm1(&z);
            if !e.is_finite() {
                return f64::INFINITY;
            }
            est = est.max(e);
        }
    }
    est
}

/// Double-double arithmetic (`hi + lo`, 106 significant bits) for the kernel of the spline, built on the error-free
/// transformations of [`exact`]. Every result is normalized (`|lo| ≤ ulp(hi)/2`) and accurate to `ε²` relative.
mod dd {
    use super::exact::{two_product, two_sum};

    /// A double-double number `hi + lo`.
    #[derive(Debug, Clone, Copy, PartialEq)]
    pub(super) struct Dd(pub(super) f64, pub(super) f64);

    impl Dd {
        pub(super) const ZERO: Dd = Dd(0.0, 0.0);
        pub(super) const ONE: Dd = Dd(1.0, 0.0);
        pub(super) fn new(hi: f64, lo: f64) -> Dd {
            let s = hi + lo;
            Dd(s, lo - (s - hi))
        }
        pub(super) fn hi(self) -> f64 {
            self.0
        }
        pub(super) fn lo(self) -> f64 {
            self.1
        }
        /// The nearest `f64` (the tests compare with it).
        #[cfg(test)]
        pub(super) fn to_f64(self) -> f64 {
            self.0 + self.1
        }
        /// The low part relative to an `f64` value: `self − b`, when `b` is the nearest `f64` to `self`.
        pub(super) fn minus_f64(self, b: f64) -> f64 {
            let (x, y) = two_sum(self.0, -b);
            x + (y + self.1)
        }
    }

    /// `ln 2` to double-double accuracy.
    const LN2: Dd = Dd(std::f64::consts::LN_2, 2.3190468138462996e-17);
    /// `1/(2i + 1)` for `i = 0..11`, to double-double accuracy (the coefficients of the series of [`ln`]).
    const ODD_RECIPROCAL: [Dd; 11] = [
        Dd(1.0, 0.0),
        Dd(0.3333333333333333, 1.850371707708594e-17),
        Dd(0.2, -1.1102230246251566e-17),
        Dd(0.14285714285714285, 7.93016446160826e-18),
        Dd(0.1111111111111111, 6.1679056923619804e-18),
        Dd(0.09090909090909091, -2.523234146875356e-18),
        Dd(0.07692307692307693, -4.270088556250602e-18),
        Dd(0.06666666666666667, 9.251858538542971e-19),
        Dd(0.058823529411764705, 8.163404592832033e-19),
        Dd(0.05263157894736842, 2.921639538487254e-18),
        Dd(0.047619047619047616, 2.64338815386942e-18),
    ];

    pub(super) fn add(a: Dd, b: Dd) -> Dd {
        let (s1, s2) = two_sum(a.0, b.0);
        let (t1, t2) = two_sum(a.1, b.1);
        let s2 = s2 + t1;
        let (s1, s2) = {
            let s = s1 + s2;
            (s, s2 - (s - s1))
        };
        Dd::new(s1, s2 + t2)
    }

    pub(super) fn neg(a: Dd) -> Dd {
        Dd(-a.0, -a.1)
    }

    pub(super) fn sub(a: Dd, b: Dd) -> Dd {
        add(a, neg(b))
    }

    /// `a · b`: the leading product is exact, the cross terms are rounded at the `ε²` level.
    pub(super) fn mul(a: Dd, b: Dd) -> Dd {
        let (p1, p2) = two_product(a.0, b.0);
        Dd::new(p1, p2 + a.0 * b.1 + a.1 * b.0)
    }

    /// `a · 2^k`, exact (the results stay in the normal range here).
    fn scale_pow2(a: Dd, b: f64) -> Dd {
        Dd(a.0 * b, a.1 * b)
    }

    /// `a · b` with `b` in `f64`.
    pub(super) fn mul_f64(a: Dd, b: f64) -> Dd {
        let (p1, p2) = two_product(a.0, b);
        Dd::new(p1, p2 + a.1 * b)
    }

    /// `(a − s)/t` with `a` in double-double and `s`, `t` in `f64`: the coordinate of the polynomial domain of the
    /// spline. The system and the query both use it, so that the polynomial block of the matrix and the row of the
    /// query are the same function of the exact coordinates (E20k §2).
    pub(super) fn domain_coordinate(a: Dd, s: f64, t: f64) -> Dd {
        div(sub(a, Dd(s, 0.0)), Dd(t, 0.0))
    }

    /// `a / b` by three divisions (the QD library's accurate quotient).
    pub(super) fn div(a: Dd, b: Dd) -> Dd {
        let q1 = a.0 / b.0;
        let mut r = sub(a, mul_f64(b, q1));
        let q2 = r.0 / b.0;
        r = sub(r, mul_f64(b, q2));
        let q3 = r.0 / b.0;
        let (h, l) = {
            let s = q1 + q2;
            (s, q2 - (s - q1))
        };
        Dd::new(h, l + q3)
    }

    /// `√a` for `a ≥ 0`: the `f64` root, corrected by the exact residual of its square, normalized.
    pub(super) fn sqrt(a: Dd) -> Dd {
        if a.0 == 0.0 {
            return Dd::ZERO;
        }
        let x = a.0.sqrt();
        let (p1, p2) = two_product(x, x);
        let r = sub(a, Dd(p1, p2));
        Dd::new(x, (r.0 + r.1) / (2.0 * x))
    }

    /// `2^k` exactly, for `k` in the range of the exponents of `f64`.
    fn pow2(k: i32) -> f64 {
        if k >= -1022 {
            f64::from_bits(((k + 1023) as u64) << 52)
        } else {
            f64::from_bits(1_u64 << (k + 1074))
        }
    }

    /// `ln a` for a positive normal `a`, to `ε²` relative (to `1e-32` absolute near `a = 1`): `a = 2^k·m` with
    /// `m ∈ [1, 2)`, `ln m = 16·atanh(z)` with `z = (m^{1/8} − 1)/(m^{1/8} + 1)`, `|z| ≤ 0.044`, and the series
    /// of `atanh` truncated after eleven terms (the twelfth is below `2e-33`).
    pub(super) fn ln(a: Dd) -> Dd {
        let k = ((a.0.to_bits() >> 52) & 0x7ff) as i32 - 1023;
        // A power of two scales exactly, and `two_product` would overflow in its split at `2^±1000`.
        let m = scale_pow2(a, pow2(-k));
        let v = sqrt(sqrt(sqrt(m)));
        let z = div(sub(v, Dd::ONE), add(v, Dd::ONE));
        let z2 = mul(z, z);
        let mut term = z;
        let mut sum = z;
        for r in ODD_RECIPROCAL.iter().skip(1) {
            term = mul(term, z2);
            sum = add(sum, mul(term, *r));
        }
        add(mul_f64(LN2, k as f64), mul_f64(sum, 16.0))
    }

    /// `r²·ln r` with `r = |a − b|`, to `ε²` relative: the differences, the squares and the squares' sum are exact
    /// to `ε²`, and `ln` is [`ln`]. The coordinates are double-double (the exact differences with the origin), so
    /// the rounding of a far origin is part of this kernel and not of the matrix that the factorization solves.
    /// `0` when `a = b`.
    pub(super) fn kernel(a: [Dd; 2], b: [Dd; 2]) -> Dd {
        let (dx, dy) = (sub(a[0], b[0]), sub(a[1], b[1]));
        let u = add(mul(dx, dx), mul(dy, dy));
        if u.0 == 0.0 {
            return Dd::ZERO;
        }
        mul(mul_f64(u, 0.5), ln(u))
    }

    #[cfg(test)]
    mod tests {
        use super::super::{EPS, kernel_rounding_bound, kernel_tps, kernel_tps_parts};
        use super::*;

        /// The double-double kernel is the reference for the error bound of the `f64` one
        /// ([`kernel_rounding_bound`], used by [`Spline::bound`]) on random pairs, on pairs at `r = 1`
        /// (where the `f64` kernel is exactly zero and the bound is not), and on pairs very close together. At
        /// `r = 1` the low part is not zero: that is the pair whose low part the assembly used to drop.
        #[test]
        fn the_f64_kernel_stays_within_its_error_bound() {
            let mut seed = 0x0123_4567_89ab_cdef_u64;
            let mut next = move || {
                seed = seed
                    .wrapping_mul(6364136223846793005)
                    .wrapping_add(1442695040888963407);
                ((seed >> 11) as f64 / (1u64 << 53) as f64 - 0.5) * 2.0
            };
            let check = |a: [f64; 2], b: [f64; 2]| {
                let (phi, r, lnr) = kernel_tps_parts(a, b);
                let d = kernel(
                    [Dd(a[0], 0.0), Dd(a[1], 0.0)],
                    [Dd(b[0], 0.0), Dd(b[1], 0.0)],
                );
                let bound = kernel_rounding_bound(r, lnr, phi);
                assert!(
                    (d.to_f64() - phi).abs() <= bound,
                    "{a:?} {b:?}: {d:?} vs {phi:e} (bound {bound:e})"
                );
                assert!(d.lo().abs() <= EPS * (d.hi().abs() + 0.5), "{d:?}");
            };
            for _ in 0..20000 {
                let a = [next(), next()];
                let b = [next(), next()];
                check(a, b);
            }
            // Pairs at distance 1 (and around it), the ones where `ln r ≈ 0`.
            for k in -30..=30 {
                let dy = 1e-8 * (1.0 + k as f64 * 0.1);
                check([0.0, 0.0], [1.0, dy]);
                check([0.3, -0.4], [-0.1, 0.9 + dy]);
            }
            let at_one = kernel([Dd(0.0, 0.0), Dd(0.0, 0.0)], [Dd(1.0, 0.0), Dd(1e-8, 0.0)]);
            // The `f64` kernel is exactly zero there; the double-double one is not, and the low part that the
            // assembly keeps (`minus_f64` of the `f64` value) is the whole value.
            assert_eq!(kernel_tps([0.0, 0.0], [1.0, 1e-8]), 0.0);
            let whole = at_one.minus_f64(kernel_tps([0.0, 0.0], [1.0, 1e-8]));
            assert!(whole.abs() > 1e-17 && whole.abs() < 1e-15, "{at_one:?}");
            // Very close pairs.
            for e in [-300.0, -200.0, -100.0, -20.0] {
                let h = 10f64.powf(e);
                check([0.25, 0.25], [0.25 + h, 0.25]);
            }
        }

        /// `ln` against the `f64` logarithm on the whole normal range: the high part rounds to the `f64` value to
        /// within two ulps, and the double-double value is closer to the `f64` value than `ε` is.
        #[test]
        fn dd_ln_agrees_with_the_f64_logarithm() {
            for k in -1000..=1000 {
                let x = f64::from_bits((((k + 1023) as u64) << 52) | 0x0001_2345_6789_abcd);
                let l = x.ln();
                let d = ln(Dd(x, 0.0));
                assert!(
                    (d.hi() - l).abs() <= 2.0 * EPS * l.abs(),
                    "{k}: {d:?} vs {l:e}"
                );
                assert!((d.to_f64() - l).abs() <= EPS * l.abs());
            }
        }

        /// The identities of the logarithm to the square of `ε`, compared as double-double numbers: the absolute
        /// tolerance has a floor of one unit of logarithm, because `ln` has that absolute accuracy near `1`.
        #[test]
        fn dd_ln_satisfies_the_logarithm_identities_to_the_square_of_epsilon() {
            let check = |name: &str, d: Dd, scale: f64| {
                let tol = 1e-30 * scale.abs().max(1.0);
                assert!(d.0.abs() <= tol && d.1.abs() <= tol, "{name}: {d:?}");
            };
            let a = Dd(3.7, 1e-17);
            let b = Dd(0.21, -2e-18);
            let ab = mul(a, b);
            check(
                "ln(ab) = ln a + ln b",
                sub(ln(ab), add(ln(a), ln(b))),
                ln(ab).0,
            );
            check(
                "2 ln √a = ln a",
                sub(mul_f64(ln(sqrt(a)), 2.0), ln(a)),
                ln(a).0,
            );
            check("ln 1 = 0", ln(Dd(1.0, 0.0)), 1.0);
            // Near `1` the absolute accuracy is what matters: `ln(1 + 2^-52)` is `2^-52` to `ε²`.
            let one_plus = add(Dd::ONE, Dd(EPS, 0.0));
            let d = sub(ln(one_plus), Dd(EPS, 0.0));
            check("ln(1 + ε) = ε", d, 1.0);
        }

        /// `√` returns a normalized double-double number (`|lo| ≤ ulp(hi)/2`).
        #[test]
        fn dd_sqrt_is_normalized() {
            let cases = [
                Dd(1.0 + 2.220446049250313e-16, 1.1102230246251565e-16),
                Dd(0.9999999999999999, 0.0),
                Dd(12345.678, 9.1e-12),
            ];
            for a in cases {
                let r = sqrt(a);
                let ulp = f64::from_bits(r.hi().to_bits() + 1) - r.hi();
                assert!(r.lo().abs() <= ulp * 0.5, "{a:?} -> {r:?}");
            }
        }
    }
}

// -------------------------------------------------------------------------------------------------- the predicates

/// The exact sign of the geometric predicates, with Shewchuk's adaptive scheme (a filter of `f64` and, when the
/// filter cannot decide, expansion arithmetic). `0` means exactly collinear or exactly cocircular. The `try_*`
/// variants answer `None` when the arithmetic cannot be trusted (a non-finite product or a difference under
/// [`MIN_DIFF`]), so that a caller rejects the grid instead of deciding with a wrong sign.
mod exact {
    /// `2^-53`, the unit roundoff of `f64`.
    const EPS: f64 = 1.110_223_024_625_156_5e-16;
    /// Shewchuk's `ccwerrboundA`.
    const CCW_ERR: f64 = (3.0 + 16.0 * EPS) * EPS;
    /// Shewchuk's `iccerrboundA`.
    const ICC_ERR: f64 = (10.0 + 96.0 * EPS) * EPS;
    /// `2^-200`: for the degree-four expansion, requiring every nonzero subtraction component
    /// to exceed this threshold leaves room for products and their rounding residuals. This is a
    /// conservative safe domain, not a statement that every smaller coordinate is invalid.
    pub(super) const MIN_DIFF: f64 = 6.223_015_277_861_142e-61;

    /// Whether a difference can enter the exact arithmetic.
    fn safe(d: f64) -> bool {
        d == 0.0 || (d.abs() >= MIN_DIFF && d.is_finite())
    }

    /// Check every component, including the roundoff tail of a subtraction, before expansion arithmetic.
    fn safe_diff(a: f64, b: f64, minimum: f64) -> Option<Vec<f64>> {
        let d = diff(a, b);
        if d.iter()
            .all(|&v| v == 0.0 || (v.is_finite() && v.abs() >= minimum))
        {
            Some(d)
        } else {
            None
        }
    }
    const MIN_ORIENT: f64 = 3.2033329522929615e-145; // 2^-480

    /// The sign of the orientation of `(a, b, c)`: `1` when `c` is strictly to the left of `a → b`, `-1` when it is
    /// strictly to the right, `0` when the three are collinear. `None` when the arithmetic cannot be trusted.
    pub(super) fn try_orient2d(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> Option<i32> {
        let (acx, bcy, acy, bcx) = (a[0] - c[0], b[1] - c[1], a[1] - c[1], b[0] - c[0]);
        let det_left = acx * bcy;
        let det_right = acy * bcx;
        let det = det_left - det_right;
        let bound = CCW_ERR * (det_left.abs() + det_right.abs());
        if det.is_finite() && bound.is_finite() && bound >= f64::MIN_POSITIVE {
            if det > bound {
                return Some(1);
            }
            if -det > bound {
                return Some(-1);
            }
        }
        let left = product(
            &safe_diff(a[0], c[0], MIN_ORIENT)?,
            &safe_diff(b[1], c[1], MIN_ORIENT)?,
        );
        let right = product(
            &safe_diff(a[1], c[1], MIN_ORIENT)?,
            &safe_diff(b[0], c[0], MIN_ORIENT)?,
        );
        let e = sum(&left, &negate(&right));
        if e.iter().any(|x| !x.is_finite()) {
            return None;
        }
        Some(sign(&e))
    }

    /// The sign of the orientation of `(a, b, c)`, `0` when the arithmetic cannot be trusted (the tests use it in the
    /// safe domain).
    #[cfg(test)]
    pub(super) fn orient2d(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> i32 {
        try_orient2d(a, b, c).unwrap_or(0)
    }

    /// The orientation determinant as a value, evaluated from the expansion rather than the sign filter.
    /// Returns None when its expansion cannot be evaluated safely.
    pub(super) fn orient2d_value(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> Option<f64> {
        // Evaluate determinant magnitudes from expansions, not a sign filter.
        let left = product(
            &safe_diff(a[0], c[0], MIN_ORIENT)?,
            &safe_diff(b[1], c[1], MIN_ORIENT)?,
        );
        let right = product(
            &safe_diff(a[1], c[1], MIN_ORIENT)?,
            &safe_diff(b[0], c[0], MIN_ORIENT)?,
        );
        let v = approx(&sum(&left, &negate(&right)));
        if v.is_finite() { Some(v) } else { None }
    }

    /// The sign of the in-circle determinant of `(a, b, c)` (counter-clockwise) and `d`: `1` when `d` is strictly
    /// inside the circumcircle, `-1` when it is strictly outside, `0` when the four are cocircular. `None` when the
    /// arithmetic cannot be trusted.
    pub(super) fn try_incircle(a: [f64; 2], b: [f64; 2], c: [f64; 2], d: [f64; 2]) -> Option<i32> {
        let (adx, ady) = (a[0] - d[0], a[1] - d[1]);
        let (bdx, bdy) = (b[0] - d[0], b[1] - d[1]);
        let (cdx, cdy) = (c[0] - d[0], c[1] - d[1]);
        if !(safe(adx) && safe(ady) && safe(bdx) && safe(bdy) && safe(cdx) && safe(cdy)) {
            return None;
        }
        let (bdxcdy, cdxbdy) = (bdx * cdy, cdx * bdy);
        let (cdxady, adxcdy) = (cdx * ady, adx * cdy);
        let (adxbdy, bdxady) = (adx * bdy, bdx * ady);
        let alift = adx * adx + ady * ady;
        let blift = bdx * bdx + bdy * bdy;
        let clift = cdx * cdx + cdy * cdy;
        let det = alift * (bdxcdy - cdxbdy) + blift * (cdxady - adxcdy) + clift * (adxbdy - bdxady);
        let permanent = (bdxcdy.abs() + cdxbdy.abs()) * alift
            + (cdxady.abs() + adxcdy.abs()) * blift
            + (adxbdy.abs() + bdxady.abs()) * clift;
        let bound = ICC_ERR * permanent;
        if det.is_finite() && bound.is_finite() {
            if det > bound {
                return Some(1);
            }
            if -det > bound {
                return Some(-1);
            }
        }
        let (adx, ady) = (
            safe_diff(a[0], d[0], MIN_DIFF)?,
            safe_diff(a[1], d[1], MIN_DIFF)?,
        );
        let (bdx, bdy) = (
            safe_diff(b[0], d[0], MIN_DIFF)?,
            safe_diff(b[1], d[1], MIN_DIFF)?,
        );
        let (cdx, cdy) = (
            safe_diff(c[0], d[0], MIN_DIFF)?,
            safe_diff(c[1], d[1], MIN_DIFF)?,
        );
        let alift = sum(&product(&adx, &adx), &product(&ady, &ady));
        let blift = sum(&product(&bdx, &bdx), &product(&bdy, &bdy));
        let clift = sum(&product(&cdx, &cdx), &product(&cdy, &cdy));
        let bc = sum(&product(&bdx, &cdy), &negate(&product(&cdx, &bdy)));
        let ca = sum(&product(&cdx, &ady), &negate(&product(&adx, &cdy)));
        let ab = sum(&product(&adx, &bdy), &negate(&product(&bdx, &ady)));
        let e = sum(
            &sum(&product(&alift, &bc), &product(&blift, &ca)),
            &product(&clift, &ab),
        );
        if e.iter().any(|x| !x.is_finite()) {
            return None;
        }
        Some(sign(&e))
    }

    /// The sign of the in-circle determinant, `0` when the arithmetic cannot be trusted (the tests use it in the safe
    /// domain).
    #[cfg(test)]
    pub(super) fn incircle(a: [f64; 2], b: [f64; 2], c: [f64; 2], d: [f64; 2]) -> i32 {
        try_incircle(a, b, c, d).unwrap_or(0)
    }

    /// `a + b` as the sum and its exact error.
    pub(super) fn two_sum(a: f64, b: f64) -> (f64, f64) {
        let x = a + b;
        let b_virt = x - a;
        let a_virt = x - b_virt;
        let b_round = b - b_virt;
        let a_round = a - a_virt;
        (x, a_round + b_round)
    }

    /// Veltkamp's split of `a` in two halves of 26 bits.
    fn split(a: f64) -> (f64, f64) {
        let c = 134_217_729.0 * a;
        let a_big = c - a;
        let a_hi = c - a_big;
        (a_hi, a - a_hi)
    }

    /// `a · b` as the product and its exact error.
    pub(super) fn two_product(a: f64, b: f64) -> (f64, f64) {
        let x = a * b;
        let (a_hi, a_lo) = split(a);
        let (b_hi, b_lo) = split(b);
        let err1 = x - a_hi * b_hi;
        let err2 = err1 - a_lo * b_hi;
        let err3 = err2 - a_hi * b_lo;
        (x, a_lo * b_lo - err3)
    }

    /// The exact difference `a − b` as an expansion of increasing magnitude.
    fn diff(a: f64, b: f64) -> Vec<f64> {
        let (x, y) = two_sum(a, -b);
        if y != 0.0 { vec![y, x] } else { vec![x] }
    }

    /// The expansion `e + b` (Shewchuk's grow-expansion, without zeros).
    fn grow(e: &[f64], b: f64) -> Vec<f64> {
        let mut out = Vec::with_capacity(e.len() + 1);
        let mut q = b;
        for &x in e {
            let (s, err) = two_sum(q, x);
            q = s;
            if err != 0.0 {
                out.push(err);
            }
        }
        if q != 0.0 || out.is_empty() {
            out.push(q);
        }
        out
    }

    /// The expansion `e + f` (Shewchuk's expansion-sum by repeated grow-expansion).
    fn sum(e: &[f64], f: &[f64]) -> Vec<f64> {
        let mut acc = e.to_vec();
        for &b in f {
            acc = grow(&acc, b);
        }
        acc
    }

    /// The expansion `e · b` (Shewchuk's scale-expansion, without zeros).
    fn scale(e: &[f64], b: f64) -> Vec<f64> {
        if e.is_empty() {
            return Vec::new();
        }
        let mut out = Vec::with_capacity(2 * e.len());
        let (mut q, h) = two_product(e[0], b);
        if h != 0.0 {
            out.push(h);
        }
        for &x in &e[1..] {
            let (t1, t0) = two_product(x, b);
            let (s1, s0) = two_sum(q, t0);
            if s0 != 0.0 {
                out.push(s0);
            }
            let (q2, s2) = two_sum(t1, s1);
            q = q2;
            if s2 != 0.0 {
                out.push(s2);
            }
        }
        if q != 0.0 || out.is_empty() {
            out.push(q);
        }
        out
    }

    /// The expansion `e · f`.
    fn product(e: &[f64], f: &[f64]) -> Vec<f64> {
        let mut acc: Vec<f64> = Vec::new();
        for &b in f {
            acc = sum(&acc, &scale(e, b));
        }
        acc
    }

    /// The expansion `−e`.
    fn negate(e: &[f64]) -> Vec<f64> {
        e.iter().map(|&x| -x).collect()
    }

    /// The sign of an expansion of increasing magnitude: the sign of its component of largest magnitude.
    fn sign(e: &[f64]) -> i32 {
        for &x in e.iter().rev() {
            if x > 0.0 {
                return 1;
            }
            if x < 0.0 {
                return -1;
            }
        }
        0
    }

    /// The value of an expansion of increasing magnitude, added from the smallest component.
    fn approx(e: &[f64]) -> f64 {
        e.iter().fold(0.0_f64, |s, &x| s + x)
    }
}

// ------------------------------------------------------------------------------------------------------ the tests

#[cfg(test)]
mod tests {
    use super::*;

    /// A deterministic generator of integers in `[lo, hi]`.
    struct Lcg(u64);

    impl Lcg {
        fn next(&mut self, lo: i64, hi: i64) -> i64 {
            self.0 = self
                .0
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            let span = (hi - lo + 1) as u64;
            lo + ((self.0 >> 33) % span) as i64
        }
    }

    /// The sign of the orientation with 128-bit integers: an independent reference of the exact predicate. The
    /// coordinates are multiplied by `scale`, which does not change the sign.
    fn orient_reference(a: [f64; 2], b: [f64; 2], c: [f64; 2], scale: f64) -> i32 {
        let (ax, ay) = ((a[0] * scale) as i128, (a[1] * scale) as i128);
        let (bx, by) = ((b[0] * scale) as i128, (b[1] * scale) as i128);
        let (cx, cy) = ((c[0] * scale) as i128, (c[1] * scale) as i128);
        let det = (ax - cx) * (by - cy) - (ay - cy) * (bx - cx);
        det.signum() as i32
    }

    /// The sign of the in-circle determinant with 128-bit integers.
    fn incircle_reference(a: [f64; 2], b: [f64; 2], c: [f64; 2], d: [f64; 2], scale: f64) -> i32 {
        let s = |p: [f64; 2]| ((p[0] * scale) as i128, (p[1] * scale) as i128);
        let ((ax, ay), (bx, by), (cx, cy), (dx, dy)) = (s(a), s(b), s(c), s(d));
        let (adx, ady) = (ax - dx, ay - dy);
        let (bdx, bdy) = (bx - dx, by - dy);
        let (cdx, cdy) = (cx - dx, cy - dy);
        let alift = adx * adx + ady * ady;
        let blift = bdx * bdx + bdy * bdy;
        let clift = cdx * cdx + cdy * cdy;
        let det = alift * (bdx * cdy - cdx * bdy)
            + blift * (cdx * ady - adx * cdy)
            + clift * (adx * bdy - bdx * ady);
        det.signum() as i32
    }

    #[test]
    fn the_predicates_agree_with_integer_arithmetic() {
        let mut rng = Lcg(0x1234_5678_9abc_def0);
        // Integers and dyadic rationals (multiples of 1/256): the exact arithmetic is the same after scaling.
        for scale in [1.0, 256.0] {
            for _ in 0..20_000 {
                let mut point = || {
                    [
                        rng.next(-30_000, 30_000) as f64 / scale,
                        rng.next(-30_000, 30_000) as f64 / scale,
                    ]
                };
                let (a, b, c, d) = (point(), point(), point(), point());
                assert_eq!(
                    exact::orient2d(a, b, c),
                    orient_reference(a, b, c, scale),
                    "orient2d {a:?} {b:?} {c:?}"
                );
                assert_eq!(
                    exact::incircle(a, b, c, d),
                    incircle_reference(a, b, c, d, scale),
                    "incircle {a:?} {b:?} {c:?} {d:?}"
                );
            }
        }
    }

    #[test]
    fn the_predicates_are_zero_on_degenerate_configurations() {
        // Collinear triples, exactly, and with a perturbation of one unit: the sign is the exact one.
        let a = [0.0, 0.0];
        let b = [2.0, 2.0];
        let c = [5.0, 5.0];
        assert_eq!(exact::orient2d(a, b, c), 0);
        assert_eq!(exact::orient2d(a, b, [5.0, 5.0 + 1e-13]), 1);
        assert_eq!(exact::orient2d(a, b, [5.0, 5.0 - 1e-13]), -1);
        // Cocircular quadruples: a unit square and four points of the circle of radius 5.
        let square = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
        assert_eq!(
            exact::incircle(square[0], square[1], square[2], square[3]),
            0
        );
        let circle = [[3.0, 4.0], [-4.0, 3.0], [-3.0, -4.0], [4.0, -3.0]];
        assert_eq!(
            exact::incircle(circle[0], circle[1], circle[2], circle[3]),
            0
        );
        // A point strictly inside and one strictly outside the circumcircle of the unit square.
        assert_eq!(
            exact::incircle(square[0], square[1], square[2], [0.5, 0.5]),
            1
        );
        assert_eq!(
            exact::incircle(square[0], square[1], square[2], [2.0, 2.0]),
            -1
        );
        // A determinant of a huge configuration that cancels exactly: the filter cannot decide, the expansion does.
        let big = 10000000.0;
        let (p, q, r, s) = (
            [big, big],
            [big + 1.0, big + 1.0],
            [big + 2.0, big],
            [big + 1.0, big - 1.0],
        );
        assert_eq!(
            exact::incircle(p, q, r, s),
            incircle_reference(p, q, r, s, 1.0),
            "the huge configuration"
        );
    }

    /// The filter cannot decide these: the exact expansions are the only way to the sign (E20d §6).
    #[test]
    fn the_predicates_fall_back_to_the_expansions_near_cancellation() {
        // An orientation determinant of the order of `2^-104` with components of the order of 1.
        let u = f64::EPSILON;
        let (a, b, c) = (
            [-(1.0 + u), -(1.0 + 3.0 * u)],
            [0.0, 0.0],
            [1.0 + 2.0 * u, 1.0 + 4.0 * u],
        );
        // The filter: `det_left` and `det_right` are the same number, so `det == 0` and the bound is 0.
        let det_left = (a[0] - c[0]) * (b[1] - c[1]);
        let det_right = (a[1] - c[1]) * (b[0] - c[0]);
        assert_eq!(det_left, det_right, "the filter cancels exactly");
        let exact_sign = exact::try_orient2d(a, b, c).expect("the safe domain decides");
        assert_eq!(
            exact_sign,
            orient_reference(a, b, c, 2.0_f64.powi(56)),
            "the expansion gives the sign the filter cannot"
        );
        // The value follows the sign and is not zero.
        let value = exact::orient2d_value(a, b, c).expect("the value is computed");
        assert!(
            value != 0.0 && (value > 0.0) == (exact_sign > 0),
            "{value:e}"
        );
        // An in-circle determinant that the filter cannot decide either: the unit square with one vertex moved by
        // `2^-53`, whose determinant is `(1 − u)·u > 0` (strictly inside the circumcircle).
        let (p, q, r, s) = ([0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [u, 1.0]);
        let (adx, ady) = (p[0] - s[0], p[1] - s[1]);
        let (bdx, bdy) = (q[0] - s[0], q[1] - s[1]);
        let (cdx, cdy) = (r[0] - s[0], r[1] - s[1]);
        let det = (adx * adx + ady * ady) * (bdx * cdy - cdx * bdy)
            + (bdx * bdx + bdy * bdy) * (cdx * ady - adx * cdy)
            + (cdx * cdx + cdy * cdy) * (adx * bdy - bdx * ady);
        let permanent = ((bdx * cdy).abs() + (cdx * bdy).abs()) * (adx * adx + ady * ady)
            + ((cdx * ady).abs() + (adx * cdy).abs()) * (bdx * bdx + bdy * bdy)
            + ((adx * bdy).abs() + (bdx * ady).abs()) * (cdx * cdx + cdy * cdy);
        assert!(
            det.abs() <= 10.0 * f64::EPSILON * permanent,
            "the filter cannot decide this determinant ({det:e} against a bound of {permanent:e})"
        );
        assert_eq!(
            exact::try_incircle(p, q, r, s),
            Some(1),
            "the expansion gives the sign the filter cannot: (1 − u)·u > 0"
        );
    }

    #[test]
    fn a_predicate_outside_the_safe_domain_is_not_decided() {
        // A well-separated determinant can use the filter even when a coordinate difference is tiny.
        let tiny = exact::MIN_DIFF / 4.0;
        assert_eq!(
            exact::try_orient2d([0.0, 0.0], [1.0, 0.0], [0.5, tiny]),
            Some(1)
        );
        // When even the filter's error bound underflows, the expansion must not guess.
        assert!(exact::try_orient2d([0.0, 0.0], [1.0, 0.0], [0.5, 1e-320]).is_none());
        assert!(exact::try_incircle([0.0, 0.0], [1.0, 0.0], [0.0, 1.0], [tiny, tiny]).is_none());
        // The same configuration scaled up by a power of two is inside the domain and is decided.
        let k = 2.0_f64.powi(210);
        let s = |p: [f64; 2]| [p[0] * k, p[1] * k];
        assert!(exact::try_orient2d(s([0.0, 0.0]), s([1.0, 0.0]), s([0.5, tiny])).is_some());
    }

    /// A deterministic set of points with integer coordinates, sorted by `(x, y)`, and their normalized coordinates.
    fn random_points(n: usize, seed: u64, span: i64) -> (Vec<[f64; 3]>, Vec<[f64; 2]>) {
        let mut rng = Lcg(seed);
        let mut points: Vec<[f64; 3]> = (0..n)
            .map(|k| {
                [
                    rng.next(-span, span) as f64,
                    rng.next(-span, span) as f64,
                    k as f64,
                ]
            })
            .collect();
        points.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
        points.dedup_by(|a, b| a[0] == b[0] && a[1] == b[1]);
        let xy = normalize(&points).expect("the points are in the safe domain");
        (points, xy)
    }

    #[test]
    fn the_triangulation_is_delaunay_and_consistent() {
        for (n, seed, span) in [(12, 11, 20), (40, 22, 100), (120, 33, 400)] {
            let (points, xy) = random_points(n, seed, span);
            assert!(points.len() >= 3);
            let hull = convex_hull(&xy).unwrap();
            let mesh = build_mesh(&xy, &hull).expect("the triangulation is built");
            // Every triangle is counter-clockwise and no other point is strictly inside its circumcircle.
            for tri in &mesh.tri {
                let (a, b, c) = (xy[tri[0]], xy[tri[1]], xy[tri[2]]);
                assert_eq!(
                    exact::orient2d(a, b, c),
                    1,
                    "the triangle {tri:?} is counter-clockwise"
                );
                for (k, p) in xy.iter().enumerate() {
                    if tri.contains(&k) {
                        continue;
                    }
                    assert!(
                        exact::incircle(a, b, c, *p) <= 0,
                        "the point {k} is inside the circumcircle of {tri:?}"
                    );
                }
            }
            // The adjacency is symmetric and the shared edge is reversed.
            for (t, tri) in mesh.tri.iter().enumerate() {
                for i in 0..3 {
                    let (u, w) = (tri[(i + 1) % 3], tri[(i + 2) % 3]);
                    let nb = mesh.adj[t][i];
                    if nb == NONE {
                        continue;
                    }
                    let j = mesh.edge(nb, w, u);
                    assert_ne!(j, NONE, "the neighbor {nb} of {t} has the edge {w}→{u}");
                    assert_eq!(mesh.adj[nb][j], t, "the adjacency is symmetric");
                }
            }
            // Every point is a vertex of the mesh, and the area of the triangles is the area of the hull.
            let mut used = vec![false; xy.len()];
            for tri in &mesh.tri {
                for &v in tri {
                    used[v] = true;
                }
            }
            assert!(
                used.iter().all(|&u| u),
                "every point is a vertex of the mesh"
            );
            let area = |a: [f64; 2], b: [f64; 2], c: [f64; 2]| {
                0.5 * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
            };
            let triangles_area: f64 = mesh
                .tri
                .iter()
                .map(|tri| area(xy[tri[0]], xy[tri[1]], xy[tri[2]]))
                .sum();
            let mut hull_area = 0.0;
            for i in 0..hull.len() {
                let (a, b) = (xy[hull[i]], xy[hull[(i + 1) % hull.len()]]);
                hull_area += 0.5 * (a[0] * b[1] - b[0] * a[1]);
            }
            assert!(
                (triangles_area - hull_area).abs() <= 1e-9 * hull_area.abs().max(1.0),
                "the triangles cover the hull: {triangles_area} vs {hull_area}"
            );
            // Euler: `T = 2n − 2 − h`, with `h` the points of the boundary of the hull.
            let mut on_boundary = vec![false; xy.len()];
            for &h in &hull {
                on_boundary[h] = true;
            }
            for i in 0..hull.len() {
                let (a, b) = (xy[hull[i]], xy[hull[(i + 1) % hull.len()]]);
                for (k, p) in xy.iter().enumerate() {
                    if exact::orient2d(a, b, *p) == 0
                        && p[0] >= a[0].min(b[0])
                        && p[0] <= a[0].max(b[0])
                        && p[1] >= a[1].min(b[1])
                        && p[1] <= a[1].max(b[1])
                    {
                        on_boundary[k] = true;
                    }
                }
            }
            let h = on_boundary.iter().filter(|&&b| b).count();
            assert_eq!(
                mesh.tri.len(),
                2 * xy.len() - 2 - h,
                "Euler with {h} points in the boundary of the hull"
            );
        }
    }

    /// The incremental construction also handles the points that arrive outside the current hull, including the ones
    /// collinear with a boundary edge (E20d §2).
    #[test]
    fn the_triangulation_of_a_curved_hull_is_delaunay_and_covers_it() {
        for n in [147_usize, 200, 400] {
            let points: Vec<[f64; 3]> = (0..n)
                .map(|k| {
                    let x = -((n - 1 - k) as f64);
                    [x, -x * x, 10.0]
                })
                .collect();
            let xy = normalize(&points).expect("the safe domain");
            let hull = convex_hull(&xy).unwrap();
            let mesh = build_mesh(&xy, &hull).expect("the triangulation is built");
            assert!(mesh.is_delaunay(&xy).expect("decided"));
            for tri in &mesh.tri {
                assert_eq!(exact::orient2d(xy[tri[0]], xy[tri[1]], xy[tri[2]]), 1);
            }
            let area = |a: [f64; 2], b: [f64; 2], c: [f64; 2]| {
                0.5 * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
            };
            let triangles_area: f64 = mesh
                .tri
                .iter()
                .map(|tri| area(xy[tri[0]], xy[tri[1]], xy[tri[2]]))
                .sum();
            let mut hull_area = 0.0;
            for i in 0..hull.len() {
                let (a, b) = (xy[hull[i]], xy[hull[(i + 1) % hull.len()]]);
                hull_area += 0.5 * (a[0] * b[1] - b[0] * a[1]);
            }
            assert!(
                (triangles_area - hull_area).abs() <= 1e-9 * hull_area.abs(),
                "{n} points: {triangles_area} vs {hull_area}"
            );
        }
    }

    #[test]
    fn the_hull_is_counter_clockwise_and_extreme() {
        let (_, xy) = random_points(60, 44, 200);
        let hull = convex_hull(&xy).unwrap();
        assert!(hull.len() >= 3);
        for i in 0..hull.len() {
            let (a, b) = (xy[hull[i]], xy[hull[(i + 1) % hull.len()]]);
            for p in &xy {
                assert!(
                    exact::orient2d(a, b, *p) >= 0,
                    "every point is to the left of the edge {i} of the hull"
                );
            }
        }
        // No point of the hull is on the segment of two other consecutive vertices (only extreme vertices).
        for i in 0..hull.len() {
            let (a, b, c) = (
                xy[hull[i]],
                xy[hull[(i + 1) % hull.len()]],
                xy[hull[(i + 2) % hull.len()]],
            );
            assert_eq!(
                exact::orient2d(a, b, c),
                1,
                "the hull turns at the vertex {i}"
            );
        }
    }

    /// The range check accepts an ordinary rounding (a few ulps outside the range) and returns the end of the range,
    /// which is then within the rounding budget of the exact value; a deviation beyond the budget is an error (E20f §1).
    #[test]
    fn the_convex_range_check_tolerates_rounding_and_nothing_else() {
        let eps = f64::EPSILON;
        // Within the budget: the end of the range, bit for bit.
        assert_eq!(bits(convex_range(1.0 - eps, 1.0, 49.0)), bits(1.0));
        assert_eq!(
            bits(convex_range(49.0 * (1.0 + 2.0 * eps), 1.0, 49.0)),
            bits(49.0)
        );
        assert_eq!(
            bits(convex_range(-5.0 * (1.0 + 50.0 * eps), -5.0, 3.0)),
            bits(-5.0)
        );
        assert!(convex_range(-5.0 * (1.0 + 100.0 * eps), -5.0, 3.0).is_nan());
        assert_eq!(bits(convex_range(-5.0 + 0.0, -5.0, 3.0)), bits(-5.0));
        assert_eq!(bits(convex_range(3.0, -5.0, 3.0)), bits(3.0));
        // Inside: untouched.
        assert_eq!(bits(convex_range(1.0 + 48.0 * 0.25, 1.0, 49.0)), bits(13.0));
        // Beyond the budget (`128ε·49 ≈ 7e-13` below the minimum of 1): NaN, never a clipped value (the F01
        // deviation was 31 % of the range).
        assert!(convex_range(1.0 * (1.0 - 1e-12), 1.0, 49.0).is_nan());
        assert!(convex_range(1.0 * (1.0 - 1e-11), 1.0, 49.0).is_nan());
        assert!(convex_range(49.0 * (1.0 + 1e-11), 1.0, 49.0).is_nan());
        assert!(convex_range(130.9895833333334, 100.0, 100.0).is_nan());
        assert!(convex_range(f64::NAN, 1.0, 49.0).is_nan());
        assert!(convex_range(f64::INFINITY, 1.0, f64::MAX).is_nan());
        // The budget scales with the magnitude: at 1e300 the same relative deviations are decided the same way.
        let m = 1e300;
        assert_eq!(
            bits(convex_range(49.0 * m * (1.0 + eps), m, 49.0 * m)),
            bits(49.0 * m)
        );
        assert!(convex_range(49.0 * m * (1.0 + 1e-12), m, 49.0 * m).is_nan());
        fn bits(v: f64) -> u64 {
            v.to_bits()
        }
    }

    #[test]
    fn the_lu_solves_a_small_system() {
        // 3x + y = 7; x + 2y = 8 → x = 1.2, y = 3.4
        let mut a = vec![3.0, 1.0, 1.0, 2.0];
        let piv = lu_factor(&mut a, 2).unwrap();
        let mut b = vec![7.0, 8.0];
        lu_solve_factored(&a, &piv, &mut b, 2).unwrap();
        assert!((b[0] - 1.2).abs() <= 1e-15 && (b[1] - 3.4).abs() <= 1e-15);
        // The transposed solve: Aᵀ·y = b.
        let mut y = vec![7.0, 8.0];
        lu_solve_transposed(&a, &piv, &mut y, 2);
        assert!(
            (3.0 * y[0] + y[1] - 7.0).abs() <= 1e-14 && (y[0] + 2.0 * y[1] - 8.0).abs() <= 1e-14
        );
        // A singular matrix is rejected.
        let mut a = vec![1.0, 2.0, 2.0, 4.0];
        assert!(lu_factor(&mut a, 2).is_err());
    }

    /// A factorization whose solve overflows gives `∞`, never the estimate of a previous iterate (`0.0` at the first
    /// one): a failure to estimate the condition is a refusal, not a condition of zero (E20h §3).
    #[test]
    fn a_failed_condition_estimate_is_infinite() {
        // Subnormal pivots: solving overflows.
        let mut a = vec![1e-320, 0.0, 0.0, 1.0];
        let piv = lu_factor(&mut a, 2).expect("nonsingular");
        assert_eq!(estimate_inverse_norm_1(&a, &piv, 2), f64::INFINITY);
        // The same through a spline: values at 1e-320 are refused at the node with the resolution reason, never
        // accepted with a condition of zero.
    }

    /// The alternating vector of the second stage: a symmetric block matrix with a near-null mode in its last
    /// coordinates, where the iterates of the first stage alone can miss the largest column.
    #[test]
    fn the_condition_estimate_finds_a_near_null_mode_in_a_block_matrix() {
        for (n, eps) in [(8_usize, 1e-6_f64), (12, 1e-9), (30, 1e-10)] {
            let mut a = vec![0.0; n * n];
            for i in 0..n - 2 {
                a[i * n + i] = 1.0;
            }
            // [[1, 1], [1, 1 + eps]]: eigenvalues 2 and eps/2, eigenvector (1, −1) in the last two coordinates.
            a[(n - 2) * n + (n - 2)] = 1.0;
            a[(n - 2) * n + (n - 1)] = 1.0;
            a[(n - 1) * n + (n - 2)] = 1.0;
            a[(n - 1) * n + (n - 1)] = 1.0 + eps;
            let mut lu = a.clone();
            let piv = lu_factor(&mut lu, n).expect("nonsingular");
            let exact: f64 = (0..n)
                .map(|j| {
                    let mut e = vec![0.0; n];
                    e[j] = 1.0;
                    lu_solve_factored(&lu, &piv, &mut e, n).unwrap();
                    e.iter().map(|v| v.abs()).sum::<f64>()
                })
                .fold(0.0, f64::max);
            let estimate = estimate_inverse_norm_1(&lu, &piv, n);
            assert!(
                estimate <= exact * (1.0 + 1e-12),
                "{n}: {estimate:e} > {exact:e}"
            );
            assert!(
                exact / estimate <= 5.0,
                "{n}: underestimated by {:.3}",
                exact / estimate
            );
        }
    }

    /// The powers of two that scale the values (also in the subnormal range) and the spacing of `f64` (whole, since
    /// half of it is not representable there).
    #[test]
    fn the_value_scale_is_a_power_of_two_not_below_the_range_and_the_spacing_is_whole() {
        for x in [1e-3, 50.0, 1.0, 0.25, 1e-320, 4e-320, 5e-324] {
            let p = pow2_at_least(x);
            assert!(p >= x && p * 0.5 < x, "{x:e}: {p:e}");
            let bits = p.to_bits();
            let power_of_two = if p < f64::MIN_POSITIVE {
                bits & (bits - 1) == 0
            } else {
                bits & ((1u64 << 52) - 1) == 0
            };
            assert!(power_of_two, "{x:e}: {p:e} is not a power of two");
        }
        assert_eq!(
            pow2_at_least(f64::MAX),
            f64::from_bits(((1023 + 1023) as u64) << 52)
        );
        assert_eq!(spacing(5e-320), f64::from_bits(1));
        assert_eq!(spacing(1.0), 2.220446049250313e-16);
        assert_eq!(spacing(-0.0), 0.0);
    }

    /// Hager–Higham against the exact `‖A⁻¹‖₁` (every column of the inverse solved with the same factorization): the
    /// estimate never exceeds the exact norm and, on these matrices, is within a factor of three of it. The exact
    /// norm also checks the transposed solve, which the estimator uses.
    #[test]
    fn the_condition_estimate_is_a_lower_bound_close_to_the_exact_inverse_norm() {
        let mut worst = 0.0_f64;
        for (n, seed) in [(6_u32, 1_u64), (12, 2), (25, 3), (40, 4), (12, 5)] {
            // A spline system of `n − 3` random points: the kernel block and the polynomial of degree 1.
            let mut r = Lcg(seed);
            let k = (n - 3) as usize;
            let mut points: Vec<[f64; 2]> = (0..k)
                .map(|_| {
                    [
                        r.next(0, 1000) as f64 / 1000.0,
                        r.next(0, 1000) as f64 / 1000.0,
                    ]
                })
                .collect();
            if seed == 5 {
                // Two nearly duplicated points (the close pair of E20e F04) and three on a line: κ ~ 1e13.
                points = vec![
                    [0.0, 0.0],
                    [1.0, 0.0],
                    [0.0, 1.0],
                    [1.0, 1.0],
                    [0.5, 0.5],
                    [0.5 + 3e-6, 0.5],
                    [0.25, 0.0],
                    [0.5, 0.0],
                    [0.75, 0.0],
                ];
            }
            let n = n as usize;
            let mut a = vec![0.0_f64; n * n];
            for i in 0..k {
                for j in 0..k {
                    a[i * n + j] = kernel_tps(points[i], points[j]);
                }
                a[i * n + k] = 1.0;
                a[k * n + i] = 1.0;
                a[i * n + k + 1] = points[i][0];
                a[(k + 1) * n + i] = points[i][0];
                a[i * n + k + 2] = points[i][1];
                a[(k + 2) * n + i] = points[i][1];
            }
            let mut lu = a.clone();
            let piv = lu_factor(&mut lu, n).expect("nonsingular");
            let exact: f64 = (0..n)
                .map(|j| {
                    let mut e = vec![0.0; n];
                    e[j] = 1.0;
                    lu_solve_factored(&lu, &piv, &mut e, n).expect("solved");
                    e.iter().map(|v| v.abs()).sum::<f64>()
                })
                .fold(0.0, f64::max);
            let estimate = estimate_inverse_norm_1(&lu, &piv, n);
            assert!(
                estimate <= exact * (1.0 + 1e-12),
                "{n}: {estimate:e} > {exact:e}"
            );
            worst = worst.max(exact / estimate);
            // The transposed solve: Aᵀ·(A⁻¹·e_j) = e_j.
            let mut y = vec![0.0; n];
            y[n / 2] = 1.0;
            lu_solve_transposed(&lu, &piv, &mut y, n);
            for i in 0..n {
                let aty: f64 = (0..n).map(|k| a[k * n + i] * y[k]).sum();
                assert!(
                    (aty - if i == n / 2 { 1.0 } else { 0.0 }).abs() <= 1e-10,
                    "{n}: {i}"
                );
            }
        }
        println!("worst exact/estimate: {worst:.3}");
        assert!(worst <= 3.0, "the estimate underestimated by {worst:.3}");
    }

    #[test]
    fn e20e_tps_close_points_probe() {
        let points = vec![
            [0.0, 0.0, 10.0],
            [10.0, 0.0, 20.0],
            [0.0, 10.0, 30.0],
            [10.0, 10.0, 40.0],
            [5.0, 5.0, 25.0],
            [5.0 + 3e-6, 5.0, 25.1],
        ];
        let spec = PoreGridSpec {
            id: "tps_probe".into(),
            points,
            quantity: PoreQuantity::PorePressure,
            interpolation: PoreInterpolation::Tps,
            outside: Some(PoreOutside::Extrapolate),
        };
        let err = PoreGridModel::build(&spec).unwrap_err();
        assert!(
            err.contains("tps_probe") && err.contains("condicionado"),
            "{err}"
        );
    }

    /// The normalization is exact and keeps every predicate decidable at the scales that overflow the raw products
    /// (E20d §4).
    #[test]
    fn the_normalization_keeps_the_signs_at_every_scale() {
        for k in [-150, -78, -20, 0, 20, 78, 150, 300] {
            let s = 10f64.powi(k);
            let points = vec![
                [0.0, 0.0, 0.0],
                [2.0 * s, 0.0, 0.0],
                [2.0 * s, 1.0 * s, 100.0],
                [0.0, 0.9 * s, 100.0],
            ];
            let xy = normalize(&points).expect("the scale is in the safe domain");
            // The in-circle test that the raw arithmetic cannot decide (degree 4) is decided here: the fourth point
            // is strictly inside the circumcircle of the first three, so the diagonal must be flipped.
            let inside = exact::try_incircle(xy[0], xy[1], xy[2], xy[3]);
            assert_eq!(
                inside,
                Some(1),
                "the point 3 is inside the circumcircle of 0, 1, 2 at the scale 1e{k}"
            );
            let hull = convex_hull(&xy).unwrap();
            let mesh = build_mesh(&xy, &hull).expect("the triangulation is built");
            assert!(mesh.is_delaunay(&xy).expect("decided"));
        }
    }
    /// E20k §3: `‖E·x‖∞` uses the kernel matrix as assembled, not the array that holds `L` and `U` after the
    /// factorization (which is what it read: other numbers, in permuted rows). The reference computes the kernel
    /// from its definition `r²·ln r` with no symmetry and no factorization; the second assertion shows that the
    /// factors do give another norm on these grids, so that the first one tells the two readings apart.
    #[test]
    fn the_floor_perturbation_is_taken_from_the_assembled_matrix_not_from_its_factors() {
        for (n, seed) in [(8_usize, 11_u64), (20, 12), (40, 13), (7, 14)] {
            let mut r = Lcg(seed);
            let points: Vec<[f64; 3]> = (0..n)
                .map(|k| {
                    [
                        r.next(0, 100_000) as f64 / 1000.0,
                        r.next(0, 40_000) as f64 / 1000.0,
                        100.0 - 0.5 * k as f64 + r.next(0, 1000) as f64 / 100.0,
                    ]
                })
                .collect();
            let xy = normalize(&points).unwrap();
            let Kernel::Tps(s) = tps_solve(&xy, &points, "floor").unwrap() else {
                panic!("a tps kernel");
            };
            let phi = |i: usize, j: usize| {
                let (dx, dy) = (s.xy[i][0] - s.xy[j][0], s.xy[i][1] - s.xy[j][1]);
                let r = (dx * dx + dy * dy).sqrt();
                if r == 0.0 { 0.0 } else { r * r * r.ln() }
            };
            let m = n + 3;
            let row = |i: usize, entry: &dyn Fn(usize, usize) -> f64| -> f64 {
                (0..n)
                    .map(|j| (DD_FLOOR_ABS + DD_FLOOR_REL * entry(i, j).abs()) * s.weights[j].abs())
                    .sum()
            };
            let reference = (0..n).map(|i| row(i, &phi)).fold(0.0_f64, f64::max);
            assert!(reference > 0.0);
            assert!(
                (s.floor_norm - reference).abs() <= 1e-12 * reference,
                "n = {n}: {:e} vs {reference:e}",
                s.floor_norm
            );
            // The old reading: the same loop over the factored array (kernel block, polynomial block, `lu_factor`).
            let mut a = vec![0.0_f64; m * m];
            for i in 0..n {
                for j in 0..n {
                    a[i * m + j] = phi(i, j);
                }
                a[i * m + n] = 1.0;
                a[n * m + i] = 1.0;
                for k in 0..2 {
                    let h = dd::domain_coordinate(
                        dd::Dd(s.xy[i][k], s.xy_lo[i][k]),
                        s.shift[k],
                        s.scale[k],
                    )
                    .hi();
                    a[i * m + n + 1 + k] = h;
                    a[(n + 1 + k) * m + i] = h;
                }
            }
            lu_factor(&mut a, m).unwrap();
            let factors = (0..n)
                .map(|i| row(i, &|i, j| a[i * m + j]))
                .fold(0.0_f64, f64::max);
            assert!(
                (factors - reference).abs() > 1e-3 * reference,
                "n = {n}: the factors give the same norm ({factors:e}), the test cannot tell the readings apart"
            );
        }
    }
    /// E20k §3 (`value_rest`): the bound must hold for the weights it is given, with no assumption on the solver. A
    /// spline made by hand, not the solution of a system: node 0 carries a weight of `1e9` and the constant
    /// carries the opposite, so that the `f64` sum of what is not in `big` (the constant and two small nodes,
    /// `value_rest ≈ −5e8`) cancels against `big` to a result near zero. Rounding `value_rest` to one `f64` loses
    /// `½·ulp(5e8) = 3e-8`, thirty times the tolerance `1e-9`, and no term of the bound had it: the bound said
    /// `1e-16`. The result is compared with the same weights summed in double-double.
    #[test]
    fn the_bound_holds_when_the_big_nodes_cancel_the_rest() {
        let xy = vec![[0.1, 0.2], [0.3, 0.9], [0.7, 0.4]];
        let q = [0.52, 0.31];
        let n = xy.len();
        let phi0 = kernel_tps(xy[0], q);
        let weights = vec![
            1.0e9,
            1.0e-3,
            -2.0e-3,
            -1.0e9 * phi0 + 0.123456789,
            0.0,
            0.0,
        ];
        let s = Spline {
            weights: weights.clone(),
            weights_lo: vec![0.0; n + 3],
            remainder: vec![0.0; n + 3],
            remainder_norm: 0.0,
            solver_error: 0.0,
            inverse_norm: 0.0,
            floor_norm: 0.0,
            value_shift: 0.0,
            value_scale: 1.0,
            scaled_range: 1.0,
            shift: [0.4, 0.55],
            scale: [0.3, 0.35],
            origin: [0.0, 0.0],
            factor: 1.0,
            xy: xy.clone(),
            xy_lo: vec![[0.0; 2]; n],
            big: vec![0],
            is_big: vec![true, false, false],
        };
        let (value, bound) = s.bound(q).expect("finite");
        // The same weights in double-double: every node, then the polynomial.
        let qdd = [dd::Dd(q[0], 0.0), dd::Dd(q[1], 0.0)];
        let all: Vec<usize> = (0..n).collect();
        let (mut truth, _) = s.dd_terms(&all, qdd);
        for (k, h) in [
            dd::Dd::ONE,
            dd::domain_coordinate(qdd[0], s.shift[0], s.scale[0]),
            dd::domain_coordinate(qdd[1], s.shift[1], s.scale[1]),
        ]
        .iter()
        .enumerate()
        {
            truth = dd::add(truth, dd::mul(dd::Dd(weights[n + k], 0.0), *h));
        }
        let error = (value - (truth.hi() + truth.lo())).abs();
        assert!(
            error <= bound,
            "the value {value:e} is {error:e} from the double-double sum but its bound is {bound:e}"
        );
    }
}
