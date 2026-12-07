# AG-W1c: límites numéricos y uso de la API

`PoreGridModel::interpolate` y `pressure` devuelven `Result<_, OgsError>`. El consumidor debe propagar
`InvalidModel` y no confundirlo con la política `outside`: una consulta cuyo predicado, interpolación o conversión
no pueda evaluarse devuelve un error con el id de la grilla. Una consulta TIN realmente exterior conserva el valor
`NaN` como centinela acompañado de `inside_hull = false`; no debe utilizarse como presión. TPS evalúa fuera de la
envolvente y corresponde al consumidor aplicar la política declarada.

La normalización de coordenadas usa una potencia de dos; se rechazan diferencias fuera del rango seguro de las
expansiones. Una consulta que al normalizarse resulta subnormal o no finita se rechaza: por ejemplo, `(1e-320, 0.25)`
en el triángulo unidad. No es un diagnóstico de punto exterior. La conversión de unidades de presión también se
comprueba antes de recortar valores negativos, para no transformar un desbordamiento negativo en cero.

## TIN: el rango convexo (E20e §1, E20f §1)

La interpolación lineal se evalúa como `min + Σ wᵢ·(vᵢ − min)` con las coordenadas baricéntricas calculadas por la
aritmética exacta de los predicados. Todos los factores son no negativos, así que el resultado nunca baja del mínimo;
en una arista cuyos dos vértices valen lo mismo (una isolínea) el peso del tercero es exactamente cero y el resultado
es ese valor bit a bit, sea el mínimo o el máximo del triángulo. Un campo constante da su valor bit a bit.

La comprobación de rango admite un desvío de hasta `64·f64::EPSILON·M = 128ε·M` (M, el mayor valor en valor
absoluto), que es el doble de la cota que se deriva del redondeo de los cuatro determinantes exactos, de las tres
divisiones y de la combinación; dentro de ese presupuesto devuelve el extremo del rango, que dista del valor exacto
menos que el presupuesto. Un desvío mayor no es un redondeo sino un error: `NaN` y `InvalidModel`. La forma anterior
dividía por la magnitud y redondeaba `(1/49)·49` a `1 − ulp`; la guarda estricta convertía ese redondeo en un rechazo
de la arista `(1,0)`…`(7,0)` de `[0,0,1] [10,0,1] [0,10,49]` y de `(8.8, 30)` en una grilla hidrostática de 40 m.
Cuando el rango desborda `f64` (de −1e308 a 1e308) se usa la forma escalada `(Σ wᵢ·vᵢ/M)·M` con el mismo
presupuesto y sin ancla.

## TPS: resolución con residuo exacto y estimación del error hacia adelante (E20e §3, E20f §2 y §3, E20h, E20k)

Un residuo pequeño no acota el error hacia adelante, y una cota con factores heurísticos no es una cota. El sistema
de la spline se resuelve así:

1. **Valores centrados y escalados.** `ṽ = (v − (mín + máx)/2) / 2^k`, con `2^k` la menor potencia de dos no menor que
   el rango. La spline es afín en los valores (una constante está en el espacio polinomial), así que esto no cambia nada
   en aritmética exacta, y quita el origen y las unidades de todo lo que se compara con la tolerancia: la cota anterior
   llevaba `8ε·|wₙ| ≈ 8ε·1000` para una carga de `1000 ± 0,0005 m`, más que `1e-9` de su rango, y rechazaba un plano
   bien condicionado (E20h §1). Los datos constantes devuelven la constante bit a bit. **`v − centro` no es una `f64`**
   (una presión de `0,1` con centro `50`): se guarda en doble-doble (`two_sum`, exacta; la escala es una potencia de
   dos, así que dividir también es exacto salvo que una parte caiga en el rango subnormal: datos finitos extremos, como
   un nodo de `1e-320` junto a valores cercanos a `1e308`, caso en el que la revisión no encontró ningún valor aceptado
   fuera de la tolerancia) y el residuo `r₀` usa ambas partes. Redondearlo antes (E20h) era una perturbación del lado
   derecho que ningún residuo ve —el residuo se toma contra el vector ya redondeado— y con sondeos casi colineales el
   dominio del polinomio (`scale[1] = dy`) la multiplicaba por `|q_y/dy|` en la extrapolación: `16,6 %` y `58,7 %` del
   rango con el signo invertido (E20k §1). El centro se calcula como `½·vmín + ½·vmáx`, que no desborda con datos
   finitos de rango finito (antes `vmín + vmáx` daba `inf` para `[1e308, 1,2e308]` y la grilla se rechazaba como
   «singular»).
