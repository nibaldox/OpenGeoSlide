"""OpenGeoSlide: motor de estabilidad de taludes 2D por equilibrio límite.

API pública:

- ``version()``: versión del motor (``ogs-core``).
- ``analyze_json(model_json)``: recibe un modelo ``.ogs.json`` como texto y devuelve el informe como texto JSON.
- ``analyze(model)``: igual, pero con un ``dict`` de entrada y un ``dict`` de salida.

Errores: ``ValueError`` si el motor rechaza el modelo o si el ``dict`` contiene NaN o infinitos;
``RuntimeError`` si el motor entra en pánico.
El mensaje de ``ValueError`` empieza por el código del error (``InvalidModel``, ``NoSurface``,
``NoValidSurface`` o ``Json``), seguido de ``: `` y el detalle en español.

Formato v0.3 (``"version": "0.3"``): material ``undrained`` (``undrained_strength``, ``strength_datum``,
``strength_gradient``, ``strength_limit``), superficie ``polyline``, métodos ``morgenstern_price``, ``janbu_simplified``
y ``janbu_corrected`` y ``analysis.interslice``. Un campo de 0.3 con ``"version": "0.1"`` o ``"0.2"`` es
``InvalidModel`` (``<campo> requiere version "0.3"``). Bishop con una polilínea también es ``InvalidModel``, y como sin
``analysis.methods`` el método por defecto es ``["bishop"]``, una polilínea fija **exige** ``methods`` (E13l-8; el
esquema ``ogs-0.3.schema.json`` lo exige igual).

El informe (``results[i]``):

- ``surface`` es ``{"xc", "yc", "r"}`` para un círculo y ``{"points": [[x, y], ...]}`` para una polilínea, ya ajustada
  al terreno (prolongada o recortada en sus extremos). Si la masa se trunca (``truncated_driving_mass``), la polilínea
  informada se recorta al rango analizado (E13l-7).
- ``janbu_corrected`` agrega ``correction_factor`` (f₀ ≥ 1: la corrección nunca reduce F₀, E13l-1) y
  ``morgenstern_price`` agrega ``interslice`` (``function`` y, con ``data_points``, ``points``) y ``lambda``.

Estados y avisos de la Fase 3a, en ``results[i]["status"]`` y ``results[i]["warnings"]``:

- ``status == "invalid"`` con ``polyline_no_ground_crossing`` (un extremo no corta el terreno al prolongarlo) o
  ``polyline_outside_ground`` (un vértice interior no queda bajo el terreno, o un tramo pasa sobre él). No son
  excepciones: la corrida termina y el método queda sin FS.
- ``bishop_non_circular`` (``invalid``): Bishop sobre una superficie no circular; el motor ya lo rechaza al validar, y
  esta es la defensa.
- ``interslice_shear_exceeds_strength`` (aviso, E13k): en Spencer y M-P, el cortante entre dovelas supera la
  resistencia de las caras verticales (Chen y Morgenstern, 1983; ``r_v > 3``). El FS puede no ser físico: compárelo con
  Janbu. Que no aparezca no garantiza que la solución sea física (``docs/limitaciones.md``).
- Desde E13l: la nota ``janbu_correction_extrapolated`` (el factor f₀ de Janbu se extrapola más allá del gráfico de 1973)
  y ``non_positive_fos`` (``not_converged``: el método llegó a un FS no positivo o no finito; ningún método devuelve
  ``converged`` con un FS ≤ 0).

Formato v0.4 (``"version": "0.4"``): ``reinforcements``, una lista al nivel raíz, después de ``loads``. Tipos
(``type``): ``anchor``, ``nail`` y ``geosynthetic`` (tracción: ``tensile_capacity``, ``end1_capacity``, ``end2_capacity``,
``spacing``, ``direction`` en ``axial``, ``tangent`` o ``bisector`` y ``pullout`` con ``model`` ``bond``, ``interface`` o
``development``), ``pile`` (``force`` por pilote, o ``lateral_pressure`` desde la v0.5; ``spacing``, ``direction`` en
``angle``, ``tangent`` o ``perpendicular`` y ``angle`` solo con ``angle``) y ``sheet_pile`` (``force`` por metro de muro,
vertical: ``x1 = x2``). Todos llevan ``id`` único, ``x1, y1`` (cabeza), ``x2, y2`` (punta) y ``application`` (``active`` o
``passive``, obligatorio). ``reinforcements`` no vacío con ``version`` menor que ``"0.4"`` es ``InvalidModel``
(``reinforcements requiere version "0.4"``). Con la lista ausente o vacía el resultado es idéntico al de la v0.2.0, con
dos excepciones documentadas: V065 (un círculo con la tangente vertical sobre el terreno, que la v0.2.0 rechazaba por
redondeo) y, desde la v0.5, el agua embalsada (véase más abajo). Los errores de campo llevan su ruta JSON
(``reinforcements[0].pullout.coverage debe estar en (0, 1], no 1.5``). Un ``pile`` o una ``sheet_pile`` con ``force`` no
admite ``location``: con una fuerza dada no cambia ningún número; en el pilote con ``lateral_pressure``, ``location`` va
dentro de ese objeto.

Informe con refuerzos: ``results[i]["reinforcement_forces"]`` (se omite si no hay refuerzos) trae, solo en la superficie
final, una entrada por cruce con ``id``, ``crossing``, ``x``, ``y``, ``station``, ``available`` (por metro), ``fx`` y ``fy``
(fuerza aplicada por metro, en coordenadas del modelo con y hacia arriba; en un pasivo, antes de dividir por F),
``application`` y ``status``: ``applied``, ``outside_mass``, ``compression_ignored`` o ``no_capacity`` (capacidad nula en el
cruce, por ejemplo el tramo libre de un tirante sin ``end1_capacity``; no emite nota). Notas informativas nuevas en
``warnings``: ``reinforcement_outside_mass``, ``reinforcement_compression_ignored`` y ``structural_checks_not_covered``.

Formato v0.5 (``"version": "0.5"``), publicado en la 0.4.0: la grieta de tracción y la presión de suelo de
Ito-Matsui en un pilote. El **agua embalsada** no es un campo y vale en todas las versiones (véase más abajo). Un campo de
0.5 con una versión menor es ``InvalidModel`` (``tension_crack requiere version "0.5"`` o ``lateral_pressure requiere
version "0.5"``).

**Grieta de tracción** (``analysis.tension_crack``). Es un objeto con ``depth`` (un número finito > 0 en la unidad de
longitud del modelo, o la cadena ``"auto"``, la profundidad de Rankine) y ``water_fill`` (fracción llena de agua, de 0 a
1; obligatorio y sin valor por defecto). Es vertical, una por superficie y sin campo de posición: su ``x`` sale de la
superficie y de la profundidad. La grieta **trunca cada superficie**: quita la masa del lado de la cresta, que no se
conserva como carga, y deja una cara vertical sin resistencia. Con agua, ``Pw = ½·γw·(water_fill·depth)²`` es una fuerza
horizontal en el sentido del deslizamiento, que no pesa ni cambia la presión de poros de la base. Cada resultado cuya
superficie se truncó trae ``results[i]["tension_crack"] = {"x", "depth", "water_force"}`` (más ``"face_height"`` cuando la cara
cortada difiere de ``depth``; se omite sin grieta; con
``"auto"`` y profundidad nula, ``depth`` y ``water_force`` valen 0 y el FS es el de la superficie sin grieta). Una
superficie que no alcanza la profundidad se descarta en una búsqueda y, si es fija, es
``ValueError("NoValidSurface: tension_crack_not_reached: ...")``; no hay tope de profundidad por la altura del talud. Una
grieta **seca** puede subir el FS (la masa que se quita empujaba); con agua, el FS baja con ``water_fill``.

Si la profundidad automática salta por una carga ``udl``, por un cambio lateral de material o por un escalón del terreno,
la profundidad y el agua salen de ``d(x_c)`` en el ``x_c`` de la bisección (como cSlope; con una profundidad numérica, es la
del usuario), y cuando la cara cortada, ``terreno(x_c) − base(x_c)``, difiere de ``depth``, el informe agrega
``tension_crack["face_height"]`` (se omite en una grieta normal); si esa cara no pasa de la tolerancia, no hay grieta
(E15m-15, que revisa E15l-2). Medido con una ``udl`` de 100 kN/m sobre la cresta (talud de 10 m, c = 20, φ = 10°, círculo fijo,
``docs/fase3/r12/repro/a04_udl.json``), Bishop da ``depth`` 0, ``water_force`` 0 y ``face_height`` 1,78272, con FS 1,102248
(cSlope 0.1.0, 1,102311; E15l-2 daba 1,095348). Una búsqueda en la que
todos los candidatos fallan por la grieta termina en ``ValueError("NoValidSurface: ... (E evaluadas, 0 válidas; K no
alcanzan la grieta de tracción, tension_crack_not_reached)")``; por ejemplo, con ``depth`` 40 m en el talud de
``a01_ltr.json``: ``(7400 evaluadas, 0 válidas; 7397 no alcanzan la grieta de tracción, tension_crack_not_reached)``.

**Agua embalsada** (todas las versiones, sin campo). Si la piezométrica (``water.piezometric_line``) pasa **sobre el
terreno**, el agua libre entre la piezométrica y el terreno carga las dovelas con su peso (vertical) y su empuje
horizontal, además de la presión de poros de siempre; en una cara vertical (presa) entra el empuje hidrostático del
paramento. El sismo pseudoestático no actúa sobre esa agua ni sobre ``Pw``. En un material con ``ru``, la presión de poros
es ``u = ru·(W + V)/b`` (``V`` es el peso del agua embalsada), la regla de Slide2, que no se puede comparar con el
oráculo. **Cambia el resultado frente a la v0.3.0:** un modelo cuya piezométrica pasa sobre el terreno, que la v0.3.0
marcaba con ``water_above_ground``, da otro FS a propósito (V047a con 2 m de agua al pie, Bishop con superficie fija:
0,848 con la v0.3.0 y 0,939 ahora, el valor de cSlope); si guardó resultados de ese tipo, vuelva a calcularlos. Un modelo
sin agua sobre el terreno y sin ``tension_crack`` da la misma salida, byte a byte, que la v0.3.0, **salvo en unidades
imperiales con agua y sin ``water.unit_weight``**: ese archivo toma γw ≈ 62,45 pcf (la v0.3.0 tomaba 9,81 «pcf»), cambia
de FS a propósito (tercera excepción a la identidad, E15l-6 y E15m-6) y el motor agrega el aviso informativo
``water_unit_weight_default``. ``water_above_ground``
queda como **nota informativa**. El peso unitario del agua es ``water.unit_weight``; si falta, vale 9,81 kN/m³ en SI y,
en imperial, el resultado de convertir ese valor (alrededor de 62,45 pcf), y rige para la piezométrica, el agua embalsada
y el agua de la grieta. Medido: una grieta de 2 m con agua y sin bloque ``water``, convertida de SI a imperial, da con
Bishop el mismo FS que en SI (1,69865) y ``Pw`` = 1344,40 lbf/ft (γw = 62,449 pcf); antes daba 1,71248 y 211,19 lbf/ft, con
γw = 9,81 «pcf».

**Pilote de Ito-Matsui** (``reinforcements[i].lateral_pressure``, en un ``pile``). En lugar de una ``force`` dada, el motor
calcula la fuerza que el suelo **entre pilotes** ejerce sobre una fila de pilotes **rígidos y verticales**, según Ito y
Matsui (1975), en deformación plana. ``force`` y ``lateral_pressure`` se excluyen: tiene que haber exactamente uno.
``lateral_pressure = {"model": "ito_matsui", "diameter": D, "location": "centroid" | "slip_surface"}``, con ``location``
obligatorio; ``spacing`` (de eje a eje) debe ser mayor que ``diameter`` y el pilote es vertical (``x1 = x2``).
``capacity`` (opcional, solo con ``lateral_pressure``) lleva ``shear`` (fuerza de corte por pilote), ``moment`` (momento
por pilote) o ambos, y es un **tope**, no una comprobación del perfil. Cada cruce agrega a su entrada de
``reinforcement_forces`` los campos ``soil_force`` (fuerza del suelo por metro, antes del tope), ``governs`` (``soil``,
``shear`` o ``bending``) y ``arm`` (el brazo de la resultante sobre el cruce); un pilote con ``force`` no los trae. El
aviso ``ito_matsui_spacing_range`` sale con S/D < 2 o S/D > 8, donde la fórmula pierde validez. Si el perfil de presión no
es finito (S/D cerca de 1 con φ alto), el motor rechaza el modelo con ``ValueError("InvalidModel:
reinforcements[i].lateral_pressure: la presión de Ito-Matsui no es finita ...")`` y nunca devuelve ``NaN`` ni ``∞``. En un
material con ``ru``, la tensión efectiva vertical es ``σ′v = σv − ru·σ_suelo``, sin restar la ``u`` de la piezométrica.
Medido: con φ = 35°, S/D = 1,00125 y ``capacity``, el modelo de ``a02_fixed.json`` da ``InvalidModel: ... la presión de
Ito-Matsui no es finita con S/D = 1.00125 y φ = 35° ...`` (antes, Bishop daba ``invalid`` y los otros tres métodos
``not_converged``); la fila X22-S16, con ``ru`` y piezométrica, queda a 0,026 % o menos de cSlope en los cinco métodos (antes,
de −1,88 % a −1,97 %); y con la cabeza a 0,0124 m sobre el cruce, ``arm`` vale 0,006182 m y gobierna ``bending`` (antes, 0 y
``soil``).

**Límite estructural.** Con un ``pile`` o una ``sheet_pile`` con ``force``, OpenGeoSlide calcula la estabilidad **global**
con el elemento incluido como una fuerza dada y **no** calcula el empuje sobre él. Con ``lateral_pressure`` el motor estima
la fuerza del suelo entre pilotes (``soil_force``) y la acota con ``capacity``, pero eso **no es el diseño del pilote**:
supone un pilote rígido, no calcula el empotramiento, el momento flector, la deflexión ni las comprobaciones internas o
externas de un muro, y no comprueba que el perfil resista ``shear`` o ``moment``. La nota
``structural_checks_not_covered`` sale siempre que hay un ``pile`` o una ``sheet_pile``. Véanse
``docs/formato-ogs-json.md`` y ``docs/limitaciones.md``.

Formato v0.8 (``"version": "0.8"``), publicado en la 0.7.0: los materiales ``barton_bandis`` (``phi_r`` en (0, 70), ``jrc`` en [0, 20] y ``jcs``
> 0) y ``shear_normal`` (``strength_curve``, de 2 a 100 pares ``[σ′n, τ]`` con σ′n ≥ 0 estrictamente creciente y τ ≥ 0);
la moduladora ``anisotropy`` (de 2 a 50 pares ``[α, f]`` con α en [-90, 90] estrictamente creciente y f ≥ 0, en
``mohr_coulomb``, ``undrained`` y ``shansep``); las familias de juntas ``joints`` (de 1 a 4 objetos ``{"dip",
"dip_direction", "a", "b", "strength"}``, con ``dip_direction`` ``"right"`` o ``"left"``, 0 ≤ a ≤ b ≤ 90 y ``strength``
de ``mohr_coulomb``, ``barton_bandis`` o ``shear_normal``, en ``mohr_coulomb`` y ``hoek_brown``, sin ``anisotropy``); la
resistencia residual ``residual = {"cohesion", "friction_angle"}`` (en ``mohr_coulomb`` y en sus juntas, no mayor que el
pico) y ``analysis.strength_state`` (``"peak"``, por defecto, o ``"residual"``). Un campo de 0.8 con una versión menor es
``InvalidModel`` (``<campo> requiere version "0.8"``); un ``null`` cuenta como ausente; un modelo sin campos v0.8 da la
misma salida aunque declare ``"0.8"``. ``strength.slices`` agrega las entradas ``barton_bandis`` y ``shear_normal``
(``normal_stress``), ``joint`` (``joint``, ``rock_fraction`` y, si la dovela pasó por el lazo, ``normal_stress``) y
``anisotropy`` (``factor``), y la de ``shansep`` gana ``factor`` con moduladora. Avisos nuevos:
``nonlinear_not_converged`` (estado ``not_converged``), ``nonlinear_tension`` y ``shear_normal_extrapolated``.

Formato v0.7 (``"version": "0.7"``), publicado en la 0.6.0: ``analysis.search.non_circular.global`` admite ``algorithm``, ``generated``, ``seed`` y ``polish``.

Formato v0.6 (``"version": "0.6"``), publicado en la 0.5.0: los materiales ``hoek_brown`` y ``shansep`` y la búsqueda no circular
(``analysis.search.non_circular``). Un campo de 0.6 con una versión menor es ``InvalidModel`` (``<campo> requiere version
"0.6"``, con el primero que encuentra: ``materials[i].model = "hoek_brown"``, ``materials[i].ucs``,
``analysis.search.non_circular``, etc.); un modelo sin campos v0.6 da la misma salida aunque declare ``"0.6"``.

**Hoek-Brown** (``model: "hoek_brown"``): ``unit_weight``, ``ucs`` (σci en la unidad de esfuerzo del modelo: kPa en SI,
psf en imperial), ``gsi`` (0 a 100), ``mi`` (> 0) y ``disturbance`` (el factor D, de 0 a 1, sin valor por defecto);
``unit_weight_sat`` y ``ru`` opcionales; sin ``cohesion``, ``friction_angle`` ni ``shansep``. La resistencia depende de F:
el motor itera (envolvente completa, promedio w = 0,5, convergencia 1e-6, hasta 50 pasadas); sin convergencia, el estado es
``not_converged`` con ``hoek_brown_not_converged``.

**SHANSEP** (``model: "shansep"``): ``unit_weight`` y el objeto ``shansep``: ``ratio`` (S, > 0), ``exponent`` (m, de 0 a 1,
0,8 por defecto) y exactamente uno de ``ocr`` (≥ 1), ``pop`` (≥ 0) u ``ocr_by_elevation`` (tabla ``[[y, OCR], ...]`` con
``y`` creciente, constante fuera de la tabla). ``Su = S·σ′v·OCR^m``, con φ = 0, una vez por dovela y sin iteración; σ′v es
estático (el sismo no entra, E16o).

**Búsqueda no circular**: ``analysis.search.non_circular = {"seeds", "max_vertices"}`` (``seeds`` de 1 a 10, 3 por defecto;
``max_vertices`` 9, 17 o 33, 33 por defecto; ``{}`` es válido) refina los mejores círculos de la búsqueda a una polilínea.
No admite Bishop, tampoco por defecto (sin ``analysis.methods`` el método es Bishop): hay que declarar los métodos.

Combinaciones rechazadas (F6.5 y F8.7, ``InvalidModel``): ``analysis.tension_crack.depth = "auto"`` con un material
``hoek_brown``, ``shansep``, ``barton_bandis`` o ``shear_normal`` (use una profundidad fija); ``lateral_pressure``
(Ito-Matsui) con esos materiales; Bishop con ``non_circular``.

Informe v0.6 (``results[i]``):

- ``strength`` (solo con dovelas ``hoek_brown`` o ``shansep``): ``{"passes", "slices"}``. ``passes`` es el número de
  pasadas del lazo de Hoek-Brown de ese método y se omite sin Hoek-Brown. ``slices`` lista solo las dovelas de base
  ``hoek_brown`` o ``shansep``: ``index`` (el de ``results[i]["slices"]``), ``law`` y, en Hoek-Brown, ``normal_stress``
  (σ′n de la solución) o, en SHANSEP, ``vertical_stress`` (σ′v) y ``ocr``. ``cohesion`` y ``tan_phi`` de ``slices`` son los
  con los que se calculó (en SHANSEP, Su y 0).
- ``search["non_circular"]`` (solo con ``non_circular``): ``{"seeds", "evaluated", "seed_fos", "polyline_fos"}``.
  ``seed_fos`` es el FS del mejor círculo antes de refinar y ``polyline_fos`` el de la mejor polilínea; este último se
  omite si ninguna fue admisible (``evaluated`` = 0): entonces el resultado es el círculo (``surface`` con ``xc``, ``yc`` y
  ``r``), no una polilínea (``surface`` con ``points``).
- Avisos nuevos: ``hoek_brown_not_converged`` (estado ``not_converged``), y las notas ``hoek_brown_low_confinement``
  (alguna dovela con σ′n bajo la regla de bajo confinamiento, una vez por método), ``shansep_nonpositive_stress`` (σ′v ≤ 0:
  Su = 0), ``non_circular_large_change`` (el FS bajó más de 15 % frente al mejor círculo) y ``non_circular_not_refined``
  (``non_circular`` pedido y ``evaluated`` = 0, E16x). Si aparecen juntas ``negative_lambda`` y
  ``negative_effective_normal_major`` en una búsqueda no circular, el FS puede venir de una rama con tracción y quedar bajo el
  real: compárelo con Janbu o Bishop circular y revise N′.

Formato v0.9 (``\"version\": \"0.9\"``), todavía sin publicar: el bloque ``analysis.probabilistic`` agrega variables
aleatorias (``target`` con ``material`` y ``param``, ``{\"water\": \"piezometric_shift\"}`` o ``{\"seismic\": \"kh\"}``; las
distribuciones ``normal``, ``lognormal``, ``uniform`` y ``triangular``), ``correlations``, ``reliability`` (``method``
``monte_carlo``, ``latin_hypercube`` o ``taylor``, con ``samples``, ``seed``, ``mode`` y ``store_samples``) y ``sensitivity``
(``points`` y ``span_sd``). El valor del campo apuntado es la media del modelo (la moda, en ``triangular``). Un campo de 0.9
con una versión menor es ``InvalidModel`` (``analysis.probabilistic requiere version \"0.9\"``). El informe trae
``probabilistic``: las variables con su media y desviación nominales y efectivas, la matriz de correlación, ``reliability``
por método (estadísticos del FS; con Monte Carlo y LHS, ``pof`` por conteo con su intervalo de Wilson, el histograma de 30
clases y ``samples``, ``seed`` y ``mode``; con Taylor, ``taylor`` con los términos y sin ``pof``; ``beta`` normal y lognormal,
con sus Φ(−β)) y ``sensitivity`` (barrido y tornado, ordenado por ``swing``). Sin el bloque, la salida es la de la v0.7.0.
Límites: ``docs/limitaciones.md``; verificación: ``docs/verificacion.md``.

Rol de un material (formato 0.9, MB-E35): ``materials[i].role`` es opcional y su único valor es ``\"rigid_wall\"`` (``null`` cuenta
como ausente). Con una versión menor es ``InvalidModel`` (``materials[i].role requiere version \"0.9\"``) y con otro valor también
(``materials[i].role debe ser \"rigid_wall\"``). No cambia la física: el informe es idéntico bit a bit al del mismo modelo sin
``role``, salvo que ``results[k][\"warnings\"]`` trae el código ``rigid_wall_crossed`` en cada método cuyo resultado tiene al menos
una base de suelo en un material con el rol (también en el resultado de una búsqueda). El texto lo arma la interfaz con ``{n}``
(bases de suelo en materiales con rol) y ``{m}`` (bases de suelo del método), que se cuentan en ``results[k][\"slices\"]`` por el
índice ``material`` y el peso (cero en una base de aire).

Presión de poros por material (formato 0.10, AG-1; solo el formato y las reglas, sin física todavía): ``water.piezometrics``
(lista de ``{id, line}``), ``water.pore_grids`` (lista de ``{id, quantity, points, interpolation, outside}``),
``materials[i].piezometric`` (el ``id`` de una piezométrica o ``\"dry\"``), ``materials[i].pore_grid``, ``materials[i].hu``
(un número en [0, 1] o ``\"auto\"``), ``materials[i].bbar``, ``materials[i].bbar_fill``, ``loads[i].excess_pore_pressure`` (solo
en una ``udl``) y ``analysis.probabilistic.variables[i].target.piezometric``. Un campo de 0.10 con una versión menor es
``InvalidModel`` (``<campo> requiere version \"0.10\"``, el primero en el orden de F10.1); un ``null`` cuenta como ausente;
las reglas de F10.2 a F10.5 (una sola fuente de presión por material, ids existentes y no repetidos, ``\"dry\"`` reservado, Hu
y B̄ en [0, 1], tres puntos no colineales por grilla, ``extrapolate`` solo con ``tps``, hasta 2000 puntos con ``tps``) son
``InvalidModel`` con su texto. Un modelo sin esos campos, o con solo valores neutros, da la misma salida que en la 0.9 aunque
declare ``\"0.10\"``. Las versiones se comparan como el par de enteros (mayor, menor): ``\"0.9\" < \"0.10\"``. Mientras no llegue
la ola de física, un modelo con un campo que la necesita se detiene en un ``todo!`` del motor (``RuntimeError``).

Desembalse rápido (formato 0.10, AG-2): ``analysis.rapid_drawdown``
(``{method, piezometric_line_before}``, los dos obligatorios; ``method`` es ``duncan_3_stage``, ``usace_2_stage`` o ``bbar`` y la
línea de antes sigue las reglas de la línea por defecto) y ``materials[i].drawdown`` (``{c_r, phi_r}``, la envolvente R en tensiones
totales, solo en un material ``mohr_coulomb``). Con ``rapid_drawdown``, ``water.piezometric_line`` es la línea de después y es obligatoria.
Los dos campos exigen ``\"0.10\"`` y un ``null`` cuenta como ausente. Son ``InvalidModel``: la línea de antes por debajo de la de después en
algún ``x``, un material con ``piezometric`` (menos ``\"dry\"`` en un material que drena), ``pore_grid``, ``ru`` o ``hu``, un ``water.piezometrics`` o
``water.pore_grids`` no vacío, ``drawdown`` sin ``rapid_drawdown`` o con ``method: \"bbar\"``, ``bbar`` con ``duncan_3_stage`` o
``usace_2_stage``, un material con ``drawdown`` que lleve ``joints`` o ``anisotropy`` o ``piezometric: \"dry\"`` (E20c §2 y §3), un material
``\"dry\"`` con ``bbar``, y los incompatibles (sismo con ``kh`` o ``kv`` ≠ 0, refuerzos, grieta de tracción, análisis probabilístico,
``bbar_fill``, ``excess_pore_pressure`` y los métodos Janbu). Un material ``\"dry\"`` puede declarar ``unit_weight_sat`` (E20r): se ignora,
el material pesa ``unit_weight`` en todas las etapas y con los tres procedimientos, y cada resultado lleva la nota informativa
``dry_unit_weight_sat_ignored`` si es distinto de ``unit_weight`` (la salida es la del mismo documento sin él). La salida agrega ``results[k][\"rapid_drawdown\"]``
(``method``, ``stages``, ``fos_final``, ``governing_stage``, ``drained_slices``, ``kc_clamped``, ``kc_fallback``, ``u_clipped``, ``soil_weight_before_line``) y
``slices[i][\"drawdown\"]`` en las dovelas de materiales con ``drawdown``; sin desembalse la salida es la de siempre. El cálculo
(EM 1110-2-1902, apéndice G): ``duncan_3_stage`` resuelve tres etapas y el FS final es ``F₃``; ``usace_2_stage``, dos; ``bbar``,
una sola resolución con ``u = u_antes − B̄·γw·Δh``. ``fos_final`` y ``governing_stage`` son ``None`` cuando la etapa que gobierna no
converge (E20c §5); el estado de cada etapa queda en ``stages``.

Grilla de presiones desde un CSV (formato 0.10, F10.10): ``pore_grid_from_csv(path, id, quantity, interpolation,
outside="error")`` lee un CSV ``x,y,v`` y devuelve el objeto de ``water.pore_grids`` como ``dict``, el mismo que imprime
``ogs pore-grid``; los dos usan el mismo lector de ``ogs-core``. Los errores son ``ValueError`` (``InvalidCsv: línea N: ...``
si falla una fila, ``InvalidModel: ...`` con el texto del motor si falla una regla de la grilla). Véase su docstring.

Ejemplos y filas de referencia: ``crates/ogs-py/README.md``, ``docs/formato-ogs-json.md`` y ``docs/limitaciones.md``.

Diseño de muros (``wall_design``, ``wall_design_json`` y ``wall_version``): el crate ``ogs-wall`` calcula los cinco tipos
de muro del formato ``.ogw.json`` 0.1, 0.2 y 0.3 (``wall.type``): el muro berlinés anclado (``soldier_pile_lagging``, 0.1 y
0.2), el muro en voladizo (``cantilever_retaining``), el empuje sísmico de un relleno (``earth_thrust``), la tablestaca en
voladizo en arena (``cantilever_sheet_pile``) y el muro continuo anclado con N filas, N estratos, napa y sobrecarga
(``anchored_wall``, 0.3). Es un motor aparte del de taludes: no comparte esquema con ``analyze``.
Las guías están en ``docs/muro-anclado.md`` (berlinés) y ``docs/empujes-y-muros.md`` (los otros tres tipos y el empuje
sísmico), con sus esquemas. Los errores del documento son ``ValueError`` con el prefijo ``InvalidDocument: <ruta>: <mensaje>``
(o ``Json: ...`` si el texto no es JSON); un pánico del motor es ``RuntimeError``.
El informe de ``anchored_wall`` trae ``pressure``, ``loads``, ``rows``, ``wall`` y, solo con ``basal`` en el documento,
``basal`` (estabilidad del fondo por levantamiento: ``fs``, ``fs_min``, ``ok`` y los términos del método). Los campos
``wall.embedment`` y ``wall.shear_capacity`` solo los usa el puente muro → talud de la web: no cambian el informe (salvo el
texto del aviso ``embedment_not_checked``) y el motor ni verifica el empotramiento ni calcula el cortante requerido.
"""

