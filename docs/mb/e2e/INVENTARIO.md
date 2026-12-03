# Inventario de `muros.mjs` (MB-P1E, modelo A, fase 1, ola 3)

Qué comprobaba el guion para la página antigua, qué pasa a cada comprobación en el armazón y por qué. Se conserva
(sin cambio de criterio), se traduce (mismo criterio sobre el DOM del armazón) o ya no aplica (con el motivo).
Las comprobaciones nuevas (W01–W12, W+) están al final.

## Cifras

| Comprobación (versión anterior) | Estado | Cómo queda |
|---|---|---|
| FHWA calcula; T_H1 = 168,5 | se conserva | C: `valueOf` en `#wa-view-results-panel` |
| Ningún código MB/MV/EM/TV como texto en resultados | se conserva | C: `codeLeaks` sobre el panel de Resultados |
| CSV: 30 columnas y 46 líneas | se traduce | X: menú «Exportar ▸ Alternativas (CSV)» |
| Guardar, volver a abrir y guardar: JSON igual | se traduce | X: menú «Archivo ▸ Guardar» |
| Craig: FS al volcamiento = 2,58 (fila «FS al volcamiento») | se traduce | C: columna de la tabla de casos, caso por omisión, **2,584** (tres decimales) y **1,380** al deslizamiento |
| S2: subíndices M_W y P_Av en la tabla de casos | se traduce | C: tabla de fuerzas por caso (P_Ah, M_R con `<sub>`, sin `_`) |
| S2: selector «Caso de la figura» cambia la figura | se traduce | C y W+: botones `.wall-case-pick` por fila; el HUD y la figura siguen la fila |
| S2: «mín.» en cada FS (tres marcas) | se traduce en dos | C: deslizamiento y volcamiento marcan su mínimo (pasa); cada columna de FS marca su mínimo (**falla**: «Sin pasivo» sin marca, defecto) |
| S2: «FS estáticos» y nota «informa empujes» | se conserva | C |
| Kramer: P_AE de k_h = 0,15 = 72,34 | se conserva | C |
| Kramer: nota de k_v (Kramer 1996, k_h = 0) | se conserva | C |
| Das: ficha 5,40 y M_máx 209,6 | se conserva | C (la página muestra 5,403 y 209,58; se compara redondeado) |
| Exportar informe (JSON) descarga `{ document, report }` | se traduce | X: botón «Informe (JSON)» de la vista Informe (desde MB-E25 el pie, `.ua-report-btn`, lleva «Informe PDF»; el JSON sigue también en el menú Exportar) |
| Informe PDF del muro: descarga %PDF < 1,5 MB, deshabilitado sin resultado y con resultado desactualizado, en los cuatro tipos | nuevo (MB-E25) | P: pie y vista Informe; jsPDF y las fuentes solo al pulsar (`carga_diferida.mjs`) |
| Broms: FHWA con MB-19 y MB-20 de referencia; sin activo, una fila | se conserva | C: filas en Resultados, códigos en `title` |

## Figuras, rótulos y N ≤ 0

| Comprobación | Estado | Cómo queda |
|---|---|---|
| `section[data-figures] svg[role=img]` con `aria-label`, no más anchas que su hueco | se traduce | F: `[data-testid=wall-canvas] svg[role=img]` y hueco `.wall-fig-slot` |
| Todos los hijos del SVG dentro de su figura | se conserva | F: `shapesInside` sobre el lienzo |
| Rótulos móviles ≥ 4 px, guías sin cruzar textos, fijos frente a flechas (1440, 1024, 390; cuatro documentos) | se conserva | R. Se añaden las formas cortas del hueco estrecho (H, B, D_p, recub., N, q) |
| «relleno» y «terreno del frente» no cruzan líneas | se conserva | R |
| Flechas de fuerzas: rótulo completo, sin repetidas en «Rótulo sin sitio», sin cruces | se conserva | R |
| negative-3-1 y contacto-no-aviso5: calcula, figura a la vista a 1440 × 900 | se conserva | N |
| negative-3-1 y contacto: la leyenda dice «Rótulo sin sitio…» | se traduce | N: la leyenda compacta de P1-U2 dice «Fuerzas del caso, valores en Resultados. Rótulo sin sitio…» |
| N ≤ 0: sin flecha de N, «sin contacto» | se conserva | N |
| S2 a 1280 y 1440: la tabla de casos cabe sin desplazamiento | se conserva | T |

## Borrador, bloqueo y desactualizado (MB-E16 puntos 8, 9 y 14)