2. **Núcleo dos veces, coordenadas exactas.** La matriz que factoriza la LU usa el núcleo `r²·ln r` en `f64`; el
   mismo núcleo se calcula además en doble-doble (`hi + lo`, error relativo por debajo de `1e-28`, con `ln` por
   serie de `atanh` tras una reducción a `m ∈ [1, 2)` y tres raíces) a partir de las diferencias exactas con el
   origen, y se guardan las partes bajas **para todo par fuera de la diagonal**: a `r = 1` el núcleo `f64` vale
   exactamente `0` (`ln 1 = 0`) y la parte baja no (≈`5e-17`); antes se descartaba al comprobar `hi == 0`.
   **El bloque polinómico** del sistema se ensambla con las diferencias exactas con el origen (`xy + xy_lo`), con la
   misma función que la consulta (`dd::domain_coordinate`); omitir `xy_lo` al ensamblar perturbaba el bloque del
   sistema que resuelven los pesos y la spline difería de la exacta en esa perturbación por la distancia de la
   consulta (`5,84e-8·rango` en una extrapolación a 2e5, E20k §2).
3. **Dos correcciones con residuos exactos.** `r₀ = b − M·x₀` se calcula exactamente a partir de ambas matrices
   (productos exactos, sumas compensadas, `(b − suma) − baja`) y se guarda en doble-doble; la factorización lo
   resuelve como un solo `f64` (`hi + lo`: cuando `hi` es cero, `lo` es todo el residuo). `x₁ = x₀ ⊕ d₀`,
   `r₁ = r₀ − M·d₀` del `r₀` doble-doble (no del redondeado: ahí se perdía el piso), `x₂ = x₁ ⊕ d₁` en doble-doble
   de tres términos, `r₂`, y el resto `d₂ = LU⁻¹·r₂`. La grilla se rechaza si la primera corrección es comparable a
   la solución o si la segunda no se contrae.
4. **Estimación en cada consulta** (en las unidades escaladas, tolerancia `1e-9·rango`):
   `|a(q)ᵀ·d₂|` (calculado) `+ ‖a(q)‖₁·‖d₂‖∞·g/(1 − g) + ‖a(q)‖₁·‖M⁻¹‖₁·‖E·x‖∞ + Σ|wᵢ|·δφᵢ + 2mε²·Σ|términos| +
   ½·espaciado(valor)`.
   - `g` acota `‖I − LU⁻¹M‖∞`: primero con la cota estándar de la factorización y los solves
     (`μ̂·5γₘ·‖|L|‖∞·‖|U|‖∞`, normas medidas en los factores); cuando esa cota supera `½` —más de mil puntos con
     `κ > 1e9`, por el factor `m` de `γₘ`, en grillas que el refinamiento resuelve a `1e-13`— se usa la contracción
     observada del refinamiento, `‖d₁‖∞/‖d₀‖∞`. Es la práctica habitual (`κ̂ε` medido en este sistema) y no es una
     prueba: `G` puede actuar de otro modo en otras direcciones.
   - `‖M⁻¹‖₁` es la estimación de Hager–Higham (`dlacon`, con el vector alternante siempre): nunca supera la norma
     salvo por la exactitud de la factorización, y puede quedarse corta (menos de dos veces en las matrices de
     spline medidas, más en las adversarias). `E` es el piso del núcleo doble-doble (`4e-30` absoluto, `2e-31`
     relativo, derivados de las cotas por operación de sus algoritmos con margen tres).
   - `δφᵢ` es la cota del error absoluto del núcleo `f64`, derivada del redondeo de cada operación y doblada:
     `ε·(2u(5,5|ln r| + 1) + 2|φ| + 4r(2|ln r| + 1))`, con `u = r²`. El término en `u` es el que faltaba
     (E20h §2): cerca de `r = 1` el núcleo vale cero y su error no. Se valida contra el núcleo doble-doble en las
     pruebas unitarias.
   - El espaciado es la cuantización inevitable del resultado (`value_shift + 2^k·s̃`): una precisión que `f64` no
     puede representar en el nivel de los valores no se promete. Con `1000 ± 1e-6` la grilla se rechaza al
     construir («por debajo de la resolución de f64 en el nivel de los valores… cambia de unidades»); con
     `1e-320`, igual (el caso subnormal del coordinador era exactamente eso: el valor ya era el `f64` más cercano al
     exacto y la tolerancia subdesbordaba a `0`).
   - Cuando la evaluación en `f64` no alcanza la tolerancia (pesos de `1e8` con `ε` de redondeo cada uno), los
     nodos que concentran los pesos se evalúan en doble-doble y la suma `f64` se corrige por la diferencia; solo
     esos nodos, y solo en las consultas que lo necesitan. Si aún supera la tolerancia, la suma entera en
     doble-doble; si aún, se rechaza.
   - **Procedencia de las magnitudes (E20k §3).** `‖E·x‖∞` se calcula con el núcleo de la matriz **ensamblada**
     (`floor_norm_of`, desde las coordenadas, con la simetría); antes leía el arreglo que tras `lu_factor` guarda
     `L` y `U` con las filas permutadas. En 71 grillas de los barridos la lectura anterior daba entre `1,04` y `1,10`
     veces la norma correcta (134 grillas de las baterías: `1,04` a `1,18`): **no se encontró una decisión que
     cambie por esta causa** y no se afirma que exista; la prueba de `pore_grid.rs` distingue las dos lecturas.
     En la evaluación, la suma parcial de lo que no está en `big` (constante, pendientes y nodos pequeños) se
     mantiene en doble-doble hasta el resultado en lugar de redondearse a una `f64`: con pesos grandes que `big`
     cancela, ese redondeo (`½·ulp` de la suma parcial) no estaba en ningún término de la cota. **No se reprodujo
     un valor erróneo aceptado por esta causa** en un sistema resuelto (3146 evaluaciones instrumentadas: el
     redondeo no contabilizado fue a lo sumo `1,2e-3` de la tolerancia); el mecanismo sí se demuestra con una
     spline hecha a mano (peso `1e9` en `big`, constante opuesta: error `1e-8` frente a una cota de `1e-16`), y la
     corrección no cuesta nada medible.
