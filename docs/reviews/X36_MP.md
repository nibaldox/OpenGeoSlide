> Procedencia: exploración X-36 (Sonnet, solo lectura sobre `mbf-int` `d88a57e4` y v0.7.0). Copiado por el coordinador; rutas locales abreviadas.

# X-36 · Resultado espurio de Morgenstern-Price (FS 0,566 frente a ~1,56) con búsqueda circular fina

Explorador de solo lectura. Commit actual `d88a57e4` (v0.7.0 + 587 commits; `crates/ogs-core/src/methods/`, `search.rs` y `slicer.rs` **no cambian** entre `v0.7.0` y el commit actual, solo `lib.rs`, que agrega `prob`, `rigid_wall` y `Prepared`, sin tocar el filtro de la búsqueda). Motor actual: `mbf-e35m-target/release/ogs`; v0.7.0: compilado en `target-v070/`. Todo lo escrito está en `$TMPDIR/x36/` (nada en `opengeoslide` ni en `opengeoslide-wt`). Los guiones y los modelos se reproducen con las órdenes de §7.

## 0. Resumen

1. **Es una raíz espuria, no un mecanismo.** El «círculo» solo tiene masa en una franja de **1,10 m de ancho** (8 de 55 dovelas; 0,6 m son la franja rígida de c′ = 5000 kPa y 0,5 m, suelo) con base a 63°–74°; las otras 47 dovelas son aire. La superficie pasa por la **cara vertical del muro** a 7,1 m sobre el fondo, no por el suelo, y el anclaje A1 la cruza a 0,18 m de su cabeza y le aplica un empuje puntual de 174 kN/m sobre una masa que pesa 32 kN/m. La raíz tiene λ = −3,206, |E| = 14 957 kN/m (181 veces ΣW), N′ < 0 en 7 de las 8 dovelas (77 % de la base; Σ|N′<0|/ΣW = 534 frente al umbral 0,05) y X/E = λ·f hasta −3,2 (resultante entre dovelas a 72° de la horizontal). Sin los anclajes, **la misma superficie da Bishop 211, Janbu 190 y M-P 211**.
2. **Por qué la búsqueda la acepta.** El filtro de la búsqueda circular es solo «`converged` y FS finito > 0» (`lib.rs:552`). Los avisos (`negative_lambda`, `negative_effective_normal_major`, `effective_ends_outside_range`, `reinforcement_outside_mass`) **no descartan nada**; la regla de admisibilidad E11b (Φᵢ/F ≥ 0,2 y m_α ≥ 0,2) es local y no mira el signo de λ ni de N′, y esta raíz la cumple. La guarda de tracción (F7.4: `negative_lambda` **o** `negative_effective_normal_major`) existe solo en el generador no circular global (`global.rs`), no en la búsqueda circular.
3. **Causa de que M-P la alcance y Spencer no.** El barrido de λ es «λ·f̄ ∈ [−0,5; 1,5]», pero f̄ (`mean_interior`, `spencer.rs:1116`) se promedia sobre **todas** las caras interiores, también las 47 aéreas con f ≈ 0: f̄ = 0,086 en lugar de 0,665 sobre las caras de suelo. El rango real de λ pasa de [−0,75; 2,26] a **[−5,8; 17,4]**, y la raíz λ = −3,2 entra. Con `constant`, `clipped_sine`, `trapezoidal` o con Spencer (f ≡ 1) esa superficie da `no_lambda_root`.
4. **Alcance.** En 10 modelos comunes (m1–m4, m6, m7 sin muro; m5 corte vertical con franja; m8–m10 con anclajes) a n = 30/60/90, en 42 casos del repo (84 corridas) y en los 2 ejemplos: **ningún M-P cae bajo 0,95 de Bishop** (mínimo 0,978, V049), tampoco en los muros m8, s1 y d4 a n = 90, en el motor actual y en v0.7.0 (idénticos a 4 decimales). v0.7.0 **sí** reproduce el 0,5657 en el modelo FHWA a n = 90. Un efecto emparentado pero moderado aparece en **Spencer** (no en M-P) en el modelo de corteza sobre arcilla blanda: 0,884 frente a Bishop 0,956 (−7,6 %) con `negative_lambda` + `multiple_admissible_roots` + `negative_effective_normal_major` y λ = −0,499 (el borde del barrido).
5. **Corrección mínima propuesta (prototipos de scratch, no aplicados al repo).** (B) calcular f̄ solo sobre las caras de la masa de suelo: la superficie fija pasa a `no_lambda_root`, el FHWA a n = 90 pasa de 0,5657 a **1,5826**, y **0 de 163 resultados Spencer/M-P de 132 casos de verificación cambian**. (A) aplicar a la búsqueda circular de Spencer/M-P la guarda de F7.4 con **ambos** avisos: también da 1,5826 en el FHWA, y además sube el Spencer del modelo de corteza de 0,884 a 0,917, pero cambia 1 de 163 resultados de verificación (V027, +0,57 %). Recomiendo **B como corrección** y **documentar el caso**; A como segunda etapa solo con una nota explícita. **No debe bloquear un release**; es una limitación a documentar y corregir en el siguiente parche (§5).

## 1. Caso mínimo y superficie fija (pregunta 1)

Archivos: `modelos/fhwa_sin_pilas.ogs.json` (modelo del puente de X-34, 30³), `modelos/fhwa_mp_n90.ogs.json` (solo M-P, n = 90), `modelos/fhwa_circulo_fijo.ogs.json` (círculo fijo), `salidas/fhwa_mp_n90.json`, `salidas/fhwa_circulo_fijo.json`.

**Búsqueda (solo M-P, 90³, 773 899 círculos, ~65 s):** FS = **0,565674**, `converged`, 72 iteraciones, λ = −3,206218, círculo (xc, yc, r) = (11,7004; 13,1925; 13,1925), avisos `reinforcement_outside_mass`, `effective_ends_outside_range`, `negative_lambda`, `negative_effective_normal_major`. Idéntico en v0.7.0 (`salidas/t5b_fhwa.jsonl`).

**Superficie fija de ese círculo, los cuatro métodos** (`t1b_variantes.py`):

```
con anclajes, f=half_sine          morgenstern_price  FS=0.5656739916796562 converged λ=-3.2062177227474935 ['reinforcement_outside_mass', 'negative_lambda', 'negative_effective_normal_major']
con anclajes, f=half_sine          spencer            FS=None not_converged λ=None ['reinforcement_outside_mass', 'no_lambda_root']
con anclajes, f=constant           morgenstern_price  FS=None not_converged λ=None ['reinforcement_outside_mass', 'no_lambda_root']
con anclajes, f=constant           spencer            FS=None not_converged λ=None ['reinforcement_outside_mass', 'no_lambda_root']
con anclajes, f=clipped_sine       morgenstern_price  FS=None not_converged λ=None ['reinforcement_outside_mass', 'no_lambda_root']
con anclajes, f=clipped_sine       spencer            FS=None not_converged λ=None ['reinforcement_outside_mass', 'no_lambda_root']
con anclajes, f=trapezoidal        morgenstern_price  FS=None not_converged λ=None ['reinforcement_outside_mass', 'no_lambda_root']
con anclajes, f=trapezoidal        spencer            FS=None not_converged λ=None ['reinforcement_outside_mass', 'no_lambda_root']
sin anclajes, half_sine            bishop             FS=210.99658693640575 converged λ=None ['negative_effective_normal_major']
sin anclajes, half_sine            spencer            FS=None not_converged λ=None ['no_lambda_root']
sin anclajes, half_sine            morgenstern_price  FS=211.15053417374855 converged λ=3.1510732633228877 ['interslice_shear_exceeds_strength']
sin anclajes, half_sine            janbu_simplified   FS=190.62336517772215 converged λ=None ['negative_effective_normal_major']
```

**Réplica independiente del esquema M-P en Python** (`mp_replica.py`, `t1_superficie_fija.py`): reproduce el cierre (E_n/ΣW = 6,6e-14) y el residuo de momentos (ρ = −2,7e-9) en el (F, λ) del motor, de modo que las fuerzas de abajo son las del motor. Dovelas toe → cresta (solo las 8 con masa; las 47 restantes son aire, E = 0 hasta la 47):

