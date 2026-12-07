//! AG-PUL2: the polish after the integration of W1b-int (reviews K, J, F and H, low findings; `briefs/AG_PUL2.md`).
//!
//! - K-01: the cycle `clear`/`take` of `pore::POINT_FAILURE` (a failure of a point query of one candidate or one analysis never
//!   reaches the next one), through a search whose candidates have the anchor inside and outside of the grid, interleaved, and
//!   through an M2 and two analyses in a row on the same thread.
//! - K-02: the bisection of `GridWater::excess_force` (in `pore_w1b_g_tests`, as a unit test of the crate).
//! - K-03, K-04: the message of the pile names the grid by its id; the counts of the message of a search agree in number.
//! - J-obs-3: the documentation says that the error of the face E13k is a measure and not a bound.
//! - F-obs-3: the note `piezometric_line_extended` in a search counts only the critical surface.
//! - Message of a search whose ranges `entry`/`exit` generate no candidate.
//! - PUL-4: O-2.1 (the message of a search with nothing evaluated names only `min_width` when the ranges are right) and L-01
//!   (the `clear` of the failures of point queries of the pile, MU10 of the review L).

use ogs_core::model::Model;
use ogs_core::report::{AnalysisReport, MethodReport};
use ogs_core::{OgsError, analyze};
use serde_json::{Value, json};

const GW: f64 = 9.81;

fn model(doc: &Value) -> Model {
    serde_json::from_value(doc.clone())
        .unwrap_or_else(|e| panic!("the document does not parse: {e}\n{doc}"))
}

fn run(doc: &Value) -> Result<AnalysisReport, OgsError> {
    analyze(&model(doc))
}

fn report(doc: &Value) -> MethodReport {
    run(doc)
        .unwrap_or_else(|e| panic!("the analysis failed: {e}\n{doc}"))
        .results
        .remove(0)
}

/// The evaluated and valid candidates of the search of a report.
fn search_counts(r: &MethodReport) -> (usize, usize) {
    let v = serde_json::to_value(r).unwrap();
    let get = |k: &str| {
        v["search"][k]
            .as_u64()
            .expect("the search reports its counts") as usize
    };
    (get("evaluated"), get("valid"))
}

// ---------------------------------------------------------------------------------------------------------- K-01

/// A slope of 20 over a rock (the model of `ag_w1b_g_grid`), every material over the grid `g` of the line `y = 6 + x/6`
/// (`pore_pressure`, planes) that covers `x ∈ [0, hull]`, and an `interface` anchor from `(36, 12)` to `(15, 12)`: its head
/// is at `x = 36`, outside the hull when `hull < 36`, so a candidate whose arc crosses the anchor reads the grid outside.
fn anchored(hull: f64) -> Value {
    let mut d = json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 19.0,
             "cohesion": 5.0, "friction_angle": 30.0, "pore_grid": "g"},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "cohesion": 40.0, "friction_angle": 38.0, "pore_grid": "g"}
        ],
        "regions": [
            {"material": "soil", "polygon": [[0,10],[10,10],[30,20],[60,20],[60,5],[0,5]]},
            {"material": "rock", "polygon": [[0,0],[60,0],[60,5],[0,5]]}
        ],
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12}
    });
    let pts: Vec<Value> = [0.0, hull]
        .iter()
        .flat_map(|&x| {
            [-10.0, 0.0, 5.0, 10.0, 20.0, 25.0].map(|y| json!([x, y, GW * (6.0 + x / 6.0 - y)]))
        })
        .collect();
    d["water"] = json!({"unit_weight": GW, "pore_grids": [{"id": "g", "quantity": "pore_pressure",
        "interpolation": "tin", "outside": "error", "points": pts}]});
    d["reinforcements"] = json!([{"type": "anchor", "id": "a1", "x1": 36.0, "y1": 12.0, "x2": 15.0, "y2": 12.0,
        "application": "passive", "tensile_capacity": 1.0e6, "direction": "axial",
        "pullout": {"model": "interface", "adhesion": 2, "friction_angle": 28, "coverage": 1}}]);
    d
}

/// K-01, the search of the review: entries in `[20, 30]`, exits in `[0, 12]`. Some candidates cross the anchor (a point that
/// the grid answers when the hull covers it), the others do not touch it.
fn mixed_search(hull: f64, refine: bool) -> Value {
    let mut d = anchored(hull);
    d["analysis"]["search"] = json!({"type": "circular_entry_exit", "entry": [20.0, 30.0], "exit": [0.0, 12.0],
        "n_entry": 3, "n_exit": 4, "n_radius": 4, "refine": refine});
    d
}

