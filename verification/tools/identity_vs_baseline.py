"""Byte-for-byte identity of the engine against a baseline binary (gate of every wave of the reinforcements block,
F4.1 and F4.14: a model without `reinforcements` gives the same output as v0.2.0; and of the crack and ponded water
block, F5.1 and F5.5-1: a model without `tension_crack` and without water over the ground gives the same output as
v0.3.0, except for the engine version number).

**M1 (F8.1, gate G1): the baseline is v0.6.0** (`ogs 0.6.0`, it reads the format up to 0.7):

    env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project python \\
        verification/tools/identity_vs_baseline.py --normalize-version --include-reinforced --include-v05 --with-v06 \\
        --include-v06 --base $TMPDIR/m1-base/ogs --new $CARGO_TARGET_DIR/release/ogs --out $TMPDIR/m1-0e-identity

- A model without v0.8 fields gives the same output as v0.6.0, and also with its `"version"` changed to `"0.8"`: the
  variants `own@0.8`, `search@0.8` and `fixed@0.8`, **always on**, run by the new binary only and compared with the
  baseline output of `own`, `search` and `fixed` (the baseline rejects "0.8", so it runs the original version).
- The models with fields of version 0.8 (`barton_bandis` or `shear_normal` materials, `phi_r`, `jrc`, `jcs`,
  `strength_curve`, `anisotropy`, `joints` or `residual` in a material, `analysis.strength_state`, or `version: "0.8"`)
  are **always skipped and counted apart**: the baseline cannot read them. Their capability is the oracle's (G4).
**AG (F10.1, gate of AG-0): the baseline is the candidate binary that reads up to 0.9** (`_coord-bin/cand-30805243/ogs`):

    env -u PYTHONPATH -u PYTHONHOME python3 verification/tools/identity_vs_baseline.py --normalize-version \\
        --include-reinforced --include-v05 --with-v06 --include-v06 --include-v08 --include-v09 --with-v10 \\
        --base $COORD/_coord-bin/cand-30805243/ogs --new $CARGO_TARGET_DIR/release/ogs --out $TMPDIR/ag-0-identity

- `--include-v09` also runs the models with `analysis.probabilistic` or `materials[i].role` (the baseline reads 0.9); their
  variants `@0.4`, `@0.6` and `@0.8` are not run (the fields cannot be written as an older version).
- `--with-v10` adds the variants `own@0.10`, `search@0.10` and `fixed@0.10`: the same document with `"version": "0.10"`,
  run by the new binary only and compared with the baseline output of `own`, `search` and `fixed` (the baseline rejects
  "0.10"). The models that carry a field of AG-1 (`water.piezometrics`, `water.pore_grids`, `materials[i].piezometric`,
  `pore_grid`, `hu`, `bbar`, `bbar_fill`, `loads[i].excess_pore_pressure`, `target.piezometric`; a `null` counts as absent)
  are **always skipped and counted apart, by class of field**: the baseline cannot read them (there are none yet in `cases`,
  `pending`, the battery or `examples`).

**M2 (F9.1, E19a, gate of M2-0E): the baseline is v0.7.0** (`ogs 0.7.0`, it reads the format up to 0.8):

    env -u PYTHONPATH -u PYTHONHOME python3 verification/tools/identity_vs_baseline.py --normalize-version \\
        --include-reinforced --include-v05 --with-v06 --include-v06 [--include-v08] \\
        --base $COORD/_coord-bin/v0.7.0/ogs --new $CARGO_TARGET_DIR/release/ogs --out $TMPDIR/m2-0e-identity

- A model without `analysis.probabilistic` gives the same output as v0.7.0 also with its `"version"` changed to `"0.9"`:
  the variants `own@0.9`, `search@0.9` and `fixed@0.9`, **always on**, run by the new binary only and compared with the
  baseline output of `own`, `search` and `fixed` (the baseline rejects "0.9", so it runs the original version). The
  models that carry the block (`analysis.probabilistic`, or version `0.9`) are skipped and counted apart, as every new
  version does: the baseline cannot read them (there are none yet in `cases`, `pending` or the battery).
- `--include-v08` also runs the models with fields of version 0.8, which the v0.7.0 baseline reads (before, with the
  v0.6.0 baseline, they were always skipped); their variants `@0.4` and `@0.6` are not run.
- With a v0.6.0 baseline (D-X41-6) two skips of the older baselines go, and the coverage rises without losing a model:
  a version 0.7 model is compared as it is, with its global search (before, without `global` and as version 0.6,
  because v0.5.1 did not read 0.7; its variant `@0.6` is not run now), and the models with water over the ground
  **count** as any other (the ponded water of F5.1 is in v0.6.0 too; before they were an exception reported by
  name). Their list is still printed. The options `--include-reinforced`, `--include-v05` and `--include-v06` stay for
  the older baselines; the gate of M1 passes all of them, so nothing else is skipped.

    env -u PYTHONPATH -u PYTHONHOME python3 verification/tools/identity_vs_baseline.py \\
        --base $TMPDIR/f3r0-base-target/release/ogs --new target/release/ogs [--out DIR]
    env -u PYTHONPATH -u PYTHONHOME python3 verification/tools/identity_vs_baseline.py --normalize-version \\
        --base $TMPDIR/f3g-base-target/release/ogs --new target/release/ogs

- `--normalize-version` replaces the engine version in stdout and stderr (`ogs-core 0.3.0` → `ogs-core <VERSION>`)
  before comparing, so that a baseline and a new binary of different versions can be compared.
- `--include-reinforced` also runs the models with `reinforcements` (a baseline of v0.3.0 or later reads them; the
  default skips them, as the baseline of v0.2.0 cannot).
- **Ponded water (F5.1, exception documented).** The models whose piezometric line passes over the ground at some point
  (`water_above_ground` today) change by design: the ponded water now has weight and thrust (a correction of the same
  kind as V065 in E14o-11). They are **separated and reported by name**, with the variants that differ, and they are not
  counted as a failure and not hidden: the gate reads «0 differences» for everything else. The list of models with
  water over the ground and no reinforcements is printed apart because the contract expects it to be empty for them.

Build the baseline from a detached worktree of the release commit (`git worktree add --detach $TMPDIR/base bf1655c`,
`CARGO_TARGET_DIR=$TMPDIR/base-target cargo build --release -p ogs-cli`), and rebuild `--new` first
(`cargo test` does NOT rebuild `target/release/ogs`).

The models are the cases of `verification/cases`, the models of `verification/pending`, the battery
`verification/differential/cases*` and `examples/`. Each one runs in the variants

- `own`: the file as it is (its methods, its surface or search);
- `search`: the five methods and a circular search (its own, or a 10x10x10 grid), version "0.3" at least;
- `fixed`: the five methods on a fixed circle (its own, or the critical circle that the baseline found in `search`);
- `search@0.4` and `fixed@0.4`: the same documents with `version: "0.4"`, run by the **new** binary only and compared
  with the baseline output of `search` and `fixed` (the engine of v0.2.0 does not know `"0.4"`).

The output compared is stdout, stderr and the exit status of `ogs analyze`, so an error (a polyline with Bishop, an
undrained material that does not converge) must also be the same. Exit status 1 when any variant differs.

- **Declared exceptions (E15j-8, `identity_exceptions.json`).** A difference that is *only* in the JSON fields that a
  declared exception allows for that model and variant (today V019 `[search]` and `[search@0.4]`: the counters
  `search.evaluated` and `search.valid`) is reported apart («EXCEPCIÓN V019 [search]: E15j-8») and is not counted.
  Anything else still counts: another field, another model, another variant, a different status or stderr, an output
  that is not JSON. The file is `--exceptions PATH` (default: next to this tool); each entry is
  `{modelo, variante, campos, motivo, enmienda}`, with `campos` a list of dotted JSON paths (`*` matches one segment,
  a list index is a segment: `results.*.search.evaluated`).

The models with `analysis.tension_crack` are **skipped and counted apart** too (F3G): the baseline of v0.3.0 rejects
version 0.5. Their capability is compared with the oracle (`verification/differential`, F5.5), not with the baseline.

The models with a pile `lateral_pressure` (Ito-Matsui, version 0.5: V013b-e and D40-D42, promoted in cc66c2e) are **skipped and
counted apart** as well: the baseline rejects version 0.5 and does not know the field. Their capability is the oracle's.

The models with fields of version 0.6 (`hoek_brown` or `shansep` materials, `search.non_circular`, or `version: "0.6"`)
are **always skipped and counted apart** (F3B): the v0.4.0 baseline reads up to version 0.5. Their capability is the
oracle's (`verification/differential`, `verification/pending/F3B`).

The models with a non-empty `reinforcements` list are **skipped and counted apart** (F3R-R2): the baseline cannot read
them (v0.2.0 rejects the field), so there is nothing to compare; the identity gate is the one of the models without
reinforcements.
"""

