# RM1 · Revisión adversarial del bloque M1, «Resistencia de macizos rocosos» (lente {L})

Eres un revisor adversarial independiente. Revisa **solo en lectura** OpenGeoSlide en el clon congelado `{CLON}`
(commit `{SHA}`, rama `m1-integracion`). Responde en español neutro.

## Qué se cambió (desde v0.6.0, `45b7e2e`)

1. **Formato v0.8** (`schema/ogs-0.8.schema.json`) con cinco capacidades nuevas de resistencia:
   - el material `barton_bandis` (φr, JRC, JCS): τ = σ′n·tan(φr + JRC·log10(JCS/σ′n)), con un tope de 70°, el
     término de rugosidad nulo desde JCS, sin tracción y con la tangente cerrada para el lazo de σ′n (F8.2);
   - el material `shear_normal`, una curva τ–σ′n lineal por tramos de 2 a 100 puntos, con la regla de tangente de
     cSlope (F8.3);
   - la moduladora `anisotropy`, una tabla [α, f] que multiplica c y φ en grados (o Su), con α en el marco del
     deslizamiento, en `mohr_coulomb`, `undrained` y `shansep` (F8.4);
   - las juntas `joints`, de 1 a 4 familias por material Mohr-Coulomb o Hoek-Brown, con buzamiento, sentido, ventana
     A ≤ B y ley propia (Mohr-Coulomb, Barton-Bandis o curva):
     - gobierna la familia de menor δ;
     - la base combina la junta y la roca con un peso t de la roca (F8.5);
   - la resistencia `residual` y `analysis.strength_state` («peak» o «residual») (F8.6).
2. **Motor (`crates/ogs-core`):**
   - `joints.rs` y `nonlinear.rs`, que son nuevos;
   - `strength.rs` y `strength_loop.rs`, el lazo de punto fijo de σ′n, generalizado desde Hoek-Brown a toda ley no
     lineal;
   - `model.rs`, `report.rs` (`SliceStrength` con seis variantes) y la validación de la 0.8, con su orden de rechazos;
   - los avisos `nonlinear_tension` y `shear_normal_extrapolated`;
   - **identidad:** un documento v0.1 a v0.7, o uno 0.8 sin campos nuevos, da la salida de la v0.6.0 byte a byte.
3. **Web (`apps/web`):**
   - los paneles de materiales y de análisis de la v0.8, con gráficos, tablas de puntos y validación local con los
     mensajes del motor;
   - las unidades SI e imperial;
   - el lienzo: achurado de juntas por familia, leyenda y bases gobernadas por una junta;
   - el informe PDF, el CSV de dovelas y los avisos;
   - la ayuda;
   - el ejemplo de demostración `rajo_estratificado`;
   - Diagnósticos, que lleva el foco a los campos nuevos.
4. **Verificación:**
   - el conversor `verification/harness/to_cslope.py`, con las leyes v0.8 (Barton-Bandis muestreado);
   - la batería diferencial M1 (`verification/differential/cases_m1/`, 66 checks contra cSlope);
   - los casos publicados V100 y V100-nc, RocPlane R0 y R1 con dos controles, y *Compound* izquierdo (en
     `verification/pending/M1/`) y derecho.

**Documentos normativos en el clon:**
- `briefs/07_CONTRATOS_M1.md`, de F8.0 a F8.15 más las enmiendas E18a a E18k, que **mandan sobre el texto original**;
- `briefs/M1_1_*.md` y `briefs/M1_2_*.md` (la documentación, con sus cifras medidas);
- `docs/m1/PLAN_M1.md`;
- la exploración `docs/m1/exploracion/X38.md` a `X44.md`.

**Para ver los cambios:** `git -C {CLON} diff 45b7e2e..{SHA} -- <ruta>`.

**Verificación declarada por el equipo, que debes atacar, no aceptar:**
- **Identidad:** 0 diferencias en 228 modelos contra la v0.6.0, también con el formato declarado como 0.8.
- **Contra cSlope 0.1.0:**
  - V100 en el círculo y la polilínea críticos, a ≤ 0,02 %;
  - la batería M1, con 65 de 66 checks en criterio E9b;
  - el único retenido es M1-BB-02 con Spencer en el círculo fijo, por la admisibilidad E11b (E18i).
- **Juntas con escalón (A = B):** se comparan con 200 dovelas, porque con 50 el FS depende de la partición (E18g; las
  cifras vigentes son las de E18k §1).