/// The evaluated and valid candidates of a search, also when it has no valid surface (they are in the message then).
fn counts_of(doc: &Value) -> (usize, usize) {
    match run(doc) {
        Ok(mut r) => search_counts(&r.results.remove(0)),
        Err(OgsError::NoValidSurface(msg)) => {
            let inner = msg.split('(').nth(1).unwrap_or_else(|| panic!("{msg}"));
            let mut it = inner.split_whitespace();
            let e = it
                .next()
                .and_then(|t| t.parse().ok())
                .unwrap_or_else(|| panic!("{msg}"));
            let v = it
                .nth(1)
                .and_then(|t| t.parse().ok())
                .unwrap_or_else(|| panic!("{msg}"));
            (e, v)
        }
        Err(e) => panic!("{e}"),
    }
}

/// The circle of the fixed surface of the anchor: it crosses the anchor at `x ≈ 21.7`.
fn fixed(hull: f64) -> Value {
    let mut d = anchored(hull);
    d["analysis"]["surface"] = json!({"type": "circle", "xc": 10.0, "yc": 38.0, "r": 28.5});
    d
}

/// The M2 of the review (`h19_m2_search_hull25`): a search by sample over a grid that ends at `x = 25`.
fn m2_search(hull: f64) -> Value {
    let mut d = mixed_search(hull, false);
    d["analysis"]["search"]["n_radius"] = json!(3);
    d["analysis"]["probabilistic"] = json!({
        "variables": [{"id": "c", "target": {"material": "soil", "param": "cohesion"}, "dist": "normal", "sd": 2.0, "min": 0.0}],
        "reliability": {"method": "monte_carlo", "samples": 20, "seed": 3, "mode": "search_per_sample"}});
    d
}

/// K-01, M1 of the review (without the `clear` of the search): the counts of a search whose candidates have the anchor inside and
/// outside of the grid, interleaved, are exact. A candidate that crosses the anchor reads the grid at its head (`x = 36`): with
/// the hull `x ≤ 33` it is discarded for `pore_grid_outside`; the others are valid. The review measured 1816 evaluated and 1235
/// valid (FS 2.03931039); without the `clear` 8 valid candidates were lost to the state that an earlier candidate left on the
/// thread (1227). The discards are the evaluated minus the valid, and the grid alone explains the gap with the full hull.
#[test]
fn k01_a_search_with_anchors_inside_and_outside_counts_its_candidates_exactly() {
    let r = report(&mixed_search(33.0, true));
    assert_eq!(search_counts(&r), (1816, 1235));
    let fos = r.fos.expect("the search converges");
    assert!((fos - 2.039310391470561).abs() < 1e-9, "{fos}");
    // The same candidates (no refinement: the sets of candidates are equal) with a hull that covers the head of the anchor: the
    // candidates that the short hull discards are valid, and nothing else changes.
    let short = counts_of(&mixed_search(33.0, false));
    let full = counts_of(&mixed_search(60.0, false));
    assert_eq!(short, (160, 49));
    assert_eq!(full, (160, 106));
    // And the exact count of the discards for the grid, when every candidate has the anchor outside (the message of a search
    // without a valid surface says it): the hull `x ≤ 4` leaves every anchor head outside (`k06` of the review).
    let msg = match run(&mixed_search(4.0, true)) {
        Err(OgsError::NoValidSurface(msg)) => msg,
        other => panic!("{:?}", other.map(|_| "un informe")),
    };
    assert!(msg.contains("; 109 quedan fuera"), "{msg}");
}

/// K-01: what a thread did before does not change a search. The thread of the test runs an analysis that leaves failures of point
/// queries (a search over a grid that does not cover the anchor, and a fixed surface that does not) and then the search again:
/// the counts are those of the search on a thread that is new.
#[test]
fn k01_a_search_on_a_dirty_thread_gives_the_counts_of_a_new_one() {
    let on_a_new_thread = std::thread::spawn(|| counts_of(&mixed_search(33.0, true)))
        .join()
        .unwrap();
    assert_eq!(on_a_new_thread, (1816, 1235));
    for dirt in [fixed(33.0), mixed_search(4.0, true), fixed(36.0)] {
        let _ = run(&dirt);
        assert_eq!(counts_of(&mixed_search(33.0, true)), on_a_new_thread);
    }
}

