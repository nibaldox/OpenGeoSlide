# Limitaciones

OpenGeoSlide es software en desarrollo y no es una herramienta certificada. Esta página reúne lo que **no** hace la
versión actual (con la Fase 3a: formato v0.3, material no drenado, superficies polilínea, Morgenstern-Price y Janbu;
con el bloque de refuerzos: formato v0.4; con el de grieta de tracción, agua embalsada y pilotes de Ito-Matsui: formato
v0.5, publicado con la 0.4.0, con el bloque F3B de Hoek-Brown, SHANSEP y búsqueda no circular: formato v0.6, publicado con la
0.5.0, y con la búsqueda global no circular del bloque CM: formato v0.7, publicado con la 0.6.0, y con el bloque M1: formato v0.8, publicado con la 0.7.0, según el contrato `briefs/07_CONTRATOS_M1.md` y sus enmiendas E18a a E18t, y con el bloque M2: análisis probabilístico, formato v0.9, todavía sin publicar, según `briefs/09_CONTRATOS_M2.md` y sus enmiendas E19a y E19b), los avisos que muestra la aplicación y las limitaciones numéricas conocidas del motor, con lo que cambió y lo que
quedó retenido tras la revisión R10 (enmiendas E13l), más lo que corrigió la revisión R11 del bloque de refuerzos
(enmiendas E14o) y lo que documenta la revisión R12 del bloque v0.5 (enmiendas E15l), más lo que corrigió la revisión R15 del bloque F3B
(enmiendas E16v a E16z), más lo que cierra el bloque CM (contrato `briefs/06_CONTRATOS_CM.md`, enmiendas E17a a E17f, con la
revisión adversarial RCM; [`docs/cm/CIERRE_CM.md`](cm/CIERRE_CM.md)). El resumen está en el
[README](../README.md#limitaciones-conocidas), y la aplicación lo enlaza desde su Ayuda.

## Alcance: lo que la versión actual no hace

- **Solo equilibrio límite en 2D**, con **Bishop simplificado**, **Spencer**, **Morgenstern-Price** y **Janbu**
  (simplificado y corregido). No calcula deformaciones, ni análisis en tres dimensiones, ni flujo de agua: el agua entra
  como línea piezométrica o como coeficiente `ru`.
- **La búsqueda automática es circular (entrada y salida), con un refinamiento no circular opcional** (formato v0.6,
  `analysis.search.non_circular`): una variación alterna desde 3 círculos que entrega una polilínea de hasta 33 vértices.
  Es un mínimo local, **sin Bishop**, que puede quedar bajo el publicado en materiales con capa débil y tracción (V002) y
  que cuesta de 2,3 a 3,1 veces la búsqueda circular. Las superficies no circulares también se pueden **fijar a mano**
  como polilínea. Los detalles están [más abajo](#búsqueda-no-circular-v06).
- **Búsqueda global no circular, con límites** (formato v0.7, `analysis.search.non_circular.global`, publicado con la 0.6.0):
  genera superficies no circulares propias y las refina. **No es exhaustiva** (500 candidatos por defecto, y el resultado
  cambia con la semilla) y **no se ofrece con Bishop**. El bloque sobre capas débiles necesita contactos entre regiones, y si
  no los hay recurre al recocido. **La guarda de tracción puede dejar sin tomar un FS menor** (y lo avisa con
  `non_circular_global_tension_rejected`). Tres de los 24 taludes homogéneos del barrido no tienen círculo semilla elegible
  y quedan sin etapa global. El costo llega a unas 4 veces el circular (mediana 1,56; máximo 3,81 medido). Los detalles están
  [más abajo](#búsqueda-global-no-circular-formato-v07-qué-hace-y-qué-no).
- **Seis modelos de resistencia:** Mohr-Coulomb (peso unitario, cohesión y ángulo de fricción, con `unit_weight_sat`
  y `ru` opcionales), **no drenado** (φ = 0, Su constante o lineal con la cota), **Hoek-Brown** (roca fracturada; v0.6) y
  **SHANSEP** (resistencia no drenada normalizada por σ′v; v0.6), **Barton-Bandis** y la **curva τ–σ′n** (v0.8, con sus límites en la [sección nueva](#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no)). Hoek-Brown y SHANSEP, con sus límites
  ([Hoek-Brown](#hoek-brown-envolvente-completa-costo-y-no-convergencia-v06), [SHANSEP](#shansep-v06)): Hoek-Brown usa
  la envolvente completa en bajo confinamiento, distinta de la de cSlope (hasta −2,9 % en círculo fijo, siempre del lado
  seguro), y SHANSEP no tiene `aboveWater` (V105a está retenido), tiene φ = 0 y no incluye el sismo en σ′v. Ni
  Hoek-Brown ni SHANSEP se combinan con la grieta de profundidad automática ni con los pilotes de Ito-Matsui
  ([combinaciones](#combinaciones-no-admitidas-v06)).
- **Resistencia de macizos rocosos, con límites** (formato v0.8, publicado con la 0.7.0): una moduladora de anisotropía, hasta cuatro familias de juntas por material y resistencia residual. Tres límites para quien firma un informe: la residual es parcial (solo cambian los materiales y las juntas Mohr-Coulomb, y Barton-Bandis); con juntas de escalón (a = b) el FS depende del número de dovelas; y Spencer puede no converger junto al pie cuando σ′n es casi nulo. Lo pospuesto y la verificación están en la [sección nueva](#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no).
- **Refuerzos con límites** (formato v0.4: anclajes, clavos, geosintéticos, pilotes y tablestacas). OpenGeoSlide calcula
  la estabilidad **global** con la fuerza del refuerzo incluida en el equilibrio límite. **No** sirve para diseñar
  muros de tierra mecánicamente estabilizada (TEM) ni otras estructuras de contención, y **no** calcula el empuje sobre
  una tablestaca o un pilote, el empotramiento, el momento flector ni la deflexión
  ([el límite estructural](#pilotes-y-tablestacas-el-límite-estructural-f48)). Lo que se pospone está
  [más abajo](#refuerzos-formato-v04-qué-hace-y-qué-no).
- **Pilotes de Ito-Matsui con límites** (formato v0.5): la fuerza que el suelo entre pilotes ejerce sobre
  una fila de pilotes **rígidos y verticales**, en deformación plana, con S/D de 2 a 8 como rango de validez de la
  fórmula. Es una estimación de la presión del suelo, no el diseño del pilote. Los detalles están
  [más abajo](#pilotes-de-ito-matsui-e15i-qué-hace-y-qué-no).
- **Grieta de tracción con límites** (formato v0.5): solo vertical, una por superficie, sin zona ni
  ángulo, sin tope de profundidad y con la regla de que descarta los candidatos que no la alcanzan. El **agua embalsada**
  (agua sobre el terreno) se incluye ahora en todas las versiones, con límites: sin sismo sobre el agua, con una regla de
  `ru` que no se puede comparar con el oráculo y sin desembalse rápido hasta la 0.10 (ver su sección). Los detalles están
  [más abajo](#grieta-de-tracción-y-agua-embalsada-formato-v05-qué-hace-y-qué-no).
- **Sismo solo pseudoestático** (`kh` y `kv`, aplicados al peso del suelo, nunca a las cargas) y **cargas solo `udl` y
  `line`**. No hay análisis dinámico ni de desplazamientos.
- **Análisis probabilístico, con límites** (formato v0.9, sin publicar): variables aleatorias sobre parámetros de los materiales, la napa y `kh`; confiabilidad por Monte Carlo, LHS o Taylor, y sensibilidad determinista. La PoF primaria es por conteo sobre una superficie fija (la crítica del análisis determinista; el modo `search_per_sample` repite la búsqueda en cada muestra, con tope de 200 en la web), y el truncamiento con correlación difiere de cSlope. Taylor es el método de Duncan evaluado en los valores del modelo (avisa cuando la distribución muestreada tiene otra media o desviación), y el `rho` declarado es el de los puntajes normales, no el de los valores físicos. Los detalles están [más abajo](#análisis-probabilístico-formato-v09-qué-hace-y-qué-no).
- **No está en PyPI ni en crates.io**: se instala desde la web, desde el código fuente o desde los assets del
  [GitHub Release](https://github.com/nibaldox/OpenGeoSlide/releases).

## Fase 3a: límites de las capacidades nuevas

### Bishop solo en círculos

`bishop` con una superficie polilínea es `InvalidModel: el método 'bishop' solo admite superficies circulares; use
spencer, morgenstern_price o janbu`. El FS de Bishop en una superficie no circular depende del eje de momentos, que no
tiene significado físico; cSlope lo calcula con el aviso `bishop-non-circular`, pero OpenGeoSlide no entrega un FS que
dependa de un parámetro arbitrario. En la web, la casilla de Bishop queda deshabilitada con una polilínea y explica por
qué. Con `analysis.search` (círculos), Bishop sigue disponible; con `analysis.search.non_circular` (v0.6), no: la superficie crítica es una polilínea.

### Ajuste de la polilínea al terreno: primer cruce

Cada extremo de la polilínea se prolonga hasta su **primer cruce** con el terreno (o se recorta en él), a diferencia de
cSlope, que rechaza la polilínea cuando la recta vuelve bajo el terreno en la pared. Consecuencias:

- Una polilínea que sale por una cara y vuelve a entrar es `polyline_outside_ground`.
- **Cara vertical del terreno:** la prolongación termina en la cara, a la ordenada de la recta. Una polilínea que
  atraviesa la cara y sigue sobre el terreno más bajo **no se corta en la cara**: es `polyline_outside_ground`. cSlope
  descarta el resto de la polilínea y analiza el primer bloque; OpenGeoSlide no.
- Un vértice interior sobre el terreno, o un tramo sobre un valle, también es `polyline_outside_ground`.
- Si la prolongación sale del rango x del modelo sin cortar el terreno: `polyline_no_ground_crossing`.
- No se exige concavidad en la superficie.

Los ejemplos están en [`formato-ogs-json.md`](formato-ogs-json.md#polilínea-fija).

**Tramos extremos diminutos (RM1C3B-01).** Si el ajuste deja un tramo extremo más angosto que 1·10⁻⁹ del ancho del modelo (en la práctica, un tramo casi vertical escrito con un Δx diminuto), el filtro final de nodos descarta su vértice y la primera dovela queda como una cuerda que salta ese vértice. Ya pasaba igual en la 0.6.0, sin juntas y con el mismo FS; se corrige en la versión siguiente. En caras casi verticales, use Δx ≥ 1 mm.

### ξ en la x del modelo y el espejo solo con f simétrica

En Morgenstern-Price, `ξ = (x − x₀)/(x₁ − x₀)` crece con la x del modelo, sea cual sea el sentido de deslizamiento
(igual que en cSlope). `x₀` y `x₁` se miden sobre el **bloque de suelo**: las dovelas aéreas de los extremos conservan
ξ = 0 o ξ = 1. Por eso:

- Reflejar el modelo (x → −x) y el sentido de deslizamiento da el **mismo FS solo con funciones simétricas**:
  `constant`, `half_sine`, `clipped_sine`, `trapezoidal` y un `data_points` simétrico.
- Con una función **asimétrica** el FS cambia al reflejar el modelo. Es lo esperado, no un error.

### Guarda m_α en tramos empinados de una polilínea

Una polilínea con un tramo muy empinado puede dar `m_α < min_m_alpha` (0,2 por omisión) en la base de una dovela y se
rechaza como `invalid` con el código `m_alpha`. cSlope no aplica esta guarda: puede entregar un FS donde OpenGeoSlide
declara la superficie inválida. **Se mantiene la guarda** (E4b), que descarta las bases con `m_α` casi nulo. Si
necesita analizar esa superficie, suavice el tramo (más vértices, o una inclinación menor) y compare con Janbu.
Ejemplo reproducible: un tramo que baja 4 m en 0,5 m ([`formato-ogs-json.md`](formato-ogs-json.md#polilínea-fija)).

### Aviso `interslice_shear_exceeds_strength`

**Qué es.** En polilíneas con forma de V (un tramo largo y empinado, de 44° a 66°, paralelo al talud, que deja una losa
delgada en el flanco activo, y un tramo corto que sube hacia el pie), Spencer y Morgenstern-Price pueden **converger**
con FS de 49 a 130 mientras Janbu da entre 4 y 5, y cSlope no converge
([`docs/fase3/d1/DIAGNOSTICO.md`](fase3/d1/DIAGNOSTICO.md)). No es un error de código: son soluciones de equilibrio
válidas (cierre de 1e-11, una sola raíz admisible, sin tracción entre dovelas ni N′ negativos), pero **estáticamente
inadmisibles**: la masa se sostiene por el cortante entre dovelas `X = λ·f·E` y no por la resistencia de la base (en los
tres casos de D-1, el cortante basal movilizado es del orden de 1 % de ΣW). Un FS así es **no conservador**.

**Criterio.** El de Chen y Morgenstern (1983), en la forma (d) de Zhu, Lee y Jiang (2003): el cortante entre dovelas no
debe exceder la resistencia movilizable en las caras verticales.

```
r_v = máx sobre las caras de |X|·F / (c_v·h + máx(E′, 0)·tan φ_v)
```

- `X = λ·f·E` y `E′ = −E − P_w` (compresión positiva); `h` es la altura de la cara, de la base al terreno; `c_v` es el
  promedio en altura de c (Su en no drenado) y `tan φ_v` el promedio en altura de tan φ, de los materiales que cruza la
  cara.
- Solo cuentan las caras con `|E| ≥ 2 %` del máximo de `|E|` y `E′ > 0`. Se **excluyen las caras sin resistencia**
  (`c_v·h + E′·tan φ_v = 0`, como un material de Su = 0).

**Clasificación.** Con `r_v > 3`, el motor emite el aviso `interslice_shear_exceeds_strength` (severidad *aviso*, no
informativo) en Spencer y en M-P. En Janbu no aplica (X = 0).

- El umbral 3 es una **clasificación de avisos calibrada** (como la de E8c), no una tolerancia: queda entre el máximo
  de los casos de referencia (1,63, D13) y el mínimo de las soluciones absurdas (3,88). Los tres casos de D-1 dan
  `r_v` = 122, 34 y 53.
- **No se rechaza la solución**: la bibliografía respalda la comprobación, no un umbral de rechazo. Tampoco hay una nota
  con `r_v > 1`, porque la tendrían 18 de 119 resultados publicados que sí reproducen su valor.
- **Efecto medido:** ningún caso de verificación ni modelo de la batería recibe el aviso.
- **Qué hacer.** El texto de la aplicación: «Las fuerzas de corte entre dovelas superan la resistencia de las caras
  verticales (Chen y Morgenstern, 1983): este FS puede no ser físico. Compárelo con Janbu o revise la forma de la
  superficie.» Un FS de Spencer o M-P varias veces mayor que el de Janbu sobre la misma polilínea es una señal de
  alarma aunque el aviso no salga.
- **Alcance del fenómeno.** En el barrido de D-1 (polilíneas aleatorias admisibles sobre un talud 1:1 de 10 m), de las
  polilíneas en que Spencer y Janbu convergen, el FS de Spencer supera 3·F₀ de Janbu en 198 de 1735 (11 %) con un
  estrato no drenado y en 281 de 1761 (16 %) con suelo homogéneo (`DIAGNOSTICO.md`, §3). Es un riesgo de las
  polilíneas, no de los círculos.

### Límite del aviso `interslice_shear_exceeds_strength` (R10A-06)

**Que el aviso no salga no garantiza que la solución sea física.** La revisión R10 construyó un caso bicapa en que
Spencer da un FS casi triple que Janbu, con `r_v ≤ 3` y sin ningún aviso:

- Capa superior resistente (`c = 20 kPa`, `φ = 45°`) sobre un estrato débil (`c = 2 kPa`, `φ = 10°`) y la polilínea
  `[[5, 20], [12, 10], [17, 9.9], [22, 10], [30, 30]]`: Spencer **12,665** (λ = 0,227) frente a **4,356** de Janbu
  simplificado (2,91 veces) y 4,598 de Janbu corregido. cSlope coincide con Janbu (4,356) y **no converge** en Spencer.
- Con `c = 40 kPa` arriba, `c = 1 kPa` abajo y el vértice a `y = 9,8`: Spencer 12,100 frente a 4,788 (2,53 veces).

La capacidad vertical `c_v·h + E′·tan φ_v` de la cara usa el promedio en altura de la capa fuerte, y eso mantiene
`r_v ≤ 3`. El umbral 3 queda como está: es una clasificación calibrada entre los casos de referencia y las soluciones
absurdas de D-1, no una garantía. Además:

- **Solo cuentan las caras con `E′ > 0`** (aclaración de E13k, E13l): la fórmula usa `E′` y no `máx(E′, 0)`. Una cara
  en tracción o con presión de agua mayor que el empuje no entra en el criterio, aunque tenga cohesión; esa condición se
  trata con los avisos de tracción (`negative_effective_normal`, `negative_effective_normal_major`) y no con este.
- La resistencia de una cara vertical sobre un **contacto vertical** entre dos materiales se toma del lado más débil
  (E13l-6); en cualquier otro punto de la cara, del promedio en altura de los materiales que cruza.

**Qué hacer.** Compare siempre Spencer y Morgenstern-Price con Janbu sobre la misma polilínea: un cociente mayor que 2
es una señal de alarma aunque no haya aviso, y el FS de Janbu es entonces la referencia conservadora. Esta es una
limitación del criterio, no un error que se vaya a corregir con otro umbral.

### Janbu: raíz de F₀ y corrección empírica

- F₀ de Janbu es la **menor raíz admisible**, con la nota `multiple_admissible_roots` si hay más de una (E13j-4), igual
  que Spencer (E12e). Dos raíces dentro de un mismo paso de la malla de búsqueda de la raíz no se distinguen.
- Janbu **simplificado** no usa la ecuación de momento. El **corregido** multiplica por un factor empírico
  `f₀ = máx(1, 1 + b₁·(d/L − 1,4·(d/L)²))`, informado como `correction_factor`; `L` y `d` se miden sobre el **bloque de
  suelo** (sin las dovelas aéreas de los extremos), como en cSlope. **La corrección nunca reduce F₀** (E13l-1).
- **Límite del gráfico (E13l-1).** La parábola ajusta el gráfico de Janbu et al. (1973), cuyo eje `d/L` llega a 0,4
  (Abramson et al., 2002). Con `d/L > 0,4`, `f₀` es una **extrapolación** y el motor agrega la nota
  `janbu_correction_extrapolated`. Sin el piso de 1, `f₀` baja de 1 desde `d/L = 0,714` y se vuelve negativo desde
  `d/L ≈ 1,4`: la revisión R10 obtuvo con una polilínea profunda un FS de −23,43 marcado `converged` (R10A-01) y de
  −0,752 (R10B-01). Para esas superficies, F₀ de Janbu simplificado es la cota que no depende de la corrección.
- **Ningún método devuelve `converged` con un FS menor o igual que cero o no finito** (E13l-1): el resultado pasa a
  `not_converged`, sin FS, con el motivo `non_positive_fos`.

### Material no drenado

- La resistencia Su se evalúa en el **punto medio de la base** de cada dovela, con `tan φ = 0`.
- `strength_datum` es una **cota**, no una profundidad. Un gradiente negativo (Su decrece hacia abajo) es válido.
- `ru` no cambia la resistencia de un material no drenado, porque φ = 0.
- Un material con Su = 0 no aporta resistencia: sus caras quedan excluidas del criterio `r_v`.
- Un Su que depende de la tensión efectiva es el modelo `shansep` de la v0.6 ([más abajo](#shansep-v06)); el modelo `undrained` no.

## Revisión R10: lo que cambió (E13l) y lo que sigue abierto

La revisión adversarial R10 (Antigravity, dos lentes: [`R10_agy_A.md`](reviews/R10_agy_A.md) y
[`R10_agy_B.md`](reviews/R10_agy_B.md)) encontró hallazgos que el contrato resuelve en las enmiendas E13l
(`briefs/02_CONTRATOS_FASE3.md`, F3.10c). Lo que el usuario nota:

| Enmienda | Qué cambia | Hallazgo |
|---|---|---|
| E13l-1 | `f₀` de Janbu nunca baja de 1, con la nota `janbu_correction_extrapolated` más allá de `d/L = 0,4`; ningún método da `converged` con FS ≤ 0 (`not_converged`, `non_positive_fos`) | R10A-01, R10B-01 |
| E13l-2 | En polilíneas, la comprobación `no_driving` (E3) evalúa `Σ(W*·sen α + H·cos α)` en el sentido del deslizamiento, la misma `t` del equilibrio de fuerzas. Antes, una polilínea sobre terreno horizontal con `kh` o con una carga horizontal era `invalid` (`no_driving`) aunque cSlope converge. Los círculos no cambian | R10A-02 |
| E13l-3 | La escala de los residuos de fuerza y de momento, y la clasificación E7d de la N′ negativa, usan una **escala motriz** que no se infla con cargas verticales inertes: `máx(D, mín(máx(ΣW, ΣW*), 3·D))`, con `D = máx(ΣW, Σ|t_i|, Σ|H_i|)`. Una sobrecarga vertical enorme sobre un tramo horizontal no drenado ya no oculta un desequilibrio (1,68263 con cualquier carga, antes 1,546 `converged` con 1e9 kPa); V068 con carga en el pie conserva `negative_effective_normal_major`; un suelo sin peso con carga horizontal pura converge como cSlope. Ninguno de los modelos del repositorio cambia (3350 corridas) | R10A-03, R10A-07 |
| E13l-4 | En M-P con `data_points`, si el barrido de λ de siempre no converge, se repite con f normalizada por `f_máx` y con paso `0,05 / máx(f̄, f_máx/2)`; λ se informa en la escala del usuario. Las cinco funciones con nombre no cambian. Un `data_points` de pico angosto (D10 con el pico en `[0,8; 0,9; 1,0]`) converge como cSlope (1,047929 frente a 1,047543) | R10A-08 |
| E13l-5 | Si el punto medio de la base está a menos de `tol` de un **contacto entre dos materiales**, se toma el **más débil**, por `c + máx(0, σ′)·tan φ` (o Su) con `σ′ = σv·cos²α − u`; E16aa incluye embalse y cargas en σv. Antes se tomaba siempre el de arriba: una polilínea sobre el techo de un estrato débil daba 3,630 frente a 3,018 de cSlope (+20,3 %, no conservador) | R10A-04 |
| E13l-6 | La prolongación y el recorte de los extremos de la polilínea usan la **distancia 2D** (un tramo casi vertical ya no se corta ni se deja bajo el terreno); los **vértices de la polilínea** tienen prioridad sobre las fronteras de las cargas y sobre la fusión por `tol`, así que la base de cada dovela sigue siendo recta; la cara vertical sobre un contacto vertical toma la resistencia del lado más débil | R10A-05, R10A-09 |
| E13l-7 | Con la masa truncada (`truncated_driving_mass` o `truncated_mass`), `report.surface` de una polilínea se recorta al **rango analizado**, como el trazo de los círculos; la web dibuja y exporta ese rango | R10B-05 |
| E13l-8 | El esquema `ogs-0.3.schema.json` exige `analysis.methods` en una polilínea fija (el valor por defecto `["bishop"]` la rechaza); `validateLocal` aplica ese valor por defecto | R10A-10, R10B-04 |

Los modelos D18 a D23 de la batería diferencial cubren lo que R10 señaló sin cobertura: Su con gradiente negativo y
piso (D18), M-P con `clipped_sine` y `trapezoidal` (D19 y D20), una polilínea sobre un contacto (D21, E13l-5) y una
polilínea en terreno horizontal con `kh` o con carga horizontal (D22 y D23, E13l-2). Véase
[`verificacion.md`](verificacion.md#batería-diferencial-frente-a-cslope).

### Lo que sigue abierto

- **Picos muy angostos de `data_points` (R10A-08).** Con un pico de ancho 0,04 (D10, `[0,88; 0,9; 0,92]`) la raíz de
  momentos existe pero queda `not_converged` (`no_lambda_root`): la guarda `m_α` (E11b) la declara no admisible y no se
  relaja (cSlope da 1,047735). Una f de 1e-310 da `invalid` (`non_finite`), porque λ no cabe en un número de doble
  precisión. Use funciones más anchas o de escala normal.
- **Criterio de cortante entre dovelas:** `r_v ≤ 3` no garantiza una solución física
  ([arriba](#límite-del-aviso-interslice_shear_exceeds_strength-r10a-06)).
- **Raíz de Janbu en `F₀ = 0` (R10A-11, 3):** la búsqueda de la raíz de E13j-4 (`force_root_at_zero`) explora el
  intervalo `[máx(lo, near/100), mín(3·near, 1e3)]` y esas evaluaciones **no cuentan** en el presupuesto
  `max_iterations`, que se comprueba antes de llamarla. Es un límite acotado, no un lazo abierto; se documenta y no se
  cambia.

## Checks retenidos y casos especiales

Los casos publicados de cSlope que el motor no reproduce **no se promueven** a `verification/cases/`; se listan con su
diagnóstico en [`verification/pending/`](../verification/pending/INDEX.md). No se relaja ninguna tolerancia ni se toca
ningún dato.

### V027, V028 y V068: retenidos por `negative_effective_normal_major`

El FS reproduce el valor publicado, pero el motor emite el aviso no informativo `negative_effective_normal_major` y la
aceptación rechaza todo aviso que no sea informativo (E5). El aviso sale por la fracción `f = Σ|N′<0| / ΣW` (peso del
bloque), con umbral 0,05:

| Caso | FS publicado | FS de ogs | Dovelas con N′ < 0 | f | Fuente |
|---|---:|---:|---|---:|---|
| V027 y V028 | 1,126 (tol 2,04 %) | 1,1234 (−0,23 %) | 4 | 0,094 | [`pending/lote0`](../verification/pending/lote0/INDEX.md) |
| V068 | 1,14 (tol 2,44 %) | 1,1633 (+2,04 %) | 3 de 55 | 0,204 | [`pending/F3`](../verification/pending/F3/INDEX.md) |

Son las bases del pie de un círculo de φ = 0 con cohesión alta (V027 y V028) y la escarpa vertical del extremo superior
(V068), que cSlope también declara sensible al corte. La decisión del coordinador fue **dejarlos retenidos**. Con el
aviso tratado como informativo, los tres entrarían dentro de la tolerancia.

### V085 ×4, V009a y V009b: los 6 retenidos de F3G (E15j-6)

El lote F3G (grieta de tracción y agua embalsada) promovió 31 casos y 80 checks. Quedan **6 checks retenidos** en
[`pending/F3G`](../verification/pending/F3G/INDEX.md) (`HOLD.json`), cada uno con su causa medida y sin relajar ninguna
tolerancia (la de los checks es relativa, `|Δ|/publicado`, E15j-5):

- **V085 ×4** (Bishop, Spencer, Janbu simplificado y Janbu corregido): la búsqueda de ogs encuentra un círculo más
  crítico, el mismo en los cuatro métodos (Bishop 1,2947 frente a 1,762 publicado). cSlope evalúa ese círculo en 1,29465
  (0,002 %): con superficie fija los dos motores coinciden y la grieta no interviene. La búsqueda de cSlope es
  estocástica y da 1,7591 con 8000 iteraciones y 1,716 con 40 000; el valor publicado corresponde a una búsqueda que no
  llega a ese mínimo.
- **V009a y V009b** (Spencer): el FS está dentro de la tolerancia (+0,09 % y −1,47 %), pero el motor emite
  `interslice_shear_exceeds_strength` (E13k) con `r_v` de 3,12 y 5,57, sobre el umbral calibrado de 3, y la aceptación
  rechaza todo aviso que no es informativo (E5), igual que V035b y V083.

### V035b y V083: retenidos por `negative_effective_normal_major`, tracción real del modelo (E14n-1)

El FS de ogs reproduce el publicado (V035b, Bishop: 1,3210 frente a 1,324 y 1,32; V083, Janbu corregido: 0,8845 frente a
0,89), pero el motor emite `negative_effective_normal_major` y la aceptación lo rechaza (E5). Es una **tracción real del
modelo, presente también sin refuerzos**; no es un artefacto de la fuerza puntual de un cruce:

| Caso | Dovelas con N′ < 0 | FS sin refuerzos | Fuente |
|---|---|---:|---|
| V035b (Bishop, 2 checks) | 4 dovelas normales, k = 59 a 62, x 12,03 a 12,56, ancho 0,133 m; N′ de −2,14 a −30,57 kN | 0,929 | [`pending/F3R`](../verification/pending/F3R/INDEX.md) |
| V083 (Janbu corregido, 1 check) | 12 dovelas normales, k = 45 a 56, x 4,77 a 6,28, ancho 0,126 m; N′ de −0,16 a −4,61 kN | 0,834 | ídem |

La **E14n-1** (§F4.17, adoptada) suma, solo para clasificar la N′ negativa, las dovelas finas de un cruce con las dos
vecinas. Equilibrio, FS y dovelas del informe no cambian. Elimina el aviso en V014 con Janbu corregido, donde venía de 8
dovelas finas de 7,6e-5 m (ese caso volvió a `verification/cases`), y en V010 con M-P y V014 con Spencer quita la nota
`negative_effective_normal`. No toca V035b ni V083: en V035b la dovela fina del cruce no tiene N′ < 0 (el ancla es
horizontal y en Bishop `passive_h` solo entra en el momento) y en V083 las dovelas finas de los dos cruces tampoco; los
negativos son los de arriba, idénticos con y sin la regla. Una tracción real sobre dovelas de ancho normal sigue dando el
aviso mayor (test `crates/ogs-core/tests/f3r2_e14n1.rs`). Los dos casos quedan retenidos junto con V027, V028 y V068, sin
relajar ninguna tolerancia; los checks están en `verification/pending/F3R/HOLD.json`.

### V032a: un mínimo real, más conservador, que sale de los rangos efectivos

La búsqueda de OpenGeoSlide encuentra en V032a un mínimo **real** con FS 1,1706 (Bishop y Spencer iguales), por debajo
del publicado (1,23, 1,209 y 1,21 en las tres referencias) y del que cSlope entrega en su búsqueda (1,2240).

- **Qué es.** Una masa casi plana, de talud infinito en el relleno sin cohesión (c = 0, φ = 30°, α de 20,8° a 31,0°):
  un círculo de gran radio (`xc −40,524`, `yc 223,497`, `r 221,416`), no el círculo profundo publicado.
- **cSlope lo confirma sobre el mismo círculo:** 1,17055 frente a 1,17056 de ogs (Δ = 5e-6), con la misma masa. El
  círculo que encuentra cSlope (`xc 54,267`, `yc 43,856`, `r 43,855`) da 1,2245 en ogs sobre ese círculo fijo (+0,04 %).
  La diferencia está en qué superficie halla cada búsqueda, no en el cálculo.
- **Sale de los rangos efectivos.** La cuerda del círculo cruza el terreno justo en el borde del rango de salida
  [0, 34] y entra en el borde del de entrada; entre 34 y 37,78 el arco asoma 0,36 m sobre el terreno y el lente del pie
  se descarta (`truncated_mass`). La masa analizada termina en x = 37,78, 3,78 fuera del rango de salida
  (`effective_ends_outside_range`). Con salida [0, 33] el motor da 1,1718; con [0, 30], 1,1748; con [0, 20], 1,1791.
- **Por qué no se corrige.** Filtrar por extremos efectivos (en lugar de la regla de la cuerda de E10a y E11) sube el
  mínimo hacia el publicado, pero dejó una búsqueda +22 % sobre cSlope en un caso de dos bancos. Se mantiene la regla de
  la cuerda. El caso queda retenido ([`pending/lote0`](../verification/pending/lote0/INDEX.md)).

Si el aviso `effective_ends_outside_range` aparece en su modelo, revise si la superficie crítica corresponde al
mecanismo que usted busca y acote los rangos o fije `search.min_width`.

## Lo que sigue fuera tras el bloque CM

Con el formato v0.6 ya existen la búsqueda no circular, Hoek-Brown y SHANSEP, cada uno con los límites de
[más abajo](#hoek-brown-shansep-y-búsqueda-no-circular-formato-v06-qué-hace-y-qué-no). Con el v0.7 existe la búsqueda
global no circular, con un pulido final
([sus límites](#búsqueda-global-no-circular-formato-v07-qué-hace-y-qué-no)). Hoy **no** existe:

- **Los campos de cSlope fuera del formato v0.6:** en Hoek-Brown, `mb`, `s` y `a` directos; en SHANSEP, `su_min`, `yield_stress`,
  `su_by_stress`, `anisotropy`, `yield_from_earlier_stage`, `above_water` y `b_bar`.
- **V105a** (SHANSEP con `aboveWater`), **V002** (búsqueda no circular con la rama de tracción de E12e) y **V009c** (el
  aviso `interslice_shear_exceeds_strength`, como V009a y V009b): retenidos en `verification/pending/F3B/HOLD.json`, con
  su causa. Con los de las demás carpetas de `verification/pending/`, son 18 checks, y el lote M1 agrega **1** (COMPOUND-I): según `verification/pending/INDEX.md`, hay **19 checks** retenidos en total. El lote CM promovió sus 9 checks y no retiene ninguno (`verification/pending/CM/HOLD.json` está
  vacío; véase `verification/pending/INDEX.md`).
- **El ejemplo 2 de Hammah et al. (2005)**, que no se reprodujo (X23 §3.2). El ejemplo 1 (HAM1) sí, con su geometría reconstruida.
- **Un pulido sin generador.** El pulido de la v0.7 solo corre si gana la etapa global. El refinamiento de la v0.6 sigue sin
  pulido final (cSlope lo usa y cuesta 3,6 veces más, X29 §5).
- **El *path search* y el PSO** (enjambre de partículas) como generadores de la búsqueda global: el contrato de la v0.7 los
  dejó fuera (el *path search* no mejoró ningún caso válido y es el más caro, X37).

Lo que queda fuera tras el bloque M1 (formato v0.8) está en [Resistencia de roca y discontinuidades](#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no).

Lo que queda fuera del análisis probabilístico (formato v0.9) está en [Análisis probabilístico](#análisis-probabilístico-formato-v09-qué-hace-y-qué-no), con la lista de lo pospuesto por F9.0.

## Refuerzos (formato v0.4): qué hace y qué no

El bloque de refuerzos incorpora al formato `anchor`, `nail`, `geosynthetic`, `pile` y `sheet_pile`, activos y
pasivos ([formato](formato-ogs-json.md#refuerzos-v04)). Cada cruce del refuerzo con la superficie de deslizamiento
aporta una **fuerza puntual** al equilibrio; el resto del motor no cambia, y sin refuerzos la salida es idéntica byte a
byte a la de la v0.2.0, con [una excepción](#excepción-a-la-identidad-con-la-v020-círculos-con-la-tangente-vertical-v065).
Lo que sigue son sus límites.

### Excepción a la identidad con la v0.2.0: círculos con la tangente vertical (V065)

La identidad byte a byte de un modelo sin refuerzos con la v0.2.0 (F4.1) tiene **una sola excepción**, una corrección
de un defecto (E14o-11). Un círculo con el centro a la cota de la coronación termina su arco con la tangente vertical
sobre el terreno, en `x = xc ± r`. La v0.2.0 perdía cifras en `(xc + r) − xc` y rechazaba el círculo con
`NoValidSurface: el círculo no corta el terreno`; ahora `check_block_ends_circle` toma la altura `yc` por construcción y
el modelo se analiza. Ejemplo medido: V065 **sin refuerzos** (versión 0.3), con el binario de la v0.2.0 el código de
salida es 2 y con el actual el código es 0 y Spencer da 0,9260. Es una mejora: un modelo que antes se rechazaba por
redondeo ahora da un resultado; ninguno de los modelos sin refuerzos que la v0.2.0 analizaba cambia.

### Los cruces con refuerzos: tangencia, capacidad nula y notas (E14o-1, E14o-11)

- **Un elemento tangente a la superficie no cruza.** En un círculo, un cruce solo cuenta si el elemento **penetra**: la
  semicuerda de su recta dentro del círculo debe ser mayor que `tol`; si entra y sale a menos de `tol` a lo largo del
  arco, se descartan los dos cruces. La normal y el movimiento se calculan en el punto exacto del cruce. Antes, un
  anclaje tangente a un círculo de V047a inyectaba dos fuerzas completas en la misma dovela fina (FS 2,0768 con
  `eps_r = −1e-12` frente a 0,9851 sin refuerzo, R11A-01).
- **Un cruce con capacidad nula o sobre el terreno no agrega nodos.** El FS con `force = 0` o con `no_capacity` es
  **exactamente** el del talud sin refuerzo, y no cambia el número de dovelas.

### Pilotes y tablestacas: el límite estructural (F4.8)

> **OpenGeoSlide calcula la estabilidad global con el pilote o la tablestaca incluidos como una fuerza. No calcula:**
>
> - **el empuje del suelo sobre el elemento** (con `force`, que es un dato; la presión de Ito-Matsui, con
>   `lateral_pressure`, es una estimación aparte: [más abajo](#pilotes-de-ito-matsui-e15i-qué-hace-y-qué-no));
> - **el empotramiento necesario;**
> - **el momento flector;**
> - **la deflexión;**
> - **las comprobaciones internas o externas de un muro** (vuelco, deslizamiento de la base, capacidad de apoyo,
>   resistencia del perfil, del tirante o del bulbo).

- La `force` de un `pile` o de una `sheet_pile` es un **dato** que usted fija: es la fuerza de corte que el elemento
  puede entregar en el cruce con la superficie. El motor no comprueba que el elemento la resista ni que el suelo se la
  transmita.
- Con `force` es una fuerza **constante** en el cruce: no hay perfil de empuje, y el campo `location` no existe en el
  pilote porque con fuerza constante no cambia ningún número (E14m-3). El perfil de empuje de Ito-Matsui existe desde la
  v0.5, con `lateral_pressure` en lugar de `force`, y `location` va dentro de ese objeto.
- El motor emite la nota `structural_checks_not_covered` siempre que el modelo tiene un `pile` o una `sheet_pile`, la
  crucen o no. El informe PDF, la Ayuda y la tabla de fuerzas de la web repiten el texto del límite.
- Para el empuje, el empotramiento, el momento y la deflexión hace falta un cálculo de muro, de vigas sobre resortes o
  por elementos finitos.
- La tablestaca en equilibrio límite es una fila continua de pilotes. Una **tablestaca anclada** es una `sheet_pile`
  más un `anchor`; el FS global incluye las dos fuerzas, pero el diseño del muro anclado es del proyectista.

### Lo que se pospone (F4.1)

No existen hoy, ni en el formato ni en el motor:

- **Ito-Matsui** existe desde la v0.5 (véase [abajo](#pilotes-de-ito-matsui-e15i-qué-hace-y-qué-no)). Sigue sin
  existir otro modelo de presión de suelo sobre el pilote: `lateral_pressure.model` solo admite `"ito_matsui"`;
- el campo de **pretensado**: el pretensado es un `anchor` activo con la carga de bloqueo como capacidad, igual que en
  Slide2;
- la **cizalla y la compresión de los clavos**: un clavo trabaja solo a tracción;
- el **arrancamiento que depende del material**;
- los **clavos lanzados** y los **anclajes helicoidales**;
- la **presión de fluido equivalente** (EFP);
- el **soporte definido por el usuario**.

Además, el **sismo** (`kh` y `kv`) no actúa sobre las fuerzas de los refuerzos, y `interface` no cuenta las sobrecargas
ni las cargas lineales en el esfuerzo vertical `σ′v` del arrancamiento.

### El arrancamiento `interface`: agua y contactos (E14o-4, E14o-5)

- **`ru` o piezométrica, nunca las dos.** En `interface`, `σ′v` sigue la precedencia del rebanado: un material con `ru`
  usa `u = ru·σ_suelo` y **no** recibe el agua libre de la línea piezométrica; un material sin `ru` usa la piezométrica,
  y el agua libre sobre el terreno cuenta. Antes, un material con `ru` sumaba el agua libre sin restar la presión de
  poros: en V047a (`ru = 0,3`, piezométrica en y = 32) el arrancamiento daba 334,18 kN/m frente a 161,01 kN/m sin
  piezométrica (cSlope, 161,00), y el FS 1,5549 frente a 1,1247 de cSlope (R11A-04).
- **En un contacto entre estratos, el mínimo.** Si el elemento corre sobre un contacto (en y, o en x si es vertical),
  `σ′v` es el **mínimo** de los dos materiales, como E13l-5. Antes dependía del orden de `regions`: en un contacto
  horizontal de `ru` 0,5 y 0, el FS iba de 1,3278 a 1,6258 (+22,4 %) al invertir el orden (R11A-05). Es lo conservador y el resultado no depende del orden de `regions` ni del espejo x → −x.

### Las fuerzas pasivas en los métodos (E14o-2, E14o-3, E14o-10)

- **`no_driving` solo mira lo motriz** (E14o-3). La comprobación de que hay momento o fuerza motriz se evalúa **una vez,
  antes de resolver**, con el peso, el sismo, las cargas y las fuerzas **activas**. Una fuerza pasiva es resistente y
  no entra en esa comprobación; antes, un suelo muy blando (por ejemplo `Su = 0` con una tablestaca pasiva de
  500 kN/m) o un pilote pasivo inclinado daban `invalid (no_driving)` en los cinco métodos (o solo en Janbu), mientras
  cSlope daba Bishop 1,3397 y Janbu 1,2209 (R11A-03). Janbu ya no usa el momento motor de Bishop.
- **Bishop con pasivas** (E14o-2). El arranque del punto fijo incluye las pasivas, y antes de bisecar se acota el
  cambio de signo con una malla geométrica. Antes, un pilote pasivo con componente vertical ascendente daba
  `invalid ("m_alpha")` (cSlope 3,526; Spencer 3,512) (R11A-02).
- **Janbu corregido: el punto de igualdad activo/pasivo es `F₀ = 1`** (E14o-10). La fuerza pasiva se divide por `F₀`, no
  por `f₀·F₀`: es coherente con el tratamiento de `c` y `tan φ` en Janbu (donde `f₀` es una corrección empírica
  posterior al equilibrio) y con cSlope. Por eso un elemento activo y el mismo elemento pasivo dan el mismo FS cuando
  `F₀ = 1`, es decir cuando el FS **corregido** vale `f₀`, y **no** cuando vale 1. Con `f₀ = 1,0456` (V047a),
  Bishop, Spencer, M-P y Janbu simplificado dan 1,0000 en los dos con FS = 1, y Janbu corregido da 1,0000 (activo)
  frente a 1,0097 (pasivo). Entre `FS = 1` y `FS = f₀` el pasivo supera al activo; no es un error.

### El espaciamiento por defecto depende de la unidad (E14o-12)

Un `spacing` omitido vale **1 en la unidad de longitud del modelo**: 1 m en SI y 1 ft en imperial. Las capacidades y la
`force` son por elemento y el motor las divide por `spacing`, así que el mismo elemento con `spacing` omitido da una fuerza
por unidad de ancho **3,28084 veces mayor** en imperial que en SI. El motor no convierte unidades. Antes de E14o, al
convertir un modelo con `spacing` omitido de SI a imperial, la web dejaba el campo vacío mientras multiplicaba las
capacidades, y el FS de V047a con un anclaje y un pilote subía de 1,4914 a 4,5258 en Bishop (R11B-01, +203 %). Ahora la
web escribe siempre un `spacing` explícito convertido, y el FS no cambia con el motor real. **Si usted cambia de sistema
a mano en un `.ogs.json`, escriba el `spacing` de forma explícita.**

### El tramo libre sin placa (`no_capacity`)

Un `anchor` con `pullout.bond` y `bonded_length` solo tiene arrancamiento en los últimos `bonded_length` metros. Un cruce
en el **tramo libre** y sin `end1_capacity` tiene `T(s_c) = 0`: no aplica fuerza, queda con el estado `no_capacity` en
`reinforcement_forces` y **no hay nota ni aviso**, así que el FS es el del talud sin ese refuerzo. Es el comportamiento
del oráculo y de Slide2 (la placa de cabeza transmite la carga al tramo libre). Para que el tramo libre transmita,
`end1_capacity` debe valer al menos lo que se espera del elemento; la web lo propone igual a `tensile_capacity` al crear
un `anchor`. El ejemplo está en el [formato](formato-ogs-json.md#un-fragmento-por-tipo).

### El activo comprimido (E14m-1, E14o-8) y el oráculo instalado

Un elemento **activo** se aplica siempre, también cuando el deslizamiento lo comprimiría (`along > 0`), axial y con su
fuerza completa: es una carga externa conocida, la de bloqueo (Duncan y Wright, método A). Es la regla vigente de
cSlope en su código fuente. El **binario instalado del oráculo** (`cslope` 0.1.0, `a80f9a0`) es anterior y descarta esos
cruces, con la misma regla de compresión que a un pasivo (X17 §1.5).

**Es falso que aplicarlo sea siempre conservador.** La justificación de E14m-1 («con `along > 0` la fuerza tiene una
componente a favor del deslizamiento, así que aplicarla es lo conservador») se corrige en E14o-8: la componente
tangencial `T·sin θ` sí empuja a favor del deslizamiento, pero la normal `T·cos θ` **confina la base** y aumenta la
resistencia friccionante en `T·cos θ·tan φ / F`. En un suelo con `φ > 0`, esa segunda componente domina mientras
`0 < θ < atan(tan φ / F)`, y el FS **sube**. Medido en V047a (`φ` = 19,6°; Bishop sin refuerzo 0,9851) con un anclaje
activo de 100 kN/m en (40; 26,973) girado `θ` pasada la normal (R11A-08):

| `θ` | `along` | Bishop | Spencer |
|---:|---:|---:|---:|
| +2° | +0,0349 | 1,0696 (+8,6 %) | 1,0679 |
| +5° | +0,0872 | 1,0549 (+7,1 %) | 1,0533 |
| +10° | +0,1736 | 1,0307 (+4,6 %) | 1,0294 |
| +15° | +0,2588 | 1,0072 (+2,2 %) | 1,0061 |
| +20° | +0,3420 | 0,9846 | 0,9837 |

(Spencer sin refuerzo, 0,9841. Un ejemplo ejecutable está en el
[formato](formato-ogs-json.md#un-activo-comprimido-puede-subir-el-fs).) Por eso el motor **sigue aplicando** el activo
comprimido, pero emite la nota informativa `reinforcement_active_compression`: «Un refuerzo activo se aplica con su
fuerza aunque el deslizamiento lo comprimiría; en suelos con fricción esa fuerza puede aumentar el FS. Verifique la
orientación y la carga de bloqueo.» La carga de bloqueo es un dato suyo: si el tirante pierde pretensado, el aporte
desaparece. Consecuencias con el oráculo:

- OpenGeoSlide y el oráculo instalado **dan FS distintos** en un activo con `along > 0` (por ejemplo, anclajes activos
  que suben hacia el macizo, más empinados que la base). Las filas de aceptación con el oráculo solo usan cruces con
  `along < 0`.
- Los activos con `along > 0` se verifican con el equilibrio global independiente y con un test que fija `u = d`, no con
  el oráculo. Ninguno de los casos del corpus ejercita este caso contra el oráculo. V016b no es uno: sus tres elementos
  quedan dentro del círculo, sin cruce, y ni ogs ni el oráculo aplican fuerza, así que su acuerdo con lo publicado no
  prueba nada sobre los refuerzos (`verification/cases/INDEX.md`, sección «Casos con refuerzos»).
- Los **pasivos** comprimidos se descartan en los dos (`compression_ignored`, con la nota
  `reinforcement_compression_ignored`). El umbral `cos 88°` es **discontinuo**: el pasivo aporta la fuerza completa a un lado y nada
  al otro (barrido de R11 en V047a: Bishop 1,1331 con el ángulo en 88,00° y 0,9851 en 87,99°, un salto de −13,1 %). Es la
  regla de Clouterre y de FHWA GEC 7; revise los pasivos cuya orientación esté cerca de ese umbral.

### La discretización del oráculo en `interface`

cSlope integra el arrancamiento de `interface` en 200 pasos como máximo, y decide «en el suelo» en el punto medio de
cada paso. OpenGeoSlide **integra exactamente**, con cortes en el terreno y en los contactos. Con un elemento de 27 m,
la diferencia llega a −0,47 % en la fuerza `T` (X17 §2.1). En las filas de aceptación donde la integral de `interface`
gobierna (en vez del tope de la barra), el FS difiere hasta 0,18 % del oráculo; por eso esas dos filas
(`X17-cap-interface` y `X17-cap-interface-cov.5-sp2`) usan una tolerancia de 0,25 % y el resto, 0,1 %. No es un error del
motor: la integral exacta es la correcta, y el oráculo discretiza.

### VP 58 pendiente

El problema de verificación **VP 58** de Slide2 (tieback activo con Spencer 1,145, ocho estratos con agua) **no está
transcrito**: su geometría solo está en la Figura 58.1 del manual, sin coordenadas rotuladas (X17 §5.2), y el esquema
`.ogs.json` no tiene la «profundidad mínima» de 25 ft de su búsqueda. No se publica una cifra propia con datos
inventados. Queda pendiente hasta tener las coordenadas del archivo de Rocscience o de Pockoski y Duncan (2000). El
estado del resto de los VP está en [`docs/fase3/r1v/VP_SLIDE2.md`](fase3/r1v/VP_SLIDE2.md).

El **VP 47** (clavos pasivos, Janbu 0,890) tiene la geometría leída de una figura (±0,05 m): con ella el oráculo da
0,902 (+1,3 %), y no se tomó como un check de 1 %, sino con la tolerancia de su fuente y con esa nota (E14m-5).

### La búsqueda con refuerzos tiene discontinuidades

Con `analysis.search`, los cruces y los nodos se recalculan para **cada candidato**. Un círculo candidato puede ganar o
perder un cruce con un refuerzo al cambiar un poco, y cada cruce suma una fuerza completa: el FS es **discontinuo** en el
espacio de los círculos y el refinamiento por Hooke-Jeeves puede ver saltos (X16). Consecuencias:

- el mínimo hallado puede estar en un salto, y un candidato cercano distinto puede dar un FS notablemente menor o
  mayor;
- `reinforcement_forces` se emite solo sobre la **superficie final** de cada método, no para cada candidato;
- el coste de la búsqueda crece con el número de refuerzos.

**La búsqueda por defecto puede perder el mínimo real (R11A-07, E14o-7).** Medido en V047a con Bishop, la búsqueda por
defecto (20 × 20 × 20 con refinamiento) frente a una malla fina (60 × 60 × 40 con refinamiento): con dos anclajes
pasivos de 400 kN en y = 25,5 y y = 30,0, 1,6842 frente a 1,5717 (**+7,15 %, del lado inseguro**; cSlope, 1,7190), y con
un anclaje activo de 300 kN en (33; 26,5)-(48; 26,5), 0,9621 frente a 0,9427 (+2,06 %). La búsqueda converge a veces a
un círculo con dos cruces de fuerza opuesta que se anulan, sin la nota `reinforcement_outside_mass`. El contrato E14o-7
agrega, **solo con refuerzos**, candidatos que pasan por las puntas y las cabezas de los refuerzos (como los vértices del
terreno de E9a) y diversifica las semillas del refinamiento por el número de cruces aplicados, con el criterio de una
brecha de menos de 1 % frente a la malla fina; sin refuerzos no cambia nada. Si el cierre no la alcanza, la
recomendación es **comprobar con una malla fina** (por ejemplo 60 × 60 × 40 con refinamiento) y con superficies fijas;
las cifras finales están en [`docs/fase3/r11c/NOTAS.md`](fase3/r11c/NOTAS.md).

**La búsqueda puede esquivar el refuerzo.** El círculo crítico no tiene por qué cruzar el elemento: si un círculo
menor, que no lo toca, tiene un FS más bajo, ese es el mínimo y el refuerzo no aporta. Ejemplo: ACADS 1(a) con su
búsqueda por defecto y el anclaje activo de 100 kN del [ejemplo del formato](formato-ogs-json.md#ejemplo-un-talud-con-un-anclaje-activo).
Sin refuerzos, Bishop da 0,9851 y, con el anclaje, 1,0623, con la nota `reinforcement_outside_mass` y sin ninguna fuerza
en `reinforcement_forces`: la superficie crítica (xc 36,61, yc 46,55, r 18,54) pasa por encima del anclaje. En el mismo
modelo con una tablestaca activa de 120 kN por metro en x = 40, Bishop da 1,1553 y el elemento también queda
`outside_mass`; con el círculo fijo que cruza la tablestaca, el FS es 1,4557. **Cuando una búsqueda con refuerzos trae la
nota `reinforcement_outside_mass`, el FS mínimo es el de una superficie que el refuerzo no cruza:** mueva el refuerzo,
alárguelo o acote los rangos de entrada y salida para que el refuerzo trabaje donde se espera, y revise el resultado con
superficies fijas.

Para un diseño, contraste el resultado de la búsqueda con superficies fijas (círculo o polilínea) cercanas a la crítica.

## Grieta de tracción y agua embalsada (formato v0.5): qué hace y qué no

El motor calcula la **grieta de tracción** (`analysis.tension_crack`, que exige la versión `"0.5"`) y el **agua
embalsada** (la piezométrica sobre el terreno, en todas las versiones). Ambas se publicaron con la 0.4.0
([formato](formato-ogs-json.md#agua-embalsada-todas-las-versiones)). Lo que sigue son sus límites.

### Excepción a la identidad con la v0.3.0: agua sobre el terreno

Un modelo sin `tension_crack` y sin agua sobre el terreno da la misma salida, byte a byte, que la v0.3.0 (salvo el número
de versión del motor), con **tres excepciones documentadas**: esta (F5.1),
[el contacto de aire capilar de V019](#segunda-excepción-a-la-identidad-con-la-v030-contacto-de-aire-capilar-v019-e15j-8)
(E15j-8) y [el γw por defecto de un modelo imperial sin `water.unit_weight`](#tercera-excepción-a-la-identidad-con-la-v030-γw-por-defecto-en-imperial-e15l-6-e15m-6)
(E15l-6, E15m-6). **La primera** (F5.1, D1) son los modelos cuya piezométrica pasa sobre el terreno,
los que la v0.3.0 marcaba con `water_above_ground`: **cambian de resultado a propósito**, porque ahora incluyen el agua
embalsada con su peso y su empuje. Es una corrección de física, del mismo tipo que la de V065: la v0.3.0 contaba la
presión de poros con la carga completa, pero ni el peso ni el empuje del agua, y el FS salía muy bajo.

Ejemplo medido, V047a (ACADS 1(a)) con 2 m de agua sobre el pie (piezométrica en y = 27), Bishop:

| | v0.3.0 | ahora | cSlope (con agua libre) |
|---|---:|---:|---:|
| Superficie fija (el círculo de la búsqueda sin agua) | 0,848 | 0,939 | 0,939 |
| Búsqueda | 0,132 | 0,924 | 0,924 |

Con la v0.3.0, ese modelo traía además la nota `negative_effective_normal` (superficie fija) o
`negative_effective_normal_major` (búsqueda); ahora ya no. La herramienta
`verification/tools/identity_vs_baseline.py` **separa** estos modelos y los informa por su nombre; no los oculta ni los
cuenta como diferencias. Si usted tiene resultados guardados de un modelo con agua sobre el terreno, **vuelva a
calcularlos**: los de la v0.3.0 no incluían el agua libre.

### Segunda excepción a la identidad con la v0.3.0: contacto de aire capilar (V019, E15j-8)

Un tramo de aire **interior**, con suelo a ambos lados, se trata ahora como contacto y **no parte la masa** cuando cumple
dos condiciones: su ancho total es ≤ 1e-6 del ancho del modelo y el arco queda, como mucho, a 10 veces la tolerancia
sobre el terreno. Se halló con el caso D30 (corte vertical de 12 m): el círculo crítico de cSlope pasa 3,6e-7 m sobre el
pie y ogs lo partía en dos masas, con lo que descartaba 23,5 kN/m de suelo y 117,9 kN/m de cohesión. Con la regla, la
fila D30 de superficie fija pasa de −15,4 % a +0,13 % y la seca de −13,2 % a +0,07 % respecto de cSlope.

Frente a la v0.3.0, **un solo modelo del corpus cambia**: V019, en las variantes `search` y `search@0.4` (búsqueda de
cinco métodos), y solo en los **contadores** de la búsqueda de Janbu simplificado: `search.evaluated` pasa de 10040 a
10088 y `search.valid` de 7451 a 7499, porque ahora hay 48 círculos más que se evalúan y son válidos. El FS, la superficie
crítica, los avisos y las dovelas son **idénticos**, y los demás métodos y variantes de V019 también.

- **Cómo se declara.** La herramienta `verification/tools/identity_vs_baseline.py` lee
  [`verification/tools/identity_exceptions.json`](../verification/tools/identity_exceptions.json), con una entrada
  `{modelo, variante, campos, motivo, enmienda}` por modelo y variante. Si la **única** diferencia está en los campos JSON
  permitidos (`results.*.search.evaluated` y `results.*.search.valid`), la informa aparte
  («EXCEPCIÓN V019 [search]: E15j-8») y no la cuenta. Cualquier otro campo, otro modelo, otra variante, otro estado u
  otro stderr sigue contando como diferencia. El resultado de la compuerta es **0 diferencias, 2 excepciones** (V019 en
  `search` y en `search@0.4`) y los 18 modelos con agua sobre el terreno, listados aparte.
- **Límite.** El umbral es discontinuo: un arco entre unos 7e-7 y 3e-6 sobre un vértice todavía puede diferir de cSlope.

### Tercera excepción a la identidad con la v0.3.0: γw por defecto en imperial (E15l-6, E15m-6)

La v0.3.0 tomaba 9,81 como γw por defecto **sin mirar las unidades**: en un modelo `imperial` sin `water.unit_weight`
eso eran 9,81 «pcf», unas 6,4 veces menos que el agua real. Desde R12 (E15l-6) el valor por defecto en imperial es
9,81 kN/m³ convertido con el factor de la web, alrededor de **62,45 pcf**. Por eso **cambia a propósito el FS de un
archivo imperial que usa agua (piezométrica, agua embalsada o agua en la grieta) y no indica `water.unit_weight`**, aunque
la piezométrica quede bajo el terreno y no haya grieta. Es la tercera clase de excepción a la identidad, después del agua
embalsada y de V019. Los archivos en SI no cambian: la salida es la de siempre, byte a byte, y no llevan el aviso.

Ejemplo medido, ACADS 1(a) en pies, sin `water.unit_weight` y con una piezométrica que queda bajo el terreno
(vértices (20; 24), (30; 24,9), (50; 34) y (70; 34,9) m, convertidos a pies), superficie fija del círculo de V047a y sin grieta:

| Método | v0.3.0 (γw = 9,81 «pcf») | ahora (γw ≈ 62,45 pcf) |
|---|---:|---:|
| Bishop simplificado | 0,9300 | 0,6339 |
| Spencer | 0,9294 | 0,6359 |

El FS de ahora es el del mismo modelo en SI. Si la piezométrica no toca la superficie analizada, o si `water.unit_weight` está escrito, no hay
diferencia.

- **El aviso (E15m-6).** En ese caso el motor agrega el código informativo `water_unit_weight_default` a `warnings`, una
  vez por método y análisis. La web lo muestra como «El modelo usa agua y no indica γw: se toma γw = 62,4 pcf (9,81
  kN/m³). Las versiones anteriores a la v0.4.0 tomaban 9,81 también en unidades imperiales; escriba el valor en la
  pestaña «Agua» para fijarlo.». Es informativo, como `water_above_ground`, y no se emite en SI ni cuando el valor está
  escrito. Medido con `target/release/ogs` sobre el ejemplo anterior: Bishop 0,633903 con `warnings` `["water_unit_weight_default",
  "truncated_mass", "negative_effective_normal"]` y Spencer 0,635905 con `["water_unit_weight_default", "truncated_mass"]`;
  con `water.unit_weight` = 9,81 escrito (el valor de la v0.3.0) dan 0,930001 y 0,929373, sin el aviso.
- **Qué hacer.** Escriba `water.unit_weight` (62,4 pcf en imperial) para fijar el valor, y vuelva a calcular los
  resultados guardados de un archivo imperial con agua y sin ese campo: los de la v0.3.0 usaban un γw varias veces menor.
- **En el corpus no hay ningún modelo así:** de los 15 modelos imperiales de `verification/cases/`, ninguno usa agua
  (piezométrica o grieta con agua), de modo que la compuerta de identidad con la v0.3.0 sigue en **0 diferencias** y no
  necesita una entrada nueva en `identity_exceptions.json`.

### La grieta: solo vertical, una por superficie (F5.2, F5.4)

- **Solo una grieta vertical por superficie**, en la coronación. No hay grieta inclinada, ni varias, ni zona de
  tracción con su ángulo: `tension_crack` es un único objeto con `depth` y `water_fill`.
- **Sin posición propia.** La `x` de la grieta sale de la superficie y de la profundidad: es el primer punto, desde la
  entrada del lado de la cresta, donde `terreno(x) − base(x) ≥ profundidad`. No se puede fijar la grieta en una `x`.
- **Sin tope de profundidad por la altura del talud** (G8). Una profundidad mayor que el talud es un dato del usuario; el
  motor no la recorta.
- **La grieta descarta los candidatos que no la alcanzan** (G9). En una búsqueda, la superficie que no llega a la
  profundidad de la grieta **no cuenta**, como en cSlope: el mínimo es el de las superficies que sí la alcanzan, y si no
  hay ninguna, `NoValidSurface`. Con una superficie fija que no la alcanza, el modelo es válido pero el análisis da
  `NoValidSurface: tension_crack_not_reached`. Una grieta profunda deja pocas superficies válidas: no es un resultado
  sobre «el talud con una grieta», sino sobre las superficies que la cruzan.
- **Grieta sobre una discontinuidad de `d(x)` (E15m-15, que revisa E15l-2 y R12A-04).** Con la profundidad automática,
  una carga `udl` en la coronación o un cambio lateral de material hacen que `d(x)` salte, y también un escalón del
  terreno hace que la cara cortada no coincida con la profundidad. La profundidad y el agua salen de `d(x_c)` en el `x_c`
  de la bisección (`water_height = water_fill·d(x_c)`), como en cSlope y como antes de R12; con una profundidad
  numérica, es la del usuario. E15l-2 las había reemplazado por la cara cortada, `h_face = terreno(x_c) − base(x_c)`,
  pero esa regla se apartaba del oráculo (−0,63 % en `a04_udl`, −6,0 % en el escalón con `"auto"`) y E15m-15 la revisó. Para
  que el informe no diga «`depth` 0» con la masa truncada sin explicación, `tension_crack.face_height` trae `h_face` cuando
  difiere de `depth` más que la tolerancia, y se omite en una grieta normal. Si `h_face` no pasa de la tolerancia, no hay
  grieta: el motor no trunca la masa. Medido con `target/release/ogs` (superficie fija, Bishop frente a cSlope 0.1.0):
  `a04_udl.json` (`udl` de 100 kN/m sobre la cresta), `depth` 0, `Pw` 0 y `face_height` 1,78272, Bishop 1,102248 (cSlope
  1,102311; E15l-2 daba 1,095348); `a03_escalon_auto.json`, `depth` 2,61614, `Pw` 33,57 y `face_height` 4,97068, Bishop 1,862343
  (cSlope 1,862416; E15l-2 daba 1,751144); y `a03_escalon_fija.json` (`depth` 2), `Pw` 19,62 y `face_height` 4,97068,
  Bishop 1,882066 (cSlope 1,882138). Con la carga a 1e-10 m de la entrada del círculo, la cara es nula, `depth` vale 0 y
  el FS es el de la superficie sin grieta (Bishop 1,063223).
- **Una búsqueda que se queda sin superficies por la grieta lo dice (E15l-7, R12B-06).** Si todos los candidatos se
  descartan y al menos uno es por `tension_crack_not_reached`, el error termina en `({e} evaluadas, 0 válidas; {k} no
  alcanzan la grieta de tracción, tension_crack_not_reached)`: revise la profundidad de la grieta o los rangos de búsqueda.
  Con k = 0 el mensaje es el de siempre. Medido con `depth` 40 m y una búsqueda circular de entrada y salida en el talud de
  `a01_ltr.json`: `(7400 evaluadas, 0 válidas; 7397 no alcanzan la grieta de tracción, tension_crack_not_reached)`; antes,
  el mensaje terminaba en `(7400 evaluadas, 0 válidas)`.
  Los conteos del mensaje concuerdan en número (`1 evaluada`, `1 válida`, `1 no alcanza`, `1 queda fuera`; con 0 o varios,
  el plural). Una búsqueda con **0 evaluadas** dice la causa tras el conteo. Si los rangos `entry`/`exit` no generan ninguna candidata para
  el sentido del talud (por ejemplo, invertidos), termina en `(0 evaluadas, 0 válidas): los rangos entry/exit no generan
  ninguna candidata para el sentido {left_to_right|right_to_left}; revise entry y exit (por ejemplo, invertidos)`, con
  ` y min_width ({valor})` si el documento lo fija **y** también descarta los pares de los rangos (los pares son los
  `(entrada, salida)` de la grilla con terreno en los dos puntos, en cualquier sentido; el `min_width` se nombra si es
  mayor que 0 y el par más ancho es más angosto que él: un `min_width` que algún par alcanza, o 0, no descartó nada, y sin
  ningún par con terreno no hay nada que descartar). Si los rangos sí generan candidatas en el sentido del talud y el
  `min_width` que fija el documento es mayor que todas, nombra solo `min_width`: `(0 evaluadas, 0 válidas): ninguna
  candidata alcanza min_width ({valor}); reduzca min_width`. Sin `min_width` en el documento la búsqueda usa el 1 % del
  ancho del modelo, y si los pares existen pero todos son más angostos que ese valor, el mensaje lo dice como valor por
  omisión: `(0 evaluadas, 0 válidas): ninguna candidata alcanza el ancho mínimo por omisión ({valor} = 1 % del ancho del
  modelo); fije search.min_width menor` (PUL-5, P-01). Si los rangos no tienen pares en el sentido, el valor por omisión no
  se nombra. El mensaje del pilote cuyo punto queda fuera de una grilla (`InvalidModel`) llega a la web sin el código
  interno `pore_grid_outside` y con el consejo de la grilla, como el de `NoValidSurface`.
- **La masa del lado de la cresta se quita y no se conserva como carga**; la cara vertical no tiene resistencia.
- **El FS no es monótono con la profundidad de una grieta seca**: el signo depende del bloque que se quita. Una grieta
  seca puede **subir** el FS (ejemplo del [formato](formato-ogs-json.md#ejemplos-grieta-seca-llena-y-automática): de
  0,9851 a 1,0263 en Bishop con 2 m). Sí baja con la fracción de agua.
- **`water_fill` es obligatorio**, sin valor por defecto: 0 es seca y 1 llena. La llena es lo conservador en la práctica
  (Slide2 y USACE EM 1110-2-1902) y es lo que propone la web.
- **El agua de la grieta no cambia la presión de poros de la base ni pesa.** `Pw = ½·γw·hw²` es una fuerza horizontal en
  el sentido del deslizamiento, a `hw/3` sobre la base de la grieta.
- Con refuerzos, un cruce que queda del lado de la cresta de la grieta queda fuera de la masa (nota
  `reinforcement_outside_mass`).

### Agua embalsada con `ru`: sin oráculo

Con un material con `ru`, la presión de poros es `u = ru·(W + V)/b`, con `W` el peso del suelo de la dovela y `V` el del
agua embalsada que tiene encima, sin cargas externas ni sismo. Es la regla de Slide2 (su presión vertical incluye el
peso del agua embalsada, pero no las cargas externas ni el sismo) y la conservadora: da un FS entre 1,0 % y 4,5 % menor
que usar solo el suelo (X21, pregunta 7). **No se puede verificar contra el oráculo**: cSlope suma `ru·W/b` a la presión
de la línea de agua del material, una convención distinta que OpenGeoSlide no puede expresar, porque aquí `ru`
reemplaza a la piezométrica. Queda como decisión de diseño, no como resultado verificado. El arrancamiento `interface` no cambia: su `σ′v` en un material con `ru` no cuenta el agua libre (E14o-4).

### Presión de poros por material (formato 0.10): tres diferencias declaradas

- **El peso saturado «por tramo» (F10.2.5) difiere de Slide2.** En OpenGeoSlide cada tramo de la columna (región ∩ dovela) de un
  material con `unit_weight_sat` pesa γsat bajo la línea **de su propio material**. Según la base de conocimientos de Slide2, el
  peso saturado se distingue solo respecto del *Water Table* (la línea por defecto). Las dos reglas coinciden siempre que no haya
  líneas propias, o que γsat = γ. La regla adoptada es la que el oráculo (cSlope, `slices.rs` 539-565) puede verificar y la que
  da un estrato colgado saturado más pesado: con N = 400, «tramo» queda a +7,8e-5 de cSlope (motor 0,9254332011984048 frente al oráculo 0,9253609413; el
  prototipo X56 da +6,9e-5) y la alternativa «la línea del material de la base» a +9,9e-4 (fila `pz_regla_columna_gsat`).
- **El agua libre (A3) solo sale de la línea por defecto.** Una línea de material nunca crea agua embalsada, como Slide2 y a
  diferencia de cSlope, que saca el agua libre de la línea del material de la superficie. En el conflicto medido (fila
  `pz_agua_libre_A3`, una línea propia sobre el terreno bajo un estanque de la línea por defecto) cSlope da FS 0,94931 y
  OpenGeoSlide 0,96826: **+2,0 %**. Cuando el estanque cae sobre una base con línea propia, `dry` o grilla, el informe lleva el
  aviso informativo `pond_vs_material_line`.
- **Pilote de Ito-Matsui con `ru` bajo agua embalsada (D1, E20a §1).** Hasta la 0.9 el pilote tomaba `σ′v = σ_total − ru·σ_suelo`,
  con el peso del agua embalsada en `σ_total` y sin su `u`; el rebanado toma `(1 − ru)·(σ_suelo + V)` y la definición de Slide2
  incluye el peso del agua. Desde la 0.10 el pilote usa la regla del rebanado: la fuerza del caso de la fila
  `d1_pilote_ru_agua_embalsada` baja de 688,21 a 633,67 kN/m (−7,9 %) y el FS de 2,9667 a 2,8652. No hay oráculo ejecutable
  del pilote con `ru`: el valor sale de la integración a mano de la fila (633,657) y de la regla del rebanado. Ningún modelo del
  corpus de identidad cambia.
  - **El arrancamiento `interface` de anclajes y clavos no sigue esta regla (C-02).** Su `σ′v` en un material con `ru` sigue
    siendo `(1 − ru)·σ_suelo`, sin el peso del agua embalsada ni su `u` (E14o-4). Así coincide con cSlope en el contraejemplo
    V047a (161,0 kN/m; la prueba `f3r11a_cruces::interface_with_ru_ignores_the_piezometric_line` lo fija). Con la regla del
    rebanado, la capacidad de arranque del clavo del caso medido por la lente C de W1a pasaría de 5,814 a 6,305 kN/m
    (+8,4 %), del lado **inseguro**, y se perdería esa paridad. En el pilote, en cambio, la regla D1 baja la fuerza. Por eso
    las dos reglas conviven a propósito (decisión de diseño revisada el 7 de diciembre de 2026). Solo la notan los modelos que
    combinan `ru`, agua embalsada y un refuerzo `interface`.
- **`hu: "auto"` justo sobre un vértice de la línea.** Una base lee la secante de su dovela, y todo vértice es borde de dovela
  (F10.2.4), así que no hay ambigüedad. Una cara entre dovelas (E13k) y un refuerzo (anclaje, clavo, pilote) leen `Hu` en un
  punto, y si ese punto cae exactamente sobre un vértice se usa un solo tramo: el del lado de la dovela, para la cara, y el de
  la **derecha**, para el refuerzo. En el último vértice de la línea el refuerzo lee `Hu = 1` (el punto ya no tiene tramo a su
  derecha, como fuera del rango de la línea). Es una medida nula: con la abscisa un `ε` hacia el otro lado, el valor es el del
  otro tramo, y el resultado cambia solo en la medida en que difieran las pendientes de los dos tramos.
- **`u` negativa y succión no existen.** `u = 0` sobre la línea (sin φᵇ ni succión), como en la 0.9.

### Grillas de presión de poros (formato 0.10)

- **La extrapolación está declarada, la de Slide2 no.** Slide2 extrapola fuera de los puntos de la grilla sin avisar («Values
  outside the pore pressure grids will be extrapolated»). OpenGeoSlide da por omisión el error `pore_grid_outside` (la superficie
  no es válida, y en la búsqueda se descarta y se cuenta) y solo extrapola con `outside: "extrapolate"` y `tps`, con el aviso
  informativo `pore_grid_extrapolated`. Los problemas #12 y #13 de Slide2 (filas `grid_S2_12` y `pub_grid_S2_13`) extrapolan:
  las bases entre la envolvente de los puntos y la freática quedan fuera de ella.
- **Problema #12 (Lanester): −5,3 % retenido, sin causa identificada** (fila `grid_S2_12`, diagnóstico). Con TPS global y
  `outside: "extrapolate"`, el prototipo de X56 da FS 1,0121 frente al 1,069 publicado. No se aserta: el contrato lo retiene.
  Con el motor, la fila (`min_m_alpha` 0,2 por omisión) da `invalid` con la nota `m_alpha`: con F ≈ 1,0 y dovelas de pie con
  α ≈ −45° y φ = 37°, `m_α = cos α − |sen α|·tan φ/F` queda bajo 0,2, y Bishop no da FS. Con `min_m_alpha ≤ 0,1` (una variante de
  diagnóstico, fuera de la fila) el motor da 1,0172 con 30 dovelas y 1,01819 con 400, frente a 1,01816 del prototipo con 400
  (3e-5): la consulta, la spline y la extrapolación coinciden con el prototipo, y el −4,8 % a −5,3 % frente al publicado queda
  sin causa identificada.
- **La base se consulta en el punto medio de la cuerda.** Como `u` de una línea (F10.2.3), la grilla se lee en `(x_m, y_m)` con
  `y_m` el punto medio de la cuerda de la base, no el punto del arco. Con pocas dovelas el FS depende de la partición
  (en el problema #13, 1,3295 con 25 dovelas, 1,3256 con 30 y 1,3249 con 400): a N = 400 la diferencia con el publicado es la
  medida de X56, +0,84 %. El prototipo de X56 consulta la grilla en el punto del **arco** bajo `x_m` (`u_arc`) y da 1,3250 con 25
  dovelas (+0,84 %); con la cuerda, como el motor, el mismo prototipo da 1,32954 con 25 dovelas, el valor del motor a 1e-13.
  La fila `pub_grid_S2_13` se genera con **N = 400** (E20o), como las demás filas publicadas de círculo fijo, y cita tres cifras
  frente al publicado de Slide2 (1,314): con las 25 dovelas de Slide2 el motor da 1,3295 (**+1,18 %**, fuera del 1 % de la fila, que
  no se ajusta); con 400 dovelas da 1,3249 (**+0,83 %**, dentro); y la referencia independiente de Pilot et al. es 1,24. El
  prototipo de X56 con la consulta en la cuerda y N = 400 da lo mismo que el motor (1,32489, a 1e-9).
- **Caras entre dovelas y refuerzos.** Un consumidor que lee un punto (no la base de una dovela) no tiene canal de errores ni de
  avisos: una consulta sin respuesta da una presión no finita (nunca cero) y no se cuenta para el aviso
  `pore_grid_extrapolated`, que cuenta solo las bases. El motivo sí llega: el arrancamiento `interface` de un refuerzo que la
  superficie cruza deja la superficie inválida con `pore_grid_outside` (o el error de la grilla) y la búsqueda la cuenta; el pilote
  se rechaza nombrando la grilla; la cara de E13k da `interslice_shear_not_evaluated`. El motivo se guarda por hilo hasta que el
  refuerzo termina de evaluarse (no hay otro canal), y un punto que el refuerzo no consulta no lo produce. El agua de una cara es una cuadratura (Simpson, 32 paneles), exacta solo
  si `u > 0` en toda la cara o si está la línea por defecto; cuando la grilla cruza `u = 0` dentro de la cara sin línea por defecto,
  el recorte de `u < 0` es un quiebre que la regla no conoce y el error medido es ≤ 5,4e-4 en `P_w` (caras con `P_w ≥ 1 kN/m`;
  `r_v` a 1e-5), sin efecto en el FS. **Esa cifra es una medida de los casos revisados, no una cota** (E20q §5): una capa de
  presión más delgada que la altura de la cara dividida por 64 puede perderse entera (`P_w` exacta de 6 kN/m, medida 0), y
  con B̄ un cruce de `u = 0` a 0,1 m del pie da un error de 2,3e-3. Solo afecta al diagnóstico de las caras de E13k, nunca al
  FS. El `σ′v` de un arrancamiento
  `interface` se muestrea en 32 tramos por elemento cuando algún material usa una grilla.
- **Un fallo numérico de la spline fuera de la envolvente** con `outside: "error"` se informa como fallo de la grilla
  (`InvalidModel`) y no como `pore_grid_outside` si la spline no es fiable en ese punto: el interpolador decide la fiabilidad
  antes de decir si el punto está dentro.

### Exceso de presión por carga no drenada B̄ (formato 0.10): lo que declara

- **La regla de zona difiere de cSlope en el relleno (E20a §2).** OpenGeoSlide no genera exceso donde la `u` inicial de la base
  es ≤ 0, ni para las cargas ni para el **peso del relleno** (Slide2: «If a material … has zero initial pore pressure, it is
  assumed to be unsaturated and any load will not create an excess pore pressure»; SLOPE/W §6.4). cSlope aplica la regla solo a
  las cargas y suma siempre el peso del relleno. Las filas V104b-d no distinguen las dos reglas (todas las bases con B̄ están
  bajo la freática). En la fila diagnóstica `bbar_regla_zona_u_inicial` (V104 con la freática bajada a `y = 4,3`, sobre las
  bases) OpenGeoSlide da FS **2,709** y la regla de cSlope **1,963**: **+38 %** en el caso límite medido. No hay oráculo de
  Slide2 para esa fila, que se imprime y no se asevera.
- **Δσv no incluye sismo, agua embalsada ni cargas lineales.** Solo cuentan el peso de los materiales `bbar_fill` y las
  `udl` con `excess_pore_pressure: true`; el peso del agua embalsada, la aceleración sísmica y las cargas lineales no generan
  exceso. Una carga marcada genera su exceso en toda la dovela que cubre, con su `q` medio.
- **B̄ es el del material de la base.** Slide2 solo tiene B̄ (`Δu = B̄·Δσv`): no hay un `ratio` por carga y material como en
  cSlope; las dos formas coinciden con `B̄ = ratio = 1` (V104b-d) y difieren si `ratio ≠ B̄` (sin cifra de Slide2 para esa
  diferencia).
- **Los consumidores de un punto leen Δσv sobre el punto, incluidas las cargas.** En los `σ′v` de los refuerzos y del pilote la
  tensión total no cuenta las cargas externas (E15c) pero el exceso de una `udl` marcada sí: con una carga marcada sobre un
  refuerzo, `σ′v` queda **por debajo** del efectivo (conservador). En las caras de E13k la capacidad también se calcula con el
  exceso de la carga.
- **B̄ sobre una grilla.** La regla de zona lee la `u` de la grilla (recortada en 0), no la altura de una línea. En una cara de
  E13k la parte del tramo con presión se halla por bisección (64 semi-paneles por tramo): es exacta si la grilla es lineal a
  trozos con un solo cruce por semi-panel, y aproximada si tiene detalles más finos que 1/64 del tramo. La parte hidrostática de
  la misma cara es la cuadratura de Simpson de la grilla (ver «Caras entre dovelas y refuerzos»).
- **`ru` y B̄ en el mismo material suman (A2).** cSlope usa como `u` inicial de la regla solo la línea (con `ru` y línea seca no
  hay exceso de carga); OpenGeoSlide usa la `u` inicial de cualquier fuente (`ru·σv` incluido), como Slide2 («si Ru es 0, no se
  crea exceso»). Fila diagnóstica `bbar_ru_y_bbar_mismo_material`.

### Desembalse rápido (formato 0.10), y el sismo no actúa sobre el agua

- **El desembalse rápido existe desde el formato 0.10** (`analysis.rapid_drawdown`, `briefs/10_CONTRATOS_AG.md` E20b): el
  procedimiento del USACE EM 1110-2-1902, apéndice G, con las líneas de antes y de después, la envolvente R
  (`materials[i].drawdown`) y tres métodos: `duncan_3_stage` (tres etapas, `F₃` final), `usace_2_stage` (dos etapas con la
  envolvente compuesta de 1970) y `bbar` (una resolución con `u = u_antes − B̄·γw·Δh`, el B̄ de la descarga). En las versiones
  anteriores el nivel del agua es una piezométrica estacionaria. Lo que **no** está en la 0.10: Lowe-Karafiath; el método sueco
  modificado con θ constante del manual de 1970 (por eso el 1,35 del EM sale 1,24 con Bishop); el desembalse con M2; y
  cualquier otra fuente de presión de poros con desembalse (`ru`, `hu`, grillas, líneas propias, `bbar_fill`,
  `excess_pore_pressure`, sismo, refuerzos, grieta, Janbu), que se rechaza con nombre. Un material `piezometric: "dry"` está
  seco en todas las etapas (con Bishop, Spencer, Morgenstern-Price y en las búsquedas) y pesa γ en todas ellas, también con
  `unit_weight_sat` (E20r: se ignora, como en el análisis estático, F10.2.5, y el informe lleva la nota informativa
  `dry_unit_weight_sat_ignored` si es distinto de `unit_weight`; la regla de peso con la línea de antes, E20g §1, no le aplica
  porque no tiene línea propia), y no lleva `drawdown` ni `bbar` (E20c §3: un material seco no tiene presión
  retenida ni resistencia no drenada).
- **Restricciones preventivas del desembalse (E20c):** un material con `drawdown` no lleva `joints` ni `anisotropy` (E20c §2):
  la junta o el modificador decidirían la resistencia drenada de la etapa 1 y quedarían fuera de la resistencia no drenada de
  la etapa 2 (y con una junta no lineal el lazo de σ′n volvía a resolver la tangente drenada de la junta sobre `τff`). Se
  rechaza por nombre hasta que haya una formulación y un oráculo del acoplamiento; un material sin `drawdown` los conserva.
  Una base a lo largo de un contacto entre dos materiales que la etapa 1 asigna a uno y la etapa 2 a otro, cuando alguno lleva
  `drawdown`, no tiene resultado (E20c §4: la envolvente R no se alimenta con `σ′c` y `τc` de otro material): `NoValidSurface`
  en superficie fija, candidato descartado en búsqueda, como el que no se puede rebanar. En B̄ (una sola resolución) no hay
  etapas y el contacto se resuelve con la `u` de B̄.
- **El peso del suelo durante el desembalse (E20g, decisión del usuario):** en las etapas 2 y 3 y en B̄ el suelo de cada tramo
  pesa como en la etapa 1, `γsat` bajo la **línea de antes** y `γ` sobre ella, con la misma partición espacial; `u`, el agua
  embalsada y el empuje son los de cada etapa. **La regla se activa por las columnas de suelo de la superficie** (E20l §1), no
  por los materiales declarados: si ninguna columna cruza un material con `γsat ≠ γ` (un material sin región, una región fuera
  de la masa) la partición y las dovelas de **B̄** son las del estático bit a bit (el método de Duncan y el de 1970 ya cortan
  en los vértices de ambas líneas por la regla de partición entre etapas: 30 dovelas y FS `3.3130332126026163` frente a 28 y
  `3.3134413011070394` del estático en el caso de la revisión, con la regla inerte o sin `γsat ≠ γ`); en una búsqueda cada candidata decide con sus propias
  columnas, así que el FS puede ser discontinuo entre una candidata que roza el material y otra que no (el peso difiere en
  un área que tiende a 0, la partición en los cortes de la línea de antes). El criterio se evalúa en el punto medio de la
  dovela de la partición previa a los cortes que pide la propia regla (una región más estrecha que una dovela, que ningún punto
  medio toca, no la activa). **La decisión se toma una vez por superficie** (E20m §6): el análisis la toma sobre la partición
  previa y la lleva en el informe, `rapid_drawdown.soil_weight_before_line` (`true` si el análisis decide pesar con la
  línea de antes el suelo de las etapas posteriores a la primera y de B̄; `false` si la regla queda inerte). Es la
  decisión tomada antes de resolver esas etapas: si la etapa 1 de Duncan o de 1970 no converge, el campo la informa
  igual, aunque no se haya resuelto ninguna etapa posterior (lo dicen `stages[]` y `governing_stage`); el diagnóstico de
  caras de la API (`interslice_shear_ratio`) arma el contexto de la etapa con ese valor y **no** vuelve a decidir sobre
  `slices[]`, porque la partición final puede no refinar la previa: el rebanador descarta un nodo a menos de
  `min_width = 1e-9·(ancho de la masa)` de un corte (la guarda de dovelas degeneradas), la dovela que empezaba en ese
  nodo se fusiona con la anterior y, en un círculo, su cuerda queda más alta y el solape de una región bajo la
  tolerancia (revisión de MiniMax: 237 de 100 396 casos, con solapes entre 1 y ≈ 1,013 tolerancias). El campo no cambia
  FS, dovelas ni notas. **Tolerancia (E20m §1):**
  un tramo activa la regla solo si su altura supera `máx(1e-9·escala, 256·ε·|ordenadas|)` (la tolerancia geométrica del
  modelo, E12c, que la cara de una dovela ya usa para descartar un tramo de suelo como ruido); una dovela cuya cuerda es una
  arista de la región tiene un solape exacto de 0 y el redondeo no la activa. **El umbral depende de la extensión del
  modelo** (`escala` = el mayor de su ancho y su alto): 10 m → 1e-8 m; 55 m (el caso M-01) → 5,5e-8 m; 200 m → 2e-7 m;
  1000 m → 1e-6 m; 2000 m → 2e-6 m; 5000 m → 5e-6 m. Un solape de 1e-6 m activa la regla en el caso M-01 (55 m) y la deja
  inerte en el mismo caso con 2000 m de ancho (con 1e-5 m activa en ambos); el efecto físico de un solape bajo el umbral es
  el de un tramo de ese espesor con `Δγ = γsat − γ` (en M-01 con 2000 m, 5e-7 m de solape: `ΔFS ≈ −7e-9`). El término relativo
  (≈ 5,7e-14·|ordenada|) solo supera al geométrico lejos del origen (ordenadas ≳ 1e6 m con 55 m de escala). Releer el
  **texto** de un informe (p. ej. la polilínea crítica) para evaluarla como superficie fija da los mismos bits que el valor
  del informe: desde E20s (H-04) el lector JSON del motor (`serde_json` con `float_roundtrip`) lee todo número del documento como
  el `f64` más cercano, igual que `float()` de Python y `JSON.parse` de JavaScript. Antes leía algunos números de 17 cifras con
  1 ULP de error (`14.977293070128331` se leía `14.977293070128333`) y las dovelas diferían en ~1e-14 relativos y el FS en
  ~1e-16, sin relación con esta regla; ya no ocurre. **Franja entre el
  arco y la cuerda:** el rebanador toma la cuerda de la base entre los extremos de la dovela, así que una franja de flecha
  `b²/8R` entre el arco y la cuerda puede cruzar un material que ningún punto medio toca y no activa la regla; es una
  limitación del rebanador, igual de invisible para el peso del análisis estático (`column_stress` recorta en la cuerda), no
  algo propio de esta regla, y su efecto decrece con el número de dovelas (−3,3e-4 en FS al refinar en el caso de la revisión,
  ≈ 9 % del error de discretización a n = 24). Sigue a xslope (*Rapid Drawdown Analysis*, *Unit weights*) y **no representa la
  evolución transitoria real de la saturación**: es un supuesto explícito del usuario, que retiene la distribución de peso
  que tenía la masa con el embalse lleno mientras las presiones caen. El G-5 del EM usa γ = γsat y no verifica por sí solo el
  caso `γsat ≠ γ`. Medido en el G-5 con `unit_weight_sat = 140` (γ = 135) y 12 dovelas: `F₁ 2,2342`, `F₂ 1,5310` y `F₃ 1,4551`
  (con `γsat` bajo la línea de después, la convención anterior del prototipo X57, `F₂ 1,5837` y `F₃ 1,5010`). Oráculo
  (`docs/tools/e20g_oracle_xslope.py`, xslope 1.1.0 armado desde la geometría del EM con la correspondencia de la fila fina
  de E20b §8, γw = 62,4 pcf, R = 209,9, tolerancia 1e-8), comparando **el mismo método** (Bishop con Bishop, Spencer con
  Spencer; el `spencer` del motor es Morgenstern-Price con función constante y da el mismo FS, verificado con
  `--check-constant`). Con 400 dovelas el motor da `F₃ 1,44535` (Bishop) y `1,44671` (Spencer) contra `1,44538` y `1,44665`
  de xslope (−1,9e-5 y +4,4e-5); `F₁ 2,20722` contra `2,20720` (+1,3e-5) y `F₂ 1,51994` contra `1,51993` (+8,8e-6) con
  Bishop, y `F₁ 2,21182` contra `2,21179` (+1,4e-5) y `F₂ 1,52219` contra `1,52218` (+9,3e-6) con Spencer. Control con
  γ = γsat = 135 y 400 dovelas: Bishop `1,43340` contra `1,43335` (+3,7e-5) y Spencer `1,43522` contra `1,43526` (−2,8e-5).
  Con 100 dovelas, γsat = 140: Bishop −6,6e-6 y Spencer +1,3e-4 (γsat = 135: +3,5e-5 y −3,5e-4). Con 12 dovelas la diferencia es
  de discretización (γsat = 140: +4,3e-3 con Bishop y +4,0e-3 con Spencer; γsat = 135: +3,6e-3 y +4,2e-3). La cifra `1,44656`
  que E20g registró como «Spencer» era Morgenstern-Price con la función por omisión (`half_sine`) del motor, otro método
  (con 400 dovelas y γsat = 140, Spencer `1,44671` y `half_sine` `1,44656`). Ninguna fila de `filas_ag2/` declara
  `unit_weight_sat`: las filas no cambian.
- **El diagnóstico de caras del desembalse (E20i §2, E20j):** el aviso `interslice_shear_exceeds_strength` (E13k) de un
  desembalse con Spencer o Morgenstern-Price se evalúa con la etapa que gobierna: línea de la etapa, línea de peso de E20g y
  `u` de la etapa en las caras (`dry` = 0; con B̄ la `u(y)` de E20b §6 en la altura del punto, que es la función única de `u`
  de F10.6 aplicada a un punto de la cara). **Límite no resuelto:** la resistencia no drenada `τff` (G-5 a G-12) se calcula en
  la base de una dovela con sus `σ′c` y `τc` de la etapa 1; no hay una definición respaldada de ella en una cara vertical, y
  el motor no la supone. Cuando una cara cruza un material con `drawdown` en la etapa 2 o 3, el diagnóstico **no se evalúa**:
  el informe lleva la nota informativa `interslice_shear_not_evaluated` y la API `interslice_shear_ratio` devuelve `None`. No
  significa que las caras resistan ni que el FS sea físico; el FS no cambia. El agua libre exterior de la cara sigue la línea
  de la etapa: no se deriva de la regla de `u` interna.
- **Extremos numéricos del desembalse (E20j §2):** `1 − sin φ_r` y `cos φ_r` de G-5/G-6 se calculan con el complemento
  de `φ_r` (sin cancelación hasta el mayor `f64` por debajo de 90°) y G-12 como combinación convexa; el mínimo del recurso no
  traga un `NaN`. Una tensión o resistencia no finita de una etapa hace fallar la superficie con
  `rapid_drawdown_non_finite_strength` (un `c_r` enorme con `φ_r` cerca de 90°); no hay un informe con `null` en las
  resistencias. **En una búsqueda es un error, no un descarte** (E20l §2, como SHANSEP, E16y): una candidata con una
  resistencia no finita (circular, semilla, polilínea del refinamiento o de la etapa global) aborta el análisis con ese código,
  la etapa, la dovela, el campo y la superficie, también si ninguna candidata converge; antes la búsqueda terminaba
  `converged` con parte del dominio sin evaluar (149 de 350 candidatas en el caso de la revisión). Con varias candidatas no
  finitas el mensaje nombra la menor por `(xc, yc, r)` (círculos antes que polilíneas), igual con y sin `parallel`. Límite: un
  modelo con una envolvente extrema cuyas candidatas no finitas son solo una parte de la grilla ya no se puede buscar; hay que
  acotar la grilla (`entry`, `exit`, `max_radius_factor`) o la envolvente. Con resistencias finitas pero enormes (`φ_r = 89,9999995°`, `c_r = 100`: `τff ≈ 1e18`, verificadas contra
  alta precisión) el FS no cabe en el intervalo del solver de Bishop (1000) y la etapa queda `invalid` con el código `m_alpha`,
  sin FS final. El FS de un modelo vecino (`φ_r = 89,999°`) no es el oráculo del mismo modelo.
- **Lo medido del desembalse** (filas `docs/ag/contrato/filas_ag2/`): el ejemplo G-5 del EM da `F₃ = 1,4428` con Bishop
  (publicado 1,44; prototipo X57 a 1e-6; oráculos cSlope WASM con el γw del modelo y xslope 1.1.0 dentro de 0,1 % y 2e-4);
  Slide2 #100 y #101 con B̄ = 1 dan 1,2111 y 1,4172 (publicado 1,212 y 1,417). **No se reproduce** el Pumped Storage #99
  (1,436-1,461 frente a 1,534 del manual; xslope da 1,4627 en el mismo círculo). La rueda `cslope 0.1.0` no es oráculo del
  desembalse (su envolvente de `Kc = 1` no lleva `cos φ′`). La cota «FS del desembalse real ≤ 1,01·FS estático con la línea de
  después» se cumple en los 59 círculos de la malla del USACE (máximo +0,596 %), y el exceso es propio del método (la etapa 3
  compara con las `N′` de la etapa 2), no del motor. Sin el campo `rapid_drawdown` la salida es la de siempre, byte a byte.
- **El sismo pseudoestático no actúa sobre el agua** (E7): ni `kh·V` ni `kv·V`, y tampoco sobre la fuerza `Pw` de la
  grieta. Solo se aplica al peso del suelo, como siempre (y nunca a las cargas). Es lo que hace el oráculo: en V047a con
  `kh = 0,1`, `kv = 0,05` y Spencer, el prototipo sin sismo sobre el agua quedó a +0,02 % de cSlope, y aplicarlo
  habría dado −1,05 % respecto del oráculo con `kh` (X21, pregunta 6). El agua embalsada **no recibe** la inercia sísmica: un análisis que
  la considere sacudida daría otro FS.

### Círculos tangentes al fondo (V096a y V086b)

Hay círculos del oráculo que el motor rechaza con `NoValidSurface: el arco de deslizamiento sale del modelo`, con o sin
grieta, y **no es el redondeo del contacto** de V065. En V096a (fondo en y = −9) y V086b (fondo en y = 0), el círculo de
cSlope pasa por debajo del fondo por 8,35e-7 y 9,76e-7, que es **12 y 33 veces** la tolerancia del motor
(`1e-9·escala`, de 7,0e-8 y 3,0e-8): es el **límite de la búsqueda de cSlope** (1e-6) y no 1 ulp de `xc + r`, como en
V065. Con el fondo 1e-8, 1e-7 y 3e-7 más abajo sigue rechazado; con 1e-6 pasa y queda a 0,022 % (V096a, Bishop) y 0,016 %
(V086b, Bishop) del oráculo. Relajar la tolerancia admitiría círculos que de verdad salen del modelo, así que **no se
toca**. Los checks de V096a y V086b **pasan** (E15j-7), porque la búsqueda de OpenGeoSlide encuentra su propio círculo
válido y no genera ese círculo. Afecta a la fila diferencial **D39 fija** (Bishop y Spencer: el círculo de cSlope pasa
9,2e-7 bajo el fondo), que el informe marca «explicado (E15f, E15j-7)»: no cuenta como OK ni como falla, y la
tolerancia sigue intacta.

Lo que sí cambió con la masa truncada: V086b con grieta automática y el fondo original (el círculo queda 7,8e-5 sobre el
fondo) ahora es válido (0,9666 frente a 0,96646 del oráculo), porque las comprobaciones de los extremos se aplican a la
masa truncada y no al arco completo.

Los problemas de cSlope con grieta de tracción o agua embalsada que el importador no convierte, y los 6 checks
retenidos, están en [`verification/pending/F3G/INDEX.md`](../verification/pending/F3G/INDEX.md), con el motivo de cada
uno; los otros 31 casos (80 checks) están promovidos a `verification/cases/`.

## Pilotes de Ito-Matsui (E15i): qué hace y qué no

Un `pile` con `lateral_pressure` ([formato](formato-ogs-json.md#pilotes-con-presión-de-suelo-de-ito-matsui-v05)) calcula
la fuerza del suelo entre pilotes con la fórmula de Ito y Matsui (1975), *Soils and Foundations* 15(4):43-59,
ecuaciones 13, 14 y 23, y la aplica en el cruce con la superficie como cualquier otro refuerzo. En el corpus, los
checks V013b a V013e (Cai y Ugai, 2000) la reproducen, y 28 filas de superficie fija coinciden con cSlope a 0,06 % o
menos en los cinco métodos. **Esto no es el diseño de un pilote:** el límite estructural de
[arriba](#pilotes-y-tablestacas-el-límite-estructural-f48) sigue vigente (empotramiento, flexión, deflexión).

- **Pilotes rígidos y verticales.** La fórmula supone un pilote rígido: no hay deflexión ni reacción del suelo según el
  desplazamiento del pilote. El motor rechaza un pilote inclinado cuando lleva `lateral_pressure`.
- **Deformación plana.** El artículo supone dos superficies plásticas que se forman entre pilotes y presión activa de
  Rankine en el plano AA′; no representa el efecto tridimensional de un pilote aislado.
- **Rango de validez: S/D de 2 a 8.** Fuera de él, el motor emite el aviso `ito_matsui_spacing_range`. La crítica
  publicada de Ukritchon y Keawsawasvong (2017), *J. Geotech. Geoenviron. Eng.* 143(9), con análisis límite por
  elementos finitos, encuentra que la solución de Ito y Matsui **sobrestima** la fuerza con S/D pequeño y la
  **subestima** con S/D grande, más cuanto mayor es φ (solo se leyó el resumen). El motor no corrige la fórmula, porque
  los valores publicados que la usan la aplican tal cual: avisa. Con `S/D = 1,5` en el ejemplo del formato, la fuerza
  crece tanto que el FS de Bishop pasa de 1,4373 (S/D = 3) a 3,2864.
- **Piso de φ = 0 que no viene del artículo.** El motor toma `A = max(A_cφ, A_φ=0)`, la regla de cSlope y de XSLOPE,
  para que la fuerza no baje al subir φ. Solo actúa con S/D ≥ 8 (por ejemplo, S/D = 10 con φ ≤ 9,85°). Se documenta como
  una decisión de esos programas, no como parte de la fórmula original.
- **Con φ = 0 o un material `undrained`** se usa la ecuación 23 con la tensión **total** `σv`, porque los parámetros no
  drenados son de tensión total. Con Mohr-Coulomb de φ < 0,01° pasa lo mismo.
- **Las cargas de superficie no entran en `σv`.** Ni `udl` ni `line` suman a la sobrecarga del pilote, como en cSlope. Una
  sobrecarga en la corona **no** aumenta la presión que calcula la fórmula, aunque sí carga la masa que desliza.
- **`ru` tiene precedencia sobre la piezométrica en `σ′v` (E15l-12, R12A-06).** En un material con `ru`,
  `σ′v = σv − ru·σ_suelo`, **sin** restar la `u` de la piezométrica; sin `ru`, `σ′v = σv − u`. Es la misma precedencia
  del rebanado, del arrancamiento `interface` y del conversor a cSlope. `σv` toma `γ` o `γsat` como lo hace el cortador
  para ese material y suma el agua embalsada. Es una regla distinta de la del cuerpo de las dovelas, donde
  `u = ru·(W + V)/b` (E15c): en un modelo con `ru` y un pilote de Ito-Matsui, las dos cuentas coexisten y no se comparan
  entre sí. Antes de E15l-12, la presión restaba las dos (`σ′v = σv − u − ru·σ_suelo`) y, con `ru` y piezométrica, quedaba
  por debajo de cSlope: en la fila X22-S16 (`ru` = 0,2 y piezométrica), de −1,88 % a −1,97 % en el FS y −10,2 % en la fuerza por
  metro. Ahora, la diferencia es de 0,026 % o menos en el FS (0,0185 % en Bishop) y de 0,041 % en la fuerza.
- **Un perfil de presión que desborda se rechaza (E15l-11, R12A-02).** Las ecuaciones 13 y 14 desbordan cuando S/D se
  acerca a 1 (más cuanto mayor es φ). Si un nodo del perfil (`p`, `F` o `Q`) no es finito, el análisis termina antes de
  resolver con `InvalidModel: reinforcements[i].lateral_pressure: la presión de Ito-Matsui no es finita con S/D = … y φ = …°
  (las ecuaciones 13 y 14 desbordan cuando S/D se acerca a 1); aumente spacing`. La salida nunca lleva `NaN` ni `∞`. Antes, con
  φ = 35°, S/D = 1,00125 y `capacity` (`docs/fase3/r12/repro/a02_fixed.json`), los cuatro métodos fallaban (Bishop `invalid` y
  los demás `not_converged`). El aviso `ito_matsui_spacing_range` ya salía con S/D < 2.
- **El agua actúa por las dos caras del pilote**: no empuja. Entra solo en `σ′v` (γ′ bajo la piezométrica) y el agua
  embalsada sobre el terreno suma su peso a `σv`.
- **Es una estimación por capas.** Se integra con la regla del punto medio y un paso de 0,05 m en el material, `c` y φ de
  cada punto; no hay un análisis de interacción suelo-estructura. Con un paso de 0,002 m el FS cambia 1,7e-3 % o menos
  (X22).
- **La `capacity` es un tope, no una comprobación.** `min(∫p dz, shear, moment/L_m)` por pilote: el motor reduce la fuerza
  al límite que usted declara y lo informa en `governs`, pero no verifica el perfil, la armadura ni el momento de
  fluencia. `L_m` es el brazo de la resultante de la presión, no una distribución de momentos en el pilote.
- **Con `centroid`, la posición de la fuerza** (a `L_m` sobre el cruce) es la de cSlope y de Cai y Ugai (2000); con
  Janbu, que no tiene ecuación de momentos, la posición no cambia el FS.
- **Un pilote que no cruza la superficie no aplica fuerza**, como cualquier refuerzo. Si el círculo crítico sale justo en
  la cabeza del pilote (un cruce en el extremo no cuenta), el pilote no aparece en el resultado: es lo que mide X22 en
  V013b con el círculo crítico de cSlope.
- **Con refuerzos, la búsqueda circular puede esquivar el pilote** ([más arriba](#la-búsqueda-con-refuerzos-tiene-discontinuidades)).

## Hoek-Brown, SHANSEP y búsqueda no circular (formato v0.6): qué hace y qué no

Las tres capacidades del bloque F3B ([formato](formato-ogs-json.md#hoek-brown-shansep-y-búsqueda-no-circular-v06)) con
sus límites. Las cifras salen de las filas de aceptación y de la batería diferencial
([Verificación](verificacion.md#hoek-brown-shansep-y-búsqueda-no-circular-v06)). **Un modelo sin campos v0.6 da la misma
salida, byte a byte, que la 0.4.0** (con la versión del motor normalizada): esta sección no cambia nada de lo anterior.

### Hoek-Brown: envolvente completa, costo y no convergencia (v0.6)

- **En bajo confinamiento, la regla del producto no es la de cSlope.** Para `σ′n ≤ sn(0)`, cSlope toma la tangente de
  σ3 = 0 (una sola recta, que queda sobre la envolvente cóncava y da resistencia incluso en tracción: 9,5 kPa con
  `σ′n = −0,88 kPa`). OpenGeoSlide toma la tangente de la **misma envolvente** en el punto con σ3 en (σt, 0], y no da
  resistencia con `σ′n ≤ σt` (la envolvente completa, F6.8). La diferencia es **siempre conservadora**: el FS del motor
  queda igual o menor que el de cSlope. Crece con las dovelas en bajo confinamiento, en círculo fijo y en los cinco métodos
  (X28, cSlope 0.1.0 contra el prototipo de la envolvente completa):

  | Modelo | Dovelas en bajo confinamiento | Diferencia con cSlope |
  |---|---:|---|
  | X25 | 0 a 1 | de −0,005 % a +0,005 % |
  | HAM1 (Hammah et al., 2005) | 3 a 4 | de −0,084 % a −0,262 % |
  | SA (3 bancos, 60°) | 2 a 4 | de −0,054 % a −0,148 % |
  | SB (2 bancos, 70°) | 10 a 12 | de −0,628 % a **−2,880 %** |

  El máximo es **−2,9 %**: Janbu simplificado, −2,878 %, y Janbu corregido, −2,880 %, en SB. En la batería diferencial
  F3B, la mayor diferencia en círculo fijo es −2,57 % (F3B-HB-04, Bishop). Con la regla de cSlope, el motor reproduce a
  cSlope a 0,0018 % a 0,0716 % en las 33 filas de compatibilidad (regla solo para los tests, `#[cfg(test)]`, E16t).
  - **Spencer y Morgenstern-Price en SB.** Con la regla de cSlope no hay raíz de λ (cSlope da `not_converged`); con la
    envolvente completa sí convergen. La batería lo marca «explicado (E16t)» y no lo usa como referencia.
  - Revise siempre la nota `hoek_brown_low_confinement`: indica que parte de la base trabaja en tracción o con muy poco
    esfuerzo, y que la presión de poros o una grieta pueden estar gobernando el resultado.
- **Aviso de Hoek (1994) sobre la tangente.** Según Hoek et al. (2002, p. 3), Hoek (1994) advirtió que la cohesión
  determinada con una tangente a la envolvente curva de Mohr es un valor de **cota superior y puede dar resultados
  optimistas** en cálculos de estabilidad; propone, en su lugar, un ajuste lineal por mínimos cuadrados. OpenGeoSlide
  usa la tangente instantánea en el σ′n de cada dovela, como cSlope, OGR y SLOPE/W, no el ajuste lineal. La Ayuda lo repite.
- **El factor D es un dato suyo.** Hoek et al. (2002, §7) advierten que D = 0 da propiedades demasiado optimistas en minas
  a cielo abierto. En el rajo SA, Bishop pasa de 1,1804 con D = 0,7 a 2,0215 con D = 0.
- **σci en la unidad del modelo.** `ucs` va en kPa (o psf); escribir en kPa un valor en MPa baja la resistencia 1000 veces:
  X25 §5.2 midió FS 0,2839 con σci = 30 «kPa» frente a 1,8028 con 5000 kPa, sin aviso del motor. La web advierte con σci
  menor que 1000 kPa o mayor que 300 000 kPa, pero el motor no los rechaza.
- **El costo.** El lazo por dovela resuelve el método varias veces por superficie: en el rajo SA, de 11 a 13 pasadas por
  método en el círculo fijo. **Una búsqueda Bishop con Hoek-Brown tarda unas 12 a 14 veces lo que con Mohr-Coulomb**
  (E16w; antes de R15 eran unas 50 veces). Medido con `ogs analyze` del binario de esta rama (mejor de 5 corridas, un hilo,
  solo Bishop, búsqueda por defecto): F3B-HB-01 (SA, 18 688 candidatos evaluados) **1,78 s** frente a 0,130 s de un
  Mohr-Coulomb de c 50 kPa y φ 35° (13,7 veces) y F3B-HB-02 (SB) **1,18 s** frente a 0,097 s (12,1 veces); el cociente
  cambia con el modelo y con la malla. R15-M2 midió, antes y después del Newton salvaguardado, 8,16 s y 5,33 s, y 1,79 s y
  1,18 s en serie, y 0,52 s y 0,35 s, y 0,13 s y 0,09 s con `parallel`. Con varios métodos el tiempo se suma (Bishop y Spencer
  juntos en F3B-HB-01, 5,3 s; en el navegador, con WASM monohilo, la búsqueda de F3B-HB-01 con 4 métodos tarda unos 20 s, frente
  a 36 s antes de E16w). Reduzca la malla (`n_entry`, `n_exit`, `n_radius`) para explorar y use la malla fina al final.
- **No convergencia.** Con w = 0,5, el lazo converge en 10 a 17 pasadas en los modelos medidos (de 16 a 17 en
  `X28-R-SB-RU03`). Si llegara a 50 pasadas sin que `|ΔF| ≤ 1e-6·|F|`, el resultado es `not_converged` con
  `hoek_brown_not_converged` y **`fos` `null`**, sin el F de la última pasada, y la nota `hoek_brown_low_confinement` se
  conserva si corresponde; en una búsqueda, ese candidato se descarta, como en cSlope. Sin el promedio (w = 1), el lazo cicla
  en SB con Bishop y Janbu. Ningún modelo medido (X28 y la batería F3B) llegó al máximo.
- **Una base sin resistencia ya no deja el modelo `X28-R-SB-RU03` sin FS (E16w).** Con `σ′n ≤ σt` la base no resiste. En el
  modelo SB con `ru` = 0,3 (un círculo fijo), el arranque anterior de F6.8 dejaba 11 dovelas empinadas en (0, 0), y la dovela
  39 (α = 78,6°) con `m_α` = 0,197 < 0,2: Bishop daba `invalid` y los demás métodos, `not_converged`. Con el arranque
  `σ′n₀ = max(0, (W/b)·cos²α − u)` los cinco métodos **convergen**, en 16 o 17 pasadas
  (`ogs analyze crates/ogs-core/tests/data/f3b/r15/hb/hb_sb_ru03.json`):

  | Método | Motor | cSlope | Diferencia |
  |---|---:|---:|---:|
  | Bishop | 0,886886 | 0,961808 | −7,8 % |
  | Spencer y Morgenstern-Price | 0,943003 | 1,010265 | −6,7 % |
  | Janbu simplificado | 0,727964 | 0,873700 | −16,7 % |
  | Janbu corregido | 0,761333 | 0,913764 | −16,7 % |

  Todos quedan **bajo cSlope**, y es la regla de la envolvente completa: con la regla de cSlope (solo en los tests), la misma
  fila coincide a +0,0716 % en Bishop. Las notas son `truncated_driving_mass`, `negative_effective_normal_major` y
  `hoek_brown_low_confinement`: con tanta base sin resistencia, revise la presión de poros antes que el material. Con el mismo
  `ru` en X25, Bishop da 0,9057 frente a 0,9059 de cSlope. Donde el arranque anterior convergía, el FS no cambia más que la
  tolerancia del lazo (las 20 filas del producto y las 33 de compatibilidad no se movieron).
- **El FS que acompaña a un Bishop `invalid` no es válido (precedente de la v0.4; no cambia).** Un resultado `invalid`
  (por ejemplo, `m_alpha`, §4.2) puede traer un `fos` numérico: con el arranque anterior de `X28-R-SB-RU03`, el informe de
  Bishop decía `invalid` con `fos` 0,018855. Ese número **no es un factor de seguridad**, aunque el campo no esté vacío:
  lea el `status` y el aviso, no el `fos`. No es «no hay FS»: hay un número, y no vale.
- **Los (c, tan φ) reportados son los de la última pasada, no la tangente en σ′n de la solución final (R15A-07).** En
  `slices[].cohesion` y `slices[].tan_phi` están los valores con los que se calculó la última solución (F6.8); el lazo
  promedia con w = 0,5 el valor siguiente, así que la tangente evaluada en el σ′n final difiere de ellos en ~0,1 %. Una
  cohesión grande en una dovela con σ′n cerca de σt es el intercepto de una tangente casi vertical (c = τ − σ′n·tan φ, con
  tan φ grande) y **no** cambia τ en ese σ′n: compare las resistencias τ, no c y φ por separado.
- **Parámetros del criterio.** Solo GSI, mi, D y σci. No hay `mb`, `s` ni `a` directos (cSlope los admite), ni el ajuste lineal
  de Hoek et al. (2002, ecs. 12 y 13), que cSlope tampoco implementa.
- **Sin oráculo para el caso publicado completo.** HAM1 (Hammah et al., 2005, ejemplo 1) usa una **geometría reconstruida** del
  tutorial de XSLOPE, con la cimentación y γ como supuestos escritos en el caso: por eso su tolerancia es de 0,5 % y no se
  compara con la última cifra. El motor da Bishop 1,1502 (publicado 1,153; −0,24 %) y Spencer 1,1521 (1,152; +0,005 %), dentro de
  0,5 %. El ejemplo 2 de Hammah et al. **no** se reprodujo (X23 §3.2: con su capa de Mohr-Coulomb inferida, cSlope da 1,028 frente al 0,963 publicado, +6,7 %; sin resolver).
- **Con Hoek-Brown no se admite** la grieta con profundidad automática ni un pilote de Ito-Matsui
  ([combinaciones](#combinaciones-no-admitidas-v06)).

### SHANSEP (v0.6)

- **Sin `aboveWater`, y por eso V105a está retenido.** cSlope permite, en un material SHANSEP, cambiar el modelo sobre el
  nivel del agua (`aboveWater`). El formato v0.6 no lo tiene. V105a (Commercial program J) lo usa: sin él, el motor da Bishop
  1,2524 frente al publicado 1,285 (−2,54 %, fuera de la tolerancia del caso), y cSlope con `aboveWater`, 1,2851. El check está en
  `verification/pending/F3B/HOLD.json`, sin sustituir `aboveWater` por otra cosa. También quedan fuera del formato: `su_min`,
  `yield_stress`, `su_by_stress`, `anisotropy`, `yield_from_earlier_stage` y `b_bar`.
- **φ = 0.** SHANSEP es una resistencia **no drenada** normalizada: la dovela no tiene fricción (`tan φ = 0`) y `ru` y la
  piezométrica solo entran en σ′v, no en la resistencia directamente. No describe una arcilla drenada ni una roca.
- **El sismo no entra en σ′v** (E16o). Con `kh` y `kv`, Su queda idéntico dovela por dovela (diferencia 0,0 en el oráculo):
  el sismo actúa solo en las fuerzas de los métodos. Si usted espera que `kv` reduzca la resistencia por el menor esfuerzo
  vertical, el modelo no lo hace.
- **σ′v ≤ 0.** La dovela tiene Su = 0 (sin evaluar el OCR) y el motor emite `shansep_nonpositive_stress`, una vez por método. Con
  entradas válidas solo ocurre **bajo el agua con `unit_weight` menor que γw y sin `unit_weight_sat`**. Es un dato mal
  declarado: en el ejemplo del formato, con `unit_weight` 8, Bishop baja de 0,7798 a 0,7660 y aparece
  `negative_effective_normal_major`.
- **Círculos muy anchos y poco profundos.** Con OCR 1 en un perfil normalmente consolidado, Su es proporcional a σ′v y el
  mínimo es un círculo muy ancho y poco profundo: en V047a, cuyo suelo tiene 15 m de espesor, r ≈ 257 m y FS 0,6250 (el oráculo da el mismo). La búsqueda no lo avisa, porque no hay un umbral medido que lo distinga. Si su perfil es normalmente
  consolidado y la superficie crítica sale mucho más extensa que el talud, fije `search.min_width` y las ventanas de entrada y
  salida, y revise si ese mecanismo es el que le interesa.
- **POP sin cociente (E16y).** Con `pop`, Su es `ratio·σ′v^(1−m)·(σ′v + pop)^m` para σ′v > 0: la misma expresión de F6.9 sin
  dividir por σ′v, de modo que un POP enorme con σ′v pequeña no desborda en el cociente. Con σ′v ≤ 0 sigue valiendo Su = 0 y
  la nota `shansep_nonpositive_stress`.
- **Una resistencia no finita es un error (E16y, R15C-01).** Si Su (en la base o en una cara) o la cohesión equivalente
  no son finitas, el análisis termina con `InvalidModel: la resistencia SHANSEP del material '<id>' no es finita (revise
  shansep.ocr, pop u ocr_by_elevation)`, con el id del material y código de salida 2. Con la superficie fija y con la
  búsqueda: en esta, el evaluador guarda el error de finitud y el análisis termina con él, en lugar de descartar el
  candidato en silencio, y nombra el material de menor índice, para que el mensaje no dependa de `parallel`. Antes, un `ocr` de 1e308 salía con código 0, 240 `"cohesion": null` en las dovelas y ningún FS convergido,
  con un motivo (`m_alpha`) que engañaba. Un `pop` enorme cuya Su sigue siendo finita no se rechaza.
- **Las caras de las dovelas** usan la columna de suelo (`∫ Su(σ′v(z)) dz`), como los demás materiales, y desde E16y
  (también en Hoek-Brown) **suman el peso del agua embalsada**, `γw·máx(0, piezométrica − cota)`, a σv(z), porque u(z) ya
  cuenta esa columna de agua. El oráculo no emite el aviso `interslice_shear_exceeds_strength` en V047a, así que se prueba con
  una identidad (OCR constante en una capa seca), no con una cifra del oráculo.
- **Arquímedes en las caras, no en el FS (E16y).** Una capa seca con γ′ y la misma capa sumergida con γ, γw y el embalse dan
  la misma **capacidad de cara** (`∫ τ dz`), cara por cara, a 5,6e-16 con SHANSEP y 5,1e-16 con Hoek-Brown (51 caras; el
  test pide 1e-9). **El FS de equilibrio límite no es invariante:** la formulación en tensiones totales reparte distinto las
  fuerzas entre dovelas. En el mismo modelo, Spencer da 1,281109 en seco y 1,282972 sumergido (+0,15 %), y con un material
  Mohr-Coulomb no drenado (c = 15 kPa, φ = 0) el coordinador midió el mismo +0,15 % (1,765726 y 1,768293): no es un defecto
  de SHANSEP. **El aviso `interslice_shear_exceeds_strength` puede seguir saliendo en el caso sumergido** (en las caras 1
  a 7 de ese modelo) aunque la capacidad de cara sea igual: X = λ·f·E, con E total, crece con el agua (en la cara 1, de
  0,276 en seco a 1,882 sumergido, frente a una capacidad de 0,1686 en los dos). Revise la cifra de X y de la capacidad antes
  de descartar el aviso.
- **Con SHANSEP no se admite** la grieta con profundidad automática ni un pilote de Ito-Matsui.

### Búsqueda no circular (v0.6)

- **Puede llevar a la rama de tracción de E12e, y quedar bajo el publicado (V002 y E16u).** En materiales con una capa débil, la
  polilínea puede entrar a una rama con tracción, donde la selección de raíz de Spencer y Morgenstern-Price (E12e: la raíz
  admisible de menor F) da un FS bajo. Se reconoce porque aparecen **juntas** las notas `negative_lambda` y
  `negative_effective_normal_major`. V002 da **0,3864 frente a 0,414** publicado (−6,66 %, con una tolerancia de 2,12 %): el
  círculo de la semilla ya da 0,4020. **cSlope evalúa esa misma polilínea en 0,4152**, dentro de la banda publicada, y la
  óptima de cSlope es 0,4110: la diferencia de 7 % no es del algoritmo no circular, sino de la selección de raíz, la
  limitación conocida de R5-05 ([más abajo](#limitaciones-numéricas-conocidas-del-motor)). Se mantiene E12e por conservadora.
  **Qué hacer:** compare con Bishop circular (que no tiene λ) y revise N′ por dovela: si hay tracción en la base, el FS de
  Spencer o de Morgenstern-Price no es fiable.
- **§4.2 (`m_α`): el FS de la búsqueda puede quedar sobre el de cSlope, pero ya no en HB-06.** El motor descarta las
  superficies con `m_α < min_m_alpha` (0,2), que cSlope acepta con el aviso `steep-entry-tension` (un FS poco fiable según su
  propia cuenta). En bancos empinados esto sigue importando: **en un banco empinado, un FS por encima del de cSlope no es
  necesariamente del lado inseguro**; revise la superficie y fije un `min_m_alpha` que usted pueda justificar. La batería lo
  marca «explicado (§4.2: m_α)» solo si ogs declara inválido por `m_alpha` el círculo crítico de cSlope, cSlope lo marca con
  `steep-entry-tension` y, además, `FS_ogs ≤ 1,05·FS_cSlope` (E16z); por encima de esa cota es `FALLA`. **F3B-HB-06 (Bishop,
  banco de 70°) ya no es un caso de §4.2:** hasta R15 daba 0,5373 frente a 0,5279 de cSlope (+1,78 %) y se explicaba por el
  círculo de cSlope, que entra a 87° y ogs rechaza por `m_alpha`; con el arranque `max(0, ·)` del lazo (E16w), la búsqueda de
  ogs da **0,5244** (−0,66 % frente a cSlope) y pasa a OK. La causa real del 0,5373 era el arranque del lazo, no solo el
  `m_α` del círculo de cSlope. Hoy la batería F3B tiene **41 OK y 1 explicado (E16t)**, y ninguna fila explicada por §4.2.
- **Sin Bishop.** El FS de Bishop en una superficie no circular depende de un eje de momentos sin significado físico; con
  `non_circular`, Bishop es un error y la web lo deshabilita. Compare con la búsqueda circular de Bishop aparte.
- **Un mínimo local, no el global.** Es una variación alterna desde 3 círculos (por defecto) con un presupuesto de 1500
  evaluaciones por semilla: la polilínea final depende de las semillas y de `max_vertices`. En V001, con 1 semilla y 9 vértices,
  Spencer da 1,3927; con 3 y 17, 1,3855, y con 3 y 33 (el valor por defecto), 1,3839. Con 10 semillas da lo mismo que con 3.
  **No hay pulido final** (X29 §5: cSlope lo usa y cuesta 3,6 veces más).
- **El costo.** La etapa no circular evalúa a lo sumo `seeds × 1500` candidatos por método, y suma el tiempo de la búsqueda
  circular. Con los extremos de E16x cuesta **de 2,3 a 3,1 veces** la búsqueda circular sola (V001 2,3, V034a 2,4 y V036a
  3,1, R15-M3); en esta máquina, con V001, V034a y V036a, medí 2,32, 2,52 y 3,14 veces (mejor de 5 corridas, un método), y de
  1,75 (V002) a 3,14 en las diez búsquedas de X29. Es una meta (≤ 4), no un gate.
- **Los extremos de la conversión (E16x, R15A-02).** Los extremos de la polilínea de partida salen del tramo que analiza el
  slicer para el círculo (la masa deslizante, sin el lente que se descarta bajo el pie), no de los cruces extremos del
  círculo. Antes, cuando el círculo roza el terreno en el pie, la cuerda salía sobre el terreno y la semilla era
  inadmisible: **en 14 de 16 taludes homogéneos** de 10 m y 45° la etapa no circular no evaluaba nada (`evaluated` = 0) y el
  resultado era el círculo, sin aviso. Ahora **los 16 refinan** (3000 a 4500 evaluaciones, FS no circular ≤ el del círculo). Las
  ventanas de entrada y salida se aceptan con una holgura de `máx(tol, 1e-6·ancho)`, y las tolerancias tienen la escala del
  modelo (un modelo ×1e-3, ×1e-5 o ×1e5 da las mismas semillas y el mismo FS).
- **`non_circular_not_refined` (E16x).** Si, aun así, ninguna polilínea es admisible (`evaluated` = 0), el resultado es el
  círculo de la búsqueda circular y el motor lo dice, una vez por método, con la nota informativa «La búsqueda no circular no
  encontró ninguna polilínea admisible: el resultado es el círculo de la búsqueda circular». Pasa, por ejemplo, con la
  salida del círculo bajo el banco (`berm_exit_below_bench.json`: Spencer 1,1195, el círculo, con `truncated_driving_mass`).
  No es un error, pero **no pida más de la búsqueda de lo que hizo**: revise las ventanas y la geometría.
- **Un banco con capa débil queda +2,87 % sobre cSlope, y eso está explicado.** En `steep_bench.json` (Spencer), el círculo da
  1,9177 y la polilínea, 1,9093 (3001 evaluaciones); cSlope da 1,8560. La referencia de cSlope viene de un círculo crítico con
  `converged: false` (brecha 0,0084), el motor no tiene raíz de λ en esa superficie y, sobre la polilínea del motor, los dos
  evaluadores coinciden a 1e-8 (1,90928617 frente a 1,90928616): no es una fila de la banda 1,01·cSlope.
- **La curvatura convexa acumulada (R15A-08a).** La regla de concavidad (cada tramo se inclina a lo sumo 1° más que el
  anterior) es la **regla por vértice de cSlope**, y se mantiene por contrato, pero no acota la curvatura total: muchos
  quiebres de hasta 1° pueden sumar un giro convexo invertido de varios grados (hasta unos 31° en 33 vértices) y dejar un
  tramo muy empinado en el pie. La revisión R15 lo midió en una berma sobre una capa débil fina: 4,82° acumulados en 7 quiebres,
  con un tramo a −66,98° (FS 1,1008). Si la superficie crítica de su búsqueda tiene muchos quiebres convexos o un tramo
  extremo muy empinado, revísela cinemáticamente; no hay una cota sobre la curvatura acumulada.
- **La regla de concavidad** (cada tramo se inclina a lo sumo 1° más que el anterior) es la del código de cSlope, no la de
  su comentario (X29 §3), y vale solo para los candidatos de la búsqueda: una superficie con curvatura invertida de más de
  1° entre dos tramos no puede ser la crítica de la búsqueda, aunque usted sí puede fijarla como polilínea.
- **`non_circular_large_change`.** Si el FS baja más de 15 % respecto del mejor círculo (el criterio de SLOPE/W), el motor lo
  avisa: puede ser un mecanismo real (V050b, con una capa débil: 1,5117 → 1,2388, −18,05 %) o una superficie con una geometría
  que conviene revisar.
- **Determinismo.** La búsqueda no circular no usa aleatoriedad: el resultado es el mismo en dos corridas y con o sin la
  característica `parallel` del motor. **Desde la v0.9 sí hay muestreo** (análisis probabilístico): con la misma `seed` y el
  mismo `samples`, la salida es la misma, con o sin `parallel` ([sección del análisis probabilístico](#análisis-probabilístico-formato-v09-qué-hace-y-qué-no)). La búsqueda circular de cSlope, en cambio, es estocástica (V085 ×4, [Verificación](verificacion.md)).
- **Retenidos de F3B** (`verification/pending/F3B/HOLD.json`): V105a (SHANSEP, arriba), V002 (búsqueda no circular, E16u, arriba) y V009c (aviso `interslice_shear_exceeds_strength`, E13k).

### Barrido de λ de Morgenstern-Price sobre el bloque de suelo (MB-E36)

- **Qué se promedia.** El barrido de λ de Spencer y de Morgenstern-Price es sobre `λ·f̄ ∈ [−0,5; 1,5]`, con paso `0,05/f̄`
  (E13d), y `f̄` es el promedio de `f` **sobre las fronteras interiores del bloque de suelo**: las mismas que definen ξ
  (E13j-1), sin las caras de las dovelas aéreas de los extremos del arco (E7a), donde `f ≈ 0`. Hasta la v0.7.0 el promedio
  incluía esas caras y `f̄` quedaba diluido; el rango de λ se ensanchaba en la misma proporción. Con Spencer (`f ≡ 1`) no
  hay cambio, bit a bit; en las superficies sin dovelas aéreas, tampoco.
- **Qué causaba.** En la búsqueda circular fina (`n ≥ 90`) del berlinés FHWA (franja rígida de c′ = 5000 kPa y un anclaje que
  cruza una masa de 1,1 m), `f̄` bajaba de 0,665 a 0,086 y el barrido llegaba a λ = −5,8: Morgenstern-Price devolvía
  **FS = 0,5657 `converged`** frente a 1,5626 de Bishop. Era una raíz sin masa física (λ = −3,2, 8 de 55 dovelas con
  suelo, |E| hasta 181·ΣW, N′ < 0 en 7 de 8). Con `n = 90` ahora da **1,5826** (Bishop 1,5626, +1,3 %), y la superficie
  de aquella raíz queda `not_converged` con `no_lambda_root`, que la búsqueda descarta con su filtro de siempre (`converged`
  y FS > 0). Detalle y alcance: [`docs/reviews/X36_MP.md`](reviews/X36_MP.md). Los resultados de Morgenstern-Price de
  motores anteriores con `n ≥ 90` en un modelo con franja rígida y anclajes no deben usarse en una comparación «a
  resolución comparable» (MB-E33.8).
- **Qué sigue pasando.** Una superficie con **muy poca masa** y fuerzas de anclaje o de franja que dominan el equilibrio
  puede quedar **sin raíz** de λ (`no_lambda_root`, `not_converged`, sin FS): es lo esperado, no un defecto, y en una
  búsqueda la superficie se descarta. Con una superficie fija, compare con Bishop o con Spencer y revise la masa y la
  posición del anclaje.
- **Lo que no cambia.** No hay regla ni código nuevos. No se agrega la guarda de tracción (`negative_lambda` y
  `negative_effective_normal_major`) a la búsqueda circular: sigue vigente la decisión R5-05 (E12e) y su limitación
  ([más abajo](#limitaciones-numéricas-conocidas-del-motor)). `f_máx` (E13l-4, solo la segunda pasada de `data_points`)
  tampoco cambia: el contrato lo define como la normalización de la función del usuario, no como un promedio de la masa.
- **Efecto sobre las cifras publicadas.** Una superficie con dovelas aéreas en los extremos, cuya raíz está dentro del
  rango nuevo, da la misma raíz con otro punto de partida de Brent: la diferencia es del orden del paro de Brent (D09 con
  media seno, 8e-9 en términos relativos), muy por debajo de la tolerancia de los casos de verificación.

### Contacto entre materiales con Hoek-Brown o SHANSEP (E16v)

Cuando el punto medio de la base de una dovela cae sobre un contacto entre dos materiales, el motor toma el **más débil**
(E13l-5, [formato](formato-ogs-json.md#polilínea-fija)). Hasta R15 la comparación usaba una resistencia que vale (0, 0)
para `hoek_brown` y `shansep`, y en un contacto con uno de esos materiales ganaba siempre el material nuevo, aunque fuera el
más resistente: una superficie que corre por el techo de una capa débil se analizaba en la roca fuerte, **del lado
inseguro**. Se compara la resistencia real, con `σ′n = máx(0, σv·cos²α − u)`: con Hoek-Brown, `τ(σ′n)` de la envolvente
completa; con SHANSEP, Su con el σ′v de la columna. Desde E16aa, `σv` incluye el suelo, el embalse y las cargas verticales,
sin el sismo, para todas las leyes; es una corrección deliberada frente a la v0.4.0: en un contacto lineal bajo embalse,
Spencer pasa de 1,0591 a 0,7356; en la versión integrada previa, con UDL y SHANSEP, de 1,4222 a 1,0615. Con empate se conserva el material de arriba.
**Limitación de la comparación estática (E16ac).** La elección del material usa σv sin el coeficiente sísmico
vertical `kv` y antes de aplicar los refuerzos. Con `kv = +0,5` y `−0,5` se midieron, respectivamente, FS 1,78 % y
0,66 % mayores que en el lado débil; con un anclaje activo casi vertical de 3000 kN/m, 20,88 % mayor. Para evitar esta
limitación, desplace la polilínea 1 mm hacia el lado débil; no se modifica el motor en la versión 0.5.0.

Medido con Spencer y una polilínea seca por el contacto
horizontal (`crates/ogs-core/tests/data/f3b/r15/contact/`):

| Contacto | Encima | Sobre el contacto, antes | Sobre el contacto, ahora | Debajo |
|---|---:|---:|---:|---:|
| MC débil sobre HB fuerte | 1,2342 | **18,036** | **1,2342** | 18,0761 |
| MC débil sobre SHANSEP fuerte | 1,2342 | **8,3083** | **1,2342** | 8,3101 |
| SHANSEP fuerte sobre MC débil | 13,4299 | 13,4306 | **6,3363** | 6,3357 |

El FS de la superficie que corre por el contacto es el de la capa débil (diferencia ≤ 0,5 % en las seis combinaciones MC,
HB y SHANSEP; la de SHANSEP sobre MC, 0,009 %). Con una roca fuerte de Hoek-Brown sobre una capa débil, Spencer puede no
hallar raíz de λ (`no_lambda_root`) sobre el contacto y debajo de él; Janbu simplificado da 8,8021 y 8,8009 (0,014 %), y
8,4064 y 8,4046 (0,022 %) con la capa débil también de Hoek-Brown (`f3b_r15_contact.rs`).

### Combinaciones no admitidas (v0.6)

El motor rechaza, con `InvalidModel`, antes de cortar dovelas (F6.5):

- **Bishop con `analysis.search.non_circular`.**
- **Grieta con `depth: "auto"` y un material `hoek_brown` o `shansep`:** la profundidad de Rankine necesita c y φ fijos. La
  profundidad fija sí se admite.
- **Ito-Matsui (`lateral_pressure`) con un material `hoek_brown` o `shansep`:** la fórmula necesita c y φ fijos.

Los mensajes exactos están en el [formato](formato-ogs-json.md#combinaciones-no-admitidas-v06). El esquema no las rechaza (E16n):
relacionan dos partes del documento.

## Búsqueda global no circular (formato v0.7): qué hace y qué no

La v0.7 agrega `analysis.search.non_circular.global` ([formato](formato-ogs-json.md#v07-búsqueda-global-no-circular)). Genera
superficies no circulares propias (un bloque sobre una capa débil o un recocido simulado), refina la mejor y la pule. **Aún no
está publicada:** la 0.5.1 llega hasta el formato v0.6. Un modelo sin `global` da la misma salida, byte a byte, que la 0.5.1.
Las cifras de abajo son las de [`verification/global/REPORT.md`](../verification/global/REPORT.md).

- **No es una búsqueda exhaustiva ni halla «el» mínimo global.** Evalúa 500 candidatos admisibles por defecto (de 50 a 2000) y
  refina uno. El resultado depende de la semilla: en V053, con las semillas 0 a 47, el FS va de 1,0029 a 1,0239 (mediana
  1,0077), y en S2, de 0,7416 a 0,8051 (mediana 0,7611). Las 48 caen dentro de la banda publicada de V053 (≤ 1,0453), y la
  búsqueda de cSlope da 1,0061 y 0,7156. Con la misma semilla, el resultado es el mismo. **Más candidatos no garantizan un FS
  menor:** con 100 candidatos, V053 da 1,0079.
- **El resultado nunca empeora.** El refinamiento de la v0.6 se calcula siempre, sin cambios, y la etapa global solo lo
  reemplaza si da un FS estrictamente menor y su superficie es elegible. En 57 resultados de la batería, ninguno quedó sobre su
  FS sin `global`, y `global` ganó en 21. Con el recocido, en los 24 taludes homogéneos, la mejora es pequeña (hasta 0,14 %).
- **No se ofrece con Bishop.** Igual que con `non_circular`: el FS de Bishop en una superficie no circular depende de un eje de
  momentos sin significado físico. Con `global` y Bishop, el motor da error y la web deshabilita Bishop.
- **El bloque necesita contactos entre regiones.** Con `algorithm: "auto"`, el motor elige `block` solo si la capa elegida
  tiene aristas de contacto entre regiones. Si no las tiene (un talud homogéneo), o si el bloque no da ningún candidato
  admisible, recurre al `annealing`. Un `block` explícito sin contactos usa las «bases» del modelo y **no** recurre al recocido: si no hay
  candidatos, sale la nota `non_circular_global_no_candidates`.
- **La capa débil se elige con la resistencia efectiva en σ′v = γ·z·(1 − ru).** Compiten Mohr-Coulomb, `undrained`,
  Hoek-Brown y SHANSEP, y `auto` decide por las aristas de la capa elegida. La resistencia se evalúa en una sola profundidad por
  región, la del centroide: el motor no recorre el perfil de la región.
- **Los taludes sin círculo semilla elegible quedan sin etapa global efectiva.** El recocido parte de la polilínea del círculo
  semilla 1, y la guarda debe aceptarla. De los 24 taludes homogéneos del barrido hay tres: TAL-H30-b60-f35-c5
  (`evaluated` = 0, y ya en la v0.6 el refinamiento sale con `non_circular_not_refined`), TAL-H30-b60-f20-c30 y
  TAL-H10-b60-f35-c30 (`evaluated` = 1, porque la guarda rechaza el círculo de partida, que ya tiene tracción en la v0.6). En
  los tres, el resultado es el del refinamiento y el motor emite `non_circular_global_no_candidates`.
- **La guarda de tracción puede dejar sin tomar un FS menor, y lo avisa.** Un candidato con `negative_lambda` o con
  `negative_effective_normal_major` no es elegible. Es una guarda conservadora frente a un FS falso y bajo: en V051, sin ella,
  el generador toma una superficie con 0,630, y cSlope la evalúa en 1,048. Con la guarda, V051 queda en 0,7071 (el publicado
  es 0,707). La contrapartida es que puede rechazar una superficie válida: en el prototipo X37, S2 con el bloque daba λ < 0 aunque
  cSlope la confirmaba a 0,2 %, y la guarda la deja fuera. Cuando la guarda rechaza una superficie con un FS menor que el reportado, en cualquier parte de la
  etapa global (generación, refinamiento o pulido), el motor emite `non_circular_global_tension_rejected`: existe un FS menor
  en la rama con tracción y no se tomó. **El contador `tension_rejected` cuenta solo la generación,** así que la nota puede
  salir con el contador en 0. **Qué hacer:** compare con la búsqueda circular de Bishop y revise N′ por dovela.
- **El refinamiento de la v0.6 conserva su comportamiento con λ < 0** (V002 y E16u, [arriba](#búsqueda-no-circular-v06)). La
  guarda vale solo para las superficies del generador.
- **El costo.** El tiempo con `global` y 500 candidatos fue, frente al circular, de **1,56 veces** (mediana) a **3,81 veces**
  (máximo, V026-nc, a 0,19 del tope de 4) en 55 modelos (nativo, mediana de 3 corridas por modelo). En Chrome real
  (HeadlessChrome 158, el WASM de la web), la razón fue de **2,83 en V053** (0,373 s a 1,057 s) y de **1,94 en S2** (0,351 s a
  0,680 s), y el FS coincidió con el del nativo a 1,8e-14 o menos. El motor no promete la igualdad bit a bit entre el nativo y
  WASM. Con los valores por defecto, la etapa global evalúa a lo sumo 5690 candidatos (unos 5700; el máximo medido fue 4064).
  El tope de 4 veces se midió en esos 55 modelos; no es una garantía para otro.
- **No hay *path search* ni PSO.** El contrato descartó el recorrido de rutas porque no mejoró ningún caso válido y es el más
  caro. Tampoco hay enjambre de partículas.
- **El pulido solo corre si gana la etapa global.** El refinamiento de la v0.6, que se calcula siempre, sigue sin pulido final.
- **Solo el recocido tiene paridad con el prototipo X37** (A9): coincide en 40 de 40 casos, a ~1e-15, una vez que el prototipo
  aplica las reglas del contrato (con el prototipo original coincide en 31 de 40). El bloque cambió en E17c (secuencia de
  Halton rotada y proyecciones de 15° a 75°): con la versión anterior, V053 daba 1,0847 con la semilla 0 y solo 10 de 48
  semillas pasaban la banda; con la final, pasan las 48.
- **Con varios métodos, cada uno corre su propia etapa global.** El costo se suma por método.

- **Los enteros, los arreglos y los enums.** Un entero escrito como `50.0` es inválido en el motor (el esquema lo acepta), como
  ya pasa con `slices` y `seeds`. `global` y `non_circular` solo admiten un objeto: un arreglo es `InvalidModel`. Un enum con
  el tipo equivocado (`algorithm: 123`) da `Json: el texto no es un JSON válido` y no `InvalidModel`, igual que los enums de
  la v0.6; está abierto como mensaje impreciso ([formato](formato-ogs-json.md#campos)).
- **`max_vertices` acota la etapa global,** también con `global`: en V053, con `max_vertices: 9`, la polilínea ganadora tiene 9
  vértices y el FS es 1,0194 (1,0103 con 33).

**Casos publicados.** Los 9 checks no circulares de F7.6 (V036c, V036d, V039 ×2, V041a, V041b, V051 y V098 con
`non_circular`, y V053 con `global: {}`) pasan a `verification/cases`: **9 de 9 promovidos y ninguno retenido**
(`verification/pending/CM/HOLD.json` está vacío). El recuento está en
[Verificación](verificacion.md#búsqueda-global-no-circular-v07).

## Resistencia de roca y discontinuidades (formato v0.8): qué hace y qué no

La v0.8 agrega dos materiales de resistencia no lineal, **Barton-Bandis** y la **curva τ–σ′n**; una **moduladora de anisotropía** que escala la resistencia según la inclinación de la base; **familias de juntas** (hasta cuatro por material Mohr-Coulomb o Hoek-Brown), y la **resistencia residual**, que se elige con `analysis.strength_state`. El formato está en [`formato-ogs-json.md`](formato-ogs-json.md#v08-resistencia-de-roca-y-discontinuidades). Un modelo sin estos campos da la misma salida, byte a byte, que la v0.6.0. Los métodos de equilibrio límite no cambian: reciben `(c, tan φ)` por dovela, como antes.

### 1. Lo que se pospone

- ***Power Curve*.** Motivo: sin verificación completa; sus casos del manual de Slide2 (#44, #45 y #61) quedaron parciales en X40.
- **Escala JRCn y JCSn.** Motivo: no aparece en la documentación de Slide2, SLOPE/W ni OGR que se revisó (X39). Los parámetros de la junta se entienden a la escala de la junta de diseño.
- ***Spline* de la curva τ–σ′n.** Motivo: fuera del alcance de M1 (F8.0). La curva se interpola linealmente entre puntos.
- **Regla «peor caso» entre varias juntas.** Hoy gobierna la junta más cercana, la de menor ángulo con la base. Motivo: E18a la deja fuera de v0.8; en la fuente de SLOPE/W revisada (X43) solo aparece la regla de menor ángulo.
- **SMALM** (Snowden). Motivo: sus ecuaciones no se leyeron en una fuente primaria, y sus reglas de lado vienen de OGR, una fuente secundaria (X38).
- **Juntas sobre `undrained`, `shansep`, `barton_bandis` o `shear_normal`.** Motivo: fuera del alcance de M1 (F8.0).
- **Moduladora sobre `hoek_brown`, `barton_bandis` o `shear_normal`.** Motivo: fuera del alcance de M1 (F8.0).
- **Residual de `undrained`, `hoek_brown`, `shansep` y `shear_normal`.** Motivo: fuera del alcance de M1 (F8.0). Esos materiales conservan su resistencia de pico.

### 2. Dónde no actúan las juntas ni la moduladora

Las caras entre dovelas, la profundidad automática de la grieta de tracción, el ordenamiento ρ de la búsqueda global y los pilotes usan la ley de la matriz, sin juntas ni moduladora (F8.0, decisión D-X41-3). Con juntas en el modelo, esas partes del cálculo no las reflejan.

### 3. Juntas con escalón (a = b): el FS depende de las dovelas

Con a = b, la resistencia pasa de la junta a la roca en un ángulo exacto de la base, así que qué dovelas caen dentro de la ventana depende de cómo corta el talud cada motor. En un modelo de prueba, una dovela del borde de la ventana tiene la base a 17,975° en ogs y a 18,000° en cSlope, y cambia de material en un motor y no en el otro. Con 50 dovelas, el FS de los dos motores difiere hasta 1,8 %.

Con 200 dovelas en los dos motores, en el círculo fijo de la batería, coinciden a 0,23 % o menos:

| Modelo | Método | ogs | cSlope | Diferencia |
|---|---|---:|---:|---:|
| M1-JNT-01 y M1-JNT-03 (su espejo) | Bishop | 1,37212 | 1,37158 | +0,04 % |
| M1-JNT-01 y M1-JNT-03 (su espejo) | Spencer | 1,40798 | 1,40742 | +0,04 % |
| M1-JNT-02 | Bishop | 2,05172 | 2,05170 | +0,00 % |
| M1-JNT-02 | Spencer | 2,04815 | 2,04813 | +0,00 % |
| M1-JNT-04 | Bishop | 0,79861 | 0,79721 | +0,18 % |
| M1-JNT-04 | Spencer | 0,79838 | 0,79655 | +0,23 % |

El FS con un escalón tampoco se acerca de forma monótona al aumentar las dovelas. En el círculo fijo, con Bishop:

| Modelo (círculo fijo, Bishop) | 50 | 75 | 100 | 150 | 200 | 300 | 400 a 1600 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Rajo, A = B = 8° (lente C) | 1,39057 | 1,33329 | 1,34738 | 1,36160 | 1,34735 | 1,36158 | 1,35801 |
| Junta, A = B = 3° (lente B) | 1,00370 | — | 0,99450 | — | 0,99447 | — | 0,99456 a 0,99563 |

Con A < B, en la misma superficie, el FS converge: el rajo con A = 8° y B = 12° da 1,04145, 1,04199 y 1,04200 con 50, 200 y 1600 dovelas; la junta de la lente B con A = 3° y B = 6° da 0,97629, 0,97676 y 0,97673 con las mismas 50, 200 y 1600 dovelas.

El motor emite la nota `joint_step` cuando una base del resultado la gobierna una familia con A = B ([formato](formato-ogs-json.md#avisos-y-estados-nuevos)). La web la muestra como aviso, y Diagnósticos la anticipa antes de calcular: «Escalón (A = B): el FS puede cambiar varios por ciento con el número de dovelas. Use A < B, o compare varias particiones.»

**Recomendación:** use A < B. Si necesita un escalón, compare el FS con varias particiones, por ejemplo 50, 100, 200, 400 y 800 dovelas.

### 4. Spencer junto al pie con σ′n casi nulo

El caso de referencia es M1-BB-02: material único Barton-Bandis (φr 30°, JRC 16, JCS 100 kPa) y una superficie circular que sale 0,28 m más allá del pie. Una dovela de ese pie pesa 5·10⁻⁵ del total y tiene σ′n = 0,2 kPa, por debajo del umbral del tope de 70° (0,316 kPa). La raíz de λ de Spencer existe (≈ 0,4165), pero en ella esa dovela da Φ/F = 0,156, menor que el mínimo de la admisibilidad m_α (0,2). Por eso la regla descarta todo λ ≥ 0,40, y Spencer no converge (`not_converged`, con el aviso `no_lambda_root`).

En el mismo modelo, Bishop da 1,6624 y Morgenstern-Price 1,6604; cSlope, con Spencer, 1,6626. La búsqueda de Spencer converge en 1,6626, porque su círculo crítico sale después del tope.

La admisibilidad no se relaja: una versión más débil admitió raíces espurias, con un FS +233 % sobre cSlope. El resultado es una falla explícita, no un FS erróneo. **Qué hacer:** use Bishop o Morgenstern-Price, o la búsqueda, que evita esas superficies. Vale también para Hoek-Brown, en una superficie que sale muy cerca del pie con σ′n casi nulo. El caso queda como falla esperada en [`verification/differential/cases_m1/hold.json`](../verification/differential/cases_m1/hold.json).

### 5. Barton-Bandis y la curva en tracción

Con σ′n ≤ 0, Barton-Bandis no resiste: τ = 0 (F8.2). La curva conserva solo τ(0) del primer tramo, sin fricción: τ = max(0, τ(0)) (F8.3). El programa avisa con la nota `nonlinear_tension`, una vez por método. cSlope no tiene esa regla: en tracción prolonga el primer tramo de la curva (c + σ′n·tan φ), lo que puede dar más o menos que el contrato según la curva. En M1-CUR-02 con Bishop da menos (2,80591 frente a 3, véase la sección 11), y ahí ogs da más resistencia que cSlope. La medición compara las dos en cada dovela en tracción y, si difieren, la referencia no es concluyente (E18q §2). La regla del contrato no cambia.

### 6. La curva extrapolada

Fuera del último punto de la curva se extiende el último tramo, y el programa emite `shear_normal_extrapolated`. El resultado depende de esa extensión: agregue puntos hasta cubrir el σ′n del modelo.

### 7. La residual es parcial

Con `analysis.strength_state: "residual"` cambian los materiales y las juntas Mohr-Coulomb, que deben traer su `residual`, y Barton-Bandis, en material o en junta, que toma JRC = 0 (τ = σ′n·tan φr). Los materiales `undrained`, `hoek_brown`, `shansep` y `shear_normal` conservan su resistencia de pico. Un `residual` con `"peak"` se acepta y se guarda sin usarse (F8.6).

### 8. Janbu corregido con juntas

Janbu clasifica el bloque (b₁) con los (c, tan φ) finales de cada dovela (F8.8). Una junta con cohesión 0 puede cambiar la clase del bloque.

### 9. La moduladora multiplica el ángulo φ, no tan φ

La moduladora multiplica c y el ángulo de fricción en grados, no tan φ (F8.0), como cSlope y SLOPE/W. Con otra convención, el FS cambia. En Mohr-Coulomb, φ queda como máximo en 89,9°. Una función traída de SLOPE/W debe revisar el signo de α (E18a §3).

### 10. Las dos convenciones de ángulo

- **Juntas, en el marco del modelo.** El buzamiento y su sentido (`right` o `left`) son datos de la sección. No dependen de hacia dónde desliza el talud, y si el modelo se espeja, el sentido se invierte con él.
- **Moduladora, en el marco del deslizamiento.** α es positivo donde la base baja en el sentido del deslizamiento (el escarpe) y negativo al pie. En el espejo de un modelo, la moduladora no se refleja: según X38 §3.4, el FS es 1,883898 con el espejo y 1,376301 si se refleja la función.

Detalle de las dos convenciones en [`formato-ogs-json.md`](formato-ogs-json.md#v08-resistencia-de-roca-y-discontinuidades).

### 11. Verificación con límites

- **Barton-Bandis no existe en cSlope.** Se compara como una curva muestreada. El error de muestreo, medido en las σ′n del lazo de ogs, es de 0,0077 % (M1-BB-01), 0,0147 % (M1-BB-02) y 0,0048 % (M1-BB-03), y ninguna dovela queda bajo el primer nodo del muestreo. Esas son las medidas de los modelos de la batería; no son una cota general del conversor.
- **La representación del escalón en el conversor.** cSlope no tiene juntas: el conversor pasa el escalón a una moduladora con rampas de 0,01°, del lado de la roca de cada borde (R+) o del lado de la junta (R−). Una dovela de cSlope es «no exacta» si el valor de la moduladora en su α no es el del contrato: el factor de la junta si δ ≤ a, y 1 si no. Se compara sin tolerancia. Cada check usa R+ si ninguna de sus dovelas es no exacta, si no R−, y si las dos fallan es «referencia no concluyente» (E18o y E18p). En la batería, 15 checks con juntas usan R+ y uno usa R−: la búsqueda de Spencer de M1-JNT-04, con una dovela en α = 45,0000099°, donde cSlope da 0,796592 con R− frente a 0,796559 con R+, y ogs 0,796713. Ningún check queda no concluyente.
- **El cierre del oráculo.** En los checks de superficie fija con leyes no lineales, el cierre de cSlope por dovela contra la ley es, como máximo por modelo, de 2,2·10⁻¹⁶ (CUR-01), 9,95·10⁻⁴ (CUR-02, con Bishop), 1,45·10⁻⁴ (CUR-03), 2,9·10⁻⁴ (BB-01), 9,3·10⁻⁴ (BB-02) y 2,7·10⁻⁴ (BB-03). Ninguno pasa de 1·10⁻³; un check que no cierre a 1·10⁻³ se clasifica como «referencia no concluyente».
- **COMPOUND-I** (*Compound Strength* de GeoStudio, talud hacia la izquierda, Morgenstern-Price) da 1,0554 frente a 1,12 («después de optimizar»): −5,8 %, del lado conservador. Está en `verification/pending/M1/` y se acepta con un criterio de un lado (FS ≤ publicado·(1 + 3,45 %) = 1,1586 y FS ≥ 0,9 × 1,12 = 1,008; E18f). La causa probable es que la búsqueda de ogs encuentra una superficie más crítica. **Es una hipótesis, no un hecho comprobado.**
- **COMPOUND-D** (talud hacia la derecha) da 1,8858 frente a 1,84 (+2,5 %). Cae dentro de la tolerancia del caso (3,45 %), pero del lado no conservador: aquí ogs da un FS mayor que el publicado.
- **Identidades con leyes no lineales:** las identidades de una curva recta o de Barton-Bandis frente a Mohr-Coulomb valen solo si σ′n > 0 en todas las dovelas no lineales. En tracción, las leyes nuevas dan τ = 0 o τ = max(0, τ(0)), y Mohr-Coulomb da c + σ′n·tan φ; las pruebas de identidad usan modelos sin tracción.
- **La búsqueda por malla es sensible a la malla con una curva de meseta (M1-CUR-02, E18k §2).** Con una malla de 20 × 20 × 20, ogs da 1,12244 y cSlope 1,10989; con 60 × 60 × 60, ogs da 1,10996 y cSlope 1,11726. El mínimo que encuentra cada motor coincide a +0,007 %, pero una sola malla puede dejar el FS del orden de 1 % sobre el mínimo, en cualquiera de los dos motores. Con una curva τ–σ′n de meseta conviene repetir la búsqueda con una malla más fina.
- La batería diferencial M1 da **63 de 66** checks en 18 modelos contra cSlope 0.1.0, con 3 retenidos: M1-BB-02 con Spencer (véase la sección 4) y M1-CUR-02 con Bishop, en la búsqueda y en el círculo fijo, por la ley de tracción (véase más abajo).
- **El borde numérico.** Un check con una junta A = B es «referencia no concluyente (borde numérico)» si alguna base de cSlope tiene |δ − a| ≤ 1·10⁻⁹°. Es la única tolerancia angular del contrato (E18q §1). En la batería no hay ninguna base en ese caso.
- **La tracción en la medición.** En las dovelas con σ′n ≤ 0 de una ley no lineal, se compara lo que aplica cSlope con la regla del contrato (F8.2 y F8.3). Si difiere en más de 1·10⁻³ relativo, o no se puede medir, la referencia es no concluyente (E18q §2). Con esa regla, M1-CUR-02 con Bishop queda retenido en la búsqueda y en el círculo fijo: cSlope aplica 2,80591 en una dovela con σ′n = −0,547769, donde el contrato da 3. No se pudo volver exacta, porque el lazo de tangentes de cSlope compara contra una constante fija, `HB_TOLERANCE = 1e-4`, que el conversor no controla (E18q §2 ter y §2 quater). El FS de ogs sigue vigilado con el criterio del check: en la búsqueda, 1,109958 frente a 1,117258 (−0,65 %); en el círculo fijo, 1,117437 frente a 1,117258 (+0,016 %) (E18q §2 quinquies). La sensibilidad de cSlope a esa dovela es chica: su FS pasa de 1,117258 a 1,117319 cuando la resistencia de la dovela sube de 2,806 a 2,896.

### 12. Dos familias con la misma orientación

Si dos familias de un mismo material forman el mismo ángulo con la base (δ a 1e-9° o menos) y difieren en a, en b o en su ley, la regla de selección no las separa: gobierna la de menor índice (E18a). El FS depende entonces del orden en que el modelo declara las familias. Invertir el orden de dos familias de igual orientación cambia el FS de 0,89990 a 0,14015 (lente C) y de 2,68272 a 0,62444 (lente A).

El motor emite la nota `joint_tie` en ese caso. La web la muestra como aviso, y Diagnósticos avisa antes de calcular cuando dos familias del mismo material tienen el mismo buzamiento y el mismo sentido: «Las familias N y M tienen la misma orientación: gobierna la de menor número, y la otra no se usa.»

**Recomendación:** ponga primero la familia que corresponda al modelo, o compare el resultado con los dos órdenes.

### 13. Curvas τ–σ′n que bajan

Con una curva τ–σ′n que baja en algún tramo, el punto fijo del lazo de σ′n puede no ser único. El FS puede cambiar con el número de dovelas aunque cada resultado converja. El caso de referencia es `weighted`, de la lente A: una curva de 10 puntos con un tramo casi nulo entre σ′n = 50 y 65, en el círculo fijo y con Bishop.

| Dovelas | 39 | 40 | 41 |
|---|---:|---:|---:|
| ogs | 1,22281 | 1,31161 | 1,29844 |
| cSlope | 1,21321 | 1,21533 | — |

Con 40 dovelas, la versión anterior del lazo se detenía en la pasada 6 con 1,30969; con el cierre de la sección 14, el lazo llega a 1,31161. Ese punto fijo existe, pero no es el de cSlope. La unicidad no se resuelve en la v0.8: se documenta y se avisa.

La web avisa en Diagnósticos, antes de calcular: «La curva baja entre σ′n = X y σ′n = Y. Con una curva que baja, el resultado del lazo puede no ser único, y el FS puede cambiar con el número de dovelas.»

**Recomendación:** use curvas que no bajen, es decir, con τ no decreciente al crecer σ′n.

### 14. Cierre del lazo de σ′n

Antes de la v0.7.0, el lazo de σ′n se detenía solo por la variación del FS. Con una curva que baja, eso podía dar un resultado cuya ley no cerraba en una dovela: `scaled_positive` daba 1,00005 en 13 pasadas, con una dovela 9,5 % por encima de su ley según la revisión.

Ahora la convergencia exige dos condiciones, que valen para todas las leyes no lineales, también Hoek-Brown:

- (a) |F − F_anterior| ≤ 1e-6 · |F|;
- (b) el cierre de la ley en cada dovela del lazo: |c + σ′n · tan φ − τ(σ′n)| ≤ 1e-4 · max(|τ(σ′n)|, τ̄), donde τ̄ es la media de |τ(σ′n)| en las dovelas del lazo. Si τ̄ = 0, la tolerancia es 1e-12.

Si (a) se cumple y (b) no, el lazo sigue con el mismo promedio 0,5. Si en la pasada 50 no se cumplen las dos, el resultado es `not_converged`. Con `scaled_positive` y `weighted` de la lente A, en el círculo fijo y con 40 dovelas, el lazo ahora converge: 0,9998617 en 30 pasadas y 1,3116115 en 33, a 1e-4 o menos de los puntos fijos continuados (0,9998622 y 1,3116126). En la batería M1 solo cambió M1-CUR-02 con Morgenstern-Price, de 6 a 10 pasadas, con una diferencia relativa de 9,6·10⁻⁸.

La identidad con la v0.6.0 sigue en 0 diferencias en 228 modelos.

### 15. La junta de una polilínea sigue el tramo

En una superficie polilínea, la familia de juntas y el peso t de cada dovela se calculan con la inclinación del tramo original donde está su base, igual para todas las dovelas de ese tramo. En un círculo, se usa la de cada dovela. Con la inclinación de cada dovela, el redondeo podía partir un tramo recto a δ = a en junta y en roca, incluso con números redondos: un brazo a 45° con buzamiento 53° y a = b = 8 dejaba 19 de sus 23 dovelas en junta (E18q §1, RM1C2-02). La α de la dovela y la moduladora no cambian.

Una polilínea fija se ajusta al terreno (E13c): se prolonga a lo largo de su tramo extremo, o se recorta en el primer cruce con el terreno. Cada tramo ajustado toma la inclinación del tramo declarado que contiene su punto medio; una prolongación, la del tramo extremo que prolonga, y un tramo recortado, la de su tramo declarado (E18r §1 y §2). Lo mismo vale para la polilínea ganadora de la búsqueda no circular. Antes de esa corrección, en un modelo con una junta a a 7,3·10⁻¹⁶° del δ del último tramo declarado, las 4 dovelas de ese tramo quedaban como junta y las 11 de su prolongación como roca: el FS de Spencer daba 1,08150, frente a 0,98797 con a + 10⁻¹⁰° (las 15 como junta).

**Límite del borde exacto (E18r §2).** El motor lee los números del archivo con el lector rápido de `serde_json`, que puede quedar a 1 ulp del valor correctamente redondeado (por ejemplo, 36.901954838789756). En el borde exacto δ = a, la clase de una base puede depender de ese último dígito, y otro programa que lea el mismo archivo puede clasificarla distinto. Por eso la medición declara no concluyente |δ − a| ≤ 1·10⁻⁹° (E18q §1) y `joint_step` recomienda A < B; el lector no cambia en la 0.7.0, porque cambiarlo exige volver a medir la identidad con la 0.6.0.

**Tramos cortos (RM1C3B-02).** El error de 1 ulp al leer los números crece como ulp/L en un tramo de longitud L. Con coordenadas de decenas de metros, en tramos de menos de unos 0,4 mm puede cambiar la clase de una base a más de 1·10⁻⁹° del borde, fuera de la banda de la medición; la batería no tiene tramos así (E18s). Para los tramos extremos diminutos de la polilínea, véase [Ajuste de la polilínea al terreno](#ajuste-de-la-polilínea-al-terreno-primer-cruce).

## Análisis probabilístico (formato v0.9): qué hace y qué no

El bloque `analysis.probabilistic` pone variables aleatorias sobre parámetros de los materiales, sobre la línea
piezométrica (`water.piezometric_shift`) y sobre `analysis.seismic.kh`. Calcula la confiabilidad por Monte Carlo, por
hipercubo latino (LHS) o por Taylor (FOSM), y la sensibilidad determinista de una variable a la vez. El formato está en
[`formato-ogs-json.md`](formato-ogs-json.md#v09-análisis-probabilístico-y-sensibilidad). **El formato v0.9 no está publicado:**
el motor del bloque se identifica como `ogs-core 0.7.0`. Las cifras de esta sección vienen de los archivos citados; las que
salen de un prototipo Python o de una estimación lo dicen.

### 1. Lo que se pospone (F9.0)

Fuera de v0.9 (`briefs/09_CONTRATOS_M2.md`, F9.0):

- **Variables sobre** `shansep`, `barton_bandis`, `shear_normal`, juntas, moduladora, residual, refuerzos, cargas y geometría.
  El motor rechaza un parámetro que el material no tiene: con `ucs` o `strength_gradient` sobre `mohr_coulomb` responde
  `InvalidModel: … el material 'soil' con model "mohr_coulomb" no admite el parámetro 'ucs'` (probado con el CLI del bloque).
  No probé uno a uno cada material de la lista.
- **Distribuciones beta, exponencial y gamma.** El esquema rechaza cualquier otra distribución: con `gamma` responde
  `unknown variant `gamma`, expected one of `normal`, `lognormal`, `uniform`, `triangular``.
- **Variabilidad espacial** y **superficie crítica probabilística.** `search_per_sample` repite la búsqueda determinista
  en cada muestra; no hay una búsqueda sobre la distribución.
- **Progreso por lotes en la web.**

### 2. Truncamiento con correlación frente a cSlope (E19a.4)

F9.2 trunca cada variable con su CDF exacta, `x = F⁻¹(F(a) + u·(F(b) − F(a)))`, y después aplica la cópula gaussiana. cSlope
rechaza el vector entero y vuelve a muestrear (hasta 100 intentos, X48 §6.2). Con variables independientes las dos leyes coinciden: las
diferencias son ≤ 0,001 en β con N = 10⁵ (`docs/m2/contrato/c2/REGLA_CONVERSION.md` §3.2). Con **correlación y
truncamiento a la vez** difieren. En V062 (ρ(c, φ) = −0,55 en Phase II, P(φ < 0) = 16 %), el rechazo conjunto acepta
el 75,6 % de los vectores y lleva ρ a −0,47; la CDF por variable conserva la cópula (ρ lograda −0,54). Son cifras de
`REGLA_CONVERSION.md` §3.2, con 100 000 muestras por esquema y el motor v0.7.0 como evaluador de F:

| fila | Δβ_LN (F9.2 − cSlope) | 3·SE (N = 10⁴) | fuera de la banda |
|---|---|---|---|
| V062a | +0,316 | 0,238 | sí |
| V062b | +0,035 | 0,107 | no |
| V062c | +0,037 | 0,105 | no |
| V062d | +0,307 | 0,239 | sí |
| V062e | +0,307 | 0,223 | sí |
| V062f | +0,067 | 0,116 | no |
| V062g | +0,106 | 0,131 | no |
| V062h | +0,247 | 0,129 | sí |
| V062i | +0,145 | 0,148 | no (por 0,003) |

Con truncamiento y correlación a la vez, el β lognormal de F9.2 supera al de cSlope en +0,035 a +0,316 en las nueve
filas V062, siempre por arriba (menos masa en la cola de baja resistencia). Cuatro quedan fuera de `max(tol_caso, 3·SE)`:
a, d, e y h, de +0,247 a +0,316; V062i queda dentro por 0,003 (+0,145 frente a 0,148). Para las filas V062, la referencia
vinculante es la de F9.2 (`ref_f92`, E19a.4) y la banda de cSlope es informativa. Un usuario que compare β_LN con cSlope
en esas filas verá diferencias de hasta +0,316. No se ajustó ninguna tolerancia (E19a.7).

### 3. PoF por conteo y Φ(−β) no coinciden

La PoF primaria es la de conteo, `#(F < 1)/n_válidas`; Φ(−β) se reporta como cifra secundaria con su etiqueta (F9.4).
Ambas no coinciden en la cola. Medido con el **prototipo Python** de X48 §3.1 (no con el motor), en el caso V101 con la
especificación de X48 §6.1, N = 10⁵ y semillas 1 a 3: el conteo es 0,00042 a 0,00064 y Φ(−β_LN) es 0,00155 a 0,00158.
La fracción con FS < 1 queda así **2,4 a 3,7 veces menor** que Φ(−β_LN). La causa medida es que la cola real de F es más
delgada que la lognormal: con N = 10⁵, el cuantil 0,001 de F vale 1,020 y Φ(−β_N) = 0,0047 frente a 0,00042 de conteo
(X48 §3.1).

Consecuencias: con conteo 0, la PoF es 0 con límite superior `3/n_válidas` (regla de tres); con 0 < conteo < 10, el motor
avisa `pof_few_failures`. Taylor da β y Φ(−β) normal y lognormal (X48 §4.3), y no informa PoF por conteo (F9.4). Para
comparar con Taylor hay que comparar β, no la PoF por conteo, y solo donde no avisa `taylor_not_at_mean` (sección 10).

### 4. `fixed_surface` no busca la superficie de cada muestra

El modo por omisión (F9.4) evalúa **una** superficie en todas las muestras: la de `analysis.surface`, o la de la búsqueda
determinista de cada método con el modelo en los valores del modelo, calculada una vez. La PoF es, por tanto, la probabilidad de que
F < 1 sobre esa superficie. Si la superficie crítica cambia con las variables, la PoF no la captura: `fixed_surface` evalúa la
superficie crítica **determinista** y no busca la de mayor probabilidad de falla. Es la diferencia que la ayuda de Slide2 hace entre
el análisis «global minimum» (la superficie de menor FS determinista) y el de la superficie de mayor probabilidad de falla
([Rocscience, método de análisis probabilístico](https://www.rocscience.com/help/slide2/documentation/slide-model/project-settings/statistics/probabilistic-analysis)); el
modo `search_per_sample` repite la búsqueda en cada muestra, pero tampoco es esa superficie crítica probabilística (E19c.8). El modo
`search_per_sample` repite la búsqueda completa en cada muestra. X49 §4 estima ese costo en 3 477 a 13 255 veces el de
una superficie fija (cifras de `circular/fija` con el CLI v0.7.0; es una extrapolación, `[inferido]`). El motor no pone
tope. La web sí lo pone, en 200 muestras (F9.8), y antes de calcular avisa el costo con una estimación medida en el equipo (el tiempo
de una búsqueda determinista por N); «Cancelar cálculo» lo detiene y conserva el resultado anterior.

### 5. Costo de `fixed_surface` (F9.5)

La meta es que una muestra cueste no más de 1,5 veces una evaluación de superficie fija del mismo método. La prueba
`f9_5_cost_per_sample_against_a_fixed_surface_evaluation` de `crates/ogs-core/src/prob/run.rs` la impone. El banco de M2-E2
midió 1,00 a 1,02 veces (commit `25c8cc15`; el mensaje del commit es la única fuente: el repositorio no guarda la tabla ni
dice en qué máquina se midió).

### 6. Identidad nativo/WASM (F9.3): no medida

F9.3 pide que nativo y WASM den los mismos conteos y estadísticos dentro de 1e-12 relativo. En este bloque solo se verifica
el motor nativo contra `ref_prob.py` (E19a.7). No hay prueba que compare WASM con nativo en `crates/ogs-core/tests/m2_*.rs`
ni en `apps/web`. El riesgo es real: el motor llama `sin`, `cos`, `exp`, `ln` y `powf` del `std` en 16 archivos (X48 §5.1, medido sobre la
v0.7.0). El módulo probabilístico usa fdlibm para `erfc` (`crates/ogs-core/src/prob/sample.rs`).

### 7. Lo que el muestreo no iguala a cSlope

- **La muestra `k` no es la de cSlope.** cSlope usa otro generador (mulberry32); el criterio de comparación es estadístico y
  no muestra a muestra (`REGLA_CONVERSION.md` §2, punto 7).
- **γsat (E19a.3).** Si el material declara `unit_weight_sat`, una variable sobre `unit_weight` lo desplaza en la misma
  cantidad, como cSlope. F9.2 original no lo decía. Si el valor desplazado queda ≤ 0, la muestra es fallida con la causa
  `invalid_unit_weight_sat`.
- **Muestras fallidas.** No entran en el denominador de la PoF. Si son más del 1 % de N, el motor avisa
  `probabilistic_failed_samples`. Con menos de 2 válidas, el método queda en `NotConverged("prob_no_valid_samples")` y no
  informa estadísticos. Una PoF calculada sobre pocas válidas describe solo las muestras que convergieron. Con fallidas,
  el informe trae además las cotas de la PoF, lo que ven los otros métodos y el aviso `pof_failed_sensitive`
  ([sección 8](#8-muestras-fallidas-la-cola-débil-y-las-cotas-de-la-pof-e19b)).
- **Taylor es lineal.** Su β vale mientras F sea casi lineal en las variables. X48 §0 compara en dos casos: Taylor da β 2,95
  frente a 2,98 ± 0,10 de Monte Carlo (caso A), y 1,41 frente a 1,43 ± 0,05 (caso B). Esos son valores del prototipo, no del motor.
- **Sensibilidad (F9.6).** Varía una variable a la vez, con las demás en sus valores del modelo. No ve interacciones entre variables.

### 8. Muestras fallidas: la cola débil y las cotas de la PoF (E19b)

Una muestra es fallida cuando el método no converge o su FS no es finito y positivo (F9.4). No entra en el denominador de la
PoF. Eso es del lado inseguro cuando las fallidas son las muestras débiles, que es donde está la cola de F.

**Cotas de la PoF (E19b.1).** Con `n_failed > 0`, Monte Carlo y LHS informan `pof.bounds = { low, high }`, con
`low = #(F < 1)/N` (las fallidas como seguras) y `high = (#(F < 1) + n_failed)/N` (las fallidas como fallas), `N` las muestras
pedidas. La PoF primaria sigue siendo la de F9.4 y queda entre las dos. Sin fallidas, el campo no se serializa.

**Lo que ven los otros métodos (E19b.2).** Con más de un método, cada método con fallidas informa `failures_seen_by`: por cada
otro método, cuántas de sus muestras fallidas convergieron en él y en cuántas dio F < 1.

**Aviso `pof_failed_sensitive` (E19b.3).** Cuando hay fallidas y `bounds.high ≥ 2·pof` (o `pof = 0`), contar las fallidas como
fallas podría al menos duplicar la PoF. El aviso no dice que la PoF sea errónea: dice que depende de lo que se suponga de
las muestras que no convergieron. Taylor no tiene PoF por conteo y no cambia.

**El rajo con Hoek-Brown (E19b.7, X51).** El caso `MIN-rajo-napa-kh-lhs` (`verification/prob/cases/`: GSI y mi, la napa y `kh`
como variables; LHS de 2000 muestras, semilla 0, Bishop y Spencer sobre el mismo círculo) da, con el CLI del bloque:

| | Bishop | Spencer |
|---|---|---|
| válidas / fallidas | 2000 / 0 | 1768 / 232 (`no_lambda_root`) |
| PoF por conteo | 41/2000 = 0,0205 | 14/1768 = 0,0079 |
| `pof.bounds` | no hay | 14/2000 = 0,0070 a 246/2000 = 0,123 |
| FS mínimo | 0,788 | 0,942 |
| β lognormal | 2,18 | 2,53 |
| `failures_seen_by` | no hay | Bishop: las 232 convergen y 23 dan F < 1 |
| avisos | — | `probabilistic_failed_samples`, `pof_failed_sensitive` |

Las 232 fallidas de Spencer son las muestras débiles (GSI y σci bajos; D y γ altos). La PoF de Spencer (0,0079) es menos
de la mitad de la de Bishop (0,0205) sobre las mismas muestras y el mismo círculo, y excluir esas muestras del
denominador da una PoF menor y un β mayor que los de las muestras que sí se evaluaron: del lado inseguro. En ese caso, compare
con Bishop, que converge en las 2000, y lea la PoF de Spencer con sus cotas. La tasa de fallo depende de la superficie: con las
10 000 muestras de Monte Carlo de `MIN-rajo-mc` (semilla 0) evaluadas con Spencer, Spencer no converge en 143 (1,4 %) sobre el
círculo de Bishop y en 408 (4,1 %) sobre el que Spencer encuentra con el modelo en los valores del modelo (X51 §1; con el círculo de Bishop,
el CLI del bloque y el v0.7.0 en modo determinista dan los mismos estados muestra a muestra).

**Spencer con raíz de λ fuera de la admisibilidad (bajo confinamiento Hoek-Brown).** La razón de estado es `no_lambda_root`, no
`truncated_mass`: `truncated_mass` es una nota informativa de corte de la masa (E10a) que va primero en `warnings`, y la razón
del estado va después (X51 §2). En algunas superficies de bajo confinamiento (GSI bajo, σci bajo, D alto), la raíz de momentos
de Spencer tiene λ ≈ 1,05 a 1,07 y un F justo por debajo de la cota de admisibilidad `m_α(λ)` (E11b), que sube con λ. Con 50
dovelas la raíz queda fuera del rango admisible y el motor informa `not_converged` con `no_lambda_root`. En la muestra k16 de
X51 (GSI 32,78; σci 49 546 kPa; D 0,876; γ 27,87) la misma superficie converge con 40 dovelas (FS 0,869914; cSlope 0,869999) y no
con 50, y Bishop converge en ambas (0,8605 y 0,8603); las cifras se reprodujeron con el CLI del bloque. cSlope converge con 50 dovelas;
no se verificó por qué. La guarda no se relaja (E11b; relajarla ya dio raíces espurias, M1-BB-02). **Qué hacer:** pruebe
otro número de dovelas (por ejemplo 40 o 60), use Bishop o Morgenstern-Price, o use la búsqueda. Un `not_converged` con
`no_lambda_root` y un vecino de cSlope convergente no indica un FS erróneo. La comparación del rajo con cSlope de la batería
se hace solo con Bishop; la variante con Spencer solo se compara con `ref_prob.py`, con las fallidas contadas también por causa.

### 9. Lo que el bloque no mide todavía

- La web muestra la tarjeta de resultados, el histograma, la CDF, la sensibilidad y el tornado del análisis probabilístico (M2-WB), pero no mide sola cuánto sesga la superficie fija: eso lo dice la nota de método del PDF y la sección 4.
- No hay medición de la identidad nativo/WASM (sección 6).
- La verificación cubre 26 filas de cSlope y 7 casos de minería contra el oráculo. Lo que no cubre está en
  [verificacion.md](verificacion.md#análisis-probabilístico-formato-v09).

### 10. Taylor es el método de Duncan, evaluado en los valores del modelo (E19c.2)

Taylor (FOSM) evalúa `F` en los **valores del modelo** con las desviaciones nominales (Duncan 2000, ec. 2a-2b), no en la media de la
distribución que se muestrea. Coinciden donde las marginales son normales o lognormales sin truncar; con truncamiento fuerte o una
`uniform` o `triangular` asimétricas, no, y entonces `β` y `Φ(−β)` de Taylor pueden estar muy lejos de lo que dan MC y LHS. Medido
con la revisión RM2 (lente N) sobre un talud homogéneo no drenado con círculo fijo, donde `FS = 0,0192398·Su` es lineal y la PoF y la
media exactas salen de la distribución (Su = 50 en todos los casos):

| distribución de Su | `FS` en los valores del modelo | `Φ(−β_N)` de Taylor | PoF exacta | media exacta de `FS` |
|---|---|---|---|---|
| normal 50 ± 10 truncada a [49, 51] | 0,9620 | 0,578 | 1 (todo `FS ≤ 0,981`) | 0,9620 (σ efectiva 0,577) |
| uniforme [0, 55], valor 50 | 0,9620 | 0,550 | 0,945 | 0,529 |
| triangular [0, 55], moda 50 | 0,9620 | 0,563 | 0,967 | 0,673 |

Taylor no cambió: sus números son los mismos que antes (V101, V022a/b, V023 y V060b dan el mismo β, y siguen comparándose con
cSlope y con lo publicado). Cambió lo que se dice. El centro se llama `fos.at_model_values` (no `fos.mean`) y el aviso
`taylor_not_at_mean`, con la lista `taylor.not_at_mean` (variable, valor del modelo, σ nominal, media y σ efectivas), sale cuando
alguna variable tiene media efectiva a más de 0,05·σ efectiva del valor del modelo o σ efectiva menor que 0,9·σ nominal. V101, V022a,
V022b y V023 salen sin ese aviso; V060b sale con aviso (sus cuatro variables truncadas en 0; φ = 8,5 ± 8,5 pierde 15,9 % de la masa).
Cuando el aviso sale, use Monte Carlo o LHS. Φ(−β) de Taylor es una aproximación secundaria, no una PoF por conteo.

**La forma supuesta del FS (E19e.2).** Los umbrales de `taylor_not_at_mean` miran la media y la σ de las variables, no la forma de
la distribución del FS: una lognormal sin truncar con CV 0,5 pasa ambos umbrales y, aun con FS lineal, Φ(−β_N) = 0,531 frente a
0,625 de la PoF exacta (con CV 0,99, 0,516 frente a 0,677). Por eso Taylor agrega el aviso `taylor_distribution_sensitive` cuando
`max(Φ(−β_N), Φ(−β_LN)) ≥ 1e-3` y las dos PoF difieren en más de 10 % de la mayor: «la forma supuesta de la distribución del FS
domina el resultado; Taylor no la determina». El criterio usa solo cifras del propio método y no cambia ninguna. Entre las filas de
la verificación lo dispara V101 (PoF 1,9 % con β normal y 1,0 % con β lognormal) y V060b (1,85 % y 0,04 %); V022a, V022b y V023 no.
No aplica a Monte Carlo ni LHS, cuya PoF principal es el conteo.

Si alguna de las 2n + 1 evaluaciones de Taylor no da un FS válido, el método queda en `NotConverged("taylor_evaluation_failed")`
(antes decía `prob_no_valid_samples`, que habla de muestras), con la causa y el recuento en `failures` y cuál variable y en qué sentido
falló en `failed_evaluations`. No informa β: sin una de las diferencias, la varianza no existe.

### 11. `rho` es la correlación de los puntajes normales (E19c.4)

La correlación declarada es la de los **puntajes normales** de la cópula gaussiana, no la de los valores físicos. Con marginales
normales sin truncar el coeficiente se conserva; con truncamiento, o con marginales asimétricas, no. Medido con LHS de 4000 muestras y
semilla 11: c y φ normales truncadas ([35, 60] y [18, 35]) con ρ = −0,9 dan Pearson −0,84056 (+0,9 da +0,89115); con lognormales de
CV 0,63 y 0,4, el mismo −0,9 da −0,725. Spearman, que no depende de las marginales, queda en −0,893. Un coeficiente estimado de
ensayos de c y φ puede no ser el `rho` que corresponde si las variables se truncan, y la PoF puede cambiar con eso. El informe trae
`reliability.correlation_achieved { pearson, spearman }` de las muestras físicas (todas, válidas o no), para que lo compare con lo que
pretendía. El motor no calibra la cópula para lograr un Pearson físico dado.

### 12. El intervalo de Wilson con LHS es una aproximación (E19c.7)

El intervalo de Wilson al 95 % de la PoF supone ensayos binomiales independientes. Con LHS las muestras son dependientes (hay un
punto por estrato): el intervalo es una aproximación, en la práctica conservadora porque LHS reduce la varianza. En una prueba de 100
semillas de un caso lineal (N = 200), los intervalos cubrieron la PoF exacta 95 de 100 veces con MC y 100 de 100 con LHS; eso no es
evidencia de infracobertura, pero tampoco prueba una cobertura nominal general de LHS. Para un intervalo de LHS defendible, use
réplicas independientes con semillas distintas.

## Diseño de muros (`.ogw.json` v0.1 y v0.2): qué hace y qué no

Los muros tienen su formato propio, `.ogw.json` (no es el talud `.ogs.json`), y su informe trae siempre el aviso
`structural_checks_not_covered`. Véanse el muro berlinés en [`muro-anclado.md`](muro-anclado.md) y los tres tipos de la
v0.2 en [`empujes-y-muros.md`](empujes-y-muros.md). Aquí están los límites que no están en esos documentos, con su
motivo. El muro continuo anclado de la v0.3 (Parte II de `muro-anclado.md`) tiene su subsección al final de esta sección.

### El diseño no cubre lo que el informe no revisa

No se revisan la capacidad de soporte, la excentricidad de la resultante, el diseño estructural (hormigón, acero,
entablado, placa, cabeza de anclaje), la estabilidad global, las etapas constructivas, el pandeo, las conexiones ni la
deflexión. En el muro berlinés tampoco se revisan la protección contra la corrosión de los anclajes, los ensayos de carga
y de aceptación de los anclajes ni la vida útil; el aviso `structural_checks_not_covered` lo dice. Un muro que pasa el informe no está diseñado: el informe calcula las presiones, las cargas y los factores de
seguridad que describe cada guía, y el resto lo decide quien firma.

### Admisión estrecha

Cada caso fuera de lo que el método cubre es un error con la ruta del campo; el motor no extrapola. Las listas están en
[`muro-anclado.md` §1](muro-anclado.md#1-alcance) y [`empujes-y-muros.md` §1.2](empujes-y-muros.md#12-qué-admite). En
resumen:

- **Muro berlinés:** SI, arena sin cohesión, sin nivel freático, exactamente dos filas de anclajes, terreno horizontal.
- **Muro en voladizo:** terreno horizontal, relleno sin cohesión, sin agua, φ′ entre 0 y 50° sin incluirlos. El pasivo
  entra solo en el deslizamiento (D16).
- **Empuje sísmico:** muro vertical, relleno horizontal sin cohesión, sin agua. Mononobe-Okabe y Seed y Whitman; la
  sobrecarga no entra en el barrido (aviso `surcharge_not_in_seismic`).
- **Tablestaca:** arena homogénea sin cohesión, con Rankine, y el agua igual a ambos lados o sin agua. Sin
  empotramiento finito (`K_P/FS_p ≤ K_A`) el motor no da resultado.

### Resultante y contacto que el informe marca, no corrige

- **Sin contacto bajo la base** (`N ≤ 0`), `fs_sliding` va `null`: el motor no inventa un factor de deslizamiento con
  una fricción que supone contacto. El aviso `base_contact_lost` lo dice por caso; el factor sin pasivo
  (`fs_sliding_without_passive`) sí se calcula.
- **Con `ΔP_AE < 0`** (sismo con `k_v` grande) la altura de la resultante es la de la convención de Kramer (EM-5): queda
  bajo `H/3`. El aviso `kramer_resultant_convention` lo dice. Si la altura cae fuera de `(0, H]`, el informe la deja
  `null` (aviso `seismic_resultant_outside_wall`) y no da un momento volcante con esa altura.

### Lo que el oráculo no cubre

- **El pasivo de Coulomb con cohesión (MV-4a frente a MV-4b):** no hay ejemplo publicado. El informe trae los dos
  casos (D10) y no dice cuál es el más conservador.
- **El contraste LEM (O8)** se mide en un solo caso sintético (S2, §8.3 de [`empujes-y-muros.md`](empujes-y-muros.md)):
  cubre el empuje sísmico de EM-4 y Rankine y Coulomb estáticos en ese caso, no el muro berlinés ni la tablestaca.
- **Las fuentes secundarias:** BS 8110, ejemplo 3.16 (título y autor exactos por confirmar) y el manual de ASDIP
  (en unidades de EE. UU., convertido a SI). Las cifras de Das de la tablestaca salen de una transcripción; el número
  del ejemplo en el libro está por confirmar.
- **La regresión privada** contra una segunda implementación no está en el repositorio: no se puede reproducir desde
  aquí.

### Etiquetas distintas del oráculo público

Para una alternativa inviable por el bulbo, el motor emite `bond_exceeds_max` y el oráculo Python
(`verification/wall/oraculo.py`) `bulbo_mayor_que_maximo`. Son el mismo criterio (sus nueve alternativas inviables
coinciden); el informe usa el nombre del motor. Al comparar con el oráculo, hay que traducir la etiqueta.

### El barrido es una grilla

Con `optimization`, el óptimo es el mejor punto de una grilla de separaciones e inclinaciones de la entrada. Con la grilla
de 2,0 a 3,6 m y de 10° a 30° del caso sintético S1, el óptimo es 3,4 m y 15°, con una brecha de 4,6 % frente a la
segunda alternativa; el óptimo es el de esa grilla. Un empate a menos de 0,5 % sale como
`optimum_near_tie`.

### Muro continuo anclado (`.ogw.json` v0.3)

La guía es la [Parte II de `muro-anclado.md`](muro-anclado.md#parte-ii--muro-continuo-anclado-v03). El informe de un
`anchored_wall` trae siempre `embedment_not_checked`, `stability_below_subgrade_not_checked` y
`structural_checks_not_covered`. Estos son los límites, con su motivo.

- **El fondo: solo `basal`, solo el levantamiento.** La revisión del fondo es la de Das y Chang (ec. 10.16), Terzaghi o
  Bjerrum y Eide, en tensiones totales y con `c_u` en los estratos que cruza el mecanismo. No cubre el sifonamiento en
  arena ni las superficies profundas (GEC 4, p. 105), y un `Ns > 4` solo avisa (`basal_ns_above_4`). El FS depende de la
  convención del agua: con el agua del lado excavado a igual nivel que la napa, USS p. 116 da 2,05 (el libro); con la
  excavación agotada, el mismo caso da 1,281 y queda bajo el mínimo (la prueba `mb3d_basal_published` fija las dos). Con
  `basal`, el aviso `stability_below_subgrade_not_checked` lo dice: el bloque cubre solo el levantamiento del fondo.
- **El empotramiento no se verifica.** `wall.embedment` es `none` o `given` (un largo que el usuario da y que solo usa el
  puente al talud). No hay Broms ni equilibrio libre (`free_earth`, `rock_socket`) en los muros continuos, y el motor
  rechaza cualquier otro valor con su ruta.
- **La envolvente aparente no vale bajo el sello (GEC 4, p. 60).** Si la superficie crítica de falla pasa bajo la excavación,
  la envolvente subestima el empuje. GEC 4 no fija una regla única para estratos de rigidez muy distinta: el motor aplica
  una convención (`1,3·ΣP_R,i`, con γ′ bajo la napa, repartida en el trapecio de la fig. 24) y la declara en `assumptions`.
  La sobrecarga (`K·q`) y el agua neta se suman aparte, y el agua es hidrostática sin flujo, con la excavación agotada por
  omisión: un límite superior conservador (GEC 4 §5.2.9, pp. 62-63, da menos con flujo).
- **La estabilidad global solo sale con el puente.** `ogs wall`, `opengeoslide.wall_design` y el WASM no la calculan: la
  web arma un talud 0.10 («Revisar la estabilidad global…») y lo corre con el motor de taludes. `basal` no la reemplaza.
- **`θ < 10°`.** La 0.3 admite `0 ≤ θ ≤ 45` y, con una fila de `θ < 10°`, avisa `anchor_inclination_below_practice` (por
  fila; no cambia la factibilidad). La regla del recubrimiento (MB3-15) no tiene tope: FHWA ej. 1 con `θ = 1°` pide un tramo
  libre de 110,35 m, y con `θ = 0,14°`, de 814,26 m, y las dos filas salen factibles. Con una inclinación casi horizontal, el
  tramo libre que sale es una señal de que el diseño no es práctico, no un resultado utilizable. La 0.3 acepta `θ = 0`: el
  recubrimiento es entonces la profundidad de la cabeza, sin corrección.
- **La viga continua tiene apoyos rígidos.** Si una reacción sale negativa (`continuous_beam_uplift`), el modelo no
  representa un muro que se despega: es física de los apoyos rígidos y aparece cuando el último tramo es corto contra el
  sello o junto a un tramo largo (en 36 de los 80 documentos del fixture `mb3_proto_fixture_wall.json`, que son datos
  generados, no casos de obra). Las cargas de diseño de los anclajes son las tributarias; la viga solo da el momento. Con
  `|R_mín| > Σp` el aviso lo dice, y la separación de las filas hay que revisarla.
- **La sección.** La 0.3 no conoce el diámetro del pilote: con pilotes secantes elige el perfil solo por el módulo
  resistente (`profile_fit_not_checked`). Con tablestaca da el módulo requerido por metro, sin catálogo; con muro pantalla
  da el momento y el cortante por metro, sin armadura ni espesor (`structural_design_not_covered`). No se revisa el corte de
  la sección ni las etapas constructivas, el pandeo, las deformaciones o el sismo.
- **Campos que el motor acepta y no usa en el informe.** `wall.shear_capacity` y `wall.embedment` los usa solo el puente.
- **El puente al talud.**
  - **El muro no es una franja rígida.** Es una `sheet_pile` vertical y pasiva, sin espesor, con una fuerza horizontal
    **uniforme** por metro de muro. El contrato (E6 D-3) mide −1,4 % de FS frente a la franja rígida de 0,6 m del puente de la
    0.9 en FHWA ej. 1, y lo acepta por quedar del lado seguro; es una medida de un solo caso.
  - **El cortante requerido no es una capacidad.** Es el menor `F` uniforme que da el FS objetivo (1,3 por omisión), con FS
    que no decrece con `F`. Si no hay cota (por ejemplo, con `D = 0`), el resultado es `unreachable`, con el FS máximo, y no
    se abre ningún talud.
  - **Resistencia y superficie.** Drenada con `c′ = 0` por omisión (o no drenada con `undrained_strength`); la superficie es
    circular de entrada y salida, con Bishop, Spencer y Morgenstern-Price. Con una superficie no circular el FS puede ser
    menor (véase [«Búsqueda circular y no circular»](#búsqueda-circular-y-no-circular)).
  - **Cuánto tarda.** Con la malla 30³ del diálogo, el cortante requerido tardó de 11 a 16 s medidos en el navegador (con FHWA
    y con un caso de tres filas y napa), en un proceso aparte y cancelable. El motor de taludes corre en el navegador del
    usuario: el tiempo depende del equipo.
  - **Las cifras del puente de la documentación son de la búsqueda gruesa de las pruebas** (130,47 kN/m con una malla 8 × 8 × 8,
    FHWA ej. 1 de un estrato). Con la malla 30³ del diálogo no hay un valor medido aquí: el cortante requerido depende de la
    malla, y la bisección lo da a 1 kN/m.
- **No hay informe PDF.** «Informe PDF» queda deshabilitado con la 0.3 (MB3-E9 E-2), y tampoco hay figura de la viga (M y V)
  ni dibujo de la sección: sus cifras están en las tablas de «Resultados» y en el CSV de cargas.
- **Lo que la web no hace todavía.**
  - «Agregar la sección» solo se ofrece con pilotes secantes; con tablestaca o muro pantalla el formulario avisa que la
    sección de perfiles armados no aplica, aunque el motor sí da el módulo por metro o el momento y el cortante.
  - No hay etapas constructivas ni empotramiento por equilibrio (`free_earth`), ni barrido de alternativas: la 0.3 calcula un
    diseño por documento.
  - El diálogo del puente no cambia la malla ni los métodos de la búsqueda, ni el material del muro.
  - El WASM del navegador puede diferir del CLI en el último dígito de un número (la libm de `wasm32`; contrato, MB3-E8).
- **Cohesión.** `c′ = 0` en todos los estratos: el método aparente es para suelos sin cohesión. La resistencia no drenada
  entra solo en `basal` y en el puente no drenado.
- **Verificación.** Los seis casos publicados comparan presiones, cargas y el FS del fondo, no el empotramiento ni la
  estabilidad global; GEC 4 ej. 2, GEC 4 ap. C y USS 1984 son pruebas unitarias de la viga y de las cargas, no documentos.
  Las cifras están en [`verificacion.md`](verificacion.md#muro-continuo-anclado-ogwjson-v03). La regresión privada contra una
  segunda implementación no está en el repositorio.

## Estabilidad global desde el muro

El ítem «Revisar la estabilidad global…» del menú «Archivo» de un muro (MB-E27) crea un talud para revisar con el motor de
taludes lo que el diseño del muro no revisa (véase [«El diseño no cubre lo que el informe no revisa»](#el-diseño-no-cubre-lo-que-el-informe-no-revisa)).
El muro no cambia, y tampoco cambian el motor, `ogs-wall`, `.ogs.json`, `.ogw.json` ni los WASM. Está deshabilitado sin un
resultado al día, con el informe del muro no factible (el berlinés lo informa: «El muro no es factible: corríjalo antes de revisar
su estabilidad global») y en el empuje sísmico, que no define un muro. Con un muro no factible, el puente trasladaba anclajes fuera de
sus propios límites y devolvía un FS que tranquilizaba sobre un diseño que no existe (RMA-B-07).

### La representación

- **Ejes.** La cara expuesta del muro está en x = 0, el terreno retenido a la izquierda y la excavación a la derecha; la
  cota 0 es el fondo de la excavación.
- **El muro es una región rígida** (c′ = 5000 kPa, φ′ = 45°). En el voladizo son polígonos, con el γ del hormigón del muro (24 kN/m³
  si falta): el vástago, la losa y la llave. En la tablestaca es una franja de 0,3 m desde la coronación hasta el pie (fondo −
  empotramiento adoptado del informe); su γ es el del suelo que desplaza en cada tramo (con γ = 1 el FS cambia, X5 E1g18). En el berlinés
  la franja, del ancho del diámetro de la pila, va solo desde la coronación hasta el fondo (MB-E31.7): véase «Las pilas del berlinés bajo
  el fondo».
- **Suelos.** Dos materiales Mohr-Coulomb: «Suelo retenido» sobre la cota 0 y «Suelo bajo el fondo» debajo, con γ, φ′, c′ del documento
  (y γ_sat con agua). En el voladizo con el recubrimiento mayor que el espesor de la losa, el suelo entre la losa y la cota 0 pasa
  a ser «Suelo bajo el fondo».
- **Anclajes del berlinés.** Un refuerzo `anchor` activo por fila, con la cabeza en la cara a la profundidad de la fila, la
  inclinación y el espaciamiento del documento; capacidad = carga de diseño del informe, largo libre y bulbo del informe, y
  arrancamiento `bond` con la transferencia última entre el factor de seguridad.
- **Las pilas del berlinés bajo el fondo no se modelan** (MB-E31.7, texto de MB-E32.12). Bajo el fondo el suelo es continuo y no se cuenta la
  resistencia de las pilas. El texto del puente, en la fila del diálogo, en el bloque «Revisión del muro» y en el PDF, es el mismo: «Las
  pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los
  mecanismos bajo el fondo.» **No se afirma que el FS sea conservador ni que esté del lado seguro**: la superficie puede pasar entre
  pilas que en el muro trabajan juntas, y no hay un caso publicado que diga cuánto aportan. La primera versión llevaba la franja
  rígida continua hasta el pie y bajo el fondo daba FHWA 2,027 frente a 1,563 sin ella (un 30 % más). El pie para la revisión es la punta
  de la pila, (0; −D), por debajo de la franja. **Medición (MB-E34, X-34; cifras de MB-E37.8):** En cuatro muros en arena, contar las pilas como pilotes pasivos (presión de Ito y Matsui) subió el
  FS menos de un 0,3 % con su eje en la cara de la franja y de un 3 a un 6,5 % con el eje en el centro (hasta un 9,8 % con la malla de búsqueda que
  crea el puente), y no hay un caso publicado que lo valide. Esa malla sobrestimó el FS con la pila al centro de un 2 a un 4,5 % en FHWA y d4, y menos
  de un 1,5 % en m8 y S1. Las pilas se contaron con el eje vertical del fondo a la punta, con tope de corte 0,6·F_y·d·t_w y de momento F_y·S_x, y los
  topes del perfil nunca gobernaron. El aumento depende de tomar como sobrecarga el suelo retenido sobre el fondo, y ningún caso publicado lo
  respalda. Por eso las pilas no se modelan: el texto del diálogo nombra esa medición y no dice que el FS sin pilas sea conservador.
- **Sobrecarga.** Una carga uniforme desde el extremo izquierdo hasta la cara trasera del muro (el talón en el voladizo: el
  muro no cuenta la sobrecarga sobre el talón como peso).
- **Agua** (solo la tablestaca, MB-E31.8): horizontal a la profundidad del documento, al mismo nivel a ambos lados del muro, como la
  hipótesis del muro.
- **Sismo** (solo el voladizo, MB-E31.1): el diálogo ofrece «k_h para la revisión»: el estático y cada k_h de la lista del muro que tiene
  solución y es menor que el k_h,lím del propio muro; por omisión, el mayor de ellos, y la fila dice cuál es. Un muro con k_h = 0 y k_v ≠ 0
  (o un barrido que trae ese caso con solución) ofrece además «Solo vertical (k_h = 0, k_v = …, en el talud)», que lleva el k_v del muro
  con el signo del talud (k_v del talud = −k_v del muro) y nunca se rotula «Sin sismo» (MB-E32.5); sin filas sísmicas ni `kh_limit` en el
  informe no se ofrece ningún k_h > 0 (solo «Estático») y una nota lo dice. La fuerza horizontal actúa hacia la excavación. Sin sismo en el
  muro, el talud queda estático.
- **Búsqueda.** Circular con entrada en la coronación detrás del muro y salida en el fondo delante, con Bishop, Spencer y
  Morgenstern-Price y 50 dovelas. Sin esas restricciones, el motor encuentra arcos someros (FS 1,06 en un arco de 0,33 m en
  el borde de una sobrecarga, X7a), que no son una estabilidad global. **Es solo circular**: con superficies no circulares el FS puede
  ser bastante menor (véase «Búsqueda circular y no circular»).

### Casos y cifras

| Caso | Referencia | Motor | Diferencia | Estado |
|---|---|---|---|---|
| GEO5 cap. 8, superficie publicada (17,61; 3,08; R 7,81), Bishop | 1,82 | 1,836 | +0,9 % | validado, ±2 % |
| El mismo, Spencer | 1,79 | 1,800 | +0,6 % | validado, ±2 % |
| El mismo, Morgenstern-Price | 1,80 | 1,807 | +0,4 % | validado, ±2 % |
| GEO5 cap. 8, búsqueda restringida, Bishop | 1,82 | 1,787 | −1,8 % | validado, ±3 % |
| GEO5 cap. 8, búsqueda restringida y no circular (3 semillas, 33 vértices), Spencer | 1,58 (poligonal) | 1,457 | −7,8 % | **no validado**, fuera de ±5 % |
| El mismo, Morgenstern-Price | — | 1,342 | — | sin referencia |
| FHWA-IF-99-015, ap. A, ej. 1, por el puente (franja solo hasta el fondo), Bishop / Spencer / M-P | 2,5 y 2,6 | 1,563 / 1,575 / 1,583 | −37,5 % / −37,0 % / −36,7 % frente a 2,5 | **no validado**, regresión ±0,5 % |
| El mismo con la búsqueda no circular del botón, Spencer / M-P | 2,5 y 2,6 | 1,110 / 1,097 | −55,6 % / −56,1 % frente a 2,5 | **no validado**: el motor avisa `negative_lambda`, `multiple_admissible_roots`, `negative_effective_normal` y `non_circular_large_change`; sin prueba que lo fije |
| El mismo con la franja continua hasta el pie de la primera versión, Bishop / Spencer / M-P (circular) | 2,5 y 2,6 | 2,027 / 2,047 / 2,054 | −18,9 % / −18,1 % / −17,8 % frente a 2,5 | ya no aplica: la representación cambió (MB-E31.7) |
| Craig, ejemplo 6.4, por el puente, Bishop / Spencer / M-P | sin FS publicado | 1,526 / 1,528 / 1,534 | — | regresión ±0,5 % |

- **GEO5, manual de ingeniería, parte 1, cap. 8** (talud con muro de gravedad, pp. 68 a 76 del PDF): el motor reproduce el FS
  publicado a ±2 % sobre su superficie, que no cruza el muro. **No valida la representación del muro como región rígida**: ese FS es
  idéntico con c′ = 0 y φ′ = 0 en el muro, porque la superficie publicada no lo toca (RMA-A-05), y el modelo es un muro de gravedad
  escrito a mano que el puente no puede generar (RMA-C-02). La asignación de cada interfaz a un suelo y la forma del muro son lecturas
  de la figura. El modelo está en `apps/web/src/bridge/fixtures/`, con la fuente y la página, y lo corre
  `bridge/globalStability.engine.test.ts` con el WASM. Con el análisis poligonal de ese capítulo (Spencer, 1,58) el motor da 1,457 con la
  búsqueda no circular del botón (−7,8 %, con el aviso `non_circular_large_change`) y 1,430 con la de X7a (−9,5 %): fuera de ±5 %, así
  que la línea de validación dice «no validado» con la cifra medida. No se ajustó la representación para forzarla.
- **La línea de validación del bloque** es la misma para todos los tipos de muro: el motor de taludes está verificado en sus casos de
  verificación; la representación del muro como región rígida no tiene un caso publicado que la valide para ese tipo de muro; y GEO5,
  cap. 8, reproduce el FS publicado a ±2 % sobre una superficie que no cruza el muro. En FHWA agrega el FS del motor frente a 2,5 y su
  diferencia (calculados con el resultado vigente).
- **FHWA ej. 1 no está validado**: la fuente da 2,5 y 2,6 como el mínimo tras cada anclaje, sin método, programa ni superficie, y con
  datos que se contradicen (γ de la arena densa 18 o 20; empotramiento 2,0 o 2,5 m; bulbo 8,9 o 12 m). El FS del motor se fija
  como regresión, no como acuerdo con la fuente. Con la representación de X7a (sin sobrecarga, la arena densa desde 1 m sobre el fondo, franja de 0,3 m) la
  diferencia fue de −11 a −14 %; con la del puente, que lleva la sobrecarga de 11 kPa y los suelos de dos regiones, fue de −18 a −19 % con
  la franja continua bajo el fondo y es de −37 % (FHWA ≈ 1,56) con la actual, que no cuenta las pilas bajo el fondo: ese −37 % no se
  explica ni se cierra con este modelo, y no hay un caso que diga cuánto aportan las pilas.
- **El voladizo de GEO5** (manual n.º 2, cap. 2) **sigue pendiente**: da una «utilización» de la estabilidad global de 40,8 % sin definirla.
  Si fuera demanda sobre resistencia, el FS sería 2,45 y el motor da 2,29 (−6 %), pero la fuente tampoco permite modelar su llave de cambio
  de base. No se usa como referencia hasta confirmar la definición.

### Lo que no se traslada

El vuelco, el deslizamiento de la base, la capacidad de soporte, los momentos y el perfil de la pila, la deflexión, el pretensado
de los anclajes y la interfaz muro–suelo siguen en el diseño del muro: la revisión mide el equilibrio global del conjunto y no
reemplaza el diseño estructural del muro ni la capacidad de soporte.

### Cuándo se bloquea el resultado

- **Si alguna dovela de cualquier método que convergió tiene la base en el material «Muro (región rígida)»** (`slices[].material` del
  informe; se reconoce como se describe en «Qué material es el muro»), o la distancia con signo bajo el pie es negativa, el FS no es el de estabilidad global (sobre una superficie que cruza la
  región rígida el FS se infla: 5,8 en el corte de X5; 4,123 frente a 2,162 con 9,9 mm dentro de la tablestaca de Das) y el resultado
  se bloquea. No hay tolerancia geométrica: la de 0,01 m de la primera versión dejaba pasar lo que la revisión debe atajar (RMA-A-04).
  Rozar la esquina sin dovelas en el rígido no bloquea (0,014 m en GEO5 con búsqueda restringida).
- **El bloqueo se ve en todo lo que muestra el FS:** el chip de la cabecera («Bloqueado: la superficie cruza el muro», sin FS), el HUD
  («FS no válido para la estabilidad global»), el anuncio vivo, la vista Informe y el PDF del talud, que llevan una sección «Revisión del
  muro» antes de los datos y los resultados, con «FS no válido» junto a cada método. La tabla de Resultados marca «FS no válido (cruza el
  muro)» en cada método con base rígida y deja el valor crudo solo como diagnóstico rotulado; el CSV agrega la columna `fs_valido_global`
  solo si algún método cruza el muro.
- **El bloqueo no depende del origen** (MB-E32.1). Con el origen descartado o sin origen (un archivo reabierto, un borrador sin origen), una
  base en el material del muro bloquea igual, con «La superficie cruza la región rígida del muro: el FS no es válido para la estabilidad
  global»; el texto de vigencia («El talud cambió…» o «Este talud no conserva el origen del muro…») se agrega al bloqueo, no lo
  reemplaza. Sin cruce y sin origen no hay bloque: es un talud como cualquiera.
- **La distancia bajo el pie** se mide en la vertical del pie contra la unión de los polígonos rígidos (las juntas internas no son borde) y
  se informa con su signo: positiva si la superficie pasa bajo el fondo del muro, negativa si lo cruza.
- **El berlinés tiene el pie bajo la franja** (la punta de la pila, MB-E31.7). Si la crítica pasa bajo el fondo de la franja pero sobre la
  punta (en FHWA, a unos 0,24 m bajo el fondo; la punta está a 2,00 m), no cruza ningún polígono rígido, así que no bloquea, y tampoco
  «pasa bajo el pie»: el bloque dice «La superficie crítica corta el tramo empotrado de las pilas (a d m bajo el fondo; la punta está a D m).
  Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los
  mecanismos bajo el fondo.», con d y D calculados con la geometría del origen. Bajo la punta, la distancia es la de la superficie a la punta.
- **Los anclajes pueden no intervenir.** Con refuerzos de fuerza dada, la búsqueda puede esquivarlos y el FS mínimo es el de una
  superficie que no los cruza (aviso `reinforcement_outside_mass`, que el bloque repite). En FHWA ej. 1, la crítica cruza los dos anclajes.

### Qué material es el muro (MB-E32.1, MB-E33.1 y MB-E35)

**Desde MB-E35 el muro tiene un rol explícito en el formato (`materials[i].role: "rigid_wall"`, formato 0.9) y el criterio tiene dos
modos.** Si **algún** material del documento tiene `role`, el muro es **solo** el material con `role: "rigid_wall"`: un suelo con c′ = 5000 kPa
y φ′ = 45°, o con el id «muro-rigido», no es muro, no se protege, no bloquea el FS y no recibe la nota del id reservado. Si ningún material
tiene `role` (los archivos anteriores al rol), rige el criterio heredado que sigue, sin cambios. El puente muro → talud escribe el rol en el
material rígido que crea, y el documento queda en la versión 0.9. Un solo predicado (`bridge/rigidMaterial.ts`) sirve a la revisión del muro
(el bloqueo del FS en el HUD, la tabla, el bloque «Revisión del muro», el Informe, el PDF y el CSV), al puente de entrada, a la protección del
editor y a «Dividir región». **El bloqueo cuenta solo bases de suelo (MB-E37.1):** una dovela aérea toma el material de la región que tiene debajo, así que una
superficie que pasa por el aire sobre el muro no cruza el muro y no bloquea el FS, igual que en el aviso del motor; la medida bajo el pie del muro no cambia.

**Garantía (MB-E35.5 y MB-E37.4; manda sobre la de MB-E33.1 y MB-E33.9, que siguen como se describe abajo para los archivos sin rol).** El muro es el
material con `role: "rigid_wall"`, que solo crea el diseño de muros: **en la aplicación no hay forma de quitarlo ni de crear otro.** El material con
rol es de solo lectura (su tarjeta dice que es el muro rígido y que lo crea el diseño de muros) y el reductor rechaza, con «El rol de muro rígido
solo lo crea el diseño de muros.», toda acción que quite el rol, cree un material con rol (panel, paleta, pegado o importación que agrega), se
lo agregue a otro material o duplique el material con rol. «Nuevo material» con c′ = 5000 kPa y φ′ = 45° se acepta en un documento con rol: es un
suelo. «Solo cambiar la etiqueta» de unidades se decide solo por el material con rol (MB-E33.11.d sigue valiendo para él: pasar entre SI e
imperial cambiaría su c′ en kPa); el caso `created` no se aplica a un material sin rol. Quitar el material con rol cuando ninguna región lo usa
sigue permitido (el muro sale del modelo); se rechaza si en el documento hay un suelo con las cifras o la identidad del criterio heredado, porque
sin el rol ese suelo pasaría a ser el muro. El rechazo nombra la causa: «Sin «{muro}» el modelo ya no tendría un
material con rol, y «{suelo}» (c′ = 5000 kPa con φ′ = 45°, o el id y el nombre reservados) se leería como el muro: cambie antes ese material.» (en plural,
«{a}» y «{b}» … se leerían; MB-E37.2). **Un archivo editado a mano decide el modo: si quita el rol de todos los materiales, vuelve al criterio
heredado; si agrega el rol a otro material, solo los materiales con rol son el muro y los demás se calculan como suelo, aunque tengan las propiedades
o el id y el nombre del muro heredado.** Solo quien quita el rol y además cambia las propiedades y la identidad modela otro material, y la aplicación no
puede saber que era el muro. Abrir un archivo (`doc/load`) no pasa por la invariante.

**El aviso `rigid_wall_crossed`.** El motor lleva solo el código en `warnings` de cada método cuya superficie tiene al menos una base de suelo en un
material con rol; la aplicación calcula el nombre y las cifras desde `slices[]` y lo muestra como nota del método (tabla de resultados,
Diagnósticos y «Avisos y notas» del informe PDF; el CSV lista el código): «La superficie pasa por el muro rígido «{nombre}» ({n} de {m} bases): el
FS de este método no vale para la estabilidad global; revise el modelo en el diseño de muros.» No cambia el FS ni el estado del método.

El criterio heredado, para los archivos sin `role`: un material
es **muro rígido** si (a) tiene las propiedades que escribe el puente (c′ = 5000 kPa y φ′ = 45°), o (b) tiene `id = "muro-rigido"` y el
nombre «Muro (región rígida)». **El criterio (a) mira las unidades del documento** (MB-E33.10.a): la cohesión se lleva a kPa con el mismo
factor que «Convertir los valores» y debe valer 5000 con tolerancia relativa de 1e-9 (φ′ exacto). En un modelo imperial el muro convertido
(104 427,17 psf) se reconoce, y un material con c′ = 5000 psf y φ′ = 45° (una roca meteorizada, ≈ 239 kPa) **no** es el muro: es un suelo
editable que no bloquea. Un material con `id = "muro-rigido"` que no cumple ni (a) ni (b) no es muro: no bloquea, y el bloque de
diagnóstico dice «El material «{nombre}» usa el identificador reservado `muro-rigido` pero no tiene las propiedades de la región rígida del
puente; no se trata como muro». `docs/formato-ogs-json.md` documenta el id y las propiedades reservadas.

**Garantía y límite (MB-E33.9 y MB-E33.10, R-E-01 y R-P-01 a R-P-07).** En el editor de taludes el material que cumple el criterio queda
**protegido**: el panel Materiales muestra su nombre, id, modelo y parámetros (incluido γ) solo para leer, con el texto «Este material
representa el muro (región rígida del puente). Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.», y la tarjeta
muestra, también de solo lectura, todo lo que el motor usa del material (leyes con sus tablas, Hoek-Brown, SHANSEP, curva τ–σ′n,
resistencia residual, anisotropía y juntas; R-P-05). El reductor del editor comprueba una **invariante** con el documento de antes y el de
después de cada acción: ninguna acción deja con el mismo id un material que era protegido y ya no lo es, ni agrega una copia de él
(mismos campos salvo id y nombre) sin protección; la acción se rechaza, el documento no cambia y queda un aviso con el texto de arriba.
Eso cubre `material/upsert` (panel, paleta o pegado), la conversión de unidades (los redondeos de ida y vuelta), la importación de regiones
y cualquier acción futura. Además:

- **«Dividir región» sobre el muro** no crea una copia del material: las dos partes conservan el material del muro y el anuncio lo dice
  («Las dos partes conservan el material del muro.»); si el usuario eligió otro material en el panel para la parte nueva, esa parte lo usa
  (es reasignar).
- **Solo el puente crea el muro**: `material/upsert` rechaza crear un material protegido o volver protegido uno que no lo era (c′ = 5000 kPa
  con φ′ = 45°, o el id «muro-rigido» con el nombre «Muro (región rígida)»), con «c′ = 5000 kPa con φ′ = 45° (o el id «muro-rigido» con el
  nombre «Muro (región rígida)») está reservado al muro que crea el puente; use otro valor.» El formulario «Nuevo material» queda abierto con
  ese texto, y una tarjeta editada a esos valores vuelve a lo que tiene el modelo. El puente, que arma el documento entero, sí crea el muro.
- **«Solo cambiar la etiqueta» de unidades** (MB-E33.11.b, d y e; R-Q-02, R-Q-03 y R-R-01 a R-R-06) la decide la misma invariante, no una regla
  aparte, y además no cambia la resistencia del muro: se deshabilita si quitaría la protección de un material del muro, si cambiaría su cohesión
  en kPa (pasar entre SI, o un sistema sin convención, e imperial: 5000 kPa pasaría a leerse como 5000 psf) **aunque siga protegido por su id y
  su nombre, el muro del puente incluido**, o si volvería protegido un material que no lo era (`created`). La opción deshabilitada dice qué
  hacer: con un sistema conocido, «Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los valores».»; con un sistema
  sin convención conocida (que el criterio cuenta como SI), «SI» se ofrece (no cambia el muro) y la imperial dice «Cambie primero la etiqueta a
  «SI» (el muro ya cuenta en SI) y después use «Convertir los valores».»; si el material del muro no está en ninguna región, «El material «…» del
  muro sigue en la lista aunque ninguna región lo usa: quítelo en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».» (con
  varios: «Los materiales «A» y «B» del muro siguen en la lista…»); y en `created`, «Cambiar solo la etiqueta haría que «…» valga c′ = 5000 kPa
  con φ′ = 45°, que está reservado al muro del puente: use «Convertir los valores».», o, con un sistema sin convención (donde no hay conversión),
  «…; con un sistema sin convención no se pueden convertir los valores: cambie ese material en Materiales.» «Convertir los valores» queda como
  siempre. La firma del origen del talud incluye las unidades (R-P-07). Un `units` vacío o de solo espacios cuenta como SI.
- **Etiquetas de unidades sin convención («psf», «US», «cgs», «si»)** (MB-E33.11.e.3, R-R-03): la aplicación y el motor solo leen como imperial
  una etiqueta que empieza por «imp» (sin distinguir mayúsculas); cualquier otra cuenta como SI. Un archivo con valores imperiales rotulado
  «psf» o «US» ya se calcula como SI (también el peso del agua por defecto), y una roca con c′ = 5000 y φ′ = 45° en él se reconoce como muro y
  queda protegida. **Use «imperial» en el archivo.** La salida dentro de la aplicación es reasignar la región a otro material (o quitar el
  material cuando ninguna región lo usa). El rol explícito del formato (MB-E35) elimina esta heurística en los documentos que lo tienen.
- **El criterio por propiedades es solo de Mohr-Coulomb** (MB-E33.11.e.5, R-R-05): un material con `model` distinto de `mohr_coulomb` que
  arrastra `cohesion = 5000` y `friction_angle = 45` no es el muro, y se puede editar. El criterio (b), por id y nombre, no cambia.
- **Sigue permitido** asignar la región del muro a otro material (el muro deja de estar en el modelo y el FS es el de ese material; el
  anuncio dice «La región del muro quedó con «…»: el muro ya no está en el modelo y el FS es el de ese material», o, si alguna región
  conserva **cualquier** material protegido (no solo el mismo id), dónde sigue el muro y con qué material: «…el muro sigue en el modelo en la
  región 4 («Segundo muro»).», MB-E33.11.a), deshacer, rehacer, guardar y abrir. Un suelo propio con el id reservado que no cumple el criterio no se protege
  y sigue editable (con su nota).

Por eso, **en la aplicación ninguna acción quita la protección de un material del muro ni crea una copia sin protección (MB-E33.11.c).** El
muro solo sale del modelo por una acción que quita o reasigna su región (reasignar la región a otro material, eliminar la región, reemplazar
las regiones al importar), y entonces el FS es el del modelo resultante; el material del muro puede seguir en la lista sin región, y sigue
protegido. **Abrir un archivo (`doc/load`) no pasa por la invariante:** un archivo editado fuera de la aplicación (cambiar a la vez el nombre
y las propiedades) puede no tener la protección, y entonces la aplicación no puede saber que era el muro. **El límite
inverso:** un archivo abierto con un material *natural* que cumple el criterio (por ejemplo, una roca de c′ = 5000 kPa y φ′ = 45° en SI, o con
el id y el nombre reservados) se trata como muro: queda protegido y bloquea el FS si una base cae en él; la aplicación no puede distinguirlo de
un muro sin un campo explícito, y el único modo de usarlo es otro valor (por ejemplo, 5100 kPa). Ese campo existe desde MB-E35 (`role`, 0.9): un
archivo que lo tiene en algún material no aplica esta convención, y el suelo de 5000/45 es solo un suelo.

### Vigencia y descarte de la revisión

- **El origen del talud** (polígonos rígidos, pie y anclajes) no va en el archivo (el formato guarda el rol del muro, no su origen). Se guarda en el
  borrador del editor, con la misma clave, y vuelve con «Recuperar el borrador»; si se guarda un archivo y se vuelve a abrir, el talud
  ya no trae origen: la distancia al pie y la representación no se pueden revisar, pero si la superficie cruza la región rígida el
  resultado se bloquea igual (MB-E32.1); sin cruce no hay bloque.
- **Desactualizado:** con una edición pendiente de calcular, el bloque dice «Resultados desactualizados: pulse «Calcular»» y no muestra ni
  la distancia ni la validación.
- **Se descarta** («El talud cambió: la revisión del muro ya no aplica.») cuando cambian las regiones (o se reasigna una), c′, φ′, γ, γ_sat
  o r_u del material «Muro (región rígida)» (MB-E32.10), los refuerzos (se quitan, o cambian sus cabezas, puntas o capacidades), o k_h o
  k_v. No revive al deshacer. Abrir, crear o recuperar otro documento lo descarta: el bloque no aparece.
- **La comparación con el ejemplo publicado** (MB-E32.4 y MB-E33.4). La línea «FHWA-IF-99-015, ej. 1: el motor da X frente a 2,5
  publicado» aparece solo si el muro de origen es igual, campo a campo en sus entradas, al ejemplo canónico del catálogo **y** el talud
  calculado conserva las entradas del talud que creó el puente (materiales, regiones, agua, cargas, refuerzos, unidades, sismo, grieta y
  estado de resistencia). Si se edita después, por ejemplo φ′ del suelo retenido de 33° a 25°, la línea dice «Modelo modificado: no se
  compara con el ejemplo publicado». Cambiar solo el título no cambia la comparación; tampoco el número de dovelas, los métodos ni el botón
  «Buscar también superficies no circulares», que no son entradas del problema (la fuente no da método ni superficie). Un borrador
  guardado antes de MB-E33 no trae la firma de las entradas y no compara.

### Búsqueda circular y no circular

La búsqueda del talud es circular. En los mismos taludes del puente, una polilínea admisible da entre 9 y 30 % menos (Spencer, medido con
la CLI y el WASM; FHWA ej. 1: 1,575 → 1,110 con la franja solo hasta el fondo, con avisos del motor, y 2,047 → 1,628 con la franja continua
de la primera versión; Craig 6.4: 1,528 → 1,384; Das, con el agua de la primera versión: 2,194 → 1,719), y GEO5, cap. 8, publica 1,58
poligonal frente a 1,82 circular. El bloque lo
dice, y su botón «Buscar también superficies no circulares» activa en el mismo modelo el refinamiento no circular del editor (3 semillas,
33 vértices, sin Bishop, que no se admite), recalcula e informa el mínimo de las dos con el método y el tipo de superficie (MB-E32.2:
conserva el resultado circular de justo antes del botón, Bishop incluido, para compararlo). Ese resultado vale solo para el cálculo que
sigue al botón: si el modelo cambia después (por ejemplo, otro número de dovelas) y se recalcula, el texto nombra los métodos de la
corrida vigente («Circular 1,597 (Spencer; Bishop no se calculó en esta corrida)») y no dice «de las dos búsquedas» (MB-E33.5). El
bloqueo vale también para esas superficies. Todo mínimo no circular lleva la línea «Búsqueda no circular: el FS es sensible a la
discretización; repita con otro número de dovelas antes de usarlo.», y el bloque agrega «El motor marcó esta búsqueda con avisos (ver
Diagnósticos)» si cualquier método de la búsqueda trae `negative_lambda`, `multiple_admissible_roots`, `negative_effective_normal`,
`negative_effective_normal_major`, `interslice_shear_exceeds_strength` o `non_circular_global_tension_rejected`, sea nota o aviso
(MB-E32.3). Las cifras no circulares tienen su propia incertidumbre: Spencer y Morgenstern-Price difieren hasta
un 8 % entre sí, y el motor avisa `non_circular_large_change`.

### Lo que la revisión no compara

El FS mínimo exigible lo fija la norma o el criterio del proyecto: la revisión no lo compara. Tampoco revisa la capacidad de soporte, las
etapas constructivas (FHWA da 2,5 y 2,6 tras cada anclaje, es decir, por etapa) ni la condición no drenada (el berlinés exige c′ en los
dos estratos).

## Diseño de un muro desde un talud

El ítem «Diseñar un muro desde este talud…» del menú «Archivo» del talud (MB-E24) arma un muro a partir del talud. Lo que el muro
representa mal, o no representa, se nombra o bloquea; nunca se pierde en silencio.

- **Resistencia.** Se copia el par de resistencia que usa el análisis del talud: con `strength_state: "residual"`, el residual, y la fila
  lo dice («se copió la resistencia residual (la del análisis del talud); la de pico es φ′ = …, c′ = …: elija en el muro cuál
  corresponde al diseño», MB-E33.2). Anisotropía, juntas y cualquier otra ley o modificador del material que el muro no representa se
  nombran en una fila «no se copia» y en el aviso final, que no dice «No falta ningún dato» si hay algo nombrado. Con φ′ de pico 35° y
  residual 10°, la ficha de una tablestaca pasa de 5,45 a 28,84 m: una sensibilidad entre alternativas, no una indicación de cuál
  corresponde al diseño.
- **Suelo por zonas** (MB-E32.6 y MB-E33.3). Se intersectan los polígonos de las regiones del talud, sin muestreo, con dos rectángulos, de
  altura H (la del muro): el **retenido**, del pie de la cara a 2H detrás de la corona, y el **de bajo el fondo**, de H delante del pie a 2H
  detrás de la corona (con la cara vertical coincide con la corona; con una cara inclinada, la zona llega hasta el mismo extremo
  retenido). La zona bajo el fondo va de H hacia abajo, y de **2H en la tablestaca**, cuya ficha suele estar entre 1,2 H y 2 H. En cada
  zona se cuentan materiales distintos por `id` (dos regiones del mismo material son uno) con área de intersección > 1e-6·H², calculada en
  coordenadas locales (invariante por traslación). Más de un material en una zona que el tipo de muro representa con un solo estrato
  bloquea, con los nombres y la zona. La tablestaca bloquea también con `below-none` cuando no hay suelo bajo el fondo. La fila «Otros
  materiales del talud» nombra los materiales; en la tablestaca dice «la tablestaca usa un solo suelo a ambos lados; los estratos bajo el
  fondo más allá de 2H no se revisan».
- **Qué material es el muro.** El puente talud → muro bloquea si el talud trae la región rígida del puente (véase «Qué material es el
  muro» más arriba): el muro de un talud creado desde otro muro no es suelo.

## Web: lo que se corrigió en el bloque CM y lo que sigue abierto

Los *Known issues* de la web de la 0.5.0 y de la 0.5.1 quedaron corregidos en el bloque CM, publicado con la
0.6.0:

- **Borradores del editor (0.5.0):** tras «Nuevo» o «Abrir», todo borrador se reinicia desde el documento nuevo (`useDraft`
  depende de `docEpoch`); en una fila de vértice, confirmar `x` no toca el borrador de `y`; «Agregar punto», «Quitar» y
  «Quitar piezométrica» quedan deshabilitados mientras haya una fila con borrador pendiente, y lo explican; Ctrl+Intro calcula
  aunque el foco esté en un campo de texto, después de confirmarlo.
- **Pantallas de 640 px de alto o menos (0.5.1):** a scroll 0, ningún control interactivo queda bajo el pie fijo, en 8
  viewports y 7 estados (0 controles cruzados). Las cabeceras se compactan a 360 px de ancho o menos.
- **Ventanas de unos 800 × 600 (0.5.1):** el lienzo se reencuadra cuando cambia la caja del modelo por una edición, solo si la
  vista sigue en el último encuadre automático; el recuadro no tapa el modelo.
- **Guiones e2e (0.5.1):** `u3o_onboarding`, `u6d_drafts`, `w1e_polilinea` y `r2i2_tablestaca_inclinada` pasan. La regresión
  tiene 51 guiones, con OK = 1302 y FAIL = 0 (en la base de la 0.5.1: OK = 1226 y FAIL = 2, y dos guiones cortados).

Después de la revisión adversarial RCM (lente B), la web corrigió además:

- **Informe PDF:** la semilla global sale entera (`9007199254740991`, no `9007200000000000`); la figura dibuja la superficie del
  método que rige (la del lienzo y el recuadro), no la del primero que convergió; los rótulos de carga quedan dentro del
  recuadro; y la tabla «Búsqueda global» no parte «Morgenstern-Price». Con varios métodos y el mínimo en otro que el primero,
  **el PDF cambia frente a la v0.4.0** (cinco modelos de los guiones de identidad): es una excepción declarada
  (E17f §2), no un cambio oculto.
- **Salidas:** el recuadro del FS lleva una línea «Búsqueda global: ganó (bloque)», «…(recocido)», «no mejoró el refinamiento» o
  «sin candidatos», con una marca de aviso si salió `non_circular_global_tension_rejected`; el chip de convergencia parcial
  lleva el FS mínimo; la tabla del refinamiento dice «Polilínea (global)» cuando la polilínea viene de la búsqueda global; la
  Ayuda describe el descarte sucesivo y la nota de tracción, y la leyenda de atajos dice que Ctrl+Intro, Ctrl+S y Ctrl+O
  también actúan dentro de un campo de texto.
- **Editor:** un `algorithm` de `global` fuera de `auto`, `block` y `annealing` se rechaza al abrir el archivo (antes se
  mostraba como «Automático» y una edición no relacionada lo borraba); los 7 ejemplos destacados tienen como nombre accesible
  su texto visible (WCAG 2.5.3) y el filtro tiene su etiqueta; «Nuevo material» se reinicia con cada documento; la tabla de OCR
  por cota de SHANSEP bloquea «Agregar fila» y «Quitar» con una fila pendiente y no inserta filas vacías; y deshacer la
  importación sobre el modelo de arranque restaura el rótulo «Ejemplo» y el estado limpio.

**Lo que sigue abierto** en la web:

- **Rótulos de carga apilados en el lienzo.** En V051, con varias sobrecargas cercanas, los rótulos `q = …` del lienzo se
  apilan unos sobre otros y se leen mal. El informe PDF ya no tiene el defecto.
- **La versión en memoria es un piso, no la mínima.** `doc.version` sube cuando un campo la exige y nunca baja; al desmarcar
  «Búsqueda global», el documento en memoria queda en 0.7 y el archivo que se guarda, en 0.6 (el archivo y el motor reciben
  siempre la versión mínima de los campos). Es una decisión, no un defecto del archivo, pero la versión que se ve en memoria
  puede no coincidir con la que se guarda (RCM-B-14; [formato](formato-ogs-json.md#versión-mínima-07)).
- **Mensajes de enum con el tipo equivocado.** Un `algorithm` numérico, o un método o una función entre dovelas con un número,
  da `Json: el texto no es un JSON válido` y no `InvalidModel` (RCM-A-09). El motor da ese mensaje impreciso; el documento sí
  se rechaza.
- **La compuerta de los 5 minutos no se cierra sin el protocolo humano**, que mide el usuario
  ([`docs/cm/CIERRE_CM.md`](cm/CIERRE_CM.md)).

Las limitaciones del motor de la 0.5.0 (V002, Hoek-Brown en bajo confinamiento, la curvatura convexa acumulada y las demás de
arriba) siguen vigentes.

## Avisos geotécnicos de la aplicación

Estos casos están cubiertos por avisos en «Diagnósticos» y en el informe PDF:

- **`unit_weight_sat` (γsat) está verificado en cuatro casos publicados** (E15k): V082a, V082b, V088 y V089, que usan un
  `unit_weight_sat` distinto de `unit_weight` bajo la piezométrica. Cumplen sus checks y cSlope los reproduce
  ([índice de casos](../verification/cases/INDEX.md)). La aplicación ya **no** emite el aviso «γsat sin verificar»; sigue
  la nota de que γsat sea menor que γ. Sin línea piezométrica, γsat no interviene en el cálculo, y la verificación no
  cubre otras combinaciones: γsat con `ru` actúa (la piezométrica define dónde pesa `γsat`, véase la precedencia de `ru`
  más abajo), pero ningún caso con oráculo lo comprueba.
- **La piezométrica se prolonga en horizontal hasta los bordes del modelo** cuando no cubre todo su ancho, con el nivel
  de su extremo más cercano. Se dibuja punteada y la leyenda dice «Piezométrica (extrapolada)». Una línea **con nombre**
  (`water.piezometrics`, formato 0.10) que se prolongó al consultarla en el análisis da además la nota informativa
  `piezometric_line_extended`, con su id en `extended_piezometrics`; la línea por defecto no la da (identidad de la 0.9).
- **`ru` tiene precedencia sobre la piezométrica en la presión de poros:** si un material tiene `ru` y el modelo también
  tiene línea piezométrica, ese material usa `ru` para `u` y la piezométrica no resta presión de poros. **`γsat` sí usa la
  piezométrica:** el suelo bajo la línea pesa `unit_weight_sat` aunque el material tenga `ru` (ACADS 1(a) con círculo fijo, `ru = 0,2` y
  una piezométrica bajo el terreno que corta la masa: con `γsat = 22` la suma de pesos de las dovelas pasa de 928,3 a
  997,5 kN/m y Bishop de 0,7924 a 0,7827). El agua embalsada, en
  cambio, sigue cargando la dovela con su peso y su empuje, y `u = ru·(W + V)/b` ([más arriba](#agua-embalsada-con-ru-sin-oráculo)).
- **Agua sobre el terreno (nota `water_above_ground`).** Es informativa: «La piezométrica queda sobre el terreno: el agua
  embalsada se incluye con su peso y su empuje horizontal (sin sismo).» Los resultados guardados con la v0.3.0 no
  incluían ese peso ni ese empuje ([excepción a la identidad](#excepción-a-la-identidad-con-la-v030-agua-sobre-el-terreno)).
  Se emite también cuando la superficie analizada recibe términos de agua embalsada no nulos aunque ninguna dovela quede
  bajo una piezométrica sobre el terreno (peso del agua mayor que 0 o empuje distinto de 0, incluido el de un paramento
  vertical de presa, E15l-5): sin esa regla, una presa con muro vertical cambiaba su FS en un 26 % sin la nota (la presa de B-03, con muro en x = 20 de
  y = 2 a 14 y embalse a y = 10: Bishop 1,0010 con la v0.3.0 y 1,2629 ahora, ya con `water_above_ground`).
- **Unidades imperiales con agua:** el peso unitario del agua (γw) debería ser explícito (se usa 62,4 pcf). Si falta, el
  motor toma 62,45 pcf y emite el aviso `water_unit_weight_default` (E15m-6), y la web lo informa como nota sin bloquear
  el cálculo (E15m-9). Un valor explícito menor que 20 pcf, como 9,81, es de kN/m³ y sí bloquea el cálculo, tanto en el
  editor como en «Casos».
  El motor nunca convierte los números del modelo: los interpreta en las unidades declaradas. Al cambiar de sistema, la web
  ofrece convertir los valores del modelo (el FS no cambia) o cambiar solo la etiqueta.
- **γw por defecto del motor (E15l-6, R12B-01):** si falta `water.unit_weight`, vale 9,81 kN/m³ en `SI` y, en `imperial`,
  el resultado de convertir 9,81 kN/m³ con el mismo factor que usa la web (alrededor de 62,45 pcf), en lugar de 9,81 sin
  mirar las unidades ([tercera excepción a la identidad](#tercera-excepción-a-la-identidad-con-la-v030-γw-por-defecto-en-imperial-e15l-6-e15m-6)). Rige para la piezométrica, el agua embalsada y el agua de la grieta, y el conversor a cSlope sigue
  la misma regla. Antes, una grieta con agua y sin `water`, convertida de SI a imperial, daba una fuerza `Pw` 6,37 veces
  menor y un FS mayor (grieta de 2 m: `Pw` 211,19 en lugar de 1344,40 lbf/ft y Bishop 1,71248 en lugar de 1,69865, +0,81 %). En
  el corpus, ninguno de los 15 modelos imperiales de `verification/cases/` usa agua (piezométrica o grieta con agua).
- **Convenciones de signo:** `kh` positivo va en el sentido del deslizamiento y `kv` positivo hacia abajo; el ángulo de
  la carga lineal se mide desde la vertical, positivo hacia +x. Otros programas pueden usar el signo contrario para
  `kv`: compare con cuidado. El informe PDF repite las convenciones.
- **Cargas puntuales o lineales:** pueden generar círculos diminutos con FS muy bajo bajo ellas. Fije un «ancho mínimo»
  de búsqueda y revise aparte la capacidad de soporte local.
- **Aviso de cortante entre dovelas** (`interslice_shear_exceeds_strength`): véase
  [arriba](#aviso-interslice_shear_exceeds_strength).
- **Notas de Hoek-Brown, SHANSEP y búsqueda no circular (v0.6).** Cuatro son informativas y una de estado (la lista de
  notas informativas es una sola, la de `acceptance.rs`, y un test de `verification/differential` comprueba que `run.py` la
  repite, E16z):
  - `hoek_brown_low_confinement`: alguna dovela de base `hoek_brown` tiene `σ′n ≤ sn(0)` y se tomó con la envolvente
    completa; una vez por método. Revise la presión de poros y las grietas.
  - `shansep_nonpositive_stress`: alguna dovela de base `shansep` tiene `σ′v ≤ 0` y queda con Su = 0; una vez por método.
  - `non_circular_large_change`: la polilínea baja el FS más de 15 % respecto del mejor círculo; revise la geometría.
  - `non_circular_not_refined` (E16x): se pidió `non_circular` y ninguna polilínea fue admisible (`evaluated` = 0); el
    resultado es el círculo. Una vez por método.
  - `hoek_brown_not_converged` (estado `not_converged`, `fos` `null`): el lazo no converge en 50 pasadas.
  Los textos de la web están en `apps/web/src/engine/warnings.ts`. Además, Diagnósticos avisa cuando σci es menor que
  1000 kPa o mayor que 300 000 kPa (a menudo un valor en MPa escrito como kPa).
- **Notas de refuerzos** (informativas): `reinforcement_outside_mass` (un refuerzo no aplica fuerza sobre la
  superficie), `reinforcement_compression_ignored` (un pasivo comprimido no aporta), `reinforcement_active_compression` (un activo
  se aplica comprimido y, en suelos con fricción, puede subir el FS: [el activo comprimido](#el-activo-comprimido-e14m-1-e14o-8-y-el-oráculo-instalado))
  y `structural_checks_not_covered`
  (hay pilotes o tablestacas: [el límite estructural](#pilotes-y-tablestacas-el-límite-estructural-f48)). El estado
  `no_capacity` de un cruce **no** emite nota: se ve en la tabla de fuerzas.

## Limitaciones numéricas conocidas del motor

Limitaciones que las revisiones adversariales ([`docs/reviews/`](reviews/)) dejaron abiertas, más las que dejó la
verificación de la ola B. Cada una indica el síntoma y el aviso que lo acompaña. Ninguna cambia la aceptación (los
checks de los casos publicados, [`verification/REPORT.md`](../verification/REPORT.md)) ni la batería diferencial (56/56 en D01-D14
con Bishop y Spencer; M-P, Janbu corregido, D15-D23, el bloque v0.5 D28-D42, con 58 OK, 2 explicados y 0 fallas, y el bloque
F3B, con 41 OK, 1 explicado y 0 fallas, en
[`verification/differential/REPORT.md`](../verification/differential/REPORT.md), con el detalle de D21 a D23 en
[`verificacion.md`](verificacion.md)). Las limitaciones de Spencer
(R4-01, R4-02, R5-05) valen también para Morgenstern-Price, que comparte su solver y sus guardas.

- **R4-01, selección de la raíz de λ en Spencer (resuelto por E12e):** entre varias raíces admisibles, Spencer elige
  la de menor F (conservadora), y a igualdad la de menor |λ|. Con la selección anterior (menor |λ|) 47 de 1008 casos
  bicapa diferían más de 1 % de cSlope. Aviso: `multiple_admissible_roots` (nota) cuando hay más de una raíz admisible.
  Residual: cuando cSlope sigue otra raíz, ogs puede quedar por debajo de cSlope (caso R4-01 (2): −7,08 %), por
  elegir la raíz de menor F, y con la nota `multiple_admissible_roots`.
- **R5-05, Spencer con tracción (decidido tras X7: se mantiene E12e):** cuando aparecen juntas las notas
  `multiple_admissible_roots` y `negative_effective_normal_major`, el FS de Spencer puede corresponder a una rama con
  tracción y quedar por debajo de Bishop (hasta −14,30 % frente a cSlope en la familia bicapa de superficie fija de X7;
  −13,9 % en R5-2). Se recomienda revisar Bishop y la distribución de N′. La alternativa evaluada (descartar las raíces con N′
  mayor si hay otra admisible) corrige 49 de 67 casos por debajo de cSlope, pero crea 9 por encima (hasta +10,13 % en
  superficie fija y +7,50 % en búsqueda), lo que contradice el criterio conservador. Evidencia:
  [`docs/fase1/exploracion/X7.md`](fase1/exploracion/X7.md). Aviso: `multiple_admissible_roots`,
  `negative_lambda` y `negative_effective_normal_major`.
- **E12f, cargas lineales fuera del bloque analizado:** una carga lineal que cae a más de `1e-9·ancho` del modelo fuera
  del bloque de suelo analizado no actúa, aunque esté muy cerca del pie de la superficie. Dentro de esa tolerancia, y en
  las fronteras de dovela o los extremos del bloque, sí actúa (reparto 50/50 entre dovelas compartidas). Aviso:
  `load_outside_mass`.
- **Cargas lineales y superficies locales (D13):** una carga puntual o lineal puede generar bajo ella círculos
  diminutos con m_α < `min_m_alpha` (en D13, un círculo de 0,67 m con FS 0,614 en cSlope, que avisa `low-m-alpha`).
  ogs los rechaza (E4b). Conviene fijar `search.min_width` (D13 usa 5 m, y entonces ogs y cSlope coinciden en
  +0,03 %) y revisar aparte la capacidad de soporte local bajo la carga: un análisis de estabilidad global no la cubre.
- **R4-02, paso fijo de 0,05 en el barrido de λ:** dos raíces admisibles dentro del mismo paso no se detectan y el
  resultado es `no_lambda_root`, aunque cSlope converge (p. ej., c_top = 74,05: cSlope 1,914138 y ogs sin FS).
  Aviso: `no_lambda_root`, con estado `not_converged` y sin FS. En Morgenstern-Price el barrido es sobre `λ·f̄`, con paso
  `0,05 / máx(f̄, f_máx/2)` (E13l-4), con `f̄` sobre las fronteras interiores del bloque de suelo
  ([MB-E36](#barrido-de-λ-de-morgenstern-price-sobre-el-bloque-de-suelo-mb-e36)); si `f̄ ≤ 0`, el estado es `no_lambda_root`. Un pico de `f` más angosto que una
  dovela, que cae entre dos fronteras, puede dar `f̄ = 0` y el estado `invalid` con `no_lambda_root`: use una función más
  ancha o más dovelas.
- **R4-03a, avisos de búsqueda:** `truncated_driving_mass` solo se evalúa en la superficie final. Si el círculo crítico
  ganador no está truncado, el aviso de un bloque descartado motriz de un candidato truncado se pierde.
  Aviso: ninguno en ese caso.
- **Frontera de `min_width` (E11d′):** la búsqueda no alcanza la frontera ancho = `min_width`. En el botadero de
  dos bancos con `min_width = 10`, ogs da 0,855 frente a 1,142 de cSlope (conservador). Aviso:
  `effective_width_below_min` y `truncated_mass`.
- **Bloques descartados que salen por una pared lateral (E11e′):** no se pueden clasificar, así que solo reciben la
  nota `truncated_mass`, aunque sean motrices. Aviso: `truncated_mass`.
- **Cierre de fuerzas con suelo casi sin peso (E13j-6):** el cierre y el residuo de momento se miden sobre
  `max(ΣW, ΣW*)` (W* es el peso con sismo y cargas), porque con γ = 1e-6 (problemas de Prandtl) ΣW es mucho menor que las
  fuerzas que mueven la masa. Sin cargas y con kv ≤ 0 la salida es idéntica; en 1206 corridas solo cambian V018, V077 y
  V078. Con cargas verticales grandes la escala puede ocultar un desequilibrio: véase
  [lo que sigue abierto](#lo-que-sigue-abierto) (R10A-03).
- **Polilínea totalmente sumergida (E15l-27, R12A-05):** Spencer, Morgenstern-Price y los dos Janbu rechazan con
  `invalid` y el aviso `no_driving` una polilínea fija que queda completamente bajo el agua embalsada (por ejemplo, la
  piezométrica en `y = 35 m` sobre una cresta en 20 m). La comprobación de la fuerza motriz de las polilíneas suma
  `W*·sen α + H·cos α` sin el término de poros de la base, y el empuje del embalse sobre la cara inclinada, que
  estabiliza, vuelve negativa la fuerza motriz neta. **El motor no cambia**: rechazar es del lado seguro, y cSlope
  tampoco resuelve ese caso (X21 §5 no probó una polilínea con embalse y sin grieta). Un talud sumergido tiene un
  equilibrio físico bien definido: el mismo talud en seco con `γ′ = γ − γw` converge (Spencer 3,748, Morgenstern-Price
  3,747, Janbu simplificado 1,559 y corregido 1,678 en el caso de R12A-05). Si necesita su FS, calcúlelo así, o con un
  círculo: un círculo totalmente sumergido sí converge (la revisión R12 lo verificó contra la flotación de Arquímedes).
  Aviso: `no_driving`.
- **Hueco entre dovelas vecinas (E15l-9, R12A-12):** tras el contacto de aire capilar
  ([E15j-8](#segunda-excepción-a-la-identidad-con-la-v030-contacto-de-aire-capilar-v019-e15j-8)), el borde derecho de una
  dovela puede quedar a **menos de 1e-6 veces el ancho del modelo** del borde izquierdo de la siguiente
  (`slices[k−1].x_right < slices[k].x_left`): es el tramo de aire que se descartó, de 0,8 µm en un modelo de 100 m. No
  cambia el cálculo; un consumidor del informe que suponga bordes continuos debe tolerar esa holgura. La misma regla une
  dos masas separadas por una muesca en V real de ese orden: con una muesca de 8e-5 m de ancho y 8e-7 m de profundidad en
  un modelo de 100 m, el FS pasó de 1,500 a 3,026 (la masa se une) sin aviso; con 2e-4 m de ancho o 2e-6 m de profundidad,
  las separa y el FS es 1,500. No ocurre en un terreno que no tenga una muesca real tan fina. Aviso: ninguno.
