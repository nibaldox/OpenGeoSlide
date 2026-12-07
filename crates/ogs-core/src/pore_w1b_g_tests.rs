//! AG-W1b-g (contract `briefs/10_CONTRATOS_AG.md`, F10.4 and F10.8): the query of the pressure grids by the single function
//! of `u`, on a prepared model without a slicer. Each test builds the query of one base by hand and compares with the
//! **definition** of F10.4, written here with the geometry of the base and nothing of the engine:
//!
//! - the three quantities and their conversion (`total_head`: `γw·(H − y)`; `pressure_head`: `γw·hp`; `pore_pressure`: `p`);
//! - the clip `u < 0 → 0`;
//! - the rule of the default line (over it `u = 0`, under it the grid);
//! - `outside: "error"` (the query fails as [`PoreFailure::Outside`], never as `u = 0`) and `outside: "extrapolate"` (the
//!   spline, counted for the note `pore_grid_extrapolated`);
//! - a failure of the grid (`InvalidModel`) that is not an `outside` and is not a zero;
//! - the mirror `x → −x`;
//! - the pressure of a grid at a point ([`PointWater::Grid`]) and the count of the note over a whole slicing.
//!
//! The consumers and the analysis (fixed surface, search, warnings) are tested in `tests/ag_w1b_g_grid.rs`.

use crate::geometry::PreparedModel;
use crate::model::Model;
use crate::pore::{
    BaseQuery, PointWater, PoreFailure, PoreNotes, SliceEdges, material_pressure, point_water,
};
use serde_json::{Value, json};

const GW: f64 = 10.0;

/// A 40 × 20 box of one material `m` on the grid `g`, `γw = 10`, with the default line at `y = 10` (`line = false` removes it).
fn doc(grid: Value, line: bool) -> Value {
    let mut water = json!({"unit_weight": GW, "pore_grids": [grid]});
    if line {
        water["piezometric_line"] = json!([[0, 10.0], [40, 10.0]]);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "m", "name": "M", "model": "mohr_coulomb", "unit_weight": 18.0, "cohesion": 5.0,
             "friction_angle": 30.0, "pore_grid": "g"}
        ],
        "regions": [{"material": "m", "polygon": [[0,0],[40,0],[40,20],[0,20]]}],
        "water": water,
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 10,
                     "surface": {"type": "circle", "xc": 20.0, "yc": 30.0, "r": 28.0}}
    })
}

fn grid(quantity: &str, interpolation: &str, outside: &str, points: Value) -> Value {
    json!({"id": "g", "quantity": quantity, "interpolation": interpolation, "outside": outside, "points": points})
}

/// The corners of `[x0, x1] × [y0, y1]` with the value `v(x, y)`: a plane `v` is reproduced exactly by `tin` and by `tps`.
fn corners(x0: f64, x1: f64, y0: f64, y1: f64, v: impl Fn(f64, f64) -> f64) -> Value {
    json!([
        [x0, y0, v(x0, y0)],
        [x1, y0, v(x1, y0)],
        [x0, y1, v(x0, y1)],
        [x1, y1, v(x1, y1)]
    ])
}

fn prepared(doc: &Value) -> PreparedModel {
    let model: Model = serde_json::from_value(doc.clone()).unwrap();
    crate::pore::validate(&model).unwrap();
    PreparedModel::new(&model).unwrap()
}

/// The pressure at the base `[xl, xr]` of a slice whose midpoint of the base is at `y`, and the notes it raised.
fn query(pm: &PreparedModel, xl: f64, xr: f64, y: f64) -> (Result<f64, PoreFailure>, PoreNotes) {
    let column = [(0.0, 20.0, 0)];
    let edges = SliceEdges {
        x_left: xl,
        x_right: xr,
        y_base_left: y,
        y_base_right: y,
        y_top_mid: 20.0,
    };
    let mut notes = PoreNotes::default();
    let q = BaseQuery {
        pm,
        edges,
        material: 0,
        column: &column,
        udls: &[],
        piezo: pm.piezometric_y(0.5 * (xl + xr)),
        sigma_v: 100.0,
        u_initial: 0.0,
    };
    let u = material_pressure(&q, &mut notes).map(|b| {
        assert_eq!(b.excess, 0.0, "a grid carries no excess of B̄ here");
        b.u
    });
    (u, notes)
}

