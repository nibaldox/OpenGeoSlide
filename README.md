<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="OpenGeoSlide: estabilidad de taludes 2D por equilibrio límite. Sección del caso ACADS 1(a) con la superficie de falla circular crítica y sus dovelas, calculadas por el motor: FS 0,985 con Bishop y 0,984 con Spencer; el valor publicado es 0,987.">
</p>

<p align="center">
  <a href="https://nibaldox.github.io/OpenGeoSlide/"><img alt="Abrir la app" src="https://img.shields.io/badge/Abrir_la_app-sin_instalar-12324a"></a>
  <a href="https://github.com/nibaldox/OpenGeoSlide/releases"><img alt="Release" src="https://img.shields.io/github/v/release/nibaldox/OpenGeoSlide?color=12324a&label=release"></a>
  <a href="LICENSE"><img alt="Licencia Apache-2.0" src="https://img.shields.io/badge/licencia-Apache--2.0-12324a"></a>
  <a href="CITATION.cff"><img alt="Citar" src="https://img.shields.io/badge/citar-CITATION.cff-12324a"></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/app-editor-dark.png">
    <img src="./assets/readme/app-editor-light.png" width="100%" alt="Editor web de OpenGeoSlide en la vista Lienzo, con un talud de 15 m (1,5H:1V) de arcilla sobre roca, la línea piezométrica punteada hasta el pie y la superficie crítica en rojo con sus dovelas. A la izquierda, los pasos del modelo con el paso Análisis abierto; sobre el lienzo, el rótulo del documento («Talud simple H = 15 m, 1,5H:1V · sin cambios»), la paleta de herramientas y el recuadro del FS mínimo, que nombra los dos métodos que lo dan: Bishop simplificado y Spencer, en FS 1,377.">
  </picture>
</p>

<p align="center"><sub>La aplicación web calculando un talud de dos estratos con piezométrica: Bishop y Spencer dan FS 1,377. Capturas de la versión publicada, en tema claro y oscuro.</sub></p>

## Qué es

OpenGeoSlide calcula el **factor de seguridad (FS) de un talud en 2D** por equilibrio límite, con **Bishop simplificado**,
**Spencer**, **Morgenstern-Price** y **Janbu**. Usted dibuja o importa la sección (estratos Mohr-Coulomb, no drenados,
Hoek-Brown o SHANSEP, línea piezométrica, sismo pseudoestático y cargas), el programa busca la superficie de falla circular
con el menor FS (y, desde el formato v0.6, puede refinarla a una polilínea no circular; con el formato v0.7, publicado con la
0.6.0, también **genera superficies no circulares propias**, con una búsqueda global) o analiza la polilínea que usted
fija, y entrega el FS, las dovelas, los avisos del cálculo y un informe PDF.

Está pensado para ingeniería geotécnica (minería a rajo abierto, botaderos, obras civiles), para docencia y para
investigación. Es software libre (Apache-2.0).

La versión publicada es la **0.7.0**: el motor (Bishop, Spencer, Morgenstern-Price y Janbu simplificado y corregido,
con material no drenado, superficie polilínea fija, sismo pseudoestático y cargas), el formato v0.8 con la **resistencia de
roca y discontinuidades**, el formato v0.7 con la **búsqueda global no circular**, el formato v0.6 con los materiales
**Hoek-Brown** y **SHANSEP** y la **búsqueda no circular**, el formato v0.5 con **grieta de tracción**, **agua embalsada**
y pilotes de **Ito-Matsui**, el formato v0.4 con **refuerzos** (anclajes, clavos de suelo, geosintéticos, pilotes y
tablestacas, activos y pasivos, con su fuerza en cada cruce con la superficie de falla), la CLI, el editor web (PWA), el
paquete de Python y las pruebas de aceptación.

