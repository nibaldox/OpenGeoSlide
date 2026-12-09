# Guion e2e de la página de muros (MB-P1E)

`muros.mjs` recorre «Diseño de muros» (`?herramienta=muros`) en el armazón del editor (cabecera, barra «Modelo» con
los pasos del tipo, vistas Lienzo / Resultados / Alternativas / Informe, pie «Calcular» e informe, barra de estado)
en Chrome headless, con el tema claro y con el oscuro. Los cuatro tipos son el berlinés (FHWA), el voladizo (Craig y S2),
el empuje sísmico (Kramer) y la tablestaca (Das). El inventario de lo que se tradujo desde la versión para la página
antigua está en [INVENTARIO.md](INVENTARIO.md).

## Comprobaciones por grupo

Los nombres de grupo son los del inventario. Cada comprobación imprime `OK` o `FAIL` y queda en `resumen.json`.

- **E · Editor.** `html` del editor sigue con `overflow: hidden` a 1366 × 768. Desde MB-E20.1 el editor no tiene enlace
  «Muros»: la página se abre con `?herramienta=muros` (`openWall`) o con «Archivo ▸ Nuevo ▸ Muro» del editor.
- **C · Cifras de los ejemplos.** FHWA: T_H1 = 168,5 y ningún código del contrato (MB-n, MV-n, EM-n, TV-n) como texto
  en Resultados. Craig: FS al deslizamiento 1,380 y al volcamiento 2,584 (tres decimales, caso por omisión). S2: la
  tabla de fuerzas por caso con subíndices (sin guion bajo); la tabla de casos ofrece un botón por caso; elegir otro caso
  cambia la figura y el HUD; «FS estáticos» y la nota de barrido sísmico. Kramer: P_AE de k_h = 0,15 = 72,34 y la nota
  de k_v. Das: ficha 5,40 y M_máx 209,6. Broms (MB-E16 11): con empuje activo, la fila de MB-19 y la de referencia MB-20
  (en `title`); sin él, una sola fila «Empotramiento mínimo (Broms sin empuje activo)».
- **F · Figuras.** Cada figura del lienzo con `role=img` y `aria-label`; ninguna desborda su hueco; todos los elementos
  del SVG (líneas, flechas, rótulos) caen dentro de su figura.
- **R · Rótulos y flechas (medidos en Chrome).** Rótulos móviles a ≥ 4 px de las líneas del dibujo (incluidas las
  guías), salvo su flecha o cota; rótulos fijos (H, B, O, W) frente a las flechas; ninguna guía cruza un texto;
  «relleno» y «terreno del frente» no cruzan líneas; cada tipo de flecha lleva su rótulo completo; ninguna flecha de
  fuerzas cruza a otra. Se miden a 1440, 1024 y 390 px, en los dos temas. Las formas cortas del hueco estrecho (H, B,
  D_p, recub., N, q) cuentan como fijas o como rótulo propio de su cota.
- **N · N ≤ 0 (negative-3-1, contacto-no-aviso5).** Calcula sin página en blanco; la figura o su mensaje está a la vista
  a 1440 × 900; la leyenda dice lo que no cabe; sin flecha de N y con «sin contacto».
- **X · Exportaciones.** «Alternativas (CSV)»: cabecera de 30 columnas y 46 líneas. «Guardar», volver a abrir y guardar:
  el JSON es igual. «Informe (JSON)» descarga `{ document, report }`.
- **B · Borrador, bloqueo y desactualizado (MB-E16 8, 9, 14).** Un borrador inválido (k_v = «-»; en el berlinés, un campo
  de terreno) deshabilita Calcular, Guardar e Informe (JSON), y «Alternativas (CSV)» en el berlinés; el aviso nombra el
  campo; el bloqueo sobrevive al cambio de vista; cambiar de paso con el borrador pide confirmación, y «Seguir en este paso»
  cierra el diálogo (el de reemplazo dice «Seguir editando»); corregido el campo, el resultado viejo lo dice («Hay cambios
  sin calcular») hasta recalcular.
