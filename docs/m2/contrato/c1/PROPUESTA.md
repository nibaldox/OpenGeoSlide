# M2-C1 · Propuesta de tipos, dominios, generador y errores (insumo de la enmienda E19a)

> Redactor M2-C1. Solo lectura sobre el producto; todo lo escrito está en `docs/m2/contrato/c1/`.
> Base: `m2-integracion` (motor v0.7.0, formato v0.8). Marcas: **[verificado]** = leído en el código o medido con la
> implementación de referencia (`ref_prob.py`, sondas en `sondas/`); **[propuesta]** = decisión que el contrato debe
> congelar; **[pedido]** = decisión que le toca al coordinador (resumen en §9).
> Rutas del producto: relativas al repo. CLI de identidad: `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`.

## 0. Estado

| § | Contenido | Estado |
|---|---|---|
| 1 | Dominios de F9.2.1 contra la validación del motor | listo |
| 2 | Generador de contador, conversión a (0, 1), Φ⁻¹ (AS241) y Φ (erfc de fdlibm) | listo, medido |
| 3 | Cópula, LHS, Iman-Conover y marginales: decisiones de diseño y correlación lograda | listo, medido |
| 4 | SE de β por el método delta | listo, validado |
| 5 | Tipos Rust, TS y esquema 0.9 | listo; el Rust compila y se prueba (`tipos_check.py`), el esquema se valida (`schema_check.py`) |
| 6 | Textos de error `InvalidModel` y códigos | listo; 38 casos probados (`sondas/s10`) |
| 7 | Enganche `prepare`/`run_prepared` y re-resolución de un material | listo |
| 8 | Cifras medidas | listo |
| 9 | Decisiones pedidas al coordinador | 22 |
| 10 | Líneas propuestas para el CHANGELOG | listo |

Archivos de esta carpeta: `ref_prob.py` (referencia), `sondas/` (s01 a s11 con su `.out.txt`, `V101` en `s07_v101.model.ogs.json` y `s07_v101.out.json`),
`tipos_check.py` (+ `.out.txt`), `schema_fragmento.json` y `schema_check.py` (+ `.out.txt`).

---

## 1. Dominios de F9.2.1 contra la validación actual del motor

Cada dominio de F9.2.1 es el rango que el motor ya acepta para el campo, o uno más estricto. El motor no valida una
muestra (parchea valores ya validados), así que el dominio de la variable **debe ser un subconjunto de lo que el motor
acepta**: si no, una muestra caería en un valor que `validate_document` habría rechazado.

| Parámetro | Dominio de F9.2.1 | Validación del motor (cita) | Veredicto |
|---|---|---|---|
| `unit_weight` | (0, ∞) | `crates/ogs-core/src/strength.rs:760` (`is_finite() && > 0.0`) | igual |
| `cohesion` (`mohr_coulomb`) | [0, ∞) | `strength.rs:552` (`is_finite() && >= 0.0`) | igual |
| `undrained_strength` | [0, ∞) | `strength.rs:578` (`is_finite() && >= 0.0`) | igual |
| `friction_angle` | [0, 89] | `strength.rs:559` (`(0.0..90.0).contains`) → [0, 90) | **más estricto**: sirve. El cierre en 89° evita `tan φ → ∞` (`strength.rs:797`, `phi.to_radians().tan()`; tan 89° = 57,29). |
| `ru` | [0, 1) | `strength.rs:778` (`(0.0..1.0).contains`) | igual (extremo superior abierto) |
| `ucs` | (0, ∞) | `strength.rs:629` (`is_finite() && > 0.0`) | igual |
| `gsi` | [5, 100] | `strength.rs:636` (`(0.0..=100.0).contains`) → **[0, 100]** | **discrepa**, ver nota 1 |
| `mi` | (0, ∞) | `strength.rs:643` (`is_finite() && > 0.0`) | igual |
| `disturbance` | [0, 1] | `strength.rs:650` (`(0.0..=1.0).contains`) | igual |
| `kh` | [0, 1) | `loads.rs:859` (`(0.0..1.0).contains`) | igual |
| `piezometric_shift` | sin dominio | `geometry.rs:69-92` (`resolve_water`): finita y x creciente; el desplazamiento solo mueve y | igual (sin dominio) |

Notas:

1. **`gsi`.** El motor acepta GSI en [0, 100] (`strength.rs:636`, y el esquema 0.8 dice lo mismo). Con el dominio [5, 100]
   un modelo válido con GSI = 3 y una variable `gsi` tendría la media **fuera** del dominio de truncamiento. **[propuesta]**
   usar [0, 100] (el del motor). Si el coordinador mantiene [5, 100], el texto de error de §6 (E-13) ya cubre «media fuera
   del dominio». **[pedido]**.
2. **Extremo abierto.** «El siguiente flotante representable» es `nextafter(0, +∞) = 5e-324` para (0, ∞) y
   `nextafter(1, −∞) = 1 − 2⁻⁵³` para `ru` y `kh`. `ref_prob.py` lo implementa con `math.nextafter` y la sonda
   `sondas/s05_truncamiento.py` lo ejercita. En Rust: `f64::from_bits(1)` y `f64::from_bits(1.0_f64.to_bits() - 1)`.
3. **`friction_angle` bajo `analysis.strength_state = "residual"`.** `resolve_materials` usa el par residual
   (`strength.rs:789-795`) en lugar del de pico. Para que el análisis determinista siga siendo el de los valores del modelo (E19c.1: la media solo en `normal` y `lognormal`
   sin truncar), `cohesion` y `friction_angle` de un material `mohr_coulomb` con `residual` apuntan al **par que el
   análisis usa**: bajo `residual`, `residual.cohesion` y `residual.friction_angle`. El dominio no cambia. La regla
   «residual ≤ pico» (`loads.rs:455-460`) es del documento, no de la muestra: una muestra no la revalida
   (ver §7). **[propuesta]** + **[pedido]** (el contrato no lo dice).
4. **`undrained_strength` con perfil.** Con `strength_datum` y `strength_gradient`, `undrained_strength` es el Su en la
   cota de referencia y el perfil lo suma (`strength.rs:443`: `Su = cohesion + (datum − y)·gradiente`). La variable
   **desplaza el perfil entero**, no solo el valor puntual. Es lo natural (la variable es el parámetro del campo) y
   queda documentado. **[propuesta]**
5. **`unit_weight` y `unit_weight_sat`.** Una muestra de `unit_weight` no toca `unit_weight_sat` (`strength.rs:766-773`):
   si un material trae ambos, el saturado queda fijo. Hay que documentarlo (un `unit_weight` muestreado puede quedar sobre
   el saturado). **[pedido]** (¿aviso o regla?).

### 1.1 Qué parámetros admite cada `model` (de `strength.rs:536-740`)

| `model` | Variables admitidas en v0.9 |
|---|---|
| `mohr_coulomb` | `unit_weight`, `cohesion`, `friction_angle`, `ru` |
| `undrained` | `unit_weight`, `undrained_strength` |
| `hoek_brown` | `unit_weight`, `ucs`, `gsi`, `mi`, `disturbance` |
| `shansep`, `barton_bandis`, `shear_normal` | solo `unit_weight` \*\* |

\* (`ru`) F9.0 dice «`ru` de `mohr_coulomb`». El motor admite `ru` en cualquier modelo (`validate_model_fields`, `strength.rs:536-740`, no lo
prohíbe en `undrained`, `hoek_brown` ni `shansep`, y el rango de `strength.rs:777-784` vale para todos). **[propuesta]** admitir `ru` solo en
`mohr_coulomb` (literal de F9.0); la referencia lo rechaza en los demás con E-08.
\*\* (`unit_weight`) F9.0 dice «`unit_weight` de cualquier material» y, a la vez, deja fuera «variables sobre `shansep`, `barton_bandis`,
`shear_normal`». **[propuesta]** leerlo como «el parámetro `unit_weight` sí, cualquier otro de esos modelos no». **[pedido]**.

El resto de los campos (`strength_datum`, `strength_gradient`, `strength_limit`, `shansep.*`, `phi_r`, `jrc`, `jcs`,
`strength_curve`, `anisotropy`, `joints`, `residual.*`) no admite variable: error E-07.

---

## 2. Generador de contador, conversión a (0, 1), Φ⁻¹ y Φ

Implementación de referencia: `ref_prob.py` §1 y §2; sondas `sondas/s01_generador.py` y `sondas/s02_ndtri.py` (con su `.out.txt`).

### 2.1 SplitMix64 y la mezcla `(seed, k, j, flujo)` [propuesta]

`SplitMix64` es el de `crates/ogs-core/src/global.rs:12-26` (`struct` en la 12, `next` en 14-20: `state += 0x9e3779b97f4a7c15`,
`z = (z ^ z>>30)·0xbf58476d1ce4e5b9`, `z = (z ^ z>>27)·0x94d049bb133111eb`, `z ^ z>>31`; `uniform` en 24-26 usa `>> 11` y `/ 2^53`).
`ref_prob.SplitMix64` lo replica línea por línea; la semilla 0 reproduce los tres primeros valores publicados del `splitmix64.c`
de Vigna (`e220a8397b1dcdaf 6e789e6aa1b965f4 06c45d188009454f`) [verificado, `s01` §1].

**Cada `(seed, j, flujo)` es un generador SplitMix64 con estado inicial propio, y `k` es la posición en su secuencia con acceso
directo.** El estado de SplitMix64 es una secuencia de Weyl (`s + n·γ`), así que la salida `k` no necesita recorrer las anteriores:

