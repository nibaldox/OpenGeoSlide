> Procedencia: exploración X-34 (Sonnet, solo lectura sobre `e836fdff`). Copiado por el coordinador; rutas locales abreviadas.

# X-34 · Pilas del berlinés bajo el fondo como pilotes en el talud del puente muro → talud

Explorador de solo lectura sobre el clon `~/archivos/opengeoslide-wt/x34` (commit `e836fdff`). Todo lo escrito está en `$TMPDIR/x34/`; no se tocó el repositorio. Cifras reproducibles con los guiones de la sección 10.

## 0. Resumen

**Lo que se midió (FHWA ej. 1, Bishop; sin pilas 1,5633 / 1,5752 / 1,5834 con Bishop / Spencer / M-P, reproducido con el motor compilado del commit):**

- **A · Ito-Matsui pasivo** con eje en la **cara** (x = 0): 1,5654 / 1,5773 / 1,5855 (+0,13 %): la superficie corta la pila a 0,24 m bajo el fondo y el suelo sobre ese tramo da 0,88 kN/m. Con el eje en el **centro de la franja** (x = −b/2): 1,7164 / 1,7178 / 1,7275 (+9 a +10 % con la malla del puente; +5 a +6 % con mallas finas; 27 kN/m a 0,09 m bajo el fondo). En todos los casos gobierna la **presión del suelo**; ni V_n ni M_y intervienen.
- **B · fuerza constante V_n** (753,0 kN, 301 kN/m): 1,9723 / 1,9937 / 2,0013 (+26 %). La crítica **pasa bajo la punta** de la pila (y = −2,005 frente a −2,000): se reproduce el efecto de la franja continua (2,027). Es 8,2 veces la reacción de la propia pila en el diseño del muro (91,8 kN por pila).
- **C · activo**: da más FS que A en los 8 casos medidos (la fuerza resta del empuje en lugar de sumar a la resistencia): no es la lectura publicada de Ito-Matsui.

**Hallazgos que condicionan la redacción de MB-E34:**

1. El FS con pilas en el eje depende de la malla de búsqueda: FHWA A·centro da 1,7164 con la malla de 30³ del puente y 1,643 a 1,663 con 45³ a 120³ (el sin pilas se mueve 1,5616 a 1,5674); con d4 pasa de 1,5154 a 1,483; con m8 y S1 el n = 30 queda dentro de ±1,5 % de lo fino. El mínimo es un cruce muy somero (0,09 a 0,13 m) que la malla de 30 resuelve a veces bien y a veces no. Una cifra «con pilas» a ±0,5 % (la tolerancia de las pruebas actuales) **no se sostiene**; sí «+3 a +6 % frente al sin pilas».
2. El eje en la cara es un vértice de la geometría (x = 0 es la abscisa de la cara de la franja): el motor toma el menor de los dos lados y cSlope otro (0,876 frente a 1,043 kN/m); en el centro de la franja los dos dan la misma fuerza (26,9538 kN/m) a 4 cifras.
3. V_n y t_w **no cambian el FS del puente** mientras la crítica cruce a menos de ≈ 1 m bajo el fondo (0,09 a 0,24 m en los 4 muros y en todas las mallas probadas). Por eso la monotonía en F_y / t_w se cumple con igualdad; solo es estricta con cruces profundos (§6).
4. En los cuatro muros altos medidos S/D = s/b = 4,0 a 5,0 (la regla `spacing_below_3b` da S/D ≥ 3 en todo muro factible, y con H = 10 m, b = 0,6 y s ≥ 3 el catálogo integrado ya da `no_profile`); en muros bajos (H = 4 a 5 m) sale 8,3 a 9,0 y el motor avisa `ito_matsui_spacing_range`.

**Recomendación (detalle en la sección 8):** ley de Ito-Matsui (no fuerza constante); eje en el centro de la franja (x = −b/2); pasivo; `centroid`; t_w del catálogo en una tabla del puente (sin tocar el formato del muro, el WASM ni los esquemas); perfil sin t_w → texto actual y sin pilas; el texto de la fila nombra FS con y sin pilas, S/D y la dependencia de la malla.

## 1. Entorno

- Motor: `ogs 0.7.0` compilado del clon (`CARGO_TARGET_DIR=$TMPDIR/x34/target cargo build --release -p ogs-cli --offline --locked`); reproduce 1,5633 / 1,5752 / 1,5834 del FHWA sin pilas.
- Puente: copia literal de `apps/web/src/bridge/wallToSlope.ts` y `rows.ts` (solo cambia `from './rows'` → `'./rows.ts'`), ejecutada con `node --experimental-strip-types` (`gen_base.mjs`) sobre el informe real de `ogs wall`. Los modelos «base» son exactamente los del puente actual (2 filas de anclajes + franja rígida hasta el fondo, búsqueda circular entrada/salida de 30³, 50 dovelas, Bishop/Spencer/M-P).
- Oráculo: cSlope 0.1.0 (`$TMPDIR/oracle-venv`), conversor `verification/harness/to_cslope.py` **sin modificar** (ya convierte `pile` con `lateral_pressure`: `diameter`, `location`, `capacity.shear`→`shearCapacity`, `capacity.moment`→`momentCapacity`).
- Cuatro muros berlineses: FHWA, S1, m8 (fixtures del repo) y d4 (derivado mío de FHWA; el berlinés solo admite arena, c′ = 0). D = 2,0 / 1,5 / 2,0 / 2,5 m; s = 2,5 / 2,4 / 2,5 / 3,0 m; perfil W18x40 / W16x26 / W16x26 / W18x40; todos F_y = 345 MPa. Tres muros bajos derivados (H = 4 a 5 m, S/D = 8,3 a 9,0) en `t3b_sd.py`.
- Nota de convención: `x = 0` es la cara expuesta; la franja rígida va de x = −b a 0 y de y = 0 (fondo) a H; la pila va de y = 0 a −D con la cabeza en el fondo (con la cabeza en la coronación el motor integraría la presión sobre la franja rígida, c′ = 5000 kPa, y daría una fuerza absurda).

## 2. Tarea 1 · Catálogo AISC (Shapes Database v16.0)

**Fuente.** `aisc.org` responde 403 (desafío de Cloudflare) a `curl` y a un navegador sin perfil: **no pude descargar el xlsx primario**. Usé la copia del mismo archivo `Aisc-shapes-database-v16.0.xlsx` alojada en `constructionmanual.deldot.gov/images/b/bb/` (2 021 544 B, sha256 `dda42e50…e4c7`; hoja `Readme` con «AISC Shapes Database v16.0», hoja `Database v16.0` con 2 301 filas): **fuente secundaria** (copia alojada por Delaware DOT; no verificada contra la descarga de aisc.org). Corroboración interna: la propia hoja trae las columnas SI (d, t_w, S_x) y coinciden con las imperiales × 25,4; y d, S_x y b_f de los cinco perfiles coinciden con `catalog.rs`.

| Perfil | d (in) | t_w (in) | b_f (in) | t_f (in) | S_x (in³) | Z_x (in³) | h/t_w | catálogo: d, S_x, b_f |
|---|---|---|---|---|---|---|---|---|
| W16x26 | 15,7 | 0,250 | 5,5 | 0,345 | 38,4 | 44,2 | 56,8 | coinciden |
| W14x30 | 13,8 | 0,270 | 6,73 | 0,385 | 42 | 47,3 | 45,4 | coinciden |
| W16x31 | 15,9 | 0,275 | 5,53 | 0,440 | 47,2 | 54 | 51,6 | coinciden |
| W18x35 | 17,7 | 0,300 | 6 | 0,425 | 57,6 | 66,5 | 53,5 | coinciden |
| W18x40 | 17,9 | 0,315 | 6,02 | 0,525 | 68,4 | 78,4 | 50,9 | coinciden |