import json
import math
import os
from typing import Any

from ._core import analyze_json, pore_grid_csv_to_json, version, wall_design_json, wall_version

__all__ = [
    "analyze",
    "analyze_json",
    "pore_grid_from_csv",
    "version",
    "wall_design",
    "wall_design_json",
    "wall_version",
]


def analyze(model: dict[str, Any]) -> dict[str, Any]:
    """Analiza un modelo ``.ogs.json`` ya cargado como ``dict`` y devuelve el informe como ``dict``.

    Con ``analysis.probabilistic`` (formato 0.9, sin publicar), el informe trae la clave ``probabilistic``: las variables
    con su media y desviación efectivas, la matriz de correlación usada, ``reliability`` por método (con ``pof`` por conteo
    en Monte Carlo y LHS; Taylor no lo informa) y ``sensitivity``. El resultado es reproducible con la misma ``seed``.
    Un documento sin el bloque da la misma salida que la v0.7.0. Véase el módulo para la forma y los errores.

    Un NaN o un infinito en el ``dict`` no es JSON válido: se rechaza antes de llegar al motor con
    ``ValueError`` (código ``InvalidModel``, con la ruta del valor).
    """
    try:
        text = json.dumps(model, allow_nan=False)
    except ValueError as exc:
        location = _non_finite_location(model)
        if location is None:
            raise ValueError(f"Json: {exc}") from exc
        raise ValueError(
            f"InvalidModel: el modelo contiene un valor no finito (NaN o infinito) en {location}; "
            "un modelo .ogs.json solo admite números finitos"
        ) from exc
    return json.loads(analyze_json(text))


