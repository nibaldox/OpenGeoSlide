"""Pruebas del oráculo público de muros (solo biblioteca estándar; se corren con pytest)."""
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

WALL_DIR = Path(__file__).resolve().parent
REPO = WALL_DIR.parents[1]
ORACULO = WALL_DIR / "oraculo.py"
FIXTURE = REPO / "crates" / "ogs-wall" / "tests" / "data" / "oraculo_mb.json"


def _entorno():
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    env.pop("PYTHONHOME", None)
    return env


def _cargar_oraculo():
    spec = importlib.util.spec_from_file_location("oraculo_mb", ORACULO)
    assert spec is not None and spec.loader is not None
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def test_fixture_reproducible_byte_a_byte(tmp_path):
    salida = tmp_path / "oraculo_mb.json"
    r = subprocess.run([sys.executable, str(ORACULO), "--out", str(salida)],
                       env=_entorno(), capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert salida.read_bytes() == FIXTURE.read_bytes()


def test_fixture_tiene_exactamente_dos_bloques():
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert set(datos) == {"fhwa_ejemplo_1", "sintetico_s1"}


def test_theta_cero_s1_inviable_por_recubrimiento():
    # MB-15 con θ = 0 (enmienda MB-E4): sin corrección, c = z₁ = 1,8 < c_mín = 4,5.
    oraculo = _cargar_oraculo()
    w = oraculo.Wall(H=8.0, z1=1.8, z2=5.0, gamma1=19.0, phi1=32.0, gamma2=20.0, phi2=36.0, b=0.6, qs=10.0)
    r = w.design(2.4, 0, q_ult=75.0)
    assert r["recubrimiento"] == 1.8
    assert r["factible"] is False
    assert "recubrimiento_insuficiente" in r["razones"]
