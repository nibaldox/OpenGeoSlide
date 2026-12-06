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
//! [`crate::pore::validate`] before this module sees them; [`PoreGridModel::build`] repeats them so that the module is
//! sound on its own.
//!
//! **What is left for the other waves.** This module does not decide what a query outside the hull means: the caller
//! reads [`GridValue::inside_hull`] and applies `outside` (`error` → the surface is invalid with `pore_grid_outside`;
//! `extrapolate` → the note `pore_grid_extrapolated` counts it). It is **AG-W1b** that connects the grid to the slicer
//! (the base of a slice, the contacts, the faces) through `pore::initial_pressure`, and **AG-W1a** that moves the
//! consumers of F10.6 to the single function. `build` is called once per model by `PoreModel::from_model`.
//!
//! **Numerics.** The predicates are exact (Shewchuk's adaptive scheme: a floating-point filter and, when the filter
//! cannot decide, expansion arithmetic), so the triangulation is the same for every platform and for cocircular
//! points. The exact arithmetic assumes that the coordinates do not overflow: `|x|, |y| ≲ 1e150`. The kernel
//! `r²·ln r` is `0` at `r = 0`, as in SciPy.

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
    /// The weights of the spline (one per point, then the three coefficients of the polynomial of degree 1) with the
    /// shift and the scale of the polynomial domain, exactly as `scipy.interpolate.RBFInterpolator` builds them.
    Tps {
        weights: Vec<f64>,
        shift: [f64; 2],
        scale: [f64; 2],
    },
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
    /// The points `[x, y, v]` in the canonical order: sorted by `(x, y)`.
    points: Vec<[f64; 3]>,
    /// The convex hull of the points, counter-clockwise, as indices into `points`.
    hull: Vec<usize>,
    /// The triangulation (`tin`) or the weights of the spline (`tps`).
    kernel: Kernel,
}

impl PoreGridModel {
    /// Builds the triangulation (`tin`) or solves the system of the spline (`tps`) for `spec`, which has passed
    /// [`crate::pore::validate`]. `Err` carries a Spanish reason (a singular system, for example). **AG-W1c.**
    pub fn build(spec: &PoreGridSpec) -> Result<Self, String> {
        let id = spec.id.clone();
        let outside = spec.outside();
        if outside == PoreOutside::Extrapolate && spec.interpolation == PoreInterpolation::Tin {
            return Err(format!(
                "la grilla '{id}': TIN no extrapola: usa tps o agrega puntos en el borde"
            ));
        }
        let n = spec.points.len();
        if spec.interpolation == PoreInterpolation::Tps && n > MAX_TPS_POINTS {
            return Err(format!(
                "la grilla '{id}' tiene {n} puntos y tps admite hasta {MAX_TPS_POINTS}: usa tin o reduce los puntos"
            ));
        }
        if n < 3 {
            return Err(format!(
                "la grilla '{id}' necesita al menos 3 puntos no colineales, no {n}"
            ));
        }
        if spec
            .points
            .iter()
            .any(|p| !(p[0].is_finite() && p[1].is_finite() && p[2].is_finite()))
        {
            return Err(format!("la grilla '{id}' tiene valores no finitos"));
        }
        // The canonical order: the result does not depend on the order of the input (F10.4).
        let mut points = spec.points.clone();
        points.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
        for w in points.windows(2) {
            if w[0][0] == w[1][0] && w[0][1] == w[1][1] {
                return Err(format!(
                    "la grilla '{id}' tiene dos puntos con el mismo (x, y): ({}, {})",
                    w[0][0], w[0][1]
                ));
            }
        }
        if !has_a_turn(&points) {
            return Err(format!(
                "la grilla '{id}' tiene todos sus puntos sobre una recta: necesita al menos 3 no colineales"
            ));
        }
        let hull = convex_hull(&points);
        let kernel = match spec.interpolation {
            PoreInterpolation::Tin => Kernel::Tin {
                triangles: triangulate(&points, &hull)?,
            },
            PoreInterpolation::Tps => tps_solve(&points, &id)?,
        };
        Ok(Self {
            id,
            quantity: spec.quantity,
            interpolation: spec.interpolation,
            outside,
            points,
            hull,
            kernel,
        })
    }