```
M-P del motor: FS=0.56567 λ=-3.20622 f̄=0.0861  ΣW=82.62 kN/m  Σb=12.802 m
dovelas 55: de suelo/muro 8 (k=47..54), aéreas 47
ancho de la masa 1.100 m de 12.802 m de proyección del arco; longitud de base en masa 3.110 m; en aire 14.389 m
peso Σ W* 82.62 kN/m; Σ c·l = 7278.6 kN/m (muro c=5000)

k   x_der   x_izq   α(°)   b      l     W*      c     tanφ  f_r    E_{k+1}      X_{k+1}=λfE   N'          S=(cl+N'tφ)/F
47   0.000  -0.076   62.8  0.076  0.166    3.86   5000 1.000 0.215      -744.80       513.30     -895.21     -113.39
48  -0.076  -0.178   63.7  0.102  0.230    4.86   5000 1.000 0.486     -1883.27      2936.05    -2091.69    -1663.45
49  -0.178  -0.178   64.2  0.000  0.000   45.15   5000 1.000 0.487     -2068.67      3226.77     -122.07     -213.75
50  -0.178  -0.332   65.0  0.154  0.364    6.60   5000 1.000 0.812     -4281.64     11149.51    -5351.19    -6239.17
51  -0.332  -0.588   67.2  0.256  0.661    8.81   5000 1.000 0.994     -9394.90     29945.54   -11986.74   -15343.50
52  -0.588  -0.600   68.7  0.012  0.033    0.35   5000 1.000 0.990     -9630.65     30563.65     -443.74     -490.22
53  -0.600  -0.844   70.4  0.244  0.727    8.10      0 0.649 0.668     14956.55    -32023.24    44171.71    50710.20
54  -0.844  -1.100   74.0  0.256  0.928    4.87      0 0.649 0.000         0.00        -0.00   -23211.67   -26647.57

N'<0 en 7 de 8 dovelas de masa: k=[47, 48, 49, 50, 51, 52, 54]; Σ|N'<0|/ΣW = 533.829 (umbral major 0,05); fracción de base con N'<0 = 0.77
E_max |E| = 14956.6 kN/m  (ΣW = 82.6) → |E|/ΣW = 181.0
cociente c·l resistente / peso motor W sin α: 96.78992639459324
```

(`f_r` es f(ξ) en la cara derecha de la dovela; `E` en kN/m, negativa = compresión; `S` = resistencia movilizada.)

Lectura de la superficie fija:

- **Masa.** Ancho 1,100 m de 12,80 m de proyección del arco; base en masa 3,11 m de 17,5 m de arco. Peso propio 31,97 kN/m (franja rígida 24,49, suelo 7,47); el resto de los 82,6 kN/m de «ΣW*» es la componente vertical del anclaje A1 (45,1) y la sobrecarga (5,5). El anclaje se aplica en una dovela de 0,0001 m de ancho (slice 49, x = −0,178) como una fuerza de 168,5 kN/m horizontal, hacia el talud (el motor la informa con `station` 0,184 m, `available` 174,4 kN/m, `applied`). **No hay mecanismo de deslizamiento real**: la resistencia de la franja, Σ c·l = 7279 kN/m, es 97 veces el momento motor Σ W·sen α.
- **Geometría.** El arco entra en x = −1,1 (borde de la ventana de entrada), baja por la franja y **sale por la cara vertical del muro** (x = 0, y ≈ 7,1); de ahí al punto de tangencia (11,70; 0) pasa por el aire. Salida efectiva en x = 0,0 < 0,1 (por eso `effective_ends_outside_range`). Es el caso «la superficie sale demasiado empinada» de USACE EM 1110-2-1902 §C-10b (bases de 63° a 74° en el pie de la masa).
- **Fuerzas.** E = −745, −1883, −2069, −4282, −9395, −9631 (compresión de miles de kN/m sobre una masa de 32 kN/m) y salta a **+14 957** (tracción) en la dovela 53, de 0,244 m de ancho y 8 kN/m de peso. X = λ·f·E llega a 30 564 kN/m. N′ < 0 en 7 de 8 dovelas. La resistencia movilizada S = (c·l + N′·tan φ)/F **es negativa en 7 de 8 dovelas** (el motor no la trunca a cero: «en v0.1 no se trunca la resistencia», `00_CONTRATOS.md` E5).
- **Admisibilidad E11b.** Mi réplica encuentra **una sola raíz** de ρ(λ) en el barrido (λ = −3,206, F = 0,5657) y es admisible (por eso no hay `multiple_admissible_roots`). Para λ ≥ 0 el cierre de fuerzas no tiene raíz en F ∈ [1e-3, 1e3]; para λ < 0 hay dos ramas F_f(λ), y la de mayor F es inadmisible.
- **`interslice_shear_exceeds_strength` (E13k) no se emite** (no calculé r_v; la franja de c = 5000 kPa da una capacidad de cara grande, lo que es consistente con que quede bajo 3).
- **Sensibilidad.** Sin anclajes (misma superficie): Bishop 210,997, Janbu 190,623, M-P 211,151 (λ = 3,151, con `interslice_shear_exceeds_strength`). Con anclajes y f = `constant`, `clipped_sine` o `trapezoidal`: `no_lambda_root` (M-P y Spencer). Solo la media seno la alcanza, porque sus faces de suelo tienen f pequeño en los extremos y el barrido se amplía 7,7 veces por la dilución de f̄ (§2).
- **Veredicto.** Es una raíz **matemáticamente válida** de las ecuaciones discretas de M-P (cierre y momento a 1e-9) que cumple E11b, pero **estáticamente inadmisible** (tracción generalizada, cortante entre dovelas > fuerza normal, resistencia negativa, |E| ≫ ΣW) y **sin masa física**: es una raíz espuria de la rama de tracción con λ < 0, no un mecanismo. No calculé la línea de empuje (no está en el informe del motor ni en mi réplica).

## 2. Cómo decide la búsqueda qué superficies acepta (pregunta 2)

**Código** (`~/archivos/opengeoslide-wt/mbf-int`, `crates/ogs-core/src/`):

- `lib.rs:552-554`: en el cierre que evalúa cada círculo, `valid = res.status == Converged && res.fos.is_finite() && res.fos > 0.0`; si es válido, `Some((res.fos, crossings))`. **No se mira `res.warnings`.**
- `methods/spencer.rs:77-117, 1417-1500` (`solve_with_faces`): un círculo se descarta solo si el solver termina en `Invalid` (`m_alpha`, `no_slices`, `no_driving`, `non_finite`) o `NotConverged` (`no_lambda_root`, `no_admissible_root`, `max_iterations`). Entre las raíces del barrido se elige la **admisible de menor F** (E12e); `negative_lambda` y `multiple_admissible_roots` se agregan como notas.
- Admisibilidad (E11b, `spencer.rs:255-267`): en toda dovela de suelo, `(sen α − λ f cos α)·tan φ/F + cos α + λ f sen α ≥ min_m_alpha (0,2)` y `m_α(F) ≥ 0,2`. Es local por dovela; **no depende del signo de λ ni de N′ ni de |E|**. En este caso se cumple.
- Los avisos de la tabla siguiente se calculan **después**, sobre el círculo ganador (`methods/mod.rs:44-58`, `search.rs:394-421`, `reinforcement.rs:60`), y no intervienen en la selección:

| Código | ¿Descarta la superficie en la búsqueda circular? |
|---|---|
| `m_alpha`, `no_slices`, `no_driving`, `non_finite` (`invalid`) | **Sí** (no `converged`) |
| `no_lambda_root`, `no_admissible_root`, `max_iterations` (`not_converged`) | **Sí** |
| `negative_lambda` | No (nota; E11a′/E12e: «se mantiene `negative_lambda` como nota», `01_CONTRATOS_FASE1.md` §F1.6) |
| `negative_effective_normal` y `negative_effective_normal_major` | No (E5/E7d/E11f: nota o aviso) |
| `multiple_admissible_roots`, `air_gap_thrust`, `interslice_shear_exceeds_strength` | No («no se rechaza la solución», `docs/limitaciones.md` §E13k) |
| `effective_ends_outside_range`, `effective_width_below_min` | No (E11d′: informativos; el filtro de la búsqueda usa la cuerda `min_width`, no los extremos efectivos) |
| `reinforcement_outside_mass`, `truncated_mass`, `rigid_wall_crossed` | No |