**Corte y momento con F_y = 345 MPa (50,04 ksi, el de todos los documentos del muro del repo) y E = 29 000 ksi.** 2,24·√(E/F_y) = 53,93; para §G2.1(b), 1,10·√(5·E/F_y) = 59,21 (k_v = 5, alma sin atiesadores). A_w = d·t_w.

| Perfil | h/t_w | ¿h/t_w ≤ 53,93 (G2.1(a))? | C_v1 | d (mm) | t_w (mm) | A_w (mm²) | **V_n = 0,6·F_y·A_w·C_v1 (kN)** | S_x (cm³) | **M_y = F_y·S_x (kN·m)** |
|---|---|---|---|---|---|---|---|---|---|
| W16x26 | 56,8 | **NO** | 1,00 | 398,8 | 6,35 | 2532 | **524,2** | 629,3 | **217,1** |
| W14x30 | 45,4 | sí | 1,00 | 350,5 | 6,86 | 2404 | **497,6** | 688,3 | **237,4** |
| W16x31 | 51,6 | sí | 1,00 | 403,9 | 6,99 | 2821 | **583,9** | 773,5 | **266,8** |
| W18x35 | 53,5 | sí | 1,00 | 449,6 | 7,62 | 3426 | **709,1** | 943,9 | **325,6** |
| W18x40 | 50,9 | sí | 1,00 | 454,7 | 8,00 | 3638 | **753,0** | 1120,9 | **386,7** |

- **W16x26 no cumple G2.1(a)** con 345 MPa (56,8 > 53,93; con 248 MPa sí: 63,60) pero cumple G2.1(b)(i) (56,8 ≤ 59,21) y C_v1 = 1,00: V_n no cambia. Los otros cuatro sí cumplen (a). La rama (b) hay que programarla igual: con F_y mayor cambia (tabla siguiente).
- Con F_y = 248 MPa los cinco cumplen (a); V_n = 376,8 / 357,7 / 419,8 / 509,8 / 541,3 kN y M_y = 156,1 / 170,7 / 191,8 / 234,1 / 278,0 kN·m (W16x26, W14x30, W16x31, W18x35, W18x40).
- C_v1 con F_y de otros aceros (misma tabla de AISC, `t1_catalogo.py`): 

| F_y (MPa) | 2,24√(E/F_y) | 1,10√(5E/F_y) | W16x26 | W14x30 | W16x31 | W18x35 | W18x40 |
|---|---|---|---|---|---|---|---|
| 248 | 63,60 | 69,84 | 1,00 (a) | 1,00 (a) | 1,00 (a) | 1,00 (a) | 1,00 (a) |
| 345 | 53,93 | 59,21 | 1,00 (b) | 1,00 (a) | 1,00 (a) | 1,00 (a) | 1,00 (a) |
| 450 | 47,22 | 51,85 | 0,91 (b) | 1,00 (a) | 1,00 (b) | 0,97 (b) | 1,00 (b) |
| 550 | 42,71 | 46,90 | 0,83 (b) | 1,00 (b) | 0,91 (b) | 0,88 (b) | 0,92 (b) |

## 3. Tarea 2 · Formato del muro (`.ogw`) y qué cambiaría con `web_thickness`

**¿Perfiles propios?** Sí. `pile.catalog` es `"builtin_w_shapes"` (por omisión) o una lista de `{id, section_modulus (cm³), depth (mm), flange_width (mm)}` (`model.rs` `Catalog::Custom(Vec<Profile>)`; `Profile` con `deny_unknown_fields`; lista no vacía, ids únicos, números > 0). Los cinco W integrados están en `catalog.rs` en pulgadas y se convierten (S_x·16,387 cm³, d y b_f ·25,4 mm). El editor del formulario (`WallForm.tsx` `CatalogEditor`, `form.ts` `BUILTIN_CATALOG`/validación) deja añadir perfiles con esas tres columnas.

**¿Dónde se elige el perfil?** No lo elige la persona: `pile::select_profile` toma el primero del catálogo ordenado por S_x creciente con S_x ≥ S_req y diagonal √(d² + b_f²) ≤ (b − 2·holgura)·1000 mm (MB-18); lo que sí controla es `pile.steel_yield`, `allowable_ratio`, `radial_clearance`, el catálogo y `wall.shaft_diameter`.

**¿Qué trae el informe?** `design.profile` (id), `design.profile_section_modulus` (cm³), `design.profile_diagonal` (mm) y, por alternativa, lo mismo; más `pile_reaction`, `pile_moment`, `section_modulus_required`, `embedment_adopted` y `spacing`; el supuesto `profile_catalog` (`builtin_w_shapes` / «catálogo del documento»). **No trae d, b_f ni t_w del perfil elegido.** El puente hoy no lee `design.profile`.

**Experimento** (copia del repo en scratch, parche en `exp_tw.patch` [`patch -p0`-style `diff -ru` de `crates/`], no toca el repo; `cargo test -p ogs-wall --release`, línea base: todas las pruebas en verde):

| Cambio | Resultado medido |
|---|---|
| `Profile.web_thickness: Option<f64>` con `#[serde(default, skip_serializing_if = "Option::is_none")]`; catálogo integrado con t_w; validación «> 0» | Compila tras **2 líneas de prueba** (`mb_pile.rs`: dos literales `Profile { … }` necesitan `web_thickness: None`). **Todas las pruebas de `ogs-wall` en verde.** El informe de los 4 muros es **idéntico byte a byte** (sha256 igual). Un documento con `web_thickness` lo acepta el motor nuevo y **lo rechaza el viejo** (`unknown field web_thickness`): compatibilidad hacia delante rota, hacia atrás intacta. `web_thickness: -1` → `pile.catalog[0].web_thickness: debe ser mayor que 0`. |
| Además `design.profile_web_thickness` en el informe | **Falla 1 prueba** (`mb_report::two_runs_give_the_same_string_and_the_nulls_are_only_optional_ones`: lista cerrada `OPTIONAL_KEYS`) y **cambian los bytes del informe de todo muro berlinés** (una clave nueva en `design` y en cada alternativa del barrido: 5 apariciones en FHWA). Además el valor sale `7.619999999999999` (0,3·25,4) salvo que se redondee. |
| Lo que no se midió (sin cadena de WASM ni `vitest` aquí) | Reconstruir `ogs-wall-wasm` (la API `wall_design_json` no cambia, solo su salida), tope de bytes de la ola (`MURO_JS_BASE_OLA`), `types.ts` (`isDesign` valida claves), `format.ts`/`results.ts`, `WallCatalogEntry`, columna nueva en `CatalogEditor` y `form.ts`, etiquetas (`fieldLabels.ts`), `docs/muro-anclado.md` (tabla de `pile.catalog`), `schema/ogw-0.1` y `ogw-0.2` (ambos con `additionalProperties: false` en el perfil; `verification/tools/test_schema_wall.py`) y la decisión de versión (¿0.3 o editar 0.1/0.2?). |

