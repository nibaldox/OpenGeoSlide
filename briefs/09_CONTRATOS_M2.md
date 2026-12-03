# Contrato del bloque M2: probabilidad y sensibilidad (formato `.ogs.json` v0.9)

Normativo. Solo el coordinador lo edita. Los cambios van como enmiendas numeradas **E19a, E19b…** al final; una
enmienda manda sobre el texto anterior, y la regla derogada se marca «derogada por E19x» en su lugar.

Fuentes: exploración `docs/m2/exploracion/X47.md` a `X50.md`; plan maestro
`.hermes/plans/2026-12-02_163607-paridad-slope.md`. Base: `m2-integracion` (= `mb-integracion` `5787fdf9` + la
exploración). El motor de taludes (`crates/ogs-core`) es el de la v0.7.0: base de identidad
`~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`.

Las secciones marcadas **[M2-C]** las completa el redactor M2-C con evidencia medida (sondas en
`docs/m2/contrato/sondas/`) y el coordinador las congela en la enmienda E19a antes de despachar la ola 0. Todo lo demás
es normativo desde ya.

## F9.0 Alcance

Entra en v0.9:
- **Variables aleatorias** (F9.2) sobre: `unit_weight` de cualquier material; `cohesion`, `friction_angle` y `ru` de
  `mohr_coulomb`; `undrained_strength` de `undrained`; `ucs`, `gsi`, `mi` y `disturbance` de `hoek_brown`; el desplazamiento
  vertical uniforme de la línea piezométrica (`water.piezometric_shift`); `analysis.seismic.kh`.
- **Confiabilidad** (F9.4): Monte Carlo, hipercubo latino (LHS) y Taylor (FOSM).
- **Sensibilidad** determinista, una variable a la vez (F9.6).
- Salida nueva `probabilistic` (F9.7), en el motor, el CLI, el WASM, el wheel, la web (panel, resultados, PDF, CSV).

Fuera de v0.9 (`InvalidModel` si se pide; se documenta en `limitaciones.md`): variables sobre `shansep`,
`barton_bandis`, `shear_normal`, juntas, moduladora, residual, refuerzos, cargas y geometría; distribuciones beta,
exponencial y gamma; variabilidad espacial; superficie crítica probabilística; progreso por lotes en la web.

## F9.1 Formato y versión

- Bloque nuevo `analysis.probabilistic`. Él y todos sus campos exigen `"version": "0.9"`; con una versión anterior el
  error nombra el primer campo, con el patrón de la compuerta existente (`docs/formato-ogs-json.md`, «Compuerta de
  versión»). Esquema nuevo `schema/ogs-0.9.schema.json` que acepta todas las versiones anteriores.
- **Identidad:** un documento sin `analysis.probabilistic` (de cualquier versión, también declarado `"0.9"`) da la
  salida de la v0.7.0 byte a byte, con la versión del motor normalizada. La salida nueva se serializa solo si el bloque
  existe.
- Forma (normativa en nombres y semántica; la forma JSON exacta la congela E19a a partir de la propuesta de M2-C):

```json
"probabilistic": {
  "variables": [
    { "id": "c_arcilla", "target": { "material": "arcilla", "param": "cohesion" },
      "dist": "normal", "sd": 4.0, "min": 0.0, "source": "ensayos CD, informe X" },
    { "id": "phi_arcilla", "target": { "material": "arcilla", "param": "friction_angle" },
      "dist": "lognormal", "sd": 2.5 },
    { "id": "napa", "target": { "water": "piezometric_shift" },
      "dist": "uniform", "min": -1.5, "max": 1.0 },
    { "id": "kh", "target": { "seismic": "kh" },
      "dist": "triangular", "min": 0.0, "max": 0.15 }
  ],
  "correlations": [ { "a": "c_arcilla", "b": "phi_arcilla", "rho": -0.5 } ],
  "reliability": { "method": "monte_carlo", "samples": 5000, "seed": 0, "mode": "fixed_surface",
                   "store_samples": false },
  "sensitivity": { "points": 11, "span_sd": 2.0 }
}
```

## F9.2 Variables

- **La media es el valor determinista del modelo.** Una variable no trae su propia media: el valor del campo apuntado
  (`cohesion` del material, el `kh` del análisis, 0 para `piezometric_shift`) es la media de `normal` y `lognormal`, la
  moda de `triangular`, y debe quedar dentro de `[min, max]` en `uniform`. Así, el análisis determinista del mismo
  documento es el análisis en la media. Si el campo apuntado no existe (un `ru` que el material no declara, `kh` sin
  `seismic`), su valor es el por omisión del formato (0); si el formato no tiene uno, `InvalidModel`.
- Distribuciones: `normal {sd}`, `lognormal {sd}` (media y desviación de la variable, no de su logaritmo; exige media
  > 0), `uniform {min, max}`, `triangular {min, max}` (moda = valor del modelo). `sd > 0` finito; `min < max`.
- **Truncamiento exacto por la CDF.** `min` y `max` opcionales y absolutos en `normal` y `lognormal`. Además, cada
  parámetro tiene su dominio físico (F9.2.1), que trunca siempre. La muestra se obtiene por la inversa de la CDF
  restringida: `x = F⁻¹(F(a) + u·(F(b) − F(a)))`, con `[a, b]` la intersección de `[min, max]` y el dominio. Sin rechazo
  ni recorte: no hay masa puntual en los bordes. Si `F(b) − F(a) < 1e-12`, `InvalidModel` («la truncación deja una
  probabilidad nula»). La salida informa la media y la desviación efectivas de cada variable truncada (F9.7).
