# Prototipo MB3-E0b (`verification/wall/prototypes`)

Oráculo de exploración del bloque MB3 (muro continuo anclado con agua y estratos, `.ogw.json` 0.3 propuesto). No es el
motor: usa solo la biblioteca estándar y no se enlaza con ningún crate.

```
python3 verification/wall/prototypes/mb3_proto.py documento.ogw.json [--envelope fhwa_layered|terzaghi_peck|averaged] [--surcharge-default ka|k0]
```

## Qué calcula

- **Presiones por componente:** envolvente aparente efectiva (1,3·ΣP_R,i con γ′ bajo la napa y las rampas de FHWA con
  `z_a = 2·z₁/3` y `z_b = H − 2·(H − z_N)/3`, válidas para N filas), K·q por estrato con escalón en cada contacto y agua
  neta `γw·[(z − z_w)⁺ − (z − z_e)⁺]`, con la constante bajo el sello. El total es la suma exacta (diagramas lineales
  por tramos).
- **Cargas de anclaje:** áreas tributarias y método de la rótula (GEC 4 §5.3.3, fig. 34).
- **Viga continua:** apoyos rígidos en cada anclaje y en el sello, voladizo sobre el primero. Elementos de Hermite con un
  nodo por apoyo (en 1D los valores nodales son exactos). Entrega las reacciones, `M` máximo por metro y `M·a`, y el aviso
  `continuous_beam_uplift`.
- **Por fila:** largo libre (plano `45° + φ′/2`, χ, mínimo y recubrimiento de la fila 1), bulbo con su tramo z, los
  estratos que atraviesa y su adherencia (`ultimate_transfer` o `by_stratum`), `bond.start: "auto"` y el aviso
  `bond_in_weak_stratum`.

## Opciones de las decisiones abiertas

- Decisión 1: `ground.surcharge.coefficient` ∈ `"ka"`, `"k0"` o un número. Sin valor es un error, salvo con
  `surcharge_default` (aviso `surcharge_coefficient_defaulted`).
- Decisión 2 (`envelope`): `fhwa_layered` (1,3·ΣP_R,i por estrato), `terzaghi_peck` (0,65·K_A(φ′ mínimo)·γ′ medio·H²) y
  `averaged` (0,65·K_A(φ′ medio por espesor)·γ′ medio·H²). La sobrecarga sigue siendo K·q por estrato en las tres.

## Campos que se agregan a la forma 0.3 propuesta

Todos son opcionales: `water.unit_weight` (9,81), `anchors.min_cover` (4,5), `anchors.tendon.strand_smts`,
`anchors.plane_phi` (`"min"` por omisión desde el contrato MB3, D-MB3-7; `"toe"` o un número), `anchors.bond.min_length`, `max_length`, `length_step` y
`by_stratum`, y `anchors.unbonded.min_length`. Son los campos de la 0.1 que hacen falta para reproducir FHWA ej. 1.

## Pruebas

```
OGS_BIN=<ogs> uv run --python 3.13 --no-project --with pytest python -m pytest -q verification/wall/prototypes
```

Sin `OGS_BIN` ni `target/release/ogs` solo se omite la prueba de neutralidad frente a `ogs wall`.

## Fixture O-A2 de MB3-A

`gen_mb3_fixture.py` escribe `crates/ogs-wall/tests/data/mb3_proto_fixture.json`: 53 documentos 0.3 (semilla 20261208) con
los bloques `pressure` y `loads` de este prototipo (`envelope = "fhwa_layered"`). La prueba de Rust `mb3a_proto_fixture.rs`
los compara campo por campo con el motor (1e-9 de la escala del campo) y `test_mb3_fixture.py` regenera el fixture byte a
byte:

```
python3 verification/wall/prototypes/gen_mb3_fixture.py --out crates/ogs-wall/tests/data/mb3_proto_fixture.json
```

## Estabilidad de fondo, MB3-D0a (`mb3_basal_proto.py`)

