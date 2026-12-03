> Procedencia: revisión de confirmación RMD, lente W (Terra gpt-6.1-terra xhigh), solo lectura sobre el clon `rmd-w` en `f9f20b43`. Copiado por el coordinador; rutas locales abreviadas.

VEREDICTO: NO APTO

La protección mejoró en los recorridos comprobados, pero quedan dos rutas de severidad **ALTA**: se puede perder el bloqueo de un cruce al cambiar el identificador del material y el puente talud → muro omite resistencias relevantes del talud. Hay además errores de comparación y de texto. Las conclusiones se limitan a la cobertura indicada abajo; no equivalen a validar el diseño geotécnico.

## 1. Tabla de cierre

Las causas A–L son las del arbitraje RMC; se incluyen todas las de esta lente. «No» también identifica una causa que **no se pudo verificar suficientemente**, no necesariamente un defecto demostrado en esa causa.

| Causa | Cerrada (sí/parcial/no) | Modelo y cifra que lo muestra |
|---|---|---|
| A · Protección del muro rígido sin origen; MB-E32.1 y nota 15 | **parcial** | En `estado-guardado.ogs.json`, tras cambiar kh, kv y un anclaje, deshacer/rehacer, abrir otro archivo, reabrir y recuperar borrador sin origen, el chip sigue bloqueado. CLI: Bishop 3,4403860763134504, Spencer 3,481740747241267 y M-P 3,5077156753343957, con 2/57 bases rígidas por método. Pero un cambio manual de id elimina el bloqueo sin cambiar la física: R-W-01; un suelo natural con el id reservado se bloquea falsamente: R-W-06. |
| B · Mínimo circular perdido; MB-E32.2 | **parcial** | FHWA con H=9,7 m: al pulsar la búsqueda adicional conserva circular 1,573 Bishop frente a no circular 1,107 M-P; Craig conserva circular 1,526 Bishop frente a no circular 1,384 Spencer. Tras cambiar a 20 dovelas vuelve a perder Bishop: R-W-05. |
| C · Frase de avisos y discretización; MB-E32.3 | **parcial** | FHWA H=9,7 m, 20/40/60/80 dovelas: mínimos no circulares 1,096/1,094/1,105/1,107 y aparece tanto la frase de avisos como la línea fija de discretización. Craig: 1,384 con línea fija y sin frase de avisos. No verifiqué independientemente todos los códigos y combinaciones de formas finales. |
| D · Comparación publicada por identidad; MB-E32.4 | **parcial** | FHWA canónico: 1,563 frente a 2,5; H=9,7 m: «Modelo modificado». Cambiar solo `meta.title` e `id` conserva correctamente la comparación de entradas. Cambiar después el suelo del talud de φ′=33° a 25° deja la comparación FHWA pese a dar 1,221: R-W-03. GEO5 por CLI: Spencer 1,4566443594429834 y M-P 1,3419493392384367, 0/75 bases en rígido. |
| E · Sismo solo vertical y sin filas; MB-E32.5 y nota 14 | **parcial** | Muros propios derivados de S2: `kh:[0]`, kv del muro +0,08 y −0,08 ofrecen respectivamente kv del talud −0,080 y +0,080; el barrido 0–0,7 paso 0,05 ofrece «Solo vertical» −0,050 y kh hasta 0,600. Informe vacío **simulado** en módulo puro: solo estático, sin opciones positivas y con nota; no se obtuvo ese informe vacío en un recorrido real de muro. |
| F · Estratos por intersección y tablestaca; MB-E32.6 y nota 16 | **parcial** | Corte propio H=7 m: capas de 0,05/0,20/0,50 m bloquean berlinés y tablestaca; una veta inclinada de 0,20 m bloquea; dos regiones del mismo material, un material que solo toca la esquina y una cara inclinada homogénea no bloquean. Una arcilla c′=12 kPa, φ′=10° bajo la tablestaca bloquea. Pero se pierden estado residual, juntas y anisotropía sin nombrarlos: R-W-02; la aritmética de área falla a coordenadas extremas: R-W-07. |
| J · Firma del origen e identidad del rígido; MB-E32.10 | **parcial** | Con el documento propio `id-original.ogs.json`, una prueba pura mostró que cambiar γsat a 20 y ru a 0,12 cambia cada vez la firma. No se comprobó en Chrome toda la secuencia de esas dos ediciones; la identificación exacta tiene las limitaciones ejecutadas de R-W-01 y R-W-06. |
| L · Texto sobre pilas bajo fondo; MB-E32.12 | **no** | El bloque y el PDF muestran la frase correcta «esto no valida el FS», pero también «las pilas no se cuentan (conservador)»: R-W-04. |

