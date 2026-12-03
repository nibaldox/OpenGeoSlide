> Procedencia: revisión de confirmación RMG, lente Q (Terra gpt-6.1-terra xhigh), solo lectura sobre el clon `rmg-q` en `77cc0c55`. Copiado por el coordinador; rutas locales abreviadas.

VEREDICTO: NO APTO

No se demostró un escape de protección de severidad alta en las rutas ejecutadas. El veredicto es **por cobertura insuficiente para confirmar la garantía universal**, no por un escape alto probado: quedaron sin ejecutar combinaciones expresamente solicitadas, en particular los tres tipos de muro y varias acciones de edición. Se reproducen además tres defectos de información o interacción de severidad media.

Clon revisado: `~/archivos/opengeoslide-wt/rmg-q`, commit `77cc0c55578ec5a1b0ff15b9085e9721ba634545`. En adelante, **D** = `$TMPDIR/rmg-Q` y las rutas de código son relativas al clon. Las cifras crudas de un cruce son diagnósticas, **no FS válidos de estabilidad global**.

## 1. Tabla de cierre

«Parcial» significa que la muestra ejecutada confirma lo indicado, no que haya demostrado una falla de la causa entera. No doy por cerrado un producto cartesiano que no se ejecutó.

| Causa | Cerrada (sí/parcial/no) | Modelo y cifra que lo muestra |
|---|---|---|
| R-P-02: conversión de unidades y reconocimiento por propiedades | Parcial | `corte-q.ogs.json`, propio, H = 7,25 m: SI → imperial → SI → imperial conserva `hormigon-q`, c′ = **104427,17116575067 psf**, φ′ = 45° y el bloqueo. CLI final: Spencer **16,089941349360206**, M-P **15,820679741919225**, cada uno con **6/51** bases en el muro. La prueba de la ruta se hizo sobre archivo reabierto, no sobre los tres tipos con origen vivo. |
| R-P-01/R-P-03: dividir y combinar con conversión, criterios por propiedades y por identidad | Parcial | En `corte-q` e `identidad-q`, tres divisiones sucesivas —en ambas mitades— seguidas de SI → imperial → SI conservaron **cuatro regiones con el mismo material** y solo tres materiales totales; el chip siguió bloqueado. En el orden conversión → división, también se mantuvo el bloqueo. No se probó selección explícita de otro material ni todas las salidas en cada combinación. |
| FHWA con origen vivo y cruce | Parcial | FHWA recién creado, ventana de búsqueda modificada: antes y después de imperial → división, chip y HUD bloqueados y tres filas inválidas; el CLI del modelo guardado da Bishop **7,827688683254274**, Spencer **7,875927159285792**, M-P **7,774195296985422**, cada uno con **4/55** bases en el muro. Se verificaron chip, HUD y tabla en este caso, no PDF/CSV de esta ruta; la ventana y el ejemplo coinciden con los usados en RMF, por lo que es regresión, no modelo independiente nuevo. |
| R-P-04: roca imperial natural 5000 psf/45° | Parcial | `roca-q.ogs.json`, geometría y parámetros propios: tarjeta editable, sin bloqueo; CLI Bishop **7,242298641807884**, Spencer **7,699215355175446**, M-P **7,488084109820154**. Se muestrearon límites adicionales, no todos los materiales posibles. |
| R-E-01: edición de la tarjeta protegida | Parcial | En los dos cortes propios los campos medidos, incluidos nombre, cohesión y ángulo, fueron `readOnly`; el bloqueo se mantuvo. No se probó escritura por teclado en todos los campos ni toda ruta alternativa. |
| Invariante, rechazos y falsos positivos | Parcial | Un suelo SI con c′ **4999** y φ′ **45°**, al intentar poner **5000**, fue rechazado con el mensaje reservado y el JSON guardado conservó **4999**. Los modelos abiertos con **5000,0001/45°** y **5000/45,0001°** fueron editables; **5000/45° SI** quedó protegido. Faltan Nuevo material, conversión que cruce el umbral por redondeo y recuperación/undo/redo posteriores al rechazo. |
| Cambiar solo la etiqueta y firma del origen | Parcial | Con el corte protegido la opción está deshabilitada y explica que debe convertirse; con la roca imperial natural está habilitada. Una etiqueta no convencional produce el bloqueo de R-Q-02; tras reemplazar regiones aparece el mensaje falso de R-Q-03. `wallReview.ts:586-589` incluye `units` en la firma, comprobado en código. |
| Tarjeta protegida completa | Parcial | En vivo, corte Q: c′ residual **800 kPa**, φ′ residual **30°** y tabla de anisotropía **(−45,1), (0,0,85), (45,1)** visibles de solo lectura. Las demás leyes y unidades se inspeccionaron parcialmente en código; no se verificaron en Chrome. |
| Otras acciones sobre geometría e importación | Parcial | CSV «Reemplazar» sobre el corte generó una sola región `suelo`, conservó el material `hormigon-q` sin uso y anunció que reemplazaba las regiones. No se ejecutaron DXF, mover vértices, dibujar de nuevo, borrador ni cambio de pestaña con edición pendiente. |
| Regresión FHWA y MB-E33.4 | Parcial | FHWA original: Bishop **1,563**, Spencer **1,575**, M-P **1,583**. Al editar φ′ del suelo bajo el fondo de **39° a 28°**, muestra Spencer mínimo **1,417** y «Modelo modificado: no se compara con el ejemplo publicado». No se verificó MB-E33.5 en esta revisión. |

