"""Vuelve a correr todas las sondas `sNN_*.py` de esta carpeta y compara su salida con el `.out.txt` versionado.

Uso (desde cualquier carpeta; TMPDIR apunta al scratch):
    env -u PYTHONPATH -u PYTHONHOME PYTHONDONTWRITEBYTECODE=1 $TMPDIR/oracle-venv/bin/python reproduce.py [--write] [sNN ...]

Sin `--write` solo imprime un diff unificado por sonda (stdout de la sonda frente a su `.out.txt`); con `--write`
reemplaza los `.out.txt` por la salida nueva. Las duraciones («6.5 s», «75 ms por muestra») cambian en cada corrida: se
normalizan antes de comparar, y el `.out.txt` se conserva con su texto original salvo que se escriba.
Termina con código 0 si todas las sondas elegidas dan el mismo texto (salvo duraciones) y 1 si alguna difiere.
"""
import difflib
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TIMING = [
    (re.compile(r"\(\d+(\.\d+)? s\)"), "(T s)"),
    (re.compile(r"\d+(\.\d+)? s \(\d+ ms por muestra"), "T s (T ms por muestra"),
    (re.compile(r"\d+(\.\d+)? s \(\d+ ms"), "T s (T ms"),
    (re.compile(r"\b\d+(\.\d+)? ?(ms|µs|us)\b"), "T ms"),
    (re.compile(r"(?<![\w.])\d+(\.\d+)? s\b"), "T s"),
]


def norm(text: str) -> list[str]:
    out = []
    for line in text.splitlines():
        for rx, rep in TIMING:
            line = rx.sub(rep, line)
        out.append(line.rstrip())
    return out


def main() -> int:
    args = sys.argv[1:]
    write = "--write" in args
    only = [a for a in args if not a.startswith("--")]
    scripts = sorted(f for f in os.listdir(HERE) if re.fullmatch(r"s\d\d_.*\.py", f))
    if only:
        scripts = [s for s in scripts if any(s.startswith(o) for o in only)]
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")}
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    bad = 0
    for s in scripts:
        out_path = os.path.join(HERE, s[:-3] + ".out.txt")
        p = subprocess.run([sys.executable, s], cwd=HERE, env=env, capture_output=True, text=True, timeout=1500)
        new = p.stdout
        if p.returncode != 0:
            print(f"== {s}: ERROR (código {p.returncode})\n{p.stderr[-2000:]}")
            bad += 1
            continue
        old = open(out_path).read() if os.path.exists(out_path) else ""
        diff = list(difflib.unified_diff(norm(old), norm(new), s[:-3] + ".out.txt", "nueva", lineterm="", n=1))
        if diff:
            bad += 1
            print(f"== {s}: DIFIERE")
            print("\n".join(diff))
        else:
            print(f"== {s}: igual")
        if write:
            with open(out_path, "w") as f:
                f.write(new)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
