# Casos de verificación de muros

Un JSON por caso, para la vista «Casos de verificación» de la web con el filtro «Taludes | Muros» (MB-E28). **No se
editan a mano:** los genera `verification/wall/tools/gen_cases.py` desde los oráculos públicos (`oraculo.py` y
`oraculo_t1.py`), así que los valores publicados y las tolerancias salen de un solo sitio.

```
env -u PYTHONPATH -u PYTHONHOME python3 verification/wall/tools/gen_cases.py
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

- **Das:** las cifras son transcripciones de copias de terceros; no están confirmadas en el libro. El libro da
  L<sub>4</sub> = 4,8 m por tanteo y la raíz de su cuártica es 4,747 m: no se elige entre los dos, y D depende de L<sub>4</sub>.
- **S_req (FHWA, A11):** el oráculo lo da en m³; el caso lo publica en cm³, la unidad del informe (×10⁶).

## Pendientes para otra ola

- **BS 8110, ejemplo 3.16** (fuente secundaria; autor por confirmar) y **ASDIP, «Cantilever Stability Example»
  (2.0)** (rotulado «manual de software del fabricante»; datos en unidades de EE. UU. convertidas a SI). Sus documentos
  aún no están entre los ejemplos de la web (`apps/web/src/wall/examples/`); un check de cada uno es publicable
  (BS 8110: deslizamiento; ASDIP: volcamiento). Los otros dos tienen fuentes en conflicto (X7b E2 y F2).