- **F9.2.1 Dominios:** `unit_weight` (0, ∞); `cohesion` y `undrained_strength` [0, ∞); `friction_angle` [0, 89];
  `ru` [0, 1); `ucs` (0, ∞); `gsi` [5, 100]; `mi` (0, ∞); `disturbance` [0, 1]; `kh` [0, 1); `piezometric_shift` sin
  dominio propio. Un extremo abierto se trunca en el siguiente flotante representable. **[M2-C]** confirma cada dominio
  contra la validación actual del motor (`validate_document` y `strength.rs`) y propone la cita `archivo:línea`.
- `id` único, no vacío; `target` válido y existente (material por `id`); dos variables no pueden apuntar al mismo campo.
  `source` opcional; si falta en alguna variable de material, nota `variables_without_source`.
- Aplicación de una muestra: se copian los parámetros del material afectado, se reemplaza el valor y se vuelve a
  resolver **ese** material con la función existente (`resolve_materials` o su equivalente por material), de modo que
  las leyes derivadas (Hoek-Brown: mb, s, a) salgan de la misma ruta que en el análisis determinista. La línea
  piezométrica se desplaza entera en y (el agua sobre el terreno es agua embalsada automática, como hoy). `kh` reemplaza
  el del caso de carga.

## F9.3 Generador y determinismo

- **Generador de contador**, sin estado compartido: `u(seed, k, j) ∈ (0, 1)` para la muestra `k` y la variable `j`,
  con `SplitMix64` (el de `global.rs`) sobre una mezcla fija de `(seed, k, j, flujo)`. Ninguna muestra depende de `N`,
  del orden de evaluación ni del número de hilos. No se usa ningún crate de aleatoriedad. **[M2-C]** fija la mezcla exacta
  y la conversión a `(0, 1)` (53 bits, sin 0 ni 1) con una sonda que imprima los 5 primeros `u` para `seed = 0`.
- Normal estándar por la inversa: `z = Φ⁻¹(u)` con un algoritmo de doble precisión citado (Wichura AS241 o Acklam con un
  paso de Newton) e implementado en el motor; `Φ` por `erfc` propio. **[M2-C]** elige uno, con la cita y el error máximo.
- Con `parallel`, las muestras se evalúan en paralelo y se reúnen **por índice**; toda suma y todo estadístico se
  acumulan en orden de índice. El resultado es idéntico con y sin `parallel` (bit a bit, como la búsqueda).
- Nativo frente a WASM: mismos conteos (F < 1, fallidas) y estadísticos dentro de 1e-12 relativo. Una muestra con
  `|F − 1| < 1e-12` puede cambiar de lado: se documenta, no se oculta.

## F9.4 Confiabilidad

- `method`: `monte_carlo` | `latin_hypercube` | `taylor`. `samples` (MC y LHS): entero en [10, 100 000], por omisión
  1000. `seed`: `u64`, por omisión 0, siempre en la salida. `mode`: `fixed_surface` (por omisión) | `search_per_sample`.
- **Correlación (cópula gaussiana).** La matriz de correlación de los puntajes normales se arma con los pares dados
  (diagonal 1, el resto 0). Debe ser simétrica definida positiva (Cholesky); si no, `InvalidModel` con los pares.
  - MC: `z = L·ε`, `ε` normales independientes del generador, `u = Φ(z)`, y cada marginal por F9.2.
  - LHS: estratos `u_kj = (π_j(k) + v_kj)/N` con una permutación `π_j` por variable (Fisher-Yates con el generador,
    flujo propio), y, si hay correlación, Iman-Conover sobre los puntajes de van der Waerden para imponer la matriz;
    luego cada marginal por F9.2. Sin correlación, LHS no reordena.
  - Aceptación: la correlación de Pearson de los puntajes normales lograda queda a ±0,02 de la pedida con N ≥ 1000.
- **Modos.** `fixed_surface`: si el documento trae `analysis.surface`, esa superficie; si trae `analysis.search`, la
  superficie crítica de la búsqueda determinista de cada método, calculada una vez con el modelo en la media (la del
  informe determinista). Cada muestra evalúa esa superficie con el mismo método. `search_per_sample`: cada muestra repite
  la búsqueda completa del documento. El motor no pone tope; la web sí (F9.8).
- **Por método.** Cada método de `analysis.methods` se analiza por separado con las mismas muestras.
- **Muestra válida:** estado `Converged`, FS finito y > 0 (la regla de la búsqueda). Las demás son **fallidas**, se
  cuentan por causa (estado y razón del motor) y no entran en el denominador. Si son más del 1 % de N, aviso
  `probabilistic_failed_samples`. Si quedan menos de 2 válidas, el método lleva estado `NotConverged("prob_no_valid_samples")`
  y no informa estadísticos.
- **Estadísticos** sobre las válidas, en orden de índice: media μ, desviación σ (n − 1), mínimo, máximo, percentiles 5,
  50 y 95 (interpolación lineal tipo 7 de Hyndman y Fan), histograma de 30 clases entre mínimo y máximo.