from __future__ import annotations

import argparse
import copy
import fnmatch
import glob
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
FIVE = ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"]
DEFAULT_SEARCH = {"type": "circular_entry_exit", "n_entry": 10, "n_exit": 10, "n_radius": 10}


def without_global(model: dict) -> dict:
    """A version 0.7 document as a baseline of v0.5.1 could read it: without `global` and as version 0.6.

    The baseline v0.5.1 did not know the version 0.7. Without `global` a 0.7 document gives the output of 0.6 (F7.0,
    gate A1). The baseline of M1 (v0.6.0) reads 0.7, so `_load` no longer applies it (D-X41-6): the identity compares
    the model as it is, with its global search.
    """
    if not isinstance(model, dict) or model.get("version") != "0.7":
        return model
    out = copy.deepcopy(model)
    out["version"] = "0.6"
    nc = ((out.get("analysis") or {}).get("search") or {}).get("non_circular")
    if isinstance(nc, dict):
        nc.pop("global", None)
    return out


def _load(path: str) -> dict:
    with open(path, encoding="utf-8") as fh:
        doc = json.load(fh)
    return doc["model"] if "model" in doc and "materials" not in doc else doc


def model_paths() -> dict[str, str]:
    patterns = [
        "verification/cases/V*.json",
        "verification/pending/**/*.json",
        "verification/differential/cases*/D*.ogs.json",
        "examples/*.ogs.json",
    ]
    out: dict[str, str] = {}
    for pattern in patterns:
        for path in sorted(glob.glob(os.path.join(ROOT, pattern), recursive=True)):
            try:
                model = _load(path)
            except (ValueError, OSError):
                continue
            if isinstance(model, dict) and model.get("format") == "opengeoslide":
                out[os.path.relpath(path, ROOT)] = path
    return out