    /// The interpolated quantity at `(x, y)` and whether the point is inside the convex hull. A point outside the hull
    /// gets a value only with `tps` (the spline is evaluated); with `tin` the value is `NaN`. **AG-W1c.**
    pub fn interpolate(&self, x: f64, y: f64) -> GridValue {
        if !(x.is_finite() && y.is_finite()) {
            return GridValue {
                value: f64::NAN,
                inside_hull: false,
            };
        }
        let q = [x, y];
        match &self.kernel {
            Kernel::Tin { triangles } => match self.locate(triangles, q) {
                Some(t) => GridValue {
                    value: self.linear(triangles[t], q),
                    inside_hull: true,
                },
                None => GridValue {
                    value: f64::NAN,
                    inside_hull: false,
                },
            },
            Kernel::Tps { .. } => GridValue {
                value: self.spline(x, y),
                inside_hull: self.inside_hull(q),
            },
        }
    }

    /// The pore pressure `u` at `(x, y)` for the unit weight of the water `gamma_w`: the interpolated quantity
    /// converted by [`PoreGridModel::quantity`] and clipped at 0 (F10.4). Also says whether the point was inside the hull.
    /// **AG-W1c.**
    pub fn pressure(&self, gamma_w: f64, x: f64, y: f64) -> (f64, bool) {
        let g = self.interpolate(x, y);
        let raw = match self.quantity {
            PoreQuantity::TotalHead => gamma_w * (g.value - y),
            PoreQuantity::PressureHead => gamma_w * g.value,
            PoreQuantity::PorePressure => g.value,
        };
        // F10.4: no suction in v0.10. The comparison is written so that `NaN` (a `tin` point outside the hull) stays
        // `NaN`: the caller reads `inside_hull` and applies the policy `outside`.
        (if raw < 0.0 { 0.0 } else { raw }, g.inside_hull)
    }

    /// The triangle of `triangles` that contains `q` (edges included), the first one in the canonical order.
    fn locate(&self, triangles: &[[usize; 3]], q: [f64; 2]) -> Option<usize> {
        for (t, tri) in triangles.iter().enumerate() {
            let (a, b, c) = (
                xy(self.points[tri[0]]),
                xy(self.points[tri[1]]),
                xy(self.points[tri[2]]),
            );
            // A cheap rejection first; the predicates are exact, so they decide the boundary.
            let inside = exact::orient2d(a, b, q) >= 0
                && exact::orient2d(b, c, q) >= 0
                && exact::orient2d(c, a, q) >= 0;
            if inside {
                return Some(t);
            }
        }
        None
    }

    /// The linear interpolation in the triangle `tri` (counter-clockwise), with the barycentric coordinates of `q`.
    /// A query that coincides with a vertex gives its `v` bit for bit.
    fn linear(&self, tri: [usize; 3], q: [f64; 2]) -> f64 {
        let (pa, pb, pc) = (
            self.points[tri[0]],
            self.points[tri[1]],
            self.points[tri[2]],
        );
        let (a, b, c) = (xy(pa), xy(pb), xy(pc));
        let area = orient_f64(a, b, c);
        let (wa, wb, wc) = (
            orient_f64(q, b, c) / area,
            orient_f64(a, q, c) / area,
            orient_f64(a, b, q) / area,
        );
        wa * pa[2] + wb * pb[2] + wc * pc[2]
    }

    /// The spline `Σ wᵢ·φ(|pᵢ − q|) + w_n + w_{n+1}·x̂ + w_{n+2}·ŷ`, with `x̂ = (x − shift)/scale`, as SciPy evaluates it.
    fn spline(&self, x: f64, y: f64) -> f64 {
        let Kernel::Tps {
            weights,
            shift,
            scale,
        } = &self.kernel
        else {
            return f64::NAN;
        };
        let q = [x, y];
        let n = self.points.len();
        let mut acc = 0.0_f64;
        for (p, w) in self.points.iter().zip(weights.iter()) {
            acc += *w * kernel_tps(xy(*p), q);
        }
        acc += weights[n];
        acc += weights[n + 1] * ((x - shift[0]) / scale[0]);
        acc += weights[n + 2] * ((y - shift[1]) / scale[1]);
        acc
    }