```rust
// @compile
const GAMMA: u64 = 0x9e37_79b9_7f4a_7c15;
const MUL1: u64 = 0xbf58_476d_1ce4_e5b9;
const MUL2: u64 = 0x94d0_49bb_1331_11eb;
/// `SplitMix64(state).next()` de global.rs:14-19.
fn next_from(state: u64) -> u64 {
    let mut z = state.wrapping_add(GAMMA);
    z = (z ^ (z >> 30)).wrapping_mul(MUL1);
    z = (z ^ (z >> 27)).wrapping_mul(MUL2);
    z ^ (z >> 31)
}
/// Flujos: 0 = ε de Monte Carlo, 1 = posición dentro del estrato (LHS), 2 = Fisher-Yates (LHS).
fn stream_state(seed: u64, j: u64, stream: u8) -> u64 {
    let key = next_from(seed); // separa semillas vecinas
    next_from(key ^ (u64::from(stream) << 56 | j)) // j < 2^56
}
/// La k-ésima salida (k = 0, 1, …) de `SplitMix64(stream_state(seed, j, flujo))`.
fn counter_u64(s0: u64, k: u64) -> u64 {
    next_from(s0.wrapping_add(k.wrapping_mul(GAMMA)))
}
/// u64 → (0, 1): el numerador `(x >> 11) | 1` es impar y < 2^53, exacto en f64; nunca 0 ni 1; u ↔ 1 − u simétrico.
fn to_unit(x: u64) -> f64 {
    ((x >> 11) | 1) as f64 / 9_007_199_254_740_992.0
}
/// Entero en [0, n) sin sesgo de módulo (parte alta del producto de 128 bits; Lemire 2019).
fn below(x: u64, n: u64) -> u64 {
    ((u128::from(x) * u128::from(n)) >> 64) as u64
}
```

- **Por qué `| 1` y no `+ 0.5`.** `((x >> 11) as f64 + 0.5) / 2^53` da **1.0** para `x = 2^64 − 1`: `2^53 − 1 + 0,5` necesita 54 bits y
  se redondea al par (`s01` §4 lo imprime). El mínimo es `u = 2^-53` (`z = −8,2095`) y el máximo `1 − 2^-53`.
- **Por qué no `global.rs::uniform`.** Puede dar exactamente 0 (`x >> 11 = 0`), que `Φ⁻¹` lleva a −∞.
- **Primeros cinco `u` y `z`, `seed = 0`, flujo 0** [verificado, `s01_generador.out.txt`]:

| k | j = 0: u | j = 0: z | j = 1: u | j = 1: z |
|---|---|---|---|---|
| 0 | 0.13870941014555427 | −1.0861360155993325 | 0.2691303195904541 | −0.6154453662176393 |
| 1 | 0.9711020828012883 | 1.8972433006136586 | 0.653200308834717 | 0.3939751549707776 |
| 2 | 0.2778328726049074 | −0.5892915009733445 | 0.5781814693974295 | 0.19724341043974994 |
| 3 | 0.9026010321439425 | 1.2965155225618992 | 0.5073326484299246 | 0.018381258911326682 |
| 4 | 0.6577690766730543 | 0.4063821315546673 | 0.49017281091 | −0.024635601750271983 |

  Estos diez pares son el vector de prueba de `prob.rs` (`u64` en hexadecimal en la sonda: `0x238275bc38fcbe91`, …).
- **Calidad medida** (`s01` §5, 10⁶ puntos): χ² de 100 clases p = 0,36; Kolmogorov-Smirnov p = 0,07; sin duplicados; correlación de
  Pearson entre `k` y `k+1`, entre `j` vecinos, entre semillas 0 y 1 y entre flujos, todas dentro de ±1,6/√N; 66 pares `j < 12`:
  sd de `r·√N` = 1,03 (esperado 1), máximo 2,87. Escalar y vectorial coinciden en 2 000 cuádruplas aleatorias.
- **Una primera mezcla, descartada.** `SplitMix64(key ^ (flujo<<56 | j<<40 | k)).next()` (un solo paso sobre una palabra con `k` y
  `j` en los bits bajos) dio `r·√N = +3,9` entre `j = 0` y `j = 255` y `−3,4` entre `j = 0` y `j = 2` con 10⁶ puntos (un barrido de
  300 pares dio un solo valor sobre 3,3). No es concluyente, pero la versión de contador de Weyl no cuesta más, es la forma natural
  de SplitMix64 y deja `k` hasta 2⁶⁴; se adoptó esa.
- **Independencia de `N`** [verificado, `s01` §5, `s04`, `s08` §2]: la fila `k` del Monte Carlo es bit a bit la misma con N = 100 y
  N = 1000, y un bloque `k = 500..599` calculado aparte es el de las filas 500..599.

### 2.2 `Φ⁻¹`: AS241 (Wichura 1988) [propuesta, medido]

**Algoritmo AS 241 `PPND16`** (Wichura, M. J. (1988), *Applied Statistics* 37(3), 477-484, doi:10.2307/2347330): tres aproximaciones
racionales (centro `|p − 0,5| ≤ 0,425`; colas con `r = √(−ln min(p, 1−p))` hasta 5 y desde 5). La publicación declara «accurate to about
16 figures» para `min(p, 1−p) > 10⁻³¹⁶` y, en su Tabla 3, un error relativo máximo de Monte Carlo de 6,0·10⁻¹⁶. Los coeficientes son los
de la publicación (la versión de R, `src/nmath/qnorm.c`) y están en `ref_prob.py` (`_A` a `_F`); son 48 constantes y cualquier cifra
equivocada aparecería en la medición siguiente.

**Error medido contra `scipy.special.ndtri` en 10⁶ puntos** (400 000 de malla uniforme, 300 000 de la cola inferior entre 10⁻³⁰⁰ y 0,5,
300 000 de la cola superior hasta 1 − 10⁻¹⁶) [verificado, `s02_ndtri.out.txt`]:

| Zona | n | error relativo máx. | error absoluto máx. |
|---|---|---|---|
| todas (|z| > 10⁻⁸) | 999 999 | **1,02·10⁻¹⁵** | 2,84·10⁻¹⁴ (en u = 1,2·10⁻²⁹⁴, |z| = 36,7) |
| centro, 0,075 a 0,925 | 356 540 | 1,02·10⁻¹⁵ | 1,11·10⁻¹⁵ |
| cola, u < 10⁻¹⁰⁰ | 200 720 | 8,84·10⁻¹⁶ | 2,84·10⁻¹⁴ |

Simetría `Φ⁻¹(1 − p) = −Φ⁻¹(p)` exacta con `p` diádico. En el motor basta el rango de `to_unit`: `|z| ≤ 8,2095`.

**Alternativa, Acklam + un paso de Newton:** no se mide. El paso de Newton evalúa `Φ`, de modo que el error de `Φ⁻¹` heredaría el de
`erfc` y la convergencia en la cola depende de ese `erfc`; AS241 es de forma cerrada y no depende de `Φ`. [inferido]

### 2.3 `Φ` por `erfc` propio [propuesta, medido]

Rust `std` no trae `erfc`. **Propuesta: portar `erfc` de fdlibm (FreeBSD `msun/s_erf.c`, © 1993 Sun Microsystems, licencia permisiva
«freely granted, provided that this notice is preserved»)** dentro de `prob.rs`, con el aviso de Sun y una línea en `NOTICE`. Es la
misma que expone `libm::erfc` del crate `libm` 0.2.16 (`src/math/erf.rs`). `ref_prob.erfc_msun` es la portación ejecutable: 55
coeficientes copiados del código fuente con los 64 bits de cada uno (la sonda comprueba que decimal y bits coinciden), aritmética de
f64 y dos `exp`. `Φ(x) = ½·erfc(−x/√2)`.

Medido [verificado, `s02`]: `erfc_msun` frente a `math.erfc` (libm) en 700 008 puntos de [−26,5; 26,5]: **2 ulp** (4,4·10⁻¹⁶ relativo);
`Φ` frente a `scipy.special.ndtr` en 10⁶ puntos de [−38, 8]: 4,3·10⁻¹³ en la cola extrema (x = −37), que es de `ndtr`, no de `erfc`
(`erfc_msun` coincide con la libm). Ida y vuelta `Φ(Φ⁻¹(u))` contra `u`: 7,9·10⁻¹⁵ relativo.

Opciones **[pedido]**: (a) portar fdlibm dentro de `prob.rs` (recomendada: sin dependencias, ~120 líneas); (b) el crate `libm` (su
`exp` es por software, así que `erfc` sería idéntico bit a bit entre nativo y WASM; una dependencia nueva en `Cargo.lock`);
(c) (a) con el `exp` de `std`. Con (a) o (c) la identidad nativo/WASM es la de F9.3 (1e-12 relativo).

Las otras funciones que el camino necesita de `std`: `exp`, `ln`, `ln_1p` (la lognormal con COV pequeña: `ln(1 + 1e-24)` da 0 sin ella,
y la identidad «degenerada» lo exige), `sqrt`, `powi`. El siguiente flotante: `f64::from_bits(1)` y `f64::from_bits(1.0_f64.to_bits() - 1)`
(no depende de que `next_up` esté estabilizada).

## 3. Cópula, LHS, Iman-Conover y marginales: decisiones de diseño

Implementación de referencia: `ref_prob.py` §3 y §4; sondas `s03`, `s04`, `s05`.

