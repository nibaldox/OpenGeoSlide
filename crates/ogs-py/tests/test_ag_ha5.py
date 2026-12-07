"""AG-HA5 en el wheel (E20r): con ``analysis.rapid_drawdown`` un material ``piezometric: "dry"`` admite ``unit_weight_sat``.

Se admite, pesa ``unit_weight`` en todas las etapas y con los tres procedimientos, y el resultado lleva la nota informativa
``dry_unit_weight_sat_ignored`` (una vez por resultado) cuando ``unit_weight_sat`` es distinto de ``unit_weight``. El oráculo es
exacto: el mismo documento sin ``unit_weight_sat`` en el material seco da la misma salida, salvo la nota.
"""

import copy
import json

import pytest

import opengeoslide

CODE = 'dry_unit_weight_sat_ignored'


def usace_dry_fill(method, dry_gsat):
    """Terraplén del USACE (G-5, imperial) sobre un relleno seco a su izquierda; el relleno queda bajo la línea de antes."""
    dam = {'id': 'dam', 'name': 'Dam', 'model': 'mohr_coulomb', 'unit_weight': 135.0, 'unit_weight_sat': 140.0,
           'cohesion': 0.0, 'friction_angle': 30.0}
    if method == 'bbar':
        dam['bbar'] = 0.8
    else:
        dam['drawdown'] = {'c_r': 1200.0, 'phi_r': 16.0}
    dry = {'id': 'dry', 'name': 'Dry fill', 'model': 'mohr_coulomb', 'unit_weight': 120.0, 'cohesion': 300.0,
           'friction_angle': 34.0, 'piezometric': 'dry'}
    if dry_gsat is not None:
        dry['unit_weight_sat'] = dry_gsat
    return {
        'format': 'opengeoslide', 'version': '0.10', 'units': 'imperial',
        'materials': [dam, dry],
        'regions': [
            {'material': 'dam', 'polygon': [[135, -20], [135, 45], [222, 74], [312, 110], [380, 110], [380, -20]]},
            {'material': 'dry', 'polygon': [[0, -20], [0, 0], [135, 45], [135, -20]]},
        ],
        'water': {'unit_weight': 62.4, 'piezometric_line': [[0, 24], [380, 24]]},
        'slope': {'direction': 'auto'},
        'analysis': {'methods': ['bishop', 'spencer'], 'slices': 30, 'tolerance': 1e-12, 'max_iterations': 500,
                     'min_m_alpha': 0.2, 'surface': {'type': 'circle', 'xc': 169.5, 'yc': 210.0, 'r': 210.0},
                     'rapid_drawdown': {'method': method, 'piezometric_line_before': [[0, 103], [380, 103]]}},
    }


def without_the_note(report):
    out = copy.deepcopy(report)
    for result in out['results']:
        result['warnings'] = [w for w in result['warnings'] if w != CODE]
    return out


def dumps(report):
    return json.dumps(report, sort_keys=True)


@pytest.mark.parametrize('method', ['duncan_3_stage', 'usace_2_stage', 'bbar'])
def test_a_dry_material_with_unit_weight_sat_is_accepted_and_weighs_gamma(method):
    with_gsat = opengeoslide.analyze(usace_dry_fill(method, 130.0))
    without = opengeoslide.analyze(usace_dry_fill(method, None))
    assert [r['status'] for r in with_gsat['results']] == ['converged', 'converged']
    # una vez por resultado, solo con unit_weight_sat distinto de unit_weight
    assert [r['warnings'].count(CODE) for r in with_gsat['results']] == [1, 1]
    assert all(CODE not in r['warnings'] for r in without['results'])
    # el oráculo exacto: la misma salida, bit a bit, salvo la nota
    assert dumps(without_the_note(with_gsat)) == dumps(without)


def test_unit_weight_sat_equal_to_unit_weight_ignores_nothing():
    equal = opengeoslide.analyze(usace_dry_fill('duncan_3_stage', 120.0))
    assert all(CODE not in r['warnings'] for r in equal['results'])
    assert dumps(equal) == dumps(opengeoslide.analyze(usace_dry_fill('duncan_3_stage', None)))


def test_the_static_analysis_gives_the_note_too():
    doc = usace_dry_fill('duncan_3_stage', 130.0)
    del doc['analysis']['rapid_drawdown']
    del doc['materials'][0]['drawdown']
    with_gsat = opengeoslide.analyze(doc)
    assert [r['warnings'].count(CODE) for r in with_gsat['results']] == [1, 1]
    doc['materials'][1].pop('unit_weight_sat')
    assert dumps(without_the_note(with_gsat)) == dumps(opengeoslide.analyze(doc))


def test_the_dry_material_still_rejects_bbar_with_a_drawdown():
    doc = usace_dry_fill('bbar', 130.0)
    doc['materials'][1]['bbar'] = 0.3
    with pytest.raises(ValueError) as info:
        opengeoslide.analyze(doc)
    assert 'no admite bbar' in str(info.value)
    assert 'unit_weight_sat' not in str(info.value)
