# Formato `.ogs.json` (v0.1 a v0.9)

Los modelos de OpenGeoSlide se guardan como `.ogs.json`. La web los abre y los guarda, la CLI y el paquete de Python
los leen. El motor acepta ocho versiones:

| Versión | Agrega | Esquema |
|---|---|---|
| `"0.1"` | Mohr-Coulomb, círculo (fijo o búsqueda), Bishop y Spencer | [`schema/ogs-0.1.schema.json`](../schema/ogs-0.1.schema.json) |
| `"0.2"` | `loads` y `analysis.seismic` | [`schema/ogs-0.2.schema.json`](../schema/ogs-0.2.schema.json) |
| `"0.3"` | material **no drenado**, superficie **polilínea**, métodos **Morgenstern-Price** y **Janbu**, `analysis.interslice` | [`schema/ogs-0.3.schema.json`](../schema/ogs-0.3.schema.json) |
| `"0.4"` | **refuerzos** (`reinforcements`): anclajes, clavos, geosintéticos, pilotes y tablestacas, activos y pasivos | [`schema/ogs-0.4.schema.json`](../schema/ogs-0.4.schema.json) |
| `"0.5"` | **grieta de tracción** (`analysis.tension_crack`) y **presión de suelo de Ito-Matsui** en pilotes (`lateral_pressure`, `capacity`) | [`schema/ogs-0.5.schema.json`](../schema/ogs-0.5.schema.json) |
| `"0.6"` | materiales **Hoek-Brown** y **SHANSEP**, y **búsqueda no circular** (`analysis.search.non_circular`) | [`schema/ogs-0.6.schema.json`](../schema/ogs-0.6.schema.json) |
| `"0.7"` | **búsqueda global no circular** (`analysis.search.non_circular.global`) | [`schema/ogs-0.7.schema.json`](../schema/ogs-0.7.schema.json) |
| `"0.8"` | materiales **Barton-Bandis** (`barton_bandis`) y **curva τ–σ′n** (`shear_normal`), **moduladora de anisotropía** (`anisotropy`), **familias de juntas** (`joints`) y **resistencia residual** (`residual` y `analysis.strength_state`) | [`schema/ogs-0.8.schema.json`](../schema/ogs-0.8.schema.json) |

[`schema/ogs-0.8.schema.json`](../schema/ogs-0.8.schema.json) acepta las ocho versiones. El ejemplo mínimo es
[`examples/acads1a.ogs.json`](../examples/acads1a.ogs.json).

> **La v0.5 se publicó con la 0.4.0** (véase el [registro de cambios](../CHANGELOG.md#040---2026-11-27)). La 0.3.0,
> la versión anterior, llega hasta el formato v0.4 y no incluye la grieta de tracción ni el agua embalsada.
>
> **La v0.6 se publicó con la 0.5.0** (véase el [registro de cambios](../CHANGELOG.md#050---2026-11-27)). La 0.4.0 no lee
> los materiales `hoek_brown` y `shansep` ni `analysis.search.non_circular`.
>
> **La v0.7 se publicó con la 0.6.0** (véase el [registro de cambios](../CHANGELOG.md#060---2026-11-28)). La 0.5.1 llega
> hasta el formato v0.6 y no lee `analysis.search.non_circular.global`
> ([v0.7: búsqueda global no circular](#v07-búsqueda-global-no-circular)).
>
> **La v0.8 se publicó con la 0.7.0** (véase el [registro de cambios](../CHANGELOG.md#070---2026-11-29)). La 0.6.0 llega
> hasta el formato v0.7 y no lee los campos de la v0.8 ([v0.8: resistencia de roca y discontinuidades](#v08-resistencia-de-roca-y-discontinuidades)).

- **Un modelo sin campos nuevos da el mismo resultado en las ocho versiones**, bit a bit: `fos`, `status`,
  `iterations`, `lambda`, `warnings` y superficie. Un modelo con `reinforcements` ausente o vacío es idéntico byte a byte
  a la salida de la v0.2.0, con **una sola excepción documentada**: un círculo cuyo arco termina con la tangente vertical
  sobre el terreno, que la v0.2.0 rechazaba por redondeo (V065), ahora se analiza ([Limitaciones](limitaciones.md#excepción-a-la-identidad-con-la-v020-círculos-con-la-tangente-vertical-v065)).
- **Un modelo sin `tension_crack` y con la piezométrica bajo el terreno da la misma salida, byte a byte, que la v0.3.0**
  (salvo el número de versión del motor, y con la excepción de γw en imperial que sigue). **Excepción documentada:** un modelo cuya piezométrica pasa **sobre el
  terreno** cambia de resultado en las seis versiones, porque ahora incluye el agua embalsada
  ([Agua embalsada](#agua-embalsada-todas-las-versiones) y
  [Limitaciones](limitaciones.md#excepción-a-la-identidad-con-la-v030-agua-sobre-el-terreno)). **Segunda excepción
  (E15j-8):** en V019 con búsqueda solo cambian los contadores `search.evaluated` y `search.valid`
  ([Limitaciones](limitaciones.md#segunda-excepción-a-la-identidad-con-la-v030-contacto-de-aire-capilar-v019-e15j-8)).
  **Tercera excepción (E15l-6, E15m-6):** un archivo `imperial` con agua (piezométrica, aunque quede bajo el terreno,
  agua embalsada o agua en la grieta) y sin `water.unit_weight` toma γw ≈ 62,45 pcf en lugar de 9,81 y cambia de FS; el
  motor emite entonces el aviso informativo `water_unit_weight_default`; medido con ACADS 1(a) en pies y una piezométrica
  bajo el terreno, Bishop da 0,6339 en lugar de 0,9300 de la v0.3.0 (γw = 9,81 «pcf»). En SI no cambia nada
  ([Limitaciones](limitaciones.md#tercera-excepción-a-la-identidad-con-la-v030-γw-por-defecto-en-imperial-e15l-6-e15m-6)).
- **Un modelo sin campos v0.6 da la misma salida, byte a byte, que la 0.4.0**, con la versión del motor normalizada: 0
  diferencias en 180 modelos de `verification/` (`identity_vs_baseline.py --normalize-version --include-reinforced` contra el
  binario de la 0.4.0); los 17 modelos con campos v0.6 se saltan, porque el binario base no lee esa versión
  ([Verificación](verificacion.md#hoek-brown-shansep-y-búsqueda-no-circular-v06)).
- **Un modelo sin `global` da la misma salida, byte a byte, que la 0.5.1**, con la versión del motor normalizada: 0
  diferencias en 196 modelos de `verification/` (`identity_vs_baseline.py --normalize-version --include-reinforced --include-v05 --include-v06 --with-v06`, con los 17
  modelos que traen campos v0.6) ([Verificación](verificacion.md#búsqueda-global-no-circular-v07)).
- **Un modelo sin campos v0.8 da la misma salida, byte a byte, que la 0.6.0**, con la versión del motor normalizada: 0
  diferencias en 228 modelos de `verification/`; los 4 modelos con campos v0.8 se saltan, porque el binario base no lee
  esa versión. Vale también con `"version": "0.8"` declarada ([Verificación](verificacion.md)).
- **Cada campo o variante de la versión 0.3 exige `"0.3"`, `reinforcements` exige `"0.4"`, `analysis.tension_crack` y
  el `lateral_pressure` y el `capacity` de un pilote exigen `"0.5"`, y los materiales `hoek_brown` y `shansep` y
  `analysis.search.non_circular` exigen `"0.6"`, y `analysis.search.non_circular.global` exige `"0.7"`, y `"0.8"` exige los materiales `barton_bandis` y `shear_normal`, los campos `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints` y `residual` de un material, y `analysis.strength_state`** (véase [la compuerta de versión](#compuerta-de-versión)).
- **Los ángulos van en grados.** Las unidades no se convierten: deben ser coherentes entre sí.
- Todos los objetos rechazan campos desconocidos. Un `null` cuenta como campo ausente.

Los ejemplos de esta página se validan con el esquema y con `ogs analyze`
([cómo reproducirlo](#cómo-se-validan-los-ejemplos)).

## Estructura de un modelo v0.7

```
format, version, meta?, units?, materials[], regions[], water?, loads?, reinforcements?, slope?, analysis
```

`analysis` agrega, respecto de v0.2, el campo `interslice` y el tipo `polyline` en `surface`:

```
analysis: { methods[], slices?, tolerance?, max_iterations?, min_m_alpha?, seismic?, interslice?, tension_crack?, surface? | search? }
```

`tension_crack` es nuevo en la v0.5, y también los campos `lateral_pressure` y `capacity` de un `pile` de
`reinforcements` ([Pilotes con presión de suelo de Ito-Matsui](#pilotes-con-presión-de-suelo-de-ito-matsui-v05)). El agua
embalsada no tiene campo: sale de `water.piezometric_line` y del terreno.

La v0.6 agrega, en `materials[]`, los modelos `hoek_brown` (con `ucs`, `gsi`, `mi` y `disturbance`) y `shansep` (con el
objeto `shansep`), y `search.non_circular` dentro de `analysis.search`
([Hoek-Brown, SHANSEP y búsqueda no circular](#hoek-brown-shansep-y-búsqueda-no-circular-v06)).

La v0.7 agrega `search.non_circular.global` ([v0.7: búsqueda global no circular](#v07-búsqueda-global-no-circular)). La
estructura del documento no cambia.

## Material no drenado (`model: "undrained"`)

Un material tiene `model: "mohr_coulomb"` (el de siempre) o `"undrained"` (φ = 0, con resistencia no drenada Su).
Cada modelo exige unos campos y prohíbe otros:

| `model` | Obligatorios | Prohibidos |
|---|---|---|
| `mohr_coulomb` | `cohesion`, `friction_angle` | `undrained_strength`, `strength_datum`, `strength_gradient`, `strength_limit` |
| `undrained` | `undrained_strength` | `cohesion`, `friction_angle` |

Los cuatro campos del modelo no drenado:

| Campo | Significado | Rango |
|---|---|---|
| `undrained_strength` | Su en la cota `strength_datum` (o Su constante si no hay gradiente) | finito, ≥ 0 |
| `strength_datum` | **cota** `y` donde vale `undrained_strength` (es una cota, no una profundidad) | finito |
| `strength_gradient` | variación de Su por unidad de longitud al bajar (kPa/m, o psf/ft) | finito, de cualquier signo |
| `strength_limit` | tope de Su | finito, ≥ 0 |

Reglas de combinación:

- `strength_datum` y `strength_gradient` van **juntos o no van**.
- `strength_limit` solo se admite si hay `strength_gradient`.
- `unit_weight_sat` y `ru` se admiten igual que en Mohr-Coulomb. `ru` no cambia la resistencia, porque φ = 0.

**Resistencia en la base de cada dovela**, con `y` la ordenada del **punto medio de la base**:

```
Su(y) = max(0, undrained_strength + (strength_datum − y) · strength_gradient)
con strength_limit:  gradiente ≥ 0 → Su = min(Su, strength_limit);   gradiente < 0 → Su = max(Su, strength_limit)
c = Su(y),  tan φ = 0
```

Sin `strength_datum`, Su es constante (`c = undrained_strength`). Un material no drenado sin gradiente da el mismo
resultado, bit a bit, que Mohr-Coulomb con `cohesion = Su` y `friction_angle = 0`. Equivale al modelo `undrained` y a
`s-f-datum` de cSlope (`suRefDepth` = `strength_datum`, `suRateOfChange` = `strength_gradient`, `suMax` =
`strength_limit`).

El ejemplo siguiente es un terraplén friccional sobre una arcilla blanda con Su = 20 kPa en la superficie (cota 0),
que crece 1,5 kPa por metro de profundidad hasta un tope de 28 kPa (a 5,3 m de profundidad). Pide los cinco métodos,
con la búsqueda circular. `ogs analyze` da Bishop 1,3172, Spencer 1,3069, M-P 1,3121, Janbu simplificado 1,1809 y
Janbu corregido 1,2863:

<!-- ogs-ejemplo nombre=terraplen-su-lineal estado=converged fos=bishop:1.3172,spencer:1.3069,morgenstern_price:1.3121,janbu_simplified:1.1809,janbu_corrected:1.2863 -->
```json
{
  "format": "opengeoslide",
  "version": "0.3",
  "meta": { "id": "ejemplo-terraplen-arcilla", "title": "Terraplén sobre arcilla blanda con Su lineal" },
  "units": "SI",
  "materials": [
    { "id": "relleno", "name": "Relleno compactado", "model": "mohr_coulomb", "unit_weight": 19.0, "cohesion": 8.0, "friction_angle": 34.0 },
    {
      "id": "arcilla", "name": "Arcilla blanda", "model": "undrained", "unit_weight": 16.5,
      "undrained_strength": 20.0, "strength_datum": 0.0, "strength_gradient": 1.5, "strength_limit": 28.0
    }
  ],
  "regions": [
    { "material": "relleno", "polygon": [[10, 0], [22, 6], [32, 6], [44, 0]] },
    { "material": "arcilla", "polygon": [[0, -12], [0, 0], [60, 0], [60, -12]] }
  ],
  "slope": { "direction": "left_to_right" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "interslice": { "function": "half_sine" },
    "search": { "type": "circular_entry_exit", "entry": [22, 32], "exit": [44, 58] }
  }
}
```

Errores de material (el motor responde `InvalidModel`, código de salida 2):

| Caso | Mensaje del motor | ¿Lo rechaza el esquema? |
|---|---|---|
| `undrained` con `cohesion` | `el material 'arcilla' con model "undrained" no admite el campo 'cohesion'` | sí |
| `strength_datum` sin `strength_gradient` | `strength_datum y strength_gradient van juntos o no van` | sí |
| `mohr_coulomb` con `undrained_strength` | `el material 'relleno' con model "mohr_coulomb" no admite el campo 'undrained_strength'` | sí |

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.1 esperado=error:no~admite~el~campo~'cohesion' esquema=rechaza -->
```json
{ "id": "arcilla", "name": "Arcilla blanda", "model": "undrained", "unit_weight": 16.5, "undrained_strength": 15.0, "cohesion": 5.0 }
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.1 esperado=error:strength_datum~y~strength_gradient~van~juntos~o~no~van esquema=rechaza -->
```json
{ "id": "arcilla", "name": "Arcilla blanda", "model": "undrained", "unit_weight": 16.5, "undrained_strength": 15.0, "strength_gradient": 1.5 }
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0 esperado=error:no~admite~el~campo~'undrained_strength' esquema=rechaza -->
```json
{ "id": "relleno", "name": "Relleno compactado", "model": "mohr_coulomb", "unit_weight": 19.0, "cohesion": 8.0, "friction_angle": 34.0, "undrained_strength": 20.0 }
```

(Los tres bloques anteriores sustituyen al material indicado del ejemplo y se prueban con el mismo script.)

## Superficie: círculo, polilínea y búsqueda

`analysis.surface` es una superficie **fija**; `analysis.search` es la búsqueda circular de entrada y salida. Si hay
`search`, la superficie fija se ignora.

```json
{ "type": "circle",   "xc": 40.0, "yc": 55.0, "r": 28.0 }
{ "type": "polyline", "points": [[30, 25.0], [40, 26.9], [51.3, 35.0]] }
```

**La búsqueda es circular.** La polilínea es una superficie fija que usted dibuja o importa. Desde la v0.6, una búsqueda
circular puede **refinarse a una polilínea** con `analysis.search.non_circular`
([Búsqueda no circular](#búsqueda-no-circular-analysissearchnon_circular)).

**Una búsqueda sin ninguna candidata evaluada** termina en `NoValidSurface` con `(0 evaluadas, 0 válidas)` y la causa:

- los rangos `entry`/`exit` no tienen ningún par en el sentido del talud (por ejemplo, están invertidos):
  `los rangos entry/exit no generan ninguna candidata para el sentido {left_to_right|right_to_left}; revise entry y exit (por
  ejemplo, invertidos)`, con ` y min_width ({valor})` solo si el `min_width` del documento también descarta los pares de los
  rangos (es mayor que 0 y mayor que el par más ancho con terreno en los dos puntos);
- los rangos sí tienen pares y `search.min_width` es mayor que todos: `ninguna candidata alcanza min_width ({valor}); reduzca
  min_width`;
- sin `search.min_width` en el documento la búsqueda usa el **1 % del ancho del modelo**; si todos los pares son más angostos,
  `ninguna candidata alcanza el ancho mínimo por omisión ({valor} = 1 % del ancho del modelo); fije search.min_width menor`.

### Polilínea fija

- Al menos 2 puntos, todos finitos, con la **x estrictamente creciente** y una separación de al menos
  `1e-9 · ancho del modelo`. Si no se cumple, el error es `InvalidModel`.
- **`analysis.methods` es obligatorio** con una polilínea fija (E13l-8). Sin él, el valor por defecto es `["bishop"]`,
  que una polilínea rechaza (`InvalidModel: el método 'bishop' solo admite superficies circulares; use spencer,
  morgenstern_price o janbu`), y el esquema `ogs-0.3.schema.json` lo exige por eso: acepta y rechaza lo mismo que el
  motor. La regla no aplica si hay `analysis.search`, que ignora la superficie fija. Un `methods: null` se rechaza (el
  campo es una lista).
- **Ajuste al terreno.** Cada extremo se **prolonga** en la dirección de su tramo hasta su **primer cruce** con el
  terreno. Si el punto extremo ya está sobre el terreno, el tramo se **recorta** en el cruce. El informe trae la
  polilínea ya ajustada.
- **Admisibilidad.** Los vértices interiores deben quedar estrictamente bajo el terreno y dentro del modelo, y ningún
  tramo puede pasar sobre el terreno (puede rozar un vértice del terreno). No se exige concavidad.
- **Estados `invalid`** de la superficie, con el código en `warnings`:

| Código | Cuándo |
|---|---|
| `polyline_no_ground_crossing` | la prolongación sale del rango x del modelo sin cortar el terreno |
| `polyline_outside_ground` | un vértice interior sobre el terreno o en él, un tramo sobre un valle, o una polilínea que sale por una cara y vuelve a entrar (también si el terreno tiene una **cara vertical**) |
| `m_alpha` | una base de la polilínea es tan empinada que `m_α < min_m_alpha` (véase [limitaciones](limitaciones.md#guarda-m_α-en-tramos-empinados-de-una-polilínea)) |

- Los vértices de la polilínea ajustada son **nodos obligatorios** del corte en dovelas, y tienen prioridad sobre las
  fronteras de las cargas y sobre la fusión por tolerancia (E13l-6), así que la base de cada dovela es recta.
- La prolongación y el recorte de los extremos usan la **distancia 2D** (E13l-6): un tramo extremo casi vertical no se
  corta por tener una distancia horizontal menor que la tolerancia.
- **Material de la base.** Cada dovela toma el material de su base. Si el punto medio de la base está sobre un contacto
  entre dos materiales (a menos de `1e-9 · escala` del modelo), se toma el **más débil**, por
  `c + máx(0, σ′)·tan φ` (o Su en no drenado) con `σ′ = máx(0, σv·cos²α − u)` (E13l-5), donde `σv` incluye suelo,
  embalse y cargas verticales, sin sismo (E16aa). La comparación es estática y anterior a los refuerzos;
  si hay `kv` o anclajes activos, véase la limitación y desplace la polilínea 1 mm hacia el lado débil (E16ac). Corrige deliberadamente la v0.4.0: en un contacto lineal bajo embalse,
  Spencer pasa de 1,0591 a 0,7356; en la versión integrada previa, con UDL y SHANSEP, de 1,4222 a 1,0615. Con un material `hoek_brown` o
  `shansep` en el contacto se compara su **resistencia real** con los mismos σ y u (E16v): en Hoek-Brown, `τ(σ′n)` de la
  envolvente completa; en SHANSEP, Su con el σ′v de la columna. Antes ganaba siempre el material nuevo, aunque fuera el más
  resistente (18,04 frente a 1,234 en un modelo de prueba). Con empate se conserva el material de arriba. Es el caso de una
  polilínea trazada sobre el techo de un estrato débil
  ([medidas](limitaciones.md#contacto-entre-materiales-con-hoek-brown-o-shansep-e16v)).
- Con `slope.direction = "auto"`, el sentido se lee de los extremos de la polilínea ajustada.

El ejemplo siguiente usa la geometría de ACADS 1(a) con una polilínea de cinco puntos inscrita en el círculo fijo
(`xc` 29,543, `yc` 53,638, `r` 28,641) y cuatro métodos (**sin Bishop**, que no admite polilíneas). La función entre
dovelas de Morgenstern-Price es de puntos. `ogs analyze` da Spencer 0,9991, M-P 1,0004, Janbu simplificado 0,9567 y
Janbu corregido 0,9994:

<!-- ogs-ejemplo nombre=polilinea-mp-data-points estado=converged fos=spencer:0.9991,morgenstern_price:1.0004,janbu_simplified:0.9567,janbu_corrected:0.9994 -->
```json
{
  "format": "opengeoslide",
  "version": "0.3",
  "meta": { "id": "ejemplo-polilinea", "title": "ACADS 1(a) con superficie polilínea fija" },
  "units": "SI",
  "materials": [
    { "id": "suelo", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6 }
  ],
  "regions": [
    { "material": "suelo", "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }
  ],
  "slope": { "direction": "auto" },
  "analysis": {
    "methods": ["spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "interslice": { "function": "data_points", "points": [[0.0, 0.0], [0.5, 1.0], [1.0, 0.0]] },
    "surface": {
      "type": "polyline",
      "points": [[30, 25.000001], [35, 25.520953], [40, 26.973391], [45, 29.525055], [51.29111842105263, 35]]
    }
  }
}
```

Una polilínea fija sin `analysis.methods` (se sustituye todo `analysis`): el esquema la rechaza y el motor responde
con la regla de Bishop.

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis esperado=error:el~método~'bishop'~solo~admite~superficies~circulares esquema=rechaza -->
```json
{
  "slices": 50,
  "surface": { "type": "polyline", "points": [[30, 25.000001], [35, 25.520953], [40, 26.973391], [45, 29.525055], [51.29111842105263, 35]] }
}
```

Tres polilíneas que el motor declara `invalid` sobre esa misma geometría. Cada bloque sustituye a
`analysis.surface.points`:

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.surface.points esperado=ok esquema=acepta estado=invalid:polyline_outside_ground -->
```json
[[30, 25], [40, 30], [51, 35]]
```

El vértice (40, 30) está **sobre** el terreno: `polyline_outside_ground`.

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.surface.points esperado=ok esquema=acepta estado=invalid:polyline_no_ground_crossing -->
```json
[[10, 21], [30, 21]]
```

La recta a y = 21 no corta el terreno dentro del modelo: `polyline_no_ground_crossing`.

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.surface.points esperado=ok esquema=acepta estado=invalid:m_alpha -->
```json
[[36, 25], [36.5, 21], [44, 21.5], [50, 35]]
```

El primer tramo baja 4 m en 0,5 m (cerca de 83° con la horizontal) y deja `m_α` por debajo de `min_m_alpha` (0,2 por
omisión): `m_alpha`.

## Métodos

`analysis.methods` es una lista sin repetidos, con estos valores:

| `methods` | Método | Círculo | Polilínea |
|---|---|:---:|:---:|
| `bishop` | Bishop simplificado | sí | **no** |
| `spencer` | Spencer | sí | sí |
| `morgenstern_price` | Morgenstern-Price | sí | sí |
| `janbu_simplified` | Janbu simplificado | sí | sí |
| `janbu_corrected` | Janbu corregido | sí | sí |

- **Bishop con una polilínea** es `InvalidModel: el método 'bishop' solo admite superficies circulares; use spencer,
  morgenstern_price o janbu`. Como `bishop` es también el valor por defecto de `methods`, una polilínea fija sin
  `methods` recibe el mismo error. En una polilínea, el FS de Bishop dependería del eje de momentos, un parámetro sin
  significado físico, y OpenGeoSlide no reporta un FS así. Con `analysis.search`, la superficie fija se ignora y la
  regla no aplica.
- **Spencer y M-P en una polilínea** toman momentos en los puntos medios de las bases: no necesitan eje. Su lazo de F
  parte del F₀ de Janbu simplificado (o de 1 si no converge), en lugar de Bishop.
- **Janbu simplificado** busca F₀, raíz del cierre de fuerzas por dovela con λ = 0 (sin ecuación de momento);
  `lambda` del informe vale `null`.
- **Janbu corregido** entrega `fos = f₀·F₀`, con
  `f₀ = máx(1, 1 + b₁·(d/L − 1,4·(d/L)²))`. `L` es la cuerda entre los extremos del bloque de suelo, `d` la distancia máxima de
  la cuerda al punto medio de la base de cada dovela (positiva por debajo de la cuerda; si es ≤ 0, `f₀ = 1`) y `b₁` se elige una vez para el bloque:
  0,69 si hay cohesión y ninguna dovela con fricción (un material no drenado cuenta como solo cohesión), 0,31 si hay
  fricción y ninguna cohesión (o ninguna de las dos), y 0,50 si hay de las dos. La búsqueda minimiza el `fos`
  corregido.
  - **La corrección nunca reduce F₀** (E13l-1): la parábola baja de 1 desde `d/L = 0,714`, y el piso de 1 lo evita.
  - Con `d/L > 0,4`, el límite del gráfico de Janbu et al. (1973) (Abramson et al., 2002), `f₀` es una extrapolación y el
    informe trae la nota `janbu_correction_extrapolated`.

Los fragmentos siguientes sustituyen a `analysis.methods` en el ejemplo de la polilínea:

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.methods esperado=error:el~método~'bishop'~solo~admite~superficies~circulares esquema=rechaza -->
```json
["bishop"]
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.methods esperado=error:analysis.interslice~requiere~el~método~"morgenstern_price" esquema=rechaza -->
```json
["spencer", "janbu_simplified"]
```

El primero es la regla de Bishop; el segundo, que `interslice` exige `morgenstern_price` en `methods`.

## Función entre dovelas (`analysis.interslice`)

Solo la usa `morgenstern_price`, con la fuerza vertical entre dovelas `X = λ·f(ξ)·E`. Sin `interslice`, la función es
`half_sine`. `interslice` sin `morgenstern_price` en `methods` es `InvalidModel`.

`ξ = (x − x₀)/(x₁ − x₀)` crece con la **x del modelo**, sea cual sea el sentido de deslizamiento. `x₀` es la menor
`x_left` y `x₁` la mayor `x_right` de las dovelas **de suelo** del bloque analizado; las dovelas aéreas de los extremos
conservan ξ = 0 o ξ = 1. Fuera de [0, 1], f = 0. A lo largo de un tramo aéreo, f se congela en el valor de su frontera
izquierda.

| `function` | f(ξ) | Fragmento |
|---|---|---|
| `constant` | 1 | `{ "function": "constant" }` |
| `half_sine` | sin(π·ξ) | `{ "function": "half_sine" }` |
| `clipped_sine` | max(0,35; sin(π·ξ)) | `{ "function": "clipped_sine" }` |
| `trapezoidal` | ξ/0,2 en [0; 0,2]; 1 en [0,2; 0,8]; (1 − ξ)/0,2 en [0,8; 1] | `{ "function": "trapezoidal" }` |
| `data_points` | lineal a trozos sobre `points` | `{ "function": "data_points", "points": [[0, 0], [0.5, 1], [1, 0]] }` |

Cada fragmento reemplaza a `analysis.interslice` del ejemplo de la polilínea y se prueba:

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=ok esquema=acepta estado=converged -->
```json
{ "function": "constant" }
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=ok esquema=acepta estado=converged -->
```json
{ "function": "half_sine" }
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=ok esquema=acepta estado=converged -->
```json
{ "function": "clipped_sine" }
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=ok esquema=acepta estado=converged -->
```json
{ "function": "trapezoidal" }
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=ok esquema=acepta estado=converged -->
```json
{ "function": "data_points", "points": [[0, 0], [0.25, 0.6], [0.5, 1], [0.75, 0.6], [1, 0]] }
```

Reglas de `data_points`:

- `points` es obligatorio con `data_points` y **solo** se admite con ella.
- Al menos 2 puntos `[ξ, f]` con ξ estrictamente creciente, el primero en 0 y el último en 1.
- f ≥ 0 y algún f > 0; todo finito.

| Caso | Mensaje del motor | ¿Lo rechaza el esquema? |
|---|---|---|
| `data_points` sin `points` | `analysis.interslice: la función data_points requiere 'points'` | sí |
| `points` con otra función | `analysis.interslice: 'points' solo se admite con la función data_points` | sí |
| `points` que no empieza en ξ = 0 | `analysis.interslice.points debe empezar en ξ = 0` | no (solo el motor) |
| f nula en todos los puntos | `analysis.interslice.points debe tener algún f > 0` | no (solo el motor) |

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=error:la~función~data_points~requiere~'points' esquema=rechaza -->
```json
{ "function": "data_points" }
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=error:'points'~solo~se~admite~con~la~función~data_points esquema=rechaza -->
```json
{ "function": "half_sine", "points": [[0, 0], [1, 1]] }
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=error:analysis.interslice.points~debe~empezar~en~ξ~=~0 esquema=acepta -->
```json
{ "function": "data_points", "points": [[0.1, 0], [0.5, 1], [1, 0]] }
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=analysis.interslice esperado=error:analysis.interslice.points~debe~tener~algún~f~>~0 esquema=acepta -->
```json
{ "function": "data_points", "points": [[0, 0], [1, 0]] }
```

**El espejo solo vale con f simétrica.** Como ξ crece con la x del modelo, reflejar el modelo (x → −x) y el sentido de
deslizamiento da el mismo FS con `constant`, `half_sine`, `clipped_sine`, `trapezoidal` y un `data_points` simétrico.
Con una función asimétrica el FS **cambia**, y es lo esperado.

## El informe

`ogs analyze` entrega `{ "engine": …, "results": [ … ] }`, un resultado por método. Con la versión 0.3 el informe
puede traer, además de lo de siempre (`method`, `fos`, `status`, `iterations`, `lambda`, `surface`, `slices`,
`search`, `warnings`):

- **`surface`** según el tipo de superficie: el círculo emite `{ "xc", "yc", "r" }` (idéntico a antes); la polilínea
  emite `{ "points": [[x, y], …] }` con la polilínea **ya ajustada** al terreno.
- **`correction_factor`**, solo en `janbu_corrected`: el `f₀` aplicado. El `fos` del informe ya es `f₀·F₀`.
- **`interslice`**, solo en `morgenstern_price`: la función usada (`{ "function", "points"? }`), incluso si fue la
  `half_sine` por omisión.
- **`lambda`** vale `null` en Bishop y en los dos Janbu.
- **`tension_crack`**, solo con `analysis.tension_crack`: `{ "x", "depth", "water_force", "face_height"? }` con la
  posición, la profundidad y el empuje de la grieta de esa superficie, y la altura de la cara cortada cuando difiere de
  `depth` ([Grieta de tracción](#grieta-de-tracción-v05)).
- **`strength`**, solo con dovelas `hoek_brown` o `shansep`: `{ "passes"?, "slices": [{ "law", "index", "normal_stress"? |
  "vertical_stress"?, "ocr"? }] }`, con el número de pasadas del lazo de Hoek-Brown y, por dovela de base de esos
  materiales, el esfuerzo de la solución ([Hoek-Brown](#la-salida-strength), [SHANSEP](#la-salida-de-shansep)).
- **`search.non_circular`**, solo con `analysis.search.non_circular`: `{ "seeds", "evaluated", "seed_fos", "polyline_fos"? }`
  ([La salida de la búsqueda no circular](#la-salida-de-la-búsqueda-no-circular)). La superficie crítica es una polilínea (`{ "points": [...] }`) si
  gana la polilínea, y un círculo si gana el círculo de la semilla.

Los campos opcionales se omiten cuando no aplican. Un resultado de `janbu_corrected` sobre el ejemplo de la
polilínea (sin las dovelas):

```json
{
  "method": "janbu_corrected", "fos": 0.9994, "status": "converged", "iterations": 6, "lambda": null,
  "surface": { "points": [[30.0000025, 25.0000013], [35.0, 25.520953], [40.0, 26.973391], [45.0, 29.525055], [51.2911184, 35.0]] },
  "search": null, "warnings": [], "correction_factor": 1.0446
}
```

(Redondeado a 4 decimales; el script de validación comprueba el `fos` del ejemplo.) Las dovelas del informe pueden
ganar campos nuevos entre versiones del motor; no dependa de que su conjunto sea fijo.

- Si la masa se trunca (`truncated_driving_mass`), `surface` de una polilínea se recorta al **rango analizado**, igual que
  el trazo de un círculo (E13l-7).

Los estados `Invalid` nuevos de F3a son `polyline_no_ground_crossing`, `polyline_outside_ground` y
`bishop_non_circular` (una defensa del solver, porque la validación ya impide Bishop con polilínea). Las demás
razones de estado son las de siempre.

### Códigos nuevos de E13l

Se suman a la lista de códigos de `briefs/00_CONTRATOS.md` (E6), a `apps/web/src/engine/warnings.ts` y a la aceptación:

| Código | Método | Severidad y estado | Cuándo |
|---|---|---|---|
| `janbu_correction_extrapolated` | `janbu_corrected` | nota (informativa); el FS converge | `d/L` mayor que 0,4, el límite del gráfico de Janbu (1973): `f₀` es una extrapolación |
| `non_positive_fos` | cualquiera | aviso; el método pasa a `not_converged`, sin FS | el método llegó a un FS menor o igual que cero o no finito: no se informa ningún FS |

`no_driving` (E3) ya no cae en una polilínea con `kh` o con una carga horizontal: la comprobación evalúa
`Σ(W*·sen α + H·cos α)` en el sentido del deslizamiento (E13l-2).

### Aviso `interslice_shear_exceeds_strength`

En **Spencer** y **Morgenstern-Price**, el motor emite este aviso (severidad *aviso*) cuando el cortante entre dovelas
supera tres veces lo que las caras verticales pueden movilizar (`r_v > 3`). Significa que el FS es una solución de
equilibrio válida pero **estáticamente inadmisible**: la masa se sostiene por el cortante entre dovelas y no por la
base. No se rechaza el resultado. Véase [Limitaciones](limitaciones.md#aviso-interslice_shear_exceeds_strength).

## Compuerta de versión

La compuerta vive en la validación del documento (`validate_document`), porque serde no puede depender de la versión.
Con `"0.1"` o `"0.2"`, cada uso de un campo o variante de la 0.3 da
`InvalidModel: <campo> requiere version "0.3"`, nombrando el **primer** campo que la exige. Los campos que la exigen:

- `model: "undrained"` y los campos `undrained_strength`, `strength_datum`, `strength_gradient` y `strength_limit`;
- `analysis.surface.type: "polyline"`;
- los métodos `morgenstern_price`, `janbu_simplified` y `janbu_corrected`;
- `analysis.interslice` (un `null` cuenta como ausente).

`reinforcements` no vacío exige `"0.4"`: con una versión menor el error es
`InvalidModel: reinforcements requiere version "0.4"` ([Refuerzos](#refuerzos-v04)). `analysis.tension_crack` exige
`"0.5"`: con una versión menor el error es `InvalidModel: tension_crack requiere version "0.5"`
([Grieta de tracción](#grieta-de-tracción-v05)). `lateral_pressure` o `capacity` en un pilote exigen `"0.5"`: el error es
`InvalidModel: lateral_pressure requiere version "0.5"`
([Ito-Matsui](#pilotes-con-presión-de-suelo-de-ito-matsui-v05)). Los materiales `hoek_brown` y `shansep`, sus campos (`ucs`, `gsi`,
`mi`, `disturbance` y `shansep`) y `analysis.search.non_circular` exigen `"0.6"`: con una versión menor, el error es
`InvalidModel: <campo> requiere version "0.6"`, con el **primer** campo en ese orden
([Versión mínima 0.6](#versión-mínima-06)). `analysis.search.non_circular.global` exige `"0.7"`: con una versión menor, el error
es `InvalidModel: analysis.search.non_circular.global requiere version "0.7"`
([Versión mínima 0.7](#versión-mínima-07)). `analysis.probabilistic` exige `"0.9"`: con una versión menor, el error es
`InvalidModel: analysis.probabilistic requiere version "0.9"` ([Versión mínima 0.9](#versión-mínima-09)). `materials[i].role` exige `"0.9"` también: con una versión menor, el error es
`InvalidModel: materials[i].role requiere version "0.9"` ([Rol explícito del muro](#rol-explícito-del-muro-materialsirole-v09)). El agua embalsada **no** tiene compuerta: se aplica en todas las
versiones.

Los fragmentos siguientes cambian `version` a `"0.2"` en los dos ejemplos de arriba:

<!-- ogs-fragmento base=terraplen-su-lineal ruta=version esperado=error:materials[1].model~=~"undrained"~requiere~version~"0.3" esquema=rechaza -->
```json
"0.2"
```

<!-- ogs-fragmento base=polilinea-mp-data-points ruta=version esperado=error:analysis.surface.type~=~"polyline"~requiere~version~"0.3" esquema=rechaza -->
```json
"0.2"
```

El esquema `ogs-0.3.schema.json` aplica la misma regla con un `if/then` por versión. **La web** guarda la versión
mínima: `"0.2"` si el modelo no usa ningún campo de 0.3, `"0.3"` si usa alguno, `"0.4"` si hay refuerzos y `"0.5"` solo
si existe `analysis.tension_crack` o algún pilote lleva `lateral_pressure`, y `"0.6"` solo si hay un material `hoek_brown` o
`shansep`, alguno de sus campos o `analysis.search.non_circular`, y `"0.7"` solo si hay `analysis.search.non_circular.global`, y `"0.8"` solo si el modelo tiene algún campo de la v0.8 (materiales `barton_bandis` o `shear_normal`, `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints`, `residual` o `analysis.strength_state`), y `"0.9"` solo si el modelo trae `analysis.probabilistic` o algún `materials[i].role`, y `"0.10"` solo si trae algún campo de AG-1 (`water.piezometrics`, `water.pore_grids`, `materials[i].piezometric`, `pore_grid`, `hu`, `bbar` o `bbar_fill`, `loads[i].excess_pore_pressure` o `analysis.probabilistic.variables[i].target.piezometric`) o de AG-2 (`analysis.rapid_drawdown` o `materials[i].drawdown`);
abre las diez versiones (v0.1 a v0.10).

**La v0.8** sigue el orden de la [versión mínima 0.6](#versión-mínima-06): la puerta recorre los materiales en orden y, en
cada uno, mira primero `model` y después los campos `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints` y
`residual`, en ese orden; al final mira `analysis.strength_state`. El error nombra el primer campo que no cumple la versión,
y un `null` cuenta como ausente. Los fragmentos siguientes parten del ejemplo del terraplén de la versión 0.3, cuyo
`materials[0]` es el relleno Mohr-Coulomb.

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0 esperado=error:materials[0].model~=~"barton_bandis"~requiere~version~"0.8" esquema=rechaza -->
```json
{
  "id": "relleno",
  "name": "Relleno",
  "model": "barton_bandis",
  "unit_weight": 19.0,
  "phi_r": 30.0,
  "jrc": 8.0,
  "jcs": 1000.0
}
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0.phi_r esperado=error:materials[0].phi_r~requiere~version~"0.8" esquema=rechaza -->
```json
30.0
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0.phi_r esperado=ok esquema=acepta estado=converged -->
```json
null
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=analysis.strength_state esperado=error:analysis.strength_state~requiere~version~"0.8" esquema=rechaza -->
```json
"residual"
```

**La v0.10** (F10.1): los campos de la presión de poros de AG-1 y los del desembalse rápido de AG-2
([Desembalse rápido](#v010-desembalse-rápido-analysisrapid_drawdown)) exigen `"version": "0.10"`. Con una versión menor el error
es `InvalidModel: <campo> requiere version "0.10"`, nombrando el **primer** campo en el orden de la compuerta
(`loads.rs::first_v10_field`): primero el agua (`water.piezometrics`, después `water.pore_grids`); después material por
material y, en cada uno, `piezometric`, `pore_grid`, `hu`, `bbar`, `bbar_fill` y `drawdown`; después carga por carga,
`excess_pore_pressure` (solo en una `udl`: en otra carga el campo se rechaza al leerlo); después `analysis.rapid_drawdown`;
y al final variable por variable de `analysis.probabilistic`, `target.piezometric`, el único campo de la v0.10 que vive
dentro del bloque de la v0.9. Un `null` cuenta como ausente, y las versiones se comparan como la tupla de enteros
`(mayor, menor)`: `"0.9" < "0.10" < "0.11"`.

| Campo | Error con una versión menor |
|---|---|
| `water.piezometrics` | `water.piezometrics requiere version "0.10"` |
| `water.pore_grids` | `water.pore_grids requiere version "0.10"` |
| `materials[i].piezometric` | `materials[i].piezometric requiere version "0.10"` |
| `materials[i].pore_grid` | `materials[i].pore_grid requiere version "0.10"` |
| `materials[i].hu` | `materials[i].hu requiere version "0.10"` |
| `materials[i].bbar` | `materials[i].bbar requiere version "0.10"` |
| `materials[i].bbar_fill` | `materials[i].bbar_fill requiere version "0.10"` |
| `materials[i].drawdown` (AG-2) | `materials[i].drawdown requiere version "0.10"` |
| `loads[i].excess_pore_pressure` (una `udl`) | `loads[i].excess_pore_pressure requiere version "0.10"` |
| `analysis.rapid_drawdown` (AG-2) | `analysis.rapid_drawdown requiere version "0.10"` |
| `analysis.probabilistic.variables[i].target.piezometric` | `analysis.probabilistic.variables[i].target.piezometric requiere version "0.10"` |

Los fragmentos siguientes cambian el ejemplo del terraplén (versión 0.3) y comprueban la compuerta; el esquema
`ogs-0.10.schema.json` la aplica igual, con su `if/then` por versión que anula cada campo nuevo. `target.piezometric`
no tiene fragmento aquí porque vive dentro de `analysis.probabilistic`, que ya exige `"0.9"`: la compuerta de la 0.9
responde primero.

<!-- ogs-fragmento base=terraplen-su-lineal ruta=water esperado=error:water.piezometrics~requiere~version~"0.10" esquema=rechaza -->
```json
{ "unit_weight": 9.81, "piezometrics": [{ "id": "l1", "line": [[10, 0], [60, 0]] }] }
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=water esperado=error:water.pore_grids~requiere~version~"0.10" esquema=rechaza -->
```json
{ "unit_weight": 9.81, "pore_grids": [{ "id": "g1", "quantity": "pore_pressure", "interpolation": "tin", "points": [[0, 0, 10], [10, 0, 10], [0, 10, 10]] }] }
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0.piezometric esperado=error:materials[0].piezometric~requiere~version~"0.10" esquema=rechaza -->
```json
"l1"
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0.pore_grid esperado=error:materials[0].pore_grid~requiere~version~"0.10" esquema=rechaza -->
```json
"g1"
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0.hu esperado=error:materials[0].hu~requiere~version~"0.10" esquema=rechaza -->
```json
0.5
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0.bbar esperado=error:materials[0].bbar~requiere~version~"0.10" esquema=rechaza -->
```json
0.3
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0.bbar_fill esperado=error:materials[0].bbar_fill~requiere~version~"0.10" esquema=rechaza -->
```json
true
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=loads esperado=error:loads[0].excess_pore_pressure~requiere~version~"0.10" esquema=rechaza -->
```json
[{ "type": "udl", "id": "u1", "x1": 7.0, "x2": 10.0, "q": 20.0, "excess_pore_pressure": true }]
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=materials.0.drawdown esperado=error:materials[0].drawdown~requiere~version~"0.10" esquema=rechaza -->
```json
{ "c_r": 10.0, "phi_r": 20.0 }
```

<!-- ogs-fragmento base=terraplen-su-lineal ruta=analysis.rapid_drawdown esperado=error:analysis.rapid_drawdown~requiere~version~"0.10" esquema=rechaza -->
```json
{ "method": "bbar", "piezometric_line_before": [[10, 30], [60, 5]] }
```

Un documento sin campos de AG-1 ni de AG-2 también puede declarar `"0.10"`: la compuerta lo acepta y la salida es la misma.

<!-- ogs-fragmento base=terraplen-su-lineal ruta=version esperado=ok esquema=acepta estado=converged -->
```json
"0.10"
```

## Sismo y cargas (v0.2)

Los campos `loads` y `analysis.seismic` solo se admiten con `"0.2"` o `"0.3"`; con `"0.1"` el motor responde
`InvalidModel: los campos 'loads' y 'analysis.seismic' requieren version "0.2"`.

<!-- ogs-ejemplo nombre=sismo-cargas estado=converged fos=bishop:1.2723,spencer:1.2704 -->
```json
{
  "format": "opengeoslide",
  "version": "0.2",
  "meta": { "id": "ejemplo-sismo-cargas", "title": "Talud con sobrecarga y sismo" },
  "units": "SI",
  "materials": [
    { "id": "soil", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 19.0, "cohesion": 15.0, "friction_angle": 26.0 }
  ],
  "regions": [
    { "material": "soil", "polygon": [[0, -8], [0, 10], [10, 10], [25, 0], [40, 0], [40, -8]] }
  ],
  "water": { "unit_weight": 9.81 },
  "loads": [
    { "type": "udl",  "id": "u1", "x1": 7.0, "x2": 10.0, "q": 20.0 },
    { "type": "line", "id": "l1", "x": 4.0, "p": 100.0, "angle": 15.0 }
  ],
  "slope": { "direction": "left_to_right" },
  "analysis": {
    "methods": ["bishop", "spencer"],
    "slices": 50,
    "seismic": { "kh": 0.1, "kv": 0.0 },
    "search": { "type": "circular_entry_exit" }
  }
}
```

Con la búsqueda por defecto, este modelo da Bishop 1,2723 y Spencer 1,2704 (`ogs analyze`).

- `loads` va después de `water` y antes de `slope`. Cada carga puede llevar un `id` (único).
  - `udl`: carga vertical `q` ≥ 0 (kPa; psf en imperial) sobre el terreno entre `x1` < `x2`, dentro del rango x del
    modelo.
  - `line`: carga lineal `p` ≥ 0 (kN/m; lbf/ft en imperial) en `(x, y_top(x))`. `angle` en [−90°, 90°] desde la
    vertical hacia abajo; el positivo inclina la carga hacia +x del modelo.
- `analysis.seismic`: `kh` en [0, 1) y `kv` en (−1, 1). `kh·W` actúa en el sentido del deslizamiento; con `kv > 0`,
  `kv·W` actúa hacia abajo. Se aplican al peso del suelo, nunca a las cargas.
- Una carga que no toca ninguna dovela de suelo de la superficie reportada da la nota `load_outside_mass`.

## Refuerzos (v0.4)

La versión 0.4 agrega `reinforcements` al nivel raíz, después de `loads`. Es una lista opcional que se omite si está
vacía. **Con `reinforcements` ausente o vacío, la salida es idéntica byte a byte a la de la v0.2.0** (F4.1), salvo la
excepción de V065 ([Limitaciones](limitaciones.md#excepción-a-la-identidad-con-la-v020-círculos-con-la-tangente-vertical-v065)).
Un modelo con refuerzos exige `"version": "0.4"` ([compuerta de versión](#compuerta-de-versión)).

> **Límite que debe leer antes de usar pilotes o tablestacas.** Con un `pile` o una `sheet_pile` en el modelo,
> OpenGeoSlide calcula la estabilidad **global** con el elemento incluido como una fuerza. **No** calcula el empuje
> sobre el elemento, el empotramiento, el momento flector, la deflexión ni las comprobaciones internas o externas de un
> muro. El motor lo avisa siempre con la nota `structural_checks_not_covered`, crucen o no el elemento la superficie.
> Detalle en [Limitaciones](limitaciones.md#pilotes-y-tablestacas-el-límite-estructural-f48).

### Tipos y campos

| `type` | Qué es | Fuerza |
|---|---|---|
| `anchor` | Anclaje o tirante, activo o pasivo | Capacidad de tracción `T(s)` por elemento |
| `nail` | Clavo de suelo | Ídem |
| `geosynthetic` | Geomalla o geotextil | Ídem |
| `pile` | Pilote o micropilote | Fuerza de corte **constante** por pilote |
| `sheet_pile` | Tablestaca: una fila continua de pilotes | Fuerza de corte constante **por metro de muro** |

Una tablestaca anclada es una `sheet_pile` más un `anchor` ([ejemplo completo](#ejemplo-completo-una-tablestaca-anclada)).

**Campos comunes** (todo número finito):

| Campo | Regla |
|---|---|
| `id` | Obligatorio, no vacío y único en `reinforcements` |
| `x1`, `y1` | Obligatorios. La **cabeza**: el extremo en el paramento o en la superficie del terreno (en pilotes y tablestacas, la cabeza superior). El motor no exige que esté sobre el paramento |
| `x2`, `y2` | Obligatorios. El extremo embebido, o la **punta**. La longitud `L = ‖(x2 − x1, y2 − y1)‖` debe ser > 0 |
| `application` | **Obligatorio**, sin valor por defecto: `"active"` o `"passive"` ([fuerza activa y pasiva](#fuerza-activa-y-pasiva)) |

Las unidades son las del modelo (SI o imperial) y las fuerzas son **por elemento**, salvo la de `sheet_pile`.

**`anchor`, `nail` y `geosynthetic`:**

| Campo | Regla |
|---|---|
| `tensile_capacity` | Número ≥ 0, obligatorio. Tope de la barra o de la tira, por elemento (`Tmax`) |
| `end1_capacity` | Número ≥ 0, opcional, 0 por defecto. Capacidad de la placa o del anclaje en la cabeza (`T1`) |
| `end2_capacity` | Número ≥ 0, opcional, 0 por defecto. Capacidad del anclaje en la punta (`T2`) |
| `spacing` | Número > 0, opcional. Espaciamiento fuera del plano, de centro a centro. **Si se omite, vale 1 en la unidad de longitud del modelo**: 1 m en SI y 1 ft en imperial ([abajo](#el-espaciamiento-por-defecto-depende-de-la-unidad)) |
| `direction` | **Obligatorio**: `"axial"`, `"tangent"` o `"bisector"` ([dirección](#cruces-dirección-y-compresión)) |
| `pullout` | Objeto, opcional. Ausente: los dos extremos están totalmente anclados y `T(s) = Tmax/spacing` en todo el elemento |

**`pile`:** `force` (≥ 0, por pilote; obligatorio salvo que el pilote lleve `lateral_pressure`, de la v0.5, que lo
reemplaza: [Ito-Matsui](#pilotes-con-presión-de-suelo-de-ito-matsui-v05)), `spacing` (> 0, opcional; omitido vale 1 en la
unidad de longitud del modelo, como arriba) y `direction`
(`"angle"`, `"tangent"` o `"perpendicular"`, obligatorio). `angle`, en grados dentro de (−90, 90) y medido sobre la
horizontal, es obligatorio **solo** con `direction: "angle"` y está prohibido con las otras dos.

**`sheet_pile`:** `force` (≥ 0, obligatorio, **por metro de muro**; no lleva `spacing`), `direction` y `angle`, como en
`pile`. Además, la tablestaca es vertical: `x1 = x2`.

#### El espaciamiento por defecto depende de la unidad

Un `spacing` omitido vale **1 en la unidad de longitud del modelo** (E14o-12): 1 m con `"units": "SI"` y 1 ft con
`"units": "imperial"`. Las capacidades y la fuerza son por elemento (kN en SI y lbf en imperial) y el motor las divide
por `spacing`, así que 1 m y 1 ft **no** son lo mismo: el mismo elemento con `spacing` omitido da una fuerza por
unidad de ancho 3,28084 veces mayor en imperial que en SI. Por eso, al **convertir las unidades** de un modelo, la web
escribe siempre un `spacing` explícito ya convertido (1 m pasa a 3,28084 ft y 1 ft a 0,3048 m), y el FS no cambia.
Un archivo que usted edita a mano y cambia de sistema debe hacer lo mismo: escriba el `spacing` de forma explícita.
El motor no convierte unidades (interpreta los números en las unidades declaradas).

`pile` y `sheet_pile` **no** llevan `location` en el elemento: con fuerza constante no cambia ningún número (el FS de X17
§3 es idéntico a 16 cifras) y el esquema, el motor y TypeScript lo rechazan como campo desconocido (E14m-3). Con
Ito-Matsui (v0.5), `location` vuelve, pero **dentro de `lateral_pressure`** (`"centroid"` o `"slip_surface"`).

### Capacidad: `pullout`

En un elemento de tracción, la capacidad disponible en la estación `s ∈ [0, L]`, medida desde la cabeza, es (E14c):

```
T(s) = max(0, min(Tmax, T1 + ∫₀ˢ r(σ) dσ, T2 + ∫ₛᴸ r(σ) dσ)) / spacing
```

con `T1` = `end1_capacity`, `T2` = `end2_capacity` y `r` la resistencia de arrancamiento por metro de elemento. El
objeto `pullout` lleva un `model`, y cada modelo rechaza los campos de los otros:

| `model` | Campos | `r` (E14m-2) |
|---|---|---|
| `bond` | `strength` ≥ 0, `bonded_length` > 0 opcional (y ≤ `L`) | `r = strength` solo en los tramos **dentro del suelo** de la parte adherida y 0 en el aire. Sin `bonded_length`, la parte adherida es todo el elemento; con ella, los últimos `bonded_length` metros hacia la punta |
| `interface` | `adhesion` ≥ 0, `friction_angle` en [0, 90), `coverage` en (0, 1] | `r = 2·(a + σ′v·tan δ)·Rc` por metro de talud, y 0 fuera del suelo. El `spacing` se cancela y `Rc` **no** escala las capacidades de la barra ni de los extremos |
| `development` | `length1` ≥ 0, `length2` ≥ 0 | Una rampa que no mira el suelo: `f1 = T1 + Tmax·s/ℓ1` y `f2 = T2 + Tmax·(L − s)/ℓ2`, con `T = max(0, min(Tmax, f1, f2))/spacing`. Con ℓ = 0 ese extremo queda totalmente anclado (vale +∞). `T1` y `T2` **se suman** a la rampa |

- En `interface`, `σ′v` sigue la precedencia del rebanado (E14o-4, que corrige E14m-2): `σ` es la columna de suelo sobre
  el punto, con `γsat` bajo la línea de agua del material.
  - Un material **con `ru`** usa `u = ru·σ_suelo` y **no** recibe el agua libre de la piezométrica.
  - Un material **sin `ru`** usa la línea piezométrica, y el agua libre sobre el terreno cuenta.
  - En ambos casos `σ′v = max(0, σ − u)`. **No** incluye sobrecargas ni cargas lineales.
  - Con el punto sobre un **contacto** entre estratos (a menos de `tol` en y, o en x si el contacto es vertical),
    `σ′v` es el **mínimo** de los dos materiales: es lo conservador, y el resultado no depende del orden de `regions`
    ni del espejo x → −x (E14o-5, como E13l-5).
  - ogs **integra exactamente**, con cortes en el terreno y en los contactos. El oráculo (cSlope) discretiza en
    200 pasos, lo que da hasta −0,47 % en `T` ([Limitaciones](limitaciones.md#la-discretización-del-oráculo-en-interface)).
- **Tramo libre de un tirante.** Con `bonded_length`, la integral `∫₀ˢ r` vale 0 en el tramo libre. Sin
  `end1_capacity`, un cruce en el tramo libre tiene `T(s) = 0` y no aplica fuerza: su estado es `no_capacity`
  ([ejemplo](#un-fragmento-por-tipo)). Para que el tramo libre transmita la carga, ponga `end1_capacity` igual a
  `tensile_capacity` (la placa de cabeza); la web lo propone al crear un `anchor`.

### Cruces, dirección y compresión

Cada cruce del segmento `cabeza → punta` con la **superficie ya ajustada** (el arco inferior del círculo o la polilínea
ajustada) es un punto `(x_c, y_c)` con su estación `s_c = t_c·L`, y recibe su propia fuerza (E14d):

- un elemento que cruza dos veces da **dos fuerzas**, cada una con su `T(s_c)` y su dirección;
- un cruce en un extremo del elemento (`t_c` igual a 0 o a 1, dentro de `tol`) no cuenta;
- **un elemento tangente no cruza** (E14o-1). En un círculo, el cruce solo cuenta si el elemento **penetra**: la
  semicuerda de su recta dentro del círculo debe ser mayor que `tol`, y si entra y sale a menos de `tol` a lo largo del
  arco, los dos cruces se descartan. En una polilínea, un elemento que toca un vértice sin atravesar la superficie
  tampoco cuenta. Así un anclaje que apenas roza el círculo no suma fuerzas fantasma, y el FS es continuo entre «no
  toca», «roza» y «penetra por poco» (antes, `eps_r = 0` y −1e-12 m daban −21 % y +111 % respecto del FS sin
  refuerzo en V047a);
- la normal `n` y el movimiento `m` de cada cruce se calculan **en el punto exacto del cruce** (la normal radial del
  círculo o la dirección del tramo de la polilínea), no con la inclinación de la dovela fina;
- la fuerza actúa en una dovela fina centrada en `x_c`, con nodos `x_c ± 1e-6·ancho`, como una carga lineal. **No se
  agregan nodos** para un cruce con capacidad disponible nula ni para uno sobre el terreno, que se deciden antes de
  rebanar (E14o-11): el FS de un elemento sin capacidad es **exactamente** el del talud sin refuerzo;
- un cruce sobre una dovela aérea o sobre un bloque descartado no aplica fuerza (estado `outside_mass`).

**Dirección de la fuerza sobre la masa** (E14m-1). Con `s = +1` si el deslizamiento va hacia +x y `s = −1` en caso
contrario, `α` la inclinación de la base y `n` la normal a la base hacia la masa:

```
m     = (s·cos α, −sin α)          movimiento en la base
a     = (x2 − x1, y2 − y1)/L       eje del elemento, de la cabeza a la punta
d     = −a si a·n > 0, y a si no   parte del elemento bajo la superficie, hacia el lado estable
along = d·m
```

`d` no depende de cuál extremo es la cabeza. La fuerza es `P = T(s_c)·u`, en **coordenadas del modelo** (y hacia
arriba), con `u` así:

| Caso | `u` |
|---|---|
| `along > 0`, en cualquier `direction` | `d` (axial): el elemento está del lado empujado |
| `axial` | `d` |
| `tangent` | `−m` |
| `bisector` | `(d − m)/‖d − m‖` |
| `pile` o `sheet_pile`, `angle` | `(−s·cos a, sin a)`: `angle` se mide sobre la horizontal y es positivo hacia arriba |
| `pile` o `sheet_pile`, `tangent` | `−m` |
| `pile` o `sheet_pile`, `perpendicular` | la normal al eje que se opone al movimiento |

En pilotes y tablestacas la componente horizontal **siempre se opone al deslizamiento** y el resultado es invariante
al espejo x → −x.

**Regla de compresión.**

- Un elemento **pasivo** de tracción con `along ≥ cos 88°` **no aporta**: queda comprimido por el deslizamiento (según
  Clouterre, 1991, y FHWA GEC 7, más de 2° pasada la normal a la base). Su estado es `compression_ignored` y el informe
  trae la nota `reinforcement_compression_ignored`.
- Un elemento **activo** se aplica **siempre**, también con `along > 0`, axial y con su fuerza completa: es una carga
  externa conocida, la de bloqueo. **No es siempre conservador** (E14o-8): con `along > 0` la fuerza tiene una
  componente tangencial a favor del deslizamiento, pero su componente normal confina la base y, con `φ > 0`, **puede
  subir el FS** ([ejemplo](#un-activo-comprimido-puede-subir-el-fs)). El motor emite la nota informativa
  `reinforcement_active_compression`. **Difiere del binario instalado del oráculo** ([Limitaciones](limitaciones.md#el-activo-comprimido-e14m-1-e14o-8-y-el-oráculo-instalado)).
- `pile` y `sheet_pile` **no** tienen regla de compresión.

### Fuerza activa y pasiva

- **Activa** (E14f). La fuerza `P = (Px, Py)` aplicada en `(x_c, y_c)` es una carga externa conocida y **no se divide
  por F** (Duncan y Wright, método A). Es la misma ruta que las cargas lineales, con el punto de aplicación en el
  cruce y no en el terreno.
- **Pasiva** (E14g). Se moviliza con el deslizamiento y **se divide por F** (Duncan y Wright, método B, el mismo
  criterio de cSlope): cada componente entra en las ecuaciones del método con el mismo término que una activa,
  multiplicado por 1/F, con el F que se evalúa. Bishop, Spencer, Morgenstern-Price y Janbu lo aplican en cada
  evaluación de F.
- **Una fuerza pasiva es resistente** (E14o-3): entra en el equilibrio dividida por F y **no** en la comprobación de
  `no_driving` (E3), que se evalúa **solo antes de resolver**, con el peso, el sismo, las cargas y las fuerzas
  **activas**. Un suelo muy blando sostenido sobre todo por pilotes o tablestacas pasivos converge, en vez de
  rechazarse con `invalid (no_driving)`. Janbu no evalúa E3 con el momento de Bishop.
- **Bishop con pasivas** (E14o-2): el punto de partida incluye las pasivas, y antes de bisecar se acota el cambio de
  signo de `h(F) = F·D(F) − N(F)` con una malla geométrica. Un pilote o clavo pasivo con componente vertical ascendente
  converge (cSlope 3,526 frente a 3,512 de Spencer en el talud 1:1 de R11A-02), en lugar de `invalid ("m_alpha")`.
- **Janbu corregido con pasivas** (E14o-10): la fuerza pasiva se divide por `F₀` y no por `f₀·F₀`, el mismo criterio
  con que Janbu trata `c` y `tan φ` y el de cSlope. Consecuencia: activo y pasivo dan el **mismo** FS cuando
  **`F₀ = 1`**, es decir cuando el FS corregido vale `f₀`, **no** cuando vale 1. Con `f₀ = 1,0456` (V047a), en
  `FS = 1,0000` el activo da 1,0000 y el pasivo 1,0097; con `c = 4` y `φ = 10°` (`F₀ < 1`), el activo da 0,8603 y el
  pasivo 0,9043 (cSlope, 0,8601 y 0,9041). Entre `FS = 1` y `FS = f₀` el pasivo supera al activo; no es un error, es
  el significado de `F₀`.
- El sismo (`kh` y `kv`) **no** actúa sobre las fuerzas de los refuerzos.
- Los refuerzos funcionan con **todos** los métodos y con las dos superficies. Bishop sigue limitado a los círculos.
  Con una búsqueda, los cruces y los nodos se calculan para cada candidato, y el círculo crítico puede **esquivar** el
  refuerzo: si el resultado trae `reinforcement_outside_mass`, el FS mínimo es el de una superficie que no lo cruza
  ([Limitaciones](limitaciones.md#la-búsqueda-con-refuerzos-tiene-discontinuidades)).

### Ejemplo: un talud con un anclaje activo

El modelo es ACADS 1(a) (V047a) con el círculo fijo de su búsqueda de Bishop. Un anclaje activo de 100 kN, horizontal
en y = 28, con la cabeza en (52; 28) y la punta en (25; 28), cruza la superficie en x = 42,31. Sin el anclaje, Bishop
da 0,9851, Spencer 0,9841, M-P 0,9841, Janbu simplificado 0,9453 y Janbu corregido 0,9884. Con él, `ogs analyze`
da:

<!-- ogs-ejemplo nombre=refuerzos-ancla-activa estado=converged fos=bishop:1.3338,spencer:1.3295,morgenstern_price:1.3296,janbu_simplified:1.2620,janbu_corrected:1.3195 fuerzas=applied -->
```json
{
  "format": "opengeoslide",
  "version": "0.4",
  "meta": { "id": "ejemplo-refuerzos", "title": "ACADS 1(a) con un anclaje activo" },
  "units": "SI",
  "materials": [
    { "id": "suelo", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6 }
  ],
  "regions": [
    { "material": "suelo", "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }
  ],
  "reinforcements": [
    {
      "type": "anchor", "id": "A1", "application": "active",
      "x1": 52, "y1": 28, "x2": 25, "y2": 28,
      "tensile_capacity": 100, "direction": "axial"
    }
  ],
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "tolerance": 1e-5,
    "surface": { "type": "circle", "xc": 29.54334963719809, "yc": 53.63784815923435, "r": 28.641487934160704 }
  }
}
```

El círculo fijo de V047a trunca la masa, así que cada método trae la nota `truncated_mass`. Bishop con el anclaje da
1,3338 frente al 1,333661 de cSlope (fila 1 de F4.13).

### Un fragmento por tipo

Cada bloque sustituye a `reinforcements` en el ejemplo anterior. Todos convergen, y `fos` es el de Bishop, Spencer y
Janbu corregido.

**`anchor` con `bond` y `bonded_length`.** Un tirante de (36; 28) a (63; 28): tramo libre de 17 m y bulbo de los
últimos 10 m, con la placa de cabeza `end1_capacity` igual a `tensile_capacity`. El cruce, en x = 42,31, cae en el
tramo libre y toma la capacidad de la placa:

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.6017,spencer:1.5945,janbu_corrected:1.5670 fuerzas=applied -->
```json
[
  {
    "type": "anchor", "id": "T1", "application": "active",
    "x1": 36, "y1": 28, "x2": 63, "y2": 28,
    "tensile_capacity": 150, "end1_capacity": 150, "direction": "axial",
    "pullout": { "model": "bond", "strength": 20, "bonded_length": 10 }
  }
]
```

**El mismo tirante sin `end1_capacity`.** El tramo libre no transmite carga: `T(s_c) = 0`, el cruce queda con el estado
`no_capacity` en `reinforcement_forces`, **no hay nota** y el FS es el del talud sin refuerzo (Bishop 0,9851):

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:0.9851,spencer:0.9841,janbu_corrected:0.9884 fuerzas=no_capacity -->
```json
[
  {
    "type": "anchor", "id": "T1", "application": "active",
    "x1": 36, "y1": 28, "x2": 63, "y2": 28,
    "tensile_capacity": 150, "direction": "axial",
    "pullout": { "model": "bond", "strength": 20, "bonded_length": 10 }
  }
]
```

**`nail` pasivo con `bond`.** Adherencia de 30 kN/m en todo el elemento; el tope de 150 kN gobierna (fila 3 de
F4.13: Bishop 1,375819 en cSlope):

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.3760,spencer:1.3725,janbu_corrected:1.3799 fuerzas=applied -->
```json
[
  {
    "type": "nail", "id": "N1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 150, "direction": "axial",
    "pullout": { "model": "bond", "strength": 30 }
  }
]
```

**`geosynthetic` pasivo con `interface` y dirección `tangent`.** La fuerza va opuesta al movimiento en la base, no a lo
largo del elemento, así que `fy` es distinta de cero en el informe (fila 5 de F4.13, Bishop 1,139869 en cSlope). Con
este perfil, la nota `negative_effective_normal` aparece en algunos métodos:

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.1396,spencer:1.1374,janbu_corrected:1.1426 fuerzas=applied -->
```json
[
  {
    "type": "geosynthetic", "id": "G1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 60, "direction": "tangent",
    "pullout": { "model": "interface", "adhesion": 10, "friction_angle": 20, "coverage": 1 }
  }
]
```

**`geosynthetic` con `development`.** Rampa de 10 m en cada extremo: en la estación 9,69 m la capacidad es 96,88 kN/m,
por debajo de los 100 del tope:

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.2405,spencer:1.2377,janbu_corrected:1.2445 fuerzas=applied -->
```json
[
  {
    "type": "geosynthetic", "id": "G1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 100, "direction": "axial",
    "pullout": { "model": "development", "length1": 10, "length2": 10 }
  }
]
```

**`pile`.** Un pilote activo de 60 kN con espaciamiento de 1,5 m (40 kN por metro de muro), de (40; 33) a (40; 22),
con fuerza horizontal (`angle` 0). Trae la nota `structural_checks_not_covered` (fila 7 de F4.13, Bishop 1,108256 en
cSlope):

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.1083,spencer:1.1060,janbu_corrected:1.1016 fuerzas=applied avisos=structural_checks_not_covered -->
```json
[
  {
    "type": "pile", "id": "P1", "application": "active",
    "x1": 40, "y1": 33, "x2": 40, "y2": 22,
    "force": 60, "spacing": 1.5, "direction": "angle", "angle": 0
  }
]
```

**`sheet_pile`.** La misma geometría con 120 kN por metro de muro, sin `spacing` (fila 11 de F4.13, Bishop 1,455483 en
cSlope):

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.4557,spencer:1.4490,janbu_corrected:1.4096 fuerzas=applied avisos=structural_checks_not_covered -->
```json
[
  {
    "type": "sheet_pile", "id": "S1", "application": "active",
    "x1": 40, "y1": 33, "x2": 40, "y2": 22,
    "force": 120, "direction": "angle", "angle": 0
  }
]
```

**Dirección `bisector`.** Un anclaje activo que baja 30° hacia el macizo desde (36; 28). Con `axial` la fuerza es
(86,6; −50,0) y con `bisector` es (99,5; −10,0), la bisectriz entre el eje y la dirección opuesta al movimiento
(X17 §4.4):

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.3555,spencer:1.3500,janbu_corrected:1.3154 fuerzas=applied -->
```json
[
  {
    "type": "anchor", "id": "A1", "application": "active",
    "x1": 36, "y1": 28, "x2": 59.382686, "y2": 14.5,
    "tensile_capacity": 100, "direction": "bisector"
  }
]
```

**Pasivo comprimido.** Un clavo vertical pasivo cruza la superficie con `along` de +0,44 (X17 §1.4), más allá de la normal: no
aporta (`compression_ignored`), el FS es el del talud sin refuerzo y el informe trae la nota
`reinforcement_compression_ignored`:

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:0.9851,spencer:0.9841,janbu_corrected:0.9884 fuerzas=compression_ignored avisos=reinforcement_compression_ignored -->
```json
[
  {
    "type": "nail", "id": "N1", "application": "passive",
    "x1": 42, "y1": 31, "x2": 42, "y2": 22,
    "tensile_capacity": 100, "direction": "axial"
  }
]
```

**Activo comprimido.** El mismo clavo, activo, se aplica **con su fuerza completa y axial** (E14m-1): 100 kN hacia
abajo, que empeora el talud (Bishop 0,9601 frente a 0,9851):

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:0.9601,spencer:0.9594,janbu_corrected:0.9675 fuerzas=applied -->
```json
[
  {
    "type": "nail", "id": "N1", "application": "active",
    "x1": 42, "y1": 31, "x2": 42, "y2": 22,
    "tensile_capacity": 100, "direction": "axial"
  }
]
```

#### Un activo comprimido puede subir el FS

Sobre el círculo del ejemplo, un anclaje activo de 100 kN con el eje girado 2° pasada la normal a la base (`along`
= +0,035), centrado en el cruce (40; 26,973), da **más** FS que el talud sin refuerzo, en vez de menos: Bishop 1,0696
frente a 0,9851 y Spencer 1,0679 frente a 0,9841 (R11A-08). La fuerza se aplica completa y axial, y su componente
normal, que confina la base, pesa más que la tangencial mientras `0 < θ < atan(tan φ / F)`. En este círculo, con φ de
19,6°, el FS sigue por encima del que no tiene refuerzo hasta cerca de θ = 20° (Bishop 1,0546 en 5°, 1,0307 en 10° y
1,0072 en 15°; en 20° ya baja a 0,9846).

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.0696,spencer:1.0679 fuerzas=applied -->
```json
[
  {
    "type": "anchor", "id": "A1", "application": "active",
    "x1": 38.3381, "y1": 31.6891, "x2": 41.6619, "y2": 22.2577,
    "tensile_capacity": 100, "direction": "axial"
  }
]
```

Si un activo queda del lado empujado, compruebe su orientación y la carga de bloqueo: el pretensado se supone que no se
relaja.

**Fuera de la masa.** Un anclaje en terreno estable, sin cruces con la superficie, no cambia el FS y trae la nota
`reinforcement_outside_mass`:

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:0.9851,spencer:0.9841,janbu_corrected:0.9884 fuerzas=ninguna avisos=reinforcement_outside_mass -->
```json
[
  {
    "type": "anchor", "id": "A1", "application": "active",
    "x1": 60, "y1": 30, "x2": 66, "y2": 30,
    "tensile_capacity": 100, "direction": "axial"
  }
]
```

### Ejemplo completo: una tablestaca anclada

Una tablestaca anclada es una `sheet_pile` vertical (x = 40, de y = 33 a y = 22, pasiva, 120 kN por metro de muro) más
un `anchor` activo con la cabeza en el muro, (40; 29), y la punta 24 m dentro del macizo, en (64; 22,8). El tirante
tiene `tensile_capacity` y `end1_capacity` de 300 kN, un `spacing` de 2,5 m y un bulbo `bond` de 20 kN/m en los últimos
10 m: el bulbo da 200 kN, que gobierna, y `T(s_c)` es 80 kN por metro de muro.

<!-- ogs-ejemplo nombre=tablestaca-anclada estado=converged fos=bishop:1.5980,spencer:1.5921,morgenstern_price:1.5923,janbu_simplified:1.5089,janbu_corrected:1.5777 fuerzas=applied,applied avisos=structural_checks_not_covered -->
```json
{
  "format": "opengeoslide",
  "version": "0.4",
  "meta": { "id": "ejemplo-tablestaca-anclada", "title": "ACADS 1(a) con una tablestaca anclada" },
  "units": "SI",
  "materials": [
    { "id": "suelo", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6 }
  ],
  "regions": [
    { "material": "suelo", "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }
  ],
  "reinforcements": [
    {
      "type": "sheet_pile", "id": "tablestaca", "application": "passive",
      "x1": 40, "y1": 33, "x2": 40, "y2": 22,
      "force": 120, "direction": "angle", "angle": 0
    },
    {
      "type": "anchor", "id": "tirante", "application": "active",
      "x1": 40, "y1": 29, "x2": 64, "y2": 22.8,
      "tensile_capacity": 300, "end1_capacity": 300, "spacing": 2.5, "direction": "axial",
      "pullout": { "model": "bond", "strength": 20, "bonded_length": 10 }
    }
  ],
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "tolerance": 1e-5,
    "surface": { "type": "circle", "xc": 29.54334963719809, "yc": 53.63784815923435, "r": 28.641487934160704 }
  }
}
```

Cada elemento aporta su fuerza en su cruce. Con Bishop, el talud sin refuerzos da 0,9851; con solo la tablestaca,
1,3120; con solo el tirante, 1,2191; y con los dos, 1,5980. Los dos bloques siguientes sustituyen a `reinforcements`
del ejemplo y dan esos FS parciales:

<!-- ogs-fragmento base=tablestaca-anclada ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.3120,spencer:1.3083,janbu_corrected:1.3037 fuerzas=applied avisos=structural_checks_not_covered -->
```json
[
  {
    "type": "sheet_pile", "id": "tablestaca", "application": "passive",
    "x1": 40, "y1": 33, "x2": 40, "y2": 22,
    "force": 120, "direction": "angle", "angle": 0
  }
]
```

<!-- ogs-fragmento base=tablestaca-anclada ruta=reinforcements esperado=ok esquema=acepta estado=converged fos=bishop:1.2191,spencer:1.2161,janbu_corrected:1.2156 fuerzas=applied -->
```json
[
  {
    "type": "anchor", "id": "tirante", "application": "active",
    "x1": 40, "y1": 29, "x2": 64, "y2": 22.8,
    "tensile_capacity": 300, "end1_capacity": 300, "spacing": 2.5, "direction": "axial",
    "pullout": { "model": "bond", "strength": 20, "bonded_length": 10 }
  }
]
```

**Esto es estabilidad global, no el diseño de un muro.** El FS incluye las dos fuerzas en el equilibrio de la masa que
desliza. La tablestaca de este ejemplo tiene fuerza dada: OpenGeoSlide no comprueba que el perfil resista esa fuerza,
ni que su empotramiento, el momento flector, la deflexión, el tirante ni el bulbo cumplan las comprobaciones de un
muro anclado. Esa verificación es del proyectista.

### El informe: `reinforcement_forces`

Cada `MethodResult` converged trae `reinforcement_forces`, que se omite si está vacío. Se emite solo para los métodos
convergidos y sobre la **superficie final**, no para cada candidato de una búsqueda. El de la tablestaca anclada:

```json
"reinforcement_forces": [
  { "id": "tablestaca", "crossing": 0, "x": 40.0, "y": 26.9734, "station": 6.0266,
    "available": 120.0, "fx": 120.0, "fy": 0.0, "application": "passive", "status": "applied" },
  { "id": "tirante", "crossing": 0, "x": 42.8355, "y": 28.2675, "station": 2.9286,
    "available": 80.0, "fx": 77.4571, "fy": -20.0098, "application": "active", "status": "applied" }
]
```

| Campo | Significado |
|---|---|
| `id`, `crossing` | El refuerzo y el índice del cruce (un elemento que cruza dos veces da dos entradas) |
| `x`, `y`, `station` | El cruce y su estación `s_c` desde la cabeza |
| `available` | `T(s_c)` por metro (el tirante: 200/2,5 = 80), o la fuerza del pilote por metro de muro |
| `fx`, `fy` | La fuerza **aplicada** por metro, en coordenadas del modelo (y hacia arriba). En un pasivo es la fuerza disponible, **antes de dividir por F**: se moviliza dividida por F |
| `application` | `active` o `passive` |
| `status` | Ver la tabla siguiente |
| `soil_force`, `governs`, `arm` | Solo en un pilote con `lateral_pressure` ([Ito-Matsui](#la-salida-de-ito-matsui)); se omiten en los demás |

| `status` | Cuándo |
|---|---|
| `applied` | La fuerza actúa sobre la dovela del cruce |
| `outside_mass` | El cruce cae en el aire o en un bloque descartado por truncamiento |
| `compression_ignored` | Un pasivo de tracción con `along ≥ cos 88°` |
| `no_capacity` | `T(s_c) = 0` (el caso típico es el tramo libre de un tirante sin `end1_capacity`). No emite nota |

**Notas nuevas** del bloque (informativas; entran en la lista E6 de `briefs/00_CONTRATOS.md` y en
`apps/web/src/engine/warnings.ts`):

| Código | Cuándo |
|---|---|
| `reinforcement_outside_mass` | Algún refuerzo no tiene cruces con la superficie, o todos sus cruces quedan fuera de la masa |
| `reinforcement_compression_ignored` | Algún cruce queda en `compression_ignored` |
| `reinforcement_active_compression` | Un refuerzo **activo** se aplica con su fuerza aunque el deslizamiento lo comprimiría (`along > 0`). Nota informativa: «Un refuerzo activo se aplica con su fuerza aunque el deslizamiento lo comprimiría; en suelos con fricción esa fuerza puede aumentar el FS. Verifique la orientación y la carga de bloqueo.» |
| `structural_checks_not_covered` | Hay un `pile` o una `sheet_pile` en el modelo, lo crucen o no |

### Rechazos de los refuerzos

El motor responde `InvalidModel`, con la **ruta JSON** del campo (código de salida 2). Cada bloque sustituye a
`reinforcements` en el ejemplo del anclaje:

| Caso | Mensaje del motor | ¿Lo rechaza el esquema? |
|---|---|---|
| `coverage` fuera de (0, 1] | `reinforcements[0].pullout.coverage debe estar en (0, 1], no 1.5` | sí |
| `location` en un pilote | ``unknown field `location` `` (campo desconocido) | sí |
| `angle` con `direction: "tangent"` | `reinforcements[0].angle solo se admite con direction "angle", no con "tangent"` | sí |
| `direction: "angle"` sin `angle` | `reinforcements[0].angle es obligatorio con direction "angle"` | sí |
| sin `application` | ``missing field `application` `` | sí |
| `spacing` igual a 0 | `reinforcements[0].spacing debe ser finito y mayor que 0, no 0` | sí |
| `tensile_capacity` negativa | `reinforcements[0].tensile_capacity debe ser finito y mayor o igual que 0, no -5` | sí |
| `friction_angle` igual a 90 | `reinforcements[0].pullout.friction_angle debe estar en [0, 90) grados, no 90` | sí |
| `spacing` en una `sheet_pile` | ``unknown field `spacing` `` | sí |
| `id` repetido | `reinforcements[1].id: el id 'N1' está repetido` | no (solo el motor) |
| tablestaca inclinada | `reinforcements[0].x2 debe ser igual a x1 (la tablestaca es vertical), no 41 frente a 40` | no (solo el motor) |
| `bonded_length` mayor que `L` | `reinforcements[0].pullout.bonded_length debe ser menor o igual que la longitud del elemento 27, no 40` | no (solo el motor) |
| longitud 0 | `reinforcements[0] tiene longitud 0: (x1, y1) y (x2, y2) coinciden` | no (solo el motor) |

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:reinforcements[0].pullout.coverage~debe~estar~en~(0,~1],~no~1.5 esquema=rechaza -->
```json
[
  {
    "type": "geosynthetic", "id": "G1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 60, "direction": "tangent",
    "pullout": { "model": "interface", "adhesion": 10, "friction_angle": 20, "coverage": 1.5 }
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:unknown~field~`location` esquema=rechaza -->
```json
[
  {
    "type": "pile", "id": "P1", "application": "active",
    "x1": 40, "y1": 33, "x2": 40, "y2": 22,
    "force": 60, "direction": "angle", "angle": 0, "location": "centroid"
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:reinforcements[0].angle~solo~se~admite~con~direction~"angle" esquema=rechaza -->
```json
[
  {
    "type": "pile", "id": "P1", "application": "active",
    "x1": 40, "y1": 33, "x2": 40, "y2": 22,
    "force": 60, "direction": "tangent", "angle": 10
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:reinforcements[0].angle~es~obligatorio~con~direction~"angle" esquema=rechaza -->
```json
[
  {
    "type": "pile", "id": "P1", "application": "active",
    "x1": 40, "y1": 33, "x2": 40, "y2": 22,
    "force": 60, "direction": "angle"
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:missing~field~`application` esquema=rechaza -->
```json
[
  {
    "type": "nail", "id": "N1",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 100, "direction": "axial"
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:reinforcements[0].spacing~debe~ser~finito~y~mayor~que~0 esquema=rechaza -->
```json
[
  {
    "type": "nail", "id": "N1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 100, "spacing": 0, "direction": "axial"
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:reinforcements[0].pullout.friction_angle~debe~estar~en~[0,~90)~grados esquema=rechaza -->
```json
[
  {
    "type": "geosynthetic", "id": "G1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 60, "direction": "axial",
    "pullout": { "model": "interface", "adhesion": 1, "friction_angle": 90, "coverage": 1 }
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:unknown~field~`spacing` esquema=rechaza -->
```json
[
  {
    "type": "sheet_pile", "id": "S1", "application": "active",
    "x1": 40, "y1": 33, "x2": 40, "y2": 22,
    "force": 120, "spacing": 2, "direction": "tangent"
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:reinforcements[1].id:~el~id~'N1'~está~repetido esquema=acepta -->
```json
[
  {
    "type": "nail", "id": "N1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 100, "direction": "axial"
  },
  {
    "type": "nail", "id": "N1", "application": "passive",
    "x1": 52, "y1": 26, "x2": 25, "y2": 26,
    "tensile_capacity": 100, "direction": "axial"
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:debe~ser~igual~a~x1~(la~tablestaca~es~vertical) esquema=acepta -->
```json
[
  {
    "type": "sheet_pile", "id": "S1", "application": "active",
    "x1": 40, "y1": 33, "x2": 41, "y2": 22,
    "force": 120, "direction": "tangent"
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:pullout.bonded_length~debe~ser~menor~o~igual~que~la~longitud~del~elemento esquema=acepta -->
```json
[
  {
    "type": "nail", "id": "N1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 25, "y2": 28,
    "tensile_capacity": 100, "direction": "axial",
    "pullout": { "model": "bond", "strength": 20, "bonded_length": 40 }
  }
]
```

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=reinforcements esperado=error:tiene~longitud~0 esquema=acepta -->
```json
[
  {
    "type": "nail", "id": "N1", "application": "passive",
    "x1": 52, "y1": 28, "x2": 52, "y2": 28,
    "tensile_capacity": 100, "direction": "axial"
  }
]
```

Con `version` menor que 0.4, el motor rechaza el uso de `reinforcements` (el esquema también). Este bloque cambia
`version` a `"0.3"` en el ejemplo del anclaje:

<!-- ogs-fragmento base=refuerzos-ancla-activa ruta=version esperado=error:reinforcements~requiere~version~"0.4" esquema=rechaza -->
```json
"0.3"
```

## Pilotes con presión de suelo de Ito-Matsui (v0.5)

Un `pile` puede llevar, en lugar de una `force` dada, la fuerza que el suelo **entre pilotes** ejerce sobre la fila, según
Ito y Matsui (1975), *Soils and Foundations* 15(4):43-59 (ecuaciones 13, 14 y 23). El campo es
`lateral_pressure`, solo existe en la versión `"0.5"` y reemplaza a `force`. Es la misma ruta que usan los casos
V013b a V013e (Cai y Ugai, 2000). **Es una estimación de la presión del suelo sobre un pilote rígido y vertical, no el
diseño del pilote** ([límites](limitaciones.md#pilotes-de-ito-matsui-e15i-qué-hace-y-qué-no)).

```json
{ "type": "pile", "id": "P1", "x1": 17.5, "y1": 5.0, "x2": 17.5, "y2": -10.0, "spacing": 2.4,
  "application": "passive", "direction": "angle", "angle": 0,
  "lateral_pressure": { "model": "ito_matsui", "diameter": 0.8, "location": "centroid" },
  "capacity": { "shear": 150.0, "moment": 250.0 } }
```

### Campos y validación

| Campo | Regla |
|---|---|
| `force` / `lateral_pressure` | **Exactamente uno** de los dos: `force` pasa a ser opcional en el pilote, y con los dos o con ninguno el motor rechaza el documento |
| `lateral_pressure.model` | Solo `"ito_matsui"` |
| `lateral_pressure.diameter` | Número finito > 0, en la unidad de longitud del modelo |
| `lateral_pressure.location` | **Obligatorio**, `"centroid"` o `"slip_surface"` ([punto de aplicación](#el-punto-de-aplicación-location)); no tiene valor por defecto, y la web propone `"centroid"` |
| `capacity` | Opcional, solo junto con `lateral_pressure`. Lleva `shear` (fuerza de corte por pilote), `moment` (momento por pilote) o ambos, no puede ir vacío y cada valor es finito y > 0 |
| `spacing` | Ahora **debe ser mayor que `diameter`** (distancia de eje a eje). Un `spacing` omitido vale 1 en la unidad de longitud del modelo, así que con `diameter ≥ 1` hay que escribirlo |
| geometría | El pilote es **vertical**: `\|x2 − x1\| ≤ 1e-9·L` |
| `application`, `direction` | Siguen siendo obligatorios. Una presión de suelo sobre un pilote vertical es horizontal: `"direction": "angle"` con `"angle": 0` (la dirección es plana, como en los demás pilotes) |

- **Los campos del objeto** rechazan campos desconocidos (`deny_unknown_fields`).
- **Con ruta JSON.** Los errores de valor llevan la ruta del campo, por ejemplo
  `reinforcements[0].lateral_pressure.diameter debe ser finito y mayor que 0, no 0`.
- **Sin ruta.** Un `model` o un `location` con un valor que no es de la enumeración, y un `location` ausente, los da el
  **deserializador**, no la validación, y el mensaje no trae ruta: ``unknown variant `base`, expected `centroid` or
  `slip_surface` ``. El esquema los rechaza también. La web los valida antes y da la ruta.
- **Versión.** `lateral_pressure` o `capacity` exigen `"0.5"`: con una versión menor, el error es
  `InvalidModel: lateral_pressure requiere version "0.5"`. Con `reinforcements` en una versión anterior a la 0.4 el error
  sigue siendo el de los refuerzos.
- `sheet_pile` no tiene `lateral_pressure` ni `capacity`.

### La presión y la fuerza

Por pilote y por unidad de profundidad, `p(z) = c·A1 + σ′v·A2`, con `S = spacing`, `d = diameter` y `D2 = S − d`:

- **Con φ > 0** (ecuaciones 13 y 14 del artículo): `Nφ = tan²(45° + φ/2)` y `X = √Nφ·tan φ + Nφ − 1`.
- **Con φ = 0** (ecuación 23), es decir con un material `undrained` o con φ < 0,01°: la sobrecarga es la tensión
  **total** `σv`, porque los parámetros no drenados son de tensión total. Con `strength_gradient`, `c` es `Su(y)` en
  cada punto.
- **Piso de φ = 0.** Los coeficientes se toman como `A = max(A_cφ, A_φ=0)`. **No viene del artículo**: es la regla de
  cSlope y de XSLOPE. Hace que la fuerza no baje al subir φ, y solo actúa con S/D ≥ 8.
- **Integración.** Sobre la vertical del pilote, desde `z_top = max(0, terreno − y_cabeza)` hasta el cruce
  `zf = terreno − y_cruce`, con la regla del punto medio y un paso de 0,05 m (o su equivalente en pies). En cada punto
  se toman el material, `c` y `φ` de ese punto. El perfil se calcula una vez por análisis. Si `zf ≤ z_top`, la fuerza vale 0.
- **`σ′v` y la precedencia de `ru` (E15l-12).** `σv` se integra desde el terreno con `γ`, o con `γsat` bajo la piezométrica
  (como lo hace el cortador para ese material), y suma el agua embalsada sobre el terreno. Sin `ru`, `σ′v = σv − u`, con
  `u = γw·max(0, piezométrica − y)`; en un material con `ru`, `σ′v = σv − ru·σ_suelo`, **sin** restar la `u` de la
  piezométrica, como el rebanado y el arrancamiento `interface`. Las **cargas de superficie no entran** en `σv`, como en
  cSlope. En la fila X22-S16 (`ru` = 0,2 y piezométrica), la diferencia con el oráculo es de 0,0185 % en Bishop y de 0,026 %
  o menos en los cinco métodos, y la fuerza por metro difiere 0,041 %; antes de E15l-12, de −1,88 % a −1,97 % y −10,2 %.
- **Fuerza por pilote.** `F = min(∫p dz, shear, moment/L_m)`, con `L_m = ∫(zf − z)·p dz / ∫p dz`, el brazo de la
  resultante sobre el cruce. Es un **mínimo**, no una elección. La fuerza que entra en el equilibrio es `F/spacing`
  por metro.
- **Activo o pasivo.** Valen las reglas de [Fuerza activa y pasiva](#fuerza-activa-y-pasiva): lo publicado es
  **pasivo** y la fuerza se divide por F.

#### El punto de aplicación: `location`

- `"centroid"`: la fuerza actúa sobre la vertical del pilote a `L_m` **por encima** del cruce (Cai y Ugai, 2000,
  ecuación 9; es el valor por defecto de cSlope).
- `"slip_surface"`: actúa en el cruce.

La posición solo importa en los métodos con ecuación de momentos: con Janbu (simplificado y corregido) las dos dan el
mismo FS.

### La salida de Ito-Matsui

Cada cruce de un pilote con `lateral_pressure` agrega tres campos a su entrada de
[`reinforcement_forces`](#el-informe-reinforcement_forces). Se omiten en un pilote con `force`, de modo que su salida es
idéntica byte a byte:

| Campo | Significado |
|---|---|
| `soil_force` | Fuerza del suelo **por metro**, `∫p dz/spacing`, antes del tope de `capacity` |
| `governs` | Qué fija `available`: `"soil"`, `"shear"` o `"bending"` |
| `arm` | `L_m`, el brazo de la resultante sobre el cruce, en la unidad de longitud |

`available` y `fx` son la fuerza ya acotada, por metro.

**Perfil no finito (E15l-11).** Las ecuaciones 13 y 14 desbordan cuando S/D se acerca a 1. Si un nodo del perfil (`p`, `F` o
`Q`) no es finito, el análisis termina antes de resolver con `InvalidModel: reinforcements[i].lateral_pressure: la presión
de Ito-Matsui no es finita con S/D = … y φ = …° (las ecuaciones 13 y 14 desbordan cuando S/D se acerca a 1); aumente
spacing`. La salida nunca lleva `NaN` ni `∞`. Con φ = 35°, S/D = 1,00125 y `capacity` (`docs/fase3/r12/repro/a02_fixed.json`) el
mensaje sale con `S/D = 1.00125 y φ = 35°`; antes, Bishop daba `invalid` y los otros tres métodos `not_converged`.

**Aviso `ito_matsui_spacing_range`.** Se emite si algún pilote con `lateral_pressure` tiene `S/D < 2` o `S/D > 8`, cruce o no la
superficie: «Pilote Ito-Matsui con S/D = … fuera de 2 a 8: la fórmula pierde validez (sobrestima la fuerza con S/D
pequeño y la subestima con S/D grande; Ukritchon y Keawsawasvong 2017). Revise el espaciamiento.» Cada pilote con
`lateral_pressure` lleva además la nota `structural_checks_not_covered`.

### Ejemplo: el talud de Cai y Ugai con un pilote

El talud de V013c (10 m de altura, 1,5H:1V; suelo con c = 10 kPa, φ = 20°, γ = 20 kN/m³) con el círculo crítico de la
búsqueda de Bishop fijado. El pilote de 0,8 m de diámetro está a 2,4 m de eje a eje (S/D = 3), con la cabeza en el
terreno, en x = 17,5. Sin el pilote, el mismo círculo da Bishop 1,1691. La fuerza del suelo por metro en el cruce es
117,92 kN/m, con un brazo de 1,2238 m.

<!-- ogs-ejemplo nombre=ito-matsui-centroide estado=converged fos=bishop:1.4373,spencer:1.4339,morgenstern_price:1.4339,janbu_simplified:1.3844,janbu_corrected:1.4452 fuerzas=applied avisos=structural_checks_not_covered cruce=soil_force:117.9241,governs:soil,arm:1.2238 -->
```json
{
  "format": "opengeoslide",
  "version": "0.5",
  "meta": { "id": "ejemplo-ito-matsui", "title": "Talud de Cai y Ugai con un pilote de Ito-Matsui" },
  "units": "SI",
  "materials": [
    { "id": "suelo", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 10.0, "friction_angle": 20.0 }
  ],
  "regions": [
    { "material": "suelo", "polygon": [[0, -10], [0, 0], [10, 0], [25, 10], [35, 10], [35, -10]] }
  ],
  "reinforcements": [
    {
      "type": "pile", "id": "P1", "application": "passive",
      "x1": 17.5, "y1": 5.0, "x2": 17.5, "y2": -10.0, "spacing": 2.4,
      "direction": "angle", "angle": 0,
      "lateral_pressure": { "model": "ito_matsui", "diameter": 0.8, "location": "centroid" }
    }
  ],
  "slope": { "direction": "auto" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "tolerance": 1e-5,
    "surface": { "type": "circle", "xc": 7.464496793583992, "yc": 26.311206196419032, "r": 26.43308855461703 }
  }
}
```

La entrada del informe, con Bishop, trae los tres campos nuevos:

```json
{ "id": "P1", "crossing": 0, "x": 17.5, "y": 1.8572, "station": 3.1428, "available": 117.9241,
  "fx": 117.9241, "fy": 0.0, "application": "passive", "status": "applied",
  "soil_force": 117.9241, "governs": "soil", "arm": 1.2238 }
```

**Con `location: "slip_surface"`** la fuerza es la misma, pero actúa en el cruce y no a 1,2238 m sobre él, con el
brazo más largo respecto del centro del círculo: el FS **sube** en Bishop, Spencer y Morgenstern-Price (1,4511, 1,4468 y
1,4468) y **no cambia** en Janbu (1,3844 y 1,4452):

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.lateral_pressure.location esperado=ok esquema=acepta estado=converged fos=bishop:1.4511,spencer:1.4468,morgenstern_price:1.4468,janbu_simplified:1.3844,janbu_corrected:1.4452 cruce=soil_force:117.9241,governs:soil,arm:1.2238 -->
```json
"slip_surface"
```

**Con una `capacity` que gobierna por corte.** La fuerza del suelo por pilote es 117,92·2,4 = 283,0 kN. Con un corte de
150 kN por pilote, `available` vale 150/2,4 = 62,5 kN/m, `governs` es `"shear"` y el FS baja de 1,4373 a 1,3129 en
Bishop. `soil_force` sigue siendo 117,92: es la fuerza antes del tope.

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.capacity esperado=ok esquema=acepta estado=converged fos=bishop:1.3129,spencer:1.3102,morgenstern_price:1.3101,janbu_simplified:1.2666,janbu_corrected:1.3222 fuerzas=applied cruce=soil_force:117.9241,governs:shear,arm:1.2238 -->
```json
{ "shear": 150.0 }
```

**Con una `capacity` de momento.** Con 200 kN·m por pilote, la fuerza admisible por flexión es `moment/L_m` =
200/1,2238 = 163,4 kN por pilote, o 68,10 kN/m, y `governs` es `"bending"` (Bishop 1,3256):

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.capacity esperado=ok esquema=acepta estado=converged fos=bishop:1.3256,spencer:1.3228,morgenstern_price:1.3227,janbu_simplified:1.2786,janbu_corrected:1.3347 fuerzas=applied cruce=soil_force:117.9241,governs:bending,arm:1.2238 -->
```json
{ "moment": 200.0 }
```

**Con un espaciamiento fuera de 2 a 8 veces el diámetro.** Con `spacing = 1,2` (S/D = 1,5), el modelo es válido pero la
fórmula pierde validez: sobrestima la fuerza (Bishop 3,2864) y el motor emite el aviso `ito_matsui_spacing_range`:

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.spacing esperado=ok esquema=acepta estado=converged fos=bishop:3.2864 avisos=ito_matsui_spacing_range -->
```json
1.2
```

### Rechazos

Cada bloque cambia un campo del ejemplo `ito-matsui-centroide`. Con `force` y `lateral_pressure` a la vez:

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.force esperado=error:reinforcements[0]:~force~y~lateral_pressure~se~excluyen esquema=rechaza -->
```json
50.0
```

Con un `spacing` que no supera el diámetro:

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.spacing esperado=error:reinforcements[0].spacing~debe~ser~mayor~que~lateral_pressure.diameter~0.8,~no~0.8 esquema=acepta -->
```json
0.8
```

Con un `spacing` apenas mayor que el diámetro (S/D = 1,000125), el perfil de presión no es finito (E15l-11):

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.spacing esperado=error:la~presión~de~Ito-Matsui~no~es~finita esquema=acepta -->
```json
0.8001
```

Con un pilote inclinado:

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.x2 esperado=error:reinforcements[0].x2~debe~ser~igual~a~x1~(lateral_pressure~exige~un~pilote~vertical) esquema=acepta -->
```json
18.5
```

Con una `capacity` sin campos:

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.capacity esperado=error:reinforcements[0].capacity~debe~tener~shear,~moment~o~ambos esquema=rechaza -->
```json
{}
```

Con una `location` que no existe, el error lo da el deserializador y **no lleva ruta**:

<!-- ogs-fragmento base=ito-matsui-centroide ruta=reinforcements.0.lateral_pressure.location esperado=error:unknown~variant~`base`,~expected~`centroid`~or~`slip_surface` esquema=rechaza -->
```json
"base"
```

Con `version` `"0.4"`:

<!-- ogs-fragmento base=ito-matsui-centroide ruta=version esperado=error:lateral_pressure~requiere~version~"0.5" esquema=rechaza -->
```json
"0.4"
```

## Agua embalsada (todas las versiones)

Cuando la línea piezométrica pasa **sobre el terreno** (un embalse al pie del talud, un río, una presa), el motor
incluye el agua libre **sin ningún campo nuevo y en todas las versiones del formato**, como hacen Slide2, SLOPE/W y
cSlope: el agua entre la piezométrica y el terreno carga las dovelas con su peso y con su empuje. Antes de la v0.5
(hasta la 0.3.0), el motor contaba la presión de poros con la carga completa, pero ni el peso ni el empuje del agua, y el
FS salía muy bajo.

Las convenciones (E15c):

- **Región.** El agua libre es la región entre la piezométrica y el terreno donde `piezométrica > terreno`. Abarca
  **todo el modelo**, no solo la masa de la superficie evaluada.
- **Peso.** Por dovela y por tramo recto del terreno, partido en los vértices del terreno y de la piezométrica y en
  sus cruces: `V = γw·∫h dx`, con `h` la altura de agua sobre el terreno. Es vertical, hacia abajo, y actúa en la
  parte superior de la dovela.
- **Empuje.** `H = γw·∫h·y′ dx`, con `y′` la pendiente del terreno: horizontal, igual a la pendiente por el peso, y
  tomado en el sentido del deslizamiento. Los momentos de `V` y `H` se calculan exactos, con Gauss de 3 puntos.
- **Cara de presa.** Si el terreno tiene un paramento vertical bajo el agua, su empuje es
  `½·γw·[(yw − ya)² − (yw − yb)²]`: horizontal, en el centroide de la presión y hacia el lado del suelo. Solo cuenta la
  parte sobre la superficie de deslizamiento (`ya` es el mayor entre el pie y la base en la cara, `yb` el menor entre
  el nivel del agua y la cabeza) y lo recibe la dovela cuyo borde es el paramento, del lado alto.
- **Presión de poros en la base.** Vale `γw·max(0, piezométrica − y_base)` en el punto medio de la base, sin recortar
  al terreno, como antes.
- **Sin sismo.** `kh` y `kv` no actúan sobre el agua: ni `kh·V` ni `kv·V`.
- **Material con `ru`.** `ru` sigue reemplazando a la piezométrica, con `u = ru·(W + V)/b`: `W` es el peso del suelo
  de la dovela y `V` el del agua embalsada que tiene encima, **sin** cargas externas ni sismo. El agua embalsada sigue
  cargando la dovela con su peso y su empuje. Esta regla es la de Slide2 y no se puede comparar con el oráculo
  ([Limitaciones](limitaciones.md#agua-embalsada-con-ru-sin-oráculo)). El `σ′v` del arrancamiento `interface` de un
  material con `ru` **no** cuenta el agua libre (E14o-4), de modo que con refuerzos no hay doble conteo.
- **γw** es `water.unit_weight`. Si falta, vale 9,81 kN/m³ en `SI` y, en `imperial`, el resultado de convertir 9,81 kN/m³
  con el mismo factor que usa la web (alrededor de 62,45 pcf) (E15l-6); rige para la piezométrica, el agua embalsada y el
  agua de la grieta. En `imperial` y sin `water.unit_weight`, el motor emite el aviso `water_unit_weight_default` (E15m-6;
  [tercera excepción a la identidad con la v0.3.0](limitaciones.md#tercera-excepción-a-la-identidad-con-la-v030-γw-por-defecto-en-imperial-e15l-6-e15m-6)). La web escribe `water.unit_weight` de forma explícita al convertir unidades
  ([Limitaciones](limitaciones.md#avisos-geotécnicos-de-la-aplicación)). Medido con una grieta de 2 m con agua y sin
  `water`: en `imperial`, Bishop da 1,69865, igual que en `SI`, y `Pw` = 1344,40 lbf/ft (γw = 62,449 pcf); antes daba 1,71248 y
  211,19 lbf/ft.
- **Profundidad bajo la tolerancia.** Una profundidad de agua menor o igual que `1e-9·escala` (la tolerancia del
  modelo) se toma como 0: una piezométrica que **toca** el terreno, como la freática que termina en el talud, no añade
  términos.
- **El aviso `water_above_ground`** se conserva con el mismo nombre, como **nota informativa**: «La piezométrica queda
  sobre el terreno: el agua embalsada se incluye con su peso y su empuje horizontal (sin sismo).»

### Ejemplo: un embalse al pie

ACADS 1(a) (V047a) con el círculo fijo de su búsqueda y 2 m de agua sobre el banco del pie: la piezométrica es
horizontal en y = 27 y toca el talud en x = 34. El ejemplo declara la versión `"0.3"` a propósito: el agua embalsada no
depende de la versión.

<!-- ogs-ejemplo nombre=embalse-al-pie estado=converged fos=bishop:0.9392,spencer:0.9387,morgenstern_price:0.9386,janbu_simplified:0.9038,janbu_corrected:0.9451 avisos=water_above_ground,truncated_mass grieta=ninguna -->
```json
{
  "format": "opengeoslide",
  "version": "0.3",
  "meta": { "id": "ejemplo-embalse", "title": "ACADS 1(a) con 2 m de agua al pie" },
  "units": "SI",
  "materials": [
    { "id": "suelo", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6 }
  ],
  "regions": [
    { "material": "suelo", "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }
  ],
  "water": { "unit_weight": 9.81, "piezometric_line": [[20, 27], [70, 27]] },
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "tolerance": 1e-5,
    "surface": { "type": "circle", "xc": 29.54334963719809, "yc": 53.63784815923435, "r": 28.641487934160704 }
  }
}
```

Medido con `ogs analyze` (las cifras son FS a 4 decimales):

| Método | Sin agua | Con 2 m de agua, v0.3.0 (sin peso ni empuje) | Con 2 m de agua, ahora |
|---|---:|---:|---:|
| Bishop | 0,9851 | 0,8481 | 0,9392 |
| Spencer | 0,9841 | 0,8475 | 0,9387 |
| Morgenstern-Price | 0,9841 | 0,8476 | 0,9386 |
| Janbu simplificado | 0,9453 | 0,8260 | 0,9038 |
| Janbu corregido | 0,9884 | 0,8637 | 0,9451 |

El agua sobre el pie **baja** el FS respecto del talud seco (0,9851 a 0,9392 en Bishop; el efecto neto de la presión de
poros en la base, del peso y del empuje del agua), pero menos que antes, cuando solo contaba la presión de poros. En la versión 0.3.0 este modelo traía
además la nota `negative_effective_normal`; ahora ya no la trae. La nota `water_above_ground` sigue en los cinco
métodos.

El mismo modelo con `"version": "0.5"` da las mismas cifras:

<!-- ogs-fragmento base=embalse-al-pie ruta=version esperado=ok esquema=acepta estado=converged fos=bishop:0.9392,spencer:0.9387,morgenstern_price:0.9386,janbu_simplified:0.9038,janbu_corrected:0.9451 avisos=water_above_ground grieta=ninguna -->
```json
"0.5"
```

Una piezométrica que no sube sobre el terreno no agrega ningún término: la salida es la de la v0.3.0, byte a byte.

## Grieta de tracción (v0.5)

`analysis.tension_crack` agrega una grieta vertical de tracción en la coronación, seca o con agua. Exige
`"version": "0.5"`. La grieta **trunca cada superficie**: el motor la ubica sobre esa superficie, quita la masa que
queda del lado de la cresta y deja una cara vertical sin resistencia.

```json
"analysis": { "tension_crack": { "depth": 2.0, "water_fill": 1.0 } }
```

| Campo | Significado | Rango |
|---|---|---|
| `depth` | profundidad de la grieta, en la unidad de longitud del modelo, o la cadena `"auto"` | número finito > 0, o `"auto"` |
| `water_fill` | fracción de la grieta llena de agua: 0 = seca, 1 = llena. **Obligatoria, sin valor por defecto** | en [0, 1] |

- **Solo un objeto**, no una lista, y **sin campo de posición**: la `x` de la grieta sale de la superficie y de la
  profundidad.
- **Posición (G1).** `x_c` es el primer punto, desde la entrada del lado de la cresta, donde
  `terreno(x) − base(x) ≥ profundidad`: un barrido de 200 pasos seguido de bisección. Si la superficie **nunca** llega
  a esa profundidad, no tiene masa: en una superficie fija es `NoValidSurface: tension_crack_not_reached` (con un
  mensaje que lo explica), y en una búsqueda el candidato se descarta (G9).
- **Masa (G2).** Se quitan todas las dovelas del lado de la cresta de `x_c`, y esa masa **no** se conserva como carga.
  La masa termina en una cara vertical. Las comprobaciones de los extremos del bloque (que el arco no salga del modelo,
  la tangente vertical sobre el terreno) se aplican a la **masa truncada**, cuyo extremo de la cresta es
  `(x_c, base(x_c))`.
- **Agua en la grieta (G3).** `Pw = ½·γw·hw²`, con `hw = profundidad·water_fill`. Es horizontal, va **en el sentido del
  deslizamiento** y actúa a `base(x_c) + hw/3`, sobre la dovela adyacente a la cara. Con `water_fill = 0`, `Pw` vale 0.
  No hace falta piezométrica: la grieta usa `water.unit_weight` si está y, si no, el γw del modelo (9,81 en SI). El agua
  de la grieta no cambia la presión de poros de la base ni pesa, y la cara no tiene resistencia (G4). El sismo no actúa
  sobre `Pw` (E7).
- **Profundidad automática (G6).** Con `"auto"`, la profundidad de Rankine, en cada `x`:
  `z(x) = max(0, 2c/(γ·tan(45° − φ/2)) − q/γ)`.
  - `c`, `φ` y `γ` son los del material **bajo el terreno en `x`**, y se recalculan en cada `x`. En un material
    **no drenado**, `c` es Su en ese punto y `φ` = 0, de modo que `z = 2·Su/γ` (G7).
  - `q` suma las sobrecargas `udl` que cubren `x` y la columna de agua embalsada en `x`, `γw·(piezo − terreno)`.
  - Si `z` vale 0 en la entrada (por ejemplo, `c = 0`), no se corta nada: el informe trae la grieta con
    `depth = 0` y `water_force = 0`, y el FS es el de la superficie sin grieta.
- **Profundidad sobre una discontinuidad de `d(x)` (E15m-15, revisa E15l-2).** La profundidad y el agua de la grieta
  salen de `d(x_c)`, en el `x_c` donde termina la bisección: `water_height = water_fill·d(x_c)`. Es la convención de
  cSlope y la de antes de R12. Vale para `"auto"` (la de Rankine en `x_c`) y para una profundidad numérica (la suya). Una
  carga `udl` o un cambio lateral de material hacen saltar `d(x)` en su borde, y entonces la cara que corta la
  superficie, `terreno(x_c) − base(x_c)`, no coincide con `depth`: el informe agrega `tension_crack.face_height` con esa
  cara (véase [La salida](#la-salida)). Si esa cara no pasa de la tolerancia, no hay grieta y no se trunca la masa. Con
  una `udl` de 100 kN/m sobre la cresta (el ejemplo `grieta-udl-automatica`, más abajo), la grieta cae en el borde de la
  carga y la profundidad de Rankine bajo ella es 0: el informe trae `depth` 0, `water_force` 0 y `face_height` 1,7827
  (Bishop 1,102248; cSlope 1,102311). E15l-2 había tomado la cara cortada como profundidad (`depth` 1,7827 y `Pw`
  15,5885, Bishop 1,095348); E15m-15 la revisó tras comparar con cSlope, que se aparta 0,63 % de esa regla. Con un
  escalón del terreno en `x = 5` (`docs/fase3/r13/repro/a03_escalon_auto.json`, `"auto"`), `depth` 2,61614, `water_force`
  33,57 y `face_height` 4,97068 (Bishop 1,862343; cSlope 1,862416); con `depth` 2 (`a03_escalon_fija.json`), `depth` 2,
  `water_force` 19,62 y `face_height` 4,97068 (Bishop 1,882066; cSlope 1,882138).
- **No hay tope de profundidad** por la altura del talud (G8): una grieta más profunda que el talud es un dato suyo.
- **Búsqueda (G9).** Un candidato que no alcanza la grieta **se descarta**, y si se descartan todos, `NoValidSurface`. Si
  al menos uno se descartó por esa causa, el mensaje termina en `({e} evaluadas, 0 válidas; {k} no alcanzan la grieta de
  tracción, tension_crack_not_reached)` (E15l-7); con k = 0, el mensaje es el de siempre. Con `depth` 40 y una búsqueda circular de
  entrada y salida en el talud de `a01_ltr.json`, el mensaje termina en `(7400 evaluadas, 0 válidas; 7397 no alcanzan la
  grieta de tracción, tension_crack_not_reached)`.
- **Polilíneas.** El truncado se aplica después del ajuste de la polilínea al terreno. Bishop sigue sin ofrecerse en
  ellas.
- **Refuerzos.** Un cruce que queda del lado de la cresta de `x_c` queda fuera de la masa: nota
  `reinforcement_outside_mass`.
- **El FS no es monótono con la profundidad** de una grieta **seca**: el signo depende del bloque que se quita (su peso
  motriz y la resistencia de su base). Sí baja con `water_fill`, y con `depth → 0` tiende al FS de la superficie sin
  grieta.

### Errores

Todos son `InvalidModel`, con la ruta del campo:

| Caso | Mensaje |
|---|---|
| `depth` o `water_fill` ausente, `null` o de otro tipo | `analysis.tension_crack.<campo> es obligatorio` (o `debe ser …`) |
| `depth` ≤ 0 o no finito | `analysis.tension_crack.depth debe ser finito y mayor que 0 (o "auto")` |
| `water_fill` fuera de [0, 1] o no finito | `analysis.tension_crack.water_fill debe ser finito y estar en [0, 1]` |
| un campo desconocido (por ejemplo `x`) o una lista | `unknown field …` o `invalid type: sequence, expected un objeto analysis.tension_crack con depth y water_fill` |
| `version` menor que `"0.5"` | `tension_crack requiere version "0.5"` |

### La salida

Cada resultado cuya superficie se truncó lleva `tension_crack: { x, depth, water_force, face_height? }`: la `x` de la
grieta (`x_c`), su profundidad y `Pw`. Se omite cuando no hay grieta.

`face_height` (E15m-15) es la altura de la cara cortada, `terreno(x_c) − base(x_c)`, medida desde el terreno del lado
de la masa. Es opcional: se omite cuando `|face_height − depth|` no pasa de la tolerancia, de modo que la salida de una
grieta normal no cambia. Aparece cuando `depth` y la cara difieren, es decir, cuando la grieta cae sobre una
discontinuidad del terreno, de una carga `udl` o del material (`depth` 0 y `face_height` > 0 es un corte de la masa sin
grieta de tracción: la profundidad de Rankine es 0 en ese punto). `Pw` se calcula con `depth`, no con `face_height`.

### Ejemplos: grieta seca, llena y automática

El mismo ACADS 1(a) y su círculo fijo, sin agua, con una grieta seca de 2 m. La grieta cae en x = 48,7109. Con la
grieta seca el FS **sube** (la masa que se quita empujaba), de 0,9851 a 1,0263 en Bishop:

<!-- ogs-ejemplo nombre=grieta-seca estado=converged fos=bishop:1.0263,spencer:1.0256,morgenstern_price:1.0257,janbu_simplified:0.9899,janbu_corrected:1.0291 avisos=truncated_mass grieta=x:48.7109,depth:2.0,water_force:0.0 -->
```json
{
  "format": "opengeoslide",
  "version": "0.5",
  "meta": { "id": "ejemplo-grieta", "title": "ACADS 1(a) con una grieta de tracción seca de 2 m" },
  "units": "SI",
  "materials": [
    { "id": "suelo", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6 }
  ],
  "regions": [
    { "material": "suelo", "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }
  ],
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "tolerance": 1e-5,
    "tension_crack": { "depth": 2.0, "water_fill": 0.0 },
    "surface": { "type": "circle", "xc": 29.54334963719809, "yc": 53.63784815923435, "r": 28.641487934160704 }
  }
}
```

**Grieta llena.** Con `water_fill = 1` la grieta tiene 2 m de agua: `Pw = ½·9,81·2² = 19,62` por metro de talud, y el FS
**baja** de 1,0263 a 0,9795 en Bishop (por debajo del de la superficie sin grieta, 0,9851):

<!-- ogs-fragmento base=grieta-seca ruta=analysis.tension_crack esperado=ok esquema=acepta estado=converged fos=bishop:0.9795,spencer:0.9785,morgenstern_price:0.9788,janbu_simplified:0.9352,janbu_corrected:0.9722 avisos=truncated_mass grieta=x:48.7109,depth:2.0,water_force:19.62 -->
```json
{ "depth": 2.0, "water_fill": 1.0 }
```

**Grieta automática.** Con `"auto"`, la profundidad es la de Rankine: con c = 3, φ = 19,6° y γ = 20,
`z = 2·3/(20·tan(45° − 9,8°)) = 0,4253 m`. La grieta cae en x = 50,9193 y, llena, `Pw` vale 0,8871:

<!-- ogs-fragmento base=grieta-seca ruta=analysis.tension_crack esperado=ok esquema=acepta estado=converged fos=bishop:0.9814,spencer:0.9804,morgenstern_price:0.9805,janbu_simplified:0.9405,janbu_corrected:0.9826 avisos=truncated_mass grieta=x:50.9193,depth:0.4253,water_force:0.8871 -->
```json
{ "depth": "auto", "water_fill": 1.0 }
```

**Grieta automática sobre una carga (E15m-15).** Una `udl` en la coronación hace saltar la profundidad de Rankine en su
borde. Con `"auto"`, la grieta cae en ese borde (x = −66,5) y, bajo la carga, la profundidad de Rankine es 0: el informe
trae `depth` 0 y `water_force` 0, y Bishop da 1,1022 (cSlope, 1,1023). El campo `face_height` informa que el corte de
la masa pasa por una cara de 1,7827 m:

<!-- ogs-ejemplo nombre=grieta-udl-automatica estado=converged fos=bishop:1.1022,spencer:1.1009 grieta=x:-66.5,depth:0.0,water_force:0.0,face_height:1.7827 -->
```json
{
  "format": "opengeoslide",
  "version": "0.5",
  "meta": { "id": "ejemplo-grieta-udl", "title": "Talud de 10 m con una udl en la coronación y una grieta automática llena" },
  "units": "SI",
  "materials": [
    { "id": "s", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 18.0, "cohesion": 20.0, "friction_angle": 10.0 }
  ],
  "regions": [
    { "material": "s", "polygon": [[-70, 20], [-70, 35], [-50, 35], [-30, 25], [-20, 25], [-20, 20]] }
  ],
  "loads": [
    { "type": "udl", "id": "u1", "x1": -66.5, "x2": -55.0, "q": 100.0 }
  ],
  "slope": { "direction": "left_to_right" },
  "analysis": {
    "methods": ["bishop", "spencer"],
    "slices": 50,
    "tolerance": 1e-6,
    "tension_crack": { "depth": "auto", "water_fill": 1.0 },
    "surface": { "type": "circle", "xc": -42.421052631578945, "yc": 55.0, "r": 32.46971740678465 }
  }
}
```

Con la regla de E15l-2 (la profundidad como la cara cortada), el informe traía `depth` 1,7827 y `water_force` 15,5885, y Bishop daba 1,0953; E15m-15 la revisó porque cSlope da 1,1023 (1,102311).

**Rechazos.** Cada uno cambia un campo del ejemplo `grieta-seca`. Sin `water_fill`, que es obligatorio:

<!-- ogs-fragmento base=grieta-seca ruta=analysis.tension_crack esperado=error:analysis.tension_crack.water_fill~es~obligatorio esquema=rechaza -->
```json
{ "depth": 2.0 }
```

Con una profundidad de 0:

<!-- ogs-fragmento base=grieta-seca ruta=analysis.tension_crack esperado=error:analysis.tension_crack.depth~debe~ser~finito~y~mayor~que~0 esquema=rechaza -->
```json
{ "depth": 0, "water_fill": 0.0 }
```

Con una fracción fuera de [0, 1]:

<!-- ogs-fragmento base=grieta-seca ruta=analysis.tension_crack esperado=error:analysis.tension_crack.water_fill~debe~ser~finito~y~estar~en~[0,~1] esquema=rechaza -->
```json
{ "depth": 2.0, "water_fill": 1.5 }
```

Con `version` `"0.4"`:

<!-- ogs-fragmento base=grieta-seca ruta=version esperado=error:tension_crack~requiere~version~"0.5" esquema=rechaza -->
```json
"0.4"
```

Con una profundidad que el círculo fijo no alcanza (20 m), el modelo es válido pero la superficie no tiene masa:

<!-- ogs-fragmento base=grieta-seca ruta=analysis.tension_crack esperado=error:NoValidSurface:~tension_crack_not_reached esquema=acepta -->
```json
{ "depth": 20.0, "water_fill": 0.0 }
```

## Hoek-Brown, SHANSEP y búsqueda no circular (v0.6)

La versión `"0.6"` agrega dos modelos de resistencia, `hoek_brown` y `shansep`, y la búsqueda no circular
(`analysis.search.non_circular`). El esquema es [`schema/ogs-0.6.schema.json`](../schema/ogs-0.6.schema.json). **Un modelo
sin ninguno de estos campos da la misma salida, byte a byte, que la 0.4.0** (con la versión del motor normalizada). La v0.6
se publicó con la 0.5.0; la 0.4.0 llega hasta el formato v0.5.

### Versión mínima 0.6

Exigen `"0.6"`, en este orden (el error nombra el **primero** que encuentra):

1. por material, en el orden de la lista: `materials[i].model = "hoek_brown"` o `materials[i].model = "shansep"`; después,
   los campos `ucs`, `gsi`, `mi`, `disturbance` y `shansep`, en ese orden, presentes en cualquier material;
2. `analysis.search.non_circular`.

Con una versión menor, el error es `InvalidModel: <campo> requiere version "0.6"`, por ejemplo
`materials[0].model = "hoek_brown" requiere version "0.6"`, `materials[0].ucs requiere version "0.6"` o
`analysis.search.non_circular requiere version "0.6"`. Un campo que exigía `"0.3"`, `"0.4"` o `"0.5"` se acepta también
con `"0.6"`. La web guarda `"0.6"` solo si el modelo usa alguno de estos campos.

### Material Hoek-Brown (`model: "hoek_brown"`)

La resistencia de una roca fracturada según el criterio generalizado de Hoek-Brown (Hoek, Carranza-Torres y Corkum,
2002, «Hoek-Brown failure criterion, 2002 edition»), con la tangente instantánea a la envolvente en el esfuerzo normal
efectivo de cada dovela.

```json
{ "id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 25.0, "ucs": 12000.0, "gsi": 25.0, "mi": 8.0,
  "disturbance": 0.7 }
```

| Campo | Significado | Rango |
|---|---|---|
| `unit_weight` | peso unitario | número finito > 0, como siempre |
| `ucs` | resistencia a compresión simple de la roca intacta, σci, en la unidad de esfuerzo del modelo (kPa en SI, psf en imperial) | número finito > 0 |
| `gsi` | Geological Strength Index | número finito en [0, 100] |
| `mi` | constante de la roca intacta | número finito > 0 |
| `disturbance` | factor de perturbación D. **Obligatorio, sin valor por defecto** | número finito en [0, 1] |
| `unit_weight_sat`, `ru` | opcionales, con las reglas de Mohr-Coulomb | |

- **D no tiene valor por defecto.** cSlope usa 0 cuando falta, pero Hoek et al. (2002, §7) advierten que D = 0 da
  propiedades demasiado optimistas en minas a cielo abierto. El editor pide elegirlo y muestra la guía de su Tabla 1.
- **Prohibidos** en un material `hoek_brown`: `cohesion`, `friction_angle`, `undrained_strength`, `strength_datum`,
  `strength_gradient`, `strength_limit` y `shansep`. A la inversa, `ucs`, `gsi`, `mi` y `disturbance` están prohibidos en
  `mohr_coulomb`, `undrained` y `shansep`.
- **Los parámetros derivados no son campos del formato.** El motor los calcula con las ecuaciones 3 a 5 de Hoek et al.
  (2002), y la web los muestra con la misma fórmula:
  - `mb = mi·exp((GSI − 100)/(28 − 14·D))`
  - `s = exp((GSI − 100)/(9 − 3·D))`
  - `a = 1/2 + (exp(−GSI/15) − exp(−20/3))/6`

  Para el ejemplo de abajo (σci 12 000 kPa, GSI 25, mi 8, D 0,7): mb = 0,1298, s = 1,903·10⁻⁵ y a = 0,5313.
- **Unidades.** `ucs` es un esfuerzo. Una σci escrita en MPa como si fueran kPa es el error más común: la web avisa cuando
  σci es menor que 1000 kPa o mayor que 300 000 kPa (o su equivalente imperial).
- **Sismo y agua.** El sismo entra en el esfuerzo normal efectivo como en los demás materiales, y `unit_weight_sat` y `ru`
  funcionan igual.

#### La envolvente y la tangente

Con σ3 como esfuerzo principal menor, σ1 = σ3 + σci·(mb·σ3/σci + s)^a (ecuación 2). En el punto de la envolvente con
σn = σ′n, la tangente es `sen φᵢ = (k − 1)/(k + 1)`, con `k = dσ1/dσ3`, y `cᵢ = τ − σ′n·tan φᵢ` (ecuaciones 8 a 10). El σ3 de
ese punto se busca por Newton salvaguardado, con bisección de respaldo cuando el paso sale del intervalo, hasta
`|Δσ3| ≤ 1e-12·ucs` (E16w; coincide con la bisección pura de antes a 1e-9 relativo en el FS). Se impone `cᵢ ≥ 0` y `φᵢ ≤ 89,9°`.

#### Bajo confinamiento: la envolvente completa

Con `σt = −s·σci/mb` (la resistencia a tracción del macizo) y `sn(0)`, el σn del punto con σ3 = 0:

| Esfuerzo normal efectivo | Tangente que usa el motor |
|---|---|
| `σ′n > sn(0)` | la del punto con σ3 ≥ 0 (igual que cSlope) |
| `σt < σ′n ≤ sn(0)` | la del punto de la **misma envolvente** con σ3 en (σt, 0] |
| `σ′n ≤ σt` | `c = 0` y `tan φ = 0`: la base no resiste |

cSlope usa en cambio la tangente de σ3 = 0 para todo `σ′n ≤ sn(0)`. Esa recta queda sobre la envolvente cóncava y da
resistencia incluso en tracción (9,5 kPa con `σ′n = −0,88 kPa` en el caso de X25 §3.4). **La regla del producto nunca
sobreestima la resistencia** y es el criterio tal como lo define la fuente; su diferencia con cSlope es conservadora y
crece con las dovelas en bajo confinamiento (véase [Limitaciones](limitaciones.md#hoek-brown-envolvente-completa-costo-y-no-convergencia-v06)).
En el ejemplo de abajo, `sn(0)` = 2,811 kPa y `σt` = −1,759 kPa.

Si alguna dovela de base `hoek_brown` tiene `σ′n ≤ sn(0)` en la solución reportada, el motor emite la nota informativa
`hoek_brown_low_confinement`, **una vez por método**: revise la presión de poros y las grietas.

#### El lazo por dovela

La resistencia depende de `σ′n`, y `σ′n` depende del FS. El motor itera, sin tocar los métodos de equilibrio:

1. **Estado inicial:** `σ′n₀ = máx(0, (W/b)·cos²α − u)` en cada dovela de base `hoek_brown` (E16w: con el arranque sin el
   `máx(0, ·)`, las dovelas empinadas con `σ′n₀ ≤ σt` partían en (0, 0) y los cinco métodos fallaban en la primera pasada, como en
   `X28-R-SB-RU03`, que ahora converge: [Limitaciones](limitaciones.md#hoek-brown-envolvente-completa-costo-y-no-convergencia-v06)).
2. **Pasada:** resuelve el método con los (c, tan φ) actuales. Con el N′ de esa solución, `σ′n = N′/l`, calcula la
   tangente (cT, tT) y promedia: `c ← (c + cT)/2` y `tan φ ← (tan φ + tT)/2` (**w = 0,5**, como cSlope).
3. **Convergencia:** `|ΔF| ≤ 1e-6·|F|`, con un máximo de **50 pasadas**.
4. **Sin convergencia:** el estado es `not_converged` con el aviso `hoek_brown_not_converged` y **`fos` `null`**, como en los
   demás `not_converged` (no queda el F de la última pasada); la nota `hoek_brown_low_confinement` se conserva. En una
   búsqueda, ese candidato se descarta, como en cSlope. Si el método no tiene solución en alguna pasada (por ejemplo, sin raíz de λ), el resultado es
   el estado de esa pasada y el lazo se detiene.

Sin el promedio (w = 1), el lazo cicla en un modelo de dos bancos con Bishop y Janbu (no converge en 200 pasadas); con w = 0,5
converge en 10 a 12 pasadas en los cuatro modelos medidos (X28). N′ es el de la ecuación de cada método: el de Bishop, el de
(F, λ) en Spencer y Morgenstern-Price, y el de F₀ en los dos Janbu (el factor de corrección de Janbu corregido se aplica al
final, con los (c, tan φ) finales). En ningún modelo medido (X28 y la batería F3B) se llegó al máximo de pasadas.

#### La salida: `strength`

Un resultado con dovelas `hoek_brown` o `shansep` agrega `strength`; sin esos materiales se omite y la salida no cambia:

```json
"strength": { "passes": 13,
              "slices": [ { "law": "hoek_brown", "index": 0, "normal_stress": -0.1350 },
                          { "law": "hoek_brown", "index": 12, "normal_stress": 25.8956 } ] }
```

- `passes`: el número de pasadas del lazo de ese método (solo con Hoek-Brown).
- `slices`: solo las dovelas de base `hoek_brown` o `shansep`, con su `index` en `slices` del mismo informe y su
  `normal_stress` (σ′n en esa solución) en Hoek-Brown.
- En `slices[].cohesion` y `slices[].tan_phi` están los (c, tan φ) **con los que se calculó** la última solución, no los
  promediados después; así el equilibrio global se comprueba con las fuerzas reales de esa solución. Por el promedio con
  w = 0,5, la tangente evaluada en el σ′n final difiere de ellos en ~0,1 %, y una cohesión grande cerca de σt es el
  intercepto de una tangente casi vertical que no cambia τ en σ′n (R15A-07).

#### Errores

Todos son `InvalidModel` y nombran el material y el campo. Los valores de abajo son los del ejemplo (`roca`):

| Caso | Mensaje |
|---|---|
| falta `ucs`, `gsi`, `mi` o `disturbance` | `el material 'roca' con model "hoek_brown" requiere el campo 'disturbance'` |
| `ucs` ≤ 0 o no finito | `el ucs del material 'roca' debe ser finito y > 0` |
| `gsi` fuera de [0, 100] | `el GSI del material 'roca' debe estar en [0, 100]` |
| `mi` ≤ 0 o no finito | `el mi del material 'roca' debe ser finito y > 0` |
| `disturbance` fuera de [0, 1] | `el disturbance del material 'roca' debe estar en [0, 1]` |
| un campo prohibido | `el material 'roca' con model "hoek_brown" no admite el campo 'cohesion'` |
| `ucs`, `gsi`, `mi` o `disturbance` en otro modelo | `el material 'roca' con model "mohr_coulomb" no admite el campo 'gsi'` |
| `version` menor que `"0.6"` | `materials[0].model = "hoek_brown" requiere version "0.6"` |

#### Ejemplo: el rajo SA con Hoek-Brown

El sintético SA de X23 §4.1: tres bancos de 10 m con taludes de 60°, en una roca débil (σci 12 000 kPa, GSI 25, mi 8,
D 0,7), seco, con un círculo fijo. Las dovelas 0, 1, 39 y 40 quedan en bajo confinamiento (σ′n de −0,135, 2,172, 1,757 y
−0,787 kPa, todas ≤ `sn(0)` y por encima de `σt`), así que sale la nota `hoek_brown_low_confinement`. El lazo converge en 13
pasadas con Bishop y los dos Janbu, y en 11 con Spencer y Morgenstern-Price. Frente a cSlope en el mismo círculo
(1,1816, 1,1881, 1,1368 y 1,1794), el FS del motor es de 0,05 % a 0,15 % menor; en este modelo, solo 4 de 41 dovelas quedan en
bajo confinamiento.

<!-- ogs-ejemplo nombre=hb-roca-sa estado=converged fos=bishop:1.1804,spencer:1.1874,morgenstern_price:1.1874,janbu_simplified:1.1351,janbu_corrected:1.1777 avisos=hoek_brown_low_confinement pasadas=bishop:13,spencer:11,morgenstern_price:11,janbu_simplified:13,janbu_corrected:13 ley=hoek_brown -->
```json
{
  "format": "opengeoslide",
  "version": "0.6",
  "meta": {
    "id": "ejemplo-hoek-brown",
    "title": "Sintético SA (X23 §4.1): rajo de tres bancos en roca débil con Hoek-Brown, círculo fijo"
  },
  "units": "SI",
  "materials": [
    {
      "id": "roca",
      "name": "Roca",
      "model": "hoek_brown",
      "unit_weight": 25.0,
      "ucs": 12000.0,
      "gsi": 25.0,
      "mi": 8.0,
      "disturbance": 0.7
    }
  ],
  "regions": [
    {
      "material": "roca",
      "polygon": [
        [-40, -10], [72.3205, -10], [72.3205, 30], [32.3205, 30], [27.3205, 30], [21.547, 20], [16.547, 20], [10.7735, 10],
        [5.7735, 10], [0, 0], [-40, 0]
      ]
    }
  ],
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 40,
    "tolerance": 1e-05,
    "max_iterations": 1000,
    "min_m_alpha": 0.2,
    "surface": { "type": "circle", "xc": 11.064761108572334, "yc": 35.672573017328205, "r": 18.85046460530379 },
    "interslice": { "function": "constant" }
  }
}
```

**D = 0.** Con un macizo sin perturbar, la roca es mucho más resistente (Bishop pasa de 1,1804 a 2,0215):

<!-- ogs-fragmento base=hb-roca-sa ruta=materials.0.disturbance esperado=ok esquema=acepta estado=converged fos=bishop:2.0215,spencer:2.0351,morgenstern_price:2.0351,janbu_simplified:1.9563,janbu_corrected:2.0297 -->
```json
0.0
```

**Grieta con profundidad fija.** Con Hoek-Brown se admite la grieta de profundidad fija (la automática no, véase
[Combinaciones no admitidas](#combinaciones-no-admitidas-v06)):

<!-- ogs-fragmento base=hb-roca-sa ruta=analysis.tension_crack esperado=ok esquema=acepta estado=converged fos=bishop:1.1806,spencer:1.1868,morgenstern_price:1.1868,janbu_simplified:1.1324,janbu_corrected:1.1684 -->
```json
{ "depth": 2.0, "water_fill": 0.0 }
```

**Rechazos.** Cada uno cambia un campo del ejemplo `hb-roca-sa`. Sin `disturbance`:

<!-- ogs-fragmento base=hb-roca-sa ruta=materials.0 esperado=error:el~material~'roca'~con~model~"hoek_brown"~requiere~el~campo~'disturbance' esquema=rechaza -->
```json
{ "id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 25.0, "ucs": 12000.0, "gsi": 25.0, "mi": 8.0 }
```

Con GSI 120:

<!-- ogs-fragmento base=hb-roca-sa ruta=materials.0.gsi esperado=error:el~GSI~del~material~'roca'~debe~estar~en~[0,~100] esquema=rechaza -->
```json
120.0
```

Con `ucs` 0:

<!-- ogs-fragmento base=hb-roca-sa ruta=materials.0.ucs esperado=error:el~ucs~del~material~'roca'~debe~ser~finito~y~>~0 esquema=rechaza -->
```json
0.0
```

Con `mi` 0:

<!-- ogs-fragmento base=hb-roca-sa ruta=materials.0.mi esperado=error:el~mi~del~material~'roca'~debe~ser~finito~y~>~0 esquema=rechaza -->
```json
0.0
```

Con D = 1,5:

<!-- ogs-fragmento base=hb-roca-sa ruta=materials.0.disturbance esperado=error:el~disturbance~del~material~'roca'~debe~estar~en~[0,~1] esquema=rechaza -->
```json
1.5
```

Con una `cohesion`, que un material `hoek_brown` no admite:

<!-- ogs-fragmento base=hb-roca-sa ruta=materials.0 esperado=error:el~material~'roca'~con~model~"hoek_brown"~no~admite~el~campo~'cohesion' esquema=rechaza -->
```json
{ "id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 25.0, "ucs": 12000.0, "gsi": 25.0, "mi": 8.0,
  "disturbance": 0.7, "cohesion": 10.0 }
```

Con un campo de Hoek-Brown en un material de Mohr-Coulomb:

<!-- ogs-fragmento base=hb-roca-sa ruta=materials.0 esperado=error:el~material~'roca'~con~model~"mohr_coulomb"~no~admite~el~campo~'gsi' esquema=rechaza -->
```json
{ "id": "roca", "name": "Roca", "model": "mohr_coulomb", "unit_weight": 25.0, "cohesion": 10.0, "friction_angle": 30.0, "gsi": 25.0 }
```

Con `version` `"0.5"`:

<!-- ogs-fragmento base=hb-roca-sa ruta=version esperado=error:materials[0].model~=~"hoek_brown"~requiere~version~"0.6" esquema=rechaza -->
```json
"0.5"
```

### Material SHANSEP (`model: "shansep"`)

La resistencia no drenada normalizada por el esfuerzo vertical efectivo, `Su = S·σ′v·OCR^m` (Ladd, 1991), con φ = 0. El
motor la calcula **una vez por dovela y por superficie**, en el punto medio de la base; no depende de F, así que no hay
iteración.

```json
{ "id": "arcilla", "name": "Arcilla", "model": "shansep", "unit_weight": 18.0,
  "shansep": { "ratio": 0.25, "exponent": 0.8, "pop": 30.0 } }
```

| Campo | Significado | Rango |
|---|---|---|
| `unit_weight` | peso unitario | número finito > 0 |
| `shansep.ratio` | el cociente S de resistencia normalizada | número finito > 0 |
| `shansep.exponent` | el exponente m. **Opcional**; vale **0,8** si falta (cSlope; Ladd, 1991) | número finito en [0, 1] |
| `shansep.ocr` | OCR constante | número finito ≥ 1 |
| `shansep.pop` | presión de preconsolidación en exceso (POP), en la unidad de esfuerzo del modelo | número finito ≥ 0 |
| `shansep.ocr_by_elevation` | tabla `[[y, OCR], …]` | al menos 2 filas, `y` estrictamente creciente y OCR finito ≥ 1 |
| `unit_weight_sat`, `ru` | opcionales | como en Mohr-Coulomb |

- **Exactamente una** de `ocr`, `pop` u `ocr_by_elevation`. Ninguna o más de una es
  `InvalidModel: el material '<id>' requiere exactamente uno de shansep.ocr, shansep.pop o shansep.ocr_by_elevation`. cSlope
  usa OCR = 1 sin avisar cuando falta; aquí es un error.
- **Prohibidos** en un material `shansep`: `cohesion`, `friction_angle`, `undrained_strength`, `strength_datum`,
  `strength_gradient`, `strength_limit`, `ucs`, `gsi`, `mi` y `disturbance`. El campo `shansep` está prohibido en los demás
  modelos. El objeto `shansep` rechaza campos desconocidos.
- **Fuera del formato v0.6** (cSlope los tiene): `su_min`, `yield_stress`, `su_by_stress`, `anisotropy`,
  `yield_from_earlier_stage`, `above_water` y `b_bar`.

#### El esfuerzo vertical efectivo en la base (σ′v)

`σ′v = (W + Q + V)/b − u`, en el punto medio de la base de cada dovela, donde:

- `W` es el peso **estático** de la dovela (sin `kv·W`);
- `Q` son las cargas verticales estáticas (`udl` y `line`) sobre la dovela;
- `V` es el peso del agua embalsada sobre la dovela;
- `b` es el ancho de la dovela, y
- `u` es la presión de poros de la base que ya calcula el motor: la piezométrica sin recortar al terreno, el agua embalsada
  y `ru`.

**El sismo no entra en σ′v.** Con `kh` y `kv`, Su queda idéntico dovela por dovela (diferencia de 0,0 en el oráculo); el
sismo actúa solo en las fuerzas de los métodos, como siempre.

- **OCR.** Con `ocr`, el valor constante. Con `pop`, `OCR = (σ′v + pop)/σ′v` y, para σ′v > 0, el motor calcula Su como
  `ratio·σ′v^(1−m)·(σ′v + pop)^m`, la misma expresión sin el cociente (E16y). Con `ocr_by_elevation`, la interpolación
  lineal en la cota del punto medio de la base, `(y_izq + y_der)/2`, y **constante fuera de la tabla**: debajo de la primera
  fila vale el OCR de la primera; encima de la última, el de la última.
- **σ′v ≤ 0.** Su = 0, sin evaluar el OCR, y la nota informativa `shansep_nonpositive_stress`, **una vez por método**. Con
  entradas válidas solo ocurre bajo el agua, con `unit_weight` menor que γw y sin `unit_weight_sat`
  ([ejemplo](#ejemplo-shansep-con-ocr-por-cota-y-la-piezométrica-sobre-el-terreno)).
- **Las caras de las dovelas** (el aviso [`interslice_shear_exceeds_strength`](#aviso-interslice_shear_exceeds_strength)):
  la resistencia de una cara es `∫ Su(σ′v(z)) dz` sobre la cara, con puntos medios. `σ′v(z)` es el esfuerzo vertical de la
  **columna de suelo** a la cota z, menos `u(z)`: la misma convención que usan las caras de los otros materiales. En un
  material `hoek_brown`, la cara usa `τ(σ′n)` de la misma envolvente y con la misma regla de bajo confinamiento, con σ′n
  igual al esfuerzo efectivo vertical. Desde E16y, en las caras de `hoek_brown` y `shansep`, σv(z) suma el peso del agua
  embalsada `γw·máx(0, piezométrica − cota)`, porque u(z) ya cuenta esa columna; la capacidad de cara de una capa seca con γ′
  y la de la misma capa sumergida coinciden a 5,6e-16 (el FS no es invariante: +0,15 %,
  [Limitaciones](limitaciones.md#shansep-v06)). La rama lineal no cambia.

#### La salida de SHANSEP

Cada dovela de base `shansep` trae en `strength.slices` su `vertical_stress` (σ′v) y su `ocr`; `cohesion` es Su y `tan_phi`
es 0. No hay `passes`.

```json
"strength": { "slices": [ { "law": "shansep", "index": 24, "vertical_stress": 61.2810, "ocr": 1.1632 } ] }
```

#### Errores

| Caso | Mensaje |
|---|---|
| falta el objeto `shansep` | `el material 'soil' con model "shansep" requiere el campo 'shansep'` |
| `ratio` ≤ 0 o no finito | `el shansep.ratio del material 'soil' debe ser finito y > 0` |
| `exponent` fuera de [0, 1] | `el shansep.exponent del material 'soil' debe estar en [0, 1]` |
| ninguna o más de una fuente de OCR | `el material 'soil' requiere exactamente uno de shansep.ocr, shansep.pop o shansep.ocr_by_elevation` |
| `ocr` < 1 | `el shansep.ocr del material 'soil' debe ser finito y ≥ 1` |
| `pop` < 0 | `el shansep.pop del material 'soil' debe ser finito y ≥ 0` |
| tabla con menos de 2 filas | `el shansep.ocr_by_elevation del material 'soil' necesita al menos 2 filas` |
| un OCR < 1 o un valor no finito en la tabla | `el shansep.ocr_by_elevation del material 'soil' tiene valores no finitos o OCR < 1` |
| `y` no estrictamente creciente | `el shansep.ocr_by_elevation del material 'soil' debe tener y estrictamente creciente` |
| un campo prohibido | `el material 'soil' con model "shansep" no admite el campo 'friction_angle'` |
| un campo desconocido en `shansep` (por ejemplo `su_min`) | ``unknown field `su_min`, expected one of …`` |
| Su (en la base o en una cara) o la cohesión equivalente no es finita, por ejemplo `ocr` = 1e308 | `la resistencia SHANSEP del material 'soil' no es finita (revise shansep.ocr, pop u ocr_by_elevation)` (también en una búsqueda, con código de salida 2) |
| `version` menor que `"0.6"` | `materials[0].model = "shansep" requiere version "0.6"` |

#### Ejemplo: SHANSEP con POP

V047a (la geometría de ACADS 1(a): talud de 10 m, 2H:1V) con una arcilla SHANSEP (S 0,25, m 0,8) y un POP de 10 kPa, seca, en el círculo
crítico de Mohr-Coulomb. En la dovela 24, `W/b` = 61,281 kPa y `u` = 0, así que σ′v = 61,281, `OCR = (61,281 + 10)/61,281`
= 1,1632 y `Su = 0,25·61,281·1,1632^0,8` = 17,290 kPa. Contra cSlope, los cinco métodos difieren 0,0007 % o menos en
Bishop, Spencer y Morgenstern-Price y 0,0051 % o menos en los dos Janbu:

<!-- ogs-ejemplo nombre=shansep-pop estado=converged fos=bishop:0.8041,spencer:0.8041,morgenstern_price:0.8041,janbu_simplified:0.7830,janbu_corrected:0.8322 ley=shansep sv=24:61.2810:1.1632 -->
```json
{
  "format": "opengeoslide",
  "version": "0.6",
  "meta": {
    "id": "ejemplo-shansep-pop",
    "title": "V047a con arcilla SHANSEP (S 0,25, m 0,8) y POP de 10 kPa, círculo fijo, seco"
  },
  "units": "SI",
  "materials": [
    {
      "id": "soil",
      "name": "Soil",
      "model": "shansep",
      "unit_weight": 20.0,
      "shansep": { "ratio": 0.25, "exponent": 0.8, "pop": 10.0 }
    }
  ],
  "regions": [
    {
      "material": "soil",
      "polygon": [[20.0, 20.0], [20.0, 25.0], [30.0, 25.0], [50.0, 35.0], [70.0, 35.0], [70.0, 20.0]]
    }
  ],
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "surface": { "type": "circle", "xc": 29.511, "yc": 53.738, "r": 28.742 }
  }
}
```

**`ocr` constante.** Con `ocr` 1,5 y el exponente por defecto, Bishop da 0,9436 (cSlope, 0,9437):

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=ok esquema=acepta estado=converged fos=bishop:0.9436,spencer:0.9436,morgenstern_price:0.9436,janbu_simplified:0.9178,janbu_corrected:0.9754 ley=shansep -->
```json
{ "ratio": 0.25, "ocr": 1.5 }
```

**`ocr_by_elevation`.** Con una tabla de 1,0 en la cota 20 a 1,5 en la cota 35, el OCR sube con la cota de la base:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=ok esquema=acepta estado=converged fos=bishop:0.8310,spencer:0.8310,morgenstern_price:0.8310,janbu_simplified:0.8125,janbu_corrected:0.8635 ley=shansep -->
```json
{ "ratio": 0.25, "exponent": 0.8, "ocr_by_elevation": [[20.0, 1.0], [35.0, 1.5]] }
```

Fuera de la tabla, el OCR es constante: con una tabla de 1,0 en la cota 22 a 2,0 en la cota 30, toda base bajo 22 m
usa 1,0 y toda base sobre 30 m usa 2,0 (Bishop, 1,0622):

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=ok esquema=acepta estado=converged fos=bishop:1.0622,spencer:1.0622,morgenstern_price:1.0622,janbu_simplified:1.0427,janbu_corrected:1.1081 ley=shansep -->
```json
{ "ratio": 0.25, "exponent": 0.8, "ocr_by_elevation": [[22.0, 1.0], [30.0, 2.0]] }
```

#### Ejemplo: SHANSEP con OCR por cota y la piezométrica sobre el terreno

El mismo talud, con una piezométrica a la cota 30 que pasa **sobre el terreno** al pie (cota 25), y el OCR por cota. La
dovela 0 tiene `W` = 0,8634 kN/m, `V` = 20,454 kN/m de agua embalsada, `b` = 0,4261 m y `u` = 48,997 kPa, de modo que
`σ′v = (0,8634 + 20,454)/0,4261 − 48,997` = 1,0324 kPa. El punto medio de su base está en la cota 25,005, donde el OCR
interpolado es 1,1668 y `Su` = 0,292 kPa. Los cinco métodos coinciden con cSlope a 0,021 % o menos:

<!-- ogs-ejemplo nombre=shansep-ocr-cota estado=converged fos=bishop:0.7798,spencer:0.7799,morgenstern_price:0.7799,janbu_simplified:0.7653,janbu_corrected:0.8133 avisos=water_above_ground ley=shansep sv=0:1.0324:1.1668 -->
```json
{
  "format": "opengeoslide",
  "version": "0.6",
  "meta": {
    "id": "ejemplo-shansep-ocr-cota",
    "title": "V047a con SHANSEP, OCR por cota y la piezométrica sobre el terreno al pie"
  },
  "units": "SI",
  "materials": [
    {
      "id": "soil",
      "name": "Soil",
      "model": "shansep",
      "unit_weight": 20.0,
      "unit_weight_sat": 20.0,
      "shansep": { "ratio": 0.25, "exponent": 0.8, "ocr_by_elevation": [[20.0, 1.0], [35.0, 1.5]] }
    }
  ],
  "regions": [
    {
      "material": "soil",
      "polygon": [[20.0, 20.0], [20.0, 25.0], [30.0, 25.0], [50.0, 35.0], [70.0, 35.0], [70.0, 20.0]]
    }
  ],
  "water": { "piezometric_line": [[0.0, 30.0], [100.0, 30.0]] },
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "surface": { "type": "circle", "xc": 29.511, "yc": 53.738, "r": 28.742 }
  }
}
```

**σ′v ≤ 0.** Con `unit_weight` 8 (menor que γw = 9,81) y sin `unit_weight_sat`, el suelo bajo el agua tiene un esfuerzo
efectivo negativo. Las dovelas con σ′v ≤ 0 tienen Su = 0, y el motor lo avisa con `shansep_nonpositive_stress`; además,
la masa sin resistencia tiene tracción, y sale `negative_effective_normal_major`. Bishop baja de 0,7798 a 0,7660:

<!-- ogs-fragmento base=shansep-ocr-cota ruta=materials.0 esperado=ok esquema=acepta estado=converged fos=bishop:0.7660,spencer:0.7660,morgenstern_price:0.7660,janbu_simplified:0.7480,janbu_corrected:0.7950 avisos=shansep_nonpositive_stress,negative_effective_normal_major -->
```json
{ "id": "soil", "name": "Soil", "model": "shansep", "unit_weight": 8.0,
  "shansep": { "ratio": 0.25, "exponent": 0.8, "ocr_by_elevation": [[20.0, 1.0], [35.0, 1.5]] } }
```

**Rechazos.** Cada uno cambia el objeto `shansep` del ejemplo `shansep-pop`. Con `ocr` y `pop` a la vez:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:el~material~'soil'~requiere~exactamente~uno~de~shansep.ocr,~shansep.pop~o~shansep.ocr_by_elevation esquema=rechaza -->
```json
{ "ratio": 0.25, "ocr": 1.5, "pop": 10.0 }
```

Con ninguna de las tres:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:el~material~'soil'~requiere~exactamente~uno~de~shansep.ocr,~shansep.pop~o~shansep.ocr_by_elevation esquema=rechaza -->
```json
{ "ratio": 0.25, "exponent": 0.8 }
```

Con `ratio` 0:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:el~shansep.ratio~del~material~'soil'~debe~ser~finito~y~>~0 esquema=rechaza -->
```json
{ "ratio": 0.0, "pop": 10.0 }
```

Con `exponent` 1,5:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:el~shansep.exponent~del~material~'soil'~debe~estar~en~[0,~1] esquema=rechaza -->
```json
{ "ratio": 0.25, "exponent": 1.5, "pop": 10.0 }
```

Con `ocr` menor que 1:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:el~shansep.ocr~del~material~'soil'~debe~ser~finito~y~≥~1 esquema=rechaza -->
```json
{ "ratio": 0.25, "ocr": 0.9 }
```

Con `pop` negativo:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:el~shansep.pop~del~material~'soil'~debe~ser~finito~y~≥~0 esquema=rechaza -->
```json
{ "ratio": 0.25, "pop": -1.0 }
```

Con una tabla de una sola fila:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:el~shansep.ocr_by_elevation~del~material~'soil'~necesita~al~menos~2~filas esquema=rechaza -->
```json
{ "ratio": 0.25, "ocr_by_elevation": [[20.0, 1.0]] }
```

Con la `y` de la tabla en desorden. **Este rechazo es solo del motor** (E16n): el esquema no compara valores entre sí
([Qué valida el esquema y qué solo el motor](#qué-valida-el-esquema-y-qué-solo-el-motor)):

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:el~shansep.ocr_by_elevation~del~material~'soil'~debe~tener~y~estrictamente~creciente esquema=acepta -->
```json
{ "ratio": 0.25, "ocr_by_elevation": [[35.0, 1.5], [20.0, 1.0]] }
```

Con un campo que el formato no admite (`su_min`):

<!-- ogs-fragmento base=shansep-pop ruta=materials.0.shansep esperado=error:unknown~field~`su_min` esquema=rechaza -->
```json
{ "ratio": 0.25, "pop": 10.0, "su_min": 5.0 }
```

Con una `friction_angle`, que un material `shansep` no admite:

<!-- ogs-fragmento base=shansep-pop ruta=materials.0 esperado=error:el~material~'soil'~con~model~"shansep"~no~admite~el~campo~'friction_angle' esquema=rechaza -->
```json
{ "id": "soil", "name": "Soil", "model": "shansep", "unit_weight": 20.0, "friction_angle": 20.0,
  "shansep": { "ratio": 0.25, "pop": 10.0 } }
```

Con `version` `"0.5"`:

<!-- ogs-fragmento base=shansep-pop ruta=version esperado=error:materials[0].model~=~"shansep"~requiere~version~"0.6" esquema=rechaza -->
```json
"0.5"
```

### Búsqueda no circular (`analysis.search.non_circular`)

Un objeto opcional dentro de `analysis.search` que refina el círculo crítico a una polilínea. Es la variación alterna de
Celestino y Duncan (1981) tal como la implementa cSlope, con las diferencias de abajo.

```json
"search": { "type": "circular_entry_exit", "non_circular": { "seeds": 3, "max_vertices": 33 } }
```

| Campo | Significado | Rango |
|---|---|---|
| `seeds` | número de semillas (círculos de partida) | entero en [1, 10]; **3** por defecto |
| `max_vertices` | número máximo de vértices de la polilínea | `9`, `17` o `33`; **33** por defecto |

- Los dos campos son opcionales, `{}` es válido y `null` en `seeds` o en `max_vertices` equivale a omitirlo (el esquema 0.6
  y el motor lo admiten, como en los demás campos opcionales; E16z). El objeto rechaza campos desconocidos y exige `analysis.search`.
- **Bishop no se admite.** Con `non_circular` y `bishop` en `analysis.methods`, el error es
  `InvalidModel: el método bishop no se admite con analysis.search.non_circular (la superficie crítica es una polilínea)`.
  Quedan Spencer, Morgenstern-Price y los dos Janbu. La web deshabilita Bishop con esa razón.
- Exige `"0.6"`.

#### El algoritmo

Se aplica por método, después de la búsqueda circular de ese mismo método:

1. **Semillas.** La semilla 1 es el círculo crítico de la búsqueda circular, ya refinado. Las otras `seeds − 1` son los
   mejores círculos de la malla (entrada × salida × radio), en orden de (FS, índice); cada una debe diferir de **todas** las
   ya elegidas en más del 5 % del rango de la búsqueda, en la entrada o en la salida. Si no hay suficientes círculos
   distintos, se usan los que haya; `search.non_circular.seeds` dice cuántos.
2. **Conversión.** Cada semilla se convierte en una polilínea de **9 vértices** igualmente espaciados en x sobre el arco
   inferior, con los extremos exactamente sobre el terreno. Los extremos son los del **tramo que analiza el slicer** para ese
   círculo (la masa deslizante, sin el lente que se descarta bajo el pie), que en un círculo de la malla coinciden con su
   entrada y su salida (E16x; antes, 14 de 16 taludes homogéneos no evaluaban ninguna polilínea).
3. **Niveles.** 9, 17 y 33 vértices, insertando los puntos medios; se para en `max_vertices`.
4. **Variación alterna,** en cada nivel. El paso inicial es el 0,1 del segmento más corto. Cada vértice interior se mueve
   hacia arriba o hacia abajo sobre la bisectriz de las normales de sus dos segmentos, y cada extremo se mueve en x,
   siempre dentro de las ventanas `entry` y `exit` de la búsqueda (o del modelo, si faltan), con una holgura de
   `máx(tol, 1e-6·ancho)` (E16x). Por vértice se ajusta una
   parábola; se evalúan el movimiento conjunto de todos los vértices y el mejor movimiento individual, y se toma **el de
   menor F** de los dos. Una ronda mejora si F baja más de 1e-6; hasta 6 rondas por paso, y después de una sin mejora
   el paso se divide entre 2. El nivel termina cuando el paso baja a 1/50 del inicial.
5. **Presupuesto.** 1500 evaluaciones admisibles por semilla, sumando todos los niveles. Los candidatos inadmisibles no
   cuentan. **No hay pulido final** (la v0.7 lo agrega en la etapa global, [más abajo](#v07-búsqueda-global-no-circular)).
6. **Admisibilidad** de cada candidato, además de las reglas de una [polilínea fija](#polilínea-fija): `x` estrictamente
   creciente, vértices y segmentos bajo el terreno, y **concavidad**: cada tramo puede inclinarse a lo sumo 1° más que
   el anterior (`α_{i+1} ≤ α_i + 1°`, con `α_i = atan2(y_i − y_{i+1}, x_{i+1} − x_i)`). **La concavidad vale solo para los candidatos de la
   búsqueda;** una polilínea que usted fija no cambia. Un candidato sin FS convergido nunca es una mejora.
7. **Resultado por método: el mínimo entre la semilla 1 y la mejor polilínea refinada.** Con empate, gana el círculo. Si
   gana la polilínea, `surface` es una polilínea (`{ "points": [...] }`); si gana el círculo, es el círculo. Por eso el FS
   reportado **nunca** supera el de la búsqueda circular del mismo método.
8. **Determinismo.** No hay aleatoriedad y los desempates son por (FS, índice). El resultado es el mismo en dos corridas y
   con o sin la característica `parallel` del motor.

#### La salida de la búsqueda no circular

`search.non_circular` es `{ seeds, evaluated, seed_fos, polyline_fos }`:

| Campo | Significado |
|---|---|
| `seeds` | semillas usadas |
| `evaluated` | evaluaciones admisibles de la etapa no circular; a lo sumo `seeds × 1500` |
| `seed_fos` | el FS del círculo de la semilla 1, antes de refinar |
| `polyline_fos` | el FS de la mejor polilínea refinada; se omite si ninguna fue admisible |

`search.evaluated` y `search.valid` siguen contando la etapa circular. El `fos` del resultado es el mínimo entre
`seed_fos` y `polyline_fos`.

**Nota `non_circular_not_refined`** (informativa, E16x): se pidió `non_circular` y `evaluated` = 0, es decir, ninguna
polilínea fue admisible. El resultado es el círculo de la búsqueda circular, `polyline_fos` se omite y la nota dice «La
búsqueda no circular no encontró ninguna polilínea admisible: el resultado es el círculo de la búsqueda circular». Se emite
una vez por método.

**Nota `non_circular_large_change`** (informativa): `(seed_fos − fos)/seed_fos > 0,15`, el criterio de SLOPE/W. Es una
señal para revisar la geometría de la superficie crítica, no un error.

#### Ejemplo: V001, un talud homogéneo de 20 m

V001 (Arai y Tagyo, 1985, ejemplo 1; el programa A comercial publica 1,386 con búsqueda no circular). El círculo crítico da
Spencer 1,4021 y la polilínea de 33 vértices, **1,3839**: −1,3 % frente al círculo, +0,01 % frente a cSlope (1,3837) y −0,15 %
frente al publicado. Las 4500 evaluaciones son las 3 semillas × 1500. Con Janbu simplificado el círculo da 1,3185 y la
polilínea, 1,2525.

<!-- ogs-ejemplo nombre=nc-v001 estado=converged fos=spencer:1.3839,janbu_simplified:1.2525,janbu_corrected:1.3451 avisos=negative_effective_normal nc=spencer:seeds:3,spencer:evaluated:4500,spencer:seed_fos:1.4021,spencer:polyline_fos:1.3839 superficie=polilinea:33 -->
```json
{
  "format": "opengeoslide",
  "version": "0.6",
  "meta": {
    "id": "ejemplo-no-circular",
    "title": "V001 (Arai y Tagyo, 1985): talud homogéneo de 20 m con búsqueda no circular"
  },
  "units": "SI",
  "materials": [
    {
      "id": "soil",
      "name": "Soil",
      "model": "mohr_coulomb",
      "unit_weight": 18.82,
      "cohesion": 41.65,
      "friction_angle": 15.0
    }
  ],
  "regions": [
    {
      "material": "soil",
      "polygon": [[-30.0, 0.0], [-30.0, 15.0], [18.0, 15.0], [48.0, 35.0], [100.0, 35.0], [100.0, 0.0]]
    }
  ],
  "slope": { "direction": "auto" },
  "analysis": {
    "methods": ["spencer", "janbu_simplified", "janbu_corrected"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "search": {
      "type": "circular_entry_exit",
      "entry": [0.0, 66.0],
      "exit": [0.0, 66.0],
      "n_entry": 20,
      "n_exit": 20,
      "n_radius": 20,
      "max_radius_factor": 5.0,
      "refine": true,
      "non_circular": { "seeds": 3, "max_vertices": 33 }
    }
  }
}
```

**Valores por defecto.** `{}` equivale a `seeds` 3 y `max_vertices` 33:

<!-- ogs-fragmento base=nc-v001 ruta=analysis.search.non_circular esperado=ok esquema=acepta estado=converged fos=spencer:1.3839,janbu_simplified:1.2525,janbu_corrected:1.3451 nc=spencer:seeds:3,spencer:evaluated:4500 superficie=polilinea:33 -->
```json
{}
```

`null` en un campo opcional equivale a omitirlo (E16z):

<!-- ogs-fragmento base=nc-v001 ruta=analysis.search.non_circular esperado=ok esquema=acepta estado=converged fos=spencer:1.3839,janbu_simplified:1.2525,janbu_corrected:1.3451 nc=spencer:seeds:3,spencer:evaluated:4500 superficie=polilinea:33 -->
```json
{ "seeds": null, "max_vertices": null }
```

**Una semilla y 9 vértices.** Una búsqueda más barata (419 evaluaciones) y menos refinada: Spencer da 1,3927:

<!-- ogs-fragmento base=nc-v001 ruta=analysis.search.non_circular esperado=ok esquema=acepta estado=converged fos=spencer:1.3927,janbu_simplified:1.2583,janbu_corrected:1.3515 nc=spencer:seeds:1,spencer:evaluated:419,spencer:polyline_fos:1.3927 superficie=polilinea:9 -->
```json
{ "seeds": 1, "max_vertices": 9 }
```

**Hasta 17 vértices** (3963 evaluaciones; Spencer 1,3855):

<!-- ogs-fragmento base=nc-v001 ruta=analysis.search.non_circular esperado=ok esquema=acepta estado=converged fos=spencer:1.3855,janbu_simplified:1.2527,janbu_corrected:1.3461 nc=spencer:evaluated:3963 superficie=polilinea:17 -->
```json
{ "seeds": 3, "max_vertices": 17 }
```

**Más semillas no siempre mejoran.** Con 10 semillas, el costo es de 15 000 evaluaciones y Spencer da el mismo 1,3839:

<!-- ogs-fragmento base=nc-v001 ruta=analysis.search.non_circular esperado=ok esquema=acepta estado=converged fos=spencer:1.3839,janbu_simplified:1.2525,janbu_corrected:1.3451 nc=spencer:seeds:10,spencer:evaluated:15000 superficie=polilinea:33 -->
```json
{ "seeds": 10, "max_vertices": 33 }
```

**Rechazos.** Sin semillas:

<!-- ogs-fragmento base=nc-v001 ruta=analysis.search.non_circular esperado=error:analysis.search.non_circular.seeds~debe~estar~en~[1,~10],~no~0 esquema=rechaza -->
```json
{ "seeds": 0 }
```

Con 11 semillas:

<!-- ogs-fragmento base=nc-v001 ruta=analysis.search.non_circular esperado=error:analysis.search.non_circular.seeds~debe~estar~en~[1,~10],~no~11 esquema=rechaza -->
```json
{ "seeds": 11 }
```

Con 20 vértices:

<!-- ogs-fragmento base=nc-v001 ruta=analysis.search.non_circular esperado=error:analysis.search.non_circular.max_vertices~debe~ser~9,~17~o~33,~no~20 esquema=rechaza -->
```json
{ "max_vertices": 20 }
```

Con Bishop. **Este rechazo es solo del motor** (E16n):

<!-- ogs-fragmento base=nc-v001 ruta=analysis.methods esperado=error:el~método~bishop~no~se~admite~con~analysis.search.non_circular esquema=acepta -->
```json
["bishop", "spencer"]
```

Con `version` `"0.5"`:

<!-- ogs-fragmento base=nc-v001 ruta=version esperado=error:analysis.search.non_circular~requiere~version~"0.6" esquema=rechaza -->
```json
"0.5"
```

#### Ejemplo: un cambio grande respecto del círculo (V050b)

ACADS 3(a) con una capa débil de 0,5 m (c 0, φ 10°): el mejor círculo da Spencer 1,5117, y la polilínea, que corre por la
base de la capa débil (cota 26,5) y sube a la cresta, da **1,2388**. El cambio es de 18,05 %, mayor que 15 %, y el motor
emite `non_circular_large_change`. El publicado es 1,246 (el programa A comercial, con tolerancia de 2,04 %):

<!-- ogs-ejemplo nombre=nc-v050b estado=converged fos=spencer:1.2388 avisos=non_circular_large_change,negative_effective_normal nc=spencer:seed_fos:1.5117,spencer:polyline_fos:1.2388 superficie=polilinea:33 -->
```json
{
  "format": "opengeoslide",
  "version": "0.6",
  "meta": {
    "id": "ejemplo-no-circular-capa-debil",
    "title": "ACADS 3(a) con capa débil: la polilínea baja el FS 18 % respecto del mejor círculo"
  },
  "units": "SI",
  "materials": [
    {
      "id": "soil_1",
      "name": "Soil 1",
      "model": "mohr_coulomb",
      "unit_weight": 18.84,
      "cohesion": 28.5,
      "friction_angle": 20.0
    },
    {
      "id": "weak_layer",
      "name": "Weak layer",
      "model": "mohr_coulomb",
      "unit_weight": 18.84,
      "cohesion": 0.0,
      "friction_angle": 10.0
    },
    {
      "id": "soil_1_below",
      "name": "Soil 1 below",
      "model": "mohr_coulomb",
      "unit_weight": 18.84,
      "cohesion": 28.5,
      "friction_angle": 20.0
    }
  ],
  "regions": [
    {
      "material": "soil_1",
      "polygon": [[20.0, 27.0], [20.0, 27.75], [43.0, 27.75], [67.5, 40.0], [84.0, 40.0], [84.0, 27.0]]
    },
    { "material": "soil_1_below", "polygon": [[20.0, 20.0], [20.0, 26.5], [84.0, 26.5], [84.0, 20.0]] },
    { "material": "weak_layer", "polygon": [[20.0, 26.5], [20.0, 27.0], [84.0, 27.0], [84.0, 26.5]] }
  ],
  "water": { "unit_weight": 9.807, "piezometric_line": [[20.0, 26.5], [84.0, 26.5]] },
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["spencer"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "search": {
      "type": "circular_entry_exit",
      "n_entry": 20,
      "n_exit": 20,
      "n_radius": 20,
      "max_radius_factor": 5.0,
      "refine": true,
      "non_circular": { "seeds": 3, "max_vertices": 33 }
    }
  }
}
```

### Combinaciones no admitidas (v0.6)

Se rechazan antes de cortar dovelas, con `InvalidModel`:

| Combinación | Mensaje | Por qué |
|---|---|---|
| `bishop` con `analysis.search.non_circular` | `el método bishop no se admite con analysis.search.non_circular (la superficie crítica es una polilínea)` | el FS de Bishop en una superficie no circular depende de un eje de momentos sin significado físico |
| `tension_crack.depth = "auto"` con un material `hoek_brown`, `shansep`, `barton_bandis` o `shear_normal` (E18b) | `analysis.tension_crack.depth "auto" no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal; use una profundidad fija` | la profundidad de Rankine necesita c y φ fijos |
| un pilote con `lateral_pressure` (Ito-Matsui) con un material `hoek_brown`, `shansep`, `barton_bandis` o `shear_normal` (E18b) | `lateral_pressure (Ito-Matsui) no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal` | la fórmula de Ito-Matsui necesita c y φ fijos |

La grieta con **profundidad fija** sí se admite (ejemplo arriba). El arrancamiento `interface` de un refuerzo usa su propio
`friction_angle` y no cambia. Las tres son reglas que relacionan dos partes del documento: **las valida solo el motor**, y el
esquema las acepta.

Con una grieta automática:

<!-- ogs-fragmento base=hb-roca-sa ruta=analysis.tension_crack esperado=error:analysis.tension_crack.depth~"auto"~no~se~admite~con~materiales~hoek_brown,~shansep,~barton_bandis~o~shear_normal;~use~una~profundidad~fija esquema=acepta -->
```json
{ "depth": "auto", "water_fill": 0.0 }
```

Con un pilote de Ito-Matsui:

<!-- ogs-fragmento base=hb-roca-sa ruta=reinforcements esperado=error:lateral_pressure~(Ito-Matsui)~no~se~admite~con~materiales~hoek_brown,~shansep,~barton_bandis~o~shear_normal esquema=acepta -->
```json
[ { "type": "pile", "id": "P1", "x1": 21.0, "y1": 20.0, "x2": 21.0, "y2": 10.0, "spacing": 2.4, "application": "passive",
    "direction": "angle", "angle": 0, "lateral_pressure": { "model": "ito_matsui", "diameter": 0.8, "location": "centroid" } } ]
```

## v0.7: búsqueda global no circular

La versión `"0.7"` agrega `analysis.search.non_circular.global`: una etapa que **genera** superficies no circulares
propias y las refina, además del refinamiento desde los círculos de la v0.6. El esquema es
[`schema/ogs-0.7.schema.json`](../schema/ogs-0.7.schema.json). **Un modelo sin `global` da la misma salida, byte a byte,
que la 0.5.1** (con la versión del motor normalizada). **El resultado nunca empeora:** el refinamiento de la v0.6 se calcula
siempre, sin cambios, y la etapa global solo lo reemplaza si da un FS estrictamente menor y su superficie es elegible.

La v0.7 se publicó con la 0.6.0. La 0.5.1 llega hasta el formato v0.6.

### Versión mínima 0.7

`analysis.search.non_circular.global` exige `"0.7"`. Con una versión menor, el error es

```
InvalidModel: analysis.search.non_circular.global requiere version "0.7"
```

Un `global: null` cuenta como ausente y no exige nada. Con `"0.7"` quedan abiertas todas las puertas anteriores: un modelo
0.7 admite Hoek-Brown, SHANSEP, refuerzos, grieta y lo demás. **La web** guarda `"0.7"` solo si el modelo tiene `global`.

**La versión en memoria de la web es un piso.** Sube cuando un campo la exige y nunca baja. Lo que va al motor y al archivo es
siempre la versión mínima de los campos del modelo (`minimalVersion`). Por eso, al desmarcar «Búsqueda global», el archivo
guardado vuelve a `"0.6"` aunque el documento en memoria siga en `"0.7"` hasta que se guarde o se deshaga.

### Campos

`global` es un objeto opcional dentro de `analysis.search.non_circular`. Todos sus campos son opcionales, no admite otros
campos y `{}` es válido: toma todos los valores por defecto.

| Campo | Tipo | Por defecto | Rango | Significado |
|---|---|---|---|---|
| `algorithm` | cadena | `"auto"` | `"auto"`, `"block"` o `"annealing"` | Con `auto`, corre `block` si el modelo tiene contactos entre regiones y `annealing` si no |
| `generated` | entero | `500` | [50, 2000] | Candidatos admisibles que se generan y evalúan |
| `seed` | entero | `0` | [0, 2^53 − 1] | Semilla del generador pseudoaleatorio |
| `polish` | booleano | `true` | — | Pulido final; solo corre si gana la etapa global |

- Un `null` en cualquiera de los cuatro campos equivale a omitirlo.
- **`global` solo admite un objeto.** Un arreglo (`[]`, `["block", 60, 0, false]`) es `InvalidModel`, igual que un `non_circular`
  escrito como arreglo. Antes de la corrección de la revisión adversarial, el motor aceptaba un arreglo y lo leía por posición.
- **Los enteros no llevan punto decimal.** `generated: 50.0` y `seed: 0.0` son inválidos en el motor
  (`invalid type: floating point 50.0, expected usize`), como ya pasa con `slices` y `seeds`. El esquema, que sigue JSON Schema
  2020-12, sí acepta `50.0` como un entero: es una diferencia conocida entre los dos.
- **El tipo equivocado en un enum da `Json`.** `algorithm: 123` devuelve `Json: el texto no es un JSON válido` y no
  `InvalidModel`, que sería lo preciso. Es la misma clasificación que ya tienen los enums de la v0.6 (`analysis.methods` o
  `interslice.function` con un número). Un texto que no es una variante (`"path"`) sí es `InvalidModel`.
- **Los mensajes de rango** son iguales en el motor y en la web, letra por letra: `analysis.search.non_circular.global.generated
  debe estar en [50, 2000], no 49` y, para la semilla, `[0, 9007199254740991]`.
- **Bishop no se admite**, igual que con `non_circular` a secas: el error es el de la v0.6 y cubre `global`.
- `global` solo existe dentro de `non_circular`. El objeto `non_circular` puede ser `{ "global": {} }`: `seeds` y
  `max_vertices` toman sus valores por defecto (3 y 33).
- No hay reglas nuevas que crucen partes del documento.

### Cómo funciona

La etapa corre por método de cálculo, después de la búsqueda circular de ese método:

1. **El refinamiento de la v0.6, sin cambios.** Da el FS de referencia F₀ y su superficie.
2. **La generación,** según `algorithm`. Cada candidato admisible se evalúa con la guarda de tracción de más abajo.
   - **`block`** (bloque sobre una capa débil). La **capa** es el conjunto de aristas de contacto de la región de menor
     resistencia relativa ρ = τ / (γ · z), con z la profundidad bajo el terreno del centroide de la región y τ la
     resistencia que el motor calcula en el esfuerzo vertical efectivo σ′v = γ · z · (1 − ru). **Los cuatro modelos de
     resistencia compiten**, cada uno con su función:

     | Material | ρ |
     |---|---|
     | Mohr-Coulomb | c / (γ · z) + (1 − ru) · tan φ |
     | `undrained` | Su(z) / (γ · z) |
     | Hoek-Brown | τ(σ′n = σ′v) / (γ · z), con la envolvente del motor |
     | SHANSEP | Su(σ′v) / (γ · z), con la función del motor |

     La primera versión del bloque dejaba fuera a Hoek-Brown y SHANSEP. Con una capa débil de roca fracturada o de arcilla
     blanda SHANSEP, el resultado era el del recocido, de 26 % a 29 % sobre el FS del bloque real (V053 con `layer_4`
     modificada: 1,0844, frente a 0,7724 con Hoek-Brown y 0,7563 con SHANSEP después de la corrección). Ya no pasa. El generador traza 2 o 3 segmentos sobre la capa y los une al
     terreno con dos proyecciones inclinadas entre 15° y 75° sobre la horizontal; cada proyección se calcula por la
     intersección exacta del rayo con el terreno, no por pasos. Muestrea con una secuencia de Halton, y la semilla es una
     **rotación de Cranley-Patterson** de esa secuencia (la semilla 0 no rota). Con `block` explícito y sin contactos, usa
     las «bases» (aristas no verticales cuyo lado exterior queda fuera de todas las regiones) y no recurre al recocido.
   - **`annealing`** (recocido simulado). Parte de la polilínea de 9 vértices del círculo semilla 1 y perturba las
     profundidades de sus 7 vértices interiores, con enfriamiento geométrico y criterio de Metropolis sobre el FS elegible.
     El círculo de partida se evalúa, pero no cuenta como candidato.
   - **`auto`** elige `block` solo si la capa elegida tiene al menos una arista de contacto. Las «bases» nunca cuentan para
     esta elección. Si el bloque agota sus intentos (20·`generated`) sin ningún candidato admisible, `auto` corre
     `annealing` con el mismo `generated`, e informa `"annealing"`. Un talud homogéneo no tiene contactos: corre
     `annealing`. La altura H del recocido es el relieve del terreno; si el relieve es menor que 10⁻³ del alto del modelo, es
     el alto del modelo.
3. **La selección y el descarte sucesivo.** Se toman los 4 mejores candidatos elegibles, con entradas y salidas distintas
   (la regla del 5 % del rango de la búsqueda). Cada uno recibe un refinamiento corto de 60 evaluaciones y quedan 3; luego,
   uno de 150 y queda 1. Ese uno recibe el refinamiento completo de la v0.6 (niveles de 9, 17 y 33 vértices y 1500
   evaluaciones). **`max_vertices` también acota la etapa global:** los niveles se cortan en ese tope, igual que en el
   refinamiento de la v0.6, y con `max_vertices: 9` la polilínea ganadora tiene 9 vértices. En cada nivel y ronda, el
   refinamiento guarda el mejor par (puntos, FS) y nunca devuelve un FS mayor que el de su entrada.
4. **La comparación.** Si el FS del candidato refinado es menor que F₀ − 1e-6, gana `global`. Si `polish` es `true`, la
   superficie se pule: hasta 4 ciclos, mientras la ganancia del ciclo supere 0,001, con un presupuesto de 3000 evaluaciones.
   Si no, gana `refinement` y no se pule.
5. **El reporte** (véase abajo).

**Presupuesto.** Con los valores por defecto, la etapa global evalúa a lo sumo 500 + 4·60 + 3·150 + 1500 + 3000 = **5690**
candidatos (unos 5700, más el círculo de partida del recocido), y no los 8000 del contrato original, que refinaba tres
polilíneas con 1500 evaluaciones cada una. En los 55 modelos medidos, el máximo fue 4064. La búsqueda circular y el
refinamiento de la v0.6 se suman aparte.

**La guarda de tracción.** Una búsqueda global puede hallar superficies en la rama con tracción (la raíz de λ de E12e),
con un FS bajo que no existe. Por eso un candidato solo es elegible si la solución converge **y** sus notas no incluyen
`negative_lambda` ni `negative_effective_normal_major`. No compite y el optimizador lo trata como inválido; si es un
candidato de la generación, cuenta en `tension_rejected`. Las notas `negative_effective_normal` y `multiple_admissible_roots` no excluyen. El refinamiento de la
v0.6 no se toca: su comportamiento con λ < 0 sigue siendo el de la v0.6 y se sigue informando.

**Determinismo.** El generador es SplitMix64, sin dependencias nuevas. El resultado es el mismo en dos corridas y con o sin la
característica `parallel` del motor, byte a byte. La igualdad entre el motor nativo y WASM no se promete: en Chrome real
(HeadlessChrome 158), el FS de V053 y de S2 coincidió con el nativo a 1,8e-14 o menos (a 1,3e-15 o menos en el resultado con
`global`).

### La salida de la búsqueda global

`search.non_circular.global` solo aparece si hay `global` en la entrada. Sus 11 campos:

| Campo | Tipo | Significado |
|---|---|---|
| `algorithm` | cadena | El algoritmo que corrió: `"block"` o `"annealing"`. Nunca `"auto"` |
| `generated` | entero | Candidatos admisibles generados y evaluados (≤ `generated` de la entrada) |
| `attempts` | entero | Intentos geométricos, incluidos los no admisibles (≤ 40·`generated`) |
| `converged` | entero | Candidatos de la generación con solución convergida |
| `eligible` | entero | Convergidos que pasan la guarda de tracción |
| `tension_rejected` | entero | Convergidos de la **generación** que rechazó la guarda: `converged = eligible + tension_rejected` |
| `refined` | entero | Polilíneas que llegaron al refinamiento completo de 1500 evaluaciones: 0 o 1 |
| `evaluated` | entero | Evaluaciones del motor en toda la etapa global: generación, refinamiento y pulido |
| `polish_evaluated` | entero | Evaluaciones del pulido (0 si no corrió) |
| `global_fos` | número o `null` | El mejor FS elegible de la etapa global, después de refinar y pulir; `null` si no hubo ninguno |
| `winner` | cadena | `"global"` o `"refinement"` |

- **`tension_rejected` cuenta solo la generación,** no el refinamiento ni el pulido. Las rondas cortas del descarte sucesivo
  suman a `evaluated`, pero no a `refined`.
- `seeds`, `evaluated`, `seed_fos` y `polyline_fos`, del nivel de `search.non_circular`, siguen significando lo mismo que en
  la v0.6: describen el refinamiento. El `evaluated` de `global` es aparte.
- **La superficie crítica es la del ganador:** una polilínea (`{ "points": [...] }`). Si gana `"refinement"`, es la misma que
  en la v0.6.
- Con `winner = "refinement"`, `global_fos` es el mejor FS elegible del generador, sin pulir, y puede ser mayor que el `fos`
  del resultado.

**Dos notas nuevas,** en el lugar de las notas del método (`warnings`):

- **`non_circular_global_no_candidates`:** `eligible = 0`. El generador no dio ninguna superficie elegible y el resultado es el
  del refinamiento. Pasa, por ejemplo, en un talud sin círculo semilla elegible para el recocido.
- **`non_circular_global_tension_rejected`:** la guarda rechazó al menos una superficie con un FS menor que el reportado, en
  **cualquier parte de la etapa global** (generación, refinamiento o pulido). Hay un FS menor en la rama con tracción, y no se
  tomó. No es un error: compare con la búsqueda circular y revise N′ por dovela. Como `tension_rejected` cuenta solo la
  generación, la nota puede salir con `tension_rejected = 0`: lo rechazado estaba en el refinamiento o en el pulido.

#### Ejemplo: V053, un talud con una capa débil

V053 (Greco, 1996, ejemplo 5): el programa A comercial publica 1,01 con una búsqueda no circular. El mejor círculo da Spencer
1,0917 y el refinamiento de la v0.6, 1,0847 (+7,4 % sobre el publicado). Con `global: {}`, el bloque halla el mecanismo de la
capa débil y Spencer da **1,0103** (+0,02 % frente a cSlope, que evalúa esa misma polilínea en 1,0101):

<!-- ogs-ejemplo nombre=global-v053 estado=converged fos=spencer:1.0103 nc=spencer:seeds:3,spencer:evaluated:4500,spencer:seed_fos:1.0917,spencer:polyline_fos:1.0847 superficie=polilinea:33 -->
```json
{
  "format": "opengeoslide",
  "version": "0.7",
  "meta": {
    "id": "ejemplo-busqueda-global",
    "title": "V053 (Greco, 1996, ejemplo 5): talud con una capa débil y búsqueda global"
  },
  "units": "SI",
  "materials": [
    {
      "id": "layer_1",
      "name": "Layer 1",
      "model": "mohr_coulomb",
      "unit_weight": 20.0,
      "cohesion": 9.8,
      "friction_angle": 35.0
    },
    {
      "id": "layer_2",
      "name": "Layer 2",
      "model": "mohr_coulomb",
      "unit_weight": 19.0,
      "cohesion": 58.8,
      "friction_angle": 25.0
    },
    {
      "id": "layer_3",
      "name": "Layer 3",
      "model": "mohr_coulomb",
      "unit_weight": 21.5,
      "cohesion": 19.8,
      "friction_angle": 30.0
    },
    {
      "id": "layer_4",
      "name": "Layer 4",
      "model": "mohr_coulomb",
      "unit_weight": 21.5,
      "cohesion": 9.8,
      "friction_angle": 16.0
    }
  ],
  "regions": [
    {
      "material": "layer_1",
      "polygon": [[100.0, 40.0], [145.0, 70.0], [240.0, 70.0], [240.0, 55.0], [190.0, 55.0]]
    },
    {
      "material": "layer_2",
      "polygon": [[75.0, 30.0], [95.0, 40.0], [100.0, 40.0], [190.0, 55.0], [240.0, 55.0], [240.0, 30.0]]
    },
    {
      "material": "layer_3",
      "polygon": [[0.0, 0.5], [0.0, 20.0], [55.0, 20.0], [75.0, 30.0], [240.0, 30.0], [240.0, 15.5], [150.0, 15.5]]
    },
    {
      "material": "layer_4",
      "polygon": [[0.0, 0.0], [0.0, 0.5], [150.0, 15.5], [240.0, 15.5], [240.0, 15.0], [150.0, 15.0]]
    }
  ],
  "water": { "unit_weight": 9.807, "piezometric_line": [[0.0, 20.0], [55.0, 20.0], [75.0, 30.0], [95.0, 40.0], [100.0, 40.0], [190.0, 55.0], [240.0, 55.0]] },
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["spencer"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "search": {
      "type": "circular_entry_exit",
      "entry": [145.0, 240.0],
      "exit": [0.0, 55.0],
      "n_entry": 20,
      "n_exit": 20,
      "n_radius": 20,
      "max_radius_factor": 5.0,
      "refine": true,
      "non_circular": { "seeds": 3, "max_vertices": 33, "global": {} }
    }
  }
}
```

El informe de `ogs analyze` para ese modelo (aquí sin `surface` ni `slices`; la superficie es una polilínea de 33 vértices,
de (29,15; 20,0) a (164,37; 70,0)):

```json
{
  "method": "spencer",
  "fos": 1.0103002234001155,
  "status": "converged",
  "iterations": 43,
  "lambda": 0.24921243035717122,
  "search": {
    "evaluated": 10561,
    "valid": 8207,
    "non_circular": {
      "seeds": 3,
      "evaluated": 4500,
      "seed_fos": 1.0916705168536467,
      "polyline_fos": 1.0847376214469184,
      "global": {
        "algorithm": "block",
        "generated": 500,
        "attempts": 3252,
        "converged": 203,
        "eligible": 203,
        "tension_rejected": 0,
        "refined": 1,
        "evaluated": 3349,
        "polish_evaluated": 659,
        "global_fos": 1.0103002234001155,
        "winner": "global"
      }
    }
  },
  "warnings": []
}
```

Se lee así: de 500 candidatos admisibles (3252 intentos), 203 convergieron y los 203 pasaron la guarda. Uno se refinó, y el
pulido gastó 659 evaluaciones. `global_fos` (1,0103) es menor que `polyline_fos` (1,0847), así que gana `global`.

#### Valores y variantes

`{}` equivale a `auto`, 500 candidatos, semilla 0 y pulido. Los campos `null` también:

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=ok esquema=acepta estado=converged fos=spencer:1.0103 nc=spencer:seeds:3,spencer:evaluated:4500 superficie=polilinea:33 -->
```json
{ "algorithm": null, "generated": null, "seed": null, "polish": null }
```

**Recocido.** El recocido no usa el contacto con la capa débil. En V053, Spencer da 1,0844, casi el del refinamiento:

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=ok esquema=acepta estado=converged fos=spencer:1.0844 superficie=polilinea:33 -->
```json
{ "algorithm": "annealing" }
```

**Menos candidatos.** Con 100, la etapa global cuesta menos (2699 evaluaciones) y en V053 da 1,0079. **No es una regla:** más
candidatos no garantizan un FS menor, porque el orden de los candidatos crudos predice mal el FS refinado.

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=ok esquema=acepta estado=converged fos=spencer:1.0079 superficie=polilinea:33 -->
```json
{ "generated": 100 }
```

**Otra semilla.** El resultado cambia con la semilla, y es el mismo con la misma semilla. Con 48 semillas (de 0 a 47), V053
dio de 1,0029 a 1,0239, todas dentro de la banda publicada (véase [Verificación](verificacion.md#búsqueda-global-no-circular-v07)):

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=ok esquema=acepta estado=converged fos=spencer:1.0068 superficie=polilinea:33 -->
```json
{ "seed": 12345 }
```

**Sin pulido.** En V053 el pulido cuesta 659 evaluaciones y baja el FS en 0,0001 (1,0104 sin pulir):

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=ok esquema=acepta estado=converged fos=spencer:1.0104 superficie=polilinea:33 -->
```json
{ "polish": false }
```

**`global: null`** cuenta como ausente: el resultado es el del refinamiento de la v0.6 (1,0847) y no hay objeto `global` en
la salida:

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=ok esquema=acepta estado=converged fos=spencer:1.0847 superficie=polilinea:33 -->
```json
null
```

**Con otros métodos.** Spencer, Morgenstern-Price y los dos Janbu admiten `global`; Bishop no.

#### Ejemplo de la nota `non_circular_global_tension_rejected`: V051

V051 con `global: {}` (`verification/global/models/V051.json`, con la versión cambiada a `"0.7"` y `"global": {}` agregado).
Gana `refinement` con 0,7071 (el publicado es 0,707). El generador halló 305 candidatos convergidos, de los cuales la guarda
rechazó 30 por tracción (`tension_rejected = 30`), y el mejor elegible dio 0,7285: no mejora al refinamiento. Las notas del
método:

```
load_outside_mass, negative_effective_normal, non_circular_large_change, non_circular_global_tension_rejected
```

Sin la guarda, el generador habría tomado una superficie con un FS de 0,630, que cSlope evalúa en 1,048 (X37 §4.2).

#### Rechazos

Con 49 candidatos, el mínimo es 50:

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=error:analysis.search.non_circular.global.generated~debe~estar~en~[50,~2000] esquema=rechaza -->
```json
{ "generated": 49 }
```

Con 2001 candidatos:

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=error:analysis.search.non_circular.global.generated~debe~estar~en~[50,~2000] esquema=rechaza -->
```json
{ "generated": 2001 }
```

Con una semilla fuera de [0, 2^53 − 1]:

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=error:analysis.search.non_circular.global.seed~debe~estar~en~[0,~9007199254740991] esquema=rechaza -->
```json
{ "seed": 9007199254740992 }
```

Con un algoritmo que no existe (el recorrido de rutas, *path search*, no está en la v0.7):

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=error:unknown~variant~`path` esquema=rechaza -->
```json
{ "algorithm": "path" }
```

Con un campo desconocido:

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=error:unknown~field~`foo` esquema=rechaza -->
```json
{ "foo": 1 }
```

Con un entero escrito con punto decimal. **El esquema lo acepta y el motor lo rechaza** (la diferencia está en
[Campos](#campos)):

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=error:invalid~type:~floating~point~`50.0`,~expected~usize esquema=acepta -->
```json
{ "generated": 50.0 }
```

Con un arreglo en lugar de un objeto:

<!-- ogs-fragmento base=global-v053 ruta=analysis.search.non_circular.global esperado=error:invalid~type:~sequence,~expected~un~objeto esquema=rechaza -->
```json
["block", 60, 0, false]
```

Con `version` `"0.6"`:

<!-- ogs-fragmento base=global-v053 ruta=version esperado=error:analysis.search.non_circular.global~requiere~version~"0.7" esquema=rechaza -->
```json
"0.6"
```

Con Bishop. **Este rechazo es solo del motor:**

<!-- ogs-fragmento base=global-v053 ruta=analysis.methods esperado=error:el~método~bishop~no~se~admite~con~analysis.search.non_circular esquema=acepta -->
```json
["bishop", "spencer"]
```

## v0.8: resistencia de roca y discontinuidades

La versión `"0.8"` agrega cinco capacidades. Todas actúan sobre la resistencia de la base de cada dovela:

1. **Material `barton_bandis`**: la ley no lineal de una discontinuidad rugosa (Barton y Choubey, 1977).
2. **Material `shear_normal`**: la resistencia τ–σ′n dada por una curva de puntos.
3. **Moduladora `anisotropy`**: multiplica la resistencia según la inclinación de la base.
4. **Familias de juntas `joints`**: de una a cuatro familias sobre una roca `mohr_coulomb` o `hoek_brown`.
5. **Resistencia residual**: `residual` en el material y `analysis.strength_state` en el análisis.

Las leyes no lineales nuevas entran en el lazo de σ′n de Hoek-Brown, generalizado a todas ellas
([El lazo por dovela](#el-lazo-por-dovela)). Los métodos de equilibrio no cambian: reciben (c, tan φ) por dovela,
como antes. El esquema es [`schema/ogs-0.8.schema.json`](../schema/ogs-0.8.schema.json).

### Versión mínima 0.8

Exigen `"0.8"`: los modelos `barton_bandis` y `shear_normal`; los campos `phi_r`, `jrc`, `jcs`, `strength_curve`,
`anisotropy`, `joints` y `residual` de un material; y `analysis.strength_state`. Un `null` cuenta como ausente.
Con una versión menor, el error es el que imprime el motor para el primer campo que la exige. Para un material
`barton_bandis` en `materials[0]`, con `version` `"0.7"`:

```
InvalidModel: materials[0].model = "barton_bandis" requiere version "0.8"
```

La compuerta recorre los materiales en orden y, en cada uno, mira primero `model` y después sus campos
([Compuerta de versión](#compuerta-de-versión)).

La web guarda `"0.8"` solo si el modelo tiene alguno de esos campos.

### Material Barton-Bandis (`model: "barton_bandis"`)

Campos del material:

| Campo | Obligatorio | Rango | Significado |
|---|---|---|---|
| `unit_weight` | sí | — | peso unitario |
| `phi_r` | sí | finito, en (0, 70) | ángulo de fricción residual φr, en grados |
| `jrc` | sí | finito, en [0, 20] | coeficiente de rugosidad de la junta (JRC) |
| `jcs` | sí | finito, > 0 | resistencia a compresión de las paredes (JCS), en la unidad de esfuerzo del modelo: kPa en SI, psf en imperial |

Opcionales: `unit_weight_sat` y `ru`, con `ru` en [0, 1). Son **prohibidos** `cohesion`, `friction_angle`, los campos
`undrained_*` y `strength_*` (de `strength_datum` y `strength_gradient` en adelante), `ucs`, `gsi`, `mi`, `disturbance`,
`shansep`, `strength_curve`, `anisotropy`, `joints` y `residual`. Un campo prohibido da, por ejemplo:

```
InvalidModel: el material 'soil' con model "barton_bandis" no admite el campo 'cohesion'
```

**La ley.** Con σ = σ′n, el esfuerzo normal efectivo de la base:

- si σ′n ≤ 0, τ = 0: no hay resistencia a la tracción;
- θ = φr + JRC·log₁₀(JCS/σ′n) si σ′n < JCS, y θ = φr si σ′n ≥ JCS: a partir de JCS el término de rugosidad
  se anula y no se vuelve negativo;
- θ = min(θ, 70°): el tope de 70° para el ángulo total no es un parámetro;
- τ = σ′n · tan θ.

**La tangente** en σ′n > 0: si el tope está activo o σ′n ≥ JCS, (c, tan φ) = (0, tan θ). Si no, con
s = tan θ − sec²θ · JRC · π / (180 · ln 10): si s ≤ 0, (c, tan φ) = (τ, 0); si s > 0, (c, tan φ) = (τ − σ′n · s, s).
Con σ′n ≤ 0, (c, tan φ) = (0, 0).

El ejemplo es la geometría de [`examples/acads1a.ogs.json`](../examples/acads1a.ogs.json) con el suelo en
Barton-Bandis (φr 30°, JRC 8, JCS 1000 kPa):

<!-- ogs-ejemplo nombre=bb-talud estado=converged fos=bishop:1.9429,spencer:1.9425 pasadas=bishop:10,spencer:8 ley=barton_bandis -->
```json
{
  "format": "opengeoslide",
  "version": "0.8",
  "meta": {
    "id": "ejemplo-barton-bandis",
    "title": "Talud con resistencia Barton-Bandis"
  },
  "units": "SI",
  "materials": [
    {
      "id": "soil",
      "name": "Suelo",
      "model": "barton_bandis",
      "unit_weight": 20.0,
      "phi_r": 30.0,
      "jrc": 8.0,
      "jcs": 1000.0
    }
  ],
  "regions": [
    {
      "material": "soil",
      "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]
    }
  ],
  "slope": {
    "direction": "auto"
  },
  "analysis": {
    "methods": ["bishop", "spencer"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "search": {
      "type": "circular_entry_exit",
      "n_entry": 20,
      "n_exit": 20,
      "n_radius": 20,
      "max_radius_factor": 5.0,
      "refine": true
    }
  }
}
```

Con `"version": "0.7"`, el mismo documento da el error de la versión mínima:

<!-- ogs-fragmento base=bb-talud ruta=version esperado=error:materials[0].model~=~"barton_bandis"~requiere~version~"0.8" esquema=rechaza -->
```json
"0.7"
```

Bishop da 1,9429 y Spencer 1,9425. Los fragmentos siguientes cambian un campo del ejemplo:

<!-- ogs-fragmento base=bb-talud ruta=materials.0.jrc esperado=error:el~JRC~del~material~'soil'~debe~estar~en~[0,~20] esquema=rechaza -->
```json
25.0
```

<!-- ogs-fragmento base=bb-talud ruta=materials.0.phi_r esperado=error:el~phi_r~del~material~'soil'~debe~ser~finito~y~estar~en~(0,~70) esquema=rechaza -->
```json
75.0
```

<!-- ogs-fragmento base=bb-talud ruta=materials.0.jcs esperado=error:el~JCS~del~material~'soil'~debe~ser~finito~y~>~0 esquema=rechaza -->
```json
0.0
```

<!-- ogs-fragmento base=bb-talud ruta=materials.0.cohesion esperado=error:no~admite~el~campo~'cohesion' esquema=rechaza -->
```json
3.0
```

<!-- ogs-fragmento base=bb-talud ruta=materials.0.phi_r esperado=error:requiere~el~campo~'phi_r' esquema=rechaza -->
```json
null
```

### Material curva τ–σ′n (`model: "shear_normal"`)

Campos del material: `unit_weight` y `strength_curve`, obligatorios. `strength_curve` es una lista de 2 a 100 pares
`[σ′n, τ]` en la unidad de esfuerzo del modelo, con valores finitos, σ′n ≥ 0 **estrictamente creciente** y τ ≥ 0.
No se exige que τ sea convexa ni creciente. Opcionales: `unit_weight_sat` y `ru`. Son prohibidos los demás campos de
resistencia, `anisotropy`, `joints` y `residual`. `strength_curve` queda prohibido en los demás modelos de material.

**La ley.** La interpolación es lineal entre puntos. Fuera del rango se extiende el primer o el último tramo, y τ se
recorta a ≥ 0. Si una dovela tiene σ′n mayor que el último punto, sale la nota
`shear_normal_extrapolated` ([Avisos y estados nuevos](#avisos-y-estados-nuevos)).

**La tangente** en σ′n > 0 usa el tramo k, el primero cuyo extremo derecho es ≥ σ′n (en un punto de quiebre vale el
tramo de la izquierda); si σ′n está fuera del rango, el primero o el último tramo. Con su pendiente m:

- τ = max(0, τ_(k−1) + (σ′n − σ_(k−1)) · m);
- si m ≤ 0, (c, tan φ) = (τ, 0);
- si c = τ − σ′n · m ≥ 0, (c, tan φ) = (c, m);
- si no, la secante por el origen: (c, tan φ) = (0, τ/σ′n).

**En tracción** (σ′n ≤ 0), la base conserva τ(0) del primer tramo, sin fricción: (c, tan φ) = (max(0, τ(0)), 0). Es más
conservador que cSlope, que en tracción deja una cohesión positiva. Esa diferencia está documentada aquí y se avisa
con `nonlinear_tension`.

El ejemplo usa la geometría del caso V100 ([`verification/cases/V100.json`](../verification/cases/V100.json),
Jiang, Baker y Yamagami, 2003) con una curva de cinco puntos y rᵤ = 0,3:

<!-- ogs-ejemplo nombre=curva-talud estado=converged fos=bishop:1.5763,spencer:1.5771 pasadas=bishop:13,spencer:13 ley=shear_normal -->
```json
{
  "format": "opengeoslide",
  "version": "0.8",
  "meta": {
    "id": "ejemplo-curva-tau-sigma",
    "title": "Talud con curva τ–σ′n (corte de 1 en 4)"
  },
  "units": "SI",
  "materials": [
    {
      "id": "clay",
      "name": "Arcilla",
      "model": "shear_normal",
      "unit_weight": 20.0,
      "ru": 0.3,
      "strength_curve": [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]]
    }
  ],
  "regions": [
    {
      "material": "clay",
      "polygon": [[0.0, 0.0], [0.0, 10.0], [16.0, 10.0], [96.0, 30.0], [112.0, 30.0], [112.0, 0.0]]
    }
  ],
  "slope": {
    "direction": "auto"
  },
  "analysis": {
    "methods": ["bishop", "spencer"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "search": {
      "type": "circular_entry_exit",
      "n_entry": 20,
      "n_exit": 20,
      "n_radius": 20,
      "max_radius_factor": 5.0,
      "refine": true
    }
  }
}
```

Fragmentos de rechazo de la curva:

<!-- ogs-fragmento base=curva-talud ruta=materials.0.strength_curve esperado=error:debe~tener~de~2~a~100~pares,~no~1 esquema=rechaza -->
```json
[[0, 0]]
```

<!-- ogs-fragmento base=curva-talud ruta=materials.0.strength_curve esperado=error:debe~tener~σ′n~estrictamente~creciente esquema=acepta -->
```json
[[0, 0], [1, 1.4], [1, 2.0], [10, 8.8]]
```

<!-- ogs-fragmento base=curva-talud ruta=materials.0.strength_curve esperado=error:debe~tener~τ~≥~0 esquema=rechaza -->
```json
[[0, 0], [1, -1.4], [10, 8.8]]
```

<!-- ogs-fragmento base=curva-talud ruta=materials.0.strength_curve esperado=error:debe~tener~σ′n~≥~0 esquema=rechaza -->
```json
[[-1, 0], [1, 1.4], [10, 8.8]]
```

### Moduladora de anisotropía (`anisotropy`)

**Dónde se admite:** en `mohr_coulomb`, `undrained` y `shansep`. En los demás modelos está prohibida.

**Forma:** de 2 a 50 pares `[α, f]`, con valores finitos: α en [−90, 90] **estrictamente creciente** y f ≥ 0.

**El signo de α está en el marco del deslizamiento.** α es la inclinación de la base de la dovela, en grados, medida en
el sentido en que se desliza el talud. Es positiva donde la base baja en ese sentido (la parte alta de la superficie,
cerca del escarpe) y negativa donde sube (cerca del pie). Es el sentido del deslizamiento, no el de la sección, el que
fija el signo. Por eso, en el espejo de un modelo, la moduladora **no** se refleja (véase más abajo).

**El efecto**, sobre el valor de pico o el residual ([Pico y residual](#pico-y-residual-residual-y-analysisstrength_state)):

- `mohr_coulomb`: c′ = c · f y φ′ = min(φ · f, 89,9°), con φ en grados del dato, no `atan(tan φ)`;
- `undrained`: Su · f, después del tope `strength_limit`;
- `shansep`: Su · f, en el punto donde se aplica SHANSEP y en el contacto.

Sin `anisotropy`, ningún cálculo multiplica por 1: el camino es el de hoy. Una función tomada de SLOPE/W debe revisarse
antes de usarla, porque allí el ángulo de la base puede medirse en el marco del modelo y el signo puede ser el contrario.

El ejemplo es la geometría de ACADS 1(a) con un suelo Mohr-Coulomb (c = 10 kPa, φ = 35°) y la función
`[[-90, 1.0], [10, 1.0], [25, 0.6], [45, 0.6], [60, 1.0], [90, 1.0]]`: f baja linealmente de 1 a 0,6 entre 10° y 25°,
vale 0,6 entre 25° y 45°, y sube a 1 entre 45° y 60°.

<!-- ogs-ejemplo nombre=mod-talud estado=converged fos=bishop:1.5218,spencer:1.5456 -->
```json
{
  "format": "opengeoslide",
  "version": "0.8",
  "meta": {
    "id": "ejemplo-moduladora",
    "title": "Talud con moduladora de anisotropía"
  },
  "units": "SI",
  "materials": [
    {
      "id": "soil",
      "name": "Suelo",
      "model": "mohr_coulomb",
      "unit_weight": 20.0,
      "cohesion": 10.0,
      "friction_angle": 35.0,
      "anisotropy": [[-90, 1.0], [10, 1.0], [25, 0.6], [45, 0.6], [60, 1.0], [90, 1.0]]
    }
  ],
  "regions": [
    {
      "material": "soil",
      "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]
    }
  ],
  "slope": {
    "direction": "auto"
  },
  "analysis": {
    "methods": ["bishop", "spencer"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "search": {
      "type": "circular_entry_exit",
      "n_entry": 20,
      "n_exit": 20,
      "n_radius": 20,
      "max_radius_factor": 5.0,
      "refine": true
    }
  }
}
```

Sin la moduladora, el mismo modelo da 2,1748 (Bishop) y 2,1718 (Spencer). Las dovelas de este modelo tienen α entre
5,4° y 43,6°, y sus factores van de 1,0 a 0,6. En el espejo del modelo (x → −x, sin tocar la función) el FS no cambia:
1,5218 y 1,5456. Si además se refleja la función (α → −α), ninguna dovela cae en el tramo de f = 0,6 y todos los factores
valen 1,0: el FS vuelve a 2,1748 y 2,1718.

Fragmentos de rechazo de la moduladora:

<!-- ogs-fragmento base=mod-talud ruta=materials.0.anisotropy esperado=error:debe~tener~α~en~[-90,~90] esquema=rechaza -->
```json
[[-90, 1.0], [95, 1.0]]
```

<!-- ogs-fragmento base=mod-talud ruta=materials.0.anisotropy esperado=error:α~estrictamente~creciente esquema=acepta -->
```json
[[-90, 1.0], [30, 1.0], [20, 1.0], [90, 1.0]]
```

<!-- ogs-fragmento base=mod-talud ruta=materials.0.anisotropy esperado=error:debe~tener~f~≥~0 esquema=rechaza -->
```json
[[-90, -0.5], [90, 1.0]]
```

<!-- ogs-fragmento base=mod-talud ruta=materials.0.anisotropy esperado=error:debe~tener~de~2~a~50~pares,~no~1 esquema=rechaza -->
```json
[[-90, 1.0]]
```

<!-- ogs-fragmento base=mod-talud ruta=materials.0 esperado=error:no~admite~el~campo~'anisotropy' esquema=rechaza -->
```json
{
  "id": "soil",
  "name": "Suelo",
  "model": "hoek_brown",
  "unit_weight": 20.0,
  "ucs": 60000.0,
  "gsi": 55.0,
  "mi": 12.0,
  "disturbance": 0.7,
  "anisotropy": [[-90, 1.0], [90, 1.0]]
}
```

### Familias de juntas (`joints`)

**Dónde se admiten:** en `mohr_coulomb` y `hoek_brown`, que son la roca o la matriz. En los demás modelos están
prohibidas, y un mismo material no admite `joints` y `anisotropy` a la vez.

**Una lista de 1 a 4 familias.** Cada familia tiene:

- `dip`: el buzamiento aparente en la sección, en grados, en [0, 90];
- `dip_direction`: `"right"` (baja hacia +x) o `"left"` (baja hacia −x). Es obligatorio, también con 0° o 90°;
- `a` y `b`: en grados, con 0 ≤ a ≤ b ≤ 90;
- `strength`: un objeto con `model`:
  - `"mohr_coulomb"`, con `cohesion` y `friction_angle`, y un `residual` opcional;
  - `"barton_bandis"`, con `phi_r`, `jrc` y `jcs`, con los rangos de su sección;
  - `"shear_normal"`, con `strength_curve`, con las reglas de su sección.

Una familia no tiene peso ni agua: solo cambia la resistencia de la base.

#### Dos convenciones de ángulo

Hay dos marcos de ángulo, y cada uno tiene su razón:

- **El buzamiento de la junta está en el marco del modelo.** Es un dato geológico de la sección y no depende de hacia
  dónde desliza el talud. La recta de la junta forma con +x el ángulo β = −dip si baja hacia la derecha (`"right"`), y
  β = +dip si baja hacia la izquierda (`"left"`), medido en sentido antihorario. En el espejo de un modelo, el sentido
  **sí** se refleja: `"right"` pasa a `"left"`.
- **La inclinación α de la base, que usa la moduladora, está en el marco del deslizamiento.** En el espejo de un modelo
  no se refleja ([moduladora](#moduladora-de-anisotropía-anisotropy)).

La figura muestra las dos convenciones a la vez: una junta `"right"` con su buzamiento, la base de una dovela, δ, y
la α de la moduladora con su signo. Es un esquema: la junta de 35° no está en el rajo, pero los ángulos de la base son
los de su dovela 0. El deslizamiento del rajo va hacia −x.

```
          y
          ^
          |        base de la dovela
          |       /  θb = +34°: sube hacia +x
          |      /
          |     /     δ = 69°: ángulo agudo entre la base
          |    /           y la junta
 ---------O-----------------------------------> x
          |    \
          |     \
          |      \    junta "right", dip 35°
          |       \   β = −35°: baja hacia +x

  α de la moduladora, en el marco del deslizamiento (sentido −x):
  +34°, porque la base baja en ese sentido.
```

**Cálculo.** Por cada dovela:

1. θb = atan((y_der − y_izq) / ancho), con los extremos de la base. En una superficie polilínea, la familia y el peso t de cada dovela se calculan con la inclinación del tramo original donde está su base (`atan2` de los dos vértices del tramo), igual para todas las dovelas de ese tramo. En un círculo, con la de cada dovela. En una polilínea fija ajustada al terreno (E13c), la prolongación de un extremo toma la inclinación del tramo extremo que prolonga, y un tramo recortado conserva la de su tramo declarado; lo mismo vale para la polilínea ganadora de la búsqueda no circular (E18r). Así no se parte un tramo recto: con el redondeo de cada dovela, un brazo a 45° con buzamiento 53° hacia la derecha y a = b = 8 dejaba 19 de sus 23 dovelas en junta, con un FS de Janbu de 41,758 en vez de 41,606.
2. δ = |θb − β|, y si δ > 90°, δ = 180° − δ. Es el ángulo agudo entre la base y la junta.
3. Gobierna la familia de **menor δ**. En un empate, la de menor índice. En la salida, `joint` cuenta desde 0: la familia 1
   del documento es `joint: 0`.
4. El peso de la roca t: t = 0 si δ ≤ a; t = 1 si δ ≥ b; en el medio, t = (δ − a) / (b − a).
5. La resistencia de la base: con t = 1, la de la matriz; con t = 0, la de la junta; si no, τ(σ′n) =
   (1 − t) · τ_junta(σ′n) + t · τ_matriz(σ′n), y la tangente combina las dos con los mismos pesos. Con dos leyes lineales,
   la resistencia es fija: (c, tan φ) = ((1 − t) · c_j + t · c_m, (1 − t) · tan φ_j + t · tan φ_m), sin lazo. Con una ley no
   lineal, la dovela entra en el lazo de σ′n.

**Tabla de bases.** Las dos primeras filas son dovelas reales del rajo, con los valores de la salida; las otras dos son
bases dadas para mostrar los casos. Las familias son las del ejemplo: la 1, `"left"` con dip 35° y a = 10, b = 20; la 2,
`"right"` con dip 75° y a = 5, b = 10. El peso t de la tabla es el de la familia que gobierna.

| Base | θb | β de la familia 1 | δ de la familia 1 | δ de la familia 2 | Gobierna | t |
|---|---|---|---|---|---|---|
| Dovela 0 del rajo (salida real) | +33,98° | +35° | 1,02° | 71,02° | familia 1 | 0 |
| Dovela 50 del rajo (salida real) | +45,25° | +35° | 10,25° | 59,75° | familia 1 | 0,0251 |
| Base dada, θb = 50° | +50° | +35° | 15,00° | 55,00° | familia 1 | 0,5000 |
| Base dada, θb = 60° | +60° | +35° | 25,00° | 45,00° | familia 1 | 1 |

En las dovelas 0 y 50 del rajo, el `rock_fraction` de la salida es 0 y 0,0251: coincide con t calculado con la regla.

**Con a = b hay un escalón.** El peso t salta de 0 a 1 en un ángulo exacto de la base, y el FS depende de cómo se
parten las dovelas: con 50 dovelas puede variar del orden del 1 % al 2 %, y no se acerca de forma monótona. Use A < B.
Si necesita un escalón, compare el FS con varias particiones (por ejemplo, 50, 100, 200, 400 y 800 dovelas). El motor
avisa con la nota `joint_step` ([Avisos y estados nuevos](#avisos-y-estados-nuevos)); la web la muestra como aviso.

**Límites.** Las caras entre dovelas, la profundidad automática de la grieta, el orden de la búsqueda global y los pilotes
usan la ley de la matriz, sin juntas ni moduladora. La regla «peor caso» entre varias juntas no está en la v0.8; véase
[Limitaciones](limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no).

El ejemplo es el rajo de [`examples/rajo_estratificado.ogs.json`](../examples/rajo_estratificado.ogs.json), tal cual.
Es un ejemplo de demostración, sin valor publicado.

<!-- ogs-ejemplo nombre=rajo-juntas estado=converged fos=bishop:1.0227,spencer:1.0241 pasadas=bishop:8,spencer:3 -->
```json
{
  "format": "opengeoslide",
  "version": "0.8",
  "meta": {
    "id": "rajo_estratificado",
    "title": "Rajo estratificado: macizo Hoek-Brown con estratificación Barton-Bandis y una familia Mohr-Coulomb",
    "notes": "Ejemplo de demostración de la v0.8, sin valor publicado. Pared de rajo de 100 m de alto y 42° de ángulo global; desliza hacia -x. El macizo es Hoek-Brown (σci 60 MPa, GSI 55, mi 12, D 0,7). La estratificación (familia 1) buza 35° hacia fuera del talud (`dip_direction` \"left\": baja hacia la cara) con resistencia Barton-Bandis (φr 26°, JRC 6, JCS 40 MPa); entra en la ventana de 10° a 20° de diferencia con la base. La familia 2 es un diaclasado Mohr-Coulomb (c 20 kPa, φ 32°) que buza 75° hacia el interior del macizo. Los valores son típicos de un macizo de roca dura y no vienen de una mina real."
  },
  "units": "SI",
  "materials": [
    {
      "id": "macizo",
      "name": "Macizo Hoek-Brown con estratificación",
      "model": "hoek_brown",
      "unit_weight": 26.0,
      "unit_weight_sat": null,
      "ucs": 60000.0,
      "gsi": 55.0,
      "mi": 12.0,
      "disturbance": 0.7,
      "joints": [
        {
          "dip": 35.0,
          "dip_direction": "left",
          "a": 10.0,
          "b": 20.0,
          "strength": {
            "model": "barton_bandis",
            "phi_r": 26.0,
            "jrc": 6.0,
            "jcs": 40000.0
          }
        },
        {
          "dip": 75.0,
          "dip_direction": "right",
          "a": 5.0,
          "b": 10.0,
          "strength": {
            "model": "mohr_coulomb",
            "cohesion": 20.0,
            "friction_angle": 32.0
          }
        }
      ]
    }
  ],
  "regions": [
    {
      "material": "macizo",
      "polygon": [[-100, -50], [-100, 0], [0, 0], [110, 100], [250, 100], [250, -50]]
    }
  ],
  "slope": {
    "direction": "right_to_left"
  },
  "analysis": {
    "methods": ["bishop", "spencer"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "search": {
      "type": "circular_entry_exit",
      "n_entry": 20,
      "n_exit": 20,
      "n_radius": 20,
      "max_radius_factor": 5.0,
      "refine": true
    }
  }
}
```

Bishop da 1,0227 y Spencer 1,0241. Las 51 dovelas quedan gobernadas por la familia 1 (`joint: 0`): t = 0 en todas,
salvo la última, con t = 0,0251.

**Control de signo del espejo.** Con el espejo del rajo (x → −x en `regions`, `slope.direction` en `"left_to_right"` y
los `dip_direction` invertidos) el FS es 1,0227 y 1,0241. Si se espeja sin invertir `dip_direction`, el FS da 3,2096 y
3,1969: el sentido de la junta sí cambia el resultado.

Fragmentos de rechazo de las juntas:

<!-- ogs-fragmento base=rajo-juntas ruta=materials.0.joints esperado=error:debe~tener~de~1~a~4~juntas,~no~5 esquema=rechaza -->
```json
[
  {
    "dip": 35.0,
    "dip_direction": "left",
    "a": 10.0,
    "b": 20.0,
    "strength": {
      "model": "barton_bandis",
      "phi_r": 26.0,
      "jrc": 6.0,
      "jcs": 40000.0
    }
  },
  {
    "dip": 75.0,
    "dip_direction": "right",
    "a": 5.0,
    "b": 10.0,
    "strength": {
      "model": "mohr_coulomb",
      "cohesion": 20.0,
      "friction_angle": 32.0
    }
  },
  {
    "dip": 35.0,
    "dip_direction": "left",
    "a": 10.0,
    "b": 20.0,
    "strength": {
      "model": "barton_bandis",
      "phi_r": 26.0,
      "jrc": 6.0,
      "jcs": 40000.0
    }
  },
  {
    "dip": 75.0,
    "dip_direction": "right",
    "a": 5.0,
    "b": 10.0,
    "strength": {
      "model": "mohr_coulomb",
      "cohesion": 20.0,
      "friction_angle": 32.0
    }
  },
  {
    "dip": 35.0,
    "dip_direction": "left",
    "a": 10.0,
    "b": 20.0,
    "strength": {
      "model": "barton_bandis",
      "phi_r": 26.0,
      "jrc": 6.0,
      "jcs": 40000.0
    }
  }
]
```

<!-- ogs-fragmento base=rajo-juntas ruta=materials.0.joints.0.a esperado=error:a~y~b~de~la~junta~1~del~material~'macizo'~deben~ser~finitos,~con~0~≤~a~≤~b~≤~90 esquema=acepta -->
```json
25.0
```

<!-- ogs-fragmento base=rajo-juntas ruta=materials.0.joints.0.dip esperado=error:el~dip~de~la~junta~1~del~material~'macizo'~debe~ser~finito~y~estar~en~[0,~90] esquema=rechaza -->
```json
95.0
```

<!-- ogs-fragmento base=rajo-juntas ruta=materials.0.joints.0 esperado=error:missing~field~`dip_direction` esquema=rechaza -->
```json
{
  "dip": 35.0,
  "a": 10.0,
  "b": 20.0,
  "strength": {
    "model": "barton_bandis",
    "phi_r": 26.0,
    "jrc": 6.0,
    "jcs": 40000.0
  }
}
```

<!-- ogs-fragmento base=rajo-juntas ruta=materials.0 esperado=error:el~material~'macizo'~con~model~"undrained"~no~admite~el~campo~'joints' esquema=rechaza -->
```json
{
  "id": "macizo",
  "name": "Macizo",
  "model": "undrained",
  "unit_weight": 26.0,
  "undrained_strength": 100.0,
  "joints": [
    {
      "dip": 35.0,
      "dip_direction": "left",
      "a": 10.0,
      "b": 20.0,
      "strength": {
        "model": "barton_bandis",
        "phi_r": 26.0,
        "jrc": 6.0,
        "jcs": 40000.0
      }
    },
    {
      "dip": 75.0,
      "dip_direction": "right",
      "a": 5.0,
      "b": 10.0,
      "strength": {
        "model": "mohr_coulomb",
        "cohesion": 20.0,
        "friction_angle": 32.0
      }
    }
  ]
}
```

<!-- ogs-fragmento base=rajo-juntas ruta=materials.0 esperado=error:el~material~'macizo'~no~admite~joints~y~anisotropy~a~la~vez esquema=rechaza -->
```json
{
  "id": "macizo",
  "name": "Macizo",
  "model": "mohr_coulomb",
  "unit_weight": 26.0,
  "cohesion": 10.0,
  "friction_angle": 30.0,
  "joints": [
    {
      "dip": 35.0,
      "dip_direction": "left",
      "a": 10.0,
      "b": 20.0,
      "strength": {
        "model": "barton_bandis",
        "phi_r": 26.0,
        "jrc": 6.0,
        "jcs": 40000.0
      }
    },
    {
      "dip": 75.0,
      "dip_direction": "right",
      "a": 5.0,
      "b": 10.0,
      "strength": {
        "model": "mohr_coulomb",
        "cohesion": 20.0,
        "friction_angle": 32.0
      }
    }
  ],
  "anisotropy": [[-90, 1.0], [90, 1.0]]
}
```

**Una nota `joint_step`.** Con a = b en la familia 1 (`b` pasa de 20° a 10°, igual que `a`), la familia gobierna las
bases con δ ≤ 10° y el escalón entra en el cálculo. El motor emite `joint_step`, y el FS pasa de 1,0227 a 1,0304 con
Bishop y de 1,0241 a 1,0315 con Spencer:

<!-- ogs-fragmento base=rajo-juntas ruta=materials.0.joints.0.b esperado=ok esquema=acepta estado=converged fos=bishop:1.0304,spencer:1.0315 avisos=joint_step -->
```json
10.0
```

### Pico y residual (`residual` y `analysis.strength_state`)

- **`residual`** es `{ "cohesion": c_r, "friction_angle": φ_r }`. Los dos campos son obligatorios, finitos y están en el
  rango de su par de pico, y además c_r ≤ c y φ_r ≤ φ. Va en los materiales `mohr_coulomb` y en la `strength` de una
  familia `mohr_coulomb`; en los demás modelos está prohibido.
- **`analysis.strength_state`** es `"peak"` (el valor por defecto, si falta) o `"residual"`.
- **Con `"residual"`**, todo material `mohr_coulomb` y toda familia `mohr_coulomb` **deben** traer `residual`. Si falta, el
  error es `materials[0].residual es obligatorio con analysis.strength_state "residual"`, o
  `materials[0].joints[k].strength.residual es obligatorio con analysis.strength_state "residual"` para una familia.
  Se usan c_r y φ_r, también como base de la moduladora.
- Barton-Bandis, en material o en familia, toma JRC = 0: τ = σ′n · tan φr.
- `undrained`, `hoek_brown`, `shansep` y `shear_normal` conservan su resistencia de pico. Así lo dice
  [Limitaciones](limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no).
- Con `"peak"`, un `residual` se acepta y se guarda sin usarse.

El ejemplo es la geometría de ACADS 1(a) con un suelo Mohr-Coulomb (c = 10 kPa, φ = 35°) y residual (c_r = 5 kPa,
φ_r = 30°). Con el estado pico, Bishop da 2,1748 y Spencer 2,1718:

<!-- ogs-ejemplo nombre=residual-pico estado=converged fos=bishop:2.1748,spencer:2.1718 -->
```json
{
  "format": "opengeoslide",
  "version": "0.8",
  "meta": {
    "id": "ejemplo-residual-pico",
    "title": "Talud con resistencia residual (estado pico)"
  },
  "units": "SI",
  "materials": [
    {
      "id": "soil",
      "name": "Suelo",
      "model": "mohr_coulomb",
      "unit_weight": 20.0,
      "cohesion": 10.0,
      "friction_angle": 35.0,
      "residual": {
        "cohesion": 5.0,
        "friction_angle": 30.0
      }
    }
  ],
  "regions": [
    {
      "material": "soil",
      "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]
    }
  ],
  "slope": {
    "direction": "auto"
  },
  "analysis": {
    "methods": ["bishop", "spencer"],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "search": {
      "type": "circular_entry_exit",
      "n_entry": 20,
      "n_exit": 20,
      "n_radius": 20,
      "max_radius_factor": 5.0,
      "refine": true
    }
  }
}
```

Con el estado residual, el mismo documento con `analysis.strength_state` en `"residual"`:

<!-- ogs-fragmento base=residual-pico ruta=analysis.strength_state esperado=ok esquema=acepta estado=converged fos=bishop:1.6058,spencer:1.6041 -->
```json
"residual"
```

**Residual de Barton-Bandis.** Con `analysis.strength_state: "residual"`, el ejemplo `bb-talud` da 1,1547 con Bishop y con Spencer, con el aviso `effective_width_below_min`. Es exactamente lo que da el mismo material con JRC = 0, y lo que da un Mohr-Coulomb con c = 0 y φ = 30°. Ese valor es tan 30° / tan β del talud 2H:1V (β = 26,57°): la búsqueda de un material sin cohesión degenera hacia la superficie del talud, por eso sale ese aviso. No es un defecto de la residual.

<!-- ogs-fragmento base=bb-talud ruta=analysis.strength_state esperado=ok esquema=acepta estado=converged fos=bishop:1.1547,spencer:1.1547 avisos=effective_width_below_min -->
```json
"residual"
```

Fragmentos de rechazo del residual:

<!-- ogs-fragmento base=residual-pico ruta=materials.0.residual esperado=error:la~cohesión~residual~del~material~'soil'~debe~ser~finita,~≥~0~y~no~mayor~que~la~de~pico esquema=acepta -->
```json
{ "cohesion": 12.0, "friction_angle": 30.0 }
```

<!-- ogs-fragmento base=residual-pico ruta=materials.0.residual esperado=error:el~ángulo~de~fricción~residual~del~material~'soil'~debe~estar~en~[0,~90) esquema=acepta -->
```json
{ "cohesion": 5.0, "friction_angle": 36.0 }
```

<!-- ogs-fragmento base=rajo-juntas ruta=analysis.strength_state esperado=error:materials[0].joints[1].strength.residual~es~obligatorio esquema=rechaza -->
```json
"residual"
```

### El lazo de σ′n

El lazo de σ′n es el de Hoek-Brown ([El lazo por dovela](#el-lazo-por-dovela)), generalizado a todas las leyes no lineales:

- entran las dovelas no inertes cuya ley de la base es no lineal: Barton-Bandis, curva, Hoek-Brown, o una familia de
  juntas con alguna parte no lineal;
- la primera pasada usa σ′n = max(0, (W/b) · cos²α − u); las siguientes, σ′n = N′/ℓ;
- c y tan φ se promedian con peso 0,5 entre pasadas;
- la convergencia pide dos condiciones: (a) |F − F_anterior| ≤ 1e-6 · |F|, y (b) el cierre de la ley en cada dovela del
  lazo: |c + σ′n · tan φ − τ(σ′n)| ≤ 1e-4 · max(|τ(σ′n)|, τ̄), con τ̄ la media de |τ(σ′n)| en esas dovelas y 1e-12 si
  τ̄ = 0. Si (a) se cumple y (b) no, el lazo sigue con el mismo promedio. El máximo son 50 pasadas; si en la última no se
  cumplen las dos, el estado es `not_converged`.

Janbu clasifica el bloque b₁ con los (c, tan φ) finales de cada dovela. Una familia con c = 0 puede cambiar esa clasificación.

### La salida

- `strength.passes` cuenta las pasadas del lazo. Se omite si el lazo no corrió.
- `strength.slices` agrega, en orden de índice:
  - `{ "index", "law": "barton_bandis" | "shear_normal", "normal_stress" }` en las dovelas de esa ley, en la última pasada;
  - `{ "index", "law": "joint", "joint": k, "rock_fraction": t, "normal_stress"? }` en cada dovela cuya base gobierna una
    familia (t < 1). `normal_stress` solo aparece si la dovela pasó por el lazo;
  - `{ "index", "law": "anisotropy", "factor": f }` en cada dovela con moduladora (Mohr-Coulomb o no drenado);
  - la entrada `shansep` gana un `factor` opcional, que se omite sin moduladora.
- Una dovela tiene una sola entrada. Si una familia gobierna su base, solo sale la entrada `joint`, aunque la matriz
  sea Hoek-Brown.

Recorte real de la salida de Bishop para `bb-talud`:

```json
{
  "strength": {
    "passes": 10,
    "slices": [
      {"law": "barton_bandis", "index": 0, "normal_stress": 1.4838823136781765},
      {"law": "barton_bandis", "index": 1, "normal_stress": 4.41420161608886},
      ...
    ]
  }
}
```

Recorte real de la salida de Bishop para `rajo-juntas`, con la entrada de la familia:

```json
{
  "strength": {
    "passes": 8,
    "slices": [
      {"law": "joint", "index": 0, "joint": 0, "rock_fraction": 0.0, "normal_stress": 4.1384067744455955},
      {"law": "joint", "index": 1, "joint": 0, "rock_fraction": 0.0, "normal_stress": 12.833971577362995},
      ...
    ]
  }
}
```

Recorte real de la salida de Bishop para `mod-talud`, con la entrada de la moduladora:

```json
{
  "strength": {
    "slices": [
      {"law": "anisotropy", "index": 0, "factor": 1.0},
      {"law": "anisotropy", "index": 1, "factor": 1.0},
      ...
    ]
  }
}
```

### Avisos y estados nuevos

| Código | Tipo | Cuándo sale |
|---|---|---|
| `nonlinear_not_converged` | estado `not_converged` | el lazo no converge en 50 pasadas y alguna dovela del lazo no es de Hoek-Brown puro. Si todas lo son, sigue saliendo `hoek_brown_not_converged`, como antes |
| `nonlinear_tension` | nota, una vez por método | en la última pasada, alguna dovela de Barton-Bandis, de curva o de una familia no lineal tiene σ′n ≤ 0 |
| `shear_normal_extrapolated` | nota, una vez por método | en la última pasada, alguna dovela de curva, propia o de una familia, tiene σ′n mayor que el último punto de su curva |
| `joint_step` | nota | alguna base del resultado la gobierna una familia con a = b (según la regla de selección de familias); no cambia el estado ni el FS |
| `joint_tie` | nota | en alguna base, la familia que gobierna y otra del mismo material tienen δ a 1e-9° o menos, y las dos difieren en a, en b o en su ley. Gobierna la de menor índice |

Esta página no tiene un ejemplo que dispare `nonlinear_not_converged`.

La nota `nonlinear_tension` sale con una curva de τ(0) = 5 kPa y rᵤ = 0,9: parte de la base queda en tracción.
La nota `shear_normal_extrapolated` sale si la curva termina en 40 kPa en vez de 1 000:

<!-- ogs-fragmento base=curva-talud ruta=materials.0.strength_curve esperado=ok esquema=acepta estado=converged fos=bishop:1.9315,spencer:1.9326 avisos=shear_normal_extrapolated -->
```json
[[0, 0], [1, 1.4], [10, 8.8334], [40, 28]]
```

<!-- ogs-fragmento base=curva-talud ruta=materials.0 esperado=ok esquema=acepta estado=converged fos=bishop:0.4016,spencer:0.4573 avisos=nonlinear_tension -->
```json
{
  "id": "clay",
  "name": "Arcilla",
  "model": "shear_normal",
  "unit_weight": 20.0,
  "ru": 0.9,
  "strength_curve": [[0, 5], [1, 6.4], [10, 13.8334], [100, 60.735], [1000, 356.66]]
}
```

### Combinaciones no admitidas (v0.8)

- `anisotropy` solo en `mohr_coulomb`, `undrained` y `shansep`. En `hoek_brown`, `barton_bandis` o `shear_normal`, el motor
  responde con el mensaje de campo no admitido, por ejemplo `el material 'soil' con model "barton_bandis" no admite el campo 'anisotropy'`.
- `joints` solo en `mohr_coulomb` y `hoek_brown`. Sobre `undrained`, `shansep`, `barton_bandis` o `shear_normal`, el motor
  responde igual, por ejemplo `el material 'soil' con model "shansep" no admite el campo 'joints'`.
- La grieta de profundidad `"auto"` no admite `barton_bandis` ni `shear_normal`. El mensaje es el mismo que con
  Hoek-Brown o SHANSEP; use una profundidad fija:

<!-- ogs-fragmento base=bb-talud ruta=analysis.tension_crack esperado=error:analysis.tension_crack.depth~"auto"~no~se~admite~con~materiales~hoek_brown,~shansep,~barton_bandis~o~shear_normal esquema=acepta -->
```json
{ "depth": "auto", "water_fill": 0.0 }
```

- Un pilote con `lateral_pressure` (Ito-Matsui) no admite `barton_bandis` ni `shear_normal`:

<!-- ogs-fragmento base=bb-talud ruta=reinforcements esperado=error:lateral_pressure~(Ito-Matsui)~no~se~admite~con~materiales~hoek_brown,~shansep,~barton_bandis~o~shear_normal esquema=acepta -->
```json
[
  {
    "type": "pile",
    "id": "P1",
    "application": "passive",
    "x1": 17.5,
    "y1": 5.0,
    "x2": 17.5,
    "y2": -10.0,
    "spacing": 2.4,
    "direction": "angle",
    "angle": 0,
    "lateral_pressure": {
      "model": "ito_matsui",
      "diameter": 0.8,
      "location": "centroid"
    }
  }
]
```

Las dos reglas de la grieta y del pilote miran el `model` del material. Las familias de juntas no cuentan para ellas:
la grieta y los pilotes usan la ley de la matriz.

Se posponen (véase [Limitaciones](limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no)): la Power Curve, la escala JRCn y JCSn, el spline de la curva, la
regla «peor caso» entre varias familias, SMALM, las juntas sobre `undrained`, `shansep`, `barton_bandis` o `shear_normal`,
la moduladora sobre `hoek_brown`, `barton_bandis` o `shear_normal`, y la resistencia residual de `undrained`, `hoek_brown`,
`shansep` y `shear_normal`.

### Spencer junto al pie con σ′n casi nulo

Spencer puede terminar en `not_converged` con el aviso `no_lambda_root` cuando la superficie sale muy cerca del pie y una
dovela delgada de Barton-Bandis o de Hoek-Brown queda con σ′n casi nulo. Bishop y Morgenstern-Price convergen. Véase
[Limitaciones](limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no).

## Material reservado del muro rígido (`muro-rigido`)

Los archivos anteriores al campo [`role`](#rol-explícito-del-muro-materialsirole-v09) (v0.9) no tienen un campo que diga «este material es un
muro». El puente muro → talud de la aplicación («Revisar la estabilidad global…») crea un talud donde el muro es una región
rígida, y en esos archivos la aplicación reconoce ese material por una convención, no por el esquema (que lo acepta como
cualquier otro material de Mohr-Coulomb). Si algún material del documento tiene `role`, el muro es solo el material con
`role: "rigid_wall"` y esta convención no se aplica (MB-E35.3):

| | Valor |
|---|---|
| `id` reservado | `muro-rigido` |
| `name` | `Muro (región rígida)` |
| `cohesion` (c′) | `5000` kPa |
| `friction_angle` (φ′) | `45`° |

Un material de un talud es **muro rígido** si cumple una de estas dos condiciones:

1. tiene las propiedades del puente, **en SI**: `cohesion` convertida a kPa con las unidades del documento (el factor de «Convertir los
   valores»: en un documento `imperial`, psf ÷ 20,885434…) igual a `5000` con tolerancia relativa de 1e-9, y `friction_angle = 45`
   exacto, con cualquier `id` y `name`. En un documento `imperial` el muro convertido es `cohesion ≈ 104427,17` (psf); `cohesion = 5000`
   en un documento `imperial` (≈ 239 kPa, por ejemplo una roca meteorizada) **no** cumple la condición; o
2. tiene `id = "muro-rigido"` y `name = "Muro (región rígida)"`, con cualquier propiedad y en cualquier sistema de unidades.

Qué cambia cuando un material es el muro rígido:

- si la base de alguna dovela de cualquier método queda en él, el FS **no es válido para la estabilidad global** y la
  aplicación lo marca así (chip, resumen, tabla, Informe, PDF y CSV), con o sin el origen del muro;
- el puente talud → muro no trata ese talud como un terreno: remite al muro original.

Un material con `id = "muro-rigido"` que no cumple ninguna de las dos condiciones (por ejemplo, un suelo natural que se
llamó así, o el muro con el nombre y las propiedades editados) **no se trata como muro**: no bloquea nada y el panel
de diagnósticos lo dice con una nota («El material «…» usa el identificador reservado «muro-rigido» pero no tiene las
propiedades de la región rígida del puente; no se trata como muro»). Evite ese `id` en un suelo propio.

**Límite de un archivo con un material natural que cumple el criterio.** El formato no distingue un muro de un suelo con esas cifras:
un archivo con una roca o un suelo de `cohesion = 5000` kPa y `friction_angle = 45` (en `SI`; en `imperial`, `cohesion ≈ 104427,17`), o con
el `id` y el `name` reservados, se trata como muro. La aplicación lo protege y marca el FS como no válido si una base cae en él. Para
usarlo como suelo, escriba otro valor (por ejemplo, `5100`). El campo `role` de la v0.9 existe justamente para eso: un material con `role: "rigid_wall"` es el muro sin depender de sus
cifras, y un archivo que tiene el rol en algún material no aplica la convención.

**Garantía en la aplicación (MB-E33.9 y MB-E33.10).** En el editor de taludes el material que cumple el criterio está protegido: el panel
Materiales lo muestra solo para leer (con sus leyes y tablas: residual, anisotropía, juntas, curva τ–σ′n, Hoek-Brown y SHANSEP) y el
reductor rechaza cualquier acción que lo cambie, que deje de serlo con el mismo `id`, que agregue una copia suya sin protección (como
«Dividir región», que conserva el material en las dos partes, o la conversión de unidades), que cree el criterio a mano (`material/upsert`
de un material con `cohesion = 5000` y `friction_angle = 45`, o con el `id` y el `name` reservados) o que cambie solo la etiqueta de
`units` («Solo cambiar la etiqueta») si eso le quitaría la protección a un material del muro, si cambiaría su cohesión en kPa (pasar entre SI,
o un sistema sin convención, e imperial) aunque siga protegido por su `id` y su `name` reservados —el muro del puente incluido—, o si volvería
protegido un material que no lo era (MB-E33.11.b y 11.d; «Convertir los valores» sí se acepta). El criterio (a) por propiedades vale solo para
`model` ausente o `mohr_coulomb` (MB-E33.11.e.5), y un `units` vacío o de solo espacios se trata como ausente, es decir, SI (MB-E33.11.e.6).
**En la aplicación, ninguna acción quita la protección de un material del muro ni crea una
copia sin protección (MB-E33.11.c).** El muro solo sale del modelo por una acción que quita o reasigna su región (asignar la región a otro
material, eliminar la región, reemplazar las regiones al importar), y entonces el FS es el del modelo resultante; el material del muro puede
seguir en la lista sin región y sigue protegido. Abrir un archivo (`doc/load`) no pasa por la invariante: **editar a mano el archivo** (cambiar a
la vez el `name` y las propiedades) puede quitar la protección, y entonces la aplicación no puede saber que era el muro.

## Rol explícito del muro (`materials[i].role`, v0.9)

La versión `"0.9"` agrega el campo opcional `role` a cada material. Su **único valor** es `"rigid_wall"`: el material es un
muro rígido (el hormigón o el acero que crea el diseño de muros, no un suelo). Un `null` cuenta como ausente, como en los demás
campos opcionales. Al guardar, la clave `role` va **después** de `name`. El formato 0.9 no está publicado (`ogs --version` da
`0.7.0`): el rol entra en 0.9 sin una versión nueva.

```json
{ "id": "muro", "name": "Muro", "model": "mohr_coulomb", "unit_weight": 24.0, "cohesion": 5000.0, "friction_angle": 45.0, "role": "rigid_wall" }
```

### Qué cambia y qué no

**El rol no cambia la física.** Con `role`, el FS, las rebanadas, la búsqueda y sus contadores son idénticos, bit a bit, a los
del mismo modelo sin `role`; el rol no cambia la resistencia del material ni dónde pasa la superficie crítica. Solo agrega una
nota informativa al resultado de cada método:

| Código | Severidad y estado | Cuándo |
|---|---|---|
| `rigid_wall_crossed` | nota (informativa); el estado del método no cambia | el resultado del método tiene al menos una base de rebanada **de suelo** (no de aire) en un material con `role: "rigid_wall"` |

- Vale para una superficie fija y para el resultado de una búsqueda (la búsqueda no cambia qué superficie gana). El bloque
  `analysis.probabilistic` no la agrega por muestra.
- `path`: `materials[i]`, con `i` del **primer material de la lista** con rol que la superficie cruza (no el primero en el espacio).
- Texto: «La superficie pasa por el muro rígido «{name}» ({n} de {m} bases): el FS de este método no vale para la estabilidad
  global; revise el modelo en el diseño de muros.», con `{name}` el `name` de ese material, `{n}` las bases de suelo en
  materiales **con rol** (todos, no solo el nombrado) y `{m}` las bases de suelo del método.
- El informe de `ogs analyze` lleva solo el **código**, como todo aviso del motor (`results[k].warnings`; el texto es de cada
  interfaz, contrato E6). Quien lea el JSON cuenta `{n}` y `{m}` en `results[k].slices`: una base es de suelo si su `weight` es
  mayor que cero (o tiene resistencia), y es del muro si su `material` es el índice de un material con `role`. La biblioteca
  `ogs-core` lo expone como `ogs_core::rigid_wall::crossing`, con el `path` y el texto.
- La nota va en el informe en el orden de siempre (después de las notas de refuerzos y antes de las del corte de la masa); no
  desplaza la razón de estado de un método que no converge.

### Rechazos

El error del motor es `InvalidModel`, con el mismo patrón y el mismo nombre del campo que los demás campos de versión de un
material. La puerta de versión va primero (nombra el primer material con rol, en el orden de la lista, y va antes de
`analysis.probabilistic`); el valor se valida después.

| Caso | Mensaje del motor | ¿Lo rechaza el esquema? |
|---|---|---|
| `role` con una versión menor que `"0.9"` | `materials[1].role requiere version "0.9"` | sí |
| `role` con otro valor (otro texto, un número, un arreglo…) | `materials[1].role debe ser "rigid_wall"` | sí |
| `role: null` (en cualquier versión) | sin error: cuenta como ausente | no lo rechaza |

La tabla campo → versión de la 0.9, en el orden de la compuerta, es: `materials[i].role` (material por material, en el orden de
la lista) y `analysis.probabilistic`. Un campo de 0.9 con una versión menor da `<campo> requiere version "0.9"`, con el primero
de esa lista.

### Cómo lo lee la aplicación web (MB-E35)

La aplicación abre y guarda el rol con los textos del motor de la tabla anterior, con la puerta de versión primero y `role: null` como ausente;
al guardar, `role` va después de `name` y el documento toma la versión mínima, la `"0.9"`. El puente muro → talud escribe `role: "rigid_wall"` en el
material rígido que crea.

**Cómo reconoce el muro, en dos modos.** Un solo criterio, con dos modos según el documento:

- Si **algún** material tiene `role`, el muro es solo el material con `role: "rigid_wall"`. Un suelo con `cohesion = 5000` kPa y
  `friction_angle = 45`, o con el `id` y el `name` reservados, **no** es muro: no bloquea el FS, no se protege en el editor y no recibe la
  nota del id reservado.
- Si ningún material tiene `role` (un archivo anterior al rol), rige la convención de la sección «Material reservado del muro rígido», sin
  cambios.

Ese criterio lo usan la revisión del muro (el FS «no válido» si una base de suelo cae en el muro: chip, resumen, tabla, Informe, PDF y CSV), el
puente talud → muro, la protección del editor y «Dividir región». Con rol, el material del muro es de solo lectura en el panel Materiales, y la
aplicación rechaza toda acción que lo quite, cree otro material con rol o se lo agregue a otro material: «El rol de muro rígido solo lo crea el
diseño de muros.» Un archivo editado a mano que quita el rol de todos los materiales vuelve a la convención.

**El aviso.** El informe del motor lleva solo el código `rigid_wall_crossed` (en `results[k].warnings`). La aplicación calcula el nombre, `{n}` y
`{m}` desde `results[k].slices` con la regla de la lista anterior (una base es de suelo si no es de aire: `weight`, `cohesion` y `tan_phi` no son
todos cero; es del muro si su `material` es el índice de un material con rol; `{n}` cuenta las bases de suelo en todos los materiales con rol y
`{m}` las de suelo del método; el nombre es el del primer material de la lista con rol que la superficie cruza) y muestra el texto de MB-E35.2
como **nota** del método: en la tabla de resultados, en Diagnósticos y en «Avisos y notas» del informe PDF; el CSV de resultados lleva el código en
la columna `avisos`. Las pruebas de la aplicación contrastan esos conteos con el motor real (el ejemplo de abajo da 36 de 52 bases).

### Ejemplo: el círculo de ACADS 1(a) a través de un muro

El mismo modelo de ACADS 1(a) sobre su círculo crítico, con un muro rígido a la izquierda de `x = 45` y el suelo a la derecha: la
base del círculo va de `x ≈ 30` a `x ≈ 51,3` y 36 de sus 52 bases de suelo caen en el muro. El FS (186) es el de un círculo que
corta un material de 5000 kPa: no vale para la estabilidad global, y por eso el motor lo dice. Sin el `role` del muro, el mismo
modelo da exactamente los mismos números y ninguna nota.

<!-- ogs-ejemplo nombre=muro-con-rol estado=converged fos=bishop:185.9581,spencer:186.0411 avisos=rigid_wall_crossed -->
```json
{
  "format": "opengeoslide",
  "version": "0.9",
  "meta": { "id": "ejemplo-muro-con-rol", "title": "Talud con un muro rígido (role rigid_wall)" },
  "units": "SI",
  "materials": [
    { "id": "suelo", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6 },
    { "id": "muro", "name": "Muro", "role": "rigid_wall", "model": "mohr_coulomb", "unit_weight": 24.0, "cohesion": 5000.0, "friction_angle": 45.0 }
  ],
  "regions": [
    { "material": "muro", "polygon": [[20, 20], [20, 25], [30, 25], [45, 32.5], [45, 20]] },
    { "material": "suelo", "polygon": [[45, 20], [45, 32.5], [50, 35], [70, 35], [70, 20]] }
  ],
  "slope": { "direction": "right_to_left" },
  "analysis": {
    "methods": ["bishop", "spencer"],
    "slices": 50,
    "surface": { "type": "circle", "xc": 29.54334963719809, "yc": 53.63784815923435, "r": 28.641487934160704 }
  }
}
```

Los fragmentos siguientes parten de este ejemplo (`materials[1]` es el muro). El primero baja la versión; el segundo cambia el
valor; el tercero quita el rol con un `null`, y el motor lo lee como un material sin rol (ninguna nota, mismo FS).

<!-- ogs-fragmento base=muro-con-rol ruta=version esperado=error:materials[1].role~requiere~version~"0.9" esquema=rechaza -->
```json
"0.8"
```

<!-- ogs-fragmento base=muro-con-rol ruta=materials.1.role esperado=error:materials[1].role~debe~ser~"rigid_wall" esquema=rechaza -->
```json
"wall"
```

<!-- ogs-fragmento base=muro-con-rol ruta=materials.1.role esperado=ok esquema=acepta estado=converged fos=bishop:185.9581,spencer:186.0411 -->
```json
null
```

## v0.9: análisis probabilístico y sensibilidad

La versión `"0.9"` agrega `analysis.probabilistic`: variables aleatorias sobre parámetros del modelo, la confiabilidad
(Monte Carlo, hipercubo latino o Taylor) y la sensibilidad determinista de una variable a la vez. La salida nueva es el
objeto `probabilistic` del informe. El análisis determinista del mismo documento se hace en los **valores del modelo** (E19c.1):
son la media solo en `normal` y `lognormal` sin truncar.

El formato **no está publicado**: `ogs --version` da `0.7.0`. La especificación es `briefs/09_CONTRATOS_M2.md` (F9.1 a F9.8)
con las enmiendas E19a, E19b y E19c. Los textos de los errores E-01 a E-22 (y E-12b) y su orden están en `docs/m2/contrato/c1/PROPUESTA.md` §6. Lo que
queda fuera y las cifras de la verificación están en [Límites](limitaciones.md#análisis-probabilístico-formato-v09-qué-hace-y-qué-no)
y [Verificación](verificacion.md#análisis-probabilístico-formato-v09).

### Versión mínima 0.9

`analysis.probabilistic` exige `"0.9"`, y también `materials[i].role` ([Rol explícito del muro](#rol-explícito-del-muro-materialsirole-v09)). Con una versión menor, el error es el de la compuerta (E-01):

```
InvalidModel: analysis.probabilistic requiere version "0.9"
```

Con una versión que no existe, el motor enumera las admitidas: con `"1.0"`, `InvalidModel: version debe ser "0.1", "0.2", …,
"0.8" o "0.9", no "1.0"`. Un documento **sin** `analysis.probabilistic` da la misma salida que la v0.7.0, también si declara
`"0.9"`: con el modelo del ejemplo de abajo, las dos salidas (`ogs analyze`) son idénticas byte a byte. La salida
`probabilistic` solo aparece si el bloque existe.

### El bloque

```
analysis.probabilistic: { variables[], correlations?, reliability?, sensitivity? }
```

`variables` no puede estar vacío (E-02). Debe haber `reliability`, `sensitivity` o ambos (E-03). Cada objeto es un mapa: un
arreglo en lugar de un objeto se rechaza con `InvalidModel: el documento no coincide con el esquema: …` (E19a.10).

### Variables

| campo | obligatorio | significado |
|---|---|---|
| `id` | sí | texto no vacío, sin espacios al inicio ni al final (los de `char::is_whitespace` de Rust: espacio, tabulación, saltos de línea, U+00A0, U+0085, U+3000…) y único (E-04, E-04b). Dentro del id se admiten espacios |
| `target` | sí | exactamente uno de `{"material", "param"}`, `{"water": "piezometric_shift"}` o `{"seismic": "kh"}` (E-05) |
| `dist` | sí | `normal`, `lognormal`, `uniform` o `triangular` |
| `sd` | en `normal` y `lognormal` | desviación de la variable, no de su logaritmo; finita y > 0 (E-11, E-11b) |
| `min`, `max` | en `uniform` y `triangular`, sí; en `normal` y `lognormal`, opcionales | `uniform` y `triangular` los exigen con min < max (E-11c). En `normal` y `lognormal` truncan de forma absoluta |
| `source` | no | fuente del dato. Si falta en una variable de material, el informe trae la nota `variables_without_source` |

Los parámetros que admite cada target (E19a.2):

| target | parámetro | modelo del material |
|---|---|---|
| `{"material", "param"}` | `unit_weight` | cualquier material |
| | `cohesion`, `friction_angle`, `ru` | `mohr_coulomb` (`ru` solo ahí) |
| | `undrained_strength`, `strength_gradient` | `undrained` |
| | `ucs`, `gsi`, `mi`, `disturbance` | `hoek_brown` |
| `{"water": "piezometric_shift"}` | desplazamiento vertical de la línea | requiere `water.piezometric_line` (E-09b) |
| `{"water": "piezometric_shift", "piezometric": "<id>"}` (v0.10, F10.9) | desplazamiento vertical de esa línea de `water.piezometrics` | el `id` debe existir; `"dry"` no es una línea. Sin `piezometric` se desplaza la línea por defecto |
| `{"seismic": "kh"}` | `analysis.seismic.kh` | si no hay bloque sísmico, vale 0 (F9.2) |

Un parámetro que el modelo del material no tiene se rechaza (E-08). Con `ucs` o `strength_gradient` sobre `mohr_coulomb`,
el motor responde `InvalidModel: … con model "mohr_coulomb" no admite el parámetro 'ucs'`. Un parámetro de otro tipo de
material que no figura en la tabla (por ejemplo, `ucs` en `shansep`) sale por el mismo camino (E-07 o E-08); no lo probé
uno a uno.

Dominios (F9.2.1, con E19a.2). Un extremo abierto se trunca en el flotante siguiente:

| parámetro | dominio |
|---|---|
| `unit_weight` | (0, ∞) |
| `cohesion`, `undrained_strength` | [0, ∞) |
| `friction_angle` | [0, 89] |
| `ru` | [0, 1) |
| `ucs`, `mi` | (0, ∞) |
| `gsi` | [0, 100] (`strength.rs:636`) |
| `disturbance` | [0, 1] |
| `kh` | [0, 1) |
| `strength_gradient`, `piezometric_shift` | sin restricción de signo ni dominio propio |

**El valor del modelo no siempre es la media.** Una variable no trae su propio valor central. El valor del campo apuntado (la
`cohesion` del material, el `kh` del análisis, 0 para `piezometric_shift`) es la media de `normal` y `lognormal` sin truncar,
la **moda** de `triangular` y un punto cualquiera del rango en `uniform` (debe quedar dentro de `[min, max]`, E-13). El
análisis determinista del mismo documento se hace en esos valores (E19c.1). Con truncamiento, o en una `triangular` o una
`uniform` asimétricas, la media de la distribución que se muestrea es otra: el informe la da en `effective_mean` (y
`effective_sd`), y Taylor lo avisa con `taylor_not_at_mean`. Si el campo apuntado no existe, su valor es el por omisión del
formato (0); si el formato no tiene uno, `InvalidModel`.

Distribuciones:

- `normal {sd}`: media = valor del modelo.
- `lognormal {sd}`: media y desviación de la variable (no de su logaritmo). Exige valor del modelo > 0 (E-12) y que `sd/media` no
  desborde (E-12b, E19c.6: `la variable '{id}' es lognormal: la desviación ({sd}) es demasiado grande para la media ({v})`). Los
  parámetros del logaritmo se calculan sin desbordar (`ln(1 + q²)` como `2·ln q + ln1p(1/q²)` para `q` grande): un CV de 1e-8 a 1e160
  tiene parámetros finitos y muestras positivas.
- `uniform {min, max}` y `triangular {min, max}`: el valor del modelo debe estar dentro de `[min, max]`. La `sd` nominal que usa
  Taylor es la de la propia distribución, calculada en coordenadas centradas (E19e.1): `(max − min)/√12` en `uniform` y
  `√((a² + b² − a·b)/18)` con `a = min − moda`, `b = max − moda` en `triangular`, sin restar cuadrados de los valores (que daba 0 en
  `[49,9999999; 50,0000001]`).

**Truncamiento exacto por la CDF.** La muestra se obtiene con `x = F⁻¹(F(a) + u·(F(b) − F(a)))`, con `[a, b]` la intersección
de `[min, max]` con el dominio. No hay rechazo ni recorte. Si `F(b) − F(a) < 1e-12`, el error es E-14. El informe marca
`truncated` y da la media y la desviación efectivas (`effective_mean`, `effective_sd`), calculadas con fórmulas estables
(E19c.3): Gauss-Legendre centrado en la ventana, serie en el logaritmo de la lognormal e integrales centradas en la triangular, de
modo que una ventana de ancho relativo 1e-7 o una cola a 30σ conservan sus cifras (error ≤ 1e-9 en la media y ≤ 1e-6 en σ contra
cuadratura independiente).

### Correlaciones

`correlations` es una lista de `{"a", "b", "rho"}`: ids existentes, sin repetir el par, con `rho` finito en (−1, 1) (E-15). La
matriz de los pares (diagonal 1) debe ser definida positiva; si no, E-16 nombra los pares. Se usa una cópula gaussiana sobre los
puntajes normales. Sin `correlations`, las variables son independientes.

**`rho` es la correlación de los puntajes normales, no la de los valores físicos (E19c.4).** Sin truncar, una marginal normal
conserva el coeficiente; con truncamiento o una marginal asimétrica, no. Ejemplo medido (LHS de 4000, semilla 11, c normal
40 ± 10 truncada a [35, 60] y φ normal 20 ± 5 truncada a [18, 35], ρ = −0,9): Pearson de los valores −0,84056 y Spearman −0,89283
(sin truncar, −0,89997). Con c y φ lognormales de CV 0,63 y 0,4, el mismo ρ da Pearson −0,72. Por eso, con MC o LHS y
`correlations` declaradas, el informe trae `reliability.correlation_achieved`: las matrices `pearson` y `spearman` (n × n, en el orden
de `variables`, diagonal 1) de las muestras físicas, **todas, válidas o no** (es una propiedad de la entrada). Spearman usa el rango
promedio en los empates; una variable constante en la muestra vale 0 con las demás (la correlación no está definida). Sin
correlaciones declaradas, y con Taylor, el campo no se serializa. Un coeficiente estimado de ensayos de c y φ **no** es el `rho` de la
cópula si las variables se truncan: compárelo con `correlation_achieved`.

### Confiabilidad (`reliability`)

| campo | valores | por omisión |
|---|---|---|
| `method` | `monte_carlo`, `latin_hypercube` o `taylor` | obligatorio |
| `samples` | entero en [10, 100 000]; MC y LHS | 1000 |
| `seed` | entero en [0, 2⁵³ − 1] (E-19) | 0 |
| `mode` | `fixed_surface` o `search_per_sample` | `fixed_surface` |
| `store_samples` | `true` o `false` | `false` |

- `search_per_sample` exige `analysis.search` (E-17) y no se admite con `taylor` (E-17).
- Con `taylor`, `samples`, `seed` y `store_samples` no se admiten (E-18).
- `fixed_surface` evalúa **una** superficie en todas las muestras: la de `analysis.surface` o, con `analysis.search`, la
  superficie crítica de cada método con el modelo en los valores del modelo, calculada una vez. `search_per_sample` repite la búsqueda
  completa en cada muestra; el motor no pone tope (la web sí, en 200; ver los límites).
- Una muestra es **válida** si converge y su FS es finito y > 0. Las demás son fallidas y no entran en el denominador.

`taylor` no tiene muestras: es el método de Duncan (2000, ec. 2a-2b) evaluado en los **valores del modelo**. Evalúa la superficie
fija 2n + 1 veces (una vez en los valores del modelo y dos por variable) y da `F(valores del modelo)` (`fos.at_model_values`, no
una media), la desviación `σ_F` y `beta`. Los pasos son la desviación nominal (la de la distribución en `uniform` y `triangular`),
recortados al dominio, con la diferencia centrada con el paso real. Su informe no trae `pof` por conteo. Con alguna variable
truncada o asimétrica, el aviso `taylor_not_at_mean` dice que la distribución que se muestrea tiene otra media o desviación que las
que Taylor usa y que `β` y `Φ(−β)` pueden diferir mucho de los de MC y LHS (Su 50 ± 10 truncada a [49, 51]: `Φ(−β_N)` 0,578 con PoF
exacta 1; [límites](limitaciones.md#10-taylor-es-el-método-de-duncan-evaluado-en-los-valores-del-modelo-e19c2)). Si alguna de las
2n + 1 evaluaciones no da un FS válido, el estado es `NotConverged("taylor_evaluation_failed")`, con `failures` (causa y recuento)
y `failed_evaluations`.

### Sensibilidad (`sensitivity`)

| campo | valores | por omisión |
|---|---|---|
| `points` | impar en [3, 101] (E-20) | 11 |
| `span_sd` | finito en (0, 5] (E-20) | 2.0 |

Para cada variable, un barrido de `points` valores equiespaciados entre `max(a, μ − span_sd·σ)` y `min(b, μ + span_sd·σ)` (para
`uniform` y `triangular`, entre `min` y `max`), con las demás en su valor del modelo y sobre la superficie fija. `sensitivity: {}` es válido.

### La salida: `probabilistic`

Solo aparece con el bloque. Todo número es finito; un resultado no finito es `InvalidModel` (E-21).

- `variables[]`: `id`, `target`, `dist`, `value` (valor del modelo), `sd` (nominal), `lower` y `upper` (el dominio
  intersectado con `min`/`max`, solo si acota), `effective_mean`, `effective_sd` y `truncated`.
- `correlation`: la matriz usada, en el orden de `variables`.
- `warnings`: los avisos globales (`variables_without_source`, `prob_truncated_variables`).
- `reliability.results[]`, uno por método: `method`, `surface`, `status`, `n_valid`, `n_failed`, `failures` (`{status, reason,
  count}`: las fallidas por causa), `fos` (con MC y LHS `mean`, `sd`, `min`, `max`, `p5`, `p50`, `p95`; con Taylor `at_model_values` y `sd`, sin `mean`: E19c.2), `pof`
  (`count`, `value`, `ci_low`, `ci_high`; el intervalo es de Wilson al 95 %, que supone ensayos independientes: con LHS es una
  aproximación, en la práctica conservadora porque LHS reduce la varianza, E19c.7; `upper_bound` con conteo 0; `bounds` con fallidas;
  solo MC y LHS), `failures_seen_by` (con fallidas y más de un método), `beta` (`normal`, `lognormal`,
  `pof_normal`, `pof_lognormal`), `histogram` (`min`, `max` y 30 `counts`; solo MC y LHS), `taylor` (solo con Taylor: `fos_at_model_values`,
  `sd`, `terms[]` con `fos_plus`, `fos_minus`, `step_plus`, `step_minus` y `half_delta`, y `not_at_mean[]` con `variable`, `value`, `sd`,
  `effective_mean` y `effective_sd` solo con el aviso `taylor_not_at_mean`), `failed_evaluations[]` (solo Taylor fallido: `variable`
  si no es la evaluación en los valores del modelo, `direction` = `model_values`, `plus` o `minus`, y `cause`) y `warnings`.
- `reliability.samples`, `seed` y `mode` aparecen con MC y LHS; con `taylor` no. `reliability.correlation_achieved` solo con MC o LHS y
  `correlations` declaradas (E19c.4).
- Con `store_samples: true`, cada método trae `samples`: `variables`, `values` (N × n, en orden de índice), `fos` (nulo en las
  fallidas) y `failure` (la causa de cada fallida, nula en las válidas).
- `sensitivity.results[].variables[]`, ordenadas por `swing`: `values`, `fos` (nulo con su causa en `failure` si no
  converge), `fos_at_low`, `fos_at_high` y `swing = |alto − bajo|`.

Si la PoF por conteo es 0, `value` es 0 y `pof_zero_count` avisa del límite `3/n_válidas`. Con menos de 2 válidas, el método
queda en `NotConverged("prob_no_valid_samples")` y no informa estadísticos (en Taylor, con una evaluación fallida, es
`NotConverged("taylor_evaluation_failed")`).

**Fallidas: `pof.bounds` y `failures_seen_by` (E19b).** La PoF primaria no cuenta las fallidas (no entran en el denominador).
Con `n_failed > 0`, Monte Carlo y LHS informan además:

- `pof.bounds = { low, high }`, con `low = #(F < 1)/N` (las fallidas como seguras) y `high = (#(F < 1) + n_failed)/N` (las
  fallidas como fallas), con `N` las muestras pedidas (`samples`), no las válidas. La PoF primaria queda entre las dos cotas.
- `failures_seen_by`, solo si el documento analiza más de un método: por cada otro método, `{ method, n_converged,
  n_below_one }`, es decir, de las muestras fallidas de **este** método, cuántas convergieron en el otro y en cuántas de
  ellas el otro dio F < 1.
- el aviso `pof_failed_sensitive` cuando `bounds.high ≥ 2·pof` o `pof = 0`: contar las fallidas como fallas podría al menos
  duplicar la PoF.

Sin fallidas, los tres campos no se serializan y la salida es la de antes, byte a byte. Taylor no los tiene (no tiene PoF por
conteo). Además, la causa de una fallida (`failures[].reason` y `samples.failure`) es la razón del estado del método, por
ejemplo `no_lambda_root`, y no una nota anterior a ella como `truncated_mass`.

Con grillas de presión (F10.4) una muestra que no se puede evaluar lleva una de dos causas, con el estado `invalid`:
`pore_grid_outside` (la base de una dovela, o un punto de un refuerzo que la superficie usa, queda fuera de la envolvente de una
grilla con `outside: "error"`; es el mismo motivo de la superficie fija y de la búsqueda) y `pore_grid_invalid` (la grilla no se
pudo evaluar en esa muestra: la spline no es numéricamente fiable allí; solo esa muestra falla y el análisis sigue, a diferencia de
una superficie fija o una búsqueda, donde un fallo de la grilla es un `InvalidModel`). Con `outside: "extrapolate"` las muestras
extrapoladas **no llevan aviso por muestra**: el aviso `pore_grid_extrapolated` (y `pore_grid_extrapolated_count`) va en el
resultado determinista, el del modelo con los valores nominales, y no en el bloque probabilístico.

### Códigos

| código | tipo | cuándo |
|---|---|---|
| `variables_without_source` | informativo | una variable de material no tiene `source` |
| `prob_truncated_variables` | informativo | una variable pierde 1e-6 o más de masa por truncamiento |
| `pof_zero_count` | informativo | el conteo es 0: PoF 0 y límite `3/n_válidas` |
| `prob_constant_fos` | informativo | σ = 0: todas las válidas tienen el mismo FS |
| `probabilistic_failed_samples` | aviso | fallidas por encima del 1 % de N |
| `pof_few_failures` | aviso | 0 < conteo < 10 |
| `pof_failed_sensitive` | aviso | hay fallidas y `pof.bounds.high ≥ 2·pof` (o `pof = 0`) (E19b.3) |
| `taylor_not_at_mean` | aviso | Taylor y alguna variable con media efectiva a más de 0,05·σ efectiva del valor del modelo, o σ efectiva < 0,9·σ nominal (E19c.2) |
| `taylor_distribution_sensitive` | aviso | Taylor y `max(Φ(−β_N), Φ(−β_LN)) ≥ 1e-3` con `|Φ(−β_N) − Φ(−β_LN)| / max(…) > 0,10`: la forma supuesta de la distribución del FS domina el resultado (E19e.2). No aplica a Monte Carlo ni LHS |
| `prob_no_valid_samples` | estado | menos de 2 válidas (`NotConverged`) |
| `taylor_evaluation_failed` | estado | alguna de las 2n + 1 evaluaciones de Taylor no dio un FS válido (`NotConverged`, E19c.5) |
| `invalid_unit_weight_sat` | causa de muestra fallida | `unit_weight_sat` desplazado queda ≤ 0 (E19a.3) |

### Ejemplo

Un talud homogéneo de 10 m (el de V101, con el círculo de Bishop fijo) con tres variables normales sobre el material, una
correlación c–φ de −0,5, Monte Carlo de 2000 muestras con semilla 0 y sensibilidad a 5 puntos. Corre con el CLI
(`ogs analyze ejemplo.ogs.json`):

<!-- ogs-ejemplo nombre=probabilistico-mc-sensibilidad estado=converged fos=bishop:1.3339 -->
```json
{
  "format": "opengeoslide",
  "version": "0.9",
  "meta": {
    "id": "ejemplo-v09",
    "title": "Talud homogéneo con análisis probabilístico (v0.9)",
    "notes": "Ejemplo de docs/formato-ogs-json.md. Círculo de Bishop fijo (4,0531; 19,4212; 14,4523), c, φ y γ normales, ρ(c, φ) = −0,5."
  },
  "units": "SI",
  "materials": [
    {
      "id": "soil",
      "name": "Soil",
      "model": "mohr_coulomb",
      "unit_weight": 18,
      "cohesion": 18,
      "friction_angle": 30,
      "ru": 0.2,
      "unit_weight_sat": null
    }
  ],
  "regions": [
    {
      "material": "soil",
      "polygon": [
        [
          20.0,
          0.0
        ],
        [
          20.0,
          15.0
        ],
        [
          15.0,
          15.0
        ],
        [
          5.0,
          5.0
        ],
        [
          0.0,
          5.0
        ],
        [
          0.0,
          0.0
        ]
      ]
    }
  ],
  "slope": {
    "direction": "auto"
  },
  "analysis": {
    "methods": [
      "bishop"
    ],
    "slices": 50,
    "tolerance": 1e-05,
    "max_iterations": 500,
    "min_m_alpha": 0.2,
    "surface": {
      "type": "circle",
      "xc": 4.053090991453137,
      "yc": 19.421236873498685,
      "r": 14.452289498763337
    },
    "probabilistic": {
      "variables": [
        {
          "id": "c",
          "target": {
            "material": "soil",
            "param": "cohesion"
          },
          "dist": "normal",
          "sd": 3.6,
          "min": 0.0,
          "source": "ejemplo; sd de V101"
        },
        {
          "id": "phi",
          "target": {
            "material": "soil",
            "param": "friction_angle"
          },
          "dist": "normal",
          "sd": 2.481,
          "source": "ejemplo; sd de V101"
        },
        {
          "id": "gamma",
          "target": {
            "material": "soil",
            "param": "unit_weight"
          },
          "dist": "normal",
          "sd": 0.9,
          "source": "ejemplo; sd de V101"
        }
      ],
      "correlations": [
        {
          "a": "c",
          "b": "phi",
          "rho": -0.5
        }
      ],
      "reliability": {
        "method": "monte_carlo",
        "samples": 2000,
        "seed": 0,
        "mode": "fixed_surface",
        "store_samples": false
      },
      "sensitivity": {
        "points": 5,
        "span_sd": 2.0
      }
    }
  }
}
```

Salida resumida (`ogs analyze`, motor del bloque M2 con el CLI en la versión `ogs-core 0.7.0`):

```text
results[0]  bishop  converged  fos 1.333916   (análisis determinista, en los valores del modelo)
probabilistic.reliability  monte_carlo  fixed_surface  N 2000  seed 0
  n_valid 2000   n_failed 0
  fos   mean 1.335861  sd 0.130912  p5 1.126676  p50 1.332912  p95 1.562043
  pof   count 9  value 0.0045  IC 95 % [0.002369, 0.008531]
  beta  normal 2.565553  lognormal 2.913109  Φ(−β_LN) 0.001789
  warnings  pof_few_failures
probabilistic.sensitivity  bishop  5 puntos  ±2 sd   (ordenadas por swing)
  c      bajo 1.049940  alto 1.619293  swing 0.569352
  phi    bajo 1.215320  alto 1.465411  swing 0.250091
  gamma  bajo 1.413055  alto 1.269250  swing 0.143805
```

Con 9 muestras de FS < 1 entre 2000 válidas, la PoF cae en el aviso `pof_few_failures` (menos de 10 casos). El
conteo necesita muchas muestras para ser preciso; el intervalo de Wilson es amplio.

### Ejemplo con fallidas: el rajo con la napa y `kh`

El caso `MIN-rajo-napa-kh-lhs` de `verification/prob/cases/` (macizo Hoek-Brown, GSI y mi correlacionados, el desplazamiento de
la napa y `kh` como variables; LHS de 2000 muestras, semilla 0, Bishop y Spencer sobre el mismo círculo). Spencer no converge en
232 muestras con `no_lambda_root` (la guarda de admisibilidad `m_α`, véase [Limitaciones](limitaciones.md#8-muestras-fallidas-la-cola-débil-y-las-cotas-de-la-pof-e19b)).
Salida resumida del CLI del bloque M2 (cifras medidas con `ogs analyze` sobre el modelo de ese caso):

```text
probabilistic.reliability  latin_hypercube  fixed_surface  N 2000  seed 0
bishop   n_valid 2000  n_failed 0
  pof    count 41  value 0.0205  IC 95 % [0.015147, 0.027691]
  beta   lognormal 2.178785
spencer  n_valid 1768  n_failed 232   failures  not_converged: no_lambda_root × 232
  pof    count 14  value 0.007919  IC 95 % [0.004723, 0.013248]  bounds low 0.007  high 0.123
  beta   lognormal 2.525849
  failures_seen_by  bishop: n_converged 232  n_below_one 23
  warnings  probabilistic_failed_samples  pof_failed_sensitive
```

La PoF de Spencer (0,0079) es menor que la de Bishop (0,0205) porque las 232 muestras que no convergieron son las débiles. Contadas
como fallas, la PoF de Spencer sería 246/2000 = 0,123; y de esas 232 muestras, Bishop da F < 1 en 23. Por eso la PoF de
Spencer no debe leerse sin sus cotas: el aviso `pof_failed_sensitive` lo señala.

### Errores de ejemplo

<!-- ogs-fragmento base=probabilistico-mc-sensibilidad ruta=version esperado=error:analysis.probabilistic~requiere~version~"0.9" esquema=rechaza -->
```json
"0.8"
```

<!-- ogs-fragmento base=probabilistico-mc-sensibilidad ruta=analysis.probabilistic.reliability.samples esperado=error:samples~debe~estar~en~[10,~100000],~no~5 esquema=rechaza -->
```json
5
```

<!-- ogs-fragmento base=probabilistico-mc-sensibilidad ruta=analysis.probabilistic.sensitivity.points esperado=error:points~debe~ser~impar~y~estar~en~[3,~101],~no~10 esquema=acepta -->
```json
10
```


## v0.10: presión de poros por material (líneas propias, `dry`, `hu` y γsat por tramo)

Desde el formato 0.10 cada material toma la presión de poros inicial `u` de **una** fuente (contrato
`briefs/10_CONTRATOS_AG.md`, F10.2, F10.3 y F10.6; la ola AG-W1a). Los campos exigen `"version": "0.10"`
([Compuerta de versión](#compuerta-de-versión)); un documento sin ellos da la misma salida que antes, byte a byte.

```jsonc
"water": {
  "unit_weight": 9.81,
  "piezometric_line": [[0, 6], [260, 6]],                                  // la línea por defecto (v0.9): u por defecto y agua libre
  "piezometrics": [{ "id": "colgado_A", "line": [[0, 6], [60, 25], [138, 110]] }]   // líneas propias, con id
},
"materials": [{ …, "piezometric": "colgado_A" | "dry", "hu": 0.5 | "auto" }]
```

- **Una fuente por material.** `ru`; la línea por defecto (si el material no dice nada); una línea propia
  (`piezometric: "<id>"`); o `piezometric: "dry"` (`u = 0`). Sin línea por defecto ni propia, `u = 0`. Un material con `ru` y sin
  campos de la 0.10 usa `ru` aunque exista la línea por defecto (la regla de la 0.9). `piezometric` con `ru` es `InvalidModel`;
  también un `piezometric` que no es el id de una línea, un id repetido, un id igual a `"dry"` y una línea con menos de 2
  puntos, no finita o con `x` no creciente (las reglas de la línea por defecto).
- **`u` desde una línea:** `u = γw·Hu·máx(0, y_línea(x_m) − y_m)` en el punto medio de la base de la dovela, con la línea del
  material de la base (no se recorta al terreno). Una línea más corta que el modelo se **prolonga en horizontal** hasta los
  bordes, como la línea por defecto. **Aviso de prolongación:** si el análisis consultó una línea **con nombre**
  (`water.piezometrics`) fuera de su rango, el informe lleva la nota informativa `piezometric_line_extended` y
  `results[].extended_piezometrics` trae el id de cada línea prolongada (una vez, en el orden de las dovelas; se omite si no hay
  ninguna). Se lee sobre las dovelas finales, con el material que el contacto eligió, y solo cuenta la consulta del punto medio de
  la base de una dovela de suelo. **La línea por defecto no da el aviso**, aunque se prolongue: así un documento de la 0.9 (y un
  modelo cuya única línea corta es la por defecto) conserva su informe byte a byte; tampoco la da una línea propia idéntica a la
  por defecto, que se trata como la por defecto (F10.11).
- **`hu`** es un número en `[0, 1]` o `"auto"` (ausente: 1). Solo con una línea: con `ru`, `pore_grid`,
  `piezometric: "dry"`, en un material `undrained` o sin ninguna línea (ni propia ni por defecto) es `InvalidModel`. Con `"auto"`,
  `Hu = cos²α`, con `α` la inclinación de la **secante** de la línea del material entre los bordes de la dovela (como
  `porePressureHead: "phreatic-correction"` de cSlope y la ec. 58 de SLOPE/W); fuera del rango de la línea (la prolongación
  horizontal), `α = 0` y `Hu = 1`. `hu: 1` es idéntico bit a bit a su ausencia.
- **Nodos del rebanado.** Todo vértice de toda línea (la por defecto y las de `water.piezometrics`) es borde de dovela, así que
  cada línea es recta dentro de cada dovela y la secante de `"auto"` es la del tramo.
- **Columna γsat, regla «tramo» (F10.2.5).** Cada tramo de la columna (región ∩ dovela) de un material con `unit_weight_sat`
  pesa γsat bajo **la línea de su propio material** y γ sobre ella: la línea propia, o la por defecto si el material no tiene
  una; `dry` pesa γ (también con un desembalse, E20r); un material con `pore_grid` usa la línea por defecto si existe, y si no γ; un material con `ru` conserva la
  regla de la 0.9 (γsat bajo la línea por defecto). El mismo peso lo usan el peso de la dovela, el `σv` del contacto, el
  centroide del peso y los `σ′v` de las caras y de los refuerzos. Con la línea por defecto como única línea es el peso de
  siempre.
- **`dry` con `unit_weight_sat` (E20r).** Un material `piezometric: "dry"` no tiene nivel de agua, así que pesa `unit_weight` en
  todos sus tramos: su `unit_weight_sat` no se usa, ni en el análisis estático ni con `analysis.rapid_drawdown` (en todas las
  etapas y con los tres métodos, B̄ incluido). El informe lleva la nota informativa `dry_unit_weight_sat_ignored`, **una vez por
  resultado**, cuando algún material seco declara `unit_weight_sat` distinto de `unit_weight` (con la igualdad no se ignora nada y
  no hay nota). Va después de las notas del agua (`water_above_ground`, `water_unit_weight_default`) y también en una polilínea
  fija que no se puede ajustar al terreno. El informe es idéntico, bit a bit, al del documento sin `unit_weight_sat` en ese material.
- **Agua libre (A3).** Solo `water.piezometric_line` crea agua embalsada (peso, empuje y momentos). Una línea propia por encima del
  terreno **no** crea agua libre (Slide2: «A Piezometric Line drawn above the External Boundary will NOT define ponded water»);
  sí da `u` sobre el terreno, sin recortar, como siempre. Si una dovela con agua embalsada encima tiene un material de base
  que toma su presión de una línea propia, `dry` o una grilla, el informe lleva el aviso informativo `pond_vs_material_line`
  (en Slide2 un estanque revestido es legítimo). El material de la base es el que **elige el contacto** (se lee sobre las
  dovelas finales): una base sobre un contacto que termina en un material de la línea por defecto, o con `ru`, no da el aviso, y
  una que termina en uno con línea propia o `dry` sí lo da.
- **Una sola función de `u` (F10.6).** La base de la dovela, la elección del material en un contacto, el `σ′v` de SHANSEP, el
  `σ′n` del lazo de las leyes no lineales, el agua de las caras entre dovelas (E13k), el arrancamiento de anclajes y clavos
  (`interface`) y el pilote de Ito-Matsui leen la misma regla; ningún consumidor conserva la de la 0.9. En un
  arrancamiento `interface`, el `σ′v` de un material con `ru` sigue sin contar el agua libre (E14o-4). El orden de las regiones
  de la búsqueda global es una heurística (`σ′v = γ·z·(1 − ru)`, D2 de X54): no lee ninguna línea, ni en la 0.9 ni ahora.
- **Pilote de Ito-Matsui con `ru` bajo agua embalsada (D1, E20a §1).** El pilote toma `σ′v = (1 − ru)·(σ_suelo + V)`, con el peso
  del agua embalsada `V` incluido, igual que el rebanado (`u = ru·σ` sobre un peso que incluye el agua). Antes tomaba
  `σ_total − ru·σ_suelo`, que dejaba el peso de `V` en `σ′v` sin su `u`. En el ejemplo de la fila
  `d1_pilote_ru_agua_embalsada` (V013b con `ru = 0,3` y agua a `y = 7`) la fuerza del suelo sobre el pilote pasa de 688,21 a 633,67
  kN/m (−7,9 %) y el FS de Bishop de 2,9667 a 2,8652 (−3,4 %). Un pilote sin agua embalsada, o en un material sin `ru`, no cambia ni
  un bit.
- **M2.** `target: { "water": "piezometric_shift", "piezometric": "<id>" }` desplaza esa línea (su `u` y su columna γsat) y no la
  por defecto. Cambia el FS de los materiales que la usan (`piezometric: "<id>"`) y no el de los demás; sin el campo se
  desplaza la línea por defecto como en la 0.9, con la misma salida bit a bit. Una línea con nombre idéntica a la por defecto
  **no** es la por defecto cuando M2 mueve líneas: cada material conserva la que nombra (el desplazamiento de una no arrastra a
  la otra). Son `InvalidModel`, con la causa en el texto:
  - `hu`, `bbar`, `bbar_fill`, `pore_grid` y `piezometric` como `param` de un material (`el parámetro 'hu' de la variable 'v' no
    admite variables aleatorias en la versión 0.10: Hu es un dato de la fuente de presión del material y no una variable
    aleatoria (admite: …)`), y `hu`, `bbar`, `pore_grid` o `pore_grids` como `target.water`
    (`'hu' no es una variable aleatoria: hu, B̄ y las grillas son datos`); `bbar_fill` como `target.water` lleva la misma
    causa que como `param` (`bbar_fill es una opción del material y no una variable aleatoria`). Una clave `pore_grid`, `hu` o `bbar`
    suelta en `target` la rechaza la lectura estricta del objeto, nombrando el campo;
  - un `piezometric` que no es una línea de `water.piezometrics` (`la piezométrica 'nube' no existe en water.piezometrics`);
  - `piezometric: "dry"` (`piezometric "dry" no es una línea (es «sin presión»): no hay nada que desplazar`);
  - `piezometric` con `target.material` o `target.seismic`; dos variables sobre la misma línea.
- Las grillas de presión (`pore_grid`) y el exceso de presión `bbar` tienen su apartado, a continuación.

## v0.10: grillas de presión de poros (consulta, `outside` y el aviso)

Un material con `pore_grid: "<id>"` toma su `u` de la grilla `water.pore_grids[<id>]` (contrato `briefs/10_CONTRATOS_AG.md`,
F10.4, F10.6 y F10.8; la ola AG-W1b-g conecta la grilla al análisis; la interpolación `tin` y `tps` es la de AG-W1c).

```jsonc
"water": {
  "unit_weight": 9.81,
  "piezometric_line": [[0, 8], [44, 8]],          // opcional: con ella, u = 0 sobre la línea
  "pore_grids": [{ "id": "g13", "quantity": "pore_pressure", "interpolation": "tps",
                   "outside": "extrapolate", "points": [[11.5, 4.5, 125], [11.5, 5.3, 100], …] }]
},
"materials": [{ …, "pore_grid": "g13" }]
```

- **La consulta.** Se interpola la cantidad declarada en `(x_m, y_m)`, el punto medio de la base de la dovela (la cuerda), y
  se convierte: `total_head` → `u = γw·(H − y_m)`; `pressure_head` → `u = γw·hp`; `pore_pressure` → `u = p`. Después se
  recorta: `u < 0` → `u = 0` (no hay succión en la 0.10).
- **Con línea por defecto.** Sobre `water.piezometric_line` es `u = 0` y la grilla ni se consulta; bajo ella, la grilla (la
  regla de Slide2 con *Water Table*). Una base justo sobre la línea (`y_m ≥ y_línea`) es `u = 0`. Sin línea por defecto la
  grilla responde en todo punto.
- **`outside`** (por omisión `error`) decide qué pasa cuando el punto consultado cae fuera de la envolvente convexa de los
  puntos:
  - `error`: la superficie no es válida, con el motivo `pore_grid_outside`. En una superficie fija el análisis termina en
    `NoValidSurface: pore_grid_outside: …`; en una búsqueda la candidata se **descarta y se cuenta**, y si se descartan todas
    el mensaje de la búsqueda lo dice (`; K quedan fuera de la envolvente de una grilla de presiones, pore_grid_outside`). Una
    base fuera de la envolvente solo invalida la superficie si su dovela queda en el bloque analizado (E10a′), como una base
    sin material.
  - `extrapolate` (solo con `tps`; con `tin` es un error de validación): se evalúa la spline y el resultado lleva el aviso
    informativo `pore_grid_extrapolated`, que sale exactamente cuando el motor contó al menos una consulta fuera. Slide2
    extrapola sin avisar («Values outside the pore pressure grids will be extrapolated»); OpenGeoSlide lo exige declarado.
- **El fallo de la grilla no es `outside`.** Si la grilla no se puede evaluar en un punto (la spline no es numéricamente
  fiable allí, o el punto cae fuera del dominio seguro de sus predicados exactos), el análisis termina en `InvalidModel` con el
  texto de la grilla, también en una búsqueda (que se aborta en vez de descartar la candidata). Nunca se convierte en
  `u = 0`.
- **Los consumidores** leen la misma regla (F10.6): la base de la dovela, la elección del material en un contacto (cada
  candidato con su grilla; un candidato cuya grilla no cubre la base es `pore_grid_outside`, no `u = 0`), el `σ′v` de SHANSEP,
  el `σ′n` del lazo de las leyes no lineales, el agua de las caras entre dovelas (E13k), el arrancamiento `interface` de
  anclajes y clavos y el pilote de Ito-Matsui. En los consumidores que leen un **punto** (caras y refuerzos) la consulta que no
  tiene respuesta (fuera de la envolvente con `error`, o un fallo de la grilla) da internamente una presión no finita, nunca
  cero (E20d, E20h), y el motivo llega a la superficie: un anclaje o clavo `interface` cuyo punto no tiene respuesta, en una
  superficie que lo cruza, la deja inválida con el motivo `pore_grid_outside` (o el error de la grilla, si es un fallo
  numérico) y en la búsqueda la candidata se descarta y se cuenta, como con una base; el pilote se rechaza con un
  `InvalidModel` que nombra la grilla y el motivo (no a S/D); el diagnóstico de E13k sale como
  `interslice_shear_not_evaluated`. El agua de una cara es la integral de la grilla a lo largo de la cara (la regla de
  Simpson con 32 paneles), no la forma cerrada de una línea. Simpson es exacta en la cara solo si `u > 0` en toda la cara o si
  está la línea por defecto (la integral se corta en la línea: sobre ella `u = 0`, sin quiebre dentro del intervalo); cuando la grilla cruza `u = 0` dentro de la
  cara sin la línea por defecto, el recorte de `u < 0` a 0 es un quiebre que la regla no conoce. El error medido (≤ 5,4e-4 en
  `P_w`, 1e-5 en `r_v`) es una **medida** y no una cota (E20q §5): una capa de presión más delgada que la altura de la cara
  dividida por 64 puede perderse entera, y con B̄ un cruce de `u = 0` a 0,1 m del pie da un error de 2,3e-3. Solo afecta al
  diagnóstico de las caras de E13k, nunca al FS.
- **Columna γsat (F10.2.5).** Un material con grilla y `unit_weight_sat` pesa γsat bajo la línea por defecto si existe, y si
  no γ.
- **Aviso informativo `pore_grid_extrapolated`** (`nota`; registrado en `acceptance.rs`, `warnings.ts` y el diferencial):
  alguna base se extrapoló con la spline por la política `extrapolate`. El conteo va en `results[].pore_grid_extrapolated_count`
  (entero; las bases de la superficie cuya presión respondió la spline desde fuera de la envolvente; se omite si vale 0, así que un
  informe sin extrapolación es el de siempre byte a byte). Cuenta solo bases: un consumidor de un punto (cara, refuerzo) no tiene
  notas. El texto del aviso en la web muestra el número.

## v0.10: exceso de presión por carga no drenada (B̄: `bbar`, `bbar_fill` y `excess_pore_pressure`)

Desde el formato 0.10 un material puede generar exceso de presión de poros bajo una carga que no drena (contrato
`briefs/10_CONTRATOS_AG.md`, F10.5 y E20a §2; la ola AG-W1b-b). Los campos exigen `"version": "0.10"`
([Compuerta de versión](#compuerta-de-versión)); un documento sin ellos, o con valores neutros, da la misma salida que antes,
byte a byte.

```jsonc
"materials": [
  { …, "bbar": 1.0 },                         // B̄ ∈ [0, 1] del material cuya BASE recibe el Δσv (ausente: 0)
  { …, "bbar_fill": true }                    // su peso genera exceso (el relleno de la segunda etapa; ausente: false)
],
"loads": [{ "type": "udl", …, "excess_pore_pressure": true }]    // solo en `udl` (ausente: false)
```

- **Δσv de la dovela** (`Δσv = peso de los tramos de los materiales bbar_fill de la columna / ancho + q de las udl marcadas`):
  - el peso de los tramos de la columna (región ∩ dovela) de los materiales con `bbar_fill`, desde el punto medio de la base
    hasta el terreno, con los **mismos γ y γsat** que el peso de la dovela (γsat bajo la línea del material de cada tramo,
    F10.2.5), dividido por el ancho;
  - más el `q` de cada `udl` con `excess_pore_pressure: true` que actúa sobre la dovela (`q` por el solape de la `udl` con la
    dovela, sobre el ancho: la carga vertical).

  Sin sismo, sin agua embalsada y sin cargas lineales.
- **Δu = B̄(material de la base)·Δσv**, **aditivo** sobre la `u` inicial de cualquier fuente: una línea con `Hu`, una línea
  propia, `ru` (A2; la fila V104d lo verifica con `ru = 0,4` en el relleno) y una grilla (F10.4). `Hu` no escala el exceso.
  `bbar` en un material `undrained` es `InvalidModel` (solo el motor).
- **Regla de zona (E20a §2).** No hay exceso donde la `u` inicial de la base es ≤ 0, **para el relleno y para las cargas**: una
  base sobre la línea de su material no recibe nada (el material no está saturado; Slide2, consejos 2 y 4 de *B-bar analysis
  modelling tips*, y SLOPE/W §6.4). Con `ru` la `u` inicial es `ru·σv`.
- **Sobre una grilla (F10.4).** El exceso se suma a la `u` de la grilla **después** del recorte de `u < 0`, y la regla de zona
  lee la `u` de la grilla en ese punto: donde la grilla da `u ≤ 0` (o la línea por defecto queda sobre la base) no hay exceso, ni
  del relleno ni de las cargas. Los consumidores de un punto lo suman igual (caras de E13k, anclajes y clavos, pilote). En una
  cara de E13k la fuerza del exceso es `∫ B̄·Δσv(y) dy` sobre la parte del tramo donde la grilla tiene presión, que no es
  necesariamente un tramo bajo un nivel: se halla por bisección sobre la grilla, 64 semi-paneles por tramo (una capa con presión
  más delgada que la altura de la cara dividida por 64 puede perderse; el error es una medida, no una cota: E20q §5).
- **Contacto.** En una base a lo largo del contacto de dos materiales, cada candidato lleva su propia `u` **completa**
  (inicial más exceso, con su B̄ y su regla de zona) y se elige el más débil.
- **Salida.** `slices[].pore_excess` es el Δu que `pore_pressure` ya incluye; se serializa solo si es distinto de 0.
- **Identidad.** `bbar: 0`, `excess_pore_pressure: false` y un `bbar_fill` sin ningún material con `bbar > 0` no cambian ni un
  bit del informe.
- **Todos los consumidores de `u` ven el exceso** (F10.6): la base de la dovela, el contacto, `σ′v` de SHANSEP, `σ′n` del lazo
  de las leyes no lineales, el agua de las caras entre dovelas (E13k), el arrancamiento de anclajes y clavos y el pilote de
  Ito-Matsui. Los consumidores que leen la presión en un punto (caras y refuerzos) usan la misma regla en ese punto: `Δσv` es el
  peso del relleno **sobre el punto** más el `q` de las `udl` marcadas que cubren su abscisa, y la regla de zona lee la `u`
  inicial del punto.
- **No es el B̄ del desembalse.** `analysis.rapid_drawdown.method: "bbar"` usa `materials[].bbar` como el B̄ de la **descarga**
  (`u = u_antes − B̄·γw·Δh`); con `rapid_drawdown` se rechazan `bbar_fill` y `excess_pore_pressure` (E20b §1).

## v0.10: desembalse rápido (`analysis.rapid_drawdown`)

El desembalse rápido (contrato `briefs/10_CONTRATOS_AG.md`, E20b; USACE EM 1110-2-1902, ap. G) analiza cada superficie
en etapas: la primera con la línea **antes** del descenso y resistencia drenada, las siguientes con la línea **después** y,
en los materiales que llevan una envolvente R, resistencia no drenada. Los dos campos exigen `"version": "0.10"`
([Compuerta de versión](#compuerta-de-versión)) y entran en `analysis` y en cada material:

```jsonc
"analysis": {
  "rapid_drawdown": {
    "method": "duncan_3_stage",                    // "duncan_3_stage" | "usace_2_stage" | "bbar"
    "piezometric_line_before": [[0, 103], [380, 103]]   // la línea antes del desembalse
  }
},
"materials": [{ …, "drawdown": { "c_r": 1200.0, "phi_r": 16.0 } }]   // la envolvente R (CU en tensiones totales)
```

- `method` y `piezometric_line_before` son obligatorios. La web preselecciona `duncan_3_stage`, el que recomienda el USACE.
- `water.piezometric_line` es la línea **después** del desembalse y es obligatoria con `rapid_drawdown`.
  `piezometric_line_before` cumple las reglas de la línea por defecto (al menos dos puntos, finitos, `x` estrictamente
  creciente) y debe quedar por encima o al nivel de la de después **en todo `x` del modelo**: la comparación se hace con el
  evaluador de líneas del motor (constante fuera de los extremos) en la unión de los vértices de ambas líneas que caen en
  `[xmin, xmax]` y en esos dos extremos. Fuera del modelo no se exige nada: dos líneas que se cruzan más allá del pie o de la
  corona se aceptan. La igualdad se permite.
- `drawdown` es la envolvente R: `c_r ≥ 0` y `0 ≤ phi_r < 90`, solo en un material `mohr_coulomb`. Un material **sin**
  `drawdown` drena libremente en todas las etapas. Un material **con** `drawdown` no lleva `joints` ni `anisotropy`
  (E20c §2: la junta o el modificador decidirían la resistencia drenada de la etapa 1 y quedarían fuera de la
  resistencia no drenada de la etapa 2; es una restricción preventiva hasta que haya una formulación y un oráculo del
  acoplamiento) ni `piezometric: "dry"` (E20c §3: un material seco no tiene presión de agua retenida ni resistencia no
  drenada que calcular). Ambas combinaciones se rechazan por nombre, por el esquema y por el motor (un `null` cuenta como
  ausente y una lista vacía como presente, igual que en el motor; en otro material no cuentan); un material sin `drawdown`
  conserva sus juntas y su modificador.
- `method: "bbar"` lee `materials[].bbar` (el B̄ de la descarga, F10.5) en lugar de la envolvente R: los materiales sin `bbar`
  drenan. Tampoco aquí un material `piezometric: "dry"` admite `bbar` (E20c §3); esta regla relaciona el material con
  `analysis.rapid_drawdown` (sin él el motor acepta el documento) y la valida solo el motor.
- **El método decide qué campo se lee.** Sin `analysis.rapid_drawdown`, un material con `drawdown` es un error. Con
  `"bbar"`, un material con `drawdown` es un error. Con `duncan_3_stage` o `usace_2_stage`, un material con `bbar` es un
  error: sería inerte.
- **Una sola fuente de presión de poros.** Con `rapid_drawdown` todo material toma su `u` de la línea por defecto (la de antes
  en la etapa 1 y la de después en las demás): en cualquier material son un error `piezometric` (se permite `"dry"` en los
  materiales que drenan: vale igual antes y después, `u = 0` en todas las etapas, en todos los métodos y búsquedas, y pesa
  `unit_weight` aunque declare `unit_weight_sat`, E20r), `pore_grid`,
  `ru` y `hu`, aunque su valor sea neutro (`hu: 1`, `ru: 0`), y también un
  `water.piezometrics` o `water.pore_grids` con entradas. Una línea propia, una grilla o `ru` no tienen un par antes/después, y
  usarlos igual en todas las etapas falsearía el desembalse sin aviso.
- **Incompatibles** en v0.10: `analysis.seismic` con `kh` o `kv` distintos de 0; `reinforcements`; `analysis.tension_crack`;
  `analysis.probabilistic`; `materials[i].bbar_fill` y `loads[i].excess_pore_pressure` (por presencia, aunque el valor sea
  neutro); y cualquier método de `analysis.methods` que no sea `bishop`, `spencer` o `morgenstern_price`. Bishop conserva su
  regla de superficie: solo en círculos.

**La salida.** Con `analysis.rapid_drawdown`, cada `results[]` lleva el bloque `rapid_drawdown` (`method`, `stages` con
`stage`, `fos`, `status` e `iterations` por etapa, `fos_final`, `governing_stage`, `drained_slices`, `kc_clamped`,
`kc_fallback`, `u_clipped` y `soil_weight_before_line`), el `fos` del método es el final y `slices[]` son las de la etapa que gobierna; en las dovelas de
materiales con `drawdown`, `slices[].drawdown` lleva `sigma_c`, `tau_c`, `kc`, `tau_ff` y `drained` (`kc` es `null` con el
recurso de G-11/G-8/G-12 y en el método de 1970, que no lo calcula). `fos_final` y `governing_stage` solo existen cuando
la etapa que gobierna convergió con un FS finito (E20c §5): si la etapa 1 no converge, o falla la 2, la 3 o la única
resolución de B̄, ambos son `null` y el estado de cada etapa que corrió queda en `stages` (con su valor, si el solver dejó
uno); el `status` del método es el de esa etapa. El `fos` del método es el mismo número (`results[].fos` =
`rapid_drawdown.fos_final`, E20j §1): `null` en esos casos, aunque Bishop deje finito el punto medio de su bisección o su raíz;
ese valor intermedio solo aparece, etiquetado, en `stages[]`. Sin el campo, ninguno de los dos se serializa y el informe es
byte a byte el de siempre. Los avisos son `rapid_drawdown_stage1_unstable`, `rapid_drawdown_kc_clamped`,
`rapid_drawdown_kc_fallback` y `rapid_drawdown_u_clipped` (cada uno con su conteo en el bloque: `kc_clamped`,
`kc_fallback` y `u_clipped`, dovelas cuya `u` de B̄ se recortó a `u ≥ 0`, que es 0 en DWW y 1970), y los informativos
`rapid_drawdown_no_undrained` e `interslice_shear_not_evaluated`. El informe lleva además lo que lleva sin desembalse: `strength.passes` del lazo de σ′n de
la etapa que gobierna y los avisos de la búsqueda no circular (E20c §6).

**`soil_weight_before_line` (E20m §6).** Booleano al final del bloque `rapid_drawdown`: `true` si el análisis decide
pesar el suelo de las etapas posteriores a la primera (y de la resolución de B̄) con la línea de **antes**; `false` si
la regla de peso de E20g §3 queda inerte y cada etapa pesa el suelo con su propia línea, como el análisis estático (la
etapa 1 de Duncan y de 1970 siempre pesa con la línea de antes, que es la suya: el campo es la decisión de las etapas
siguientes). Es la decisión tomada antes de resolver esas etapas: si la etapa 1 de Duncan o de 1970 no converge, el
campo informa igualmente esa decisión, aunque no se haya resuelto ninguna etapa posterior (lo dicen `stages[]` y
`governing_stage`). El análisis la decide **una sola vez por superficie**, sobre las columnas de la partición previa a
los cortes que solo pide la regla (E20l §1, E20m §1), y el informe la lleva; el diagnóstico de caras
(`interslice_shear_ratio`) y la nota `interslice_shear_exceeds_strength` / `interslice_shear_not_evaluated` leen ese
valor y no lo deciden de nuevo sobre `slices[]`. **La partición final puede no refinar la previa:** el rebanador
descarta un nodo a menos de `min_width = 1e-9·(ancho de la masa)` del corte anterior (la guarda de dovelas degeneradas).
Si un vértice de la línea de antes cae en ese margen por delante de un nodo existente, el corte reemplaza al nodo, la
dovela que empezaba en él se fusiona con la anterior y, en un círculo, la cuerda de la dovela más larga queda más alta:
el solape de una región `γsat ≠ γ` puede bajar del umbral en `slices[]` aunque el análisis la haya visto por encima. El
campo no cambia el FS, las dovelas ni las notas: solo hace que el contexto con que se leen las caras sea el del
análisis. Sin `analysis.rapid_drawdown` no existe.

**El cálculo** (EM 1110-2-1902, apéndice G; `briefs/10_CONTRATOS_AG.md`, E20b §2 a §6). Con `duncan_3_stage` cada superficie
resuelve tres etapas: la 1 con la línea de antes y `c′`, `φ′` en todos los materiales, que da `F₁` y, por dovela, `σ′c = N′/Δℓ`
y `τc = S/Δℓ`; la 2 con `φ = 0`, `c = τff` y `u = 0` en los materiales con `drawdown` (la resistencia no drenada de G-5 a
G-12, con `Kc` acotado a `[1, Kf]` y el recurso `τff = mín(τ₁, τ_Kf)` cuando un denominador de G-11, de G-8 o de G-12 es
≤ 0 —entre otros con `c′ = 0` y `φ′ = 0`, donde `Kf = 1`—, siempre con el aviso `rapid_drawdown_kc_fallback` y su conteo)
y la línea de después en los demás; la 3 devuelve a drenadas las dovelas cuya resistencia drenada `s_d` queda por debajo de
`τff` y resuelve `F₃`, que es el FS final (si ninguna pasa, manda `F₂` y la etapa 3 no corre). Con `usace_2_stage` son las
dos primeras etapas, con `s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r)`. Con `bbar` hay una sola resolución, con el agua embalsada y el
empuje de la línea de después, y `u = u_antes − B̄·γw·Δh` en los materiales con `bbar`, donde `Δh` es la columna de agua
retirada sobre el terreno (recortada a `u ≥ 0`); con algún material con `bbar`, o con alguna columna de suelo de la superficie
con un material cuyo `unit_weight_sat` es distinto de `unit_weight`, los vértices de la línea de antes dentro del modelo también
son bordes de dovela. La `u` de cada etapa (la de `dry`, la de B̄) llega a todos los
consumidores de tensiones: a la elección del material en un contacto antes de comparar los candidatos, y a `σ′v` y `Su` de
SHANSEP antes de evaluarlos (E20c §4, F10.6). Una base a lo largo de un contacto que la etapa 1 asigna a un material y la
etapa 2 a otro, cuando alguno de los dos lleva `drawdown`, no tiene resultado (`NoValidSurface` con la dovela y los dos
materiales; en búsqueda, el candidato se descarta): la envolvente R no se alimenta con tensiones de otro material. Aquí `bbar: 0`
**no** es neutro: el material conserva la presión de antes
(no disipa nada), mientras que un material sin `bbar` drena con la línea de después; el `bbar: 0` neutro de F10.1 es el de
las cargas (F10.5). Si la etapa 1 no converge, la superficie no tiene FS y el informe lleva el
estado de esa etapa; lo mismo si falla la etapa que gobierna después (E20c §5). Con `F₁ < 1` avisa
`rapid_drawdown_stage1_unstable` y continúa (descartarla subiría el mínimo de la búsqueda). La búsqueda minimiza el FS final:
cada candidato corre sus etapas y descarta el que no converge. Un material con `piezometric: "dry"` está seco en todas las
etapas, con Bishop, Spencer, Morgenstern-Price y en las búsquedas y con los tres métodos de desembalse, **también `bbar`**
(E20i §1: `u = 0` antes de elegir el material de un contacto y de evaluar SHANSEP, sin alterar la `u` de los demás
materiales). Un material seco **pesa `unit_weight` (γ) en todos sus tramos, en todas las etapas y con los tres métodos**, también
con `unit_weight_sat` (E20r, decisión del usuario): la regla de peso con la línea de antes (E20g §1) no le aplica, porque un
material seco no tiene línea propia, y es la semántica de `dry` del análisis estático (F10.2.5). Su `unit_weight_sat` se ignora,
con la nota informativa `dry_unit_weight_sat_ignored`, y el informe es **idéntico bit a bit** al del mismo documento sin
`unit_weight_sat` en ese material (salvo la nota), con superficie fija o con búsqueda.

**El peso del suelo se retiene** (E20g, decisión del usuario). En las etapas 2 y 3 y en el método B̄, el peso **del suelo** de
cada tramo de la columna se calcula como en la etapa 1: `unit_weight_sat` bajo la línea de **antes** y `unit_weight` sobre
ella (F10.2.5 con la línea de antes; un material sin `unit_weight_sat` pesa γ en todo el tramo). Todas las etapas cortan la
masa en la misma partición y pesan el mismo suelo; en B̄, cuando la regla está activa, los vértices de la línea de antes dentro
del modelo también son bordes de dovela (sin `bbar` y con la regla inerte la partición es la del análisis estático).

**Cuándo está activa la regla de peso** (E20l §1). La regla se decide **por superficie**, con los materiales que realmente
aparecen en sus columnas de suelo, no con los materiales declarados: está activa si alguna columna de la superficie (en el
punto medio de la dovela, entre la mitad de la base y el terreno, el intervalo que pesa el motor) tiene un tramo de altura
positiva de un material con `unit_weight_sat` distinto de `unit_weight`. Un material que ninguna región usa, o una región con
`γsat ≠ γ` que ninguna columna de la superficie cruza, no la activa: la partición, las dovelas y el FS son los del modelo sin
ese `γsat` (bit a bit), con B̄ y con los otros métodos, y en el espejo. El criterio se evalúa sobre la partición previa a los
cortes que solo pide la regla (la de la etapa 1 en los métodos de Duncan y de 1970, cuya partición ya incluye los vértices de
ambas líneas, y la de B̄ sin esos cortes): con la regla inerte esa partición es la final, y con la regla activa solo se
agregan cortes, así que la decisión no es circular. En una búsqueda cada candidata decide con sus propias columnas (la
crítica del informe se analiza como superficie fija con el mismo resultado).

**Tolerancia del solape (E20m §1).** Un tramo de una columna activa la regla solo si su altura supera
`máx(tol, 256·ε·|ordenadas|)`, con `tol = 1e-9·escala` la tolerancia geométrica del modelo (E12c, la misma con la que la
cara de una dovela descarta como ruido un tramo de suelo más delgado, V021) y `ε` el épsilon de `f64`; el segundo término solo
manda en modelos lejos del origen, donde el ULP de las ordenadas supera esa tolerancia (a El. 1e9 un solape de 1e-6 m son
unos pocos ULP y no es suelo). Una dovela cuya cuerda **es** una arista de la región (un vértice sobre el arco y un cruce
arco–arista, o dos cruces) tiene un solape exacto de 0 con el material que queda debajo, y el redondeo de las ordenadas de
la columna y de la base lo vuelve ±1 ULP: con una comparación estricta ese ruido recortaba toda la superficie (el caso M-01:
B̄ 19 dovelas y FS `3.320118269869941` frente a 17 y `3.3211827125864724`; E20s: la cifra del estático, con la lectura exacta de los números del documento, antes era `3.321182712586472`). Un solape real por encima de la tolerancia (1e-6 m
en el mismo caso, de 55 m de ancho y `tol = 5,5e-8` m) sigue activando la regla, y uno por debajo (5e-10 m) no. La tolerancia
depende de la extensión del modelo: con 2000 m de ancho vale 2e-6 m y el mismo solape de 1e-6 m queda inerte (con 1e-5 m
activa); órdenes de magnitud en `docs/limitaciones.md`. **Limitación del rebanador, no de esta regla:**
el rebanador toma la cuerda de la base entre los extremos de cada dovela, así que una franja entre el arco y la cuerda (de
flecha `b²/8R`) puede cruzar un material que ningún punto medio toca; esa franja tampoco la ve el peso del análisis estático
(`column_stress` recorta en la cuerda), y su efecto decrece con el número de dovelas (≈ −3,3e-4 en FS al refinar en el caso M-01,
≈ 9 % del error de discretización a n = 24). Las presiones de poros, el peso y el empuje del agua libre exterior son los de cada
etapa: antes en la 1, después en las demás, o la regla de B̄. Retener el peso del suelo no congela el campo de presión ni el
empuje del embalse, y el mismo peso de suelo no es el mismo peso total: en el G-5 la etapa 1 lleva el estanque de El. 103
sobre la cara de aguas arriba y la etapa que gobierna no. Es la regla de xslope (*Rapid Drawdown Analysis*, *Unit weights*:
pesa las dovelas con la superficie de la etapa 1 en las tres etapas) y no pretende representar la evolución transitoria real
de la saturación (el supuesto está en `limitaciones.md`). El G-5 del manual usa γ = γsat y no distingue las dos
convenciones: con `unit_weight_sat = 140` (γ = 135) y 12 dovelas da `F₁ 2,2342`, `F₂ 1,5310` y `F₃ 1,4551` (con `γsat` bajo
la línea de después, la convención anterior, `F₂ 1,5837` y `F₃ 1,5010`); con 400 dovelas y el círculo de la fila fina de
E20b §8 (R = 209,9) el motor da `F₃ 1,44535` con Bishop y `1,44671` con Spencer, contra `1,44538` y `1,44665` de xslope 1.1.0
(−1,9e-5 y +4,4e-5; `docs/tools/e20g_oracle_xslope.py`, que compara Bishop con Bishop y Spencer con Spencer). La cifra
`1,44656` que registró E20g como «Spencer» era Morgenstern-Price con la función por omisión (`half_sine`) del motor comparada
con el Spencer de xslope: otro método.

**Diagnóstico de caras (E13k), extremos numéricos e identidad** (E20i §2, E20j). Con Spencer o Morgenstern-Price el aviso
`interslice_shear_exceeds_strength` se evalúa con el contexto de la etapa que gobierna, el mismo que cortó las dovelas: su
línea y la línea de peso (E20g), y la `u` de la etapa en las caras (`dry` → 0 a toda altura; con B̄ la misma `u(y)` de E20b §6
evaluada en la altura del punto); el agua libre sobre el terreno sigue la línea de la etapa y no se deriva de esa regla. Sin
embargo, **la resistencia no drenada `τff` se define en la base de una dovela, no en una cara**, y ninguna referencia la
respalda: cuando una cara cruza un material con `drawdown` en la etapa 2 o 3, el diagnóstico no se evalúa y el informe lo
dice con la nota `interslice_shear_not_evaluated` (la API `interslice_shear_ratio` devuelve `None`); la ausencia de aviso no
significa que las caras resistan. El FS no cambia. Las caras que no cruzan un material con `drawdown` conservan el
diagnóstico. En la etapa 2 con `φ_r` cerca de 90° `1 − sin φ_r` se calcula con el complemento (`2·sin²(ω/2)`, `ω = 90° − φ_r`),
sin cancelación, y `τff` (G-12) como combinación convexa de `τ(Kc = 1)` y `τ(Kc = Kf)`: no desborda con un `Kf` enorme.
Una tensión o una resistencia no finita de una etapa (por ejemplo `c_r = 1e305` con `φ_r = 89,999°`) no se resuelve: la
superficie falla con `rapid_drawdown_non_finite_strength` y la dovela y el campo; **en una búsqueda esa causa no es un descarte**
(E20l §2): una candidata (círculo, semilla o polilínea del refinamiento no circular o de la etapa global) con una resistencia
no finita aborta el análisis con el mismo código, la etapa, la dovela, el campo y la superficie de la candidata
(`círculo (xc = …, yc = …, r = …)` o `polilínea […]`), también cuando ninguna otra candidata converge, porque no se puede
afirmar que la crítica sea el mínimo si parte del dominio no se pudo evaluar. Si hay varias candidatas no finitas se nombra la
menor por `(xc, yc, r)` (círculos antes que polilíneas), que no depende de los hilos; el código de salida es el 2 de todo
error del motor, el de SHANSEP (E16y). Los descartes ordinarios (`invalid`, `not_converged`, una superficie que no se puede
cortar) no cambian. Ningún informe lleva `null` en las resistencias. Con `φ_r = 89,9999995°` y `c_r = 100` los `τff` (≈1e18) son los de alta precisión
(`docs/tools/e20j_envelope_hp.py`), pero el FS de esa resistencia no cabe en el intervalo del solver y la etapa 2 queda
`invalid` con el código `m_alpha`. Sin `bbar` y con la regla de peso inerte (ninguna columna de la superficie cruza un material con `unit_weight_sat` distinto de
`unit_weight`: sin el campo, con el mismo peso, con un material sin región o con una región fuera de la masa) las dovelas de **B̄**
son las del análisis estático bit a bit. En el **método de Duncan y en el de 1970** la identidad es otra: la regla inerte no
agrega cortes, pero esos métodos ya cortan la masa en los vértices de **ambas** líneas por la regla de partición entre
etapas (E20c §5), que no depende del peso; su partición no es la del estático aunque ningún material tenga `γsat ≠ γ`.
Con el modelo de la revisión (`superficie fija`, sin `γsat ≠ γ` en ningún material) el análisis estático da 28 dovelas y
FS `3.3134413011070394`, B̄ da lo mismo, y los dos métodos por etapas dan 30 dovelas (cortes en x = 22 y 40) y FS
`3.3130332126026163`. Lo que sí garantiza la regla inerte en esos métodos es que el peso de cada dovela es el de su propia
línea (el del análisis estático sobre la misma partición), sin que un material sin región lo cambie.

El ejemplo base es el del manual (El. G-5) **sin** desembalse: la presa homogénea con la línea de después (El. 24), en pies y
psf, y el círculo fijo del ejemplo con Bishop.

<!-- ogs-ejemplo nombre=desembalse-usace-g5 estado=converged fos=bishop:2.0284 -->
```json
{
  "format": "opengeoslide",
  "version": "0.10",
  "meta": { "id": "usace-g5", "title": "Presa homogénea del USACE (G-5) con la línea de después del desembalse" },
  "units": "imperial",
  "materials": [
    { "id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0 }
  ],
  "regions": [
    { "material": "dam", "polygon": [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]] }
  ],
  "water": { "unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]] },
  "slope": { "direction": "auto" },
  "analysis": {
    "methods": ["bishop"], "slices": 12, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
    "surface": { "type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0 }
  }
}
```

### El desembalse del ejemplo G-5

El mismo ejemplo con el desembalse El. 103 → 24 y la envolvente R del manual (`c_r = 1200` psf, `φ_r = 16°`), DWW con Bishop
y 12 dovelas (14 en el motor): da `F₁ 2,2237`, `F₂ 1,5232` y `F₃ 1,4428` (el manual publica 1,52 y 1,44), con 3 dovelas que la
etapa 3 devuelve a drenadas. El bloque `rapid_drawdown` lista las tres etapas, `fos_final` es `F₃` y `slices[]` son las de la
etapa 3; en cada dovela del material, `drawdown` lleva `sigma_c`, `tau_c`, `kc`, `tau_ff` y `drained`.

<!-- ogs-ejemplo nombre=desembalse-usace-g5-dww estado=converged fos=bishop:1.4428 -->
```json
{
  "format": "opengeoslide",
  "version": "0.10",
  "meta": { "id": "usace-g5-dww", "title": "Presa homogénea del USACE (G-5), desembalse El. 103 → 24, DWW" },
  "units": "imperial",
  "materials": [
    { "id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0,
      "drawdown": { "c_r": 1200.0, "phi_r": 16.0 } }
  ],
  "regions": [
    { "material": "dam", "polygon": [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]] }
  ],
  "water": { "unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]] },
  "slope": { "direction": "auto" },
  "analysis": {
    "methods": ["bishop"], "slices": 12, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
    "surface": { "type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0 },
    "rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
  }
}
```

El mismo desembalse con `unit_weight_sat = 140` (γ = 135): el suelo pesa lo mismo en las tres etapas (`γsat` bajo El. 103,
`γ` sobre ella) y solo cambian `u`, el agua embalsada y el empuje. Da `F₁ 2,2342`, `F₂ 1,5310` y `F₃ 1,4551`, con las mismas
3 dovelas drenadas; el suelo más pesado entre las dos líneas sube el FS frente a `F₂ 1,5232` y `F₃ 1,4428` del ejemplo sin
`unit_weight_sat` (la etapa 1 también lo pesa y `F₁` pasa de `2,2237` a `2,2342`; el signo es el de este modelo y no una regla
general), y lo baja frente a la convención anterior (`F₂ 1,5837`, `F₃ 1,5010`). En cada dovela de la etapa 3, `weight` es el de la etapa 1 y `pore_pressure` el de El. 24 (o 0 en las no
drenadas).

<!-- ogs-ejemplo nombre=desembalse-usace-g5-dww-gsat estado=converged fos=bishop:1.4551 -->
```json
{
  "format": "opengeoslide",
  "version": "0.10",
  "meta": { "id": "usace-g5-dww-gsat", "title": "Presa del USACE (G-5), desembalse El. 103 → 24 con unit_weight_sat = 140" },
  "units": "imperial",
  "materials": [
    { "id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "unit_weight_sat": 140.0,
      "cohesion": 0.0, "friction_angle": 30.0, "drawdown": { "c_r": 1200.0, "phi_r": 16.0 } }
  ],
  "regions": [
    { "material": "dam", "polygon": [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]] }
  ],
  "water": { "unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]] },
  "slope": { "direction": "auto" },
  "analysis": {
    "methods": ["bishop"], "slices": 12, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
    "surface": { "type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0 },
    "rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
  }
}
```

El método de 1970 sobre el mismo ejemplo son dos etapas y da 1,2400 con Bishop (el 1,35 del manual es con el método sueco
modificado, que no está implementado). Los demás fragmentos de esta sección prueban rechazos; este corre bien:

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=ok esquema=acepta fos=bishop:1.2400 -->
```json
{
  "materials.0.drawdown": { "c_r": 1200.0, "phi_r": 16.0 },
  "analysis.rapid_drawdown": { "method": "usace_2_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

El desembalse con B̄ (Slide2 #100, Morgenstern 1963): el estanque baja de 100 ft a 0 sobre un talud 3H:1V, `B̄ = 1` en el
material y el círculo del manual de Slide2. Da 1,2111 (publicado 1,212) con una sola etapa: con `B̄ = 1` la presión final es la
hidrostática con la freática en la cara del talud.

<!-- ogs-ejemplo nombre=desembalse-bbar-slide2-100 estado=converged fos=bishop:1.2111 -->
```json
{
  "format": "opengeoslide",
  "version": "0.10",
  "meta": { "id": "slide2-100-bbar", "title": "Slide2 #100 (Morgenstern 1963): desembalse con B̄ = 1" },
  "units": "imperial",
  "materials": [
    { "id": "soil", "name": "Morgenstern soil", "model": "mohr_coulomb", "unit_weight": 124.8, "cohesion": 312.0,
      "friction_angle": 30.0, "bbar": 1.0 }
  ],
  "regions": [
    { "material": "soil", "polygon": [[0, 0], [300, 100], [373, 100], [373, 0]] }
  ],
  "water": { "unit_weight": 62.4, "piezometric_line": [[0, 0], [300, 0], [373, 0]] },
  "slope": { "direction": "auto" },
  "analysis": {
    "methods": ["bishop"], "slices": 25, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
    "surface": { "type": "circle", "xc": 87.28, "yc": 319.953, "r": 318.831 },
    "rapid_drawdown": { "method": "bbar", "piezometric_line_before": [[0, 100], [300, 100], [373, 100]] }
  }
}
```

Una presa con `drawdown` sobre un relleno seco (`piezometric: "dry"`), con Spencer: el relleno está seco en las tres
etapas (`u = 0` en sus dovelas) y la presa corre sus etapas. `dry` funciona igual con Morgenstern-Price y en las búsquedas,
circulares y no circulares.

<!-- ogs-ejemplo nombre=desembalse-usace-g5-dry estado=converged fos=spencer:1.6451 -->
```json
{
  "format": "opengeoslide",
  "version": "0.10",
  "meta": { "id": "usace-g5-dry", "title": "Presa del USACE (G-5) con desembalse sobre un relleno seco" },
  "units": "imperial",
  "materials": [
    { "id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0,
      "drawdown": { "c_r": 1200.0, "phi_r": 16.0 } },
    { "id": "dry", "name": "Dry fill", "model": "mohr_coulomb", "unit_weight": 120.0, "cohesion": 300.0,
      "friction_angle": 34.0, "piezometric": "dry" }
  ],
  "regions": [
    { "material": "dam", "polygon": [[135, -20], [135, 45], [222, 74], [312, 110], [380, 110], [380, -20]] },
    { "material": "dry", "polygon": [[0, -20], [0, 0], [135, 45], [135, -20]] }
  ],
  "water": { "unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]] },
  "slope": { "direction": "auto" },
  "analysis": {
    "methods": ["spencer"], "slices": 12, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
    "surface": { "type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0 },
    "rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
  }
}
```

El relleno seco puede declarar `unit_weight_sat` (E20r): con desembalse pesa γ en las tres etapas y con los tres métodos, como
en el análisis estático, el campo se ignora y el resultado lleva la nota informativa `dry_unit_weight_sat_ignored` (una vez por
resultado, solo si `unit_weight_sat` es distinto de `unit_weight`). El fragmento da `unit_weight_sat = 130` al relleno
(γ = 120) y el factor de seguridad es el mismo, bit a bit, que el del ejemplo sin él:

<!-- ogs-fragmento base=desembalse-usace-g5-dry ruta=materials.1.unit_weight_sat esperado=ok esquema=acepta estado=converged fos=spencer:1.6451 avisos=dry_unit_weight_sat_ignored -->
```json
130.0
```

### Rechazos del desembalse

Cada fragmento se sustituye en el ejemplo anterior y se corre (el motor responde `InvalidModel`, código de salida 2). Los
que llevan varias rutas a la vez prueban una regla que solo existe con otro campo presente. `esquema=` es lo que dice
`schema/ogs-0.10.schema.json`: las reglas que relacionan dos partes del documento las valida solo el motor.

| Caso | Mensaje del motor | ¿Lo rechaza el esquema? |
|---|---|---|
| `drawdown` en un material sin `analysis.rapid_drawdown` | `materials[0].drawdown exige analysis.rapid_drawdown` | no |
| `rapid_drawdown` sin `method` | `analysis.rapid_drawdown.method es obligatorio` | sí |
| `piezometric_line_before` de un punto | `analysis.rapid_drawdown.piezometric_line_before necesita al menos 2 puntos` | sí |
| sin `water.piezometric_line` | `con analysis.rapid_drawdown, water.piezometric_line es obligatoria (es la línea de después del desembalse)` | no |
| la línea de antes por debajo de la de después | `analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = 380 (20 < 24): …` | no |
| `drawdown` en un material `undrained` | `materials[0].drawdown: solo un material mohr_coulomb admite drawdown, y el material 'dam' es "undrained"` | sí |
| `c_r` negativo | `el c_r del material 'dam' debe ser >= 0, no -1` | sí |
| `phi_r` de 90° | `el phi_r del material 'dam' debe estar en [0, 90), no 90` | sí |
| `drawdown` con `method: "bbar"` | `materials[0].drawdown no va con analysis.rapid_drawdown.method "bbar" (el método B̄ usa materials[].bbar)` | no |
| `bbar` con `duncan_3_stage` | `materials[0].bbar no va con analysis.rapid_drawdown.method "duncan_3_stage" (la envolvente R va en materials[].drawdown)` | no |
| `ru` en un material | `con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[0].ru no se admite` | no |
| `piezometric` en un material | `con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[0].piezometric "colgada" no se admite (solo "dry")` | no |
| `joints` en un material con `drawdown` (E20c §2) | `materials[0].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)` | sí |
| `anisotropy` en un material con `drawdown` (E20c §2) | `materials[0].anisotropy no se admite en un material con drawdown (la resistencia no drenada de una etapa no lleva el modificador; E20c §2)` | sí |
| `piezometric: "dry"` en un material con `drawdown` (E20c §3) | `materials[0] con piezometric "dry" no admite drawdown (un material seco no tiene presión de agua retenida ni resistencia no drenada; E20c §3)` | sí |
| `piezometric: "dry"` en un material con `bbar` (E20c §3) | `con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[0] con piezometric "dry" no admite bbar (un material seco no tiene presión de agua retenida; E20c §3)` | no (sin `rapid_drawdown` el motor lo acepta) |
| `water.piezometrics` con entradas | `con analysis.rapid_drawdown todo material toma su u de la línea por defecto: water.piezometrics no se admite (debe estar vacío o ausente)` | no |
| `analysis.seismic` con `kh` | `analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown` | no |
| `reinforcements` | `reinforcements es incompatible con analysis.rapid_drawdown` | no |
| `analysis.tension_crack` | `analysis.tension_crack es incompatible con analysis.rapid_drawdown` | no |
| `analysis.probabilistic` | `analysis.probabilistic es incompatible con analysis.rapid_drawdown` | no |
| `materials[i].bbar_fill` | `materials[0].bbar_fill es incompatible con analysis.rapid_drawdown` | no |
| `loads[i].excess_pore_pressure` | `loads[0].excess_pore_pressure es incompatible con analysis.rapid_drawdown` | no |
| `janbu_simplified` en `analysis.methods` | `analysis.methods: "janbu_simplified" no se admite con analysis.rapid_drawdown (solo bishop, spencer y morgenstern_price)` | no |

<!-- ogs-fragmento base=desembalse-usace-g5 ruta=materials.0.drawdown esperado=error:materials[0].drawdown~exige~analysis.rapid_drawdown esquema=acepta -->
```json
{ "c_r": 1200.0, "phi_r": 16.0 }
```

<!-- ogs-fragmento base=desembalse-usace-g5 ruta=analysis.rapid_drawdown esperado=error:analysis.rapid_drawdown.method~es~obligatorio esquema=rechaza -->
```json
{ "piezometric_line_before": [[0, 103], [380, 103]] }
```

<!-- ogs-fragmento base=desembalse-usace-g5 ruta=analysis.rapid_drawdown esperado=error:analysis.rapid_drawdown.piezometric_line_before~necesita~al~menos~2~puntos esquema=rechaza -->
```json
{ "method": "duncan_3_stage", "piezometric_line_before": [[0, 103]] }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0]~con~piezometric~"dry"~no~admite~drawdown esquema=rechaza -->
```json
{
  "materials.0.drawdown": { "c_r": 1200.0, "phi_r": 16.0 }, "materials.0.piezometric": "dry",
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0].joints~no~se~admite~en~un~material~con~drawdown esquema=rechaza -->
```json
{
  "materials.0.drawdown": { "c_r": 1200.0, "phi_r": 16.0 },
  "materials.0.joints": [{ "dip": 0.0, "dip_direction": "right", "a": 45.0, "b": 85.0,
                           "strength": { "model": "mohr_coulomb", "cohesion": 5.0, "friction_angle": 20.0 } }],
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0].anisotropy~no~se~admite~en~un~material~con~drawdown esquema=rechaza -->
```json
{
  "materials.0.drawdown": { "c_r": 1200.0, "phi_r": 16.0 }, "materials.0.anisotropy": [[0.0, 1.0], [90.0, 0.8]],
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0]~con~piezometric~"dry"~no~admite~bbar esquema=acepta -->
```json
{
  "materials.0.piezometric": "dry", "materials.0.bbar": 1.0,
  "analysis.rapid_drawdown": { "method": "bbar", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:con~analysis.rapid_drawdown,~water.piezometric_line~es~obligatoria esquema=acepta -->
```json
{ "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }, "water.piezometric_line": null }
```

<!-- ogs-fragmento base=desembalse-usace-g5 ruta=analysis.rapid_drawdown esperado=error:piezometric_line_before~queda~por~debajo~de~water.piezometric_line~en~x~=~380~(20~<~24) esquema=acepta -->
```json
{ "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 20]] }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0].drawdown:~solo~un~material~mohr_coulomb~admite~drawdown,~y~el~material~'dam'~es~"undrained" esquema=rechaza -->
```json
{
  "materials.0.model": "undrained", "materials.0.undrained_strength": 1000.0, "materials.0.cohesion": null, "materials.0.friction_angle": null,
  "materials.0.drawdown": { "c_r": 400.0, "phi_r": 16.0 },
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:el~c_r~del~material~'dam'~debe~ser~>=~0,~no~-1 esquema=rechaza -->
```json
{ "materials.0.drawdown": { "c_r": -1.0, "phi_r": 16.0 }, "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] } }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:el~phi_r~del~material~'dam'~debe~estar~en~[0,~90),~no~90 esquema=rechaza -->
```json
{ "materials.0.drawdown": { "c_r": 1200.0, "phi_r": 90.0 }, "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] } }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0].drawdown~no~va~con~analysis.rapid_drawdown.method~"bbar" esquema=acepta -->
```json
{ "materials.0.drawdown": { "c_r": 1200.0, "phi_r": 16.0 }, "analysis.rapid_drawdown": { "method": "bbar", "piezometric_line_before": [[0, 103], [380, 103]] } }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0].bbar~no~va~con~analysis.rapid_drawdown.method~"duncan_3_stage"~(la~envolvente~R~va~en~materials[].drawdown) esquema=acepta -->
```json
{ "materials.0.bbar": 0.5, "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] } }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:con~analysis.rapid_drawdown~todo~material~toma~su~u~de~la~línea~por~defecto:~materials[0].ru~no~se~admite esquema=acepta -->
```json
{ "materials.0.ru": 0.3, "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] } }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0].piezometric~"colgada"~no~se~admite~(solo~"dry") esquema=acepta -->
```json
{
  "water.piezometrics": [{ "id": "colgada", "line": [[0, 30], [380, 30]] }],
  "materials.0.piezometric": "colgada",
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:water.piezometrics~no~se~admite~(debe~estar~vacío~o~ausente) esquema=acepta -->
```json
{
  "water.piezometrics": [{ "id": "colgada", "line": [[0, 30], [380, 30]] }],
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:analysis.seismic~con~kh~o~kv~distintos~de~0~es~incompatible~con~analysis.rapid_drawdown esquema=acepta -->
```json
{ "analysis.seismic": { "kh": 0.1, "kv": 0.0 }, "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] } }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:reinforcements~es~incompatible~con~analysis.rapid_drawdown esquema=acepta -->
```json
{
  "reinforcements": [{ "type": "nail", "id": "N1", "x1": 300.0, "y1": 104.0, "x2": 280.0, "y2": 97.0, "application": "passive", "tensile_capacity": 300.0, "direction": "axial" }],
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:analysis.tension_crack~es~incompatible~con~analysis.rapid_drawdown esquema=acepta -->
```json
{ "analysis.tension_crack": { "depth": "auto", "water_fill": 0.0 }, "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] } }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:analysis.probabilistic~es~incompatible~con~analysis.rapid_drawdown esquema=acepta -->
```json
{
  "analysis.probabilistic": { "variables": [{ "id": "phi", "target": { "material": "dam", "param": "friction_angle" }, "dist": "normal", "sd": 1.0 }], "reliability": { "method": "taylor" } },
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:materials[0].bbar_fill~es~incompatible~con~analysis.rapid_drawdown esquema=acepta -->
```json
{ "materials.0.bbar_fill": true, "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] } }
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:loads[0].excess_pore_pressure~es~incompatible~con~analysis.rapid_drawdown esquema=acepta -->
```json
{
  "loads": [{ "type": "udl", "id": "q", "x1": 100.0, "x2": 120.0, "q": 10.0, "excess_pore_pressure": true }],
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

<!-- ogs-fragmento base=desembalse-usace-g5 esperado=error:analysis.methods:~"janbu_simplified"~no~se~admite~con~analysis.rapid_drawdown~(solo~bishop,~spencer~y~morgenstern_price) esquema=acepta -->
```json
{
  "analysis.methods": ["bishop", "janbu_simplified"],
  "analysis.rapid_drawdown": { "method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]] }
}
```

## v0.10: grilla de presiones desde un CSV (`ogs pore-grid`)

El motor no lee archivos (F10.4): los puntos de una grilla viven en el documento, en `water.pore_grids`. Para llevar una
tabla `x,y,v` hasta ahí hay dos herramientas, con **un solo lector** (el de `ogs-core`, `pore_grid_csv`) y las mismas
reglas del motor:

- **CLI:** `ogs pore-grid <archivo.csv> --id <id> --quantity <total_head|pressure_head|pore_pressure> --interpolation
  <tin|tps> [--outside <error|extrapolate>]` imprime en stdout el fragmento JSON del objeto: `id`, `quantity`,
  `interpolation`, `outside` (`error` si no se indica) y `points`, en el orden del archivo. Para pegarlo en
  `water.pore_grids` de un modelo con `"version": "0.10"`.
- **Python:** `opengeoslide.pore_grid_from_csv(path, id, quantity, interpolation, outside="error")` devuelve ese mismo
  objeto como `dict`.

El CSV:

- Tres columnas `x,y,v`. El encabezado es opcional: la primera fila es un encabezado si ninguno de sus campos es un
  número, y entonces debe ser `x,y,v` (mayúsculas o minúsculas); una fila con algún número es un dato, así que un
  número mal escrito es un error de su columna y no un encabezado.
- El separador es el de la primera fila: coma, punto y coma o tabulación. La coma decimal (`0,5`) solo se lee con
  punto y coma o tabulación, nunca con la coma como separador (como el importador de la web).
- Se ignoran las líneas vacías, las que empiezan por `#`, el BOM y el fin de línea CRLF. Hasta 2 MB.
- Todos los números son finitos.

Las reglas de la grilla son las de F10.4, el mismo código que valida `water.pore_grids`: al menos 3 puntos no colineales,
ningún par con el mismo `(x, y)`, `extrapolate` solo con `tps` (con `tin`: «TIN no extrapola: usa tps o agrega puntos en el
borde») y hasta 2000 puntos con `tps` (con más, el error sugiere `tin`). Un error de una fila lleva la **línea del
archivo** (con las líneas vacías y los comentarios contados): `InvalidCsv: línea 3: se esperaban 3 columnas (x, y, v) y hay
2`; un par repetido nombra las dos líneas. Las reglas de la grilla salen con el texto del motor
(`InvalidModel: la grilla 'napa' …`). La CLI sale con el código 2 y en Python es `ValueError`; un archivo que no existe es
el error del sistema (`OSError`).

Con este CSV (`napa.csv`):

```text
# x, y, v (altura total en m)
x,y,v
0,-12,6
60,-12,6
0,0,2
60,0,2
```

`ogs pore-grid napa.csv --id napa --quantity total_head --interpolation tin` imprime

```json
{
  "id": "napa",
  "quantity": "total_head",
  "interpolation": "tin",
  "outside": "error",
  "points": [
    [0.0, -12.0, 6.0],
    [60.0, -12.0, 6.0],
    [0.0, 0.0, 2.0],
    [60.0, 0.0, 2.0]
  ]
}
```

y `opengeoslide.pore_grid_from_csv("napa.csv", "napa", "total_head", "tin")` devuelve el mismo objeto. El fragmento va en
el documento, en `water.pore_grids`, y el modelo pasa la validación de la v0.10:

<!-- ogs-fragmento base=terraplen-su-lineal esperado=ok esquema=acepta estado=converged -->
```json
{
  "version": "0.10",
  "water": {
    "unit_weight": 9.81,
    "pore_grids": [
      {
        "id": "napa",
        "quantity": "total_head",
        "interpolation": "tin",
        "outside": "error",
        "points": [[0.0, -12.0, 6.0], [60.0, -12.0, 6.0], [0.0, 0.0, 2.0], [60.0, 0.0, 2.0]]
      }
    ]
  }
}
```

Con `--outside extrapolate` y `tin`, la herramienta se detiene con el mismo texto del motor, que es también el del
documento:

<!-- ogs-fragmento base=terraplen-su-lineal esperado=error:TIN~no~extrapola:~usa~tps~o~agrega~puntos~en~el~borde esquema=rechaza -->
```json
{
  "version": "0.10",
  "water": {
    "unit_weight": 9.81,
    "pore_grids": [
      {
        "id": "napa",
        "quantity": "total_head",
        "interpolation": "tin",
        "outside": "extrapolate",
        "points": [[0.0, -12.0, 6.0], [60.0, -12.0, 6.0], [0.0, 0.0, 2.0], [60.0, 0.0, 2.0]]
      }
    ]
  }
}
```

Hasta que llegue la conexión de las grillas al cálculo de la presión (ola W1b), un material con `pore_grid` que lea esta
grilla se detiene en el motor (`RuntimeError` en Python; el binario sale con el código 101); una grilla declarada y sin
material que la lea se valida y no cambia el resultado.

## Qué valida el esquema y qué solo el motor

El esquema y el binario `ogs` aceptan y rechazan los mismos documentos, salvo las reglas que JSON Schema no puede
expresar y que valida solo el motor:

- material de cada región existente, ids de material y de carga únicos;
- `x1 < x2` en cada `udl` y la `x` de cada carga dentro del rango del modelo;
- polígonos simples, sin solapes ni áreas degeneradas;
- piezométrica con x estrictamente creciente;
- rangos `entry` y `exit` con `lo ≤ hi` y dentro del modelo, y `n_entry·n_exit·n_radius ≤ 2 000 000`;
- **x estrictamente creciente** (con separación de al menos `1e-9` por el ancho del modelo) en una polilínea;
- **puntos de `interslice.data_points`**: ξ estrictamente creciente de 0 a 1, f ≥ 0 y algún f > 0;
- **refuerzos**: `id` único, longitud `L > 0`, `x1 = x2` en una `sheet_pile` y `bonded_length ≤ L`;
- **pilotes de Ito-Matsui**: exactamente uno de `force` y `lateral_pressure`, `capacity` solo con `lateral_pressure`,
  pilote vertical y `spacing > diameter`. El esquema sí rechaza un `capacity` vacío y un `model` o `location` fuera de
  su enumeración.
- **Hoek-Brown y SHANSEP (v0.6):** los rangos de cada campo, los campos requeridos y los prohibidos de cada `model`, y
  «exactamente uno de» `ocr`, `pop` u `ocr_by_elevation` (con `oneOf`) los validan el esquema y el motor, con las mismas
  reglas. **Solo el motor** valida la `y` estrictamente creciente de `ocr_by_elevation` (E16n): el esquema comprueba que la
  tabla tenga al menos 2 filas y que cada OCR sea ≥ 1, pero no compara valores entre sí, como tampoco compara `x1 < x2`.
- **Búsqueda no circular (v0.6):** el esquema valida los rangos de `seeds` (entero en [1, 10]) y de `max_vertices` (9, 17 o
  33), y la puerta de versión. **Solo el motor** valida las reglas que relacionan dos partes del documento
  ([Combinaciones no admitidas](#combinaciones-no-admitidas-v06)): Bishop con `non_circular`, la grieta de profundidad
  `"auto"` con un material `hoek_brown` o `shansep`, y un pilote de Ito-Matsui con esos materiales (E16n).
- **Búsqueda global (v0.7):** el esquema valida los rangos de `generated` (entero en [50, 2000]) y de `seed` (entero en
  [0, 2^53 − 1]), la enumeración de `algorithm`, el tipo de `polish`, los campos desconocidos, que `global` sea un objeto y la
  puerta de versión. **Solo el motor** valida Bishop con `non_circular` (que cubre `global`) y rechaza un entero escrito como
  `50.0` (el esquema lo acepta, como `slices` y `seeds`).

- **Análisis probabilístico (v0.9):** el esquema valida la forma de los objetos (sin campos desconocidos), las enumeraciones
  de `dist`, `method` y `mode`, el rango de `samples` ([10, 100 000]) y la puerta de versión. **Solo el motor**
  valida los rangos y reglas que relacionan campos: `points` impar en [3, 101] (E-20), `seed` en [0, 2⁵³ − 1] (E-19), ids
  únicos, `min < max`, el valor del modelo dentro de `[min, max]` y del dominio, la correlación definida positiva y el
  truncamiento con masa nula (E-01 a E-22, en `docs/m2/contrato/c1/PROPUESTA.md` §6).

- **Rol del material (v0.9):** el esquema y el motor validan lo mismo: el único valor `"rigid_wall"` (con `null` como ausente) y la
  puerta de versión. No hay regla que valide solo el motor. Los fragmentos de [Rol explícito del muro](#rol-explícito-del-muro-materialsirole-v09)
  lo comprueban.

- **Materiales, moduladora, juntas y residual (v0.8):** el esquema valida los rangos de `phi_r`, `jrc`, `jcs`,
  `strength_curve`, `anisotropy`, `joints` y `residual`, los campos requeridos y prohibidos de cada `model` y la puerta de
  versión. **Solo el motor** valida las reglas que comparan dos valores de un mismo bloque: que σ′n de la curva y α de la
  moduladora sean estrictamente crecientes, `a ≤ b` en cada familia, y c_r ≤ c y φ_r ≤ φ. La obligación de `residual` con
  `analysis.strength_state` en `"residual"` también la rechaza el esquema. Los fragmentos siguientes lo comprueban: `esquema=` es lo que mide el esquema
  y `esperado=` lo que imprime el motor.

<!-- ogs-fragmento base=curva-talud ruta=materials.0.strength_curve esperado=error:debe~tener~σ′n~estrictamente~creciente esquema=acepta -->
```json
[[0, 0], [1, 1.4], [1, 2.0], [10, 8.8]]
```

<!-- ogs-fragmento base=mod-talud ruta=materials.0.anisotropy esperado=error:α~estrictamente~creciente esquema=acepta -->
```json
[[-90, 1.0], [30, 1.0], [20, 1.0], [90, 1.0]]
```

<!-- ogs-fragmento base=rajo-juntas ruta=materials.0.joints.0.a esperado=error:a~y~b~de~la~junta~1~del~material~'macizo'~deben~ser~finitos,~con~0~≤~a~≤~b~≤~90 esquema=acepta -->
```json
25.0
```

<!-- ogs-fragmento base=residual-pico ruta=materials.0.residual esperado=error:la~cohesión~residual~del~material~'soil'~debe~ser~finita,~≥~0~y~no~mayor~que~la~de~pico esquema=acepta -->
```json
{ "cohesion": 12.0, "friction_angle": 30.0 }
```

<!-- ogs-fragmento base=rajo-juntas ruta=analysis.strength_state esperado=error:materials[0].joints[1].strength.residual~es~obligatorio esquema=rechaza -->
```json
"residual"
```

<!-- ogs-fragmento base=bb-talud ruta=materials.0.jrc esperado=error:debe~estar~en~[0,~20] esquema=rechaza -->
```json
25.0
```

## Cómo se validan los ejemplos

Cada bloque `json` de esta página precedido por un comentario `ogs-ejemplo` u `ogs-fragmento` se prueba con
[`docs/tools/validar_ejemplos.py`](tools/validar_ejemplos.py): los ejemplos completos contra
`schema/ogs-0.10.schema.json` y con `ogs analyze` (estado de cada método y, donde se cita, el FS a 4 decimales, los
`status` de `reinforcement_forces`, los avisos, el objeto `tension_crack` del informe, los campos `soil_force`, `governs` y `arm` del cruce de un pilote de Ito-Matsui, y, en la v0.6, `strength.passes`, la `law` y los `vertical_stress` y `ocr` de `strength.slices`, el objeto `search.non_circular` y que la superficie crítica sea una polilínea de a lo sumo `max_vertices` vértices; en la v0.7, el ejemplo de la búsqueda global; en la v0.8, `ley=` y `pasadas=`); los fragmentos, sustituidos en su ejemplo base, con el resultado
esperado del motor y del esquema. Un fragmento sin `ruta=` lleva en su bloque un objeto `{ "ruta": valor, … }` y sustituye
todas las rutas a la vez (los rechazos del desembalse que necesitan dos campos presentes, en
[v0.10: desembalse rápido](#v010-desembalse-rápido-analysisrapid_drawdown)).

```sh
cargo build --release -p ogs-cli
env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema \
  python docs/tools/validar_ejemplos.py --schema schema/ogs-0.10.schema.json
```