1. **Monte Carlo** (F9.4): `ε_kj = Φ⁻¹(u(seed, k, j, 0))`; `z = L·ε` con la suma de cada fila de `L` en orden de `j` creciente (no
   `matmul`: no es reproducible bit a bit); `u = Φ(z)`; la marginal de F9.2. Con `L` identidad, `z = ε` exacto. `u` se recorta a
   `[2⁻⁵³, 1 − 2⁻⁵³]` antes de la inversa de cada marginal (sin el recorte, `p + u·(q − p)` redondea a exactamente 1,0 y `Φ⁻¹(1) = ∞`).
2. **Marginal truncada** (F9.2): normal y lognormal se llevan al espacio normal estándar con extremos `za, zb` (lognormal: `μ_ln = ln m −
   s²/2`, `s² = ln_1p(sd²/m²)`, `za = (ln a − μ_ln)/s`), donde `z = Φ⁻¹(Φ(za) + u·(Φ(zb) − Φ(za)))`; si `za ≥ 0` se refleja
   (`z = −Φ⁻¹(Φ(−zb) + (1 − u)(Φ(−za) − Φ(−zb)))`) para no perder la masa pequeña contra 1. Como el valor del modelo debe estar dentro de
   `[min, max]` (E-13) la ventana siempre contiene la media y la rama reflejada solo ocurre cuando `min` está en la mitad superior de la distribución sin truncar (normal: `min = μ`; lognormal: `min` ≥ mediana). `x` se recorta a `[a, b]`.
   `uniform`: `a + u(b − a)`; `triangular`: `F⁻¹` por tramos sobre `F(a) + u(F(b) − F(a))`. Medido (`s05`): sin una muestra fuera
   de `[a, b]`, sin masa puntual (0 muestras exactamente en el borde 0 con 2·10⁵), media empírica a ≤ 2,01 SE de la teórica en las 8
   variantes (normal, lognormal, uniforme y triangular recortadas por min/max y por dominio; `ru` con extremo abierto) y sd empírica a 4
   cifras; la media y la sd **teóricas** de la truncada (F9.7) coinciden con `scipy.stats.truncnorm`, `halfnorm`, `triang` y la
   integral numérica de la lognormal a 6 cifras.
3. **LHS** (F9.4): `u_kj = (σ_j(k) + v_kj)/N`, `v_kj = u(seed, k, j, 1)` indexada por la **muestra** `k` (el jitter acompaña a la
   muestra, también tras Iman-Conover), `σ_j = π_j` con `π_j` de Fisher-Yates de `i = N−1` a 1 con `r = below(u64(seed, i, j, 2), i+1)`
   (Durstenfeld 1964, *CACM* 7(7), 420; `χ²` de la posición de cada elemento, N = 6 y 30 000 semillas, p = 0,40). Un punto por estrato y
   variable, con y sin correlación y de N = 10 a 10 000 (`s04`).
4. **Iman-Conover** (1982, *Comm. Statist. B* 11(3), 311-334) sobre los **puntajes de van der Waerden** de `π_j`:
   `S_kj = Φ⁻¹((π_j(k) + 1)/(N + 1))`; `C_S` = correlación muestral de `S`; `Q Qᵀ = C_S`, `P Pᵀ = R`; `T = S·Q⁻ᵀ·Pᵀ` (resolución triangular
   por filas); `σ_j(k) = rango de T_kj` (ordenación estable). Solo sobre las variables que están en algún par; las demás conservan su
   `π_j`. Si `N ≤ (variables correlacionadas) + 1`, o `C_S` no es definida positiva: E-22.
5. **Correlación lograda** (`s03`, Pearson de los puntajes normales, 4 variables y 3 pares: −0,5, 0,3, 0,8; 20 semillas con N = 1000, 8 con N = 10 000):

| método | N | desviación máx. sobre los 6 pares | ≤ 0,02 | máx. \|desv.\|/SE |
|---|---|---|---|---|
| MC | 1 000 | media 0,047, **peor 0,095** | **no** | 3,31 |
| MC | 10 000 | media 0,011, peor 0,019 | sí (justo) | 1,88 |
| LHS+IC | 1 000 | media 0,0023, peor **0,0042** | sí | 0,32 |
| LHS+IC | 10 000 | media 0,0002, peor 0,0005 | sí | 0,06 |

   con SE = (1 − ρ²)/√N. **Hallazgo:** el criterio de F9.4 («±0,02 con N ≥ 1000») es alcanzable en LHS pero **no en Monte Carlo**: el
   coeficiente muestral de un MC independiente ya tiene error estándar 0,024 a 0,032 con N = 1000 (solo el 56 % de los pares (semilla,
   par) cae a ±0,02). **[propuesta]** reescribir la aceptación: LHS: ±0,02 con N ≥ 1000; MC: `|ρ̂ − ρ| ≤ 3,5·(1 − ρ²)/√N`.
   Sin Iman-Conover, LHS da ρ = −0,014 cuando se pidió −0,5 (la trampa de X48 §6.3c). La correlación de los **valores** de una
   lognormal no es la de sus puntajes (−0,485 contra −0,509 con c y φ lognormales): F9.4 corre la cópula sobre los puntajes.
6. **«Misma muestra `k` con N distinto» (F9.9) vale para Monte Carlo y no para LHS**: los estratos dependen de `N` (`s04` lo muestra:
   la fila `k` de LHS cambia). **[pedido]** acotar la identidad a MC (y a Taylor, que no tiene muestras).
7. **Taylor** (F9.4) con pasos recortados: `h⁺ = min(σᵢ, b − μᵢ)`, `h⁻ = min(σᵢ, μᵢ − a)`, `ΔFᵢ/2 = σᵢ·(F⁺ − F⁻)/(h⁺ + h⁻)`; con `h = σ` es
   la fórmula de Duncan. Si `h = 0` (media en el borde) se usa F(μ) en ese lado. Una evaluación que no converge deja el método en
   `NotConverged("prob_no_valid_samples")` (se reutiliza el código; **[pedido]**). Reproduce X48 §4.1 al último dígito: ΔF/2 = 0,142347;
   0,075367; −0,035679, σF = 0,128404, β_LN = 2,9520 (`s07`).
8. **Estadísticos** en orden de índice con suma secuencial (`np.cumsum`, no `np.sum`, que suma por pares: difiere en unos pocos ulp,
   `s08` §2); σ de dos pasadas con n − 1; percentil tipo 7; histograma `min(29, ⌊30(x − min)/(max − min)⌋)`, todo en la clase 0 con
   `max = min` (`s09`: igual a `numpy.histogram` y `numpy.percentile`).
9. **Wilson** con `z = Φ⁻¹(0,975) = 1,959963984540054` (no 1,96; X48 usó 1,96): coincide con `scipy.stats.binomtest(...).proportion_ci(method='wilson')`
   a 2·10⁻¹⁶ en 21 casos; con conteo 0 el límite inferior es exactamente 0. Regla de tres: `P(0 fallas | p = 3/n) = 0,0498` con n grande (`s09`).
10. **`truncated`** (F9.7): `true` si la masa recortada ≥ 10⁻⁶ **[propuesta; pedido]** (cualquier normal truncada en el dominio 0 pierde algo).

## 4. SE de β por el método delta (criterio de F9.9)

Con `n` muestras válidas de FS (independientes), media `μ̂`, sd `σ̂`, asimetría `γ` y curtosis `κ` (no exceso) muestrales:
`Var(μ̂) = σ²/n`, `Var(σ̂) ≈ σ²(κ − 1)/(4n)`, `Cov(μ̂, σ̂) ≈ γσ²/(2n)` (de `Var(s²) ≈ (μ₄ − σ⁴)/n` y `Cov(x̄, s²) = μ₃/n`). Para `g(μ, σ)`, el
método delta (Casella y Berger 2002, *Statistical Inference*, 2.ª ed., §5.5.4: teorema 5.5.24, p. 243, y su versión multivariada) da `Var(ĝ) ≈ ∇gᵀ Σ ∇g`.

- **β normal**, `g = (μ − 1)/σ`: `∂g/∂μ = 1/σ`, `∂g/∂σ = −β/σ`:

  `SE(β̂_N) = √( [ 1 + β²(κ − 1)/4 − β·γ ] / n )` (con F normal, `γ = 0`, `κ = 3`: `√((1 + β²/2)/n)`).

- **β lognormal**, `g = ln μ/√s² − √s²/2`, `s² = ln(1 + V²)`, `V = σ/μ`: con `∂g/∂s² = −½ ln μ·s^−3 − ¼ s^−1`,
  `∂s²/∂μ = −2V²/(μ(1+V²))`, `∂s²/∂σ = 2V/(μ(1+V²))`:
  `g_μ = 1/(μ s) + (∂g/∂s²)(∂s²/∂μ)`, `g_σ = (∂g/∂s²)(∂s²/∂σ)`,
  `SE(β̂_LN) = √( [ g_μ²σ² + g_σ²σ²(κ − 1)/4 + g_μ g_σ γ σ² ] / n )`.
  `ref_prob.se_beta_normal` y `se_beta_lognormal` los implementan; el gradiente analítico coincide con diferencias finitas a 8 cifras (`s06`).
- **PoF**: `SE(p̂) = √(p(1 − p)/n)`.

**Validación** (`s06`, F cerrada de talud infinito, c, φ, γ lognormales, ρ(c, φ) = −0,5, 400 semillas por N; PoF poblacional 2,2 %):

