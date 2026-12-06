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

## TPS: resolución certificada y cota de error hacia adelante (E20e §3, E20f §2 y §3)

Un residuo pequeño no acota el error hacia adelante. El sistema de la spline se resuelve así:

1. **Núcleo dos veces.** La matriz que factoriza la LU usa el núcleo `r²·ln r` en `f64`; el mismo núcleo se calcula
   además en doble-doble (`hi + lo`, error relativo por debajo de `1e-28`, con `ln` por serie de `atanh` tras una
   reducción a `m ∈ [1, 2)` y tres raíces) y se guardan las partes bajas. El residuo `b − A·x` se calcula exactamente
   a partir de ambas (productos exactos, sumas compensadas, y `(b − suma) − baja` sin redondear `A·x` antes), así que
   contiene todo el error de la factorización: su error hacia atrás **y el redondeo del núcleo**.
2. **Un paso de refinamiento.** `d₀ = LU⁻¹(b − A·x̂)`; los pesos se guardan como `x̂ + d₀` en doble-doble. Un segundo
   residuo exacto de los pesos corregidos da `d₁`, que mide el error que queda (el de resolver `d₀`).
3. **Cota en cada consulta.** `|a(q)ᵀ(x̂ + d₀ − x*)| ≤ |a(q)ᵀd₁| + 4·κ̂ε·‖a(q)‖₁·‖d₁‖∞` (κ̂, estimación de Hager–Higham
   del número de condición en norma 1) más el redondeo de la evaluación `8ε·Σ|términos|`. Si la cota supera
   `TPS_TOLERANCE = 1e-9` veces el rango de los datos (`máx v − mín v`; la magnitud si es constante), la spline se
   **rechaza**: en los nodos al construir el modelo (`el sistema de la spline está mal condicionado: …`) y en la
   consulta en caso contrario (`la spline no es numéricamente fiable en (x, y): la cota de su error … supera 1e-9
   veces el rango de los datos`). Nunca un valor.

También se rechaza la grilla en la construcción cuando la corrección es comparable a la solución (‖d₀‖ > ½‖x̂‖),
cuando la segunda corrección no se contrae (‖d₁‖ > ½‖d₀‖ por encima del piso de redondeo) o cuando `κ̂ε > ½`.

**Qué cubre la cota y qué no.** Hager–Higham puede subestimar κ (en la práctica por un factor de hasta tres), de modo
que la cota es una estimación con factor de seguridad cuatro, no una prueba para toda matriz. La evidencia de que
vale donde se usa son los barridos de `crates/ogs-core/tests/ag_w1c_e20f.rs`, `ag_w1c_pore_grid.rs` y
`verification/tools/generate_ag_w1c_e20f_oracle.py` (oráculo `Decimal.from_float` de los mismos bits, 100 y 150
dígitos coincidentes):

| Caso | Antes (commit `7e8f9b2d`) | Ahora | Oráculo 100 dígitos |
|---|---|---|---|
| Sondeos casi colineales (`dy = 1e-15`), `(50, 10)`, extrapolación | −0,9930265187815266 (recortado a 0 por `pressure`) | 34,534110269223490 | 34,534110269223486 |
| `dy = 1e-14`, `(50, 10)` | 30,981396590422989 | 34,534110269223483 | 34,534110269223486 |
| `dy = 1e-12`, `(50, 50)` | 34,051080240374681 | 34,228715924314706 | 34,228715924314706 |
| Par cercano `d = 3e-6`, valores +1e6, `(2.5, 2.5)` | 995931,1721 (error 0,2 % del rango) | rechazado en build (cota 1,77 = 0,06·rango en el nodo) | 996998,036028 |
| Par cercano `d = 3e-6`, valores ×1e-4 | −0,4068827908 (error 35 % del rango) | rechazado en build | −0,30019639730941 |
| Par cercano `d = 1e-7`, valores ~1e-6 | −0,0098533786 (error 34 % del rango) | rechazado en build (κ̂ ≈ 8e15) | −0,0073807655227 |
| Par cercano `d = 1e-4`, `(2.5, 2.5)` | −135,1718298 (error 34 % del rango) | rechazado en build (cota 2,1e-9·rango en el nodo) | −100,62733333813 |
| Par cercano `d = 1e-3` (1 mm en 10 m), `(2.5, 2.5)` | 2,878536715 (3e-10 rel.) | 2,8785367135450 | 2,8785367135364 |
| Par cercano `d = 1e-3`, `(100, 100)` extrapolado | 112,2571486 | rechazado en la consulta (cota 2,5e-8·rango) | 112,257148691 |

Las variantes con valores desplazados o escalados dan el mismo veredicto que sin transformar: la matriz no depende de
los valores, y la cota es relativa al rango. Las grillas ordinarias de los barridos (regulares, aleatorias, UTM, de 3 a
2000 puntos) tienen cota por debajo de `1e-13` del rango.

**Hipersensibilidad.** La cota certifica la exactitud numérica frente a la spline exacta (la de SciPy en aritmética
exacta), no el sentido físico. Con puntos casi colineales la spline exacta puede ser enorme fuera de la recta (cinco
sondeos sobre una recta y uno a 1e-6 m: `1,0000035e7 kPa` en `(50, 10)` para datos de 10 a 60 kPa); el módulo la
devuelve con su cota. Es el TPS del contrato; para esos datos conviene `tin`.

## Coste y límites conocidos

Medido en `release`, un hilo (una máquina concreta; no es una cota ni extrapola a WASM): TPS construye en 2 ms
(n = 100), 14 ms (300), 0,19 s (1000) y 1,1 s (2000), y consulta en 1,9 / 5,7 / 18 / 37 µs. El núcleo doble-doble
y las sumas compensadas cuestan unas cuatro veces la consulta anterior; la factorización sigue siendo una LU densa
resuelta una vez por modelo. El TIN se construye incrementalmente y localiza consultas por recorrido de triángulos
(`O(T)` por consulta, `O(n²)` la inserción); no se ha tocado.

Sobre-rechazo conocido (E20e-N3, baja): en `tin`, una consulta a menos de `MIN_ORIENT = 2^-480` de una arista, como
`(1e-150, 0.5)` o `(1e-145, 0.5)` en el triángulo unidad, no puede calcular el valor exacto del determinante y se
rechaza, mientras que `tps` la acepta (2,0 exacto en ambos); a `1e-140` de la arista ambos responden. Son coordenadas
sin sentido físico; no se ha relajado el dominio seguro de las expansiones para admitirlas. TIN es además bit a bit
exacto en campos lineales; TPS reproduce los polinomios de grado 1 con un error de unos ulp (2,69999999999999973 en
`(0.3, 0.7)` del triángulo unidad, dentro de su cota).

La rama solo implementa la preparación de grillas: el consumidor de presión de la ola paralela aún debe integrar la
nueva firma fallible y propagar el error hasta el resultado de análisis, sin reemplazarlo por `outside`, cero o un
resultado convergido. La ruta de modelos sin grilla se compara por identidad contra el candidato previo.
