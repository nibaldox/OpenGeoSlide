# Cierre del bloque M1: resistencia de macizos rocosos y discontinuidades (formato v0.8)

Bloque M1, 29-nov-2026. Rama `m1-integracion` sobre `main` `45b7e2e` (v0.6.0). Plan: [`PLAN_M1.md`](PLAN_M1.md). Contrato: [`briefs/07_CONTRATOS_M1.md`](../../briefs/07_CONTRATOS_M1.md), con F8.0 a F8.15 y las enmiendas E18a a E18t. Exploración: [`exploracion/X38.md`](exploracion/X38.md) a [`X44.md`](exploracion/X44.md).

El formato es la **v0.8**. La versión del programa que sale con el bloque es la **0.7.0** (propuesta; el usuario elige el número al publicar). `Cargo.toml` sigue en 0.6.0. **Nada de este bloque está publicado.**

## Olas

| Ola | Qué hizo | Escritores (modelo) | Integrada en |
|---|---|---|---|
| M1-0 | Tipos v0.8, esquema 0.8, ganchos y pruebas en rojo (motor y web) | E0: Opus (`claude-opus-5-5`); W0: Sonnet (`claude-sonnet-5-5`) | `b9bc064` (motor), `b5c8e49` (web) |
| M1-1 | Motor: juntas (E1), Barton-Bandis y curva (E2, con E2b para Spencer); verificación (V1); web: panel de materiales (W-A) y lienzo y salidas (W-B) | E1: Fable (`claude-fable-5-2`); E2 y E2b: Opus; V1: Sonnet; W-A: Fable; W-B: Sonnet | `5b3456c`, `863bad4`, `c4ad52a`, `0d4878c`, `2c18752`, `f9395a4`, `7ffea8a`, `72ca699`, `5251221`, `5d54a52` |
| M1-2 | Cierre: formato (D1), límites (D2), verificación y desarrollo (D3), prueba de `nonlinear_not_converged` (C1) | Haiku (`claude-haiku-5-5`) | `710d4e7`, `179fc3a`, `5538381`, `3a1dc89` |
| RM1 | Revisión adversarial con tres lentes de Terra (GPT-6.1), solo lectura, sobre clones congelados en `de1bbdd`. Las tres dieron «no apto» | Terra (`gpt-6.1-terra`) | Sin integración: son informes |
| E18l | Arbitraje de la revisión y tanda de correcciones | Coordinador | `1cdddfa` |
| RM1-F | Correcciones: motor (E3), medición (V2), web (W3) y documentación (D5) | Haiku, en las cuatro | `11fe8c8`, `ed029a0`, `82dcb2e`, `8b6143f`, `9cfbdcc`, `2b1720f`, `eff4cc0`; contrato `4989d68` |
| RM1C | Confirmación de las correcciones con Terra. Se cortó por el límite de uso del proveedor | Terra (`gpt-6.1-terra`) | `263a30b` (E18o), `1f6db8b` (E18p) |
| RM1C2-F | Correcciones de la segunda pasada RM1C-2 (E18q): motor, medición, PDF e identidad, y documentación | E3, V2, W3 y D7: Haiku (`claude-haiku-5-5`) | `08f3d1d` |
| RM1C3-F | Corrección de la tercera pasada (E18r): la prolongación y el recorte de la polilínea | E3 y D7: Haiku (`claude-haiku-5-5`) | `ebedf0c` |
| RM1C3-F2 | Correcciones de las revisiones RM1C-3b y RM1C-3p (E18s y E18t): casos límite declarados y pruebas de §4 bis | W3 y D7: Haiku (`claude-haiku-5-5`) | <!-- SHA --> |