| N | sd empírica de β̂_N | SE delta (media) | cociente | sd emp. β̂_LN | SE delta | cociente |
|---|---|---|---|---|---|---|
| 200 | 0,1127 | 0,0999 | 0,887 | 0,1300 | 0,1157 | 0,890 |
| 1 000 | 0,0473 | 0,0453 | 0,958 | 0,0547 | 0,0524 | 0,959 |
| 5 000 | 0,0213 | 0,0204 | 0,960 | 0,0246 | 0,0236 | 0,962 |

El SE delta queda a 4 % (N ≥ 1000) y 11 % (N = 200) de la dispersión real (el error relativo de la sd empírica con 400 semillas es 3,5 %).
**Con LHS el SE delta sobrestima 5,6 veces** (sd empírica 0,0150 contra 0,0844 con N = 1000; X48 §6.3d midió 4 veces): es conservador, y para el criterio de
F9.9 se usa tal cual (`3·SE` más ancho). **[propuesta]** cuando la referencia es la cifra de otro Monte Carlo (el oráculo con su propio
`N` y otro generador), la diferencia tiene `SE_dif = √(SE_ours² + SE_ref²)`; con el oráculo en N = 10⁴ y el motor en 10⁴, `SE_dif = √2·SE`.
Para el criterio en `Φ(−β)` se propaga igual: `SE(Φ(−β̂)) = φ(β)·SE(β̂)`.

---

## 5. Tipos propuestos

Forma de entrada: la de F9.1, sin cambios. Convenciones que sigue el repo (`crates/ogs-core/src/model.rs`):
`#[serde(deny_unknown_fields)]` en todo objeto; opcionales con `#[serde(default, skip_serializing_if = "Option::is_none")]`;
un `null` cuenta como ausente (como `cohesion` en `schema/ogs-0.8.schema.json`: `"type": ["number", "null"]`);
enumeraciones `snake_case`; salida solo `Serialize`.

### 5.1 Rust · entrada (`crates/ogs-core/src/model.rs`, junto a `SeismicSettings`, línea 835)

```rust
// @compile
/// Versión que admite `analysis.probabilistic` (F9.1).
pub const FORMAT_VERSION_V09: &str = "0.9";

/// `analysis.probabilistic` (v0.9, F9.1). Exige version "0.9". Al menos uno de `reliability` y `sensitivity`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProbabilisticSpec {
    pub variables: Vec<ProbVariable>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub correlations: Vec<ProbCorrelation>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reliability: Option<ReliabilitySpec>,
    /// `{}` activa la sensibilidad con los valores por omisión (11 puntos, ±2 sd).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sensitivity: Option<SensitivitySpec>,
}

/// Una variable aleatoria (F9.2). La media es el valor del campo apuntado; no hay campo `mean`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProbVariable {
    pub id: String,
    pub target: ProbTarget,
    pub dist: ProbDist,
    /// `normal` y `lognormal`: obligatoria, finita y > 0. `uniform` y `triangular`: no se admite.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sd: Option<f64>,
    /// `uniform` y `triangular`: obligatorios, con min < max. `normal` y `lognormal`: truncamiento opcional, absoluto.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

/// Exactamente una de las tres formas: `{material, param}`, `{water}` o `{seismic}`. Es un registro plano (no una
/// enumeración sin etiqueta) para dar mensajes en español propios; `prob::validate` impone «exactamente una forma».
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProbTarget {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub material: Option<String>,
    /// `unit_weight` | `cohesion` | `friction_angle` | `ru` | `undrained_strength` | `ucs` | `gsi` | `mi` | `disturbance`.
    /// Es texto (no enumeración) para decir «este parámetro existe, pero no admite variable en v0.9» (E-07).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub param: Option<String>,
    /// Solo `"piezometric_shift"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub water: Option<String>,
    /// Solo `"kh"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seismic: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProbDist { Normal, Lognormal, Uniform, Triangular }

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProbCorrelation {
    pub a: String,
    pub b: String,
    pub rho: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReliabilityMethod { MonteCarlo, LatinHypercube, Taylor }

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProbMode { #[default] FixedSurface, SearchPerSample }

/// `analysis.probabilistic.reliability` (F9.4). `samples`, `seed`, `mode` y `store_samples` son `Option` para poder
/// rechazar su presencia con `taylor` (E-18); sus valores por omisión son 1000, 0, `fixed_surface` y `false`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReliabilitySpec {
    pub method: ReliabilityMethod,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub samples: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seed: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<ProbMode>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub store_samples: Option<bool>,
}
impl ReliabilitySpec {
    pub fn samples(&self) -> usize { self.samples.unwrap_or(1000) }
    pub fn seed(&self) -> u64 { self.seed.unwrap_or(0) }
    pub fn mode(&self) -> ProbMode { self.mode.unwrap_or_default() }
    pub fn store_samples(&self) -> bool { self.store_samples.unwrap_or(false) }
}

/// `analysis.probabilistic.sensitivity` (F9.6).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SensitivitySpec {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub points: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub span_sd: Option<f64>,
}
impl SensitivitySpec {
    pub fn points(&self) -> usize { self.points.unwrap_or(11) }
    pub fn span_sd(&self) -> f64 { self.span_sd.unwrap_or(2.0) }
}
```

En `AnalysisSettings` (`model.rs:1119`), después de `strength_state` (y `probabilistic: None` en su `Default`):

```rust
/// Probabilidad y sensibilidad (v0.9, F9.1). `None` es ausente; el bloque exige `version: "0.9"`.
#[serde(skip_serializing_if = "Option::is_none")]
pub probabilistic: Option<ProbabilisticSpec>,
```

Notas de diseño [propuesta]:
- `seed: u64` en JSON. JavaScript solo representa enteros exactos hasta 2⁵³ − 1: la web y el WASM no pueden ida y vuelta
  una semilla mayor. **[pedido]**: limitar `seed` a [0, 2⁵³ − 1] (E-19), así los tres lados leen el mismo número.
- `ProbTarget` como registro plano de `Option` (no `#[serde(untagged)]`) porque una enumeración sin etiqueta da
  «data did not match any variant» sin decir cuál campo falla.

### 5.2 Rust · salida (`crates/ogs-core/src/report.rs`, línea 199)

En `AnalysisReport` (`report.rs:199`), después de `results` (sin el bloque de entrada no se serializa: la identidad):

```rust
/// Solo con `analysis.probabilistic` (v0.9, F9.7).
#[serde(skip_serializing_if = "Option::is_none")]
pub probabilistic: Option<ProbabilisticReport>,
```

Los tipos nuevos (en `report.rs`, o en `prob.rs` con `pub use`):

