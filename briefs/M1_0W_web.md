# Brief M1-0W: tipos, versión v0.8, fuentes únicas, avisos y motor simulado en la web

Responde en **español neutro, sin voseo**. Escritor: **Sonnet**.

## Objetivo

Congelar en la web lo que no depende de la física, y dejarla lista para que dos escritores agreguen las leyes nuevas
sin pisarse:
- los tipos v0.8;
- la regla de versión mínima;
- la apertura y el guardado sin pérdida;
- los códigos de aviso;
- el rechazo del motor simulado;
- **una sola fuente** para cada lista de modelos de material que hoy está repetida.

**Sin paneles nuevos ni dibujo nuevo:** eso es de W-A y W-B. Un modelo sin campos v0.8 tiene que dar la misma salida
que la v0.6.0: informe, CSV y PDF.

## Contexto

- Repo: tu worktree `~/archivos/opengeoslide-wt/m1-0w`, rama `m1-0w`, creada desde `m1-integracion`.
- **Contrato normativo:** `briefs/07_CONTRATOS_M1.md`. Lee completas F8.1 a F8.7, F8.10 y F8.11 (la parte de M1-0W).
- **Mapa de la web con `archivo:línea`:** `docs/m1/exploracion/X42.md`, verificado sobre `45b7e2e`. Te sirven §1 (los
  sitios), §1.5 (los tests que fijan listas) y §7 (los duplicados que hay que reunir).
- **En paralelo**, otro escritor (M1-0E) hace el motor de M1-0. **No toques `crates/`, `schema/` ni `verification/`.**
  Tu motor de referencia es el de la v0.6.0, que no lee la v0.8: **no envíes modelos v0.8 al motor real** en ningún
  test sin la puerta `OGS_V08_ENGINE` (el patrón de `io/ogsJson.v07.test.ts:263-285` con `OGS_V07_ENGINE`).
- **Mensajes, iguales que en el motor:**
  - versión desconocida: `version debe ser "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7" o "0.8", no "<x>"`;
  - puerta de versión: `<campo> requiere version "0.8"`, con los nombres y el orden de F8.1, por ejemplo
    `materials[2].model = "barton_bandis"` o `analysis.strength_state`.
- **La lista E6** de `briefs/00_CONTRATOS.md` ya tiene en esta rama los tres códigos nuevos de F8.10. El test que la
  compara con `ENGINE_WARNING_CODES` tiene que pasar sin cambios en su lógica.

## Archivos

**Tuyos:**
- `apps/web/src/engine/types.ts`: los tipos de F8.2 a F8.6 y F8.10, todos opcionales:
  - `MaterialModel` con `barton_bandis` y `shear_normal`;
  - en `Material`: `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints` y `residual`;
  - `JointSpec`, `JointStrength` y `ResidualSpec`;
  - `analysis.strength_state`;
  - las variantes nuevas de `SliceStrength`.
- `apps/web/src/engine/warnings.ts`: los tres códigos de F8.10, con su tipo, su texto exacto y su ruta (`/materials`).
- `apps/web/src/engine/validate.ts`: `isSliceStrength` con las variantes nuevas.
- `apps/web/src/io/ogsJson.ts`:
  - los campos v0.8 y `minimalVersion`;
  - la apertura de `"0.8"` con su puerta;
  - las claves nuevas en el orden canónico, también las internas de `joints[k]` y de `strength`;
  - la ida y vuelta sin pérdida.
- `apps/web/src/editor/state/reducer.ts` (`syncVersion`) y `apps/web/src/editor/state/validateLocal.ts`: la puerta
  de versión con el mismo mensaje y el mismo orden que el motor, y el `switch` exhaustivo de la validación por modelo
  (X42 §7.3). Los modelos nuevos quedan con un `case` que no valida nada todavía y un `// W-A` que lo dice.
- **Fuentes únicas** (X42 §7.1, §7.2 y §7.5), en un módulo nuevo, por ejemplo `apps/web/src/engine/materialModels.ts`:
  - la lista de modelos con su rótulo;
  - el predicado «ley no lineal» (hoy en `scene.ts:82`, `content.ts:438`, `forms.ts:1856`, `validateLocal.ts:1108` y
    `ExamplePicker.tsx:70`), que ahora incluye `barton_bandis` y `shear_normal`;
  - la tabla de versiones (`OGS_VERSIONS`, la tabla de `ogsJson.ts:769-784` y el mensaje de `:1267-1273`).

  Reemplazas los usos duplicados por importaciones. **Puedes editar esos archivos solo para cambiar la importación**,
  sin otro cambio: `forms.ts`, `MaterialsPanel.tsx`, `scene.ts`, `content.ts`, `ExamplePicker.tsx` y `shellModel.ts`.
  El selector de modelos **todavía no** ofrece los dos nuevos: sale de la lista única con un filtro que W-A quitará.