def has_reinforcements(model: dict) -> bool:
    """`True` when the model has at least one reinforcement (the v0.2.0 baseline cannot read it)."""
    return bool(model.get("reinforcements"))


def split_models(paths: dict[str, str], include_reinforced: bool = False) -> tuple[dict[str, str], dict[str, str]]:
    """Splits `paths` into the models the baseline can run and the ones with reinforcements (skipped, unless the
    baseline reads them: `include_reinforced`)."""
    plain: dict[str, str] = {}
    skipped: dict[str, str] = {}
    for name, path in paths.items():
        (skipped if has_reinforcements(_load(path)) and not include_reinforced else plain)[name] = path
    return plain, skipped


def has_tension_crack(model: dict) -> bool:
    """`True` when the model has `analysis.tension_crack` (version 0.5: the baseline of v0.3.0 cannot read it)."""
    return (model.get("analysis") or {}).get("tension_crack") is not None


def split_cracked(models: dict[str, str]) -> tuple[dict[str, str], dict[str, str]]:
    """Splits `models` into the ones the v0.3.0 baseline can run and the ones with a tension crack (skipped and counted
    apart: the baseline rejects version 0.5, so there is nothing to compare)."""
    rest: dict[str, str] = {}
    cracked: dict[str, str] = {}
    for name, path in models.items():
        (cracked if has_tension_crack(_load(path)) else rest)[name] = path
    return rest, cracked


def has_lateral_pressure(model: dict) -> bool:
    """`True` when a pile of the model has `lateral_pressure` (Ito-Matsui, version 0.5: the baseline cannot read it)."""
    return any("lateral_pressure" in r for r in model.get("reinforcements") or [] if isinstance(r, dict))


def split_ito_matsui(models: dict[str, str]) -> tuple[dict[str, str], dict[str, str]]:
    """Splits `models` into the ones the baseline can run and the ones with an Ito-Matsui pile (skipped and counted
    apart, like the cracked ones: version 0.5 with a field of the new engine)."""
    rest: dict[str, str] = {}
    ito: dict[str, str] = {}
    for name, path in models.items():
        (ito if has_lateral_pressure(_load(path)) else rest)[name] = path
    return rest, ito


V06_MATERIAL_MODELS = ("hoek_brown", "shansep")


def has_v06_fields(model: dict) -> bool:
    """`True` when the model needs version 0.6 (F3B): it declares it, or it has a `hoek_brown` or `shansep` material or a
    `search.non_circular` (the v0.4.0 baseline reads up to version 0.5, so there is nothing to compare)."""
    analysis = model.get("analysis") or {}
    search = analysis.get("search") if isinstance(analysis, dict) else None
    return (
        model.get("version") == "0.6"
        or any(isinstance(m, dict) and m.get("model") in V06_MATERIAL_MODELS for m in model.get("materials") or [])
        or (isinstance(search, dict) and search.get("non_circular") is not None)
    )


def split_v06(models: dict[str, str]) -> tuple[dict[str, str], dict[str, str]]:
    """Splits `models` into the ones the baseline can read and the ones with fields of version 0.6 (skipped and counted
    apart, always: their capability is the oracle's, `verification/differential` and `pending/F3B`)."""
    rest: dict[str, str] = {}
    v06: dict[str, str] = {}
    for name, path in models.items():
        (v06 if has_v06_fields(_load(path)) else rest)[name] = path
    return rest, v06


def has_v07_fields(model: dict) -> bool:
    """`True` when the model has `analysis.search.non_circular.global` (version 0.7, F7.1): its variants `@0.6` would be
    rejected by the version gate, so they are not run."""
    analysis = model.get("analysis") or {}
    search = analysis.get("search") if isinstance(analysis, dict) else None
    nc = search.get("non_circular") if isinstance(search, dict) else None
    return isinstance(nc, dict) and nc.get("global") is not None


V08_MATERIAL_MODELS = ("barton_bandis", "shear_normal")
# The fields of a material that need version 0.8, in the order of F8.1 (`first_v08_field` of `loads.rs`).
V08_MATERIAL_FIELDS = ("phi_r", "jrc", "jcs", "strength_curve", "anisotropy", "joints", "residual")