## 2. Tabla de hallazgos

| ID | Severidad | Archivo:línea | Problema | Por qué afecta | Corrección propuesta | Esfuerzo S/M/L |
|---|---|---|---|---|---|---|
| R-Q-01 | MEDIA | `apps/web/src/editor/state/reducer.ts:700-709` | El anuncio de reasignación busca regiones restantes solo con el mismo id del material anterior. Con otro material protegido distinto afirma que ya no hay muro. | El anuncio accesible contradice el documento; en este caso **no se demostró** pérdida del bloqueo del otro material. | Determinar las regiones restantes mediante el criterio de material protegido de cada región y nombrarlas; probar dos ids protegidos. | S |
| R-Q-02 | MEDIA | `apps/web/src/editor/panels/projectForm.ts:111-125`; `apps/web/src/editor/state/reducer.ts:352-357` | Con etiqueta de unidades no reconocida y material protegido, la única opción ofrecida, cambiar etiqueta, está deshabilitada; el mensaje recomienda convertir, pero no existe botón de conversión. | El usuario no puede resolver las unidades en la interfaz sin quitar antes el material protegido o modificar el archivo por fuera; la recomendación es imposible de seguir. | Ofrecer un flujo explícito para declarar y confirmar el sistema físico de origen y resolver la transición conservando la protección, sin reinterpretar silenciosamente los números. | M |
| R-Q-03 | MEDIA | `apps/web/src/editor/state/protection.ts:21-23`; `apps/web/src/editor/panels/projectForm.ts:116-117` | Tras reemplazar por CSV todas las regiones, un material protegido sin uso sigue provocando «El modelo tiene el muro del puente» y deshabilita cambiar solo la etiqueta. | El motivo es falso respecto de la geometría y obliga a quitar manualmente el material sin uso antes de la operación. La restricción de no desproteger ese material existente debe resolverse explícitamente, no omitirse. | Distinguir un material protegido sin uso de un muro asignado; explicar cómo quitarlo o conservarlo y probar la transición. | S |

### Evidencia ejecutada de los hallazgos

- **R-Q-01:** `timeout 360s node D/sonda-q.mjs`. En `dos-muros-q.ogs.json`, reasignar la región 3 a `relleno-q` produjo exactamente «La región del muro quedó con «Arena Q»: el muro ya no está en el modelo y el FS es el de ese material.»; el selector de la región 4 siguió en `segundo-q`, cuyas propiedades son c′ = **5000 kPa** y φ′ = **45°**. Registro: `D/sonda-q.log`, objeto `dos`.
- **R-Q-02:** `timeout 120s node D/sonda-q2.mjs`. En `unidades-otras-q.ogs.json`, con `units: "kPa"` y el muro de corte Q, el diálogo dice «El sistema actual («kPa») no tiene una convención conocida, así que no se pueden convertir los valores»; `disabled: true` para la etiqueta y `convert: 0`. Registro: `D/sonda-q2.log`, objeto `otras`.
- **R-Q-03:** el mismo comando importa el CSV incluido en `sonda-q2.mjs`, elige explícitamente «Reemplazar» y guarda `D/reemplazo-q.ogs.json`: `regions: ["suelo"]`, materiales incluyen `hormigon-q` sin uso, `labelDisabled: true`, y el diálogo afirma «El modelo tiene el muro del puente». El aviso de importación sí dijo «reemplazan a las anteriores»: no se presenta esta sustitución explícita como una eliminación silenciosa. Registro: objeto `csv`.

Los tres defectos anteriores están ejecutados, aunque no son de severidad alta. No se identificaron hallazgos CRÍTICOS o ALTOS con la muestra ejecutada.

## 3. Notas de contrato

