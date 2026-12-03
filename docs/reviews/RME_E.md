> Procedencia: revisión de confirmación RME, lente E (Terra gpt-6.1-terra xhigh), solo lectura sobre el clon `rme-e` en `9c331f7b`. Copiado por el coordinador; rutas locales abreviadas.

VEREDICTO: NO APTO

Hay un **hallazgo ALTO reproducido desde la interfaz**: dos ediciones ordinarias del material hacen desaparecer el bloqueo de superficies con bases en el muro rígido. El alcance y las comprobaciones pendientes se indican abajo; esta revisión no valida el diseño geotécnico.

Rutas: `D=$TMPDIR/rme-E` y `R=~/archivos/opengeoslide-wt/rme-e`. Todas las rutas de código de la tabla son relativas a `R`; los guiones, modelos y registros citados sin ruta absoluta están en `D`.

## 1. Tabla de cierre

«Parcial» significa que la muestra ejecutada confirma una parte, pero no todas las combinaciones pedidas; no significa que se haya demostrado un defecto adicional.

| Causa | Cerrada (sí/parcial/no) | Modelo y cifra que lo muestra |
|---|---|---|
| **1. Identidad y bloqueo del muro rígido** | **no** | Corte propio de H = 8 m, muro de 0,8 m y polilínea fija: tras cambiar nombre y φ′ desde la interfaz, Spencer **11,680070074101376** y M-P **12,071341459229917**, ambos con **5/42 bases en el muro**, se publican sin bloqueo: R-E-01. Guardar y reabrir antes de editar conserva el bloqueo. Variantes por archivo: cambiar solo id, solo φ′ o id y nombre conservando propiedades mantiene el bloqueo; suelo natural con id reservado da Bishop **0,709995997470046** sin bloqueo y con nota. |
| **2. Resistencia y leyes talud → muro** | **parcial** | Corte propio H = 8 m: φ′ pico **32°**, residual **14°**, Bishop residual **0,28329423348249855**; el muro creado recibe 14° y el aviso nombra el pico. Anisotropía: Bishop **0,3956775359046457**, el diálogo la nombra; junta: **0,2855141568610358**, la nombra; Hoek-Brown: **5,81644241387328**, bloquea. Solo se creó y guardó la tablestaca residual; no se probó cada ley en cada tipo. |
| **3. Zonas y precisión** | **parcial** | Tablestaca sobre corte inclinado propio H = **8 m**: la arcilla bajo la coronación y la situada desde **12 m = 1,5H** bajo el fondo bloquean dentro de la zona de **16 m = 2H**; sin suelo bajo el fondo bloquea. Trasladar el caso inclinado por **(10⁹, 10⁹)** conserva el bloqueo. No se barrieron pendientes ni todos los tipos. |
| **4. Vigencia de comparación publicada** | **parcial** | FHWA: al pasar de **50 a 37 dovelas** conserva la comparación y muestra circular **1,566**; al agregar búsqueda no circular, **1,089**. Después de editar φ′ retenido **33° → 27°**, muestra **1,107 Spencer** y «Modelo modificado». No se ejecutaron todas las clases de entrada. |
| **5. Rótulo del mínimo circular** | **parcial** | En la secuencia FHWA de 37 dovelas, tras la búsqueda no circular y editar el suelo, indica «Circular **1,335** (Spencer; Bishop no se calculó en esta corrida)» y «mínimo de esta corrida»; no afirma que las dos búsquedas completas se compararon. No se probaron todas las secuencias ni un Bishop circular que gobierne el mínimo total. |
| **6. Textos y extensión** | **parcial** | FHWA: diálogo, bloque, Informe y PDF dicen que las pilas bajo el fondo no se modelan y que ello no valida el FS. Se inspeccionó la extensión del voladizo S2 en el diálogo, pero no se verificaron las extensiones de los tres tipos ni todos los textos y variantes del berlinés. |
| **7. HUD compacto del voladizo** | **parcial** | Dos voladizos derivados de fixtures RMD con altura, φ′ y sobrecarga modificados: mínimo **1,34865016176894**, sin pasivo en Rankine, se rotula **1,349 · Rankine**; mínimo por volcamiento **0,9254180962342656**, Rankine, se rotula **0,925 · Rankine**. Falta un caso independiente gobernado por deslizamiento con pasivo y comprobación de la figura. |

## 2. Tabla de hallazgos

| ID | Severidad | Archivo:línea | Problema | Por qué afecta | Corrección propuesta | Esfuerzo |
|---|---|---|---|---|---|---|
| **R-E-01** | **ALTA** | `apps/web/src/bridge/rigidMaterial.ts:32-43`; `apps/web/src/bridge/wallReview.ts:535-537` | Cambiar desde el panel el **nombre y una propiedad** del material hace que deje de identificarse como muro aunque conserve el id reservado y su región. | Un resultado con bases en la representación de alta resistencia pasa a chip, HUD, tabla, Informe, PDF y CSV como FS calculado, en vez de bloquearse. Es una ruta por interfaz, no exige editar JSON. | Mantener una identidad estructural explícita y protegida a través de edición y guardado; para archivos antiguos o ambiguos, bloquear o advertir la incertidumbre antes de presentar el FS como válido. Debe conservarse el tratamiento honesto de un suelo natural con el id reservado. | L |