- **PoF primaria por conteo:** `pof = #(F < 1)/n_válidas` (desigualdad estricta), con su intervalo de Wilson al 95 %.
  Con conteo 0, `pof = 0` y la salida da el límite superior `3/n_válidas` (regla de tres) y la nota `pof_zero_count`;
  la web no muestra «0 %» (F9.8). Con 0 < conteo < 10, aviso `pof_few_failures`.
- **Índices:** `beta_normal = (μ − 1)/σ`; `beta_lognormal = ln(μ/√(1+V²))/√ln(1+V²)` con `V = σ/μ`; y la PoF de cada
  uno, `Φ(−β)`, con su etiqueta. Si μ ≤ 0, sin β lognormal (nulo con nota).
- **Taylor (FOSM).** Para cada variable, `F(μᵢ + σᵢ)` y `F(μᵢ − σᵢ)` con las demás en la media (2n + 1 evaluaciones
  sobre la superficie fija; con truncamiento, el paso se recorta al dominio y se usa la diferencia centrada con el paso
  real). `σ_F² = Σᵢ Σⱼ ρᵢⱼ (ΔFᵢ/2)(ΔFⱼ/2)` con `ΔFᵢ = F(μᵢ+σᵢ) − F(μᵢ−σᵢ)`; `μ_F = F(μ)`. Informa `beta_normal`,
  `beta_lognormal` y sus `Φ(−β)`; **no** informa `pof` por conteo. Para `uniform` y `triangular`, σᵢ es la desviación de
  la distribución. Fuentes: Duncan (2000), *J. Geotech. Geoenviron. Eng.* 126(4), ec. (2a)-(2b); USACE ETL 1110-2-588
  (2020). Taylor no usa el generador: es determinista.
- `store_samples: true` agrega a la salida los valores de cada variable y el FS de cada muestra (también las fallidas,
  con su causa).

## F9.5 Costo

- `fixed_surface` reutiliza el modelo preparado: ninguna muestra reconstruye la geometría ni serializa JSON. Meta: el
  costo por muestra no supera 1,5 veces el de una evaluación de superficie fija del mismo método (X49 §3.2), medido en
  el banco del bloque.

## F9.6 Sensibilidad

- `sensitivity: { points, span_sd }` (por omisión 11 y 2,0; `points` impar en [3, 101], `span_sd` en (0, 5]). Para cada
  variable, un barrido de `points` valores equiespaciados entre `max(a, μ − span_sd·σ)` y `min(b, μ + span_sd·σ)` (para
  `uniform` y `triangular`, entre `min` y `max`), con las demás en la media, sobre la superficie de F9.4 (siempre
  `fixed_surface`). Salida por método y variable: los valores, los FS (nulos con su causa cuando no convergen), y el
  resumen de tornado `fos_at_low`, `fos_at_high`, `swing = |alto − bajo|`, ordenado por `swing`. Determinista.

## F9.7 Salida

- `AnalysisReport.probabilistic` (solo si existe el bloque de entrada), con: el eco de las variables con su media y
  desviación nominales y **efectivas** (tras truncar), la matriz de correlación usada, `method`, `mode`, `samples`,
  `seed`, y por método: la superficie usada, `n_valid`, `n_failed` y sus causas, los estadísticos, la PoF con su
  intervalo, los β y sus Φ(−β), el histograma, las notas y avisos, la sensibilidad y, con `store_samples`, las muestras.
  Todo número serializado es finito; un cociente no finito es `InvalidModel` (regla vigente de finitud).
- **[M2-C]** propone los nombres exactos de campos (Rust con `serde`, TS y JSON) a partir del `report.rs` actual, con
  `skip_serializing_if` para la identidad.
- Códigos nuevos (inglés, en la lista de códigos del contrato base cuando la web los incorpore):
  - informativos: `variables_without_source`, `pof_zero_count`, `prob_truncated_variables`;
  - avisos: `probabilistic_failed_samples`, `pof_few_failures`;
  - estado: `prob_no_valid_samples`.

## F9.8 Web, CLI y Python

- **Web** (sin el progreso por lotes, fuera de v0.9):
  - Panel «Probabilidad» en el paso Análisis: variables (material y parámetro, distribución, sd o rango, truncamiento,
    fuente), correlaciones, confiabilidad y sensibilidad; validación local con los mensajes del motor; ayuda por campo.
  - Resultados: tarjeta con PoF (conteo, IC 95 %; con conteo 0, «0 de N muestras: PoF < 3/N»), β normal y lognormal,
    μ y σ del FS, n válidas y fallidas; histograma y CDF del FS con la línea FS = 1; gráfico de sensibilidad y tornado.
  - Informe PDF (sección nueva) y CSV (muestras con `store_samples`, y sensibilidad).
  - `search_per_sample` en la web: tope de 200 muestras, aviso de costo con la estimación (tiempo de una búsqueda × N)
    y «Cancelar» (el `cancel()` existente del cliente).
  - El motor simulado (`mockEngine`) rechaza `analysis.probabilistic` con su mensaje (regla de propagación).
- **CLI:** sin comando nuevo; `ogs analyze` imprime el bloque. **Python:** `analyze` lo devuelve; docstring y versión de
  formato actualizados.

## F9.9 Verificación (tres patas)

