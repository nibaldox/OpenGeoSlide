# M2-C2 · Filas de aceptación de confiabilidad y oráculo

Redactor M2-C2. Evidencia medida, sin código del producto. Todo lo de esta carpeta se regenera con los scripts citados.
Contrato: `briefs/09_CONTRATOS_M2.md` (F9.1-F9.9); regla de conversión y medición del truncamiento: `REGLA_CONVERSION.md`.

## 1. Resumen

- **Oráculo reproducible**: WASM de cSlope `0f07e7a` (sha256 `90c1a27b…c5905`), `oraculo/run_oracle.mjs` + `check_verification.py`
  reproducen las **26 filas** de `verification.json` a 4 decimales (`26 filas, 0 difieren`; ~9 s). `oraculo/README.md`.
- **26 filas convertidas** a v0.9 en `filas/` (una por archivo, clave id·cantidad·método·superficie·fuente): **26 listas, 0 retenidas**
  (V023 entra con `strength_gradient` desde E19a.2). Los 26 modelos base (sin el bloque nuevo, versión 0.8) **corren con el CLI v0.7.0**
  y su FS coincide con el FS en la media del oráculo a ≤ 0,016 % (`validar_base.py` → `filas/BASE_OK.json`).
- **Taylor con ogs** (6 filas Taylor, 2n + 1 corridas del CLI): diferencia con el oráculo **−0,004 % a −0,103 %** → la tolerancia de
  0,5 % de F9.9 **se cumple en las 6** con margen ×5 (peor: V022b, −0,103 %). §5.
- **Truncamiento**: irrelevante en V021/V022 (< 1,5 SE), **decisivo en V062** (β 4,4 con el min = 0 de cSlope y 3,4 sin él). Y la CDF
  por variable de F9.2 difiere del rechazo conjunto de cSlope cuando hay correlación: **4 de las 9 filas V062 caerían fuera de la
  banda del oráculo** (+0,247 a +0,316 en β; V062i dentro por 0,003; E19b.6) con F9.2 tal cual. D2. `REGLA_CONVERSION.md` §3.
- **Criterio probado contra el propio oráculo** (20 semillas): `|v − ref| ≤ max(tol_caso, 3·SE)` lo pasan 20/20 semillas en las 20
  filas MC. El literal «dentro del rango `programs`» lo incumple el oráculo en **17 de 20 filas MC** (0/20 semillas): D3. §4.
- **No hecho** (presupuesto, opcional): casos externos Slide2 #28-#36 y GeoStudio §2.22-2.23 (§8).

## 2. Cómo reproducir

```sh
export ORACLE_SRC=$TMPDIR/cslope-src OGS=~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs
cd docs/m2/contrato/c2
(cd oraculo && node run_oracle.mjs --out oraculo_out.json && env -u PYTHONPATH -u PYTHONHOME python3 check_verification.py oraculo_out.json)
env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python build_filas.py   # filas/*.json (usa shapely)
python3 validar_base.py                                                        # base v0.7.0 corre; FS = oráculo
python3 taylor/taylor_ogs.py && env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python build_filas.py   # Taylor y regenerar
env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python trunc_ogs/muestreo_ogs.py 6,7,8,9,10,11,12,13,14 100000   # ~4 min
env -u PYTHONPATH -u PYTHONHOME python3 se_beta.py <dump20.json>               # SE delta (ver §4.3); `run_oracle.mjs --dump --seeds 0,…,19`
```

## 3. Las 26 filas

Columnas: «oráculo» = valor de cSlope con su semilla 1 (la que publica `verification.json`) y, para MC, `ref` = media de 20 semillas
(0-19; es la referencia del criterio, §4.2); «programs / publicado» = rango `programs` de `verification.json` o, sin él, el valor
publicado (Duncan, Hassan & Wolff); «Taylor ogs» = β (o Φ(−β)) con el CLI v0.7.0 y su diferencia con el oráculo. Bandas del
criterio ya con `tol_caso` y 3·SE; «programs vinc./inf.» = la banda contra `programs` es vinculante o informativa (§4.2).
`σ` en las unidades del campo del material. Cada archivo trae: `clave`, `estado`, `cifra_oraculo`, `programs`, `publicado`,
`fuentes_cslope` (valor y tolerancia de cada check de cSlope), `tol_caso`, `criterio`, `taylor_ogs`, `truncamiento` y `model`
(el `.ogs.json` v0.9 con `analysis.surface` y `analysis.probabilistic` en la forma congelada; MC: `samples` 10 000, `seed` 0).

