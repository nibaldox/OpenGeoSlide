# Arbitraje RMC (confirmación de MB-E31) · normativo con MB-E32

Commit revisado: `5787fdf9`. Lentes: 1 y 2 Terra (`gpt-6.1-terra`, `xhigh`), 3 Antigravity (`gemini-4-neon-high`).
Causas agrupadas; severidad arbitrada por la dirección del error (un FS presentado como válido que no lo es, o un dato
que se pierde sin aviso, es ALTA; un bloqueo de más o un texto impreciso, MEDIA).

| Causa | Hallazgos | Severidad lente | Severidad final | Reproducido | Decisión | Punto MB-E32 | Dueño |
|---|---|---|---|---|---|---|---|
| A · protección del muro rígido sin origen | R-2-01, R-2-05, R-2-06 | ALTA, ALTA, MEDIA | ALTA | sí (CLI: 4/55 bases en `muro-rigido`, FS «converged») | adoptada | 1 | P3-S1 |
| B · mínimo circular perdido | R-1-03, R-2-02, R-3-09 | MEDIA | MEDIA | por la lente (Craig 1,526 → 1,528; FHWA 1,563 → 1,575) | adoptada | 2 | P3-S1 |
| C · frase de avisos y discretización | R-1-02, R-2-07, R-3-04 | MEDIA, MEDIA, ALTA | MEDIA | por la lente (20/30/40/60/80 dovelas sin frase en FHWA) | adoptada con línea fija | 3 | P3-S1 |
| D · comparación publicada por título | R-1-04, R-2-03, R-3-10 | MEDIA | MEDIA | sí (GEO5 nc M-P 1,342 con el CLI) | adoptada | 4 | P3-S1 |
| E · sismo solo vertical y k<sub>h</sub> sin filas | R-1-05, R-3-08 | ALTA, MEDIA | ALTA | sí (`kh: [0]`, `kv: 0,08` → «Sin sismo») | adoptada | 5 | P3-S2 |
| F · estratos por muestreo; tablestaca sin revisar el fondo; materiales repetidos; capas laterales | R-1-01, R-2-04, R-3-03, R-3-05, R-3-11, R-1-06 | ALTA (×4), MEDIA, BAJA | ALTA | sí (φ′ 10° de 0,20 m → 0 bloqueos, φ′ 35° copiado) | adoptada: intersección exacta | 6 | P3-S2 |
| G · dominio que ignora el empotramiento | R-3-02 | ALTA | MEDIA (falla cerrada: bloquea de más) | sí (6,404 cruzando frente a 4,425 con dominio amplio) | adoptada | 7 | P3-S2 |
| H · tabla 6 de FHWA en anclajes | R-3-01 | ALTA | MEDIA (falla cerrada) | sí (`ogs wall`: `feasible: true`) | adoptada | 8 | P3-S2 |
| I · bloqueos del módulo puro | R-3-07 | MEDIA | MEDIA | por la lente | adoptada | 9 | P3-S2 |
| J · firma del origen y comparación de id | R-3-13 | BAJA | BAJA | por código | adoptada | 10 (y 1 para la b) | P3-S1 |
| K · HUD del voladizo frente al chip | R-3-12 | MEDIA | MEDIA | por la lente | adoptada | 11 | P3-S2 |
| L · pilas del berlinés bajo el fondo | R-3-06, nota de la lente 2 sobre MB-E31.7 | ALTA | MEDIA en el texto; la física, decisión del usuario | sí (Spencer nc 0,9678 nuevo frente a 0,9443 anterior; el mínimo de métodos baja de 0,9330 a 0,8865) | texto adoptado; física pendiente (MB-E33) | 12 | P3-S1 (texto) |

No adoptado: nada. Las verificaciones que las lentes dejaron sin cubrir (lente 2, puntos 8-10 de su top 10: vigencia por
cada dato, borrador recuperado, bulbo a H = 13 m, Das y voladizo propio) pasan a la ronda de cierre.