**Diseño mínimo que recomiendo (M0): no cambiar el formato del muro.** El puente (`wallToSlope.ts`) lleva una tabla de 5 filas `{id, t_w}` y la usa **solo si** el perfil del informe (`design.profile`) coincide con la entrada del catálogo integrado en id **y** en S_x, d y b_f (del documento o del catálogo integrado). Un catálogo propio cuyo perfil no coincide → sin t_w → el texto actual, sin pilas (justo el caso de MB-E34.2). Cero cambios en Rust, WASM, esquemas y pruebas de identidad del muro; costo: 5 números duplicados, que una prueba compara con `BUILTIN_CATALOG` de `form.ts` y con AISC. Si se quiere que un catálogo propio también lleve pilas, el paso siguiente es `web_thickness` opcional (fila 1 de la tabla: barato) **y** que el puente lo lea de `doc.pile.catalog`, sin tocar el informe (evita la fila 2). El campo del informe (`profile_web_thickness`) es lo más limpio pero cambia los bytes del informe de todo berlinés.

## 4. Tarea 3 · Prototipo: pilas bajo el fondo en el modelo del puente

Cada modelo está en `modelos/<muro>_<variante>.ogs.json` (A: `version 0.5`, `lateral_pressure` + `capacity`; B: `version 0.4`, `force`). Pila: `x1 = x2 = x`, `y1 = 0`, `y2 = −D`, `spacing = s`, `direction: angle`, `angle: 0`, `application: passive` (C: `active`), `diameter = shaft_diameter`, `capacity = {shear: V_n, moment: M_y}`. FS con la **búsqueda del puente** (30³ entrada/salida/radio, `refine`), 50 dovelas. «Δ» es frente al sin pilas del mismo muro y método. «Cruza» = el círculo crítico corta el eje de la pila (profundidad bajo el fondo y punta). Las tres columnas de FS son Bishop / Spencer / M-P; las fuerzas son por metro de muro.

### fhwa · FHWA-IF-99-015 ej. 1 (`apps/web/src/wall/examples/fhwa_ejemplo_1.ogw.json`)

W18x40 · F_y 345 MPa · V_n = 753,0 kN · M_y = 386,7 kN·m · b = 0,60 m · s = 2,50 m (**S/D = 4,17**) · D = 2,00 m · H = 10,00 m · reacción de la pila en el diseño del muro 91,8 kN, momento máx. 189,2 kN·m

| Variante | FS B / S / MP | Δ Bishop | ¿Cruza? (prof. bajo el fondo · punta) | Gobierna | Fuerza del suelo → aplicada (kN/m) | Avisos |
|---|---|---|---|---|---|---|
| sin pilas (puente actual) | 1,5633 / 1,5752 / 1,5834 | — | — | — | — | — |
| A · Ito-Matsui pasivo · eje en la cara (x = 0) · centroid | 1,5654 / 1,5773 / 1,5855 | +0,13 % | sí · 0,239 m · −2,00 m | presión del suelo | 0,88 → 0,88 | structural_checks_not_covered |
| A · idem · slip_surface | 1,5654 / 1,5773 / 1,5855 | +0,13 % | sí · 0,239 m · −2,00 m | presión del suelo | 0,88 → 0,88 | structural_checks_not_covered |
| A · Ito-Matsui pasivo · eje en el centro de la franja (x = −b/2) · centroid | 1,7164 / 1,7178 / 1,7275 | +9,79 % | sí · 0,088 m · −2,00 m | presión del suelo | 26,95 → 26,95 | structural_checks_not_covered |
| A · idem · slip_surface | 1,7166 / 1,7180 / 1,7277 | +9,80 % | sí · 0,088 m · −2,00 m | presión del suelo | 26,95 → 26,95 | structural_checks_not_covered |
| B · fuerza constante V_n pasiva · x = 0 | 1,9723 / 1,9937 / 2,0013 | +26,16 % | **no: pasa bajo la punta** (y = -2,005 m) | — | 0 (B habría dado 301,2) | reinforcement_outside_mass, structural_checks_not_covered |
| B · fuerza constante V_n pasiva · x = −b/2 | 1,9904 / 2,0109 / 2,0192 | +27,32 % | **no: pasa bajo la punta** (y = -2,005 m) | — | 0 (B habría dado 301,2) | reinforcement_outside_mass, structural_checks_not_covered |
| C · Ito-Matsui ACTIVO · x = 0 · centroid | 1,5666 / 1,5785 / 1,5868 | +0,21 % | sí · 0,239 m · −2,00 m | presión del suelo | 0,88 → 0,88 | structural_checks_not_covered |
| C · Ito-Matsui ACTIVO · x = −b/2 · centroid | 1,7572 / 1,7579 / 1,7686 | +12,40 % | sí · 0,085 m · −2,00 m | presión del suelo | 26,09 → 26,09 | structural_checks_not_covered |

### s1 · Sintético S1 (`.../examples/sintetico_s1.ogw.json`)

W16x26 · F_y 345 MPa · V_n = 524,2 kN · M_y = 217,1 kN·m · b = 0,60 m · s = 2,40 m (**S/D = 4,00**) · D = 1,50 m · H = 8,00 m · reacción de la pila en el diseño del muro 62,3 kN, momento máx. 100,8 kN·m

| Variante | FS B / S / MP | Δ Bishop | ¿Cruza? (prof. bajo el fondo · punta) | Gobierna | Fuerza del suelo → aplicada (kN/m) | Avisos |
|---|---|---|---|---|---|---|
| sin pilas (puente actual) | 1,5354 / 1,5414 / 1,5462 | — | — | — | — | — |
| A · Ito-Matsui pasivo · eje en la cara (x = 0) · centroid | 1,5380 / 1,5440 / 1,5488 | +0,17 % | sí · 0,231 m · −1,50 m | presión del suelo | 0,74 → 0,74 | structural_checks_not_covered |
| A · idem · slip_surface | 1,5380 / 1,5440 / 1,5488 | +0,17 % | sí · 0,231 m · −1,50 m | presión del suelo | 0,74 → 0,74 | structural_checks_not_covered |
| A · Ito-Matsui pasivo · eje en el centro de la franja (x = −b/2) · centroid | 1,6258 / 1,6313 / 1,6375 | +5,89 % | sí · 0,126 m · −1,50 m | presión del suelo | 26,60 → 26,60 | structural_checks_not_covered |
| A · idem · slip_surface | 1,6265 / 1,6321 / 1,6383 | +5,93 % | sí · 0,126 m · −1,50 m | presión del suelo | 26,60 → 26,60 | structural_checks_not_covered |
| B · fuerza constante V_n pasiva · x = 0 | 1,8974 / 1,9078 / 1,9135 | +23,58 % | **no: pasa bajo la punta** (y = -1,504 m) | — | 0 (B habría dado 218,4) | reinforcement_outside_mass, structural_checks_not_covered |
| B · fuerza constante V_n pasiva · x = −b/2 | 1,9147 / 1,9259 / 1,9313 | +24,70 % | **no: pasa bajo la punta** (y = -1,504 m) | — | 0 (B habría dado 218,4) | reinforcement_outside_mass, structural_checks_not_covered |
| C · Ito-Matsui ACTIVO · x = 0 · centroid | 1,5394 / 1,5454 / 1,5503 | +0,26 % | sí · 0,231 m · −1,50 m | presión del suelo | 0,74 → 0,74 | structural_checks_not_covered |
| C · Ito-Matsui ACTIVO · x = −b/2 · centroid | 1,8338 / 1,8311 / 1,8391 | +19,43 % | sí · 0,088 m · −1,50 m | presión del suelo | 18,61 → 18,61 | structural_checks_not_covered |

### m8 · RMC m8_table6 (`apps/web/src/bridge/fixtures/rmc_m8_table6.ogw.json`)

