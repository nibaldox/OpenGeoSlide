# Brief M1-1 W-B: lienzo, leyenda, informe, CSV, avisos y ayuda

Escritor: **Sonnet**. Lee primero `briefs/M1_1_comun.md`: sus reglas valen aquí. Puertos tuyos: 5192 y 5193.

## Objetivo

Que el resultado de un modelo con las capacidades de M1 se vea y se informe bien. Esto incluye las juntas en el lienzo
y en la leyenda, las bases gobernadas por una junta en la superficie crítica, el PDF, el CSV, los avisos y la ayuda.
Todo sin cambiar nada de lo que hoy sale para un modelo sin campos v0.8.

## Contexto

- Worktree `~/archivos/opengeoslide-wt/m1-wb`, rama `m1-wb`, creada desde `m1-integracion`.
- **Contrato:** F8.4, F8.5 (la geometría de las juntas), F8.10 (la salida: `strength.slices` con `joint`,
  `rock_fraction`, `anisotropy` y `factor`), F8.11 (W-B), F8.12 (los textos de las limitaciones que la ayuda resume) y
  E18a §2 y §3.
- **Mapa:** X42 §1.4 (sitios), §2.2 (el achurado, la flecha del rumbo y la accesibilidad del lienzo), §4.2 (la
  identidad de informe, CSV y PDF), §5.2 (tus archivos) y §7.7 (el color no puede ser la única señal).
- **Reglas del repo:**
  - colores solo con tokens del tema: `styles/no-hardcoded-colors.test.ts` admite literales únicamente en `tokens.css`,
    `report/palette.ts` y `theme/lightPalette.ts`;
  - los guiones de identidad `apps/web/src/report/identity.*.mjs`.
- **En paralelo**, W-A hace el panel y la E/S. Te puede pedir textos de ayuda: los escribes tú en
  `onboarding/helpContent.ts`.

## Archivos

**Tuyos:**
- `apps/web/src/render/`: `scene.ts` y `drawSection.ts`, con sus tests;
- `apps/web/src/editor/canvas/**`: el achurado, la flecha del rumbo y `EditorCanvas.tsx`;
- `apps/web/src/ui/Legend.tsx` y `legendItems.ts`;
- `apps/web/src/report/`: `content.ts`, `pdf.ts` y `methodInfo.ts`, si aplica;
- `apps/web/src/io/csv.ts`;
- `apps/web/src/engine/warnings.ts` (pulir los textos, sin cambiar códigos) y `engine/validate.ts`;
- `apps/web/src/onboarding/helpContent.ts`: la Ayuda y el glosario de Barton-Bandis, la curva, la moduladora (con su
  signo), las juntas (con sus dos convenciones de ángulo) y la residual;
- los tokens de los colores nuevos en `styles/tokens.css`, `report/palette.ts` y `theme/lightPalette.ts`;
- los e2e nuevos `docs/m1/e2e/m1_lienzo_*.mjs`. Los registra W-A en `run_regression.sh`.

**Protegidos:** los paneles, el estado, `io/ogsJson.ts`, `engine/types.ts`, `engine/materialModels.ts`, `crates/**`,
`verification/**` y `docs/fase3/iw/e2e/run_regression.sh`.

## Qué hacer

1. **Lienzo:**
   - en cada región de un material con juntas, un achurado por familia: un `<pattern>` de líneas con la pendiente del
     buzamiento, recortado a la región;
   - la flecha del rumbo con `aria-hidden`;
   - una entrada en la leyenda por familia, con texto. El achurado no lleva foco ni eventos.
2. **Superficie crítica:** las bases gobernadas por una junta (`law: "joint"`, t < 1) con un trazo que no dependa del
   color (discontinuo o con marcas), más una entrada en la leyenda.
3. **Informe PDF:**
   - en la tabla de materiales, los parámetros nuevos;
   - una tabla de juntas: material, familia, buzamiento, sentido, A, B y ley;
   - la moduladora como tabla;
   - el estado de resistencia en el encabezado del análisis;
   - los avisos de F8.10.
4. **CSV de dovelas:** las columnas `ley`, `familia`, `fraccion_roca`, `sigma_n` y `factor` solo si el informe trae
   entradas nuevas. Un modelo sin campos v0.8 da **exactamente el mismo CSV** que la v0.6.0.
5. **Avisos y ayuda:** textos pulidos de F8.10, con el código sin cambios, más los términos del glosario.
6. **Identidad:** `identity.v08.mjs` (de M1-0W) sigue con 0 diferencias. Agrega un modelo v0.8 de cada capacidad al
   camino con `OGS_V08_ENGINE`, para que su informe, su CSV y su PDF queden fijados como base de M1.
7. **E2E** (`docs/m1/e2e/m1_lienzo_*.mjs`, con `OK`/`FAIL` por comprobación):
   - el achurado y la leyenda con juntas;
   - las bases gobernadas en la superficie crítica;
   - la descarga del PDF y del CSV con las columnas nuevas;
   - axe con 0 violaciones serias en el lienzo con juntas, con la plantilla de `iw_h_axe.mjs`.

## Fases

- **Fase A, sin el motor nuevo:** todo con tests unitarios y salidas armadas a mano según F8.10, con el patrón de los
  fixtures del informe. Los e2e quedan escritos.
- **Fase B, cuando el coordinador lo diga:** `git merge m1-integracion` en tu rama, recompilar el WASM, y correr los e2e
  y la identidad con `OGS_V08_ENGINE=1 OGS_BIN=$TMPDIR/m1-coord/ogs-m1-1/ogs`. Si al llegar a la fase B el coordinador
  no avisó, detente y reporta «fase A lista».

## Gates

`pnpm test` sin y con `OGS_BIN`, `pnpm exec tsc --noEmit`, `pnpm build`, `identity.f3b.mjs`, `identity.v07.mjs` y
`identity.v08.mjs`, sin diferencias nuevas. En la fase B, además, los e2e nuevos y axe.