{{TABLA}}

Notas de las filas:
- «V021a pf-mc Bishop … s2» y «V021a pf-mc MP … sw» son entradas distintas de `reliability-cases.ts` (círculos y «programa de
  referencia» distintos): la clave de X47 (id, cantidad, método, superficie, fuente) las separa.
- Fuentes: `s2` = Slide2 v7.0 (manual 2022), `sw` = SLOPE/W (manual Oct 2022), `pD` = «Program D» (no identificado), `dun` = Duncan
  (2000), `hw` = Hassan & Wolff (1999) (X47 §4.4). Las filas con `s2+pD` reúnen dos checks de cSlope en el rango `programs`.
- **V101**: ogs v0.7.0 no admite Bishop sobre polilíneas; se usa el círculo que inscribe la polilínea de cSlope (ver
  `REGLA_CONVERSION.md` §4). FS 1,33392 frente a 1,3340.
- **V023** (activa desde E19a.2): la variable `suRateOfChange` es `strength_gradient` de `undrained`; E19a.2 la admite en F9.0/F9.2.1,
  así que no queda retención (D1 resuelta). El archivo la declara con ese `param`; Taylor con ogs coincide con el oráculo y con Duncan (§5).

## 4. Criterio de F9.9 por fila

### 4.1 Taylor (determinista)
`|ours − ref| ≤ 0,5 % · ref` en β_lognormal (y en Φ(−β_LN) cuando es la cantidad y ref ≥ 1e-3: V023 pf-taylor, 0,187). Además,
contra `programs` (V022a, V022b, V060b) la distancia de `ours` al intervalo debe ser ≤ `tol_caso` (la del check de cSlope: 0,03 /
0,03 / 0,05) y, sin `programs` (V023, V101), contra el valor publicado ± `tol_caso` (0,03 / 0,01 / 0,03), **informativo**.
La lectura literal de F9.9 («dentro del rango de `programs`») es imposible: X47 §3.2 mostró 1 de 23 filas dentro del rango estricto
y el oráculo mismo da V022b 0,8057 frente a 0,798 (+0,96 %, fuera de 0,5 %).

### 4.2 Monte Carlo y LHS
`|ours − ref| ≤ max(tol_caso, 3·SE)`, con `tol_caso` = la tolerancia del check de cSlope de esa cantidad (0,02 en `pof`, 0,04 en β de
Congress St./terraplén, 0,085-0,222 en β de V062), `SE(pof) = √(p(1−p)/n)` y `SE(β)` por el método delta (§4.3), **calculados con
las muestras de ours**. El archivo trae `se_ref` (del oráculo, N = 10 000) y la banda resultante.
- **Referencia = media de 20 semillas del oráculo, no la semilla 1.** Con la semilla 1 la diferencia de dos estimaciones
  independientes tiene SE·√2, y `3·SE` falla por azar el 3,4 % de las veces por fila (≈ 50 % de que alguna de las 20 falle);
  con la media de 20 la cifra baja a 0,3 % por fila. La semilla 1 queda como `valor` (reproduce `verification.json`).
- **Programs.** La banda contra `programs` es la distancia al intervalo ≤ `max(tol_caso, 3·SE)`. Pero el propio oráculo la
  incumple con semillas ≠ 1 en varias filas (sesgo cSlope↔programa ≈ `tol_caso`). **Regla (medida, no ajustada a mano):** vinculante
  si el oráculo la pasa ≥ 19 de 20 semillas; si no, informativa. Resultado: **{{NVINC}} filas con banda `programs` vinculante** (todas las MC con `programs` salvo V021b beta, que el oráculo pasa 18/20,
  y las 9 V062, informativas por D2; de estas, a, b, c, f, h tampoco las pasa el propio oráculo, 14-17/20).