| Comprobación | Estado | Cómo queda |
|---|---|---|
| Borrador k_v = «-»: Calcular, Guardar y los dos exportar deshabilitados | se traduce | B: Calcular, Guardar, Informe (JSON); el CSV pasa al berlinés (Kramer no exporta CSV) |
| El aviso nombra el campo («Coeficiente vertical k_v») | se traduce | B: `[role=alert]` (banner del borrador) |
| El bloqueo sobrevive a cambiar de pestaña (JSON / Formulario) | se traduce | B: cambio de vista (Informe) y de paso, que pide confirmación |
| Resultado viejo: exportar deshabilitados y «Recalcula para exportar» | se traduce | B: `title` «Hay cambios sin calcular…» y chip «Resultados desactualizados» (MB-E22) |
| Recalcular habilita los exportar | se conserva | B |
| Captura del aviso de borrador | se conserva | B |

## Vistas, pestañas y desplazamiento

| Comprobación | Estado | Cómo queda |
|---|---|---|
| Desplazamiento de documento a 1366 y 1440 px (rueda, End) | ya no aplica | sustituido por W02: sin desplazamiento de página desde 768 px |
| Desplazamiento de documento a 390 px | se traduce | D: apilado; la página es más alta que la ventana, la rueda la mueve, End llega al final |
| Pestañas «Formulario» y «JSON» | ya no aplica | el JSON está en la vista «Informe»; las pestañas son los pasos y las vistas |
| `#wall-kind` (select de tipo) | ya no aplica | el tipo se elige en «Archivo ▸ Nuevo ▸ Muro ▸ <tipo>» |
| `.wall-status`, `section[data-figures]` como señales de cálculo | se traduce | HUD `data-state` (`current` o `error`) y `[data-testid=wall-canvas]` |
| Enlace «Muros» del editor | ya no aplica | MB-E20.1: el editor no tiene el enlace. Se llega a la página con `?herramienta=muros` (`openWall`) y, en el editor, con «Archivo ▸ Nuevo ▸ Muro» (P2-A) |
| Editor con `overflow: hidden` a 1366 × 768 | se conserva | E |

## Integración UX de la fase 0 (MB-F0A)

| Comprobación | Estado | Cómo queda |
|---|---|---|
| Confirmación «Descartar los cambios sin guardar» al elegir ejemplo, abrir archivo; «Seguir editando» conserva | se conserva | U |
| Cambiar de tipo con cambios pide confirmación; «Seguir editando» deja el tipo | se traduce | U: «Archivo ▸ Nuevo ▸ Muro ▸ Muro en voladizo» en lugar del select de tipo |
| Autoguardado `ogs.wall.draft.v1`; recuperar, descartar, cuenta como cambio sin guardar | se conserva | U |
| Subtítulo «Muro en voladizo · ogs-wall» | se traduce | W07: «Diseño de muros · <tipo>» |
| «Calcular» mide 40 px | se conserva | U |
| Ctrl+Intro (con y sin foco), Ctrl+S, Ctrl+O | se conserva | U. El resultado «Documento cambiado» pasa a «Resultados desactualizados» (chip, MB-E22) |
| `title` con el atajo en Calcular, Guardar y Abrir | se conserva | U. Guardar y Abrir están en el menú Archivo |
| Región del barrido sísmico enfocable solo si desborda (U-09) | se conserva | W11 y Resultados |
| Códigos del contrato fuera del texto (U-13) | se conserva | C |

## Accesibilidad

| Comprobación | Estado | Cómo queda |
|---|---|---|
| axe (sin serias ni críticas) en berlinés, voladizo, sismo, tablestaca, JSON; 1440 y 390 | se traduce | W11: axe en cada vista de cada tipo, 2 temas, 1440 y 390; etiquetas wcag2a…wcag22aa |
| axe del aviso de recuperación y de la confirmación | se conserva | U |

## Carga, errores y sin conexión

| Comprobación | Estado | Cómo queda |
|---|---|---|
| Sin errores de página ni de consola en cada bloque | se conserva | K |
| Modo sin conexión: abre la página y calcula FHWA | se traduce | S: el encabezado (subtítulo «Diseño de muros · …») en lugar del h1 |

## Cambio de documento (MB-E20.2)

