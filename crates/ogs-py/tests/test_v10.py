"""AG-0 en el wheel: el formato 0.10 (presión de poros, AG-1; contrato F10.1 a F10.5).

Cada test usa el wheel instalado. Solo el formato, la compuerta de versión y las reglas: las líneas, ``dry`` y
``Hu`` (AG-W1a), el exceso de B̄ (AG-W1b-b) y las grillas (AG-W1b-g) ya se analizan: no queda ningún ``todo!`` del motor
que un documento 0.10 válido pueda alcanzar.
"""

import copy
import json
import math

import pytest

import opengeoslide

CIRCLE = {'type': 'circle', 'xc': 29.35, 'yc': 54.35, 'r': 29.35}
LINE = {'id': 'colgada', 'line': [[20, 22], [45, 26], [70, 28]]}
GRID = {'id': 'g1', 'quantity': 'total_head', 'interpolation': 'tin',
        'points': [[20, 15, 24], [70, 15, 28], [20, 25, 24], [70, 25, 28]]}
OLD_VERSIONS = ('0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9')


def model(version='0.10'):
    return {
        'format': 'opengeoslide', 'version': version, 'units': 'SI',
        'materials': [{'id': 'soil', 'name': 'Soil', 'model': 'mohr_coulomb', 'unit_weight': 20.0,
                       'cohesion': 3.0, 'friction_angle': 19.6}],
        'regions': [{'material': 'soil', 'polygon': [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]}],
        'water': {'unit_weight': 9.81, 'piezometric_line': [[20, 23], [30, 23.5], [50, 29], [70, 30]]},
        'slope': {'direction': 'right_to_left'},
        'analysis': {'methods': ['bishop'], 'slices': 20, 'surface': CIRCLE},
    }


def edited(version='0.10', **changes):
    doc = copy.deepcopy(model(version))
    for path, value in changes.items():
        node = doc
        keys = path.split('__')
        for key in keys[:-1]:
            node = node[int(key)] if isinstance(node, list) else node[key]
        last = keys[-1]
        node[int(last) if isinstance(node, list) else last] = value
    return doc


def error_of(doc):
    with pytest.raises(ValueError) as info:
        opengeoslide.analyze(doc)
    return str(info.value)


def test_a_model_without_the_fields_gives_the_same_output_in_0_9_and_0_10():
    assert json.dumps(opengeoslide.analyze(model('0.10')), sort_keys=True) == json.dumps(
        opengeoslide.analyze(model('0.9')), sort_keys=True)


def test_the_neutral_fields_do_not_change_the_output():
    plain = opengeoslide.analyze(model())
    neutral = edited(materials__0__hu=1, materials__0__bbar=0, materials__0__bbar_fill=True)
    assert json.dumps(opengeoslide.analyze(neutral), sort_keys=True) == json.dumps(plain, sort_keys=True)


@pytest.mark.parametrize('version', OLD_VERSIONS)
def test_every_field_needs_version_0_10(version):
    cases = {
        'water.piezometrics': edited(version, water__piezometrics=[LINE]),
        'water.pore_grids': edited(version, water__pore_grids=[GRID]),
        'materials[0].piezometric': edited(version, materials__0__piezometric='dry'),
        'materials[0].pore_grid': edited(version, materials__0__pore_grid='g1'),
        'materials[0].hu': edited(version, materials__0__hu=0.5),
        'materials[0].bbar': edited(version, materials__0__bbar=0.5),
        'materials[0].bbar_fill': edited(version, materials__0__bbar_fill=True),
        'loads[0].excess_pore_pressure': edited(
            version, loads=[{'type': 'udl', 'x1': 52.0, 'x2': 62.0, 'q': 20.0, 'excess_pore_pressure': True}]),
    }
    for field, doc in cases.items():
        assert error_of(doc).endswith(f'InvalidModel: {field} requiere version "0.10"'), (field, version)


def test_a_null_counts_as_absent():
    doc = edited('0.9', materials__0__hu=None, materials__0__bbar=None, water__pore_grids=None)
    assert opengeoslide.analyze(doc)['results']