1. **Casos publicados:** las filas de confiabilidad de cSlope (`verification.json`, clave `reliability`: 19 entradas,
   26 filas; clave de fila = id, cantidad, método, superficie y fuente) y, si se reconstruyen, Slide2 #28-#36 y
   GeoStudio §2.22-2.23 (X47 §4). **[M2-C]** convierte cada fila a un caso v0.9 y fija su criterio:
   - Taylor (determinista): contra el oráculo, a 0,5 % relativo en β (y en `Φ(−β)` si el valor ≥ 1e-3), y dentro del
     rango de `programs` cuando exista;
   - Monte Carlo y LHS: con `seed` y `samples` fijos en el caso, `|ours − ref| ≤ max(tol_caso, 3·SE)`, con
     `SE(pof) = √(p(1−p)/n)` y `SE(β)` por la fórmula delta (M2-C la escribe y la cita), contra el valor del oráculo y
     contra el rango de `programs`. Ninguna tolerancia se ajusta a mano por caso.
2. **Oráculo:** el WASM versionado de cSlope en `0f07e7a` (X47 §3.1; no el wheel 0.1.0, que es 51 commits más viejo).
   **[M2-C]** deja el arnés reproducible (comando y hash) y sus cifras.
3. **Batería diferencial:** modelos sintéticos de minería (rajo con Hoek-Brown y napa, botadero, relave con Su) en
   Taylor y en MC con N grande contra el oráculo.

Identidades del bloque (pruebas de aceptación del motor):
- **Neutralidad:** sin el bloque, salida idéntica (F9.1).
- **Degenerada:** con todas las `sd` → 1e-12 (o `min = max` ± 1e-9 en uniforme), μ_F igual al FS determinista a 1e-9.
- **Determinismo:** misma salida con y sin `parallel`; misma muestra `k` con N distinto.
- **Taylor = MC en lo lineal:** en un modelo donde F es casi lineal en las variables (c y φ chicas σ), β de Taylor y de MC
  con N = 100 000 coinciden a 2 %.
- **Correlación lograda** (F9.4).
- **Truncamiento exacto:** con `normal` truncada en [μ − σ, μ + σ], ninguna muestra fuera y la media empírica a 3·SE de la
  media teórica de la truncada.
- **Espejo:** el modelo espejado en x da la misma salida probabilística (las variables no dependen de la dirección).

## F9.10 Olas

- **M2-C** (redactor del anexo, Sonnet `xhigh`): sondas y propuestas marcadas [M2-C]; filas de aceptación con su JSON y la
  cifra del oráculo en `docs/m2/contrato/`. No toca código del producto.
- **M2-0** (Sonnet `xhigh`): esquema 0.9, tipos, compuerta de versión, `prob.rs` con `todo!("M2-E1")`/`todo!("M2-E2")`,
  refactor `prepare`/`run_prepared` con identidad probada, prueba RED con las filas; tipos web.
- **Ola 1:** E1 (muestreo: generador, Φ⁻¹, distribuciones truncadas, cópula, LHS e Iman-Conover; módulo puro con sus
  pruebas) ∥ E2 (driver: aplicar muestras, modos, estadísticos, PoF, β, Taylor, sensibilidad, salida) ∥ V1 (casos,
  arnés y batería; fase A sin motor, fase B con el CLI integrado) ∥ W-A (panel e I/O) ∥ W-B (resultados, PDF, CSV).
  Como máximo tres escritores a la vez en la cuenta Anthropic.
- **Cierre:** docs (formato, limitaciones —incluida la frase «No hay aleatoriedad» de `limitaciones.md`—, verificación,
  README), CHANGELOG del coordinador, revisión adversarial (agy Gemini: A matemática/datos, B propagación; Terra: C
  ingeniero que firma), correcciones, release propuesta 0.9.0 tras la de MB.

## Enmiendas

### E19a · Cierre del anexo M2-C (C1 referencia y tipos, C2 filas y oráculo)

Evidencia: `docs/m2/contrato/c1/PROPUESTA.md` (con `ref_prob.py`, sondas `s01`-`s11` y sus `.out.txt`, `tipos_check.py`,
`schema_check.py`) y `docs/m2/contrato/c2/FILAS.md` (con el arnés `c2/oraculo/`, las 26 filas `c2/filas/`,
`REGLA_CONVERSION.md`, `taylor/` y `trunc_ogs/`). El coordinador volvió a correr el arnés: 26 filas, 0 difieren de
`verification.json`.

1. **Normativo por referencia.** `PROPUESTA.md` §1 (dominios), §2 (generador, `to_unit`, Φ⁻¹ AS241, Φ por `erfc` de fdlibm),
   §3 (cópula, marginales truncadas con la reflexión, LHS, Iman-Conover, Taylor con pasos recortados, estadísticos con suma
   secuencial y dos pasadas, histograma, Wilson con `z = Φ⁻¹(0,975)`, `truncated` con masa ≥ 1e-6), §4 (SE de β por el
   método delta), §5 (tipos Rust, TS y fragmento de esquema), §6 (textos E-01 a E-22, su orden y los códigos) y §7
   (`prepare`/`run_prepared`, `Prepared`, `resolve_one`) son texto del contrato, con los cambios de los puntos 2 a 9. Ante
   una diferencia entre `PROPUESTA.md` y `ref_prob.py`, manda `ref_prob.py` salvo que esta enmienda diga otra cosa: es la
   especificación ejecutable.