/// K-01, M2 of the review (without the `clear` of the fixed surface): in an M2 by sample, the surface that the search of each
/// sample finds is analyzed again on a fixed surface, and a failure that the search left on the thread made it invalid
/// (`pore_grid_outside`; a model that converges came out as `NoValidSurface` with the hulls 20 and 25). The hull 25 ends before
/// the head of the anchor (`x = 36`), so a part of the candidates is discarded and the rest, which the anchor does not cross,
/// gives the 20 samples.
#[test]
fn k01_an_m2_with_a_search_per_sample_is_not_dirtied_by_the_discards_of_the_search() {
    for hull in [20.0, 25.0] {
        let r = run(&m2_search(hull)).unwrap_or_else(|e| panic!("hull {hull}: {e}"));
        let v = serde_json::to_value(&r).unwrap();
        let res = &v["probabilistic"]["reliability"]["results"][0];
        assert_eq!(res["status"], "converged", "hull {hull}: {res}");
        assert_eq!(res["n_valid"], 20, "hull {hull}");
        assert_eq!(res["n_failed"], 0, "hull {hull}");
        assert_eq!(res["failures"], json!([]), "hull {hull}");
        if hull == 25.0 {
            let mean = res["fos"]["mean"].as_f64().unwrap();
            assert!((mean - 2.4398940445322976).abs() < 1e-9, "{mean}");
        }
    }
    // Two analyses in a row on the same thread: the fixed surface after the M2 is the one of a new thread.
    let on_a_new_thread = std::thread::spawn(|| report(&fixed(60.0)).fos)
        .join()
        .unwrap();
    let _ = run(&m2_search(25.0));
    assert_eq!(report(&fixed(60.0)).fos, on_a_new_thread);
}

// ---------------------------------------------------------------------------------------------------------- K-03