def test_the_unknown_version_lists_ten_versions_and_0_11_is_unknown():
    expected = 'version debe ser "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9" o "0.10", no "0.11"'
    assert error_of(model('0.11')).endswith(expected)


def test_the_rules_of_the_fields():
    assert error_of(edited(materials__0__hu=1.5)).endswith(
        'InvalidModel: el hu del material \'soil\' debe estar en [0, 1] o ser "auto", no 1.5')
    assert error_of(edited(materials__0__bbar=-0.1)).endswith(
        "InvalidModel: el bbar del material 'soil' debe estar en [0, 1], no -0.1")
    assert error_of(edited(materials__0__piezometric='nube')).endswith(
        "InvalidModel: el material 'soil' usa la piezométrica 'nube', que no existe en water.piezometrics")
    assert error_of(edited(water__piezometrics=[{'id': 'dry', 'line': LINE['line']}])).endswith(
        'InvalidModel: el id de la piezométrica 0 no puede ser "dry": es la palabra reservada de «sin presión»')
    two = copy.deepcopy(GRID)
    two['interpolation'] = 'tin'
    two['outside'] = 'extrapolate'
    assert error_of(edited(water__pore_grids=[two])).endswith(
        "InvalidModel: la grilla 'g1': TIN no extrapola: usa tps o agrega puntos en el borde")


def test_bbar_and_a_grid_are_analyzed():
    # AG-W1b-int: no field of v0.10 stops at a stub any more. The excess of B̄ (AG-W1b-b) and the grids (AG-W1b-g) are analyzed:
    # the default line (HIGH_LINE) is over the bases, so the grid gives the initial `u` under it (a total head of 28 over the
    # model) and B̄ adds the weight of the material (`bbar_fill`) over the base, with `pore_excess` in the slices that have it.
    wide_grid = dict(GRID, points=[[20, 0, 28], [70, 0, 28], [20, 40, 28], [70, 40, 28]])
    plain = opengeoslide.analyze(edited(water__piezometric_line=HIGH_LINE, water__pore_grids=[wide_grid],
                                         materials__0__pore_grid='g1'))['results'][0]
    doc = edited(water__piezometric_line=HIGH_LINE, water__pore_grids=[wide_grid], materials__0__pore_grid='g1',
                 materials__0__bbar=0.5, materials__0__bbar_fill=True)
    result = opengeoslide.analyze(doc)['results'][0]
    assert math.isfinite(plain['fos']) and math.isfinite(result['fos'])
    assert all('pore_excess' not in s for s in plain['slices']), 'no B̄, no excess'
    with_excess = [s for s in result['slices'] if 'pore_excess' in s]
    assert with_excess, 'the slices under the grid have excess'
    for s in with_excess:
        assert s['pore_excess'] > 0.0 and s['pore_pressure'] > s['pore_excess']
    # More pressure, less safety.
    assert result['fos'] < plain['fos']


# A line that is over the base of the right half of the circle and under the ground everywhere (no ponded water): the
# pressure of the slices there is `γw·(y_line − y_m) > 0`.
HIGH_LINE = [[20, 24], [30, 25], [50, 34], [70, 35]]


def pressures(**changes):
    result = opengeoslide.analyze(edited(water__piezometric_line=HIGH_LINE, **changes))['results'][0]
    return result['fos'], [s['pore_pressure'] for s in result['slices']]


def test_hu_and_dry_are_analyzed():
    fos_plain, plain = pressures()
    fos_half, half = pressures(materials__0__hu=0.5)
    fos_dry, dry = pressures(materials__0__piezometric='dry')
    assert max(plain) > 1.0, 'the line must give pressure to the base'
    # `hu = 0.5` halves the pressure of every slice; `dry` leaves none.
    assert half == pytest.approx([0.5 * u for u in plain], rel=1e-9)
    assert all(u == 0.0 for u in dry)
    # Less pressure, strictly more safety.
    assert fos_plain < fos_half < fos_dry
