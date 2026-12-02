# Regla de conversión de variables de cSlope a la forma v0.9 (M2-C2)

Fuente: `packages/engine-rs/crates/cslope-engine/src/model/reliability.rs` en cSlope `0f07e7a` (el WASM del oráculo se
compila de él; X47 §1). Las líneas citadas son de ese archivo. Mediciones: `oraculo/trunc/`, `trunc_ogs/`.

## 1. Cómo define cSlope una variable

| aspecto | cSlope | cita |
|---|---|---|
| Qué es aleatorio | un campo numérico del modelo de un material: `RandomVariable { material (índice 0), field, sd, distribution?, min?, max? }`; ninguna carga, `kh`, nivel de agua ni geometría | `model_value` 330-340; struct 61-88 |
| Media | **el valor del campo en el modelo** (`model[field]`); la variable no trae media propia. Si el campo no existe o no es finito: error «material … has no {field}» | 330-340; `means` en el driver |
| Dispersión | `sd` absoluta, en las unidades del campo (no hay `cov`) | struct 61-88 |
| Distribución por omisión | normal. Solo `normal` y `lognormal`; ninguna de las 19 entradas usa `lognormal` (el «(lognormal)» de la fuente «Commercial program A (lognormal)» es el **β lognormal** de la salida, no la ley de la variable) | 53-59; `cases.json` |
| Lognormal | media = valor del modelo, `sd` = desviación **de la variable**: `s² = ln(1+(sd/m)²)`, `μ = ln m − s²/2`; con `m ≤ 0` degrada **en silencio** a normal | 789-802 |
| Truncamiento por omisión (solo MC) | `min = 0` si el campo está en `NON_NEGATIVE` = {`cohesion`, `frictionAngle`, `undrainedShearStrength`, `suRef`, `cohesionUndrained`, `unitWeight`}; `min = −∞` en los demás (`ru`, `suRateOfChange`, …); `max = 89,9` para `frictionAngle`, `+∞` en los demás. `min`/`max` explícitos reemplazan los de omisión | 208-219, 803-813 |
| Cómo trunca (MC) | **rechazo del vector conjunto**: se sortean todas las variables a la vez (`z = L·ε`), y si **alguna** cae fuera se descarta el vector entero, hasta 100 intentos; en el intento 100 **recorta** cada componente a `[min, max]` | 821-849 |
| Taylor | **no trunca**: si `media − sd < 0` en un campo no negativo, error «use Monte Carlo, which truncates the samples» | 700-713 |
| Correlación | pares `{a, b, rho}` por índice de variable; `|ρ| ≥ 1`, `a = b` o índices fuera de rango → error; Cholesky, `z = L·ε`; para lognormales, en el espacio normal | 295-313, 829-836 |
| `unitWeight` | al variar γ, `unitWeightSat` se desplaza la misma diferencia | 355-374, 538-544 |
| Semilla y muestras | semilla por omisión 1, `mulberry32`, Box-Muller (2 uniformes por normal); `samples` = `clamp(round(x), 10, 100000)` | 766-771; X47 §1.8 |

## 2. Regla de conversión (cSlope → F9.2)

1. **Media.** Idéntica: la media es el valor del campo en el modelo. El modelo base del `.ogs.json` se construye con
   `cslope_to_ogs.py` desde la definición de la entrada (no con el JSON del caso del repo: ver §4), de modo que el FS en la
   media coincide con el del oráculo (≤ 0,016 %, `filas/BASE_OK.json`). **No hay conversión de media.**
2. **Campo.** `unitWeight → unit_weight`, `cohesion → cohesion`, `frictionAngle → friction_angle`,
   `undrainedShearStrength → undrained_strength`, `ru → ru`, `suRateOfChange → strength_gradient` (¡no está en F9.0!, D1),
   `suRefDepth → strength_datum`. El `material` (índice 0 de cSlope) pasa a `target.material` = el `id` del material en el
   `.ogs.json` (`slug` del nombre). Cada variable lleva `id = <material>_<param>`.
3. **Dispersión.** `sd` se copia (misma unidad: el campo del material). Todas las filas son `dist: "normal"`.
4. **Truncamiento.** No se copia nada: ni `min` ni `max` (ninguna entrada los trae). En ogs manda el **dominio de F9.2.1**
   (`cohesion`/`undrained_strength` [0, ∞), `friction_angle` [0, 89], `unit_weight` (0, ∞), `ru` [0, 1)), que reproduce el
   `min = 0` de cSlope; el `max` difiere (89,0 frente a 89,9; ninguna fila lo toca, P(φ > 89) < 1e-30). Un `min` explícito de
   cSlope se convertiría en `min` absoluto (misma semántica, F9.2). El **método** de truncar sí difiere (§3).