| Comprobación | Estado | Cómo queda |
|---|---|---|
| Página de muros con su tema y su subtítulo, sin el enlace del editor | se traduce | `openWall` (sustituye a «Enlace Muros del editor», que sale) |
| Formato desconocido: el aviso lo nombra y el documento no cambia | nuevo | M |
| Sin editor de taludes, un `.ogs.json` avisa y no cambia | nuevo | retirado en MB-E22: el muro siempre tiene el talud (documento único) |
| «Talud vacío» con cambios: confirmación, «Seguir editando» se queda; «Descartar» vuelve al talud vacío; «Talud simple…» abre su diálogo | nuevo (MB-E22) | M |
| Abrir un `.ogs.json` desde el muro vuelve al editor | nuevo | M |

## Comprobaciones nuevas (PLAN_A W01–W12 y brief W+)

W01 errores (cuatro tipos, vistas, temas) · W02 sin desplazamiento desde 768 px y dato clave en viewport a 1280 y 1440 ·
W03 `scrollWidth ≤ innerWidth` a 320–1440 · W04 fuentes (A04) · W05 primario (A05) · W06 tema (A06) · W07 cabecera con
tipo (A07) · W08 pasos y resumen ≤ 40 · W09 vistas y nodo `svg` · W10 FS mínimo del HUD igual al de la tabla · W11 axe
por vista · W12 objetivos ≥ 24 px a 1440, ≥ 40 px a 390, nombres y emojis (A12, A14, A15) · W+ un solo «Calcular» (A11),
deshacer y rehacer, selección de caso, «Ir al campo», exportaciones bloqueadas con cambios sin calcular, Archivo ▸ Nuevo
de los cuatro tipos, tema por omisión · V validación local (MB-E23): chip «Faltan N datos» con el N de los pasos, Ctrl+Intro
sin motor, aviso sin rutas, «Ir al primer dato», documento nuevo con id «muro-nuevo» (muro y talud), mismo tipo vacía, error
de esquema traducido.

## Pulido de la fase 2 (MB-P2E)

| Comprobación nueva | Qué mide |
|---|---|
| N · Notación con guion bajo | Ningún texto visible ni nombre accesible con «X_y» entre letras, en los cuatro tipos, sus pasos y vistas, y en los dos temas. |
| N · Subíndice separado (P2-E2) | Ningún texto visible ni nombre accesible con una letra, un espacio y un subíndice con forma Unicode («k v», «γ sat»); los respaldos «D mín», «M máx», «PAE» no cuentan. |
| H · Alto del lienzo | Hueco HUD→figuras del berlinés a 1440 × 900 (≤ 24 px) y muro del voladizo a 1024 × 768 (≥ 45 % de la tarjeta). |
| H2 · Alto útil del berlinés (P2-E2) | A 1440 × 900, 1280 × 800 y 1920 × 1080: bloque de figuras ≥ 75 % del alto útil, hueco inferior ≤ 120 px (la serie normalizada manda), sin desplazamiento y profundidad alineada entre el diagrama y la sección (±1,5 px). |
| N · Documento nuevo con aviso (P2-Y) | El estado «Nuevo ▸ Muro ▸ tipo + Ctrl+Intro» en los 4 tipos y los dos temas: ni el aviso de faltantes ni el formulario de cada paso (con el aviso a la vista) tienen notación con guion bajo; en el aviso, «γ_c» lleva `<sub>`. |
| V · Faltantes por subsección (P2-Y) | En el aviso, dentro de cada grupo (paso y subsección del formulario) los rótulos son únicos; los grupos suman los N datos; el berlinés y el voladizo titulan sus dos estratos con los nombres que el formulario muestra. |
| Aviso de la línea de avisos del HUD | Sin «Ver en Resultados»: la línea de avisos es texto y el único enlace es «Ver tabla de resultados» (prueba vitest `canvasLinks.test.ts`). |

## Correcciones del puente y del informe PDF (MB-E26, MB-P3C)