- **U · Integración UX de la fase 0 (MB-F0A).** Confirmación «Descartar los cambios sin guardar» al elegir otro ejemplo,
  otro tipo o abrir un archivo (con «Seguir editando» y con aceptar). Borrador `ogs.wall.draft.v1`, recuperación y
  descarte. Subtítulo «Diseño de muros · <tipo>»; «Calcular» de 40 px; atajos Ctrl+Intro, Ctrl+S, Ctrl+O y sus `title`.
  Región del barrido sísmico enfocable solo si desborda (U-09).
- **M · Cambio de documento desde el muro (MB-E20.2).** Un formato desconocido se nombra en el aviso y el documento no
  cambia. Sin editor de taludes, un `.ogs.json` avisa de que es un talud y no cambia. Con el editor integrado, «Talud vacío»,
  «Talud simple…» y abrir un `.ogs.json` vuelven a la cabecera de taludes (con confirmación si hay cambios sin guardar).
- **A · Axe.** Ya no es un grupo aparte: W11 corre axe en cada vista de cada tipo.
- **D · Apilado a 390 px.** Por debajo de 768 px el armazón se apila: la página es más alta que la ventana, la rueda la
  desplaza y `End` llega al final.
- **T · Tabla de casos de S2.** Cabe sin desplazamiento horizontal a 1280 y 1440 px.
- **S · Sin conexión** (se omite con `OGS_MUROS_SIN_CONEXION=0`). Con el service worker activo, la página abre sin red y
  calcula FHWA.
- **K · Errores.** Cada bloque comprueba que no hubo errores de página ni de consola ni respuestas HTTP ≥ 400.
- **N · Notación con guion bajo (MB-P2E, punto 2).** Ni el texto visible (`innerText` de `wall-app`) ni un nombre
  accesible (CDP) de los cuatro tipos, sus pasos y sus vistas, en los dos temas, tienen «X_y» entre letras, ni el
  borrador inválido de k_v. Las excepciones están en `NOTACION_EXCEPCIONES` con su motivo (rutas de campo del
  `.ogw.json`) y `contenedor: 'textbox'` (el textarea «Documento .ogw.json», vista Informe).
- **H · Alto del lienzo (MB-P2E, punto 4).** Con `getBoundingClientRect`: berlinés a 1440 × 900 (oscuro), hueco entre
  el HUD compacto y las figuras, 24 px o menos; voladizo a 1024 × 768 (claro y oscuro), muro (de `rect.fig-concrete`)
  de 45 % o más del alto de la tarjeta.
- **N2 · Subíndice separado (MB-P2E2, punto 1).** Dentro del grupo N: ningún texto visible ni nombre accesible tiene una
  letra, un espacio y un subíndice con forma Unicode (`SUBINDICE_SEPARADO`: «k v», «γ sat», «FS p»…), en el texto
  visible y en los `aria-label`, `title` y opciones de menú (los que pasan por `plainSub`); no en el árbol de accesibilidad,
  que separa la base del `<sub>` de un texto HTML. Los respaldos legítimos («D mín», «M máx», «PAE») no casan.
- **H2 · Alto útil del berlinés (MB-P2E2, punto 2).** `alturaBerlines`, con `getBoundingClientRect`, FHWA en claro y oscuro
  a 1440 × 900, 1280 × 800 y 1920 × 1080: el bloque de figuras (diagrama, sección, pies y leyenda) ocupa 75 % o más del alto
  útil (de la base del HUD al borde inferior de la tarjeta), el hueco bajo el último elemento es de 120 px o menos (la serie de escalas normalizadas manda sobre el porcentaje, decisión del coordinador del 30-nov), la tarjeta
  no se desplaza y la profundidad está alineada (z = 0 y z = H del muro del diagrama contra el terreno y el fondo de la
  sección, ±1,5 px).
- `OGS_SOLO=altura` o `OGS_SOLO=notacion` corre solo ese grupo (para iterar); sin la variable, todo el guion.

### W01–W12 (PLAN_A.md, documento de muro) y W+ (brief)