/// The pile of Ito-Matsui of `ag_w1b_g_grid` (at `x = 40`, from the soil into the rock), over two grids: the soil reads the grid
/// `soil_grid` that covers `x ∈ [0, soil_hull]`, the rock reads `rock_grid` that covers `x ∈ [0, rock_hull]`.
fn piled(soil_grid: (&str, f64), rock_grid: (&str, f64)) -> Value {
    let mut d = anchored(60.0);
    let grid = |id: &str, hull: f64| {
        let pts: Vec<Value> = [0.0, hull]
            .iter()
            .flat_map(|&x| {
                [-10.0, 0.0, 5.0, 10.0, 20.0, 25.0].map(|y| json!([x, y, GW * (6.0 + x / 6.0 - y)]))
            })
            .collect();
        json!({"id": id, "quantity": "pore_pressure", "interpolation": "tin", "outside": "error", "points": pts})
    };
    d["water"]["pore_grids"] = json!([
        grid(soil_grid.0, soil_grid.1),
        grid(rock_grid.0, rock_grid.1)
    ]);
    d["materials"][0]["pore_grid"] = json!(soil_grid.0);
    d["materials"][1]["pore_grid"] = json!(rock_grid.0);
    d["reinforcements"] = json!([{"id": "P1", "type": "pile", "x1": 40.0, "y1": 14.0, "x2": 40.0, "y2": -5.0,
        "application": "passive", "direction": "angle", "angle": 0.0, "spacing": 1.6,
        "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}]);
    d["analysis"]["surface"] = json!({"type": "circle", "xc": 15.0, "yc": 38.0, "r": 28.5});
    d
}

/// K-03: the rejection of the pile names the grid that did not answer by its id (`la grilla 'g'`, as the grid of
/// `pore_grid.rs` does in its own errors), and not the one that did: with two grids it says which one.
#[test]
fn k03_the_pile_rejection_names_the_grid_that_does_not_cover_it() {
    for (soil, rock) in [("g_soil", "g_rock"), ("norte", "sur"), ("a", "b")] {
        // The grid of the soil ends before the pile (`x = 40`); the grid of the rock covers it.
        let msg = match run(&piled((soil, 30.0), (rock, 60.0))) {
            Err(OgsError::InvalidModel(msg)) => msg,
            other => panic!("{soil}: {:?}", other.map(|_| "un informe")),
        };
        assert!(msg.contains("pore_grid_outside"), "{msg}");
        assert!(msg.contains("lateral_pressure"), "{msg}");
        assert!(msg.contains(&format!("la grilla '{soil}'")), "{msg}");
        assert!(!msg.contains(&format!("'{rock}'")), "{msg}");
    }
    // The same pile when the grid that does not cover it is the one of the rock.
    let msg = match run(&piled(("g_soil", 60.0), ("g_rock", 30.0))) {
        Err(OgsError::InvalidModel(msg)) => msg,
        other => panic!("{:?}", other.map(|_| "un informe")),
    };
    assert!(msg.contains("la grilla 'g_rock'"), "{msg}");
    assert!(!msg.contains("'g_soil'"), "{msg}");
    // Both cover it: the pile is analyzed.
    assert!(run(&piled(("g_soil", 60.0), ("g_rock", 60.0))).is_ok());
}

/// L-01 of the review L: a Spencer analysis whose mass has a berm higher than the hull of its grid (`grid_id`, up to `y = 25`;
/// the berm reaches 30 at `x ∈ [33, 36]`). Its bases are inside the hull, so the surface is valid, but the vertical faces of the
/// diagnostic E13k run up to the berm and read the grid outside of it: the failure of that point query is noted on the thread and
/// nobody takes it (the diagnostic has no `clear`/`take` of its own, and it runs after the one of the reinforcements).
fn berm_over_the_grid(grid_id: &str) -> Value {
    let mut d = anchored(60.0);
    d["regions"] = json!([
        {"material": "soil", "polygon": [[0,10],[10,10],[30,20],[33,30],[36,30],[40,22],[60,22],[60,5],[0,5]]},
        {"material": "rock", "polygon": [[0,0],[60,0],[60,5],[0,5]]}
    ]);
    d["analysis"]["methods"] = json!(["spencer"]);
    d.as_object_mut().unwrap().remove("reinforcements");
    let pts: Vec<Value> = [0.0, 60.0]
        .iter()
        .flat_map(|&x| {
            [-10.0, 0.0, 5.0, 10.0, 20.0, 25.0].map(|y| json!([x, y, GW * (6.0 + x / 6.0 - y)]))
        })
        .collect();
    d["water"]["pore_grids"] = json!([{"id": grid_id, "quantity": "pore_pressure", "interpolation": "tin",
        "outside": "error", "points": pts}]);
    d["materials"][0]["pore_grid"] = json!(grid_id);
    d["materials"][1]["pore_grid"] = json!(grid_id);
    d["analysis"]["surface"] = json!({"type": "circle", "xc": 28.0, "yc": 45.0, "r": 38.0});
    d
}

/// L-01 (MU10 of the review L): `PileProfiles::try_with_step` forgets the failures of point queries before it builds the
/// profiles (`pore::clear_point_failure`), as the other three sites of the cycle do. Without it, a failure that an earlier
/// analysis on the same thread left (here, the faces of E13k over a berm higher than the grid) is the first one that the pile reads
/// (`POINT_FAILURE` keeps the first), and the rejection of the pile would name the grid of that analysis and not its own.
#[test]
fn l01_a_pile_names_its_own_grid_after_an_analysis_that_left_a_point_failure() {
    std::thread::spawn(|| {
        // The pile alone, on a thread that is new: the grid that does not cover it is named.
        for (soil, rock, own) in [
            (("soil", 30.0), ("rock", 60.0), "soil"),
            (("g_soil", 60.0), ("g_rock", 30.0), "g_rock"),
        ] {
            let msg = |d: &Value| match run(d) {
                Err(OgsError::InvalidModel(msg)) => msg,
                other => panic!("{own}: {:?}", other.map(|_| "un informe")),
            };
            let clean = msg(&piled(soil, rock));
            assert!(clean.contains(&format!("la grilla '{own}'")), "{clean}");
            // The analysis of the berm converges, and says that the faces could not be evaluated: the point queries of the grid
            // above its hull failed, and that is the state that it leaves.
            let first = report(&berm_over_the_grid("stale"));
            let warnings = serde_json::to_value(&first).unwrap()["warnings"].clone();
            assert!(first.fos.is_some(), "{warnings}");
            assert!(
                warnings
                    .as_array()
                    .is_some_and(|w| w.iter().any(|c| c == "interslice_shear_not_evaluated")),
                "{warnings}"
            );
            // The pile on the dirty thread says the same as on a new one: its own grid, and not `stale`.
            let dirty = msg(&piled(soil, rock));
            assert_eq!(dirty, clean);
            assert!(!dirty.contains("'stale'"), "{dirty}");
        }
    })
    .join()
    .unwrap();
}

// ---------------------------------------------------------------------------------------------------------- K-04

/// K-04: the count of a search with one candidate discarded by the grid says «1 queda fuera», not «1 quedan fuera» (`k09` of the
/// review: three candidates, none valid, only the anchor of one of them outside the hull).
#[test]
fn k04_one_candidate_outside_the_grid_is_said_in_the_singular() {
    let mut d = anchored(33.0);
    d["analysis"]["search"] = json!({"type": "circular_entry_exit", "entry": [23.333333333333332, 23.333333333333332],
        "exit": [10.0, 10.0], "n_entry": 1, "n_exit": 1, "n_radius": 1, "refine": false});
    let msg = match run(&d) {
        Err(OgsError::NoValidSurface(msg)) => msg,
        other => panic!("{:?}", other.map(|_| "un informe")),
    };
    assert!(
        msg.contains("(3 evaluadas, 0 válidas; 1 queda fuera de la envolvente de una grilla de presiones, pore_grid_outside)"),
        "{msg}"
    );
    // With several it stays in the plural (`k06` of the review, 109).
    let plural = match run(&mixed_search(4.0, true)) {
        Err(OgsError::NoValidSurface(msg)) => msg,
        other => panic!("{:?}", other.map(|_| "un informe")),
    };
    assert!(
        plural.contains("; 109 quedan fuera de la envolvente"),
        "{plural}"
    );
}

// ------------------------------------------------------------------------------------------------------ J-obs-3

fn repo(path: &str) -> String {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(path);
    std::fs::read_to_string(&root).unwrap_or_else(|e| panic!("{}: {e}", root.display()))
}

/// The text of a document without the marks of Markdown and with the lines joined: the phrases of a test do not depend on where
/// the line breaks.
fn flat(path: &str) -> String {
    repo(path)
        .replace(['*', '`'], "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// J-obs-3 (E20q §5): the error of the face E13k over a grid that crosses `u = 0` is a **measure** and not a bound. The limits
/// say that a layer thinner than the height of the face over 64 can be lost, that with `B̄` the error reaches 2,3e-3 at 0,1 m of the
/// foot, and that the factor of safety is never affected.
#[test]
fn j_obs_3_the_documentation_says_that_the_error_of_the_e13k_face_is_a_measure_and_not_a_bound() {
    for path in ["docs/limitaciones.md", "docs/formato-ogs-json.md"] {
        let doc = flat(path);
        for phrase in [
            "no una cota",
            "dividida por 64",
            "2,3e-3",
            "0,1 m del pie",
            "nunca al FS",
        ] {
            assert!(doc.contains(phrase), "{path}: falta «{phrase}»");
        }
    }
}

// ----------------------------------------------------------------------------- the search without candidates (lens H)

/// The slope of `anchored` without water or reinforcements: it falls toward `−x` (`right_to_left`), so the circles enter at the
/// crest, on the right, and leave at the toe, on the left.
fn dry_slope(direction: &str, entry: [f64; 2], exit: [f64; 2]) -> Value {
    let mut d = anchored(60.0);
    d.as_object_mut().unwrap().remove("reinforcements");
    d.as_object_mut().unwrap().remove("water");
    for m in d["materials"].as_array_mut().unwrap() {
        m.as_object_mut().unwrap().remove("pore_grid");
    }
    d["slope"] = json!({"direction": direction});
    d["analysis"]["search"] = json!({"type": "circular_entry_exit", "entry": entry, "exit": exit,
        "n_entry": 5, "n_exit": 5, "n_radius": 5, "refine": false});
    d
}

fn search_error(d: &Value) -> String {
    match run(d) {
        Err(OgsError::NoValidSurface(msg)) => msg,
        other => panic!("{:?}", other.map(|_| "un informe")),
    }
}

/// `h24b` of the review H: the ranges `entry`/`exit` are the mirror of the slope, so no circle can be built for its direction and
/// the search used to say «(0 evaluadas, 0 válidas)» without the reason. Now it says that the ranges generate no candidate for the
/// direction, and that `entry` and `exit` are to be revised (they may be inverted).
#[test]
fn a_search_whose_ranges_generate_no_candidate_says_why() {
    let cause = |direction: &str| {
        format!(
            "(0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido {direction}; revise entry y exit (por ejemplo, invertidos)"
        )
    };
    // `right_to_left` with the entry on the left and the exit on the right (inverted).
    let msg = search_error(&dry_slope("right_to_left", [5.0, 20.0], [35.0, 58.0]));
    assert!(msg.contains(&cause("right_to_left")), "{msg}");
    // The mirror slope gets the same words for its own direction.
    let msg = search_error(&dry_slope("left_to_right", [35.0, 58.0], [5.0, 20.0]));
    assert!(msg.contains(&cause("left_to_right")), "{msg}");
    // The ranges in their place give candidates: the search converges (`right_to_left`), or it evaluates them and finds none valid
    // for the terrain of this model (`left_to_right`, the slope falls toward `−x`), but it never says that there are none.
    let converged = report(&dry_slope("right_to_left", [20.0, 30.0], [0.0, 12.0]));
    assert!(converged.fos.is_some());
    let msg = search_error(&dry_slope("left_to_right", [0.0, 12.0], [20.0, 30.0]));
    assert!(msg.contains("evaluadas, 0 válidas)"), "{msg}");
    assert!(
        !msg.contains("(0 evaluadas") && !msg.contains("entry/exit"),
        "{msg}"
    );
}

/// Only the case with 0 evaluated candidates changes: a search that evaluated some and found none valid keeps the usual text
/// (`k09` of the review K and the crack of E15l-7 are in the tests above and in `f3g5a_crack`).
#[test]
fn the_cause_of_the_ranges_is_only_for_the_search_with_no_candidate_evaluated() {
    let mut d = anchored(33.0);
    d["analysis"]["search"] = json!({"type": "circular_entry_exit", "entry": [23.333333333333332, 23.333333333333332],
        "exit": [10.0, 10.0], "n_entry": 1, "n_exit": 1, "n_radius": 1, "refine": false});
    let msg = search_error(&d);
    assert!(msg.contains("(3 evaluadas, 0 válidas;"), "{msg}");
    assert!(
        !msg.contains("entry/exit") && !msg.contains("revise"),
        "{msg}"
    );
}

// ------------------------------------------------------------------------------------------------ PUL-4 (O-2.1)

/// `dry_slope` with the `min_width` of the document in the search.
fn dry_slope_min_width(direction: &str, entry: [f64; 2], exit: [f64; 2], min_width: f64) -> Value {
    let mut d = dry_slope(direction, entry, exit);
    d["analysis"]["search"]["min_width"] = json!(min_width);
    d
}

/// O-2.1 of the review L: the ranges `entry`/`exit` do generate candidates for the direction of the slope, but `min_width` is wider
/// than all of them. The only cause is `min_width`: the message names it alone, and does not send the user to revise ranges that are
/// right.
#[test]
fn o_2_1_a_search_whose_only_cause_is_min_width_names_only_min_width() {
    // `right_to_left` with the entry on the right and the exit on the left: the pairs exist (the search converges without `min_width`).
    let ok = report(&dry_slope("right_to_left", [20.0, 30.0], [0.0, 12.0]));
    assert!(ok.fos.is_some());
    let msg = search_error(&dry_slope_min_width(
        "right_to_left",
        [20.0, 30.0],
        [0.0, 12.0],
        200.0,
    ));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): ninguna candidata alcanza min_width (200); reduzca min_width"
        ),
        "{msg}"
    );
    assert!(
        !msg.contains("entry/exit") && !msg.contains("invertidos") && !msg.contains("rangos"),
        "{msg}"
    );
    // The mirror slope says the same, for its own direction there is no difference in the cause.
    let msg = search_error(&dry_slope_min_width(
        "left_to_right",
        [0.0, 12.0],
        [20.0, 30.0],
        200.0,
    ));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): ninguna candidata alcanza min_width (200); reduzca min_width"
        ),
        "{msg}"
    );
}