## 2. Tabla de hallazgos

Rutas de código relativas a `~/archivos/opengeoslide-wt/rmd-w/`. **S/M/L** es esfuerzo estimado, no duración.

| ID | Severidad | Archivo:línea | Problema | Por qué afecta | Corrección propuesta | Esfuerzo |
|---|---|---|---|---|---|---|
| R-W-01 | ALTA | `apps/web/src/bridge/wallReview.ts:150-155,326-329` | La detección sin origen depende exclusivamente de `id === "muro-rigido"`. Cambiar ese id y la referencia de la región conserva el cruce y quita el bloqueo. | FS inflado por bases en la representación rígida aparece como calculado y válido, también en PDF. | Persistir un rol estructural explícito y su procedencia, proteger su edición y advertir la incertidumbre al importar modelos antiguos; no inferir un muro solo por resistencia. El contrato debe explicitar qué se puede garantizar si un usuario elimina intencionalmente el rol. | L |
| R-W-02 | ALTA | `apps/web/src/bridge/slopeToWall.ts:359-385,577-600` | Copia pico aunque el talud usa resistencia residual; tampoco nombra juntas ni anisotropía. | El muro se crea con parámetros distintos sin que el ingeniero sepa que debe elegir o revisar la resistencia; el aviso llega a decir «No falta ningún dato». | Bloquear o exigir una elección explícita pico/residual; identificar y nombrar modificadores y juntas que el muro no representa y conservar la advertencia en el muro creado. | M |
| R-W-03 | MEDIA | `apps/web/src/bridge/wallReview.ts:431-435,483-485,570-575` | La identidad publicada se comprueba para el muro original, no para las entradas del talud después de convertirlo. | Se presenta como comparación FHWA un resultado calculado con suelo modificado. | Vincular la línea a las entradas pertinentes del talud derivado o declarar claramente que es un modelo modificado; decidir explícitamente el tratamiento de búsqueda y dovelas. | M |
| R-W-04 | MEDIA | `apps/web/src/bridge/wallToSlope.ts:424` | La representación sigue diciendo «las pilas no se cuentan (conservador)» junto al texto que aclara que el FS no está validado. | Atribuye conservadurismo general a una idealización que no lo demuestra; llega al informe y al PDF. | Quitar «conservador» de la representación y actualizar las pruebas que aún lo exigen. | S |
| R-W-05 | MEDIA | `apps/web/src/editor/app/nonCircular.ts:49-57`; `apps/web/src/bridge/wallReview.ts:371-397` | Tras cambiar dovelas y recalcular se pierde el circular previo con Bishop, pero se sigue rotulando como mínimo circular de las dos búsquedas al mínimo entre semillas disponibles. | El circular declarado puede ser mayor que el circular realmente obtenido con Bishop; en el caso medido no cambia el mínimo total. | Recalcular el circular completo para el modelo actual o rotular con precisión que solo se comparan las semillas disponibles. | M |
| R-W-06 | MEDIA | `apps/web/src/bridge/wallReview.ts:150-155,326-329` | Un suelo natural de un talud propio con id `muro-rigido` se clasifica como pared. | Bloquea un cálculo de suelo sin muro y afirma falsamente que lo cruza. | Reservar y documentar el id con una migración compatible; preferir un rol estructural explícito y tratar archivos ambiguos con una advertencia honesta. | M |
| R-W-07 | BAJA | `apps/web/src/bridge/slopeToWall.ts:246-252` | La fórmula del área con coordenadas absolutas pierde precisión por cancelación. | A coordenadas extremas una capa relevante deja de bloquear. No se demostró este escape para coordenadas geotécnicas ordinarias. | Calcular el área en coordenadas locales y probar invariancia por traslación en la clasificación de zonas. | S |