Especificación ejecutable del bloque `basal` propuesto para §D. Importa `mb3_proto.py` (no lo modifica) y solo usa la
biblioteca estándar. Entrada: un documento 0.3 con `basal` y `ground.strata[].undrained_strength` (c_u, kPa). Salida:
`basal(doc)` → `{basal, warnings, assumptions}`; `analyze(doc)` agrega ese bloque al informe de A a C.

```
python3 verification/wall/prototypes/mb3_basal_proto.py documento.ogw.json
env -u PYTHONPATH -u PYTHONHOME python -m pytest -q verification/wall/prototypes/test_mb3_basal_proto.py
```

### Reglas por método (`basal.method`)

| Método | Fórmula | Fuente (solo cita) |
|---|---|---|
| `das_chang` | FS = [5,14·c·(1 + 0,2·B″/L) + S/B′] / (σv + q) | Das, 7.ª ed., ec. 10.16, p. 521 (Chang 2000) |
| `terzaghi` | FS = c·Nc·b / (σv·b + q·b − S), b = mín(0,7·B, D) | Caltrans, cap. 10 (2025), ecs. 10-3-2 a 10-3-5; GEC 4 ecs. 34 y 36 con q |
| `bjerrum_eide` | FS = c·Nc / (σv + q) | USS 1984, p. 116; GEC 4 ec. 37 con q |

- **B′, B″ y T.** `B′ = mín(T, B/√2)` y `B″ = √2·B′`. `T = firm_depth − H` es el espesor de arcilla bajo el sello hasta el
  estrato firme. Sin `firm_depth`, `B′ = B/√2` (arcilla profunda). `length` ausente es una franja infinita
  (`0,2·B″/L = 0`). En `terzaghi`, un estrato firme a `D = T < 0,7·B` cambia el bloque a `b = D` en W, q y Qu; S no cambia
  (Caltrans, p. 10-19).
- **σv (tensiones totales, MB3-E6 D-2).** Tensión vertical neta en el sello: peso total de la columna retenida (γ sobre la
  napa, γsat bajo ella) menos el contrapeso del agua del lado excavado, `γw·máx(0, H − z_e)`. Con `water.excavation_depth`
  ausente la excavación está agotada (`z_e = H`) y no hay contrapeso; con `z_e = z_w` (agua a igual nivel) equivale a γ′
  bajo la napa, que es la convención de USS p. 116. Es el análisis no drenado coherente con el agua de A y vale para los
  tres métodos. **q** es `ground.surcharge.pressure`, sumada en vertical y sin K: la ec. 34 de GEC 4 la omite y Das, USS y
  Caltrans la incluyen (decisión D4).
- **c_u del término de apoyo.** Promedio ponderado por espesor de c_u entre el sello y la profundidad del mecanismo
  (`B′`, o `b` en `terzaghi`). Un estrato cruzado sin `undrained_strength` es un error con su ruta.
- **S (cohesión de la columna retenida).** `S = ∫ c_u dz` en `[0, H]`; un estrato sin c_u (arena) aporta 0, que es el lado
  conservador. Con un solo estrato vale `c·H`, que es el término de Das, Caltrans y GEC 4.
- **`terzaghi` sin empuje neto** (`σv·b + q·b ≤ S`): `fs = null` y aviso `basal_no_uplift_load`; cumple.
- **Ns.** `ns = σv/c_u` (GEC 4 ec. 37, sin q) y `ns_with_surcharge = (σv + q)/c_u` (USS p. 114), los dos con el mismo σv
  neto. El aviso `basal_ns_above_4` usa `ns` (GEC 4, ap. C, p. C-1).
- **FS mínimo.** 2,5 permanente y 1,5 temporal (GEC 4, p. 107). `ok = fs ≥ fs_min` con tolerancia 1e-9 (mismo `TOL` que
  `mb3_proto`); si no, aviso `basal_fs_below_minimum`.