/// With the ranges that give nothing for the direction the text is the one of PUL-2, with or without `min_width` (it names both,
/// the ranges first).
#[test]
fn o_2_1_the_ranges_that_generate_nothing_keep_their_text_and_name_min_width_after_them() {
    let msg = search_error(&dry_slope("right_to_left", [5.0, 20.0], [35.0, 58.0]));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido right_to_left; revise entry y exit (por ejemplo, invertidos)"
        ),
        "{msg}"
    );
    let msg = search_error(&dry_slope_min_width(
        "right_to_left",
        [5.0, 20.0],
        [35.0, 58.0],
        200.0,
    ));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido right_to_left; revise entry y exit (por ejemplo, invertidos) y min_width (200)"
        ),
        "{msg}"
    );
}

/// A `min_width` that the document does not fix (the default is a fraction of the width of the model) is not named, and a search
/// that finds candidates keeps its result: the narrow `min_width` changes nothing.
#[test]
fn o_2_1_a_min_width_that_the_candidates_reach_changes_no_result() {
    let base = report(&dry_slope("right_to_left", [20.0, 30.0], [0.0, 12.0]));
    let with = report(&dry_slope_min_width(
        "right_to_left",
        [20.0, 30.0],
        [0.0, 12.0],
        1.0,
    ));
    assert_eq!(base.fos, with.fos);
    assert_eq!(search_counts(&base), search_counts(&with));
}

