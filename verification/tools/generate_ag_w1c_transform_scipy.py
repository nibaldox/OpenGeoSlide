#!/usr/bin/env python3
"""Generate independent transformed W1c reference data; no engine output is used."""
import json
from pathlib import Path
import numpy as np
from scipy.interpolate import LinearNDInterpolator, RBFInterpolator

OUT = Path(__file__).resolve().parents[2] / 'crates/ogs-core/tests/data/ag_w1c_scipy.json'
BASE = np.array([[0.,0.,12.], [4.,0.2,21.], [0.3,3.,14.], [4.2,3.3,7.],
                 [1.,1.,6.], [3.,1.2,17.], [1.7,2.3,24.], [3.1,2.5,10.]])
# Strictly interior convex combinations; not on triangulation edges.
Q = np.array([[1.1,1.4],[2.1,1.7],[2.8,0.9],[1.4,2.1]])


def generate():
    cases = []
    for label, scale, shift in [('base',1.,[0.,0.]), ('small',1e-6,[0.,0.]),
                                 ('large',1e6,[0.,0.]), ('utm',1.,[500000.,7000000.])]:
        xy = BASE[:,:2] * scale + shift
        q = Q * scale + shift
        for method in ('tin', 'tps'):
            if method == 'tin':
                v = LinearNDInterpolator(xy, BASE[:,2])(q)
            else:
                v = RBFInterpolator(xy, BASE[:,2], kernel='thin_plate_spline', degree=1, smoothing=0)(q)
            if not np.isfinite(v).all():
                raise ValueError(f'non-finite oracle {label} {method}')
            pts = np.column_stack((xy, BASE[:,2]))
            cases.append(dict(name=f'{label}_{method}', method=method, points=pts.tolist(),
                              queries=q.tolist(), expected=v.tolist()))
    return json.dumps(cases, indent=2, ensure_ascii=False) + '\n'

if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('--write', action='store_true', help='write generated test data')
    args = parser.parse_args()
    text = generate()
    if args.write:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(text, encoding='utf-8')
        print('wrote', OUT.name)
    else:
        actual = json.loads(OUT.read_text(encoding='utf-8'))
        expected = json.loads(text)
        assert len(actual) == len(expected)
        for a, e in zip(actual, expected):
            assert (a['name'], a['method'], a['points'], a['queries']) == (e['name'], e['method'], e['points'], e['queries'])
            np.testing.assert_allclose(a['expected'], e['expected'], rtol=1e-10, atol=1e-10, err_msg=a['name'])
        print(f'{len(actual)} cases, {sum(len(a["expected"]) for a in actual)} values reproduced')