W16x26 · F_y 345 MPa · V_n = 524,2 kN · M_y = 217,1 kN·m · b = 0,60 m · s = 2,50 m (**S/D = 4,17**) · D = 2,00 m · H = 8,50 m · reacción de la pila en el diseño del muro 72,6 kN, momento máx. 114,4 kN·m

| Variante | FS B / S / MP | Δ Bishop | ¿Cruza? (prof. bajo el fondo · punta) | Gobierna | Fuerza del suelo → aplicada (kN/m) | Avisos |
|---|---|---|---|---|---|---|
| sin pilas (puente actual) | 1,5634 / 1,5700 / 1,5752 | — | — | — | — | — |
| A · Ito-Matsui pasivo · eje en la cara (x = 0) · centroid | 1,5657 / 1,5723 / 1,5776 | +0,15 % | sí · 0,229 m · −2,00 m | presión del suelo | 0,75 → 0,75 | structural_checks_not_covered |
| A · idem · slip_surface | 1,5657 / 1,5724 / 1,5776 | +0,15 % | sí · 0,229 m · −2,00 m | presión del suelo | 0,75 → 0,75 | structural_checks_not_covered |
| A · Ito-Matsui pasivo · eje en el centro de la franja (x = −b/2) · centroid | 1,6460 / 1,6522 / 1,6587 | +5,28 % | sí · 0,122 m · −2,00 m | presión del suelo | 27,33 → 27,33 | structural_checks_not_covered |
| A · idem · slip_surface | 1,6466 / 1,6528 / 1,6593 | +5,32 % | sí · 0,122 m · −2,00 m | presión del suelo | 27,33 → 27,33 | structural_checks_not_covered |
| B · fuerza constante V_n pasiva · x = 0 | 2,0148 / 2,0281 / 2,0339 | +28,87 % | **no: pasa bajo la punta** (y = -2,004 m) | — | 0 (B habría dado 209,7) | reinforcement_outside_mass, structural_checks_not_covered |
| B · fuerza constante V_n pasiva · x = −b/2 | 2,0288 / 2,0419 / 2,0480 | +29,77 % | **no: pasa bajo la punta** (y = -2,004 m) | — | 0 (B habría dado 209,7) | reinforcement_outside_mass, structural_checks_not_covered |
| C · Ito-Matsui ACTIVO · x = 0 · centroid | 1,5670 / 1,5737 / 1,5789 | +0,23 % | sí · 0,229 m · −2,00 m | presión del suelo | 0,75 → 0,75 | structural_checks_not_covered |
| C · Ito-Matsui ACTIVO · x = −b/2 · centroid | 1,8630 / 1,8590 / 1,8671 | +19,17 % | sí · 0,084 m · −2,00 m | presión del suelo | 18,68 → 18,68 | structural_checks_not_covered |

### d4 · Derivado propio d4 (`walls/d4.ogw.json`: FHWA con H = 9 m, γ y φ′ distintos, q = 15 kPa, s = 3,0 m, dos filas a 2,25 y 5,5 m)

W18x40 · F_y 345 MPa · V_n = 753,0 kN · M_y = 386,7 kN·m · b = 0,60 m · s = 3,00 m (**S/D = 5,00**) · D = 2,50 m · H = 9,00 m · reacción de la pila en el diseño del muro 118,9 kN, momento máx. 210,1 kN·m

| Variante | FS B / S / MP | Δ Bishop | ¿Cruza? (prof. bajo el fondo · punta) | Gobierna | Fuerza del suelo → aplicada (kN/m) | Avisos |
|---|---|---|---|---|---|---|
| sin pilas (puente actual) | 1,4496 / 1,4522 / 1,4594 | — | — | — | — | — |
| A · Ito-Matsui pasivo · eje en la cara (x = 0) · centroid | 1,4505 / 1,4530 / 1,4603 | +0,06 % | sí · 0,214 m · −2,50 m | presión del suelo | 0,33 → 0,33 | structural_checks_not_covered |
| A · idem · slip_surface | 1,4505 / 1,4530 / 1,4603 | +0,06 % | sí · 0,214 m · −2,50 m | presión del suelo | 0,33 → 0,33 | structural_checks_not_covered |
| A · Ito-Matsui pasivo · eje en el centro de la franja (x = −b/2) · centroid | 1,5154 / 1,5244 / 1,5289 | +4,54 % | sí · 0,157 m · −2,50 m | presión del suelo | 19,54 → 19,54 | structural_checks_not_covered |
| A · idem · slip_surface | 1,5158 / 1,5249 / 1,5294 | +4,57 % | sí · 0,157 m · −2,50 m | presión del suelo | 19,54 → 19,54 | structural_checks_not_covered |
| B · fuerza constante V_n pasiva · x = 0 | 1,8923 / 1,9043 / 1,9102 | +30,54 % | **no: pasa bajo la punta** (y = -2,505 m) | — | 0 (B habría dado 251,0) | reinforcement_outside_mass, structural_checks_not_covered |
| B · fuerza constante V_n pasiva · x = −b/2 | 1,9071 / 1,9195 / 1,9251 | +31,57 % | **no: pasa bajo la punta** (y = -2,505 m) | — | 0 (B habría dado 251,0) | reinforcement_outside_mass, structural_checks_not_covered |
| C · Ito-Matsui ACTIVO · x = 0 · centroid | 1,4509 / 1,4534 / 1,4607 | +0,09 % | sí · 0,214 m · −2,50 m | presión del suelo | 0,33 → 0,33 | structural_checks_not_covered |
| C · Ito-Matsui ACTIVO · x = −b/2 · centroid | 1,5426 / 1,5436 / 1,5530 | +6,42 % | sí · 0,157 m · −2,50 m | presión del suelo | 19,54 → 19,54 | structural_checks_not_covered |

**Punto de aplicación.** `slip_surface` frente a `centroid` cambia el FS a lo sumo 0,047 % (eje en el centro) y nada en la cara: el brazo L_m del centroide sobre el cruce es 0,04 a 0,08 m porque la crítica cruza a 0,09 a 0,24 m. Con cruces profundos la diferencia crece (el oráculo los cubre, §5).

**Qué gobierna según la profundidad del cruce** (`t4c_gobierno.py`: círculo fijo con el centro de la crítica y el radio ajustado, Bishop, 400 dovelas; kN/m, V_n/s y M_y/(s·L_m) como topes):

| Muro · eje | primer cruce donde gobierna el momento | primer cruce donde gobierna el corte | FS con la pila a 1,0 m | a 1,95 m |
|---|---|---|---|---|
| fhwa · cara | nunca (hasta 1,95 m) | nunca | 1,7697 | 2,0522 |
| fhwa · centro | ≥ 1,25 m | a 1,00 m (solo ese punto) | 2,2688 | 2,2104 |
| m8 · cara | nunca (hasta 1,95 m) | nunca | 1,8178 | 2,1180 |
| m8 · centro | ≥ 1,00 m | nunca | 2,1833 | 2,1972 |
| d4 · cara | nunca (hasta 1,95 m) | nunca | 1,6049 | 1,8170 |
| d4 · centro | ≥ 1,50 m | nunca | 1,8549 | 1,9929 |

Con el eje en la cara la presión del suelo nunca alcanza M_y ni V_n (σ′v = γ·z); con el eje en el centro (σ′v = γ_ret·H + γ·z) el momento gobierna a partir de ≈ 1 m. Mientras la crítica cruce a 0,09 a 0,26 m, no gobierna ninguno.

**S/D y aviso.** Muros berlineses factibles con el catálogo integrado: S/D = s/b ∈ [4,0; 5,0] en los cuatro anteriores (la regla del muro exige s ≥ 3b). Con muros bajos sí sale del rango de Ito-Matsui y el motor avisa:

