"""Formato v0.9 en el wheel: el bloque ``analysis.probabilistic`` (M2, F9.1 a F9.7 con E19a).

Cada test usa el wheel instalado (no el código fuente). El caso es la fila V101 de Taylor
(``verification/prob/cases/V101-beta-taylor-18.json``) sobre el círculo de Bishop de E19a.8, y su
referencia es ``docs/m2/contrato/ref/V101__beta-taylor__bishop__arco41__hw.json``, generada con
``ref_prob.py`` y el CLI v0.7.0 (``docs/m2/contrato/ref/gen_refs.py``).

Criterio de identidad (E19a.7): μ, σ, β y Φ(−β) a 1e-12 relativo. Taylor no tiene muestras (E19a.6).
"""

import copy
import json
from pathlib import Path

import pytest

import opengeoslide

ROOT = Path(__file__).resolve().parents[3]
CASE = ROOT / 'verification/prob/cases/V101-beta-taylor-18.json'
REF = ROOT / 'docs/m2/contrato/ref/V101__beta-taylor__bishop__arco41__hw.json'
REL = 1e-12


def v101_model():
    """El modelo de la fila V101 con su bloque probabilístico (Taylor)."""
    return copy.deepcopy(json.loads(CASE.read_text())['model'])


def reference_result():
    """La entrada `reliability.results[0]` de la referencia de la fila."""
    return json.loads(REF.read_text())['reliability']['results'][0]


def test_v101_taylor_matches_the_reference_row():
    """E19a.7: el motor reproduce `ref_prob.py`; β lognormal de la fila V101 = 2,326760541965967."""
    report = opengeoslide.analyze(v101_model())
    reliability = report['probabilistic']['reliability']
    ours = reliability['results'][0]
    expected = reference_result()

    assert reliability['method'] == 'taylor'
    assert ours['method'] == expected['method'] == 'bishop'
    assert ours['status'] == 'converged'
    assert ours['n_valid'] == expected['n_valid'] == 9
    assert ours['n_failed'] == expected['n_failed'] == 0
    # E19c.2: el centro de Taylor es F en los valores del modelo, no una media
    assert 'mean' not in ours['fos'] and 'mean' not in expected['fos']
    assert ours['fos']['at_model_values'] == pytest.approx(expected['fos']['at_model_values'], rel=REL)
    assert ours['fos']['sd'] == pytest.approx(expected['fos']['sd'], rel=REL)
    for key in ('normal', 'lognormal', 'pof_normal', 'pof_lognormal'):
        assert ours['beta'][key] == pytest.approx(expected['beta'][key], rel=REL), key
    assert ours['beta']['lognormal'] == pytest.approx(2.326760541965967, rel=REL)


def test_v101_taylor_terms_match_the_reference_row():
    """Los términos de Taylor (ΔF/2 por variable) coinciden con la referencia a 1e-12 relativo."""
    ours = opengeoslide.analyze(v101_model())['probabilistic']['reliability']['results'][0]['taylor']
    expected = reference_result()['taylor']
    assert 'fos_mean' not in ours
    assert ours['fos_at_model_values'] == pytest.approx(expected['fos_at_model_values'], rel=REL)
    assert ours['sd'] == pytest.approx(expected['sd'], rel=REL)
    ours_terms = {term['variable']: term for term in ours['terms']}
    expected_terms = {term['variable']: term for term in expected['terms']}
    assert set(ours_terms) == set(expected_terms) == {
        'soil_cohesion', 'soil_unit_weight', 'soil_friction_angle', 'soil_ru'
    }
    for name, term in expected_terms.items():
        assert ours_terms[name]['half_delta'] == pytest.approx(term['half_delta'], rel=REL), name


def test_taylor_has_no_pof_by_count():
    """F9.4: Taylor no informa PoF por conteo; sí informa Φ(−β)."""
    result = opengeoslide.analyze(v101_model())['probabilistic']['reliability']['results'][0]
    assert 'pof' not in result
    assert 0.0 < result['beta']['pof_lognormal'] < 1.0


def test_without_the_block_the_output_is_the_v07_output():
    """F9.1 (identidad): el mismo documento sin `analysis.probabilistic` da la salida de la v0.7.0, aunque declare 0.9."""
    doc = v101_model()
    del doc['analysis']['probabilistic']
    doc['version'] = '0.7'
    old = opengeoslide.analyze(doc)
    doc['version'] = '0.9'
    new = opengeoslide.analyze(doc)
    assert new == old
    assert 'probabilistic' not in new


def test_block_needs_version_09():
    """E-01: `analysis.probabilistic` con una versión menor es `InvalidModel` que nombra el campo."""
    doc = v101_model()
    doc['version'] = '0.8'
    with pytest.raises(ValueError, match=r'InvalidModel: analysis\.probabilistic requiere version "0\.9"'):
        opengeoslide.analyze(doc)


def test_variables_must_be_maps():
    """E19a.10: un arreglo posicional donde va un objeto se rechaza."""
    doc = v101_model()
    doc['analysis']['probabilistic']['variables'][0] = ['soil_cohesion']
    with pytest.raises(ValueError, match='expected un objeto de analysis.probabilistic.variables'):
        opengeoslide.analyze(doc)


def test_monte_carlo_is_reproducible_with_the_seed():
    """F9.3: con la misma `seed` y N, la salida es la misma; el conteo de PoF es coherente con `n_valid`."""
    doc = v101_model()
    doc['analysis']['probabilistic']['reliability'] = {
        'method': 'monte_carlo', 'samples': 200, 'seed': 3, 'mode': 'fixed_surface',
    }
    first = opengeoslide.analyze(doc)
    second = opengeoslide.analyze(doc)
    assert first == second
    reliability = first['probabilistic']['reliability']
    assert reliability['samples'] == 200 and reliability['seed'] == 3
    result = reliability['results'][0]
    assert result['n_valid'] + result['n_failed'] == 200
    assert result['pof']['value'] == pytest.approx(result['pof']['count'] / result['n_valid'], rel=REL)
    assert sum(result['histogram']['counts']) == result['n_valid']