// ------------------------------------------------------------------------------------------------ PUL-5 (P-01)

/// `dry_slope` with the grid of the review P (`p1_D*`): the ranges `entry`/`exit` have pairs in the sliding direction, all of
/// them narrower than the 1 % of the width of the model (60, so 0.6) that the search uses when the document fixes no `min_width`.
fn narrow_pairs(direction: &str, entry: [f64; 2], exit: [f64; 2], min_width: Option<f64>) -> Value {
    let mut d = dry_slope(direction, entry, exit);
    d["analysis"]["search"]["n_entry"] = json!(7);
    d["analysis"]["search"]["n_exit"] = json!(7);
    d["analysis"]["search"]["n_radius"] = json!(2);
    if let Some(w) = min_width {
        d["analysis"]["search"]["min_width"] = json!(w);
    }
    d
}

const DEFAULT_MIN_WIDTH_TEXT: &str = "(0 evaluadas, 0 válidas): ninguna candidata alcanza el ancho mínimo por omisión (0.6 = 1 % del ancho del modelo); fije search.min_width menor";

/// P-01 of the review P: without `min_width` in the document the search uses the 1 % of the width of the model. With pairs in the
/// direction of the slope that are all narrower than that, the only cause is that default, and the message names it (it used to
/// blame the ranges and to suggest that they were inverted, while the same ranges with `min_width: 0.6` written got the right text).
#[test]
fn p_01_a_default_min_width_that_discards_every_candidate_is_named_as_the_default() {
    // `p1_D1`: `right_to_left`, `entry` uphill of `exit` by at most 0.4.
    let msg = search_error(&narrow_pairs(
        "right_to_left",
        [20.0, 20.5],
        [20.1, 20.6],
        None,
    ));
    assert!(msg.ends_with(DEFAULT_MIN_WIDTH_TEXT), "{msg}");
    assert!(
        !msg.contains("entry/exit") && !msg.contains("invertidos"),
        "{msg}"
    );
    // `p1_D2`, the mirror slope.
    let msg = search_error(&narrow_pairs(
        "left_to_right",
        [20.1, 20.6],
        [20.0, 20.5],
        None,
    ));
    assert!(msg.ends_with(DEFAULT_MIN_WIDTH_TEXT), "{msg}");
}