5. **Correlación.** `{a: i, b: j, rho}` por índice → `{a: id_i, b: id_j, rho}`. Misma matriz y misma cópula gaussiana (F9.4),
   pero la ley conjunta truncada no es la misma (§3).
6. **Superficie y método.** `analysis.surface` = el círculo de `customSearchPlanes` (o el arco de V101, ver `FILAS.md`) y
   `analysis.methods` = el método de la entrada (Spencer = `spencer`; M-P con la función por omisión `half_sine`, la de
   cSlope). `mode: fixed_surface` (cSlope MC evalúa una superficie fija; Taylor con `search: false`, `cases.ts:281`).
7. **Muestras y semilla.** `samples` 10 000 (el N de cSlope); `seed` 0 en ogs (cSlope usa 1 con otro generador: no hay
   correspondencia muestra a muestra, el criterio es estadístico).
8. **γsat.** cSlope desplaza `unitWeightSat` con γ; F9.2 solo reemplaza `unit_weight`. En las 26 filas ningún material con
   `unit_weight` aleatorio declara `unit_weight_sat` (el conversor lo verifica con `assert`): sin efecto aquí. Si M2-0 quiere la
   semántica de cSlope, F9.2 debe decirlo.

## 3. Diferencias de semántica que cambian el resultado y su efecto medido

### 3.1 Truncamiento por omisión de cSlope (min = 0) — con y sin

`run_oracle.mjs --trunc off` (min = −1e308, max = 1e308) frente al oráculo normal; 20 semillas (0-19), N = 10 000, medias entre
semillas (`oraculo/trunc/resumen.json`, `analiza_truncamiento.py`). «Masa fuera» = P(variable < 0) en la variable más afectada:

| # | fila | masa fuera (máx.) | pof con | pof sin | β_LN con | β_LN sin | Δβ_LN |
|---|---|---|---|---|---|---|---|
| 0 | V021a Bishop | 0,0035 | 0,2431 | 0,2446 | 0,6644 | 0,6577 | −0,007 |
| 1 | V021b Bishop | 0,0035 | 0,2727 | 0,2739 | 0,5607 | 0,5567 | −0,004 |
| 2-3 | V022a/b Bishop | 0 | 0,2088 / 0,2072 | igual | 0,7987 / 0,7981 | igual | 0,000 |
| 6 | V062a | 0,1587 | 0,0000 | 0,0000 | 11,13 | 9,81 | −1,33 |
| 7 | V062b | 0,1587 | 0,0008 | 0,0149 | 4,43 | 3,38 | −1,04 |
| 8 | V062c | 0,1587 | 0,0008 | 0,0153 | 4,35 | 3,33 | −1,01 |
| 9 | V062d | 0,1587 | 0,0000 | 0,0000 | 11,18 | 9,90 | −1,28 |
| 10 | V062e | 0,1587 | 0,0000 | 0,0000 | 10,42 | 9,26 | −1,16 |
| 11 | V062f | 0,1587 | 0,0001 | 0,0048 | 4,96 | 3,92 | −1,04 |
| 12 | V062g | 0,1587 | 0,0001 | 0,0024 | 5,56 | 4,71 | −0,85 |
| 13 | V062h | 0,1587 | 0,0005 | 0,0016 | 5,51 | 5,16 | −0,35 |
| 14 | V062i | 0,1587 | 0,0001 | 0,0007 | 6,43 | 5,95 | −0,48 |
| 15 | V021a M-P | 0,0035 | 0,2495 | 0,2510 | 0,6420 | 0,6349 | −0,007 |
| 16-17 | V022a/b M-P | 0 | igual | igual | igual | igual | 0,000 |

(la masa fuera de V062 es la de φ de la «Phase I clay fill», 8,5° ± 8,5°: P(φ < 0) = Φ(−1) = 15,9 %). **Conclusión:** en V021 el
truncamiento es irrelevante (< 1,5 SE) y en V022 no existe; en V062 es la **causa** de que β sea 4,4 y no 3,4 (el oráculo
publicado de Slide2 y SLOPE/W también trunca). Taylor no se afecta (misma β con y sin; `oraculo/trunc/taylor_trunc_off.json`).
Una implementación que no trunque falla las 9 filas V062 (por 2,7 a 9,7 veces la banda `max(tol_caso, 3·SE)`).