fn close(a: f64, b: f64) {
    assert!(
        (a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1.0),
        "{a} against {b}"
    );
}

// ---------------------------------------------------------------------------------------- the three quantities

/// F10.4: the declared quantity is interpolated at `(x_m, y_m)` and then converted. Each field is a plane, so the
/// interpolation is exact and the expected `u` is the formula at the point.
#[test]
fn the_three_quantities_are_converted_to_pressure() {
    let (x, y) = (11.0, 6.0);
    // `H = 12 + 0.05x + 0.2y`, `hp = 3 + 0.1x − 0.1y`, `p = 20 + x + 2y`.
    let h = |x: f64, y: f64| 12.0 + 0.05 * x + 0.2 * y;
    let hp = |x: f64, y: f64| 3.0 + 0.1 * x - 0.1 * y;
    let p = |x: f64, y: f64| 20.0 + x + 2.0 * y;
    for (quantity, expected) in [
        ("total_head", GW * (h(x, y) - y)),
        ("pressure_head", GW * hp(x, y)),
        ("pore_pressure", p(x, y)),
    ] {
        let v: &dyn Fn(f64, f64) -> f64 = match quantity {
            "total_head" => &h,
            "pressure_head" => &hp,
            _ => &p,
        };
        for interpolation in ["tin", "tps"] {
            let pm = prepared(&doc(
                grid(
                    quantity,
                    interpolation,
                    "error",
                    corners(0.0, 40.0, 0.0, 20.0, v),
                ),
                false,
            ));
            let (u, notes) = query(&pm, 10.0, 12.0, y);
            close(u.unwrap(), expected);
            assert_eq!(notes, PoreNotes::default(), "{quantity} {interpolation}");
        }
    }
    // The conversion of `total_head` subtracts `y`: the same head at another elevation gives another pressure.
    let pm = prepared(&doc(
        grid(
            "total_head",
            "tin",
            "error",
            corners(0.0, 40.0, 0.0, 20.0, |_, _| 15.0),
        ),
        false,
    ));
    close(query(&pm, 10.0, 12.0, 4.0).0.unwrap(), GW * (15.0 - 4.0));
    close(query(&pm, 10.0, 12.0, 9.0).0.unwrap(), GW * (15.0 - 9.0));
}

/// F10.4: `u < 0 → 0` (no suction in v0.10), for each quantity, with the value of the grid negative at the base.
#[test]
fn a_negative_pressure_is_clipped_to_zero() {
    let cases = [
        // `H` under the base: `γw·(H − y) < 0`.
        ("total_head", 5.0),
        ("pressure_head", -2.0),
        ("pore_pressure", -7.0),
    ];
    for (quantity, value) in cases {
        for interpolation in ["tin", "tps"] {
            let pm = prepared(&doc(
                grid(
                    quantity,
                    interpolation,
                    "error",
                    corners(0.0, 40.0, 0.0, 20.0, |_, _| value),
                ),
                false,
            ));
            let (u, _) = query(&pm, 10.0, 12.0, 6.0);
            let u = u.unwrap();
            assert_eq!(u, 0.0, "{quantity} {interpolation}: {u}");
            assert!(u.is_sign_positive(), "a clipped pressure is +0");
        }
    }
    // And the clip leaves the positive part alone: the same grid read where `H − y > 0`.
    let pm = prepared(&doc(
        grid(
            "total_head",
            "tin",
            "error",
            corners(0.0, 40.0, 0.0, 20.0, |_, _| 5.0),
        ),
        false,
    ));
    close(query(&pm, 10.0, 12.0, 1.0).0.unwrap(), GW * 4.0);
}