### Evidencia ejecutada de R-W-01

Carpeta de evidencia: `$TMPDIR/rmd-W/`. `id-original.ogs.json` y `id-alterado.ogs.json` tienen H=9,8 m, 44 dovelas solicitadas, kh=0,025 y kv=0,04; el segundo cambia solo el id del material rígido y su referencia. El comando ejecutado fue:

```sh
timeout 850s node $TMPDIR/rmd-W/probe.mjs > $TMPDIR/rmd-W/probe.log 2>&1
```

El script llama al CLI para ambos archivos: Bishop **7,477203098488331**, Spencer **7,5111088576083045** y M-P **7,420956419259657**, con **4 de 49 bases** en el material índice 2 en cada método. Chrome con id original dice «Bloqueado: la superficie cruza el muro» y rotula las tres cifras crudas como diagnóstico; con id alterado dice «Calculado · FS mín. 7,421 · 5 avisos», muestra los tres FS en la tabla y no muestra revisión. `probe7c.log`: HUD original «FS no válido»; HUD con id alterado «FS mín. 7,421 · Morgenstern-Price». `id-alterado-pdf.txt`, extraído con `pdftotext`, no contiene el bloqueo y sí contiene 7,421. Cambiar solamente `name`, dejando el id original, mantiene el bloqueo. La manipulación demostrada es una edición del JSON, no se comprobó que la UI permita editar el id directamente.

### Evidencia ejecutada de R-W-02

`residual.ogs.json`: corte propio H=7 m, γ=18 kN/m³, φ′ de pico 35°, φ′ residual 10° y `analysis.strength_state: "residual"`. El CLI con búsqueda propia (`residual-calculo.ogs.json`) converge con Bishop **0,2454347869123386**. En Chrome el diálogo copia **35,0°**, no menciona residual y habilita Crear para berlinés, voladizo y tablestaca. Se creó y guardó efectivamente la tablestaca: `residual-creado.ogw.json` contiene H=7 m y φ′=35°; el aviso dice «se copiaron 4 datos. No falta ningún dato».

```sh
timeout 480s node $TMPDIR/rmd-W/probe2.mjs > $TMPDIR/rmd-W/probe2b.log 2>&1
timeout 30s ~/archivos/opengeoslide-wt/rmd-w/target/release/ogs wall $TMPDIR/rmd-W/residual-creado.ogw.json
timeout 30s ~/archivos/opengeoslide-wt/rmd-w/target/release/ogs wall $TMPDIR/rmd-W/residual-creado-10.ogw.json
```

El último archivo cambia solo φ′ de 35° a 10°. Empotramiento calculado: **5,451921377537205 m** frente a **28,840340897855608 m**; momento máximo: **524,6888310767891** frente a **8274,044291093649 kN·m/m**. Es una sensibilidad entre alternativas, **no** una indicación de que el residual sea siempre correcto para diseñar el muro.

`timeout 210s node $TMPDIR/rmd-W/leyes.mjs > $TMPDIR/rmd-W/leyes.log 2>&1` prueba el mismo corte con un material Mohr-Coulomb: Bishop da **0,9746397700704404** sin modificador, **0,4388737943070597** con anisotropía y **0,2454347869123386** con junta débil. En los tres Chrome permite crear la tablestaca y copia φ′=35° sin nombrar anisotropía ni juntas. Esas cifras son FS de talud, no FS del muro; muestran que las opciones omitidas no son meros metadatos.

### Evidencia de los demás hallazgos