2. **Alcance (manda sobre F9.0 y F9.2.1).** Se agrega `strength_gradient` de `undrained` como parámetro (dominio sin
   restricción de signo; con `lognormal` rige E-12). El texto de E-07 lista los diez parámetros. `unit_weight` vale en
   todo modelo de material; `ru` solo en `mohr_coulomb`. `gsi` tiene dominio [0, 100] (`strength.rs:636`). Con
   `strength_state: "residual"`, `cohesion` y `friction_angle` apuntan al par que usa el análisis (el residual).
3. **γ y γsat (C2-D5; rechaza la decisión 3 de C1).** Si el material declara `unit_weight_sat`, una variable sobre
   `unit_weight` desplaza `unit_weight_sat` en la misma cantidad (convención de cSlope); si el desplazado queda ≤ 0, la
   muestra es fallida con la causa `invalid_unit_weight_sat`.
4. **Truncamiento con correlación (C2-D2).** Se mantiene la CDF exacta por variable sobre la cópula gaussiana (F9.2). No es
   el rechazo conjunto de cSlope: con correlación y truncamiento a la vez difieren (β lognormal +0,03 a +0,32 en 5 de las 9
   filas V062). `limitaciones.md` lo dice con esas cifras. Para esas filas la referencia vinculante es la del esquema F9.2
   (punto 7) y la banda de cSlope es informativa.
5. **Correlación lograda (manda sobre F9.4).** LHS: `|ρ̂ − ρ| ≤ 0,02` con N ≥ 1000. Monte Carlo:
   `|ρ̂ − ρ| ≤ 3,5·(1 − ρ²)/√N`.
6. **Identidades (manda sobre F9.9).** «La misma muestra `k` con N distinto» vale solo para Monte Carlo. Taylor no
   tiene muestras.
7. **Criterios de las filas (C2-D3, C2-D4; manda sobre F9.9.1).**
   - **Identidad con la referencia (vinculante en todas las filas):** el motor reproduce `ref_prob.py` con la misma
     semilla y N: conteos idénticos (válidas, fallidas, F < 1) y μ, σ, β y Φ(−β) a 1e-12 relativo (1e-15 absoluto cerca de
     0). Las cifras de referencia de cada fila las genera V1 con `ref_prob.py` y quedan versionadas junto a la fila.
   - **Taylor:** además, a 0,5 % relativo en β del oráculo.
   - **Monte Carlo y LHS contra el oráculo:** la referencia es la **media de 20 semillas** del oráculo (0-19, ya medidas
     en `c2/oraculo/`), con `|ours − ref| ≤ max(tol_caso, 3·SE_dif)`, `SE_dif = √(SE_ours² + SE_ref²/20)` y los SE del
     punto 1 (§4). En V062 esta comparación es informativa (punto 4).
   - **Rango `programs`:** vinculante solo en las filas donde el oráculo lo cumple en ≥ 19 de las 20 semillas (10 filas,
     listadas en `FILAS.md`); en las demás, informativo.
   - Ninguna tolerancia se ajusta a mano por fila. Una fila que falle se retiene con su causa (`HOLD.json`), no se relaja.
8. **V101 y V023.** V101 se corre sobre el círculo crítico de Bishop (4,0531; 19,4212; 14,4523), porque el motor no admite
   Bishop sobre una polilínea fija (E13f); su comparación es con el oráculo en ese mismo círculo, no con 2,336. V023 entra
   con `strength_gradient` (punto 2).
9. **Decisiones de C1 adoptadas tal cual:** 4, 5 (con el punto 5), 6, 7, 8 (`seed` en [0, 2⁵³ − 1]), 9, 10, 11, 12 (código
   informativo nuevo `prob_constant_fos`), 13, 14, 15 (fdlibm en `prob.rs` y una línea en `NOTICE`), 16, 17
   (`PreparedModel: Clone`, clon por muestra, medido contra el 1,5× de F9.5), 18, 19, 20 (la causa de una fallida sale de
   `MethodResult.message`), 21 y 22.
10. **Objetos de opciones solo como mapa.** Todo objeto nuevo (`probabilistic`, cada variable, `target`, correlación,
    `reliability`, `sensitivity`) se deserializa con un visitante que solo acepta mapas: `[]` y un arreglo posicional se
    rechazan, con pruebas (regla vigente de `slope-stability-lem-engine`, «Strict input»).

### E19b · Muestras fallidas en la cola débil (X51) y correcciones de cierre de la ola 1

Evidencia: `docs/m2/exploracion/X51.md` y la corrida del coordinador de `verification/prob/cases/MIN-rajo-napa-kh-lhs.json`
con el CLI integrado (`0c1ce53e`). Con las mismas 2000 muestras LHS y el mismo círculo: Bishop, 2000 válidas, PoF 41/2000
= 0,0205, FS mínimo 0,788, β lognormal 2,18; Spencer, 1768 válidas y **232 fallidas** (`no_lambda_root`), PoF 14/1768 =
0,0079, FS mínimo 0,942, β lognormal 2,53. Las fallidas de Spencer son las muestras débiles (GSI, σci bajos; D, γ altos):
la guarda de admisibilidad `m_α` (E11b) rechaza la raíz de λ, y cSlope converge en ellas con FS 0,79-1,19. Excluirlas del
denominador (F9.4) da una PoF menor y un β mayor que los reales, del lado inseguro. El motor no cambia (relajar `m_α` ya
dio raíces espurias, M1-BB-02); cambia lo que se informa.