| Comprobación nueva | Dónde | Qué mide |
|---|---|---|
| Aviso del muro creado desde el talud | `puente.mjs` | Dice «…se invirtió el signo de k<sub>v</sub> (en el muro, positivo hacia arriba)…» con `<sub>` real: sin «k_v» ni «k v» en el DOM. Con MB-E31.9 nombra además lo que no se trasladó: «No se trasladó: la altura total (H = 10,00 m: escriba la altura del vástago y el espesor de la base)» en el voladizo y «No se trasladaron: carga parcial y sismo.» en el berlinés, y no dice «No falta ningún dato» si se perdió algo. |
| Pasos del muro creado, sin rojo por faltantes | `puente.mjs` | Ningún `#wa-tab-*` con `data-status="error"` (el muro nuevo no tiene valores inválidos); «Interfaz y pasivo» con «Faltan 2 datos» usa `empty`. |
| E · Documento nuevo, sin rojo por faltantes | `muros.mjs` (`OGS_SOLO=texto`) | «Nuevo ▸ Muro ▸ tipo» en los cuatro tipos y los dos temas: ningún paso en `error`. |
| Ningún «_» visible | `puente.mjs`, `muros.mjs` grupo E | Texto visible de toda la página en cada paso y vista (muro creado desde el talud, documento nuevo con el aviso de faltantes y ejemplo calculado), sin `<code>`, `<pre>` ni `<textarea>` (rutas de campo y JSON del documento). Se suma a «N · Notación con guion bajo». |
| Misma familia en k_h y k_v | `puente.mjs`, `muros.mjs` grupo E | `font-family` calculado del campo de k_h y del de k_v: igual. |
| Signo menos de los resúmenes | `puente.mjs`, `muros.mjs` grupo E | Con k_v = −0,05, el resumen del paso Sismo lleva U+2212 y no «-»; el campo editable conserva el guion. |
| Rótulos de las figuras del PDF | vitest `figures.separation.test.ts` | Sin intersecciones entre rótulos, flechas, cotas, contornos y guías, y dentro del marco, en Craig, FHWA, Das, Kramer y S2. |

## Estabilidad global desde el muro: cierre de la integración (MB-E31, MB-P3R1, MB-P3R2, MB-P3RI)

| Comprobación nueva | Dónde | Qué mide |
|---|---|---|
| FS de FHWA con la franja solo hasta el fondo | `estabilidad_global.mjs` (`CASOS.fhwa_ejemplo_1`) | Bishop, Spencer y Morgenstern-Price dan 1,5633 / 1,5752 / 1,5834 (±1 %), las cifras de `globalStability.engine.test.ts`; no las 2,027 / 2,047 / 2,054 de la franja continua. La línea de FHWA del bloque trae el FS del motor y su diferencia con 2,5, calculados, y el chip da el mínimo sin «Bloqueado». |
| Búsqueda no circular de FHWA (MB-E31.5, MB-E32.2) | `estabilidad_global.mjs` (flujo A) | «Buscar también superficies no circulares» recalcula; el mínimo de las dos es el de Morgenstern-Price, 1,097 (±1 %), menor que el circular, que conserva a Bishop (Circular 1,563 (Bishop simplificado), ±1 %: el botón quita Bishop del modelo pero no su resultado); no cruza el muro. |
| La frase de los avisos del motor (MB-E31.5, MB-E32.3) | `estabilidad_global.mjs` (flujo A), prueba vitest `globalStability.engine.test.ts` | Se clasifica por la búsqueda ejecutada y va cuando cualquier método de la búsqueda no circular trae `negative_lambda`, `multiple_admissible_roots`, `negative_effective_normal`, `negative_effective_normal_major`, `interslice_shear_exceeds_strength` o `non_circular_global_tension_rejected`, sea nota o aviso: FHWA con 20, 30, 40, 50, 60 y 80 dovelas la lleva siempre (antes, solo con 50). |
| Cifra medida de GEO5 no circular (MB-E32.4) | `estabilidad_global.mjs` (flujo A) | La línea «Superficies no circulares: GEO5, cap. 8 publica 1,58 (poligonal, Spencer); el motor da 1,457 con Spencer (−7,8 %) y 1,342 con Morgenstern-Price (−15,1 %) sobre su modelo: no validado.» |
| El talud creado desde un muro no se convierte en otro muro (MB-E31.9) | `muro_talud_datos.mjs` (FHWA, 1440), prueba vitest `SlopeToWallDialog.test.ts` | Con el talud creado desde FHWA, sin editar, «Diseñar un muro desde este talud…» da una sola fila «Bloquea» con «Este talud se creó desde un muro: abra el muro original en lugar de crear otro.» y «Crear el muro» deshabilitado; la prueba de componente cubre la prop `fromWall` sobre un talud sin región rígida. |
| Selector «k<sub>h</sub> para la revisión» (MB-E31.1) | `muro_talud_datos.mjs` (S2) | Ofrece «Estático (k<sub>h</sub> = 0)», «Solo vertical (k<sub>h</sub> = 0, k<sub>v</sub> = −0,050)» (MB-E32.5: el barrido trae el caso k<sub>h</sub> = 0 con k<sub>v</sub>) y cada valor del barrido con solución (0,05 a 0,60); no ofrece 0,65 ni 0,70 y la fila los nombra; por omisión elige 0,60. El talud creado da Bishop 0,873 con 0,60, 1,702 con 0,15 y 2,205 estático (±1 %), no el 0,774 del barrido. |
| Pilas del berlinés bajo el fondo (MB-E31.7) | `muro_talud_datos.mjs` (FHWA) | La franja rígida va de y = 0,00 a la coronación; la fila «Pilas del berlinés bajo el fondo» dice «las pilas bajo el fondo no se cuentan: conservador»; la fila «Pilas y entablado» dice «llega solo hasta el fondo; bajo él las pilas no se cuentan (el catálogo de perfiles no da el área del alma para su capacidad al corte): es el lado seguro». |
| Agua de la tablestaca (MB-E31.8) | `muro_talud_datos.mjs` (Das) | El agua va al mismo nivel a ambos lados; Bishop da 2,995 (±1 %; 3,186 con el dominio anterior a MB-E32.7), no el 2,162 del agua que bajaba hasta el fondo. |
| Filas que exceden los límites del documento (MB-E31.8) | `muro_talud_datos.mjs` (FHWA con H = 13 m) | El ítem del menú queda deshabilitado con «El muro no es factible: corríjalo antes de revisar su estabilidad global», o el bulbo de 16,50 m sobre el máximo de 12 m es una fila «Bloquea» con «Ir al campo» y «Crear el talud» deshabilitado. |
| Dirección del talud (MB-E31.10) | `muro_talud_datos.mjs` | El diálogo dice «En el talud, el terreno retenido queda a la izquierda (x < 0).». |
| Sin desborde, axe y sin «_» | `muro_talud_datos.mjs` | A 390 y a 1440, sin desborde horizontal, ningún «_» visible, axe sin violaciones serias ni críticas con el diálogo abierto, y sin errores de consola ni de página. |