**Dónde sí existe la regla de tracción.** `lib.rs:451-455` define `is_global_tension(warnings)` = `negative_lambda` **o** `negative_effective_normal_major`; la usan solo `global::run` (`lib.rs:610-628`) y el generador no circular: `06_CONTRATOS_CM.md` §F7.4 («esa superficie no es elegible… cuenta en `tension_rejected`») y A4, con la nota `non_circular_global_tension_rejected` (`lib.rs:859`). Motivo registrado: X37 midió ganadoras con esos avisos que cSlope evalúa **11 % a 66 % más arriba**. La búsqueda circular y el refinamiento F6.10 quedaron fuera a propósito («El refinamiento de F6.10 (R₀) no se toca», F7.4), y R5-05 decidió mantener E12e (`01_CONTRATOS_FASE1.md`, `docs/fase1/exploracion/X7.md`): «limitación conocida: si aparecen juntas `multiple_admissible_roots` y `negative_effective_normal_major`, el FS de Spencer puede corresponder a una rama con tracción y quedar por debajo de Bishop (hasta −14 % frente a cSlope)».

**Qué dicen los contratos y la documentación sobre este caso.** `docs/limitaciones.md` documenta la rama de tracción solo para la **búsqueda no circular** (§«Búsqueda no circular», V002/E16u) y para el generador (guarda de F7.4). **No dice nada de la búsqueda circular fina de M-P con λ < 0**, ni del efecto de las dovelas aéreas en el rango de λ. `08_CONTRATOS_MB.md:1709` solo enumera los códigos.

**Por qué el barrido llega a λ = −3,2.** El contrato declara el barrido en `λ·f̄ ∈ [−0,5; 1,5]` (`spencer.rs:935-944`, `lambda_grid`). `f̄` = `mean_interior(faces)` promedia las caras 1..n−1 del vector `faces` de **todas** las dovelas, aéreas incluidas; `interslice_faces` ya trata las dovelas aéreas de los extremos como fuera de la masa para ξ (`morgenstern_price.rs:97-101`: «the aerial slices… are no part of the sliding mass»), pero `f̄` no. Aquí: 54 caras interiores, 47 con f ≈ 0 (sen π ≈ 1e-16) → f̄ = 0,0861; sobre las 7 caras de suelo, f̄ = 0,665. Rango de λ: [−5,80; 17,41] frente a [−0,75; 2,26]. Para comparar, SLOPE/W usa por omisión λ de −1,25 a +1,25 (§4).

## 3. Alcance (pregunta 3)

**Modelos usados** (`t3_modelos.py`, `t3c_anclajes.py`; búsqueda circular entrada/salida, `refine: true`, 50 dovelas, talud 2H:1V de 10 m, salvo m5, m8 y m10, que son el corte vertical del FHWA; n = 30 gruesa, 60 media, 90 fina en cada dimensión): m1 homogéneo (c′ 8, φ′ 22); m1b homogéneo (c′ 5, φ′ 26); m2 arcilla φ = 0 (cu 40) con roca a 2 m bajo el pie (círculos tangentes al contacto); m3 corteza resistente (c′ 40, φ′ 30, 2 m) sobre arcilla blanda (cu 15); m4 arcilla (cu 35) sobre roca a 6 m (tangente a un contacto horizontal); m5 corte vertical con franja rígida delgada, sin anclajes; m6 costra resistente en la cara; m7 arcilla homogénea de 10 m; m8 corte vertical con los anclajes de FHWA **sin** franja; m9 talud 1H:1V con los mismos anclajes; m10 FHWA con la franja de c′ = 50 kPa, φ′ = 30°.

«Espurio» = M-P < 0,9 × Bishop. Motor «actual» y «v0.7.0» (n = 30/60/90 en m1–m7; n = 90 en m8–m10).

| Modelo | n | Motor | Bishop | Spencer | M-P | Spencer/Bishop | M-P/Bishop | λ de M-P | avisos de M-P | ¿espurio? |
|---|---|---|---|---|---|---|---|---|---|---|
| m1_homogeneo | 30 | actual | 1.4146 | 1.4122 | 1.4120 | 0.998 | 0.998 | 0.472 | negative_effective_normal | no |
| m1_homogeneo | 30 | v0.7.0 | 1.4146 | 1.4122 | 1.4120 | 0.998 | 0.998 | 0.472 | negative_effective_normal | no |
| m1_homogeneo | 60 | actual | 1.4146 | 1.4122 | 1.4120 | 0.998 | 0.998 | 0.472 | negative_effective_normal | no |
| m1_homogeneo | 60 | v0.7.0 | 1.4146 | 1.4122 | 1.4120 | 0.998 | 0.998 | 0.472 | negative_effective_normal | no |
| m1_homogeneo | 90 | actual | 1.4146 | 1.4122 | 1.4120 | 0.998 | 0.998 | 0.472 | negative_effective_normal | no |
| m1_homogeneo | 90 | v0.7.0 | 1.4146 | 1.4122 | 1.4120 | 0.998 | 0.998 | 0.472 | negative_effective_normal | no |
| m1b_friccional | 30 | actual | 1.4361 | 1.4343 | 1.4343 | 0.999 | 0.999 | 0.515 | — | no |
| m1b_friccional | 30 | v0.7.0 | 1.4361 | 1.4343 | 1.4343 | 0.999 | 0.999 | 0.515 | — | no |
| m1b_friccional | 60 | actual | 1.4361 | 1.4343 | 1.4343 | 0.999 | 0.999 | 0.515 | — | no |
| m1b_friccional | 60 | v0.7.0 | 1.4361 | 1.4343 | 1.4343 | 0.999 | 0.999 | 0.515 | — | no |
| m1b_friccional | 90 | actual | 1.4361 | 1.4343 | 1.4343 | 0.999 | 0.999 | 0.515 | — | no |
| m1b_friccional | 90 | v0.7.0 | 1.4361 | 1.4343 | 1.4343 | 0.999 | 0.999 | 0.515 | — | no |
| m2_duro_somero | 30 | actual | 1.5214 | 1.5214 | 1.5214 | 1.000 | 1.000 | 0.135 | negative_effective_normal | no |
| m2_duro_somero | 30 | v0.7.0 | 1.5214 | 1.5214 | 1.5214 | 1.000 | 1.000 | 0.135 | negative_effective_normal | no |
| m2_duro_somero | 60 | actual | 1.5199 | 1.5199 | 1.5199 | 1.000 | 1.000 | 0.126 | negative_effective_normal | no |
| m2_duro_somero | 60 | v0.7.0 | 1.5199 | 1.5199 | 1.5199 | 1.000 | 1.000 | 0.126 | negative_effective_normal | no |
| m2_duro_somero | 90 | actual | 1.5189 | 1.5189 | 1.5189 | 1.000 | 1.000 | 0.129 | negative_effective_normal | no |
| m2_duro_somero | 90 | v0.7.0 | 1.5189 | 1.5189 | 1.5189 | 1.000 | 1.000 | 0.129 | negative_effective_normal | no |
| m3_capa_resistente | 30 | actual | 0.9582 | 0.9340 | 0.9522 | 0.975 | 0.994 | -0.075 | negative_lambda, negative_effective_normal | no |
| m3_capa_resistente | 30 | v0.7.0 | 0.9582 | 0.9340 | 0.9522 | 0.975 | 0.994 | -0.075 | negative_lambda, negative_effective_normal | no |
| m3_capa_resistente | 60 | actual | 0.9624 | 0.9324 | 0.9523 | 0.969 | 0.990 | -0.075 | negative_lambda, negative_effective_normal | no |
| m3_capa_resistente | 60 | v0.7.0 | 0.9624 | 0.9324 | 0.9523 | 0.969 | 0.990 | -0.075 | negative_lambda, negative_effective_normal | no |
| m3_capa_resistente | 90 | actual | 0.9564 | 0.8837 | 0.9552 | 0.924 | 0.999 | -0.103 | negative_lambda, negative_effective_normal | no |
| m3_capa_resistente | 90 | v0.7.0 | 0.9564 | 0.8837 | 0.9552 | 0.924 | 0.999 | -0.103 | negative_lambda, negative_effective_normal | no |
| m4_contacto_horizontal | 30 | actual | 1.2731 | 1.2731 | 1.2731 | 1.000 | 1.000 | 0.051 | negative_effective_normal | no |
| m4_contacto_horizontal | 30 | v0.7.0 | 1.2731 | 1.2731 | 1.2731 | 1.000 | 1.000 | 0.051 | negative_effective_normal | no |
| m4_contacto_horizontal | 60 | actual | 1.2726 | 1.2726 | 1.2726 | 1.000 | 1.000 | 0.079 | negative_effective_normal | no |
| m4_contacto_horizontal | 60 | v0.7.0 | 1.2726 | 1.2726 | 1.2726 | 1.000 | 1.000 | 0.079 | negative_effective_normal | no |
| m4_contacto_horizontal | 90 | actual | 1.2699 | 1.2699 | 1.2699 | 1.000 | 1.000 | 0.069 | negative_effective_normal | no |
| m4_contacto_horizontal | 90 | v0.7.0 | 1.2699 | 1.2699 | 1.2699 | 1.000 | 1.000 | 0.069 | negative_effective_normal | no |
| m5_corte_vertical_rigido | 30 | actual | 1.0885 | 1.1887 | 1.1435 | 1.092 | 1.051 | 0.817 | — | no |
| m5_corte_vertical_rigido | 30 | v0.7.0 | 1.0885 | 1.1887 | 1.1435 | 1.092 | 1.051 | 0.817 | — | no |
| m5_corte_vertical_rigido | 60 | actual | 1.1059 | 1.1847 | 1.1422 | 1.071 | 1.033 | 0.819 | — | no |
| m5_corte_vertical_rigido | 60 | v0.7.0 | 1.1059 | 1.1847 | 1.1422 | 1.071 | 1.033 | 0.819 | — | no |
| m5_corte_vertical_rigido | 90 | actual | 1.0831 | 1.1662 | 1.1301 | 1.077 | 1.043 | 0.833 | — | no |
| m5_corte_vertical_rigido | 90 | v0.7.0 | 1.0831 | 1.1662 | 1.1301 | 1.077 | 1.043 | 0.833 | — | no |
| m6_costra_en_cara | 30 | actual | 1.4124 | 1.4099 | 1.4098 | 0.998 | 0.998 | 0.474 | negative_effective_normal | no |
| m6_costra_en_cara | 30 | v0.7.0 | 1.4124 | 1.4099 | 1.4098 | 0.998 | 0.998 | 0.474 | negative_effective_normal | no |
| m6_costra_en_cara | 60 | actual | 1.4124 | 1.4099 | 1.4098 | 0.998 | 0.998 | 0.474 | negative_effective_normal | no |
| m6_costra_en_cara | 60 | v0.7.0 | 1.4124 | 1.4099 | 1.4098 | 0.998 | 0.998 | 0.474 | negative_effective_normal | no |
| m6_costra_en_cara | 90 | actual | 1.4124 | 1.4099 | 1.4098 | 0.998 | 0.998 | 0.474 | negative_effective_normal | no |
| m6_costra_en_cara | 90 | v0.7.0 | 1.4124 | 1.4099 | 1.4098 | 0.998 | 0.998 | 0.474 | negative_effective_normal | no |
| m7_arcilla_homogenea | 30 | actual | 1.3380 | 1.3380 | 1.3380 | 1.000 | 1.000 | 0.008 | negative_effective_normal | no |
| m7_arcilla_homogenea | 30 | v0.7.0 | 1.3380 | 1.3380 | 1.3380 | 1.000 | 1.000 | 0.008 | negative_effective_normal | no |
| m7_arcilla_homogenea | 60 | actual | 1.3381 | 1.3380 | 1.3380 | 1.000 | 1.000 | 0.008 | negative_effective_normal | no |
| m7_arcilla_homogenea | 60 | v0.7.0 | 1.3381 | 1.3380 | 1.3380 | 1.000 | 1.000 | 0.008 | negative_effective_normal | no |
| m7_arcilla_homogenea | 90 | actual | 1.3380 | 1.3380 | 1.3380 | 1.000 | 1.000 | 0.008 | negative_effective_normal | no |
| m7_arcilla_homogenea | 90 | v0.7.0 | 1.3380 | 1.3380 | 1.3380 | 1.000 | 1.000 | 0.008 | negative_effective_normal | no |