1. **Cotas de la PoF con fallidas (manda sobre F9.4 y F9.7).** Con `n_failed > 0`, cada método de Monte Carlo y LHS
   informa además `pof.bounds = { low, high }` con `low = #(F < 1)/N` (fallidas como seguras) y
   `high = (#(F < 1) + n_failed)/N` (fallidas como fallas), N = muestras pedidas. Sin fallidas el campo no se serializa.
   La PoF primaria sigue siendo la de F9.4.
2. **Lo que ven los otros métodos.** Si el documento analiza más de un método, cada método con fallidas informa
   `failures_seen_by`: por cada otro método, `{ method, n_converged, n_below_one }` = de las muestras fallidas de este
   método, cuántas convergieron en el otro y en cuántas de ellas el otro dio F < 1. Sin fallidas, o con un solo método,
   no se serializa. (En el caso del rajo: de las 232 fallidas de Spencer, cuántas dan F < 1 con Bishop.)
3. **Aviso `pof_failed_sensitive`** (aviso, en la lista de F9.7): cuando `n_failed > 0` y `bounds.high ≥ 2·pof` (o
   `pof = 0`), es decir, cuando contar las fallidas como fallas podría al menos duplicar la PoF. Texto en la web: «Las
   muestras que no convergieron podrían cambiar la PoF: entre {low} y {high}. Revise las fallidas o use otro método.»
   La web muestra las cotas junto a la PoF siempre que existan (F9.8). Taylor no cambia.
4. **Causa de la fallida en la referencia.** `ref_prob.py` toma la causa del estado del método (lo que el motor serializa
   en `MethodResult.message`, decisión 20 de C1), no `warnings[0]` (que puede ser una nota de corte como
   `truncated_mass`). Se regeneran las referencias afectadas, y la identidad de las filas compara también la causa.
5. **Tolerancia de PoF en los modelos de minería.** `tol_caso` de la PoF Monte Carlo/LHS contra el oráculo pasa de 0,02
   absoluto a 0,10 relativo a la referencia, con `max(tol_caso, 3·SE_dif)` (punto 7 de E19a). Con PoF de 0,01-0,04 el
   0,02 absoluto no discriminaba. Se fija antes de volver a correr; si un caso falla, se retiene con su causa.
6. **Cifras de E19a.4, corregidas** (manda sobre E19a.4, `FILAS.md` y `REGLA_CONVERSION.md`). Con truncamiento y
   correlación a la vez, el β lognormal de F9.2 supera al de cSlope en +0,035 a +0,316 en las 9 filas V062. Con las
   columnas de la tabla de `REGLA_CONVERSION.md` §3.2, 4 quedan fuera de `max(tol_caso, 3·SE)` (a, d, e y h, de +0,247 a
   +0,316) y V062i queda dentro por 0,003 (+0,145 frente a 0,148); el «5 de 9» del texto de C2 contaba V062i.
   `limitaciones.md` usa estas cifras.
7. **Spencer en el rajo.** `limitaciones.md` documenta el caso con el texto de X51 §5, más el efecto en la PoF del punto 1
   con las cifras de esta enmienda. La comparación del rajo con cSlope sigue solo con Bishop; la variante
   `MIN-rajo-napa-kh-lhs` conserva Spencer y sus fallidas, que ahora se comparan también por causa.

### E19c · Correcciones de la revisión RM2, lente N (números del motor)

Evidencia: `docs/reviews/RM2_N.md` (Terra, NO APTO: 2 ALTA, 2 MEDIA, 2 BAJA; scripts en la carpeta de la lente). Manda
sobre F9.2, F9.4, F9.7, E19a y E19b donde los toque.

1. **Lo que es el análisis determinista (corrige F9.2).** El documento se analiza en los **valores del modelo**. Son la
   media solo en `normal` y `lognormal` sin truncamiento; en `triangular` son la moda, en `uniform` un punto del rango, y
   con truncamiento la media efectiva es otra (F9.7 la informa). La frase «el análisis determinista es el análisis en la
   media» se reemplaza por esta en el contrato, `formato-ogs-json.md`, `limitaciones.md`, la ayuda de la web y el PDF.
2. **Taylor es el método de Duncan (2000), y lo dice** (R-N-01, R-N-06). Se mantiene: evaluación en los valores del
   modelo (valores más probables, Duncan ec. 2a-2b) con la σ nominal (o la de la distribución en `uniform` y
   `triangular`), paso recortado al dominio. Así se conserva la comparación con cSlope y con lo publicado (V022a/b, V060b,
   V023, V101). Cambia lo que se informa:
   - el centro de Taylor se rotula «FS en los valores del modelo» (en el JSON, `fos.mean` de Taylor pasa a
     `fos.at_model_values`; MC y LHS conservan `fos.mean`);
   - aviso nuevo **`taylor_not_at_mean`** cuando alguna variable tiene media efectiva distinta del valor del modelo en más
     de 0,05·σ efectiva, o σ efectiva menor que 0,9·σ nominal (truncamiento o marginal asimétrica). Texto: «Taylor evalúa
     en los valores del modelo con las desviaciones nominales (Duncan 2000). En {variables}, la distribución que se
     muestrea tiene otra media o desviación (truncamiento o distribución asimétrica): su β y su Φ(−β) pueden diferir
     mucho de los de Monte Carlo o LHS. Use Monte Carlo o LHS.» Lleva la lista de variables con su media y σ efectivas.
