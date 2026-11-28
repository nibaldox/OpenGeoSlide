# Brief M1-1 W-A: panel de materiales, análisis y E/S

Escritor: **Fable**. Lee primero `briefs/M1_1_comun.md`: sus reglas valen aquí. Puertos tuyos: 5190 y 5191.

## Objetivo

Que el usuario pueda definir en el editor las cinco capacidades de M1, validarlas, guardarlas y abrirlas sin pérdida,
en SI y en imperial, con una interfaz accesible:
- los materiales Barton-Bandis y curva τ–σ′n;
- la moduladora;
- las juntas;
- la residual y el estado de resistencia.

## Contexto

- Worktree `~/archivos/opengeoslide-wt/m1-wa`, rama `m1-wa`, creada desde `m1-integracion`.
- **Contrato:** F8.2 a F8.7, F8.11 (W-A), E18a §2 y §3 (los textos de ayuda sobre el ángulo de SLOPE/W) y E18b.
- **Mapa:**
  - X42 §1.2 y §1.3 (sitios), §2.2 (la propuesta de UI para las juntas), §5.1 (tus archivos) y §7 (riesgos: unidades
    campo por campo, `switchMaterialModel`, el mock y la categoría del selector de ejemplos);
  - el informe de M1-0W, en el commit `6f9be49` de `m1-integracion` y sus padres: la fuente única
    `engine/materialModels.ts`, los `case` vacíos `// W-A` de `validateLocal.ts` y el filtro del selector en
    `forms.ts:346-355`.
- **Plantillas:**
  - la tabla de puntos de la función entre dovelas (`AnalysisPanel.tsx:46-140`, con agregar, quitar, el bloqueo de
    filas pendientes y Ctrl+Intro);
  - el no drenado y Hoek-Brown en `MaterialsPanel.tsx` y `forms.ts`;
  - los e2e `docs/fase3/iw/e2e/iw_b.mjs` y `docs/fase3/w1e/e2e/w1e_ejecucion.mjs`.
- **En paralelo**, W-B hace el lienzo y las salidas. Los textos de ayuda y del glosario (`onboarding/helpContent.ts`)
  son de W-B: pide los que necesites en tu informe y deja un `// W-B` en el lugar donde van.

## Archivos

**Tuyos:**
- `apps/web/src/editor/panels/`: `forms.ts`, `MaterialsPanel.tsx`, `AnalysisPanel.tsx` y componentes nuevos (tabla
  de la curva, tabla de la moduladora, editor de juntas, gráfico SVG con tabla de respaldo);
- `apps/web/src/editor/state/`: `reducer.ts`, `validateLocal.ts` (los `case` `// W-A` y los rangos), `units.ts` y
  `geotech.ts`;
- `apps/web/src/io/ogsJson.ts`, solo para validar al abrir;
- `apps/web/src/editor/app/ExamplePicker.tsx` y `shellModel.ts` (el ejemplo nuevo y el rótulo de la categoría);
- los tests de esos archivos;
- los e2e nuevos `docs/m1/e2e/m1_panel_*.mjs`;
- **el registro de `docs/m1/e2e/*.mjs` en `docs/fase3/iw/e2e/run_regression.sh`**, para tus guiones y los de W-B.

**Protegidos:** `engine/types.ts` y `engine/materialModels.ts` (congelados por M1-0W; un cambio se pide), el lienzo, el
informe, `io/csv.ts`, `onboarding/**`, `engine/warnings.ts`, `crates/**`, `verification/**` y `examples/` (el
ejemplo lo escribe V1; tú solo lo agregas al selector).

## Qué hacer

1. **Selector:** quitar el filtro de `forms.ts`, para que «Barton-Bandis» y «Curva τ–σ′n» se ofrezcan. Al cambiar a un
   modelo nuevo, `switchMaterialModel` y `planModelChange` conservan lo que se pueda y nunca caen en la rama de
   Mohr-Coulomb (X42 §7).
2. **Barton-Bandis:** φr, JRC y JCS, con unidad de esfuerzo, rangos y ayuda.
3. **Curva:** una tabla `[σ′n, τ]` con 2 a 100 filas, con la plantilla de la función entre dovelas, y un gráfico SVG
   con la tabla de respaldo. Validación de F8.3: estrictamente creciente, τ ≥ 0 y finitos.
4. **Moduladora** («Anisotropía por inclinación de la base») en Mohr-Coulomb, no drenado y SHANSEP:
   - una tabla `[α, f]` con su gráfico;
   - la ayuda explica el signo: α > 0 donde la base baja en el sentido del deslizamiento (el escarpe), α < 0 al pie;
   - la nota de E18a §3 sobre las funciones traídas de SLOPE/W.
5. **Juntas** en Mohr-Coulomb y Hoek-Brown:
   - hasta 4 familias, cada una con buzamiento, «Buza hacia» (derecha o izquierda), A, B y la ley con sus campos
     (Mohr-Coulomb con residual opcional, Barton-Bandis o curva);
   - una línea de resumen por familia que se lee en voz alta (X42 §2.2);
   - no se pueden tener juntas y moduladora en el mismo material (F8.7).
6. **Residual:** en Mohr-Coulomb y en las juntas Mohr-Coulomb. En el panel de análisis, «Estado de resistencia: Pico /
   Residual», con la nota de F8.6 sobre qué materiales conservan su resistencia y la validación de que toda capa
   Mohr-Coulomb tenga residual.
7. **Validación local** con los mismos mensajes y el mismo orden que el motor (F8.2 a F8.7 y E18b). Una prueba de
   paridad con el motor por cada regla, con el patrón de `editor/state/parity.test.ts` y `parityCases.ts` detrás de
   `OGS_V08_ENGINE`.
8. **Unidades:** se convierten `jcs`, las dos columnas de `strength_curve`, la cohesión de la residual, la de las
   juntas, el `jcs` y la curva de las juntas. Una prueba por campo, con el patrón de `units.undrained.test.ts`: el FS
   en imperial igual al SI, detrás de `OGS_V08_ENGINE`.
9. **Ida y vuelta:** un modelo con las cinco capacidades se guarda y se abre igual. El ejemplo de V1, si ya está en
   `m1-integracion`, se agrega al selector. Si no está, deja el registro preparado y dilo.
10. **Accesibilidad:** `<label>` y `aria-describedby` en cada campo, tablas con encabezados y navegación con teclado.
    Axe con 0 violaciones serias en el panel abierto con cada capacidad.
11. **E2E** (`docs/m1/e2e/m1_panel_*.mjs`, con `OK`/`FAIL` por comprobación): definir cada capacidad desde la
    interfaz, calcular, guardar y volver a abrir. Registrar `docs/m1/e2e/*.mjs` en `run_regression.sh`.

## Fases

- **Fase A, sin el motor nuevo:** todo lo anterior con tests unitarios y el mock. Los e2e y las paridades con
  `OGS_V08_ENGINE` quedan escritos.
- **Fase B, cuando el coordinador lo diga:** `git merge m1-integracion` en tu rama, recompilar el WASM
  (`apps/web/scripts/build-wasm.sh`), y correr los e2e y las pruebas con
  `OGS_V08_ENGINE=1 OGS_BIN=$TMPDIR/m1-coord/ogs-m1-1/ogs pnpm test`. Si al llegar a la fase B el coordinador no
  avisó, detente y reporta «fase A lista».

## Gates

`pnpm test` sin y con `OGS_BIN`, `pnpm exec tsc --noEmit`, `pnpm build` y `identity.v08.mjs`, con 0 diferencias en los
modelos sin campos v0.8. En la fase B, además, los e2e nuevos y axe.