/// F10.4, review H (H-02): the clip `u < 0 → 0` comes **after** the conversion. A `total_head` that is itself negative (`H = −5`,
/// a model under the datum) with the base at `y = −10` is `u = γw·(H − y) = 5·γw`; clipping the head before converting
/// (`max(H, 0) = 0`) would give `10·γw`. Where the converted pressure is negative the result is `+0`, not `−0`.
#[test]
fn the_clip_is_after_the_conversion_with_a_negative_head() {
    for interpolation in ["tin", "tps"] {
        let pm = prepared(&doc(
            grid(
                "total_head",
                interpolation,
                "error",
                corners(0.0, 40.0, -20.0, 0.0, |_, _| -5.0),
            ),
            false,
        ));
        let u = query(&pm, 10.0, 12.0, -10.0).0.unwrap();
        close(u, 5.0 * GW);
        assert!(
            (u - 10.0 * GW).abs() > 1.0,
            "{interpolation}: the head was clipped before the conversion"
        );
        // Over the head (`y = −3`, `H − y = −2`) the pressure is clipped to `+0`.
        let clipped = query(&pm, 10.0, 12.0, -3.0).0.unwrap();
        assert_eq!(clipped, 0.0, "{interpolation}");
        assert!(
            clipped.is_sign_positive(),
            "{interpolation}: the clip gives +0, not -0"
        );
        // Exactly at the head: `H − y = 0` is `+0` too (`γw·(−5 − (−5)) = +0`).
        let at_head = query(&pm, 10.0, 12.0, -5.0).0.unwrap();
        assert_eq!(at_head, 0.0);
        assert!(at_head.is_sign_positive());
    }
}

// ------------------------------------------------------------------------------- the rule of the default line

/// F10.4: with a default line, over it `u = 0` and under it the grid (the rule of Slide2 with a Water Table); without one,
/// the grid answers everywhere. The grid is the constant 25.
#[test]
fn over_the_default_line_the_pressure_is_zero_and_under_it_the_grid() {
    let g = grid(
        "pore_pressure",
        "tin",
        "error",
        corners(0.0, 40.0, 0.0, 20.0, |_, _| 25.0),
    );
    let with_line = prepared(&doc(g.clone(), true));
    close(query(&with_line, 10.0, 12.0, 6.0).0.unwrap(), 25.0);
    close(query(&with_line, 10.0, 12.0, 9.99).0.unwrap(), 25.0);
    assert_eq!(
        query(&with_line, 10.0, 12.0, 10.0).0.unwrap(),
        0.0,
        "on the line"
    );
    assert_eq!(
        query(&with_line, 10.0, 12.0, 12.0).0.unwrap(),
        0.0,
        "over it"
    );
    let without = prepared(&doc(g, false));
    close(query(&without, 10.0, 12.0, 12.0).0.unwrap(), 25.0);
}

/// F10.4: over the default line the grid is not even asked, so a base there that is outside the hull is not an error.
#[test]
fn over_the_default_line_the_grid_is_not_asked() {
    // The grid covers `y ∈ [0, 8]`; the line is at 10.
    let g = grid(
        "pore_pressure",
        "tin",
        "error",
        corners(0.0, 40.0, 0.0, 8.0, |_, _| 25.0),
    );
    let pm = prepared(&doc(g, true));
    let (u, notes) = query(&pm, 10.0, 12.0, 12.0);
    assert_eq!(u.unwrap(), 0.0);
    assert_eq!(notes.grid_outside, 0);
    // Under the line and over the hull (`8 < y < 10`) it is outside.
    let (u, notes) = query(&pm, 10.0, 12.0, 9.0);
    assert_eq!(u, Err(PoreFailure::Outside));
    assert_eq!(notes.grid_outside, 1);
}

// --------------------------------------------------------------------------------------------------- `outside`

/// F10.4, `outside: "error"`: a base outside the hull is the failure `Outside`, counted, and never `u = 0`; a base on the
/// boundary of the hull is inside.
#[test]
fn outside_error_is_a_failure_and_not_a_zero() {
    let pts = corners(10.0, 30.0, 0.0, 8.0, |_, _| 40.0);
    for interpolation in ["tin", "tps"] {
        let pm = prepared(&doc(
            grid("pore_pressure", interpolation, "error", pts.clone()),
            false,
        ));
        for (xl, xr, y) in [
            (33.0, 35.0, 4.0),
            (14.0, 16.0, 9.0),
            (1.0, 3.0, 4.0),
            (14.0, 16.0, -1.0),
        ] {
            let (u, notes) = query(&pm, xl, xr, y);
            assert_eq!(u, Err(PoreFailure::Outside), "{interpolation} ({xl}, {y})");
            assert_eq!(notes.grid_outside, 1);
            assert_eq!(
                notes.grid_extrapolated, 0,
                "an error is not an extrapolation"
            );
        }
        // On the boundary and inside.
        close(query(&pm, 9.0, 11.0, 4.0).0.unwrap(), 40.0);
        close(query(&pm, 29.0, 31.0, 8.0).0.unwrap(), 40.0);
        close(query(&pm, 19.0, 21.0, 4.0).0.unwrap(), 40.0);
    }
}

