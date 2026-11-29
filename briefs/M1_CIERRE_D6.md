# D6 · Cierre del bloque M1 (`docs/m1/CIERRE_M1.md`)

Eres el escritor D6 de OpenGeoSlide. Escribe en español neutro latinoamericano, sin voseo, con frases cortas y cifras
exactas. Tu trabajo es **un solo archivo nuevo, `docs/m1/CIERRE_M1.md`**: el cierre del bloque M1 («Resistencia de
macizos rocosos y discontinuidades», formato v0.8), que sale con la 0.7.0. No toques ningún otro archivo.

## Dónde

- Worktree `~/archivos/opengeoslide-wt/m1-d2` (rama `m1-d2`). Antes de empezar: `git status --porcelain` vacío y
  `git merge --ff-only m1-integracion`.
- `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch` (en el texto escribe `$TMPDIR`, nunca la ruta).

## El modelo

`docs/cm/CIERRE_CM.md` es el cierre del bloque anterior: sigue su estructura, su tono y su nivel de detalle (unas 200 a
280 líneas). Las secciones:

1. **Título y párrafo inicial:** qué es el bloque, la fecha (2026-11-29), la versión (0.7.0) y los enlaces al plan
   (`PLAN_M1.md`), al contrato (`briefs/07_CONTRATOS_M1.md`, F8.0 a F8.15 y E18a a E18p) y a la exploración
   (`exploracion/X38.md` a `X44.md`).
2. **Olas:** M1-0, M1-1, M1-2, la revisión RM1, la tanda RM1-F y la confirmación RM1C. Para cada ola, qué hizo, quién
   (escritor y modelo) y en qué commit quedó integrada. Datos: `$TMPDIR/m1-coord/escritores.jsonl` (una línea JSON por
   corrida) y `git log --oneline --merges m1-integracion` desde `45b7e2e`.
3. **Qué cambia:** el formato v0.8 (las cinco capacidades), el lazo de σ′n generalizado con el cierre de la ley, la web,
   el informe, el ejemplo del rajo y la verificación. Usa `CHANGELOG.md` de la 0.6.0 como guía de nivel, y
   `docs/formato-ogs-json.md` y `docs/limitaciones.md` como fuente (enlázalos, no los copies).
4. **Puertas:** la tabla de compuertas del commit final, con las cifras de `$TMPDIR/m1-coord/gates/int_final2.log` (si
   no existe todavía, usa `int_final.log` y marca la tabla con `<!-- CIFRAS: int_final.log; el coordinador las
   actualiza -->`), más la regresión de Chrome de `$TMPDIR/m1-coord/gates/reg_final.log` (68 guiones, 1803 OK, 0 FAIL).
   Una subsección con la evolución de las cifras por ola, como «Cifras después de CM-C2V» del cierre CM: de 827 a 932
   pruebas del motor y de 356 a 376 checks. Las cifras intermedias están en `escritores.jsonl` y en
   `$TMPDIR/m1-coord/gates/int_m12.log` e `int_rm1f.log`.
5. **La revisión independiente (RM1):** tres lentes en paralelo (motor, web y el ingeniero que firma), con Terra
   (GPT-6.1) por decisión del usuario, cada una en un clon congelado de solo lectura. Las tres dieron «no apto». Una
   tabla de los hallazgos ALTA y MEDIA con lo que se decidió. Fuente: `$TMPDIR/rm1-A/RM1_A.md`, `rm1-B/RM1_B.md`,
   `rm1-C/RM1_C.md` y el arbitraje E18l del contrato. Cita las cifras reproducidas por el coordinador (E18l), no solo
   las del revisor.
6. **Las enmiendas:** una línea por enmienda, de E18a a E18p, con qué decidió cada una.
7. **La tanda RM1-F y la confirmación RM1C:** qué corrigió cada escritor (E3 motor, V2 medición, W3 web, D5
   documentación), y lo que confirmó la pasada RM1C (`$TMPDIR/m1-coord/rm1/terra/RM1C_parcial.md` y E18o): lo
   confirmado, los dos hallazgos nuevos (RM1C-01 y RM1C-02) y sus correcciones (E18o y E18p). Deja al final de la
   sección la marca `<!-- RM1C: segunda pasada pendiente; el coordinador la completa -->`: la confirmación se cortó por
   el límite de uso del proveedor y se repite.
8. **Pendiente:** lo que queda fuera de la 0.7.0. Fuentes: «Known issues» y «Se pospone» en
   `$TMPDIR/m1-coord/CHANGELOG_070.md` (borrador del coordinador), `docs/limitaciones.md` y la sección «Pendiente» del
   cierre CM (lo que sigue vigente, como la compuerta de los 5 minutos). Agrega los tres casos reales anonimizados que
   se le pidieron al usuario y que aún no llegan.

## Reglas

- **Toda cifra sale de una fuente que abriste.** Si una cifra no está en las fuentes, no la escribas: deja
  `<!-- FALTA: … -->` y lístala en el informe.
- No copies párrafos largos del contrato ni de los informes: resume y enlaza.
- Enlaces relativos que existan: comprueba con un guion propio (en `$TMPDIR/d6/`) que cada `[t](ruta)` de tu archivo
  apunta a un archivo existente, relativo a `docs/m1/` (`check_links.py` del coordinador no revisa `docs/m1/`). Sin
  `/ho[m]e/` en el archivo (`grep -c '/ho[m]e/' docs/m1/CIERRE_M1.md` = 0).
- Commit: `git add docs/m1/CIERRE_M1.md` y `git commit -m "M1-2: CIERRE_M1 (olas, puertas, revisión RM1, enmiendas E18a a E18p, tanda RM1-F, confirmación RM1C y pendiente)"`.
  Sin push. Worktree limpio.
- Si una fuente contradice a otra, PARA e informa.

## Informe final (máx. 10 líneas)

El commit, las líneas del archivo, las secciones, las marcas `FALTA`/`CIFRAS`/`RM1C` que dejaste y las contradicciones
que encontraste.
