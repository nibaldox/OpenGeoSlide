#!/usr/bin/env python3
"""Recompute AG-W1c Rust test references with SciPy; never rewrite the fixtures.

Run: env -u PYTHONPATH -u PYTHONHOME python verification/tools/check_ag_w1c_scipy.py
Requires numpy and scipy. TIN hull flags use Qhull; TPS flags use Delaunay.
"""
import ast
import re
from pathlib import Path

import numpy as np
import scipy
from scipy.interpolate import LinearNDInterpolator, RBFInterpolator
from scipy.spatial import Delaunay

SOURCE = Path(__file__).resolve().parents[2] / 'crates/ogs-core/tests/ag_w1c_pore_grid.rs'
TEXT = SOURCE.read_text(encoding='utf-8')


def values(name):
    match = re.search(r'const\s+' + re.escape(name) + r'\s*:[^=]+?=\s*(\[.*?\]);', TEXT, re.S)
    if not match:
        raise ValueError(f'missing constant {name}')
    text = match.group(1).replace('f64::NAN', 'None').replace('true', 'True').replace('false', 'False')
    return ast.literal_eval(text)


def main():
    count = 0
    print(f'SciPy {scipy.__version__}, NumPy {np.__version__}')
    for name in ('TIN1', 'TIN2', 'TPS1', 'TPS2'):
        points = np.asarray(values(name + '_POINTS'), dtype=float)
        queries = np.asarray(values(name + '_QUERIES'), dtype=float)
        mode = name[:3]
        if mode == 'TIN':
            actual = LinearNDInterpolator(points[:, :2], points[:, 2])(queries)
        else:
            actual = RBFInterpolator(points[:, :2], points[:, 2], kernel='thin_plate_spline', degree=1, smoothing=0)(queries)
        reference = np.asarray([np.nan if x is None else x for x in values(name + '_' + mode)], dtype=float)
        mask = np.asarray(values(name + '_INSIDE'), dtype=bool)
        actual_mask = Delaunay(points[:, :2]).find_simplex(queries) >= 0
        np.testing.assert_array_equal(actual_mask, mask, err_msg=name + ' hull')
        np.testing.assert_allclose(actual, reference, rtol=1e-9, atol=1e-9, equal_nan=True, err_msg=name)
        finite = np.isfinite(reference)
        err = np.max(np.abs(actual[finite] - reference[finite]), initial=0)
        print(f'{name}: {len(actual)} valores y {len(mask)} máscaras, error abs máx {err:.3g}')
        count += len(actual)
    print(f'{count} valores y {count} máscaras verificados')


if __name__ == '__main__':
    main()