```rust
// @compile
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProbabilisticReport {
    /// Eco de las variables, en el orden de entrada, con media y sd nominales y **efectivas** (tras truncar).
    pub variables: Vec<ProbVariableOut>,
    /// Matriz de correlación de los puntajes normales usada (n × n, diagonal 1), en el orden de `variables`.
    pub correlation: Vec<Vec<f64>>,
    /// Códigos globales: `variables_without_source`, `prob_truncated_variables`.
    pub warnings: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reliability: Option<ReliabilityOut>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sensitivity: Option<SensitivityOut>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProbVariableOut {
    pub id: String,
    pub target: ProbTarget,
    pub dist: ProbDist,
    /// Valor del modelo (la media de `normal`/`lognormal`, la moda de `triangular`).
    pub value: f64,
    /// sd de la entrada; en `uniform` y `triangular`, la de la distribución.
    pub sd: f64,
    /// Límites efectivos [a, b] (intersección de min/max y dominio). Se omiten si son infinitos.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lower: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub upper: Option<f64>,
    /// Media y desviación de la distribución truncada (F9.7).
    pub effective_mean: f64,
    pub effective_sd: f64,
    /// `true` si [a, b] recorta masa de la distribución sin truncar.
    pub truncated: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReliabilityOut {
    pub method: ReliabilityMethod,
    /// `mode`, `samples` y `seed` no se emiten con `taylor`.
    #[serde(skip_serializing_if = "Option::is_none")] pub mode: Option<ProbMode>,
    #[serde(skip_serializing_if = "Option::is_none")] pub samples: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")] pub seed: Option<u64>,
    /// Uno por método de `analysis.methods`, en ese orden.
    pub results: Vec<ReliabilityMethodOut>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReliabilityMethodOut {
    pub method: MethodKind,
    /// La superficie usada (la del informe determinista con `fixed_surface`; la crítica determinista con
    /// `search_per_sample`, que además busca de nuevo en cada muestra).
    pub surface: SurfaceOut,
    /// `Converged`, o `NotConverged` con `message = "prob_no_valid_samples"` (F9.4: menos de 2 válidas).
    pub status: SolveStatus,
    #[serde(skip_serializing_if = "Option::is_none")] pub message: Option<String>,
    pub n_valid: usize,
    pub n_failed: usize,
    /// Fallidas por causa (estado y razón del motor), ordenadas por (estado, razón).
    pub failures: Vec<FailureCount>,
    #[serde(skip_serializing_if = "Option::is_none")] pub fos: Option<FosStats>,
    /// Solo MC y LHS. Con `taylor`, no hay PoF por conteo.
    #[serde(skip_serializing_if = "Option::is_none")] pub pof: Option<PofOut>,
    #[serde(skip_serializing_if = "Option::is_none")] pub beta: Option<BetaOut>,
    #[serde(skip_serializing_if = "Option::is_none")] pub histogram: Option<HistogramOut>,
    #[serde(skip_serializing_if = "Option::is_none")] pub taylor: Option<TaylorOut>,
    #[serde(skip_serializing_if = "Option::is_none")] pub samples: Option<SamplesOut>,
    /// Notas y avisos del método (F9.7): `pof_zero_count`, `pof_few_failures`, `probabilistic_failed_samples`.
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FailureCount { pub status: SolveStatus, pub reason: String, pub count: usize }

/// μ, σ (n − 1), mínimo, máximo y percentiles 5, 50, 95 (tipo 7) de las válidas. Con `taylor`: solo `mean` = F(μ) y `sd`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FosStats {
    /// Solo MC y LHS; Taylor no tiene media: trae `at_model_values` (E19c.2).
    #[serde(skip_serializing_if = "Option::is_none")] pub mean: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub at_model_values: Option<f64>,
    pub sd: f64,
    #[serde(skip_serializing_if = "Option::is_none")] pub min: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub max: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub p5: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub p50: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub p95: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PofOut {
    /// #(F < 1) y `pof = count / n_valid`.
    pub count: usize,
    pub value: f64,
    /// Intervalo de Wilson al 95 %.
    pub ci_low: f64,
    pub ci_high: f64,
    /// Solo con `count = 0`: `3 / n_valid` (regla de tres) y la nota `pof_zero_count` en `warnings`.
    #[serde(skip_serializing_if = "Option::is_none")] pub upper_bound: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BetaOut {
    /// `None` (JSON `null`) si σ = 0 (todas las válidas con el mismo FS; nota `prob_constant_fos`).
    pub normal: Option<f64>,
    /// `None` si μ ≤ 0 o σ = 0, con nota.
    pub lognormal: Option<f64>,
    /// Φ(−β) de cada uno, con su etiqueta (`beta_normal`, `beta_lognormal`).
    pub pof_normal: Option<f64>,
    pub pof_lognormal: Option<f64>,
}

/// 30 clases entre `min` y `max`; los bordes son `min + i·(max − min)/30`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HistogramOut { pub min: f64, pub max: f64, pub counts: Vec<usize> }

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaylorOut {
    /// F(valores del modelo), no una media (E19c.2; antes `fos_mean`). Con el aviso `taylor_not_at_mean`: `not_at_mean`.
    pub fos_at_model_values: f64,
    pub sd: f64,
    pub terms: Vec<TaylorTerm>,
}
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaylorTerm {
    pub variable: String,
    pub fos_plus: f64, pub fos_minus: f64,
    /// Paso real hacia arriba y hacia abajo (recortado al dominio).
    pub step_plus: f64, pub step_minus: f64,
    /// ΔFᵢ/2 con el paso real reescalado a σᵢ (F9.4).
    pub half_delta: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SamplesOut {
    /// Ids de las variables, columnas de `values`.
    pub variables: Vec<String>,
    /// N × n, en el orden de índice de muestra.
    pub values: Vec<Vec<f64>>,
    /// FS de cada muestra; `null` en las fallidas.
    pub fos: Vec<Option<f64>>,
    /// Causa de cada fallida (`"<estado>: <razón>"`); `null` en las válidas.
    pub failure: Vec<Option<String>>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityOut {
    pub points: usize,
    pub span_sd: f64,
    pub results: Vec<SensitivityMethodOut>,
}
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityMethodOut {
    pub method: MethodKind,
    pub surface: SurfaceOut,
    /// Ordenado por `swing` descendente (empates: orden de entrada; los `swing` nulos al final).
    pub variables: Vec<SensitivityVar>,
}
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityVar {
    pub variable: String,
    pub values: Vec<f64>,
    /// `null` donde el método no converge, con su causa en `failure` (mismo índice).
    pub fos: Vec<Option<f64>>,
    pub failure: Vec<Option<String>>,
    pub fos_at_low: Option<f64>,
    pub fos_at_high: Option<f64>,
    /// `|alto − bajo|`; `None` si alguno de los dos extremos no converge.
    pub swing: Option<f64>,
}
```

Un cociente no finito (β con σ = 0, por ejemplo) no se serializa: ver E-20 y §9.

### 5.3 TypeScript (`apps/web/src/engine/types.ts`)

```ts
// Model.version: añadir '0.9' a la unión (types.ts:416) y a validate.ts.
export type ProbDist = 'normal' | 'lognormal' | 'uniform' | 'triangular';
export type ProbMaterialParam =
  | 'unit_weight' | 'cohesion' | 'friction_angle' | 'ru' | 'undrained_strength'
  | 'ucs' | 'gsi' | 'mi' | 'disturbance';
export type ProbTarget =
  | { material: string; param: ProbMaterialParam }
  | { water: 'piezometric_shift' }
  | { seismic: 'kh' };
export interface ProbVariable {
  id: string;
  target: ProbTarget;
  dist: ProbDist;
  /** normal y lognormal: obligatoria (> 0). uniform y triangular: no va. */
  sd?: number | null;
  /** uniform y triangular: obligatorios. normal y lognormal: truncamiento absoluto opcional. */
  min?: number | null;
  max?: number | null;
  source?: string | null;
}
export interface ProbCorrelation { a: string; b: string; rho: number }
export type ReliabilityMethod = 'monte_carlo' | 'latin_hypercube' | 'taylor';
export type ProbMode = 'fixed_surface' | 'search_per_sample';
export interface ReliabilitySpec {
  method: ReliabilityMethod;
  /** [10, 100000]; por omisión 1000. No va con `taylor`. */
  samples?: number | null;
  /** [0, 2^53 − 1]; por omisión 0. No va con `taylor`. */
  seed?: number | null;
  mode?: ProbMode | null;
  store_samples?: boolean | null;
}
export interface SensitivitySpec { points?: number | null; span_sd?: number | null }
export interface ProbabilisticSpec {
  variables: ProbVariable[];
  correlations?: ProbCorrelation[];
  reliability?: ReliabilitySpec | null;
  sensitivity?: SensitivitySpec | null;
}
// AnalysisSettings (types.ts:394): probabilistic?: ProbabilisticSpec | null;  // Solo con version "0.9".

export interface ProbVariableOut {
  id: string; target: ProbTarget; dist: ProbDist;
  value: number; sd: number; lower?: number; upper?: number;
  effective_mean: number; effective_sd: number; truncated: boolean;
}
export interface FailureCount { status: SolveStatus; reason: string; count: number }
export interface FosStats { mean?: number /* MC y LHS */; at_model_values?: number /* Taylor (E19c.2) */; sd: number; min?: number; max?: number; p5?: number; p50?: number; p95?: number }
export interface PofOut { count: number; value: number; ci_low: number; ci_high: number; upper_bound?: number }
export interface BetaOut { normal: number | null; lognormal: number | null; pof_normal: number | null; pof_lognormal: number | null }
export interface HistogramOut { min: number; max: number; counts: number[] }
export interface TaylorTerm {
  variable: string; fos_plus: number; fos_minus: number; step_plus: number; step_minus: number; half_delta: number;
}
export interface TaylorOut { fos_at_model_values: number /* (E19c.2; antes fos_mean) */; sd: number; terms: TaylorTerm[]; not_at_mean?: unknown[] }
export interface SamplesOut { variables: string[]; values: number[][]; fos: (number | null)[]; failure: (string | null)[] }
export interface ReliabilityMethodOut {
  method: MethodKind; surface: ReportSurface; status: SolveStatus; message?: string;
  n_valid: number; n_failed: number; failures: FailureCount[];
  fos?: FosStats; pof?: PofOut; beta?: BetaOut; histogram?: HistogramOut; taylor?: TaylorOut; samples?: SamplesOut;
  warnings: string[];
}
export interface ReliabilityOut {
  method: ReliabilityMethod; mode?: ProbMode; samples?: number; seed?: number; results: ReliabilityMethodOut[];
}
export interface SensitivityVar {
  variable: string; values: number[]; fos: (number | null)[]; failure: (string | null)[];
  fos_at_low: number | null; fos_at_high: number | null; swing: number | null;
}
export interface SensitivityMethodOut { method: MethodKind; surface: ReportSurface; variables: SensitivityVar[] }
export interface SensitivityOut { points: number; span_sd: number; results: SensitivityMethodOut[] }
export interface ProbabilisticReport {
  variables: ProbVariableOut[]; correlation: number[][]; warnings: string[];
  reliability?: ReliabilityOut; sensitivity?: SensitivityOut;
}
// AnalysisReport (types.ts:682): probabilistic?: ProbabilisticReport;
```

### 5.4 Fragmento de JSON Schema 0.9 (`schema/ogs-0.9.schema.json`)

Se parte de `ogs-0.8.schema.json` con: `$id` y `title` nuevos; `"0.9"` en `properties.version.enum`; `probabilistic` en `$defs.analysis.properties`;
los `$defs` nuevos; y la compuerta de versión al final de `allOf` de la raíz (mismo patrón que la de M1). El fragmento está en
`schema_fragmento.json` (la fuente) y se aplica con `schema_check.py` (salida en `schema_check.out.txt`): el esquema resultante es un esquema
válido de la draft 2020-12; **valida los 182 modelos de `verification/cases/`** (ninguno cambia de veredicto), el modelo v0.9 de la fila V101 y los
ejemplos; y **rechaza** 25 documentos inválidos (compuerta, campo desconocido, `dist` desconocida, `sd` ausente o ≤ 0, `uniform` con `sd` o sin `max`,
`target` de dos formas, `param` fuera de alcance, `id` vacío, `rho = ±1`, `samples` ∉ [10, 100000], `seed` negativa o 2⁵³, `method` desconocido,
`taylor` con `samples` o con `search_per_sample`, sin `reliability` ni `sensitivity`, `points` ∉ [3, 101] o `span_sd` > 5, `variables` vacío).

