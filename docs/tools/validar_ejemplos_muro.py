#!/usr/bin/env python3
"""Valida los ejemplos de docs/muro-anclado.md contra el esquema ogw-0.1 y contra el binario `ogs wall`.

Uso (desde la raíz del repositorio, con el binario compilado: `cargo build --release -p ogs-cli`):

    env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema \\
        python docs/tools/validar_ejemplos_muro.py [--ogs target/release/ogs] [--doc docs/muro-anclado.md]

El documento marca cada ejemplo con un comentario HTML justo antes del bloque ```json:

    <!-- ogw-ejemplo nombre=<id> -->
        Documento completo. Debe validar contra el esquema y `ogs wall` debe salir con código 0. Opcional:
        `avisos=<codigo>,<codigo>`: cada código debe estar en `warnings` del informe.
        `cifras=<ruta>:<valor>,…`: el número del informe en `<ruta>` (a.b.0.c; índices en listas), redondeado a los
        decimales que tiene `<valor>`, debe ser `<valor>`. Así las tablas de cifras del documento se comprueban.

    <!-- ogw-fragmento base=<id> ruta=<a.b.0.c> esperado=ok|error:<subcadena> esquema=acepta|rechaza -->
        Reemplaza el valor de `ruta` en el ejemplo `base` por el JSON del bloque (una lista usa índices) y lo
        corre. `esperado=ok`: `ogs wall` sale con código 0 (y valen `avisos=` y `cifras=`, con el mismo sentido que
        en `ogw-ejemplo`). `esperado=error:<subcadena>`: sale con código 2 y stderr contiene la subcadena (use `~`
        en lugar de espacio). `esquema=` es lo que debe decir el esquema (`rechaza` = hay errores).

Sale con código 1 si algo no se cumple.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from jsonschema import Draft202012Validator

MARCA = re.compile(r"<!--\s*(ogw-ejemplo|ogw-fragmento)\s+(.*?)\s*-->\s*```json\n(.*?)```", re.S)


def atributos(texto: str) -> dict[str, str]:
    return dict(re.findall(r"(\w+)=(\S+)", texto))


def fijar(doc: dict, ruta: str, valor) -> dict:
    d = copy.deepcopy(doc)
    nodo = d
    partes = ruta.split(".")
    for p in partes[:-1]:
        nodo = nodo[int(p)] if isinstance(nodo, list) else nodo[p]
    ult = partes[-1]
    if isinstance(nodo, list):
        nodo[int(ult)] = valor
    else:
        nodo[ult] = valor
    return d


def leer_ruta(informe, ruta: str):
    nodo = informe
    for p in ruta.split("."):
        if isinstance(nodo, list):
            nodo = nodo[int(p)]
        elif isinstance(nodo, dict) and p in nodo:
            nodo = nodo[p]
        else:
            return None
    return nodo


def comprobar_informe(nombre: str, informe: dict, at: dict[str, str], fallos: list[str]) -> None:
    """`avisos=` y `cifras=` sobre el informe de `ogs wall`."""
    if "avisos" in at:
        codigos = [w["code"] for w in informe["warnings"]]
        for cod in filter(None, at["avisos"].split(",")):
            if cod not in codigos:
                fallos.append(f"[{nombre}] falta el aviso {cod} en {codigos}")
    if "cifras" in at:
        for par in filter(None, at["cifras"].split(",")):
            ruta, _, valor = par.rpartition(":")
            decimales = len(valor.split(".")[1]) if "." in valor else 0
            obtenido = leer_ruta(informe, ruta)
            if not isinstance(obtenido, (int, float)) or round(obtenido, decimales) != round(float(valor), decimales):
                fallos.append(f"[{nombre}] {ruta} = {obtenido}, se esperaba {valor}")


def correr(ogs: str, doc: dict) -> subprocess.CompletedProcess:
    with tempfile.NamedTemporaryFile("w", suffix=".ogw.json", delete=False, encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False)
        ruta = f.name
    try:
        return subprocess.run([ogs, "wall", ruta], capture_output=True, text=True, timeout=300)
    finally:
        Path(ruta).unlink(missing_ok=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ogs", default="target/release/ogs")
    ap.add_argument("--doc", default="docs/muro-anclado.md")
    ap.add_argument("--schema", default="schema/ogw-0.1.schema.json")
    a = ap.parse_args()

    validador = Draft202012Validator(json.loads(Path(a.schema).read_text(encoding="utf-8")))
    texto = Path(a.doc).read_text(encoding="utf-8")
    bloques = MARCA.findall(texto)
    # Los fragmentos pueden citar un ejemplo que aparece después en el documento: se leen todos antes.
    ejemplos: dict[str, dict] = {
        atributos(attrs)["nombre"]: json.loads(cuerpo) for tipo, attrs, cuerpo in bloques if tipo == "ogw-ejemplo"
    }
    fallos: list[str] = []
    n_ej = n_fr = 0

    for tipo, attrs, cuerpo in bloques:
        at = atributos(attrs)
        valor = json.loads(cuerpo)
        if tipo == "ogw-ejemplo":
            n_ej += 1
            nombre = at["nombre"]
            errs = sorted(validador.iter_errors(valor), key=lambda e: list(e.path))
            if errs:
                fallos.append(f"[{nombre}] el esquema lo rechaza: {errs[0].message[:200]}")
            p = correr(a.ogs, valor)
            if p.returncode != 0:
                fallos.append(f"[{nombre}] ogs wall salió con {p.returncode}: {p.stderr.strip()[:300]}")
                continue
            comprobar_informe(nombre, json.loads(p.stdout), at, fallos)
            print(f"ejemplo {nombre}: esquema OK, ogs wall código 0")
        else:
            n_fr += 1
            base = ejemplos.get(at["base"])
            if base is None:
                fallos.append(f"fragmento con base desconocida: {at['base']}")
                continue
            doc = fijar(base, at["ruta"], valor)
            nombre = f"{at['base']}:{at['ruta']}"
            rechaza = bool(list(validador.iter_errors(doc)))
            if (at["esquema"] == "rechaza") != rechaza:
                fallos.append(f"[{nombre}] el esquema {'rechaza' if rechaza else 'acepta'}, se esperaba {at['esquema']}")
            p = correr(a.ogs, doc)
            esp = at["esperado"]
            if esp == "ok":
                if p.returncode != 0:
                    fallos.append(f"[{nombre}] ogs wall salió con {p.returncode}: {p.stderr.strip()[:300]}")
                else:
                    comprobar_informe(nombre, json.loads(p.stdout), at, fallos)
            else:
                sub = esp.split(":", 1)[1].replace("~", " ")
                if p.returncode != 2 or sub not in p.stderr:
                    fallos.append(f"[{nombre}] código {p.returncode}, stderr {p.stderr.strip()[:300]!r}; se esperaba {sub!r}")
            print(f"fragmento {nombre}: ogs wall código {p.returncode}, esquema {'rechaza' if rechaza else 'acepta'}")

    print(f"\n{n_ej} ejemplos y {n_fr} fragmentos")
    if n_ej == 0:
        fallos.append("no se encontró ningún ejemplo marcado")
    for f in fallos:
        print("FALLO:", f)
    print("OK" if not fallos else f"{len(fallos)} fallos")
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
