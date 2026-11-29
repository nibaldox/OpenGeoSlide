# RM1-F · W3: la web (hallazgos de la lente B, notas de juntas y avisos de Diagnósticos)

Escritor W3 de la tanda de correcciones de la revisión RM1. Tu norma es **E18l §2 y §5** de
`briefs/07_CONTRATOS_M1.md` (léela entera, y también F8.11 y F8.12). Los textos entre comillas de E18l van tal cual.

## Entorno

```sh
export TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch
cd $HOME/archivos/opengeoslide-wt/m1-wa
```

Primero: `git status --porcelain` vacío y `git merge --ff-only m1-integracion`. Si no es fast-forward, PARA e informa.
`target/release/ogs` es un enlace ignorado al CLI del coordinador; no lo cambies.

## Archivos

Solo `apps/web/src/**` y, si agregas un recorrido e2e, `docs/m1/e2e/`. Nada del motor, de `verification/` ni de la
documentación.

## Tareas (E18l §5)

1. **B-02:** la etiqueta de pasadas de `ui/ResultsTable.tsx` con `isNewLoopLaw`, como el CSV.
2. **B-04:** precisión adaptativa en `ui/CheckTable.tsx`. Prueba con RocPlane R0: publicado 0,8184254, error
   1,36·10⁻⁶ % y tolerancia 0,0001 %; y que los casos con errores y tolerancias de hoy se vean igual.
3. **B-05:** encabezados repetidos en las continuaciones de las tablas del PDF (`report/pdf.ts`), con su prueba (una
   curva de 100 puntos).
4. **B-07:** el foco al quitar una fila de la curva o una familia (`editor/panels/PairTable.tsx` y `MaterialV08.tsx`),
   con pruebas de las tres situaciones de E18l §5.
5. **B-03:** el pie del PDF con el título largo del rajo.
6. **C-05:** el texto de `JOINTS_REPORT_NOTE` (`report/m1Content.ts`), tal cual E18l §5.
7. **Las notas `joint_step` y `joint_tie`:** en `engine/warnings.ts`, como avisos, con los textos de E18l §2 y la ruta
   al panel de materiales de `editor/app/issueNav.ts`. Comprueba que ningún caso publicado de «Casos de verificación»
   cambia su insignia por ellas; si alguno cambia, PARA e informa.
8. **Diagnósticos:** los tres avisos locales de E18l §5 (A = B, dos familias con la misma orientación y una curva que
   baja), con sus textos, el foco al control correspondiente, y pruebas.
9. **La ayuda:** el texto del escalón en `onboarding/helpContent.ts`, tal cual E18l §5; ajusta `helpContent.m1.test.ts`.

## Reglas

Commits pequeños, con `git add <rutas>` explícitas, mensaje que empiece por «M1 W3:». Sin push, sin tags, sin tocar
`main` ni `m1-integracion`, sin cambiar la configuración de git. Sin rutas del home en archivos versionados. No
edites skills ni memoria de Hermes. Si un test que ya existía falla por tu cambio, corrígelo solo si el test describía
el texto o la conducta que E18l cambia; si no, PARA e informa.

## Compuertas (cita la última línea)

Desde `apps/web`:
1. `pnpm exec tsc --noEmit` y `pnpm build`.
2. `pnpm exec vitest run` (hoy 5553 pasan y 496 omitidos).
3. `OGS_BIN=$TMPDIR/m1-coord/ogs-m1-1/ogs OGS_V07_ENGINE=1 OGS_V08_ENGINE=1 pnpm exec vitest run` (hoy 6049 pasan, 0
   fallan). Este CLI todavía no emite `joint_step` ni `joint_tie`: las pruebas de sus textos no deben depender del
   motor.
4. Los recorridos e2e de `docs/m1/e2e/` que toquen lo que cambiaste, en Chrome, con la receta de
   `docs/fase3/iw/e2e/run_regression.sh` y puertos 5190 y 5191. Si Chrome no arranca por «Socket path too long», usa
   `TMPDIR` de arriba, sin subcarpetas.

## Informe final (máx. 20 líneas)

Commits; por tarea, qué cambió y con qué prueba; las compuertas; lo que no pudiste hacer.