| H (m) | s (m) | b (m) | perfil | S/D | FS sin pilas | A·cara | A·centro | aviso del motor |
|---|---|---|---|---|---|---|---|---|
| 4,0 | 4,5 | 0,50 | W14x30 | 9,00 | 1,6181 | 1,6199 | 1,6537 | `ito_matsui_spacing_range` |
| 5,0 | 5,0 | 0,60 | W16x26 | 8,33 | 1,6475 | 1,6488 | 1,6816 | `ito_matsui_spacing_range` |
| 4,5 | 4,5 | 0,50 | W14x30 | 9,00 | 1,6092 | 1,6103 | 1,6441 | `ito_matsui_spacing_range` |

El aviso (`ito_matsui_spacing_range`, «S/D fuera de 2 a 8: la fórmula pierde validez (sobrestima la fuerza con S/D pequeño y la subestima con S/D grande; Ukritchon y Keawsawasvong 2017)») sale en `warnings` de cada método; el puente tiene que leerlo de ahí o calcular s/b él mismo (la prueba `S/D < 2 o > 8` es la del motor, `ito_matsui_out_of_range`).

## 5. Tarea 4 · Oráculo cSlope 0.1.0, círculo crítico fijo

Cada modelo A y B (4 muros × {A cara, A cara slip, A centro, A centro slip, B centro, B cara}) con (i) el círculo crítico de la búsqueda de su variante (que corta la pila) y (ii) dos círculos más profundos (cruce a 0,8 y 1,2 m bajo el fondo en x = 0) para que las fuerzas lleguen a topes: 168 comparaciones (56 casos × 3 métodos) por cada número de dovelas. Mismo círculo en ambos motores, mismo número de dovelas, tolerancia 1e-5 (con 1e-9 los dígitos no cambian). `t4_oraculo.py [dovelas]`, aislamiento en `t4b_aislamiento.py`.

| Dovelas (ambos motores) | peor \|Δ\| FS | casos > 0,1 % |
|---|---|---|
| 50 | 0,4100 % | 156 de 168 |
| 200 | 0,1085 % | 8 de 168 |
| 400 | 0,0977 % | 0 de 168 |
| 500 | 0,0894 % | 0 de 168 |

**Ajuste del oráculo.** Con las 50 dovelas del puente la diferencia llega a 0,41 %; no viene de las pilas: el mismo círculo **sin pilas** da −0,03 % a −0,16 % (FHWA) y +0,33 % (S1) y sin anclajes ni pilas todavía +0,17 % con 50 dovelas (`t4b_resultados.json`): es la discretización de cada motor (cortes en esquinas de regiones y nodos de cruce). Con 400 a 500 dovelas **en ambos** el peor caso baja a 0,098 % / 0,089 %. **Cifras normativas del oráculo: 400 dovelas (≤ 0,0977 % en 168 comparaciones), 500 como respaldo (0,0894 %).** El caso más cercano al límite es d4·A·centro·Spencer (0,0977 %).

Peor \|Δ\| con 400 dovelas por familia: A·cara·crít. 0,0656 %; A·cara·prof. 0,0351 %; A·ctr·crít. 0,0977 %; A·ctr·prof. 0,0327 %; B·cara·crít. 0,0282 %; B·ctr·crít. 0,0708 %; B·ctr·prof. 0,0341 %.

**Fuerza de la pila, ogs frente a cSlope (|Δ| relativa máxima, 400 dovelas):** A·cara (crítico) 17,163 %; A·cara (profundo) 3,153 %; A·ctr (crítico) 0,031 %; A·ctr (profundo) 0,020 %; B·cara (crítico) 0,000 %; B·ctr (crítico) 0,000 %; B·ctr (profundo) 0,000 %.

- **Eje en el centro y B: la fuerza coincide a 4 cifras** (p. ej. FHWA 26,9538 kN/m en ambos; B 301,2044). Topes de momento: 286,797 (ogs) frente a 286,826 (cSlope) kN/m con el cruce a 1,2 m: 0,01 %.
- **Eje en la cara: la fuerza difiere 17 % (0,876 frente a 1,043 kN/m en FHWA; 3 % con el cruce a 1,2 m)** porque x = 0 es un vértice: el motor integra con el menor de los dos lados (`build_profile`, regla de E14o-5) y cSlope evalúa en la x exacta. El efecto en el FS sigue < 0,1 % (la fuerza es ~1 kN/m), pero el oráculo no valida esa fuerza a ≤ 0,1 %. Es una razón más para no poner el eje en x = 0.
- cSlope no emitió avisos en ninguna de las comparaciones.

## 6. Tarea 5 · Identidades (`t5_identidades.py`)

**Neutralidad.** (i) El prototipo del puente con un perfil sin t_w (o sin pilas) devuelve el modelo **idéntico byte a byte** al del puente actual (propiedad del diseño, comprobada sobre el prototipo en Python: la prueba real es sobre `wallToSlope.ts` ya modificado, que aún no existe; sha256 de los 4 modelos iguales): fhwa `101b41519f132c18`, s1 `9ecaeebd1d5f1bc4`, m8 `5a70be07dc66c1bd`, d4 `6645243571eb9cde`. (ii) Una pila Ito-Matsui o B que ningún círculo corta (círculo fijo bajo la punta) deja el FS **idéntico** al sin pilas: |ΔFS| = 0 en los 4 muros, 3 métodos y las tres variantes.

**Monotonía.** FS en un círculo fijo (Bishop, 400 dovelas) y en la búsqueda, con F_y y t_w escalados (V_n = 0,6·F_y·d·t_w, M_y = F_y·S_x):

| Muro · círculo · ley | F_y ×0,7 / ×1 / ×1,3 / ×1,6 | t_w ×0,5 / ×1 / ×1,5 / ×2 | ¿no decrece? |
|---|---|---|---|
| fhwa · critico · Ito-Matsui | 1,7162 / 1,7162 / 1,7162 / 1,7162 | 1,7162 / 1,7162 / 1,7162 / 1,7162 | sí |
| fhwa · critico · fuerza constante | 2,0789 / 2,2501 / 2,4182 / 2,5838 | 1,9625 / 2,2501 / 2,5289 / 2,8014 | sí |
| fhwa · prof1.2 · Ito-Matsui | 2,1314 / 2,2417 / 2,3507 / 2,4154 | 2,0844 / 2,2417 / 2,2417 / 2,2417 | sí |
| fhwa · prof1.2 · fuerza constante | 2,1819 / 2,3129 / 2,4422 / 2,5701 | 2,0935 / 2,3129 / 2,5276 / 2,7388 | sí |
| fhwa · prof1.5 · Ito-Matsui | 2,1248 / 2,2079 / 2,2902 / 2,3718 | 2,1285 / 2,2079 / 2,2079 / 2,2079 | sí |
| fhwa · prof1.5 · fuerza constante | 2,2220 / 2,3452 / 2,4670 / 2,5876 | 2,1390 / 2,3452 / 2,5475 / 2,7468 | sí |
| fhwa · búsqueda del puente · Ito-Matsui | 1,6683 / 1,7164 / 1,7164 / 1,7164 | (no varía: no hay cruce donde t_w importe) | sí |
| m8 · critico · Ito-Matsui | 1,6416 / 1,6416 / 1,6416 / 1,6416 | 1,6416 / 1,6416 / 1,6416 / 1,6416 | sí |
| m8 · critico · fuerza constante | 1,9865 / 2,1597 / 2,3289 / 2,4950 | 1,8683 / 2,1597 / 2,4400 / 2,7126 | sí |
| m8 · prof1.2 · Ito-Matsui | 2,0647 / 2,1521 / 2,2385 / 2,3241 | 2,0669 / 2,1521 / 2,1521 / 2,1521 | sí |
| m8 · prof1.2 · fuerza constante | 2,1677 / 2,2972 / 2,4250 / 2,5513 | 2,0802 / 2,2972 / 2,5094 / 2,7177 | sí |
| m8 · prof1.5 · Ito-Matsui | 2,0850 / 2,1498 / 2,2140 / 2,2778 | 2,1238 / 2,1498 / 2,1498 / 2,1498 | sí |
| m8 · prof1.5 · fuerza constante | 2,2199 / 2,3405 / 2,4596 / 2,5775 | 2,1386 / 2,3405 / 2,5384 / 2,7331 | sí |
| m8 · búsqueda del puente · Ito-Matsui | 1,6460 / 1,6460 / 1,6460 / 1,6460 | (no varía: no hay cruce donde t_w importe) | sí |

