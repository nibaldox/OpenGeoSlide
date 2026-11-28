# Brief M1-2 D1: `docs/formato-ogs-json.md`, la sección v0.8

Responde en **español neutro, sin voseo**. Eres el escritor D1 de la ola M1-2 de OpenGeoSlide (bloque M1, formato v0.8,
que saldrá como versión 0.7.0). Escribes **documentación con cifras medidas por ti con el binario**, no estimadas. No
tocas código.

## Dónde trabajas

- Worktree: `<repo>-wt/m1-d1`, rama `m1-d1`, creada desde `m1-integracion`. La ruta absoluta te la da el coordinador.
- **Un solo archivo es tuyo: `docs/formato-ogs-json.md`.** No edites ningún otro. Si crees que otro archivo debe
  cambiar, dilo en el informe.
- El binario v0.8 ya está compilado: `OGS=$TMPDIR/m1-coord/ogs-m1-1/ogs`. No compiles nada.
- Python siempre con `env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema python …`.
- Reglas de git: commits pequeños, `git add docs/formato-ogs-json.md` (ruta explícita), sin push, sin tags, sin tocar
  `main` ni `m1-integracion`. No escribas rutas del home en el archivo.

## Fuentes (no inventes reglas, mensajes ni cifras)

- **Contrato:** `briefs/07_CONTRATOS_M1.md`. Lee F8.0 a F8.10 completos y las enmiendas E18a a E18j, que mandan sobre el
  texto original.
- **Esquema:** `schema/ogs-0.8.schema.json`.
- **Mensajes exactos de rechazo:** los que imprime `$OGS analyze <archivo>`. Cítalos copiando la salida real.
- **Textos ya escritos para el usuario**, para usar los mismos términos: `apps/web/src/onboarding/helpContent.ts` (las
  entradas `barton-bandis`, `shear-normal-curve`, `anisotropy-modulator`, `joints` y `residual-strength`).
- **Modelos que ya corren**, para armar tus ejemplos:
  - `examples/rajo_estratificado.ogs.json`;
  - `verification/cases/V100.json`, `ROCPLANE-R0.json`, `ROCPLANE-R1.json` y `COMPOUND-D.json` (el modelo está en la
    clave `model`);
  - `crates/ogs-core/tests/data/m1_nonlinear/` y los modelos en línea de `crates/ogs-core/tests/m1_joints.rs`.
- **Precedente de estilo:** en el mismo archivo, las secciones «v0.7: búsqueda global no circular» y «Hoek-Brown,
  SHANSEP y búsqueda no circular (v0.6)». Sigue su estructura y su tono.

## Cómo se validan tus ejemplos (compuerta obligatoria)

Cada bloque `json` que agregues lleva justo antes un comentario `<!-- ogs-ejemplo … -->` o `<!-- ogs-fragmento … -->`.
La sintaxis está en la cabecera de `docs/tools/validar_ejemplos.py`: léela antes de escribir. Se valida con:

```sh
env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema \
  python docs/tools/validar_ejemplos.py --ogs $OGS
```

- Hoy imprime «15 ejemplos y 118 fragmentos» y «OK». Al terminar debe imprimir más ejemplos y fragmentos, y «OK».
- Cada FS que cites sale de correr `$OGS analyze` sobre el ejemplo, y va en `fos=` a 4 decimales.
- Corre el validador después de cada subsección, no solo al final.

## Tareas

### 1. La cabecera del documento (líneas 1 a 60)

1. El título pasa a «(v0.1 a v0.8)» y el texto a «ocho versiones».
2. Agrega a la tabla la fila `"0.8"`: materiales **Barton-Bandis** y **curva τ–σ′n**, **moduladora de anisotropía**,
   **familias de juntas** y **resistencia residual** (`analysis.strength_state`), con su esquema
   `schema/ogs-0.8.schema.json`.
3. La frase que dice qué esquema acepta todas las versiones pasa a `ogs-0.8.schema.json` y «las ocho versiones».
4. Agrega un párrafo en la cita de publicación: «**La v0.8 se publica con la 0.7.0.** La 0.6.0 llega hasta el formato
   v0.7 y no lee los campos de la v0.8», con un enlace a la sección nueva. Enlaza el registro de cambios como
   `../CHANGELOG.md`, sin ancla: la fecha la pone el coordinador.
5. Agrega la viñeta de identidad: «Un modelo sin campos v0.8 da la misma salida, byte a byte, que la 0.6.0, con la
   versión del motor normalizada: 0 diferencias en 228 modelos de `verification/`; los 4 modelos con campos v0.8 se
   saltan, porque el binario base no lee esa versión». Vale también con `"version": "0.8"` declarada.