def has_v08_fields(model: dict) -> bool:
    """`True` when the model needs version 0.8 (F8.1): it declares it, or a material is `barton_bandis` or
    `shear_normal` or has one of `V08_MATERIAL_FIELDS`, or it has `analysis.strength_state`. A `null` counts as absent.
    The v0.6.0 baseline reads up to version 0.7, so there is nothing to compare."""
    analysis = model.get("analysis") or {}
    materials = [m for m in model.get("materials") or [] if isinstance(m, dict)]
    return (
        model.get("version") == "0.8"
        or any(m.get("model") in V08_MATERIAL_MODELS for m in materials)
        or any(m.get(field) is not None for m in materials for field in V08_MATERIAL_FIELDS)
        or (isinstance(analysis, dict) and analysis.get("strength_state") is not None)
    )


def has_v09_fields(model: dict) -> bool:
    """`True` when the model needs version 0.9 (F9.1, MB-E35): it carries `analysis.probabilistic` or a
    `materials[i].role` (a `null` counts as absent). A model that only declares `"version": "0.9"` with none of them is a
    plain one (the variants `@0.9` are for them)."""
    materials = model.get("materials")
    return (model.get("analysis") or {}).get("probabilistic") is not None or (
        isinstance(materials, list) and any(isinstance(m, dict) and m.get("role") is not None for m in materials)
    )


def split_v09(models: dict[str, str]) -> tuple[dict[str, str], dict[str, str]]:
    """Splits `models` into the ones the v0.7.0 baseline can read and the ones with `analysis.probabilistic` (skipped and
    counted apart: the baseline rejects the field)."""
    rest: dict[str, str] = {}
    v09: dict[str, str] = {}
    for name, path in models.items():
        (v09 if has_v09_fields(_load(path)) else rest)[name] = path
    return rest, v09


V10_MATERIAL_FIELDS = ("piezometric", "pore_grid", "hu", "bbar", "bbar_fill", "drawdown")


def v10_field_class(model: dict) -> str | None:
    """The class of the first field of AG-1 (F10.1) or AG-2 (E20b §1) that the model carries, or `None`: `water.piezometrics`,
    `water.pore_grids`, `materials[].<field>` (`drawdown` last), `loads[].excess_pore_pressure`, `analysis.rapid_drawdown` or
    `target.piezometric`. A `null` counts as absent; a model that only declares `"version": "0.10"` is a plain one (the variants
    `@0.10` are for them)."""
    water = model.get("water") if isinstance(model.get("water"), dict) else {}
    for name in ("piezometrics", "pore_grids"):
        if water.get(name) is not None:
            return f"water.{name}"
    for m in model.get("materials") or []:
        if isinstance(m, dict):
            for name in V10_MATERIAL_FIELDS:
                if m.get(name) is not None:
                    return f"materials[].{name}"
    for load in model.get("loads") or []:
        if isinstance(load, dict) and load.get("excess_pore_pressure") is not None:
            return "loads[].excess_pore_pressure"
    analysis = model.get("analysis") if isinstance(model.get("analysis"), dict) else {}
    if analysis.get("rapid_drawdown") is not None:
        return "analysis.rapid_drawdown"
    prob = analysis.get("probabilistic") if isinstance(analysis.get("probabilistic"), dict) else {}
    for v in prob.get("variables") or []:
        target = v.get("target") if isinstance(v, dict) else None
        if isinstance(target, dict) and target.get("piezometric") is not None:
            return "analysis.probabilistic.variables[].target.piezometric"
    return None


def has_v10_fields(model: dict) -> bool:
    """`True` when the model needs version 0.10 (F10.1): it carries a field of AG-1 or of AG-2 (E20b §1). The baseline of AG-0
    reads up to version 0.9, so there is nothing to compare."""
    return v10_field_class(model) is not None


def split_v10(models: dict[str, str]) -> tuple[dict[str, str], dict[str, str]]:
    """Splits `models` into the ones the baseline can read and the ones with a field of AG-1 or AG-2 (skipped and counted apart,
    **always**, by class of field)."""
    rest: dict[str, str] = {}
    v10: dict[str, str] = {}
    for name, path in models.items():
        (v10 if has_v10_fields(_load(path)) else rest)[name] = path
    return rest, v10


def split_v08(models: dict[str, str]) -> tuple[dict[str, str], dict[str, str]]:
    """Splits `models` into the ones the v0.6.0 baseline can read and the ones with fields of version 0.8 (skipped and
    counted apart, **always**: their capability is the oracle's, F8.13 and G4)."""
    rest: dict[str, str] = {}
    v08: dict[str, str] = {}
    for name, path in models.items():
        (v08 if has_v08_fields(_load(path)) else rest)[name] = path
    return rest, v08


