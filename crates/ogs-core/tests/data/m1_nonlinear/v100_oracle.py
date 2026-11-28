"""Fixture of the V100 rows of `tests/m1_nonlinear.rs` (brief M1-1 E2, item 4: V100 against cSlope on a fixed surface).

V100 is Jiang, Baker & Yamagami (2003), example 1: a 1V:4H clay slope with the power-law envelope τ = 1.4·σ′n^0.8
sampled as a τ–σ′n curve of 40 points, and ru = 0.3. The definition is read, not copied, from the cSlope corpus
(`packages/engine-rs/golden/verification.json`, MIT) of a clone at commit 0f07e7a.

What it does, with cSlope 0.1.0:

1. runs the corpus check «Bishop simplified» (circular search, the check's options over `default_options()`) and
   keeps its critical circle;
2. runs the corpus check «Janbu simplified (uncorrected), non-circular» and keeps its critical polyline;
3. runs cSlope again on each of those surfaces as a fixed surface (`customSearchPlanes` or `customSurfaces` with
   `customPlanesOnly`), 50 slices, with the methods of the rows;
4. writes `v100_fixed.json`: the v0.8 model of OpenGeoSlide (built from the same definition), both surfaces with
   their exact floats, and the oracle's FS, `converged` and warnings for each row.

Command, from the root of the repository (the clone of cSlope in `$TMPDIR/cslope-src`):

    env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely \
        python crates/ogs-core/tests/data/m1_nonlinear/v100_oracle.py --cslope-src "$TMPDIR/cslope-src"
"""

from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path

import cslope
from cslope import analyze, default_options

HERE = Path(__file__).resolve().parent
OUT = HERE / "v100_fixed.json"

# The fixed-surface runs: method of cSlope, its extra options, and the method of OpenGeoSlide it is compared with.
CIRCLE_ROWS = [
    ("bishop", {"method": "Bishop"}),
    ("spencer", {"method": "Morgenstern-Price", "intersliceFunction": "constant"}),
    ("janbu_simplified", {"method": "Janbu", "janbuCorrection": False}),
]
POLYLINE_ROWS = [
    ("janbu_simplified", {"method": "Janbu", "janbuCorrection": False}),
    ("janbu_corrected", {"method": "Janbu", "janbuCorrection": True}),
    ("spencer", {"method": "Morgenstern-Price", "intersliceFunction": "constant"}),
]
SLICES = 50
# The `tolerance` option of cSlope in the fixed runs: tighter than the corpus checks (1e-3), like the 1e-6 on F of
# the loop of ogs (F8.8).
TOLERANCE = 1e-6


def v100(clone: Path) -> dict:
    golden = clone / "packages/engine-rs/golden/verification.json"
    cases = json.loads(golden.read_text(encoding="utf-8"))["cases"]
    return next(c for c in cases if c["id"] == "V100")


def search(case: dict, label: str, published_by: str) -> dict:
    """The corpus check `label` published by `published_by`, run as the corpus runs it."""
    check = next(ch for ch in case["checks"] if ch["label"] == label and ch["publishedBy"].startswith(published_by))
    res = analyze(case["definition"], {**default_options(), **check["options"]})
    crit = res["criticalSurface"]
    return {"options": check["options"], "published": check["published"], "publishedBy": check["publishedBy"],
            "minFOS": res["minFOS"], "critical": crit}


def fixed(definition: dict, surface: dict, extra: dict) -> dict:
    doc = dict(definition)
    doc.update(surface)
    doc["customPlanesOnly"] = True
    opts = {**default_options(), "slices": SLICES, "tolerance": TOLERANCE, "compositeSurfaces": False,
            "nonCircularOptimization": False, **extra}
    res = analyze(doc, opts)
    crit = res.get("criticalSurface") or {}
    fos = res.get("minFOS")
    return {
        "fos": fos if isinstance(fos, (int, float)) and math.isfinite(fos) else None,
        "converged": bool(crit.get("converged", False)),
        "warnings": sorted({w.get("code") for w in res.get("warnings") or []}),
        "options": opts,
    }


def ogs_model(definition: dict) -> dict:
    (material,) = definition["materials"]
    m = material["model"]
    assert m["kind"] == "shear-normal" and "spline" not in m
    return {
        "format": "opengeoslide",
        "version": "0.8",
        "units": "SI",
        "materials": [{"id": "clay", "name": material["name"], "model": "shear_normal",
                       "unit_weight": m["unitWeight"], "ru": m["ru"], "strength_curve": m["points"]}],
        "regions": [{"material": "clay", "polygon": definition["coordinates"]}],
        # The ground rises toward +x (toe at x = 16, crest at x = 96): the mass slides toward −x.
        "slope": {"direction": "right_to_left"},
        "analysis": {"slices": SLICES},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="V100 fixed-surface fixture against cSlope 0.1.0")
    parser.add_argument("--cslope-src", default=os.path.join(os.environ.get("TMPDIR", "/tmp"), "cslope-src"))
    args = parser.parse_args()
    case = v100(Path(args.cslope_src))
    definition = case["definition"]

    bishop = search(case, "Bishop simplified", "Charles & Soares")
    circle = {k: bishop["critical"][k] for k in ("cx", "cy", "radius")}
    janbu = search(case, "Janbu simplified (uncorrected), non-circular", "Jiang, Baker & Yamagami")
    # cSlope gives the polyline from the crest to the toe; OpenGeoSlide wants x strictly increasing.
    points = sorted([list(p) for p in janbu["critical"]["points"]])

    rows = []
    for method, extra in CIRCLE_ROWS:
        r = fixed(definition, {"customSearchPlanes": [circle]}, extra)
        rows.append({"surface": "circle", "method": method, **r})
    for method, extra in POLYLINE_ROWS:
        r = fixed(definition, {"customSurfaces": [{"points": points}]}, extra)
        rows.append({"surface": "polyline", "method": method, **r})

    fixture = {
        "source": "V100, Jiang, Baker & Yamagami (2003) example 1, from the cSlope corpus (MIT), commit 0f07e7a",
        "oracle": f"cslope {cslope.__version__}",
        "command": ("env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 "
                    "--with shapely python crates/ogs-core/tests/data/m1_nonlinear/v100_oracle.py "
                    "--cslope-src \"$TMPDIR/cslope-src\""),
        "criterion": "fixed surface, |FS_ogs/FS_cSlope - 1| <= 0.5 % (E9b)",
        "model": ogs_model(definition),
        "searches": {
            "bishop_circle": {k: bishop[k] for k in ("published", "publishedBy", "minFOS", "options")},
            "janbu_polyline": {k: janbu[k] for k in ("published", "publishedBy", "minFOS", "options")},
        },
        "circle": {"type": "circle", "xc": circle["cx"], "yc": circle["cy"], "r": circle["radius"]},
        "polyline": {"type": "polyline", "points": points},
        "rows": rows,
    }
    OUT.write_text(json.dumps(fixture, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    for r in rows:
        print(f"{r['surface']:8} {r['method']:17} FS {r['fos']!r:22} converged {r['converged']} {r['warnings']}")
    print(f"bishop search {bishop['minFOS']!r}, janbu search {janbu['minFOS']!r} -> {OUT.name}")


if __name__ == "__main__":
    main()