6. En la viñeta de las puertas de versión, agrega qué exige `"0.8"` (F8.1): los `model` `barton_bandis` y
   `shear_normal`, los campos `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints` y `residual` de un
   material, y `analysis.strength_state`.
7. Donde el texto diga «las siete versiones», corrige a ocho solo si la frase sigue siendo cierta.

### 2. «Compuerta de versión»

Agrega la v0.8 con el orden exacto de F8.1 y E18b: la puerta recorre los materiales en orden, y en cada uno mira
primero `model` y después los campos, en el orden de la lista; al final, `analysis.strength_state`. Da el mensaje exacto
(`InvalidModel: <campo> requiere version "0.8"`), copiado de la salida de `$OGS`. Un `null` cuenta como ausente.

### 3. La sección nueva: `## v0.8: resistencia de roca y discontinuidades`

Va después de la sección «v0.7: búsqueda global no circular» completa y antes de «Qué valida el esquema y qué solo el
motor». Subsecciones, en este orden:

1. **Introducción y «Versión mínima 0.8».** Las cinco capacidades en una lista corta. Qué exige `"0.8"`, el mensaje con
   una versión menor y un fragmento que lo pruebe. La web guarda `"0.8"` solo si el modelo tiene alguno de esos campos.
2. **Material Barton-Bandis** (`"model": "barton_bandis"`), según F8.2:
   - los campos `phi_r` en `(0, 70)` grados, `jrc` en `[0, 20]` y `jcs` > 0, en la unidad de esfuerzo del modelo (kPa en
     SI, psf en imperial); los opcionales y los prohibidos;
   - la ley, con sus tres reglas: sin resistencia en tracción (σ′n ≤ 0), el término de rugosidad nulo desde σ′n ≥ JCS, y
     el tope de 70° para el ángulo total;
   - un **ejemplo ejecutable** con su FS;
   - fragmentos de rechazo: `jrc` fuera de rango, `phi_r` fuera de rango, `jcs` ≤ 0 y un campo prohibido (`cohesion`).
3. **Material curva τ–σ′n** (`"model": "shear_normal"`), según F8.3:
   - `strength_curve`, de 2 a 100 pares `[σ′n, τ]`, con σ′n ≥ 0 estrictamente creciente y τ ≥ 0;
   - interpolación lineal; fuera del rango se extiende el primer o el último tramo, con la nota
     `shear_normal_extrapolated`;
   - en tracción, τ = max(0, τ(0)) sin fricción;
   - un **ejemplo ejecutable** (puedes partir de `V100.json`) y fragmentos de rechazo: 1 solo punto, σ′n no creciente y
     τ negativo.
4. **Moduladora de anisotropía** (`anisotropy`), según F8.4 y F8.0:
   - dónde se admite (`mohr_coulomb`, `undrained` y `shansep`) y la forma, de 2 a 50 pares `[α°, f]`;
   - **α en el marco del deslizamiento:** positiva donde la base baja en el sentido del deslizamiento (hacia el
     escarpe) y negativa hacia el pie. No depende de `slope.direction`, y en el espejo de un modelo **no** se refleja;
   - el efecto: multiplica c y el ángulo φ en grados (no tan φ), o Su;
   - un **ejemplo ejecutable** y fragmentos de rechazo: α fuera de `[−90, 90]`, α no creciente, f < 0, y la moduladora
     sobre `hoek_brown`.
5. **Familias de juntas** (`joints`), según F8.5:
   - dónde se admiten (`mohr_coulomb` y `hoek_brown`), de 1 a 4 familias, y los campos `dip`, `dip_direction`, `a`, `b`
     y `strength` con sus tres leyes;
   - **el buzamiento en el marco del modelo:** `"right"` baja hacia +x y `"left"` hacia −x. En el espejo de un modelo,
     el sentido **sí** se refleja;
   - δ, el ángulo agudo entre la base de la dovela y la junta; gobierna la familia de menor δ y, en un empate, la de
     menor índice;
   - el peso de la roca t: 0 si δ ≤ a, 1 si δ ≥ b y lineal en el medio; con a = b hay un escalón;
   - **una figura en texto** (un bloque de código con un dibujo ASCII) que muestre a la vez las dos convenciones: una
     junta `right` con su `dip`, la base de una dovela, δ, y la α de la moduladora con su signo. Agrega debajo una
     tabla de tres o cuatro bases con sus números: θb, `dip` y sentido, δ, y con a y b dados, t;
   - **el aviso de E18g:** con un escalón (a = b), el FS depende de la partición en dovelas, del orden del 1 % al 2 %
     con 50 dovelas; se recomienda a < b o 100 dovelas o más;
   - un **ejemplo ejecutable**: `examples/rajo_estratificado.ogs.json` tal cual o recortado, con su FS (el coordinador
     midió Bishop 1,0227 y Spencer 1,0241 con el archivo completo; confírmalo);
   - fragmentos de rechazo: 5 familias, `a > b`, `dip` fuera de `[0, 90]`, falta `dip_direction`, juntas sobre
     `undrained`, y `joints` junto con `anisotropy`.