/// `p1_D5`: the crack of the document does not change the cause of a search with nothing evaluated.
#[test]
fn p_01_the_default_min_width_is_named_also_with_a_tension_crack() {
    let mut d = narrow_pairs("right_to_left", [20.0, 20.5], [20.1, 20.6], None);
    d["analysis"]["tension_crack"] = json!({"depth": 2.0, "water_fill": 0.0});
    let msg = search_error(&d);
    assert!(msg.ends_with(DEFAULT_MIN_WIDTH_TEXT), "{msg}");
    assert!(!msg.contains("grieta"), "{msg}");
}

/// `p1_D4`, the contrast: the same ranges with the `min_width` written get the text of `min_width` of the document.
#[test]
fn p_01_the_same_ranges_with_the_min_width_written_keep_the_text_of_the_document() {
    let msg = search_error(&narrow_pairs(
        "right_to_left",
        [20.0, 20.5],
        [20.1, 20.6],
        Some(0.6),
    ));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): ninguna candidata alcanza min_width (0.6); reduzca min_width"
        ),
        "{msg}"
    );
}

/// The default is named only when the pairs exist: with the ranges inverted and no `min_width` the text is the one of the ranges
/// (`p1_E4`), and a model whose pairs reach the default (`p1_D3`) is analysed.
#[test]
fn p_01_the_default_is_not_named_when_the_ranges_are_the_cause_or_the_pairs_reach_it() {
    let msg = search_error(&dry_slope("right_to_left", [0.0, 12.0], [20.0, 30.0]));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido right_to_left; revise entry y exit (por ejemplo, invertidos)"
        ),
        "{msg}"
    );
    let ok = report(&narrow_pairs(
        "right_to_left",
        [20.0, 20.5],
        [19.8, 20.6],
        None,
    ));
    assert!(ok.fos.is_some());
}

// ------------------------------------------------------------------------------------------------ PUL-5 (P-04)

const RANGES_RTL: &str = "(0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido right_to_left; revise entry y exit (por ejemplo, invertidos)";

/// P-04 of the review P: in the text of the ranges the `min_width` of the document is named only if it also discards the pairs of
/// the ranges. The rule: the pairs are those `(x_e, x_s)` of the grid with ground at both points, in any direction; `min_width` is
/// named when it is above 0 and no pair is as wide as it. A `min_width` that some pair reaches (or 0) did not discard anything.
#[test]
fn p_04_a_min_width_that_some_pair_reaches_is_not_named_with_the_ranges() {
    // `p1_B3`: one point each, inverted; the only pair is 20 wide and `min_width` 1 does not touch it.
    let msg = search_error(&dry_slope_min_width(
        "right_to_left",
        [0.0, 0.0],
        [20.0, 20.0],
        1.0,
    ));
    assert!(msg.ends_with(RANGES_RTL), "{msg}");
    // The limit is inclusive, as in the search: `min_width` equal to the pair (20) is reached, a hair above it is not.
    let msg = search_error(&dry_slope_min_width(
        "right_to_left",
        [0.0, 0.0],
        [20.0, 20.0],
        20.0,
    ));
    assert!(msg.ends_with(RANGES_RTL), "{msg}");
    let msg = search_error(&dry_slope_min_width(
        "right_to_left",
        [0.0, 0.0],
        [20.0, 20.0],
        20.0 + 1e-9,
    ));
    assert!(
        msg.ends_with(&format!("{RANGES_RTL} y min_width (20.000000001)")),
        "{msg}"
    );
}

/// `p1_B5`: `entry == exit` with `min_width` 0 — nothing to reduce, so it is not named.
#[test]
fn p_04_a_min_width_of_zero_is_never_named() {
    let msg = search_error(&dry_slope_min_width(
        "right_to_left",
        [10.0, 10.0],
        [10.0, 10.0],
        0.0,
    ));
    assert!(msg.ends_with(RANGES_RTL), "{msg}");
}