- **Agua.** Un solo FS: el bloque no trae un contraste con otra convención del agua ni un aviso por ello. USS p. 116 (2,05) aplica γ′ bajo la napa con el
  cofferdam agotado, que es el lado no conservador: su oráculo se escribe con `excavation_depth = table_depth` (agua del
  lado excavado al nivel de la napa) y da 2,045. El mismo caso con la excavación agotada da 1,28 y queda bajo el mínimo
  temporal (`basal_fs_below_minimum`). Fuera de alcance: sifonamiento en arena (GEC 4, p. 105) y estabilidad global
  (llega con el puente de §D).
- **`assumptions`.** `analyze` agrega las de `basal` a las del informe de A; no las reemplaza.

### Tolerancias de las pruebas

- **Das ej. 10.3:** 2,86 ± 0,005 (mitad de la última cifra) y 2,8607 del recálculo de E0-a a 1e-4.
- **USS p. 116:** con `excavation_depth = table_depth`, 2,05 ± 0,006 y 2,045 del recálculo a 1e-3 (el prototipo da
  2,0450). Con la excavación agotada, 1,28 ± 0,005 y el recálculo propio `c·Nc/(σv + q)` con γsat bajo la napa a 1e-9.
- **Caltrans ej. 10-2:** 1,54 ± 0,005 y 1,5376 a 1e-4; W, q·0,7B, S, F_dr y F_res contra las cifras del libro con su
  tolerancia (F_dr = 26,0 ± 0,06 (media cifra más margen), exacto 25,95; F_res ≈ 40,0 ± 0,15, exacto 39,9).
- **Das tabla 10.4:** 5 de 7 casos a ≤ 0,8 % y ≤ 0,01 en valor absoluto. Fornebu (1,05) y Drammen almacén (1,05) quedan
  excluidos por no ser reproducibles sin T (la tabla no lo da): con la ec. 10.16 dan 1,0024 y 1,1578. Fornebu reproduce 1,05
  con T = 1,77 m; Drammen almacén, con ningún T, porque un T finito solo sube el FS.
- **Ns:** 5,88 de GEC 4 ap. C (γ = 18,8, H = 10, S_u = 32), y N₀ = 4,67 (sin napa) y 2,93 (napa a 10 ft con agua a igual nivel) de USS p. 114, a ±0,005.
- **Lo que el libro no trae:** los documentos de los oráculos son cortes apuntalados y no tienen anclajes. Llevan una fila
  neutra y φ′ = 25° con c′ = 0 (la 0.3 exige φ′ > 0 y c′ = 0), que `basal` no usa.

## Puente MB3-D0b: del muro 0.3 al talud 0.10 (`mb3_bridge_proto.py`)

Especificación ejecutable del puente de MB3-D (contrato `briefs/11_CONTRATOS_MB3.md`, §D y enmienda E6), que sucede al puente
0.9 de `apps/web/src/bridge/wallToSlope.ts`. Usa `mb3_proto.py` (sin modificarlo) y el CLI `ogs` como proceso.

- `slope_from_wall(doc, report, ...)`: toma un documento `.ogw.json` 0.3 y su informe (el de `ogs wall` o el de
  `mb3_proto.analyze`) y devuelve el `.ogs.json` 0.10 de la estabilidad global: una región por estrato a cada lado del muro,
  el agua, los anclajes activos con su carga, su tramo libre y su bulbo, y el muro como `sheet_pile` pasiva.
- `required_shear(doc, fs_target, ogs_bin, ...)`: cortante del muro que da el FS objetivo, en dos fases (abajo).
- `wall_document(doc)`: el documento que se le pasa al motor, tal cual (copia superficial). Ver «Campos del puente».
- Ejes: la cara expuesta del muro en x = 0, el terreno retenido a la izquierda, la cota 0 en el sello y la superficie retenida
  en y = H (los del puente 0.9).

### Campos del puente (E6 D-1)

Estos campos del documento 0.3 los lee el puente y, desde MB3-D1, el motor los admite. **A `ogs wall` se le pasa
`wall_document(doc)`**, el punto único de «lo que entiende el motor»: devuelve el documento tal cual, como copia superficial
que no modifica el original (las pruebas lo hacen en `wall_report`):

