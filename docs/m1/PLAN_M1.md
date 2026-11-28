# Plan del bloque M1: resistencia de roca y discontinuidades

Plan del coordinador, escrito el 2026-11-28 sobre `main` `45b7e2e` (v0.6.0 publicada). Rama de integración
`m1-integracion`, worktree `~/archivos/opengeoslide-wt/m1-int`.

## 0. Por qué este bloque

Con la v0.6.0 se completó el MVP, la fase 1 de la hoja de ruta (`docs/propuesta.md` §6). Solo queda abierta la medición
humana de la compuerta «primer FS en menos de 5 minutos», que depende del usuario (`docs/cm/CIERRE_CM.md` §3).

La fase siguiente es la **2, Minería**. Trae ocho familias de capacidades, así que se divide en tres bloques, cada uno
con su versión del formato y su versión del programa:

| Bloque | Contenido | Formato | Versión |
|---|---|---|---|
| **M1** (este) | Anisotropía y juntas ubicuas, Barton-Bandis, curva τ–σ′n del usuario, pico y residual | v0.8 | 0.7.0 |
| M2 | Monte Carlo y LHS, PoF y β, Taylor como control, distribuciones y correlación c–φ | v0.9 | 0.8.0 |
| M3 | Perfiles Read & Stacey, GISTM, Sernageomin y EC7; varios escenarios por corrida; factores parciales; informe DOCX; retroanálisis | v0.10 | 0.9.0 |
| Cierre | Los 3 casos reales anonimizados de la compuerta de la fase | — | — |

Las versiones son propuestas; el usuario elige el número al publicar.

M1 va primero porque M3 necesita la resistencia residual y la PoF, y porque el costo del Monte Carlo de M2 se mide
mejor sobre el conjunto final de materiales. Los «soportes» de la fase (pernos, cables, geosintéticos) ya existen
desde el formato v0.4: anclajes con bulbo (`anchor` con `pullout.bond` y `bonded_length`), clavos, geosintéticos,
pilotes y tablestacas. Solo faltarían nombres o plantillas, que no son de M1.

### Lo que hay hoy y con qué se verifica

| Capacidad | En la v0.6.0 | Referencia que la puede verificar |
|---|---|---|
| Anisotropía por el ángulo de la base (función moduladora) | No existe | cSlope `anisotropic-function` corre como oráculo; el corpus no trae casos |
| Juntas ubicuas o estratificación (la resistencia de la junta cuando la base es casi paralela a ella) | No existe | Ni el corpus ni cSlope; casos de literatura (X40) e identidades |
| Barton-Bandis | No existe | cSlope `shear-normal` con la curva muestreada (diferencial); literatura |
| Curva τ–σ′n definida por el usuario | No existe | cSlope `shear-normal`; V100, hoy excluido por ese modelo |
| Pico y residual | No existe | Identidades (residual = pico); literatura |
| Anisotropía de Su (tablas por ángulo en `undrained`, SHANSEP) | No existe | cSlope `anisotropy`; candidata, la decide la exploración |

## 1. Decisiones

Son propuestas del coordinador y se pueden cambiar sin costo hasta que se congele el contrato.

- **D1, alcance.** M1 agrega leyes de resistencia que dependen del ángulo de la base o de σ′n, más el par pico y
  residual. La probabilidad es de M2; los criterios, los escenarios, el retroanálisis y el DOCX son de M3.
  - Barton-Bandis y la curva del usuario deberían reusar el lazo de σ′n de Hoek-Brown (`strength_loop.rs`). X39 y X41
    lo confirman.
  - **Prioridad si hay que recortar el bloque:** (1) juntas ubicuas y anisotropía, que es lo que más pide la minería;
    (2) la curva del usuario y Barton-Bandis; (3) pico y residual; (4) anisotropía de Su. Una capacidad que no pase
    sus compuertas sale del bloque, y las demás se publican sin ella.
- **D2, formato y versión.** Los campos nuevos van en el **formato v0.8** y exigen `"version": "0.8"`. El motor sigue
  aceptando de 0.1 a 0.7.
  - **Identidad:** un modelo sin campos nuevos da la misma salida, byte a byte, que la v0.6.0, con la versión
    normalizada. Una excepción se declara en `identity_exceptions.json` con su enmienda.
- **D3, convención de ángulos.** El ángulo de una junta o de la estratificación se da en el marco del modelo (x, y de
  la sección), con una sola convención que fija el contrato. X41 averigua si el motor refleja internamente los modelos
  que deslizan de derecha a izquierda; si lo hace, el ángulo se refleja con ellos.
  - **Compuerta de espejo:** un modelo y su reflejo, con el ángulo reflejado, dan el mismo FS.
- **D4, verificación por capacidad.** La cifra de la hoja de ruta (≥ 120 benchmarks) ya se cumple con 175 casos que no
  tocan esta fase, así que no prueba nada de M1. Cada capacidad nueva lleva sus propias compuertas:
  1. **Identidades** que la reducen a una ley existente: moduladora igual a 1 → Mohr-Coulomb; junta igual a la roca →
     la roca; JRC = 0 → Mohr-Coulomb con c = 0 y φr; una curva recta → Mohr-Coulomb; residual igual al pico → la
     misma salida.
  2. **Diferencial contra cSlope** donde el oráculo corre (`anisotropic-function`, `shear-normal` y Barton-Bandis
     muestreado como `shear-normal`), con los criterios E9b de la batería.
  3. **Casos publicados** donde existan: V100 y los de literatura que encuentre X40, con la política de tolerancias.
  4. **Espejo** (D3) e **invariancia SI ↔ imperial**.
