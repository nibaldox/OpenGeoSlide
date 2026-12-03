<!-- RMC lente 1 · Terra gpt-6.1-terra (xhigh, delegate_task) · commit 5787fdf9 · 2-dic-2026 -->
VEREDICTO: NO APTO

# RMC · Lente 1: cálculo, datos y contratos

Clon revisado en solo lectura: `~/archivos/opengeoslide-wt/rmc-1`, commit `5787fdf91835731c663ea52e3bab42a34f91381e`. Hay **dos hallazgos altos**: un estrato débil puede omitirse al crear un muro y un caso sísmico exclusivamente vertical se describe como inexistente y se descarta. Las cifras se obtuvieron ejecutando la CLI y las funciones reales del puente en una copia del código web. No hice un recorrido de Chrome; las salidas de las funciones no deben confundirse con una verificación visual de la interfaz.

Las rutas de evidencia que siguen son relativas a `$TMPDIR/rmc-1/`. Los guiones propios usan una copia de `apps/web` y el `node_modules` enlazado al del clon; no escriben en el clon. Los comandos se ejecutan desde esa carpeta.

## 1. Tabla de cierre

| Causa | Cerrada | Modelo y cifra que lo muestra |
|---|---|---|
| 1 · k_h y k_v | **Parcial** | Lista propia `[0.4, 0, 0.1, 0.7, 0.25]`: límite 0,6205478354950327; ofrece 0,1/0,25/0,4 y excluye 0,7; k_v del muro 0,08 pasa a −0,08. Barrido propio: selecciona 0,60 y excluye 0,65 y 0,70. Pero con `kh: [0]` y k_v ≠ 0 el caso vertical desaparece y se afirma «Sin sismo»; ver R-1-05. |
| 4 · material de base y distancia | **Parcial** | Tablestaca propia con agua: el círculo entra por la cara posterior, aunque a la vertical del pie pasa 0,0126950612 m por debajo. A 6, 10, 20, 50 y 100 dovelas hay base rígida y cada uno de Bishop, Spencer y M-P bloquea. No encontré una evasión en este barrido; no cubre todas las geometrías ni confirma el bloqueo en una búsqueda no circular propia. |
| 5 · búsqueda no circular | **Parcial** | Berlinés propio: circular Spencer 1,4737693240 y no circular M-P 0,9621224360 a 50 dovelas; se informa el menor. A 40 dovelas M-P da 0,9939479891 sin la frase fuerte pese a varios códigos del motor. Además se pierde el Bishop circular anterior: R-1-02 y R-1-03. |
| 6 · línea de validación | **Parcial** | GEO5 del repositorio, ejecutado por CLI: Spencer no circular 1,4566443594 frente a 1,58; queda fuera de ±5 %. La comparación FHWA calcula X e Y, pero se activa por texto arbitrario en el título: R-1-04. No reproduje independientemente la geometría publicada. |
| 7 · berlinés y `embedded` | **Parcial** | Berlinés propio H 7,5 m y D 2 m: crítica circular a 0,4557466512 m bajo el fondo, estado `embedded`. Barrido propio de 10 pares de φ: el FS circular nuevo fue menor que el de una variante con franja rígida bajo el fondo; por ejemplo, φ retenido/bajo = 30°/30°, Bishop 1,4152531534 frente a 1,8345407879. No demuestra que la nueva representación sea siempre conservadora; no conseguí una superficie fija válida bajo la punta en el ensayo propio. |
| 8 · agua de tablestaca y límites trasladados | **Parcial** | Tablestaca propia H 5,2 m, agua a 1,1 m: el puente genera línea horizontal y = 4,1 m a ambos lados; Bishop 3,1328532768. Leí el bloqueo por bulbo superior al máximo, pero no lo ejecuté con un modelo propio. La habilitación queda fuera de esta lente. |
| 9 · talud → muro y chip | **No** | Corte propio H 7 m, estrato débil de 0,20 m entre −0,70 y −0,90 m: berlinés y voladizo devuelven cero bloqueos y copian φ′ = 35° en vez de detectar también φ′ = 10°; tablestaca tampoco lo revisa. H del voladizo se declara no trasladada; el chip lógico elige 1,4627121153 sin pasivo, el mínimo de las tres columnas probadas. Ver R-1-01 y R-1-06. |

## 2. Tabla de hallazgos