**Con anclajes activos (m8–m10):**

| Modelo | n | Motor | Bishop | Spencer | M-P | M-P/Bishop | λ de M-P | avisos de M-P |
|---|---|---|---|---|---|---|---|---|
| m10_franja_blanda | 30 | actual | 1.0283 | 1.1027 | 1.0741 | 1.045 | 2.305 | truncated_mass, effective_ends_outside_range, interslice_shear_exceeds_strength |
| m10_franja_blanda | 60 | actual | 1.0217 | 1.1007 | 1.0741 | 1.051 | 2.308 | truncated_mass, effective_ends_outside_range, interslice_shear_exceeds_strength |
| m10_franja_blanda | 90 | actual | 1.0209 | 1.1050 | 1.0740 | 1.052 | 2.308 | truncated_mass, effective_ends_outside_range, interslice_shear_exceeds_strength |
| m10_franja_blanda | 90 | v0.7.0 | 1.0209 | 1.1050 | 1.0740 | 1.052 | 2.308 | truncated_mass, effective_ends_outside_range, interslice_shear_exceeds_strength |
| m8_corte_anclado_sin_franja | 30 | actual | 0.2920 | 0.4347 | 0.3088 | 1.057 | 2.691 | reinforcement_outside_mass, effective_ends_outside_range |
| m8_corte_anclado_sin_franja | 60 | actual | 0.2917 | 0.4346 | 0.3087 | 1.058 | 2.692 | reinforcement_outside_mass, effective_ends_outside_range |
| m8_corte_anclado_sin_franja | 90 | actual | 0.2911 | 0.4349 | 0.3089 | 1.061 | 2.700 | reinforcement_outside_mass, effective_ends_outside_range |
| m8_corte_anclado_sin_franja | 90 | v0.7.0 | 0.2911 | 0.4349 | 0.3089 | 1.061 | 2.700 | reinforcement_outside_mass, effective_ends_outside_range |
| m9_talud_1a1_anclado | 30 | actual | 1.9289 | 1.9304 | 1.9285 | 1.000 | 0.352 | — |
| m9_talud_1a1_anclado | 60 | actual | 1.9289 | 1.9303 | 1.9288 | 1.000 | 0.351 | — |
| m9_talud_1a1_anclado | 90 | actual | 1.9293 | 1.9303 | 1.9289 | 1.000 | 0.352 | — |
| m9_talud_1a1_anclado | 90 | v0.7.0 | 1.9293 | 1.9303 | 1.9289 | 1.000 | 0.352 | — |

Lectura:

- **Ningún M-P espurio** en m1–m7 ni en m9. El motor actual y v0.7.0 dan **el mismo valor a 4 decimales** en todas las celdas corridas (hecho esperado: `methods/`, `search.rs` y `slicer.rs` no cambian).
- **m3 (corteza sobre blando)**: no es M-P sino **Spencer**: 0,934 (n = 30), 0,932 (60), **0,884** (90) frente a Bishop 0,956–0,962; a n = 90 con `negative_lambda`, `multiple_admissible_roots`, `negative_effective_normal_major` y λ = −0,499 (el límite del barrido, −0,5), en un círculo más pequeño (r = 19 frente a 30). M-P se queda en 0,955. Es el efecto emparentado documentado en R5-05 (rama de tracción con E12e), no el de f̄.
- **m8 (corte vertical anclado, sin franja)**: los tres métodos discrepan (Bishop 0,29; M-P 0,31; Spencer 0,43) con `truncated_mass` y `reinforcement_outside_mass`, pero sin `negative_lambda`: el corte vertical de arena sin cohesión sin sostén es inestable en cualquier método (FS ≪ 1); no es el caso de λ < 0.
- **m10 (franja blanda)**: M-P 1,074 con `interslice_shear_exceeds_strength` frente a Bishop 1,021 y Spencer 1,105 (+5 %); el aviso de E13k sí salta. No es el caso.
- Familia del muro berlinés de X-34 sin pilas, Bishop y M-P a n = 90 (`t3d_familia.py`):