5. **Rechazos**, siempre distintos de `outside` y con la grilla nombrada: en la construcción («el sistema de la
   spline está mal condicionado (…)»: sistema singular, solución o residuo no finito, corrección comparable,
   refinamiento sin contracción, `κ̂ε > ½`, estimador de condición fallido —devuelve `∞`, nunca `0`—, factorización
   sin precisión suficiente, nodo con cota por encima de la tolerancia, precisión irrepresentable) y en la consulta
   («la spline no es numéricamente fiable en (x, y): la cota estimada de su error … supera 1e-9 veces el rango de
   los datos»). Nunca un valor.

**Qué es cálculo y qué es estimación.** El término principal `|a(q)ᵀ·d₂|`, el redondeo por término y la cuantización
están calculados. Los otros dos multiplican cantidades en el piso de la computación (el resto es a lo sumo `κ̂ε²·‖x‖`,
la perturbación `E` es `1e-30`) por las dos estimaciones `g` y `‖M⁻¹‖₁`: la estimación es estimación porque Hager–Higham
puede subestimar la norma y porque la cota de `g` la usa. La decisión es insensible a esa exactitud siempre que esos
términos estén lejos de la tolerancia, como ocurrió en todas las grillas ordinarias de las baterías y muestreos
ejecutados (no es una afirmación universal); cerca de la frontera de rechazo la estimación puede equivocarse por el
factor de subestimación. Los nodos son donde la respuesta se sabe: la estimación se comprueba ahí al construir. **No es
una prueba para toda matriz.** La evidencia de que vale donde se usa es la comparación con la spline exacta a 100
dígitos (`verification/tools/generate_ag_w1c_e20f_oracle.py`, `Decimal.from_float` de los mismos bits, 100 y 150 dígitos
coincidentes) de cada grilla de las pruebas:

