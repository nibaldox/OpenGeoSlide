# Verificación probabilística (M2, formato v0.9)

Casos, referencias y arnés de las filas de confiabilidad y de la batería de minería del bloque M2. Contrato:
`briefs/09_CONTRATOS_M2.md` (F9.9) con la enmienda **E19a** (E19a.7: criterios; E19a.4: V062). Los casos siguen la forma de
`verification/cases/*.json` (`id`, `title`, `model`, `checks`, `source`); los conteos de checks están en [`INDEX.md`](INDEX.md).

| qué | dónde |
|---|---|
| 26 filas de cSlope (`reliability`) como casos v0.9 | `cases/V0xx-…json` (de `docs/m2/contrato/c2/filas/`) |
| 7 casos de la batería de minería (3 modelos) | `cases/MIN-….json`, modelos en `mining/models.py` |
| referencias de identidad (`ref_prob.py`, CLI v0.7.0) | filas: `docs/m2/contrato/ref/`; minería: `refs/` |
| oráculo de minería (cSlope `0f07e7a`, WASM) | `mining/oracle_out.json`, `mining/run_oracle_docs.mjs` |
| criterios de E19a.7 | `criteria.py` |
| arnés | `run.py` (escribe `REPORT.md` y `report.json`) |
| generadores | `build_cases.py` (filas e `INDEX.md`), `mining/build_mining.py` (minería) |
| pruebas | `test_prob.py` |

## Correr el arnés

```sh
python3 verification/prob/run.py --ogs <binario ogs> [--only V022a,MIN-rajo] [--jobs 4] [--out DIR]
```

- Corre `ogs analyze` por caso y aplica sus `checks`. En Monte Carlo y LHS agrega `store_samples: true` (el SE de β sale de las
  muestras del motor, como en `crates/ogs-core/tests/m2_rows.rs`).
- Con el CLI de la v0.7.0 falla limpio: imprime «el motor no admite version 0.9 (...)», escribe el `REPORT.md` con ese diagnóstico y
  sale con código 2, sin correr nada.
- Código de salida: 0 si todo check vinculante pasa, 1 si alguno falla, 2 si el motor no lee v0.9 o no hay casos.
- `HOLD.json` (junto a `cases/`, opcional): `{"<id>": {"criterion": "…", "cause": "…"}}` retiene un check con su causa; si pasa, la
  retención sobra y falla (XPASS). Hoy no hay retenciones: V023 ya no está retenida desde E19a.2 (`strength_gradient`).

## Criterios (cada check lleva el suyo en `criterion`)

| criterio | regla | vinculante |
|---|---|---|
| `identity` | el motor reproduce `ref_prob.py` con la misma semilla y N: conteos idénticos, la misma causa de las fallidas, las mismas cotas de la PoF (`pof.bounds`), `failures_seen_by` y avisos; en Taylor, `fos.at_model_values` (E19c.2), la lista de `taylor_not_at_mean` con sus momentos efectivos y `failed_evaluations` (E19c.5); la `correlation_achieved` de Pearson y Spearman (E19c.4); μ, σ, β y Φ(−β) a 1e-12 relativo | todos los casos |
| `oracle_taylor` | `\|ours − ref\| ≤ 0,5 % · ref` contra el oráculo (β_LN, y Φ(−β_LN) si el oráculo da ≥ 1e-3) | sí |
| `oracle_mc` | contra la media de 20 semillas del oráculo, `\|ours − ref\| ≤ max(tol_caso, 3·SE_dif)`, `SE_dif = √(SE_ours² + SE_ref²/20)` | sí; informativo en V062 |
| `programs` | distancia al rango de los programas comerciales ≤ `max(tol_caso, 3·SE)` (MC) o `tol_caso` (Taylor) | las 10 filas MC de `FILAS.md` y las 3 filas Taylor con rango (V022a, V022b, V060b, como exige `m2_rows.rs`); informativo en las demás |
| `ref_f92` | banda del esquema de F9.2 medida por C2 (N = 100 000) | V062 (E19a.4) |
| `published` | valor publicado ± `tol_caso` | informativo (V023, V101) |

Ninguna tolerancia se ajusta por caso (E19a.7): un caso que falla se retiene con su causa, no se relaja.

## Batería de minería (F9.9, pata 3)

Tres modelos sintéticos, sin valor publicado, cada uno sobre una superficie circular fija (la crítica de Bishop en la media,
`mining/surfaces.json`), con Taylor y Monte Carlo (N = 10 000, semilla 0) contra el oráculo y contra `ref_prob.py`:

