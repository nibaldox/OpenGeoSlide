# Arnés del oráculo cSlope (M2-C2)

Oráculo de confiabilidad: el WASM versionado de cSlope en el commit `0f07e7a7a0dc9330f70730f46d51f663bd9ce9ad`
(no el wheel `cslope 0.1.0`, 51 commits más viejo). Reproduce las 26 filas de `reliability` de
`packages/website/src/content/generated/verification.json` (19 entradas) a 4 decimales.

| objeto | sha256 |
|---|---|
| `packages/engine/src/wasm/cslope_wasm_bg.wasm` (3 383 330 bytes) | `90c1a27b99db8afb1d8969dcbc6ce0bea35d9ba5028eb9d09950ddc0920c5905` |
| `packages/engine/src/wasm/cslope_wasm.js` | `b01c4e9372a25b39896eeb796fde524db9a727c88d4091c0e90126f1b4caa93d` |

`BUILD-INFO.json` del WASM: rustc 1.97.0, wasm-bindgen 0.2.130, flavour `product`.

## Comandos (Node v22.23.0; probado así)

```sh
export ORACLE_SRC=$TMPDIR/cslope-src            # checkout de cSlope en 0f07e7a
git -C $ORACLE_SRC rev-parse HEAD               # 0f07e7a7a0dc9330f70730f46d51f663bd9ce9ad
sha256sum $ORACLE_SRC/packages/engine/src/wasm/cslope_wasm_bg.wasm      # el de la tabla
cd docs/m2/contrato/c2/oraculo
node run_oracle.mjs --out oraculo_out.json      # ~9 s: 19 entradas, 10 000 muestras, semilla 1 (la de cSlope)
env -u PYTHONPATH -u PYTHONHOME python3 check_verification.py oraculo_out.json   # 26 filas, 0 difieren
```

Salida esperada de la última línea: `26 filas, 0 difieren`.

## Archivos

- `cases.json`: las 19 entradas de `reliability-cases.ts` (definición cSlope, variables, correlaciones, `samples`, `seed`,
  checks con su fuente y tolerancia). Se regenera con `ORACLE_SRC=… python3 parse_cases.py` (idéntico al de X47).
- `run_oracle.mjs`: carga el WASM y corre cada entrada como `runReliabilityCase` (`cases.ts:269-300`):
  `VERIFICATION_OPTIONS` (slices 50, iterations 1000, refinedIterations 1000, tolerance 0.001) + opciones del caso;
  Spencer → Morgenstern-Price con función constante; Taylor con `search: false`; MC con la semilla del caso.
  Banderas: `--rows`, `--seeds` (varias semillas), `--samples N`, `--trunc off` (ver abajo), `--dump` (FS de cada muestra).
- `check_verification.py`: compara con `verification.json`.
- `oraculo_out.json`: salida de la corrida anterior (semilla 1).
- `trunc/` y `semillas/`: salidas de las mediciones de truncamiento y de dispersión por semilla (ver `../FILAS.md`).

## Notas

- La clave de fila no es (id, cantidad): V021a, V022a y V022b aparecen dos veces (Bishop con superficie de «Program A/D»;
  Morgenstern-Price con otra superficie de «Program B»). La posición en `reliability` (0-18) identifica la entrada.
- `--trunc off` pasa `min = -1e308`, `max = 1e308` a cada variable: anula el mínimo 0 y el máximo 89,9° de φ que cSlope
  aplica por omisión (`reliability.rs:803-813`, `NON_NEGATIVE` en 208-216).
- Los scripts no llevan rutas absolutas: `ORACLE_SRC` apunta al checkout.