| ID | Severidad | Archivo:línea | Problema | Por qué afecta | Corrección propuesta | Esfuerzo |
|---|---|---|---|---|---|---|
| R-1-01 | ALTA | `apps/web/src/bridge/slopeToWall.ts:125-130, 386-403` | El muestreo cada 0,5 m omite estratos intermedios; para tablestaca ni siquiera se inspecciona el suelo bajo el fondo. | Se crea el muro con suelo más resistente que una capa real relevante; solo se da el aviso genérico «otros materiales». | Intersectar exactamente la vertical con los polígonos y comprobar todos los intervalos de suelo dentro de la profundidad pertinente; para tablestaca comprobar también la uniformidad del suelo representado. | M |
| R-1-02 | MEDIA | `apps/web/src/bridge/wallReview.ts:350-376`; `apps/web/src/engine/warnings.ts:264-275, 356-358` | La frase «indicio … no como el FS de diseño» depende de que un código sea clasificado `aviso`, no de que existan diagnósticos o sensibilidad numérica. | Un resultado que cambia con la discretización y tiene varias notas puede mostrarse sin la cautela fuerte. No se demuestra por ello que el FS sea matemáticamente incorrecto. | Mostrar una cautela permanente de no validación para la búsqueda no circular y recomendar estudio de discretización; conservar los diagnósticos específicos. | S |
| R-1-03 | MEDIA | `apps/web/src/editor/app/nonCircular.ts:21-28`; `apps/web/src/bridge/wallReview.ts:292-312` | Al activar la búsqueda no circular se elimina Bishop y la cifra rotulada «circular» se reconstruye solo con semillas de los métodos restantes. | Se puede presentar un mínimo circular mayor que el realmente calculado antes; no probé que esto altere el mínimo global en mi ejemplo. | Conservar el mínimo circular previo con su método, superficie y diagnósticos; alternativamente rotularlo explícitamente como mínimo de las semillas de Spencer y M-P. | M |
| R-1-04 | MEDIA | `apps/web/src/bridge/wallReview.ts:339-342, 381-383` | Se compara con FHWA cuando el título contiene `FHWA-IF-99-015`, sin comprobar que las entradas sean las del caso. | La línea compara un modelo distinto con el valor publicado como si fuera el ejemplo 1. | Asociar la comparación a una identidad verificable del modelo de referencia o dar el resultado del caso de referencia como dato fijo separado del modelo actual. | M |
| R-1-05 | ALTA | `apps/web/src/bridge/wallToSlope.ts:148-150, 496-514, 639-642` | Con `kh: [0]` y k_v distinto de cero, no se ofrece selector, se declara «Sin sismo en el muro» y se crea un talud sin sismo. | Se pierde un componente sísmico existente sin identificación correcta; con el signo opuesto, el FS estático es mayor que el del caso vertical. | Distinguir el caso estático de un caso exclusivamente vertical y explicitar cualquier descarte de k_v. | M |
| R-1-06 | BAJA | `apps/web/src/bridge/slopeToWall.ts:369-375` | Se cuentan regiones retenidas, no materiales distintos: dos regiones del mismo material bloquean como «2 materiales». | Bloqueo innecesario de una representación equivalente; no se demuestra un FS peligroso. | Deduplicar los identificadores de material antes de bloquear. | S |

### Evidencia ejecutada de R-1-01 · ALTA

Modelo completo: `estrato.ogs.json`. H = 7 m; arena φ′ = 35°, γ = 18; capa débil φ′ = 10°, γ = 18, entre y = −0,70 y −0,90 m. `ogs analyze estrato.ogs.json` terminó con código 0 y Bishop 0,1875762607471079; esto confirma que el motor acepta el talud, no que ese FS sea un valor de referencia.

Comando reproducible:

```sh
timeout 240s ./node_modules/.bin/vitest run probe.test.ts --config rmc.config.ts --root . --reporter=verbose --testTimeout=200000
```

Salida exacta resumida de `probe.log`:

```text
LAYER soldier_pile_lagging: blockers=0; ground.below_subgrade.friction_angle=35; notCarried=["otros materiales"]
LAYER cantilever_retaining: blockers=0; ground.foundation.friction_angle=35; notCarried=["otros materiales", "la altura total (...)"]
LAYER cantilever_sheet_pile: blockers=0; ground.soil.friction_angle=35; notCarried=["otros materiales"]
```

El aviso genérico existe; el problema no es ausencia total de aviso, sino que no identifica ni bloquea una capa débil bajo el fondo. Como **ilustración de sensibilidad, no cálculo equivalente del terreno estratificado**, una tablestaca propia homogénea de H 5,2 m y agua a 1,1 m da ficha 4,57643889073091 m y momento 165,12111568418666 con φ′ = 35°; con todo el suelo a φ′ = 10° da 24,60210434494149 m y 2740,9732843549555. Se reproducen con `water.test.ts` y constan en `water.log`.

### Evidencia ejecutada de R-1-05 · ALTA

