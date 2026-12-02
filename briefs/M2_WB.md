# M2-WB · Web: resultados probabilísticos, informe, CSV y e2e

Contrato: `briefs/09_CONTRATOS_M2.md` con E19a (F9.7 salida, F9.8 web). Tipos TS de la salida: los de M2-WA en
`apps/web/src/engine/types.ts` (commit `76a700a1`, ya en tu base). Reglas comunes: `briefs/M2_ola1.md`.

Worktree `~/archivos/opengeoslide-wt/m2-wb` (rama `m2-wb` = `m2-integracion` con E1 y E2 + el commit de tipos de WA).
Puerto propio **5253**. M2-WA trabaja en paralelo en el panel de entrada (`ProbabilityPanel.tsx`, `probabilityForm.ts`,
`probability.css`, `AnalysisPanel.tsx`, `mockEngine.ts`, `types.ts`, validación local y apertura): **no los edites**. Si
necesitas un cambio en `types.ts`, dilo en el informe y defínelo localmente en tu archivo mientras tanto.

## Antes de empezar

- **WASM con el motor nuevo:** el `apps/web/src/wasm` de la v0.7.0 no calcula el bloque. Reconstruye el WASM del editor
  de taludes desde tu árbol con el procedimiento del repo (`crates/ogs-wasm`; mira cómo lo hacen
  `docs/fase3/w1f/e2e/build_hook.sh`, el `README` de `crates/ogs-wasm` y las skills `ogs-e2e-preview-integration` y
  `ogs-ua-integration-preview`), y anota su sha256. No versionas el `.wasm` si el repo no lo versiona (mira
  `git check-ignore`).
- Un documento de prueba: V101 (`verification/cases/V101.json`, el modelo en `model`) con versión "0.9" y el bloque de
  `docs/m2/contrato/c1/sondas/s07_v101.model.ogs.json`; y uno de minería con Hoek-Brown, napa y `kh` (puedes tomar el de
  `sondas/s11*`). Corre ambos con el CLI de tu árbol para tener las cifras.

## Qué entregar (F9.8)

1. **Tarjeta de resultados** (vista Resultados, por método): PoF por conteo con IC 95 % de Wilson; con conteo 0, el texto
   «0 de N muestras con FS < 1: PoF < 3/N = …» (nunca «0 %»); β normal y β lognormal con su Φ(−β) rotulados como
   «PoF (β lognormal)» y «PoF (β normal)»; μ y σ del FS; percentiles 5, 50 y 95; válidas y fallidas con sus causas; las
   notas y avisos del bloque con los textos en español (`variables_without_source`, `pof_zero_count`,
   `prob_truncated_variables`, `probabilistic_failed_samples`, `pof_few_failures`, `prob_constant_fos`,
   `prob_no_valid_samples`), con el patrón de los avisos existentes. Taylor: solo β y Φ(−β), sin PoF por conteo.
2. **Gráficos** (SVG accesible, con `role="img"`, título y una tabla equivalente oculta o desplegable): histograma de 30
   clases y CDF empírica del FS con la línea FS = 1; sensibilidad (FS contra cada variable) y tornado ordenado por
   `swing`. Colores con los tokens de tema (claro y oscuro). Sin dependencias nuevas.
3. **Informe PDF:** sección «Análisis probabilístico» con la configuración (variables con su distribución, media,
   desviación nominal y efectiva, truncamiento y fuente; correlaciones; método, N, semilla, modo), la tabla de resultados
   por método y los dos gráficos principales. **El PDF de un documento sin el bloque no cambia** (identidad del PDF: corre
   el script de identidad de figuras/PDF del repo y repórtalo).
4. **CSV:** la sensibilidad, y con `store_samples` las muestras (valores de las variables, FS por método y causa de las
   fallidas). Sin el bloque, los CSV existentes no cambian.
5. **`search_per_sample`:** tope de 200 muestras en la web (validación local con mensaje), aviso de costo antes de
   calcular con la estimación (tiempo de una búsqueda determinista × N) y «Cancelar» con el `cancel()` del cliente.
6. **e2e** `docs/m2/e2e/m2_prob.mjs` (Chrome, claro y oscuro, 1440 y 390): abre V101 con el bloque, calcula, comprueba
   la tarjeta contra las cifras del CLI (±1e-6 en β), los gráficos, la tabla accesible, el PDF (`pdftotext`), el CSV, el
   caso de PoF 0 y el aviso de costo con «Cancelar»; axe sin violaciones serias ni críticas; sin desborde horizontal; sin
   errores de consola. Agrega el guion a `docs/fase3/iw/e2e/run_regression.sh` con un tope de 600 s.

## Puertas

vitest 0 fallas; `tsc --noEmit`; `vite build`; `m2_prob.mjs` 0 FAIL; `carga_diferida.mjs` (la ruta de muros no debe
crecer) y `aceptacion_ua.mjs` en verde; identidad del PDF sin el bloque; `git diff --name-only` solo con tus archivos.

## Informe

Commits, salidas literales, sha256 del WASM usado, capturas revisadas (cuáles y qué viste), decisiones, y las líneas
propuestas para el CHANGELOG.