## Correcciones de la revisión de confirmación RMC (MB-E32, MB-P3S1)

| Comprobación nueva | Dónde | Qué mide |
|---|---|---|
| El cruce sin origen: k_h cambiado después del cruce (MB-E32.1) | `estabilidad_global.mjs` (flujo E), prueba vitest `wallReview.noOrigin.engine.test.ts` | FHWA con una búsqueda que cruza el muro: tras cambiar solo k_h (0,01) y recalcular, el chip dice «Bloqueado: la superficie cruza el muro», el HUD «FS no válido para la estabilidad global» con «FS no válido» por método, el anuncio vivo nombra el bloqueo, la vista Informe y el PDF llevan «Revisión del muro» con «Bloquea», «El talud cambió: la revisión del muro ya no aplica.» y «FS no válido» por método. |
| El cruce sin origen: guardar y reabrir el `.ogs.json` (MB-E32.1) | `estabilidad_global.mjs` (flujo E) | El archivo guardado con el cruce, reabierto y calculado, bloquea igual en chip, HUD, anuncio, tabla, Informe y PDF, con «Este talud no conserva el origen del muro…»; el mismo talud con la búsqueda del puente (sin base en el muro) no lleva bloque ni «FS no válido». |
| El cruce sin origen: borrador recuperado sin origen (MB-E32.1) | `estabilidad_global.mjs` (flujo E) | Un borrador que el autoguardado escribió sin origen (se editó el archivo reabierto), recuperado tras recargar, bloquea igual. |
| Tabla de Resultados con «FS no válido (cruza el muro)» (MB-E32.1, R-2-06) | `estabilidad_global.mjs` (flujos A y E), prueba vitest `resultsTable.test.ts` | Cada método que cruza el muro muestra «FS no válido (cruza el muro)» y el valor crudo solo como «Valor crudo (solo diagnóstico): 7,758»; ninguna celda de FS de un método que cruza trae la cifra suelta. |
| Material rígido editado, ahora con bloqueo (MB-E32.1) | `estabilidad_global.mjs` (flujo A) | Con c′ del material rígido en 0 y la búsqueda no circular, la crítica cruza el muro: con el origen descartado el bloque bloquea y agrega «El talud cambió…» (antes decía solo «El talud cambió…» con FS de 0,43 y 0,55 como válidos). |
| El mínimo circular conserva a Bishop (MB-E32.2) | `estabilidad_global.mjs` (flujos A y G), prueba vitest `globalStability.engine.test.ts` | FHWA: «Circular 1,563 (Bishop simplificado)»; Craig 6.4: «Circular 1,526 (Bishop simplificado)» (±1 %); sin el resultado previo salían 1,575 y 1,528 de Spencer. |
| Línea fija de todo mínimo no circular (MB-E32.3) | `estabilidad_global.mjs` (flujos A y G) | «Búsqueda no circular: el FS es sensible a la discretización; repita con otro número de dovelas antes de usarlo.» con cada mínimo no circular (FHWA con 20 a 80 dovelas, Craig); no sale si el mínimo es el círculo semilla. |
| «Modelo modificado…» en FHWA con otra altura (MB-E32.4) | `estabilidad_global.mjs` (flujo F), prueba vitest `globalStability.engine.test.ts` | FHWA con H = 9,8 m (campo del muro) y con H = 6 m y anclajes a 1,5 y 3,8 m (archivo), con el mismo título: «Modelo modificado: no se compara con el ejemplo publicado.» en Resultados y en el PDF, sin «2,5 publicado»; el FHWA canónico compara. |
| Texto de las pilas del berlinés (MB-E32.12) | `estabilidad_global.mjs` (recorrido, FHWA) | «Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.», sin «el FS es conservador». |

