#!/usr/bin/env python3
"""Valida los ejemplos de los documentos de muro contra su esquema y contra el binario `ogs wall`.

Por omisión valida `docs/muro-anclado.md` (formato 0.1) y `docs/empujes-y-muros.md` (formato 0.2). El esquema de cada
bloque es el de su `"version"`: `0.1` → `schema/ogw-0.1.schema.json`; `0.2` → `schema/ogw-0.2.schema.json`; `0.3` →
`schema/ogw-0.3.schema.json` (`anchored_wall`, contrato MB3).

Uso (desde la raíz del repositorio, con el binario compilado: `cargo build --release -p ogs-cli`):

    env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema \\
        python docs/tools/validar_ejemplos_muro.py [--ogs target/release/ogs] [--doc RUTA ...]

El documento marca cada ejemplo con un comentario HTML justo antes del bloque ```json:

    <!-- ogw-ejemplo nombre=<id> -->
        Documento completo. Debe validar contra el esquema y `ogs wall` debe salir con código 0. Opcional:
        `avisos=<codigo>,<codigo>`: cada código debe estar en `warnings` del informe.
        `cifras=<ruta>:<valor>,…`: el número del informe en `<ruta>` (a.b.0.c; índices en listas), redondeado a los
        decimales que tiene `<valor>`, debe ser `<valor>`. Así las tablas de cifras del documento se comprueban.
        `publicados=<ruta>:<valor>:<tolerancia>,…`: el número del informe en `<ruta>` debe estar a una distancia
        relativa `<tolerancia>` de `<valor>` (la cifra publicada, con la tolerancia de la guía o del libro).
        Una ruta puede sumar dos salidas con `+` (`a.b+c.d`), para magnitudes que son suma de dos campos.

    <!-- ogw-fragmento base=<id> ruta=<a.b.0.c> esperado=ok|error:<subcadena> esquema=acepta|rechaza -->
        Reemplaza el valor de `ruta` en el ejemplo `base` por el JSON del bloque (una lista usa índices) y lo
        corre. `esperado=ok`: `ogs wall` sale con código 0 (y valen `avisos=` y `cifras=`, con el mismo sentido que
        en `ogw-ejemplo`). `esperado=error:<subcadena>`: sale con código 2 y stderr contiene la subcadena (use `~`
        en lugar de espacio). `esquema=` es lo que debe decir el esquema (`rechaza` = hay errores), el de la versión
        del documento resultante.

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

REPO = Path(__file__).resolve().parents[2]
DOCS_POR_OMISION = [REPO / "docs" / "muro-anclado.md", REPO / "docs" / "empujes-y-muros.md"]
ESQUEMAS = {
    "0.1": REPO / "schema" / "ogw-0.1.schema.json",
    "0.2": REPO / "schema" / "ogw-0.2.schema.json",
    "0.3": REPO / "schema" / "ogw-0.3.schema.json",
}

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


def leer_valor(informe, ruta: str):
    """Una ruta, o la suma de varias si lleva `+`."""
    total = 0.0
    for parte in ruta.split("+"):
        valor = leer_ruta(informe, parte)
        if not isinstance(valor, (int, float)):
            return None
        total += valor
    return total


def comprobar_informe(nombre: str, informe: dict, at: dict[str, str], fallos: list[str]) -> None:
    """`avisos=`, `cifras=` y `publicados=` sobre el informe de `ogs wall`."""
    if "avisos" in at:
        codigos = [w["code"] for w in informe["warnings"]]
        for cod in filter(None, at["avisos"].split(",")):
            if cod not in codigos:
                fallos.append(f"[{nombre}] falta el aviso {cod} en {codigos}")
    if "cifras" in at:
        for par in filter(None, at["cifras"].split(",")):
            ruta, _, valor = par.rpartition(":")
            decimales = len(valor.split(".")[1]) if "." in valor else 0
            obtenido = leer_valor(informe, ruta)
            if not isinstance(obtenido, (int, float)) or round(obtenido, decimales) != round(float(valor), decimales):
                fallos.append(f"[{nombre}] {ruta} = {obtenido}, se esperaba {valor}")
    if "publicados" in at:
        for par in filter(None, at["publicados"].split(",")):
            ruta, valor, tolerancia = par.rsplit(":", 2)
            obtenido = leer_valor(informe, ruta)
            v, t = float(valor), float(tolerancia)
            if not isinstance(obtenido, (int, float)) or abs(obtenido - v) > t * abs(v):
                fallos.append(
                    f"[{nombre}] {ruta} = {obtenido}, publicado {valor} con tolerancia relativa {tolerancia}"
                )


def correr(ogs: str, doc: dict) -> subprocess.CompletedProcess:
    with tempfile.NamedTemporaryFile("w", suffix=".ogw.json", delete=False, encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False)
        ruta = f.name
    try:
        return subprocess.run([ogs, "wall", ruta], capture_output=True, text=True, timeout=300)
    finally:
        Path(ruta).unlink(missing_ok=True)


def validador_de(doc: dict, validadores: dict[str, Draft202012Validator]) -> Draft202012Validator:
    """El esquema de la versión del documento; un valor desconocido se valida con el de la 0.2 (lo rechaza)."""
    return validadores.get(str(doc.get("version")), validadores["0.2"])


def validar_documento(ruta: Path, ogs: str, validadores: dict[str, Draft202012Validator]) -> tuple[int, int, list[str]]:
    texto = ruta.read_text(encoding="utf-8")
    bloques = MARCA.findall(texto)
    # Los fragmentos pueden citar un ejemplo que aparece después en el documento: se leen todos antes.
    ejemplos: dict[str, dict] = {
        atributos(attrs)["nombre"]: json.loads(cuerpo) for tipo, attrs, cuerpo in bloques if tipo == "ogw-ejemplo"
    }
    fallos: list[str] = []
    n_ej = n_fr = 0
    doc_nombre = ruta.name

    for tipo, attrs, cuerpo in bloques:
        at = atributos(attrs)
        valor = json.loads(cuerpo)
        if tipo == "ogw-ejemplo":
            n_ej += 1
            nombre = at["nombre"]
            errs = sorted(validador_de(valor, validadores).iter_errors(valor), key=lambda e: list(e.path))
            if errs:
                fallos.append(f"[{doc_nombre}:{nombre}] el esquema lo rechaza: {errs[0].message[:200]}")
            p = correr(ogs, valor)
            if p.returncode != 0:
                fallos.append(f"[{doc_nombre}:{nombre}] ogs wall salió con {p.returncode}: {p.stderr.strip()[:300]}")
                continue
            comprobar_informe(f"{doc_nombre}:{nombre}", json.loads(p.stdout), at, fallos)
            print(f"ejemplo {nombre}: esquema OK, ogs wall código 0")
        else:
            n_fr += 1
            base = ejemplos.get(at["base"])
            if base is None:
                fallos.append(f"fragmento con base desconocida: {at['base']}")
                continue
            doc = fijar(base, at["ruta"], valor)
            nombre = f"{doc_nombre}:{at['base']}:{at['ruta']}"
            rechaza = bool(list(validador_de(doc, validadores).iter_errors(doc)))
            if (at["esquema"] == "rechaza") != rechaza:
                fallos.append(f"[{nombre}] el esquema {'rechaza' if rechaza else 'acepta'}, se esperaba {at['esquema']}")
            p = correr(ogs, doc)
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

    print(f"\n{doc_nombre}: {n_ej} ejemplos y {n_fr} fragmentos")
    if n_ej == 0:
        fallos.append(f"[{doc_nombre}] no se encontró ningún ejemplo marcado")
    return n_ej, n_fr, fallos


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ogs", default="target/release/ogs")
    ap.add_argument(
        "--doc",
        action="append",
        type=Path,
        help="documento a validar (se puede repetir). Por omisión, los dos: docs/muro-anclado.md y docs/empujes-y-muros.md.",
    )
    a = ap.parse_args()
    docs = a.doc or DOCS_POR_OMISION

    validadores = {
        version: Draft202012Validator(json.loads(ruta.read_text(encoding="utf-8")))
        for version, ruta in ESQUEMAS.items()
    }
    fallos: list[str] = []
    for doc in docs:
        _, _, f = validar_documento(doc, a.ogs, validadores)
        fallos += f

    for f in fallos:
        print("FALLO:", f)
    print("OK" if not fallos else f"{len(fallos)} fallos")
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
