# Brief M1-2 D2: `docs/limitaciones.md` y `README.md`

Responde en **español neutro, sin voseo**. Eres el escritor D2 de la ola M1-2 de OpenGeoSlide (bloque M1, formato v0.8,
que saldrá como versión 0.7.0). Escribes documentación. No tocas código.

## Dónde trabajas

- Worktree: `<repo>-wt/m1-d2`, rama `m1-d2`, creada desde `m1-integracion`. La ruta absoluta te la da el coordinador.
- **Tus archivos son dos: `docs/limitaciones.md` y `README.md`.** No edites ningún otro.
- El binario v0.8 ya está compilado: `OGS=$TMPDIR/m1-coord/ogs-m1-1/ogs`. No compiles nada.
- Reglas de git: commits pequeños, `git add <ruta>` explícita, sin push, sin tags, sin tocar `main` ni
  `m1-integracion`. No escribas rutas del home en los archivos.

## Fuentes (no inventes reglas ni cifras)

- **Cifras:** `briefs/M1_2_cifras.md`. Toda cifra que escribas sale de ahí o de un comando que tú corras y cites.
- **Contrato:** `briefs/07_CONTRATOS_M1.md`: F8.0 (qué se decidió y qué se pospone), F8.2 a F8.8, F8.12 y las
  enmiendas E18a a E18j, que mandan sobre el texto original.
- **Textos ya escritos para el usuario:** `apps/web/src/onboarding/helpContent.ts`, las entradas `barton-bandis`,
  `shear-normal-curve`, `anisotropy-modulator`, `joints` y `residual-strength`, y la lista `LIMITATIONS`. Usa los
  mismos términos.
- **Retenidos y pendientes:** `verification/pending/INDEX.md`, `verification/pending/M1/` y
  `verification/differential/cases_m1/hold.json`.
- **Precedente de estilo:** en `docs/limitaciones.md`, la sección «Búsqueda global no circular (formato v0.7): qué
  hace y qué no», y en el README, cómo quedó descrito el bloque CM.

## Tareas en `docs/limitaciones.md`

1. **Párrafo inicial.** Agrega el bloque M1: formato v0.8, que se publica con la 0.7.0, el contrato
   `briefs/07_CONTRATOS_M1.md` y sus enmiendas E18a a E18j.
2. **«Alcance: lo que la versión actual no hace».**
   - La viñeta «Cuatro modelos de resistencia» pasa a seis: agrega **Barton-Bandis** y la **curva τ–σ′n** (v0.8).
   - Agrega una viñeta **«Resistencia de macizos rocosos, con límites» (formato v0.8)**: moduladora de anisotropía,
     hasta 4 familias de juntas por material y resistencia residual, con un resumen de dos o tres límites y un enlace a
     la sección nueva.