- `apps/web/src/engine/mockEngine.ts`: rechaza cada campo v0.8 con un mensaje que lo diga, como rechaza hoy los no
  soportados.
- `apps/web/src/report/identity.v08.mjs`, nuevo, con el patrón de `identity.v07.mjs`: `BASE_REF` = `v0.6.0`, los
  mismos modelos más uno v0.7 con `global`, y `PENDIENTE (OGS_V08_ENGINE)` sin el motor nuevo.
- Tests:
  - nuevos: `io/ogsJson.v08.test.ts`, `engine/warnings.m1.test.ts`, `engine/materialModels.test.ts` y uno para el
    motor simulado;
  - existentes: los que usan `"0.8"` como versión desconocida pasan a `"0.9"`; los que comparan el mensaje de la lista
    de versiones; y los que fijan listas (`forms.v03.test.ts:65-68`, `render/section.f3b.test.ts:145`). Esos los
    ajustas a la fuente única, sin cambiar lo que comprueban para los modelos de hoy.

**Protegidos:** `crates/**`, `schema/**`, `verification/**`, `briefs/**`, `docs/**`, `examples/`, `CHANGELOG.md`,
`apps/web/package.json` y `pnpm-lock.yaml` (no agregues dependencias). Fuera de los cambios de importación de arriba,
también los paneles, el lienzo, el informe y `io/csv.ts`.

## Tests que tienen que existir

- **Versión mínima:**
  - cada campo de F8.1 sube la versión a `"0.8"` al guardar, también un campo dentro de `joints`;
  - un modelo sin ellos conserva su versión;
  - la tabla «campo → versión» es una sola, y la usan `minimalVersion`, `syncVersion` y `validateLocal`.
- **Apertura:** un archivo `"0.8"` con todos los campos nuevos se abre; uno `"0.7"` con un campo nuevo da el error de
  la puerta con el mensaje exacto.
- **Ida y vuelta sin pérdida** de cada campo nuevo, presente y ausente, incluidas las cuatro familias de juntas con
  las tres leyes y la residual de una junta.
- **Avisos:** los tres códigos están en `ENGINE_WARNING_CODES`, con su texto exacto.
- **Fuentes únicas:** ningún archivo de `apps/web/src` repite la lista de modelos ni el predicado. Haz un test que
  busque los literales con `grep` sobre el código fuente, como los tests de colores (`styles/no-hardcoded-colors.test.ts`).
- **Motor simulado:** rechaza cada campo nuevo.
- **Identidad:** `identity.v08.mjs` con el motor de la v0.6.0 da 0 diferencias en los modelos sin campos v0.8.

## Gates

Desde tu worktree, con `export TMPDIR=/home/xodla/.hermes/profiles/open-geoslide/cache/scratch`:

```bash
apps/web/scripts/build-wasm.sh
cd apps/web
pnpm install --frozen-lockfile --prefer-offline
pnpm test                                                  # sin OGS_BIN
OGS_BIN=$TMPDIR/m1-base/ogs pnpm test                      # motor v0.6.0
pnpm exec tsc --noEmit
pnpm build
OGS_BIN=$TMPDIR/m1-base/ogs node src/report/identity.f3b.mjs | tail -2
OGS_BIN=$TMPDIR/m1-base/ogs node src/report/identity.v08.mjs | tail -3
```

- Todos en verde, sin más tests omitidos que en `m1-integracion`. Anota las cifras de antes y después.
- `build-wasm.sh` compila el motor de **tu** árbol, que no tiene los cambios de M1-0E: así debe ser.
- Un gate que no imprime nada es una falla: revisa el código de salida.
- No uses los puertos 5180 ni 5181. Si necesitas `vite preview`, usa el 5188.

## Reglas

- Commits en tu rama, con rutas explícitas (`git add <rutas>`) y la identidad del repo. **Sin push, sin tags, sin
  tocar `main` ni `m1-integracion`.**
- Si el contrato es ambiguo, o un test existente contradice el contrato, **detente y repórtalo** con la cita y la
  evidencia. No inventes una regla ni cambies un test para que pase sin explicarlo.
- No edites `CHANGELOG.md`: propón tus líneas en el informe.
- **Prioridad si te falta tiempo:**
  1. tipos y tabla de versión, con sus tests;
  2. apertura y guardado;
  3. fuentes únicas;
  4. avisos y motor simulado;
  5. `identity.v08.mjs`.

## Informe final

- los commits (hash y mensaje) y los archivos tocados;
- la salida resumida de cada gate, con las cifras de tests antes y después;
- la tabla «campo → versión» tal como quedó en el código;
- el módulo de fuentes únicas y la lista de usos que reemplazaste, con `archivo:línea`;
- las decisiones donde el contrato dejaba margen;
- las líneas propuestas para el CHANGELOG.