```json
{
 "version_enum_add": "0.9",
 "analysis_property": {"description": "Probabilidad y sensibilidad (solo version 0.9, F9.1). Un null cuenta como ausente.", "anyOf": [{"$ref": "#/$defs/probabilistic"}, {"type": "null"}]},
 "defs": {
  "probabilistic": {"type": "object", "additionalProperties": false, "required": ["variables"], "anyOf": [{"required": ["reliability"], "properties": {"reliability": {"type": "object"}}}, {"required": ["sensitivity"], "properties": {"sensitivity": {"type": "object"}}}], "properties": {"variables": {"type": "array", "minItems": 1, "items": {"$ref": "#/$defs/prob_variable"}}, "correlations": {"type": "array", "items": {"$ref": "#/$defs/prob_correlation"}}, "reliability": {"anyOf": [{"$ref": "#/$defs/prob_reliability"}, {"type": "null"}]}, "sensitivity": {"anyOf": [{"$ref": "#/$defs/prob_sensitivity"}, {"type": "null"}]}}},
  "prob_variable": {"type": "object", "additionalProperties": false, "required": ["id", "target", "dist"], "properties": {"id": {"type": "string", "minLength": 1}, "target": {"$ref": "#/$defs/prob_target"}, "dist": {"enum": ["normal", "lognormal", "uniform", "triangular"]}, "sd": {"type": ["number", "null"], "exclusiveMinimum": 0}, "min": {"type": ["number", "null"]}, "max": {"type": ["number", "null"]}, "source": {"type": ["string", "null"]}}, "allOf": [{"if": {"properties": {"dist": {"enum": ["normal", "lognormal"]}}}, "then": {"required": ["sd"], "properties": {"sd": {"type": "number"}}}}, {"if": {"properties": {"dist": {"enum": ["uniform", "triangular"]}}}, "then": {"required": ["min", "max"], "properties": {"sd": {"type": "null"}, "min": {"type": "number"}, "max": {"type": "number"}}}}]},
  "prob_target": {"oneOf": [{"type": "object", "additionalProperties": false, "required": ["material", "param"], "properties": {"material": {"type": "string", "minLength": 1}, "param": {"enum": ["unit_weight", "cohesion", "friction_angle", "ru", "undrained_strength", "ucs", "gsi", "mi", "disturbance"]}}}, {"type": "object", "additionalProperties": false, "required": ["water"], "properties": {"water": {"const": "piezometric_shift"}}}, {"type": "object", "additionalProperties": false, "required": ["seismic"], "properties": {"seismic": {"const": "kh"}}}]},
  "prob_correlation": {"type": "object", "additionalProperties": false, "required": ["a", "b", "rho"], "properties": {"a": {"type": "string"}, "b": {"type": "string"}, "rho": {"type": "number", "exclusiveMinimum": -1, "exclusiveMaximum": 1}}},
  "prob_reliability": {"type": "object", "additionalProperties": false, "required": ["method"], "properties": {"method": {"enum": ["monte_carlo", "latin_hypercube", "taylor"]}, "samples": {"type": ["integer", "null"], "minimum": 10, "maximum": 100000, "default": 1000}, "seed": {"type": ["integer", "null"], "minimum": 0, "maximum": 9007199254740991, "default": 0}, "mode": {"enum": ["fixed_surface", "search_per_sample", null], "default": "fixed_surface"}, "store_samples": {"type": ["boolean", "null"], "default": false}}, "if": {"properties": {"method": {"const": "taylor"}}}, "then": {"properties": {"samples": {"type": "null"}, "seed": {"type": "null"}, "mode": {"enum": ["fixed_surface", null]}, "store_samples": {"type": "null"}}}},
  "prob_sensitivity": {"type": "object", "additionalProperties": false, "properties": {"points": {"type": ["integer", "null"], "minimum": 3, "maximum": 101, "default": 11}, "span_sd": {"type": ["number", "null"], "exclusiveMinimum": 0, "maximum": 5, "default": 2.0}}}
 },
 "root_allof_gate": {"description": "Versiones 0.1 a 0.8: ningún campo de M2 (F9.1; un null cuenta como ausente).", "if": {"properties": {"version": {"enum": ["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8"]}}}, "then": {"properties": {"analysis": {"properties": {"probabilistic": {"type": "null"}}}}}}
}
```

Lo que JSON Schema **no** puede expresar y valida solo el motor (agregar a la lista de la descripción del esquema; `schema_check.py` comprueba que el
esquema lo acepta): `points` impar (E-20), ids únicos (E-04b), `target` existente y compatible con el `model` del material (E-06 a E-08), un campo apuntado
por una sola variable (E-10), `min < max` (E-11c), el valor del modelo dentro de `[min, max]` y del dominio (E-13), la masa de la truncación (E-14),
correlaciones con ids existentes, sin duplicados y matriz definida positiva (E-15, E-16), `mode: "search_per_sample"` con `analysis.search` (E-17), y
`latin_hypercube` con correlaciones y N pequeño (E-22).

---

## 6. Textos de error `InvalidModel` y códigos

Patrón de los existentes (`lib.rs:176-252`, `strength.rs:515-742`, `geometry.rs`): español, comillas simples para ids,
comillas dobles para valores de enumeración, «debe estar en [a, b], no x», «requiere el campo 'x'», «no admite el campo
'x'». La compuerta: `analysis.probabilistic requiere version "0.9"` (`docs/formato-ogs-json.md:496`, «Compuerta de
versión»; el **primer** campo que la exige es el propio bloque, porque `deny_unknown_fields` deja todo lo demás dentro).
`ref_prob.py` (`validate_probabilistic`) implementa **exactamente** estos textos y `sondas/s10_errores.py` los dispara uno
a uno, 43 casos con el texto exacto (salida en `sondas/s10_errores.out.txt`; E-12b y E-04c a E-04f son de E19c y E19d).

| Id | Condición | Texto (`InvalidModel: …`) |
|---|---|---|
| E-01 | versión < 0.9 con el bloque | `analysis.probabilistic requiere version "0.9"` |
| E-02 | `variables` vacío | `analysis.probabilistic.variables está vacío` |
| E-03 | sin `reliability` ni `sensitivity` | `analysis.probabilistic requiere reliability, sensitivity o ambos` |
| E-04 | id vacío o con espacios al inicio o al final (E19d.8; los de `char::is_whitespace` de Rust, la propiedad Unicode White_Space) | `el id de la variable {i} está vacío o tiene espacios al inicio o al final` |
| E-04b | id repetido | `id de variable duplicado: '{id}'` |
| E-05 | `target` sin forma única | `la variable '{id}' debe tener exactamente un target: {material, param}, {water} o {seismic}` |
| E-06 | material inexistente | `la variable '{id}' usa el material '{m}', que no existe` |
| E-07 | parámetro fuera de alcance o desconocido | `el parámetro '{p}' de la variable '{id}' no admite variables aleatorias en la versión 0.9 (admite: unit_weight, cohesion, friction_angle, ru, undrained_strength, strength_gradient, ucs, gsi, mi, disturbance)` (E19a.2; texto vigente: `sondas/s10_errores.out.txt`) |
| E-08 | parámetro que el `model` no tiene | `la variable '{id}': el material '{m}' con model "{model}" no admite el parámetro '{p}'` |
| E-09 | `water`/`seismic` desconocido | `la variable '{id}': el target water solo admite "piezometric_shift"` · `…el target seismic solo admite "kh"` |
| E-09b | desplazamiento sin línea | `la variable '{id}': water.piezometric_shift requiere water.piezometric_line` |
| E-10 | mismo campo en dos variables | `las variables '{a}' y '{b}' apuntan al mismo campo` |
| E-11 | falta o sobra un campo de la distribución | `la variable '{id}' con dist "{d}" requiere el campo '{f}'` · `…no admite el campo '{f}'` |
| E-11b | `sd` inválida | `la variable '{id}': sd debe ser finita y > 0, no {sd}` |
| E-11c | `min`/`max` | `la variable '{id}': min y max deben ser finitos` · `…min debe ser menor que max ({min} y {max})` |
| E-12 | lognormal con media ≤ 0 | `la variable '{id}' es lognormal: el valor del modelo ({v}) debe ser > 0` |
| E-12b | lognormal con `sd/media` que desborda (E19c.6) | `la variable '{id}' es lognormal: la desviación ({sd}) es demasiado grande para la media ({v})` |
| E-13 | media fuera del dominio o de [min, max] | `la variable '{id}': el valor del modelo ({v}) está fuera del dominio de {p}: {dominio}` · `…fuera de [min, max] = [{a}, {b}]` |
| E-14 | masa de la truncación | `la truncación de la variable '{id}' deja una probabilidad nula (F(max) − F(min) < 1e-12)` |
| E-15 | correlación | `la correlación {i} nombra la variable '{id}', que no existe` · `la correlación {i} une la variable '{id}' consigo misma` · `la correlación {i} debe tener rho finito en (-1, 1), no {rho}` · `el par ('{a}', '{b}') está repetido en analysis.probabilistic.correlations` |
| E-16 | matriz no definida positiva | `la matriz de correlación no es definida positiva (pares: {a}~{b} = {rho}, …)` |
| E-17 | modo | `analysis.probabilistic.reliability.mode "search_per_sample" requiere analysis.search` · `…no se admite con method "taylor"` |
| E-18 | campo de muestreo con `taylor` | `analysis.probabilistic.reliability.{samples\|seed\|store_samples} no se admite con method "taylor"` |
| E-18b | `samples` | `analysis.probabilistic.reliability.samples debe estar en [10, 100000], no {n}` |
| E-19 | `seed` | `analysis.probabilistic.reliability.seed debe estar en [0, 9007199254740991], no {s}` |
| E-20 | sensibilidad | `analysis.probabilistic.sensitivity.points debe ser impar y estar en [3, 101], no {n}` · `…span_sd debe ser finito y estar en (0, 5], no {x}` |
| E-21 | resultado no finito | `el resultado probabilístico no es finito ({qué})` |
| E-22 | LHS + IC no factible | `latin_hypercube con correlaciones necesita más muestras que variables correlacionadas ({n} variables, samples = {N})` |