3. **Momentos efectivos estables** (R-N-02, manda sobre F9.7). `effective_mean` y `effective_sd` de cada marginal
   truncada se calculan con fórmulas estables (normal: en coordenadas estandarizadas con razones de Mills/`erfcx`;
   lognormal: en el espacio del logaritmo; triangular y uniforme: en coordenadas centradas). Prueba contra scipy o
   cuadratura de alta precisión en ventanas de ancho relativo 1e-2 a 1e-7 y en colas lejanas (|z| hasta 30): error
   relativo ≤ 1e-9 en la media y ≤ 1e-6 en la σ.
4. **Correlación: semántica y lo logrado** (R-N-03). ρ es la correlación entre los **puntajes normales** de la cópula
   gaussiana (como en E19a), no Pearson de los valores físicos. Para Monte Carlo y LHS la salida agrega
   `correlation_achieved: { pearson, spearman }` (matrices sobre todas las muestras físicas, válidas o no: es una
   propiedad de la entrada), y la documentación y la web lo explican con el ejemplo de la lente
   (ρ = −0,9 con truncamiento da Pearson −0,84). Sin correlaciones declaradas, el campo no se serializa.
5. **Taylor con evaluaciones fallidas** (R-N-04). Si alguna de las 2n + 1 evaluaciones falla, el estado es
   `NotConverged("taylor_evaluation_failed")` (no `prob_no_valid_samples`), con `failures` (causa y recuento) y cuál
   variable y sentido falló.
6. **Lognormal con CV extremo** (R-N-05). Los parámetros del logaritmo se calculan sin desbordar
   (`ln(1 + q²)` como `2·ln q + ln1p(1/q²)` para q grande); si un parámetro intermedio no es finito, `InvalidModel` con el
   texto de E-12 ampliado («… la desviación es demasiado grande para la media»). Prueba con CV de 1e-8 a 1e160.
7. **Wilson con LHS.** El intervalo de Wilson supone ensayos independientes; con LHS es una aproximación (en la práctica
   conservadora, porque LHS reduce la varianza). La documentación y la ayuda de la tarjeta lo dicen; el cálculo no cambia.
8. **Superficie fija frente a la crítica probabilística.** `limitaciones.md` dice con una frase, citando la ayuda de
   Slide2 (análisis «global minimum» frente a «overall slope»), que `fixed_surface` evalúa la superficie crítica
   determinista y no busca la de mayor probabilidad de falla.

### E19d · Correcciones de la revisión RM2, lente U (web, informe y uso) y presentación de E19c

Evidencia: `docs/reviews/RM2_U.md` (Antigravity, APTO CON CORRECCIONES: 1 CRÍTICA, 3 ALTA, 5 MEDIA, 3 BAJA; sondas en la
carpeta de la lente). Manda sobre F9.4, F9.7 y F9.8 donde los toque. Arbitraje: se aceptan los 12 hallazgos.

1. **Informe con `strength` sin `slices`** (R-U-01, crítica). No es de M2: existe desde la v0.6 y está en la v0.7.0
   publicada, también sin bloque probabilístico (rajo Hoek-Brown con Spencer `no_lambda_root`: la web rechazaba el informe
   entero). Lo corrige el coordinador en `mb-integracion` (`normalizeAnalysisReport` repone `slices: []` antes de
   validar) y entra a M2 por la unión de ramas. CHANGELOG: corrección de la v0.7.0.
2. **Conteo 0 en la CDF** (R-U-02). Con `pof.count = 0` ni el gráfico, ni su pie, ni su tabla equivalente, ni el PDF
   dicen «0 %»: el rótulo en FS = 1 es «P(FS < 1) < 3/N = X %» y el pie «En las N muestras ninguna tuvo FS < 1 (cota
   3/N = X %)». Prueba: búsqueda de «= 0 %» y «vale 0 %» en el DOM y en el texto del PDF del caso A del revisor.
3. **Rótulos de FS = 1 dentro del área** (R-U-03). Si el rótulo no cabe a la derecha de la recta, va a la izquierda
   (`text-anchor: end` en SVG, `align: 'right'` en jsPDF); nunca sale del `viewBox` ni de la caja del gráfico en el PDF.
   Prueba geométrica (`getBBox` y `pdftotext -bbox`) con PoF 0 %, 50 %, 99,3 % y 100 % (casos B y B2 del revisor).
4. **Tarjeta sin estadísticos** (R-U-04). Con `prob_no_valid_samples` o `taylor_evaluation_failed`, la tarjeta muestra
   igual muestras válidas y fallidas, las causas (`failures`), `failures_seen_by` y, en Taylor, `failed_evaluations`
   (variable, sentido, causa).
