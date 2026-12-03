"""MB-E35 en el wheel: ``materials[i].role`` (``"rigid_wall"``, solo formato 0.9) y la nota ``rigid_wall_crossed``.

Cada test usa el wheel instalado. El modelo es ACADS 1(a) sobre su círculo crítico, partido en ``x = 45``: el muro a la
izquierda y el suelo a la derecha, de modo que la base del círculo (de ``x ≈ 30`` a ``x ≈ 51,3``) cae en los dos.
"""

import copy
import json

import pytest

import opengeoslide

CIRCLE = {'type': 'circle', 'xc': 29.54334963719809, 'yc': 53.63784815923435, 'r': 28.641487934160704}


def model(methods=('bishop', 'spencer', 'morgenstern_price')):
    return {
        'format': 'opengeoslide', 'version': '0.8', 'units': 'SI',
        'materials': [
            {'id': 'soil', 'name': 'Soil', 'model': 'mohr_coulomb', 'unit_weight': 20.0,
             'cohesion': 3.0, 'friction_angle': 19.6},
            {'id': 'muro', 'name': 'Muro', 'model': 'mohr_coulomb', 'unit_weight': 24.0,
             'cohesion': 5000.0, 'friction_angle': 45.0},
        ],
        'regions': [
            {'material': 'muro', 'polygon': [[20, 20], [20, 25], [30, 25], [45, 32.5], [45, 20]]},
            {'material': 'soil', 'polygon': [[45, 20], [45, 32.5], [50, 35], [70, 35], [70, 20]]},
        ],
        'slope': {'direction': 'right_to_left'},
        'analysis': {'methods': list(methods), 'slices': 50, 'surface': CIRCLE},
    }


def with_role(doc, version='0.9'):
    doc = copy.deepcopy(doc)
    doc['version'] = version
    doc['materials'][1]['role'] = 'rigid_wall'
    return doc


def counts(result):
    """{n} y {m} del texto de la nota, desde las rebanadas del informe."""
    bases = [s for s in result['slices'] if s['weight'] > 0]
    return sum(1 for s in bases if s['material'] == 1), len(bases)


def test_the_note_goes_in_every_method_that_crosses_the_wall():
    report = opengeoslide.analyze(with_role(model()))
    for result in report['results']:
        assert result['warnings'].count('rigid_wall_crossed') == 1, result['method']
        assert counts(result) == (36, 52), result['method']


def test_the_role_changes_nothing_but_the_note():
    base = model()
    base['version'] = '0.9'
    plain = opengeoslide.analyze(base)
    flagged = opengeoslide.analyze(with_role(model()))
    for result in flagged['results']:
        result['warnings'].remove('rigid_wall_crossed')
    assert json.dumps(flagged, sort_keys=True) == json.dumps(plain, sort_keys=True)


def test_a_wall_out_of_reach_has_no_note():
    doc = with_role(model(('bishop',)))
    doc['regions'] = [
        {'material': 'muro', 'polygon': [[60, 20], [60, 35], [70, 35], [70, 20]]},
        {'material': 'soil', 'polygon': [[20, 20], [20, 25], [30, 25], [50, 35], [60, 35], [60, 20]]},
    ]
    assert 'rigid_wall_crossed' not in opengeoslide.analyze(doc)['results'][0]['warnings']


def test_the_role_needs_version_09():
    doc = with_role(model(('bishop',)), version='0.8')
    with pytest.raises(ValueError, match=r'InvalidModel: materials\[1\]\.role requiere version "0\.9"'):
        opengeoslide.analyze(doc)


@pytest.mark.parametrize('value', ['wall', 'Rigid_Wall', '', 5, True, []])
def test_the_only_value_is_rigid_wall(value):
    doc = with_role(model(('bishop',)))
    doc['materials'][1]['role'] = value
    with pytest.raises(ValueError, match=r'InvalidModel: materials\[1\]\.role debe ser "rigid_wall"'):
        opengeoslide.analyze(doc)


def test_a_null_role_counts_as_absent():
    doc = model(('bishop',))
    expected = opengeoslide.analyze(doc)
    doc['materials'][1]['role'] = None
    assert opengeoslide.analyze(doc) == expected