| Muro (sin pilas) | n | Bishop | M-P | M-P/Bishop | λ de M-P | avisos de M-P |
|---|---|---|---|---|---|---|
| m8 | 90 | 1.5666 | 1.5777 | 1.007 | 0.5690 | — |
| s1 | 90 | 1.5439 | 1.5562 | 1.008 | 0.5997 | — |
| d4 | 90 | 1.4376 | 1.4477 | 1.007 | 0.5854 | — |

Los muros m8, s1 y d4 (a n = 90, con la misma malla fina que dispara el FHWA) **no** muestran el efecto: M-P queda a menos de 1,2 % de Bishop y sin avisos de λ. De los cuatro muros de la familia solo el FHWA lo presenta (X-34 había corrido solo Bishop en m8, s1 y d4).

**Casos del repo** (`t3b_repo.py`): los 12 de `verification/cases` con búsqueda circular y M-P nativo, 30 más de búsqueda circular con M-P agregado (los de formato anterior a v0.3 pasan a `"version": "0.3"` solo para poder pedir M-P; sin `non_circular`) y los 2 `examples/*.ogs.json`; rejilla del caso (20³ en casi todos) y 60³. Total 42 casos × 2 = 84 corridas:

| Caso | rejilla | n | Bishop | Spencer | M-P | M-P/Bishop | λ | avisos M-P | ¿espurio? |
|---|---|---|---|---|---|---|---|---|---|
| COMPOUND-D (M-P nativo) | caso | 20×20×20 | 2.3030 | 2.2769 | 2.2780 | 0.989 | 0.563 | — | no |
| COMPOUND-D (M-P nativo) | n60 | 60×60×60 | 2.3030 | — | 2.2780 | 0.989 | 0.563 | — | no |
| V001 (M-P nativo) | caso | 20×20×20 | 1.4044 | 1.4021 | 1.4013 | 0.998 | 0.382 | — | no |
| V001 (M-P nativo) | n60 | 60×60×60 | 1.4044 | — | 1.4013 | 0.998 | 0.382 | — | no |
| V047a (M-P nativo) | caso | 20×20×20 | 0.9851 | 0.9841 | 0.9841 | 0.999 | 0.530 | — | no |
| V047a (M-P nativo) | n60 | 60×60×60 | 0.9851 | — | 0.9841 | 0.999 | 0.530 | — | no |
| V047b (M-P nativo) | caso | 20×20×20 | 1.6590 | 1.6555 | 1.6559 | 0.998 | 0.317 | — | no |
| V047b (M-P nativo) | n60 | 60×60×60 | 1.6590 | — | 1.6559 | 0.998 | 0.316 | — | no |
| V049 (M-P nativo) | caso | 20×20×20 | 1.4031 | 1.3724 | 1.3719 | 0.978 | 0.493 | — | no |
| V049 (M-P nativo) | n60 | 60×60×60 | 1.4031 | — | 1.3719 | 0.978 | 0.493 | — | no |
| V086b (M-P nativo) | caso | 20×20×20 | 0.9690 | 0.9690 | 0.9690 | 1.000 | 0.203 | — | no |
| V086b (M-P nativo) | n60 | 60×60×60 | 0.9690 | — | 0.9690 | 1.000 | 0.206 | — | no |
| V086c (M-P nativo) | caso | 20×20×20 | 1.2311 | 1.2100 | 1.2185 | 0.990 | 0.175 | — | no |
| V086c (M-P nativo) | n60 | 60×60×60 | 1.2260 | — | 1.2118 | 0.988 | 0.189 | — | no |
| V094 (M-P nativo) | caso | 20×20×20 | 1.4489 | 1.4298 | 1.4231 | 0.982 | 0.428 | — | no |
| V094 (M-P nativo) | n60 | 60×60×60 | 1.4489 | — | 1.4231 | 0.982 | 0.428 | — | no |
| V096a (M-P nativo) | caso | 20×20×20 | 1.7977 | 1.7993 | 1.7842 | 0.992 | 0.211 | — | no |
| V096a (M-P nativo) | n60 | 60×60×60 | 1.7947 | — | 1.7813 | 0.993 | 0.208 | — | no |
| V096b (M-P nativo) | caso | 20×20×20 | 1.1751 | 1.1902 | 1.1745 | 0.999 | 0.156 | — | no |
| V096b (M-P nativo) | n60 | 60×60×60 | 1.1757 | — | 1.1740 | 0.999 | 0.158 | — | no |
| V001-nc | caso | 20×20×20 | 1.4044 | 1.4021 | 1.4013 | 0.998 | 0.382 | — | no |
| V001-nc | n60 | 60×60×60 | 1.4044 | — | 1.4013 | 0.998 | 0.382 | — | no |
| V002 | caso | 20×20×20 | 0.4193 | 0.4020 | 0.4197 | 1.001 | 0.180 | — | no |
| V002 | n60 | 60×60×60 | 0.4193 | — | 0.4197 | 1.001 | 0.176 | — | no |
| V003 | caso | 20×20×20 | 1.1141 | 1.1148 | 1.1131 | 0.999 | 0.277 | — | no |
| V003 | n60 | 60×60×60 | 1.1141 | — | 1.1131 | 0.999 | 0.277 | — | no |
| V004a | caso | 20×20×20 | 2.8035 | 2.8026 | 2.8026 | 1.000 | 0.256 | — | no |
| V004a | n60 | 60×60×60 | 2.8040 | — | 2.8037 | 1.000 | 0.255 | — | no |
| V004b | caso | 20×20×20 | 2.6674 | 2.6672 | 2.6672 | 1.000 | 0.287 | — | no |
| V004b | n60 | 60×60×60 | 2.6672 | — | 2.6672 | 1.000 | 0.287 | — | no |
| V005 | caso | 20×20×20 | 2.5102 | 2.5102 | 2.5102 | 1.000 | 0.299 | — | no |
| V005 | n60 | 60×60×60 | 2.5102 | — | 2.5102 | 1.000 | 0.299 | — | no |
| V007b | caso | 20×20×20 | 0.9782 | 0.9776 | 0.9776 | 0.999 | 1.077 | — | no |
| V007b | n60 | 60×60×60 | 0.9782 | — | 0.9776 | 0.999 | 1.076 | — | no |
| V007c | caso | 20×20×20 | 1.3696 | 1.3648 | 1.3641 | 0.996 | 0.750 | — | no |
| V007c | n60 | 60×60×60 | 1.3696 | — | 1.3641 | 0.996 | 0.750 | — | no |
| V008a | caso | 20×20×20 | 1.5219 | 1.5190 | 1.5176 | 0.997 | 0.509 | — | no |
| V008a | n60 | 60×60×60 | 1.5219 | — | 1.5176 | 0.997 | 0.509 | — | no |
| V008b | caso | 20×20×20 | 1.3696 | 1.3648 | 1.3641 | 0.996 | 0.750 | — | no |
| V008b | n60 | 60×60×60 | 1.3696 | — | 1.3641 | 0.996 | 0.750 | — | no |
| V013a | caso | 20×20×20 | 1.1430 | 1.1399 | 1.1396 | 0.997 | 0.554 | — | no |
| V013a | n60 | 60×60×60 | 1.1430 | — | 1.1396 | 0.997 | 0.554 | — | no |
| V013b | caso | 20×20×20 | 1.5412 | 1.5377 | 1.5369 | 0.997 | 0.451 | — | no |
| V013b | n60 | 60×60×60 | 1.5412 | — | 1.5369 | 0.997 | 0.451 | — | no |
| V013c | caso | 20×20×20 | 1.4374 | 1.4340 | 1.4339 | 0.998 | 0.475 | — | no |
| V013c | n60 | 60×60×60 | 1.4374 | — | 1.4339 | 0.998 | 0.475 | — | no |
| V013d | caso | 20×20×20 | 1.3317 | 1.3281 | 1.3280 | 0.997 | 0.500 | — | no |
| V013d | n60 | 60×60×60 | 1.3317 | — | 1.3280 | 0.997 | 0.500 | — | no |
| V013e | caso | 20×20×20 | 1.2530 | 1.2494 | 1.2493 | 0.997 | 0.521 | — | no |
| V013e | n60 | 60×60×60 | 1.2530 | — | 1.2493 | 0.997 | 0.521 | — | no |
| V019 | caso | 20×20×20 | 1.4010 | 1.3986 | 1.3977 | 0.998 | 0.628 | — | no |
| V019 | n60 | 60×60×60 | 1.4010 | — | 1.3977 | 0.998 | 0.628 | — | no |
| V020 | caso | 20×20×20 | 1.3374 | 1.3330 | 1.3327 | 0.996 | 0.692 | — | no |
| V020 | n60 | 60×60×60 | 1.3374 | — | 1.3327 | 0.996 | 0.692 | — | no |
| V025 | caso | 20×20×20 | 1.1328 | 1.1330 | 1.1330 | 1.000 | 0.405 | — | no |
| V025 | n60 | 60×60×60 | 1.1328 | — | 1.1330 | 1.000 | 0.404 | — | no |
| V026 | caso | 20×20×20 | 1.2213 | 1.1965 | 1.2044 | 0.986 | 0.191 | — | no |
| V026 | n60 | 60×60×60 | 1.2230 | — | 1.2058 | 0.986 | 0.193 | — | no |
| V026-nc | caso | 20×20×20 | 1.2213 | 1.1965 | 1.2044 | 0.986 | 0.191 | — | no |
| V026-nc | n60 | 60×60×60 | 1.2230 | — | 1.2058 | 0.986 | 0.193 | — | no |
| V027 | caso | 20×20×20 | 1.1234 | 1.1369 | 1.1362 | 1.011 | -0.096 | negative_lambda, negative_effective_normal_major | no |
| V027 | n60 | 60×60×60 | 1.1234 | — | 1.1362 | 1.011 | -0.092 | negative_lambda, negative_effective_normal_major | no |
| V028 | caso | 20×20×20 | 1.1234 | 1.1250 | 1.1250 | 1.001 | 0.020 | — | no |
| V028 | n60 | 60×60×60 | 1.1234 | — | 1.1249 | 1.001 | 0.015 | — | no |
| V029 | caso | 20×20×20 | 1.1201 | 1.1201 | 1.1201 | 1.000 | 0.032 | — | no |
| V029 | n60 | 60×60×60 | 1.1200 | — | 1.1200 | 1.000 | 0.031 | — | no |
| V030 | caso | 20×20×20 | 1.4129 | 1.4028 | 1.4069 | 0.996 | 0.102 | — | no |
| V030 | n60 | 60×60×60 | 1.4101 | — | 1.4068 | 0.998 | 0.102 | — | no |
| V032b | caso | 20×20×20 | 1.1547 | 1.1547 | 1.1547 | 1.000 | 0.599 | — | no |
| V032b | n60 | 60×60×60 | 1.1547 | — | 1.1547 | 1.000 | 0.618 | — | no |
| V033 | caso | 20×20×20 | 1.5217 | 1.5336 | 1.5324 | 1.007 | 0.287 | — | no |
| V033 | n60 | 60×60×60 | 1.5217 | — | 1.5324 | 1.007 | 0.287 | — | no |
| V033-nc | caso | 20×20×20 | 1.5217 | 1.5336 | 1.5324 | 1.007 | 0.287 | — | no |
| V033-nc | n60 | 60×60×60 | 1.5217 | — | 1.5324 | 1.007 | 0.287 | — | no |
| V034a | caso | 20×20×20 | 1.3062 | 1.2768 | 1.2873 | 0.986 | 0.217 | — | no |
| V034a | n60 | 60×60×60 | 1.3063 | — | 1.2873 | 0.986 | 0.217 | — | no |
| V034a-nc | caso | 20×20×20 | 1.3062 | 1.2768 | 1.2873 | 0.986 | 0.217 | — | no |
| V034a-nc | n60 | 60×60×60 | 1.3063 | — | 1.2873 | 0.986 | 0.217 | — | no |
| V034b | caso | 20×20×20 | 1.3304 | 1.3286 | 1.3301 | 1.000 | 0.045 | — | no |
| V034b | n60 | 60×60×60 | 1.3303 | — | 1.3300 | 1.000 | 0.045 | — | no |
| ejemplo_acads1 | caso | 20×20×20 | 0.9851 | 0.9841 | 0.9841 | 0.999 | 0.530 | — | no |
| ejemplo_acads1 | n60 | 60×60×60 | 0.9851 | — | 0.9841 | 0.999 | 0.530 | — | no |
| ejemplo_rajo_estratificad | caso | 20×20×20 | 1.0227 | 1.0241 | 1.0236 | 1.001 | 1.003 | — | no |
| ejemplo_rajo_estratificad | n60 | 60×60×60 | 1.0228 | — | 1.0237 | 1.001 | 1.003 | — | no |

