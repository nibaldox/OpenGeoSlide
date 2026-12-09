# Verificación

Detalle de lo que verifica OpenGeoSlide y cómo reproducirlo. El resumen está en el [README](../README.md#verificación).
Las cifras de esta página se leen de los informes generados (`verification/REPORT.md`,
`verification/differential/REPORT.md`, `bench/RESULTS.md`) y de los índices de `verification/`; donde un número sale de
un recuento propio de una tabla de esos informes, se dice.

## Estado de verificación

| Se compara con | Resultado | Informe |
|---|---|---|
| Valores publicados (182 casos, 376 checks; 29 de ellos promovidos: 20 de F3B y 9 del bloque CM; 20 checks de 7 casos son del bloque M1, véase [abajo](#resistencia-de-roca-y-discontinuidades-v08)) | **376/376** | [`verification/REPORT.md`](../verification/REPORT.md) |
| Valores publicados de F3B (v0.6), de `verification/pending/F3B/` (22 checks en 18 casos) | **20/22** promovidos; V002 (E16u) y V009c (E13k) retenidos, y V105a (`aboveWater`, sin archivo de caso) también en `HOLD.json`; véase [abajo](#casos-promovidos-de-verificationpendingf3b) | ídem |
| cSlope 0.1.0, búsqueda (14 modelos, Bishop y Spencer) | **28/28** | [`verification/differential/REPORT.md`](../verification/differential/REPORT.md) |
| cSlope 0.1.0, superficie fija (los mismos) | **28/28** | ídem |
| cSlope 0.1.0, Fase 3a (D01-D23: M-P, Janbu, no drenado, polilínea) | **71/71** (D03 con M-P cuenta como concordancia: ningún motor encuentra solución) tras E13l-2 y E13l-5; véase [abajo](#batería-diferencial-frente-a-cslope) | ídem |
| cSlope 0.1.0, refuerzos v0.4 (D24-D27) | **12/12** | ídem |
| cSlope 0.1.0, grieta, agua embalsada y pilotes de Ito-Matsui v0.5 (D28-D42) | **58/60** (2 explicados por E15f y E15j-7, ninguna falla abierta; D30 fija se corrigió con E15j-8; véase [abajo](#grieta-de-tracción-agua-embalsada-y-pilotes-de-ito-matsui-v05-d28-a-d42)) | ídem |
| cSlope 0.1.0, Hoek-Brown, SHANSEP y búsqueda no circular v0.6 (F3B-HB-01 a F3B-NC-V034a) | **41/42** (1 explicado por E16t, ninguna falla; véase [abajo](#batería-diferencial-f3b)) | ídem |
| cSlope 0.1.0 como segundo oráculo de los 376 checks | **358/376**: 17 sin dato por conversión no soportada (`COMPOUND-D` y 16 de RocPlane, con su motivo en `REPORT.md`) y V027, donde cSlope no converge | [`verification/REPORT.md`](../verification/REPORT.md) |
| Valores publicados, búsqueda no circular del bloque CM (9 checks de F7.6: V036c, V036d, V039 ×2, V041a, V041b, V051, V098 y V053 con `global`) | **9/9** promovidos y ninguno retenido (`verification/pending/CM/HOLD.json` está vacío); véase [abajo](#búsqueda-global-no-circular-v07) | [`verification/REPORT.md`](../verification/REPORT.md) |
| Búsqueda global no circular v0.7 (compuertas A1 a A10 y A2b de F7.7) | **todas pasan**: V053 1,0103 (banda ≤ 1,0453) con 48 de 48 semillas en la banda; 0 diferencias de identidad en 202 modelos; costo ≤ 3,81 × el circular (en Chrome, 2,83 × en V053 y 1,94 × en S2) | [`verification/global/REPORT.md`](../verification/global/REPORT.md) |
| cSlope 0.1.0, resistencia de roca y discontinuidades v0.8 (18 modelos, 66 checks) | **63/66**, con 3 retenidos (M1-BB-02 con Spencer en el círculo fijo, E18i; M1-CUR-02 con Bishop, por la ley de tracción, E18q §2 quater); véase [abajo](#resistencia-de-roca-y-discontinuidades-v08) | [`verification/differential/README.md`](../verification/differential/README.md) |
| Valores publicados del bloque M1 (V100, RocPlane y *Compound*; 20 checks en 7 casos) | **20/20**; COMPOUND-I retenido en `verification/pending/M1/` (E18f); véase [abajo](#resistencia-de-roca-y-discontinuidades-v08) | [`verification/cases/INDEX.md`](../verification/cases/INDEX.md) |
| Análisis probabilístico v0.9 (33 casos: 26 filas de cSlope y 7 de minería; 120 checks) | **98/98** vinculantes pasan y 0 retenidos; 7 de 22 informativos cumplen (véase [abajo](#análisis-probabilístico-formato-v09)) | `verification/prob/run.py` (escribe `REPORT.md` en `--out`) |
| xslope 1.1.0, columna informativa (no es un juez) | **80/80** concordancias en superficie fija (máximo 0,116 %); la búsqueda va como diagnóstico; véase [abajo](#xslope-110-como-columna-informativa) | [`verification/xslope/REPORT.md`](../verification/xslope/REPORT.md) |
| Muros de contención, `.ogw.json` v0.1 y v0.2 (6 casos publicados o de fuente secundaria, O1, O6, O7, O12, O13 y O14; contraste LEM en S2; regresión de S1) | **Cumple**: todas las cifras publicadas dentro de su tolerancia; LEM frente a EM-4 en S2 a 0,000002 % o menos; 244 pruebas de `ogs-wall` y 152 de Python | [abajo](#muros-de-contención-ogwjson-v01-y-v02) |
| Muro continuo anclado, `.ogw.json` v0.3 (6 casos publicados, 24 comprobaciones; GEC 4 ej. 2 y ap. C como pruebas de la viga; oráculo público 30 de 30) | **Cumple**: las 24 cifras publicadas dentro de su tolerancia (la mayor diferencia es +1,34 %); 578 pruebas de `ogs-wall` y 2817 de `pytest verification` | [abajo](#muro-continuo-anclado-ogwjson-v03) |
| Identidad con la 0.6.0 (salida byte a byte, versión normalizada; base del bloque M1) | **0 diferencias en 228 modelos**; los 4 modelos con campos v0.8 se saltan (y lo mismo con la versión declarada como `"0.8"`) | `verification/tools/identity_vs_baseline.py` |
| Identidad con la 0.4.0 (salida byte a byte, versión normalizada) | **0 diferencias en 180 modelos** (17 modelos v0.6 de `pending/F3B`, aparte) | `verification/tools/identity_vs_baseline.py` |
| Web y `ogs` (ida y vuelta; 438 modelos: 376 checks, 56 diferenciales y 6 de frontera) | **438/438** (4 pruebas pasan); el test calcula el número a partir del índice de casos | `verification/tools/test_web_roundtrip.py` |
| Pruebas automáticas (medidas en el commit de la release 0.7.0; véase «Reproducir» abajo; las del bloque CM, en [`docs/cm/CIERRE_CM.md`](cm/CIERRE_CM.md)) | `ogs-core` **932** pasan, 0 fallan y 3 ignoradas, igual con la característica `parallel`; `ogs-cli` **9**; `pytest verification` **1945** pasan, 1 omitida y 1 falla esperada (xfail, el retenido de la batería M1); wheel `ogs-py` **373** pasan y 2 omitidas; web, `tsc --noEmit` y `pnpm build` sin errores; vitest sin el motor **5592** pasan y 496 omitidas, y con el motor nuevo (`OGS_V07_ENGINE=1 OGS_V08_ENGINE=1`) **6088** pasan y 0 fallan; regresión e2e en Chrome, 68 guiones con **1803 OK** y 0 FAIL | ídem |

## Aceptación: casos publicados

- **376 de 376 checks** publicados cumplen su tolerancia, en **182 casos** (`verification/cases/`): los 327 checks de los
  151 casos anteriores a F3B, los 20 checks de los 16 casos v0.6 promovidos de F3B
  ([abajo](#casos-promovidos-de-verificationpendingf3b)), los 9 checks de los 8 casos del bloque CM
  ([abajo](#casos-promovidos-de-la-búsqueda-global)) y los 20 checks de los 7 casos del bloque M1, v0.8
  ([abajo](#resistencia-de-roca-y-discontinuidades-v08)). El informe
  [`verification/REPORT.md`](../verification/REPORT.md) da ogs 376 OK, 0 fallas, 0 sin dato, 0 no convergidos.
  Test: `cargo test -p ogs-core --test acceptance`. Todo aviso que no sea informativo hace fallar un check (E5).
- **Por versión del formato** (de [`verification/cases/INDEX.md`](../verification/cases/INDEX.md)):

  | Versión | Casos | Checks |
  |---|---:|---:|
  | v0.1 | 49 | 99 |
  | v0.2 (sismo o cargas) | 5 | 13 |
  | v0.3 (no drenado, polilínea, M-P, Janbu) | 53 | 139 |
  | v0.4 (refuerzos, lotes R1 a R4) | 23 | 30 |
  | v0.5 (grieta de tracción, lote F3G; pilotes de Ito-Matsui, lote F3I) | 21 | 46 |
  | v0.6 (Hoek-Brown y búsqueda no circular, lotes F3B y CM) | 23 | 28 |
  | v0.7 (búsqueda global, lote CM) | 1 | 1 |
  | v0.8 (curva τ–σ′n, juntas y moduladora, lote M1) | 7 | 20 |
  | **Total** | **182** | **376** |

  El lote F3G (31 casos, 80 checks) usa la versión mínima de los campos de cada caso: los 17 casos con grieta van en
  v0.5; los 14 con solo agua embalsada, en v0.1 (8 casos, 21 checks) o v0.3 (6 casos, 17 checks). Por eso v0.1 y v0.3
  incluyen casos del lote F3G. Los 4 casos del lote F3I (V013b a V013e, un check cada uno) llevan `lateral_pressure` y
  son v0.5: con los 17 de grieta (42 checks) suman los 21 casos y 46 checks de la fila v0.5.

- **Por método** (recuento de las 376 filas de la tabla de [`verification/REPORT.md`](../verification/REPORT.md), que coincide con los checks de los JSON de `verification/cases/`):

  | Método | Checks |
  |---|---:|
  | Bishop simplificado | 138 |
  | Spencer | 143 |
  | Morgenstern-Price | 49 |
  | Janbu simplificado | 17 |
  | Janbu corregido | 29 |
  | **Total** | **376** |

  Por tipo de superficie, según el recuento de las filas de `REPORT.md`: 186 de búsqueda y 190 de superficie fija. Los
  20 checks de F3B son 18 de búsqueda no circular y los 2 de HAM1, con círculo fijo; los 9 del bloque CM son de búsqueda no
  circular (los 8 casos nuevos suman 9 checks porque V039 tiene 2). Los 20 checks del bloque M1 son 4 de búsqueda (V100, V100-nc y COMPOUND-D) y 16 de superficie fija (los cuatro casos de RocPlane, con sus cuatro métodos).
- De los **53 casos v0.3**, 47 vienen de los lotes 1 y 2 de la importación desde cSlope (`undrained` y `s-f-datum`; polilíneas
  fijas, M-P y Janbu), promovidos desde `verification/pending/F3/` cuando el motor reproduce sus checks. El lote 0
  (todo lo convertible con v0.1 o v0.2) no tiene tope ni selección. El índice declara 122 checks para esos 47 casos, de
  ellos 32 del lote 0, 39 del lote 1 y 51 del lote 2
  ([`pending/F3/INDEX.md`](../verification/pending/F3/INDEX.md)); los otros 6 son del lote F3G.
- **Los 23 casos v0.4** (30 checks) son los lotes R1 a R4 de los refuerzos (`verification/cases/INDEX.md`, sección «Casos
  con refuerzos»); el informe agrega la comparación de las fuerzas cruce por cruce con el oráculo (161 cruces
  emparejados en los 30 checks, 0 sin explicar; con los 3 retenidos eran 165 en 33 checks). **V016b no prueba los refuerzos:** sus tres elementos quedan dentro del círculo, sin
  cruce, y ni ogs ni el oráculo aplican fuerza.
- **El lote F3I** (pilotes de Ito-Matsui, 4 casos y 4 checks, de Bishop con búsqueda; sección «Pilotes de Ito-Matsui» de
  `verification/cases/INDEX.md`) se promovió desde `verification/pending/F3I/` con el motor de E15i: ogs da entre +0,07 %
  y +0,52 % del valor publicado (V013b 1,5412, V013c 1,4374, V013d 1,3317 y V013e 1,2530 frente a 1,54, 1,43, 1,33 y
  1,25), y cSlope entre +0,05 % y +0,49 %. El conversor escribe `diameter` y quita `force`, convierte
  `location: slip_surface` en `slip-surface` y pasa `capacity` a `shearCapacity` y `momentCapacity`; la fuente no trae
  `direction` ni `location`, y se escriben los valores de cSlope (`angle` 0 y `centroid`).
- **El lote F3G** (grieta de tracción y agua embalsada, 31 casos y 80 checks; sección «Grieta de tracción y agua
  embalsada» de `verification/cases/INDEX.md`) se promovió desde `verification/pending/F3G/`. La tolerancia del corpus
  es **relativa**, `|Δ|/publicado ≤ tolerancia`, la misma de los demás casos (E15j-5): X18 la había leído como absoluta y
  había dado por fuera V009b, V087 y V092; con la convención del repositorio V087 y V092 se reproducen y se promueven.
  No se relajó ninguna tolerancia ni se tocó ningún dato.
- **Retenidos:** **19 checks en 13 casos** no cuentan en los 376 y se documentan con su diagnóstico (sin relajar ninguna
  tolerancia). El recuento sale de las 19 entradas de los `HOLD.json` de `verification/pending/` (lote 0: 5, F3: 1, F3R: 3,
  F3G: 6, F3B: 3, CM: 0 y M1: 1; el del lote CM está vacío) y de sus 13 casos distintos (V027, V028, V032a, V068, V035b, V083,
  V009a, V009b, V085, V002-nc, V009c, V105a y COMPOUND-I):
  - V027 y V028 (Bishop, 1 check cada uno) y V068 (Bishop, 1 check): el FS cae dentro de la tolerancia, pero el motor
    emite `negative_effective_normal_major` y la aceptación rechaza ese aviso;
  - V032a (3 checks): la búsqueda halla un mínimo real, más conservador (FS 1,1706 frente a 1,209 a 1,23 publicados),
    que sale de los rangos efectivos;
  - V035b (Bishop, 2 checks) y V083 (Janbu corregido, 1 check): el FS cae dentro de la tolerancia y el motor emite
    `negative_effective_normal_major`. Es una tracción real del modelo, presente también sin refuerzos (FS sin refuerzos
    0,929 y 0,834): en V035b son 4 dovelas normales de 0,133 m con N′ de −2,1 a −30,6 kN y en V083, 12 de 0,126 m. La
    enmienda E14n-1 (sumar las dovelas finas de cruce con sus vecinas, adoptada) no los toca; queda en
    `pending/F3R/HOLD.json` ([`pending/F3R/INDEX.md`](../verification/pending/F3R/INDEX.md),
    [`docs/fase3/r2i1/NOTAS.md`](fase3/r2i1/NOTAS.md) §5). V014 (Janbu corregido, 2 checks) sí era el artefacto de 8
    dovelas finas de cruce y volvió a `verification/cases`;
  - **los 6 de F3G** (E15j-6, `pending/F3G/HOLD.json`, [`pending/F3G/INDEX.md`](../verification/pending/F3G/INDEX.md)):
    - **V085 ×4** (Bishop, Spencer, Janbu simplificado y Janbu corregido): la búsqueda de ogs halla un círculo más crítico
      que el del oráculo (Bishop 1,2947 frente a 1,762 publicado). cSlope evalúa ese mismo círculo en 1,29465 (0,002 %),
      de modo que con superficie fija los dos motores coinciden; la diferencia es de la búsqueda de cSlope, que es
      estocástica y da 1,7591 con 8000 iteraciones y 1,716 con 40 000. La grieta no interviene;
    - **V009a y V009b** (Spencer): el FS cae dentro de la tolerancia (+0,09 % y −1,47 % frente a 1,03 % y 2,26 %), pero
      el motor emite `interslice_shear_exceeds_strength` (E13k) con `r_v` de 3,12 y 5,57, sobre el umbral de 3, y la
      aceptación rechaza todo aviso que no es informativo (E5). No se amplía la lista de avisos informativos.
  - **los 3 de F3B** (`pending/F3B/HOLD.json`, [`pending/F3B/INDEX.md`](../verification/pending/F3B/INDEX.md), 1 check cada
    uno; el detalle está [abajo](#casos-promovidos-de-verificationpendingf3b)):
    - **V002-nc** (Spencer, 0,3864 frente a 0,414): la selección de raíz E12e en una rama con tracción (E16u);
    - **V009c** (Spencer, 1,8669 frente a 1,868): dentro de la tolerancia, pero con `interslice_shear_exceeds_strength`
      (E13k), la misma causa de V009a y V009b;
    - **V105a** (Bishop, 1,2524 frente a 1,285): usa `aboveWater`, fuera del formato v0.6. No tiene archivo de caso en
      `pending/F3B/`, porque el importador no lo escribe.

  Detalle en [`docs/limitaciones.md`](limitaciones.md#checks-retenidos-y-casos-especiales),
  [`pending/lote0/INDEX.md`](../verification/pending/lote0/INDEX.md) y
  [`pending/F3/INDEX.md`](../verification/pending/F3/INDEX.md).
- **Harness frente a cSlope:** cSlope 0.1.0 reproduce **355 de 356** de esos checks; el restante es V027, donde cSlope
  no converge (`REPORT.md`).

## Criterios de la Fase 3a (F3.8)

Cada capacidad nueva tiene su prueba en `crates/ogs-core/tests/`:

| Criterio | Qué comprueba | Prueba |
|---|---|---|
| Neutralidad | un modelo sin campos nuevos da la misma salida en 0.1, 0.2 y 0.3; `undrained` sin gradiente es Mohr-Coulomb con φ = 0, bit a bit; M-P `constant` reproduce a Spencer en los casos y en la batería | `v03_format.rs`, `v03_undrained.rs`, `f3_methods.rs`, `f3_oracle.rs` |
| Equilibrio global | M-P y Spencer: residuo de momento independiente respecto de dos puntos distintos; Janbu: residuo de fuerza horizontal; en un círculo y en una polilínea | `f3_methods.rs`, `f3_polyline.rs` |
| Oráculo | valores de cSlope en V047a (M-P `constant` y `half_sine`, Janbu simplificado y corregido, no drenado con Su constante y con gradiente, polilínea fija) con `|Δ| ≤ 0,1 %` | `f3_oracle.rs` |
| Espejo | x → −x con la dirección invertida da el mismo FS (con f simétrica en M-P) | `f3_oracle.rs`, `f3_polyline.rs`, `v03_undrained.rs` |
| Monotonía | el FS crece con `undrained_strength` y con `strength_gradient > 0` | `v03_undrained.rs` |
| Convergencia geométrica | una polilínea inscrita de N cuerdas tiende al círculo, con orden O(1/N²) | `f3_oracle.rs`, `f3_polyline.rs` |
| Raíz de Janbu y dominio de ξ | menor raíz admisible de F₀; ξ medido sobre el bloque de suelo (D09) | `janbu_root_selection.rs`, `mp_xi_domain.rs` |
| Solución inadmisible | los tres casos de D-1 (polilíneas en V): cierre, momento global, una sola raíz y `r_v` | `d1_spencer_absurd_fs.rs` |

Los valores de referencia del oráculo para V047a están en `briefs/02_CONTRATOS_FASE3.md` (F3.8).

## Paridad entre el editor y el motor, e ida y vuelta de la web

- **Paridad** (E12j): el editor web y `ogs-core` aceptan y rechazan los mismos documentos. La prueba
  `apps/web/src/editor/state/parity.test.ts` ejecuta 51 pruebas (25 contra el binario `ogs` real, con `OGS_BIN`; sin él
  se omiten) y corre en CI sin casos omitidos.
- **Ida y vuelta de la web** (E12g): para **438 modelos** (376 checks de los 182 casos, 56 de la batería diferencial y 6
  de frontera), `openOgsJson` + `saveOgsJson` y luego `ogs analyze` dan el mismo código de salida y la misma salida, bit
  a bit, que el modelo original. Test: `verification/tools/test_web_roundtrip.py` (necesita Node 22 y el binario
  compilado). El número de modelos lo calcula el test a partir del índice de casos.

## Batería diferencial frente a cSlope

Compara ogs con cSlope 0.1.0 en 14 modelos sintéticos de tipo minero y civil (D01-D10 en v0.1; D11-D14 con sismo y
cargas en v0.2), y desde la Fase 3a en nueve modelos v0.3 (D15-D23: D15 a D17 de la Fase 3a y D18 a D23 de la
revisión R10).
Informe: [`verification/differential/REPORT.md`](../verification/differential/REPORT.md); detalle y criterios en
[`verification/differential/README.md`](../verification/differential/README.md).

- **Bishop y Spencer** (14 modelos, 56 checks):
  - búsqueda (`FS_ogs ≤ FS_cSlope · 1,01`, mismo método, dovelas y rangos): **28/28** OK. D13 (carga lineal) fija
    `min_width = 5 m`: sin él, cSlope encuentra un círculo de 0,67 m bajo la carga (FS 0,614) que ogs descarta por
    `min_m_alpha`;
  - superficie fija (`|Δ| ≤ 0,5 %`): **28/28** OK. D03 con Spencer es una concordancia (ambos motores declaran la
    superficie sin solución);
  - checks de ogs con avisos no informativos: 7 de 56.
- **Fase 3a** (F3.8): sobre el círculo fijo de cada uno de los 14 modelos, Morgenstern-Price con `half_sine` y Janbu
  corregido, con el criterio de 0,5 %; y tres modelos v0.3 nuevos (D15 a D17; los de R10, D18 a D23, van más abajo):

  | Modelo | Qué prueba | Métodos |
  |---|---|---|
  | D15 | terraplén de 6 m sobre 12 m de arcilla blanda con Su lineal | Bishop y Spencer (búsqueda y fija), M-P y Janbu corregido (fija) |
  | D16 | depósito de relaves de 15 m con Su constante de 25 kPa | ídem |
  | D17 | bloque deslizante sobre una capa débil, **polilínea fija** | Spencer, M-P y Janbu corregido (sin Bishop) |

  Resultado de D01 a D17: **43/43 OK**, 0 fallas, 0 sin dato, 0 pendientes; uno de los OK es una concordancia (D03 con
  M-P: ambos motores sin solución). Por método, según el recuento de la tabla del informe: 17 de M-P, 17 de Janbu
  corregido, 5 de Spencer y 4 de Bishop. La mayor diferencia en superficie fija es −0,21 % (D13, M-P), y en D17
  (polilínea) las tres diferencias son de 0,00 % al redondear.
- **Modelos de la revisión R10 (D18 a D23, E13l):** cubren lo que ningún caso ni modelo cubría (R10A-11, 4):

  | Modelo | Qué prueba | Métodos |
  |---|---|---|
  | D18 | corte de 10 m en arcilla con Su = 70 kPa en la cota 10, gradiente de −2 kPa/m y **piso de 25 kPa**; el círculo baja de la cota −12,5, donde empieza el piso | Bishop y Spencer (búsqueda y fija), M-P y Janbu corregido (fija) |
  | D19 y D20 | talud de 20 m de relleno sobre arcilla, dos capas; **M-P con `clipped_sine`** (D19) y **con `trapezoidal`** (D20) | ídem |
  | D21 | polilínea cuyo tramo central corre **sobre el contacto** de un estrato fuerte con uno débil (E13l-5) | Spencer, M-P, Janbu simplificado y corregido (fija) |
  | D22 | polilínea en **terreno horizontal con `kh = 0,3`** (E13l-2) | ídem |
  | D23 | la misma polilínea con una **carga lineal horizontal** de 200 kN/m en lugar del sismo (E13l-2) | solo Janbu: con una fuerza horizontal pura, cSlope no converge en Spencer y su M-P da cuatro veces el de D22 |

  Resultado con E13l-2 y E13l-5 integrados, 71 checks en la Fase 3a: **71 OK, 0 FALLA, 0 sin dato, 0 pendientes**
  (D03 con M-P es concordancia: ninguno de los dos motores encuentra solución). D18, D19 y D20 coinciden con cSlope
  (|Δ| ≤ 0,16 % en superficie fija; la búsqueda de D18 da +0,56 %, dentro del 1 % de E9b). D21 a D23 coinciden a
  ≤ 0,02 %. Antes de E13l-5, D21 daba Spencer +159,67 %, M-P +137,95 % y Janbu +85,6 % sobre cSlope (no
  conservador), y D22 y D23 eran `invalid (no_driving)`. Cifras en
  [`verification/differential/REPORT.md`](../verification/differential/REPORT.md).

  Como control de D21, la misma polilínea más abajo, dentro del estrato débil (base de 8 a 10 m), da el mismo FS que
  sobre el contacto, porque E13l-5 toma el material más débil.
- Un resultado de cSlope con `converged: false` es un oráculo sin solución, nunca un valor de referencia.

## Grieta de tracción, agua embalsada y pilotes de Ito-Matsui (v0.5, D28 a D42)

Quince modelos sintéticos en `verification/differential/cases_f3g/`, cada uno en búsqueda y en su círculo fijo, con
Bishop y Spencer y los criterios de E9b: 60 checks.

- **D28 a D39 (12 modelos, 48 checks):** embalse al pie y en el talud, cara vertical, presa; grieta seca, llena y
  automática; combinados, con sismo y con arcilla no drenada.
- **D40 a D42 (3 modelos, 12 checks):** pilotes de Ito-Matsui sobre el talud de Cai y Ugai: φ = 0 (D40), c-φ con la
  fuerza en el cruce y tope de corte (D41) y bajo el agua (D42).

Antes de correr, una sonda comprueba que el motor tiene el agua embalsada, la grieta (V047a, Bishop a 0,1 %) y
`lateral_pressure` (X22-V013c, a 0,1 %); el check que necesita una capacidad ausente queda pendiente y no falla.
Resultado, medido con `verification/differential/run.py --ogs target/release/ogs --require-f3r --require-f3g` y el
binario de release de este árbol (`cargo build --release`): **58 OK de 60**, 2 explicados, 0 fallas, 0 sin dato, 0 pendientes (D30 fija pasó de falla
a OK con E15j-8; D40 a D42 estaban pendientes mientras el motor no tenía E15i).

- **Búsqueda:** 30/30 OK. **Superficie fija:** 28/30 OK (la mayor diferencia entre los OK es +0,13 %, en D30), 2 explicados y 0 fallas.
- **D40 a D42, pilotes de Ito-Matsui:** los 12 checks coinciden con cSlope a `|Δ| ≤ 0,07 %` (D40 de +0,06 % a +0,07 %,
  D41 de −0,01 % a +0,01 % y D42 de +0,02 %).
- **D39 fija, Bishop y Spencer: explicado (E15f, E15j-7).** El círculo de cSlope pasa 9,2e-7 bajo el fondo del modelo
  (el límite de su búsqueda es 1e-6) y ogs lo rechaza con `NoValidSurface: el arco de deslizamiento sale del modelo`.
  El informe lo marca «explicado (E15f, E15j-7)», con su causa: no cuenta como OK ni como falla, y **no se relaja la
  tolerancia**, porque aceptarlo admitiría superficies que salen del modelo. En la búsqueda, ogs encuentra su propio
  círculo válido y D39 coincide con cSlope a +0,05 %.
- **D30 fija, Bishop y Spencer: OK tras E15j-8 (contacto de aire capilar).** El círculo crítico de cSlope pasa 3,6e-7 m
  sobre el pie de un corte vertical; ogs lo partía en dos masas y descartaba 23,5 kN/m de suelo y 117,9 kN/m de
  cohesión (−15,4 % y −15,3 %). Un tramo de aire interior de ancho ≤ 1e-6·ancho del modelo y a ≤ 10·tol sobre el
  terreno ahora cuenta como contacto. Con el binario de esta rama, D30 fija da 1,5163 (Bishop, +0,13 % frente a 1,5143) y
  1,5146 (Spencer, +0,12 % frente a 1,5128); en seco D30 pasa de −13,2 % a +0,07 %. El umbral sigue siendo discontinuo:
  un arco entre unos 7e-7 y 3e-6 sobre un vértice todavía puede diferir de cSlope. En D30, la búsqueda de ogs halla
  círculos más críticos que la de cSlope (0,8248 frente a 1,5143), coherentes con la altura crítica del corte (E15j-9).

### Qué casos ejercitan de verdad el agua embalsada (E15l-10, R12A-11)

Que la piezométrica de un modelo pase sobre el terreno **no** quiere decir que la superficie de un check reciba el peso o
el empuje del agua embalsada: un círculo que no toca la parte inundada no los recibe, y un caso así no verifica nada sobre
el agua embalsada. De los 175 casos de `verification/cases/`, **16** tienen la piezométrica sobre el terreno (ninguno de los 16 casos v0.6 de F3B la tiene; sí V041a-nc y V041b-nc, del lote CM; la misma
prueba que usa `verification/tools/identity_vs_baseline.py` para separar los modelos con agua embalsada). La tabla mide,
para cada uno, qué reciben las dovelas de la superficie **de sus checks**, con el binario de release de este árbol y con
`docs/fase3/r12/p-medir_agua_embalsada.py`:

1. Corre cada check como `acceptance.rs` (un método, `fixed` o `search`, con `options.slices`) y toma la superficie
   final. En una búsqueda es la superficie crítica de **ese** método.
2. Repite la corrida con esa superficie fija, **sin** `loads`, sin sismo, sin refuerzos y con `water_fill = 0` en la
   grieta (la grieta sigue truncando la masa). Lo que queda de `weight_extra` y de `h_force` es solo agua embalsada.
3. Suma `Σ|weight_extra|` (el peso del agua) y `Σ|h_force|` (su empuje, con el de una cara de presa) sobre las dovelas.
   Con la superficie de cada check, la corrida de control coincide con la corrida normal en los 16 casos (ninguno tiene
   cargas ni sismo), así que las dos sumas son las que mide la revisión.

Ejercita el agua embalsada si, solo con ella, `Σ|weight_extra|` o `Σ|h_force|` llegan al 0,1 % del peso del suelo de la
superficie (`marginal` si son no nulos pero menores):

| Caso | Checks (método, tipo) | Σ\|weight_extra\| | Σ\|h_force\| | Σ\|weight_extra\| / Σ peso | Ejercita el agua embalsada |
|---|---|---:|---:|---:|---|
| V023 | spencer fixed | 7296 | 6529 | 6.52e-01 | sí |
| V024 | bishop fixed, spencer fixed | 0.05138 | 0.002857 | 2.75e-06 | marginal |
| V038 | bishop search, spencer search | 0 | 0 | 0.00e+00 | no |
| V038b | spencer search | 0 | 0 | 0.00e+00 | no |
| V041a-nc | spencer search | 3327 | 1230 | 1.98e+00 | sí |
| V041a | bishop search, spencer search | 3283 a 3286 | 1230 | 2.01e+00 | sí |
| V041b-nc | spencer search | 5662 | 2050 | 3.32e+00 | sí |
| V041b | bishop search, spencer search | 5540 a 5547 | 2050 | 3.39e+00 | sí |
| V042 | bishop fixed, spencer fixed | 0 | 0 | 0.00e+00 | no |
| V058 | spencer search | 0 | 0 | 0.00e+00 | no |
| V061 | morgenstern_price fixed, spencer fixed | 0 | 0 | 0.00e+00 | no |
| V070 | bishop search, spencer search | 110.7 | 36.89 | 1.40e-02 | sí |
| V087 | janbu_corrected fixed | 256.2 | 61.88 | 5.05e-02 | sí |
| V089 | bishop fixed, janbu_corrected fixed, morgenstern_price fixed, spencer fixed | 361.5 | 87.93 | 3.90e-02 | sí |
| V091 | bishop fixed, janbu_corrected fixed, morgenstern_price fixed, spencer fixed | 192 | 29.16 | 8.53e-02 | sí |
| V092 | bishop fixed, janbu_corrected fixed, morgenstern_price fixed, spencer fixed | 629.5 | 226.2 | 1.35e-02 | sí |

- **Ejercitan el agua embalsada: 10 casos** (V023, V041a, V041a-nc, V041b, V041b-nc, V070, V087, V089, V091 y V092), con
  cifras de entre 1,4 % y 339 % del peso del suelo. En V041a y V041b, y en sus dos casos `-nc`, el peso del agua supera el del
  suelo de la masa.
- **No lo ejercitan: 5 casos** (V038, V038b, V042, V058 y V061): `Σ|weight_extra| = 0` y `Σ|h_force| = 0`, de modo que su
  check es idéntico al que daría sin la parte de agua sobre el terreno. V042 lo confirma con la identidad: su salida es
  idéntica byte a byte a la de la v0.3.0 (`identity_vs_baseline.py`); en V038, V038b y V058 (búsqueda) y V061 (superficie
  fija) el FS, la superficie y los avisos de cada check son idénticos a los de la v0.3.0, y solo cambia el contador
  `search.valid` (otros candidatos de la búsqueda sí reciben el agua embalsada y pasan a ser válidos). Son casos válidos de verificación del resto del modelo
  (la piezométrica por debajo del terreno, los materiales), pero **no** prueban el agua embalsada.
- **Marginal: V024**, con 0,05 kN/m de peso extra y 0,003 de empuje, 3e-6 del peso del suelo: el agua apenas toca la
  superficie y el check no distingue el cálculo con y sin ella.
- **En `crates/ogs-core/tests/f3g_rows.rs`**, las filas `X21-CP-V042` y `X21-CP-V061` se quedan con el comentario «sin
  términos embalsados en la superficie», y las filas nuevas con términos de agua embalsada no nulos sobre la superficie
  analizada, con su valor del oráculo, son las de M-A (E15l-10): `X21-R12-V042-up`, `X21-R12-V042-up-kh` y `X21-R12-V061-der`, en
  `crates/ogs-core/tests/data/f3g/r12/`. Sobre su superficie, `Σ|weight_extra|` vale 10345,59 y 10345,59 kN/m y 364,45 kN/m, y
  `Σ|h_force|`, 3762,03, 4086,80 y 8,04 kN/m. Contra cSlope 0.1.0, la peor diferencia de sus 14 cifras es de 0,081 % (Janbu
  simplificado de `X21-R12-V042-up`), con tolerancia de 0,1 %.
- Los casos con **agua solo en la grieta** (sin piezométrica sobre el terreno) no están en la tabla: la fuerza `Pw` de la
  grieta no es agua embalsada, y se mide con `tension_crack.water_force` (véase
  [Limitaciones](limitaciones.md#la-grieta-solo-vertical-una-por-superficie-f52-f54)).
- La batería diferencial D28 a D39 (cSlope, véase arriba) sí ejercita el agua embalsada: cada modelo con embalse está
  construido para que la superficie la reciba.

Reproducción:

```sh
cargo build --release -p ogs-cli
env -u PYTHONPATH -u PYTHONHOME python3 docs/fase3/r12/p-medir_agua_embalsada.py target/release/ogs
```

## Hoek-Brown, SHANSEP y búsqueda no circular (v0.6)

El bloque F3B (formato v0.6, publicado con la 0.5.0) se verifica por módulo contra un prototipo independiente en Python y
contra cSlope 0.1.0, con las mismas reglas de siempre: **no se relajó ninguna tolerancia** y un check que el motor no
reproduce queda retenido con su causa. Las cifras son las **finales tras la revisión R15** (enmiendas E16v a E16z):
salen del binario de release de `22c8977` (`cargo build --release -p ogs-cli`, sha256 `248c9efe…`, el mismo de las
compuertas de R15), de los informes regenerados con él y de los comandos de «Reproducir F3B». La revisión de cierre R16
(E16aa y E16ab, binario `038c9255…` de `5f1575b`) no mueve ningún FS del corpus, de la aceptación ni de la batería
diferencial; agrega entre el 1 % y el 5 % al tiempo de un análisis (mejor de 5, un hilo: V001-nc +2,1 %, V036a-nc +1,9 %,
V034a +4,8 %, V013b +5,2 %; F3B-HB-01 sin cambio), por la segunda consulta de la columna en las dovelas de contacto.

| Módulo | Filas de aceptación | Diferencia medida | Prueba |
|---|---|---|---|
| **M-HB**, Hoek-Brown (F6.8), producto contra el prototipo de la envolvente completa | 20 (4 modelos × 5 métodos), círculo fijo | **≤ 0,0011 %** (la mayor, SB con Bishop, +0,001024 %) | `f3b_hoek_brown.rs` |
| **M-HB**, lazo con la regla de compatibilidad de cSlope (solo en tests) contra el oráculo | 33 con gate, de 35 | **de 0,0018 % a 0,0716 %** | `strength_loop::tests::compatibility_against_oracle` |
| **M-SH**, SHANSEP (F6.9) contra cSlope | 13 escenarios × 5 métodos, círculo fijo | **≤ 0,0224 %** | `f3b_shansep.rs` |
| **M-NC**, búsqueda no circular (F6.10) contra cSlope | 10 búsquedas + 10 evaluadores | de +0,010 % a +0,398 % (V002: −5,976 %, E16u); evaluador ≤ 0,0616 % | `f3b_noncircular.rs` |

Las pruebas de F3B de `ogs-core` pasan: `f3b_format` 12, `f3b_hoek_brown` 6, `f3b_shansep` 14 y `f3b_noncircular` 8
(`cargo test -p ogs-core --release --test f3b_format --test f3b_hoek_brown --test f3b_shansep --test f3b_noncircular`), las
de R15 `f3b_r15_contact` 2 y `f3b_r15_faces` 3, las de R16 `f3b_r16_contact` y `f3b_r16_ocr`, y las 71 de la
biblioteca, con 1 ignorada (`cargo test -p ogs-core --release --lib`). El total de `ogs-core` es de **784 que pasan y 2
ignoradas**, igual con la característica `parallel` (compuertas de la release).

### Hoek-Brown (M-HB)

- **Producto contra el prototipo.** Los modelos X25 (0 a 1 dovelas en bajo confinamiento), HAM1 (3 a 4), SA (2 a 4) y SB (10 a
  12), con Bishop, Spencer, Morgenstern-Price y los dos Janbu, a **0,0011 % o menos** del prototipo de la envolvente completa
  de X28 (`X28_proto/hb.py`, regla `cut`, convergencia total de 1e-8), una implementación independiente en Python.
- **Lazo contra el oráculo.** Con la regla de bajo confinamiento de cSlope, activable solo en las compilaciones de test
  (`#[cfg(test)]`, E16t), el lazo reproduce a cSlope en 33 de 35 filas, a **0,0018 % a 0,0716 %**: los cuatro modelos y las
  filas con agua y con `ru` (`X28-W-SB-LINEA16`, `X28-R-SB-RU03`, `X28-R-X25-RU03`). Las 2 filas sin gate son Spencer y
  Morgenstern-Price en SB, que con la regla de cSlope no tienen raíz de λ.
- **El producto frente a cSlope** (círculo fijo, los 20 valores de X28; la regla completa nunca da más resistencia):

  | Modelo | Bishop | Spencer y M-P | Janbu simplificado | Janbu corregido |
  |---|---:|---:|---:|---:|
  | X25 | −0,005 % | −0,002 % | +0,005 % | +0,003 % |
  | HAM1 | −0,138 % | −0,084 % | −0,260 % | −0,262 % |
  | SA | −0,103 % | −0,054 % | −0,147 % | −0,148 % |
  | SB | −1,112 % | −0,628 % | −2,878 % | −2,880 % |

- **Identidades** (F6.11, `f3b_hoek_brown.rs` y `hoek_brown::tests`): el criterio original de Hoek y Brown (1980) con GSI 100
  y D 0, el espejo (mismo FS), la monotonía (sube con GSI y con σci, baja con D), el equilibrio global con los (c, tan φ)
  finales, un perfil con Mohr-Coulomb y Hoek-Brown a la vez, y el corte por tracción. La no convergencia en 50 pasadas se
  prueba con `strength_loop::tests::pass_limit_reports_nonconvergence`.
- **HAM1 (Hammah et al., 2005, ejemplo 1, ARMA 05-810).** Bishop **1,1502** frente a **1,153** publicado (−0,24 %) y Spencer
  **1,1521** frente a **1,152** (+0,005 %), con una **tolerancia de 0,5 %**. La **geometría está reconstruida** (X23 §3.2: del
  tutorial de XSLOPE, con la cimentación de 5 m y γ = 25 kN/m³ como supuestos escritos en el caso), así que no se compara con
  la última cifra publicada y la fila es un check de fidelidad del criterio, no una prueba de la geometría. El publicado es
  el resultado de una búsqueda de la fuente, no del círculo fijo del caso.
- **El lazo con arranque no negativo y `X28-R-SB-RU03` (E16w, R15A-03).** El arranque de F6.8 pasó a
  `σ′n₀ = max(0, (W/b)·cos²α − u)`: con el anterior, 11 dovelas empinadas del rajo SB con `ru` 0,3 partían en (0, 0) y los
  cinco métodos fallaban en la primera pasada. Ahora el círculo fijo converge en los cinco métodos, en 16 o 17 pasadas
  (`ogs analyze crates/ogs-core/tests/data/f3b/r15/hb/hb_sb_ru03.json`):

  | Método | FS del motor | cSlope (su regla de bajo confinamiento) | Diferencia |
  |---|---:|---:|---:|
  | Bishop | 0,886886 | 0,961808 | −7,8 % |
  | Spencer y Morgenstern-Price | 0,943003 | 1,010265 | −6,7 % |
  | Janbu simplificado | 0,727964 | 0,873700 | −16,7 % |
  | Janbu corregido | 0,761333 | 0,913764 | −16,7 % |

  Todos quedan **bajo cSlope**, como manda la envolvente completa con muchas dovelas sin resistencia. Con la regla de cSlope
  (solo en los tests), la misma fila coincide a +0,0716 % en Bishop. Donde el arranque anterior convergía, el FS no cambia:
  la fila SB con Bishop del producto, que ya estaba en +0,001024 % frente al prototipo desde M-HB, sigue en ese valor, y las
  20 filas del producto y las 33 de compatibilidad quedan igual que antes (el gate es «sin cambio», no «≤ 0,001 %»).
  Sin convergencia en 50 pasadas, el resultado es `not_converged` con `hoek_brown_not_converged` y **`fos` `null`**; la nota
  `hoek_brown_low_confinement` se conserva.
- **Costo.** La búsqueda Bishop con Hoek-Brown tarda hoy unas 12 a 14 veces la de Mohr-Coulomb, y no las 50 de M-HB: el
  Newton salvaguardado de `hoek_brown::point` (E16w) y el precálculo de `sn(0)` y σt la bajaron. Medido con
  `ogs analyze` del binario de esta rama (mejor de 5 corridas, un hilo, solo Bishop, búsqueda por defecto): F3B-HB-01 (SA,
  18 688 candidatos evaluados) **1,78 s** y F3B-HB-02 (SB) **1,18 s**, frente a 0,130 s y 0,097 s del mismo modelo con un
  Mohr-Coulomb de c 50 kPa y φ 35° (13,7 y 12,1 veces; el cociente cambia con el modelo y con la malla). Antes de E16w,
  R15-M2 midió 8,16 s y 5,33 s en serie y 0,52 s y 0,35 s con `parallel`; después, 1,79 s y 1,18 s en serie y 0,13 s y
  0,09 s con `parallel`. El FS cambia 6,2e-14 relativo como máximo. En el navegador (Chrome con WASM monohilo), la búsqueda
  de F3B-HB-01 con 4 métodos tarda **unos 20 s** (20,0 s de cálculo y 20,4 s de reloj; medición de W-R15c, `tmp_hb_4m.ogs.json`),
  frente a 36 s antes de E16w.

### SHANSEP (M-SH)

13 escenarios × 5 métodos, en círculo fijo, a **0,0224 % o menos** de cSlope (medido; el criterio es 0,1 %). Son los de X30 sobre V047a
(S 0,25, m 0,8):

| Escenario | Filas | Diferencia máxima con cSlope |
|---|---:|---:|
| V047a seco con OCR 1, OCR 1,5, POP 10 kPa y OCR por cota | 4 × 5 | 0,0027 % a 0,0051 % |
| V047a húmedo (piezométrica sobre el terreno), los mismos cuatro | 4 × 5 | 0,0190 % a 0,0224 % |
| carga `udl` y carga `line` | 2 × 5 | 0,0060 % y 0,0035 % |
| sismo `kh` 0,1 y `kv` 0,1 | 2 × 5 | 0,0036 % y 0,0032 % |
| círculo muy ancho y poco profundo (r ≈ 257 m, OCR 1) | 1 × 5 | 0,0008 % |

- **Identidades** (`f3b_shansep.rs`): con OCR 1, Su = ratio·σ′v; las cargas entran en σ′v; **el sismo no cambia Su**; POP 0 es
  igual a OCR 1; con exponente 0, el OCR no importa; el espejo; el FS sube con `ratio` y con el OCR; una capa de Mohr-Coulomb y
  una de SHANSEP; la nota `shansep_nonpositive_stress` una vez por método y solo con σ′v ≤ 0; y el equilibrio global con las
  resistencias finales.
- **V105a retenido.** Sin `aboveWater` (fuera del formato v0.6), el motor da Bishop 1,2524 frente a 1,285 publicado (−2,54 %),
  fuera de la tolerancia del caso; cSlope con `aboveWater` da 1,2851. Está en `verification/pending/F3B/HOLD.json`.

### Búsqueda no circular (M-NC)

Las 10 búsquedas de X29 (Morgenstern-Price de f constante, que es igual a Spencer) y los 10 evaluadores (la polilínea
final de cSlope como superficie fija en el motor), con las cifras del motor de esta rama. Las diferencias con cSlope son de un solo lado
(A2: `FS_ogs ≤ 1,01·FS_cSlope`; un FS menor se acepta porque es una búsqueda de mínimo); el publicado se compara con su
tolerancia **relativa** (A3, E16u):

| Caso | ogs | círculo (semilla) | cSlope | Δ cSlope | publicado | Δ publicado | tolerancia | evaluador Δ |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| V001 | 1,3839 | 1,4021 | 1,3837 | +0,011 % | 1,386 | −0,15 % | 2,04 % | −0,0012 % |
| V002 | 0,3864 | 0,4020 | 0,4110 | −5,976 % | 0,414 | −6,66 % | 2,12 % | +0,0043 % |
| V026 | 1,1731 | 1,1965 | 1,1702 | +0,254 % | 1,190 | −1,42 % | 2,42 % | +0,0023 % |
| V033 | 1,5236 | 1,5336 | 1,5221 | +0,099 % | 1,534 | −0,67 % | 2,03 % | +0,0024 % |
| V034a | 1,2650 | 1,2768 | 1,2600 | +0,398 % | 1,262 | +0,24 % | 2,04 % | +0,0126 % |
| V034b | 1,1705 | 1,3286 | 1,1686 | +0,169 % | 1,182 | −0,97 % | 2,04 % | +0,0616 % |
| V036a | 0,7366 | 0,7564 | 0,7360 | +0,080 % | 0,740 | −0,46 % | 2,68 % | +0,0182 % |
| V093 | 1,3253 | 1,3413 | 1,3224 | +0,217 % | 1,325 | +0,02 % | 2,04 % | +0,0013 % |
| V102a | 0,9980 | 1,0010 | 0,9978 | +0,025 % | 0,999 | −0,10 % | 2,05 % | +0,0060 % |
| V102b | 0,9966 | 1,0007 | 0,9965 | +0,010 % | 0,997 | −0,04 % | 2,05 % | −0,0031 % |

- **A1:** el FS reportado nunca supera el del círculo de la búsqueda circular (la columna «círculo»), por construcción: el
  resultado es el mínimo entre ese círculo y la polilínea.
- **A2:** de **+0,010 % a +0,398 %** frente a cSlope en 9 filas, dentro de 1 %; V002 queda 5,976 % por debajo (abajo).
- **A3:** el publicado, dentro de su tolerancia, en 9 filas. **V002** queda a −6,66 % frente a una tolerancia de 2,12 %.
- **V002 y E16u.** El motor da 0,3864 con las notas `negative_lambda` y `negative_effective_normal_major`. Su círculo (0,4020,
  λ = −0,499) ya cae bajo la banda [0,40522; 0,42278]. En las **mismas** superficies, cSlope da 0,4322 (el círculo del
  motor) y **0,4152 (la polilínea del motor)**: la polilínea del motor, evaluada por cSlope, cae dentro de la banda publicada y
  a +1,03 % de la óptima de cSlope (0,4110). La diferencia de 7 % es la selección de raíz E12e, la limitación conocida de
  R5-05, no el algoritmo no circular; se mantiene E12e por conservadora. En V002 el criterio A3 es de un solo lado
  (`FS ≤ publicado·(1 + tol)`) y el test exige la nota `negative_effective_normal_major`. El caso queda retenido.
- **Evaluador:** las 10 filas, a **0,0616 % o menos** (el criterio es 0,1 %).
- **A4, A6:** los vértices no superan `max_vertices` (33) y el resultado es el mismo en dos corridas y con o sin `parallel`
  (`deterministic_and_janbu`).
- **Costo.** Las evaluaciones de la etapa no circular son 4500 (3 semillas × 1500) en nueve de las diez filas y 3614 en V002
  (medido con `ogs analyze` del binario de esta rama). Con los extremos de E16x, el costo es **de 2,3 a 3,1 veces** el de la
  búsqueda circular (V001 2,3, V034a 2,4 y V036a 3,1, R15-M3); en esta máquina, V001, V034a y V036a dan 2,32, 2,52 y 3,14
  veces (mejor de 5 corridas de `ogs analyze`, sin y con `non_circular`, un solo método), y el rango de las diez
  búsquedas va de 1,75 (V002) a 3,14 veces. La meta de A7 (≤ 4 veces) no es un gate.
- **Los 16 taludes homogéneos y el banco con capa débil (E16x, R15A-02).** Los extremos de la conversión salen ahora del
  tramo que analiza el slicer, no de los cruces extremos del círculo, que incluían el lente que se descarta bajo el pie.
  Antes, en 14 de 16 taludes homogéneos de 10 m y 45° el resultado era el círculo con `evaluated` = 0, sin aviso. Con E16x
  **los 16 refinan** (`evaluated` de 3000 a 4500 y FS no circular ≤ el del círculo en los 16; medido con
  `crates/ogs-core/tests/data/f3b/r15/nc/diag_u_*.json`, que el test `r15_sixteen_homogeneous_slopes_refine` recorre). En el
  banco de capa débil (`steep_bench.json`, Spencer), el círculo da 1,9177 y la polilínea, **1,9093**, con 3001 evaluaciones;
  cSlope da 1,8560, así que el motor queda **+2,87 %** sobre él. Esa fila **no es un A2**: la referencia de cSlope viene de
  un círculo crítico con `converged: false` (brecha 0,0084), el motor no tiene raíz de λ en esa superficie y, en la
  polilínea del motor, los dos evaluadores coinciden a 1e-8 (1,90928617 frente a 1,90928616, R15-M3).
- **La holgura de las ventanas y la nota `non_circular_not_refined` (E16x).** Las ventanas de salida se aceptan con
  `max(tol, 1e-6·ancho)`, porque un círculo que sale rozando el pie cruza el terreno casi tangente y su cruce tiene un
  error del orden de la raíz de la tolerancia (9,5e-6 en `berm_window`). Con ella, `berm_window` refina (1500
  evaluaciones, 1,0924 → 1,0877). Si aun así `evaluated` = 0, el motor emite la nota informativa `non_circular_not_refined`
  una vez por método: es el caso de `berm_exit_below_bench.json`, con la salida bajo el banco (Spencer 1,1195, el
  círculo). Las tolerancias de la búsqueda no circular tienen escala (`g − pm.tol()` y `span.max(pm.tol())`): un modelo
  escalado por 1e-3, 1e-5 o 1e5 da las mismas semillas y el mismo FS (`r15_scale_invariance`).

### Batería diferencial F3B

Doce modelos v0.6 en `verification/differential/cases_f3b/`, con **42 checks**: búsqueda (Bishop y Spencer; solo Spencer en
los dos no circulares) y círculo fijo en los diez que lo tienen. Resultado con el motor integrado:
**41 OK, 1 explicado, 0 fallas, 0 sin dato** (22 de búsqueda y 20 de superficie fija). Seis de los 41 OK son «OK (F6.8:
envolvente completa)»: cSlope difiere más de 0,5 % por su regla de bajo confinamiento y ogs coincide con el prototipo de la
envolvente completa a ≤ 0,001 %.

| Modelo | Qué es | Checks | OK | Explicados | Búsqueda: Δ con cSlope | Fija: Δ con cSlope |
|---|---|---:|---:|---:|---|---|
| F3B-HB-01 | SA, σci 12000, GSI 25, mi 8, D 0,7, seco | 4 | 4 | 0 | −0,001 % a +0,001 % | −0,103 % a −0,054 % |
| F3B-HB-02 | SB, σci 15000, GSI 40, mi 10, D 0,5, con piezométrica | 4 | 3 | 1 | −0,405 % a −0,148 % | −1,111 % a −0,627 % |
| F3B-HB-03 | SA, σci 8000, GSI 20, mi 6, D 1, seco | 4 | 4 | 0 | −0,002 % a +0,015 % | −0,020 % a −0,013 % |
| F3B-HB-04 | SA, σci 20000, GSI 35, mi 10, D 0, con agua | 4 | 4 | 0 | −0,238 % a −0,207 % | −2,569 % a −1,806 % |
| F3B-HB-05 | SA, σci 18000, GSI 30, mi 9, D 0,3, seco | 4 | 4 | 0 | −0,039 % a −0,033 % | −0,745 % a −0,395 % |
| F3B-HB-06 | SB, σci 10000, GSI 30, mi 8, D 0,8, con agua | 4 | 4 | 0 | −1,811 % a −0,665 % | −0,275 % a −0,195 % |
| F3B-HB-07 | SB, σci 18000, GSI 38, mi 10, D 0, seco | 4 | 4 | 0 | −0,464 % a −0,330 % | −0,459 % a −0,317 % |
| F3B-HB-08 | SB, σci 25000, GSI 45, mi 10, D 1, con agua | 4 | 4 | 0 | −1,086 % a −0,712 % | −0,775 % a −0,585 % |
| F3B-SH-OCR1 | V047a, SHANSEP S 0,25, m 0,8, OCR 1 | 4 | 4 | 0 | −0,004 % a −0,003 % | −0,003 % |
| F3B-SH-POP | V047a, SHANSEP S 0,25, m 0,8, POP 10 kPa | 4 | 4 | 0 | +0,001 % | +0,001 % |
| F3B-NC-V001 | V001, no circular | 1 | 1 | 0 | +0,011 % | — |
| F3B-NC-V034a | V034a, no circular | 1 | 1 | 0 | +0,005 % | — |

- **El explicado**, que no cuenta como OK ni como falla y **no relaja la tolerancia**:
  - **F3B-HB-02, Spencer, círculo fijo (E16t):** con la regla de cSlope no hay raíz de λ (`not_converged`, minFOS 2,1079 que
    no es una raíz), así que cSlope no es referencia. El motor da 2,094659 y el prototipo de la envolvente completa, 2,094657
    (+0,000 %, sin gate).
- **F3B-HB-06, Bishop, búsqueda: de «explicado» a OK (E16w, R15).** Hasta R15 era «explicado (§4.2: m_α)»: el motor daba
  0,5373 frente a 0,5279 de cSlope (+1,78 %, sobre `1,01·cSlope`), y se atribuía a que el círculo crítico de cSlope (centro
  −9,277; 10,717; r 14,175) entra a 87° por el banco de 70° y el motor lo declara inválido por `m_alpha` (`min_m_alpha` 0,2),
  que cSlope acepta con `steep-entry-tension`. Con el arranque `max(0, ·)` del lazo (E16w), la búsqueda de ogs da **0,5244
  frente a 0,5279** (−0,66 %, **OK**): la causa del 0,5373 era el arranque del lazo, no solo el `m_α` del círculo de cSlope.
  La regla de §4.2 sigue vigente para otros casos: el veredicto «explicado (§4.2: m_α)» solo vale si, además,
  `FS_ogs ≤ 1,05·FS_cSlope` (cota de E16z); por encima de esa cota es `FALLA`. Se calcula cuando se dan las dos señales
  (`m_alpha` en el círculo de cSlope y `steep-entry-tension`), en `verification/differential/run.py`.
- **El bloque no corre por defecto**: se activa con `--include-f3b` (o `OGS_DIFFERENTIAL_F3B=1`), y `--require-f3b` sale con
  código 6 si algún check no pasa. Los criterios están en
  [`verification/differential/README.md`](../verification/differential/README.md).
- **Sin F3B** (la batería anterior, sobre el mismo binario): D01-D14, 28/28 en búsqueda y 28/28 en superficie fija; la Fase 3a,
  71/71; v0.4, 12/12 y v0.5, 58 OK y 2 explicados de 60.

### Identidad con la 0.4.0

Un modelo sin campos v0.6 da la misma salida, byte a byte, que la 0.4.0 con la versión del motor normalizada
(`verification/tools/identity_vs_baseline.py --normalize-version --include-reinforced` contra el binario de la 0.4.0):
**0 diferencias en 180 modelos** sin agua sobre el terreno, **sin agregar ninguna entrada** a
`verification/tools/identity_exceptions.json` (el archivo no cambia desde la 0.4.0). Con `--include-reinforced` y
`--include-v05` se comparan también los modelos con refuerzos, grieta y Ito-Matsui (0 saltados); lo único que se salta son
**17 modelos con campos v0.6**, porque el binario base no lee esa versión. Los 23 modelos con agua sobre el terreno se
comparan aparte (idénticos). La identidad del informe y del CSV de la web: **la carga, los avisos, el informe, los CSV y el PDF de seis modelos v0.5 o
anteriores son idénticos byte a byte** frente al tag `v0.4.0` (extraído con `git archive`), con el reloj y el azar fijos
(`apps/web/src/report/identity.f3b.mjs`).

### Casos promovidos de `verification/pending/F3B/`

`verification/pending/F3B/` trae **18 casos con 22 checks** de la búsqueda no circular (los 16 casos de X23 más V036a) y HAM1
(F6.12). Contra el motor de R15, **21 de los 22 checks** quedan dentro de su tolerancia en el FS (la aceptación de los 20
promovidos, 347 checks sin fallas, y V009c, con 1,8669 frente a 1,868 medido con el binario de esta rama) y el de V002 queda
fuera (0,3864 frente a 0,414). V009c cumple el valor, pero no la aceptación, por su aviso.

- **Promovidos:** 20 checks de 16 casos, a `verification/cases/` (versión v0.6), con `import_cslope.py --promote-f3b`:
  HAM1 (Bishop y Spencer), V001-nc, V026-nc, V033-nc, V034a-nc, V034b-nc, V036a-nc, V093-nc (Spencer y Janbu
  simplificado), V102a-nc, V102b-nc, V050b, V059a, V059b, V059c, V094 (Spencer y Morgenstern-Price) y V103 (2 checks).
  El sufijo `-nc` distingue los casos que ya existían con su búsqueda circular, que no cambian. Se promueve solo lo que
  cumple la aceptación, que rechaza todo aviso no informativo (E5).
- **Retenidos, en `HOLD.json` (3 checks, 1 por caso), con su causa:**
  - **V002** (Spencer, 0,3864 frente a 0,414): la selección de raíz E12e en una rama con tracción, con las notas
    `negative_lambda` y `negative_effective_normal_major` (E16u, arriba). No se relaja la tolerancia.
  - **V009c** (Spencer, 1,8669 frente a 1,868): queda dentro de su tolerancia, pero emite
    `interslice_shear_exceeds_strength` (E13k), que la aceptación no admite; es la misma causa que retiene V009a y V009b.
  - **V105a** (Bishop, 1,2524 frente a 1,285): `aboveWater`, fuera de v0.6. No se escribe como caso, así que su entrada de
    `HOLD.json` no tiene archivo en `pending/F3B/` (por eso el índice generado cuenta 2 retenidos y `HOLD.json`, 3).

### Revisión R15 (E16v a E16z)

La revisión adversarial R15 (tres lentes, sobre `92fa882`) corrigió el motor con las enmiendas E16v a E16z de
`briefs/05_CONTRATOS_FASE3B.md`. Estas son las filas que la verifican, con su cifra medida en esta rama (`ogs analyze` del
binario de `22c8977`) y la prueba que las recorre:

| Enmienda | Qué se mide | Antes de R15 | Con R15 | Prueba |
|---|---|---|---|---|
| E16v, contacto | Spencer, polilínea por el contacto horizontal, MC débil sobre HB fuerte: encima / sobre / debajo | 1,2342 / **18,036** / 18,0761 | 1,2342 / **1,2342** / 18,0761 | `f3b_r15_contact.rs` |
| E16v | MC débil sobre SHANSEP fuerte | 1,2342 / **8,3083** / 8,3101 | 1,2342 / **1,2342** / 8,3101 | ídem |
| E16v | SHANSEP fuerte sobre MC débil | 13,4299 / **13,4306** / 6,3357 | 13,4299 / **6,3363** / 6,3357 | ídem |
| E16v | HB fuerte sobre MC débil y sobre HB débil, Janbu simplificado, sobre el contacto y debajo (Spencer no halla raíz de λ en esas dos: `no_lambda_root`) | — | 8,8021 y 8,8009 (+0,014 %); 8,4064 y 8,4046 (+0,022 %) | ídem |
| E16w, lazo | `X28-R-SB-RU03`, Bishop y Spencer | `invalid` (fos 0,018855) y `not_converged` | 0,886886 y 0,943003 | `f3b_hoek_brown.rs` (`r15_ru03_converges_with_full_envelope`) |
| E16w, costo | F3B-HB-01 / F3B-HB-02, Bishop, búsqueda en serie | 8,16 s / 5,33 s | 1,79 s / 1,18 s (0,13 s / 0,09 s con `parallel`) | R15-M2 y la medición de arriba |
| E16x, no circular | taludes homogéneos de 10 m y 45° que refinan | 2 de 16 | **16 de 16** | `f3b_noncircular.rs` (`r15_sixteen_homogeneous_slopes_refine`) |
| E16x | banco con capa débil, Spencer: círculo → polilínea (cSlope 1,8560) | `evaluated` = 0, 1,9177 | 1,9177 → 1,9093 (+2,87 % sobre cSlope, explicado arriba) | `r15_steep_bench_is_refined` |
| E16y, caras | capa SHANSEP seca y sumergida, capacidad de cara por cara (Arquímedes) | — | coincide a 5,6e-16 con SHANSEP y 5,1e-16 con Hoek-Brown, en 51 caras (la prueba exige 1e-9) | `shansep::tests::archimedes_face_by_face_shansep_and_hoek_brown` |
| E16y | el mismo caso, FS de Spencer: seco / sumergido | — | 1,281109 / 1,282972 (+0,15 %) | `sh2_arch_dry.json` y `sh2_arch_sub.json` |
| E16y, finitud | `ocr` = 1e308 con superficie fija, y `pop` = 1e308 con `exponent` 1 en búsqueda | código 0, 240 `cohesion` `null` | código 2, `InvalidModel` | `f3b_r15_faces.rs` |
| E16z | lista de notas informativas, esquema y veredicto m_α | `run.py` y `acceptance.rs` desincronizados (tres códigos de F6.7 contados como no informativos) | una sola fuente, comparada por un test; `null` en `seeds` y `max_vertices`; cota 1,05 | `verification/differential/test_f3b.py` y `verification/tools/test_schema.py` |

- **Arquímedes y el aviso sumergido (E16y).** La prueba de Arquímedes se hace sobre la **capacidad de cara**, no sobre el
  FS: una capa seca con γ′ y la misma capa sumergida con γ, γw y el embalse dan la misma capacidad de cara (`∫ τ dz`) a
  6e-16 relativo, cara por cara. El FS de equilibrio límite **no es invariante** (+0,15 %): la formulación en tensiones
  totales reparte distinto las fuerzas entre dovelas. Con un material Mohr-Coulomb no drenado (c = 15 kPa, φ = 0) el
  coordinador midió el mismo +0,15 %: seco 1,765726 y sumergido 1,768293 con Spencer. Por la misma razón, el aviso
  `interslice_shear_exceeds_strength` puede seguir saliendo en el caso sumergido: en la cara 1, el cortante entre dovelas
  X = λ·f·E, con E total, pasa de 0,276 en seco a 1,882 sumergido, frente a una capacidad de 0,1686 en los dos (el aviso
  sale en las caras 1 a 7 del caso sumergido).
- **Las enmiendas no cambian la identidad.** Con 0 diferencias en 180 modelos (17 modelos v0.6 aparte, 23 con agua sobre el
  terreno idénticos), y `identity.f3b.mjs` da todo IGUAL contra el tag `v0.4.0`.

### Reproducir F3B

```sh
export TMPDIR="$(mktemp -d)"; export CARGO_TARGET_DIR="$TMPDIR/target"
cargo build --release -p ogs-cli

# Pruebas de F3B del motor
cargo test -p ogs-core --release --test f3b_format --test f3b_hoek_brown --test f3b_shansep --test f3b_noncircular
cargo test -p ogs-core --release --lib

# Los tests de R15 y de la verificación de F3B
cargo test -p ogs-core --release --test f3b_r15_contact --test f3b_r15_faces
cargo test -p ogs-core --release --lib archimedes -- --nocapture

# Batería diferencial con el bloque F3B (42 checks)
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely python \
  verification/differential/run.py --ogs $CARGO_TARGET_DIR/release/ogs --out $TMPDIR/f3b-diff --require-f3b

# Identidad con la 0.4.0 (el binario base se compila desde el tag v0.4.0)
env -u PYTHONPATH -u PYTHONHOME python3 verification/tools/identity_vs_baseline.py --base $BASE_V040/ogs \
  --new $CARGO_TARGET_DIR/release/ogs --normalize-version --include-reinforced --include-v05

# Identidad del informe y del CSV de la web contra el tag v0.4.0 (lo extrae con git archive; BASE_REF cambia la referencia)
cd apps/web && OGS_BIN=$CARGO_TARGET_DIR/release/ogs node src/report/identity.f3b.mjs

# Ejemplos de docs/formato-ogs-json.md contra el esquema 0.7 (15 ejemplos y 116 fragmentos)
env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema \
  python docs/tools/validar_ejemplos.py --ogs $CARGO_TARGET_DIR/release/ogs --schema schema/ogs-0.7.schema.json

# Wheel de ogs-py (370 pasan y 2 omitidas) y pruebas de verificación (1549 pasan y 1 omitida)
(cd crates/ogs-py && env -u PYTHONPATH -u PYTHONHOME uv run --python 3.13 --no-project --with maturin maturin build --release --out "$TMPDIR/ogs-py-dist")
# ... instalar el wheel en un entorno virtual con pytest, como en crates/ogs-py/README.md, y:
$TMPDIR/ogs-py-venv/bin/python -m pytest crates/ogs-py/tests -q
OGS_BIN=$CARGO_TARGET_DIR/release/ogs env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project \
  --with cslope==0.1.0 --with shapely --with jsonschema --with pytest python -m pytest -q verification
```

## Búsqueda global no circular (v0.7)

El bloque CM (formato v0.7, publicado con la 0.6.0) agrega `analysis.search.non_circular.global`
([formato](formato-ogs-json.md#v07-búsqueda-global-no-circular), [límites](limitaciones.md#búsqueda-global-no-circular-formato-v07-qué-hace-y-qué-no)).
Se verifica con las compuertas A1 a A10 y A2b del contrato (`briefs/06_CONTRATOS_CM.md`, F7.7, con las enmiendas E17a a E17f).
La vara principal son los checks no circulares del corpus de cSlope que nunca se habían medido (V036c, V036d, V039, V041a,
V041b, V051, V053 y V098) y los 15 checks no circulares de la batería. Las cifras salen de
[`verification/global/REPORT.md`](../verification/global/REPORT.md) (datos completos en `REPORT.json`), que CM-M2 regeneró con
las correcciones de la revisión adversarial (E17e), con semilla 0 y 500 candidatos, los valores por defecto, salvo en A2b. Se
midieron 55 modelos: los 40 de X37 (9 casos publicados, 5 `-nc` promovidos, 2 sintéticos y 24 taludes homogéneos) y 15 casos
más con búsqueda no circular. No hay errores.

| Compuerta | Qué mide | Resultado |
|---|---|---|
| A1 | Identidad: sin `global`, la salida es la de la 0.5.1 | **0 diferencias en 202 modelos** (variantes `own`, `search`, `fixed`, @0.4 y @0.6; 0 excepciones); los 26 modelos con agua sobre el terreno, idénticos |
| A2 | V053 con `global: {}` en la banda publicada (1,01 ± 3,50 %) y cSlope sobre la polilínea ganadora, ±1 % | **1,0103** (banda ≤ 1,0453); cSlope evalúa esa polilínea en 1,0101 (0,02 %) |
| A2b | Robustez frente a la semilla: V053 en la banda con la semilla 0 y con al menos 44 de las semillas 0 a 47 | **48 de 48** (mín. 1,0029, mediana 1,0077, máx. 1,0239; semilla 0: 1,0103); S2: mediana 0,7611 |
| A3 | Los 15 checks no circulares con `global: {}`: criterio de un lado, y ninguno sobre su FS sin `global` | **15 de 15**; ninguno sobre su FS sin `global` |
| A4 | Guarda de tracción: ninguna ganadora con `negative_lambda` ni `negative_effective_normal_major`; V051 ≥ 0,69; cSlope ±2 % | **38 ganadores del generador**, sin notas de tracción; V051 = 0,7071; cSlope a ≤ 0,10 % en los 38 (sin ninguna advertencia de cSlope) |
| A5 | Monotonía: FS con `global` ≤ FS sin `global` | **57 de 57**; `global` gana en 21 |
| A6 | Determinismo: tres corridas iguales y la misma salida con `parallel` | **55 de 55** deterministas; **55 de 55** idénticos con `parallel` |
| A7 | Costo: tiempo con `global` ≤ 4 × el circular (mediana de 3 corridas); WASM informado | Razón: **mediana 1,56, máximo 3,81** (V026-nc; margen de 0,19 frente al tope, el 4,8 % del tope). **WASM en Chrome: V053 2,83 y S2 1,94**; FS igual al nativo a ≤ 1,8e-14 |
| A8 | Barrido de 24 taludes: `global` no empeora ninguno, `evaluated` > 0 en al menos 23, sin avisos nuevos fuera de F7.2 | **24 taludes**; `evaluated` = 0 en 1 (TAL-H30-b60-f35-c5); `eligible` = 0 en 3 |
| A9 | Paridad del generador con el prototipo X37 (mejor candidato antes de refinar, a 1e-6) | Recocido: **31 de 40** iguales con el prototipo original; **40 de 40** con el alineado a las reglas del contrato. El bloque cambió en E17c y no tiene paridad |
| A10 | Puertas del repositorio | Todo en verde en CM-M2: 827 tests de `ogs-core` (con y sin `parallel`) y 356 checks de aceptación, `tsc` y vitest 4922. Las puertas finales de la integración están en [`docs/cm/CIERRE_CM.md`](cm/CIERRE_CM.md) |

Lo que dicen las compuertas con más detalle:

- **V053 (A2 y A2b).** Sin `global`, el refinamiento de la v0.6 da 1,0847 (+7,4 % sobre el publicado, fuera de la banda). Con
  `global: {}` baja a 1,0103. El generador halla la cuenca del bloque, y el descarte sucesivo la conserva. Las 48 semillas ganan
  con `global`. La búsqueda de cSlope da 1,0061 y el mínimo de las 48 semillas (1,0029) queda 0,3 % por debajo.
- **La guarda (A4).** V051 con la guarda da 0,7071 y la nota `non_circular_global_tension_rejected` (30 de 305 candidatos
  convergidos rechazados en la generación). Sin la guarda, X37 midió 0,630, y cSlope evalúa esa superficie en 1,048. A4 recorre
  también los ganadores de los demás casos y un subconjunto con `janbu_simplified`, `janbu_corrected` y `morgenstern_price`
  (`half_sine`, `trapezoidal` y `data_points`): 20 corridas de Janbu y Morgenstern-Price, 17 con ganador del generador. La
  primera versión solo recorría los 40 modelos con Spencer, y un error de cSlope excluía el caso en silencio (RCM-A-08); ahora
  sería una advertencia explícita, y no hubo ninguna.
- **El barrido de taludes (A8).** En los 24 taludes homogéneos, `auto` corre el recocido (no hay contactos), y `global` gana en
  10, con mejoras de hasta 0,14 %. Tres taludes no tienen etapa global efectiva (TAL-H30-b60-f35-c5 con `evaluated` = 0, y
  TAL-H30-b60-f20-c30 y TAL-H10-b60-f35-c30 con `evaluated` = 1, que no tienen candidato elegible). Los tres llevan la nota
  `non_circular_global_no_candidates`. El informe los separa: `eligible` = 0 en 3, aunque `evaluated` sume 1.
- **La paridad (A9).** Las 9 diferencias del recocido contra el prototipo original son candidatos que la guarda rechaza o que
  no convergen: el prototipo no los cuenta como generados.
- **El costo (A7).** El tiempo se mide con corridas secuenciales (no en paralelo). La columna «Refinamiento» del informe es la
  razón del refinamiento de la v0.6 sin `global` (de 1,00 a 2,91), para ver cuánto agrega la etapa global. El peor caso nativo,
  V026-nc con 3,81, deja un margen de 0,19.

### A7 en Chrome real

Se midió con `verification/global/a7_chrome.mjs` (resultado en `verification/global/a7_chrome.json`): el WASM de la web
(`wasm-bindgen --target web`) en HeadlessChrome 158, con la mediana de 3 corridas de `analyze_json` en la misma página. Antes se
había medido solo en V8 de Node (V053 2,86 y S2 1,96 en el informe actual); el navegador da cifras casi iguales.

| Modelo | Circular (s) | Con `global` (s) | Razón | FS con `global` frente al nativo |
|---|---:|---:|---:|---|
| V053 | 0,373 | 1,057 | **2,83** | 1,3e-15 |
| S2 | 0,351 | 0,680 | **1,94** | 4,4e-16 |

El FS coincide con el nativo a **1,8e-14 o menos** en las seis salidas medidas (circular, refinamiento y `global` de los dos
modelos; la mayor diferencia es la del refinamiento de S2, 1,8e-14). El motor no promete la salida idéntica byte a byte entre
el nativo y WASM. Es el criterio de A7 (el FS igual al nativo a 1e-9).

### Los reproductores de la revisión adversarial (RCM-A)

La lente A de la revisión dejó seis reproductores en `verification/global/repro/`. CM-M2 los corrigió con E17e y los midió antes
(el binario de CM-M, tope de 60 s) y después (el binario final, tope de 120 s):

| Reproductor | Antes | Después |
|---|---|---|
| `01_project_hang` (RCM-A-01: terreno casi plano con una capa profunda) | más de 60 s, sin terminar | FS 1,2705, 0,35 s (sin `global`, 0,17 s) |
| `02_max_vertices_9` (RCM-A-04) | 33 vértices con `max_vertices: 9` (FS 1,0103) | 9 vértices, FS 1,0194 |
| `03_all_hb_auto_bases` (RCM-A-02: todo Hoek-Brown, `auto`) | `block` sobre las bases del fondo del modelo (6,31 s) | mismo FS (7,0198), 4,91 s y la nota de tracción (20 rechazados); Hoek-Brown compite en la capa y las bases no cuentan para `auto` |
| `04_tension_note_zero_count` (RCM-A-03) | `tension_rejected` en 0 con la nota, sin explicación | mismo FS (0,7071); el contrato y la documentación dicen que el contador cuenta solo la generación y la nota, toda la etapa |
| `05_global_array` (RCM-A-05: `global` como arreglo) | exit 0 y `generated` = 0 | `InvalidModel`, exit 2 |
| `06_v053_shansep_layer4` (RCM-A-06) | `annealing`, FS 1,0844 (el bloque real: 0,8373) | `block`, FS 0,7563 |
| `06_v053_hoek_brown_layer4` (RCM-A-06) | `annealing`, FS 1,0844 (el bloque real: 0,8579) | `block`, FS 0,7724 |

Las cifras de las compuertas cambiaron poco con E17e:

| Cifra | Antes (CM-M) | Después (CM-M2) |
|---|---|---|
| V053 con `global: {}` | 1,0103 | 1,0103 |
| V053, semillas en la banda (de 48) | 48 | 48 |
| S2, mediana de 48 semillas | 0,7588 | 0,7611 |
| Polilíneas ganadoras evaluadas en cSlope (A4) | 14 | 38 |
| Resultados con `global` ≤ sin `global` (A5) | 52 | 57 |
| Gana `global` | 19 | 21 |
| Razón de costo, máxima | 3,81 | 3,81 |
| Tests de `ogs-core` | 809 | 827 |

### La robustez frente a la semilla (A2b, E17b y E17c)

Con la semilla 0, la primera versión del generador daba 1,0847 en V053: no pasaba. El 1,0395 del prototipo salía con la semilla
37, y elegir esa semilla como valor por defecto se descartó, porque sería ajustar el resultado a un solo caso. El barrido de
semillas mostró que el generador encontraba la cuenca del bloque, pero rara vez la conservaba:

| `generated` | Semillas que pasan la banda (≤ 1,04535) | Mínimo | Mediana | Semillas sin mejora (1,0847) |
|---|---:|---:|---:|---:|
| 500 | 10 de 48 | 1,0137 | 1,0674 | 18 de 48 |
| 2000 | 7 de 16 | 1,0200 | 1,0466 | 2 de 16 |

Una variante con una secuencia de Halton daba 48 de 48, pero la semilla solo desplazaba el índice: las 48 semillas generaban
casi el mismo conjunto de puntos, y A2b no medía nada. Con una **rotación de Cranley-Patterson** de la semilla, la robustez
seguía sin resolverse. Las variantes que se midieron con 48 semillas rotadas (V053 y S2, Spencer):

| Variante | V053, semillas que pasan | V053, mín. / mediana / máx. | V053, semilla 0 | S2, mediana | Razón de costo, mediana / máx. |
|---|---:|---|---:|---:|---|
| Halton, descarte sucesivo 4 → 3 → 1, rotada | 16 | 1,0047 / 1,0589 / 1,0847 | 1,0289 | 0,7822 | 2,86 / 3,68 |
| + base a la mitad de la capa | 20 | 1,0055 / 1,0504 / 1,0847 | 1,0847 | 0,8145 | 2,87 / 3,76 |
| + base a la mitad y proyecciones de 15° a 75° | 48 | 1,0029 / 1,0063 / 1,0264 | 1,0106 | 0,7731 | 2,97 / 3,27 |
| **Proyecciones de 15° a 75°, base en el contacto (la elegida)** | **48** | **1,0029 / 1,0077 / 1,0239** | **1,0103** | **0,7588** | **3,01 / 3,75** |

Lo que hizo la diferencia fue la inclinación de las proyecciones: las proyecciones de 45° a 90° daban cuñas pasivas, y 472 de
500 candidatos no convergían (en los primeros 40 de V053: 30 `not_converged`, 9 `invalid` por `m_alpha` y 1 convergido). Con 15°
a 75°, convergen 202 de 500. El detalle de las variantes que no dejaron descripción está en
[`verification/global/robustez.md`](../verification/global/robustez.md).

### Casos promovidos de la búsqueda global

Los 9 checks de F7.6 (V036c, V036d, V039 ×2, V041a, V041b, V051 y V098 con `non_circular` de la v0.6, y V053 con
`global: {}` de la v0.7) pasan a `verification/cases`, con su fuente y su tolerancia tal como vienen del corpus de cSlope. Los
problemas que ya tenían un caso con otros checks se llaman `<id>-nc`. Con el criterio de un lado
(`FS_ogs ≤ publicado · (1 + tol)`), los 9 pasan en A3 y en la aceptación: **9 de 9 promovidos, ninguno retenido**
(`verification/pending/CM/HOLD.json` está vacío, y `verification/pending/INDEX.md` suma 0 retenidos del lote CM). Son 8 casos
nuevos (V036c-nc, V036d-nc, V039, V041a-nc, V041b-nc, V051, V053 y V098-nc), de los cuales V053 es el único de la v0.7. El
conversor del oráculo acepta la versión 0.7 y omite `global` (cSlope corre su propia búsqueda). El recuento de casos y de
checks está en la tabla de arriba y en [`verification/cases/INDEX.md`](../verification/cases/INDEX.md).

### Reproducir

```sh
export TMPDIR="$(mktemp -d)"; export CARGO_TARGET_DIR="$TMPDIR/target"
cargo build --release -p ogs-cli && cp $CARGO_TARGET_DIR/release/ogs $TMPDIR/ogs
cargo build --release -p ogs-cli --features parallel && cp $CARGO_TARGET_DIR/release/ogs $TMPDIR/ogs-parallel

# Las compuertas A2 a A9 (el Python del oráculo lleva cslope==0.1.0 y shapely; los datos intermedios van a --work)
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely python \
  verification/global/run.py --bin $TMPDIR/ogs --parallel-bin $TMPDIR/ogs-parallel --work $TMPDIR/global-work

# A1: identidad contra la 0.5.1 (el binario base se compila desde el tag v0.5.1)
env -u PYTHONPATH -u PYTHONHOME python3 verification/tools/identity_vs_baseline.py --base $BASE_V051/ogs \
  --new $TMPDIR/ogs --normalize-version --include-reinforced --include-v05 --include-v06 --with-v06

# Las pruebas del motor (los tests de la etapa global) y la aceptación
cargo test -p ogs-core --release
```

A7 en Chrome (el WASM de `apps/web/src/wasm` servido desde una carpeta que tenga `a7_chrome.mjs`, `wasm/` y `models/`, con
`OGS_PLAYWRIGHT` apuntando a `playwright-core`; escribe `chrome.json` en esa carpeta, que es el `a7_chrome.json` del repositorio):

```sh
OGS_PLAYWRIGHT=<ruta a playwright-core> node verification/global/a7_chrome.mjs <puerto>
```

`run.py` tiene los pasos `measure`, `robust` (A2b), `a9`, `wasm` y `report` (`--steps`); `report` regenera `REPORT.md` y
`REPORT.json` sin volver a medir. El paso `a9` necesita un Python con el wheel 0.5.1 y el prototipo
(`--proto-python`, `docs/cm/exploracion/X37_proto/`), y el paso `wasm`, `wasm-bindgen` y Node. `verification/global/robustez.py` repite el barrido de A2b sobre un binario compilado.

## Resistencia de roca y discontinuidades (v0.8)

El bloque M1 agrega al formato las leyes Barton-Bandis y de curva τ–σ′n, la moduladora `anisotropy`, las familias de juntas `joints`, la resistencia residual y `analysis.strength_state`. Se publicó con la 0.7.0. Qué hace el formato y qué no hace: [formato](formato-ogs-json.md#v08-resistencia-de-roca-y-discontinuidades) y [límites](limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no).

### Casos publicados

Los 7 casos del bloque (20 checks) están en `verification/cases/`, y cumplen su tolerancia. COMPOUND-I, el talud izquierdo, está retenido en `verification/pending/M1/` y no cuenta en esos 20 (véase abajo). Los casos y sus checks por método están en la sección «Curva τ–σ′n, juntas y casos publicados de M1» de [`verification/cases/INDEX.md`](../verification/cases/INDEX.md).

| Caso | Qué es | Fuente | FS de ogs | Publicado | Diferencia |
|---|---|---|---:|---:|---:|
| V100 | curva τ–σ′n de potencia (`shear_normal`), círculo, Bishop | Jiang, Baker y Yamagami (2003), ejemplo 1, corpus de cSlope | 1,6678 | 1,66 | +0,47 % |
| V100-nc | la misma curva, superficie no circular | ídem | 1,5589 | 1,56 | −0,07 % |
| ROCPLANE-R0 | falla plana sin grieta, U de Hoek | RocPlane, *Verification Manual* §1.1 | 0,8184253889 | 0,8184254 | −1,4·10⁻⁸ |
| ROCPLANE-R1 | falla plana con grieta de tracción y agua (zw = 0,9·z) | ídem | 1,0654738169 | 1,0654738 | +1,6·10⁻⁸ |
| COMPOUND-D | *Compound Strength*, talud derecho, Morgenstern-Price | GeoStudio, ejemplo «Compound Strength» (Seequent), texto, después de optimizar | 1,8858 | 1,84 | +2,5 % |
| COMPOUND-I | el mismo, talud izquierdo | ídem | 1,0554 | 1,12 | −5,8 %, retenido |

- **Controles.** ROCPLANE-R1-roca (junta fuera de la ventana) y ROCPLANE-R1-kh0 (sin sismo) no tienen valor publicado. Se comparan con el modelo de un solo material de la v0.6.0, con tolerancia relativa de 1·10⁻⁹.
- **Dovela 7 de *Compound*.** τ = 74,989 kPa en ogs, frente a 74,987 kPa publicado. La prueba `e18a_slice_7_of_compound_strength` de `crates/ogs-core/tests/m1_joints.rs` recorre esa dovela.
- **COMPOUND-I (E18f).** Es Morgenstern-Price con búsqueda no circular y `global`, y está en `verification/pending/M1/` (`HOLD.json`), no en `verification/cases/`. Su FS queda 5,8 % por debajo del publicado (1,12). La aceptación compara a dos lados con la tolerancia del caso (3,45 %), y ahí falla. Por E18f se acepta con un criterio de un lado: FS ≤ publicado·(1 + 3,45 %) = 1,1586 y FS ≥ 0,9·publicado = 1,008. El motivo es que la búsqueda global de ogs encuentra una superficie más crítica que la optimización local de SLOPE/W; eso es conservador, pero no está demostrado. Las 82 bases de esa superficie están gobernadas por una junta. La prueba `test_m1_compound_one_sided_criterion` de `verification/differential/test_m1.py` aplica el criterio a COMPOUND-I y a COMPOUND-D, con la tolerancia del caso sin cambios.

### Batería diferencial M1

La batería tiene 18 modelos v0.8 en `verification/differential/cases_m1/`, cada uno en búsqueda y en su círculo fijo (el crítico de Bishop de cSlope sobre el mismo modelo). Son 66 checks: 33 de búsqueda y 33 de superficie fija. Con Bishop y Spencer, salvo M1-CUR-02, M1-MOD-02 y M1-MOD-03, que solo tienen Bishop. Resultado: **63 OK y 3 retenidos**. Es una batería de motor contra motor, sin valores publicados. El criterio E9b no cambia: en superficie fija, |Δ| ≤ 0,5 %; en búsqueda de un lado, FS_ogs ≤ 1,01·FS_cSlope.

| Familia | Modelos | Checks | Qué cubre |
|---|---:|---:|---|
| MOD, moduladora sobre Mohr-Coulomb | 6 | 20 | `anisotropy` en `mohr_coulomb`: signo, espejo y ventana. Tres casos de X40 sobre una banda, el talud simple de X38 §3.4 y dos sobre ACADS 1(a) |
| UND, no drenado | 1 | 4 | `anisotropy` en `undrained` (X38 §3.4) |
| SHA, SHANSEP | 1 | 4 | `anisotropy` en `shansep` (V047a) |
| CUR, curva τ–σ′n | 3 | 10 | `shear_normal`: I-8 e I-9 de X40 y V100 |
| BB, Barton-Bandis muestreado | 3 | 12 | `barton_bandis`, con los tres juegos de X39 §5 |
| JNT, junta con escalón (a = b) | 4 | 16 | junta Mohr-Coulomb: en contra del talud, a favor, espejo y ancha |

- **Juntas con escalón (E18g §1).** Con 50 dovelas, el FS de una junta con escalón puede saltar hasta 1,8 % entre los dos motores, porque una dovela del borde de la ventana cambia de roca a junta según cómo la corte cada motor. Por eso los cuatro modelos JNT se comparan con 200 dovelas en los dos motores. En el círculo fijo:

  | Modelo | Método | ogs | cSlope | Diferencia |
  |---|---|---:|---:|---:|
  | M1-JNT-01 | Bishop | 1,37212 | 1,37158 | +0,04 % |
  | M1-JNT-01 | Spencer | 1,40798 | 1,40742 | +0,04 % |
  | M1-JNT-02 | Bishop | 2,05172 | 2,05170 | +0,00 % |
  | M1-JNT-02 | Spencer | 2,04815 | 2,04813 | +0,00 % |
  | M1-JNT-03 (espejo de JNT-01) | Bishop | 1,37212 | 1,37158 | +0,04 % |
  | M1-JNT-03 (espejo de JNT-01) | Spencer | 1,40798 | 1,40742 | +0,04 % |
  | M1-JNT-04 | Bishop | 0,79861 | 0,79721 | +0,18 % |
  | M1-JNT-04 | Spencer | 0,79838 | 0,79655 | +0,23 % |

- **M1-CUR-02, sensibilidad a la malla de búsqueda (E18g §2, E18k §2).** En este modelo, una curva con meseta, la búsqueda por malla de los dos motores es sensible a la malla, del orden de ±1 %. Con 20 × 20 × 20, ogs da 1,12244 y cSlope 1,10989 (+1,13 %). Con 60 × 60 × 60, la malla que declara el modelo, ogs da 1,10996 y cSlope 1,11726 (−0,65 %: ogs encuentra un círculo más crítico). El mínimo que encuentra cada motor coincide a +0,007 % (1,10996 frente a 1,10989), y el check de búsqueda pasa con cualquiera de las dos referencias de cSlope. En el círculo fijo de la batería, ogs da 1,11744 frente a 1,11726 (+0,02 %).
- **M1-BB-02 con Spencer en el círculo fijo (E18i): retenido.** Es un material único Barton-Bandis (φr 30°, JRC 16, JCS 100 kPa). El círculo fijo sale 0,28 m más allá del pie y deja una dovela que pesa 5·10⁻⁵ del total, con σ′n = 0,2 kPa, bajo el umbral del tope de 70° (0,316 kPa). La raíz de λ existe (≈ 0,4165), pero en esa dovela Φ/F = 0,156, menor que `min_m_alpha` = 0,2. La admisibilidad E11b descarta todo λ ≥ 0,40, y Spencer termina en `not_converged` con `no_lambda_root`. Bishop de ogs da 1,6624, Morgenstern-Price 1,6604 y cSlope, con Spencer, 1,6626; la búsqueda de ogs con Spencer converge en 1,6626. La regla no se relaja: se endureció en R3 porque la versión débil admitía raíces espurias (FS +233 %). El resultado es una falla explícita y no una cifra errónea. Queda en `verification/differential/cases_m1/hold.json` como falla esperada estricta.

### Barton-Bandis frente a cSlope

cSlope 0.1.0 no tiene la ley Barton-Bandis. El conversor `verification/harness/to_cslope.py` la muestrea como una curva τ–σ′n: el punto (0, 0), 200 puntos con espaciado logarítmico entre 10⁻⁶·JCS y 2·JCS, y los nodos exactos de JCS y del tope de 70°. En los modelos de la batería, el error de muestreo medido en las σ′n del lazo de ogs es como máximo 0,0147 % (M1-BB-02), y la prueba lo exige ≤ 0,02 %. Es la medida de esos modelos, no una cota general del conversor (`barton_bandis_sampling_error`).

### Medición de la tanda RM1-F (E18l §4, E18m §2, E18o §1 y E18p)

`verification/differential/test_m1_medicion.py` (15 pruebas) mide la batería con `OGS_BIN`; sin ese binario, las pruebas se omiten. Son mediciones: no cambian ninguna tolerancia, y `oracle.json` se reproduce sin diferencias.

- **Representación del escalón.** Las dovelas críticas de cSlope se miran después del cálculo, en la superficie fija y en la búsqueda. Una dovela es no exacta si la moduladora del conversor, interpolada en su α, no da el valor del contrato: el factor de la junta si δ ≤ a, con δ calculado como el motor, y 1 si no. Se compara sin tolerancia. El check usa R+ (rampas del lado de la roca) si ninguna dovela es no exacta, si no R− (del lado de la junta), y si las dos fallan es «referencia no concluyente». En la batería, 15 checks con juntas usan R+ y uno R−: la búsqueda de Spencer de M1-JNT-04, donde cSlope da 0,7965919 con R− frente a 0,7965589 con R+, y ogs 0,7967127. Las pruebas cubren el modelo `edge_44.99995` de la confirmación (R+ 2,03802 frente a R− 2,65165; ogs 2,65163) y `step_44.999` de la lente A, que pasan a R− y quedan OK, y dos modelos que quedan no concluyentes: uno con dovelas no exactas en las dos representaciones y otro con bases horizontales en δ = a.
- **Cierre del oráculo.** Máximo relativo por modelo en superficie fija: CUR-01 2,2·10⁻¹⁶, CUR-02 9,95·10⁻⁴ (Bishop), CUR-03 1,45·10⁻⁴, BB-01 2,9·10⁻⁴, BB-02 9,3·10⁻⁴ y BB-03 2,7·10⁻⁴. Ninguno pasa de 1e-3. La prueba imprime los cinco mayores; CUR-01 y CUR-03 no salen en esa impresión.
- **Muestreo de Barton-Bandis** en las σ′n del lazo de ogs: BB-01 0,0077 %, BB-02 0,0147 % y BB-03 0,0048 %, sin dovelas bajo el primer nodo.
- **Borde numérico (E18q §1).** Un check con una junta A = B es «referencia no concluyente (borde numérico)» si alguna base de cSlope tiene |δ − a| ≤ 1·10⁻⁹°. Es la única tolerancia angular del contrato. En la batería no hay ninguna base en ese caso.
- **Tracción (E18q §2).** En las dovelas con σ′n ≤ 0 de una ley no lineal, se compara lo que aplica cSlope con la regla del contrato (F8.2 y F8.3). Si difiere en más de 1·10⁻³ relativo, o si no se puede medir, la referencia es no concluyente. Por eso M1-CUR-02 con Bishop queda retenido: cSlope aplica 2,80591 en una dovela con σ′n = −0,547769, y el contrato da 3. No se pudo volver exacta: el lazo de tangentes de cSlope compara contra una constante fija, `HB_TOLERANCE = 1e-4`, que el conversor no controla (E18q §2 ter y §2 quater).
- **Retenido.** `test_m1_retained_classifier_accepts_only_the_exact_cause` (`verification/differential/test_m1.py`) comprueba el `xfail` estricto con `raises=RetainedFailure`: solo la causa exacta de M1-BB-02 (Spencer, `not_converged`, `no_lambda_root`) cuenta como retenido. Cualquier otro fallo del check sale como falla. La inyección de la lente A (`converged`, FS 1000) debe fallar.

### Pruebas del motor

- `crates/ogs-core/tests/m1_format.rs` (19 pruebas): el formato v0.8. Cubre la puerta de versión y el orden del primer campo que falta (E18b), los rangos y las prohibiciones de cada ley (F8.2 a F8.7), la ida y vuelta de los tipos nuevos (F8.9) y las entradas del informe (F8.10). Un modelo con `"version": "0.8"` y sin campos nuevos da la misma salida (`f8_1_version_0_8_without_v08_fields_gives_the_same_output`).
- `crates/ogs-core/tests/m1_joints.rs` (43 pruebas): la moduladora, δ, el peso t de la roca y la selección de juntas (F8.4 y F8.5). Incluye las identidades G2 (moduladora 1, junta igual a la roca, a = b = 90), el espejo con `dip_direction` invertida y el signo de la moduladora (`x40_the_sign_with_the_search`). También la dovela 7 de *Compound*, los casos RocPlane con sus controles (`e18a_rocplane_r1_controls`) y el determinismo (`g7_two_runs_are_identical_and_the_figures_are_those_of_the_serial_build`).
- `crates/ogs-core/tests/m1_nonlinear.rs` (24 pruebas): Barton-Bandis y la curva, con τ y la tangente (F8.2 y F8.3). Incluye la tabla de Barton-Choubey (`e18a_barton_choubey_table`), las identidades con Mohr-Coulomb (`g2_jrc_zero_is_mohr_coulomb_without_cohesion`, `g2_a_straight_curve_is_mohr_coulomb`), el espejo (`g3_mirror_of_barton_bandis_and_the_curve`), V100 contra cSlope en sus superficies críticas (`v100_against_cslope_on_its_own_critical_surfaces`), las unidades (`g6_units_of_barton_bandis_and_the_curve`), el determinismo (`g7_two_runs_are_byte_identical`) y el caso retenido BB-02 (`e18i_spencer_on_bb02_fails_explicitly_and_the_others_agree_with_cslope`).
- Tanda RM1-F (E18l §1, §2 y §3). En `crates/ogs-core/tests/m1_nonlinear.rs`, el cierre del lazo con las curvas de la lente A: `e18l_s1_regression_scaled_positive` y `e18l_s1_regression_weighted`; y, con Barton-Bandis y números extremos, `e18l_s3_barton_bandis_with_extreme_numbers_is_mohr_coulomb` y `e18l_s3_overflowing_quotient_uses_the_difference_of_logarithms`. En `crates/ogs-core/tests/m1_joints.rs`, las notas de juntas: `e18l_s2_joint_step_with_a_equal_b_and_not_with_a_below_b`, `e18l_s2_joint_tie_with_the_same_orientation_and_another_law_or_window` y `e18l_s2_notes_come_in_a_fixed_order`.

### Identidad con la 0.6.0

Un modelo sin campos v0.8 da la misma salida, byte a byte, que la v0.6.0 con la versión normalizada: **0 diferencias en 228 modelos**. Los 4 modelos con campos v0.8 se saltan y se cubren con la batería diferencial. Lo mismo ocurre con la versión declarada como `"0.8"` (variantes `own@0.8`, `search@0.8` y `fixed@0.8`). Cómo se mide: [«Identidad con una versión anterior»](desarrollo.md#identidad-con-una-versión-anterior) de `desarrollo.md`.

### Web

- **Validación local frente al motor.** `apps/web/src/editor/state/parity.v08.test.ts`: con `OGS_V08_ENGINE=1` y `OGS_BIN`, la validación local y `ogs` dan el mismo veredicto y el mismo mensaje.
- **Unidades.** `apps/web/src/editor/state/units.v08.test.ts`: el FS en imperial es igual al del SI, campo por campo (G6). Hay una prueba por campo de esfuerzo nuevo; dejar un campo sin convertir cambia el resultado, y así se comprueba que cada prueba mide su campo.
- **Ida y vuelta.** `apps/web/src/io/ogsJson.v08.test.ts` y `verification/tools/test_web_roundtrip.py`: los 438 modelos dan la misma salida tras guardarlos desde la web.
- **Identidad de la web.** `apps/web/src/report/identity.v08.mjs`: 0 diferencias.
- **Qué cubre la identidad (E18q §4 bis).** Las excepciones de la identidad (E17f §2 y E18n) se deciden por bytes con la opción `previousRules`, que dibuja con las reglas anteriores: si esa salida es igual a la de la base, todo lo que no es la regla nueva no cambió. Lo que solo dibuja la regla nueva (la figura del método que rige, el encabezado repetido, el pie abreviado) se prueba con sus propias pruebas, `pdf.e18q.test.ts` y `pdf.e18q4bis.test.ts`. E18t fija que esta última genere sus salidas con la misma compresión, que incluya un control positivo y que su prueba de la figura recorra cada método del informe con dovelas.
- **Recorridos en Chrome.** `docs/m1/e2e/m1_*.mjs` cubren los paneles (Barton-Bandis, curva, moduladora, juntas, residual y estado de resistencia, las cinco capacidades juntas, el ejemplo `rajo_estratificado` desde el selector, Diagnósticos y axe) y el lienzo. `docs/fase3/iw/e2e/run_regression.sh` los corre con `OGS_V08_ENGINE=1`. La regresión completa da **66 guiones, 1780 OK y 0 FAIL**.

## Análisis probabilístico (formato v0.9)

La pata probabilística tiene tres partes (F9.9 de `briefs/09_CONTRATOS_M2.md`, con los criterios de la enmienda E19a.7):

1. **Filas publicadas de cSlope:** las 26 filas de confiabilidad de `verification.json` (clave `reliability`: 19 entradas,
   26 filas), convertidas a casos v0.9 en `verification/prob/cases/` (con `docs/m2/contrato/c2/filas/` como fuente).
2. **Oráculo:** el WASM de cSlope en el commit `0f07e7a` (no el wheel 0.1.0, que es 51 commits más viejo). Cómo se
   reproduce, con su hash, está en [`docs/m2/contrato/c2/oraculo/README.md`](../docs/m2/contrato/c2/oraculo/README.md).
   E19a dice que el arnés vuelve a dar las 26 filas, 0 diferencias con `verification.json`.
3. **Batería de minería:** tres modelos sintéticos (rajo con Hoek-Brown, napa y `kh`; botadero con c–φ correlacionados;
   relave con Su y gradiente), en Taylor y en Monte Carlo, contra el oráculo y contra `ref_prob.py`. Son siete casos.

Los 33 casos están en `verification/prob/cases/`, con su `INDEX.md`. Las referencias de identidad de las 26 filas están en
`docs/m2/contrato/ref/` (generadas con `gen_refs.py`); las de minería, en `verification/prob/refs/`. Los criterios están en
`verification/prob/criteria.py`, y el arnés es `verification/prob/run.py`.

### Resultado en esta rama

Arnés `verification/prob/run.py` con el `ogs` de este worktree (`ogs 0.7.0` del código de la rama), 33 casos:

| criterio | vinculantes | pasan | informativos | cumplen |
|---|---|---|---|---|
| `identity` (misma semilla y N que `ref_prob.py`, 1e-12; también la causa de las fallidas, las cotas de la PoF y `failures_seen_by`) | 38 | 38 | — | — |
| `oracle_taylor` (0,5 % de β del oráculo) | 17 | 17 | — | — |
| `oracle_mc` (media de 20 semillas del oráculo) | 21 | 21 | 9 | 3 |
| `programs` (rango de cSlope) | 13 | 13 | 10 | 1 |
| `ref_f92` (banda del esquema de F9.2, V062) | 9 | 9 | — | — |
| `published` (valor publicado) | — | — | 3 | 3 |
| **total** | **98** | **98** | **22** | **7** |

Son 120 checks: 98 vinculantes, todos pasan, 0 retenidos; 22 informativos, de los que cumplen 7. El recuento sale de la
tabla de `REPORT.md` que genera `run.py`. Los 9 informativos de `oracle_mc` son las filas V062 (E19a.4): 3 cumplen (b, c, f)
y 6 no. En V062 los 9 checks de `programs` son informativos y ninguno cumple.

Notas de lectura:

- **V101 (fila de Taylor, círculo de Bishop de E19a.8):** β lognormal = 2,326760541965967 en la referencia; el oráculo da
  2,32824 (vinculante, Δ = 0,0015) y el valor publicado de Hassan y Wolff (1999) es 2,336 (informativo).
- **El 2,9520 de V101 no es esta fila.** `docs/m2/contrato/c1/PROPUESTA.md` §8 y las pruebas de `m2_run.rs` lo dan para el
  prototipo de X48 con c, φ y γ lognormales (`s07`). La fila publicada usa normales y el círculo de E19a.8.
- **V062 (E19a.4):** el truncamiento con correlación difiere de cSlope; las cifras están en
  [Límites](limitaciones.md#análisis-probabilístico-formato-v09-qué-hace-y-qué-no). La referencia vinculante es la de F9.2
  (`ref_f92`), y la banda de cSlope es informativa.
- **V023 y V101 (`published`):** informativos, como indica E19a.7.

### Pata 3 en detalle: minería

| caso | modelo | variables | notas |
|---|---|---|---|
| `MIN-rajo-{taylor,mc}` | pared de 100 m, Hoek-Brown (σci 50 MPa, GSI 45, mi 11, D 0,8), napa que sube hacia la cresta, `kh` = 0,05 | GSI, mi (ρ 0,4), σci, D, γ | solo con Bishop: con Spencer, el motor no converge (`no_lambda_root`, guarda `m_α`) en 1,4 % de las muestras con el círculo de Bishop y en 4,1 % con el de Spencer (X51); [límites](limitaciones.md#8-muestras-fallidas-la-cola-débil-y-las-cotas-de-la-pof-e19b) |
| `MIN-botadero-{taylor,mc}` | botadero de 40 m a 36° (c 10 kPa, φ 33°, γ 19) sobre fundación competente | c, φ (ρ −0,5), γ | |
| `MIN-relave-{taylor,mc}` | talud de relave de 15 m a 2,5H:1V, Su = 15 kPa en la cresta, gradiente de 1,5 kPa/m | Su, gradiente (ρ 0,5), γ | |
| `MIN-rajo-napa-kh-lhs` | el rajo con napa (uniforme −10 a +2,5 m) y `kh` (triangular 0 a 0,12) como variables; LHS N = 2000; Bishop y Spencer | GSI, mi, napa, kh | solo se compara con `ref_prob.py` (identidad, también la causa `no_lambda_root` de las 232 fallidas de Spencer, las cotas de la PoF y `failures_seen_by`, E19b); no hay oráculo para esas variables |

Las tolerancias de la batería (`tol_caso` de la PoF a 0,10 relativo a la referencia, E19b.5, y de 0,04 en β_LN; 0,5 % en
Taylor) se fijaron antes de ver los resultados, según `verification/prob/README.md`. Con `max(tol_caso, 3·SE_dif)`, la banda de
la PoF la fija `tol_caso` solo en `MIN-relave-mc`; en los demás casos manda 3·SE_dif.

**Revisión RM2 y enmienda E19c (números del motor).** Los momentos efectivos que el informe da por variable se verifican contra
una referencia independiente de `ref_prob.py`: `crates/ogs-core/tests/data/m2/gen_moments_hp.py` (cuadratura de scipy centrada en la
ventana y racionales exactos; contrastada con las fórmulas cerradas a 400 dígitos con mpmath) y `moments_hp.json`, 1446 ventanas de las
cuatro marginales (ancho relativo 1e-2 a 1e-7, colas hasta |z| = 30, soportes que recorta el dominio). `tests/m2_moments.rs` exige
error ≤ 1e-9 en la media y ≤ 1e-6 en σ; el peor medido es 1,8e-11 y 4,8e-8 (la fórmula de E19a tenía 659 de las 1446 ventanas fuera, con σ
hasta 1e5 veces la real). En el mismo archivo, 57 pares (μ, s) del logaritmo de una lognormal con CV de 1e-8 a 1e160 contra `decimal`
a 80 dígitos (error 2e-16). La referencia ejecutable (`ref_prob.py`) y el motor dan los mismos bits en `effective_moments` (0 ulp) y en
`correlation_achieved` (Pearson y Spearman, `achieved.json`). Las sondas `s14` a `s17` de `docs/m2/contrato/c1/sondas/` guardan las cifras
antes y después (momentos, lognormal extrema, Taylor en los valores del modelo y correlación lograda). Las referencias de las 26 filas
y de la minería se regeneraron con la referencia de E19c; `verification/prob/run.py` da 98 de 98 checks vinculantes, los mismos de antes.

### Lo que no cubre

- **Slide2 #28-#36 y GeoStudio §2.22-2.23** no se convirtieron (`docs/m2/contrato/c2/FILAS.md` §8).
- **La identidad nativo/WASM (F9.3)** no se verifica en el bloque (véase [Límites](limitaciones.md#análisis-probabilístico-formato-v09-qué-hace-y-qué-no)).
- **`verification/cases/`** no incluye los casos v0.9: el CLI v0.7.0 y el arnés cruzado no los leen. Con el CLI v0.7.0, `run.py`
  falla limpio: escribe `el motor no admite version 0.9` y sale con código 2 (medido).

### Reproducir

```sh
# Arnés: corre ogs analyze por caso y escribe REPORT.md y report.json en --out (sale con 0 si todo vinculante pasa)
python3 verification/prob/run.py --ogs <binario ogs> --out "$TMPDIR/prob" --jobs 4

# Pruebas de los casos y del arnés (necesitan shapely)
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 python3 -m pytest verification/prob -q

# Ejemplos de docs/formato-ogs-json.md contra el esquema 0.9 y el binario
env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema \
  python docs/tools/validar_ejemplos.py --ogs <binario ogs> --schema schema/ogs-0.9.schema.json

# Wheel: construir como en .github/workflows/wheels.yml, instalar en un venv y correr su pytest
cd crates/ogs-py && bash scripts/prepare-license-files.sh
uv run --python 3.13 --no-project --with maturin maturin build --release --locked --compatibility pypi -i python3.13 --out "$TMPDIR/ogs-py-dist"
uv venv -p 3.13 "$TMPDIR/ogs-py-venv" && VIRTUAL_ENV="$TMPDIR/ogs-py-venv" uv pip install "$TMPDIR"/ogs-py-dist/*.whl pytest
OGS_PY_TEST_HOOKS=0 "$TMPDIR/ogs-py-venv/bin/python" -m pytest crates/ogs-py/tests -q
```

Medido en esta rama: el arnés da 33 casos, 98/98 vinculantes; `pytest verification/prob`, 19 pasan; el wheel, 397 pasan y 3
se omiten (dos de pánico, que requieren el wheel con `test-hooks`, y una de `test_wall`, que pide `OGS_BIN`). Con
`OGS_BIN` apuntando al `ogs` de la rama, el wheel da 398 pasan y 2 omitidas. El validador de ejemplos da 21 ejemplos y 162
fragmentos, todos OK.

Para regenerar las referencias, los casos y la minería (`gen_refs.py`, `build_cases.py`, `mining/build_mining.py`), véase la
sección «Regenerar» de [`verification/prob/README.md`](../verification/prob/README.md).

## xslope 1.1.0 como columna informativa

El harness tiene una tercera columna: [xslope](https://github.com/njones61/xslope) 1.1.0 (Apache-2.0) corre los mismos
checks que el valor publicado y ogs. **No es un juez.** Los criterios de aceptación siguen siendo el publicado y ogs. xslope
es una segunda opinión independiente, en otro motor y con otro rebanado. El código está en `verification/harness/to_xslope.py`
(el conversor) y `verification/xslope/` (`run.py`, el informe `REPORT.md` y `REPORT.json`, y sus pruebas).

**Qué se convierte.** Solo `bishop` y `spencer`, con superficie fija (círculo o polilínea) o búsqueda circular con ventanas,
materiales `mohr_coulomb` y `undrained`, agua piezométrica, `ru` y `unit_weight_sat`. Lo demás (Morgenstern-Price, Janbu,
búsqueda no circular, Hoek-Brown, `strength_limit`, cargas, sismo, grieta y refuerzos) no se corre: se cuenta en el informe por
rasgo, como `Unsupported(<rasgo>)`. Por eso **la búsqueda global no circular tampoco se compara con xslope**: sus checks son
`Unsupported: búsqueda no circular`.

**Resultado** (informe `v1`, xslope 1.1.0, Python 3.13.14, contra los casos de `verification/cases`):

| Clase | Checks |
|---|---:|
| Convertidos, superficie fija | 80 |
| Convertidos, búsqueda | 102 |
| No convertidos (`Unsupported`, por rasgo en `REPORT.md`) | el resto |

| Superficie | Filas con dato | Mediana \|xs − ogs\| | Máximo \|xs − ogs\| | Veredicto |
|---|---:|---:|---|---|
| Fija | 80 | **0,029 %** | 0,116 % (V091, Bishop) | **80 concordancias, 0 discrepancias** (criterio: ≤ 0,5 %) |
| Búsqueda (diagnóstico) | 100 de 102 | 0,098 % | 25,79 % (V060a, Bishop) | solo «diagnóstico» |

- **En superficie fija, los 80 checks concuerdan** dentro de 0,5 %: el mismo círculo o la misma polilínea da el mismo FS en dos
  motores independientes. Es la evidencia de que la fórmula y la conversión coinciden.
- **En búsqueda, cada motor halla su superficie,** y la fila es solo un diagnóstico. 22 filas difieren más de 0,5 %. En cada
  una se evalúa cada motor, como superficie fija, sobre el círculo crítico del otro. En 21 de las 22, xslope sobre la
  superficie de ogs da el FS de ogs (dentro de 0,5 %): lo que difiere es la superficie que halla cada búsqueda. **V020** es el
  caso típico: ogs da 1,3330 con un círculo en (18,29; 24,17) de radio 9,74; xslope halla otro, con 1,4381, y sobre el círculo
  de ogs da 1,3327 (−0,03 %). La búsqueda de xslope no llegó a la superficie de ogs. La excepción es **V104a** (Bishop): xslope
  sobre el círculo de ogs, de 4,29 de radio, da 2,3239 (+0,78 % frente a ogs).
- **Dos filas sin dato:** V005 con Bishop y con Spencer, porque la rejilla semilla de xslope no dio ningún círculo dentro de las
  ventanas.

**Reglas de la conversión que no son evidentes:**

- **Agua embalsada.** Con una piezométrica se fija `water_loads = 'auto'`: solo así xslope carga el terreno con el peso y el
  empuje del agua donde la línea queda sobre él. Con `'manual'` la ignora (de −7 % a −18 % en V089, V091 y V092).
- **`undrained` con gradiente.** ogs usa `Su = max(0, Su0 + (datum − y)·g)`, y xslope (`cp`), `Su = c + max(0, r_elev − y)·cp`.
  Coinciden solo con `y ≤ datum` y `g ≥ 0`, así que se convierte únicamente si ninguna base puede quedar sobre el datum. Si no,
  es `Unsupported`.
- **`undrained` con Su = 0.** xslope rechaza `cp` sin resistencia en su preflight, y se escribe como `mc` con `c = φ = 0`.
- **Parche del preflight.** La búsqueda circular de xslope exige un círculo de partida aunque se pida la semilla de rejilla.
  `surface_supplied_preflight()` marca la superficie como suministrada solo durante la búsqueda. Depende de un nombre interno de
  xslope: **hay que volver a probarlo con cada versión**, y el script exige `xslope==1.1.0` exacto.

`REPORT.json` es determinista: dos corridas dan el mismo archivo, salvo `generated_at`.

```sh
# informe (xslope==1.1.0 exacto; con otra versión sale con un error)
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with xslope==1.1.0 \
  python verification/xslope/run.py --ogs target/release/ogs

# pruebas (un test por regla de conversión, uno de Unsupported y uno de punta a punta con V044)
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with xslope==1.1.0 --with pytest \
  python -m pytest -q verification/xslope
```

## Refuerzos (v0.4): qué se verifica y con qué

- **Identidad sin refuerzos** (gate de cada ola): `verification/tools/identity_vs_baseline.py --base <binario v0.2.0>
  --new target/release/ogs` compara byte a byte los modelos sin refuerzos del corpus con el binario de la v0.2.0, en
  cinco variantes (`own`, `search`, `fixed`, `search@0.4`, `fixed@0.4`). Resultado de R11 (lente A): **0 diferencias en 121
  modelos** (29 con refuerzos se saltan: la v0.2.0 rechaza el campo). **Una sola excepción declarada:** V065 sin
  refuerzos, que la v0.2.0 rechazaba por redondeo y ahora se analiza
  ([Limitaciones](limitaciones.md#excepción-a-la-identidad-con-la-v020-círculos-con-la-tangente-vertical-v065)).
  Con la v0.3.0 como base (bloque F3G), la herramienta lee las **excepciones declaradas** de
  `verification/tools/identity_exceptions.json`: V019 en `search` y `search@0.4` (E15j-8), donde solo cambian los
  contadores `search.evaluated` y `search.valid`. Se informan aparte («EXCEPCIÓN V019 [search]: E15j-8») y no cuentan; el
  resultado es **0 diferencias, 2 excepciones y 18 modelos con agua sobre el terreno** listados
  ([Limitaciones](limitaciones.md#segunda-excepción-a-la-identidad-con-la-v030-contacto-de-aire-capilar-v019-e15j-8)).
  La tercera excepción (γw por defecto de un archivo imperial con agua y sin `water.unit_weight`, E15l-6 y E15m-6) no
  aparece en la compuerta porque ningún modelo imperial del corpus usa agua
  ([Limitaciones](limitaciones.md#tercera-excepción-a-la-identidad-con-la-v030-γw-por-defecto-en-imperial-e15l-6-e15m-6)).
- **Oráculo** (`crates/ogs-core/tests/f3r_oracle.rs`): las siete filas de F4.13, 16 de dirección inclinada y nueve de
  capacidad de X17 contra cSlope 0.1.0, con 0,1 % (0,25 % en las dos de `interface` donde gobierna la integral). Con
  E14o-9, las filas pasivas `inc_up30_pas` e `inc_up45_pas` pasan a ser elementos **embebidos** que cruzan la masa con
  `along ≥ cos 88°` (estado `compression_ignored`, nota emitida y FS del oráculo), y se agregan filas de `bond` e
  `interface` cuya capacidad no está acotada por `tensile_capacity`. Antes, R11A-09 midió que esas filas cruzaban en el
  aire o no cruzaban: no probaban la regla de compresión.
- **Los 23 casos v0.4 y D24 a D27:** véanse arriba. La revisión R11 (lente A) midió los 30 checks de los casos v0.4 contra
  cSlope: coinciden a `|Δ| ≤ 0,192 %` (el peor, V065).
- **Conversor al oráculo** (`verification/harness/to_cslope.py`, `test_to_cslope.py`): desde E14o-11 **valida los
  rangos** como lo hace `ogs` (`force` y capacidades ≥ 0, `spacing` > 0, longitud > 0, `bonded_length` en (0, L],
  `friction_angle` en [0, 90), `coverage` en (0, 1], `length1` y `length2` ≥ 0, `angle` en (−90, 90) y tablestaca con
  `x1 = x2`). Antes aceptaba cinco documentos que `ogs` rechazaba con código 2 (`force < 0`, longitud 0, tablestaca
  inclinada, `bonded_length` mayor que `L` y `angle = 90`), con el riesgo de comparar un modelo inválido. Los 30 checks
  de los casos v0.4 se siguen convirtiendo sin rechazos.
- **`ogs bench`** (E14o-15): usa la mayor versión entre la que declara el modelo y la que el método necesita (0.3 para
  Morgenstern-Price y Janbu), y **no baja** un modelo 0.4. Antes, con `--method morgenstern_price`, `janbu_simplified`,
  `janbu_corrected` o `all` (el valor por defecto), el motor rechazaba V037 con `InvalidModel: reinforcements requiere
  version "0.4"` (R11B-04). Test: `cargo test -p ogs-cli`.

## Muros de contención (`.ogw.json` v0.1 y v0.2)

Las cifras de esta sección están medidas en la rama `mb-dc` con el binario `ogs 0.7.0` compilado de su código
(`cargo build --release -p ogs-cli --offline`, commit `0766312` más los cambios de documentación y CI). Los muros no
tienen identidad con versiones anteriores: son un formato nuevo, y su salida no se compara con ninguna 0.x. Las
guías de cada tipo, con sus ejemplos y sus fragmentos, están en [`muro-anclado.md`](muro-anclado.md) y
[`empujes-y-muros.md`](empujes-y-muros.md).

### Valores publicados

Las tolerancias son las de la guía (y las de `docs/tools/validar_ejemplos_muro.py`, en el campo `publicados=`).

| Caso (ID) | Magnitud | Publicado | Calculado | Diferencia | Tolerancia | Fuente de la cifra calculada |
|---|---|---:|---:|---:|---:|---|
| Kramer 11.1 (O6) | `P_A`, kN/m | 55,3 | 55,344 | +0,08 % | 0,5 % | `seismic.static_thrust` |
| Kramer 11.1 (O6) | `K_AE` | 0,362 | 0,36234 | +0,09 % | 0,5 % | `seismic.rows.0.kae` |
| Kramer 11.1 (O6) | `P_AE`, kN/m | 72,3 | 72,336 | +0,05 % | 0,5 % | `seismic.rows.0.pae` |
| Kramer 11.1 (O6) | `ΔP_AE`, kN/m | 17 | 16,991 | −0,05 % | 2 % | `seismic.rows.0.delta_pae` |
| Kramer 11.1 (O6) | `M_volc`, kN·m/m | 137 | 136,96 | −0,03 % | 1 % | `seismic.rows.0.overturning_moment` |
| Das, tablestaca (O7) | `L₄`, m | 4,8 | 4,7417 | −1,21 % | 1,5 % | `sheet_pile.l4` |
| Das, tablestaca (O7) | `D`, m | 5,46 | 5,4027 | −1,05 % | 1,5 % | `sheet_pile.embedment` |
| Das, tablestaca (O7) | `M_máx`, kN·m/m | 209,39 | 209,58 | +0,09 % | 0,5 % | `sheet_pile.max_moment` |
| Craig 6.4 (O12) | FS al volcamiento | 2,58 | 2,5844 | +0,17 % | 1 % | `stability.cases.0.fs_overturning` |
| Craig 6.4 (O12) | FS al deslizamiento | 1,38 | 1,3797 | −0,02 % | 1 % | `stability.cases.0.fs_sliding` |
| BS 8110 3.16 (O13, fuente secundaria) | FS al deslizamiento | 1,56 | 1,5677 | +0,49 % | 1 % | `stability.cases.0.fs_sliding` |
| BS 8110 3.16 (O13) | FS al volcamiento | 4,94 | 4,9486 | +0,18 % | 1 % | `stability.cases.0.fs_overturning` |
| ASDIP 2.0 (O14, manual) | FS al volcamiento | 4,4 | 4,3930 | −0,16 % | 1 % | `stability.cases.0.fs_overturning` |
| ASDIP 2.0 (O14) | FS al deslizamiento | 1,58 | 1,5844 | +0,28 % | 1 % | `stability.cases.0.fs_sliding` |

Las cifras de Kramer, Das y Craig están en las tablas de §7 de `empujes-y-muros.md`. Las de BS 8110 y ASDIP, en su §7.5.
El muro berlinés FHWA (O1) se comprueba con el validador (ejemplo `fhwa-ejemplo-1`, tabla de §6 de `muro-anclado.md`).

### Contraste con el motor LEM (O8)

Medido con `cargo test -p ogs-wall --release --test mb2_lem_crosscheck -- --nocapture` (3 pruebas, 0,48 s):
`P_AE` del motor de equilibrio límite frente a EM-4, en el caso S2 (`crates/ogs-wall/tests/data/sintetico_s2_muro.ogw.json`):

| `k_h` | `P_AE` LEM (kN/m) | `P_AE` EM-4 (kN/m) | Diferencia |
|---:|---:|---:|---:|
| 0,0 | 38,5739259720 | 38,5739255074 | +0,000001 % |
| 0,2 | 61,7233562469 | 61,7233560347 | +0,000000 % |
| 0,4 | 103,1339416504 | 103,1339411741 | +0,000000 % |
| 0,6 | 213,4495363235 | 213,4495365832 | −0,000000 % |

Rankine y Coulomb estático sin `k_v`: +0,000002 % y +0,000001 %. Tolerancia de la prueba: 0,1 %.

### Regresión de la primera parte (O4, caso sintético S1)

`ogs wall crates/ogs-wall/tests/data/sintetico_s1.ogw.json` da 45 alternativas: 36 factibles y 9 inviables
(`bond_exceeds_max`). El óptimo es 3,4 m y 15° con 1264,45; el segundo, 3,2 m y 20° con 1322,83 (brecha de 4,62 %). La presión activa de Broms lleva
la sobrecarga (MB-19 y MB-21); el fixture se regeneró con `verification/wall/oraculo.py`.
La comparación con el fixture `oraculo_mb.json` (1539 magnitudes numéricas de las 45 alternativas) se hizo con un script
de un solo uso que no está en el repositorio: la diferencia relativa máxima es 1,3·10⁻¹³ (`R_pila`, s = 3,4 m, θ = 10°), y
las 9 alternativas inviables coinciden en factibilidad; sus etiquetas son las del motor (véase
[limitaciones](limitaciones.md#diseño-de-muros-ogwjson-v01-y-v02-qué-hace-y-qué-no)).
Las pruebas versionadas de esa regresión son `test_oraculo_mb.py` (el fixture se regenera y se compara byte a byte) y
`crates/ogs-wall/tests/mb_sweep.rs`.

### Pruebas y puertas medidas

| Prueba | Resultado | Comando |
|---|---|---|
| `ogs-wall` (todas las pruebas) | **244 pasan**, 0 fallan y 2 ignoradas (las regresiones privadas `mb_private.rs` y `mb2_private.rs`) | `cargo test -p ogs-wall --release --no-fail-fast` |
| Contraste con LEM (O8) | **3 pasan** | `cargo test -p ogs-wall --release --test mb2_lem_crosscheck` |
| Esquemas y oráculo Python (`test_schema_wall.py` y `verification/wall`) | **152 pasan** | `OGS_BIN=… python -m pytest -q verification/wall verification/tools/test_schema_wall.py` |
| `pytest verification` completo, sin la ida y vuelta de la web | **2052 pasan**, 2 omitidas y 3 xfailed | `OGS_BIN=… python -m pytest -q verification --ignore=verification/tools/test_web_roundtrip.py` |
| Validador de las guías de muro | `muro-anclado.md`: 1 ejemplo y 7 fragmentos; `empujes-y-muros.md`: 3 ejemplos y 12 fragmentos; OK | `docs/tools/validar_ejemplos_muro.py --ogs target/release/ogs` |
| Validador de `formato-ogs-json.md` (no cambia con esta tarea) | 20 ejemplos y 159 fragmentos; OK | `docs/tools/validar_ejemplos.py --ogs target/release/ogs` |
| Pruebas de la CI de la web (`src/ci`) | **10 pasan** | `pnpm exec vitest run src/ci` (desde `apps/web`) |

Tiempo y tamaño:

- `ogs wall` sobre `sintetico_s1` (45 alternativas) y sobre `fhwa-ejemplo-1`: cerca de 1 ms en cada caso (`time`, con
  resolución de 1 ms). El informe JSON pesa 100 691 y 100 643 bytes.
- `apps/web/scripts/build-wasm.sh` compila y genera `ogs_wasm_bg.wasm` (807 857 bytes; 270 511 con `gzip -9`) y
  `ogs_wall_wasm_bg.wasm` (507 593 bytes; 170 531 con `gzip -9`). Con la caché de `cargo` caliente, 14,4 s.
  La CI comprueba ahora que el segundo `.wasm` existe (paso `wasm` de `.github/workflows/ci.yml`).

### Reproducir

```text
cargo build --release -p ogs-cli
cargo test -p ogs-wall --release --no-fail-fast
OGS_BIN=target/release/ogs env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project \
    --with jsonschema --with pytest python -m pytest -q -p no:cacheprovider verification/wall verification/tools/test_schema_wall.py
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with jsonschema \
    python docs/tools/validar_ejemplos_muro.py --ogs target/release/ogs
```

## Muro continuo anclado (`.ogw.json` v0.3)

Las cifras de esta sección están medidas sobre la rama `mb3-e-t5` (a partir de `376ee479`) con el CLI `ogs` integrado de
MB3-E, compilado del commit `369fcd2e` de MB3-OP1; los conteos de las puertas son los de la rama al cierre de la
documentación. El `anchored_wall` no tiene identidad con versiones anteriores (es un tipo nuevo), pero la 0.3 lee los
tipos de la 0.1 y la 0.2 con el mismo informe, byte a byte. La guía, con el método, los avisos y los ejemplos, es la
[Parte II de `muro-anclado.md`](muro-anclado.md#parte-ii--muro-continuo-anclado-v03); sus límites, la
[subsección de `limitaciones.md`](limitaciones.md#muro-continuo-anclado-ogwjson-v03).

### Valores publicados

Seis casos, en `crates/ogs-wall/tests/data/mb3e_*.ogw.json`, con **24 comprobaciones**, todas dentro de su tolerancia (la
mayor diferencia es +1,34 %, en `p_s` de FHWA, con 3 % de tolerancia). Las cifras salen de
`verification/wall/oraculo_mb3.py` (su `--out` escribe la comparación) y las del motor, de `ogs wall` sobre cada documento.
Las tolerancias son las de las pruebas del motor: la mitad de la última cifra impresa o el redondeo propagado, no un
margen ajustado; cada cifra con su página (las del FHWA, A-5 a A-9 del apéndice A del GEC 4) y ningún texto de las fuentes.

| Caso | Magnitud | Publicado | Motor | Diferencia | Tolerancia | Página |
|---|---|---|---|---|---|---|
| FHWA ej. 1 | `p_e` (kPa) | 43,6 | 43,57 | −0,07 % | 0,50 % | p. A-5 |
| FHWA ej. 1 | `p_s` (kPa) | 3,2 | 3,243 | +1,34 % | 3,00 % | p. A-5 |
| FHWA ej. 1 | `T₁` tributaria (kN/m) | 168 | 168,49 | +0,29 % | 0,50 % | p. A-6 |
| FHWA ej. 1 | `T₂` tributaria (kN/m) | 172 | 172,14 | +0,08 % | 0,50 % | p. A-6 |
| FHWA ej. 1 | carga del sello (kN/m) | 37 | 36,71 | −0,77 % | 2,00 % | p. A-7 |
| FHWA ej. 1 | `M₁`, voladizo (kN·m/m) | 76 | 75,69 | −0,41 % | 1,00 % | p. A-6 |
| FHWA ej. 1 | `pl²/10` (kN·m/m) | 66 | 65,83 | −0,26 % | 1,00 % | p. A-6 |
| FHWA ej. 1 | `DL₁` (kN) | 435 | 436,09 | +0,25 % | 0,50 % | p. A-7 |
| FHWA ej. 1 | `DL₂` (kN) | 445 | 445,53 | +0,12 % | 0,50 % | p. A-7 |
| FHWA ej. 1 | `L_b,req` de la fila 2 (m) | 8,9 | 8,91 | +0,12 % | 1,00 % | p. A-9 |
| FHWA ej. 1 | `L_f,geom` de la fila 1 (m) | 5,7 | 5,737 | +0,65 % | 1,00 % | fig. A-3, p. A-8 |
| FHWA ej. 1 | `L_f,geom` de la fila 2 (m) | 3,9 | 3,897 | −0,08 % | 1,00 % | fig. A-3, p. A-8 |
| Das ej. 9.5 | `σ′` de Rankine, 1.er tramo (kPa) | 16,27 | 16,267 | −0,02 % | 0,03 % | p. 463 |
| Das ej. 9.5 | `σ′` de Rankine, 2.º tramo (kPa) | 35,97 | 35,970 | 0,00 % | 0,01 % | p. 463 |
| NYSDOT GDP-11 ap. F | `p_s = K_A·q` (kPa) | 5,19 | 5,147 | −0,84 % | 1,60 % | p. F-3 |
| NYSDOT GDP-11 ap. F | `σ′` de Rankine, 1.er tramo (kPa) | 39,46 | 39,114 | −0,88 % | 1,60 % | p. F-3 |
| Das ej. 10.3 | FS de fondo | 2,86 | 2,8607 | +0,02 % | 0,17 % | pp. 523-524 |
| USS p. 116 | FS de fondo | 2,05 | 2,0450 | −0,24 % | 0,29 % | p. 116 |
| Caltrans ej. 10-2 | FS de fondo | 1,54 | 1,5376 | −0,16 % | 0,32 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | `W`, peso del bloque (kN/m) | 551,65 | 551,650 | 0,00 % | 0,13 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | `q·b` (kN/m) | 45,971 | 45,971 | 0,00 % | 0,16 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | `S`, corte en el bloque (kN/m) | 218,909 | 218,909 | 0,00 % | 0,33 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | `Q`, empuje (kN/m) | 379,441 | 378,712 | −0,19 % | 0,23 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | resistencia total (kN/m) | 583,756 | 582,297 | −0,25 % | 0,38 % | pp. 10-20 y 10-21 |

Los casos de GEC 4 ej. 2 (apéndice A, ejemplo de diseño 2, pp. A-23 a A-29) y GEC 4 ap. C no son documentos, sino pruebas
unitarias de la viga y de las cargas (`mb3a_published.rs` y `mb3c_published.rs`):

| Caso | Magnitud | Publicado | Motor | Tolerancia | Página |
|---|---|---:|---:|---:|---|
| GEC 4 ej. 2 | `T₁`, `T₂`, `T₃` tributarias con `p_e` = 90,7 kPa (kN/m) | 223, 204 y 238 | dentro de 0,5 | 0,5 | A-23 a A-25 |
| GEC 4 ej. 2 | `T_H` por rótula con `p_e` = 91 kPa (kN/m) | 224, 205 y 239 | dentro de 0,5 | 0,5 | A-23 a A-25 |
| GEC 4 ej. 2 | `M₁` (kN·m/m) | 88 | 87,63 | 0,5 | A-24 |
| GEC 4 ej. 2 | `M₂` (kN·m/m) | 46 | 46,07 | 0,5 | A-24 |
| GEC 4 ej. 2 | `M₄` (kN·m/m), corregido | 102 | 102,38 | 0,5 | A-25 |
| GEC 4 ej. 2 | `M_s` (kN·m), corregido | 256 | 255,94 | 0,5 | A-29 |
| GEC 4 ap. C | `M_A` en el último anclaje (kN·m/m) | 721 | 721,04 | 0,5 | C-2 |

El libro imprime `M₄` = 103 y `M_s` = 258; el recalculado es 102,4 y 256 (errata 10 de la evidencia previa), y entra el
recalculado. El método de la rótula de USS 1984 (problema 3, pp. 118 a 121) también está fijado en `mb3a_published.rs`, con las cargas
de la rótula en kip/ft de la p. 120.

### Contraste y neutralidad

| Comparación | Resultado | Prueba |
|---|---|---|
| FHWA ej. 1 escrito como 0.3 frente al muro berlinés de la 0.1 (`examples/fhwa-ejemplo-1.ogw.json`) | los 17 números comunes (`p_e`, `p_s`, `P_ap`, `T_H` ×2, `R`, `DL` ×2, `L_f,geom` ×2, `L_f` ×2, `L_b,req` ×2, `L_b` ×2 y el recubrimiento) coinciden con una diferencia relativa de **6,1·10⁻¹⁶** como máximo | corrida de esta documentación con `ogs wall` |
| Los 38 documentos de la 0.1 y la 0.2 leídos por la 0.3 | **0 diferencias**, byte a byte | `mb3_frozen_v01_v02.rs` |
| Los 53 documentos 0.3 sin `basal`, antes y después de D | **0 diferencias** en informe y CSV. Después cambian solo, y a propósito: el texto de dos avisos (MB3-DF), el aviso de la inclinación en 6 documentos (MB3-OP1) y el supuesto `bond_transfer` en los 53 (MB3-E12). La base se regeneró en cada paso, comprobando que no cambiaba ninguna otra clave, y el CSV sigue igual | `mb3d_neutrality.rs` |
| El motor frente al prototipo Python (`verification/wall/prototypes/`) | `wall`: 80 documentos, a 1e-9 de la escala; `basal`: 88 documentos y 27 errores; filas: 118 documentos (los 115 de B y 3 con `spt_n` de MB3-E12); el aviso de la inclinación se agrega a 15 de ellos y ninguna otra clave cambia | `mb3c_proto_fixture.rs`, `mb3d_basal_proto_fixture.rs`, `mb3b_proto_fixture_rows.rs` |

El oráculo público recalcula con la fórmula cerrada del libro las cifras de Das 9.5, NYSDOT, Das 10.3 y Caltrans:
**30 de 30 comprobaciones** dan bien; las de USS p. 116 y FHWA no se recalculan allí.

### Pruebas y puertas medidas

| Prueba | Resultado | Comando |
|---|---|---|
| `ogs-wall` (todas las pruebas, 57 binarios de prueba) | **578 pasan**, 0 fallan y 2 ignoradas (las regresiones privadas `mb_private.rs` y `mb2_private.rs`) | `cargo test --release -p ogs-wall --locked --no-fail-fast` |
| Pruebas publicadas de la 0.3 (`mb3_frozen_v01_v02`, `mb3a_published`, `mb3c_published`, `mb3d_basal_published` y `mb3d_neutrality`) | **23 pasan** (1, 2, 6, 9 y 5) | `cargo test --release -p ogs-wall --locked --test mb3a_published --test mb3c_published --test mb3d_basal_published --test mb3d_neutrality --test mb3_frozen_v01_v02` |
| Oráculo público de los seis casos | **30 de 30** comprobaciones | `python3 verification/wall/oraculo_mb3.py --out <archivo>` |
| `pytest verification` completo, sin la ida y vuelta de la web (con `target/release/ogs` enlazado al CLI integrado) | **2817 pasan**, 5 omitidas y 3 xfailed (378,56 s) | `OGS_BIN=… python -m pytest -q -p no:cacheprovider verification --ignore=verification/tools/test_web_roundtrip.py`, con `--with cslope==0.1.0 --with shapely --with jsonschema --with pytest` |
| Validador de las guías de muro | `muro-anclado.md`: 3 ejemplos y 30 fragmentos; `empujes-y-muros.md`: 3 ejemplos y 16 fragmentos; OK | `docs/tools/validar_ejemplos_muro.py --ogs <CLI integrado>` |

### Reproducir

```text
cargo build --release -p ogs-cli
cargo test -p ogs-wall --release --no-fail-fast
python3 verification/wall/oraculo_mb3.py --out /tmp/oraculo-mb3.json
OGS_BIN=target/release/ogs env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project \
    --with cslope==0.1.0 --with shapely --with jsonschema --with pytest python -m pytest -q -p no:cacheprovider \
    verification --ignore=verification/tools/test_web_roundtrip.py
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with jsonschema \
    python docs/tools/validar_ejemplos_muro.py --ogs target/release/ogs
```

## Bindings y CLI

- **`ogs-py`** (`crates/ogs-py/tests/`): además de los tests de humo, `test_v03.py` (22 pruebas) cubre el formato v0.3 a
  través del wheel: polilínea (con los valores de cSlope de V047a para Spencer, M-P y Janbu corregido, el ajuste al
  terreno y los dos estados `invalid`), no drenado (constante, con gradiente y con gradiente negativo y piso, D18),
  M-P con sus funciones, Janbu con `correction_factor` y el aviso `interslice_shear_exceeds_strength` sobre la
  polilínea A de D-1. Necesita el wheel construido con `maturin` (véase [`crates/ogs-py/README.md`](../crates/ogs-py/README.md)).
- **`ogs-py` v0.4:** `crates/ogs-py/tests/test_v04.py` cubre los refuerzos a través del wheel: las 32 filas de X17
  contra el oráculo, los cinco tipos, los tres modelos de `pullout`, los estados de `reinforcement_forces`, las notas de
  refuerzos, las identidades de la tablestaca, la compuerta de versión y los rechazos con su ruta JSON.
- **`ogs-py` v0.5:** `crates/ogs-py/tests/test_v05.py` cubre la grieta de tracción, el agua embalsada y los pilotes de
  Ito-Matsui a través del wheel: los cuatro ejemplos de [`formato-ogs-json.md`](formato-ogs-json.md) (grieta seca, embalse al
  pie, Ito-Matsui y grieta con UDL y profundidad automática) con sus fragmentos; las filas contra el oráculo a 0,1 %
  (55 de X21, 3 de R12 con agua embalsada activa, 28 de X22 y la de `ru` con piezométrica); la neutralidad entre v0.3 y
  v0.5, el espejo, la monotonía con `water_fill`, la compuerta de versión, los rechazos con su ruta y la salida siempre
  finita; y las reproducciones de las revisiones R12 y R13: E15l-1, -5, -6, -7 y -11, y E15m-1, -2, -6, -7 y -15 sin marcas
  (E15m-15 revisa E15l-2 y fija la grieta sobre una discontinuidad contra cSlope, con `face_height`). Son 173 pruebas en
  `test_v05.py` y 264 en `crates/ogs-py/tests`: con el wheel de producción pasan 262 y se omiten las 2 de pánico, y con el
  wheel de `--features test-hooks` pasan las 264; no hay ninguna `xfail`.
- **`ogs-py` v0.6** (R15B-06): `crates/ogs-py/tests/test_v06.py` (108 pruebas) prueba la v0.6 a través del wheel, en lugar del
  test del stub de antes: Hoek-Brown y SHANSEP en círculo fijo con las filas de X28 y X30 (el producto contra el prototipo
  de la envolvente completa a 0,1 %, y contra cSlope solo como cota), la búsqueda no circular con V001-nc, V050b, V093-nc y
  V103 y con el modelo `berm_exit_below_bench.json` de R15-M3 (la nota `non_circular_not_refined`; V103 ya refina desde
  E16x, así que no sirve para esa nota), las combinaciones de F6.5 y los campos `strength` y `search.non_circular` del
  informe. La docstring del paquete y `crates/ogs-py/README.md` documentan la v0.6. Con el wheel de producción pasan los
  370 y se omiten 2 (las de pánico, que necesitan `--features test-hooks`); medido con
  `pytest crates/ogs-py/tests -q` sobre el wheel de esta rama (372 pruebas en total).
- **`ogs`**: `verification/tools/test_cli_usage.py` fija que el mensaje de uso lista los cinco métodos de `ogs bench`, y
  `crates/ogs-cli` (8 pruebas) prueba que `ogs bench` no baja la versión de un modelo 0.4 y que el uso lista
  `tension_crack`, `lateral_pressure`, `capacity` y `soil_force` (E15l-25). Con R15B-13, `ogs bench --method all` (el valor
  por defecto) **omite Bishop** si el modelo trae `analysis.search.non_circular`, lo avisa por stderr y mide los otros cuatro
  métodos; un `--method bishop` explícito sigue dando el error del motor. El uso (`ogs` sin argumentos) documenta además
  `strength` y `search.non_circular` del informe.
- **Esquema:** `verification/tools/test_schema.py` compara el esquema con el binario en una tabla de documentos; con
  E13l-8 incluye la polilínea sin `methods` (el esquema y el motor la rechazan), y con el bloque de refuerzos compara
  también [`schema/ogs-0.4.schema.json`](../schema/ogs-0.4.schema.json) (que acepta 0.1 a 0.4 y rechaza lo mismo que el
  motor). Con la v0.5 compara [`schema/ogs-0.5.schema.json`](../schema/ogs-0.5.schema.json) (que acepta 0.1 a 0.5, agrega
  `analysis.tension_crack`, `lateral_pressure` y `capacity`, y rechaza lo mismo que el motor). Con la v0.6 compara [`schema/ogs-0.6.schema.json`](../schema/ogs-0.6.schema.json) (que acepta 0.1 a 0.6, agrega los materiales
`hoek_brown` y `shansep` y `analysis.search.non_circular`, y rechaza lo mismo que el motor salvo lo que JSON Schema no puede
expresar, E16n: el orden de `ocr_by_elevation` y las reglas de F6.5 que relacionan dos partes del documento). Con `test_cli_usage.py`,
594 pruebas (medido con `OGS_BIN=$PWD/target/release/ogs pytest verification/tools/test_schema.py verification/tools/test_cli_usage.py`). Con E16z, el esquema 0.6 admite `null` en `non_circular.seeds` y `non_circular.max_vertices`, como los demás campos opcionales.

## Rendimiento (bench)

Medición de spike, en una sola máquina (AMD Ryzen 9 9900X, 24 hilos), sobre V047a con búsqueda 20 × 20 × 20 con
refinamiento y 50 dovelas; mediana de 5 repeticiones
([`bench/RESULTS.md`](../bench/RESULTS.md), generado el 2026-11-25):

| método | nativo, 1 hilo (ms) | Chrome headless, WASM (ms) | Chrome / nativo |
|---|---:|---:|---:|
| Bishop simplificado | 50,16 | 55,90 | 1,11 |
| Spencer | 217,21 | 231,50 | 1,07 |

Sirve para el orden de magnitud, no para comparar versiones. Gate de FS: nativo, nativo paralelo, `node-wasm` y
Chrome dan el mismo FS (error relativo ≤ 2,25e-16). **Esta tabla es anterior a los métodos de la Fase 3a: no mide
Morgenstern-Price ni Janbu.** `ogs bench --method` los admite.

## Reproducir

```sh
# Aceptación y pruebas del motor
cargo test -p ogs-core --release --no-fail-fast
cargo test -p ogs-core --test acceptance -- --nocapture

# Harness frente a cSlope (escribe REPORT.md y report.json en --out; el informe publicado es verification/REPORT.md)
uv run --python 3.13 --no-project --with cslope==0.1.0 --with shapely \
  python verification/harness/run.py --cases verification/cases --ogs target/release/ogs --out "$TMPDIR/verif"

# Batería diferencial (informe verification/differential/REPORT.md)
uv run --python 3.13 --no-project --with cslope==0.1.0 --with shapely \
  python verification/differential/run.py --ogs target/release/ogs

# Batería diferencial M1 (formato v0.8): las cifras de cSlope que sirven de oráculo, sin escribir nada
uv run --python 3.13 --no-project --with cslope==0.1.0 --with shapely \
  python verification/differential/m1_oracle.py --check
# Con el bloque M1; sale con código 7 si algún check no retenido falla
uv run --python 3.13 --no-project --with cslope==0.1.0 --with shapely \
  python verification/differential/run.py --ogs target/release/ogs --require-m1

# Pruebas en Python del importador, el esquema y la ida y vuelta
uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely --with jsonschema --with pytest \
  python -m pytest -q verification

# Tests de Python del binding (wheel de crates/ogs-py, véase su README)
$TMPDIR/ogs-py-venv/bin/python -m pytest crates/ogs-py/tests -v

# Ejemplos de docs/formato-ogs-json.md (contra schema/ogs-0.9.schema.json)
env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema python docs/tools/validar_ejemplos.py \
  --schema schema/ogs-0.9.schema.json

# Bloque F3B (batería con --require-f3b, identidad con la 0.4.0 y pruebas de F3B): véase
# «Reproducir F3B», en la sección «Hoek-Brown, SHANSEP y búsqueda no circular (v0.6)»

# Búsqueda global no circular (v0.7) y xslope: véanse «Reproducir» en la sección «Búsqueda global no circular (v0.7)»
# y los comandos de «xslope 1.1.0 como columna informativa»
```

## Informes

- [`verification/REPORT.md`](../verification/REPORT.md): aceptación y harness frente a cSlope.
- [`verification/global/REPORT.md`](../verification/global/REPORT.md) (y `REPORT.json`, `robustez.md`): las compuertas de la
  búsqueda global no circular v0.7.
- [`verification/xslope/REPORT.md`](../verification/xslope/REPORT.md) (y `REPORT.json`): la columna informativa de xslope.
- [`verification/differential/REPORT.md`](../verification/differential/REPORT.md): batería diferencial, incluida la
  Fase 3a, los modelos D18 a D23 de R10, el bloque v0.5 (D28 a D42) y el bloque F3B (F3B-HB-01 a F3B-NC-V034a), regenerado
  con el motor de R15. La batería M1 (formato v0.8) no está en ese informe: véase «Batería diferencial M1» en [«Resistencia de roca y discontinuidades (v0.8)»](#resistencia-de-roca-y-discontinuidades-v08).
- [`verification/cases/INDEX.md`](../verification/cases/INDEX.md): los casos, con sus checks por método y versión (182 casos: 151 anteriores a
  F3B, 16 promovidos de F3B, 8 del bloque CM y 7 del bloque M1, v0.8).
- [`verification/pending/`](../verification/pending/INDEX.md): checks retenidos y problemas que el importador no
  convierte, con el motivo de cada uno.
- [`bench/RESULTS.md`](../bench/RESULTS.md): rendimiento.
- [`docs/fase3/d1/DIAGNOSTICO.md`](fase3/d1/DIAGNOSTICO.md): diagnóstico de las soluciones inadmisibles de Spencer en
  polilíneas en V.
- [`docs/reviews/`](reviews/): revisiones adversariales.