- **W01** Sin errores de consola ni HTTP ≥ 400 en los cuatro tipos y todas sus vistas, en los dos temas.
- **W02** Sin desplazamiento de página desde 768 px (768 × 1024, 1024 × 768, 1280 × 800, 1366 × 768, 1440 × 900) en las
  vistas de los cuatro tipos. A 1280 × 800 y 1440 × 900, el dato clave del HUD en el viewport tras «Calcular»: la
  píldora si el HUD es compacto (bajo 1200 px, o siempre en el berlinés), o la primera cifra del cuerpo.
- **W03** `scrollWidth ≤ innerWidth` en 320, 390, 768, 1024, 1280 y 1440, en las vistas de los cuatro tipos (tema oscuro).
- **W04** Fuentes como A04: Outfit en el cuerpo, Outfit y JetBrains Mono cargadas, FS del HUD en mono tabular.
- **W05** Primario como A05: fondo de «Calcular» `rgb(44, 119, 195)` en oscuro y `rgb(47, 109, 168)` en claro, texto blanco.
- **W06** Tema como A06, sin preferencia guardada: oscuro por omisión; el botón cambia a claro sin recargar y persiste.
- **W07** Cabecera como A07 con el tipo: marca, «OpenGeoSlide», chip de una línea (alto ≤ 26) con `title`, y el subtítulo
  del tipo; también tras «Archivo ▸ Nuevo» de cada tipo.
- **W08** Pasos del tipo con su nombre exacto en la barra «Modelo»; cada paso con resumen no vacío y ≤ 40 caracteres en
  `aria-describedby`.
- **W09** Vistas del tipo con su nombre exacto y su panel; el lienzo conserva su nodo `svg` al ir y volver de cada vista.
- **W10** El FS mínimo del HUD (deslizamiento y volcamiento) igual al mínimo de la tabla de casos, con su caso (voladizo
  y S2). El HUD compacto se despliega antes de leer sus cifras.
- **W11** Axe (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa) sin violaciones serias ni críticas en cada vista de cada
  tipo, en los dos temas, a 1440 y 390 px. U-09 en Resultados.
- **W12** Objetivos ≥ 24 px a 1440 y nombres accesibles sin emojis (A14, A15, A12) en pasos, vistas y menús de los cuatro
  tipos; a 390, cabecera y pie ≥ 40 px de alto. Con W+: un solo «Calcular» visible (A11).
- **W+** (complementarias del brief): deshacer y rehacer con Ctrl+Z, Ctrl+Y y Ctrl+Mayús+Z (devuelven el valor; la revisión
  sube y el chip queda «Resultados desactualizados»); elegir un caso en la tabla cambia el HUD y la figura; «Ir al campo»
  desde un error del motor (Das con FS_p = 20) enfoca el campo en su paso; con cambios sin calcular, Informe (JSON) y
  Alternativas (CSV) quedan bloqueados. **HUD compacto** (P1-U2): bajo 1200 px, y siempre en el berlinés, el resumen
  `result-summary` es una línea con un botón (`wall-hud-pill`, `aria-expanded`) y el cuerpo va oculto; el botón lo
  despliega. Se mide a 1024 (voladizo), 1440 (berlinés) y 390 (tablestaca). A 1440, el voladizo no tiene botón.

- **V · validación local (MB-E23).** Para los cuatro tipos, en los dos temas: «Nuevo ▸ Muro ▸ tipo» dice «Faltan N datos»
  con el N de los pasos; Ctrl+Intro no llama al motor (el chip no pasa por «Calculando…» ni por «Error de cálculo»); el
  aviso «Faltan N datos para calcular:» lista N rótulos (solo rótulos visibles, sin rutas JSON: la ruta va en `title`);
  «Ir al primer dato que falta» enfoca el campo (también con la barra plegada y a 390); axe sin violaciones con el aviso
  visible. Un documento nuevo nace con id «muro-nuevo» y el título del tipo, desde el muro (sobre el ejemplo FHWA) y desde el
  talud; «Nuevo ▸ Muro ▸ mismo tipo» vacía el documento (con diálogo si hay cambios sin guardar). La plantilla del voladizo con
  los datos de Craig da «Listo para calcular» y 1,380; con un dato menos, el resultado anterior sigue. Un campo desconocido
  muestra el texto traducido, sin «missing field», «unknown field», «invalid type» ni «expected».