Solo V027 (corrida con M-P forzado) trae `negative_lambda` + `negative_effective_normal_major` y su FS (1,136) está **sobre** Bishop (1,123). Ningún caso baja de 0,978 × Bishop. `ejemplo_acads1` (`acads1a.ogs.json`) y `ejemplo_rajo_estratificado` salen en la tabla con M-P agregado (0,984 y 1,024), sin avisos de λ.

**Prototipos A y B sobre los modelos del alcance** (`t5b_fhwa_proto.py`, `t5c_m3_proto.py`):

FHWA, n = 90, solo M-P (Bishop con A: 1,5626, igual que sin A):

| Variante | M-P FS | λ | avisos | círculo (xc, yc, r) | evaluadas |
|---|---|---|---|---|---|
| v0.7.0 (morgenstern_price) | 0.5657 | -3.2062 | reinforcement_outside_mass, effective_ends_outside_range, negative_lambda, negative_effective_normal_major | (11.70; 13.19; 13.19) | 773899 |
| proto_A (morgenstern_price) | 1.5826 | 0.5710 | — | (3.66; 10.00; 10.87) | 774072 |
| proto_B (morgenstern_price) | 1.5826 | 0.5710 | — | (3.66; 10.00; 10.87) | 774072 |
| proto_AB (morgenstern_price) | 1.5826 | 0.5710 | — | (3.66; 10.00; 10.87) | 774072 |
| proto_A_bishop (bishop) | 1.5626 | — | — | (3.66; 10.00; 10.87) | 773991 |

m3, n = 90 (Spencer y M-P):

| Variante | Método | FS | λ | avisos | círculo (xc, yc, r) |
|---|---|---|---|---|---|
| base | spencer | 0.8837 | -0.4992 | negative_lambda, multiple_admissible_roots, negative_effective_normal_major | (10.95; 12.71; 19.15) |
| base | morgenstern_price | 0.9552 | -0.1032 | negative_lambda, negative_effective_normal | (14.78; 18.08; 27.97) |
| A | spencer | 0.9175 | -0.0925 | negative_lambda, negative_effective_normal | (13.97; 17.64; 27.07) |
| A | morgenstern_price | 0.9552 | -0.1032 | negative_lambda, negative_effective_normal | (14.78; 18.08; 27.97) |
| B | spencer | 0.8837 | -0.4992 | negative_lambda, multiple_admissible_roots, negative_effective_normal_major | (10.95; 12.71; 19.15) |
| B | morgenstern_price | 0.9552 | -0.1032 | negative_lambda, negative_effective_normal | (14.78; 18.08; 27.97) |

## 4. Qué hacen Slide2, SLOPE/W y la bibliografía (pregunta 4)

Lo que **leí directamente** (texto extraído) y lo que **no pude leer** se marcan por separado.

**Leído**