### Evidencia ejecutada de R-E-01

**Modelo construido desde cero**, no el de RMD: `muro-propio-e.py` crea `muro-propio-e.ogs.json`, con suelo γ = 19, c′ = 5 kPa, φ′ = 30°; muro γ = 23, c′ = 5000 kPa, φ′ = 45°; H = 8 m, espesor = 0,8 m y superficie poligonal fija `[[10,8],[16,3],[19.6,0.4],[20,0]]`. No tiene anclajes.

```sh
timeout 45s env -u PYTHONPATH -u PYTHONHOME python3 $TMPDIR/rme-E/muro-propio-e.py
timeout 180s node $TMPDIR/rme-E/rigido-propio-ui.mjs > $TMPDIR/rme-E/rigido-propio-ui.log 2>&1
timeout 120s ~/archivos/opengeoslide-wt/rme-e/target/release/ogs analyze $TMPDIR/rme-E/propio-e-editado.ogs.json
```

1. El CLI inicial da Spencer **11,697106092609722** y M-P **12,061390384317473**, ambos con **5 de 42** bases en el material del muro. Chrome dice «Bloqueado: la superficie cruza el muro». Guardar y reabrir sin origen conserva ese bloqueo.
2. En **Materiales**, cambiar solo el nombre a `Bloque concreto` mantiene el bloqueo. Cambiar después φ′ de **45° a 42°** desde el mismo panel y recalcular da «**Calculado · FS mín. 11,680 · 3 avisos**»; el bloque de revisión ya no aparece. No se editó el JSON en ese paso.
3. El documento guardado desde la interfaz es `propio-e-editado.ogs.json`. El CLI da estado `converged`, Spencer **11,680070074101376** y M-P **12,071341459229917**, con **5/42 bases en el material índice 1 en cada método** (`propio-e-cli.json`). La tabla y el PDF (`propio-e.pdf`, texto en `propio-e-pdf.txt`) presentan **11,680** y **12,071** como convergidos; el CSV (`propio-e.csv`) publica **11.680070074101375** y **12.071341459229915**. Hay avisos numéricos, pero no el bloqueo por cruce. Las diferencias finales de redondeo CLI/WASM son pequeñas y no cambian la conclusión.

Un segundo modelo, **derivado de la geometría RMD** pero con suelos 31°/37°, 38 dovelas solicitadas, kh = 0,035 y kv = 0,025, reproduce el mismo escape en Bishop, Spencer y M-P: **6,506835735631163 / 6,524589837474216 / 6,556277257989884**, con **3/45** bases en el muro para cada método. Comando y evidencia: `timeout 240s node $TMPDIR/rme-E/rigido-ui.mjs > $TMPDIR/rme-E/rigido-ui.log 2>&1`. El chip muestra **6,507**. Ambos modelos se abrieron **sin origen**; no se ejecutó esta secuencia desde un muro recién convertido con origen aún vivo.

## 3. Notas de contrato

- **MB-E33.1:** el código implementa la regla literal de propiedades exactas **o** id y nombre exactos. El propio contrato también afirma cobertura de documentos del puente editados en la aplicación; esa garantía es falsa para la secuencia de R-E-01. La regla literal además dice que cambiar propiedades e identidad equivale a modelar otro material, pero aquí el id y la región permanecen y el cambio se hizo mediante controles normales. Hay que corregir **la garantía y la implementación**, no presentar esa limitación como un caso solo de edición manual.
- **Criterio de muro rígido:** las propiedades y el nombre son indicios, no una identidad persistente. Usarlos evita parte de la colisión con un suelo propio, pero no puede garantizar el invariante al editar ni distinguir inequívocamente todos los archivos antiguos. Prefiero un rol estructural persistente y protegido, con una política explícita para documentos ambiguos; mientras no exista, impedir que una edición en la interfaz borre silenciosamente la protección. La política debe evitar afirmar que todo suelo con id reservado es un muro.
- **MB-E33.4:** separar la firma de las entradas físicas de los controles de discretización es razonable para conservar una **referencia contextual**, siempre que se diga que no valida el resultado y que método, superficie y búsqueda pueden cambiar la cifra. La comparación FHWA observada hace esa salvedad. La firma `modelSignature` incluye los datos del modelo y excluye controles; solo comprobé en Chrome una edición de suelo, dovelas y búsqueda. No puedo afirmar que todas las rutas de edición de agua, cargas, refuerzos, sismo y geometría invaliden correctamente.
- **MB-E33.2–3 y 5–7:** no identifiqué otra contradicción ejecutada en la muestra. Que una fila esté «parcial» no demuestra que la corrección falle; refleja la cobertura limitada.