- **V062 (correlación + truncamiento):** `ref_principal = ref_F92` (D2).

Prueba del criterio contra el oráculo (cada una de las 20 semillas debe pasar; `valida_criterio_oraculo.py`):

{{CRIT}}

### 4.3 SE de β por el método delta (validado)
Con n muestras válidas de F, media μ, desviación σ (n−1), asimetría g₁ y curtosis k: Var(μ̂) = σ²/n, Var(σ̂) ≈ σ²(k−1)/(4n),
Cov(μ̂, σ̂) ≈ σ²g₁/(2n); SE(β)² = ∇β' Σ ∇β. Para β_N = (μ−1)/σ: **SE² = (1/n)[1 − β g₁ + β²(k−1)/4]**; para β_LN el gradiente se evalúa
sobre `ln(μ/√(1+V²))/√ln(1+V²)`. Citas: método delta, Casella & Berger (2002), *Statistical Inference*, 2.ª ed., §5.5.4;
momentos muestrales, Cramér (1946), *Mathematical Methods of Statistics*, cap. 27. Implementación `se_beta.py`. **Validación:**
el cociente (desviación real de β_LN entre 20 semillas)/(SE delta medio) es 0,78-1,31 en las 16 filas MC (esperado 1 ± 0,16 con 20
semillas; las 4 filas de 1,30-1,31 son V021a y V022a, Bishop y M-P, que repiten variables entre semillas): la fórmula es correcta y no sesgada.
Para `pof`, SE binomial: 0,0040-0,0044 (N = 10 000, p ≈ 0,2), igual a la desviación entre semillas (0,0039-0,0053).

## 5. Taylor con el CLI de ogs

`taylor/taylor_ogs.py`: 2n + 1 corridas de `ogs analyze` (v0.7.0) por fila sobre la superficie fija, aplicando cada valor al campo del
material (leído del propio archivo de la fila). ΔFᵢ = F(μᵢ+σᵢ) − F(μᵢ−σᵢ), σ_F² = Σ ρᵢⱼ(ΔFᵢ/2)(ΔFⱼ/2), β_N = (μ_F − 1)/σ_F,
β_LN = ln(μ_F/√(1+V²))/√ln(1+V²), Φ(−β) por `erfc`. Ningún paso se recorta (la `friction_angle` de V060b Phase I es 8,5 ± 8,5: el
extremo baja a 0 sin pasarlo).

{{TAYLOR}}

Tolerancia 0,5 % de F9.9: **se cumple en las 6 filas** (peor −0,103 %). Causa de las diferencias: FS en la media (ogs 1,17877 frente a
1,17895 en V022b, −0,015 %) y β_LN, que amplifica ×7 el error relativo de σ_F/μ_F cuando V ≈ 0,18; en V101, 0,004 % de FS por el círculo
frente a la polilínea. **No se cambia la tolerancia.** La PoF de Taylor de V023 (0,18703) coincide con la del oráculo a 0,008 % y con
Duncan (0,18) a 0,007 en valor absoluto.

Nota de coste: 2n + 1 = 5-9 corridas por fila; el CLI v0.7.0 gasta ~2 ms de CPU por evaluación de superficie fija en estos modelos, con el lanzamiento del proceso incluido
(4 000 evaluaciones en 0,7 s con 16 procesos).

## 6. Truncamiento y conversión

Ver `REGLA_CONVERSION.md`. Cifras clave: el `min = 0` por omisión de cSlope cambia β_LN en V062 en −0,35 a −1,33 (y sin él la pof sube hasta 0,015) y en V021 en −0,007; el rechazo conjunto frente a la CDF por variable cambia β_LN en +0,03 a +0,32 en V062 y nada
sin correlación (evaluador: ogs v0.7.0, 100 000 muestras por esquema; el esquema cSlope reproduce al oráculo dentro de 1 SE).

## 7. Decisiones pedidas al coordinador