`probe.test.ts` crea `sismo-solo-cero.ogw.json` y `sismo-cero-kv-negativo.ogw.json` a partir del voladizo, y llama a `ogs wall`, `wallToSlope` y `ogs analyze`. Comando: el mismo de R-1-01. El muro con `kh: [0]`, `kv: 0.08` devuelve una fila `status: "ok"` y `kv: 0.08`; el puente devuelve:

```text
kh: null
wall: "Sin sismo en el muro"
slope: "Talud estático"
```

Con el signo opuesto en el muro, k_v = −0,08, el puente sigue creando el mismo talud estático; se comparó con `solo-zero-kv-positivo.ogs.json`, que añade el k_v = +0,08 correspondiente en el convenio del talud:

| Método | Talud estático creado | Mismo talud con k_v = +0,08 |
|---|---:|---:|
| Bishop | 2,2046681550528686 | 2,1720393362770882 |
| Spencer | 2,1886717587708424 | 2,1549808313932215 |
| Morgenstern-Price | 2,19128577198359 | 2,1575741591876794 |

En Spencer el estático es aproximadamente 1,56 % mayor. Con el otro signo, k_v del talud = −0,08, Bishop es 2,2445698364792017 y Spencer 2,2259607519525466. La dirección del efecto depende del caso: no se trata de afirmar que quitar k_v siempre aumente el FS.

### Evidencia de las demás observaciones

- **R-1-02:** `timeout 340s ./node_modules/.bin/vitest run search.test.ts --config rmc.config.ts --root . --reporter=verbose --testTimeout=300000`. Berlinés propio: M-P 0,9939479890697864 con 40 dovelas y 0,9621224359995024 con 50; en ambos aparecen `negative_lambda`, `multiple_admissible_roots` y `non_circular_large_change`, clasificados como notas, y falta la frase fuerte. En FHWA, `reference.test.ts` reproduce Spencer 1,1045842758408133 con 40 y 1,1096259267986206 con 50; a 40 no se muestra la frase y a 50 sí, al aparecer `negative_effective_normal_major` junto con `negative_lambda`. Esta sensibilidad de la frase no prueba por sí sola cuál FS es correcto.
- **R-1-03:** `timeout 340s ./node_modules/.bin/vitest run water.test.ts --config rmc.config.ts --root . --reporter=verbose --testTimeout=300000`. En el berlinés propio con φ′ retenido 22° y bajo fondo 25°, circular anterior: Bishop 1,0369592589065497; Spencer 1,03922164102546; M-P 1,042643959272891. Después se informa como circular Spencer 1,03922164102546. El mínimo no circular hallado es Spencer 0,711954799394328, menor que ambos; no hay prueba aquí de un mínimo global incorrecto.
- **R-1-04:** el mismo `water.test.ts` pasa a `reviewText` el informe de un berlinés propio y un título que contiene la marca FHWA. Devuelve: «FHWA-IF-99-015, ej. 1: el motor da 1,474 frente a 2,5 publicado (−41,0 %), sin validar». Es una prueba de función con título proporcionado, no una prueba de navegación.
- **R-1-06:** `probe.test.ts` entrega `retained-strata` y «2 materiales» para dos regiones del mismo material `s`; también bloquea, correctamente, el control con dos materiales distintos. Registro: `probe.log`.

## 3. Notas de contrato