- **R-W-03 y R-W-04:** `probe3.mjs` / `probe3.log`; FHWA canónico 1,563, luego de φ′ retenido 33° → 25° el bloque dice «FHWA … el motor da 1,221 frente a 2,5 publicado (−51,1 %)». `meta.mjs` / `meta2.log` y `fhwa-meta-pdf.txt` muestran que la palabra «conservador» también aparece en el PDF, junto a «esto no valida el FS».
- **R-W-05:** `timeout 570s node $TMPDIR/rmd-W/probe4.mjs > $TMPDIR/rmd-W/probe4b.log 2>&1`. FHWA H=9,7 m tras modificar a 20 dovelas muestra «Circular 1,597 (Spencer); no circular 1,096 (Morgenstern-Price)». `circular-20.ogs.json` se derivó del archivo guardado quitando solo `non_circular` y agregando Bishop; `ogs analyze` da Bishop **1,584627706413118**, Spencer **1,5974894080651378**, M-P **1,6071957587507062**. No se probó un caso donde esta omisión invierta el mínimo total.
- **R-W-06:** `timeout 140s env -u PYTHONPATH -u PYTHONHOME python3 $TMPDIR/rmd-W/suelo.py` y `timeout 290s node $TMPDIR/rmd-W/probe7.mjs > $TMPDIR/rmd-W/probe7c.log 2>&1`. Talud homogéneo sin muro, c′=5 kPa, φ′=35°, γ=18, id reservado: Bishop **0,7101035562770734**, Spencer **0,7460476083317366**, M-P **0,7115128349934421**; cada método tiene 40 bases en ese suelo. La web y `suelo-id-pdf.txt` afirman que cruza un muro inexistente.
- **R-W-07:** en la copia web de scratch, `rmdIndependent.test.ts` mide un rectángulo 14 × 0,05 m: área **0,7000000000000001** en el origen y **0** en (1e9,1e9); para 14 × 0,00001 m da **0,00014000000000000001** en el origen y **0** en (500000,7000000). El umbral para H=7 m es **0,000049 m²**. `precision.mjs` / `precision2.log`: la capa de 0,05 m bloquea en el origen, pero al trasladar todo por (1e9,1e9+1) habilita Crear y copia arena φ′=35° bajo el fondo; solo enumera «Otros materiales». El CLI acepta `precision-escape-calculo.ogs.json` y converge Bishop **0,9746397869964689**. Se califica BAJA por la magnitud extrema de las coordenadas, no porque la salida sea correcta.

## 3. Notas de contrato

- **MB-E32.1 frente al invariante:** el código cumple la regla literal de reconocer el id exacto, pero esta no garantiza el invariante general cuando se cambia ese id y produce una colisión con suelo natural. Parece insuficiente el contrato de identificación; no es posible deducir con certeza la intención estructural de un material por sus números o su nombre. La solución necesita una decisión de formato y una política explícita para archivos ambiguos.
- **MB-E32.2:** conservar el informe circular original al pulsar el botón funciona en los casos ensayados. Después de una edición del modelo, sin embargo, el texto sigue llamando mínimo completo a uno sin Bishop: R-W-05. El código y la expectativa de una comparación completa no coinciden.
- **MB-E32.4:** el contrato limita la identidad a entradas del muro de origen; eso no basta para decir que un resultado del talud editado es el del ejemplo. Debe ampliarse el contrato de vigencia de la comparación, no solo cambiar una cadena.
- **MB-E32.6 y el invariante de datos:** las intersecciones resuelven los estratos probados, pero el contrato/código no cubre la semántica residual, anisotrópica y de juntas del mismo material; sí afecta la elección del parámetro del muro. La cancelación numérica R-W-07 también contradice el umbral de área, aunque se reprodujo con coordenadas extremas.
- **MB-E32.12:** el código contradice expresamente la eliminación del calificativo «conservador» en la representación heredada; R-W-04. La frase prudente nueva por sí sola no corrige la contradicción.
- **Nota 13, dominio del berlinés:** no lo ampliaría automáticamente sin controlar la resolución de la grilla: ensanchar con igual número de entradas puede subir el mínimo por muestreo. La decisión de dejarlo sin ampliar es razonable como medida de no regresión, **no** una demostración general de que toda punta profunda queda cubierta. No recalculé la batería de empotramientos; queda pendiente una búsqueda con resolución espacial comparable y dominios crecientes.
- **Nota 14, solo vertical en barrido:** es correcta y necesaria cuando el caso kh=0 tiene solución. Se observó en el barrido S2 modificado: también ofrece kv del talud −0,050, sin confundirlo con el estático. La inversión del signo es explícita en los casos ±0,08.

## 4. Top 10 por prioridad