| Campo | Regla |
|---|---|
| `wall.embedment = { "method": "given", "depth": D }` (E7) | D ≥ 0 en m: el largo del muro bajo el sello, dado y **no verificado** (`embedment_not_checked` sigue saliendo). `{ "method": "none" }` y ausente valen 0. Un número suelto es `BridgeError` («debe ser un objeto»); otro método, también. El parámetro `embedment` manda sobre el campo. El motor lo admite (D1) y `wall_document()` lo deja como viene. |
| `wall.shear_capacity` (kN por metro de muro) | > 0. El parámetro `shear_capacity` manda sobre el campo. **Sin ninguna, `BridgeError`:** `wall.shear_capacity: falta; calcule el cortante requerido`. El puente no toma el cortante de la viga: es una demanda, no una capacidad. |
| `ground.strata[].undrained_strength` (kPa) | c_u > 0; solo cuenta con `strength="undrained"` en el puente. El motor lo admite y, con `basal`, **lo exige** en los estratos que cruza el mecanismo de fondo: por eso `wall_document()` no lo quita. |

`wall.embedment` ya existe en la 0.3 como el objeto `{ "method": "none" }`. E6 D-1 lo había definido como un número, lo que
chocaba con ese objeto; E7 lo reemplaza por un método nuevo del mismo objeto, `given`.

**Sin paso del motor:** `wall_document()` y su port `wallDocument()` (`wallToSlope03.ts`) ya no quitan ni cambian nada (se borró
`ENGINE_ADMITS_GIVEN`). Se conservan como el único lugar que decide qué documento se le pasa al motor. El informe del muro
no depende del largo bajo el sello ni de la capacidad dada; con `basal` el informe agrega la sección `basal`, que el puente
no lee (`test_ogs_wall_acepta_basal_embedment_given_y_capacidad_y_el_puente_las_usa` y `wallToSlope03.engine.test.ts`). El fixture se
regeneró con `--ogs` y el CLI con D1: salió idéntico byte a byte. Lo único que cambió fue el generador: cuatro casos de error
(`empotramiento_del_documento_negativo`, `..._sin_profundidad`, `capacidad_de_corte_del_documento_cero` y `c_u_cero`) tienen un
documento que el motor ahora también rechaza, así que su informe sale de `good` (el documento válido del generador) en lugar del propio.

### Agua (E6 D-3)

El nivel del lado excavado (z_e, o el sello si la excavación está agotada) es la **línea por defecto**
(`water.piezometric_line`), la única que crea agua embalsada (A3): el agua sobre el sello cuenta. Si la napa de atrás está a
otro nivel, va en `water.piezometrics[]` como `napa-detras` y la usan los materiales de atrás (`material.piezometric`); los de
delante no dicen nada. Con z_w = z_e o z_w ≥ H, una sola línea, la de por defecto. Con la excavación agotada el FS es el de la
representación anterior (línea por material); con agua sobre el sello sube.

### Resistencia (`strength`)

`"drained"` (por omisión): φ′ y c′ = 0, como A. `"undrained"`: los estratos con `undrained_strength` pasan al modelo `undrained`
del 0.10, a ambos lados; los demás siguen con φ′. Sin ningún c_u es un `BridgeError` (saldría drenado sin avisar). c′ ≠ 0,
SHANSEP y otros ajustes: `material_overrides`, que actúa después.

### `required_shear` en dos fases (E6 D-4)

1. **Fase 1, solo Bishop:** F = 0; si no cumple, duplicación desde `start` (100 kN/m) hasta `f_max` (1e5) y bisección a `tol`
   (1 kN/m).
2. **Fase 2, en ese F:** los tres métodos. Si el menor de los que convergen llega al objetivo, ese F es el resultado; si no,
   la bisección sigue con el menor de los tres desde ese F hasta la cota.

Siempre devuelve un dict con `status`: `"ok"`, `"already_met"` o `"unreachable"` (sin cota: `shear` es `None`, `fs` es el FS
máximo alcanzado y `trace` la traza). Es un resultado y no una excepción; las excepciones (`BridgeError`) son para datos
inválidos o si el motor falla. `not_converged` informa los métodos que no convergieron en el F final.