- **MB-E33.10.a–c:** en las rutas medidas, el código respetó el criterio por unidades, conservó ambas mitades y no generó una copia. La prueba con ambas identidades y tres divisiones aporta evidencia, no una demostración de todas las acciones futuras. `protection.ts:27-46` define copia por igualdad de *todos* los campos salvo id/nombre; no identifica un material físicamente equivalente con otro campo cambiado. No se ha demostrado aquí una vía de interfaz que explote ese límite.
- **MB-E33.10.g:** el texto singular del contrato no contempla explícitamente dos materiales protegidos diferentes. El código sí pretende informar regiones restantes, pero solo mira el id anterior: R-Q-01. Deben corregirse tanto la implementación como la redacción para el caso múltiple.
- **MB-E33.10.h:** literalmente afirma que el muro solo sale al reasignar su región. En vivo, «Reemplazar las regiones» por CSV también lo saca de la geometría, aunque la aplicación anuncie el reemplazo y conserve el material sin uso. También existe la acción de eliminar una región (`reducer.ts:396-399`, inspección de código). La cláusula necesita enumerar o generalizar operaciones explícitas que retiren geometría, y distinguir material presente de región presente. No considero acreditada una garantía universal por el examen de una muestra finita, ni la afirmo falsa más allá de estas contradicciones concretas de redacción y mensajes.
- **MB-E33.10.d–e:** el rechazo de 5000 kPa/45° y el tratamiento de un archivo natural coincidente son decisiones explícitas del contrato, pero impiden construir o reconocer correctamente ciertos suelos o rocas legítimos. La combinación de .e con etiquetas desconocidas deja el diálogo sin salida útil (R-Q-02), caso que el contrato debería resolver.
- **MB-E33.8: sí recomiendo un rol estructural explícito y persistente**, protegido en el editor y versionado en el formato. Un par de números y un nombre son indicios, no identidad: causan colisiones con roca real y dependen de redondeo y unidades. Debe existir una política de migración para archivos ambiguos, sin clasificar por el solo id reservado ni asegurar una identidad que no puede conocerse.
- `doc/load` está excluido expresamente del invariante; abrir un archivo editado externamente es otro documento. Esta excepción impide extender la garantía a modificaciones externas o a la procedencia histórica del archivo.

## 4. Top 10 por prioridad

1. Resolver R-Q-01 y probar varios materiales protegidos asignados a regiones diferentes.
2. Resolver R-Q-02 sin permitir que una declaración de unidades desproteja o cambie silenciosamente la resistencia.
3. Resolver R-Q-03 distinguiendo material sin uso de región de muro.
4. Completar la matriz de conversión y división en ambos órdenes, con selección explícita de material y con las seis salidas.
5. Repetirla con modelos propios de voladizo, berlinés y tablestaca, desde origen vivo y archivo reabierto.
6. Probar importar CSV **y DXF**, mover y borrar/redibujar regiones y verificar bloqueo, salidas y mensajes.
7. Probar rechazos con Nuevo material, valores de frontera y conversiones, seguidos de deshacer y rehacer.
8. Probar borradores, recuperación y cambio de pestaña con tarjeta a medio editar.
9. Verificar en Chrome todas las leyes de la tarjeta protegida y sus unidades, incluidas juntas, Hoek-Brown, SHANSEP y curva τ–σ′n.
10. Diseñar el rol estructural versionado y la migración de archivos ambiguos; revisar la garantía textual de 10.h y completar MB-E33.5.

Los puntos 4–10 son cobertura o decisiones pendientes, **no hallazgos adicionales demostrados**.

## 5. Cobertura e integridad

**En vivo:** Chrome headless con la web construida servida en `127.0.0.1:5281`; modelos propios generados por `D/modelos.py`; `D/sonda-q.mjs` y `D/split3-q.mjs` para dos criterios, conversiones y divisiones; `D/fronteras-q.mjs` para seis combinaciones de unidades y límites; `D/sonda-q2.mjs` para rechazo, unidades desconocidas y reemplazo CSV; `D/fhwa-q.mjs` y `D/fhwa-edit-q.mjs` para FHWA y MB-E33.4. Los registros homónimos `.log` contienen las salidas. En los dos cortes propios, `sonda-q.mjs` examinó chip, HUD, filas, Informe, PDF mediante `pdftotext` y CSV; el CSV llevó `fs_valido_global` con `no: cruza el muro` y el PDF dijo «Bloquea». Se ejecutó el CLI real sobre modelos propios y el FHWA guardado; los JSON de salida de CLI están en D. El archivo original FHWA no es un modelo propio y se empleó solo como regresión.

**Solo en código:** criterio y tolerancia de `bridge/rigidMaterial.ts`, comparación del reductor en `state/protection.ts` y `state/reducer.ts`, plan de división, `applyImport.ts`/`importPlan.ts`, partes de la tarjeta y firma de origen. La inspección no prueba el comportamiento completo en ejecución.

**No revisado o incompleto:** voladizo y tablestaca creados en vivo; todas las combinaciones de origen, orden, selecciones y salidas; DXF; movimiento, eliminación y redibujo de geometría; recuperar borrador y cambiar pestaña a medio editar; deshacer/rehacer tras rechazos; Nuevo material; accesibilidad con axe; tarjeta con juntas, Hoek-Brown, SHANSEP y τ–σ′n en Chrome; MB-E33.5; y baterías generales declaradas por el equipo. Dos intentos iniciales de la sonda CSV usaron un selector o cabecera incorrectos y fallaron; el guion corregido se ejecutó con salida 0. No se cuentan esos intentos como pruebas de producto.

**Integridad:** al terminar, `git status --porcelain` no produjo salida, `HEAD` fue el commit indicado y `ss -ltnp 'sport = :5281'` no mostró escucha. Los servidores propios se cerraron; no se modificaron archivos del clon. Los modelos, guiones, registros, PDF/CSV y este informe se crearon únicamente en D.
