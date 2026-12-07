"""OpenGeoSlide .ogs.json v0.1 / v0.2 / v0.3 / v0.4 / v0.5 / v0.6 / v0.7 / v0.8 / v0.10 (AG-1 fields) -> cSlope 0.1.0 analysis document.

Translation only: nothing is computed here. The correspondence table and the
known, documented differences are in README.md.

Hoek-Brown, SHANSEP and non-circular search (schema v0.6, contracts F6.1-F6.5)
------------------------------------------------------------------------------
- material ``hoek_brown`` -> cSlope ``hoek-brown``: ``ucs``, ``gsi``, ``mi`` and ``disturbance`` (always written
  explicitly; ogs gives ``disturbance`` no default, F6.2). In low confinement ogs follows the full Hoek-Brown envelope
  down to ``σt = -s·ucs/mb`` while cSlope extrapolates the ``σ3 = 0`` tangent (F6.8, E16q); the note records this.
- material ``shansep`` -> cSlope ``shansep``: ``shansep.ratio`` -> ``ratio``, ``shansep.exponent`` -> ``exponent``
  (default ``0.8``, always written), and the single OCR source ``shansep.ocr`` -> ``ocr``, ``shansep.pop`` -> ``pop``
  or ``shansep.ocr_by_elevation`` -> ``ocrByElevation`` (F6.3; X26 §2.1). Missing or multiple OCR sources are refused.
- ``analysis.search.non_circular {seeds, max_vertices}`` -> ``options.nonCircularOptimization = true`` on ``search``
  checks (F6.4). cSlope 0.1.0 has no document fields for ``seeds`` or ``max_vertices`` (its engine fixes 3 seeds and up
  to 33 vertices in ``optimize.rs``), so they stay at cSlope's built-in defaults and a conversion note records it.
  ``bishop`` with ``non_circular`` is refused, as are ``tension_crack.depth = "auto"`` and ``lateral_pressure`` with
  ``hoek_brown`` or ``shansep`` materials (F6.4, F6.5).

Lines per material, Hu and B̄ (schema v0.10, contracts F10.2, F10.3, F10.5; AG-V1a)
-----------------------------------------------------------------------------------
- ``water.piezometrics[]`` -> ``definition.waterTables[]`` (``id``, ``coordinates`` sorted by x, ``followBoundary: false``) and
  ``materials[].piezometric: "<id>"`` -> the material's ``waterTableId``. ``piezometric: "dry"`` -> the dry line of the
  harness (``ogs-ru-no-water``, far below the model, ``freeWater: false``), shared with the materials of ``ru``: no pressure
  and ``γ`` instead of ``γsat``. The default line stays ``definition.waterTable``. ``piezometric`` with ``ru``, an unknown id,
  ``"dry"`` as the id of a line and repeated ids are refused.
- ``hu: "auto"`` in **every** material with a line (not ``ru``, not ``dry``, not ``undrained``: their strength does not
  depend on a line) -> ``options.porePressureHead = "phreatic-correction"``; ``hu: 1`` -> nothing. A mixture of ``"auto"`` with
  other values, and a numeric ``hu`` other than 1, are refused: cSlope has one ``porePressureHead`` for the whole model and
  no constant Hu.
- ``bbar`` -> ``model.bBar`` (``0`` writes nothing), ``bbar_fill`` -> ``model.bBarLoad``, ``loads[].excess_pore_pressure: true``
  (``udl``) -> the ``udl``'s ``excessPorePressure``: one ``{material, ratio}`` per material with ``bbar > 0``, ratio = ``bbar``
  (form F3 of docs/ag/prototipos/X56/X56.md §3).
- No conversion, refused with the reason: ``water.pore_grids`` and ``materials[].pore_grid`` (cSlope has no grids),
  ``analysis.rapid_drawdown`` and ``materials[].drawdown`` (the oracle is xslope or the WASM of 0f07e7a) and
  ``analysis.probabilistic.variables[].target.piezometric``.
- The rows of ``docs/ag/contrato/filas/`` with a cSlope oracle at a fixed circle (and the search ones) give the recorded
  ``oracle.fos`` to 1e-10 relative.

Barton-Bandis, curve, modulator and joints (schema v0.8, contract F8.13)
-----------------------------------------------------------------------
- ``anisotropy`` on a ``mohr_coulomb`` material -> cSlope ``anisotropic-function`` (``modifierFunction`` = the same pairs
  ``[alpha deg, f]``); on ``undrained`` and ``shansep`` -> the ``anisotropy`` key of the model. The angle is the one of the
  sliding frame in both programs (F8.0), so it is never reflected, also for ``right_to_left`` models.
- ``shear_normal`` -> cSlope ``shear-normal`` with the same points (``strength_curve`` -> ``points``).
- ``barton_bandis`` -> cSlope ``shear-normal`` sampled: the point (0, 0) and 200 points with logarithmic spacing between
  1e-6·JCS and 2·JCS of tau = sigma·tan(min(theta, 70°)), theta = phi_r + JRC·log10(JCS/sigma) (F8.2, same law as ogs).
  Refinement declared (F8.13 lets V1 refine it): the two kinks of the law, sigma = JCS (the roughness term stops) and the
  sigma where theta reaches the 70° cap, are added as exact nodes. Measured error against the formula (relative error of
  tau over the whole range, ``barton_bandis_sampling_error``): 0.14 % to 0.68 % with the 200 points alone, at most 0.016 %
  with the nodes.
- ``joints``: a Mohr-Coulomb joint **with a step** (a = b) on a Mohr-Coulomb rock, when c_j/c_r = phi_j/phi_r, is the
  modulator f = c_j/c_r inside the window and 1 outside, with ramps of 0.01°. The window moves to the sliding frame with
  alpha_j = s·beta (beta = -dip for ``right``, +dip for ``left``; s = +1 for ``right_to_left`` and -1 for
  ``left_to_right``, the ``sign`` of ``slicer.rs``), clipped and repeated modulo 180° when alpha_j ± a leaves [-90°, 90°].
  A joint that does not meet the condition (a ramp window, another law, ``hoek_brown`` rock, several families) has no
  conversion and is refused with a message.
- ``analysis.strength_state = "residual"`` has no conversion (cSlope has no residual state) and is refused.

Version 0.7 (contract F7.1, CM-C2V)
-----------------------------------
- ``analysis.search.non_circular.global`` (the global search of ogs) has no cSlope equivalent: it is dropped and a note
  records it. cSlope runs its own non-circular optimisation, so the oracle checks a published value that ogs reaches with
  ``global`` against cSlope's search. Any other model converts as in v0.6.

Schema v0.3 (contract F3.8)
---------------------------
- material ``undrained`` -> cSlope ``undrained``: ``undrained_strength`` -> ``undrainedShearStrength``,
  ``strength_datum`` -> ``suRefDepth`` (an elevation, not a depth), ``strength_gradient`` -> ``suRateOfChange``,
  ``strength_limit`` -> ``suMax``. (``s-f-datum`` is the same law with other names.)
- ``analysis.surface`` of type ``polyline`` -> ``definition.customSurfaces = [{points}]`` with
  ``customPlanesOnly`` (no axis: the method must not need one).
- ``morgenstern_price`` -> ``Morgenstern-Price`` with ``intersliceFunction`` in kebab-case (``half-sine`` by
  default, ``clipped-sine``, ``trapezoidal``, ``constant``, ``data-point-specified`` with ``intersliceDataPoints``).
  ``spencer`` stays ``Morgenstern-Price`` with ``constant``.
- ``janbu_simplified`` / ``janbu_corrected`` -> ``Janbu`` with ``janbuCorrection`` false / true.
- ``bishop`` on a polyline is refused (``UnsupportedModel``): contract F3.6, its FS would depend on the moment axis
  (the oracle accepts it, with the warning ``bishop-non-circular``).

Reinforcements (schema v0.4, contracts F4.2 and E14m)
-----------------------------------------------------
- ``anchor``, ``nail`` and ``geosynthetic`` -> ``definition.reinforcements[]``: ``x1, y1, x2, y2``,
  ``tensile_capacity`` -> ``tensileCapacity``, ``end1_capacity`` / ``end2_capacity`` -> ``end1Capacity`` /
  ``end2Capacity``, ``spacing``, ``direction`` and ``application`` (always written, explicit). ``pullout``:
  ``bond`` -> ``{kind: "bond", strength, bondedLength}``, ``interface`` -> ``{kind: "interface", adhesion,
  frictionAngle, coverage}``, ``development`` -> ``{kind: "development", length1, length2}``.
- ``pile`` and ``sheet_pile`` -> ``definition.piles[]``: ``force``, ``spacing`` (the sheet pile has none: ``spacing 1`` and
  ``force`` per metre of wall, ``wall: true``), ``direction``, ``angle`` (only with ``direction: "angle"``) and
  ``application`` explicit. ``location`` is written as ``"slip-surface"`` with a hyphen (E14m-3: ogs has no such
  field; with a constant force it changes no number, X17 §3).
- A model with reinforcements needs ``version "0.4"``. The force is a per-element value divided by ``spacing`` in both
  programs; ``fx``/``fy`` of the oracle are in model coordinates (E14m-4).

Tension crack and ponded water (schema v0.5, contracts F5.2 and F5.3)
---------------------------------------------------------------------
- ``analysis.tension_crack {depth, water_fill}`` (version ``"0.5"`` only) -> ``options.tensionCrackDepth`` (a number)
  or ``options.tensionCrackAuto: true`` (``depth: "auto"``), and ``options.tensionCrackWater = water_fill`` (a fraction
  in [0, 1], always written). With ``water_fill > 0`` the crack weighs ``γw`` of cSlope (9.807), as the piezometric
  line does.
- The ponded water has no field in ogs: it is applied in **every** version when the piezometric line is above the
  ground (decision D1). The piezometric line is therefore always written with ``freeWater: true`` and
  ``followBoundary: false``, so cSlope loads the free water with its weight and thrust. Where the line does not go
  above the ground that changes nothing (the free-water region is empty and the pore pressure is the same);
  ``verification/harness/README.md`` and the notes of F3G-V give the numbers.
- A material with ``ru`` under ponded water is not comparable: ogs adds ``ru·V/b`` (E15c-ru, the Slide2 rule) and
  cSlope does not. The conversion notes it.

Ito-Matsui piles (schema v0.5, contract E15i)
---------------------------------------------
- A ``pile`` carries **exactly one** of ``force`` and ``lateral_pressure {model: "ito_matsui", diameter, location}``;
  ``capacity {shear, moment}`` (at least one, each finite and > 0) goes only with ``lateral_pressure``. Both new fields
  need version ``"0.5"``. A pile without ``lateral_pressure`` converts byte for byte as before.
- ``lateral_pressure`` -> ``definition.piles[]`` with ``diameter`` and **no** ``force`` (cSlope reads that as
  Ito-Matsui); ``location`` ``"centroid"`` -> ``"centroid"``, ``"slip_surface"`` -> ``"slip-surface"``;
  ``capacity.shear`` -> ``shearCapacity`` (force per pile) and ``capacity.moment`` -> ``momentCapacity`` (moment per
  pile). Same checks as the engine: the pile is vertical (``|x2 - x1| <= 1e-6``) and ``spacing > diameter``
  (``spacing`` defaults to 1).
- ``direction`` and ``angle`` keep the flat v0.4 spelling (``"direction": "angle", "angle": 0``).

Seismic coefficients and loads (schema v0.2, contract F1.1)
-----------------------------------------------------------
``analysis.seismic {kh, kv}`` -> ``options.seismicHorizontal`` / ``options.seismicVertical`` (a zero
coefficient is left out: cSlope takes ``kh`` in (0, 1] and treats a missing value as 0).
``loads[]`` of type ``udl`` -> ``definition.udls[] {magnitude: q, x1, x2, direction: "vertical"}``;
type ``line`` -> ``definition.lineLoads[] {x, magnitude: p, angle}``. A load with q = 0 or p = 0 is
left out (cSlope needs magnitude > 0) and noted. The fields are only accepted with ``version "0.2"``.
The ``id`` of an ogs load is not sent: the installed cslope 0.1.0 reports ``unknown-key`` (severity
``error``) for ``id`` in ``udls[]`` and ``lineLoads[]`` (checked with ``cslope.validate``; the newer source
clone does list it). Ids are still checked for repetition here.

Angle convention of the line load, checked against the oracle (cslope 0.1.0, V047a fixed circle
xc = 29.54334963719809, yc = 53.63784815923435, r = 28.641487934160704, Bishop, 50 slices, P = 20 kN/m,
load at x = 40 inside the mass; the ``ltr`` model is the mirror image of the ``rtl`` one, x -> -x,
so the load is at x = -40). The angle goes **unchanged** into ``lineLoads[].angle``: it is measured from
the downward vertical and a positive value tilts the load towards +x **of the model frame**, for both
orientations. cSlope mirrors a right-to-left geometry internally (``canonical.rs``: x -> xmin + xmax - x
and ``angle -> -angle``), so no sign flip is done here. Real output (minFOS)::

    rtl  sin carga          0.9850842466548518
    rtl  angle = +0         0.9836208911149462
    rtl  angle = +10        0.9920950618992327   (+x = against the sliding, which goes to -x: F rises)
    rtl  angle = -10        0.9753135037279751
    ltr  sin carga          0.9850842466548818
    ltr  angle = +0         0.9836208911149332
    ltr  angle = +10        0.9753135037279624   (+x = along the sliding: F falls)
    ltr  angle = -10        0.9920950618992197

The ``ltr`` mirror with the angle sign reversed reproduces the ``rtl`` value to 1e-13 (relative).
Seismic ``kh`` acts along the sliding direction in both orientations and ``kv > 0`` is downward.
"""

from __future__ import annotations

import bisect
import math
import re
from dataclasses import dataclass, field
from typing import Any

from shapely.geometry import LineString, Polygon
from shapely.ops import linemerge, unary_union

# The installed cSlope 0.1.0 engine ignores the `waterUnitWeight` option and
# always uses 9.807 (in the units of the model). OpenGeoSlide's default is 9.81 (see README.md).
CSLOPE_WATER_UNIT_WEIGHT = 9.807
# Largest |water.unit_weight - 9.807| accepted with a piezometric line (contract §1: 9.81 is the default).
WATER_UNIT_WEIGHT_TOL = 0.01

# Water line of the materials whose ru replaces the piezometric pressure.
# Placed far below the model so that it contributes no pore pressure.
DRY_LINE_ID = "ogs-ru-no-water"
DRY_LINE_DEPTH = 1000.0
CSLOPE_MIN_SLICES = 10
CSLOPE_MAX_SLICES = 500
CSLOPE_MIN_ITERATIONS = 500
CSLOPE_MAX_ITERATIONS = 100000
METHOD_MAP = {
    "bishop": "Bishop", "spencer": "Morgenstern-Price", "morgenstern_price": "Morgenstern-Price",
    "janbu_simplified": "Janbu", "janbu_corrected": "Janbu",
}
SEISMIC_LOADS_VERSION = "0.2"
F3_VERSION = "0.3"
F4_VERSION = "0.4"
F5_VERSION = "0.5"
F6_VERSION = "0.6"
F7_VERSION = "0.7"
F8_VERSION = "0.8"
F9_VERSION = "0.9"
F10_VERSION = "0.10"
ALL_VERSIONS = ("0.1", SEISMIC_LOADS_VERSION, F3_VERSION, F4_VERSION, F5_VERSION, F6_VERSION, F7_VERSION, F8_VERSION,
                F9_VERSION, F10_VERSION)