- **Slide2, «Advanced Project Settings»** — <https://www.rocscience.com/help/slide2/documentation/slide-model/project-settings/advanced/advanced-project-settings>. Reconoce que puede calcularse tensión en la base de dovelas muy inclinadas «near vertical… near the crest of a deep-seated slip surface» y que el FS puede ser «inaccurate or in the worst case, completely invalid». El *Tensile Stress Check* **no se aplica por omisión**; si se activa, se hace **después** de que converge el FS (no durante la iteración), sobre un porcentaje de dovelas contado desde el pie (95 % por omisión: las últimas de la cresta no se prueban), y si la tensión excede la resistencia a tracción del material (cero salvo Hoek-Brown y *shear-normal*) la superficie **no devuelve FS** y recibe el código −120. Además, la opción *Zero shear strength when base in tension* viene **activada por omisión** y pone en 0 la resistencia al corte de una base en tracción; «en versiones anteriores este control se hacía automáticamente». OGS no trunca la resistencia (S negativa en 7 de 8 dovelas del caso).
- **Slide2, «Summary of Error Codes»** — <https://www.rocscience.com/help/slide2/documentation/slide-interpret/slip-surfaces/summary-of-error-codes>: −112 (m_α = cos α(1 + tan α tan φ/F) < 0,2, «deep-seated slip surfaces with many high negative base angle slices»: equivale a E4b/E11b de OGS), −120 (tensión), −500 («Cannot generate interslice force function»), −600 («Non-convergence due to tension»). Es decir: Slide2 **descarta** superficies por tensión (cuando se le pide) y por m_α, y los códigos «no son críticos» salvo que cubran la región de interés.
- **Slide2, knowledge base** — <https://www.rocscience.com/help/slide2/documentation/knowledge-base/slip-surfaces-and-factor-of-safety>: la tensión entre dovelas hacia la cresta indica una grieta de tracción: «agregue una capa de grieta» (referencia a Duncan y Wright 2005, p. 222).
- **GeoStudio / SLOPE/W, «Stability Modeling with SLOPE/W» (Seequent, oct. 2022)** — <https://files.seequent.com/PDFs/Geostudio-Stability%20Modeling-Oct2022.pdf>, texto extraído con `pdftotext`: (i) cap. 3 (GLE): «SLOPE/W by default uses lambda values that varying from −1.25 to +1.25. This range sometimes needs to be narrowed, since it is not always possible to obtain a converged solution at the extremities of the range» (OGS, en este caso, barre hasta −5,8 y 17,4 en λ); (ii) cap. 2, ejemplo del muro con anclajes (Figuras 2-12 a 2-16): con la carga del anclaje aplicada **en las dovelas que cruza**, «the interslice normals point away from the slice on the right side. This indicates tension between the slides, which is obviously not the case in the field… At each of the anchor locations, the interslice normals become negative and the interslice shear forces reverse direction. Of great significance, however, is the fact that the force polygons close signifying that the slices are in equilibrium»; con la misma carga aplicada **en el muro**, el cortante entre dovelas queda invertido y «The shear stress reversal is a reflection of a negative lambda (λ)». O sea: SLOPE/W reconoce que una fuerza de anclaje aplicada dentro de la masa produce tensión entre dovelas «obviamente no real» aunque el equilibrio cierre (es nuestro caso con A1), y presenta el λ < 0 como un resultado posible, no como un error por sí solo (cuenta contra rechazar todo λ < 0); (iii) §4.10: la tensión en la base de la primera dovela «is considered unrealistic, particularly for materials with little or no cohesion», se controla con el *tension crack angle* (las dovelas con base de 60° o más desde la horizontal se **eliminan** del análisis cuando se fija 120°) y con grietas; (iv) código de error 994: «No intersecting point is obtained in the factor of safety versus lambda plot… when there are convergence difficulties or when the specified lambda values are not sufficient», o sea, si las curvas F_m(λ) y F_f(λ) no se cruzan **en el rango**, la superficie no tiene FS.
- **USACE EM 1110-2-1902 (31 oct. 2003), Apéndice C-10 «Acceptability of Solutions and Computational Problems»** — <https://publibrary.sec.usace.army.mil/api/download?filename=EM-1110-2-1902.pdf&id=ac82a284-674e-4822-d006-37c338281864&preview=true> (pp. C-33 a C-35): «Calculated values of normal forces (N) and interslice forces (Z) should be examined to be sure that their values are reasonable. Because most soils are not able to sustain significant tensile stresses, tensile forces should not exist on the sides or bottom of slices. Also the line of thrust… should be within the sliding mass». C-10b: si la superficie sale demasiado empinada en el pie, «very large, infinite, or negative values may be calculated for these forces… Factors of safety computed for such conditions are not meaningful», y C-10d: cuando hay varias soluciones, «one of the solutions is clearly unrealistic because of unusually large or negative stresses near the toe… can be easily identified and rejected». Es el criterio de aceptabilidad más explícito que encontré y describe nuestro caso.
- **Informe de Purdue (JTRP)** — <https://docs.lib.purdue.edu/cgi/viewcontent.cgi?article=2243&context=jtrp>: «The position of the line of thrust provides an opportunity to judge the reasonableness of a solution» (texto de un informe sobre el método de Bishop/Morgenstern-Price; el autor y el título no los verifiqué).
- **Ching y Fredlund (1983)**, «Some difficulties associated with the limit equilibrium method of slices», Can. Geotech. J. 20(4): 661-672 — <https://cdnsciencepub.com/doi/10.1139/t83-074> (resumen y palabras clave vistos, no el texto; EM 1110-2-1902 lo cita por el problema de fuerzas enormes con salida empinada).

**No pude leer** (se citan por el título y por lo que el repo ya dice de ellos; no afirmo contenido que no vi):

- **Fredlund y Krahn (1977)**, «Comparison of slope stability methods of analysis», Can. Geotech. J. 14(3): 429-439, <https://doi.org/10.1139/t77-045>. Es la fuente de la gráfica FS-frente-a-λ (F_m y F_f) que usan SLOPE/W y OGS (`spencer.rs`); no vi el texto.
- **Morgenstern y Price (1965)**, Géotechnique 15(1): 79-93, <https://doi.org/10.1680/geot.1965.15.1.79>. La copia de la Universidad de Alberta (<https://era.library.ualberta.ca/items/14b23206-b500-4025-9132-e250eb0b1d8f/…>) devolvió HTML, no el PDF.
- **Zhu, Lee y Jiang (2003)**, Géotechnique 53(4): 377-395, <https://hub.hku.hk/bitstream/10722/71758/1/content.pdf> (la extracción falló; el repo ya usa su forma (d) del criterio de Chen y Morgenstern en E13k, `docs/limitaciones.md`) y **Zhu, Lee, Qian y Chen (2005)**, Can. Geotech. J. 42, que el repo usa para la ecuación de momentos con línea de empuje en la base.
- **Chen y Morgenstern (1983)**, Can. Geotech. J. 20(1): 104-119 (la copia alojada devolvió HTML) y **Whitman y Bailey (1967)**, J. Soil Mech. Found. Div. ASCE 93(SM4) <https://ascelibrary.com/doi/10.1061/JSFEAQ.0001003>.
- **Abramson et al.**, *Slope Stability and Stabilization Methods*: no encontré el texto sobre criterios de aceptabilidad de M-P. Tampoco hallé, en la documentación de Slide2 (manual de teoría) ni en la de SLOPE/W, el rango de λ de Slide2 ni un criterio de rechazo basado en λ < 0 como tal.

**Qué se desprende:** (1) los programas comerciales **no** descartan λ < 0 por sí solo (SLOPE/W lo admite con anclajes); (2) sí tienen **acotado el rango de λ** (SLOPE/W: λ de −1,25 a +1,25, con λ multiplicando a f(x), cuyo máximo es 1 en las funciones estándar); (3) Slide2 ofrece, opcional, el descarte por tensión post-convergencia (−120) y anula la resistencia de bases en tracción por omisión; (4) el criterio de la ingeniería (EM 1110-2-1902) es **comprobar y rechazar** soluciones con fuerzas enormes o en tracción cerca del pie.

## 5. Candidatos de corrección y su efecto medido (pregunta 5)

Prototipos solo en scratch (`proto/`, binario `target-proto/release/ogs`, activados con `OGS_PROTO=A|B|AB`; nada de esto está en el repo):

- **A — guarda en la búsqueda circular** (`lib.rs`, cierre de evaluación): descartar el candidato de Spencer o M-P cuyo resultado trae **a la vez** `negative_lambda` y `negative_effective_normal_major`. Es F7.4, pero con «y» en vez de «o» y solo para Spencer/M-P.
- **B — f̄ sobre las caras de suelo** (`spencer.rs`, `setup`): `mean_soil_faces` promedia las caras interiores del bloque de suelo (de `first + 1` a `end − 1`), de acuerdo con la definición de ξ de `interslice_faces`. Sin función (Spencer) el valor sigue siendo 1,0, bit a bit.

**Efecto sobre el caso mínimo:**

