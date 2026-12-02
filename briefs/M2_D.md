# M2-D · Documentación del bloque M2 y el wheel de Python (Haiku, `high`)

Contrato: `briefs/09_CONTRATOS_M2.md` con E19a. Reglas comunes: `briefs/M2_ola1.md` (prefijo `M2-D:`).
Worktree `~/archivos/opengeoslide-wt/m2-d` (rama `m2-d`, base: `m2-integracion` con el motor, la verificación y el panel
integrados). No toques `crates/ogs-core`, `apps/web/src` ni `verification/prob` (son de otros; si ves un error, repórtalo).

Fuentes de cifras (no inventes ninguna; cada cifra que escribas sale de uno de estos archivos y lo citas en el informe):
`docs/m2/exploracion/X47-X50.md`, `docs/m2/contrato/c1/PROPUESTA.md`, `docs/m2/contrato/c2/FILAS.md` y
`REGLA_CONVERSION.md`, `verification/prob/INDEX.md`, y el informe `$TMPDIR/m2-coord/vprob/REPORT.md` (33 casos, 120 checks,
98/98 vinculantes, 7/22 informativos; corrida del coordinador con el motor integrado).

1. **`docs/formato-ogs-json.md`:** sección «v0.9: análisis probabilístico y sensibilidad» con el patrón de las secciones v0.6
   a v0.8: el bloque `analysis.probabilistic` campo por campo (variables y sus `target`, los diez parámetros, distribuciones,
   truncamiento, dominios, correlaciones, `reliability`, `sensitivity`), la regla «la media es el valor del modelo», la
   compuerta de versión, la salida `probabilistic` campo por campo y los códigos. Un ejemplo completo que **corra** con el
   CLI integrado (`$TMPDIR/m2-e2-target/release/ogs analyze`); pega la salida resumida.
2. **`docs/limitaciones.md`:** sección «Análisis probabilístico (formato v0.9): qué hace y qué no», con: lo pospuesto (F9.0,
   fuera de v0.9), el truncamiento con correlación frente a cSlope (E19a.4, con las cifras de `REGLA_CONVERSION.md`: β
   lognormal +0,03 a +0,32 en 5 de las 9 filas V062), que la PoF por conteo y la Φ(−β) no coinciden (las cifras del prototipo de X48: la fracción FS < 1 fue 2,4 a 3,7 veces menor que Φ(−β lognormal) con N = 10⁵),
   que `fixed_surface` no busca la superficie de cada muestra, el tope de 200 de `search_per_sample` en la web, la
   identidad nativo/WASM (F9.3), y la frase «No hay aleatoriedad» (búscala) reescrita: ahora hay muestreo, determinista con
   la semilla. Actualiza el párrafo de alcance del comienzo y el resumen de «Lo que queda fuera».
3. **`docs/verificacion.md` y `README.md`:** la pata probabilística (26 filas de cSlope, 3 modelos de minería con su
   variante, criterios de E19a.7, cómo correr `verification/prob/run.py`); en el README, una línea en capacidades y en
   limitaciones conocidas.
4. **Wheel `crates/ogs-py`:** el docstring de `analyze` menciona el bloque `analysis.probabilistic` y la versión "0.9";
   `crates/ogs-py/tests/test_v06.py:146` usa "0.9" como versión desconocida: cámbiala a "1.0" (como hicieron los tests de
   Rust y de la web); una prueba nueva `test_v09.py` que corra V101 con un bloque Taylor y compruebe β lognormal contra
   `docs/m2/contrato/ref/` (fila V101). Construye e instala el wheel como lo hace el repo (mira `crates/ogs-py/README` o
   el CI en `.github/workflows/`) en un venv de `$TMPDIR`, y corre su pytest completo.
5. **Puertas:** pytest del wheel verde; los ejemplos JSON de la documentación corren con el CLI integrado; sin rutas
   `/ho[m]e/`; `git diff --name-only` solo con tus archivos. Informe con commits, salidas y las líneas para el CHANGELOG.