def version_tuple(version) -> tuple[int, int] | None:
    """A format version as the pair of integers (major, minor): ``"0.10"`` is ``(0, 10)``, after ``"0.9"`` (F10.1).

    Never compare versions as text (``"0.10" < "0.9"``) or as numbers (``float("0.10")`` is 0.1). ``None`` when it is not
    ``<digits>.<digits>`` without sign, spaces or leading zeros.
    """
    if not isinstance(version, str):
        return None
    m = re.fullmatch(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", version)
    return (int(m[1]), int(m[2])) if m else None


def version_at_least(version, required: str) -> bool:
    """``version`` is equal to or later than ``required``, by the tuples; what is not a version is earlier than all."""
    have, need = version_tuple(version), version_tuple(required)
    return have is not None and need is not None and have >= need


F3_METHODS = ("morgenstern_price", "janbu_simplified", "janbu_corrected")
# ogs interslice function -> cSlope `intersliceFunction`
INTERSLICE_MAP = {
    "constant": "constant", "half_sine": "half-sine", "clipped_sine": "clipped-sine",
    "trapezoidal": "trapezoidal", "data_points": "data-point-specified",
}


class UnsupportedModel(ValueError):
    """A model feature that cSlope 0.1.0 cannot express exactly."""


@dataclass
class Conversion:
    document: dict
    notes: list[str] = field(default_factory=list)
    orientation: str = "ltr"
    # E18l §4a: material id -> open intervals (deg, cSlope's α) where the step joint's modulator runs between two plateaus
    joint_ramps: dict[str, list[tuple[float, float]]] = field(default_factory=dict)
    # E18o §1: the representation of the step, "+" (R+, rock-side ramps) or "-" (R−, joint-side ramps)
    joint_side: str = "+"
    # E18p §1: material id -> its step window: the modifier points of this representation and the contract's parts
    joint_windows: dict[str, dict] = field(default_factory=dict)


# ---------------------------------------------------------------- geometry

def regions_of(model: dict) -> list[tuple[str, Polygon]]:
    """(material id, polygon) per region, validated: simple, non-overlapping."""
    out: list[tuple[str, Polygon]] = []
    for i, reg in enumerate(model.get("regions", [])):
        pts = [(float(x), float(y)) for x, y in reg["polygon"]]
        poly = Polygon(pts)
        if len(pts) < 3 or not poly.is_valid or poly.area <= 0:
            raise UnsupportedModel(f"region {i} is not a simple valid polygon")
        out.append((reg["material"], poly))
    if not out:
        raise UnsupportedModel("the model has no regions")
    for i in range(len(out)):
        for j in range(i + 1, len(out)):
            pi, pj = out[i][1], out[j][1]
            overlap = pi.intersection(pj).area
            if overlap > 1e-9 * min(pi.area, pj.area):
                raise UnsupportedModel(f"regions {i} and {j} overlap")
    return out


def outline_of(polys: list[tuple[str, Polygon]]) -> Polygon:
    """Exterior of the union of all regions (the slope outline)."""
    union = unary_union([p for _, p in polys])
    if not isinstance(union, Polygon):
        raise UnsupportedModel("the regions do not form one connected outline")
    if len(union.interiors):
        raise UnsupportedModel("the regions enclose holes")
    return union


def y_top(outline: Polygon, x: float) -> float:
    """Terrain elevation at x: the highest intersection of the vertical line."""
    miny, maxy = outline.bounds[1], outline.bounds[3]
    seg = LineString([(x, miny - 1.0), (x, maxy + 1.0)]).intersection(outline)
    if seg.is_empty:
        raise UnsupportedModel(f"x={x} is outside the model")
    return float(seg.bounds[3])


def arc_y(circle: dict, x: float) -> float:
    """Lower arc of the fixed circle at x (the part of the circle the slip surface uses)."""
    xc, yc, r = float(circle["xc"]), float(circle["yc"]), float(circle["r"])
    return yc - math.sqrt(max(r * r - (x - xc) ** 2, 0.0))


def arc_terrain_crossings(circle: dict, outline: Polygon) -> tuple[float, float] | None:
    """x of the outermost crossings of the lower arc with the terrain, or None.

    Mirrors ogs-core `lower_arc_tramo` (contract E2): the first and the last x where the arc
    passes from above to below the ground (or back). Sign changes are found on a dense grid and
    refined by bisection; a crossing lying between two grid points is therefore located to
    about width / 4000 / 2**60, and a tangency that falls between grid points is missed.
    """
    xc, r = float(circle["xc"]), float(circle["r"])
    minx, _, maxx, _ = outline.bounds
    a, b = max(xc - r, minx), min(xc + r, maxx)
    if not a < b:
        return None

    def under(x: float) -> bool:
        return arc_y(circle, x) < y_top(outline, x)

    n = 4000
    xs = [a + (b - a) * i / n for i in range(n + 1)]
    states = [under(x) for x in xs]
    flips = [i for i in range(n) if states[i] != states[i + 1]]
    if not flips:
        return None

    def refine(i: int) -> float:
        lo, hi = xs[i], xs[i + 1]
        lo_state = states[i]
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            if under(mid) == lo_state:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    return refine(flips[0]), refine(flips[-1])


def resolve_direction(model: dict, outline: Polygon, kind: str | None = None) -> str:
    """OpenGeoSlide slope.direction -> cSlope orientation ('ltr' | 'rtl').

    Resolution follows contract §1 (amendments E1, E1b) and ogs-core's `resolve_sliding`:

    0. an explicit ``left_to_right`` / ``right_to_left`` always wins;
    1. ``auto`` with both search ranges whose midpoints differ by more than 1e-9 · width: the mass
       goes from the entry range to the exit range (E1b: equal midpoints fall through to 2);
    2. the higher end of the terrain is the crest, when |y_top(x_min) - y_top(x_max)| > 1e-6 · height;
    3. a fixed circle (only when no search is analysed): the higher of its outermost ground
       crossings is the entry; the mass moves towards the lower one (tie: 1e-6 · height, go to 4);
    4. otherwise UnsupportedModel (indicate slope.direction).

    ``kind`` is the check kind ('fixed' | 'search') the direction is resolved for. ogs runs a fixed
    check without ``analysis.search`` and a search check without ``analysis.surface``, so the other
    block is ignored here too. ``None`` uses the model as written.
    """
    direction = (model.get("slope") or {}).get("direction", "auto")
    if direction == "left_to_right":
        return "ltr"
    if direction == "right_to_left":
        return "rtl"
    if direction != "auto":
        raise UnsupportedModel(f"unknown slope.direction {direction!r}")

    minx, miny, maxx, maxy = outline.bounds
    width, height = maxx - minx, maxy - miny
    analysis = model.get("analysis") or {}
    search = analysis.get("search")
    surface = analysis.get("surface")
    if kind == "fixed":
        search = None
    elif kind == "search":
        surface = None

    # 1. both search ranges (E1), with the E1b midpoint test
    if search and search.get("entry") is not None and search.get("exit") is not None:
        mid_entry = 0.5 * (float(search["entry"][0]) + float(search["entry"][1]))
        mid_exit = 0.5 * (float(search["exit"][0]) + float(search["exit"][1]))
        if abs(mid_entry - mid_exit) > 1e-9 * width:
            return "ltr" if mid_entry < mid_exit else "rtl"

    # 2. the higher end of the terrain is the crest
    y_left, y_right = y_top(outline, minx), y_top(outline, maxx)
    if abs(y_left - y_right) > 1e-6 * height:
        return "ltr" if y_left > y_right else "rtl"

    # 3. fixed circle: its higher outermost ground crossing is the entry
    if surface is not None and search is None and surface.get("type") == "polyline":
        # the higher end of the polyline, once fitted to the ground (E13c), is the entry
        (_, y_p), (_, y_q) = fitted_polyline_ends(surface["points"], outline)
        if abs(y_p - y_q) > 1e-6 * height:
            return "ltr" if y_p > y_q else "rtl"
    elif surface is not None and search is None:
        if surface.get("type") != "circle":
            raise UnsupportedModel("only circular and polyline fixed surfaces are supported")
        crossings = arc_terrain_crossings(surface, outline)
        if crossings is not None:
            y_p, y_q = arc_y(surface, crossings[0]), arc_y(surface, crossings[1])
            if abs(y_p - y_q) > 1e-6 * height:
                return "ltr" if y_p > y_q else "rtl"

    # 4. undetermined
    raise UnsupportedModel(
        "no se puede determinar el sentido del deslizamiento: indique slope.direction"
    )


def _ground_pieces(outline: Polygon) -> list[tuple[float, float, float, float]]:
    """The terrain as straight pieces (x0, x1, y0, y1) between consecutive vertex abscissae of the outline.

    ``y0`` and ``y1`` are the one-sided limits at ``x0`` and ``x1`` (they differ across a vertical face): they are
    taken from the heights at the quarter points of the piece, where the terrain is a straight line.
    """
    xs = sorted({round(float(x), 12) for x, _ in outline.exterior.coords})
    pieces = []
    for x0, x1 in zip(xs, xs[1:]):
        try:
            ya, yb = y_top(outline, x0 + 0.25 * (x1 - x0)), y_top(outline, x0 + 0.75 * (x1 - x0))
        except UnsupportedModel:
            continue                      # a gap in the ground
        k = (yb - ya) / (0.5 * (x1 - x0))
        pieces.append((x0, x1, ya - k * 0.25 * (x1 - x0), yb + k * 0.25 * (x1 - x0)))
    return pieces


def _fit_start(pts: list[tuple[float, float]], pieces: list[tuple[float, float, float, float]],
               tol: float) -> tuple[float, float]:
    """The first end of ``pts`` fitted to the ground (E13c): extended along its segment to the first crossing if it is
    under the ground, trimmed at the first crossing from over to under if it is over, kept if it is on it. The ends as
    written are returned when no crossing exists (the engine then rejects the polyline, and the direction is moot)."""
    (x0, y0), (x1, y1) = pts[0], pts[1]
    g = next(((a, b, ya, yb) for a, b, ya, yb in pieces if a <= x0 < b), None)
    if g is None:
        return pts[0]
    a, b, ya, yb = g
    h0 = y0 - (ya + (x0 - a) * (yb - ya) / (b - a))
    if abs(h0) <= tol:
        return pts[0]

    def ground(piece, x):
        pa, pb, pya, pyb = piece
        return pya + (x - pa) * (pyb - pya) / (pb - pa)

    if h0 < 0:                                              # extend toward smaller x
        slope = (y1 - y0) / (x1 - x0)
        line = lambda x: y0 + slope * (x - x0)              # noqa: E731
        for piece in sorted((p for p in pieces if p[0] < x0), key=lambda p: -p[0]):
            hi = min(piece[1], x0)
            hb = line(hi) - ground(piece, hi)
            if hb >= -tol:
                return (hi, line(hi))                       # comes out through a vertical face
            ha = line(piece[0]) - ground(piece, piece[0])
            if ha >= -tol:
                xc = hi - (hi - piece[0]) * (-hb) / (ha - hb) if ha > 0 else piece[0]
                return (xc, line(xc))
        return pts[0]
    # trim: the first stretch where the polyline goes under the ground
    xs = sorted({x for x, _ in pts} | {v for p in pieces for v in p[:2]})
    xs = [x for x in xs if pts[0][0] <= x <= pts[-1][0]]

    px = [x for x, _ in pts]

    def poly_y(x):
        i = max(0, min(len(pts) - 2, bisect.bisect_right(px, x) - 1))
        (ax, ay), (bx, by) = pts[i], pts[i + 1]
        return ay + (x - ax) * (by - ay) / (bx - ax)

    for u, v in zip(xs, xs[1:]):
        xm = 0.5 * (u + v)
        piece = next((p for p in pieces if p[0] <= xm <= p[1]), None)
        if piece is None:
            return pts[0]
        hu, hv = poly_y(u + 1e-12 * (v - u)) - ground(piece, u), poly_y(v - 1e-12 * (v - u)) - ground(piece, v)
        if hu < -tol or hv < -tol:
            xc = u + (v - u) * hu / (hu - hv) if (hu > 0 and hv < -tol) else u
            return (xc, poly_y(xc))
    return pts[0]


def fitted_polyline_ends(points: list, outline: Polygon) -> tuple[tuple[float, float], tuple[float, float]]:
    """The (left, right) ends of a fixed polyline once fitted to the ground (E13c: extended or trimmed to the first
    crossing). The harness uses them to resolve ``direction: auto`` like the engine does (R10A-11)."""
    pts = [(float(x), float(y)) for x, y in points]
    minx, miny, maxx, maxy = outline.bounds
    tol = 1e-9 * max(maxx - minx, maxy - miny)
    pieces = _ground_pieces(outline)
    left = _fit_start(pts, pieces, tol)
    mirrored = [(-x, y) for x, y in reversed(pts)]
    mirror_pieces = [(-b, -a, yb, ya) for a, b, ya, yb in reversed(pieces)]
    mx, my = _fit_start(mirrored, mirror_pieces, tol)
    return left, (-mx, my)



def is_imperial(model: dict) -> bool:
    """Same detection as the engine and the web (`isImperialUnits`): case and leading spaces do not matter, `imp…`."""
    units = model.get("units")
    return isinstance(units, str) and units.lstrip()[:3].lower() == "imp"


def unit_label(model: dict) -> str:
    """Unit name for notes: 'pcf' for imperial models, 'kN/m3' otherwise."""
    return "pcf" if is_imperial(model) else "kN/m3"


# E15l-6: water.unit_weight absent means 9.81 kN/m3, and in imperial units the same value converted with the factor of
# `apps/web/src/editor/state/units.ts` (LBF_PER_KN / FT_PER_M**3, about 62.45 pcf).
DEFAULT_WATER_UNIT_WEIGHT_SI = 9.81
_FT_PER_M = 1 / 0.3048
_LBF_PER_KN = 1000 / 4.4482216152605


def default_water_unit_weight(model: dict) -> float:
    """gamma_w of the model when `water.unit_weight` is absent (same rule as the engine, E15l-6)."""
    if is_imperial(model):
        return DEFAULT_WATER_UNIT_WEIGHT_SI * (_LBF_PER_KN / _FT_PER_M**3)
    return DEFAULT_WATER_UNIT_WEIGHT_SI


def _linestrings(geom: Any) -> list[LineString]:
    if geom.is_empty:
        return []
    if geom.geom_type == "LineString":
        return [geom]
    if hasattr(geom, "geoms"):
        return [ls for g in geom.geoms for ls in _linestrings(g)]
    return []


def interior_boundaries(polys: list[tuple[str, Polygon]]) -> list[list[list[float]]]:
    """Shared edges between regions, as polylines (they never lie on the outline)."""
    lines: list[LineString] = []
    for i in range(len(polys)):
        for j in range(i + 1, len(polys)):
            shared = polys[i][1].boundary.intersection(polys[j][1].boundary)
            lines.extend(_linestrings(shared))
    if not lines:
        return []
    merged = linemerge(lines)
    return [[[float(x), float(y)] for x, y in ls.coords] for ls in _linestrings(merged)]


# ------------------------------------------------- water, circles (round trip)

def water_table_from_piezo(points: list) -> dict:
    """OpenGeoSlide piezometric_line -> cSlope waterTable (custom, not clipped to the ground).

    ``freeWater: true`` with ``followBoundary: false``: where the line is above the ground cSlope loads the ponded
    water with its weight and thrust (ogs does it in every version, F5.3); elsewhere the pressure is the one of the
    line clipped to the ground, so a model without ponded water gives the same number as before F3G.
    """
    pts = sorted(([float(x), float(y)] for x, y in points), key=lambda p: p[0])
    return {"mode": "custom", "value": pts, "freeWater": True, "followBoundary": False}


def water_above_ground(outline: Polygon, piezo: list) -> bool:
    """True if the piezometric line goes above the ground anywhere (only to write a note; ogs decides on its own)."""
    pts = sorted(([float(x), float(y)] for x, y in piezo), key=lambda p: p[0])
    minx, _, maxx, _ = outline.bounds

    def line(x: float) -> float:
        if x <= pts[0][0]:
            return pts[0][1]
        if x >= pts[-1][0]:
            return pts[-1][1]
        i = bisect.bisect_right([p[0] for p in pts], x)
        (x0, y0), (x1, y1) = pts[i - 1], pts[i]
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0)

    xs = sorted({x for x, _ in outline.exterior.coords} | {x for x, _ in pts} | {minx, maxx})
    xs = [x for x in xs if minx <= x <= maxx]
    samples = []
    for a, b in zip(xs, xs[1:]):
        if b > a:
            samples += [a + (b - a) * 1e-6, 0.5 * (a + b), b - (b - a) * 1e-6]
    return any(line(x) - y_top(outline, x) > 1e-9 for x in samples)