- **P · Informe PDF del muro (MB-E25).** Para los cuatro tipos, en los dos temas, a 1440: el botón «Informe PDF» del pie y de la vista Informe está deshabilitado sin resultado («Pulse «Calcular»…») y con el resultado desactualizado («Hay cambios sin calcular…»), y habilitado con el resultado al día; al pulsar baja `<meta.id>-informe.pdf`, que empieza por `%PDF-`, tiene al menos dos páginas y pesa menos de 1,5 MB; antes de pulsar no se pidió jsPDF ni las fuentes DejaVu, y al pulsar sí (jsPDF y las dos fuentes); la página avisa «Informe PDF generado»; la vista Informe también descarga; al recalcular vuelve a habilitarse. Además, la vista Informe (berlinés) a 1440 y a 390: sin desbordar y con axe sin violaciones serias. `OGS_SOLO=pdf` corre solo este grupo. El contenido del PDF (texto, figuras, escala) se prueba en Node (`apps/web/src/wall/report/*.test.ts`); `carga_diferida.mjs` mide el núcleo de la ruta de muros (tope MB3-E11).

## Fallas conocidas del producto

Son defectos de la herramienta, no del guion. Cada uno deja su `FAIL` hasta que se corrija:

- **Lienzo a 1200–1366 px (HUD en flujo):** la figura del voladizo, del empuje sísmico y de la tablestaca desaparece al ir
  a Resultados y volver. Un redimensionado la recupera. Afecta a las figuras de Craig, S2, Kramer y Das, a «relleno» de
  S2 y al cambio de caso de S2.
- **Nodo `svg` del lienzo:** el lienzo desmonta la figura al salir de la vista y monta otra al volver (W09). El contrato
  pide conservar el nodo.
- **Objetivos menores de 24 px a 1440:** el selector «Ejemplo publicado» del menú Archivo mide 402 × 20; el botón de orden
  de la tabla de Alternativas mide 23,2 px de ancho (W12).
- **Columna «Sin pasivo» de la tabla de casos:** no lleva «mín.» (MB-E16 punto 13 pide una marca en cada columna de FS).
  `Results02.tsx` solo emite «mín. desliz.» y «mín. volc.».
- **HUD compacto a 390 px (tablestaca):** la píldora parte en dos líneas («ficha 5,40 m · momento 209,6 / kN·m/m · 1 aviso»);
  el contrato de P1-U2 pide una línea (W+).
- **negative-3-1 a 390 px:** el rótulo «Dp» queda a 2,5 px de la guía de otro rótulo (regla de 4 px, MB-F0A).

Capturas de estos defectos (corrida final): `$OUT/defectos/` (`lienzo-1280-voladizo-tras-resultados.png`,
`hud-compacto-390-tablestaca-dos-lineas.png`, `tabla-casos-s2-sin-pasivo-sin-marca.png`).

W09 se corre solo en el tema claro (el nodo `svg` no depende del tema; no se ha medido en oscuro).

## Cómo correrlo

Desde la raíz del repo, con `apps/web/node_modules` disponible (enlace o `pnpm install`):

```bash
OGS_PORT_PREVIEW=5217 TMPDIR=<carpeta scratch> OGS_Q=<carpeta con playwright-core y axe-core> bash docs/mb/e2e/run.sh
```

- `run.sh` construye la web con `vite build` (y el WASM con `build-wasm.sh` si falta), la sirve con
  `vite preview --config docs/mb/e2e/vite.preview.config.ts` en el puerto `OGS_PORT_PREVIEW` (5195 por omisión,
  `--strictPort`) y corre `muros.mjs`. Sale con el código de `muros.mjs`: 0 si todo pasa.