def split_ponded(models: dict[str, str]) -> tuple[dict[str, str], dict[str, str]]:
    """Splits `models` into the ones without water over the ground (the identity gate) and the ones with it (the
    documented exception of F5.1, reported by name)."""
    dry: dict[str, str] = {}
    ponded: dict[str, str] = {}
    for name, path in models.items():
        (ponded if water_over_ground(_load(path)) else dry)[name] = path
    return dry, ponded


_VERSION_RE = re.compile(rb"(ogs(?:-core|-cli|-wasm|-py)?[ /@-])v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?")
NORMALIZE = False
# F3B (E16a): the baseline is v0.4.0, which reads version 0.5. `--include-v05` runs the models with a tension crack or
# an Ito-Matsui pile too, and `--with-v06` adds the variants `search@0.6` and `fixed@0.6` (the same documents with
# `version: "0.6"`, run by the new binary only and compared with the baseline output of `search` and `fixed`).
WITH_V06 = False
# AG-0 (F10.1): `--with-v10` adds the variants `own@0.10`, `search@0.10` and `fixed@0.10`.
WITH_V10 = False


def normalize_version(data: bytes) -> bytes:
    """Replaces the version of the engine (`ogs-core 0.3.0`, `ogs-cli 0.4.0-rc.1`) by `<name> <VERSION>`."""
    return _VERSION_RE.sub(rb"\1<VERSION>", data)


def run(binary: str, model: dict, path: str) -> tuple[int, bytes, bytes]:
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(model, fh)
    proc = subprocess.run([binary, "analyze", path], capture_output=True, timeout=1200)
    if NORMALIZE:
        return proc.returncode, normalize_version(proc.stdout), normalize_version(proc.stderr)
    return proc.returncode, proc.stdout, proc.stderr


def _top(polygon: list, x: float) -> float | None:
    """Highest `y` of the boundary of `polygon` at abscissa `x` (the vertical edges count with both ends)."""
    ys: list[float] = []
    for (x1, y1), (x2, y2) in zip(polygon, polygon[1:] + polygon[:1]):
        if x1 == x2:
            if x == x1:
                ys += [y1, y2]
        elif min(x1, x2) <= x <= max(x1, x2):
            ys.append(y1 + (y2 - y1) * (x - x1) / (x2 - x1))
    return max(ys) if ys else None


def _piezo(line: list, x: float) -> float:
    """The piezometric line at `x`, horizontal beyond its ends (as in the engine)."""
    if x <= line[0][0]:
        return line[0][1]
    if x >= line[-1][0]:
        return line[-1][1]
    for (x1, y1), (x2, y2) in zip(line, line[1:]):
        if x1 <= x <= x2:
            return y1 + (y2 - y1) * (x - x1) / (x2 - x1) if x2 > x1 else max(y1, y2)
    return line[-1][1]


def water_over_ground(model: dict, tol: float = 1e-9) -> bool:
    """`True` when the piezometric line is over the ground (more than `tol` times the model scale) somewhere.

    Both are piecewise linear, so the difference is extreme at a vertex of either one or at the ends of the model: it is
    evaluated there. This is the water that the engine of v0.3.0 reports as `water_above_ground` (and that v0.4.0
    includes as ponded water, F5.1).
    """
    line = (model.get("water") or {}).get("piezometric_line")
    if not line or not model.get("regions"):
        return False
    polygons = [r["polygon"] for r in model["regions"]]
    xs = sorted({p[0] for poly in polygons for p in poly} | {p[0] for p in line})
    scale = max(xs[-1] - xs[0], max(p[1] for poly in polygons for p in poly) - min(p[1] for poly in polygons for p in poly))
    for x in xs:
        tops = [t for t in (_top(poly, x) for poly in polygons) if t is not None]
        if tops and _piezo(line, x) > max(tops) + tol * scale:
            return True
    return False


def at_least_v03(model: dict) -> dict:
    model = copy.deepcopy(model)
    if model.get("version") in ("0.1", "0.2"):
        model["version"] = "0.3"
    return model


def as_version(model: dict, version: str) -> dict:
    """A copy of `model` with `version` (the variants `@0.8` of F8.1)."""
    out = copy.deepcopy(model)
    out["version"] = version
    return out


def critical_circle(stdout: bytes) -> dict | None:
    try:
        surface = json.loads(stdout)["results"][0]["surface"]
    except (ValueError, KeyError, IndexError):
        return None
    return {"type": "circle", **surface} if {"xc", "yc", "r"} <= set(surface) else None


# ------------------------------------------------------------------ declared exceptions to the identity (E15j-8)

EXCEPTIONS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "identity_exceptions.json")
_EXCEPTION_KEYS = ("modelo", "variante", "campos", "motivo", "enmienda")


