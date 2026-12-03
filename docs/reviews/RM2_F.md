> Procedencia: revisión de confirmación RM2-F, lente F (Terra gpt-6.1-terra xhigh), solo lectura sobre el clon `rm2f` en `fd3aca64`. Copiado por el coordinador; rutas locales abreviadas.

VEREDICTO: APTO CON CORRECCIONES

La confirmación es **parcial**, no una autorización para firmar ni para liberar sin corregir los hallazgos: se reprodujeron tres problemas de severidad media y quedaron partes sin revisar. No encontré una falla crítica o alta nueva en la cobertura ejecutada. Clon `fd3aca64032f53b8574bae0165705d7c00d95c4e`; evidencia y documentos en `$TMPDIR/rm2-F/`, abreviado **F/**. Los modelos lineales propios adaptan la geometría V001 y usan Bishop en círculo fijo, con `FS = 0.01923983396333851·Su`; no constituyen una validación de todas las geometrías ni métodos.

## Tabla de cierre

«Sí» significa cerrado **en los casos indicados**, no una prueba universal. «Parcial» indica alcance insuficiente o un problema relacionado pendiente. «No» significa **no confirmado en esta revisión**, no necesariamente que la corrección haya fallado.

| Hallazgo | Cerrado (sí/parcial/no) | Modelo y cifra que lo muestra |
|---|---|---|
| R-N-01 · Taylor y truncamiento | Parcial | `normal_49.json`: σ efectiva 0,576965 frente a nominal 10; `taylor_not_at_mean` nombra `su`; Φ normal 0,578301 pese a que todo el soporte tiene FS < 1. La advertencia es correcta, pero véanse R-F-01 y R-F-02. |
| R-N-02 · momentos efectivos | Parcial | `dp_normal`, `dp_log`, `dp_uniform`, `dp_triangular`: cuadratura decimal de 60 dígitos frente al motor; en triangular σ efectiva 1,02062072648e-6 coincide, pero la σ nominal y su presentación tienen R-F-01 y R-F-03. |
| R-N-03 · correlación lograda | Sí | `pair_lhs`: Pearson propio −0,7767838927230197, motor −0,7767838927230222; Spearman propio −0,7875639242852452, motor −0,7875639242852454. También probado MC. |
| R-N-04 · evaluaciones de Taylor fallidas | Sí | `fail_taylor.json`: 2 válidas, 1 fallida, `taylor_evaluation_failed`, `gamma/minus`, `invalid_unit_weight_sat`; tarjeta lo presenta. |
| R-N-05 · lognormal extrema | Parcial | `extreme_mc.json`, CV 1e160: 1000 valores positivos, mínimo 1,9514757770369246e-195, máximo 2,3685510327743634e-117; los 1000 FS fallan y no se informa PoF. E-12b rechaza cociente no finito; no barrí todo el rango. |
| R-N-06 · centro asimétrico de Taylor | Parcial | `uniform_0` y `triangular_0`: `at_model_values=0,9619916981669255`, medias de Su 27,5 y 35; ambos avisan. Persiste el límite de R-F-02 para asimetría sin desplazamiento de momentos. |
| R-U-01 · informe Hoek-Brown | Sí | `caseD`: determinista Bishop 1,9209276326552829 y M-P 1,9769715656402866; Spencer no converge, `strength={"passes":1}`. Chrome acepta informe y PDF, con 7 válidas y 193 fallidas en Spencer probabilístico. |
| R-U-02 · CDF con conteo cero | Parcial | `web_zero`: 0/100; SVG y PDF muestran `P(FS < 1) < 3/100 = 3 %`; no inspeccioné exhaustivamente pie y tabla de todas las variantes. |
| R-U-03 · rótulos fuera | Parcial | `web_all`: 100/100, SVG `[405,207; 483,450]` dentro de ancho 520; PDF `[469,727; 535,142]` pt en página 595,28 pt. No repetí 50 % y 99,3 %. |
| R-U-04 · tarjeta sin estadísticas | Sí | `caseF`: 0 válidas, 20 fallidas, la tarjeta y PDF muestran `invalid_unit_weight_sat`; Taylor fallido muestra 2/1 y sentido. |
| R-U-05 · desborde al desplegar tablas | No | No medí tablas desplegadas a 1440 y 390 px. |
| R-U-06 · validación y medición de costo | Parcial | `io.mjs.log`: `search_per_sample` sin búsqueda: diálogo de costo `false`, corridas extra `0`; no medí ocupación ni cancelación durante una búsqueda válida. |
| R-U-07 · valor, media y CV del panel | Parcial | Uniforme asimétrica: 50 / 27,5 / 15,88 / 57,74 %; triangular: moda 50 / media 35 / σ 12,42 / CV 35,48 %. Cuatro ventanas estrechas pasan en panel; R-F-03 permanece en resultados. |
| R-U-08 · errores duplicados | Sí | `io.mjs.log`: errores de distribución, material y parámetro una vez en el control; las tres listas adicionales están vacías. |
| R-U-09 · documentación obsoleta | No | No hice una auditoría exhaustiva de las frases corregidas. |
| R-U-10 · ids del patrón repetidos | No | No conté ids de histogramas simultáneos. |
| R-U-11 · información del PDF | Parcial | PDF `web_zero` incluye `Rango evaluado` y nota de superficie fija; `normal_49.pdf` rotula el centro de Taylor. No verifiqué todas las unidades y rangos. |
| R-U-12 · ubicación E-03 y diálogo de unidades | Parcial | `units.mjs.log` muestra que el diálogo menciona desviación, mínimo y máximo probabilísticos; no comprobé la ubicación de E-03. |

## Tabla de comprobaciones independientes

| Qué | Cómo: modelo o cálculo | Resultado | Coincide (sí/no) |
|---|---|---|---|
| Identidad lineal y MC | `decimal_probe.py`, N=10000, semilla 31415; SciPy normal físicamente truncada | Máx. residuo `FS−k·Su` 1,1102230246251565e-15; PoF 5749/10000 = 0,5749 frente a exacta 0,5783013201614948 | Sí, compatible con muestreo; no igualdad exacta de conteos |
| LHS y reproducibilidad | `probe_f.py`, N=4000, semilla 713 | PoF 0,57825 frente a 0,5783013201614948; residuo máximo 8,881784197001252e-16; corrida repetida idéntica | Sí |
| Taylor, truncamiento y centro | `normal_49.json`, Su 50 ± 10, soporte [49,51] | `fos.at_model_values=0,9619916981669255`; σ efectiva 0,5769654241546718; aviso `su`; FS máximo 0,981231532130264 y PoF exacta 1 | Sí para el contrato y el aviso; Φ normal 0,578301 no es la PoF real |
| Umbrales de advertencia | `threshold.py`: uniforme a 0,0499 y 0,0501 σ de la media; normal truncada a ambos lados de 0,9 σ | Sin aviso / con aviso; σ 8,999617812193652 avisa y 9,00038208129393 no. Normal 50 ± 1 sin truncamiento apreciable: sin aviso | Sí, para los umbrales contratados |
| Asimetría no detectada por umbrales | `wide_0.5.json`, lognormal sin truncar, CV 0,5 | Φ normal 0,5314916505824709 frente a PoF exacta 0,624841160280952; sin aviso de Taylor | No para una garantía general de aproximación; sí para los umbrales literales. R-F-02 |
| Momentos estrechos en motor | `decimal_probe.py`: integración Simpson en `decimal` de 60 dígitos, 4096 subintervalos, sobre ancho relativo 1e-7 | Normal, lognormal y uniforme: σ ≈ 1,44337567343221e-6; triangular ≈ 1,02062072648362e-6. Error relativo observado de σ efectiva ≤ 1,47e-16 en esos cuatro casos | Sí; no es una cota de error global ni una batería de colas hasta z=30 |
| Cola lognormal aceptada | `dp_lognormal_tail.json`: media nominal 50, σ 50000, ventana [50,55]; cuadratura decimal | Media efectiva 52,44030548453906 y σ 1,4429475756061925, coincidentes con motor a las cifras mostradas | Sí |
| Momentos en panel web | `web_decimal.mjs.log`, cuatro ventanas y cola anterior | Panel muestra σ 0,000001443 para normal/lognormal/uniforme, 0,000001021 para triangular, y 1,443 para cola lognormal | Sí al redondeo visible; no se midió precisión interna completa en Chrome |
| Correlación física MC y LHS | `pair_mc.json`, `pair_lhs.json`, 4000 muestras almacenadas, normal truncada y triangular asimétrica, ρ latente −0,8; NumPy/SciPy | MC Pearson −0,7763323853579435 vs −0,7763323853579415; Spearman −0,7864152416509524 vs −0,7864152416509528. LHS: tabla de cierre | Sí |
| Taylor con falla | `fail_taylor.json`, γsat desplazada bajo cero | `not_converged`, 2/1, causa y dirección visibles en motor y tarjeta | Sí |
| CV extremo y E-12b | `extreme_mc.json`, `e12b.json`; `fail_extra.log` | CV 1e160: 0 valores nulos entre 1000, 0 FS válidos; cociente σ/media desbordado rechazado en CLI y web | Sí en esos casos; sin afirmar igualdad carácter por carácter de E-12b |
| E-04 y Unicode | `parity_web.mjs`: espacio, U+00A0, U+202F, U+3000 al borde y U+200B al borde | CLI y web rechazan los cuatro primeros y aceptan U+200B, que no pertenece a `White_Space` de Rust | Sí para aceptación/rechazo; U+200B es invisible pero no es espacio según esa propiedad |
| CDF y PDF | Modelos propios `web_zero` y `web_all`, Chrome real y `pdftotext -bbox` | Etiquetas de PDF: cero `[360,546;447,514]` pt; 100 % `[469,727;535,142]` pt; ambas en caja CDF `[348,661;547,087]` pt | Sí para los dos casos |
| SI ↔ imperial | Adaptación en F/ de la sonda previa `units.mjs` con 10 variables; Chrome, CLI, guardado y reconversión | μFS 1,7622132407597073 SI / 1,7622132407597066 imperial; βLN 4,991126638430061 / 4,9911266384300585; error relativo máximo de vuelta 1,2126596023639044e-16 | Sí en ese modelo |
| Guardar y reabrir v0.9 | Adaptación de la sonda previa `io.mjs`, 4 variables y correlación | βLN original / guardado CLI / reabierto WASM = 6,8435837688641525; claves probabilísticas preservadas; al quitar bloque versión 0.6 | Sí en ese modelo |

## Tabla de hallazgos nuevos

| ID | Severidad | Archivo:línea | Problema | Por qué afecta | Corrección propuesta | Esfuerzo |
|---|---|---|---|---|---|---|
| R-F-01 | MEDIA | `crates/ogs-core/src/prob/sample.rs:554-557` | La σ **nominal** triangular se obtiene restando cuadrados grandes y cancela, aunque la σ efectiva usa cálculo estable. | Taylor usa la nominal y puede reportar σFS falsa, o `prob_constant_fos` y β nulos para una distribución no constante. El caso extremo requiere una dispersión muy pequeña; por eso no lo clasifico como alto. | Calcular también la σ nominal con distancias centradas respecto de un extremo o la moda; contrastar nominal, efectiva y Taylor en ventanas estrechas y cerca de FS=1. | S |
| R-F-02 | MEDIA | `crates/ogs-core/src/prob/run.rs:1014-1020`; `briefs/09_CONTRATOS_M2.md:320-324` | Los umbrales de media y σ no detectan la asimetría de una lognormal ancha sin truncar. El algoritmo **sí cumple literalmente** E19c.2; el problema es la suficiencia del aviso en el contrato. | Sin aviso específico, Φ normal puede subestimar bastante la PoF exacta aun con FS lineal; Φ lognormal coincide en el caso probado. No son probabilidades por conteo y la hipótesis de distribución importa. | Complementar la nota de hipótesis normal/lognormal con advertencia por asimetría apreciable o recomendar explícitamente MC/LHS; calibrar el criterio antes de fijarlo. | M |
| R-F-03 | MEDIA | `apps/web/src/prob/ProbResults.tsx:116,181-182`; `apps/web/src/prob/format.ts:11-27,93-103` | La tabla y el detalle del aviso redondean σ efectiva positiva a cero; los límites distintos se muestran iguales. | Una distribución no degenerada se presenta como σ=0 y `[50; 50]`, contradiciendo el panel y dificultando auditar el aviso de Taylor. El PDF probado sí conserva la σ en notación científica, aunque también muestra `[50; 50]`. | Usar cifras significativas/notación científica para σ no nula y aumentar precisión de los extremos hasta distinguirlos; probar pantalla y PDF. | S |

### Evidencia ejecutada de los hallazgos

- **R-F-01:** `F/probe_f.py`, `F/dp_triangular.json`, `F/triangular_49_9999999.json`. Ejecutado con `timeout 150s env -u PYTHONPATH -u PYTHONHOME PYTHONDONTWRITEBYTECODE=1 $TMPDIR/oracle-venv/bin/python $TMPDIR/rm2-F/probe_f.py`; salida `F/probe_f.log`. En soporte [49,9999999; 50,0000001], σ analítica y efectiva `4.082482952346923e-08`, σ nominal `0.0`, Taylor `fos.sd=0.0`, `prob_constant_fos`, β nulos. En ancho relativo 1e-7 (`dp_triangular`), σ nominal `1.0300859925600466e-06` frente a σ efectiva/decimal `1.0206207264836165e-06`: diferencia aproximada 0,93 %.
- **R-F-02:** `F/probe_extra.py`, modelos `wide_0.5.json` y `wide_0.99.json`; ejecutado con el intérprete del oráculo, entorno `env -u PYTHONPATH -u PYTHONHOME` y `timeout 100s`; salida `F/probe_extra.log`. Para CV 0,5, Φ normal `0.5314916505824709`, PoF exacta SciPy `0.624841160280952`, Φ lognormal `0.624841160280952`, `warnings=[]`. Para CV 0,99: `0.5159172024273394` frente a `0.6772942466746931`, también sin aviso. Se comparan una aproximación normal y la PoF exacta de la ley lineal, no dos conteos.
- **R-F-03:** `F/lognormal_49_99999.json` y `F/web_probe.mjs`; comando `timeout 255s env -u PYTHONPATH -u PYTHONHOME PYTHONDONTWRITEBYTECODE=1 python3 $TMPDIR/rm2-F/serve_probe.py`. En `F/web_probe.log`, líneas 8–9, el panel muestra σ `0,000005774 kPa`, la tabla `0,0000 kPa` y el aviso `σ 0 kPa`, aunque el motor informa `5.773502693728714e-06`. El PDF independiente `F/dp_log.pdf` conserva σ `1,4434e-6`, pero sus límites son `[50; 50]` para extremos distintos.

## Notas de contrato

1. **Desviación de implementación:** E19c.2 exige la σ de la distribución para triangular; el cálculo nominal cancelado de R-F-01 viola esa intención aunque E19c.3 haya estabilizado los momentos efectivos. La solución corresponde al motor, no a cambiar el criterio para aceptar σ=0.
2. **Presentación:** E19d.5 y .6 exigen mostrar momentos efectivos y su lista. R-F-03 no cambia el número interno, pero la presentación visible lo convierte en cero; parece incorrecta la representación, no el cálculo de momentos.
3. **Límite de práctica del contrato:** E19c.2 usa solo los dos umbrales de momentos. R-F-02 demuestra que pasarlos no acredita que la hipótesis normal del FS sea adecuada. Slide2 también condiciona su índice normal a asumir FS normal[1]; esto respalda tratar Φ normal como aproximación condicionada, no como PoF por conteo. La recomendación de ampliar el aviso es juicio de esta revisión, no una exigencia atribuida a Slide2.
4. La regla de Taylor conserva σ nominal por decisión explícita de E19c.2: las diferencias con MC bajo truncamiento fuerte no son por sí mismas una infracción después de la enmienda. Aun con aviso, no debe confundirse Φ(−β) con el conteo ni con una prueba de seguridad.

## Top 10 por prioridad

Solo se identificaron tres hallazgos nuevos; no se inventan siete adicionales.

1. **R-F-01:** estabilizar σ nominal triangular y su propagación a Taylor.
2. **R-F-03:** evitar que σ positiva y extremos distintos se impriman como cero y un único límite.
3. **R-F-02:** reforzar la advertencia de hipótesis de distribución y comparar con MC/LHS en marginales muy asimétricas.

## Cobertura y límites

- **En vivo:** CLI y Chrome/WASM en puerto 5276; Taylor truncado, uniforme y triangular asimétricas, umbrales en ambos lados, lognormal CV 0,5 y 0,99, falla Taylor, MC extremo, correlaciones MC/LHS y repetición LHS, cuatro marginales de ventana estrecha y una cola lognormal con cuadratura decimal independiente, panel web redondeado, CDF 0/100 y 100/100, PDF medido con `pdftotext -bbox`, tarjeta sin válidas, caso previo Hoek-Brown no convergente, E-04 Unicode, E-12b por aceptación/rechazo, conversión de unidades y round-trip v0.9. Las sondas de unidades e I/O son adaptaciones explícitas de la lente anterior; las sondas numéricas y los dos casos CDF propios están en F/.
- **Solo lectura de código:** fórmulas, validación, puntos de presentación y enmiendas citados. Las conclusiones de R-F tienen reproducción; no declaro un hallazgo solo por inspección.
- **No revisado:** colas hasta |z|=30 y cobertura sistemática de todas las ventanas y magnitudes; precisión completa del cálculo TypeScript más allá del texto redondeado; 50 % y 99,3 % en CDF; tablas desplegadas a 390/1440; cancelación de una búsqueda válida; HTML de todos los histogramas; auditoría integral de documentación; comparación de ejecución serial/paralela, búsqueda por muestra y paridad exacta de todos los mensajes E-12b. `mpmath` no estaba instalado; usé `decimal` a 60 dígitos y SciPy, sin modificar el entorno. La cuadratura Simpson no es una garantía formal de 60 dígitos.
- **Entorno:** el servidor propio se inició y detuvo por PID en cada sonda; el puerto 5276 quedó libre. `git status --porcelain` al final fue vacío; HEAD quedó en `fd3aca64032f53b8574bae0165705d7c00d95c4e`. Los scripts, modelos, registros, PDF e informe están en F/; no se modificó el clon.

## Sources

[1] https://www.rocscience.com/help/slide2/documentation/slide-interpret/probabilistic-analysis/probabilistic-results-overview — Slide2 Probabilistic Results Overview
    > "If one assumes that the distribution of safety factors, after a probabilistic analysis, is NORMALLY distributed, then the following equation is used to calculate the Reliability Index:"