| caso | modelo | variables |
|---|---|---|
| `MIN-rajo-{taylor,mc}` | pared de 100 m, macizo Hoek-Brown (σci 50 MPa, GSI 45, mi 11, D 0,8), napa que sube hacia la cresta y `kh` = 0,05 | GSI, mi (ρ 0,4), σci, D, γ |
| `MIN-botadero-{taylor,mc}` | botadero de 40 m a 36° (c 10 kPa, φ 33°, γ 19) sobre fundación competente | c, φ (ρ −0,5), γ |
| `MIN-relave-{taylor,mc}` | talud de relave de 15 m a 2,5H:1V con Su = 15 kPa en la cresta y gradiente de 1,5 kPa/m | Su, gradiente (ρ 0,5), γ |
| `MIN-rajo-napa-kh-lhs` | el rajo con la napa (uniforme −10 a +2,5 m) y `kh` (triangular 0 a 0,12) como variables, LHS N = 2000, Bishop y Spencer | GSI, mi, napa, kh |

- La napa y `kh` del rajo son valores fijos del documento en los casos con oráculo: cSlope solo varía campos del modelo del material
  (`reliability.rs`). La variante `MIN-rajo-napa-kh-lhs` los varía y solo se compara con `ref_prob.py` (identidad), y de paso ejercita el
  conteo de muestras fallidas por causa (Spencer no converge, `no_lambda_root`, en 232 de las 2000 muestras: 11,6 %), de las cotas de la PoF
  y de `failures_seen_by` (E19b): la PoF de Spencer es 14/1768 = 0,0079 con `bounds` 14/2000 y 246/2000, y la de Bishop sobre el mismo
  círculo, 0,0205.
- El rajo se analiza solo con Bishop: con Spencer el motor no converge (`no_lambda_root`: la guarda de admisibilidad `m_α` de E11b rechaza
  la raíz de λ; `truncated_mass` es solo una nota de corte que va antes en `warnings`, X51) en 1,4 % de las muestras con el círculo de
  Bishop y en 4,1 % con el de Spencer, y el oráculo sí converge; las PoF de los dos no se refieren a las mismas muestras.
- Tolerancias fijadas antes de ver resultados: `tol_caso` de la PoF a 0,10 relativo a la referencia (E19b.5: con PoF de 0,01-0,04 el 0,02
  absoluto de cSlope no discriminaba), 0,04 absoluto en β_LN (el de cSlope); Taylor 0,5 %. Siempre con `max(tol_caso, 3·SE_dif)`.
- Ninguna variable pierde más de 1e-4 de masa contra su dominio: la CDF por variable de F9.2 y el rechazo conjunto de cSlope dan la misma
  ley, de modo que E19a.4 no interviene.

## Regenerar

```sh
export TMPDIR=… ORACLE_SRC=$TMPDIR/cslope-src       # cSlope en 0f07e7a (docs/m2/contrato/c2/oraculo/README.md: comandos y sha256 del WASM)
PY="env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python"
$PY docs/m2/contrato/ref/gen_refs.py                # referencias de las 26 filas (~30 s con 20 procesos)
$PY verification/prob/build_cases.py                # casos de las 26 filas e INDEX.md
$PY verification/prob/mining/build_mining.py        # superficies, referencias, oráculo (~15 min) y casos de minería
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 pytest verification/prob -q
```

`build_cases.py` y `mining/build_mining.py` solo reordenan lo medido; las pruebas comparan `cases/` con lo que regeneran.

## Qué no cubre

- Las pruebas de `test_prob.py` no corren el motor: usan un `ogs` de mentira que contesta con las referencias. El arnés contra el CLI
  integrado (v0.9) se corre aparte con `run.py --ogs <binario>`; no está en `pytest`.
- No convierte los casos externos de Slide2 #28-#36 ni GeoStudio §2.22-2.23 (FILAS.md §8).
- `verification/cases/INDEX.md` y `verification/pending/` no se tocaron: el primero lo genera `import_cslope.py` y sus pruebas lo comparan byte
  a byte; los casos v0.9 no entran en `verification/cases/` (el CLI v0.7.0 y el arnés cruzado no los leen).

Fuente de las filas y del oráculo: cSlope (MIT License, Copyright (c) 2026 Zilan Ciftci), <https://github.com/ZilanCiftci/cslope>, commit `0f07e7a`.