    /// Whether `q` is inside the convex hull of the points, edges included (exact predicates).
    fn inside_hull(&self, q: [f64; 2]) -> bool {
        let h = self.hull.len();
        (0..h).all(|i| {
            let (a, b) = (
                xy(self.points[self.hull[i]]),
                xy(self.points[self.hull[(i + 1) % h]]),
            );
            exact::orient2d(a, b, q) >= 0
        })
    }
}

// ------------------------------------------------------------------------------------------------- the geometry

/// The `(x, y)` of a point of the grid.
fn xy(p: [f64; 3]) -> [f64; 2] {
    [p[0], p[1]]
}

/// The determinant of the orientation of `(a, b, c)`, in `f64`: `> 0` when `c` is to the left of `a → b`.
fn orient_f64(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> f64 {
    (a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0])
}

/// True when the points (sorted by `x`) do not all lie on one line. The two extremes of the sorted order span the
/// line, so one pass with the exact predicate decides it.
fn has_a_turn(points: &[[f64; 3]]) -> bool {
    let (first, last) = (xy(points[0]), xy(points[points.len() - 1]));
    points
        .iter()
        .any(|p| exact::orient2d(first, last, xy(*p)) != 0)
}

/// The convex hull of the points sorted by `(x, y)`, counter-clockwise, with only the extreme vertices (Andrew's
/// monotone chain with exact predicates).
fn convex_hull(points: &[[f64; 3]]) -> Vec<usize> {
    let n = points.len();
    let mut lower: Vec<usize> = Vec::with_capacity(n);
    for i in 0..n {
        while lower.len() >= 2
            && exact::orient2d(
                xy(points[lower[lower.len() - 2]]),
                xy(points[lower[lower.len() - 1]]),
                xy(points[i]),
            ) <= 0
        {
            lower.pop();
        }
        lower.push(i);
    }
    let mut upper: Vec<usize> = Vec::with_capacity(n);
    for i in (0..n).rev() {
        while upper.len() >= 2
            && exact::orient2d(
                xy(points[upper[upper.len() - 2]]),
                xy(points[upper[upper.len() - 1]]),
                xy(points[i]),
            ) <= 0
        {
            upper.pop();
        }
        upper.push(i);
    }
    lower.pop();
    upper.pop();
    lower.extend(upper);
    lower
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

    /// Links every pair of triangles that share an edge (the initial fan of the hull).
    fn link_all(&mut self) {
        let mut seen: std::collections::HashMap<(usize, usize), (usize, usize)> =
            std::collections::HashMap::with_capacity(3 * self.tri.len());
        for t in 0..self.tri.len() {
            for i in 0..3 {
                let (u, w) = (self.tri[t][(i + 1) % 3], self.tri[t][(i + 2) % 3]);
                let key = if u < w { (u, w) } else { (w, u) };
                match seen.get(&key) {
                    Some(&(other, other_i)) => {
                        self.adj[t][i] = other;
                        self.adj[other][other_i] = t;
                    }
                    None => {
                        seen.insert(key, (t, i));
                    }
                }
            }
        }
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

    /// Lawson's flips from the triangles of `stack` until no edge is against the Delaunay condition.
    fn lawson(&mut self, points: &[[f64; 3]], mut stack: Vec<usize>) -> Result<(), String> {
        // Each flip strictly improves the triangulation, so the loop ends; the budget is only a guard against a bug.
        let mut budget = 64 * (self.tri.len() + 1) + 1024;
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
                let (pa, pb, pc) = (xy(points[tri[0]]), xy(points[tri[1]]), xy(points[tri[2]]));
                if exact::incircle(pa, pb, pc, xy(points[b])) > 0 {
                    let (t1, t2) = self.flip(t, i);
                    stack.push(t1);
                    stack.push(t2);
                    budget = budget.saturating_sub(1);
                    if budget == 0 {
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

    /// Inserts the point `p` (an index into `points`) in the mesh and restores the Delaunay condition.
    fn insert(&mut self, points: &[[f64; 3]], p: usize) -> Result<(), String> {
        let q = xy(points[p]);
        let mut found: Option<(usize, usize, bool)> = None;
        for (t, tri) in self.tri.iter().enumerate() {
            let mut zeros = 0;
            let mut zero = 0;
            let mut inside = true;
            for k in 0..3 {
                let s = exact::orient2d(
                    xy(points[tri[(k + 1) % 3]]),
                    xy(points[tri[(k + 2) % 3]]),
                    q,
                );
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
        let Some((t, k, on_edge)) = found else {
            return Err(format!(
                "el punto ({}, {}) cae fuera de la triangulación",
                q[0], q[1]
            ));
        };
        let stack = if on_edge {
            self.split_edge(points, t, k, p)
        } else {
            self.split_triangle(t, p)
        };
        self.lawson(points, stack)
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
    fn split_edge(&mut self, _points: &[[f64; 3]], t: usize, k: usize, p: usize) -> Vec<usize> {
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
}

/// The Delaunay triangulation of `points` (sorted by `(x, y)`), counter-clockwise, with the exact predicates.
fn triangulate(points: &[[f64; 3]], hull: &[usize]) -> Result<Vec<[usize; 3]>, String> {
    Ok(build_mesh(points, hull)?.tri)
}

/// The mesh of the Delaunay triangulation, with its adjacency (the tests read it).
fn build_mesh(points: &[[f64; 3]], hull: &[usize]) -> Result<Mesh, String> {
    let mut mesh = Mesh {
        tri: Vec::with_capacity(2 * points.len()),
        adj: Vec::with_capacity(2 * points.len()),
    };
    // A fan from the first vertex of the hull covers the hull; the flips make it Delaunay.
    for w in hull[1..].windows(2) {
        mesh.push([hull[0], w[0], w[1]]);
    }
    mesh.link_all();
    mesh.lawson(points, (0..mesh.tri.len()).collect())?;
    // The points that are not extreme vertices of the hull, in the canonical order.
    let mut on_hull = vec![false; points.len()];
    for &h in hull {
        on_hull[h] = true;
    }
    for (p, &on) in on_hull.iter().enumerate() {
        if !on {
            mesh.insert(points, p)?;
        }
    }
    // The invariant holds after every insertion; the sweep is the guard that proves it in the mesh that is returned.
    mesh.lawson(points, (0..mesh.tri.len()).collect())?;
    Ok(mesh)
}

// ------------------------------------------------------------------------------------------------------ the spline

/// The kernel of the thin plate spline, `r²·ln r`, with `0` at `r = 0` (as `scipy.interpolate`).
fn kernel_tps(a: [f64; 2], b: [f64; 2]) -> f64 {
    let (dx, dy) = (a[0] - b[0], a[1] - b[1]);
    let r = (dx * dx + dy * dy).sqrt();
    if r == 0.0 { 0.0 } else { r * r * r.ln() }
}

/// The system of the thin plate spline, as `scipy.interpolate.RBFInterpolator` builds it: the kernel matrix with the
/// polynomial of degree 1 in the shifted and scaled domain, `smoothing = 0`, solved by LU with partial pivoting.
fn tps_solve(points: &[[f64; 3]], id: &str) -> Result<Kernel, String> {
    let n = points.len();
    let m = n + 3;
    let mut mins = [f64::INFINITY; 2];
    let mut maxs = [f64::NEG_INFINITY; 2];
    for p in points {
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
    let mut lhs = vec![0.0_f64; m * m];
    let mut rhs = vec![0.0_f64; m];
    for (i, pi) in points.iter().enumerate() {
        for (j, pj) in points.iter().enumerate().take(i + 1) {
            let v = kernel_tps(xy(*pi), xy(*pj));
            lhs[i * m + j] = v;
            lhs[j * m + i] = v;
        }
        let hat = [(pi[0] - shift[0]) / scale[0], (pi[1] - shift[1]) / scale[1]];
        for (k, mono) in [1.0, hat[0], hat[1]].into_iter().enumerate() {
            lhs[i * m + n + k] = mono;
            lhs[(n + k) * m + i] = mono;
        }
        rhs[i] = pi[2];
    }
    lu_solve(&mut lhs, &mut rhs, m).map_err(|why| format!("la grilla '{id}': {why}"))?;
    Ok(Kernel::Tps {
        weights: rhs,
        shift,
        scale,
    })
}

/// Solves `a·x = b` in place with LU and partial pivoting. `Err` when the matrix is singular.
fn lu_solve(a: &mut [f64], b: &mut [f64], n: usize) -> Result<(), &'static str> {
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
        if pivot_row != k {
            for j in 0..n {
                a.swap(k * n + j, pivot_row * n + j);
            }
            b.swap(k, pivot_row);
        }
        let pivot = a[k * n + k];
        for i in k + 1..n {
            let f = a[i * n + k] / pivot;
            if f != 0.0 {
                for j in k..n {
                    a[i * n + j] -= f * a[k * n + j];
                }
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

// -------------------------------------------------------------------------------------------------- the predicates

/// The exact sign of the geometric predicates, with Shewchuk's adaptive scheme (a filter of `f64` and, when the
/// filter cannot decide, expansion arithmetic). `0` means exactly collinear or exactly cocircular.
mod exact {
    /// `2^-53`, the unit roundoff of `f64`.
    const EPS: f64 = 1.110_223_024_625_156_5e-16;
    /// Shewchuk's `ccwerrboundA`.
    const CCW_ERR: f64 = (3.0 + 16.0 * EPS) * EPS;
    /// Shewchuk's `iccerrboundA`.
    const ICC_ERR: f64 = (10.0 + 96.0 * EPS) * EPS;

    /// The sign of the orientation of `(a, b, c)`: `1` when `c` is strictly to the left of `a → b`, `-1` when it is
    /// strictly to the right, `0` when the three are collinear.
    pub(super) fn orient2d(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> i32 {
        let det_left = (a[0] - c[0]) * (b[1] - c[1]);
        let det_right = (a[1] - c[1]) * (b[0] - c[0]);
        let det = det_left - det_right;
        let bound = CCW_ERR * (det_left.abs() + det_right.abs());
        if det > bound {
            return 1;
        }
        if -det > bound {
            return -1;
        }
        let (acx, bcy, acy, bcx) = (
            diff(a[0], c[0]),
            diff(b[1], c[1]),
            diff(a[1], c[1]),
            diff(b[0], c[0]),
        );
        let left = product(&acx, &bcy);
        let right = product(&acy, &bcx);
        sign(&sum(&left, &negate(&right)))
    }

    /// The sign of the in-circle determinant of `(a, b, c)` (counter-clockwise) and `d`: `1` when `d` is strictly
    /// inside the circumcircle, `-1` when it is strictly outside, `0` when the four are cocircular.
    pub(super) fn incircle(a: [f64; 2], b: [f64; 2], c: [f64; 2], d: [f64; 2]) -> i32 {
        let (adx, ady) = (a[0] - d[0], a[1] - d[1]);
        let (bdx, bdy) = (b[0] - d[0], b[1] - d[1]);
        let (cdx, cdy) = (c[0] - d[0], c[1] - d[1]);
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
        if det > bound {
            return 1;
        }
        if -det > bound {
            return -1;
        }
        let (adx, ady) = (diff(a[0], d[0]), diff(a[1], d[1]));
        let (bdx, bdy) = (diff(b[0], d[0]), diff(b[1], d[1]));
        let (cdx, cdy) = (diff(c[0], d[0]), diff(c[1], d[1]));
        let alift = sum(&product(&adx, &adx), &product(&ady, &ady));
        let blift = sum(&product(&bdx, &bdx), &product(&bdy, &bdy));
        let clift = sum(&product(&cdx, &cdx), &product(&cdy, &cdy));
        let bc = sum(&product(&bdx, &cdy), &negate(&product(&cdx, &bdy)));
        let ca = sum(&product(&cdx, &ady), &negate(&product(&adx, &cdy)));
        let ab = sum(&product(&adx, &bdy), &negate(&product(&bdx, &ady)));
        sign(&sum(
            &sum(&product(&alift, &bc), &product(&blift, &ca)),
            &product(&clift, &ab),
        ))
    }

    /// `a + b` as the sum and its exact error.
    fn two_sum(a: f64, b: f64) -> (f64, f64) {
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
    fn two_product(a: f64, b: f64) -> (f64, f64) {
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
        assert_eq!(exact::orient2d(a, b, [5.0, 5.0 + 1.0e-13]), 1);
        assert_eq!(exact::orient2d(a, b, [5.0, 5.0 - 1.0e-13]), -1);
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
        // The determinant of a huge configuration that cancels exactly: the filter cannot decide, the expansion does.
        let big = 1.0e7;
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

    /// A deterministic set of points with integer coordinates, sorted by `(x, y)`.
    fn random_points(n: usize, seed: u64, span: i64) -> Vec<[f64; 3]> {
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
        points
    }

    #[test]
    fn the_triangulation_is_delaunay_and_consistent() {
        for (n, seed, span) in [(12, 11, 20), (40, 22, 100), (120, 33, 400)] {
            let points = random_points(n, seed, span);
            assert!(points.len() >= 3);
            let hull = convex_hull(&points);
            let mesh = build_mesh(&points, &hull).expect("the triangulation is built");
            // Every triangle is counter-clockwise and no other point is strictly inside its circumcircle.
            for tri in &mesh.tri {
                let (a, b, c) = (xy(points[tri[0]]), xy(points[tri[1]]), xy(points[tri[2]]));
                assert_eq!(
                    exact::orient2d(a, b, c),
                    1,
                    "the triangle {tri:?} is counter-clockwise"
                );
                for (k, p) in points.iter().enumerate() {
                    if tri.contains(&k) {
                        continue;
                    }
                    assert!(
                        exact::incircle(a, b, c, xy(*p)) <= 0,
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
            let mut used = vec![false; points.len()];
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
                .map(|tri| area(xy(points[tri[0]]), xy(points[tri[1]]), xy(points[tri[2]])))
                .sum();
            let mut hull_area = 0.0;
            for i in 0..hull.len() {
                let (a, b) = (xy(points[hull[i]]), xy(points[hull[(i + 1) % hull.len()]]));
                hull_area += 0.5 * (a[0] * b[1] - b[0] * a[1]);
            }
            assert!(
                (triangles_area - hull_area).abs() <= 1e-9 * hull_area.abs().max(1.0),
                "the triangles cover the hull: {triangles_area} vs {hull_area}"
            );
            // Euler: `T = 2n − 2 − h`, with `h` the points of the boundary of the hull.
            let mut on_boundary = vec![false; points.len()];
            for &h in &hull {
                on_boundary[h] = true;
            }
            for i in 0..hull.len() {
                let (a, b) = (points[hull[i]], points[hull[(i + 1) % hull.len()]]);
                for (k, p) in points.iter().enumerate() {
                    if exact::orient2d(xy(a), xy(b), xy(*p)) == 0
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
                2 * points.len() - 2 - h,
                "Euler with {h} points in the boundary of the hull"
            );
        }
    }

    #[test]
    fn the_hull_is_counter_clockwise_and_extreme() {
        let points = random_points(60, 44, 200);
        let hull = convex_hull(&points);
        assert!(hull.len() >= 3);
        for i in 0..hull.len() {
            let (a, b) = (xy(points[hull[i]]), xy(points[hull[(i + 1) % hull.len()]]));
            for p in &points {
                assert!(
                    exact::orient2d(a, b, xy(*p)) >= 0,
                    "every point is to the left of the edge {i} of the hull"
                );
            }
        }
        // No point of the hull is on the segment of two other consecutive vertices (only extreme vertices).
        for i in 0..hull.len() {
            let (a, b, c) = (
                xy(points[hull[i]]),
                xy(points[hull[(i + 1) % hull.len()]]),
                xy(points[hull[(i + 2) % hull.len()]]),
            );
            assert_eq!(
                exact::orient2d(a, b, c),
                1,
                "the hull turns at the vertex {i}"
            );
        }
    }

    #[test]
    fn the_lu_solves_a_small_system() {
        // 3x + y = 7; x + 2y = 8 → x = 1.2, y = 3.4
        let mut a = vec![3.0, 1.0, 1.0, 2.0];
        let mut b = vec![7.0, 8.0];
        lu_solve(&mut a, &mut b, 2).unwrap();
        assert!((b[0] - 1.2).abs() <= 1e-15 && (b[1] - 3.4).abs() <= 1e-15);
        // A singular matrix is rejected.
        let mut a = vec![1.0, 2.0, 2.0, 4.0];
        let mut b = vec![1.0, 2.0];
        assert!(lu_solve(&mut a, &mut b, 2).is_err());
    }
}