### 3.2 Rechazo del vector conjunto (cSlope) frente a CDF por variable (F9.2)

Con variables independientes las dos leyes coinciden (medido: V021a/b, V022a/b y las M-P, diferencias ≤ 0,001 en β a N = 100 000).
Con **correlación y truncamiento a la vez** (V062: ρ(c, φ) = −0,55 en Phase II con P(φ < 0) = 16 %) son leyes distintas: el rechazo
del vector entero acepta 75,6 % de los vectores y acerca ρ a −0,47; la CDF por variable conserva la cópula (ρ lograda −0,54) y no
corre los medios. Medido con el motor de ogs v0.7.0 como evaluador de F, 100 000 muestras por esquema
(`trunc_ogs/muestreo_ogs.py`, `trunc_ogs/resumen.py`): el esquema A (cSlope) reproduce el oráculo dentro de 1 SE
(p. ej. V062b 4,416 frente a 4,427), lo que valida el evaluador; el esquema B (F9.2) da:

| # | fila | β_LN A (cSlope, ogs) | β_LN B (F9.2, ogs) | Δ(B−A) | tol_caso | 3·SE (N=10⁴) |
|---|---|---|---|---|---|---|
| 6 | V062a | 11,161 | 11,477 | **+0,316** | 0,219 | 0,238 |
| 7 | V062b | 4,416 | 4,451 | +0,035 | 0,087 | 0,107 |
| 8 | V062c | 4,323 | 4,360 | +0,037 | 0,085 | 0,105 |
| 9 | V062d | 11,168 | 11,474 | **+0,307** | 0,222 | 0,239 |
| 10 | V062e | 10,381 | 10,688 | **+0,307** | 0,206 | 0,223 |
| 11 | V062f | 4,950 | 5,017 | +0,067 | 0,097 | 0,116 |
| 12 | V062g | 5,543 | 5,649 | +0,106 | 0,110 | 0,131 |
| 13 | V062h | 5,498 | 5,745 | **+0,247** | 0,111 | 0,129 |
| 14 | V062i | 6,445 | 6,591 | +0,145 | 0,128 | 0,148 |

**Resultado:** si F9.2 se implementa como está escrito (CDF por variable), 4 de las 9 filas V062 (a, d, e, h) caen **fuera** de
`max(tol_caso, 3·SE)` contra el oráculo, siempre por arriba (B > A: menos masa en la cola de baja resistencia); las otras 5 (b, c, f, g, i) pasan; V062i por 0,003 (+0,145 frente a 0,148). (Corregido por E19b.6: el texto original contaba 5 fuera, con V062i.) No es un error del motor sino de la semántica. Decisión D2 (en `FILAS.md`): las filas llevan
`ref_principal = ref_F92` (el valor B), con la banda contra cSlope como informativa. No se ajusta ninguna tolerancia.

## 4. Modelo base: por qué no el JSON del caso del repo

Los modelos de `verification/cases/V0xx.json` coinciden con la definición de cSlope a ≤ 0,005 % en FS (V022, V023, V060b, V062,
V021a-M-P, V101) **salvo** V021a/V021b Bishop (entradas 0 y 1), cuya geometría es otra (Slide2: borde izquierdo −57 frente a
−56,525, capas planas): −0,38 % y −0,17 % en FS, que en PoF vale ≈ +0,01 (la mitad de la tolerancia). Por eso las 26 filas se
construyen desde la definición de cSlope (`cslope_to_ogs.py`, polígonos por `shapely`), no desde el caso del repo. Diferencias de
fidelidad del conversor: la dirección `auto` cuando la entrada no trae `orientation` (V023 con `left_to_right` no encuentra
superficie válida); el agua solo donde la entrada la declara (la entrada 0/1 no la trae; las de V021a-M-P y V023 sí); y **V101**, cuya
superficie es una polilínea de 41 puntos: ogs v0.7.0 no admite Bishop sobre polilíneas («solo admite superficies circulares»). La
polilínea está inscrita en un arco (sag 1,6 mm); se usa el círculo de la búsqueda de ogs sobre V101 (4,0531; 19,4212; 14,4523), que
pasa por el pie (5, 5) a 1,3e-6 y da FS 1,33392 frente a 1,3340 del oráculo. El círculo de mínimos cuadrados NO sirve: se hunde
3 cm bajo la berma, ogs le añade una cuña de 3,1 m a 5,0 m y el FS sube 7,9 % (1,4387).