def load_exceptions(path: str | None = EXCEPTIONS_FILE) -> list[dict]:
    """Reads the declared exceptions (`[]` when `path` is `None`); raises `ValueError` on a malformed entry."""
    if not path:
        return []
    with open(path, encoding="utf-8") as fh:
        entries = json.load(fh)
    if not isinstance(entries, list):
        raise ValueError(f"{path}: se esperaba una lista de excepciones")
    for i, entry in enumerate(entries):
        if not isinstance(entry, dict) or any(k not in entry for k in _EXCEPTION_KEYS):
            raise ValueError(f"{path}: la excepción {i} debe tener {', '.join(_EXCEPTION_KEYS)}")
        if not isinstance(entry["campos"], list) or not entry["campos"] or not all(isinstance(c, str) for c in entry["campos"]):
            raise ValueError(f"{path}: la excepción {i} necesita una lista no vacía de `campos`")
    return entries


def model_key(name: str) -> str:
    """`verification/cases/V019.json` → `V019`; `.../D01.ogs.json` → `D01`."""
    return os.path.basename(name).split(".")[0]


def json_diff_paths(a, b, prefix: str = "") -> list[str]:
    """Dotted paths of the leaves where two parsed JSON values differ (`results.3.search.evaluated`). A list of another
    length, a key present on one side only, or a different type is reported at the container."""
    here = prefix or "$"
    if isinstance(a, dict) and isinstance(b, dict):
        if set(a) != set(b):
            return [here]
        return [p for k in a for p in json_diff_paths(a[k], b[k], f"{prefix}.{k}" if prefix else str(k))]
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return [here]
        return [p for i, (x, y) in enumerate(zip(a, b)) for p in json_diff_paths(x, y, f"{prefix}.{i}" if prefix else str(i))]
    # `1 == 1.0` in Python, but the bytes differ: compare type and value.
    return [] if type(a) is type(b) and a == b else [here]


def classify(name: str, variant: str, a: tuple, b: tuple, exceptions: list[dict]) -> tuple[str, str, dict | None]:
    """Compares the `(status, stdout, stderr)` of the baseline (`a`) and the new binary (`b`).

    Returns `("same", "", None)`, `("exception", "<paths>", entry)` when the **only** difference is in the fields that a
    declared exception allows for this model and variant, or `("diff", "<what differs>", None)`.
    """
    if a == b:
        return "same", "", None
    what = "+".join(n for n, x, y in zip(("status", "stdout", "stderr"), a, b) if x != y)
    if what != "stdout":  # a different status or stderr is never excepted
        return "diff", what, None
    key = model_key(name)
    candidates = [e for e in exceptions if e["modelo"] == key and e["variante"] == variant]
    if not candidates:
        return "diff", what, None
    try:
        paths = json_diff_paths(json.loads(a[1]), json.loads(b[1]))
    except ValueError:
        return "diff", what, None
    for entry in candidates:
        if paths and all(any(fnmatch.fnmatchcase(p, pat) for pat in entry["campos"]) for p in paths):
            return "exception", ", ".join(paths), entry
    return "diff", f"{what}: {', '.join(paths[:5])}" + (" …" if len(paths) > 5 else ""), None


STATS: dict[tuple[str, str], int] = {}


