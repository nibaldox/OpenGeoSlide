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
| Selector «k<sub>h</sub> para la revisión» (MB-E31.1) | `muro_talud_datos.mjs` (S2) | Ofrece «Estático (k<sub>h</sub> = 0)» y cada valor del barrido con solución (0,05 a 0,60); no ofrece 0,65 ni 0,70 y la fila los nombra; por omisión elige 0,60. El talud creado da Bishop 0,873 con 0,60, 1,702 con 0,15 y 2,205 estático (±1 %), no el 0,774 del barrido. |
| Pilas del berlinés bajo el fondo (MB-E31.7) | `muro_talud_datos.mjs` (FHWA) | La franja rígida va de y = 0,00 a la coronación; la fila «Pilas del berlinés bajo el fondo» dice «las pilas bajo el fondo no se cuentan: conservador»; la fila «Pilas y entablado» dice «llega solo hasta el fondo; bajo él las pilas no se cuentan (el catálogo de perfiles no da el área del alma para su capacidad al corte): es el lado seguro». |
| Agua de la tablestaca (MB-E31.8) | `muro_talud_datos.mjs` (Das) | El agua va al mismo nivel a ambos lados; Bishop da 3,186 (±1 %), no el 2,162 del agua que bajaba hasta el fondo. |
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