Se cumple (no decrece) en todos. Es igualdad (no estricta) cuando la crítica cruza a 0,1 m (gobierna el suelo) y solo estricta con cruces ≥ 1 m (momento/corte). **El mínimo sobre la búsqueda** es no decreciente por ser el mínimo de funciones no decrecientes: se midió (FHWA 1,6683 → 1,7164 con F_y ×0,7 → ×1; m8 constante).

**Espejo x → −x** (modelo espejado con `slope.direction = right_to_left`, polígonos invertidos, entrada/salida intercambiadas, cargas, anclajes, pila en x = +b/2 o 0, `angle: 0` sin cambio: con él el FS espejado sale idéntico):

| Muro · variante | círculo fijo, \|Δ FS\| máx. | búsqueda completa, Δ relativa máx. |
|---|---|---|
| fhwa · A_cara_cen | 1.2e-14 | 1.5e-13 |
| fhwa · A_ctr_cen | 1.8e-15 | 5.2e-14 |
| fhwa · A_ctr_sup | 1.8e-15 | 2.7e-12 |
| fhwa · B_ctr | 2.0e-15 | 1.5e-13 |
| fhwa · C_ctr_cen | 1.8e-15 | 2.5e-12 |
| m8 · A_cara_cen | 8.9e-15 | 3.1e-14 |
| m8 · A_ctr_cen | 9.5e-15 | 1.4e-15 |
| m8 · A_ctr_sup | 9.8e-15 | 1.7e-15 |
| m8 · B_ctr | 3.6e-15 | 2.8e-14 |
| m8 · C_ctr_cen | 3.6e-15 | 1.5e-12 |

Idéntico a 1e-12 (la búsqueda cae en la misma celda). Modelos espejados en `modelos/*_espejo.ogs.json`.

## 7. Tarea 6 · Dominio (MB-E33.8) con pilas

**Borde.** Sobre las 108 búsquedas de la tarea 3 (9 variantes × 4 muros × 3 métodos) **ninguna crítica toca el borde**: «borde» = a menos de un paso de malla del extremo de la ventana de entrada o de salida, o a < 0,5 m del fondo del dominio (0 casos). Entradas en x = -10,0 a -5,9 m, salidas en x = 5,5 a 10,2 m (ventanas de −30,6 a −1,1 y de 0,1 a 20 m en FHWA), fondo del círculo ≥ 7,7 m sobre el fondo del dominio. Ni con A ni con B (B baja hasta la punta, y = −2,005).

**FS frente al tamaño del dominio** (`t6_dominio.py`, Bishop; dominio multiplicado por k en xL, xR y yB; «N30» = la malla de 30³ del puente, el paso crece con k; «prop» = n = 30·k en entrada, salida y radio: **paso de malla constante**, resolución comparable):

| Muro · modelo | N30: k = 1 / 1,5 / 2 / 3 | prop: k = 1 / 1,5 / 2 / 3 (n = 30 / 45 / 60 / 90) |
|---|---|---|
| fhwa · sin pilas | 1,5633 / 1,5820 / 1,5614 / 1,5873 | 1,5633 / 1,5748 / 1,5645 / 1,5630 |
| fhwa · A_cara_cen | 1,5654 / 1,5834 / 1,5632 / 1,6140 | 1,5654 / 1,5762 / 1,5666 / 1,5650 |
| fhwa · A_ctr_cen | 1,7164 / 1,6642 / 1,6462 / 1,6764 | 1,7164 / 1,6476 / 1,6946 / 1,6526 |
| fhwa · B_ctr | 1,9904 / 1,9899 / 1,9937 / 1,9921 | 1,9904 / 1,9909 / 1,9916 / 1,9928 |
| m8 · sin pilas | 1,5634 / 1,5632 / 1,5664 / 1,5706 | 1,5634 / 1,5701 / 1,5633 / 1,5663 |
| m8 · A_cara_cen | 1,5657 / 1,5657 / 1,5684 / 1,5725 | 1,5657 / 1,5730 / 1,5655 / 1,5687 |
| m8 · A_ctr_cen | 1,6460 / 1,6499 / 1,6474 / 1,6918 | 1,6460 / 1,6607 / 1,6560 / 1,6510 |

**Convergencia con la resolución (k = 1, Bishop, `t6b_resolucion.py`):**

| Muro · modelo | n = 30 | 45 | 60 | 90 | 120 | cruce a (m bajo el fondo) con n = 30 → 120 |
|---|---|---|---|---|---|---|
| fhwa · sin pilas | 1,5633 | 1,5628 | 1,5674 | 1,5626 | 1,5616 | 0,239 → 0,228 |
| fhwa · A_cara_cen | 1,5654 | 1,5648 | 1,5689 | 1,5646 | 1,5635 | 0,239 → 0,228 |
| fhwa · A_ctr_cen | 1,7164 | 1,6515 | 1,6480 | 1,6629 | 1,6433 | 0,088 → 0,108 |
| m8 · sin pilas | 1,5634 | 1,5765 | 1,5724 | 1,5666 | 1,5638 | 0,229 → 0,246 |
| m8 · A_cara_cen | 1,5657 | 1,5784 | 1,5754 | 1,5686 | 1,5664 | 0,229 → 0,246 |
| m8 · A_ctr_cen | 1,6460 | 1,6717 | 1,6488 | 1,6569 | 1,6507 | 0,122 → 0,130 |
| s1 · sin pilas | 1,5354 | — | 1,5316 | 1,5439 | — | 0,231 |
| s1 · A_cara_cen | 1,5380 | — | 1,5342 | 1,5484 | — | 0,231 |
| s1 · A_ctr_cen | 1,6258 | — | 1,6308 | 1,6273 | — | 0,126 |
| d4 · sin pilas | 1,4496 | — | 1,4367 | 1,4376 | — | 0,215 |
| d4 · A_cara_cen | 1,4505 | — | 1,4379 | 1,4386 | — | 0,214 |
| d4 · A_ctr_cen | 1,5154 | — | 1,4830 | 1,4836 | — | 0,157 |

Los tres métodos de FHWA con la resolución (`t6c_metodos.py`):