/// F10.4, `outside: "extrapolate"` (`tps`): the spline is evaluated and the queries outside are counted; the note
/// `pore_grid_extrapolated` is in the codes exactly when the count is above 0.
#[test]
fn extrapolate_evaluates_the_spline_and_counts_the_queries_outside() {
    // `p = 20 + x + 2y` on a plane: the spline reproduces it exactly, also outside.
    let p = |x: f64, y: f64| 20.0 + x + 2.0 * y;
    let pm = prepared(&doc(
        grid(
            "pore_pressure",
            "tps",
            "extrapolate",
            corners(10.0, 30.0, 0.0, 8.0, p),
        ),
        false,
    ));
    let mut notes = PoreNotes::default();
    let outside = [
        (33.0, 35.0, 4.0),
        (1.0, 3.0, 4.0),
        (14.0, 16.0, 9.0),
        (14.0, 16.0, 12.0),
    ];
    for (i, (xl, xr, y)) in outside.into_iter().enumerate() {
        let column = [(0.0, 20.0, 0)];
        let q = BaseQuery {
            pm: &pm,
            edges: SliceEdges {
                x_left: xl,
                x_right: xr,
                y_base_left: y,
                y_base_right: y,
                y_top_mid: 20.0,
            },
            material: 0,
            column: &column,
            udls: &[],
            piezo: None,
            sigma_v: 100.0,
            u_initial: 0.0,
        };
        let got = material_pressure(&q, &mut notes).unwrap().u;
        close(got, p(0.5 * (xl + xr), y));
        assert_eq!(notes.grid_extrapolated, i + 1, "one per query outside");
    }
    assert_eq!(notes.grid_outside, 0);
    assert_eq!(notes.codes(), vec!["pore_grid_extrapolated".to_string()]);
    // Inside: no count, no code.
    let (u, notes) = query(&pm, 19.0, 21.0, 4.0);
    close(u.unwrap(), p(20.0, 4.0));
    assert_eq!(notes.grid_extrapolated, 0);
    assert!(notes.codes().is_empty());
}

// ------------------------------------------------------------------------------- a failure of the grid, not an outside

/// E20h: a numerical failure of the grid is `InvalidModel` that names the grid; it is not an `outside` (it is not counted
/// as one) and it is not a pressure of zero. The base is where the grid cannot be evaluated: at an abscissa under the
/// safe domain of its exact predicates.
#[test]
fn a_failure_of_the_grid_is_invalid_model_and_not_outside() {
    for outside in ["error", "extrapolate"] {
        let pm = prepared(&doc(
            grid(
                "pore_pressure",
                "tps",
                outside,
                corners(0.0, 40.0, 0.0, 20.0, |x, y| 20.0 + x + 2.0 * y),
            ),
            false,
        ));
        let (u, notes) = query(&pm, 1e-300, 3e-300, 4.0);
        match u {
            Err(PoreFailure::Invalid(crate::OgsError::InvalidModel(why))) => {
                assert!(why.contains("la grilla 'g'"), "{why}");
            }
            other => panic!("{outside}: {other:?}"),
        }
        assert_eq!(notes.grid_outside, 0, "it is not an outside");
        assert_eq!(notes.grid_extrapolated, 0);
    }
}

// ------------------------------------------------------------------------------------------------------- mirror