Regla de orden **[propuesta]**: E-01 → E-02 → E-03 → por variable, en orden (E-04, E-04b, E-05, E-06, E-07/E-08/E-09, E-11,
E-12, E-13) → E-10 → E-14 → E-15 → E-16 → `reliability` (E-18, E-18b, E-19, E-17) → `sensitivity` (E-20) → E-22. El
motor devuelve el primero que encuentra, como hoy.

Errores de forma (campo desconocido, tipo inválido, `dist` o `method` fuera de la lista) los da serde y salen como
`InvalidModel: el documento no coincide con el esquema: …` (`lib.rs:1055-1062`, `json_error`), igual que hoy.

**Códigos** (inglés, F9.7): informativos `variables_without_source`, `pof_zero_count`, `prob_truncated_variables`; avisos
`probabilistic_failed_samples` (más del 1 % de N), `pof_few_failures` (0 < conteo < 10); estado
`NotConverged("prob_no_valid_samples")`. Los códigos globales van en `ProbabilisticReport.warnings`; los de un método, en
`ReliabilityMethodOut.warnings` (precedente: `MethodReport.warnings` mezcla notas y avisos).
`probabilistic_failed_samples`, `pof_*` son por método; `variables_without_source` y `prob_truncated_variables` son globales.
**Código propuesto nuevo:** `prob_constant_fos` (informativo, por método): todas las muestras válidas dieron el mismo FS (σ = 0): `beta` y `Φ(−β)` van
nulos y `pof` sale como cualquier otro conteo (§9, decisión 12). La referencia lo emite (`ref_prob.reliability_stats`).

---

## 7. Enganche `prepare`/`run_prepared` y re-resolución de un material

### 7.1 `lib.rs`

`analyze` (`crates/ogs-core/src/lib.rs:102-136`) se parte sin cambiar la salida:

| Pieza | Líneas actuales | Contenido |
|---|---|---|
| `prepare(model) -> Result<Prepared, OgsError>` | 103-126 | `validate_document` (103), `NoSurface` (105-107), `PreparedModel::new` (108), `validate_range` (110), polilínea (112-114), `LoadCase::from_model` (115), `validate_search_ranges` (116-118), `SolveOptions` (119-126) |
| `run_prepared(model, &Prepared) -> Result<AnalysisReport, OgsError>` | 127-135 | el `map` de `analyze_method` por método y el `AnalysisReport` |
| `analyze` | 102 | `prepare` + `run_prepared` + (si `analysis.probabilistic` existe) `prob::run(model, &prepared, &report)` que rellena `report.probabilistic` |

`struct Prepared { pm: PreparedModel, load_case: LoadCase, opts: SolveOptions }`. La superficie de `fixed_surface` sale de
`report.results[i].surface` (el informe determinista ya la trae, con búsqueda o sin ella): **cero búsquedas extra**.
`validate_document` de `loads.rs:766-860` (el que llama `lib.rs:176`) recibe la compuerta: gana `first_v09_field` (devuelve `"analysis.probabilistic"`;
patrón de `first_v08_field`, `loads.rs:330`, y de la compuerta de `loads.rs:848-854`) y se amplían la lista de versiones (`loads.rs:767-781`) y su mensaje
(`version debe ser "0.1", …, "0.8" o "0.9", no …`).
`validate_probabilistic` (E-02 a E-22) corre en `prob.rs`, después de `PreparedModel::new` (necesita materiales y la
piezométrica) y antes de muestrear.

Evaluar una muestra:

| Qué | Dónde | Cambio |
|---|---|---|
| Un FS en superficie fija | `evaluate_surface_result` (`lib.rs:867`) | `pub(crate)`. La última línea (`(res.status == Converged && finite && > 0).then_some(res)`) pierde la causa: separar `evaluate_surface_raw(…) -> Result<MethodResult, SampleFailure>` (causas: `NoSlices`, estado y `message` del motor, `NonPositive`) y dejar `evaluate_surface_result` como la envoltura que existe hoy (identidad) |
| Búsqueda por muestra | `analyze_method` (`lib.rs:407`) | `pub(crate)`: recibe `&PreparedModel` ya parcheado y el `&Model` sin tocar (el `Model` solo se lee para `reinforcements`, `analysis` y `units`; los materiales salen de `pm`) |
| Perfiles de pilotes | `reinforcement::PileProfiles::try_with_step` (`lib.rs:419`) | ya es `pub`; `prob::run` la calcula una vez por análisis |
| Parche de muestra | `PreparedModel` (`geometry.rs:46`), `LoadCase` | `PreparedModel` y `ResolvedMaterial` ya son `Debug`; falta `#[derive(Clone)]` en `PreparedModel` (`ResolvedMaterial`, `LoadCase` ya son `Clone`). Parche por muestra: `materials[i]`, `piezometric` y `load_case.kh` |

El costo de clonar `PreparedModel` por muestra (aristas, vértices, regiones) es µs; X49 §3.2 mide 46-738 µs por evaluación
fija. Si la meta de 1,5× (F9.5) no se cumple en `rajo`, se cambia por un parche en sitio con restauración (un hilo) o por
una superposición (`SamplePatch`) que `evaluate_surface_raw` consulta. **[propuesta]** empezar con el clon y medir en el
banco del bloque.

### 7.2 Re-resolver un material (`strength.rs`)

`resolve_materials` (`strength.rs:746-893`) mezcla tres cosas dentro del mismo bucle: ids (752-759), validación (760-784) y
resolución (785-890). Para una muestra solo hace falta la última, y **sin** validar de nuevo (la muestra está dentro del
dominio por construcción, y `validate_v08_material` rechazaría legítimamente una cohesión de pico menor que la residual,
`loads.rs:455-460`, que es una regla del documento). Propuesta, sin cambiar el comportamiento:

```rust
// strength.rs
fn validate_material(i: usize, m: &Material, state: StrengthState) -> Result<(), OgsError>   // líneas 760-784
pub(crate) fn resolve_one(m: &Material, state: StrengthState) -> ResolvedMaterial            // líneas 785-890, sin Result
pub(crate) fn resolve_materials(model: &Model) -> Result<Vec<ResolvedMaterial>, OgsError> {   // 746
    // por material: ids (752-759); validate_material; out.push(resolve_one(m, state))
}
```
`resolve_one` ya es total: usa `unwrap_or_default()` sobre campos que `validate_material` garantiza. Por muestra y variable de
material: `let mut m = model.materials[i].clone(); *campo = valor; pm.materials[i] = resolve_one(&m, state)`, lo que recalcula
`tan φ = tan(φ·π/180)` (`strength.rs:797`) y, en Hoek-Brown, `(mb, s, a) = hoek_brown_mb_s_a(gsi, mi, D)`
(`strength.rs:467`, `pub`; `HoekBrownParams::new`, `strength.rs:50`) por **la misma ruta** del análisis determinista
(F9.2). Dos variables del mismo material (c y φ) se aplican sobre la misma copia antes de resolver, una sola vez.

Lista de funciones y tipos a exponer como `pub(crate)` (todos hoy privados o de otro módulo):
`strength::resolve_one`, `lib.rs::evaluate_surface_raw`, `lib.rs::evaluate_surface_result`, `lib.rs::analyze_method`,
`lib.rs::method_name`, `lib.rs::invalid`; `PreparedModel: Clone`. Y, nuevas, en `prob.rs`: `run`, `validate`.


---

## 8. Cifras medidas (resumen; cada una con su sonda y su `.out.txt` en `sondas/`)