- **M1-CUR-02, una curva con meseta:** la búsqueda por malla de los dos motores es sensible a la malla, del orden de
  ±1 %; el mínimo de cada motor entre 20³ y 60³ coincide a +0,007 % (E18k §2).
- **Los casos publicados:**
  - RocPlane R0 y R1, a ≤ 1,6e-8 del valor publicado;
  - la dovela 7 de *Compound*: τ = 74,989, frente a 74,987 ± 0,01;
  - *Compound* derecho: +2,5 %;
  - *Compound* izquierdo: −5,8 %, aceptado con un criterio de un lado (E18f).
- **El muestreo de Barton-Bandis del conversor** queda a ≤ 0,016 % de la fórmula.
- **Puertas:**
  - `cargo test -p ogs-core` con y sin `parallel`, con 925 pruebas;
  - la aceptación, con 376 checks;
  - `pytest verification`, con 1932 pruebas y 1 falla esperada estricta (el retenido);
  - vitest con el motor nuevo, con 6049 pruebas;
  - la regresión e2e de Chrome, con 66 guiones, OK=1780 y FAIL=0;
  - el validador de la documentación (`docs/tools/validar_ejemplos.py`), con 20 ejemplos y 158 fragmentos;
  - el determinismo serie y paralelo, byte a byte.

## Entorno

- **El binario v0.8** está en `{BIN}`, y el de la v0.6.0 en `{BASE}`.
  - Para compilar o correr tests, usa `CARGO_TARGET_DIR={SCRATCH}/target`. Nunca compiles dentro del clon.
  - Python siempre con `env -u PYTHONPATH -u PYTHONHOME`.
  - El oráculo cSlope es `{ORACULO}`
    (`import cslope`, 0.1.0), con el conversor `verification/harness/to_cslope.py`. Su código fuente, MIT, está en
    `{CSLOPE}`.
- **La web** ya está construida en `{CLON}/apps/web/dist`, con el WASM v0.8.
  - Sírvela con `python3 -m http.server {PUERTO} --bind 127.0.0.1 -d {CLON}/apps/web/dist` y mata el servidor por PID al
    terminar.
  - `playwright-core` y `axe-core` están en `{Q}/node_modules`;
    Chrome, en `/usr/bin/google-chrome-stable` con `--no-sandbox`.
  - Antes de cargar la app, marca la guía como vista con `localStorage.setItem('ogs.onboarding.v1','seen')`. Luego
    espera a que `[data-testid="engine-banner"]` diga «ogs-core».
- **Tus scripts, modelos y registros** van solo en `{SCRATCH}/`.
  - Corre cada prueba **en primer plano, una a la vez y con `timeout`**. No dejes trabajos en segundo plano.
  - Escribe el informe en `{SCRATCH}/RM1_{L}.md` desde temprano, y complétalo a medida que avances.
- **No modifiques ningún archivo del clon.** Antes de terminar, comprueba que `git -C {CLON} status --porcelain` sigue
  vacío.

## Tu lente

{LENTE}

## Formato obligatorio del informe

1. **Primera línea:** `VEREDICTO: APTO`, `APTO CON CORRECCIONES` o `NO APTO`.
2. **Una tabla de hallazgos** con las columnas `ID | severidad (CRÍTICA/ALTA/MEDIA/BAJA) | archivo:línea | problema |
   por qué afecta | corrección propuesta | esfuerzo S/M/L`.
   - Usa los ids `RM1-{L}-01`, `RM1-{L}-02`…
   - Cada CRÍTICA o ALTA lleva su evidencia ejecutada: el modelo (en línea, completo) o el script, el comando y la
     salida, con las cifras exactas.
   - Lo que solo leíste en el código, sin ejecutarlo, va como MEDIA como máximo y marcado «[sin ejecutar]».
   - Si el defecto ya existía en la v0.6.0 (`{BASE}`), dilo.
3. **Notas de contrato:** dónde el código y el contrato no coinciden, y cuál de los dos te parece que está mal. Ataca
   también las decisiones de las enmiendas E18a a E18k, en particular E18f, E18g, E18i y E18k.
4. **El top 10**, por prioridad.
5. **La cobertura:** qué comprobaste en vivo, qué solo en el código y qué no revisaste.

Guarda el informe completo también en `{SCRATCH}/RM1_{L}.md`.

## Ejecución sin aprobación

No hay un plan previo que aprobar. Arma tu plan y **ejecútalo completo de una vez, sin pedir aprobación ni hacer
preguntas**: nadie va a responder. Si el tiempo no alcanza, prioriza los hallazgos de severidad alta con evidencia
ejecutada y termina **siempre** con el informe en el formato obligatorio.