## Correcciones de los puentes (MB-E32, P3-S2)

| Comprobación nueva | Dónde | Qué mide |
|---|---|---|
| Suelo por intersección exacta (MB-E32.6) | `puente.mjs` (1440, oscuro), pruebas vitest `slopeToWall.exact.test.ts` | Desde ACADS 1(a) con c′ = 0: una capa de 0,20 m (0,70 a 0,90 m bajo el fondo) y una veta de 0,35 m (1,05 a 1,40 m) bloquean con `below-strata`, los nombres de los materiales y «Ir al campo» en el berlinés, el voladizo y la tablestaca; la tablestaca en arena con arcilla blanda bajo el fondo bloquea («la tablestaca admite un solo suelo, el mismo a los dos lados») y el berlinés y el voladizo no; dos regiones del mismo material no bloquean y «Crear el muro» queda habilitado; un material distinto a 6 m de la coronación bloquea el retenido. |
| Sismo solo vertical (MB-E32.5) | `muro_talud_datos.mjs`, pruebas vitest `wallToSlope.seismic.test.ts`, `WallToSlopeDialog.test.ts` | S2 con k<sub>h</sub> = [0] y k<sub>v</sub> = ±0,08: el selector ofrece «Estático» y «Solo vertical (k<sub>h</sub> = 0, k<sub>v</sub> = ∓0,080)», con el segundo por omisión; la fila no dice «Sin sismo» ni «Talud estático»; con «Estático» dice que no se aplica k<sub>v</sub>; el talud creado lleva k<sub>h</sub> = 0 y k<sub>v</sub> invertido y da Bishop 2,2447 (k<sub>v</sub> = 0,08) y 2,1721 (−0,08), no el 2,2047 estático. |
| Dominio con empotramiento (MB-E32.7) | `muro_talud_datos.mjs` (`m8_sheet_d1_5`, `das_std`), `wallToSlope.domain.engine.test.ts` | La fila «Extensión del modelo» da x de −3(H + D) a 2(H + D) en la tablestaca (el berlinés conserva el dominio anterior, ver el informe de P3-S2); las dos tablestacas con FS<sub>p</sub> = 1,5 y +30 % no bloquean, la crítica pasa bajo la punta (Bishop 4,424 y 4,383) y el bloque de revisión queda en «under». |
| Tabla 6 de FHWA (MB-E32.8) | `muro_talud_datos.mjs` (`m8_table6`), `wallToSlope.anchors.test.ts` | El berlinés factible con `ultimate_transfer` de la tabla 6 no bloquea: la fila del anclaje cita «tabla 6 de FHWA» y 145,0 / 2,0 kN/m del informe; «Crear el talud» habilitado; Bishop 1,563. |
| Muros no factibles (MB-E32.9) | `muro_talud_datos.mjs` (`m8_cover_min`, `m8_no_profile`, `m8_spacing_3b`, `m8_bond_max`), `wallToSlope.anchors.test.ts` | El ítem «Revisar la estabilidad global…» queda deshabilitado con el motivo del contrato; el módulo puro, además, bloquea con una fila por cada causa de `design.feasible = false`. |
| HUD del voladizo y chip (MB-E32.11) | `muro_talud_datos.mjs` (`chip_A_no_passive_min`, `chip_C_uplift_or_low_rho`), `runModel.test.ts` | El chip dice «FS mín. 1,293 · deslizamiento sin pasivo» y el HUD lleva la misma cifra: «FS al deslizamiento sin pasivo (mínimo)» en las líneas (1440) y «FS mín. 1,293 sin pasivo» en la línea compacta (390). |