/// F10.4: the interpolation does not depend on the order of the points, and the mirror `x → −x` of the grid and of the base
/// gives the same pressure (`tin` and `tps`, a field that is not a plane).
#[test]
fn the_mirror_of_a_grid_gives_the_same_pressure() {
    let points = [
        [2.0, 1.0, 31.0],
        [9.0, 0.5, 52.0],
        [17.0, 2.0, 44.0],
        [30.0, 1.5, 61.0],
        [38.0, 0.0, 70.0],
        [4.0, 9.0, 12.0],
        [15.0, 8.0, 20.0],
        [26.0, 9.5, 9.0],
        [37.0, 8.5, 25.0],
        [21.0, 5.0, 38.0],
    ];
    let make = |mirror: bool, interpolation: &str| {
        let s = if mirror { -1.0 } else { 1.0 };
        let pts: Vec<Value> = points
            .iter()
            .map(|p| json!([s * p[0], p[1], p[2]]))
            .collect();
        let mut d = doc(
            grid("pore_pressure", interpolation, "error", Value::Array(pts)),
            false,
        );
        let x = |v: f64| s * v;
        d["regions"][0]["polygon"] = if mirror {
            json!([[x(0.0), 0], [x(40.0), 0], [x(40.0), 20], [x(0.0), 20]])
        } else {
            d["regions"][0]["polygon"].clone()
        };
        if mirror {
            d["slope"]["direction"] = json!("left_to_right");
            d["analysis"]["surface"]["xc"] = json!(-20.0);
        }
        prepared(&d)
    };
    for interpolation in ["tin", "tps"] {
        let (a, b) = (make(false, interpolation), make(true, interpolation));
        for (xl, xr, y) in [
            (10.0, 12.0, 2.0),
            (20.5, 21.5, 4.0),
            (30.0, 33.0, 6.0),
            (3.0, 4.0, 1.5),
        ] {
            let (ua, _) = query(&a, xl, xr, y);
            let (ub, _) = query(&b, -xr, -xl, y);
            let (ua, ub) = (ua.unwrap(), ub.unwrap());
            assert!(
                (ua - ub).abs() <= 1e-9 * ua.abs().max(1.0),
                "{interpolation} ({xl}, {y}): {ua} against {ub}"
            );
        }
    }
}

// --------------------------------------------------------------------------------------------------- at a point

/// F10.4 at a point (the faces of E13k and the reinforcements read it through `point_water`): `u(y)` is the grid under the
/// default line, `0` over it, `NaN` (never `0`) outside the hull with `outside: "error"`, and the spline with `extrapolate`.
#[test]
fn a_grid_at_a_point_gives_its_pressure_and_never_a_silent_zero() {
    let p = |x: f64, y: f64| 20.0 + x + 2.0 * y;
    fn at(pm: &PreparedModel) -> crate::pore::GridWater<'_> {
        match point_water(pm, 0, 20.0, 20.0) {
            PointWater::Grid(g) => g,
            other => panic!("{other:?}"),
        }
    }
    // `p` on `y ∈ [0, 8]`, the line at 10.
    let pm = prepared(&doc(
        grid(
            "pore_pressure",
            "tin",
            "error",
            corners(0.0, 40.0, 0.0, 8.0, p),
        ),
        true,
    ));
    let w = at(&pm);
    close(w.u_at(4.0), p(20.0, 4.0));
    assert_eq!(w.u_at(10.0), 0.0, "on the line");
    assert_eq!(w.u_at(15.0), 0.0, "over the line the grid is not asked");
    assert!(
        w.u_at(9.0).is_nan(),
        "between the hull and the line: no pressure, not zero"
    );
    // The integral over a piece under the line is the integral of the plane (Simpson is exact on it).
    let exact = |lo: f64, hi: f64| (20.0 + 20.0) * (hi - lo) + (hi * hi - lo * lo);
    close(w.integral(1.0, 6.0), exact(1.0, 6.0));
    assert!(
        w.integral(1.0, 9.5).is_nan(),
        "a piece that leaves the hull has no force"
    );
    // Over the line: nothing to integrate, and the grid is not asked.
    assert_eq!(w.integral(11.0, 14.0), 0.0);
    // Extrapolation by declaration: the spline outside the hull.
    let pm = prepared(&doc(
        grid(
            "pore_pressure",
            "tps",
            "extrapolate",
            corners(0.0, 40.0, 0.0, 8.0, p),
        ),
        true,
    ));
    close(at(&pm).u_at(9.0), p(20.0, 9.0));
}