- `playwright-core` y `axe-core` no son dependencias del repo: van en `OGS_Q`. `OGS_AXE` apunta a otro `axe.min.js`;
  `OGS_CHROME` cambia el Chrome (por omisión `/usr/bin/google-chrome-stable`).
- Salida en `OUT` (por omisión `$TMPDIR/mb-e2e`): `muros.log`, `resumen.json` (cada comprobación y los tiempos),
  `build.log`, `preview.log` y las capturas.
- `muros.mjs` acepta `OGS_URL` (por omisión `http://127.0.0.1:5195/`).

Variables: `OGS_PORT_PREVIEW`, `OUT`, `OGS_Q`, `OGS_CHROME`, `OGS_REPO`, `OGS_AXE` y `OGS_MUROS_SIN_CONEXION` (`0` omite
la parte sin conexión).

## Notas

- `vite.preview.config.ts` apaga el CORS del servidor de preview. Con él activo, `vite preview` responde con
  `Vary: Origin`, el service worker no casa los módulos precacheados sin red y el modo sin conexión falla. No cambia
  la app: solo el servidor del guion.
- La cabecera del CSV (30 columnas) y «46 líneas» cuentan la cabecera y 45 registros de alternativas.
- Ficha y M_máx se comparan redondeados (5,40 y 209,6): la página muestra 5,403 y 209,58.
- `carga_diferida.mjs` comprueba que la ruta de muros no descarga el editor (se corre aparte, con `OGS_URL` y `OGS_Q`). Desde MB3-E-SEAM mide también el chunk de la 0.3 (marca `ogs-wall-anchored-0.3`, ≤ 110 KB crudos y ≤ 35 KB en gzip, que un berlinés no pide y un `.ogw.json` 0.3 abierto sí), el diálogo del puente 0.3 (todo el JS que pide al abrirlo, con los módulos del puente y sin el worker del motor de taludes: ≤ 48 KB crudos y ≤ 16 KB en gzip, MB3-E11) y que el núcleo de la ruta de muros suma como mucho lo que permite la ola en curso sobre la base de la ola anterior (`MURO_JS_BASE_OLA` y `MURO_OLA_MAX_CRECIMIENTO`; en MB3-P, 1 024 B sobre 506 904 B, MB3-E17).
- `costura03.mjs` (MB3-E-SEAM) recorre la costura de la 0.3 en `WallApp`: el estado de carga accesible del módulo diferido, sus seis pasos, el chip, «Informe PDF» deshabilitado con su `title`, el CSV «Cargas por anclaje (CSV)», el diálogo de «Revisar la estabilidad global…», «Nuevo ▸ Muro ▸ Muro continuo anclado» desde el muro y desde el talud, y que el berlinés y la 0.2 siguen igual. No fija los textos de las pistas T1, T2 y T3 (se corre aparte, con `OGS_URL` y `OGS_Q`).
- Guiones de la 0.3 (MB3-E, pistas T1 a T4). Cada uno se corre aparte contra `vite preview` del build, con `OGS_URL` y `OGS_Q` (y `OUT` para las capturas); todos pasan axe sin violaciones serias y, salvo `casos_muro.mjs` (solo 390), los dos temas y los anchos de 1440 y 390 sin desborde horizontal:
  - `anclado_editor.mjs` (T1): crea un muro continuo anclado con «Nuevo ▸ Muro», completa paso a paso el documento de `wall/anchored/fixtures/tres_filas_napa_basal.ogw.json` (agregar, mover y quitar estratos y filas con un borrador abierto), calcula y compara el documento con el fixture; abre FHWA 0.3, edita una fila y recorre «Ir al campo» de tres incidencias.
  - `anclado_resultados.mjs` (T2): con `OGS_BIN`, calcula `tres_filas_napa_basal`, FHWA 0.3 y los casos de fila no factible, levantamiento y nueve estratos; verifica el Lienzo (perfil, bulbos coloreados por estrato, presiones apiladas, rótulos medidos con `getBBox`), las tablas, el HUD sin FS global, el chip y el CSV contra `ogs wall --csv`.
  - `puente03.mjs` (T3): el diálogo del puente 0.3 (cliente propio, cancelar a mitad sin tocar el análisis del editor, abrir el talud y calcularlo, fila no factible, caso `unreachable`) y la medida del cortante requerido (`OGS_LIMITE_S`, 60 s por omisión) en `OUT/puente03.json`.
  - `casos_muro.mjs` (T4): el filtro Muros lista los seis casos 0.3 publicados y corre sus checks; el grupo «Muro continuo anclado» del selector carga el ejemplo diferido (y el chunk 0.3), con su estado de espera y su error.
  - `muro_anclado.mjs` (MB3-EW, E9 E-10 paso 5): el recorrido final de un usuario, de punta a punta, en claro a 1440 px y un cierre en oscuro a 390 px. Se corre contra `vite preview` de un build, con `OGS_URL`, `OGS_Q` y `OGS_OGS` (el CLI `ogs`, para comparar; por omisión el del `PATH`), y escribe en `OUT` las capturas `NN-descripcion-{claro|oscuro}-{1440|390}.png`, `capturas.json` y, en `OUT/work/`, los archivos que guarda (`.ogw.json` y CSV). Dura unos 45 s, con `OGS_LIMITE_S` (60 s por omisión) como tope del cortante requerido. Pasos:
    1. abre la app (el berlinés, sin pedir el chunk 0.3), «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado» (el chunk se pide recién ahí, con «Cargando el muro continuo anclado…» en un `role="status"`);
    2. escribe FHWA ej. 1 desde cero en los seis pasos (valores de `wall/examples/mb3e_fhwa_ejemplo_1.ogw.json`, con teclado y clics; no carga el archivo): el contador de faltantes baja 14 → 12 → 10 → 10 → 0, «Calcular» queda listo y el documento es el del ejemplo (sin `meta.notes`, que el formulario no tiene);
    3. un error a propósito (fila 2 a 12 m con H = 10 m): la incidencia trae el texto literal de `ogs wall`, «Ir al campo» enfoca el campo, el error del motor (tras «Calcular») también, y al corregir la incidencia se va;
    4. «Calcular», «Archivo ▸ Guardar» y Resultados contra `ogs wall` sobre el archivo guardado: p_e, T_H, T de diseño, L_f, L_b, reacciones, momentos y avisos; el chip no es `ok` y el HUD no dice FS;
    5. el Lienzo (perfil, presiones, HUD desplegado) y el Informe, con captura de cada uno; 6. el CSV «Cargas por anclaje (CSV)» contra `ogs wall --csv` (sin CRLF y a 1 ULP, U-12);
    7. guardar y reabrir con «Archivo ▸ Abrir» en una página nueva: mismo JSON (byte por byte al volver a guardar) y mismos resultados; 8. un ejemplo diferido (USS p. 116, el único del selector con napa y fondo) con su FS de fondo; 9. el puente con FHWA (130,47 kN/m y FS 1,30 en menos de 60 s) y «Abrir el talud», que se calcula en el editor de taludes (≥ 1,29 como `puente03.mjs`); 10. los seis casos de la 0.3 en «Muros», en verde;
    11. axe (serias y críticas) y desborde horizontal en cada pantalla principal; en oscuro a 390 px, el editor, los Resultados, el Lienzo (letra de 10 px o más) y el diálogo. El estado de la herramienta (MB3-E15) se comprueba: el aviso de documento nuevo baja con los datos que faltan hasta «No falta ningún dato», el chip dice «N incidencias» con una incidencia local, y tras corregir un error de cálculo el chip pasa a «Resultados desactualizados» con la nota en el Lienzo y en Resultados.
- `verbo.mjs` (MB-E21) comprueba el verbo «Calcular»: en el talud (guía, cálculo con el ejemplo abierto, Casos) y en el muro, en claro y oscuro, a 1440 y 390. Falla si queda «Comprobar» o «Comprobando» visible, accesible o en un `title`, o si no hay un «Calcular» visible en el talud y en el muro.