Costo (CLI de `fe30bd6b`, búsqueda 30³, 50 dovelas, tres métodos, objetivo en FS; una corrida de los tres métodos ≈ 4,5 s en
FHWA ej. 1):

| Caso | Una fase (D0b) | Dos fases (D0b2) |
|---|---|---|
| FHWA ej. 1, un estrato, FS 1,3 (gobierna Bishop) | 10 corridas de 3 métodos, 45,1 s | 10 de Bishop + 1 de 3 métodos, 9,7 s |
| 3 estratos con agua parcial, empotramiento 4 m, FS 1,5 (gobierna Spencer) | 12 corridas de 3 métodos, 78,2 s | 10 de Bishop + 10 de 3 métodos, 74,4 s |

Gana cuando Bishop gobierna (lo habitual); cuando no, la fase 2 repite una bisección con los tres métodos y el costo es el de
antes más el de Bishop. Los resultados coinciden con la bisección de una fase a `tol`.

### Pruebas y fixtures

```
OGS_BIN=<ogs> uv run --python 3.13 --no-project --with pytest --with jsonschema python -m pytest -q verification/wall/prototypes/test_mb3_bridge_proto.py verification/wall/prototypes/test_mb3_bridge_fixture.py
```

Sin el CLI las pruebas se omiten; sin `jsonschema` se omiten las que validan con `schema/ogs-0.10.schema.json`. Los valores de
las pruebas son propios.

- **Fixture del puente 0.9** (`data/bridge09_fhwa1_un_estrato.ogs.json`): el talud 0.9 que arma hoy `wallToSlope.ts` para FHWA
  ej. 1 con un solo estrato (`below_subgrade` igual a `retained`) y el informe de `ogs wall` de ese muro 0.1. Lo usa la prueba
  de neutralidad. Se regenera con `tools/dump_bridge09.test.ts`, que se corre a mano con vitest desde un directorio que tenga
  `node_modules` y con las rutas por variables de entorno (están en su encabezado); no forma parte de las pruebas del
  repositorio.
- **Fixture de paridad para el port a TypeScript** (`gen_mb3_bridge_fixture.py` → `data/mb3_bridge_fixture.json`): 41
  documentos 0.3 (semilla 20261208), cada uno con sus parámetros, su informe de `ogs wall` y el talud 0.10 del puente; con y sin
  agua (de las seis formas), de uno a cuatro estratos, con y sin `wall.embedment` (`{method: "given", depth}` en el documento, en el parámetro o en ambos),
  `wall.shear_capacity` y `strength` drenada y no drenada. Más 14 entradas que el puente rechaza (clase y texto del error) y 9
  casos de `required_shear` con curvas de FS sintéticas por método (las llamadas y el resultado de las dos fases). **No lleva
  FS**: compara la estructura del talud, con 1e-9 relativo en los números. El informe de `ogs wall` es una **entrada** del fixture (E7):
  `test_mb3_bridge_fixture.py` regenera byte a byte, **sin el motor**, los taludes, los errores y los casos de `required_shear`
  desde los documentos, los parámetros y los informes guardados (`--from-fixture`), así que no depende de la versión del motor.
  Aparte, con el CLI, comprueba que las `rows` guardadas sigan iguales a las del motor actual a 1e-9; si no, el informe del motor
  cambió y hay que regenerar con `--ogs`. Regenerar:

```
# con el motor: corre `ogs wall` y guarda los informes (cuando cambia el informe del motor)
OGS_BIN=<ogs> python3 verification/wall/prototypes/gen_mb3_bridge_fixture.py --out verification/wall/prototypes/data/mb3_bridge_fixture.json
# sin el motor: desde lo guardado (cuando cambia el puente)
python3 verification/wall/prototypes/gen_mb3_bridge_fixture.py --from-fixture --out verification/wall/prototypes/data/mb3_bridge_fixture.json
```
