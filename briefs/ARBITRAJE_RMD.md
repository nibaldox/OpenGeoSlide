# Arbitraje de la revisión de confirmación RMD

Commit revisado: `f9f20b43` (`mb-integracion`). Lentes: **W** (Terra `gpt-6.1-terra` `xhigh`; web, informe y puente
talud → muro; `docs/reviews/RMD_W.md`) y **C** (Antigravity `gemini-4-neon-high`; cálculo, datos y contratos;
`docs/reviews/RMD_C.md`). Ninguna lente modificó su clon (`git status --porcelain` vacío; `before.txt` = `after.txt` en C).

## Lo que las dos lentes confirman cerrado

Protección del cruce sin origen en kh, kv, anclajes, deshacer/rehacer, guardar, reabrir y borrador (W); mínimo circular
al pulsar la búsqueda adicional (W, FHWA y Craig); dominio de la tablestaca bajo la punta en 6 tablestacas (C, D/H 0,76
a 2,21); anclajes con tabla 6 de FHWA en 7 combinaciones y las 4 causas de infactibilidad (C); sismo solo vertical y
barrido (W y C); cifras publicadas FHWA, Craig 6.4 y GEO5 cap. 8 con el CLI (C); intersección exacta contra áreas a mano
(C) y capas de 0,05-0,50 m, veta y arcilla bajo la tablestaca (W y C).

## Arbitraje de hallazgos

| ID | Severidad de la lente | Arbitraje | Motivo | MB-E33 |
|---|---|---|---|---|
| R-W-01 | ALTA | **MEDIA** | Reproducido por la lente con el CLI y Chrome, pero solo editando a mano el `id` en el JSON (la lente no encontró una ruta en la interfaz). Se cierra el caso práctico (propiedades exactas del puente) sin un cambio de formato. | 1 |
| R-W-02 | ALTA | **ALTA** | Verificado en el código: `slopeToWall.ts` no lee `strength_state`, ni anisotropía ni juntas. Con residual φ′ 10° frente a pico 35°, la ficha pasa de 5,45 a 28,84 m y el aviso dice «No falta ningún dato». Pérdida silenciosa de un dato que cambia el diseño. | 2 |
| R-W-03 | MEDIA | MEDIA | La comparación publicada se ata al muro de origen, no al talud vigente. | 4 |
| R-W-04 = R-C-02 | MEDIA | MEDIA | Verificado en `wallToSlope.ts:35, 424, 439`; contradice MB-E32.12 en el bloque y el PDF. | 6 |
| R-W-05 | MEDIA | MEDIA | Rótulo de mínimo circular tras editar. | 5 |
| R-W-06 | MEDIA | BAJA | Requiere un suelo propio con el id reservado; se resuelve con el mismo criterio del punto 1. | 1 |
| R-W-07 | BAJA | BAJA | Solo con coordenadas ~1e9; arreglo trivial. | 3 |
| R-C-01 | ALTA | **MEDIA** | Reproducido por el coordinador (sonda de la lente, 2/2). El código cumple el texto de MB-E32.6; el hueco es del contrato con cara inclinada: la arcilla está 13-27 m detrás del pie de un muro de 6 m y la fila solo la cuenta («1 material»). Se cierra extendiendo la zona y nombrando. | 3 |
| R-C-03 | MEDIA | MEDIA | Texto `3(H + D)` en tipos sin ampliación (nota 13). | 6 |
| R-C-04 | MEDIA | MEDIA | Tablestaca sin bloqueo `below-none`. | 3 |
| R-C-05 | MEDIA | MEDIA | HUD compacto con el caso del deslizamiento y no el del mínimo. | 7 |
| R-C-06 | BAJA | BAJA | Criterio del rígido distinto entre módulos. | 1 |
| R-C-07 | BAJA | BAJA | Nota de estrato en la tablestaca. | 3 |
| R-C-08 | BAJA | BAJA | `limitaciones.md` atrasado (ya en la nota 17). | 6 |
| C top 10 #10 | — | adoptado | Profundidad de la zona bajo el fondo de la tablestaca: 2H. | 3 |

## Notas de contrato

- **Nota 13 (dominio del berlinés sin ampliar):** las dos lentes la aceptan como medida transitoria. C muestra que con
  una grilla de 50 entradas el dominio ampliado devuelve FHWA a 1,5642 y que, si se modelan las pilas bajo el fondo, el
  dominio actual queda corto (−2,4 % en `bp_h8_d9_strip`). Queda atada a MB-E34.
- **Nota 14 («Solo vertical» en un barrido):** las dos lentes la aceptan. C sugiere decir «en el talud» en la etiqueta
  del selector; se adopta dentro del punto 6.
- **Pendientes no hallazgo (W 8-10, C 9):** quedan en MB-E33.8.