def pore_grid_from_csv(
    path: str | os.PathLike[str],
    id: str,
    quantity: str,
    interpolation: str,
    outside: str = "error",
) -> dict[str, Any]:
    """Lee un CSV ``x,y,v`` y devuelve el objeto de ``water.pore_grids`` (formato 0.10) como ``dict``.

    Es el mismo objeto que imprime ``ogs pore-grid``: los dos llaman al mismo lector de ``ogs-core``, que recibe texto y
    no lee archivos (el archivo lo abre esta función, en UTF-8). El resultado trae ``id``, ``quantity``, ``interpolation``,
    ``outside`` y ``points`` (``[[x, y, v], ...]`` en el orden del archivo); se agrega a ``model["water"]["pore_grids"]``
    de un modelo con ``"version": "0.10"``.

    - ``quantity``: ``"total_head"``, ``"pressure_head"`` o ``"pore_pressure"``.
    - ``interpolation``: ``"tin"`` o ``"tps"``; no tiene valor por defecto.
    - ``outside``: ``"error"`` (por defecto) o ``"extrapolate"``, que solo admite ``"tps"``.

    CSV: tres columnas ``x,y,v``; el encabezado es opcional (si lo hay, es ``x,y,v``); el separador es coma, punto y coma
    o tabulación, y la coma decimal solo vale con los dos últimos; se ignoran las líneas vacías y las que empiezan por
    ``#``; todos los números son finitos; hasta 2 MB.

    Reglas, las del motor (F10.4): al menos tres puntos no colineales, sin dos con el mismo ``(x, y)``, ``"extrapolate"``
    solo con ``"tps"`` y hasta 2000 puntos con ``"tps"``. Un error es ``ValueError``: ``InvalidCsv: línea N: ...`` si
    falla una fila (``N`` cuenta las líneas del archivo, con comentarios y vacías) o ``InvalidModel: ...`` con el texto
    del motor si falla una regla de la grilla. Un archivo que no es UTF-8 (UTF-16, Latin-1…) es ``ValueError`` con
    ``InvalidCsv: el archivo no es UTF-8``, el mismo texto que ``ogs pore-grid``. Un archivo que no existe es el
    ``OSError`` de siempre; un pánico del motor es ``RuntimeError``.
    """
    # Bytes y ``decode``: el texto llega al lector tal cual lo lee la CLI. Sin traducir los finales de línea (un CR aislado no es
    # un salto de línea para el lector; con la traducción universal el wheel contaría otra línea o aceptaría lo que la CLI
    # rechaza) y sin quitar el BOM (lo quita el lector). Si no es UTF-8, el error del lector, con el texto de la CLI y la web.
    with open(path, "rb") as handle:
        data = handle.read()
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise ValueError("InvalidCsv: el archivo no es UTF-8") from None
    return json.loads(pore_grid_csv_to_json(text, id, quantity, interpolation, outside))