- **D5, casos reales.** Se piden al usuario desde el inicio. No hacen falta para cerrar M1; sí para cerrar la fase. Si
  alguno tiene estratificación o juntas, entra en M1 como modelo diferencial y de demostración, anonimizado.
- **D6, ruteo de agentes** (elegido por el usuario para M1):

  | Rol | Agente | Modelo |
  |---|---|---|
  | Exploración, prototipos y tareas simples (ramas, worktrees, commits de briefs y hallazgos, limpieza) | Haiku | `anthropic` / `claude-haiku-5-5` |
  | Código: motor, web, verificación y documentación | Fable, Opus y Sonnet | `anthropic` / `claude-fable-5-2`, `anthropic` / `claude-opus-5-5` y `anthropic` / `claude-sonnet-5-5` |
  | Revisión adversarial | Antigravity | `agy`, Gemini |
  | Lente cruzada, si Antigravity no autentica | Terra, solo lectura | `openai-codex` / `gpt-6.1-terra` |
  | Plan, contrato, arbitraje, gates e integración | coordinador | Claude Opus |

  - Las rutas se comprobaron el 2026-11-28 con una respuesta real («OK»), también la de `agy`.
  - Las tareas de código se reparten entre Fable, Opus y Sonnet por propiedad de archivos; el contrato fija el reparto
    de cada ola. Cada corrida se anota en `$TMPDIR/m1-coord/escritores.jsonl` (tarea, agente, duración, commits,
    archivos, ediciones fuera de alcance, paradas y gates que reejecutó el coordinador), y el cierre del bloque trae
    la tabla comparativa.
  - Si una ruta se corta por cuota, la tarea pasa a otro de los tres escritores con una nota de relevo.

## 2. Olas

| Ola | Contenido | Agentes |
|---|---|---|
| MX | Exploración X38-X42 en paralelo | 5 × Haiku |
| XP | Segunda pasada: casos publicados para juntas y Barton-Bandis (X43 SLOPE/W, X44 falla plana de Hoek y Bray) | 2 × Haiku |
| M1-0 | Tipos, esquema 0.8, ganchos y tests RED | un escritor |
| M1-1 | Motor (leyes nuevas), verificación (casos, batería, oráculo) y web (panel de materiales, lienzo y salidas) | Fable, Opus y Sonnet, archivos disjuntos |
| M1-2 | Cierre: promoción de casos, documentación, cifras y regresión completa | Fable, Opus y Sonnet |
| RM1 | Revisión adversarial con dos lentes en un clon congelado, olas correctivas y revisión de cierre | Antigravity |
| Versión | Commit de versión, gates y la espera del «sube» del usuario | coordinador |

## 3. Reglas del bloque

- El contrato es `briefs/07_CONTRATOS_M1.md`, con las enmiendas **E18**. Lo escribe solo el coordinador, después de
  la exploración y los prototipos.
- Ningún escritor edita `CHANGELOG.md`; cada uno propone sus líneas en el informe.
- Cada escritor trabaja en su propio worktree, con su `CARGO_TARGET_DIR`, y no hace push.
- Línea base de identidad: el CLI de la v0.6.0 en `$TMPDIR/m1-base/ogs`. Si el scratch se poda, se recompila desde el
  tag `v0.6.0` en un worktree detached.
- Los exploradores escriben sus hallazgos en `$TMPDIR/m1-coord/exploracion/`. Un operador Haiku los commitea en
  `docs/m1/exploracion/` de la rama de integración.
- Ningún archivo versionado fuera de `briefs/` lleva la ruta absoluta del home.
- La publicación espera el «sube» explícito del usuario.

## 4. Herramientas

Scripts de las skills que usa el bloque. Antes de escribir un script de gates, de lentes o de regresión en scratch,
se relee esta lista.

- Gates: `~/.hermes/profiles/open-geoslide/skills/software-development/slope-stability-lem-engine/scripts/opengeoslide-gates.sh`.
- Cadena de versión: `.../slope-stability-lem-engine/scripts/opengeoslide-release-chain.sh`.
- Comparación de informes: `.../slope-stability-lem-engine/scripts/compare-reports.py`.
- Lentes de Antigravity: `~/.hermes/profiles/open-geoslide/skills/autonomous-ai-agents/antigravity/scripts/launch_lens.sh`.
- Regresión de la web en Chrome: `docs/fase3/iw/e2e/run_regression.sh`.

## 5. Preguntas abiertas para la exploración

1. ¿Cómo definen Slide2, SLOPE/W y cSlope la anisotropía y las juntas ubicuas: ecuaciones, parámetros, convención del
   ángulo y transición entre la junta y la roca? (X38)
2. ¿Cómo se definen Barton-Bandis y las curvas τ–σ′n en esos programas, y cómo tratan el pico y el residual en
   equilibrio límite? (X39)
3. ¿Qué casos publicados y qué corridas del oráculo verifican cada capacidad? (X40)
4. ¿Dónde se enganchan estas leyes en el motor, qué campos necesita el formato v0.8 y cómo se tratan los modelos
   reflejados? (X41)
5. ¿Qué cambia en la web, el wheel, el CLI y la documentación, y cómo se reparten las olas con archivos disjuntos?
   (X42)