- **D1 · `strength_gradient` como variable.** V023 (2 filas, Taylor) varía `suRateOfChange` (σ 0,1885 kPa/m ≙ 1,2 psf/ft). F9.0 solo
  admite `undrained_strength` en `undrained`. Opciones: añadir `strength_gradient` (dominio sin límite; sin `ru`) a F9.0/F9.2.1, o dejar
  V023 fuera de v0.9 (las filas quedan «retenidas»). Con la variable, ogs reproduce Duncan: β 0,8889 (cSlope 0,8890; Duncan 0,9), Φ(−β) 0,1870.
- **D2 · Truncamiento con correlación.** F9.2 (CDF por variable, sin rechazo) no reproduce el oráculo ni los programas en V062: el β publicado de Slide2 queda más cerca del esquema A (cSlope) que
  del B en las 9 superficies, y 5/9 filas caen fuera de banda, siempre con B > A. Opciones:
  (a) **mantener F9.2** y aceptar V062 contra `ref_F92` (el valor del esquema B medido con el mismo evaluador; implementado así en los
  archivos, con la banda contra cSlope informativa); (b) cambiar la regla de truncamiento con correlación a rechazo del vector
  conjunto con reintentos indexados `u(seed, k, j, intento)` (sigue siendo determinista por índice, pero el costo por muestra es variable
  y F9.2 deja de ser «sin rechazo»). Recomiendo (a) más una frase en `limitaciones.md`; (b) si el contrato debe poder compararse con
  Slide2/SLOPE/W en V062.
- **D3 · «Dentro del rango `programs`».** Imposible a la letra (el oráculo no lo cumple en 17/20 filas MC ni en Taylor V022b). Propuesta:
  distancia al intervalo ≤ `max(tol_caso, 3·SE)` (MC) o ≤ `tol_caso` (Taylor), vinculante solo cuando el oráculo la pasa ≥ 19/20 semillas,
  informativa en otro caso (regla estructural, ya aplicada en los archivos).
- **D4 · Referencia MC.** Media de 20 semillas del oráculo (`valor_ref`), no la semilla 1 (§4.2). El `verification.json` sigue
  reproduciéndose con la semilla 1.
- **D5 · γsat.** cSlope desplaza `unitWeightSat` con γ; F9.2 no lo dice. Ninguna fila lo ejercita (`unit_weight_sat` nulo en todas).
  Conviene fijarlo en F9.2 («γsat no cambia» o «se desplaza»).
- **D6 · V101 con polilínea.** Si el motor nuevo admitiera Bishop sobre polilíneas, la fila debería usar la polilínea de cSlope; hoy usa
  el círculo equivalente (FS idéntico a 0,004 %).
- **Informativo:** con M-P y V021a el CLI v0.7.0 no converge en 13 de 100 000 muestras (0,013 %; cSlope: 0); `probabilistic_failed_samples`
  salta con > 1 %, o sea no se dispara aquí.

## 8. Casos externos (no hechos)

Slide2 #28-#36 y GeoStudio §2.22-2.23 (X47 §4) quedan sin convertir por presupuesto; las filas V062 (= Slide2 tabla 35.2 y GeoStudio tabla
66) y V101 (= Slide2 tabla 36.2) ya cubren las superficies de Cannon Dam y Li & Lumb. Candidatos de X47 §5 que siguen abiertos: Congress
St. ejemplos 2-4 (`V021c-g`), #34 Cannon Dam no circular, #33 Syncrude (geometría solo en figura).

## 9. Líneas propuestas para el CHANGELOG (no se edita)

- M2-C2: arnés reproducible del oráculo cSlope `0f07e7a` (WASM, sha256 `90c1a27b…`) con las 26 filas de `reliability`; 26 filas v0.9 con criterio F9.9 en `docs/m2/contrato/c2/filas/`.
- M2-C2: regla de conversión de variables de cSlope y efecto medido del truncamiento (min = 0: Δβ −0,35 a −1,33 en V062; CDF frente a rechazo conjunto con correlación: +0,03 a +0,32).
- M2-C2: Taylor con el CLI de ogs v0.7.0 coincide con el oráculo a ≤ 0,10 % en las 6 filas Taylor (tolerancia de F9.9: 0,5 %).