3. **Sección nueva `## Resistencia de roca y discontinuidades (formato v0.8): qué hace y qué no`**, después de la
   sección de la v0.7 y antes de «Web: lo que se corrigió en el bloque CM y lo que sigue abierto». Subsecciones:
   1. **Lo que se pospone**, con su motivo en una línea cada uno (F8.0 «Se posponen»):
      - *Power Curve*, la escala JRCn y JCSn, y el *spline* de la curva;
      - la regla «peor caso» entre varias juntas: hoy gobierna la más cercana;
      - SMALM;
      - juntas sobre `undrained`, `shansep`, `barton_bandis` o `shear_normal`;
      - moduladora sobre `hoek_brown`, `barton_bandis` o `shear_normal`;
      - la residual de `undrained`, `hoek_brown`, `shansep` y `shear_normal`.
   2. **Dónde no actúan las juntas ni la moduladora** (F8.0, D-X41-3): las caras entre dovelas, la profundidad
      automática de la grieta, el ordenamiento ρ de la búsqueda global y los pilotes usan la ley de la matriz.
   3. **Juntas con escalón (a = b): el FS depende de las dovelas** (E18g). Explica la causa con la dovela del borde
      de la ventana, da la tabla de 200 dovelas de `M1_2_cifras.md` y la recomendación: a < b, o 100 dovelas o más.
   4. **Spencer con una dovela de σ′n casi nulo junto al pie** (E18i). Explica el caso M1-BB-02 con sus cifras, por
      qué la admisibilidad m_α no se relaja, y qué hacer: usar Bishop o Morgenstern-Price, o la búsqueda. Di que vale
      también para Hoek-Brown.
   5. **Barton-Bandis y la curva en tracción.** Con σ′n ≤ 0, Barton-Bandis no resiste y la curva da
      τ = max(0, τ(0)) sin fricción, con el aviso `nonlinear_tension`. cSlope deja cohesión en ese tramo, así que ogs
      es más conservador (F8.3).
   6. **La curva extrapolada.** Fuera del último punto se extiende el último tramo, con el aviso
      `shear_normal_extrapolated`. El resultado depende de ese tramo: conviene que la curva cubra el σ′n del modelo.
   7. **La residual es parcial** (F8.6). Solo Mohr-Coulomb, en material o en junta, y Barton-Bandis (JRC = 0) cambian
      con `strength_state: "residual"`. Los demás modelos conservan el pico.
   8. **Janbu corregido con juntas** (F8.8): la clase `b₁` se decide con los (c, tan φ) finales por dovela, y una junta
      con c = 0 puede cambiar la clase del bloque.
   9. **La moduladora multiplica el ángulo φ, no tan φ** (F8.0), como cSlope y SLOPE/W. Con otra convención, el FS
      cambia.
   10. **Las dos convenciones de ángulo** (F8.0), en dos líneas, con un enlace a
       `formato-ogs-json.md#v08-resistencia-de-roca-y-discontinuidades`.
   11. **Verificación con límites:**
       - Barton-Bandis no existe en cSlope y se compara muestreado (≤ 0,016 %);
       - COMPOUND-I está en `verification/pending/M1/`, con ogs a −5,8 % del publicado, del lado conservador (E18f);
       - la causa de esa diferencia es una hipótesis, no un hecho comprobado: dilo así.
4. **«Lo que sigue fuera tras el bloque CM».** No la reescribas. Agrega al final una línea que remita a la sección
   nueva para lo que queda fuera tras el bloque M1, y corrige el conteo de checks retenidos **solo si**
   `verification/pending/INDEX.md` trae otro; cita el número que leas ahí.

## Tareas en `README.md`

1. **«Qué es».** Agrega las capacidades de la v0.8, con el mismo nivel de detalle que las demás: Barton-Bandis, la
   curva τ–σ′n, la moduladora de anisotropía, las familias de juntas y la resistencia residual.
2. **«Verificación».** Actualiza las cifras con `M1_2_cifras.md`: el número de casos y de checks publicados, la batería
   M1 (65 de 66) y los casos nuevos (V100, RocPlane y *Compound*).
3. **«Limitaciones conocidas».** Agrega de tres a cinco viñetas del bloque M1, las más importantes para quien firma un
   informe: el escalón de las juntas, Spencer junto al pie, la residual parcial y lo que se pospone. Enlaza la sección
   nueva de `limitaciones.md`.
4. **«In English».** Si esa sección lista capacidades o cifras, actualízala igual.
5. **No cambies** la versión que anuncia el README (0.6.0), ni las insignias, ni las capturas: eso lo hace el
   coordinador en el commit de la versión.

## Compuerta

- Cada enlace interno que agregues debe apuntar a un título que exista. Compruébalo con `grep -n '^## \|^### '` sobre
  el archivo de destino. GitHub arma el ancla con el título en minúsculas, sin signos de puntuación y con guiones en
  vez de espacios.
- `git diff --stat m1-integracion..HEAD` debe mostrar solo tus dos archivos.
- `grep -c '/home/' docs/limitaciones.md README.md` debe dar 0 en lo que agregaste.

## Regla de parada

Si una fuente contradice a otra (el contrato y `M1_2_cifras.md`, o la ayuda de la web y el contrato), no elijas: deja
ese punto sin escribir y repórtalo con las dos citas.

## Informe final (corto)

1. Los títulos que agregaste, con su número de línea.
2. Los enlaces que comprobaste.
3. Las contradicciones o los datos que faltaron.
4. Los commits (`git log --oneline m1-integracion..HEAD`).