| Modelo | n | Bishop | Spencer | M-P |
|---|---|---|---|---|
| A_cara_cen | 30 | 1,5654 | 1,5773 | 1,5855 |
| A_cara_cen | 60 | 1,5689 | 1,5773 | 1,5874 |
| A_cara_cen | 90 | 1,5646 | 1,5765 | 0,5657 **(espurio)** |
| A_cara_cen | 120 | 1,5635 | 1,5742 | 0,5662 **(espurio)** |
| A_ctr_cen | 30 | 1,7164 | 1,7178 | 1,7275 |
| A_ctr_cen | 60 | 1,6480 | 1,6548 | 1,6664 |
| A_ctr_cen | 90 | 1,6629 | 1,6664 | 0,5657 **(espurio)** |
| A_ctr_cen | 120 | 1,6433 | 1,6513 | 0,5662 **(espurio)** |
| sin pilas | 30 | 1,5633 | 1,5752 | 1,5834 |
| sin pilas | 60 | 1,5674 | 1,5758 | 1,5858 |
| sin pilas | 90 | 1,5626 | 1,5745 | 0,5657 **(espurio)** |
| sin pilas | 120 | 1,5616 | 1,5726 | 0,5662 **(espurio)** |

**Hallazgo lateral (no es de las pilas).** Con n ≥ 90 Morgenstern-Price devuelve **0,5657 / 0,5662 también sin pilas**: el mínimo es un círculo tangente al fondo (centro (11,70; 13,19), r = 13,19, y_mín = 0,0; salida en x = −0,84) con los avisos `negative_lambda`, `negative_effective_normal_major`, `effective_ends_outside_range` y `reinforcement_outside_mass`, estado `converged`. Reproducido a solas (`ogs analyze` con solo `morgenstern_price`, n = 90, 773 899 círculos evaluados, 78 s). La malla de 30³ del puente no lo alcanza. Para la batería de dominios de MB-E33.8 «a resolución comparable» hay que descartar esos valores (o excluir el círculo tangente) y comparar con Bishop y Spencer. Bishop y Spencer no lo muestran.

**Lectura.** (1) El tamaño del dominio no es el problema: ninguna crítica llega a su borde, y a paso constante el sin pilas se mantiene en 1,5630 a 1,5748 (FHWA y m8) hasta k = 3. (2) Con la malla fija de 30³, el paso crece con k y el FS salta (FHWA sin pilas 1,5633 → 1,5873 con k = 3; con pila al centro 1,7164 → 1,6462 con k = 2): es el mismo efecto de resolución que MB-E32.13 vio en el berlinés (1,5633 → 1,5975), no el dominio. (3) **La pila al eje agrega sensibilidad a la malla**: el mínimo es un cruce muy somero (0,09 a 0,13 m) que depende de que la malla caiga justo; con n ≥ 45 FHWA A·centro queda en 1,643 a 1,663 y d4 en 1,483 (frente a 1,7164 y 1,5154 con n = 30): **con la pila al centro la malla de 30³ sobrestima el FS un 2 a 4 % en FHWA y d4 y queda dentro de ±1,5 % en m8 y S1: el ruido de la malla con pila es de ±2 a 4 %**. Con la pila en la cara el efecto es del orden del ruido del sin pilas (±0,5 %).

## 8. Recomendaciones por punto condicional de MB-E34

**1. Ley de la fuerza → Ito y Matsui con `capacity` (A), no fuerza constante (B).** B pone V_n = 753 kN (301 kN/m en FHWA, 210 a 301 en los cuatro) en cualquier cruce, por somero que sea: el FS sube +24 a +32 % y la crítica se va bajo la punta (y = −D − 0,005), es decir, reproduce la franja continua que MB-E31.7 descartó (2,027 frente a 1,563) y supera 6,3 a 8,4 veces la reacción que la pila tiene en el diseño del muro (62 a 119 kN por pila: V_n / reacción = 8,2 FHWA, 8,4 S1, 7,2 m8, 6,3 d4). Con A la fuerza viene del suelo sobre el tramo que la superficie deja por encima de ella y V_n/M_y solo recortan cuando el cruce es profundo. Verificado con el oráculo a ≤ 0,098 % con 400 dovelas (§5).

**2. Posición del eje → centro de la franja, x = −b/2 (con `y1 = 0`, `y2 = −D`).** Es donde está la línea de la pila; es un punto regular del modelo (no un vértice), el motor y cSlope dan la misma fuerza a 4 cifras, y σ′v = γ_ret·H + γ₂·z lleva el peso del suelo que el entablado retiene entre pilas sobre el fondo. En la cara (x = 0) la fuerza es 30 veces menor (0,9 frente a 27 kN/m en FHWA; +0,1 % frente a +9,8 % con la malla del puente y +3 a +6 % con mallas finas), cae en un vértice donde los motores no coinciden (17 %) y no sostiene el texto «pilas modeladas». **Advertencia que debe ir en la fila:** el +3 a +6 % (malla fina) proviene por completo de ese σ′v con la columna retenida; no hay caso publicado que lo respalde, así que el texto debe decir que es una estimación de la presión del suelo, no el diseño de la pila (la frase de MB-E34.3 ya lo hace). Si el coordinador prefiere no depender de esa hipótesis, la alternativa defendible es x = 0, con efecto ≈ 0: entonces conviene no modelar las pilas.

**3. Activo o pasivo → pasivo.** Ito-Matsui (1975) y Cai y Ugai (2000) son pasivos: el suelo empuja la pila y la pila retiene. C (activo) resta la fuerza del lado del empuje en lugar de sumarla a la resistencia y da más FS en los 8 casos (FHWA: +0,21 % / +12,4 % frente a +0,13 % / +9,8 %). Pasivo es la lectura correcta y la menor de las dos.

**4. Punto de aplicación → `centroid`.** Es el valor de cSlope y de Cai y Ugai (ec. 9). La diferencia con `slip_surface` es ≤ 0,05 % del FS con la crítica de la búsqueda (brazo 0,04 a 0,08 m), así que no cambia ninguna cifra publicada; con cruces profundos (brazo ≈ 0,5 m) la diferencia aparece en los métodos con momento (el oráculo la valida con 400 dovelas para ambos).

**5. Valores del catálogo y perfil sin t_w.** t_w (AISC v16.0, in): W16x26 0,250 · W14x30 0,270 · W16x31 0,275 · W18x35 0,300 · W18x40 0,315, es decir 6,350 / 6,858 / 6,985 / 7,620 / 8,001 mm (×25,4); V_n y M_y con F_y = 345 MPa: 524,2 / 497,6 / 583,9 / 709,1 / 753,0 kN y 217,1 / 237,4 / 266,8 / 325,6 / 386,7 kN·m. Programar la rama G2.1: C_v1 = 1 si h/t_w ≤ 2,24√(E/F_y); si no, G2.1(b) con k_v = 5 (a 345 MPa W16x26 cae en (b)(i): C_v1 = 1; con 450 MPa, W18x35 da 0,97 y W14x30 sí cumple (a)) — la tabla de la sección 2 da los valores. E = 29 000 ksi = 199,95 GPa (usar el mismo cociente E/F_y en ksi: F_y/6,894757). h/t_w necesita k_des, que el catálogo no trae: añadirlo (0,747 / 0,785 / 0,842 / 0,827 / 0,927 in) o guardar h/t_w; la tabla tiene también h/t_w publicado (56,8 / 45,4 / 51,6 / 53,5 / 50,9). **Perfil sin t_w** (id no integrado, o S_x/d/b_f distintos de los integrados): sin pilas, texto actual (`PILES_UNMODELED`), sin fila «convertida». Diseño de formato mínimo: M0 de la sección 3.

**6. Textos de la fila del puente** (sin «conservador» ni «lado seguro»; las cifras salen del informe y del perfil):