5. **Presentación de E19c** (del motor de M2-E4):
   - Taylor: el centro se rotula «FS en los valores del modelo» (`fos.at_model_values`, `taylor.fos_at_model_values`) en
     la tarjeta, la tabla de Taylor, el PDF y el CSV; nunca «media».
   - Aviso `taylor_not_at_mean`: el texto de E19c.2 con la lista de variables y su media y σ efectivas, en la tarjeta y
     el PDF.
   - `correlation_achieved`: en la tarjeta (detalle plegable) y el PDF, una tabla por par declarado con ρ declarado
     (latente), Pearson y Spearman logrados, y la frase de E19c.4.
   - E-12b en la validación local, con el texto del motor (paridad E-01..E-22 y E-12b; fijación `prob_errors_s10.json`).
6. **Panel: valor del modelo, media y CV** (R-U-07). El panel muestra «Valor del modelo» (y «(moda)» en triangular) y,
   aparte, la media y la σ de la distribución que se muestrea (con truncamiento, las efectivas de F9.7, que la web
   calcula con la misma fórmula que el motor o pide al motor); el CV usa esa media. En el PDF la columna «Media» de la
   tabla de variables pasa a «Valor del modelo» y se agrega «Media de la distribución» (R-U-11 a).
7. **Nota de método en el PDF** (R-U-11 c y observación 1 de la lente). La sección probabilística del PDF termina con:
   «La PoF se calcula sobre la superficie {fija | buscada en cada muestra}. Con superficie fija, si el mecanismo
   crítico cambia con las variables la PoF puede estar subestimada (véase limitaciones.md). Φ(−β) supone FS normal o
   lognormal y puede diferir de la PoF por conteo.» Tornado del PDF con la columna «Rango evaluado» (valor bajo y alto
   con unidad) (R-U-11 b).
8. **Ids de variable** (observación 2 de la lente). E-04 se amplía: el id no puede estar vacío **ni tener espacios al
   inicio o al final** (texto: «el id de la variable {i} está vacío o tiene espacios al inicio o al final»). Motor
   (`validate.rs`), referencia (`ref_prob.py`), web local y sonda `s10`. Cambia la aceptación de documentos que hoy
   pasan con ids como «   »; no hay versión publicada con M2, así que no rompe archivos de usuarios.
9. **Lo demás, como lo propone la lente:** R-U-05 (`minmax(0, 1fr)` y `min-width: 0`), R-U-06 (validación local antes
   del aviso de costo; «Calcular» deshabilitado y «Cancelar» durante la medición determinista), R-U-08 (sin errores
   duplicados), R-U-09 (textos obsoletos de `limitaciones.md` y `formato-ogs-json.md`; lo que E19c ya corrigió no se
   repite), R-U-10 (`useId` en el patrón), R-U-12 (E-03 fuera de la caja de variables; el diálogo de unidades menciona las
   variables probabilísticas cuando las hay).

### E19e · Correcciones de la revisión de confirmación RM2-F

Evidencia: `docs/reviews/RM2_F.md` (Terra, APTO CON CORRECCIONES: 3 MEDIA; los 18 hallazgos de RM2 cerrados o
confirmados por el coordinador con las sondas de los revisores). Scripts en `$TMPDIR/rm2-F/`. Se aceptan los tres.

1. **σ nominal de la triangular estable** (R-F-01). La σ de la distribución (la que usa Taylor y el aviso de E19c.2) se
   calcula en coordenadas centradas, sin restar cuadrados grandes: con `a = min − moda`, `b = max − moda`,
   `σ² = (a² + b² − a·b) / 18`. Lo mismo para la uniforme (`(max − min)/√12`) y cualquier otra σ nominal que hoy reste
   cuadrados. Prueba: soporte [49,9999999; 50,0000001] con moda 50 da σ 4,0824829e-8 (hoy 0 y `prob_constant_fos`), y
   ventanas de ancho relativo 1e-2 a 1e-9 contra la fórmula en alta precisión (error relativo ≤ 1e-9).
2. **Aviso de hipótesis de distribución en Taylor** (R-F-02). En Taylor, si `max(Φ(−β_N), Φ(−β_LN)) ≥ 1e-3` y
   `|Φ(−β_N) − Φ(−β_LN)| / max(Φ(−β_N), Φ(−β_LN)) > 0,10`, el método trae el aviso **`taylor_distribution_sensitive`**:
   «Las PoF con β normal ({pn}) y con β lognormal ({pl}) difieren en más de 10 %: la forma supuesta de la distribución
   del FS domina el resultado. Taylor no la determina; use Monte Carlo o LHS.» El criterio usa solo cifras del propio
   método (no hay que calibrar nada aparte); los casos de la lente (lognormal CV 0,5 y 0,99: 0,531 frente a 0,625 y
   0,516 frente a 0,677) lo disparan; V101, V022a/b y V023 no deben dispararlo (si alguno lo dispara, se informa y se
   conserva: el aviso no cambia ninguna cifra). En MC y LHS no aplica: la PoF por conteo es la principal.
3. **Presentación de momentos y límites** (R-F-03). En la tarjeta, la tabla de variables, el detalle de
   `taylor_not_at_mean`, el panel y el PDF, una σ positiva nunca se muestra como 0 (cifras significativas o notación
   científica, como el PDF) y dos límites distintos nunca se muestran iguales (se agregan cifras hasta distinguirlos).
   Prueba con las ventanas de ancho relativo 1e-5 a 1e-9 de la lente.