La 0.5.1 (véase el [registro de cambios](CHANGELOG.md#051---2026-11-27)) **rediseñó el editor web** con la identidad
común de la suite: tema oscuro por defecto (con el claro a un clic), los diez pasos del modelo en una barra lateral con
su resumen y su estado, las vistas Lienzo, Resultados, Casos de verificación e Informe, y un recuadro sobre el lienzo con
el FS mínimo y los métodos. El motor, el formato `.ogs.json` y los resultados no cambiaron: daban la misma salida
que la 0.5.0.

Con un pilote o una tablestaca, OpenGeoSlide calcula la estabilidad **global** con el elemento incluido, no su diseño
estructural ([límite](docs/limitaciones.md#pilotes-y-tablestacas-el-límite-estructural-f48)).

La 0.4.0 (véase el [registro de cambios](CHANGELOG.md#040---2026-11-27)) agregó el
formato v0.5 con la **grieta de tracción** (`analysis.tension_crack`: profundidad fija o automática, seca o con agua), el
**agua embalsada** (cuando la línea piezométrica pasa sobre el terreno, el agua libre carga la superficie de falla con
su peso y su empuje, en todas las versiones del formato) y la **fuerza de un pilote por la presión del suelo de
Ito-Matsui** (`lateral_pressure`, con una capacidad de corte y de momento opcional). **Esto cambia el resultado de los modelos con agua sobre el
terreno** respecto de la v0.3.0 ([excepción documentada](docs/limitaciones.md#excepción-a-la-identidad-con-la-v030-agua-sobre-el-terreno)),
y también el de un archivo **imperial** con agua que no indica `water.unit_weight`, que ahora toma γw ≈ 62,45 pcf en lugar de 9,81
([tercera excepción](docs/limitaciones.md#tercera-excepción-a-la-identidad-con-la-v030-γw-por-defecto-en-imperial-e15l-6-e15m-6)).

El formato **v0.6**, publicado con la **0.5.0** (véase el [registro de cambios](CHANGELOG.md#050---2026-11-27)), agrega tres capacidades: el material **Hoek-Brown**
(roca fracturada, con la envolvente completa en bajo confinamiento), el material **SHANSEP** (resistencia no drenada
normalizada por el esfuerzo vertical efectivo, con OCR constante, POP u OCR por cota) y la **búsqueda no circular**
(`analysis.search.non_circular`, sin Bishop). Un modelo sin campos v0.6 da la misma salida, byte a byte, que la 0.4.0. Los
límites están en [Limitaciones conocidas](#limitaciones-conocidas); el formato, en
[`docs/formato-ogs-json.md`](docs/formato-ogs-json.md#hoek-brown-shansep-y-búsqueda-no-circular-v06). La web calcula y
exporta esos modelos (los borradores de material sin aplicar bloquean calcular y exportar, y marcan los FS anteriores como
desactualizados), el wheel de Python los prueba y los documenta, y `ogs bench --method all` omite Bishop con
`non_circular`. Las revisiones adversariales R15 y R16 corrigieron antes de la release el contacto entre materiales con Hoek-Brown o
SHANSEP, y también bajo agua embalsada o con cargas (un defecto que la 0.4.0 tenía entre dos materiales lineales: es
la única excepción deliberada a la identidad con la 0.4.0, y ningún modelo del corpus cambia), el arranque del lazo de
Hoek-Brown y la búsqueda no circular, que no refinaba 14 de 16 taludes homogéneos
([registro de cambios](CHANGELOG.md#050---2026-11-27)).

El formato **v0.7**, publicado con la **0.6.0** (véase el [registro de cambios](CHANGELOG.md#060---2026-11-28)), agrega la
**búsqueda global no circular** (`analysis.search.non_circular.global`): un bloque automático sobre capas débiles, con recocido simulado como
respaldo, que genera superficies propias, las refina y las pule, con una **guarda de tracción** que descarta los FS bajos que
no existen. El resultado nunca empeora al del refinamiento de la v0.6, y un modelo sin `global` da la misma salida, byte a
byte, que la 0.5.1. Con ella, V053 (1,01 publicado) baja de 1,0847 a **1,0103**. No es una búsqueda exhaustiva y no se ofrece
con Bishop ([límites](docs/limitaciones.md#búsqueda-global-no-circular-formato-v07-qué-hace-y-qué-no); formato en
[`docs/formato-ogs-json.md`](docs/formato-ogs-json.md#v07-búsqueda-global-no-circular)). La 0.6.0 también corrige la web: los
borradores del editor, las pantallas bajas, el recuadro del FS a unos 800 × 600, un selector de ejemplos con destacados y
filtro, una guía de primera visita que parte del modelo abierto, y un recuadro que nombra el método que rige el FS mínimo.
Una revisión adversarial con dos lentes (el motor y la web) dio «apto con correcciones» en las dos, y sus hallazgos altos están
corregidos ([cierre del bloque](docs/cm/CIERRE_CM.md)).

El formato **v0.8**, publicado con la **0.7.0** (véase el [registro de cambios](CHANGELOG.md#070---2026-11-29)), agrega la resistencia de **roca y discontinuidades**: los materiales **Barton-Bandis** y **curva τ–σ′n** (una tabla de pares σ′n–τ), una **moduladora de anisotropía** que multiplica c y φ según la inclinación de la base, hasta **cuatro familias de juntas** por material Mohr-Coulomb o Hoek-Brown (cada una con su buzamiento, su sentido y su ventana de transición) y la **resistencia residual**, que se elige con `analysis.strength_state`. Un modelo sin campos v0.8 da la misma salida, byte a byte, que la 0.6.0. Los límites están en [Limitaciones conocidas](#limitaciones-conocidas) y en [`docs/limitaciones.md`](docs/limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no); el formato, en [`docs/formato-ogs-json.md`](docs/formato-ogs-json.md#v08-resistencia-de-roca-y-discontinuidades).

El formato **v0.9**, todavía sin publicar, agrega el **análisis probabilístico**: variables aleatorias sobre parámetros del modelo, la confiabilidad por Monte Carlo, hipercubo latino o Taylor, y la sensibilidad determinista. Un documento sin el bloque da la salida de la 0.7.0. Detalle en [`docs/formato-ogs-json.md`](docs/formato-ogs-json.md#v09-análisis-probabilístico-y-sensibilidad) y [`docs/limitaciones.md`](docs/limitaciones.md#análisis-probabilístico-formato-v09-qué-hace-y-qué-no).

## Por qué es distinto

- **Está verificado y se puede reproducir.** El motor cumple 376 de 376 checks contra valores publicados (182 casos) y
  coincide con el programa independiente cSlope en 28 de 28 búsquedas, 28 de 28 superficies fijas y 71 de 71 checks de la
  Fase 3a (más 12 de 12 de los refuerzos v0.4 y 58 de 60 del bloque v0.5 de grieta, agua embalsada y pilotes de
  Ito-Matsui, con 2 explicados y ninguna falla abierta). Es la batería real
  de [`verification/`](verification/), no una muestra. Véase [Verificación](#verificación).
- **Busca más allá de los círculos** (v0.7). La búsqueda global no circular genera superficies de bloque sobre
  capas débiles y las pule, sin empeorar el resultado ni aceptar un FS de la rama con tracción
  ([detalle](docs/verificacion.md#búsqueda-global-no-circular-v07)).
- **Un solo motor.** `ogs-core`, escrito en Rust, se compila a WebAssembly para la web, a un wheel de Python y a la CLI
  `ogs`. Las tres leen el mismo formato `.ogs.json`.
- **Funciona sin conexión.** El cálculo corre en el navegador (WASM), no en un servidor; la web se instala como PWA y,
  una vez cargada, no necesita red.
- **Dice lo que no sabe.** Cada resultado trae avisos (`ru` frente a piezométrica, piezométrica
  extrapolada, γsat menor que γ, Spencer sin raíz) y el informe PDF repite las convenciones de signo.

<p align="center">
  <img src="./assets/readme/engine.svg" width="100%" alt="Diagrama: el motor ogs-core, en Rust, alimenta la aplicación web (WASM y PWA), el paquete Python opengeoslide y la CLI ogs; las tres usan el mismo formato de modelo .ogs.json.">
</p>

## Cómo usarlo

### En el navegador (sin instalar)

1. Abra <https://nibaldox.github.io/OpenGeoSlide/>. Se carga el ejemplo ACADS 1(a), un talud homogéneo seco.
2. Pulse **Calcular**: obtiene Bishop 0,985 y Spencer 0,984, los mismos valores de la cabecera de este README.
3. Cambie la geometría o los materiales en el lienzo y los paneles, o cree un modelo desde cero con
   «Archivo ▸ Talud simple…» y las herramientas «Dibujar región» y «Dividir región».

Desde el navegador puede instalarla como PWA («Instalar aplicación» en Chrome o Edge). El modelo se guarda como
`.ogs.json`; los resultados, como CSV o informe PDF. La web funciona con teclado y en el móvil, y tiene tema claro y
oscuro y unidades SI o imperiales. Para compilarla en local, véase [`docs/desarrollo.md`](docs/desarrollo.md).

### Python

OpenGeoSlide aún **no está en PyPI ni en crates.io**: se instala desde los assets del
[Release v0.7.0](https://github.com/nibaldox/OpenGeoSlide/releases/tag/v0.7.0). El wheel es `abi3` y sirve para
CPython 3.11 o superior; este es el de Linux x86-64:

```sh
WHL=opengeoslide-0.7.0-cp311-abi3-manylinux2014_x86_64.manylinux_2_17_x86_64.whl
pip install "https://github.com/nibaldox/OpenGeoSlide/releases/download/v0.7.0/$WHL"
```

Para macOS (`macosx_11_0_arm64` o `macosx_10_12_x86_64`) y Windows (`win_amd64`), cambie `WHL` por el nombre del `.whl` de
su plataforma, que figura en la página del release. También sirve descargarlo y ejecutar `pip install ./opengeoslide-….whl`.

```python
# desde la raíz del repositorio, donde está examples/
import json, opengeoslide
print(opengeoslide.version())                    # 0.7.0, la versión de ogs-core
report = opengeoslide.analyze(json.load(open("examples/acads1a.ogs.json")))
for r in report["results"]:
    print(r["method"], round(r["fos"], 4), r["status"])
# bishop 0.9851 converged
# spencer 0.9841 converged
```

El paquete (formato v0.6) lee Hoek-Brown, SHANSEP y la búsqueda no circular, además de `analysis.tension_crack` y los
pilotes de Ito-Matsui del formato v0.5, y suma el agua embalsada cuando la piezométrica pasa sobre el terreno, lo que
**cambia el FS** de esos modelos respecto de la v0.3.0. Sus pruebas: 370 pasan y 2 omitidas. Más detalle y ejemplos en [`crates/ogs-py/README.md`](crates/ogs-py/README.md).

### CLI (`ogs`)

Requiere [Rust](https://rustup.rs) (el repositorio fija la versión en `rust-toolchain.toml`):

```sh
git clone https://github.com/nibaldox/OpenGeoSlide.git
cd OpenGeoSlide
cargo install --path crates/ogs-cli --locked     # instala `ogs` en ~/.cargo/bin
ogs --version
ogs analyze examples/acads1a.ogs.json            # informe JSON: FS, círculo crítico y dovelas
```

Sin instalar: `cargo build --release -p ogs-cli` deja el binario en `target/release/ogs`. El formato del modelo (v0.1 a v0.7), con
sismo, cargas, refuerzos, grieta de tracción, Hoek-Brown, SHANSEP, búsqueda no circular y búsqueda global, está en [`docs/formato-ogs-json.md`](docs/formato-ogs-json.md).

## Diseño de muros

Un formato aparte, `.ogw.json`, calcula cinco tipos de muro: el **muro berlinés anclado** (`soldier_pile_lagging`, v0.1,
también admitido por la v0.2), el **muro en voladizo** con vástago, losa, puntera, talón y llave (`cantilever_retaining`),
el **empuje sísmico** de un relleno con Mononobe-Okabe y Seed y Whitman (`earth_thrust`) y la **tablestaca en voladizo**
en arena (`cantilever_sheet_pile`), estos tres en la v0.2, y el **muro continuo anclado** (`anchored_wall`, v0.3: pilotes
secantes, muro pantalla o tablestaca, con N filas de anclajes, N estratos, napa, sobrecarga y revisión del fondo). Da
presiones, cargas, anclajes, pilas o tablestaca, factores de seguridad y empotramiento, y el barrido de separaciones e
inclinaciones del muro berlinés; el muro continuo anclado da la viga continua y su sección, y su estabilidad global se
revisa en la web con un puente al talud. Lo leen la CLI `ogs wall`, el paquete de Python (`opengeoslide.wall_design`) y
el módulo WebAssembly `ogs-wall-wasm`. En la aplicación web, el botón «Muros» de la cabecera abre la herramienta
(`?herramienta=muros`): formulario, figuras a escala, tablas y CSV, todo calculado en el navegador.

```text
ogs wall examples/fhwa-ejemplo-1.ogw.json          # informe JSON
ogs wall examples/fhwa-ejemplo-1.ogw.json --csv    # tabla de alternativas, o la del tipo
```

Todo informe trae el aviso `structural_checks_not_covered`: **no revisa** la capacidad de soporte, la excentricidad, el
diseño estructural, la estabilidad global ni la deflexión. Las guías son [`docs/muro-anclado.md`](docs/muro-anclado.md)
(la [Parte II](docs/muro-anclado.md#parte-ii--muro-continuo-anclado-v03) es la del muro continuo anclado) y
[`docs/empujes-y-muros.md`](docs/empujes-y-muros.md); los límites, en
[`docs/limitaciones.md`](docs/limitaciones.md#diseño-de-muros-ogwjson-v01-y-v02-qué-hace-y-qué-no) y, para el muro
continuo anclado, en su [subsección](docs/limitaciones.md#muro-continuo-anclado-ogwjson-v03).

## Verificación

| Se compara con | Resultado | Informe |
|---|---|---|
| Valores publicados (182 casos) | **376/376** | [REPORT](verification/REPORT.md) |
| cSlope 0.1.0, búsqueda (14 modelos) | **28/28** | [diferencial](verification/differential/REPORT.md) |
| cSlope 0.1.0, superficie fija | **28/28** | [diferencial](verification/differential/REPORT.md) |
| cSlope 0.1.0, M-P, Janbu, no drenado y polilínea (D01-D23) | **71/71** | [diferencial](verification/differential/REPORT.md) |
| cSlope 0.1.0, refuerzos v0.4 (D24-D27) | **12/12** | [diferencial](verification/differential/REPORT.md) |
| cSlope 0.1.0, grieta, agua embalsada y pilotes de Ito-Matsui v0.5 (D28-D42) | **58/60** (2 explicados, 0 fallas) | [diferencial](verification/differential/REPORT.md) |
| cSlope 0.1.0, Hoek-Brown, SHANSEP y búsqueda no circular v0.6 (F3B) | **41/42** (1 explicado, 0 fallas) | [diferencial](verification/differential/REPORT.md) |
| cSlope 0.1.0 como segundo oráculo de los 376 checks | **358/376** | [REPORT](verification/REPORT.md) |
| Valores publicados, búsqueda no circular del bloque CM (9 checks: V036c, V036d, V039 ×2, V041a, V041b, V051, V098 y V053 con búsqueda global) | **9/9** (ninguno retenido) | [REPORT](verification/REPORT.md) |
| Búsqueda global no circular v0.7 (compuertas A1 a A10 y A2b) | **todas pasan**: V053 1,0103 (banda ≤ 1,0453), 48/48 semillas en la banda | [global](verification/global/REPORT.md) |
| cSlope 0.1.0, batería M1 del formato v0.8 (18 modelos, 66 checks) | **63/66** (3 retenidos: M1-BB-02 con Spencer; M1-CUR-02 con Bishop, por la ley de tracción) | [M1](verification/differential/cases_m1/) |
| xslope 1.1.0, columna informativa (no es un juez) | **80/80** concordancias en superficie fija | [xslope](verification/xslope/REPORT.md) |
| Muros `.ogw.json` (seis casos publicados o de fuente secundaria, y el contraste LEM en S2) | **dentro de su tolerancia**; LEM frente a EM-4 en S2 a 0,000002 % o menos | [detalle](docs/verificacion.md#muros-de-contención-ogwjson-v01-y-v02) |
| Muro continuo anclado `.ogw.json` v0.3 (seis casos publicados: FHWA ej. 1, Das 9.5, NYSDOT, Das 10.3, USS p. 116 y Caltrans 10-2; 24 comprobaciones) | **24/24 dentro de su tolerancia**; la mayor diferencia es +1,34 % (`p_s` de FHWA, tolerancia 3 %) | [detalle](docs/verificacion.md#muro-continuo-anclado-ogwjson-v03) |
| Web y `ogs` (418 modelos) | **418/418** | [detalle](docs/verificacion.md) |

- **Valores publicados:** 376 checks de 182 casos de la bibliografía (49 en el esquema v0.1, 5 con sismo o cargas en
  v0.2, 53 en v0.3, 23 con refuerzos en v0.4, 21 en v0.5, con 17 de grieta de tracción y 4 de pilotes de Ito-Matsui,
  23 en v0.6, con HAM1 de Hoek-Brown y 22 de búsqueda no circular, y 1 en v0.7, V053 con búsqueda global, y 7 en v0.8, con V100, V100-nc, RocPlane y Compound-D),
  cada uno dentro de su tolerancia: 138 de Bishop, 143 de Spencer, 49 de Morgenstern-Price, 17 de Janbu simplificado y
  29 de Janbu corregido. Otros 19 checks quedan retenidos con su diagnóstico, uno de ellos de M1 (COMPOUND-I) ([`verification/pending/`](verification/pending/INDEX.md)).
- **Casos nuevos de v0.8:** V100 y V100-nc (curva τ–σ′n, +0,47 % y −0,07 % del publicado), ROCPLANE-R0 y ROCPLANE-R1 con sus dos controles (diferencias de 1,6·10⁻⁸ o menos), y COMPOUND-D (+2,5 %). COMPOUND-I queda retenido (−5,8 %, con criterio de un lado).
- **Batería M1 (formato v0.8):** 63 de 66 checks contra cSlope 0.1.0, en 18 modelos, con Bishop y Spencer, y 3 retenidos. M1-BB-02 con Spencer es un talud de Barton-Bandis con una superficie junto al pie ([detalle](docs/limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no)). M1-CUR-02 con Bishop, en la búsqueda y en el círculo fijo, no tiene referencia exacta: una dovela en tracción (σ′n = −0,547769) donde cSlope aplica 2,80591 y el contrato da 3 (E18q §2 quater). Su FS sigue vigilado: en la búsqueda, ogs 1,109958 frente a cSlope 1,117258 (−0,65 %); en el círculo fijo, 1,117437 frente a 1,117258 (+0,016 %).
- **cSlope, búsqueda:** Bishop y Spencer en 14 modelos sintéticos, con el mismo método, dovelas y rangos; el FS de ogs no
  supera en más de 1 % al de cSlope.
- **cSlope, superficie fija:** el mismo círculo en los dos programas; el FS difiere en 0,5 % o menos.
- **cSlope, Fase 3a:** Morgenstern-Price y Janbu corregido sobre el círculo fijo de esos 14 modelos, más tres modelos
  nuevos (terraplén sobre arcilla blanda con Su lineal, relaves con Su constante y un bloque sobre una capa débil con
  polilínea fija), con el mismo criterio de 0,5 %.
- **cSlope, v0.5:** los 12 modelos de grieta y agua embalsada (D28 a D39) y los 3 de pilotes de Ito-Matsui (D40 a D42),
  en búsqueda y en superficie fija, con Bishop y Spencer: 58 de 60 checks, con 2 explicados (D39 fija, E15f) y ninguna
  falla abierta.
- **cSlope, v0.6:** 12 modelos de rajo con Hoek-Brown, V047a con SHANSEP y dos casos de búsqueda no circular, en búsqueda y en
  superficie fija: 41 de 42 checks, con 1 explicado (el lazo de Hoek-Brown sin raíz de λ en cSlope, E16t) y ninguna falla;
  F3B-HB-06 con Bishop, que hasta R15 era «explicado» por `m_α`, da 0,5244 frente a 0,5279 de cSlope y pasa a OK. En círculo fijo, el producto da hasta −2,9 % frente a cSlope en Hoek-Brown, siempre del
  lado seguro ([detalle](docs/verificacion.md#hoek-brown-shansep-y-búsqueda-no-circular-v06)).
- **Búsqueda global no circular (v0.7):** las compuertas del contrato A1 a A10 y A2b pasan, medidas en 55
  modelos con la semilla 0 y 500 candidatos, después de las correcciones de la revisión adversarial. V053 da 1,0103 con la
  búsqueda global (1,0847 sin ella; publicado 1,01 ± 3,5 %), y cSlope evalúa esa polilínea en 1,0101. Con las 48 semillas,
  V053 queda en la banda (de 1,0029 a 1,0239). Ninguno de los 57 resultados de la batería queda sobre su FS sin búsqueda
  global. Sin `global`, la salida es la de la 0.5.1 byte a byte (0 diferencias en 202 modelos). El costo llega a 3,81 veces
  el circular en nativo, y en Chrome real es de 2,83 veces en V053 y de 1,94 en S2, con el FS igual al nativo a 1,8e-14 o menos
  ([detalle](docs/verificacion.md#búsqueda-global-no-circular-v07)).
- **xslope 1.1.0, columna informativa:** el harness corre bishop y spencer, con superficie fija o búsqueda circular, también
  en [xslope](https://github.com/njones61/xslope), un motor independiente. En superficie fija, los 80 checks convertidos
  concuerdan con ogs dentro de 0,5 % (mediana 0,029 %, máximo 0,116 %). En búsqueda, cada motor halla su superficie y la fila
  es solo un diagnóstico. **No es un juez:** los criterios de aceptación siguen siendo el publicado y ogs
  ([detalle](docs/verificacion.md#xslope-110-como-columna-informativa)).
- **Web y `ogs`:** abrir y guardar un modelo en la web y luego `ogs analyze` da la misma salida, bit a bit.
- **Agua embalsada:** de los 16 casos publicados con la piezométrica sobre el terreno, 10 reciben su peso y su empuje en la
  superficie de sus checks, 1 apenas (V024) y 5 no (V038, V038b, V042, V058 y V061); la tabla medida está en
  [`docs/verificacion.md`](docs/verificacion.md#qué-casos-ejercitan-de-verdad-el-agua-embalsada-e15l-10-r12a-11).

Reproducción y detalle (paridad del editor, rendimiento nativo y WASM) en [`docs/verificacion.md`](docs/verificacion.md).
Esta batería no cubre todo: véanse las limitaciones.

## Limitaciones conocidas

- **La búsqueda es circular, con dos etapas no circulares opcionales** (formatos v0.6 y v0.7). La **búsqueda
  global** de la v0.7 genera superficies propias, pero **no es exhaustiva** (el resultado cambia con la semilla) y **no se ofrece con Bishop**. Su bloque necesita
  contactos entre regiones, y si no los hay recurre al recocido. **La guarda de tracción puede dejar sin tomar un FS menor** (y
  lo avisa con `non_circular_global_tension_rejected`). Tres de los 24 taludes homogéneos del barrido quedan sin etapa global,
  y el costo llega a unas 4 veces el circular
  ([detalle](docs/limitaciones.md#búsqueda-global-no-circular-formato-v07-qué-hace-y-qué-no)).
- **El refinamiento de la v0.6** (formato v0.6) es un mínimo local desde 3 círculos,
  con hasta 33 vértices, que cuesta de 2,3 a 3,1 veces la búsqueda circular y que, en materiales con una capa débil, puede
  llevar a una rama con tracción donde el FS de Spencer o Morgenstern-Price queda bajo el publicado (V002: 0,3864 frente a
  0,414; revise las notas `negative_lambda` y `negative_effective_normal_major` y compare con Bishop circular). **Bishop
  simplificado solo admite círculos**: con una polilínea o con la búsqueda no circular quedan Spencer, Morgenstern-Price y
  Janbu ([detalle](docs/limitaciones.md#búsqueda-no-circular-v06)).
- **Seis modelos de resistencia:** Mohr-Coulomb, no drenado (Su constante o lineal con la cota), Hoek-Brown y SHANSEP (v0.6), y Barton-Bandis y curva τ–σ′n (v0.8).
  **Hoek-Brown** usa la envolvente completa en bajo confinamiento, no la tangente de σ3 = 0 de cSlope: en círculo fijo da hasta
  −2,9 % frente a cSlope, siempre del lado seguro; una búsqueda Bishop tarda unas 12 a 14 veces lo que con Mohr-Coulomb (1,78 s en F3B-HB-01); D no
  tiene valor por defecto, y σci va en kPa, nunca en MPa
  ([detalle](docs/limitaciones.md#hoek-brown-envolvente-completa-costo-y-no-convergencia-v06)). **SHANSEP** es φ = 0 y no
  tiene `aboveWater` (V105a queda retenido); el sismo no entra en σ′v, y con OCR 1 en un perfil normalmente consolidado el
  mínimo es un círculo muy ancho y poco profundo ([detalle](docs/limitaciones.md#shansep-v06)). Ni Hoek-Brown ni SHANSEP se
  combinan con la grieta de profundidad automática ni con los pilotes de Ito-Matsui. Sin análisis de deformaciones, en 3D ni
  de flujo; el agua entra como piezométrica o como `ru`.
- **Resistencia de roca y juntas (formato v0.8).** Con juntas de escalón (a = b), el FS cambia con el número de dovelas, varios por ciento y sin acercarse de forma monótona (en el ejemplo del rajo con a = b = 8°: 1,391 con 50 dovelas, 1,333 con 75 y 1,358 desde 400); el motor lo avisa con `joint_step`. Use una ventana con a < b, o compare varias particiones. Con dos familias de la misma orientación gobierna la primera (`joint_tie`), y con una curva τ–σ′n que baja el resultado del lazo puede no ser único ([detalle](docs/limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no)).
- **Análisis probabilístico (formato v0.9, sin publicar).** La PoF primaria es por conteo sobre una superficie fija (`fixed_surface`, por omisión): no busca la superficie crítica de cada muestra. `search_per_sample` no tiene tope en el motor, y la web lo tendrá en 200 (esta rama aún no lo aplica). Con correlación y truncamiento a la vez, β lognormal difiere de cSlope en hasta +0,316 en V062. La identidad nativo/WASM no está medida ([detalle](docs/limitaciones.md#análisis-probabilístico-formato-v09-qué-hace-y-qué-no)).
- **Diseño de muros (`.ogw.json`).** No revisa la capacidad de soporte, la excentricidad, el diseño estructural, la
  estabilidad global ni la deflexión. Admite solo los casos de sus guías (por ejemplo, el muro berlinés con dos filas de
  anclajes en arena sin agua; la tablestaca en arena homogénea con Rankine). No hay ejemplo publicado para el pasivo de
  Coulomb con cohesión, y el contraste LEM cubre un solo caso sintético
  ([detalle](docs/limitaciones.md#diseño-de-muros-ogwjson-v01-y-v02-qué-hace-y-qué-no)). El muro continuo anclado (v0.3) no
  verifica el empotramiento ni la estabilidad global (esta se revisa en la web con un puente al talud); su fondo cubre solo
  el levantamiento ([detalle](docs/limitaciones.md#muro-continuo-anclado-ogwjson-v03)).
- **Spencer junto al pie.** Con Barton-Bandis o Hoek-Brown, si una superficie sale muy cerca del pie con σ′n casi nulo, Spencer puede no converger (aviso `no_lambda_root`). Use Bishop o Morgenstern-Price, o la búsqueda ([detalle](docs/limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no)).
- **Residual parcial (formato v0.8).** Con `strength_state: "residual"` cambian solo los materiales y las juntas Mohr-Coulomb, y Barton-Bandis; los demás materiales conservan su pico.
- **Tramos extremos diminutos de una polilínea fija.** Si su ajuste al terreno deja un tramo extremo más angosto que 1·10⁻⁹ del ancho del modelo, la primera dovela es una cuerda que salta ese vértice. Ya pasaba en la 0.6.0, y se corrige en la versión siguiente. En caras casi verticales, use Δx ≥ 1 mm ([detalle](docs/limitaciones.md#ajuste-de-la-polilínea-al-terreno-primer-cruce)).
- **Lo que se pospone del formato v0.8:** la *Power Curve*, las escalas JRCn y JCSn, el *spline* de la curva, SMALM, la regla «peor caso» entre varias juntas, y las juntas o la moduladora sobre las leyes que no las admiten ([detalle](docs/limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no)).
- **Refuerzos (formato v0.4): solo estabilidad global.** Con un pilote o una tablestaca, el FS incluye
  su fuerza, que es un dato que usted fija (salvo el pilote de Ito-Matsui de la v0.5, descrito más abajo); **no se
  calcula el empuje sobre el elemento, el empotramiento, el momento
  flector, la deflexión ni las comprobaciones internas o externas de un muro**. **En el talud no se diseñan muros de tierra mecánicamente estabilizada (TEM) ni otras estructuras de contención:** para muros, véase [Diseño de muros](#diseño-de-muros). Se posponen el pretensado como
  campo aparte, la cizalla y la compresión de los clavos, el arrancamiento que depende del material, los clavos
  lanzados, los anclajes helicoidales y la presión de fluido equivalente.
- **Con refuerzos, la búsqueda circular puede esquivar el elemento**, su FS es discontinuo y la búsqueda por defecto
  puede perder el mínimo real (hasta +7,15 % en un caso medido en la revisión R11): compruebe con una malla fina y con
  superficies fijas. Un tirante libre sin placa de cabeza no aplica fuerza (estado `no_capacity`). Un refuerzo activo
  comprimido se aplica con su fuerza completa y **no siempre es conservador**: con φ > 0 su componente normal confina la
  base y puede subir el FS, y el motor lo avisa con una nota; el oráculo instalado de cSlope lo descarta. Un `spacing`
  omitido vale 1 m en SI y 1 ft en imperial. El VP 58 de Slide2 sigue pendiente.
- **Grieta de tracción y agua embalsada (formato v0.5).** La grieta es solo vertical, una por
  superficie, sin zona ni ángulo y sin tope de profundidad por la altura del talud; una superficie que no la alcanza se
  descarta, y una grieta seca puede subir el FS. El agua embalsada no tiene desembalse rápido, el sismo pseudoestático no
  actúa sobre ella ni sobre el agua de la grieta, y su regla con `ru` (`u = ru·(W + V)/b`, la de Slide2) no se puede
  verificar contra el oráculo. El círculo de cSlope de V096a y V086b pasa 8e-7 y 1e-6 bajo el fondo del modelo y el
  motor lo rechaza; sus checks pasan igual, porque la búsqueda de ogs encuentra su propio círculo válido, y lo que queda
  retenido es la fila diferencial D39 fija, marcada «explicado» (E15j-7). **Un modelo con agua sobre el terreno cambia de resultado respecto de la v0.3.0**, a
  propósito: por ejemplo, V047a con 2 m de agua al pie da, en Bishop, 0,848 → 0,939 con superficie fija y 0,132 → 0,924 en búsqueda
  ([detalle](docs/limitaciones.md#grieta-de-tracción-y-agua-embalsada-formato-v05-qué-hace-y-qué-no)).
- **Pilotes de Ito-Matsui (formato v0.5).** La fórmula es para pilotes **rígidos y verticales**, en
  deformación plana, y solo vale con S/D de 2 a 8 (el motor avisa fuera de ese rango; Ukritchon y Keawsawasvong, 2017:
  sobrestima con S/D pequeño y subestima con S/D grande). El piso de φ = 0 no viene del artículo, sino de cSlope y
  XSLOPE, y las cargas de superficie no entran en la sobrecarga del pilote. La `capacity` es un tope, no una
  comprobación del perfil ([detalle](docs/limitaciones.md#pilotes-de-ito-matsui-e15i-qué-hace-y-qué-no)).
- **Una polilínea totalmente sumergida se rechaza** (`no_driving`) en Spencer, Morgenstern-Price y los dos Janbu, del lado
  seguro: cSlope tampoco la resuelve, y el mismo talud con `γ′ = γ − γw` sí converge. El informe puede traer un hueco
  de hasta 1e-6 veces el ancho del modelo entre dos dovelas vecinas. Si falta `water.unit_weight`, el motor usa 9,81 kN/m³ en SI
  y su equivalente (alrededor de 62,45 pcf) en imperial, también en el agua de la grieta
  ([detalle](docs/limitaciones.md#limitaciones-numéricas-conocidas-del-motor)). Medido: una grieta de 2 m con agua y sin
  `water`, en imperial, da Bishop 1,69865, igual que en SI (γw = 62,449 pcf), en lugar de 1,71248. **Es una tercera excepción a la
  identidad con la v0.3.0**: un archivo imperial con agua (también una piezométrica bajo el terreno) y sin `water.unit_weight` cambia de FS,
  y el motor avisa con `water_unit_weight_default`; medido con ACADS 1(a) en pies y una piezométrica bajo el terreno, Bishop da 0,6339
  en lugar de 0,9300 ([detalle](docs/limitaciones.md#tercera-excepción-a-la-identidad-con-la-v030-γw-por-defecto-en-imperial-e15l-6-e15m-6)).
- **El peso unitario saturado (γsat) está verificado solo en cuatro casos** (V082a, V082b, V088 y V089, con la
  piezométrica activa): cumplen sus checks y cSlope los reproduce. Fuera de esos casos no hay otra verificación de γsat,
  y sin línea piezométrica γsat no interviene en el cálculo.
- **La línea piezométrica se prolonga en horizontal hasta los bordes del modelo** si no los cubre, y `ru` tiene
  precedencia sobre ella; con unidades imperiales, γw debe ser explícito.
- **Sismo solo pseudoestático y cargas solo uniformes o lineales.** Spencer y Morgenstern-Price pueden no hallar
  solución o, con tracción en la base, quedar por debajo de Bishop. En polilíneas con forma de V pueden converger con un
  FS no físico (aviso `interslice_shear_exceeds_strength`): compárelo con Janbu. Revise siempre los avisos.
- **Casos publicados retenidos:** V027, V028, V068, V035b y V083 (aviso de normal efectiva negativa), V032a (la búsqueda halla un
  mínimo real, más conservador), V009a y V009b (aviso de cortante entre dovelas) y V085 ×4 (la búsqueda de ogs halla un
  círculo más crítico que el del oráculo); de F3B, V002 (rama de tracción de la búsqueda no circular, E16u), V009c (aviso de
  cortante entre dovelas) y V105a (SHANSEP con `aboveWater`, fuera del formato). Del lote M1, COMPOUND-I (−5,8 % frente al publicado, del lado conservador) está en `verification/pending/M1/`. En total hay 19 checks retenidos ([`verification/pending/INDEX.md`](verification/pending/INDEX.md)).

El detalle completo, con los avisos y los casos numéricos conocidos del motor, está en
[`docs/limitaciones.md`](docs/limitaciones.md).

## Contribuir, citar y licencia

- **Contribuir:** [`CONTRIBUTING.md`](CONTRIBUTING.md) describe el entorno y el flujo de verificación de un PR. La guía
  para compilar y probar está en [`docs/desarrollo.md`](docs/desarrollo.md). Los problemas de seguridad, según
  [`SECURITY.md`](SECURITY.md).
- **Citar:** [`CITATION.cff`](CITATION.cff) (GitHub ofrece «Cite this repository»). Registro de cambios en
  [`CHANGELOG.md`](CHANGELOG.md).
- **Licencia:** Apache-2.0, véase [LICENSE](LICENSE). Los datos de verificación adaptados de cSlope conservan su
  licencia MIT ([NOTICE](NOTICE)).

> **Aviso.** OpenGeoSlide es software en desarrollo y no es una herramienta certificada. Los resultados deben
> validarse por un profesional competente antes de usarlos en un diseño. El criterio profesional y la
> responsabilidad sobre el diseño son del usuario.

## In English

OpenGeoSlide is free software (Apache-2.0) for 2D limit-equilibrium slope stability (simplified Bishop, Spencer,
Morgenstern-Price and Janbu; circular search with an optional non-circular refinement and, in the v0.7 format released with 0.6.0, an optional global non-circular search, plus fixed polyline surfaces; Mohr-Coulomb, undrained, Hoek-Brown and SHANSEP strength and, in the v0.8 format released with 0.7.0, Barton-Bandis and τ–σ′n curves, an anisotropy modulator, up to four joint families and residual strength;
pseudo-static seismic loads and surface loads; reinforcements in the v0.4 format: anchors, soil nails,
geosynthetics, piles and sheet piles; the v0.5 format adds the tension crack and ponded water, which changes
the result of models with water above the ground compared with v0.3.0 (as does an imperial model with water and no `water.unit_weight`, which now takes γw of 62.45 pcf instead of 9.81), and the soil-pressure force of a pile after Ito and Matsui, rigid vertical piles only, S/D 2 to 8). One Rust engine powers a web app that
runs in your browser and works offline, a Python package and a CLI. It matches 376/376 published values (182 cases) and cSlope in
28/28 searches, 28/28 fixed surfaces, 71/71 Phase 3a checks, 12/12 reinforcement checks, 58/60 tension-crack, ponded-water and Ito-Matsui pile checks (2 explained, no open failures) and 41/42 checks of the v0.6 format (Hoek-Brown, SHANSEP and the non-circular search; 1 explained, no open failures), and 63/66 checks of the v0.8 battery (3 held: M1-BB-02, Spencer on a fixed circle near the toe; M1-CUR-02, Bishop, search and fixed circle, where the tension-zone slice has no exact reference under the contract's tension rule). The v0.6 format, released with 0.5.0, adds the Hoek-Brown material (full envelope at low confinement, not cSlope's tangent: up to 2.9 % lower in fixed-circle runs, always on the safe side), the SHANSEP material and a non-circular refinement of the search (no Bishop; a local minimum that can fall below the published value in weak-layer models with tension, as V002 does). The v0.7 format, **not yet released** (0.5.1 stops at v0.6), adds a global non-circular search: an automatic block over weak layers, with simulated annealing as a fallback, that generates its own surfaces, refines and polishes the best one, and rejects surfaces from the tension branch, whose low FS is not real. It never returns more than the v0.6 refinement, and a model without `global` gives byte-identical output to 0.5.1. It brings V053 from 1.0847 to 1.0103 (published 1.01 ± 3.5 %); it is not exhaustive (the result changes with the seed), it is not offered with Bishop, its tension guard can leave a lower FS untaken (and says so), and it costs up to about 4 times the circular search. The v0.8 format, not yet released (it will ship with 0.7.0), adds Barton-Bandis and τ–σ′n curve materials, an anisotropy modifier, up to four joint sets per Mohr-Coulomb or Hoek-Brown material, and residual strength; its limits (the joint step, Spencer near the toe, partial residual strength) are listed under Known limitations. xslope 1.1.0 runs as an informational third column of the harness (80/80 fixed-surface checks agree with ogs within 0.5 %); it is not a judge. With a pile or sheet pile that carries a given force it checks the
global stability with that force included and does not compute the earth pressure on the element; the Ito-Matsui pile of
the v0.5 format only estimates the soil force between rigid vertical piles (S/D 2 to 8). Neither computes embedment,
bending moment, deflection or the internal and external checks of a wall, in the slope model it does not design piles, MSE walls or retaining structures; the separate wall design (`.ogw.json`, see "Diseño de muros") covers five wall types and does not check bearing capacity, eccentricity, structural design or global stability. Try it at <https://nibaldox.github.io/OpenGeoSlide/>, get the wheel
from the [Releases](https://github.com/nibaldox/OpenGeoSlide/releases), and cite it with [`CITATION.cff`](CITATION.cff).
It is not a certified tool: a qualified professional must validate every result.