| Caso | `7e8f9b2d` | `e56ba416` (E20f) | Ahora | Oráculo 100 dígitos |
|---|---|---|---|---|
| Sondeos casi colineales (`dy = 1e-15`), `(50, 10)`, extrapolación | −0,9930265187815266 (recortado a 0 por `pressure`) | 34,53411026922349 | 34,53411026922348 | 34,534110269223486 |
| `dy = 1e-12`, `(50, 50)` | 34,051080240374681 | 34,228715924314749 | 34,22871592431470 | 34,228715924314706 |
| Plano `1000 ± 0,0005` (E20h §1), `(5, 5)` | — | **rechazado en el nodo** (cota 1,78e-12 > 1e-12) | 1000,0005 (cota 2,9e-11, casi toda cuantización) | 1000,0005 |
| Interior E20h §2 (`r = 1`), `(0,728…, −0,685…)` | — | −8,673489830167522 (**error 1,45e-9**) | −8,673489828727881 (error 7,9e-12) | −8,67348982872 |
| Exterior E20h §2 (`r = 1`), `(0,353…, 0,936…)` | — | −4,516246603536229 (**error 8,86e-9**) | −4,516246594676669 (error 4,5e-13) | −4,516246594677117 |
| E20k §1: sondeos `dy = 1e-14`, extrapolación `(50, −80)` | — | `−6,570817932442317` (presión recortada a 0; **error 16,6 %·rango, signo invertido**) | `10,031971113494372` (error 7e-17·rango) | `10,031971113494364` |
| E20k §1: sondeos `dy = 1e-15`, extrapolación `(50, −110)` | — | `53,748262765028414` (**58,7 %·rango**; la presión exacta es 0) | `−4,956039718945206` (3,8e-16·rango; presión 0) | `−4,956039718945244` |
| E20k §2: nodo lejano `dy = 7e-7`, `(−2e5, 2e5)` | — | `512,1244166597021` (**5,84e-8·rango**) | `512,124390940452` (error 0) | `512,12439094045201` |
| Valores `1e-320` (E20h §3), `(2.5, 7.5)` | — | aceptado con `1e-9·rango = 0` (error real 8,6e-6·rango) | **rechazado en build** (resolución de f64) | 2,91699808673e-320 |
| Sondeo `dy = 1e-21`, `(50, 200)` | — | 36,65955853557 (**error 1,58e-9·rango**) | rechazado en la consulta (cota 1,2e-2) | 36,65955845669 |
| Par cercano `d = 3e-6`, valores +1e6, `(2.5, 2.5)` | 995931,1721 (error 0,2 % del rango) | rechazado en build | rechazado en build (factorización sin precisión suficiente) | 996998,036028 |
| Par cercano `d = 1e-7`, valores ~1e-6 | −0,0098533786 (error 34 % del rango) | rechazado en build | rechazado en build (κ̂ ≈ 8e15) | −0,0073807655227 |
| Par cercano `d = 1e-4`, `(2.5, 2.5)` | −135,1718298 (error 34 % del rango) | rechazado en build (cota 2,1e-9·rango) | −100,627333338133 (error 1e-13; evaluación en dd) | −100,62733333813 |
| Par cercano `d = 1e-5` | — | rechazado en build | rechazado en build (cota 5,5e-8 en el nodo) | −967,41942987 |
| Par cercano `d = 1e-3`, `(100, 100)` extrapolado | 112,2571486 | rechazado en la consulta (cota 2,5e-8·rango) | 112,257148690904 (error 1e-13) | 112,25714869090415 |
| Clúster de cuatro `r = 1e-4`, `(20, 20)` | — | rechazado en build | −164,466566861038 (error 1e-13) | −164,46656686103833 |

Las variantes con valores ×1e6, +1e6, ×1e-7 o ×1e300 dan el mismo veredicto y el mismo oráculo escalado que sin
transformar (E20h §1): la matriz no depende de los valores y la estimación es relativa al rango. Las grillas
ordinarias de los barridos (regulares, aleatorias, UTM, de 3 a 2000 puntos) tienen estimación por debajo de `1e-13`
del rango.

**Verificación de E20k (evidencia, no demostración).** Los mismos bits `f64` contra el oráculo Decimal de 100 y 150
dígitos: `crates/ogs-core/tests/data/ag_w1c_e20k_oracle.json` (sondeos con `dy` de `1e-3` a `1e-15`, con
desplazamientos de valores `+1000` y `−35` y escalas `×1e-3`, nodo lejano con otros orígenes, UTM, permutaciones,
mm y km, presiones recortadas, constantes y casi constantes, valores de `1e308`) y las baterías pseudoaleatorias de
`verification/tools/check_ag_w1c_e20k_battery.py` (grillas ordinarias, sondeos alineados con el eje y en direcciones
arbitrarias, pares y racimos cercanos, nodo lejano; interior y exterior). Frente a `5b50dae0` el mismo barrido
(semilla 7, 330 grillas) tenía 27 valores aceptados fuera de `1e-9·rango` (hasta `0,2·rango`); ahora ninguno (peor
error aceptado `7,7e-10·rango`). Los ejecutables del revisor, reconstruidos contra esta rama, tienen 0 violaciones
en 740 valores aceptados (en `5b50dae0`: 13, 8 y 8 en `r4`, `r5` y `r7`).
**La cota sigue siendo una estimación**: Hager–Higham y la contracción observada no son una cota rigurosa de la
norma ni de `g`, y estos barridos no prueban que ninguna otra familia de datos la viole. Lo que sí se obtiene es que
dos fuentes de error que la estimación no veía (el redondeo del lado derecho y del bloque polinómico) ahora están en
el residuo exacto, y que el resto lo cubre la estimación y se rechaza si no alcanza.