| Qué | Cifra | Sonda |
|---|---|---|
| SplitMix64 semilla 0 | `e220a8397b1dcdaf 6e789e6aa1b965f4 06c45d188009454f` (= Vigna) | s01 |
| `u`, `z` de `(seed 0, k 0..4, j 0)` | 0.13870941014555427 (−1.0861), 0.9711020828012883 (1.8972), 0.2778328726049074 (−0.5893), 0.9026010321439425 (1.2965), 0.6577690766730543 (0.4064) | s01 |
| AS241 contra `ndtri`, 10⁶ puntos | rel. 1,02·10⁻¹⁵; abs. 2,8·10⁻¹⁴ en |z| = 36,7 | s02 |
| `erfc` de fdlibm contra libm | 2 ulp en 700 008 puntos | s02 |
| Correlación lograda, LHS+IC, N = 1000 / 10 000 | peor 0,0042 / 0,0005 (pedida 0,02) | s03 |
| Correlación lograda, MC, N = 1000 / 10 000 | peor 0,095 / 0,019; solo 56 % de los pares a ±0,02 con N = 1000 | s03 |
| Truncamiento exacto | 0 fuera de [a, b]; media a ≤ 2,01 SE en 8 variantes con 2·10⁵ muestras | s05 |
| V101 MC N = 2000, seed 0 | F μ 1,337090 σ 0,131204; PoF 5/2000 = 0,0025 (Wilson [0,0011; 0,0058]); β_N 2,5692, β_LN 2,9186 | s07 |
| V101 LHS N = 2000, seed 0 | F μ 1,338541 σ 0,131583; PoF 1/2000; β_N 2,5728, β_LN 2,9242 | s07 |
| V101 Taylor (7 evaluaciones) | F(μ) 1,333916; σF 0,128404; β_N 2,6005; β_LN 2,9520; Φ(−β_LN) 0,001579 (= X48) | s07 |
| V101 tornado (11 puntos, ±2 sd) | c 0,569 > φ 0,303 > γ 0,144 | s07 |
| Costo por muestra con el CLI v0.7.0 | 1,0 ms (2034 llamadas en 2,0 s); `search_per_sample` en V101: 101 ms | s07, s11 |
| Degenerada (sd = 1e-12; uniforme ±1e-9) | \|μ_F − FS_det\| = 5,6·10⁻¹¹ (MC), 4,5·10⁻¹⁴ (LHS), 0 (Taylor) | s08 §1 |
| Determinismo | fila k con N = 100 y 1000 idéntica; 12 hilos == secuencial; orden aleatorio == orden de índice; dos corridas idénticas | s08 §2 |
| Taylor ≈ MC (N = 100 000, lineal) | β_N 23,165 contra 23,203 (0,16 %); β_LN 0,17 % (criterio 2 %) | s08 §3 |
| Espejo en x | máx \|F − F_espejo\| = 1,8·10⁻¹⁵; mismos μ, σ y conteos | s08 §4 |
| SE delta de β frente a la dispersión real | cociente 0,96 (N ≥ 1000), 0,89 (N = 200); LHS: ×5,6 conservador | s06 |
| Errores `InvalidModel` | 38 casos, 0 fallos | s10 |
| HB + napa + kh (rajo, 7 variables, 2 métodos) | cada campo llega al CLI por la ruta del determinista; Spencer con muestras no convergidas se cuenta y se reporta por causa | s11 |

**No probado aquí (necesita el motor nuevo de M2-0):** la identidad «sin el bloque, salida idéntica», `parallel` frente a no `parallel` del motor
(`s08` §2 lo prueba para la referencia con 12 hilos del evaluador), WASM frente a nativo, el costo 1,5× de F9.5 y el espejo del motor nuevo.

### 8.1 Observaciones del motor v0.7.0 que M2-E2 debe tener presentes (de `s11`)

- **La causa de una muestra fallida no está en el informe JSON.** `MethodReport` no trae `MethodResult.message` (`methods/mod.rs:415-425`);
  la referencia usa `estado: primera advertencia` (en `s11` sale `not_converged: water_above_ground`, que es una nota, no la razón). El motor nuevo
  debe leer `message` directamente de `MethodResult` (de ahí `evaluate_surface_raw` en §7.1).
- **Con la piezométrica sobre el terreno (`water_above_ground`)** Spencer no converge en la mayoría de las muestras de `s11` (208 de 300 en la
  superficie fija de Spencer): `n_failed` grande, `probabilistic_failed_samples` y estadísticos sobre 92 válidas. Es el caso que F9.4 prevé.
- **Cada método tiene su superficie**: `bishop` y `spencer` de `s11` usan círculos distintos (`xc` −430 y −280). `fixed_surface` toma la de cada método
  del informe determinista.
- **V101 (X47 #19)**: la fila publicada usa `cohesion ±3.6; unitWeight ±0.9; frictionAngle ±2.481; ru ±0.02`, que **sí cabe** en la forma de F9.1 (cuatro
  variables sobre el mismo material, `ru` incluida); la desviación de 2,481° es la conversión de primer orden de COV(tan φ) = 10 % (σφ = 0,1·sin φ·cos φ rad).
  No hay una variable «sobre tan φ»: se escribe sobre `friction_angle`. **Pero su superficie es una polilínea de 41 puntos analizada con Bishop**, y el motor
  rechaza Bishop sobre una polilínea fija (`lib.rs:236-243`, E13f): la fila debe correrse con un círculo (el crítico de Bishop: 4,0531; 19,4212; 14,4523) o con
  Spencer sobre la polilínea, y su criterio de F9.9 se compara con el oráculo en esa misma superficie, no con 2,336.
- **V023 (X47 #6, Duncan 2000)**: una de sus variables es `suRateOfChange ±0.1885` (la tasa de cambio de Su con la profundidad), que en nuestro formato es
  `strength_gradient`. **F9.0 no lo admite como variable** (solo `undrained_strength`); la forma de F9.1 no alcanza para esa fila. Decisión 21.

---

## 9. Decisiones pedidas al coordinador

| # | Tema | Propuesta de M2-C1 | Dónde |
|---|---|---|---|
| 1 | Dominio de `gsi` | [0, 100] (el del motor, `strength.rs:636`); [5, 100] deja fuera un GSI = 3 válido | §1 nota 1 |
| 2 | `cohesion`/`friction_angle` con `strength_state = "residual"` | apuntan al par residual (el que usa el análisis) | §1 nota 3 |
| 3 | `unit_weight` muestreado y `unit_weight_sat` | no se toca el saturado; documentarlo | §1 nota 5 |
| 4 | `unit_weight` sobre `shansep`/`barton_bandis`/`shear_normal`; `ru` fuera de `mohr_coulomb` | `unit_weight` sí; `ru` solo `mohr_coulomb` | §1.1 |
| 5 | Aceptación de la correlación (F9.4) | LHS ±0,02 (N ≥ 1000); MC `3,5·(1 − ρ²)/√N` (con ±0,02 el MC falla a N = 1000) | §3.5 |
| 6 | «Misma muestra k con N distinto» (F9.9) | solo MC (LHS depende de N) | §3.6 |
| 7 | SE de F9.9 | delta de §4; con LHS es conservador; `√2·SE` si la referencia es otro MC | §4 |
| 8 | `seed` | limitarla a [0, 2⁵³ − 1] (JavaScript) | E-19 |
| 9 | `taylor` con `samples`, `seed`, `store_samples` o `mode: search_per_sample` | `InvalidModel` (no se ignoran en silencio) | E-17, E-18 |
| 10 | Bloque sin `reliability` ni `sensitivity` | `InvalidModel`; `sensitivity: {}` activa los valores por omisión | E-03 |
| 11 | Valor del modelo fuera de `[min, max]` en normal/lognormal | `InvalidModel` (como uniform y triangular) | E-13 |
| 12 | σ_F = 0 (FS constante) | β nulo con nota nueva `prob_constant_fos` (F9.7 dice «cociente no finito = `InvalidModel`», pero un FS constante es un resultado válido) | §3, `s09` |
| 13 | Evaluación de Taylor que no converge | `NotConverged("prob_no_valid_samples")` (código reutilizado) | §3.7 |
| 14 | `truncated`/`prob_truncated_variables` | umbral de masa recortada 10⁻⁶ | §3.10 |
| 15 | `erfc` | portar fdlibm en `prob.rs` (+ `NOTICE`); alternativas `libm` o `exp` de `std` | §2.3 |
| 16 | Wilson | `z = Φ⁻¹(0,975)`, no 1,96 | §3.9 |
| 17 | `PreparedModel` | `#[derive(Clone)]` y clon por muestra; medir contra 1,5× (F9.5) | §7.1 |
| 18 | LHS con correlación y N ≤ variables correlacionadas + 1 | `InvalidModel` E-22 | §3.4 |
| 19 | `sd` en `uniform` y `triangular` | no se admite (E-11); la sd de la distribución sale en la salida | §5 |
| 20 | Causa de fallida | `status` + razón de `MethodResult.message`; en el JSON va dentro de `warnings`, después de las notas (`status_reason`, E19b.4) | §8.1 |
| 21 | Fila V023 (`suRateOfChange`) | añadir `strength_gradient` (undrained) como parámetro de variable (dominio sin restricción de signo, `normal`), o retener la fila con su causa | §8.1 |
| 22 | Fila V101 con polilínea y Bishop | correrla sobre el círculo crítico de Bishop (o con Spencer): el motor no admite Bishop sobre polilínea fija | §8.1 |

---

## 10. Líneas propuestas para el CHANGELOG (no se editó)

- M2-C1: referencia ejecutable en Python del bloque probabilístico (`docs/m2/contrato/c1/ref_prob.py`): generador de contador sobre SplitMix64, Φ⁻¹ por AS241 (error relativo 1,0·10⁻¹⁵ contra `ndtri` en 10⁶ puntos), Φ por `erfc` de fdlibm (2 ulp), marginales truncadas exactas por la CDF, cópula gaussiana, LHS con Iman-Conover, Taylor, sensibilidad y la validación con los textos de `InvalidModel`.
- M2-C1: 11 sondas con salida guardada (generador, Φ⁻¹, correlación lograda, LHS, truncamiento, SE de β, corrida completa sobre V101, identidades de F9.9 sin el motor nuevo, estadísticos, errores, Hoek-Brown/napa/kh).
- M2-C1: propuesta de tipos (Rust, TS, JSON Schema 0.9), dominios contra la validación del motor (`gsi` [0, 100], no [5, 100]), SE de β por el método delta, y el enganche `prepare`/`run_prepared` (`lib.rs:102-136`) y `resolve_one` (`strength.rs:746-893`).
- M2-C1: hallazgo: la correlación lograda de Monte Carlo con N = 1000 no puede cumplir ±0,02 (error estándar 0,024 a 0,032); la aceptación de F9.4 se reescribe por método.