/// Review H (H-03): the integral of a face over a grid is exact for a field that is linear in `y`, where the trapezoid is exact
/// too, so that case does not tell Simpson from the trapezoid. With a quadratic in `y` (`v = 20 + 0.01x + 2y + 0.02y²`, a `tps` grid
/// of 5 × 5) the integral over `[0, 8]` agrees with a fine reference (Simpson of 8192 panels of `u_at`) to 1e-6: Simpson of 32
/// panels is at 2.2e-9 and the trapezoid at 5.3e-6.
#[test]
fn the_integral_of_a_face_is_simpson_and_not_the_trapezoid() {
    let v = |x: f64, y: f64| 20.0 + 0.01 * x + 2.0 * y + 0.02 * y * y;
    let points: Vec<Value> = [0.0, 10.0, 20.0, 30.0, 40.0]
        .into_iter()
        .flat_map(|x| {
            [0.0, 2.0, 4.0, 6.0, 8.0]
                .into_iter()
                .map(move |y| json!([x, y, v(x, y)]))
        })
        .collect();
    let pm = prepared(&doc(
        grid("pore_pressure", "tps", "error", json!(points)),
        false,
    ));
    let w = match point_water(&pm, 0, 20.0, 20.0) {
        PointWater::Grid(g) => g,
        other => panic!("{other:?}"),
    };
    // The reference: Simpson of 8192 panels on the very same `u_at` (the spline, whatever it is between the nodes).
    let (lo, hi, n) = (0.0, 8.0, 8192);
    let h = (hi - lo) / n as f64;
    let reference: f64 = (0..n)
        .map(|i| {
            let a = lo + i as f64 * h;
            h / 6.0 * (w.u_at(a) + 4.0 * w.u_at(a + 0.5 * h) + w.u_at(a + h))
        })
        .sum();
    let got = w.integral(lo, hi);
    assert!(reference.is_finite() && reference > 100.0, "{reference}");
    let error = (got - reference).abs() / reference;
    assert!(
        error <= 1e-6,
        "relative error {error:e} against the fine reference ({got} / {reference})"
    );
}

/// A material without a grid keeps `point_water` as it was (a line or `ru`): the grid does not leak into the others.
#[test]
fn a_material_without_a_grid_is_not_a_grid_at_a_point() {
    let mut d = doc(
        grid(
            "pore_pressure",
            "tin",
            "error",
            corners(0.0, 40.0, 0.0, 20.0, |_, _| 25.0),
        ),
        true,
    );
    d["materials"][0]
        .as_object_mut()
        .unwrap()
        .remove("pore_grid");
    d["water"]["pore_grids"] = json!([]);
    let model: Model = serde_json::from_value(d).unwrap();
    let pm = PreparedModel::new(&model).unwrap();
    assert!(matches!(
        point_water(&pm, 0, 20.0, 20.0),
        PointWater::Line { .. }
    ));
}

// ------------------------------------------------------------------------------------- over a whole slicing