**Reparto de modelos.** Por decisión del usuario, del 28-nov-2026, los subagentes usaron solo Haiku (`claude-haiku-5-5`) desde la tanda de M1-2 en adelante (`escritores.jsonl`, 15:22). Las revisiones las hizo Terra (GPT-6.1), también por decisión del usuario («Usa terra»; GPT-OSS quedó descartado y Gemini en `agy` no tenía cuota). Esto reemplaza el reparto de D6 de [`PLAN_M1.md`](PLAN_M1.md) (documentación y código a Fable, Opus y Sonnet; revisión con Antigravity).

Los commits de la tabla son los de `git log --merges m1-integracion` desde `45b7e2e`. Los de RM1 son los clones, no integraciones.

## Qué cambia

**El formato v0.8** ([detalle](../formato-ogs-json.md#v08-resistencia-de-roca-y-discontinuidades), [límites](../limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no)). Cinco capacidades nuevas, todas con `"version": "0.8"`:

- **Barton-Bandis** (`barton_bandis`): φr, JRC y JCS, con tope de 70° y sin tracción.
- **Curva τ–σ′n** (`shear_normal`): de 2 a 100 puntos, con extrapolación del último tramo y su nota.
- **Moduladora de anisotropía** (`anisotropy`): multiplica c y φ (o Su) según el ángulo de la base.
- **Juntas** (`joints`): de 1 a 4 familias por material, con ley propia y regla de la familia de menor ángulo δ.
- **Resistencia residual** y `analysis.strength_state` («peak» o «residual»).

**El lazo de σ′n generalizado** (F8.8, con el cierre de la ley de E18l §1). El punto fijo de Hoek-Brown pasa a toda ley no lineal. La convergencia pide, además de |ΔF| ≤ 1e-6·F, que la ley de cada dovela cierre a 1e-4. Notas nuevas: `nonlinear_tension`, `shear_normal_extrapolated`, `joint_step`, `joint_tie`, y el aviso `nonlinear_not_converged`.

**La web.** Paneles de materiales y de análisis con validación local, unidades SI e imperial y ayuda por campo. El lienzo muestra el achurado de juntas. El PDF y el CSV traen la ley de cada base. Diagnósticos avisa de escalones, de familias con la misma orientación y de curvas que bajan (E18l §5).

**El informe.** El PDF repite encabezados en las tablas que pasan de página y abrevia el título largo (RM1-B-05 y RM1-B-03, E18n).

**Identidad.** La salida del motor no cambia: el CLI da 0 diferencias frente a la 0.6.0 en 228 modelos (4 con campos v0.8 saltados, porque el binario base no los lee; 26 con agua sobre el terreno, incluidos). En la web, la salida conserva sus excepciones declaradas: las 15 de figura de E17f §2, que vienen de la 0.4.0, y las 2 del PDF de `no_circular_v06` por encabezados repetidos y título abreviado (E18n). Esas 2 se deciden por bytes (E18o §2), y las 15 de E17f §2 también, con `previousRules` (E18q §4 bis): las 15 de hoy lo cumplen.

**El ejemplo del rajo.** `examples/rajo_estratificado.ogs.json`: macizo Hoek-Brown con una estratificación Barton-Bandis y una familia Mohr-Coulomb. Es una demostración sin valor publicado, fuera de «Casos de verificación».

**La verificación.** 182 casos y 376 checks (antes, 175 y 356). Casos publicados nuevos: V100 y V100-nc, RocPlane R0 y R1 (con dos controles) y *Compound Strength* derecho (+2,5 %), 20 checks en 7 casos. *Compound* izquierdo (−5,8 %) queda en `verification/pending/M1/` (E18f). La batería diferencial M1 tiene 18 modelos y 66 checks, con 63 OK y 3 retenidos (M1-BB-02, Spencer, E18i; M1-CUR-02, Bishop, E18q §2 quater). Detalle en [`verificacion.md`](../verificacion.md#resistencia-de-roca-y-discontinuidades-v08).

## Puertas

Medidas en `1f6db8b` (`$TMPDIR/m1-coord/gates/int_final2.log`, que termina en `DONE`).

| Puerta | Resultado |
|---|---|
| `cargo fmt --all --check` y `clippy -D warnings` | sin diferencias ni avisos |
| `ogs-core`, serie y `parallel` | **932 pasan**, 0 fallan, 3 ignoradas |
| Aceptación | **376 checks**, 0 fallas |
| `ogs-cli` | 9 pasan |
| `pytest verification` | 1945 pasan, 1 omitida, 1 xfail |
| Identidad con la 0.6.0 (CLI) | **0 diferencias en 228 modelos** |
| Harness frente a cSlope | 376/376 OK; cSlope reproduce 358/376 |
| Batería diferencial | fase 3a 71 OK y 1 «ambos sin solución»; v0.4 12/12; v0.5 58/60 (2 explicados); F3B 41 OK y 1 explicado; búsqueda 28/28; fija 28/28; 0 fallas |
| Documentación (`validar_ejemplos.py`) | 20 ejemplos y 159 fragmentos OK |
| Wheel (`ogs-py`) | 373 pasan, 2 omitidas |
| Web sin motor | 5592 pasan y 496 omitidas |
| Web con motor (`OGS_V07_ENGINE=1`, `OGS_V08_ENGINE=1`) | 6088 pasan; `tsc` y build OK; 25 archivos en el precache |
| Identidades de la web | `f3b` 15 excepciones de figura frente a v0.4.0; `v07` 17 (15 de E17f y 2 de E18n) frente a `b75f38a`; `v08` 2 (E18n) frente a v0.6.0; todas exit 0 |

**Regresión de Chrome**: 68 guiones, 1803 OK, 0 FAIL (`reg_final.log`). Corrió sobre `6d2e815`, anterior a E18o y E18p, que no cambian los guiones de esa lista.

### Cifras por ola

| Punto | ogs-core (pruebas) | Aceptación (checks) | Harness (cSlope) | Identidad con la 0.6.0 | Fuente |
|---|---|---|---|---|---|
| Base 0.6.0 (`45b7e2e`) | 827 | 356 | 356 (355) | — | `CIERRE_CM.md` |
| Tras M1-0 (`99f6468`) | 854 pasan y 26 fallan (RED previstos) | — | — | — | `int_m10.log` |
| Tras M1-1 (`894d022`) | 920 pasan, 1 falla | 377, 1 falla | 377 (376 OK, 1 FALLA; cSlope 358) | 0 en 228 | `int_m11a.log` |
| Tras E18j (`b0fcc72`) | 922 | 376, 0 fallas | 376 (cSlope 358) | 0 en 228 | `int_m11b.log` |
| Tras C1 (`3a1dc89`) | 925 | 376, 0 fallas | 376 (cSlope 358) | 0 en 228 | `int_m12.log` |
| Tras RM1-F (`4989d68`) | 932 | 376, 0 fallas | 376 (cSlope 358) | 0 en 228 | `int_rm1f.log` |
| Final (`1f6db8b`) | 932 | 376, 0 fallas | 376 (cSlope 358) | 0 en 228 | `int_final2.log` |

**Web, por ola:**

- Base 0.6.0: 4974 tests con motor; regresión de Chrome, 53 guiones, 1440 OK (`CIERRE_CM.md`).
- Tras M1-1: 6049 tests con motor y regresión de 66 guiones, 1780 OK, 0 FAIL (`escritores.jsonl`, W-A, nota final, reproducida por el coordinador).
- Final: 6088 con motor y 68 guiones, 1803 OK (ver arriba).

## La revisión independiente (RM1)

Tres lentes de Terra (GPT-6.1), cada una en un clon congelado de solo lectura. Las tres dieron «no apto». La lente A (motor), la B (web) y la C (el ingeniero que firma) se corrieron sobre `de1bbdd`. Antes de Terra, la lente A se intentó con Gemini en `agy` (sin cuota) y con GPT-OSS (sin revisión válida). El primer intento de Terra lo cortó un filtro del proveedor, por falso positivo de vocabulario.

| Lente | Qué revisó | Informe | Hallazgos | Veredicto |
|---|---|---|---|---|
| **A** | Motor: lazo de σ′n, medición, junta, Barton-Bandis | `RM1_A.md` | 7: 3 ALTA, 3 MEDIA, 1 BAJA | **no apto** |
| **B** | Web, PDF, tablas y foco | `RM1_B.md` | 7: 1 ALTA, 5 MEDIA, 1 BAJA | **no apto** |
| **C** | El ingeniero que firma: escalón, empates, versión, PDF | `RM1_C.md` | 5: 2 ALTA, 3 MEDIA | **no apto** |

Los hallazgos ALTA y MEDIA, con lo que decidió E18l (las ALTA las reprodujo el coordinador con el CLI):

| Hallazgo | Revisor | Decisión | Dónde |
|---|---|---|---|
| RM1-A-01, el lazo terminaba solo por ΔFS | A (ALTA) | ALTA, reproducido. Cierre de la ley en cada dovela | E18l §1 |
| RM1-B-06 y RM1-C-01, escalón A = B sin aviso | B y C (ALTA) | ALTA, reproducido. Aviso `joint_step` | E18l §2 |
| RM1-A-07 y RM1-C-02, empate de familias por orden | A y C (ALTA) | MEDIA: es la regla contratada (E18a). Aviso `joint_tie` | E18l §2 |
| RM1-A-02, rampa de 0,01° del conversor | A (ALTA) | MEDIA: afecta la referencia, no el FS de ogs | E18l §4 |
| RM1-A-03, cota del muestreo Barton-Bandis | A (MEDIA) | MEDIA: medición del muestreo | E18l §4 y §6 |
| RM1-A-04, `xfail` demasiado amplio | A (MEDIA) | MEDIA: solo su causa exacta | E18l §4 |
| RM1-A-05, cierre del oráculo sin comprobar | A (MEDIA) | MEDIA: medición del cierre | E18l §4 |
| RM1-B-02, «Hoek-Brown: N pasadas» con otras leyes | B (MEDIA) | MEDIA: rótulo según la ley | E18l §5 |
| RM1-B-04, la tabla redondea a cero | B (MEDIA) | MEDIA: precisión adaptativa | E18l §5 |
| RM1-B-05, el PDF no repite encabezados | B (MEDIA) | MEDIA: encabezados en continuaciones | E18l §5 |
| RM1-B-07, el foco cae en el cuerpo | B (MEDIA) | MEDIA: foco a la fila vecina | E18l §5 |
| RM1-C-05, el PDF es ambiguo con A = B | C (MEDIA) | MEDIA: δ ≤ A es junta, δ > A es roca | E18l §5 |
| RM1-B-01 y RM1-C-04, el motor dice 0.6.0 | B y C (MEDIA) | Se resuelve con la subida a 0.7.0 | E18l §8 |
| RM1-C-03, el PDF y el CSV no reproducen la geometría | C (MEDIA) | Fuera de alcance: ya pasaba en 0.6.0 | E18l §7 |

Los BAJA (RM1-A-06 y RM1-B-03) también se corrigieron. Hallazgo nuevo del coordinador: con una curva que baja, el punto fijo del lazo puede no ser único. Con `weighted`, el FS de Bishop es 1,22281, 1,30969 y 1,29844 con 39, 40 y 41 dovelas, y cSlope da 1,21321 y 1,21533. Se documenta y se avisa; no se resuelve en v0.8 (E18l §0 y §6).

## Las enmiendas

Una línea por enmienda:

- **E18a:** cierra X43 y X44 (selección y transición de juntas, ángulo agudo, moduladora, casos de referencia *RocPlane* y *Compound*, y pruebas de valor).
- **E18b:** orden de `first_v08_field` y mensajes de dos rechazos (grieta y presión lateral).
- **E18c:** cierra M1-0 y congela las firmas de `joints.rs`, `nonlinear.rs` y `strength.rs`.
- **E18d:** cierra la fase A de M1-1; `joints::select` devuelve el peso de la roca t, y se fija el tope de radio de la batería.
- **E18e:** fase B de W-B: `strength` llega al lienzo; límite de 120 s para `cases.r15`.
- **E18f:** arbitraje de *Compound*: el izquierdo pasa a `pending/M1`, con criterio de un lado (FS ≤ publicado·1,0345 y FS ≥ 0,9·publicado).
- **E18g:** clasifica las fallas de la batería en tres grupos (escalón, malla y radio, y Spencer) y fija la regla de la tracción.
- **E18h:** fase A de W-A: `rajo_estratificado` como demostración y foco de Diagnósticos en los campos v0.8.
- **E18i:** Spencer con Barton-Bandis en M1-BB-02 no converge (`no_lambda_root`): se mantiene E11b y queda como xfail estricto.
- **E18j:** cierre de la fase B de W-A: títulos, demostraciones fuera de «Casos de verificación» y aviso al abrir una demostración.
- **E18k:** cifras finales de la batería con el oráculo regenerado (escalón, M1-CUR-02 y la residual de Barton-Bandis); hallazgos de D1 sobre el formato.
- **E18l:** arbitraje de la revisión RM1 y tanda de correcciones: cierre de la ley, avisos de juntas, medición, web y versión.
- **E18m:** precisiones de la tanda RM1-F: detección con las dovelas reales de cSlope y cifras de la medición. La regla de la rampa de §1 la reemplaza E18p.
- **E18n:** excepciones de identidad del PDF (encabezados en continuaciones y título abreviado), declaradas en los guiones.
- **E18o:** hallazgos de la confirmación RM1C: representaciones R+ y R− del escalón (reemplaza E18m §1), y opción de reglas anteriores en `pdf.ts` con comparación por bytes (reemplaza E18n §2).
- **E18p:** el borde δ = a en R−: una dovela no exacta se define por el valor de la moduladora, sin tolerancia angular (reemplaza la definición de E18o §1).
- **E18q:** segunda pasada RM1C-2: la junta de una polilínea sigue el tramo, borde numérico y tracción en la medición, PDF (negrita y `previousRules`), identidad por bytes y `identityE18n.ts` sin `pdftotext`; M1-CUR-02 con Bishop queda retenido (63 OK y 3 retenidos).
- **E18r:** tercera pasada RM1C-3 (RM1C3-01): la prolongación y el recorte de una polilínea fija heredan la inclinación del tramo declarado que contiene su punto medio, también en la búsqueda no circular; límite del borde exacto (1 ulp del lector de `serde_json`), declarado y no cambiado en la 0.7.0.
- **E18s:** arbitraje de la revisión RM1C-3b (solo el motor): RM1C3B-01, tramos extremos más angostos que 1·10⁻⁹ del ancho, y RM1C3B-02, el 1 ulp en tramos cortos, se declaran y no se corrigen en la 0.7.0 (decisión del usuario).
- **E18t:** arbitraje de la revisión RM1C-3p (el PDF y la identidad): RM1C3P-01 y RM1C3P-02 (MEDIA) se corrigen en las pruebas de §4 bis, con controles positivos y con cada método de la figura; el código del informe no cambia.

## Tanda RM1-F y confirmación RM1C

**Tanda RM1-F** (E18l y E18m; Haiku en las cuatro):

- **E3 (motor):** cierre de la ley en el lazo de σ′n; notas `joint_step` y `joint_tie`; Barton-Bandis con números extremos. En la batería solo cambia CUR-02 y MP, de 6 a 10 pasadas (9,6·10⁻⁸ relativo).
- **V2 (medición):** rampa del conversor, retenido por su causa exacta, cierre del oráculo y muestreo de Barton-Bandis (E18m §2: cierre máximo 9,95·10⁻⁴ en CUR-02; muestreo máximo 0,0147 % en BB-02).
- **W3 (web):** hallazgos de la lente B, avisos de juntas en Diagnósticos, ayuda del escalón y excepciones de identidad del PDF (E18n).
- **D5 (documentación):** `limitaciones.md`, `formato-ogs-json.md` y `verificacion.md`, con las cifras de la tanda.

**Confirmación RM1C** (Terra, sobre `6d2e815`). Se cortó a los 22 minutos por el límite de uso del proveedor. Lo que confirmó:

- RM1-A-01: `scaled_positive` y `weighted` cierran la ley (cierre relativo de 0,0797 a 4,5·10⁻⁵, y de 0,0302 a 1,05·10⁻⁵).
- RM1-A-04: la inyección con FS 1000 falla.
- RM1-A-06: JRC 0 y JCS 1e308 dan el FS de Mohr-Coulomb (1,4423562).
- 24 modelos × 5 métodos sin `not_converged` nuevos; 250 modelos Hoek-Brown idénticos.

Hallazgos nuevos:

- **RM1C-01 (MEDIA):** la tolerancia de borde de E18m §1 está del lado equivocado. En `edge_44.99995`, ogs da 2,65163 (roca, correcto) y cSlope 2,03802. Lo corrigen E18o §1 (R+ y R−) y E18p (dovela no exacta). Lo identificó Terra en `RM1C_parcial.md`.
- **RM1C-02 (MEDIA):** la excepción E18n solo comparaba el texto del PDF. Un cambio de la figura pasaba si venía con un encabezado repetido. Lo identificó el coordinador con el sondeo `pdf_probe2.mjs`, cuyo registro está en `$TMPDIR/rm1c/pdf-probe2.log`: una línea de la figura pasa de 80 a 250 puntos, con el texto igual. La confirmación lo dejó en el registro sin pasarlo a su informe, porque se cortó antes. Lo corrige E18o §2: opción de reglas anteriores en `pdf.ts` y comparación por bytes.

**Segunda pasada RM1C-2** (Terra, sobre `4c6e068`, 26 minutos, «no confirmadas»). Confirmó, con ejecuciones propias en el CLI y en Chrome: RM1-B-01 y C-04 (el CLI, la salida, la web y el PDF dicen 0.7.0); B-02, B-03, B-04, B-06/C-01, B-07, A-07/C-02 y C-05; A-03; `edge_44.99995` y `step_44.999` con R−; la prueba de E18o §2; y un barrido de 140 combinaciones de espejo, con |ΔFS| relativo máximo de 6,84·10⁻⁶.

Cinco hallazgos nuevos, con su corrección (E18q):

- **RM1C2-02 (ALTA):** las dovelas de un mismo tramo recto se clasifican distinto en δ = a. Corrección: en una polilínea, la junta se elige con la inclinación del tramo original.
- **RM1C2-05 (MEDIA):** la medición no comparaba las dovelas en tracción con la regla del contrato. Corrección: se compara, con tolerancia de 1·10⁻³ relativo.
- **RM1C2-03 (MEDIA):** la excepción E17f §2 aceptaba cualquier diferencia de la figura. Corrección: `previousRules` dibuja la figura con la regla anterior, y la excepción vale solo si la salida es igual byte a byte.
- **RM1C2-01 (BAJA):** la primera fila de cada continuación salía en negrita. Corrección: `pdf.ts` restablece la fuente de los datos.
- **RM1C2-04 (BAJA):** sin `pdftotext`, `identityE18n.ts` se caía con `ENOENT`. Corrección: captura el error después de comparar los bytes.

**Tercera pasada RM1C-3** (Terra, sobre `6dbfd6c`). Se cortó a los 13 minutos por el filtro de contenido del proveedor, antes de terminar el informe. Confirmó RM1C2-05 y encontró RM1C3-01 (ALTA), la prolongación y el recorte de la polilínea, que E18q §1 no cubría; lo corrige E18r. RM1C2-01, 03 y 04 (el PDF y la identidad) quedaron sin confirmación externa: los cubren sus propias pruebas, `pdf.e18q.test.ts`, `pdf.e18q4bis.test.ts` e `identityE18n.test.ts`.

**Revisión del motor RM1C-3b** (Terra, sobre `7ada10b`, 16 minutos, «no confirmadas»). Confirmó con ejecuciones propias: RM1C3-01 (E18r), en la prolongación, el recorte, las dos puntas a la vez, el espejo y la polilínea ganadora de la búsqueda no circular; RM1C2-02 (E18q §1), con una clase por tramo en el brazo a 45° con 15, 40, 80 y 120 dovelas; que los círculos dan lo mismo, bit a bit, en los tres binarios de la 0.7.0; que las polilíneas sin juntas dan lo mismo que en la 0.6.0; y que t sigue la regla del contrato con A < B. Encontró dos casos límite, que el usuario decidió declarar y no corregir (E18s). RM1C3B-01 (MEDIA y preexistente; el revisor la dio ALTA): un tramo extremo más angosto que 1·10⁻⁹ del ancho deja la primera dovela como cuerda; se corrige en la versión siguiente. RM1C3B-02 (MEDIA): el error de 1 ulp al leer los números en tramos cortos, que la banda de la medición no cubre; la batería no tiene tramos así.

**Revisión del PDF y la identidad RM1C-3p** (Terra, sobre `626ed9c`, 13 minutos, «confirmadas con observaciones»). Confirmó con ejecuciones propias: RM1C2-04, sin `pdftotext` los guiones terminan con la causa genérica después de comparar los bytes; y RM1C2-01, la primera fila de cada continuación sale en la fuente normal, en el modelo de la pasada anterior y en 7 continuaciones de 4 tablas de un caso propio. En RM1C2-03, la excepción de la figura funciona por bytes en los tres guiones: un defecto común de dibujo da 18 diferencias y código 1. La interfaz no genera informes con `previousRules`. Dos hallazgos de la prueba de §4 bis, RM1C3P-01 y RM1C3P-02 (MEDIA), se corrigen en las pruebas (E18t), sin cambiar el código del informe: la prueba (a) pasaba por construcción, y la (c) cubría solo la figura de `bishop`.

## Pendiente

Lo que queda fuera de la 0.7.0. Fuentes: «Known issues» y «Se pospone» del registro de cambios de la 0.7.0, `docs/limitaciones.md`, y la sección «Pendiente» de [`CIERRE_CM.md`](../cm/CIERRE_CM.md#pendiente).

1. **Known issues (v0.8):** el escalón depende de la partición; con dos familias de la misma orientación gobierna la primera; con una curva que baja, el punto fijo puede no ser único; Spencer puede no converger con Barton-Bandis cerca del pie (M1-BB-02); la residual es parcial; las juntas no actúan en las caras entre dovelas ni en el ranking de la búsqueda global.
2. **Se pospone:** la *Power Curve*, las escalas JRCn y JCSn, el *spline* de la curva, SMALM, la regla «peor caso» entre familias, y las juntas o la moduladora sobre las leyes que no las admiten.
3. **Retenidos:** *Compound* izquierdo (`verification/pending/M1/`) y los demás de `verification/pending/`.
4. **Del CM, sigue vigente:** la compuerta de los 5 minutos espera la prueba humana (`CIERRE_CM.md` §3). Los retenidos V002, V009c y V105a también siguen.
5. **Los tres casos reales anonimizados** de la compuerta de la fase. Se pidieron al usuario desde el inicio (`PLAN_M1.md`, D5) y no llegaron antes de la 0.7.0.