- *Pilas bajo el fondo* · **wall:** «Pilas de acero W18x40 Ø 0,6 m cada 2,5 m · empotramiento D = 2,0 m». **slope:** «Pilote pasivo en x = −0,3 m, de y = 0 a y = −2,0 m, presión de Ito y Matsui (S/D = 4,17), cada 2,5 m». **estado:** `convert`.
- **note:** «Pilas bajo el fondo: pilote pasivo por fila, presión de Ito y Matsui, corte V_n = 753,0 kN y momento F_y·S_x = 386,7 kN·m por pila, cada 2,5 m. La presión usa el peso del suelo retenido sobre el fondo como sobrecarga (σ′v = γ·H + γ₂·z en el eje; la sobrecarga q no entra). No se modela la interacción suelo-pila no lineal ni el empotramiento, que revisa el diseño del muro. El FS con pilas depende de la malla de búsqueda (±2 %); el FS sin pilas va al lado.»
- **Aviso de S/D** (si s/b < 2 o > 8; leerlo de `warnings` del motor o calcularlo): «Ito y Matsui con S/D = 9,0 fuera de 2 a 8: la fórmula pierde validez (sobrestima la fuerza con S/D pequeño y la subestima con S/D grande); revise el espaciamiento.»
- **Representación** (`origin.representation`, bloque «Revisión del muro» y PDF): «Representación: franja rígida de la coronación al fondo y, bajo el fondo, un pilote pasivo por fila (presión de Ito y Matsui, V_n y F_y·S_x del perfil). No se modela la interacción suelo-pila no lineal ni el empotramiento.» y la línea de comparación de FHWA: «FHWA-IF-99-015, ej. 1: sin pilas 1,563; con pilas ≈ 1,64 a 1,72 según la malla (sin validar: la fuente no da método ni superficie).» No poner una sola cifra a 3 decimales.
- **Sin t_w:** conservar tal cual el texto actual de `PILES_NOTE` (menos la frase del catálogo): «Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.» más «Este perfil no trae el espesor del alma t_w.»
- **wallReview.ts**: `embeddedText` («La superficie crítica corta el tramo empotrado de las pilas… no se modelan») debe cambiar cuando las pilas se modelan: decir a qué profundidad cruza, la fuerza de la pila (kN/m) y qué gobierna (`soil_force`, `governs`, `arm` del cruce en `reinforcement_forces`). El pie para «pasa bajo el pie» ya es la punta (0, −D).

**7. Qué más necesita MB-E34 para sostenerse.** (a) La prueba de «FHWA con pilas» no puede fijar 1,7164 ±0,5 %: o se sube la resolución de la búsqueda cuando hay pilas (n = 60 evalúa 8 veces más círculos; con n ≥ 45 FHWA queda en 1,64 a 1,66) o la tolerancia pasa a ±3 %. (b) Con el barrido de dominios de MB-E33.8: el tamaño no hace falta ampliarlo (ninguna crítica toca el borde). (c) El oráculo se ejecuta con 400 dovelas, no con las 50 del puente.

## 9. Lo que no pude verificar, y riesgos

- **AISC primario**: `aisc.org` bloqueado (403). Los valores de t_w, t_f, Z_x, h/t_w vienen de la copia del xlsx en `constructionmanual.deldot.gov` (fuente secundaria). d, S_x y b_f coinciden con `catalog.rs` y las columnas SI de la propia hoja coinciden con las imperiales; no contrasté contra el Manual impreso.
- **Premisa física**: no hay caso publicado ni resultado de elementos finitos que diga cuánta resistencia aportan las pilas bajo el fondo; el oráculo (cSlope) valida que el motor calcula Ito-Matsui como cSlope, no que Ito-Matsui represente un berlinés. La diferencia entre eje en la cara y en el centro (+0,1 % frente a +5 a +10 %) es el rango de esa incertidumbre.
- **Ito-Matsui fuera de su dominio**: cruces de 0,1 m bajo el fondo son un uso extremo de una fórmula pensada para suelo en movimiento entre pilotes a más profundidad.
- **Solo se probó con F_y = 345 MPa** (todos los fixtures del repo); la monotonía se probó escalando F_y y t_w en ±.
- **Resolución**: la convergencia está medida con Bishop en los cuatro muros (n hasta 120 en FHWA y m8) y con los tres métodos solo en FHWA; M-P con n ≥ 90 da un valor espurio (0,566) y no sirve. No encontré el mínimo «verdadero»: el FS con pila al centro oscila 1,643 a 1,663 con n = 45 a 120 (Bishop); Spencer 1,651 a 1,666 con n = 60 a 120.
- **TypeScript/WASM**: no ejecuté `vitest`, no reconstruí `ogs-wall-wasm` ni medí bytes de la ola; el impacto del campo `web_thickness` en el lado web es una lista por inspección (grep), no una medición. Los modelos se generaron con el módulo del puente real, pero el modelo con pilas es un prototipo en Python (`lib_x34.py`), no una modificación de `wallToSlope.ts`.
- **Un muro propio (d4)** es derivado, no un fixture; los otros tres sí son del repo. No encontré muros altos (H ≥ 9 m) factibles con S/D > 8 con el catálogo integrado (probé s = 3 a 6 m con b = 0,55 a 0,6 m); los bajos (H = 4 a 5 m) que sí lo dan son derivados míos.
- **Radio**: comparé entrada, salida y fondo del dominio con la crítica; no comparé el radio con el tope de la búsqueda (`max_radius_factor` = 5).
- **wallReview**: no reproduje qué dice `reviewWall` con pilas en el modelo (estado `embedded`, `OUTSIDE_MASS_TEXT`); B emite `reinforcement_outside_mass`.

## 10. Archivos

| Archivo | Qué es |
|---|---|
| `t1_catalogo.py` (+ `t1_aisc.json`, `t1_vn_my.json`) | Tarea 1: AISC v16.0, C_v1, V_n, M_y |
| `t0_muros.py`, `gen_base.mjs`, `bridge/` (copia de `wallToSlope.ts`, `rows.ts`) | Paso 0: muros (incl. d4), informes y talud del puente sin pilas (puente real) |
| `walls/*.ogw.json`, `reports/*.report.json` | Muros berlineses y su informe (`ogs wall`) |
| `lib_x34.py` | Utilidades: V_n/M_y, construcción de la pila, `ogs analyze` |
| `t3_pilas.py` → `t3_resultados.json`, `t3_salida.txt` | Tarea 3: 4 muros × 9 variantes |
| `t3b_sd.py` → `t3b_sd.json` | S/D > 8 y aviso del motor |
| `t4_oraculo.py [n]`, `t4b_aislamiento.py`, `t4c_gobierno.py` | Tarea 4: cSlope, aislamiento de la discretización, qué gobierna |
| `t5_identidades.py` → `t5_resultados.json` | Tarea 5 |
| `t6_dominio.py`, `t6b_resolucion.py`, `t6c_metodos.py` | Tarea 6 |
| `exp_tw.patch` | Parche (`diff -ru` de `crates/`) con `web_thickness` y `profile_web_thickness`: experimento de la tarea 2 |
| `modelos/*.ogs.json` | Cada modelo (`*_base` = puente actual; `*_A_…`, `*_B_…`, `*_C_…`; `*_espejo`) |
| `gen_informe.py` | Genera este informe a partir de los JSON |

Orden de reproducción: `t1_catalogo.py` (venv de cSlope por `openpyxl`; baja el xlsx a `aisc_v16_deldot.xlsx` antes) → `t0_muros.py` (regenera los 4 modelos base idénticos) → `t3_pilas.py` → `t4_*` (venv de cSlope) → `t5` → `t6*` → `gen_informe.py`. Python siempre con `env -u PYTHONPATH -u PYTHONHOME`.