6. **Pico y residual** (`residual` y `analysis.strength_state`), según F8.6:
   - dónde va `residual` y sus reglas (c_r ≤ c y φ_r ≤ φ);
   - `strength_state`: `"peak"` (por defecto) o `"residual"`;
   - con `"residual"`: toda ley Mohr-Coulomb, de material o de junta, debe traer su `residual`; Barton-Bandis toma
     JRC = 0; `undrained`, `hoek_brown`, `shansep` y `shear_normal` conservan su resistencia de pico;
   - un **ejemplo ejecutable** con los dos estados (el segundo como fragmento con `ruta=analysis.strength_state`) y sus
     dos FS, y un fragmento de rechazo: `"residual"` con un material sin `residual`.
7. **El lazo de σ′n** (F8.8), en un párrafo: qué leyes entran, la primera pasada, el promedio 0,5, la tolerancia 1e-6
   y el máximo de 50 pasadas. Enlaza la explicación del lazo de Hoek-Brown de la sección v0.6 en vez de repetirla.
8. **La salida** (F8.10): `strength.passes` y las entradas nuevas de `strength.slices` (`barton_bandis`,
   `shear_normal`, `joint` con `joint` y `rock_fraction`, `anisotropy` con `factor`, y el `factor` opcional de
   `shansep`). Muestra un recorte **real** de la salida de uno de tus ejemplos.
9. **Avisos y estados nuevos**, en una tabla: `nonlinear_not_converged`, `nonlinear_tension` y
   `shear_normal_extrapolated`, con cuándo sale cada uno.
10. **Combinaciones no admitidas** (F8.7 y F8.0 «Se posponen»), en una lista corta, con un enlace a
    `limitaciones.md`. Incluye que la grieta de profundidad `"auto"` y los pilotes de Ito-Matsui no admiten
    `barton_bandis` ni `shear_normal`, con el mensaje exacto que imprime el motor (E18b).
11. **Una limitación con enlace:** Spencer puede terminar en `not_converged` con el aviso `no_lambda_root` cuando la
    superficie sale muy cerca del pie y una dovela delgada de Barton-Bandis o de Hoek-Brown queda con σ′n casi nulo
    (E18i). Bishop y Morgenstern-Price convergen. No expliques más: enlaza `limitaciones.md`.

### 4. «Qué valida el esquema y qué solo el motor» y «Cómo se validan los ejemplos»

- Agrega la viñeta de la v0.8: qué valida el esquema (rangos, campos requeridos y prohibidos por `model`, la puerta de
  versión) y qué valida **solo el motor**. Compruébalo con fragmentos: para cada regla, mira si el esquema la acepta o
  la rechaza (`esquema=acepta|rechaza`) y escribe lo que mediste. Candidatas a «solo el motor»: σ′n y α estrictamente
  crecientes, `a ≤ b`, c_r ≤ c y φ_r ≤ φ, y la obligación de `residual` con `strength_state: "residual"`.
- En «Cómo se validan los ejemplos», el esquema pasa a `ogs-0.8.schema.json`.

## Qué no haces

- No cambias `docs/tools/validar_ejemplos.py`. Si te falta una comprobación (por ejemplo, `ley=` para una ley nueva),
  usa `fos=`, `estado=` y `avisos=`, y pídela en el informe.
- No renombras títulos existentes: otros documentos enlazan sus anclas.
- No escribes el CHANGELOG ni tocas `limitaciones.md`, `verificacion.md` o el README: son de otros escritores.

## Regla de parada

Si un ejemplo no corre como dice el contrato (un rechazo con otro mensaje, un FS que no converge, una regla que el
motor no aplica), **no lo escondas ni cambies el contrato**: deja el ejemplo fuera, y repórtalo con el archivo, el
comando y la salida.

## Informe final (corto)

1. La salida final del validador (la línea de conteo y «OK»).
2. La lista de ejemplos nuevos con su FS.
3. Qué reglas resultaron «solo el motor».
4. Lo que no pudiste documentar y por qué.
5. Los commits (`git log --oneline m1-integracion..HEAD`).