1. **R-W-01:** resolver la pérdida de identidad y el bloqueo de cruces sin origen.
2. **R-W-02:** impedir el traslado silencioso de resistencia residual, anisotropía y juntas.
3. **R-W-05:** no llamar mínimo circular completo a una comparación sin Bishop después de editar.
4. **R-W-03:** invalidar o recalificar las comparaciones publicadas cuando cambia el talud derivado.
5. **R-W-04:** eliminar «conservador» de la representación, incluido el PDF.
6. **R-W-06:** resolver la colisión del id reservado sin debilitar la protección de R-W-01.
7. **R-W-07:** estabilizar las áreas bajo traslación y fijar casos numéricos de regresión.
8. **Pendiente, no hallazgo nuevo:** probar un caso propio en el que Bishop circular gobierne el mínimo total y repetir con distintas dovelas y métodos.
9. **Pendiente, no hallazgo nuevo:** completar cruces tras editar regiones, γsat y ru desde Chrome y contrastar cada transición en HUD, PDF y CSV.
10. **Pendiente, no hallazgo nuevo:** repetir dominios del berlinés con resoluciones equivalentes; completar aviso y PDF del muro creado y un informe sísmico real sin filas.

## 5. Cobertura e integridad

- **Ejecutado en Chrome:** `dist` servido exclusivamente por `127.0.0.1:5258`; FHWA canónico, con H=9,7 y H=9,6 m, Craig 6.4, S2 modificado y documentos propios. Se comprobó el bloqueo tras kh, kv y extremo de anclaje, deshacer/rehacer, guardar, abrir otro archivo y volver, y recuperar borrador sin origen (`estado3.log`). Chip, anuncio y tabla se comprobaron en esas transiciones; HUD en los casos con id original/alterado; Informe, PDF extraído y CSV en el cruce sin origen. En `bloqueo.csv` los tres métodos llevan `fs_valido_global=no: cruza el muro`. No se comprobó cada salida en cada transición.
- **Geometría:** capas 0,05/0,20/0,50 m, veta inclinada, dos regiones del mismo material, contacto de esquina fuera de la zona, cara inclinada homogénea y tablestaca con arcilla; scripts `probe.mjs`, `probe6.mjs`, `arcilla.mjs`. `valida.py` ejecutó la CLI sobre las geometrías propias con búsqueda añadida: todas convergieron. `precision.mjs` explora coordenadas extremas.
- **Comparaciones y sismo:** `probe3.mjs`, `probe4.mjs`, `meta.mjs` y `leyes.mjs`. El GEO5 fijo por CLI dio Bishop **1,8363655340847522**, Spencer **1,8001423523925875** y M-P **1,806614411729262**, con 0/58 bases rígidas; la búsqueda no circular dio Spencer **1,4566443594429834** y M-P **1,3419493392384367**, 0/75 bases rígidas. Se contrastaron con las cifras de la interfaz, no con un cálculo independiente de GEO5 ni con una nueva lectura de la publicación.
- **Módulo puro en copia:** `web-copy/src/bridge/rmdIndependent.test.ts`, ejecutado con `--no-cache --no-fsModuleCache --configLoader runner`; `independent3.log`: **4 pruebas propias pasaron**. El informe sin filas fue una simulación explícita, no una salida real obtenida de `ogs wall`.
- **Solo código:** ramas de detección, firma, comparación, intersección, selección sísmica y textos. La firma γsat/ru se ejercitó como función pura, no como flujo completo de edición en Chrome.
- **No revisado:** identidad del PDF ni sus scripts, por instrucción; caso propio con Bishop como mínimo global de ambas búsquedas; edición geométrica de región, copia de región a otro material desde la UI, y cada salida para cada transición; avisos de los seis códigos en todas las combinaciones; informe sísmico real sin filas; batería independiente de dominio berlinés. El barrido exploratorio de 24 combinaciones φ′/c′ en `busca.log` no encontró un caso con Bishop circular menor que Spencer no circular y no sustituye esa prueba. No se reprodujeron las cifras generales de vitest, build ni la regresión declaradas por el equipo.
- **Integridad:** commit confirmado `f9f20b43f900eac4da82c8eca95058ebb1dc7c19`; `git status --porcelain` vacío al cierre. El servidor propio terminó y `ss` no mostró escucha en 5258. Scripts, modelos, registros, copia de la web, PDF y este informe quedaron en `$TMPDIR/rmd-W/`; no se modificó intencionalmente el clon.