## Correcciones de la revisión de confirmación RMD (MB-E33, P3-T1 y P3-T2)

| Comprobación nueva | Dónde | Qué mide |
|---|---|---|
| Resistencia residual y leyes del material (MB-E33.2) | `muro_talud_datos.mjs` (`OGS_SOLO=e33`), `slopeToWall.laws.test.ts`, `SlopeToWallDialog.test.ts`, `wall/start.test.ts` | Talud con `strength_state: "residual"` (φ′ residual 10°, pico 35°): el muro creado trae φ′ 10° y la fila nombra la de pico; anisotropía y junta débil se nombran; el aviso no dice «No falta ningún dato». La tabla «se copia / se nombra / bloquea» recorre todos los campos de material del esquema 0.8. Berlinés, voladizo y tablestaca. |
| Criterio único del muro rígido (MB-E33.1) | `muro_talud_datos.mjs` (`e33`), `rigidMaterial.test.ts`, `rigidMaterial.engine.test.ts`, `slopeToWall.rigid.test.ts`, `validateLocal.reservedId.test.ts` | Id alterado y nombre alterado bloquean por las propiedades (c′ 5000, φ′ 45°); propiedades editadas con id y nombre bloquean; un suelo propio con el id reservado no bloquea y lleva la nota de Diagnósticos. Chip, HUD, tabla, Informe y PDF. |
| Zonas del puente talud → muro (MB-E33.3) | `muro_talud_datos.mjs` (`e33`), `slopeToWall.zones.test.ts`, `slopeToWall.exact.test.ts` | Cara inclinada 2,5H:1V con arcilla bajo la coronación bloquea y la nombra; la tablestaca revisa 2H bajo el fondo (arcilla a −1,02 H y −1,8 H bloquea; a −2,1 H se nombra) y bloquea sin suelo bajo el fondo; capas finas bloquean a coordenadas (1e9; 1e9 + 1). |
| Vigencia de la comparación publicada (MB-E33.4) | `estabilidad_global.mjs` flujo H, `wallReview.vigencia.test.ts` | FHWA canónico compara; cambiar solo el título sigue comparando; φ′ del retenido 33° → 25° dice «Modelo modificado» en el bloque, el Informe y el PDF; al volver a 33° compara. |
| Mínimo circular tras editar (MB-E33.5) | `estabilidad_global.mjs` flujos J y A (20 a 80 dovelas), `globalStability.engine.test.ts` | FHWA H = 9,7 m, botón y 20 dovelas: «de esta corrida» con el método y «Bishop no se calculó»; con las dovelas de origen se conserva Bishop. |
| Textos del puente (MB-E33.6) | `estabilidad_global.mjs` flujo I, `puente.mjs`, `wallToSlope.textos.test.ts` | Sin «conservador» ni «lado seguro» en el diálogo, el bloque y el PDF; «Extensión del modelo» con 3H/2H (FHWA, `bp_deep2`, S2) y 3(H + D)/2(H + D) en la tablestaca (`m8_sheet_d1_5`); «Solo vertical …, en el talud». La zona de la tablestaca dice «hasta 2H bajo el fondo». |
| HUD compacto del voladizo (MB-E33.7) | `estabilidad_global.mjs` flujo K, `runModel.test.ts` | `rmd_nopass_rankine_vs_slide_coulomb` (chip 1,361 Rankine sin pasivo) y `rmd_overt_rankine_vs_slide_coulomb` (chip 0,947 volcamiento): rótulo y figura en Rankine. |

## Revisión de confirmación RME (MB-E33.9, P3-U)