/// `p1_E2` and `p1_E3`: the ranges are inverted and the pairs (30 wide at most, in the other direction) are narrower than
/// `min_width` 200, so both are at fault and both are named, the ranges first (PUL-2 and PUL-4 text, unchanged).
#[test]
fn p_04_a_min_width_wider_than_every_pair_is_named_after_the_ranges() {
    let msg = search_error(&dry_slope_min_width(
        "left_to_right",
        [20.0, 30.0],
        [0.0, 12.0],
        200.0,
    ));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido left_to_right; revise entry y exit (por ejemplo, invertidos) y min_width (200)"
        ),
        "{msg}"
    );
    let msg = search_error(&dry_slope_min_width(
        "right_to_left",
        [0.0, 12.0],
        [20.0, 30.0],
        200.0,
    ));
    assert!(
        msg.ends_with(&format!("{RANGES_RTL} y min_width (200)")),
        "{msg}"
    );
}

// ------------------------------------------------------------------------------------------------ PUL-5 (P-02, P-03)

/// The terrain of `p1_C2`: two blocks, `x ∈ [0, 20]` and `x ∈ [40, 60]`, and a gap between them. With `rock_under` the rock is one
/// block under the gap, so the ground exists there at `y = 5` (`p1_C4`); without it the gap is empty.
fn gapped(entry: [f64; 2], exit: [f64; 2], min_width: f64, rock_under: bool) -> Value {
    let mut d = dry_slope_min_width("right_to_left", entry, exit, min_width);
    let soil = |poly: Value| json!({"material": "soil", "polygon": poly});
    let rock = |poly: Value| json!({"material": "rock", "polygon": poly});
    let mut regions = vec![
        soil(json!([[0, 10], [5, 10], [20, 20], [20, 5], [0, 5]])),
        soil(json!([[40, 20], [55, 10], [60, 10], [60, 5], [40, 5]])),
    ];
    if rock_under {
        regions.push(rock(json!([[0, 0], [60, 0], [60, 5], [0, 5]])));
    } else {
        regions.push(rock(json!([[0, 0], [20, 0], [20, 5], [0, 5]])));
        regions.push(rock(json!([[40, 0], [60, 0], [60, 5], [40, 5]])));
    }
    d["regions"] = json!(regions);
    d
}

/// P-02 (review P, mutation M04 of `has_direction_pairs`): the `entry` range lies on a real gap without ground, so no pair has
/// ground at both points and the ranges are the cause, whatever `min_width`. A search that counted the pairs without looking at the
/// ground would blame `min_width` alone and send the user to reduce it.
#[test]
fn p_02_a_range_over_a_gap_without_ground_is_the_ranges_and_not_min_width() {
    // `p1_C2`: `entry` in the gap (x ∈ [22, 38]), `exit` over ground (x ∈ [2, 12]), `min_width` 200.
    let msg = search_error(&gapped([22.0, 38.0], [2.0, 12.0], 200.0, false));
    assert!(msg.ends_with(RANGES_RTL), "{msg}");
    assert!(!msg.contains("alcanza"), "{msg}");
}

/// `p1_C4`, the control: the rock under the gap gives ground at `y = 5` there, the pairs exist (at most 36 wide) and `min_width` 200
/// is the only cause.
#[test]
fn p_02_the_same_ranges_over_ground_under_the_gap_name_only_min_width() {
    let msg = search_error(&gapped([22.0, 38.0], [2.0, 12.0], 200.0, true));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): ninguna candidata alcanza min_width (200); reduzca min_width"
        ),
        "{msg}"
    );
}

/// P-03 (review P, mutation M08 of `has_direction_pairs`: `>` → `>=`): with `entry == exit` (one point) there is no sliding
/// direction, so the pair is not one in the direction and the ranges are the cause. `p1_B5` has `min_width` 0 (not named); with a
/// `min_width` of 5 the single pair (0 wide) is narrower than it and it is named after the ranges.
#[test]
fn p_03_entry_and_exit_at_the_same_point_have_no_sliding_direction() {
    let msg = search_error(&dry_slope_min_width(
        "right_to_left",
        [10.0, 10.0],
        [10.0, 10.0],
        0.0,
    ));
    assert!(msg.ends_with(RANGES_RTL), "{msg}");
    let msg = search_error(&dry_slope_min_width(
        "left_to_right",
        [10.0, 10.0],
        [10.0, 10.0],
        5.0,
    ));
    assert!(
        msg.ends_with(
            "(0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido left_to_right; revise entry y exit (por ejemplo, invertidos) y min_width (5)"
        ),
        "{msg}"
    );
}