def piezo_from_water_table(water_table: dict) -> list[list[float]]:
    """Inverse of water_table_from_piezo."""
    if water_table.get("mode") != "custom":
        raise ValueError(f"only a custom water table has points, not {water_table.get('mode')!r}")
    return [[float(x), float(y)] for x, y in water_table["value"]]


def plane_from_circle(circle: dict) -> dict:
    """OpenGeoSlide fixed circle {xc, yc, r} -> cSlope customSearchPlanes entry."""
    if circle.get("type") != "circle":
        raise UnsupportedModel("only circular fixed surfaces are supported")
    return {"cx": float(circle["xc"]), "cy": float(circle["yc"]), "radius": float(circle["r"])}


def polyline_surface(surface: dict) -> dict:
    """OpenGeoSlide fixed polyline {points} -> cSlope customSurfaces entry (no axis)."""
    if surface.get("type") != "polyline":
        raise UnsupportedModel("only polyline surfaces map to customSurfaces")
    pts = [[float(x), float(y)] for x, y in surface["points"]]
    if len(pts) < 2 or any(b[0] <= a[0] for a, b in zip(pts, pts[1:])):
        raise UnsupportedModel("polyline with fewer than 2 points or x not strictly increasing")
    return {"points": pts}


def circle_from_plane(plane: dict) -> dict:
    """Inverse of plane_from_circle."""
    return {"type": "circle", "xc": float(plane["cx"]), "yc": float(plane["cy"]), "r": float(plane["radius"])}


# ---------------------------------------------- seismic coefficients and loads (v0.2)