| Comprobación nueva | Dónde | Qué mide |
|---|---|---|
| Material del muro protegido en el editor (MB-E33.9, R-E-01) | `muro_protegido.mjs` (269 comprobaciones), `reducer.protectedMaterial.test.ts`, `MaterialsPanel.protected.test.ts` | Panel Materiales de solo lectura (`readOnly`, `aria-readonly`, texto enlazado); la secuencia del revisor (nombre «Bloque concreto» y φ′ 45° → 42°) ya no cambia el material y el bloqueo sigue en chip, HUD, tabla, Informe, PDF y CSV, en el modelo propio del revisor y en un talud recién creado desde FHWA con origen vivo; reasignar la región a un suelo quita el muro (FS 0,873 sin bloqueo); deshacer/rehacer y guardar/reabrir; un suelo con el id reservado sigue editable. Claro y oscuro, 1440 y 390, axe. |
| Flujo A sin editar el muro | `estabilidad_global.mjs` flujo A | c′ del muro es de solo lectura y escribir no cambia el origen; el origen se descarta con kh y el bloqueo sigue con la crítica cruzando el muro. |
| La protección del muro no se pierde por ninguna acción (MB-E33.10, R-P-01 a R-P-07) | `muro_protegido.mjs` (961 comprobaciones desde MB-E35, ~549 s: el talud del puente con rol y el mismo guardado sin rol), `reducer.invariant`, `reducer.reserved`, `reducer.reassign`, `split.protected`, `rigidMaterial.units`, `projectForm.wall`, `MaterialsPanel.protectedFull` | Las rutas del revisor RMF (convertir a imperial con el muro por propiedades; «Dividir región» sobre el muro por id y nombre; las dos desde FHWA con origen vivo; P1 en los dos órdenes y de vuelta a SI) quedan bloqueadas en chip, HUD, tabla, Informe, PDF y CSV, contrastadas con `ogs analyze`; la roca imperial con c′ = 5000 psf y φ′ = 45° calcula sin bloqueo; «Nuevo material» con 5000 kPa/45° se rechaza; «Solo cambiar la etiqueta» se deshabilita con el muro; la tarjeta del muro muestra residual, anisotropía y leyes en solo lectura; reasignar una mitad del muro lo anuncia. Claro y oscuro, 1440 y 390, axe. |
| Mensajes sin salida de la protección y cobertura de las rutas (MB-E33.11, R-Q-01 a R-Q-03) | `muro_protegido_rutas.mjs` (1069 comprobaciones desde MB-E35 con T2 y B2 heredados sin rol, ~752 s; antes 743, ~440 s, tope 1200 s en `run_regression.sh`; desde MB-E33.11.e cada ruta comprueba las seis salidas y el motor tras deshacer y rehacer, el borrador exige el bloqueo con origen y DXF «Reemplazar» calcula un FS válido; las mutaciones «perder `wallOrigin` al recuperar el borrador» y «deshacer no restituye la región» dan 3 y 10 FAIL), `muro_protegido.mjs`, `protection.test`, `reducer.reassign`, `reducer.reserved`, `projectForm.wall` | Taludes recién creados desde voladizo (Craig), berlinés (FHWA) y tablestaca (Das) convertidos a imperial, con la región del muro dividida y de vuelta a SI: bloqueados con las mismas cifras crudas que `ogs analyze`; DXF «Agregar» y «Reemplazar», mover un vértice del muro, eliminar su región y deshacer, «Nuevo material» con 5000/45 con deshacer y rehacer, recuperar un borrador. Dos muros: el anuncio de reasignar nombra la región que sigue con muro. Diálogo de unidades: sistema conocido, sin convención («kPa») y material del muro sin región, cada uno con su texto; el muro del puente nunca cambia de resistencia por «Solo cambiar la etiqueta» (11.d). Claro y oscuro, 1440 y 390, axe. |
| Rol explícito del muro (MB-E35): el puente guarda `role` en 0.9, un suelo propio de 5000/45 calcula con rol y bloquea sin rol, el editor no quita ni crea el rol, el aviso `rigid_wall_crossed` con n de m del motor, rechazos al abrir | `muro_rol.mjs` (237 comprobaciones, ~360 s; 109 con MB-E35 y 128 con MB-E37), `rigidMaterial.roles`/`.callers`, `reducer.role`, `MaterialsPanel.role`, `wallToSlope.role`, `rigidWall.display`, `crates/ogs-core/tests/mb_e35_role.rs` |
| Arbitraje de la revisión RMI (MB-E37): el círculo por el aire sobre el muro no bloquea en las seis salidas (con rol y sin él) y el que corta el muro sí; quitar el último material con rol nombra el muro y el suelo (singular y plural); «Ir al campo» de la nota del muro enfoca el material con rol; el bloqueo de talud a muro nombra el material; cifras de las pilas | `muro_rol.mjs` (grupos `i`, `q` y `c`, y la comprobación de «Ir al campo» del grupo `a`), `wallReview.inert`, `reducer.lastRole`, `diagnostics.role`, `slopeToWall.wallName`, `wallToSlope.pilesNote` |