| | M-P (superficie fija) | M-P (búsqueda FHWA, n = 90) |
|---|---|---|
| Actual y v0.7.0 | 0,5657, `converged` | 0,5657 |
| A | 0,5657 (la guarda actúa solo en la búsqueda) | **1,5826** |
| B | `no_lambda_root` | **1,5826** |
| A+B | — | **1,5826** (Bishop 1,5626; Spencer ~1,57) |

**Efecto sobre las cifras publicadas** (`t5_regresion.py`, los 132 casos de `verification/cases` con Spencer o M-P, 163 resultados Spencer/M-P, cada caso con su análisis tal como está; **no** corrí `verification/harness/run.py` ni el oráculo cSlope, solo comparé el motor base con A y con B):

| Caso | método | base | A (guarda) | B (f̄ suelo) | Δ% A | Δ% B |
|---|---|---|---|---|---|---|
| V027 | spencer | 1.1369 | 1.1434 | 1.1369 | +0.5668 | +0.0000 |

Casos de verificación con Spencer o M-P corridos: 132 (163 resultados Spencer/M-P). Cambian con A: 1; con B: 0.

- **B no cambia ningún valor** (diferencia relativa < 1e-6 en los 163 resultados). Es coherente: solo cambia la rejilla de λ cuando hay dovelas aéreas en los extremos, y ahí la raíz publicada está dentro del rango nuevo.
- **A cambia V027** (Spencer, Duncan y Wright fig. 14.3): de 1,1369 a 1,1434 (+0,57 %), publicado 1,124 con tolerancia 2,04 % (banda [1,101; 1,147]): sigue dentro, pero se aleja del publicado. En la corrida con M-P forzado, V027 trae `negative_lambda` + `negative_effective_normal_major`, el mismo patrón de rama de tracción.
- Con A, m3 (Spencer, n = 90) pasa de 0,8837 a 0,9175 (Bishop 0,9564): corrige parte del defecto de R5-05 en una búsqueda circular, a costa de la «conservadora» E12e. B deja m3 igual (Spencer 0,8837, M-P 0,9552: el círculo no tiene dovelas aéreas, así que f̄ no cambia, y Spencer no usa f̄). No se probó A sobre el resto de los modelos de §3 ni sobre los 42 casos de búsqueda.

**Recomendación.**

1. **Corregir con B** (una función de ocho líneas y un test): es la corrección de causa. El contrato ya dice que el barrido es «λ·f̄ ∈ [−0,5; 1,5]» y que la masa es el bloque de suelo (`interslice_faces`); con las caras aéreas en el promedio, el rango deja de ser el de contrato. Con B el círculo del FHWA pasa a `no_lambda_root` (como Spencer, y como Bishop con `m_alpha`), así que el filtro existente (`converged` y FS > 0) lo descarta sin una regla nueva ni un código nuevo. Pruebas que lo hacen contrastable: (a) superficie fija `modelos/fhwa_circulo_fijo.ogs.json`: M-P `not_converged / no_lambda_root`; (b) búsqueda `modelos/fhwa_mp_n90.ogs.json`: FS entre 1,55 y 1,60 y `|M-P/Bishop − 1| < 3 %`; (c) 132 casos de verificación sin cambio (diferencia < 1e-6) y Spencer idéntico bit a bit; (d) `cargo test -p ogs-core` (tests de E7a y D09 de `spencer.rs`) y la identidad, que **no corrí** con el prototipo.
2. **No usar «descartar todo λ < 0»**: SLOPE/W lo acepta con anclajes y X37 mostró una superficie (S2) con λ < 0 que cSlope confirma a 0,2 %. Si se quiere una guarda para la rama de tracción en la circular (A), debe exigir **ambos** avisos, ser solo Spencer/M-P, y emitir una nota como `non_circular_global_tension_rejected`, por ejemplo `circular_tension_rejected`, para que el usuario sepa que existe un FS menor en la rama con tracción. Mueve V027 +0,57 % y m3 +3,8 %: decisión de coordinación (contradice la decisión R5-05 «se mantiene E12e»).
3. **Documentar ahora** en `docs/limitaciones.md` (junto a «Búsqueda no circular»): con búsqueda circular fina (n ≥ 90) y una franja rígida o un anclaje que cruza una masa muy delgada, M-P puede devolver un FS muy bajo con `negative_lambda` + `negative_effective_normal_major` + `effective_ends_outside_range`; se reconoce porque M-P < ~0,8 × Bishop o Spencer y porque N′ < 0 en gran parte de la base; el FS **no es fiable**; compare con Bishop/Spencer.
4. **¿Bloquea un release?** No. Argumentos: (i) en 10 modelos comunes, 3 variantes con anclajes, la familia del berlinés y 42 casos del repo no aparece (el mínimo es M-P = 0,978 × Bishop); (ii) solo se manifiesta con n ≥ 90 en un modelo con franja de c = 5000 kPa y un anclaje que cruza la masa a 0,18 m de su cabeza, y el puente muro→talud usa 30³; (iii) v0.7.0 ya está publicada y el comportamiento es el mismo que el actual; (iv) los datos de MB-E34 del FHWA con Bishop y Spencer (1,56-1,57) no cambian. Es una **limitación a documentar** y una corrección candidata para el siguiente parche. Sí conviene **excluir** los M-P de 0,566 de cualquier tabla «a resolución comparable» (MB-E33.8) y avisar en la web si una corrida fina trae `negative_lambda` + `negative_effective_normal_major` en M-P junto con Bishop o Spencer mucho más altos.

## 6. Lo que no pude verificar

- No leí los textos de Fredlund y Krahn (1977), Morgenstern y Price (1965), Chen y Morgenstern (1983), Zhu et al. (2003, 2005) ni Abramson et al.; no encontré el rango de λ de Slide2 ni un criterio de λ < 0 en su documentación.
- No calculé la línea de empuje de la superficie espuria (el informe del motor no la trae).
- v0.7.0 solo se corrió en los modelos de §3 (m1–m10) y en el FHWA; los 42 casos del repo y los 132 de la regresión se corrieron con el motor actual y con prototipos derivados de él: se apoyan en que `methods/`, `search.rs` y `slicer.rs` son idénticos entre v0.7.0 y el commit actual (`git diff --stat v0.7.0 HEAD`).
- Los casos de verificación se corrieron **sin** las opciones por check (`checks[].options`) y sin el oráculo cSlope ni `verification/harness/run.py` ni la identidad; B y A se comparan solo contra el motor base.
- La aparición con n = 90 depende de la rejilla (a n = 60 no aparece; 120 vuelve a dar 0,5662): con otras rejillas, ventanas o `slices` distintos puede aparecer o no en otros modelos; no barrí n > 90 en los modelos comunes ni la variación de `slices`.
- El prototipo A solo se midió en el FHWA, V027 y m3; no se midió sobre los 42 casos con búsqueda ni sobre m1–m10.

## 7. Reproducción

Todo desde `$TMPDIR/x36/` con `env -u PYTHONPATH -u PYTHONHOME python3`:

```
python3 t1b_variantes.py                  # superficie fija con otras f, sin anclajes (§1)
python3 t1_superficie_fija.py             # réplica de M-P, fuerzas por dovela, raíces de λ (§1)
python3 t3_alcance_custom.py              # m1–m7 en actual y v0.7.0, n = 30/60/90 (§3)
python3 t3b_repo.py 30                    # casos del repo y ejemplos, rejilla del caso y 60³ (§3)
python3 t3c_anclajes.py                   # m8–m10 (§3)
python3 t3d_familia.py                    # berlinés m8, s1, d4 sin pilas, n = 90 (§3)
python3 t5_regresion.py                   # prototipos A y B sobre verification/cases (§5)
python3 t5b_fhwa_proto.py; python3 t5c_m3_proto.py   # prototipos sobre el FHWA y m3 (§5)
python3 gen_tablas.py && python3 armar_informe.py     # tablas e INFORME.md
```

Archivos: `lib36.py` (utilidades), `mp_replica.py`, `t3_modelos.py`, `proto/` (copia del commit con los prototipos; `OGS_PROTO`), `modelos/` (modelos con búsqueda y fijos; los `m*_n30/60/90`), `salidas/*.jsonl` y `salidas/*.md` (resultados), `salidas/*.txt|pdf` (fuentes descargadas: SLOPE/W, EM 1110-2-1902).
