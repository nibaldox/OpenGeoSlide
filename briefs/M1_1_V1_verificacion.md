# Brief M1-1 V1: verificación (conversor, importador, batería M1 y casos)

Escritor: **Sonnet**. Lee primero `briefs/M1_1_comun.md`: sus reglas valen aquí.

## Objetivo

Dejar lista la verificación de M1: el conversor y el importador con las leyes nuevas, la batería diferencial M1 contra
cSlope (≥ 24 checks), los casos de referencia de E18a con su fuente y su tolerancia, V100 promovido y el ejemplo de
minería.

Tu trabajo tiene **dos fases**:
- **Fase A**, sin el motor nuevo: conversor, importador, cifras del oráculo, archivos de caso, ejemplo y tests de las
  herramientas.
- **Fase B**, con el motor de E1 y E2 integrado: correr ogs sobre todo y aplicar los criterios.

## Contexto

- Worktree `~/archivos/opengeoslide-wt/m1-v1`, rama `m1-v1`, creada desde `m1-integracion`.
- **Contrato:** F8.13, F8.14 (G4 y G5), E18a §4 y §5, y F8.2 a F8.6 para las leyes.
- **Referencias:**
  - X40 completo (el corpus, la política de tolerancia y los sintéticos I-1 a I-10, con sus scripts en `$TMPDIR/m1-x40/`);
  - X39 §5 (los tres juegos de Barton-Bandis del oráculo; scripts en `$TMPDIR/m1-x39/`);
  - X43 §2.2 (la geometría de *Compound*; scripts en `$TMPDIR/m1-x43/`);
  - X44 §1 y §3 (RocPlane 1.1; modelos en `$TMPDIR/m1-x44/models/`).
- **Patrón a seguir:** la batería F3B (`verification/differential/build_f3b.py`, `f3b_oracle.py`, `cases_f3b/`,
  `test_f3b.py` y su bloque en `run.py` con `--require-f3b`), y el importador con sus tests.
- **El motor para la fase B:** `$TMPDIR/m1-coord/ogs-m1-1/ogs`, un CLI con E1 y E2 integrados que el coordinador deja
  ahí. Si no existe cuando llegues a la fase B, detente y reporta «fase A lista», con lo que falte. El coordinador te
  retoma.

## Archivos

**Tuyos:**
- `verification/harness/to_cslope.py` y `test_to_cslope.py`: las conversiones de F8.13 y sus tests;
- `verification/tools/import_cslope.py` y `test_import_cslope.py`: `shear-normal` y `anisotropic-function`/`anisotropy`
  al formato v0.8, y V100 sin exclusión;
- `verification/differential/`:
  - `build_m1.py`, `m1_oracle.py`, `cases_m1/**` y `test_m1.py`;
  - el bloque M1 de `run.py` con `--require-m1`, sin cambiar los bloques anteriores ni su salida;
  - la sección M1 de `README.md`;
- `verification/cases/**`: V100 y los casos de E18a §4 (RocPlane R0, R1 y sus dos controles; *Compound*, talud
  izquierdo y derecho), con su fuente, tolerancia y criterio, y `verification/cases/INDEX.md` regenerado por el
  importador;
- `examples/`: un ejemplo nuevo, `rajo_estratificado.ogs.json`. Es un rajo con macizo Hoek-Brown y estratificación
  Barton-Bandis que buza hacia fuera del talud, más una familia Mohr-Coulomb, y sirve de demostración. Si un test de la
  web lista los ejemplos, lo reportas: el selector de la web es de W-A;
- `docs/tools/validar_ejemplos.py`: el esquema por defecto pasa al 0.8 (E18c §5). También el mensaje de versiones de
  `verification/harness/to_cslope.py:1284`.

**Protegidos:** `crates/**`, `apps/web/**`, `schema/**`, `briefs/**`, `docs/**` salvo `docs/tools/validar_ejemplos.py`,
`verification/tools/identity_vs_baseline.py` (es de M1-0E) y `CHANGELOG.md`.

## Qué hacer

### Fase A

1. **Conversor** (F8.13):
   - `anisotropy`;
   - `shear_normal`;
   - `barton_bandis` muestreado: (0, 0) más 200 puntos logarítmicos entre 10⁻⁶·JCS y 2·JCS. Mide el error del
     muestreo contra la fórmula, como X43 §5.1, y si hace falta afínalo y decláralo;
   - la junta con escalón, si cumple la condición de F8.13, con la conversión de marco y el pliegue de 180°;
   - lo que no tenga conversión se rechaza con un mensaje.

   Cada conversión lleva un test con un modelo a mano.
2. **Importador:** V100 entra a `verification/cases` con `shear_normal` y sus 4 checks, con la política del corpus
   (X40 §1.3).
3. **Batería M1** (`cases_m1/`), con al menos 24 checks, fijos y de búsqueda:
   - la moduladora en Mohr-Coulomb, no drenado y SHANSEP. Una base son los modelos de X38 §3.4 y X40 I-3 a I-7;
     agrega dos sobre ACADS 1(a) y uno sobre un caso de SHANSEP;
   - la curva: X40 I-8 e I-9 y V100;
   - Barton-Bandis muestreado: los tres juegos de X39 §5;
   - la junta con escalón: al menos tres, con la junta a favor y en contra del talud.

   `m1_oracle.py` escribe `cases_m1/oracle.json` con cslope 0.1.0 y el conversor, y se reproduce sin diferencias.
4. **Casos de E18a §4:**
   - **RocPlane R0 y R1:** R0 con `ru` calculado a precisión completa, y anota el cálculo. Los dos controles de R1.
     Tolerancia 1e-6 frente al publicado, y 1e-9 en los controles frente al modelo de un solo material de la v0.6.0;
   - ***Compound*:** dos modelos, uno por talud, con la geometría de X43 §2.2, Morgenstern-Price y la búsqueda no
     circular con `global`. Criterio de un lado, tolerancia 3,45 %, y la nota de investigar si FS < 0,9·publicado.
5. **El ejemplo de minería**, validado contra el esquema 0.8 (`docs/tools/validar_ejemplos.py`).

### Fase B (con `$TMPDIR/m1-coord/ogs-m1-1/ogs`)

6. Corre el harness y la batería con ese CLI. Reporta cada check con su FS, el del oráculo o el publicado, la
   desviación y si pasa:
   - el harness sobre `verification/cases`, con V100 y los casos de E18a;
   - `run.py` con todos los `--require-*`, también `--require-m1`.

   Si algún check no pasa, **no cambies su tolerancia**. Lo dejas retenido con su causa y lo reportas.
7. `pytest -q verification` en verde, con ese CLI en `OGS_BIN`.

## Gates

- **Fase A:** `pytest -q verification` (con `OGS_BIN=$TMPDIR/m1-base/ogs`; los tests M1 que necesitan el motor nuevo se
  saltan con un motivo explícito), la reproducción de `oracle.json` y `validar_ejemplos.py` con el esquema 0.8.
- **Fase B:** los de la fase A con el CLI nuevo, más el harness y `run.py` completos.