1. **MB-E31.1:** el filtro del barrido y de la lista desordenada funciona en los ejemplos ejecutados. Con informe manipulado al que se quitó solo `kh_limit`, los estados de sus filas siguen filtrando 0,7. Si se quitan tanto el límite como las filas, el fallback ofrece 0,7: no establecí que un informe incompleto así sea alcanzable desde la interfaz normal. El caso exclusivamente vertical de R-1-05 necesita una decisión de contrato: «estático» debe significar ambos coeficientes nulos, sin describir erróneamente como no sísmico el muro de origen.
2. **MB-E31.4:** la regla de bases bloqueó el roce probado con los tres métodos y con 6 a 100 dovelas, incluso cuando la vertical del pie no detectaba el cruce. El motor inserta puntos de ruptura geométricos; esto ayuda en el caso ensayado, pero no prueba ausencia de huecos para todas las escalas, superficies y modelos. El polígono del voladizo de la revisión anterior también bloqueó con M-P en 8, 12, 20, 50 y 100 dovelas; Spencer no convergió en ese modelo. La unión en una sección de losa y vástago dio fondo 0, pero no verifiqué un muro de gravedad propio completo.
3. **MB-E31.5:** añadir búsqueda no circular y declarar GEO5 no validado es correcto. No considero suficiente que la frase fuerte dependa solo de un umbral de clasificación del motor: FHWA cambia de frase entre 40 y 50 dovelas con valores similares. Además, si «mínimo de las dos» incluye la búsqueda circular anterior con Bishop, R-1-03 es una discrepancia; si se limita a las semillas de Spencer/M-P, debe precisarse así en el contrato y en el rótulo. No demostré un mínimo global incorrecto.
4. **MB-E31.6:** la cifra GEO5 poligonal medida de Spencer, 1,4566443594, reproduce la declarada y está por debajo de 1,58; M-P dio 1,3419493392 en ese mismo ensayo. Las cifras del texto de validación FHWA sí son aritméticamente calculadas, pero la identificación por título no identifica el caso publicado; el código necesita corregirse, y el contrato debe exigir la identidad del caso.
5. **MB-E31.7:** quitar la franja rígida continua bajo el fondo evita atribuirle capacidad a una pantalla continua. En mi barrido la variante nueva dio un mínimo circular menor en los 10 pares de fricción ensayados. Eso no demuestra un límite inferior universal para todas las geometrías, las búsquedas, las fuerzas y las idealizaciones de pilas; la frase categórica «el FS es conservador» debería limitarse a «no se cuenta la resistencia de las pilas bajo el fondo; esto no valida el modelo ni garantiza un límite inferior». No encontré un contraejemplo numérico de FS nuevo mayor en este barrido.
6. **MB-E31.8:** el agua horizontal del ejemplo propio coincide geométricamente con la hipótesis de igual nivel. No contrasté de forma independiente todas las presiones ni el bloqueo por límites de largo y carga.
7. **MB-E31.9:** el código cumple literalmente el muestreo cada 0,5 m, pero la decisión contractual es insuficiente para afirmar que el estrato hasta H es único. En R-1-01 el contrato y la implementación necesitan cambiar: usar intervalos geométricos, no una grilla puntual. El aviso «otros materiales» no identifica que el material omitido está bajo el fondo. Las dos regiones del mismo material de R-1-06 son el error inverso: regiones no son necesariamente materiales distintos.

## 4. Top 10 por prioridad

1. **R-1-01:** impedir la pérdida de estratos bajo el fondo en berlinés y voladizo.
2. **R-1-01:** incluir la inspección del subsuelo de la tablestaca y no confiar en el aviso genérico.
3. **R-1-05:** preservar o declarar explícitamente el caso con k_h = 0 y k_v ≠ 0.
4. **R-1-03:** conservar o rotular correctamente el mínimo circular anterior.
5. **R-1-02:** hacer visible la limitación de la búsqueda no circular sin depender de un umbral de aviso.
6. **R-1-04:** impedir que el título por sí solo atribuya una comparación al ejemplo FHWA.
7. **MB-E31.7:** retirar la garantía universal de conservadurismo no demostrada.
8. **R-1-06:** deduplicar materiales retenidos antes de bloquear.
9. **Cobertura pendiente:** contrastar contra una referencia física la representación del berlinés con superficies a ambos lados de la punta y varias mallas.
10. **Cobertura pendiente:** verificar en Chrome el recorrido completo, el bloqueo de la búsqueda no circular y los límites de largo/carga/bulbo con documentos propios.

## 5. Cobertura y estado del entorno

- **En vivo:** CLI `ogs wall` y `ogs analyze`; mapeo y revisión reales mediante Vitest en copia. Modelos propios de lista y barrido sísmico; tablestaca con agua; roce por la cara posterior con cinco discretizaciones y los tres métodos; corte estratificado; berlinés propio circular y no circular; barrido de 10 pares de ángulos entre representación antigua aproximada y nueva; chip lógico con tres columnas. Los modelos y registros están junto a este informe.
- **Referencias repetidas:** FHWA no circular a 40 y 50 dovelas, y GEO5 restringido no circular; la geometría de GEO5 no fue reconstruida independientemente. La variante antigua del berlinés del barrido se construyó manualmente con una franja de γ igual al suelo bajo el fondo; no es ejecución del código antiguo del puente.
- **Solo código:** límites de bulbo, descarte del origen y semántica de notas/avisos. En un informe sintético sin filas ni límite probé el fallback, pero no su alcanzabilidad en el flujo real. Renombrar solo el material manteniendo id no descarta el origen y el id aún lo identifica; renombrar también el id y actualizar regiones sí descarta el origen.
- **No revisado:** Chrome, accesibilidad, PDF, identidad de scripts/WASM, recorrido completo del botón, bloqueo de no circulares con una superficie propia que entre en el rígido, gravedad con geometría propia, y superficie válida del berlinés propio bajo la punta. Los desplazamientos probados para este último caso dieron error de geometría, no un resultado. No se volvió a correr la batería declarada por el equipo.
- **Integridad:** `git status --porcelain` del clon terminó vacío y `rev-parse HEAD` devolvió `5787fdf91835731c663ea52e3bab42a34f91381e`. No inicié ningún servidor ni proceso de larga duración.