def _finite(value: Any, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise UnsupportedModel(f"{name} debe ser un número finito, no {value!r}")
    return float(value)


def seismic_options(model: dict, notes: list[str]) -> dict[str, float]:
    """``analysis.seismic`` -> cSlope ``seismicHorizontal`` / ``seismicVertical`` options.

    kh in [0, 1) and kv in (-1, 1) (contract F1.1). A zero coefficient is omitted.
    """
    seismic = (model.get("analysis") or {}).get("seismic")
    if seismic is None:
        return {}
    unknown = sorted(set(seismic) - {"kh", "kv"})
    if unknown:
        raise UnsupportedModel("analysis.seismic con campos desconocidos: " + ", ".join(unknown))
    kh = _finite(seismic.get("kh", 0.0), "analysis.seismic.kh")
    kv = _finite(seismic.get("kv", 0.0), "analysis.seismic.kv")
    if not 0.0 <= kh < 1.0:
        raise UnsupportedModel("analysis.seismic.kh debe estar en [0, 1)")
    if not -1.0 < kv < 1.0:
        raise UnsupportedModel("analysis.seismic.kv debe estar en (-1, 1)")
    out: dict[str, float] = {}
    if kh != 0.0:
        out["seismicHorizontal"] = kh
    if kv != 0.0:
        out["seismicVertical"] = kv
    if out:
        notes.append(
            f"sismo pseudoestático kh={kh:g}, kv={kv:g}: kh en el sentido del deslizamiento, kv>0 hacia abajo "
            "(misma convención en cSlope, ltr y rtl)."
        )
    return out


def loads_to_cslope(model: dict, notes: list[str]) -> dict[str, list[dict]]:
    """``loads[]`` -> ``{"udls": [...], "lineLoads": [...]}`` (only the non-empty lists).

    The line-load angle is passed through unchanged for ltr and rtl (see the module docstring).
    """
    udls: list[dict] = []
    lines: list[dict] = []
    seen: set[str] = set()
    for i, load in enumerate(model.get("loads") or []):
        kind = load.get("type")
        if kind not in ("udl", "line"):
            raise UnsupportedModel(f"carga {i}: tipo {kind!r} no soportado")
        allowed = {"type", "id", "x1", "x2", "q", "excess_pore_pressure"} if kind == "udl" else {"type", "id", "x", "p", "angle"}
        unknown = sorted(set(load) - allowed)
        if unknown:
            raise UnsupportedModel(f"carga {i} ({kind}) con campos desconocidos: " + ", ".join(unknown))
        lid = load.get("id") or f"{kind}-{i}"
        if lid in seen:
            raise UnsupportedModel(f"id de carga repetido: {lid!r}")
        seen.add(lid)
        if kind == "udl":
            x1, x2 = _finite(load.get("x1"), f"loads[{i}].x1"), _finite(load.get("x2"), f"loads[{i}].x2")
            q = _finite(load.get("q"), f"loads[{i}].q")
            if not x1 < x2:
                raise UnsupportedModel(f"la carga {lid!r} tiene x1 >= x2")
            if q < 0:
                raise UnsupportedModel(f"la carga {lid!r} tiene q < 0")
            if q == 0:
                notes.append(f"carga {lid!r} con q = 0: omitida (cSlope exige magnitud > 0).")
                continue
            udl = {"magnitude": q, "x1": x1, "x2": x2, "direction": "vertical"}
            excess = _v10_load_excess(model, load, i)
            if excess:
                udl["excessPorePressure"] = excess
            udls.append(udl)
        else:
            x = _finite(load.get("x"), f"loads[{i}].x")
            p = _finite(load.get("p"), f"loads[{i}].p")
            angle = _finite(load.get("angle", 0.0), f"loads[{i}].angle")
            if p < 0:
                raise UnsupportedModel(f"la carga {lid!r} tiene p < 0")
            if not -90.0 <= angle <= 90.0:
                raise UnsupportedModel(f"la carga {lid!r} tiene angle fuera de [-90, 90]")
            if p == 0:
                notes.append(f"carga {lid!r} con p = 0: omitida (cSlope exige magnitud > 0).")
                continue
            lines.append({"x": x, "magnitude": p, "angle": angle})
    out: dict[str, list[dict]] = {}
    if udls:
        out["udls"] = udls
    if lines:
        out["lineLoads"] = lines
        notes.append(
            "cargas lineales: el ángulo va sin cambio a cSlope (positivo hacia +x del modelo, también en rtl; "
            "cSlope espeja la geometría rtl y el ángulo internamente)."
        )
    return out


# ------------------------------------------------------------ reinforcements (v0.4)

TENSION_TYPES = ("anchor", "nail", "geosynthetic")
PILE_TYPES = ("pile", "sheet_pile")
# cSlope spells the location of a pile force with a hyphen; ogs has no such field since E14m-3
CSLOPE_PILE_LOCATION = "slip-surface"
_TENSION_KEYS = {"id", "type", "x1", "y1", "x2", "y2", "application", "tensile_capacity", "end1_capacity",
                 "end2_capacity", "spacing", "direction", "pullout"}
_SHEET_KEYS = {"id", "type", "x1", "y1", "x2", "y2", "application", "force", "direction", "angle"}
_PILE_KEYS = _SHEET_KEYS | {"spacing"}
# E15i-1 (v0.5): a pile takes either ``force`` or ``lateral_pressure``, and ``capacity`` only with the latter
_PILE_KEYS_V05 = _PILE_KEYS | {"lateral_pressure", "capacity"}
_LATERAL_PRESSURE_KEYS = {"model", "diameter", "location"}
_CAPACITY_KEYS = {"shear", "moment"}
# cSlope's own tolerance for a vertical pile (|x2 - x1| <= 1e-6, ``model/slope.rs``)
PILE_VERTICAL_TOL = 1e-6
_LP_LOCATIONS = {"centroid": "centroid", "slip_surface": "slip-surface"}
_PULLOUT_KEYS = {"bond": {"model", "strength", "bonded_length"},
                 "interface": {"model", "adhesion", "friction_angle", "coverage"},
                 "development": {"model", "length1", "length2"}}


def _unknown(item: dict, allowed: set[str], where: str) -> None:
    unknown = sorted(set(item) - allowed)
    if unknown:
        raise UnsupportedModel(f"{where} con campos desconocidos: " + ", ".join(unknown))


def _non_negative(value: Any, name: str) -> float:
    """Finite and ``>= 0``, like ``non_negative`` of ``reinforcement.rs`` (F4.2)."""
    v = _finite(value, name)
    if v < 0.0:
        raise UnsupportedModel(f"{name} debe ser mayor o igual que 0, no {value!r}")
    return v


def _positive(value: Any, name: str) -> float:
    """Finite and ``> 0``, like ``positive`` of ``reinforcement.rs`` (F4.2)."""
    v = _finite(value, name)
    if v <= 0.0:
        raise UnsupportedModel(f"{name} debe ser mayor que 0, no {value!r}")
    return v


def _angle_in_range(value: Any, name: str) -> float:
    """The ``angle`` of a pile, in the open interval (-90, 90) degrees (E14b)."""
    v = _finite(value, name)
    if not -90.0 < v < 90.0:
        raise UnsupportedModel(f"{name} debe estar en (-90, 90) grados, no {value!r}")
    return v


def _pullout_to_cslope(pullout: dict, where: str, length: float) -> dict:
    kind = pullout.get("model")
    if kind not in _PULLOUT_KEYS:
        raise UnsupportedModel(f"{where}.pullout.model {kind!r} desconocido")
    _unknown(pullout, _PULLOUT_KEYS[kind], f"{where}.pullout")
    if kind == "bond":
        out: dict[str, Any] = {"kind": "bond",
                               "strength": _non_negative(pullout.get("strength"), f"{where}.pullout.strength")}
        if pullout.get("bonded_length") is not None:
            name = f"{where}.pullout.bonded_length"
            out["bondedLength"] = _positive(pullout["bonded_length"], name)
            if out["bondedLength"] > length:
                raise UnsupportedModel(f"{name} debe ser menor o igual que la longitud del elemento {length}, "
                                       f"no {pullout['bonded_length']!r}")
        return out
    if kind == "interface":
        name = f"{where}.pullout.friction_angle"
        friction = _finite(pullout.get("friction_angle"), name)
        if not 0.0 <= friction < 90.0:
            raise UnsupportedModel(f"{name} debe estar en [0, 90) grados, no {pullout.get('friction_angle')!r}")
        name = f"{where}.pullout.coverage"
        coverage = _finite(pullout.get("coverage"), name)
        if not 0.0 < coverage <= 1.0:
            raise UnsupportedModel(f"{name} debe estar en (0, 1], no {pullout.get('coverage')!r}")
        return {"kind": "interface",
                "adhesion": _non_negative(pullout.get("adhesion"), f"{where}.pullout.adhesion"),
                "frictionAngle": friction, "coverage": coverage}
    return {"kind": "development",
            "length1": _non_negative(pullout.get("length1"), f"{where}.pullout.length1"),
            "length2": _non_negative(pullout.get("length2"), f"{where}.pullout.length2")}


def _ito_matsui_pile(item: dict, lateral: Any, geometry: dict, where: str) -> dict[str, Any]:
    """The ``pile`` entry of cSlope for a ``lateral_pressure`` pile (E15i-1, E15i-10): ``diameter`` and no ``force``.

    Validates like the engine: exactly one of ``force`` and ``lateral_pressure``, ``model`` ``"ito_matsui"``,
    ``diameter`` finite and > 0, ``location`` mandatory, ``capacity`` with at least one finite value > 0, a vertical
    pile and ``spacing > diameter``. ``direction``, ``application`` and ``angle`` are added by the caller.
    """
    if item.get("force") is not None:
        raise UnsupportedModel(f"{where}: force y lateral_pressure se excluyen; tiene que haber exactamente uno")
    if not isinstance(lateral, dict):
        raise UnsupportedModel(f"{where}.lateral_pressure debe ser un objeto")
    _unknown(lateral, _LATERAL_PRESSURE_KEYS, f"{where}.lateral_pressure")
    if lateral.get("model") != "ito_matsui":
        raise UnsupportedModel(f"{where}.lateral_pressure.model debe ser \"ito_matsui\", no {lateral.get('model')!r}")
    diameter = _positive(lateral.get("diameter"), f"{where}.lateral_pressure.diameter")
    location = lateral.get("location")
    if location not in _LP_LOCATIONS:
        raise UnsupportedModel(
            f"{where}.lateral_pressure.location es obligatorio y debe ser centroid o slip_surface, no {location!r}")
    if abs(geometry["x2"] - geometry["x1"]) > PILE_VERTICAL_TOL:
        raise UnsupportedModel(f"{where}.x2 debe ser igual a x1 (el pilote con lateral_pressure es vertical), "
                               f"no {geometry['x2']} frente a {geometry['x1']}")
    spacing = _positive(item["spacing"], f"{where}.spacing") if item.get("spacing") is not None else 1.0
    if not spacing > diameter:
        raise UnsupportedModel(f"{where}.spacing debe ser mayor que el diameter {diameter}, no {spacing}")
    out: dict[str, Any] = {**geometry, "diameter": diameter, "location": _LP_LOCATIONS[location], "spacing": spacing}
    capacity = item.get("capacity")
    if capacity is not None:
        if not isinstance(capacity, dict):
            raise UnsupportedModel(f"{where}.capacity debe ser un objeto")
        _unknown(capacity, _CAPACITY_KEYS, f"{where}.capacity")
        present = [k for k in ("shear", "moment") if capacity.get(k) is not None]
        if not present:
            raise UnsupportedModel(f"{where}.capacity no puede ir vacío: shear, moment o ambos")
        for key, name in (("shear", "shearCapacity"), ("moment", "momentCapacity")):
            if key in present:
                out[name] = _positive(capacity[key], f"{where}.capacity.{key}")
    return out


def reinforcements_to_cslope(model: dict, notes: list[str]) -> dict[str, list[dict]]:
    """``reinforcements[]`` (v0.4) -> ``{"reinforcements": [...], "piles": [...]}`` (only the non-empty lists).

    ``anchor``, ``nail`` and ``geosynthetic`` go to ``reinforcements``; ``pile`` and ``sheet_pile`` go to ``piles``.
    ``application`` and ``direction`` are always written, explicit, so no cSlope default decides the result. A
    ``sheet_pile`` is a pile with ``spacing 1``, ``force`` per metre and ``wall: true``; ``location`` is written as
    ``"slip-surface"`` for the piles. Only ``version "0.4"`` and later admit them (F4.1).
    """
    items = model.get("reinforcements")
    if items is None:
        return {}
    if not isinstance(items, list):
        raise UnsupportedModel("reinforcements debe ser una lista")
    if not items:
        return {}
    if not version_at_least(model.get("version"), F4_VERSION):
        raise UnsupportedModel(f'reinforcements requiere version "{F4_VERSION}"')
    tension: list[dict] = []
    piles: list[dict] = []
    seen: set[str] = set()
    for i, item in enumerate(items):
        where = f"reinforcements[{i}]"
        kind = item.get("type")
        rid = item.get("id")
        if not rid or rid in seen:
            raise UnsupportedModel(f"{where}.id vacío o repetido: {rid!r}")
        seen.add(rid)
        application = item.get("application")
        if application not in ("active", "passive"):
            raise UnsupportedModel(f"{where}.application debe ser active o passive, no {application!r}")
        geometry = {k: _finite(item.get(k), f"{where}.{k}") for k in ("x1", "y1", "x2", "y2")}
        length = math.hypot(geometry["x2"] - geometry["x1"], geometry["y2"] - geometry["y1"])
        if length <= 0.0:
            raise UnsupportedModel(f"{where} tiene longitud 0: (x1, y1) y (x2, y2) coinciden")
        if kind in TENSION_TYPES:
            _unknown(item, _TENSION_KEYS, where)
            direction = item.get("direction")
            if direction not in ("axial", "tangent", "bisector"):
                raise UnsupportedModel(f"{where}.direction {direction!r} no es axial, tangent ni bisector")
            out: dict[str, Any] = {**geometry,
                                   "tensileCapacity": _non_negative(item.get("tensile_capacity"), f"{where}.tensile_capacity"),
                                   "direction": direction, "application": application}
            for key, name in (("end1_capacity", "end1Capacity"), ("end2_capacity", "end2Capacity")):
                if item.get(key) is not None:
                    out[name] = _non_negative(item[key], f"{where}.{key}")
            if item.get("spacing") is not None:
                out["spacing"] = _positive(item["spacing"], f"{where}.spacing")
            if item.get("pullout") is not None:
                out["pullout"] = _pullout_to_cslope(item["pullout"], where, length)
            tension.append(out)
        elif kind in PILE_TYPES:
            _unknown(item, _PILE_KEYS_V05 if kind == "pile" else _SHEET_KEYS, where)
            lateral = item.get("lateral_pressure")
            if lateral is not None or item.get("capacity") is not None:
                if not version_at_least(model.get("version"), F5_VERSION):
                    raise UnsupportedModel(f'lateral_pressure requiere version "{F5_VERSION}"')
            direction = item.get("direction")
            if direction not in ("angle", "tangent", "perpendicular"):
                raise UnsupportedModel(f"{where}.direction {direction!r} no es angle, tangent ni perpendicular")
            if (direction == "angle") != (item.get("angle") is not None):
                raise UnsupportedModel(f"{where}.angle va solo con direction \"angle\"")
            if kind == "sheet_pile" and geometry["x1"] != geometry["x2"]:
                raise UnsupportedModel(f"{where}.x2 debe ser igual a x1 (la tablestaca es vertical), "
                                       f"no {geometry['x2']} frente a {geometry['x1']}")
            if lateral is not None:
                out = _ito_matsui_pile(item, lateral, geometry, where)
                out.update({"direction": direction, "application": application})
            else:
                if item.get("capacity") is not None:
                    raise UnsupportedModel(f"{where}.capacity solo se admite junto con lateral_pressure (E15i-1)")
                out = {**geometry, "force": _non_negative(item.get("force"), f"{where}.force"),
                       "direction": direction, "application": application, "location": CSLOPE_PILE_LOCATION}
            if direction == "angle":
                out["angle"] = _angle_in_range(item["angle"], f"{where}.angle")
            if kind == "sheet_pile":
                out["spacing"] = 1.0
                out["wall"] = True
            elif item.get("spacing") is not None:
                out["spacing"] = _positive(item["spacing"], f"{where}.spacing")
            piles.append(out)
        else:
            raise UnsupportedModel(f"{where}.type {kind!r} no soportado")
    out_doc: dict[str, list[dict]] = {}
    if tension:
        out_doc["reinforcements"] = tension
    if piles:
        out_doc["piles"] = piles
        notes.append(
            "pilotes y tablestacas: location \"slip-surface\" (sin efecto con fuerza constante, X17 §3); la tablestaca "
            "va con spacing 1, force por metro y wall true."
        )
        if any("diameter" in p for p in piles):
            notes.append(
                "pilotes Ito-Matsui (E15i): diameter sin force, location centroid o slip-surface y las capacidades "
                "shearCapacity y momentCapacity por pilote; cSlope aplica el piso de φ = 0 y la tensión efectiva."
            )
    notes.append(
        "refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los "
        "activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0."
    )
    return out_doc


# ------------------------------------------------------------- conversion

_ALL_MATERIAL_KEYS = {
    "id", "name", "model", "unit_weight", "unit_weight_sat", "ru",
    "cohesion", "friction_angle",
    "undrained_strength", "strength_datum", "strength_gradient", "strength_limit",
    "ucs", "gsi", "mi", "disturbance", "shansep",
    "phi_r", "jrc", "jcs", "strength_curve", "anisotropy", "joints", "residual",
    # F10.1 (AG-1): a `null` counts as absent; a value is refused earlier by `first_v10_field`.
    "piezometric", "pore_grid", "hu", "bbar", "bbar_fill",
    # E20b §1 (AG-2): the envelope R of the rapid drawdown, refused earlier by `first_v10_field`.
    "drawdown",
}
_SHANSEP_KEYS = {"ratio", "exponent", "ocr", "pop", "ocr_by_elevation"}
_NON_CIRCULAR_KEYS = {"seeds", "max_vertices", "global"}


def _material_field_rules(m: dict, model_name: str, forbidden: tuple[str, ...]) -> None:
    mid = m.get("id", "")
    unknown = sorted(set(m) - _ALL_MATERIAL_KEYS)
    if unknown:
        raise UnsupportedModel(f"material {mid} ({model_name}) con campos desconocidos: " + ", ".join(unknown))
    for field_name in forbidden:
        if m.get(field_name) is not None:
            raise UnsupportedModel(
                f"el material '{mid}' con model \"{model_name}\" no admite el campo '{field_name}'"
            )


def _require_material_field(m: dict, model_name: str, field_name: str) -> Any:
    if m.get(field_name) is None:
        raise UnsupportedModel(
            f"el material '{m.get('id', '')}' con model \"{model_name}\" requiere el campo '{field_name}'"
        )
    return m[field_name]


def _mohr_coulomb_definition(m: dict) -> dict:
    mid = m["id"]
    _material_field_rules(
        m,
        "mohr_coulomb",
        ("undrained_strength", "strength_datum", "strength_gradient", "strength_limit",
         "ucs", "gsi", "mi", "disturbance", "shansep"),
    )
    cohesion = _finite(_require_material_field(m, "mohr_coulomb", "cohesion"), f"material {mid}.cohesion")
    if cohesion < 0.0:
        raise UnsupportedModel(f"la cohesión del material '{mid}' debe ser ≥ 0")
    phi = _finite(_require_material_field(m, "mohr_coulomb", "friction_angle"), f"material {mid}.friction_angle")
    if not 0.0 <= phi < 90.0:
        raise UnsupportedModel(f"el ángulo de fricción del material '{mid}' debe estar en [0, 90)")
    return {
        "kind": "mohr-coulomb",
        "unitWeight": _positive(m.get("unit_weight"), f"material {mid}.unit_weight"),
        "cohesion": cohesion,
        "frictionAngle": phi,
    }


def _hoek_brown_definition(m: dict) -> dict:
    """ogs ``hoek_brown`` -> cSlope ``hoek-brown`` (F6.2). ``disturbance`` is always written explicitly."""
    mid = m["id"]
    _material_field_rules(
        m,
        "hoek_brown",
        ("cohesion", "friction_angle", "undrained_strength", "strength_datum",
         "strength_gradient", "strength_limit", "shansep"),
    )
    uw = _positive(m.get("unit_weight"), f"material {mid}.unit_weight")
    raw_ucs = _require_material_field(m, "hoek_brown", "ucs")
    raw_gsi = _require_material_field(m, "hoek_brown", "gsi")
    raw_mi = _require_material_field(m, "hoek_brown", "mi")
    raw_d = _require_material_field(m, "hoek_brown", "disturbance")
    ucs = _finite(raw_ucs, f"material {mid}.ucs")
    if ucs <= 0.0:
        raise UnsupportedModel(f"el ucs del material '{mid}' debe ser finito y > 0")
    gsi = _finite(raw_gsi, f"material {mid}.gsi")
    if not 0.0 <= gsi <= 100.0:
        raise UnsupportedModel(f"el GSI del material '{mid}' debe estar en [0, 100]")
    mi = _finite(raw_mi, f"material {mid}.mi")
    if mi <= 0.0:
        raise UnsupportedModel(f"el mi del material '{mid}' debe ser finito y > 0")
    disturbance = _finite(raw_d, f"material {mid}.disturbance")
    if not 0.0 <= disturbance <= 1.0:
        raise UnsupportedModel(f"el disturbance del material '{mid}' debe estar en [0, 1]")
    return {
        "kind": "hoek-brown",
        "unitWeight": uw,
        "ucs": ucs,
        "gsi": gsi,
        "mi": mi,
        "disturbance": disturbance,
    }


def _shansep_definition(m: dict) -> dict:
    """ogs ``shansep`` -> cSlope ``shansep`` (F6.3; X26 §2.1)."""
    mid = m["id"]
    _material_field_rules(
        m,
        "shansep",
        ("cohesion", "friction_angle", "undrained_strength", "strength_datum",
         "strength_gradient", "strength_limit", "ucs", "gsi", "mi", "disturbance"),
    )
    uw = _positive(m.get("unit_weight"), f"material {mid}.unit_weight")
    spec = _require_material_field(m, "shansep", "shansep")
    if not isinstance(spec, dict):
        raise UnsupportedModel(f"material {mid}.shansep debe ser un objeto")
    _unknown(spec, _SHANSEP_KEYS, f"material {mid}.shansep")
    if spec.get("ratio") is None:
        raise UnsupportedModel(f"el shansep.ratio del material '{mid}' es obligatorio")
    ratio = _finite(spec["ratio"], f"material {mid}.shansep.ratio")
    if ratio <= 0.0:
        raise UnsupportedModel(f"el shansep.ratio del material '{mid}' debe ser finito y > 0")
    if spec.get("exponent") is None:
        exponent = 0.8
    else:
        exponent = _finite(spec["exponent"], f"material {mid}.shansep.exponent")
        if not 0.0 <= exponent <= 1.0:
            raise UnsupportedModel(f"el shansep.exponent del material '{mid}' debe estar en [0, 1]")
    present = [k for k in ("ocr", "pop", "ocr_by_elevation") if spec.get(k) is not None]
    if len(present) != 1:
        raise UnsupportedModel(
            f"el material '{mid}' requiere exactamente uno de shansep.ocr, shansep.pop o shansep.ocr_by_elevation"
        )
    out: dict[str, Any] = {
        "kind": "shansep",
        "unitWeight": uw,
        "ratio": ratio,
        "exponent": exponent,
    }
    src = present[0]
    if src == "ocr":
        ocr = _finite(spec["ocr"], f"material {mid}.shansep.ocr")
        if ocr < 1.0:
            raise UnsupportedModel(f"el shansep.ocr del material '{mid}' debe ser finito y ≥ 1")
        out["ocr"] = ocr
    elif src == "pop":
        pop = _finite(spec["pop"], f"material {mid}.shansep.pop")
        if pop < 0.0:
            raise UnsupportedModel(f"el shansep.pop del material '{mid}' debe ser finito y ≥ 0")
        out["pop"] = pop
    else:
        raw_table = spec["ocr_by_elevation"]
        if not isinstance(raw_table, list) or len(raw_table) < 2:
            raise UnsupportedModel(f"el shansep.ocr_by_elevation del material '{mid}' necesita al menos 2 filas")
        table: list[list[float]] = []
        for row in raw_table:
            if not isinstance(row, (list, tuple)) or len(row) != 2:
                raise UnsupportedModel(f"el shansep.ocr_by_elevation del material '{mid}' debe ser una lista de pares [y, OCR]")
            try:
                y_val = _finite(row[0], f"material {mid}.shansep.ocr_by_elevation.y")
                ocr_val = _finite(row[1], f"material {mid}.shansep.ocr_by_elevation.ocr")
            except UnsupportedModel as exc:
                raise UnsupportedModel(
                    f"el shansep.ocr_by_elevation del material '{mid}' tiene valores no finitos o OCR < 1"
                ) from exc
            if ocr_val < 1.0:
                raise UnsupportedModel(
                    f"el shansep.ocr_by_elevation del material '{mid}' tiene valores no finitos o OCR < 1"
                )
            table.append([y_val, ocr_val])
        if any(b[0] <= a[0] for a, b in zip(table, table[1:])):
            raise UnsupportedModel(
                f"el shansep.ocr_by_elevation del material '{mid}' debe tener y estrictamente creciente"
            )
        out["ocrByElevation"] = table
    return out


def _material_definitions(model: dict, notes: list[str], piezo: bool,
                          orientation: str | None = None, joint_side: str = "+") -> tuple[list[dict], bool]:
    materials = model.get("materials", [])
    for i, m in enumerate(materials):
        if not m.get("id"):
            raise UnsupportedModel(f"el id del material {i} está vacío: debe tener al menos un carácter")
    ids = [m["id"] for m in materials]
    if len(set(ids)) != len(ids):
        raise UnsupportedModel("repeated material ids")
    defs: list[dict] = []
    needs_dry_line = False
    has_hb = False
    has_sh = False
    has_bb = False
    has_aniso = False
    for m in materials:
        kind = m.get("model", "mohr_coulomb")
        if kind not in V08_MODELS:
            _v08_field_rules(m, kind)
        if kind == "undrained":
            model_def = _undrained_definition(m)
        elif kind == "mohr_coulomb":
            model_def = _mohr_coulomb_definition(m)
        elif kind == "hoek_brown":
            model_def = _hoek_brown_definition(m)
            has_hb = True
        elif kind == "shansep":
            model_def = _shansep_definition(m)
            has_sh = True
        elif kind == "shear_normal":
            model_def = _shear_normal_definition(m)
        elif kind == "barton_bandis":
            model_def = _barton_bandis_definition(m)
            has_bb = True
        else:
            raise UnsupportedModel(
                f"material model {m.get('model')!r} is not mohr_coulomb, undrained, hoek_brown, shansep, "
                "barton_bandis or shear_normal"
            )
        if m.get("joints") is not None:
            # a Mohr-Coulomb rock with one step joint is a modulator of cSlope; anything else is refused with a message
            modifier = _joint_modifier(m, orientation, notes, joint_side)
            model_def = {"kind": "anisotropic-function", "unitWeight": model_def["unitWeight"],
                         "cohesion": model_def["cohesion"], "frictionAngle": model_def["frictionAngle"],
                         "modifierFunction": modifier}
            has_aniso = True
        elif m.get("anisotropy") is not None:
            points = _check_anisotropy(m["anisotropy"], f"material {m['id']}")
            if kind == "mohr_coulomb":
                model_def = {"kind": "anisotropic-function", "unitWeight": model_def["unitWeight"],
                             "cohesion": model_def["cohesion"], "frictionAngle": model_def["frictionAngle"],
                             "modifierFunction": points}
            else:
                model_def["anisotropy"] = points
            has_aniso = True
        if m.get("unit_weight_sat") is not None:
            model_def["unitWeightSat"] = _positive(m["unit_weight_sat"], f"material {m['id']}.unit_weight_sat")
        mdef: dict[str, Any] = {"name": m["id"], "model": model_def}
        if m.get("ru") is not None:
            ru_val = _finite(m["ru"], f"material {m['id']}.ru")
            if not 0.0 <= ru_val < 1.0:
                raise UnsupportedModel(f"ru del material '{m['id']}' debe estar en [0, 1)")
            model_def["ru"] = ru_val
            if piezo:
                # OpenGeoSlide: ru replaces the piezometric pressure in this material,
                # cSlope adds ru*sigma_v to the pressure of its water line. Giving the
                # material a water line with no water removes that addition. A
                # saturated weight would be lost with it, so that case is refused.
                if m.get("unit_weight_sat") is not None:
                    raise UnsupportedModel(
                        f"material {m['id']}: ru with a piezometric line and unit_weight_sat "
                        "cannot be expressed exactly in cSlope 0.1.0"
                    )
                mdef["waterTableId"] = DRY_LINE_ID
                needs_dry_line = True
                notes.append(
                    f"material {m['id']}: ru replaces the piezometric pressure; "
                    "mapped with a dry water line (cSlope adds ru·σv to its line)."
                )
        defs.append(mdef)
    if has_hb:
        notes.append(
            "Hoek-Brown (F6.2, F6.8): ucs, gsi, mi y disturbance explícito; en bajo confinamiento cSlope extrapola "
            "la tangente de σ3 = 0 para σ'n <= sn(0), mientras ogs usa la envolvente completa hasta σt (E16q)."
        )
    if has_sh:
        notes.append(
            "SHANSEP (F6.3, F6.9): ratio, exponent explícito y fuente de OCR (ocr, pop u ocrByElevation)."
        )
    if has_bb:
        notes.append(
            "Barton-Bandis (F8.13): shear-normal muestreado, (0, 0) y 200 puntos logarítmicos entre 1e-6·JCS y 2·JCS, con "
            "los nodos exactos de JCS y del tope de 70°. En tracción ogs da τ = 0 y cSlope prolonga el primer tramo."
        )
    if has_aniso:
        notes.append(
            "moduladora (F8.4, F8.13): mismos pares [α, f], en el marco del deslizamiento en los dos programas (no se refleja)."
        )
    return defs, needs_dry_line


def _undrained_definition(m: dict) -> dict:
    """ogs ``undrained`` -> cSlope ``undrained`` (F3.2 / F3.8). The datum is an elevation in both."""
    mid = m["id"]
    _material_field_rules(
        m,
        "undrained",
        ("cohesion", "friction_angle", "ucs", "gsi", "mi", "disturbance", "shansep"),
    )
    su = _finite(_require_material_field(m, "undrained", "undrained_strength"), f"material {mid}.undrained_strength")
    if su < 0.0:
        raise UnsupportedModel(f"undrained_strength del material '{mid}' debe ser finito y ≥ 0")
    out: dict[str, Any] = {
        "kind": "undrained",
        "unitWeight": _positive(m.get("unit_weight"), f"material {mid}.unit_weight"),
        "undrainedShearStrength": su,
    }
    if m.get("strength_datum") is not None or m.get("strength_gradient") is not None:
        if m.get("strength_datum") is None or m.get("strength_gradient") is None:
            raise UnsupportedModel(f"material {mid}: strength_datum y strength_gradient van juntos")
        out["suRefDepth"] = _finite(m["strength_datum"], f"material {mid}.strength_datum")
        out["suRateOfChange"] = _finite(m["strength_gradient"], f"material {mid}.strength_gradient")
    if m.get("strength_limit") is not None:
        if m.get("strength_gradient") is None:
            raise UnsupportedModel(f"material {mid}: strength_limit sin strength_gradient")
        limit = _finite(m["strength_limit"], f"material {mid}.strength_limit")
        if limit < 0.0:
            raise UnsupportedModel(f"strength_limit del material '{mid}' debe ser ≥ 0")
        out["suMax"] = limit
    return out



# ----------------------------------------------------- v0.8: curve, Barton-Bandis, modulator, joints (F8.2 to F8.6, F8.13)

# F8.13: the point (0, 0) and 200 logarithmic points between 1e-6·JCS and 2·JCS; two exact nodes are added (see the docstring).
BB_SAMPLES = 200
BB_LOW = 1e-6
BB_HIGH = 2.0
BB_CAP_DEG = 70.0                # F8.2: theta = min(theta, 70°)
JOINT_RAMP_DEG = 0.01            # F8.13: ramps of the step window
JOINT_SIDES = ("+", "-")         # E18o §1: R+ (ramps on the rock side of each edge) and R− (on the joint side)
RATIO_TOL = 1e-9                 # c_j/c_r = phi_j/phi_r, relative
V08_MATERIAL_FIELDS = ("phi_r", "jrc", "jcs", "strength_curve", "anisotropy", "joints", "residual")
V08_MODELS = ("barton_bandis", "shear_normal")
_V08_ALL_STRENGTH = ("cohesion", "friction_angle", "undrained_strength", "strength_datum", "strength_gradient",
                     "strength_limit", "ucs", "gsi", "mi", "disturbance", "shansep")
_ANISOTROPY_MODELS = ("mohr_coulomb", "undrained", "shansep")
_JOINT_MODELS = ("mohr_coulomb", "hoek_brown")
_JOINT_KEYS = {"dip", "dip_direction", "a", "b", "strength"}


def first_v08_field(model: dict) -> str | None:
    """First field of ``model`` that needs version ``"0.8"``: the order of ``loads.rs::first_v08_field`` (E18b).

    Materials in list order; in each one its ``model`` when it is ``barton_bandis`` or ``shear_normal`` and then
    ``phi_r``, ``jrc``, ``jcs``, ``strength_curve``, ``anisotropy``, ``joints`` and ``residual``; at the end
    ``analysis.strength_state``. A ``null`` counts as absent.
    """
    for i, m in enumerate(model.get("materials") or []):
        if not isinstance(m, dict):
            continue
        if m.get("model") in V08_MODELS:
            return f'materials[{i}].model = "{m["model"]}"'
        for name in V08_MATERIAL_FIELDS:
            if m.get(name) is not None:
                return f"materials[{i}].{name}"
    if (model.get("analysis") or {}).get("strength_state") is not None:
        return "analysis.strength_state"
    return None


V10_MATERIAL_FIELDS = ("piezometric", "pore_grid", "hu", "bbar", "bbar_fill", "drawdown")
# The fields of AG-2 (E20b §1): the converter refuses them with a message of their own (the wheel 0.1.0 is no drawdown oracle).
V10_DRAWDOWN_FIELDS = ("materials[].drawdown", "analysis.rapid_drawdown")


def first_v10_field(model: dict) -> str | None:
    """First field of ``model`` that needs version ``\"0.10\"``: the order of ``loads.rs::first_v10_field`` (F10.1, AG-1; E20b §1, AG-2).

    ``water.piezometrics`` and ``water.pore_grids``; then the materials in list order, each one with ``piezometric``,
    ``pore_grid``, ``hu``, ``bbar``, ``bbar_fill`` and ``drawdown``; then ``loads[i].excess_pore_pressure``; then
    ``analysis.rapid_drawdown``; at the end ``analysis.probabilistic.variables[i].target.piezometric``. A ``null`` counts as absent.
    """
    water = model.get("water") or {}
    for name in ("piezometrics", "pore_grids"):
        if water.get(name) is not None:
            return f"water.{name}"
    for i, m in enumerate(model.get("materials") or []):
        if isinstance(m, dict):
            for name in V10_MATERIAL_FIELDS:
                if m.get(name) is not None:
                    return f"materials[{i}].{name}"
    for i, load in enumerate(model.get("loads") or []):
        if isinstance(load, dict) and load.get("type") == "udl" and load.get("excess_pore_pressure") is not None:
            return f"loads[{i}].excess_pore_pressure"
    if (model.get("analysis") or {}).get("rapid_drawdown") is not None:
        return "analysis.rapid_drawdown"
    prob = (model.get("analysis") or {}).get("probabilistic") or {}
    for i, v in enumerate(prob.get("variables") or []):
        target = v.get("target") if isinstance(v, dict) else None
        if isinstance(target, dict) and target.get("piezometric") is not None:
            return f"analysis.probabilistic.variables[{i}].target.piezometric"
    return None


def _is_drawdown_field(field: str) -> bool:
    """Whether a field named by `first_v10_field` is one of AG-2 (E20b §1): `materials[i].drawdown` or `analysis.rapid_drawdown`."""
    return field in V10_DRAWDOWN_FIELDS or field.startswith("materials[") and field.endswith("].drawdown")


def barton_bandis_tau(phi_r: float, jrc: float, jcs: float, sigma: float) -> float:
    """tau of Barton-Choubey with the rules of F8.2: 0 in tension, no roughness term from JCS, cap of 70°."""
    if sigma <= 0.0:
        return 0.0
    theta = phi_r + (jrc * math.log10(jcs / sigma) if sigma < jcs else 0.0)
    return sigma * math.tan(math.radians(min(theta, BB_CAP_DEG)))


def barton_bandis_points(phi_r: float, jrc: float, jcs: float) -> list[list[float]]:
    """(0, 0), 200 log-spaced points in [1e-6·JCS, 2·JCS] and the two kinks of the law as exact nodes."""
    sigmas = [jcs * BB_LOW * (BB_HIGH / BB_LOW) ** (i / (BB_SAMPLES - 1)) for i in range(BB_SAMPLES)]
    nodes = [jcs]
    if jrc > 0.0 and phi_r + jrc * math.log10(1.0 / BB_LOW) > BB_CAP_DEG:
        sigma_cap = jcs * 10.0 ** (-(BB_CAP_DEG - phi_r) / jrc)
        if jcs * BB_LOW < sigma_cap < jcs * BB_HIGH:
            nodes.append(sigma_cap)
    merged = sorted(set(sigmas) | set(nodes))
    return [[0.0, 0.0]] + [[s, barton_bandis_tau(phi_r, jrc, jcs, s)] for s in merged]


def piecewise_linear(points: list[list[float]], sigma: float) -> float:
    """cSlope's ``shear_normal_at``: linear by pieces, the first or the last piece beyond the range."""
    k = min(max(bisect.bisect_left([p[0] for p in points], sigma), 1), len(points) - 1)
    (x0, y0), (x1, y1) = points[k - 1], points[k]
    return y0 + (sigma - x0) * (y1 - y0) / (x1 - x0)


def barton_bandis_sampling_error(phi_r: float, jrc: float, jcs: float, points: list[list[float]] | None = None,
                                 n: int = 20000) -> tuple[float, float]:
    """(largest relative error of tau, sigma where it occurs) of the sampled points against the formula of F8.2,
    on ``n`` log-spaced stresses between 1e-6·JCS and 2·JCS (X43 §5.1 measured the same on its own sampling)."""
    pts = points if points is not None else barton_bandis_points(phi_r, jrc, jcs)
    worst, where = 0.0, 0.0
    lo, hi = jcs * BB_LOW, jcs * BB_HIGH
    for i in range(n + 1):
        sigma = lo * (hi / lo) ** (i / n)
        exact = barton_bandis_tau(phi_r, jrc, jcs, sigma)
        err = abs(piecewise_linear(pts, sigma) - exact) / exact
        if err > worst:
            worst, where = err, sigma
    return worst, where


def _check_curve(raw: Any, where: str) -> list[list[float]]:
    """``strength_curve`` (F8.3): 2 to 100 pairs, sigma >= 0 strictly increasing, tau >= 0."""
    if not isinstance(raw, list) or not 2 <= len(raw) <= 100:
        raise UnsupportedModel(f"{where}: strength_curve necesita de 2 a 100 pares [σ′n, τ]")
    out: list[list[float]] = []
    for row in raw:
        if not isinstance(row, (list, tuple)) or len(row) != 2:
            raise UnsupportedModel(f"{where}: strength_curve debe ser una lista de pares [σ′n, τ]")
        sigma, tau = _finite(row[0], f"{where}.strength_curve"), _finite(row[1], f"{where}.strength_curve")
        if sigma < 0.0 or tau < 0.0:
            raise UnsupportedModel(f"{where}: strength_curve necesita σ′n ≥ 0 y τ ≥ 0")
        out.append([sigma, tau])
    if any(b[0] <= a[0] for a, b in zip(out, out[1:])):
        raise UnsupportedModel(f"{where}: strength_curve necesita σ′n estrictamente creciente")
    return out


def _check_anisotropy(raw: Any, where: str) -> list[list[float]]:
    """``anisotropy`` (F8.4): 2 to 50 pairs [alpha, f], alpha in [-90, 90] strictly increasing, f >= 0."""
    if not isinstance(raw, list) or not 2 <= len(raw) <= 50:
        raise UnsupportedModel(f"{where}: anisotropy necesita de 2 a 50 pares [α, f]")
    out: list[list[float]] = []
    for row in raw:
        if not isinstance(row, (list, tuple)) or len(row) != 2:
            raise UnsupportedModel(f"{where}: anisotropy debe ser una lista de pares [α, f]")
        alpha, f = _finite(row[0], f"{where}.anisotropy"), _finite(row[1], f"{where}.anisotropy")
        if not -90.0 <= alpha <= 90.0 or f < 0.0:
            raise UnsupportedModel(f"{where}: anisotropy necesita α en [-90, 90] y f ≥ 0")
        out.append([alpha, f])
    if any(b[0] <= a[0] for a, b in zip(out, out[1:])):
        raise UnsupportedModel(f"{where}: anisotropy necesita α estrictamente creciente")
    return out


def _v08_field_rules(m: dict, kind: str) -> None:
    """Prohibitions of F8.2 to F8.7 that the converter repeats (the engine is the authority)."""
    mid = m.get("id", "")

    def refuse(name: str) -> None:
        raise UnsupportedModel(f"el material '{mid}' con model \"{kind}\" no admite el campo '{name}'")

    if kind in V08_MODELS:
        for name in _V08_ALL_STRENGTH + ("anisotropy", "joints", "residual"):
            if m.get(name) is not None:
                refuse(name)
        wrong = ("strength_curve",) if kind == "barton_bandis" else ("phi_r", "jrc", "jcs")
        for name in wrong:
            if m.get(name) is not None:
                refuse(name)
        return
    for name in ("phi_r", "jrc", "jcs", "strength_curve"):
        if m.get(name) is not None:
            refuse(name)
    if m.get("anisotropy") is not None and kind not in _ANISOTROPY_MODELS:
        refuse("anisotropy")
    if m.get("joints") is not None and kind not in _JOINT_MODELS:
        refuse("joints")
    if m.get("residual") is not None and kind != "mohr_coulomb":
        refuse("residual")
    if m.get("joints") is not None and m.get("anisotropy") is not None:
        raise UnsupportedModel(f"el material '{mid}' no admite joints y anisotropy a la vez")


def _shear_normal_definition(m: dict) -> dict:
    """ogs ``shear_normal`` -> cSlope ``shear-normal`` with the same points (F8.13)."""
    mid = m["id"]
    _v08_field_rules(m, "shear_normal")
    if m.get("strength_curve") is None:
        raise UnsupportedModel(f"el material '{mid}' con model \"shear_normal\" requiere el campo 'strength_curve'")
    return {"kind": "shear-normal", "unitWeight": _positive(m.get("unit_weight"), f"material {mid}.unit_weight"),
            "points": _check_curve(m["strength_curve"], f"material {mid}")}


def _barton_bandis_definition(m: dict) -> dict:
    """ogs ``barton_bandis`` -> cSlope ``shear-normal`` sampled (F8.13)."""
    mid = m["id"]
    _v08_field_rules(m, "barton_bandis")
    phi_r = _finite(_require_material_field(m, "barton_bandis", "phi_r"), f"material {mid}.phi_r")
    jrc = _finite(_require_material_field(m, "barton_bandis", "jrc"), f"material {mid}.jrc")
    jcs = _finite(_require_material_field(m, "barton_bandis", "jcs"), f"material {mid}.jcs")
    if not 0.0 < phi_r < 70.0:
        raise UnsupportedModel(f"el phi_r del material '{mid}' debe estar en (0, 70)")
    if not 0.0 <= jrc <= 20.0:
        raise UnsupportedModel(f"el JRC del material '{mid}' debe estar en [0, 20]")
    if jcs <= 0.0:
        raise UnsupportedModel(f"el JCS del material '{mid}' debe ser finito y > 0")
    return {"kind": "shear-normal", "unitWeight": _positive(m.get("unit_weight"), f"material {mid}.unit_weight"),
            "points": barton_bandis_points(phi_r, jrc, jcs)}


def joint_window_alpha(joint: dict, orientation: str) -> float:
    """alpha_j = s·beta of F8.13: the line of the joint in the sliding frame (beta = -dip for ``right``, +dip for ``left``;
    s = +1 for ``rtl`` and -1 for ``ltr``, the ``sign`` of ``slicer.rs``)."""
    beta = -float(joint["dip"]) if joint["dip_direction"] == "right" else float(joint["dip"])
    return (1.0 if orientation == "rtl" else -1.0) * beta


def step_window_modifier(alpha_j: float, half_width: float, factor: float,
                         ramp: float = JOINT_RAMP_DEG, side: str = "+") -> list[list[float]]:
    """Modifier function [[alpha, f], ...] that is ``factor`` for |alpha - alpha_j| <= half_width (clipped and repeated
    modulo 180° in [-90, 90]) and 1 elsewhere, with ramps of ``ramp`` degrees.

    ``side`` "+" (R+, E18o §1): the plateau is the whole window and the ramps lie outside it, on the rock side of each
    edge (δ in (a; a + ramp)). ``side`` "−" (R−): the ramps lie inside it, on the joint side (δ in (a − ramp; a)); the
    plateau ends one ramp before each edge, so the modulator is 1 at the edge itself.
    """
    if side not in JOINT_SIDES:
        raise ValueError(f"side must be one of {JOINT_SIDES}, not {side!r}")
    if side == "-":
        if half_width <= ramp:
            raise UnsupportedModel(f"la representación R− (E18o §1) necesita a > {ramp:g}°; a = {half_width:g}°")
        half_width = half_width - ramp
    if half_width >= 90.0:
        return [[-90.0, factor], [90.0, factor]]
    lo, hi = alpha_j - half_width, alpha_j + half_width
    spans = [[max(lo, -90.0), min(hi, 90.0)]]
    if lo < -90.0:
        spans.append([lo + 180.0, 90.0])
    if hi > 90.0:
        spans.append([-90.0, hi - 180.0])
    spans.sort()
    merged: list[list[float]] = []
    for a, b in spans:
        if merged and a <= merged[-1][1] + 2.0 * ramp:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    out: list[list[float]] = []
    for a, b in merged:
        if a > -90.0:
            out.append([a - ramp, 1.0])
        out.append([a, factor])
        out.append([b, factor])
        if b < 90.0:
            out.append([b + ramp, 1.0])
    if out[0][0] > -90.0:
        out.insert(0, [-90.0, 1.0])
    if out[-1][0] < 90.0:
        out.append([90.0, 1.0])
    return out


def _joint_modifier(m: dict, orientation: str | None, notes: list[str], side: str = "+") -> list[list[float]]:
    """The joints of a Mohr-Coulomb rock as a modulator, or UnsupportedModel (F8.13). ``side``: E18o §1."""
    mid = m["id"]
    joints = m["joints"]
    if not isinstance(joints, list) or not 1 <= len(joints) <= 4:
        raise UnsupportedModel(f"el material '{mid}': joints debe ser una lista de 1 a 4 familias")
    if m.get("model", "mohr_coulomb") != "mohr_coulomb":
        raise UnsupportedModel(
            f"el material '{mid}': joints sobre {m.get('model')} no tiene conversión a cSlope (F8.13: solo una junta "
            "Mohr-Coulomb con escalón sobre una roca Mohr-Coulomb)")
    if len(joints) != 1:
        raise UnsupportedModel(
            f"el material '{mid}': {len(joints)} familias de juntas no tienen conversión a cSlope (F8.13: solo una "
            "familia, porque la regla Closest no se expresa con una moduladora)")
    joint = joints[0]
    if not isinstance(joint, dict) or set(joint) - _JOINT_KEYS or not _JOINT_KEYS <= set(joint):
        raise UnsupportedModel(f"el material '{mid}': la junta 1 necesita exactamente {sorted(_JOINT_KEYS)}")
    where = f"material '{mid}', junta 1"
    if joint["dip_direction"] not in ("right", "left"):
        raise UnsupportedModel(f"{where}: dip_direction debe ser \"right\" o \"left\"")
    dip, a, b = (_finite(joint[k], f"{where}.{k}") for k in ("dip", "a", "b"))
    if not 0.0 <= dip <= 90.0 or not 0.0 <= a <= b <= 90.0:
        raise UnsupportedModel(f"{where}: dip en [0, 90] y 0 ≤ a ≤ b ≤ 90")
    strength = joint["strength"]
    if not isinstance(strength, dict) or strength.get("model") != "mohr_coulomb":
        raise UnsupportedModel(f"{where}: la ley de la junta ({(strength or {}).get('model')}) no tiene conversión a "
                               "cSlope (F8.13: solo Mohr-Coulomb)")
    if a != b:
        raise UnsupportedModel(f"{where}: la ventana con rampa (a={a:g} < b={b:g}) no tiene conversión a cSlope "
                               "(F8.13: solo el escalón, a = b)")
    if a == 0.0:
        raise UnsupportedModel(f"{where}: la ventana a = b = 0 no tiene conversión a cSlope")
    c_r = _finite(m.get("cohesion"), f"material {mid}.cohesion")
    phi_r = _finite(m.get("friction_angle"), f"material {mid}.friction_angle")
    c_j = _finite(strength.get("cohesion"), f"{where}.cohesion")
    phi_j = _finite(strength.get("friction_angle"), f"{where}.friction_angle")
    if phi_r <= 0.0:
        raise UnsupportedModel(f"{where}: sin conversión con un φ de roca igual a 0 (el factor es φ_j/φ_r)")
    factor = phi_j / phi_r
    if not math.isclose(c_j, factor * c_r, rel_tol=RATIO_TOL, abs_tol=1e-12):
        raise UnsupportedModel(
            f"{where}: sin conversión: la condición c_j/c_r = φ_j/φ_r de F8.13 no se cumple "
            f"(c_j = {c_j:g}, c_r = {c_r:g}, φ_j = {phi_j:g}, φ_r = {phi_r:g}); una moduladora multiplica c y φ por el "
            "mismo factor")
    if orientation not in ("ltr", "rtl"):
        raise UnsupportedModel(f"{where}: no se conoce el sentido del deslizamiento")
    alpha_j = joint_window_alpha(joint, orientation)
    repr_note = " (representación R−, E18o §1: rampas del lado de la junta)" if side == "-" else ""
    notes.append(
        f"junta con escalón del material {mid} (F8.13): moduladora f = {factor:.12g} en |α − {alpha_j:g}°| ≤ {a:g}° "
        f"(marco del deslizamiento, {orientation}), módulo 180°, con rampas de {JOINT_RAMP_DEG:g}°{repr_note}.")
    return step_window_modifier(alpha_j, a, factor, side=side)


def modifier_ramps(points: list[list[float]]) -> list[tuple[float, float]]:
    """Open intervals of a modulator function where its value runs between two plateaus: the ramps of a step window.

    The plateau segments are flat (equal values at both ends); a ramp joins a plateau of 1 to the window factor f.
    """
    return [(a0, a1) for (a0, v0), (a1, v1) in zip(points, points[1:]) if v0 != v1 and a1 > a0]


def modulator_value(points: list[list[float]], alpha: float) -> float:
    """The value of a modifier function at ``alpha`` (deg), interpolated between its points as the engine does (E18p §1).

    Same rule as ``joints::modifier`` and as cSlope: exact at a point, linear between two, the first or last value
    beyond the list.
    """
    k = next((i for i, p in enumerate(points) if p[0] >= alpha), len(points))
    if k == 0:
        return float(points[0][1])
    if k == len(points):
        return float(points[-1][1])
    x1, f1 = points[k]
    if x1 == alpha:
        return float(f1)
    x0, f0 = points[k - 1]
    return float(f0 + (alpha - x0) / (x1 - x0) * (f1 - f0))


def joint_contract(m: dict, orientation: str) -> dict:
    """The parts of the contract of a step joint (F8.13, E18p §1): the value of the modulator is the factor if δ ≤ a and 1
    if not. δ is computed as the engine does (``joints::delta``): θb = sign·α in the model frame, β = −dip for ``right``
    and +dip for ``left``, |θb − β|, and 180° − δ when that is above 90°.
    """
    joint = m["joints"][0]
    return {"sign": 1.0 if orientation == "rtl" else -1.0,
            "beta": -float(joint["dip"]) if joint["dip_direction"] == "right" else float(joint["dip"]),
            "a": float(joint["a"]),
            "factor": float(joint["strength"]["friction_angle"]) / float(m["friction_angle"])}


def delta_deg(window: dict, alpha: float) -> float:
    """δ of a base of inclination ``alpha`` (deg, sliding frame) against the joint of ``window``, as ``joints::delta``
    computes it (F8.5, E18p §1): in [0, 90]."""
    between = abs(window["sign"] * alpha - window["beta"])
    return 180.0 - between if between > 90.0 else between


def contract_value(window: dict, alpha: float) -> float:
    """The value the contract gives the modulator at a base of inclination ``alpha`` (deg, sliding frame), E18p §1."""
    return window["factor"] if delta_deg(window, alpha) <= window["a"] else 1.0


def inexact_hits(conv: Conversion, slices: list[dict] | None) -> list[tuple[str, float]]:
    """(material, α in deg) of the cSlope slices (``criticalSlices``, α in rad) whose base is not exact in the representation
    of ``conv`` (E18p §1): the modulator, interpolated at α as cSlope does, is not the contract's value. Compared without
    tolerance, so the open ramps and the edges of the windows are covered in both representations.
    """
    hits: list[tuple[str, float]] = []
    for s in slices or []:
        name = (s.get("baseMaterial") or {}).get("name")
        window = conv.joint_windows.get(name) if name is not None else None
        if window is None:
            continue
        alpha = math.degrees(float(s["alpha"]))
        if modulator_value(window["points"], alpha) != contract_value(window, alpha):
            hits.append((name, alpha))
    return hits


def v03_features(model: dict) -> list[str]:
    """Names of the fields of the model that need version "0.3" (contract F3.1), in order of appearance."""
    analysis = model.get("analysis") or {}
    found = []
    for m in model.get("materials", []):
        if m.get("model") == "undrained":
            found.append("model: \"undrained\"")
            break
    if (analysis.get("surface") or {}).get("type") == "polyline":
        found.append("surface.type: \"polyline\"")
    found += [f"methods: {x}" for x in analysis.get("methods", []) if x in F3_METHODS]
    if "interslice" in analysis:
        found.append("analysis.interslice")
    return found


def interslice_options(model: dict, check: dict, notes: list[str]) -> dict[str, Any]:
    """Options of a ``morgenstern_price`` check: ``intersliceFunction`` and, for data points, the points.

    The function is ``check.options.interslice`` if the check carries one, else ``analysis.interslice``, else
    ``half_sine`` (contract F3.4).
    """
    spec = (check.get("options") or {}).get("interslice") or (model.get("analysis") or {}).get("interslice")
    fn = (spec or {}).get("function", "half_sine")
    if fn not in INTERSLICE_MAP:
        raise UnsupportedModel(f"interslice.function {fn!r} desconocida")
    out: dict[str, Any] = {"intersliceFunction": INTERSLICE_MAP[fn]}
    if fn == "data_points":
        pts = (spec or {}).get("points")
        if not pts or len(pts) < 2:
            raise UnsupportedModel("interslice data_points necesita al menos 2 puntos")
        out["intersliceDataPoints"] = [[_finite(x, "interslice.points"), _finite(f, "interslice.points")] for x, f in pts]
    elif spec and "points" in spec:
        raise UnsupportedModel("interslice.points solo se admite con data_points")
    notes.append(f"Morgenstern-Price con la función interslice {INTERSLICE_MAP[fn]} (kebab-case de cSlope).")
    return out


def first_v06_field(model: dict) -> str | None:
    """First field of ``model`` that needs version ``"0.6"`` (contract F6.1; ``loads.rs::first_v06_field``)."""
    for i, m in enumerate(model.get("materials") or []):
        if not isinstance(m, dict):
            continue
        if m.get("model") == "hoek_brown":
            return f'materials[{i}].model = "hoek_brown"'
        if m.get("model") == "shansep":
            return f'materials[{i}].model = "shansep"'
        for name in ("ucs", "gsi", "mi", "disturbance", "shansep"):
            if m.get(name) is not None:
                return f"materials[{i}].{name}"
    search = (model.get("analysis") or {}).get("search")
    if isinstance(search, dict) and search.get("non_circular") is not None:
        return "analysis.search.non_circular"
    return None


def _has_new_v06_material(model: dict) -> bool:
    return any(isinstance(m, dict) and m.get("model") in ("hoek_brown", "shansep", "barton_bandis", "shear_normal")
               for m in (model.get("materials") or []))


def validate_v06_interactions(model: dict) -> None:
    """Contract F6.5 rejections, with the text of E18b: ``tension_crack.depth == "auto"`` and ``lateral_pressure`` with
    ``hoek_brown``, ``shansep``, ``barton_bandis`` or ``shear_normal`` (the ``model`` of the material; the joints do not
    count)."""
    if not _has_new_v06_material(model):
        return
    crack = (model.get("analysis") or {}).get("tension_crack")
    if isinstance(crack, dict) and crack.get("depth") == "auto":
        raise UnsupportedModel(
            'analysis.tension_crack.depth "auto" no se admite con materiales hoek_brown, shansep, barton_bandis o '
            "shear_normal; use una profundidad fija"
        )
    for r in model.get("reinforcements") or []:
        if isinstance(r, dict) and r.get("type") == "pile" and r.get("lateral_pressure") is not None:
            raise UnsupportedModel(
                "lateral_pressure (Ito-Matsui) no se admite con materiales hoek_brown, shansep, barton_bandis o "
                "shear_normal"
            )


def non_circular_options(model: dict, method: str, kind: str, notes: list[str]) -> dict[str, Any]:
    """``analysis.search.non_circular`` (v0.6, F6.4) -> ``options.nonCircularOptimization`` on search checks.

    cSlope 0.1.0 fixes ``SEEDS = 3`` and ``MAX_VERTICES = 33`` internally and exposes no option for them, so they stay
    at cSlope's built-in defaults and a note records the requested values.
    """
    analysis = model.get("analysis") or {}
    search = analysis.get("search")
    if not isinstance(search, dict) or search.get("non_circular") is None:
        return {}
    nc = search["non_circular"]
    if not isinstance(nc, dict):
        raise UnsupportedModel("analysis.search.non_circular debe ser un objeto")
    _unknown(nc, _NON_CIRCULAR_KEYS, "analysis.search.non_circular")
    if nc.get("global") is not None and not version_at_least(model.get("version"), F7_VERSION):
        raise UnsupportedModel(f'analysis.search.non_circular.global requiere version "{F7_VERSION}"')
    raw_seeds = nc.get("seeds")
    if raw_seeds is None:
        seeds = 3
    else:
        if isinstance(raw_seeds, bool) or not isinstance(raw_seeds, int) or not 1 <= raw_seeds <= 10:
            raise UnsupportedModel(f"analysis.search.non_circular.seeds debe estar en [1, 10], no {raw_seeds!r}")
        seeds = raw_seeds
    raw_mv = nc.get("max_vertices")
    if raw_mv is None:
        max_vertices = 33
    else:
        if isinstance(raw_mv, bool) or not isinstance(raw_mv, int) or raw_mv not in (9, 17, 33):
            raise UnsupportedModel(
                f"analysis.search.non_circular.max_vertices debe ser 9, 17 o 33, no {raw_mv!r}"
            )
        max_vertices = raw_mv
    if method == "bishop" or "bishop" in (analysis.get("methods") or []):
        raise UnsupportedModel(
            "el método bishop no se admite con analysis.search.non_circular (la superficie crítica es una polilínea)"
        )
    if kind != "search":
        return {}
    notes.append(
        f"búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds={seeds}, "
        f"max_vertices={max_vertices}, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos "
        "por defecto (3 semillas, hasta 33 vértices)."
    )
    if nc.get("global") is not None:
        notes.append(
            "búsqueda global (F7.1): analysis.search.non_circular.global no tiene equivalente en cSlope 0.1.0; se omite y "
            "cSlope corre su propia optimización no circular."
        )
    return {"nonCircularOptimization": True}


def tension_crack_options(model: dict) -> dict[str, Any]:
    """``analysis.tension_crack`` (v0.5, F5.2) -> the cSlope options of the crack; ``{}`` without crack.

    ``depth`` is a finite number > 0 (``tensionCrackDepth``) or ``"auto"`` (``tensionCrackAuto``); ``water_fill`` is
    required, in [0, 1] (``tensionCrackWater``, the same fraction). The checks repeat what the engine rejects.
    """
    crack = (model.get("analysis") or {}).get("tension_crack")
    if crack is None:
        return {}
    if not version_at_least(model.get("version"), F5_VERSION):
        raise UnsupportedModel(f'tension_crack requiere version "{F5_VERSION}"')
    if not isinstance(crack, dict):
        raise UnsupportedModel("analysis.tension_crack debe ser un objeto")
    unknown = sorted(set(crack) - {"depth", "water_fill"})
    if unknown:
        raise UnsupportedModel(f"analysis.tension_crack con campo desconocido: {unknown[0]}")
    for key in ("depth", "water_fill"):
        if key not in crack:
            raise UnsupportedModel(f"analysis.tension_crack.{key} es obligatorio")
    depth, fill = crack["depth"], crack["water_fill"]
    out: dict[str, Any] = {}
    if depth == "auto":
        out["tensionCrackAuto"] = True
    else:
        d = _finite(depth, "analysis.tension_crack.depth")
        if d <= 0:
            raise UnsupportedModel("analysis.tension_crack.depth debe ser > 0 o \"auto\"")
        out["tensionCrackDepth"] = d
    f = _finite(fill, "analysis.tension_crack.water_fill")
    if not 0.0 <= f <= 1.0:
        raise UnsupportedModel("analysis.tension_crack.water_fill debe estar en [0, 1]")
    out["tensionCrackWater"] = f
    return out


# ------------------------------------------------------------- v0.10: lines per material, Hu, B̄ (AG-V1a, F10.11 leg 2)

# The fields of v0.10 that cSlope 0.1.0 cannot express, with the reason (the order of `first_v10_field`).
V10_GRID_REASON = (
    "cSlope 0.1.0 no tiene grillas de presión de poros: se compara con el prototipo de docs/ag/prototipos/X56 y con lo "
    "publicado (Slide2), no con el oráculo cSlope"
)
V10_PROBABILISTIC_REASON = (
    "cSlope 0.1.0 no tiene análisis probabilístico: la presión de poros por material no se compara con el oráculo en ese "
    "análisis"
)


def first_v10_unsupported(model: dict) -> str | None:
    """First field of ``model`` that has no conversion to cSlope 0.1.0, in the order of `first_v10_field`.

    No conversion: ``water.pore_grids`` (when it holds a grid), ``materials[i].pore_grid``, ``materials[i].drawdown``,
    ``analysis.rapid_drawdown`` and ``analysis.probabilistic.variables[i].target.piezometric``. The lines per material,
    Hu, B̄ and ``excess_pore_pressure`` are converted (`v10_conversion_plan`).
    """
    water = model.get("water") or {}
    if water.get("pore_grids"):
        return "water.pore_grids"
    for i, m in enumerate(model.get("materials") or []):
        if isinstance(m, dict):
            for name in ("pore_grid", "drawdown"):
                if m.get(name) is not None:
                    return f"materials[{i}].{name}"
    if (model.get("analysis") or {}).get("rapid_drawdown") is not None:
        return "analysis.rapid_drawdown"
    prob = (model.get("analysis") or {}).get("probabilistic") or {}
    for i, v in enumerate(prob.get("variables") or []):
        target = v.get("target") if isinstance(v, dict) else None
        if isinstance(target, dict) and target.get("piezometric") is not None:
            return f"analysis.probabilistic.variables[{i}].target.piezometric"
    return None


def _v10_unsupported_message(field: str) -> str:
    if _is_drawdown_field(field):
        # E20b §1 (decision of the coordinator): the wheel 0.1.0 computes the envelope of Kc = 1 without cos φ′, so it is
        # no oracle of the drawdown; the oracle is the WASM of the source 0f07e7a or xslope.
        return (
            f"{field} no tiene conversión a cSlope 0.1.0 (AG-2): la rueda 0.1.0 no sirve de oráculo de desembalse; "
            "usar el WASM de 0f07e7a o xslope"
        )
    reason = V10_PROBABILISTIC_REASON if field.startswith("analysis.probabilistic") else V10_GRID_REASON
    return f"{field} no tiene conversión a cSlope 0.1.0 (AG-1): {reason}"


def _v10_unit_interval(value, name: str, rule: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise UnsupportedModel(f"{name} debe ser un número en [0, 1] ({rule}), no {value!r}")
    v = float(value)
    if not 0.0 <= v <= 1.0:  # also false for nan
        raise UnsupportedModel(f"{name} = {value!r} fuera de [0, 1] ({rule})")
    return v


def _v10_lines(model: dict) -> list[dict]:
    """``water.piezometrics`` -> the entries of cSlope's ``waterTables`` (list order; each line with x strictly increasing)."""
    raw = (model.get("water") or {}).get("piezometrics")
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise UnsupportedModel("water.piezometrics debe ser una lista")
    out: list[dict] = []
    seen: set[str] = set()
    for i, p in enumerate(raw):
        if not isinstance(p, dict):
            raise UnsupportedModel(f"water.piezometrics[{i}] debe ser un objeto")
        pid = p.get("id")
        if not isinstance(pid, str) or not pid:
            raise UnsupportedModel(f"water.piezometrics[{i}].id debe ser un texto no vacío")
        if pid == "dry":
            raise UnsupportedModel(f"water.piezometrics[{i}].id: 'dry' es una palabra reservada (F10.2)")
        if pid == DRY_LINE_ID:
            raise UnsupportedModel(f"water.piezometrics[{i}].id: {pid!r} está reservado por el arnés (la línea seca de cSlope)")
        if pid in seen:
            raise UnsupportedModel(f"id de piezométrica repetido: {pid!r}")
        seen.add(pid)
        line = p.get("line")
        if not isinstance(line, list) or len(line) < 2:
            raise UnsupportedModel(f"water.piezometrics[{i}].line necesita al menos 2 puntos")
        pts = []
        for k, q in enumerate(line):
            if not isinstance(q, (list, tuple)) or len(q) != 2:
                raise UnsupportedModel(f"water.piezometrics[{i}].line[{k}] debe ser [x, y]")
            pts.append([_finite(q[0], f"water.piezometrics[{i}].line[{k}][0]"),
                        _finite(q[1], f"water.piezometrics[{i}].line[{k}][1]")])
        # F10.2.2, the rule and the text of the engine (`pore.rs`): x strictly increasing as written, the line is not sorted
        if any(b[0] <= a[0] for a, b in zip(pts, pts[1:])):
            raise UnsupportedModel(f"la piezométrica '{pid}' debe tener x estrictamente creciente")
        # `followBoundary: False` as the line of the model: a custom line, not clipped to the ground (X56 `to_cslope_v10`)
        out.append({"id": pid, "coordinates": pts, "followBoundary": False})
    return out


def v10_conversion_plan(model: dict) -> dict:
    """Validate and plan the conversion of the v0.10 fields that cSlope 0.1.0 can express (AG-1, F10.2, F10.3, F10.5).

    Returns ``{"lines": [waterTables entries], "water_table_id": {material id: line id or "dry"}, "bbar": {material id:
    B̄ > 0}, "bbar_fill": [ids], "options": {...}, "notes": [...]}``. Refuses with ``UnsupportedModel`` what has no
    conversion: a constant Hu, a mixture of Hu ``"auto"`` with other values in the materials with a line (cSlope has one
    ``porePressureHead`` for the whole model), and what the engine rejects (it is validated here so that the message
    comes before a conversion error).
    """
    plan: dict[str, Any] = {"lines": _v10_lines(model), "water_table_id": {}, "bbar": {}, "bbar_fill": [],
                            "options": {}, "notes": []}
    line_ids = {t["id"] for t in plan["lines"]}
    has_default = bool((model.get("water") or {}).get("piezometric_line"))
    auto: list[str] = []
    not_auto: list[str] = []
    for m in model.get("materials") or []:
        if not isinstance(m, dict):
            continue
        mid = m.get("id", "")
        undrained = m.get("model") == "undrained"
        pid = m.get("piezometric")
        if pid is not None:
            if not isinstance(pid, str) or not pid:
                raise UnsupportedModel(f"material {mid}.piezometric debe ser un id de water.piezometrics o \"dry\"")
            if m.get("ru") is not None:
                raise UnsupportedModel(
                    f"material {mid}: una sola fuente de presión por material (F10.2): piezometric {pid!r} con ru"
                )
            if pid != "dry" and pid not in line_ids:
                raise UnsupportedModel(f"material {mid}: piezometric {pid!r} no está en water.piezometrics")
            plan["water_table_id"][mid] = pid
        hu = m.get("hu")
        if hu is not None:
            if m.get("ru") is not None:
                raise UnsupportedModel(f"material {mid}.hu: no se combina con ru (F10.3; regla del motor)")
            if pid == "dry":
                raise UnsupportedModel(f"material {mid}.hu: no se combina con piezometric \"dry\" (F10.3; regla del motor)")
            if undrained:
                raise UnsupportedModel(f"material {mid}.hu: un material undrained no admite Hu (F10.3; regla del motor)")
            if not (pid is not None or has_default):
                raise UnsupportedModel(
                    f"material {mid}.hu: el material no tiene línea (sin línea por defecto ni propia), F10.3"
                )
            if hu != "auto":
                if isinstance(hu, bool) or not isinstance(hu, (int, float)):
                    raise UnsupportedModel(f'material {mid}.hu = {hu!r}: debe ser un número en [0, 1] o "auto" (F10.3)')
                value = _v10_unit_interval(hu, f"material {mid}.hu", "F10.3")
                if value != 1.0:
                    raise UnsupportedModel(
                        f'material {mid}.hu = {hu!r}: cSlope 0.1.0 no tiene Hu constante (solo hu = 1 o "auto"); '
                        "esa fila se compara con el prototipo de X56 y lo publicado, no con el oráculo cSlope"
                    )
        # the materials whose pressure comes from a line and whose strength depends on it
        from_line = m.get("ru") is None and pid != "dry" and (pid is not None or has_default) and not undrained
        if from_line:
            (auto if hu == "auto" else not_auto).append(mid)
        bbar = m.get("bbar")
        if bbar is not None:
            if undrained:
                raise UnsupportedModel(f"material {mid}.bbar: un material undrained no admite B̄ (F10.5; solo del motor)")
            value = _v10_unit_interval(bbar, f"material {mid}.bbar", "F10.5")
            if value > 0.0:
                plan["bbar"][mid] = value
        fill = m.get("bbar_fill")
        if fill is not None:
            if not isinstance(fill, bool):
                raise UnsupportedModel(f"material {mid}.bbar_fill debe ser un booleano, no {fill!r}")
            if fill:
                plan["bbar_fill"].append(mid)
    if auto:
        if not_auto:
            raise UnsupportedModel(
                f'mezcla de Hu en los materiales con línea: "auto" en {", ".join(auto)} y no en {", ".join(not_auto)}; '
                'cSlope 0.1.0 tiene un solo porePressureHead para todo el modelo ("auto" en todos o en ninguno)'
            )
        plan["options"]["porePressureHead"] = "phreatic-correction"
        plan["notes"].append(
            'hu "auto" en todos los materiales con línea -> options.porePressureHead = "phreatic-correction" '
            "(cos²α de la secante de la línea entre los bordes de la dovela, F10.3)."
        )
    if plan["bbar"] or plan["bbar_fill"]:
        plan["notes"].append(
            "B̄ (F10.5): bbar -> model.bBar, bbar_fill -> model.bBarLoad, excess_pore_pressure -> excessPorePressure con "
            "ratio = bbar del material de la base. cSlope aplica la regla «sin exceso donde la u inicial es <= 0» solo a "
            "las cargas, no al peso del relleno (bbar_regla_zona_u_inicial): el oráculo difiere del motor en ese caso."
        )
    for m in model.get("materials") or []:
        if isinstance(m, dict) and m.get("ru") is not None and (m.get("id") in plan["bbar"] or m.get("id") in plan["bbar_fill"]):
            plan["notes"].append(
                f"material {m['id']}: ru con B̄ (A2, bbar_ru_y_bbar_mismo_material): cSlope toma como u inicial de la regla "
                "solo la línea; con ru no hay exceso de carga en ese material y el oráculo difiere del motor."
            )
            break
    return plan


def _apply_v10_materials(plan: dict, defs: list[dict], notes: list[str]) -> bool:
    """Write ``waterTableId``, ``bBar`` and ``bBarLoad`` into the material definitions. True if a material is ``dry``."""
    dry = False
    for d in defs:
        name = d["name"]
        pid = plan["water_table_id"].get(name)
        if pid is not None:
            if pid == "dry":
                d["waterTableId"] = DRY_LINE_ID
                dry = True
            else:
                d["waterTableId"] = pid
        if name in plan["bbar"]:
            d["model"]["bBar"] = plan["bbar"][name]
        if name in plan["bbar_fill"]:
            d["model"]["bBarLoad"] = True
    notes.extend(plan["notes"])
    return dry


def _v10_load_excess(model: dict, load: dict, i: int) -> list[dict]:
    """``excess_pore_pressure: true`` of a ``udl`` -> ``excessPorePressure``: one entry per material with B̄ > 0, ratio = B̄."""
    flag = load.get("excess_pore_pressure")
    if flag is None or flag is False:
        return []
    if flag is not True:
        raise UnsupportedModel(f"loads[{i}].excess_pore_pressure debe ser un booleano, no {flag!r}")
    out = []
    for m in model.get("materials") or []:
        bbar = m.get("bbar") if isinstance(m, dict) else None
        if isinstance(bbar, (int, float)) and not isinstance(bbar, bool) and bbar > 0.0:
            out.append({"material": m["id"], "ratio": float(bbar)})
    return out


def ogs_to_cslope(model: dict, check: dict, joint_side: str = "+") -> Conversion:
    """Build the cSlope analysis document for one check of a verification case.

    ``check`` has ``method`` ('bishop' | 'spencer'), ``kind`` ('fixed' | 'search')
    and optional ``options.slices``. The analysis block of ``model`` supplies the
    surface, the search and the solver settings. ``joint_side`` is the representation of the step joints (E18o §1):
    "+" (R+, the default) or "-" (R−).
    """
    if joint_side not in JOINT_SIDES:
        raise ValueError(f"joint_side must be one of {JOINT_SIDES}, not {joint_side!r}")
    method = check.get("method")
    kind = check.get("kind")
    if method not in METHOD_MAP:
        raise UnsupportedModel(f"unsupported method {method!r}")
    if "version" in model and model["version"] not in ALL_VERSIONS:
        quoted = [f'"{v}"' for v in ALL_VERSIONS]
        raise UnsupportedModel(
            f'version debe ser {", ".join(quoted[:-1])} o {quoted[-1]}, no {model["version"]!r}'
        )
    analysis = model.get("analysis") or {}
    notes: list[str] = []

    has_seismic = analysis.get("seismic") is not None
    if (model.get("loads") or has_seismic) and not version_at_least(model.get("version"), SEISMIC_LOADS_VERSION):
        raise UnsupportedModel(
            f"los campos 'loads' y 'analysis.seismic' requieren version \"{SEISMIC_LOADS_VERSION}\""
        )
    features = v03_features(model)
    if features and not version_at_least(model.get("version"), F3_VERSION):
        raise UnsupportedModel(f"{features[0]} requiere version \"{F3_VERSION}\"")
    raw_reinf = model.get("reinforcements")
    if isinstance(raw_reinf, list) and raw_reinf and not version_at_least(model.get("version"), F4_VERSION):
        raise UnsupportedModel(f'reinforcements requiere version "{F4_VERSION}"')
    if isinstance(raw_reinf, list) and any(
        isinstance(r, dict) and r.get("type") == "pile"
        and (r.get("lateral_pressure") is not None or r.get("capacity") is not None)
        for r in raw_reinf
    ) and not version_at_least(model.get("version"), F5_VERSION):
        raise UnsupportedModel(f'lateral_pressure requiere version "{F5_VERSION}"')
    crack_options = tension_crack_options(model)
    v06_field = first_v06_field(model)
    if v06_field is not None and not version_at_least(model.get("version"), F6_VERSION):
        raise UnsupportedModel(f'{v06_field} requiere version "{F6_VERSION}"')
    validate_v06_interactions(model)
    v08_field = first_v08_field(model)
    if v08_field is not None and not version_at_least(model.get("version"), F8_VERSION):
        raise UnsupportedModel(f'{v08_field} requiere version "{F8_VERSION}"')
    v10_field = first_v10_field(model)
    if v10_field is not None and not version_at_least(model.get("version"), F10_VERSION):
        raise UnsupportedModel(f'{v10_field} requiere version "{F10_VERSION}"')
    # AG-V1a: lines per material, Hu `auto` and B̄ are converted; grids and the drawdown are refused with their reason
    unsupported = first_v10_unsupported(model)
    if unsupported is not None:
        raise UnsupportedModel(_v10_unsupported_message(unsupported))
    v10_plan = v10_conversion_plan(model)
    strength_state = analysis.get("strength_state")
    if strength_state not in (None, "peak"):
        raise UnsupportedModel(
            f'analysis.strength_state "{strength_state}" no tiene conversión a cSlope 0.1.0 (F8.13: cSlope no tiene '
            "estado residual); el caso residual se compara contra el Mohr-Coulomb de los valores residuales"
        )
    nc_options = non_circular_options(model, method, kind, notes)
    if method == "bishop" and (analysis.get("surface") or {}).get("type") == "polyline" and kind == "fixed":
        raise UnsupportedModel(
            "el método 'bishop' solo admite superficies circulares; use spencer, morgenstern_price o janbu (F3.6)"
        )

    polys = regions_of(model)
    outline = outline_of(polys)
    minx, miny, maxx, maxy = outline.bounds
    orientation = resolve_direction(model, outline, kind)

    water = model.get("water") or {}
    piezo = water.get("piezometric_line") or None
    gamma_w = float(water.get("unit_weight", default_water_unit_weight(model)))
    # the crack weighs gamma_w too when it holds water (F5.2): cSlope only knows 9.807
    uses_water = bool(piezo) or float(crack_options.get("tensionCrackWater", 0.0)) > 0.0 or bool(v10_plan["lines"])
    if uses_water and abs(gamma_w - CSLOPE_WATER_UNIT_WEIGHT) > WATER_UNIT_WEIGHT_TOL:
        # cSlope 0.1.0 takes no water weight from the model: it always computes the pore pressure
        # of the piezometric line with 9.807. A different declared value would be silently wrong.
        raise UnsupportedModel(
            f"water.unit_weight={gamma_w} ({unit_label(model)}) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 "
            f"ignora waterUnitWeight y usa {CSLOPE_WATER_UNIT_WEIGHT}; el resultado no sería fiel"
        )
    materials, needs_dry_line = _material_definitions(model, notes, bool(piezo), orientation, joint_side)
    ru_dry_line = needs_dry_line
    needs_dry_line = _apply_v10_materials(v10_plan, materials, notes) or ru_dry_line
    if uses_water and abs(gamma_w - CSLOPE_WATER_UNIT_WEIGHT) > 1e-12:
        notes.append(
            f"gamma_w={gamma_w} {unit_label(model)} en OpenGeoSlide; cSlope 0.1.0 usa "
            f"{CSLOPE_WATER_UNIT_WEIGHT} (waterUnitWeight se ignora)."
        )

    # Region assignments: one representative point per region.
    material_names = {m["id"] for m in model.get("materials", [])}
    assignments = []
    for mat_id, poly in polys:
        if mat_id not in material_names:
            raise UnsupportedModel(f"region refers to unknown material {mat_id!r}")
        pt = poly.representative_point()
        assignments.append({"point": [float(pt.x), float(pt.y)], "materialName": mat_id})

    definition: dict[str, Any] = {
        "coordinates": [[float(x), float(y)] for x, y in list(outline.exterior.coords)[:-1]],
        "materials": materials,
        "regionAssignments": assignments,
        "orientation": orientation,
    }
    boundaries = interior_boundaries(polys)
    if boundaries:
        definition["materialBoundaries"] = [{"coordinates": c} for c in boundaries]
    if piezo:
        definition["waterTable"] = water_table_from_piezo(piezo)
        if ru_dry_line and water_above_ground(outline, piezo):
            notes.append(
                "agua embalsada con un material con ru: ogs suma ru·V/b a la presión de poros (E15c-ru, regla de "
                "Slide2) y cSlope no; el resultado no es comparable."
            )
    tables = [dict(t) for t in v10_plan["lines"]]
    if needs_dry_line:
        tables.append({
            "id": DRY_LINE_ID,
            "coordinates": [[minx, miny - DRY_LINE_DEPTH], [maxx, miny - DRY_LINE_DEPTH]],
            "freeWater": False,
        })
    if tables:
        definition["waterTables"] = tables
    if v10_plan["lines"] and piezo and water_above_ground(outline, piezo):
        notes.append(
            "agua libre con líneas por material (pz_agua_libre_A3): ogs solo da agua embalsada a la línea por defecto "
            "(A3); cSlope la saca de la línea del material de la superficie en cada x, y difiere si esa línea no cubre "
            "el terreno donde la por defecto sí (+2.0 % medido en pz_agua_libre_A3)."
        )

    slices = int(check.get("options", {}).get("slices", analysis.get("slices", 50)))
    if not CSLOPE_MIN_SLICES <= slices <= CSLOPE_MAX_SLICES:
        raise UnsupportedModel(f"slices={slices} outside cSlope range {CSLOPE_MIN_SLICES}..{CSLOPE_MAX_SLICES}")
    # E18l §4a, E18o §1: the ramps of the step joints in this representation. Nothing is refused here: the bases of
    # cSlope's own slices decide after the calculation (inexact_hits, E18p §1)
    joint_windows = {m["id"]: {**joint_contract(m, orientation),
                               "points": _joint_modifier(m, orientation, [], joint_side)}
                     for m in model.get("materials", []) if m.get("joints") is not None}
    joint_ramps = {mid: modifier_ramps(w["points"]) for mid, w in joint_windows.items()}

    options: dict[str, Any] = {
        "method": METHOD_MAP.get(method, "Morgenstern-Price"),
        "slices": slices,
        "tolerance": float(analysis.get("tolerance", 1e-5)),
        "maxIterations": int(analysis.get("max_iterations", 500)),
        "searchMethod": "circular",
        "compositeSurfaces": False,
        "compositeBase": False,
        "nonCircularOptimization": False,
        "bothDirections": False,
    }
    if method == "spencer":
        # Morgenstern-Price with a constant interslice function f(x) = 1 is Spencer.
        options["intersliceFunction"] = "constant"
    elif method == "morgenstern_price":
        options.update(interslice_options(model, check, notes))
    elif method in ("janbu_simplified", "janbu_corrected"):
        options["janbuCorrection"] = method == "janbu_corrected"
    if float(analysis.get("min_m_alpha", 0.2)) != 0.2:
        notes.append("min_m_alpha has no cSlope equivalent; cSlope applies its own validity rule.")
    options.update(v10_plan["options"])
    options.update(seismic_options(model, notes))
    options.update(crack_options)
    options.update(nc_options)
    definition.update(loads_to_cslope(model, notes))
    definition.update(reinforcements_to_cslope(model, notes))

    if kind == "fixed":
        surface = analysis.get("surface")
        if not surface:
            raise UnsupportedModel("kind 'fixed' but analysis.surface is missing")
        if surface.get("type") == "polyline":
            definition["customSurfaces"] = [polyline_surface(surface)]
        else:
            definition["customSearchPlanes"] = [plane_from_circle(surface)]
        definition["customPlanesOnly"] = True
    elif kind == "search":
        search = analysis.get("search")
        if not search or search.get("type") != "circular_entry_exit":
            raise UnsupportedModel("kind 'search' needs analysis.search of type circular_entry_exit")
        entry = search.get("entry") or [minx, maxx]
        exit_ = search.get("exit") or [minx, maxx]
        definition["analysisLimits"] = {
            "entryLeftX": float(entry[0]), "entryRightX": float(entry[1]),
            "exitLeftX": float(exit_[0]), "exitRightX": float(exit_[1]),
        }
        budget = int(search.get("n_entry", 20)) * int(search.get("n_exit", 20)) * int(search.get("n_radius", 20))
        options["iterations"] = min(CSLOPE_MAX_ITERATIONS, max(CSLOPE_MIN_ITERATIONS, budget))
        options["refinedIterations"] = 1500 if search.get("refine", True) else 0
        min_width = search.get("min_width")
        if min_width is None:
            min_width = 0.01 * (maxx - minx)
        options["minFailureDist"] = float(min_width)
        notes.append(
            "search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size "
            f"({options['iterations']}); minFailureDist = min_width (cSlope measures entry-exit distance)."
        )
    else:
        raise UnsupportedModel(f"unknown check kind {kind!r}")

    document = {"format": "cslope-analysis", "formatVersion": 1, "definition": definition, "options": options}
    return Conversion(document=document, notes=notes, orientation=orientation, joint_ramps=joint_ramps,
                      joint_side=joint_side, joint_windows=joint_windows)