## 4. Top 10 por prioridad

1. **R-E-01:** impedir que nombre + propiedades editados desde la interfaz quiten el bloqueo de un cruce; proteger también guardado y reapertura.
2. Acordar la identidad estructural persistente y el tratamiento de archivos antiguos ambiguos, sin volver a bloquear suelos naturales por el solo id.
3. Repetir R-E-01 partiendo de un muro recién convertido, con origen vivo, y por deshacer/rehacer; cubrir todas las salidas con y sin origen.
4. Completar la vigencia de la comparación editando agua, cargas, refuerzos, sismo y geometría, y métodos y búsqueda por separado.
5. Repetir resistencia residual, anisotropía, juntas y leyes incompatibles en los demás tipos, incluso los avisos del muro creado.
6. Barrer caras inclinadas de varias pendientes, estratos vecinos a los límites y coordenadas trasladadas para los tres tipos.
7. Probar más ediciones del mínimo circular, incluido un caso donde Bishop circular gobierne el mínimo total.
8. Verificar todos los textos del berlinés y las extensiones en los tres tipos, incluso PDF.
9. Completar el HUD y la figura con un caso donde gobierne el deslizamiento con pasivo y con selecciones explícitas.
10. Repetir las puertas generales declaradas por el equipo y la batería de dominios del berlinés con resolución comparable; no se han acreditado en esta lente.

Los puntos 2–10 son **trabajo pendiente o decisiones**, no hallazgos adicionales demostrados.

## 5. Cobertura e integridad

**En vivo, Chrome y motores reales:**

- `rigido-propio-ui.mjs`, `rigido-ui.mjs` y `rigido-variantes.mjs`, con los modelos y registros homónimos. Se comprobaron chip, HUD, tabla, Informe, PDF y CSV para el escape, y guardado/reapertura del caso inicialmente bloqueado. Las variantes de id se realizaron en archivos; el escape nombre + φ′ se ejecutó en el panel.
- `leyes-propias.mjs` / `.log`: cuatro modelos propios inclinados H = 8 m, con CLI `ogs analyze` y diálogo de tablestaca. El residual se creó, guardó y ejecutó con `timeout 45s R/target/release/ogs wall D/residual-e-creado.ogw.json`; la salida está en `residual-e-wall.json` y el código fue 0. Anisotropía y junta se comprobaron en el **diálogo**, no en el aviso del muro ya creado.
- `zonas-propias.mjs` / `.log`: los cuatro modelos `zona-*.ogs.json` se abrieron en Chrome y se verificó el diálogo; no se ejecutó el CLI de taludes para estas geometrías.
- `fhwa-e.mjs` / `.log`: regresión FHWA **1,563 / 1,575 / 1,583**, cambio de dovelas, búsqueda adicional y edición de suelo; PDF extraído en `fhwa-e-pdf.txt`. Es el ejemplo publicado, no un modelo independiente ni una validación nueva de FHWA.
- `vertical-e.mjs` / `.log`: S2 modificado a kh = 0 y kv del muro = **+0,06**; el diálogo ofrece «Solo vertical … kv = −0,060» y el talud creado muestra kh = 0 y kv = **−0,06**. Se ejecutó también `ogs wall`; no se calculó el FS del talud vertical en esta prueba.
- `hud-e.mjs` / `.log`: dos voladizos modificados, con cifras contrastadas entre `ogs wall` y HUD compacto. Son derivados de fixtures RMD, no modelos construidos desde cero.

**Solo código:** criterio `rigidMaterial.ts`, campos trasladados y zonas de `slopeToWall.ts`, firma de origen y comparación de `wallReview.ts`, y selección de caso de `runModel.ts`. La revisión estática no prueba todas las rutas que los llaman.

**No revisado o incompleto:** con origen vivo en R-E-01; cambios combinados de todas las propiedades y salidas; leyes y avisos en todos los tipos; pendientes múltiples y zonas en berlinés y voladizo; comparación tras agua, cargas, refuerzos, sismo, geometría y selección de métodos; todos los textos y extensiones; figura del HUD y modo con pasivo; batería independiente del dominio berlinés. No se reprodujeron los totales de vitest, `tsc`, build, identidad PDF, pytest ni la regresión Chrome completa declarados por el equipo. Un intento de usar `esbuild` para explorar la firma terminó con ejecutable inexistente; no se presenta como prueba.

**Integridad:** `git rev-parse HEAD` devolvió `9c331f7ba5af7351b2f7c4feb94f9e1fa45f195d`; `git status --porcelain` quedó vacío. Los servidores propios fueron detenidos y `ss` no mostró escucha en el puerto **5270**. El clon se trató solo en lectura; los artefactos y este informe quedaron en `D`.
