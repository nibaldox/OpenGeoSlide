# Curva τ–σ′n, juntas y casos publicados de M1 (formato v0.8): promovidos y retenidos

Generado por `verification/tools/import_cslope.py`. No editar a mano (`HOLD.json` sí: lo lee el generador).
Fuente: cSlope (MIT License, Copyright (c) 2026 Zilan Ciftci), https://github.com/ZilanCiftci/cslope, para V100; RocPlane y SLOPE/W para los casos de E18a.

**7** casos con **20** checks pasaron a [`../../cases/`](../../cases/INDEX.md) (sección «Curva τ–σ′n, juntas y casos publicados de M1 (lote M1, v0.8)», con la tabla del publicado, ogs y cSlope por check), salvo **1** checks retenidos aquí (`HOLD.json`); la tabla de abajo los lista con sus números y la causa medida.

Los casos: V100 (Jiang, Baker y Yamagami 2003; la única curva τ–σ′n del corpus de cSlope, `shear_normal`) y `V100-nc` (sus checks no circulares), los cuatro casos de RocPlane de E18a (R0, R1 y sus dos controles) y los dos de Compound Strength (talud izquierdo, retenido por E18f, y derecho). Ninguna tolerancia, valor publicado ni modelo cambió al promover.

## Checks retenidos

| caso | método | publicado | por | ogs | cSlope | motivo y diagnóstico |
|---|---|---:|---|---:|---:|---|
| COMPOUND-I | morgenstern_price | 1.12 | SLOPE/W, Compound Strength, talud izquierdo, después de optimizar (texto) | 1.0554 | — | Criterio de un lado de E18a §4; la aceptación (acceptance.rs) y el harness comparan a dos lados con la tolerancia del caso (3,45 %): ogs da −5,77 % y el check falla por quedar por debajo. Arbitrado en E18f: SE ACEPTA, porque FS ≤ 1,12·1,0345 = 1,1586 y FS ≥ 0,9·1,12 = 1,008. Medido por el coordinador con el CLI de 894d022 en Morgenstern-Price: circular 2,0415; no circular sin global 1,5159; con global 1,0554 (las 82 bases gobernadas por junta: el mecanismo escalonado). La prueba de un lado está en verification/differential/test_m1.py. La tolerancia del caso no se cambió. |

## Checks descartados en la conversión

- V100-nc: Bishop (Bishop simplified, non-circular, Commercial program A, 1.656): Bishop no admite búsqueda no circular (F6.4)

## Casos de la lista que no se escriben

- ninguno