**Límites que se conservan.** (i) Con un rango pequeño sobre un nivel alto (un rango de `1e-6` sobre el nivel `100`; con `1e-5` se
acepta) la grilla se rechaza al construir cuando `½·espaciado(f64)` del nivel supera `1e-9·rango` («por debajo de la resolución de f64… cambia de
unidades o usa tin»): es la cuantización inevitable y no un error. (ii) Un rango igual a `f64::MAX` (`0 … f64::MAX`) se
rechaza en el primer nodo («fuera del dominio numérico seguro»): la escala máxima `2^1023` queda por debajo del rango y
el valor o su cota resulta no finito. (iii) El nodo lejano con `dy = 1e-7` (valores `~512`, coordenadas `~1000`) se
rechaza al construir por mal condicionado (`κ₁ ≈ 2e17`), sin devolver valor. (iv) Tres puntos casi colineales a ruido de `f64`
pueden ser numéricamente singulares: se rechazan al construir con «el sistema de la spline es singular», que aquí sí
describe la causa. (v) Una extrapolación remota (`q` a miles de veces el tamaño de la grilla) se evalúa con la
misma cota por consulta: la acepta solo si cabe en `1e-9·rango`, y la spline exacta allí puede ser enorme y no
tener sentido físico (ver Hipersensibilidad).

**Hipersensibilidad.** La estimación dice que el número es la spline exacta (la de SciPy en aritmética exacta), no
que tenga sentido físico. Con puntos casi colineales la spline exacta puede ser enorme fuera de la recta (cinco
sondeos sobre una recta y uno a 1e-6 m: `1,0000035e7 kPa` en `(50, 10)` para datos de 10 a 60 kPa); el módulo la
devuelve con su estimación. Es el TPS del contrato; para esos datos conviene `tin`.

## Coste y límites conocidos

Medido en `release`, un hilo (una máquina concreta; no es una cota ni extrapola a WASM): TPS construye en 2 ms
(n = 100), 17 ms (300), 0,22 s (1000) y 1,1 s (2000), y consulta en 2,0 / 5,8 / 19 / 46 µs (37 µs antes de E20h: la
grilla aleatoria de 2000 puntos, `κ ≈ 2e9`, concentra pesos en unos pocos nodos y los evalúa en doble-doble; con
`κ ≈ 1e10` serían casi todos, ~250 µs, y con pesos de `1e8` en todos, ~450 µs). E20k no cambia el coste: medido de nuevo contra `5b50dae0` en la misma máquina (grilla de n puntos aleatorios, mejor de tres, alternando ejecuciones), build 1,8 / 16 / 220 / 1150 ms y consulta 2,1 / 5,9 / 21 / 42 µs para n = 100 / 300 / 1000 / 2000 en ambos, con la misma suma de comprobación de las consultas. El TIN no ha cambiado (build 29 ms,
consulta 16 µs a n = 2000, recorrido de triángulos `O(T)` e inserción `O(n²)`).

Sobre-rechazo conocido (E20e-N3, baja): en `tin`, una consulta a menos de `MIN_ORIENT = 2^-480` de una arista, como
`(1e-150, 0.5)` o `(1e-145, 0.5)` en el triángulo unidad, no puede calcular el valor exacto del determinante y se
rechaza, mientras que `tps` la acepta (2,0 exacto en ambos); a `1e-140` de la arista ambos responden. Son coordenadas
sin sentido físico; no se ha relajado el dominio seguro de las expansiones para admitirlas. TIN es además bit a bit
exacto en campos lineales; TPS reproduce los polinomios de grado 1 con un error de unos ulp (2,69999999999999973 en
`(0.3, 0.7)` del triángulo unidad, dentro de su cota).

La rama solo implementa la preparación de grillas: el consumidor de presión de la ola paralela aún debe integrar la
nueva firma fallible y propagar el error hasta el resultado de análisis, sin reemplazarlo por `outside`, cero o un
resultado convergido. La ruta de modelos sin grilla se compara por identidad contra el candidato previo.