def wall_design(doc: dict[str, Any]) -> dict[str, Any]:
    """Diseña un muro ``.ogw.json`` ya cargado como ``dict`` y devuelve el informe como ``dict``.

    Entrada: el documento completo, con ``format`` ``"opengeoslide-wall"``. Los cinco tipos (``wall.type``):
    ``soldier_pile_lagging`` (muro berlinés anclado, versiones 0.1 y 0.2), ``cantilever_retaining`` (muro en voladizo
    con vástago, losa, puntera y talón), ``earth_thrust`` (empuje sísmico de un relleno horizontal contra un muro
    vertical), ``cantilever_sheet_pile`` (tablestaca en voladizo en arena) y ``anchored_wall`` (muro continuo anclado con
    N filas de anclajes, N estratos, napa y sobrecarga). Los tres tipos del medio son de la versión 0.2 y
    ``anchored_wall`` es de la 0.3 (que también lee los cuatro anteriores).

    Informe: ``engine``, ``document_version``, ``wall_type``, ``assumptions`` (métodos, hipótesis y datos, cada uno con
    su fuente) y, según el tipo, las secciones del cálculo: ``pressure``, ``loads``, ``design`` y ``optimization`` del
    berlinés (con ``optimization`` en el documento: las alternativas, ``optimum``, ``ranking`` y ``sensitivity``);
    ``stability`` del muro en voladizo; ``seismic`` del empuje y del voladizo con sismo; ``sheet_pile`` de la tablestaca;
    ``pressure`` (las componentes de tierra, sobrecarga y agua, y su suma), ``loads`` (cargas de los anclajes por áreas
    tributarias y por rótula), ``rows`` (el diseño de cada fila: carga, tramo libre, bulbo por estrato, recubrimiento,
    torones y ``feasible``), ``wall`` (la viga continua, ``wall.beam``, los momentos de diseño y, con ``structure``, la
    sección) y ``basal`` (estabilidad del fondo por levantamiento, solo con ``basal`` en el documento) del muro continuo
    anclado. Un ``basal.ok`` falso es un aviso, no un error del documento.
    ``warnings`` es una lista de ``{"code", "message", "path"}``. ``structural_checks_not_covered`` sale siempre y dice
    qué no se revisa.

    ``wall.embedment`` (``none`` o ``given`` con ``depth``) y ``wall.shear_capacity`` de la 0.3 solo los usa el puente muro →
    talud de la web (estabilidad global): el informe no cambia con ellos, salvo el texto de ``embedment_not_checked``.

    Alcance: cada tipo calcula dentro de su dominio, que las guías enumeran. Un documento fuera de él se rechaza con la
    ruta del campo; el motor no extrapola. Ningún tipo revisa etapas constructivas, conexiones ni estabilidad global.
    Guías: ``docs/muro-anclado.md`` (berlinés) y ``docs/empujes-y-muros.md`` (los otros tres tipos de la 0.2); ejemplo de la
    0.3: ``examples/muro-continuo-anclado.ogw.json``. Esquemas:
    ``schema/ogw-0.1.schema.json``, ``schema/ogw-0.2.schema.json`` y ``schema/ogw-0.3.schema.json``.

    Un NaN o un infinito en el ``dict`` no es JSON válido: se rechaza antes de llegar al motor con ``ValueError``
    (código ``InvalidDocument``, con la ruta del valor). Un documento que el motor rechaza es ``ValueError`` con
    ``InvalidDocument: <ruta>: <mensaje>``; un pánico del motor es ``RuntimeError``.
    """
    try:
        text = json.dumps(doc, allow_nan=False)
    except ValueError as exc:
        location = _non_finite_location(doc, "documento")
        if location is None:
            raise ValueError(f"Json: {exc}") from exc
        raise ValueError(
            f"InvalidDocument: el documento contiene un valor no finito (NaN o infinito) en {location}; "
            "un documento .ogw.json solo admite números finitos"
        ) from exc
    return json.loads(wall_design_json(text))


def _non_finite_location(value: Any, path: str = "modelo", active: tuple[int, ...] = ()) -> str | None:
    """Ruta del primer float no finito dentro de ``value``, o ``None``. Ignora las referencias circulares."""
    if isinstance(value, float):
        return None if math.isfinite(value) else path
    if isinstance(value, (dict, list, tuple)):
        if id(value) in active:
            return None  # referencia circular: json.dumps ya informa de ella
        stack = (*active, id(value))
        if isinstance(value, dict):
            children = [(f"{path}.{key}" if isinstance(key, str) else f"{path}[{key!r}]", item) for key, item in value.items()]
        else:
            children = [(f"{path}[{index}]", item) for index, item in enumerate(value)]
        for child_path, item in children:
            found = _non_finite_location(item, child_path, stack)
            if found is not None:
                return found
    return None