def check(name: str, path: str, base: str, new: str, tmp: str, exceptions: list[dict] | None = None,
          excepted: list[tuple[str, str, dict, str]] | None = None) -> list[tuple[str, str, str]]:
    """Runs every variant of one model; returns `(model, variant, what differs)` for each difference.

    A difference that a declared exception covers (`classify`) is appended to `excepted` as
    `(model, variant, entry, paths)` and is not returned.
    """
    model = _load(path)
    stem = os.path.join(tmp, name.replace("/", "__"))
    diffs: list[tuple[str, str, str]] = []

    def compare(variant: str, a: tuple, b: tuple) -> None:
        key = (variant, "ok" if a[0] == 0 else "error")
        STATS[key] = STATS.get(key, 0) + 1
        verdict, detail, entry = classify(name, variant, a, b, exceptions or [])
        if verdict == "exception" and entry is not None and excepted is not None:
            excepted.append((name, variant, entry, detail))
        elif verdict != "same":
            diffs.append((name, variant, detail))

    # own
    base_own = run(base, model, stem + ".own.base.json")
    compare("own", base_own, run(new, model, stem + ".own.new.json"))
    # F8.1: the same document as version 0.8, run by the new binary only (the baseline rejects "0.8").
    # A model with a field of 0.9 (`--include-v09`) cannot be written as an older version.
    v09_model = has_v09_fields(model)
    if not v09_model:
        compare("own@0.8", base_own, run(new, as_version(model, "0.8"), stem + ".own08.new.json"))
    # F9.1: the same document as version 0.9, with no block, run by the new binary only (the baseline rejects "0.9").
    if not v09_model:
        compare("own@0.9", base_own, run(new, as_version(model, "0.9"), stem + ".own09.new.json"))
    # F10.1: the same document as version 0.10, run by the new binary only (the baseline rejects "0.10").
    if WITH_V10:
        compare("own@0.10", base_own, run(new, as_version(model, "0.10"), stem + ".own010.new.json"))

    # search
    searched = at_least_v03(model)
    searched["analysis"]["methods"] = list(FIVE)
    searched["analysis"].setdefault("search", None)
    if not searched["analysis"].get("search"):
        searched["analysis"]["search"] = dict(DEFAULT_SEARCH)
    base_search = run(base, searched, stem + ".search.base.json")
    compare("search", base_search, run(new, searched, stem + ".search.new.json"))
    v05_only = (has_tension_crack(model) or has_lateral_pressure(model) or has_v06_fields(model)
                or has_v08_fields(model) or v09_model)
    if not v05_only:  # a crack, an Ito-Matsui pile or a field of version 0.6 cannot be written as version 0.4
        as_v04 = copy.deepcopy(searched)
        as_v04["version"] = "0.4"
        compare("search@0.4", base_search, run(new, as_v04, stem + ".search04.new.json"))
    if WITH_V06 and not has_v07_fields(model) and not has_v08_fields(model) and not v09_model:  # a global search cannot be written as 0.6
        as_v06 = copy.deepcopy(searched)
        as_v06["version"] = "0.6"
        compare("search@0.6", base_search, run(new, as_v06, stem + ".search06.new.json"))
    if not v09_model:
        compare("search@0.8", base_search, run(new, as_version(searched, "0.8"), stem + ".search08.new.json"))
        compare("search@0.9", base_search, run(new, as_version(searched, "0.9"), stem + ".search09.new.json"))
    if WITH_V10:
        compare("search@0.10", base_search, run(new, as_version(searched, "0.10"), stem + ".search010.new.json"))

    # fixed
    fixed = copy.deepcopy(searched)
    own = model["analysis"].get("surface")
    circle = own if own and own.get("type") == "circle" else critical_circle(base_search[1])
    if own and own.get("type") == "polyline":
        fixed["analysis"]["surface"] = own
        fixed["analysis"]["methods"] = [m for m in FIVE if m != "bishop"]
        circle = own
    if circle is not None:
        fixed["analysis"]["surface"] = circle
        fixed["analysis"]["search"] = None
        base_fixed = run(base, fixed, stem + ".fixed.base.json")
        compare("fixed", base_fixed, run(new, fixed, stem + ".fixed.new.json"))
        if not v05_only:
            fixed04 = copy.deepcopy(fixed)
            fixed04["version"] = "0.4"
            compare("fixed@0.4", base_fixed, run(new, fixed04, stem + ".fixed04.new.json"))
        if WITH_V06 and not has_v08_fields(model) and not v09_model:  # without its search, a global model is a version 0.6 document too
            fixed06 = copy.deepcopy(fixed)
            fixed06["version"] = "0.6"
            compare("fixed@0.6", base_fixed, run(new, fixed06, stem + ".fixed06.new.json"))
        if not v09_model:
            compare("fixed@0.8", base_fixed, run(new, as_version(fixed, "0.8"), stem + ".fixed08.new.json"))
            compare("fixed@0.9", base_fixed, run(new, as_version(fixed, "0.9"), stem + ".fixed09.new.json"))
        if WITH_V10:
            compare("fixed@0.10", base_fixed, run(new, as_version(fixed, "0.10"), stem + ".fixed010.new.json"))
    return diffs


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", required=True, help="baseline binary (the release commit)")
    ap.add_argument("--new", default=os.path.join(ROOT, "target", "release", "ogs"), help="binary under test")
    ap.add_argument("--out", default=os.path.join(os.environ.get("TMPDIR", "/tmp"), "identity"), help="scratch dir")
    ap.add_argument("--exceptions", default=EXCEPTIONS_FILE,
                    help="declared exceptions to the identity (JSON; E15j-8); '' for none")
    ap.add_argument("--jobs", type=int, default=os.cpu_count() or 4)
    ap.add_argument("--normalize-version", action="store_true",
                    help="replace the engine version in stdout and stderr before comparing")
    ap.add_argument("--include-reinforced", action="store_true",
                    help="also run the models with reinforcements (the baseline must read version 0.4)")
    ap.add_argument("--include-v05", action="store_true",
                    help="also run the models with tension_crack or lateral_pressure (the baseline must read version 0.5)")
    ap.add_argument("--include-v06", action="store_true",
                    help="also run the models with fields of version 0.6 (the baseline must read version 0.6, as v0.5.1 does); "
                         "their variants @0.4 are skipped")
    ap.add_argument("--include-v08", action="store_true",
                    help="also run the models with fields of version 0.8 (the baseline must read version 0.8, as v0.7.0 does); "
                         "their variants @0.4 and @0.6 are skipped")
    ap.add_argument("--include-v09", action="store_true",
                    help="also run the models with analysis.probabilistic or materials[i].role (the baseline must read "
                         "version 0.9, as the candidate of AG-0 does); their variants @0.4, @0.6 and @0.8 are skipped")
    ap.add_argument("--with-v10", action="store_true",
                    help="add the variants own@0.10, search@0.10 and fixed@0.10, run by the new binary only (F10.1, AG-0)")
    ap.add_argument("--with-v06", action="store_true",
                    help="add the variants search@0.6 and fixed@0.6, run by the new binary only (F3B, E16a)")
    args = ap.parse_args()
    global NORMALIZE, WITH_V06, WITH_V10
    NORMALIZE = args.normalize_version
    WITH_V06 = args.with_v06
    WITH_V10 = args.with_v10
    for exe in (args.base, args.new):
        if not os.path.isfile(exe):
            print(f"error: binario no encontrado: {exe}", file=sys.stderr)
            return 2
    try:
        exceptions = load_exceptions(args.exceptions)
    except (OSError, ValueError) as err:
        print(f"error: excepciones de identidad: {err}", file=sys.stderr)
        return 2
    os.makedirs(args.out, exist_ok=True)
    models, skipped = split_models(model_paths(), args.include_reinforced)
    if args.include_v05:
        cracked, ito = {}, {}
    else:
        models, cracked = split_cracked(models)
        models, ito = split_ito_matsui(models)
    if args.include_v06:
        v06 = {}
    else:
        models, v06 = split_v06(models)
    # F8.1: skipped unless `--include-v08` (the v0.6.0 baseline reads up to version 0.7; v0.7.0 reads 0.8).
    if args.include_v08:
        v08 = {}
    else:
        models, v08 = split_v08(models)
    # F9.1: skipped unless `--include-v09` (the baseline of AG-0 reads up to version 0.9).
    if args.include_v09:
        v09 = {}
    else:
        models, v09 = split_v09(models)
    # F10.1: always (no baseline reads AG-1); there are no such models in the corpus yet.
    models, v10 = split_v10(models)
    # D-X41-6: with the v0.6.0 baseline the models with water over the ground count; their list is informative.
    _, ponded = split_ponded(models)
    print(f"{len(models)} modelos; variantes own, search, fixed, @0.4, @0.6, @0.8, @0.9" + (" y @0.10" if WITH_V10 else "")
          + (" (versión del motor normalizada)" if NORMALIZE else ""))
    print(f"{len(skipped)} modelos con refuerzos saltados aparte (el binario base no los lee)")
    print(f"{len(cracked)} modelos con tension_crack saltados aparte (el binario base no lee la versión 0.5)")
    print(f"{len(ito)} modelos con lateral_pressure (Ito-Matsui) saltados aparte (el binario base no lee la versión 0.5)")
    print(f"{len(v06)} modelos con campos v0.6 saltados aparte (el binario base no lee la versión 0.6)")
    print(f"{len(v08)} modelos con campos v0.8 saltados aparte (el binario base no lee la versión 0.8)")
    print(f"{len(v09)} modelos con analysis.probabilistic o role saltados aparte (el binario base no lee la versión 0.9)")
    classes: dict[str, int] = {}
    for path in v10.values():
        cls = v10_field_class(_load(path)) or "?"
        classes[cls] = classes.get(cls, 0) + 1
    print(f"{len(v10)} modelos con campos v0.10 saltados aparte (el binario base no lee la versión 0.10)"
          + ("".join(f"; {cls}: {n}" for cls, n in sorted(classes.items())) if classes else ""))
    print(f"{len(ponded)} modelos con la piezométrica sobre el terreno, incluidos en la comparación (base v0.6.0)")
    diffs: list[tuple[str, str, str]] = []
    excepted: list[tuple[str, str, dict, str]] = []
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        futures = {n: pool.submit(check, n, p, args.base, args.new, args.out, exceptions, excepted)
                   for n, p in models.items()}
        for fut in futures.values():
            diffs.extend(fut.result())
    for model, variant, what in diffs:
        print(f"DIFIERE {model} [{variant}]: {what}")
    for model, variant, entry, paths in sorted(excepted, key=lambda e: (e[0], e[1])):
        print(f"EXCEPCIÓN {model_key(model)} [{variant}]: {entry['enmienda']} (solo cambian {paths}; {entry['motivo']})")
    for (variant, kind), n in sorted(STATS.items()):
        print(f"  {variant}: {n} comparaciones con salida {kind} del baseline")
    for name in sorted(ponded):
        mine = sorted({v for m, v, _ in diffs if m == name})
        print(f"  AGUA {name}: " + (f"cambia en {', '.join(mine)}" if mine else "idéntico"))
    print(f"{len(diffs)} diferencias en {len(models)} modelos ({len(skipped)} con refuerzos, "
          f"{len(cracked)} con tension_crack, {len(ito)} con lateral_pressure, {len(v06)} con campos v0.6 y "
          f"{len(v08)} con campos v0.8, {len(v09)} con v0.9 y {len(v10)} con v0.10, saltados; {len(ponded)} con agua sobre el terreno, incluidos)")
    print(f"{len(excepted)} excepciones declaradas informadas aparte, que no cuentan "
          f"(de {len(exceptions)} entradas en {os.path.basename(args.exceptions) or 'ninguna'})")
    return 1 if diffs else 0


if __name__ == "__main__":
    sys.exit(main())