/// The note over a slicing: the count of `SlicedSurface::pore_grid_extrapolated` is the number of bases of the surface
/// whose midpoint is under the default line and outside the hull, counted here from the report of the slices with the
/// hull written by hand; the note is in `notes` exactly when the count is above 0.
#[test]
fn the_slicing_counts_the_bases_that_were_extrapolated() {
    use crate::loads::LoadCase;
    use crate::surface::Surface;
    let p = |x: f64, _y: f64| 5.0 + 0.5 * x;
    // The grid covers `x ∈ [14, 30]`, `y ∈ [0, 14]`; the default line (`y = 10`) is under the ground.
    let mut d = doc(
        grid(
            "pore_pressure",
            "tps",
            "extrapolate",
            corners(14.0, 30.0, 0.0, 14.0, p),
        ),
        true,
    );
    // The lowest point of this circle is `y = 8`: it is under the line (`y = 10`) only for `x ∈ [10.8, 29.2]`.
    d["analysis"]["surface"]["r"] = json!(22.0);
    let model: Model = serde_json::from_value(d).unwrap();
    crate::pore::validate(&model).unwrap();
    let pm = PreparedModel::new(&model).unwrap();
    let surface = Surface::from_spec(model.analysis.surface.as_ref().unwrap());
    let loads = LoadCase::default();
    let sliced = crate::slicer::slice_surface_cracked(&pm, &surface, 20, &loads, None).unwrap();
    let expected = sliced
        .slices
        .iter()
        .filter(|s| s.weight > 0.0)
        .filter(|s| {
            let (x, y) = (
                0.5 * (s.x_left + s.x_right),
                0.5 * (s.y_base_left + s.y_base_right),
            );
            y < 10.0 && !((14.0..=30.0).contains(&x) && (0.0..=14.0).contains(&y))
        })
        .count();
    assert!(
        expected > 0,
        "the surface must leave the hull under the line"
    );
    assert_eq!(sliced.pore_grid_extrapolated, expected);
    assert!(
        sliced.notes.contains(&"pore_grid_extrapolated".to_string()),
        "{:?}",
        sliced.notes
    );
    // A grid that covers the whole model: no count and no note.
    let mut d = doc(
        grid(
            "pore_pressure",
            "tps",
            "extrapolate",
            corners(0.0, 40.0, 0.0, 20.0, p),
        ),
        true,
    );
    d["analysis"]["surface"]["r"] = json!(22.0);
    let model: Model = serde_json::from_value(d).unwrap();
    let pm = PreparedModel::new(&model).unwrap();
    let sliced = crate::slicer::slice_surface_cracked(&pm, &surface, 20, &loads, None).unwrap();
    assert_eq!(sliced.pore_grid_extrapolated, 0);
    assert!(!sliced.notes.contains(&"pore_grid_extrapolated".to_string()));
}

// ------------------------------------------------------------------------------ the bisection of `excess_force` (PUL-2, K-02)

/// K-02, M6 of the review (`0..60` → `0..0`: the cut is the midpoint of the panel): the part of a face with pressure is found by
/// bisection where the grid crosses `u = 0` inside a half-panel, and it is the exact integral of `B̄·Δσv(y)` up to the crossing.
/// The face is `y ∈ [2, 16]` (the half-panels are `14/64 = 0.21875` long) and the crossing is at `y = 7.3`, inside the half-panel
/// `[7.21875, 7.4375]`, whose midpoint (`7.328125`) is not the crossing. `Δσv(y) = base + γ·(hi − y)` is linear: with
/// `B̄ = 0.6`, `base = 50` and `γ = 20` the integral is `B̄·[base·h + γ·(hi·h − (b² − a²)/2)]` over `[a, b]` (the part with pressure).
#[test]
fn the_excess_of_a_face_is_cut_where_the_grid_crosses_zero_inside_a_panel() {
    let (lo, hi, crossing) = (2.0, 16.0, 7.3);
    let (bbar, base, gamma) = (0.6, 50.0, 20.0);
    let integral = |a: f64, b: f64, fill: Option<f64>| {
        let g = fill.unwrap_or(0.0);
        bbar * (base * (b - a) + g * (hi * (b - a) - 0.5 * (b * b - a * a)))
    };
    // `u = γw·(H − y)⁺` with `H = 7.3`: pressure under the crossing (the end `lo` has it, the end `hi` does not).
    let below = doc(
        grid(
            "total_head",
            "tin",
            "error",
            corners(-1.0, 41.0, -1.0, 21.0, |_, _| crossing),
        ),
        false,
    );
    // `u = γw·(y − 7.3)⁺`: pressure over the crossing (the end `hi` has it, the end `lo` does not).
    let above = doc(
        grid(
            "pore_pressure",
            "tin",
            "error",
            corners(-1.0, 41.0, -1.0, 21.0, |_, y| GW * (y - crossing)),
        ),
        false,
    );
    for (name, d, part) in [
        ("under", below, (lo, crossing)),
        ("over", above, (crossing, hi)),
    ] {
        let pm = prepared(&d);
        let PointWater::Grid(water) = point_water(&pm, 0, 10.0, 10.0) else {
            panic!("{name}: the material reads a grid");
        };
        for fill in [None, Some(gamma)] {
            let got = water.excess_force(bbar, base, fill, lo, hi);
            let expected = integral(part.0, part.1, fill);
            assert!(
                (got - expected).abs() <= 1e-9 * expected,
                "{name}, fill {fill:?}: {got} against {expected}"
            );
        }
    }
}
