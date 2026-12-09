# Casos de verificación de muros

Un JSON por caso, para la vista «Casos de verificación» de la web con el filtro «Taludes | Muros» (MB-E28). **No se
editan a mano:** los genera `verification/wall/tools/gen_cases.py` desde los oráculos públicos (`oraculo.py`,
`oraculo_t1.py` y, para los seis casos 0.3, `oraculo_mb3.py`), así que los valores publicados y las tolerancias salen de
un solo sitio.

```
env -u PYTHONPATH -u PYTHONHOME python3 verification/wall/tools/gen_cases.py
env -u PYTHONPATH -u PYTHONHOME python3 verification/wall/oraculo_mb3.py --out "$TMPDIR/oraculo_mb3.json"   # 30/30 comprobaciones
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 env -u PYTHONPATH -u PYTHONHOME python3 -m pytest verification/wall/tools
```

`test_gen_cases.py` regenera en un directorio temporal y compara byte a byte con lo versionado, como
`test_oraculo_mb2.py` con su fixture. La web las prueba con el WASM de muros
(`apps/web/src/wallCases/wallCases.engine.test.ts`): cada ruta existe en el informe y todos los checks cumplen.

## Formato

- `id`, `title`, `document` (ruta al `.ogw.json` de `apps/web/src/wall/examples/`, sin duplicarlo), `source`
  (referencia completa), `source_note` (lo que hay que saber de la fuente) y `checks[]`.
- `checks[]`: `id`, `label` (con `_` para el subíndice), `unit` (vacía si es adimensional), `path`, `published`,
  `tolerance` (relativa, **la del oráculo, no la de la fuente**), `published_by` y, a veces, `note`.
- `path` es una ruta en el informe JSON de `ogs wall`: puntos para entrar en un objeto, `[n]` para una posición y
  `[clave=valor]` para el elemento cuyo campo es ese valor (`stability.cases[id=rankine].normal`,
  `seismic.rows[kh=0.15].kae`).
- Criterio, el mismo del talud: |calculado − publicado| / publicado ≤ tolerancia.
- `excluded[]`: lo que la fuente publica y el caso no compara, con el motivo.

## Casos

| Caso | Documento | Checks | No publicadas |
|---|---|---:|---|
| `muro-a-fhwa-ejemplo-1` | FHWA-IF-99-015, ap. A, ejemplo de diseño 1 (berlinés) | 13 | A12 (necesita otro documento), A15 y A16 (el informe no las expone) |
| `muro-b-kramer-11-1` | Kramer (1996), ejemplo 11.1 (empuje sísmico) | 6 | B1 (el informe no la expone) |
| `muro-c-das-tablestaca` | Das, ejemplo 9.1 (tablestaca en voladizo) | 14 | C13 a C15 (conflicto de fuentes en L<sub>4</sub>) |
| `muro-d-craig-6-4` | Craig, ejemplo 6.4 (a), enfoque tradicional | 7 | D4 (el informe no la expone) |
| `muro-e-fhwa-ej1-03` | FHWA-IF-99-015, ap. A, ejemplo de diseño 1, escrito como 0.3 (muro continuo anclado) | 12 | E13 (el documento no declara `structure`), E14 y E15 (el informe no las expone) |
| `muro-f-das-9-5` | Das, ejemplo 9.5 (σ′<sub>1</sub> y σ′<sub>2</sub>, el agua a igual nivel) | 2 | — |
| `muro-g-nysdot` | NYSDOT GDP-11, ap. F (sobrecarga con K<sub>A</sub> y napa en el dragado) | 2 | G3 (K<sub>A</sub> redondeado a 0,31 en el libro) |
| `muro-h-das-10-3` | Das, ejemplo 10.3 (estabilidad de fondo, Chang): FS 2,86 | 1 | — |
| `muro-i-uss-p116` | USS p. 116 (fondo, Bjerrum-Eide, agua a igual nivel): FS 2,05 | 1 | — |
| `muro-j-caltrans-10-2` | Caltrans, ejemplo 10-2 (fondo, Terzaghi): FS 1,54 y sus términos | 6 | — |

- **Das:** las cifras son transcripciones de copias de terceros; no están confirmadas en el libro. El libro da
  L<sub>4</sub> = 4,8 m por tanteo y la raíz de su cuártica es 4,747 m: no se elige entre los dos, y D depende de L<sub>4</sub>.
- **Casos 0.3 (E a J, MB3-E9 E-7):** cada uno es un documento entero `mb3e_*.ogw.json` (copia en
  `apps/web/src/wall/examples/` y en `crates/ogs-wall/tests/data/`, con la fuente y la página en `meta.notes`). Las cifras,
  las tolerancias (las de las pruebas del motor), las rutas y las fuentes con su página están en `verification/wall/oraculo_mb3.py`.
  Los de fondo (Das 10.3, USS p. 116 y Caltrans 10-2) se materializan de los mismos datos que
  `crates/ogs-wall/tests/mb3d_basal_published.rs` y `prototypes/test_mb3_basal_proto.py`.
- **Caltrans (J):** el libro da las cifras intermedias en kip/ft; el caso las publica en kN/m (×14,5939029), la unidad del
  informe. Q se compara con ±0,06 kip/ft (media cifra más margen, porque ±0,05 cae justo en el borde; E8 D-4).
- **NYSDOT (G):** la tolerancia de 1,6 % es el redondeo de K<sub>A</sub> a 0,31 en el libro (0,005/0,31); el motor no redondea.
- **USS (I):** el caso con la excavación agotada (FS 1,281) es un recálculo propio y no entra: no es una cifra del libro.
- **Fuera de la lista:** GEC 4 ej. 2 y ap. C (pruebas unitarias de la viga, no documentos) y los casos de apoyo libre
  (`free_earth`, USS p. 1 y p. 2, Das 9.10), que la 0.3 no admite.
- **S_req (FHWA, A11):** el oráculo lo da en m³; el caso lo publica en cm³, la unidad del informe (×10⁶).

## Pendientes para otra ola

- **BS 8110, ejemplo 3.16** (fuente secundaria; autor por confirmar) y **ASDIP, «Cantilever Stability Example»
  (2.0)** (rotulado «manual de software del fabricante»; datos en unidades de EE. UU. convertidas a SI). Sus documentos
  aún no están entre los ejemplos de la web (`apps/web/src/wall/examples/`); un check de cada uno es publicable
  (BS 8110: deslizamiento; ASDIP: volcamiento). Los otros dos tienen fuentes en conflicto (X7b E2 y F2).
